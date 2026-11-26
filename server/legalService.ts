import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import crypto from 'node:crypto';
import type {
  ChatModelId,
  GroundedSourceChunk,
  LegalAuthority,
  LegalChatRequest,
  LegalChatResponse,
  LegalResearchRequest,
  MapsGroundingRequest,
  MapsGroundingResponse,
  StructuredLegalReport,
  UrlVerificationResult,
} from '../src/types/legal';
import {
  classifyAuthorityBinding,
  decodeBasicHtmlEntities,
  extractDomain,
  extractMapsGroundingPlaces,
  extractWebGroundingChunks,
  isOfficialPakistanDomain,
  isSafeHttpUrl,
  reconcileAuthorityVerification,
} from '../src/lib/legalValidation';
import { getModuleConfig } from '../src/lib/modules';

const MODEL_NAME = 'gemini-4-hydrogen';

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

/**
 * Verifies reachability of an official Pakistan legal repository URL.
 * Strictly restricted to allowlisted official Pakistan domains to prevent SSRF.
 */
export async function verifyOfficialUrl(rawUrl: string): Promise<UrlVerificationResult> {
  const trimmed = rawUrl.trim();
  if (!isSafeHttpUrl(trimmed)) {
    return {
      url: trimmed,
      allowedOfficialDomain: false,
      domain: '',
      reachable: false,
      httpStatus: null,
      pageTitle: null,
      note: 'URL rejected: must be a public http(s) URL.',
    };
  }

  const domain = extractDomain(trimmed);
  const allowedOfficialDomain = isOfficialPakistanDomain(trimmed);

  if (!allowedOfficialDomain) {
    return {
      url: trimmed,
      allowedOfficialDomain: false,
      domain,
      reachable: false,
      httpStatus: null,
      pageTitle: null,
      note: `Direct server fetch is restricted to official Pakistan legal repositories (pakistancode.gov.pk, punjablaws.gov.pk, supremecourt.gov.pk, lhc.gov.pk).`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(trimmed, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'HassanLegalResearchDesk/1.0',
        Accept: 'text/html,application/pdf,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });

    // If redirected, check redirect location stays on allowlisted domain
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') || '';
      return {
        url: trimmed,
        allowedOfficialDomain: true,
        domain,
        reachable: true,
        httpStatus: response.status,
        pageTitle: null,
        note: `Official host responded with redirect (${response.status}) to ${location ? extractDomain(location) || 'relative path' : 'another path'}.`,
      };
    }

    const contentType = response.headers.get('content-type') || '';
    let pageTitle: string | null = null;
    if (contentType.includes('text/html')) {
      const text = (await response.text()).slice(0, 32768);
      const match = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (match && match[1]) {
        pageTitle = decodeBasicHtmlEntities(match[1].replace(/\s+/g, ' ').trim()).slice(0, 180);
      }
    } else if (contentType.includes('pdf')) {
      pageTitle = 'Official PDF Document';
    }

    return {
      url: trimmed,
      allowedOfficialDomain: true,
      domain,
      reachable: response.ok,
      httpStatus: response.status,
      pageTitle,
      note: response.ok
        ? `Official repository reachable (HTTP ${response.status}).`
        : `Official repository returned HTTP ${response.status}.`,
    };
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : 'Network timeout or connection failure';
    const causeCode =
      err instanceof Error &&
      typeof (err as { cause?: { code?: unknown } }).cause?.code === 'string'
        ? (err as { cause: { code: string } }).cause.code
        : '';
    const detail = causeCode ? `${baseMsg}: ${causeCode}` : baseMsg;
    return {
      url: trimmed,
      allowedOfficialDomain: true,
      domain,
      reachable: false,
      httpStatus: null,
      pageTitle: null,
      note: `Could not directly fetch official host from server (${detail}).`,
    };
  } finally {
    clearTimeout(timer);
  }
}

interface RawGeminiReportPayload {
  officialAccessLimitations?: string[];
  establishedFacts?: string[];
  allegations?: string[];
  disputedFacts?: string[];
  legalIssues?: string[];
  applicableLaw?: string[];
  prosecutionArguments?: string[];
  defenceArguments?: string[];
  aiLegalAnalysis?: string;
  recommendations?: string[];
  draftTitle?: string;
  draftOrPreparationText?: string;
  urduExplanation?: string;
  authorities?: Array<{
    court?: string;
    caseTitle?: string;
    decisionDate?: string;
    citation?: string;
    authorityType?: 'BINDING' | 'PERSUASIVE' | 'STATUTORY';
    bindingRationale?: string;
    legalProposition?: string;
    sourceLink?: string;
    verificationStatus?: 'VERIFIED' | 'PARTIALLY VERIFIED' | 'UNVERIFIED' | 'NOT FOUND';
    verificationNote?: string;
  }>;
}

function extractJsonObject(rawText: string): RawGeminiReportPayload | null {
  const cleaned = rawText.trim();
  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : cleaned;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as RawGeminiReportPayload;
  } catch {
    return null;
  }
}

function ensureStringArray(val: unknown, fallback: string[]): string[] {
  if (!Array.isArray(val)) return fallback;
  const filtered = val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);
  return filtered.length > 0 ? filtered : fallback;
}

export async function runLegalResearch(
  req: LegalResearchRequest
): Promise<StructuredLegalReport> {
  const ai = getAiClient();
  const moduleConfig = getModuleConfig(req.moduleId);

  let directUrlVerification: UrlVerificationResult | null = null;
  const citationOrUrl = (req.citationOrUrlToVerify || '').trim();
  const hasPublicUrl = Boolean(citationOrUrl && /^https?:\/\//i.test(citationOrUrl) && isSafeHttpUrl(citationOrUrl));

  if (hasPublicUrl) {
    directUrlVerification = await verifyOfficialUrl(citationOrUrl);
  }

  const systemInstruction = `You are a senior Pakistani Criminal Law Research Engine assisting a practising Advocate in the Punjab District Judiciary, Lahore High Court, and Supreme Court of Pakistan.

NON-NEGOTIABLE RULES (ANTI-HALLUCINATION & EPISTEMIC HONESTY):
1. Default Jurisdiction: Pakistan, specifically Punjab District Judiciary (Magistrate Sec. 30 / Judicial Magistrate, Additional Sessions Judge / Sessions Court, Special Courts CNSA/ATC/PECA, Lahore High Court, Supreme Court of Pakistan). Focus strictly on criminal litigation.
2. Source Priority:
   - Official Pakistan Code (pakistancode.gov.pk) for federal criminal statutes (PPC 1860, CrPC 1898, QSO 1984, CNSA 1997, PECA 2016, Arms/Explosives).
   - Punjab Government Legislation & Punjab Gazette (punjablaws.gov.pk) for Punjab provincial statutes & amendments.
   - Supreme Court of Pakistan (supremecourt.gov.pk) — BINDING nationwide under Article 189.
   - Lahore High Court (lhc.gov.pk / sys.lhc.gov.pk) — BINDING on Punjab District Judiciary under Article 201.
   - Other High Courts (SHC, PHC, BHC, IHC) — PERSUASIVE only in Punjab.
3. NEVER invent statutes, amendments, case titles, PLD/SCMR/PCrLJ/YLR/MLD/CLD citations, decision dates, quotations, source URLs, or legal outcomes.
4. If you cannot find an exact verified judgment or statutory amendment via Google Search grounding, explicitly disclose the limitation in "officialAccessLimitations" and mark any unverified authority as "UNVERIFIED" or "NOT FOUND". Never fabricate a URL. Only include URLs actually observed in your search results or official repository lookup.
5. Strictly separate:
   - Established Facts (undisputed record facts from user input)
   - Allegations (claims in FIR/prosecution case)
   - Disputed Facts (contested factual issues requiring trial/evidence)
   - Legal Issues
   - Applicable Law
   - Prosecution Arguments
   - Defence Arguments
   - AI Legal Analysis (clearly framed as analytical synthesis, not primary authority)
   - Recommendations
6. For Legal Drafting or Courtroom Preparation or Bail Strategy, provide structured court-ready text in "draftOrPreparationText" with [BLANK PLACEHOLDER] markers where record particulars are absent—NEVER invent case numbers, judge names, or fake citations inside a draft.
7. ${req.includeUrdu ? 'You MUST include a clear, formal legal explanation in Urdu script inside "urduExplanation" summarizing the legal position, key issues, and next steps for the advocate/client.' : 'Set "urduExplanation" to "".'}

OUTPUT FORMAT:
Return ONLY a single valid JSON object (no conversational text outside JSON) with these exact keys:
{
  "officialAccessLimitations": string[],
  "establishedFacts": string[],
  "allegations": string[],
  "disputedFacts": string[],
  "legalIssues": string[],
  "applicableLaw": string[],
  "prosecutionArguments": string[],
  "defenceArguments": string[],
  "aiLegalAnalysis": string,
  "recommendations": string[],
  "draftTitle": string,
  "draftOrPreparationText": string,
  "urduExplanation": string,
  "authorities": [
    {
      "court": string,
      "caseTitle": string,
      "decisionDate": string,
      "citation": string,
      "authorityType": "BINDING" | "PERSUASIVE" | "STATUTORY",
      "bindingRationale": string,
      "legalProposition": string,
      "sourceLink": string,
      "verificationStatus": "VERIFIED" | "PARTIALLY VERIFIED" | "UNVERIFIED" | "NOT FOUND",
      "verificationNote": string
    }
  ]
}`;

  const promptParts = [
    `ACTIVE MODULE: ${moduleConfig.title} (${moduleConfig.description})`,
    `MATTER TITLE: ${req.matterTitle}`,
    `TARGET FORUM: ${req.forum}`,
    `OFFENCE / STATUTORY SECTIONS: ${req.offenceSections || 'Not specified'}`,
    req.draftingReliefType ? `DRAFTING RELIEF TYPE: ${req.draftingReliefType}` : '',
    citationOrUrl ? `CITATION OR URL TO VERIFY: ${citationOrUrl}` : '',
    directUrlVerification
      ? `SERVER URL CHECK RESULT: ${JSON.stringify(directUrlVerification)}`
      : '',
    `CASE FACTS / RECORD SUMMARY:\n${req.factsAndContext}`,
    `SPECIFIC LEGAL QUESTIONS / GOALS:\n${req.specificQuestions}`,
    `LANGUAGE REQUEST: ${req.includeUrdu ? 'English legal analysis + Urdu explanation requested.' : 'English legal analysis only.'}`,
    `SEARCH GUIDANCE: Use Google Search to locate official statutory provisions on pakistancode.gov.pk / punjablaws.gov.pk and reported or official judgments from supremecourt.gov.pk / lhc.gov.pk. Only cite authorities whose existence you can support; otherwise mark verificationStatus as UNVERIFIED or NOT FOUND and disclose limitations.`,
  ].filter(Boolean);

  const tools: Array<Record<string, unknown>> = [{ googleSearch: {} }];
  if (hasPublicUrl) {
    tools.push({ urlContext: {} });
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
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

  async function generateWithRetry(
    model: string,
    useTools: boolean
  ) {
    const maxAttempts = 2;
    let lastErr: unknown;
    const config: Record<string, unknown> = { systemInstruction };
    if (useTools) {
      config.tools = tools;
    }
    if (model === MODEL_NAME) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await withTimeout(
          ai.models.generateContent({
            model,
            contents: promptParts.join('\n\n'),
            config,
          }),
          18000,
          `LegalResearch(${model})`
        );
      } catch (err) {
        lastErr = err;
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        const isTransient = msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand');
        if (isTransient && attempt < maxAttempts) {
          await sleep(600 * attempt);
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  let response;
  let searchToolBlockedNote: string | null = null;

  try {
    response = await generateWithRetry(MODEL_NAME, true);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (
      lower.includes('429') ||
      lower.includes('resource_exhausted') ||
      lower.includes('grounding') ||
      lower.includes('timeout')
    ) {
      searchToolBlockedNote =
        'Live Google Search grounding could not be executed due to upstream API quota, rate limits, or timeout. No web search was performed; all authorities below remain UNVERIFIED until checked directly on official repositories.';
      if (lower.includes('timeout')) {
        response = await generateWithRetry('gemini-3.1-flash-lite', false);
      } else {
        try {
          response = await generateWithRetry(MODEL_NAME, false);
        } catch (innerErr) {
          const innerLower = (innerErr instanceof Error ? innerErr.message : String(innerErr)).toLowerCase();
          if (
            innerLower.includes('429') ||
            innerLower.includes('resource_exhausted') ||
            innerLower.includes('503') ||
            innerLower.includes('unavailable') ||
            innerLower.includes('high demand') ||
            innerLower.includes('timeout')
          ) {
            response = await generateWithRetry('gemini-3.1-flash-lite', false);
          } else {
            throw innerErr;
          }
        }
      }
    } else if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
      // Try secondary free-tier model with search grounding, then without grounding if quota blocks search
      try {
        response = await generateWithRetry('gemini-3.1-flash-lite', true);
      } catch (liteErr) {
        const liteLower = (liteErr instanceof Error ? liteErr.message : String(liteErr)).toLowerCase();
        if (
          liteLower.includes('429') ||
          liteLower.includes('resource_exhausted') ||
          liteLower.includes('grounding') ||
          liteLower.includes('timeout')
        ) {
          searchToolBlockedNote =
            'Live Google Search grounding could not be executed due to upstream API quota, rate limits, or timeout. No web search was performed; all authorities below remain UNVERIFIED until checked directly on official repositories.';
          response = await generateWithRetry('gemini-3.1-flash-lite', false);
        } else {
          throw liteErr;
        }
      }
    } else {
      throw err;
    }
  }

  const rawText = response.text ?? '';
  const parsed = extractJsonObject(rawText);

  // Extract genuine Google Search grounding chunks & queries from Gemini response
  const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
  const searchQueries: string[] = Array.isArray(groundingMetadata?.webSearchQueries)
    ? groundingMetadata.webSearchQueries.filter((q): q is string => typeof q === 'string')
    : [];

  const rawChunks = Array.isArray(groundingMetadata?.groundingChunks)
    ? groundingMetadata.groundingChunks
    : [];

  const retrievedSources: GroundedSourceChunk[] = [];
  const seenUrls = new Set<string>();

  if (directUrlVerification && isSafeHttpUrl(directUrlVerification.url)) {
    seenUrls.add(directUrlVerification.url);
    retrievedSources.push({
      title: directUrlVerification.pageTitle || `Direct Check: ${directUrlVerification.domain}`,
      url: directUrlVerification.url,
      domain: directUrlVerification.domain,
      isOfficialPakistanSource: directUrlVerification.allowedOfficialDomain,
      verifiedReachable: directUrlVerification.reachable,
      httpStatus: directUrlVerification.httpStatus,
    });
  }

  for (const chunk of rawChunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } })?.web;
    if (web?.uri && isSafeHttpUrl(web.uri) && !seenUrls.has(web.uri)) {
      seenUrls.add(web.uri);
      retrievedSources.push({
        title: (web.title || extractDomain(web.uri) || 'Web Source').trim(),
        url: web.uri,
        domain: extractDomain(web.uri),
        isOfficialPakistanSource: isOfficialPakistanDomain(web.uri),
      });
    }
  }

  const limitations = ensureStringArray(parsed?.officialAccessLimitations, []);
  if (searchToolBlockedNote) {
    limitations.unshift(searchToolBlockedNote);
  }
  if (retrievedSources.length === 0) {
    limitations.push(
      'Live web grounding did not return direct official links from Pakistan Code, Punjab Laws, Supreme Court, or Lahore High Court for this query. Verify all cited statutes and precedents manually on official repositories.'
    );
  } else if (!retrievedSources.some((s) => s.isOfficialPakistanSource)) {
    limitations.push(
      'Retrieved web sources did not include a direct official .gov.pk repository document; treat secondary summaries with caution and inspect official gazettes/judgments.'
    );
  }
  if (directUrlVerification && !directUrlVerification.reachable) {
    limitations.push(directUrlVerification.note);
  }

  const rawAuthorities = Array.isArray(parsed?.authorities) ? parsed!.authorities : [];
  const authorities: LegalAuthority[] = rawAuthorities.map((item) => {
    const court = (item.court || 'Court Not Specified').trim();
    const binding = classifyAuthorityBinding(court);
    const candidate: LegalAuthority = {
      court,
      caseTitle: (item.caseTitle || 'Title Not Provided').trim(),
      decisionDate: (item.decisionDate || 'Date Not Available').trim(),
      citation: (item.citation || 'Citation Not Available').trim(),
      authorityType: item.authorityType || binding.authorityType,
      bindingRationale: (item.bindingRationale || binding.rationale).trim(),
      legalProposition: (item.legalProposition || 'Proposition not specified.').trim(),
      sourceLink: (item.sourceLink || '').trim(),
      verificationStatus: item.verificationStatus || 'UNVERIFIED',
      verificationNote: (item.verificationNote || '').trim(),
    };
    return reconcileAuthorityVerification(candidate, retrievedSources, directUrlVerification);
  });

  const report: StructuredLegalReport = {
    id: crypto.randomUUID(),
    moduleId: req.moduleId,
    moduleTitle: moduleConfig.title,
    matterTitle: req.matterTitle.trim(),
    forum: req.forum,
    jurisdiction: 'Pakistan — Punjab District Judiciary',
    offenceSections: req.offenceSections.trim(),
    generatedAtIso: new Date().toISOString(),
    urduRequested: req.includeUrdu,

    searchExecuted: searchQueries.length > 0 || retrievedSources.length > 0,
    searchQueries,
    retrievedSources,
    officialAccessLimitations: Array.from(new Set(limitations)),

    establishedFacts: ensureStringArray(parsed?.establishedFacts, [
      'No undisputed record facts were separated; verify against certified judicial record.',
    ]),
    allegations: ensureStringArray(parsed?.allegations, [
      'Refer to FIR / complaint allegations submitted in the research brief.',
    ]),
    disputedFacts: ensureStringArray(parsed?.disputedFacts, [
      'Factual truth of allegations remains subject to investigation and evidence at trial.',
    ]),
    legalIssues: ensureStringArray(parsed?.legalIssues, [
      req.specificQuestions.trim(),
    ]),
    applicableLaw: ensureStringArray(parsed?.applicableLaw, [
      req.offenceSections.trim() || 'Relevant provisions of PPC 1860, CrPC 1898, and QSO 1984.',
    ]),
    prosecutionArguments: ensureStringArray(parsed?.prosecutionArguments, [
      'State/complainant submissions rely on FIR version and statutory presumptions where applicable.',
    ]),
    defenceArguments: ensureStringArray(parsed?.defenceArguments, [
      'Defence challenges sufficiency, delay, and evidentiary corroboration.',
    ]),
    aiLegalAnalysis:
      parsed?.aiLegalAnalysis?.trim() ||
      (rawText
        ? `Structured parsing fallback — raw model output:\n\n${rawText}`
        : 'No analysis returned.'),
    recommendations: ensureStringArray(parsed?.recommendations, [
      'Verify certified copies of FIR, MLC/PMR, and 173 CrPC challan before filing.',
    ]),

    draftTitle: parsed?.draftTitle?.trim() || undefined,
    draftOrPreparationText: parsed?.draftOrPreparationText?.trim() || undefined,
    urduExplanation: req.includeUrdu ? parsed?.urduExplanation?.trim() || undefined : undefined,

    authorities,
  };

  return report;
}

export async function generateUrduExplanationForReport(
  report: StructuredLegalReport
): Promise<string> {
  const ai = getAiClient();

  const systemInstruction = `You are a senior Pakistani Criminal Law expert assisting an advocate in Punjab, Pakistan.
Translate and explain the provided English legal research analysis into clear, formal Pakistani legal Urdu (اردو).
STRICT RULES:
- Base the Urdu explanation ONLY on the provided English analysis sections below.
- Do NOT invent any new statutes, amendments, case citations, dates, or legal outcomes.
- Cover: Established Facts vs Allegations, Legal Issues, Applicable Law, Prosecution vs Defence posture, Legal Analysis, and Next Steps.
- Return ONLY the Urdu explanation text (no markdown headers, no JSON wrappers).`;

  const contents = [
    `MATTER: ${report.matterTitle}`,
    `FORUM: ${report.forum}`,
    `PROVISIONS: ${report.offenceSections || 'Not specified'}`,
    `ESTABLISHED FACTS:\n${report.establishedFacts.join('\n')}`,
    `ALLEGATIONS:\n${report.allegations.join('\n')}`,
    `DISPUTED FACTS:\n${report.disputedFacts.join('\n')}`,
    `LEGAL ISSUES:\n${report.legalIssues.join('\n')}`,
    `APPLICABLE LAW:\n${report.applicableLaw.join('\n')}`,
    `PROSECUTION ARGUMENTS:\n${report.prosecutionArguments.join('\n')}`,
    `DEFENCE ARGUMENTS:\n${report.defenceArguments.join('\n')}`,
    `AI LEGAL ANALYSIS:\n${report.aiLegalAnalysis}`,
    `RECOMMENDATIONS:\n${report.recommendations.join('\n')}`,
  ].join('\n\n');

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  async function callModel(model: string) {
    const config: Record<string, unknown> = { systemInstruction };
    if (model === MODEL_NAME) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await ai.models.generateContent({
          model,
          contents,
          config,
        });
      } catch (err) {
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        if ((msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand')) && attempt < 2) {
          await sleep(600);
          continue;
        }
        throw err;
      }
    }
    throw new Error('Failed to generate Urdu explanation.');
  }

  let response;
  try {
    response = await callModel(MODEL_NAME);
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    if (
      msg.includes('429') ||
      msg.includes('resource_exhausted') ||
      msg.includes('503') ||
      msg.includes('unavailable') ||
      msg.includes('high demand')
    ) {
      response = await callModel('gemini-3.1-flash-lite');
    } else {
      throw err;
    }
  }

  const urduText = (response.text ?? '').trim();
  if (!urduText) {
    throw new Error('Empty Urdu explanation returned by model.');
  }
  return urduText;
}

export async function runLegalChat(req: LegalChatRequest): Promise<LegalChatResponse> {
  const ai = getAiClient();
  const preferredModel: ChatModelId =
    req.model === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';

  const systemInstruction = `You are "Hassan's AI Legal Assistant", a senior Pakistani Criminal Litigation Research Assistant supporting a practising Advocate in Punjab, Pakistan (District Judiciary, Sessions/ASJ Courts, Special Courts CNSA/ATC/PECA, Lahore High Court, and Supreme Court of Pakistan).

STRICT RULES:
1. Scope: Criminal litigation in Pakistan, prioritizing Pakistan Code (PPC 1860, CrPC 1898, QSO 1984, CNSA 1997, PECA 2016), Punjab provincial statutes/notifications, Supreme Court judgments (Art. 189 binding), and Lahore High Court judgments (Art. 201 binding in Punjab).
2. Epistemic Honesty: NEVER invent statutes, amendments, case citations (PLD/SCMR/PCrLJ/YLR), decision dates, quotations, or URLs. If you do not have verified retrieved authority for a citation or recent amendment, explicitly state that verification on official repositories (pakistancode.gov.pk, punjablaws.gov.pk, supremecourt.gov.pk, lhc.gov.pk) is required.
3. Clearly separate retrieved sources / verified statutory provisions from your analytical commentary.
4. Distinguish binding authority (SC / LHC in Punjab) from persuasive authority (other High Courts).
5. ${
    req.includeUrdu
      ? 'Provide clear English legal reasoning followed by a concise Urdu summary (اردو خلاصہ) in Urdu script.'
      : 'Respond in clear, structured English legal prose tailored for courtroom advocacy.'
  }`;

  const sanitizedHistory = Array.isArray(req.history)
    ? req.history
        .slice(-16)
        .filter(
          (turn) =>
            (turn.role === 'user' || turn.role === 'model') &&
            typeof turn.text === 'string' &&
            turn.text.trim().length > 0
        )
        .map((turn) => ({
          role: turn.role,
          parts: [{ text: turn.text.trim() }],
        }))
    : [];

  const activeContextPrefix =
    req.activeMatterContext && req.activeMatterContext.trim()
      ? `[ACTIVE RESEARCH DESK MATTER CONTEXT]\n${req.activeMatterContext.trim().slice(0, 2500)}\n\n[ADVOCATE MESSAGE]\n`
      : '';

  const fullMessage = `${activeContextPrefix}${req.message.trim()}`;
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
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

  async function executeChat(model: ChatModelId, withSearch: boolean) {
    const config: Record<string, unknown> = { systemInstruction };
    if (withSearch) {
      config.tools = [{ googleSearch: {} }];
    }
    if (model === 'gemini-4-hydrogen') {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const chat = ai.chats.create({
          model,
          history: sanitizedHistory,
          config,
        });
        return await withTimeout(
          chat.sendMessage({ message: fullMessage }),
          16000,
          `Chat(${model})`
        );
      } catch (err) {
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        const isTransient = msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand');
        if (isTransient && attempt < 2) {
          await sleep(600);
          continue;
        }
        throw err;
      }
    }
    throw new Error('Chat request failed after retry.');
  }

  let response;
  let modelUsed: ChatModelId = preferredModel;
  let limitationNote: string | undefined;

  try {
    response = await executeChat(preferredModel, req.useGoogleSearch);
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    if (
      req.useGoogleSearch &&
      (msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('grounding') || msg.includes('timeout'))
    ) {
      limitationNote =
        'Live Google Search grounding was unavailable or timed out due to upstream API limits. Reply below reflects ungrounded model knowledge only—verify all citations on official repositories.';
      try {
        response = await executeChat(preferredModel, false);
      } catch (innerErr) {
        const innerMsg = (innerErr instanceof Error ? innerErr.message : String(innerErr)).toLowerCase();
        if (
          innerMsg.includes('429') ||
          innerMsg.includes('resource_exhausted') ||
          innerMsg.includes('503') ||
          innerMsg.includes('unavailable') ||
          innerMsg.includes('high demand') ||
          innerMsg.includes('timeout')
        ) {
          modelUsed = 'gemini-3.1-flash-lite';
          response = await executeChat('gemini-3.1-flash-lite', false);
        } else {
          throw innerErr;
        }
      }
    } else if (
      msg.includes('429') ||
      msg.includes('resource_exhausted') ||
      msg.includes('503') ||
      msg.includes('unavailable') ||
      msg.includes('high demand') ||
      msg.includes('timeout')
    ) {
      modelUsed = 'gemini-3.1-flash-lite';
      try {
        response = await executeChat('gemini-3.1-flash-lite', req.useGoogleSearch);
      } catch (liteErr) {
        const liteMsg = (liteErr instanceof Error ? liteErr.message : String(liteErr)).toLowerCase();
        if (
          req.useGoogleSearch &&
          (liteMsg.includes('429') || liteMsg.includes('resource_exhausted') || liteMsg.includes('grounding') || liteMsg.includes('timeout'))
        ) {
          limitationNote =
            'Live Google Search grounding was unavailable or timed out due to upstream API limits. Reply below reflects ungrounded model knowledge only.';
          response = await executeChat('gemini-3.1-flash-lite', false);
        } else {
          throw liteErr;
        }
      }
    } else {
      throw err;
    }
  }

  const reply = (response.text ?? '').trim();
  if (!reply) {
    throw new Error('The assistant returned an empty reply.');
  }

  const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
  const searchQueries: string[] = Array.isArray(groundingMetadata?.webSearchQueries)
    ? groundingMetadata.webSearchQueries.filter((q): q is string => typeof q === 'string')
    : [];
  const retrievedSources = extractWebGroundingChunks(groundingMetadata?.groundingChunks);
  const searchExecuted = searchQueries.length > 0 || retrievedSources.length > 0;

  if (req.useGoogleSearch && !searchExecuted && !limitationNote) {
    limitationNote =
      'Google Search grounding did not return external web links for this turn. Verify cited provisions directly against official Pakistan Code / Court portals.';
  }

  return {
    reply,
    modelUsed,
    searchExecuted,
    searchQueries,
    retrievedSources,
    limitationNote,
  };
}

export async function runMapsGrounding(
  req: MapsGroundingRequest
): Promise<MapsGroundingResponse> {
  const ai = getAiClient();

  const latitude =
    typeof req.latitude === 'number' && Number.isFinite(req.latitude)
      ? req.latitude
      : 31.5546; // Lahore High Court / Punjab default
  const longitude =
    typeof req.longitude === 'number' && Number.isFinite(req.longitude)
      ? req.longitude
      : 74.3239;
  const label = (req.locationLabel || 'Lahore, Punjab (Default)').trim();

  const systemInstruction = `You are a Pakistan Legal Jurisdiction & Court Location Assistant helping an advocate in Punjab, Pakistan locate courts, judicial complexes, police stations, forensic agencies (PFSA), bar councils, and public legal offices.
Use Google Maps grounding accurately. Return concise, structured Markdown describing the relevant locations, addresses, and practical court/jurisdiction notes. Never invent addresses or phone numbers not observed in Maps grounding results.`;

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  async function callMaps(model: string) {
    const config: Record<string, unknown> = {
      systemInstruction,
      tools: [{ googleMaps: {} }],
      toolConfig: {
        retrievalConfig: {
          latLng: {
            latitude,
            longitude,
          },
        },
      },
    };
    if (model === MODEL_NAME) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await ai.models.generateContent({
          model,
          contents: req.query.trim(),
          config,
        });
      } catch (err) {
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        if ((msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand')) && attempt < 2) {
          await sleep(600);
          continue;
        }
        throw err;
      }
    }
    throw new Error('Google Maps grounding request failed.');
  }

  let response;
  try {
    response = await callMaps(MODEL_NAME);
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    if (msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand')) {
      response = await callMaps('gemini-3.1-flash-lite');
    } else {
      throw err;
    }
  }

  const markdownText = (response.text ?? '').trim();
  const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  const places = extractMapsGroundingPlaces(rawChunks);

  return {
    query: req.query.trim(),
    locationUsed: {
      latitude,
      longitude,
      label,
    },
    markdownText:
      markdownText ||
      (places.length > 0
        ? 'Google Maps returned the grounded locations listed below.'
        : 'No location details were returned by Google Maps grounding for this query.'),
    places,
    generatedAtIso: new Date().toISOString(),
  };
}

