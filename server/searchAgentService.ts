import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  ChatModelId,
  GroundedSourceChunk,
  OpenedDocumentSummary,
  SearchAgentFollowUpTurn,
  SearchAgentJudgment,
  SearchAgentMode,
  SearchAgentReport,
  SearchAgentRequest,
  SearchAgentWorkflowStep,
  SearchProviderAttempt,
} from '../src/types/legal';
import {
  classifyAuthorityBinding,
  extractDomain,
  extractWebGroundingChunks,
  isOfficialPakistanDomain,
  isSafeHttpUrl,
  reconcileSearchAgentJudgment,
} from '../src/lib/legalValidation';
import {
  KnowledgeBaseCatalogProvider,
  OpenReferenceApiProvider,
  OptionalSearxngProvider,
  getReadableUploadedKbPdfs,
  readAccessibleUrlContent,
  type LegalSearchProvider,
} from './searchProviders';

const PRIMARY_FREE_MODEL: ChatModelId = 'gemini-4-hydrogen';
const SECONDARY_FREE_MODEL: ChatModelId = 'gemini-3.1-flash-lite';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '') {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} exceeded ${ms}ms timeout.`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function buildTargetedQueries(
  question: string,
  jurisdiction: SearchAgentRequest['jurisdiction'],
  mode: SearchAgentMode
): string[] {
  const clean = question.replace(/\s+/g, ' ').trim().slice(0, 180);
  const queries: string[] = [clean];

  if (mode === 'Official Sources Only') {
    queries.push(
      `site:pakistancode.gov.pk OR site:supremecourt.gov.pk OR site:lhc.gov.pk OR site:punjablaws.gov.pk ${clean}`
    );
  } else if (mode === 'Statutory Amendment Research') {
    queries.push(`${clean} Pakistan Code Punjab Gazette amendment Act Ordinance`);
  } else if (mode === 'Recent Judgments Search') {
    queries.push(`${clean} Supreme Court of Pakistan Lahore High Court judgment 2024 2025 2026`);
  } else if (mode === 'Comparative and International Law' || jurisdiction === 'Comparative & International Law') {
    queries.push(`${clean} comparative common law UK Supreme Court international convention`);
  } else if (jurisdiction === 'Pakistan — Other High Courts (SHC/PHC/BHC/IHC)') {
    queries.push(`${clean} Sindh High Court Peshawar High Court Islamabad High Court`);
  } else {
    queries.push(`${clean} Supreme Court Pakistan Lahore High Court site:gov.pk`);
  }

  return Array.from(new Set(queries));
}

interface RawSearchAgentPayload {
  executiveSummary?: string;
  legalIssuesIdentified?: string[];
  statutoryFramework?: string[];
  authorityComparison?: string[];
  knowledgeGapsAndLimitations?: string[];
  urduSummary?: string;
  judgments?: Array<{
    caseTitle?: string;
    court?: string;
    caseNumber?: string;
    decisionDate?: string;
    reportedCitation?: string;
    relevantParagraphOrPage?: string;
    legalProposition?: string;
    authorityStatus?:
      | 'BINDING'
      | 'PERSUASIVE'
      | 'STATUTORY'
      | 'COMPARATIVE'
      | 'POTENTIALLY OUTDATED'
      | 'OVERRULED';
    statusRationale?: string;
    overruledEvidenceNote?: string;
    sourceLink?: string;
    verificationStatus?: 'VERIFIED' | 'PARTIALLY VERIFIED' | 'UNVERIFIED' | 'NOT FOUND';
    verificationNote?: string;
  }>;
}

function extractJsonObject(rawText: string): RawSearchAgentPayload | null {
  const cleaned = rawText.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as RawSearchAgentPayload;
  } catch {
    return null;
  }
}

function ensureStringList(val: unknown, fallback: string[]): string[] {
  if (!Array.isArray(val)) return fallback;
  const cleaned = val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned : fallback;
}

export async function runHassanSearchAgent(
  req: SearchAgentRequest
): Promise<SearchAgentReport> {
  const ai = getAiClient();
  const generatedQueries = buildTargetedQueries(req.question, req.jurisdiction, req.mode);
  const targetUrls = (req.targetUrls || [])
    .map((u) => u.trim())
    .filter((u) => u && isSafeHttpUrl(u))
    .slice(0, 5);

  const officialOnly = req.mode === 'Official Sources Only';
  const comparative =
    req.mode === 'Comparative and International Law' ||
    req.jurisdiction === 'Comparative & International Law';

  const workflowSteps: SearchAgentWorkflowStep[] = [
    {
      id: 'step-assignment',
      label: '1. Assignment & Jurisdiction Classification',
      status: 'completed',
      detail: `Mode: ${req.mode} · Target Jurisdiction: ${req.jurisdiction}`,
    },
    {
      id: 'step-queries',
      label: '2. Targeted Query Generation',
      status: 'completed',
      detail: `Prepared ${generatedQueries.length} legal search query variant(s).`,
    },
  ];

  const providerAttempts: SearchProviderAttempt[] = [];
  const retrievedSources: GroundedSourceChunk[] = [];
  const seenUrls = new Set<string>();

  const addSource = (chunk: GroundedSourceChunk) => {
    if (!isSafeHttpUrl(chunk.url) || seenUrls.has(chunk.url)) return;
    if (officialOnly && !chunk.isOfficialPakistanSource) return;
    seenUrls.add(chunk.url);
    retrievedSources.push(chunk);
  };

  // Check uploaded Knowledge Base PDFs if requested
  const uploadedPdfs = req.includeUploadedKbPdfs ? getReadableUploadedKbPdfs(2) : [];

  // Step 3: Open any explicitly requested URLs first (in parallel for responsiveness)
  const openedDocuments: OpenedDocumentSummary[] = await Promise.all(
    targetUrls.slice(0, 3).map((url) => readAccessibleUrlContent(url))
  );
  for (const opened of openedDocuments) {
    if (opened.accessible) {
      addSource({
        title: opened.title || extractDomain(opened.url),
        url: opened.url,
        domain: opened.domain,
        isOfficialPakistanSource: isOfficialPakistanDomain(opened.url),
        verifiedReachable: true,
        httpStatus: opened.httpStatus,
      });
    }
  }

  // Step 4: Extensible Free Fallback Providers (run in parallel for speed; Gemini Search runs separately)
  const freeProviders: LegalSearchProvider[] = [
    new KnowledgeBaseCatalogProvider(),
    new OptionalSearxngProvider(),
    new OpenReferenceApiProvider(),
  ];

  const fallbackRuns = await Promise.all(
    freeProviders.map((provider) =>
      provider.search(generatedQueries, {
        officialOnly,
        comparative,
        mode: req.mode,
      })
    )
  );

  for (const run of fallbackRuns) {
    providerAttempts.push(run.attempt);
    for (const r of run.results) {
      addSource({
        title: r.title,
        url: r.url,
        domain: r.domain,
        isOfficialPakistanSource: r.isOfficialPakistanSource,
      });
    }
  }

  // Step 5: Attempt Free-Tier Gemini Google Search Grounding (never paid models)
  const systemInstruction = `You are "HASSAN'S AI SEARCH AGENT", an authoritative Pakistani Legal Research Agent serving a practising Advocate in Punjab, Pakistan.

NON-NEGOTIABLE ANTI-HALLUCINATION RULES:
1. Prioritize official sources: Pakistan Code (pakistancode.gov.pk), Punjab Laws/Gazette (punjablaws.gov.pk), Supreme Court of Pakistan (supremecourt.gov.pk, Art. 189 binding), Lahore High Court (lhc.gov.pk, Art. 201 binding in Punjab), Federal Shariat Court (Art. 203GG), and other High Courts (SHC/PHC/BHC/IHC — persuasive in Punjab).
2. Comparative/international authorities may be discussed only as comparative/persuasive guidance when requested by mode or jurisdiction.
3. NEVER invent case titles, case numbers (no placeholder numbers like 1234/B-2015), PLD/SCMR/PCrLJ/YLR/MLD citations, decision dates, paragraphs, pages, quotations, or URLs. If an exact case number, decision date, or paragraph/page is not directly observed in a retrieved document or uploaded PDF, state "Not confirmed in retrieved sources".
4. For every judgment, provide: caseTitle, court, caseNumber, decisionDate, reportedCitation, relevantParagraphOrPage, legalProposition, authorityStatus ("BINDING" | "PERSUASIVE" | "STATUTORY" | "COMPARATIVE" | "POTENTIALLY OUTDATED" | "OVERRULED"), statusRationale, overruledEvidenceNote (leave "" unless actually overruled in retrieved text — never write "N/A"), sourceLink (ONLY observed specific judgment/document URLs, never portal root homepages), verificationStatus ("VERIFIED" | "PARTIALLY VERIFIED" | "UNVERIFIED" | "NOT FOUND"), verificationNote.
5. NEVER claim a precedent is OVERRULED without explicit evidence from retrieved or uploaded text.
6. Compare multiple legal authorities where relevant and clearly highlight gaps or official portal access limitations.
7. ${
    req.includeUrdu
      ? 'Include a concise formal Urdu summary in "urduSummary".'
      : 'Set "urduSummary" to "".'
  }

Return ONLY a valid JSON object (no conversational wrapper) with keys:
{
  "executiveSummary": string,
  "legalIssuesIdentified": string[],
  "statutoryFramework": string[],
  "authorityComparison": string[],
  "knowledgeGapsAndLimitations": string[],
  "urduSummary": string,
  "judgments": [
    {
      "caseTitle": string,
      "court": string,
      "caseNumber": string,
      "decisionDate": string,
      "reportedCitation": string,
      "relevantParagraphOrPage": string,
      "legalProposition": string,
      "authorityStatus": "BINDING" | "PERSUASIVE" | "STATUTORY" | "COMPARATIVE" | "POTENTIALLY OUTDATED" | "OVERRULED",
      "statusRationale": string,
      "overruledEvidenceNote": string,
      "sourceLink": string,
      "verificationStatus": "VERIFIED" | "PARTIALLY VERIFIED" | "UNVERIFIED" | "NOT FOUND",
      "verificationNote": string
    }
  ]
}`;

  const contextSections = [
    `RESEARCH QUESTION:\n${req.question.trim()}`,
    `TARGET JURISDICTION: ${req.jurisdiction}`,
    `RESEARCH MODE: ${req.mode}`,
    `GENERATED QUERIES:\n${generatedQueries.map((q, i) => `${i + 1}. ${q}`).join('\n')}`,
    openedDocuments.length > 0
      ? `OPENED TARGET URL RESULTS:\n${openedDocuments
          .map(
            (d) =>
              `- URL: ${d.url}\n  Accessible: ${d.accessible} (HTTP ${d.httpStatus ?? 'N/A'})\n  Title: ${d.title}\n  Note: ${d.note}${
                d.excerpt ? `\n  Excerpt: ${d.excerpt.slice(0, 700)}` : ''
              }`
          )
          .join('\n')}`
      : '',
    retrievedSources.length > 0
      ? `FREE PROVIDER / CATALOG MATCHES ALREADY OBSERVED:\n${retrievedSources
          .map((s) => `- ${s.title} | ${s.url}`)
          .join('\n')}`
      : '',
    uploadedPdfs.length > 0
      ? `ATTACHED UPLOADED KNOWLEDGE BASE PDF(S): ${uploadedPdfs
          .map((p) => `${p.title} (${p.version}, ${p.amendmentStatus})`)
          .join('; ')}. Extract exact wording and page references from attached PDFs only.`
      : 'No uploaded PDFs attached for this run.',
  ].filter(Boolean);

  const userContentParts: Array<Record<string, unknown>> = [
    { text: contextSections.join('\n\n') },
  ];
  for (const pdf of uploadedPdfs) {
    userContentParts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: pdf.base64Data,
      },
    });
  }

  let modelUsed: ChatModelId = PRIMARY_FREE_MODEL;
  let geminiResponse: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
  let geminiSearchQueries: string[] = [];
  let geminiSearchNote = '';
  let geminiSearchSucceeded = false;
  let geminiWebResultCount = 0;

  const tools: Array<Record<string, unknown>> = [{ googleSearch: {} }];
  if (targetUrls.length > 0) {
    tools.push({ urlContext: {} });
  }

  try {
    geminiResponse = await withTimeout(
      ai.models.generateContent({
        model: PRIMARY_FREE_MODEL,
        contents: [{ role: 'user', parts: userContentParts }],
        config: {
          systemInstruction,
          tools,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      18000,
      'Gemini Google Search Grounding'
    );

    const meta = geminiResponse.candidates?.[0]?.groundingMetadata;
    geminiSearchQueries = Array.isArray(meta?.webSearchQueries)
      ? meta.webSearchQueries.filter((q): q is string => typeof q === 'string')
      : [];
    const webChunks = extractWebGroundingChunks(meta?.groundingChunks);
    geminiWebResultCount = webChunks.length;
    webChunks.forEach(addSource);
    geminiSearchSucceeded = webChunks.length > 0 || geminiSearchQueries.length > 0;
    geminiSearchNote = geminiSearchSucceeded
      ? `Free-tier ${PRIMARY_FREE_MODEL} executed ${geminiSearchQueries.length} Google Search query(ies) and returned ${webChunks.length} grounded web link(s).`
      : `Free-tier ${PRIMARY_FREE_MODEL} responded without external web grounding chunks.`;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    geminiSearchNote =
      lower.includes('429') || lower.includes('resource_exhausted')
        ? `Free-tier Google Search grounding hit upstream 429 quota/rate limit. Switched to free fallback providers + ungrounded synthesis (${SECONDARY_FREE_MODEL}).`
        : lower.includes('timeout')
          ? `Free-tier Google Search grounding timed out after 18s. Switched to free fallback providers + ${SECONDARY_FREE_MODEL} synthesis.`
          : `Google Search grounding unavailable (${msg.slice(0, 120)}). Switched to free fallback synthesis.`;

    // Fall back to secondary free-tier model without paid billing or simulated search
    modelUsed = SECONDARY_FREE_MODEL;
    try {
      geminiResponse = await withTimeout(
        ai.models.generateContent({
          model: SECONDARY_FREE_MODEL,
          contents: [{ role: 'user', parts: userContentParts }],
          config: { systemInstruction },
        }),
        18000,
        'Gemini Secondary Free-Tier Synthesis'
      );
    } catch {
      modelUsed = PRIMARY_FREE_MODEL;
      geminiResponse = await withTimeout(
        ai.models.generateContent({
          model: PRIMARY_FREE_MODEL,
          contents: [{ role: 'user', parts: userContentParts }],
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        18000,
        'Gemini Primary Ungrounded Synthesis'
      );
    }
  }

  providerAttempts.unshift({
    providerId: 'gemini-google-search-free',
    providerLabel: `Gemini Google Search Grounding (${PRIMARY_FREE_MODEL} Free Tier)`,
    costTier: 'FREE_TIER',
    executed: true,
    succeeded: geminiSearchSucceeded,
    resultCount: geminiWebResultCount,
    note: geminiSearchNote,
  });

  workflowSteps.push({
    id: 'step-search',
    label: '3. External Search Execution',
    status: retrievedSources.length > 0 ? 'completed' : 'limited',
    detail: `Retrieved ${retrievedSources.length} unique URL(s) across configured free providers.`,
  });

  // Step 6: Open up to 2 newly discovered search URLs in parallel if not already opened
  const urlsToInspect = retrievedSources
    .map((s) => s.url)
    .filter((u) => !openedDocuments.some((d) => d.url === u))
    .slice(0, req.mode === 'Quick Legal Search' ? 1 : 2);

  const newlyOpened = await Promise.all(
    urlsToInspect.map((url) => readAccessibleUrlContent(url))
  );
  for (const opened of newlyOpened) {
    openedDocuments.push(opened);
    const matching = retrievedSources.find((s) => s.url === opened.url);
    if (matching) {
      matching.verifiedReachable = opened.accessible;
      matching.httpStatus = opened.httpStatus;
    }
  }

  workflowSteps.push({
    id: 'step-open-docs',
    label: '4. Webpage & PDF Inspection',
    status: openedDocuments.some((d) => d.accessible) || uploadedPdfs.length > 0 ? 'completed' : 'limited',
    detail:
      openedDocuments.length > 0
        ? `Inspected ${openedDocuments.length} external URL(s); ${openedDocuments.filter((d) => d.accessible).length} accessible (HTTP 200). Uploaded KB PDFs attached: ${uploadedPdfs.length}.`
        : `No external URLs opened; uploaded KB PDFs attached: ${uploadedPdfs.length}.`,
  });

  const rawText = geminiResponse?.text ?? '';
  const parsed = extractJsonObject(rawText);

  const rawJudgments = Array.isArray(parsed?.judgments) ? parsed!.judgments : [];
  const judgments = rawJudgments.map((item) => {
    const court = (item.court || 'Court Not Specified').trim();
    const binding = classifyAuthorityBinding(court);
    const candidate = {
      caseTitle: (item.caseTitle || 'Case Title Not Provided').trim(),
      court,
      caseNumber: (item.caseNumber || 'Not stated').trim(),
      decisionDate: (item.decisionDate || 'Date not stated').trim(),
      reportedCitation: (item.reportedCitation || 'Unreported / Not stated').trim(),
      relevantParagraphOrPage: (item.relevantParagraphOrPage || 'Not specified').trim(),
      legalProposition: (item.legalProposition || 'Proposition not specified.').trim(),
      authorityStatus: item.authorityStatus || binding.authorityType,
      statusRationale: (item.statusRationale || binding.rationale).trim(),
      overruledEvidenceNote: item.overruledEvidenceNote?.trim() || undefined,
      sourceLink: (item.sourceLink || '').trim(),
      verificationStatus: item.verificationStatus || 'UNVERIFIED',
      verificationNote: (item.verificationNote || '').trim(),
    };
    return reconcileSearchAgentJudgment(
      candidate,
      retrievedSources,
      openedDocuments,
      uploadedPdfs.length,
      { liveSearchSucceeded: geminiSearchSucceeded }
    );
  });

  workflowSteps.push({
    id: 'step-compare-verify',
    label: '5. Authority Comparison & Verification Gate',
    status: judgments.some((j) => j.verificationStatus === 'VERIFIED') ? 'completed' : 'limited',
    detail: `Evaluated ${judgments.length} cited judgment(s)/authority(ies) against retrieved sources.`,
  });

  const gaps = ensureStringList(parsed?.knowledgeGapsAndLimitations, []);
  if (!geminiSearchSucceeded) {
    gaps.unshift(geminiSearchNote);
  }
  if (!retrievedSources.some((s) => s.isOfficialPakistanSource && s.verifiedReachable)) {
    gaps.push(
      'Direct official Pakistan repository pages (pakistancode.gov.pk / punjablaws.gov.pk / lhc.gov.pk / supremecourt.gov.pk) were either unreached or blocked automated server fetches; inspect certified texts directly in your browser.'
    );
  }
  if (uploadedPdfs.length === 0 && req.includeUploadedKbPdfs) {
    gaps.push(
      'Uploaded Knowledge Base PDFs were enabled, but no PDF documents have been uploaded yet in the Legal Knowledge Base module.'
    );
  }

  workflowSteps.push({
    id: 'step-report',
    label: '6. Structured Research Report Assembly',
    status: 'completed',
    detail: `Compiled report with ${retrievedSources.length} clickable source(s) and ${judgments.length} authority entry(ies).`,
  });

  return {
    id: crypto.randomUUID(),
    question: req.question.trim(),
    jurisdiction: req.jurisdiction,
    mode: req.mode,
    generatedAtIso: new Date().toISOString(),
    modelUsed,
    freeTierOnly: true,

    workflowSteps,
    generatedQueries: Array.from(new Set([...generatedQueries, ...geminiSearchQueries])),
    providerAttempts,
    retrievedSources,
    openedDocuments,
    uploadedKbDocsConsulted: uploadedPdfs.map((p) => ({
      id: p.id,
      title: p.title,
      version: p.version,
      authenticityStatus: p.authenticityStatus,
      amendmentStatus: p.amendmentStatus,
    })),

    executiveSummary:
      parsed?.executiveSummary?.trim() ||
      (rawText ? rawText.slice(0, 2500) : 'No research summary returned.'),
    legalIssuesIdentified: ensureStringList(parsed?.legalIssuesIdentified, [req.question.trim()]),
    statutoryFramework: ensureStringList(parsed?.statutoryFramework, [
      'No primary statutory provisions retrieved directly; confirm current wording on pakistancode.gov.pk / punjablaws.gov.pk.',
    ]),
    judgments,
    authorityComparison: ensureStringList(parsed?.authorityComparison, [
      'Distinguish binding Supreme Court (Art. 189) and Lahore High Court (Art. 201) precedent from persuasive High Court and comparative authorities.',
    ]),
    knowledgeGapsAndLimitations: Array.from(new Set(gaps)),
    urduSummary: req.includeUrdu ? parsed?.urduSummary?.trim() || undefined : undefined,
  };
}

export async function runSearchAgentFollowUp(params: {
  report: SearchAgentReport;
  history: SearchAgentFollowUpTurn[];
  question: string;
}): Promise<{
  reply: string;
  retrievedSources: GroundedSourceChunk[];
  limitationNote?: string;
}> {
  const ai = getAiClient();
  const reportSummary = [
    `ORIGINAL RESEARCH QUESTION: ${params.report.question}`,
    `JURISDICTION: ${params.report.jurisdiction} · MODE: ${params.report.mode}`,
    `EXECUTIVE SUMMARY: ${params.report.executiveSummary}`,
    `STATUTES: ${params.report.statutoryFramework.join('; ')}`,
    `JUDGMENTS: ${params.report.judgments
      .map(
        (j) =>
          `${j.caseTitle} (${j.reportedCitation}, ${j.court}) [${j.verificationStatus}] — ${j.legalProposition}`
      )
      .join(' | ')}`,
    `RETRIEVED SOURCES: ${params.report.retrievedSources.map((s) => s.url).join(', ') || 'None'}`,
  ].join('\n');

  const historyTurns = params.history.slice(-10).map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));

  const systemInstruction = `You are HASSAN'S AI SEARCH AGENT answering a follow-up question anchored strictly to the completed legal research report below.
Never invent citations, case numbers, dates, or URLs. Distinguish verified retrieved sources from unverified propositions.

[ACTIVE SEARCH AGENT REPORT CONTEXT]
${reportSummary}`;

  let response;
  let limitationNote: string | undefined;
  let retrievedSources: GroundedSourceChunk[] = [];

  try {
    response = await withTimeout(
      ai.models.generateContent({
        model: PRIMARY_FREE_MODEL,
        contents: [...historyTurns, { role: 'user', parts: [{ text: params.question.trim() }] }],
        config: {
          systemInstruction,
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      }),
      16000,
      'Search Agent Follow-Up'
    );
    retrievedSources = extractWebGroundingChunks(
      response.candidates?.[0]?.groundingMetadata?.groundingChunks
    );
  } catch {
    limitationNote =
      'Live Google Search grounding unavailable during follow-up; answer is grounded in the active report context and general free-tier model reasoning.';
    response = await withTimeout(
      ai.models.generateContent({
        model: SECONDARY_FREE_MODEL,
        contents: [...historyTurns, { role: 'user', parts: [{ text: params.question.trim() }] }],
        config: { systemInstruction },
      }),
      16000,
      'Search Agent Follow-Up Fallback'
    );
  }

  return {
    reply: (response.text ?? '').trim() || 'No follow-up response generated.',
    retrievedSources,
    limitationNote,
  };
}
