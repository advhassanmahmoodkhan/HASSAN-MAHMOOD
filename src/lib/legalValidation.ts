import type {
  AuthorityBindingType,
  ChatModelId,
  GroundedSourceChunk,
  KnowledgeFilterState,
  KnowledgePdfDocument,
  KnowledgeSourceInput,
  KnowledgeSourceRecord,
  LegalAuthority,
  LegalChatRequest,
  LegalResearchRequest,
  MapsGroundedPlace,
  MapsGroundingRequest,
  MapsReviewSnippet,
  OpenedDocumentSummary,
  SearchAgentJudgment,
  SearchAgentJurisdiction,
  SearchAgentMode,
  SearchAgentReport,
  SearchAgentRequest,
  SearchAuthorityStatus,
  StructuredLegalReport,
  VerificationChecklistItem,
  VerificationStatus,
} from '../types/legal';

export const OFFICIAL_PAKISTAN_DOMAINS = [
  'pakistancode.gov.pk',
  'punjablaws.gov.pk',
  'punjab.gov.pk',
  'pitb.gov.pk',
  'punjabpolice.gov.pk',
  'pcps.punjab.gov.pk',
  'supremecourt.gov.pk',
  'lhc.gov.pk',
  'sys.lhc.gov.pk',
  'na.gov.pk',
  'senate.gov.pk',
  'molaw.gov.pk',
  'ljcp.gov.pk',
  'federalshariatcourt.gov.pk',
] as const;

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function isOfficialPakistanDomain(rawUrl: string): boolean {
  const domain = extractDomain(rawUrl);
  if (!domain) return false;
  return OFFICIAL_PAKISTAN_DOMAINS.some(
    (allowed) => domain === allowed || domain.endsWith(`.${allowed}`)
  );
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    // Block loopback, localhost, link-local metadata, and private IPv4 ranges
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateResearchRequest(req: LegalResearchRequest): ValidationResult {
  const errors: string[] = [];
  if (!req.matterTitle || req.matterTitle.trim().length < 3) {
    errors.push('Matter title must be at least 3 characters.');
  }
  if (!req.factsAndContext || req.factsAndContext.trim().length < 15) {
    errors.push('Provide at least 15 characters of case facts or statutory context.');
  }
  if (!req.specificQuestions || req.specificQuestions.trim().length < 10) {
    errors.push('Specify the legal question or verification goal (at least 10 characters).');
  }
  if (req.moduleId === 'judgment_verification') {
    const target = (req.citationOrUrlToVerify ?? '').trim();
    if (!target) {
      errors.push('Judgment Verification requires a citation, case title, or official URL.');
    } else if (/^https?:\/\//i.test(target) && !isSafeHttpUrl(target)) {
      errors.push('Provided URL must be a valid public http(s) URL.');
    }
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Classifies binding vs persuasive authority for courts in Punjab, Pakistan.
 * - Supreme Court of Pakistan: BINDING (Art. 189 Constitution of Pakistan)
 * - Lahore High Court: BINDING on Punjab District Judiciary (Art. 201)
 * - Federal Shariat Court: BINDING within Hudood/constitutional jurisdiction (Art. 203GG)
 * - Statutes / Acts / Ordinances: STATUTORY
 * - Other High Courts (SHC, PHC, BHC, IHC) or foreign courts: PERSUASIVE in Punjab
 */
export function classifyAuthorityBinding(courtName: string): {
  authorityType: AuthorityBindingType;
  rationale: string;
} {
  const normalized = courtName.toLowerCase();
  if (
    normalized.includes('statute') ||
    normalized.includes('act') ||
    normalized.includes('code') ||
    normalized.includes('ordinance') ||
    normalized.includes('gazette') ||
    normalized.includes('parliament') ||
    normalized.includes('provincial assembly')
  ) {
    return {
      authorityType: 'STATUTORY',
      rationale: 'Primary enacted legislation / statutory instrument.',
    };
  }
  if (normalized.includes('supreme court of pakistan') || normalized.includes('scmr')) {
    return {
      authorityType: 'BINDING',
      rationale: 'Binding on all courts in Pakistan under Article 189 of the Constitution.',
    };
  }
  if (normalized.includes('lahore high court')) {
    return {
      authorityType: 'BINDING',
      rationale: 'Binding on Punjab District Judiciary under Article 201 of the Constitution.',
    };
  }
  if (normalized.includes('federal shariat court')) {
    return {
      authorityType: 'BINDING',
      rationale: 'Binding within Article 203GG jurisdiction on matters of Islamic criminal law.',
    };
  }
  return {
    authorityType: 'PERSUASIVE',
    rationale: 'Persuasive authority only before courts in Punjab (verify LHC/SC alignment).',
  };
}

/**
 * Reconciles model-reported authorities against actually retrieved grounding chunks
 * and direct URL verification checks so an authority is NEVER marked VERIFIED
 * unless its source URL or exact reference was genuinely observed in retrieved sources.
 */
export function reconcileAuthorityVerification(
  authority: LegalAuthority,
  retrievedSources: GroundedSourceChunk[],
  directUrlVerification?: { url: string; reachable: boolean } | null
): LegalAuthority {
  const binding = classifyAuthorityBinding(authority.court);
  const rawLink = (authority.sourceLink || '').trim();
  const safeLink = isSafeHttpUrl(rawLink) ? rawLink : '';

  const normalizedRetrievedUrls = retrievedSources.map((s) => s.url.toLowerCase());
  const linkMatchedInGrounding =
    Boolean(safeLink) &&
    normalizedRetrievedUrls.some(
      (u) => u === safeLink.toLowerCase() || u.includes(extractDomain(safeLink))
    );

  const directMatch =
    Boolean(directUrlVerification?.reachable) &&
    Boolean(safeLink) &&
    extractDomain(directUrlVerification!.url) === extractDomain(safeLink);

  let status: VerificationStatus = authority.verificationStatus;
  let note = authority.verificationNote || '';

  const validStatuses: VerificationStatus[] = [
    'VERIFIED',
    'PARTIALLY VERIFIED',
    'UNVERIFIED',
    'NOT FOUND',
  ];
  if (!validStatuses.includes(status)) {
    status = 'UNVERIFIED';
  }

  // Enforce strict anti-fabrication gate:
  // Cannot claim VERIFIED without an actual grounded or directly verified official/web source.
  if (status === 'VERIFIED') {
    if (!safeLink || (!linkMatchedInGrounding && !directMatch)) {
      if (retrievedSources.length > 0) {
        status = 'PARTIALLY VERIFIED';
        note =
          (note ? `${note} ` : '') +
          'Downgraded from VERIFIED: exact source URL was not directly matched in retrieved search chunks; inspect primary text.';
      } else {
        status = 'UNVERIFIED';
        note =
          (note ? `${note} ` : '') +
          'Downgraded to UNVERIFIED: no live source retrieval confirmed this authority.';
      }
    }
  }

  if (status === 'NOT FOUND' && !note) {
    note = 'No official record or grounded source located for this citation.';
  }

  return {
    ...authority,
    sourceLink: safeLink,
    authorityType: authority.authorityType || binding.authorityType,
    bindingRationale: authority.bindingRationale || binding.rationale,
    verificationStatus: status,
    verificationNote: note.trim() || binding.rationale,
  };
}

export function buildVerificationChecklist(
  report: StructuredLegalReport
): VerificationChecklistItem[] {
  const items: VerificationChecklistItem[] = [
    {
      id: 'chk-official-statute',
      category: 'Statutory',
      label: 'Confirm current statutory wording on Pakistan Code / Punjab Laws',
      detail: `Verify sections (${report.offenceSections || 'cited provisions'}) for recent Federal or Punjab Assembly amendments.`,
      checked: false,
    },
    {
      id: 'chk-binding-hierarchy',
      category: 'Precedent',
      label: 'Confirm binding status for Punjab District Judiciary (Art. 189 / Art. 201)',
      detail: 'Distinguish Supreme Court & Lahore High Court ratios from persuasive judgments of other High Courts.',
      checked: false,
    },
    {
      id: 'chk-full-text',
      category: 'Source',
      label: 'Read full official judgment PDF before citing in Court',
      detail: 'Check headnote vs operative order, factual parity, and whether the precedent has been distinguished or overruled.',
      checked: false,
    },
    {
      id: 'chk-fact-separation',
      category: 'Procedural',
      label: 'Cross-check Established Facts vs FIR Allegations against certified record',
      detail: 'Verify FIR, MLC/PMR, 161 CrPC statements, and Section 173 CrPC police report before filing.',
      checked: false,
    },
  ];

  report.authorities.forEach((auth, idx) => {
    items.push({
      id: `chk-auth-${idx}`,
      category: auth.authorityType === 'STATUTORY' ? 'Statutory' : 'Precedent',
      label: `Audit Authority #${idx + 1}: ${auth.citation || auth.caseTitle}`,
      detail: `${auth.court} · Status: ${auth.verificationStatus}${auth.decisionDate ? ` · Date: ${auth.decisionDate}` : ''}`,
      checked: false,
    });
  });

  return items;
}

export function formatReportAsTextBrief(
  report: StructuredLegalReport,
  options?: { includeUrdu?: boolean }
): string {
  const shouldIncludeUrdu = options?.includeUrdu ?? true;
  const lines: string[] = [
    "HASSAN'S AI LEGAL RESEARCH DESK — PAKISTAN",
    '============================================================',
    `Module: ${report.moduleTitle}`,
    `Matter: ${report.matterTitle}`,
    `Forum: ${report.forum}`,
    `Jurisdiction: ${report.jurisdiction}`,
    `Offence / Sections: ${report.offenceSections || 'Not specified'}`,
    `Generated: ${report.generatedAtIso}`,
    '',
    'NOTICE: Retrieved source material is strictly separated from AI legal analysis.',
    'Verify all citations on official repositories before filing in Court.',
    '',
    '--- RETRIEVED GROUNDED SOURCES ---',
    ...(report.retrievedSources.length > 0
      ? report.retrievedSources.map((s, i) => `${i + 1}. ${s.title} — ${s.url}`)
      : ['None retrieved / limited official access.']),
    '',
    '--- OFFICIAL ACCESS LIMITATIONS ---',
    ...(report.officialAccessLimitations.length > 0
      ? report.officialAccessLimitations.map((l) => `- ${l}`)
      : ['No additional limitations reported.']),
    '',
    '1. ESTABLISHED FACTS',
    ...report.establishedFacts.map((f) => `- ${f}`),
    '',
    '2. ALLEGATIONS',
    ...report.allegations.map((a) => `- ${a}`),
    '',
    '3. DISPUTED FACTS',
    ...report.disputedFacts.map((d) => `- ${d}`),
    '',
    '4. LEGAL ISSUES',
    ...report.legalIssues.map((q, i) => `${i + 1}. ${q}`),
    '',
    '5. APPLICABLE LAW',
    ...report.applicableLaw.map((l) => `- ${l}`),
    '',
    '6. PROSECUTION ARGUMENTS',
    ...report.prosecutionArguments.map((p) => `- ${p}`),
    '',
    '7. DEFENCE ARGUMENTS',
    ...report.defenceArguments.map((d) => `- ${d}`),
    '',
    '8. AI LEGAL ANALYSIS (SYNTHESIS — NOT PRIMARY AUTHORITY)',
    report.aiLegalAnalysis,
    '',
    '9. RECOMMENDATIONS & NEXT STEPS',
    ...report.recommendations.map((r, i) => `${i + 1}. ${r}`),
  ];

  if (report.draftOrPreparationText) {
    lines.push('', `10. ${report.draftTitle || 'DRAFT / PREPARATION MATERIAL'}`, report.draftOrPreparationText);
  }

  if (shouldIncludeUrdu && report.urduExplanation) {
    lines.push('', '11. URDU EXPLANATION (اردو وضاحت)', report.urduExplanation);
  }

  lines.push('', '--- AUTHORITIES & VERIFICATION STATUS ---');
  if (report.authorities.length === 0) {
    lines.push('No verified case citations returned.');
  } else {
    report.authorities.forEach((auth, idx) => {
      lines.push(
        `${idx + 1}. [${auth.verificationStatus}] [${auth.authorityType}] ${auth.caseTitle} (${auth.citation || 'No citation'}) — ${auth.court} (${auth.decisionDate || 'Date N/A'})`,
        `   Proposition: ${auth.legalProposition}`,
        `   Source: ${auth.sourceLink || 'Not available'}`,
        `   Note: ${auth.verificationNote}`
      );
    });
  }

  return lines.join('\n');
}

export function formatReportAsMarkdown(
  report: StructuredLegalReport,
  options?: { includeUrdu?: boolean }
): string {
  const shouldIncludeUrdu = options?.includeUrdu ?? true;
  const lines: string[] = [
    `# HASSAN'S AI LEGAL RESEARCH DESK — PAKISTAN`,
    ``,
    `- **Module:** ${report.moduleTitle}`,
    `- **Matter:** ${report.matterTitle}`,
    `- **Forum:** ${report.forum}`,
    `- **Jurisdiction:** ${report.jurisdiction}`,
    `- **Offence / Statutory Provisions:** ${report.offenceSections || 'Not specified'}`,
    `- **Generated:** ${report.generatedAtIso}`,
    ``,
    `> **Epistemic Notice:** Retrieved source material is strictly separated from AI legal analysis. Verify all statutory provisions and citations against official Pakistan Code, Punjab Gazette, Supreme Court, or Lahore High Court copies before filing in Court.`,
    ``,
    `## Part A. Retrieved Grounded Sources`,
    ``,
    report.searchExecuted
      ? `Live web grounding executed (${report.searchQueries.length} search ${
          report.searchQueries.length === 1 ? 'query' : 'queries'
        }).`
      : `No live search grounding links were returned for this query.`,
  ];

  if (report.searchQueries.length > 0) {
    lines.push(``, `**Queries Executed:** ${report.searchQueries.map((q) => `\`${q}\``).join(' | ')}`);
  }

  lines.push(``);
  if (report.retrievedSources.length > 0) {
    report.retrievedSources.forEach((src, idx) => {
      lines.push(
        `${idx + 1}. [${src.title}](${src.url}) — \`${src.domain}\` (${
          src.isOfficialPakistanSource ? 'Official .gov.pk Source' : 'External Web Source'
        })`
      );
    });
  } else {
    lines.push(`No direct external URLs retrieved.`);
  }

  lines.push(
    ``,
    `## Official Access Limitations & Verification Boundary`,
    ``,
    ...(report.officialAccessLimitations.length > 0
      ? report.officialAccessLimitations.map((lim) => `- ${lim}`)
      : ['- No additional limitations reported.']),
    ``,
    `## 01. Established Facts`,
    ``,
    ...report.establishedFacts.map((item) => `- ${item}`),
    ``,
    `## 02. Allegations (FIR / Prosecution)`,
    ``,
    ...report.allegations.map((item) => `- ${item}`),
    ``,
    `## 03. Disputed Facts`,
    ``,
    ...report.disputedFacts.map((item) => `- ${item}`),
    ``,
    `## 04. Legal Issues Framed`,
    ``,
    ...report.legalIssues.map((item, idx) => `${idx + 1}. ${item}`),
    ``,
    `## 05. Applicable Law`,
    ``,
    ...report.applicableLaw.map((item) => `- ${item}`),
    ``,
    `## 06. Prosecution Arguments`,
    ``,
    ...report.prosecutionArguments.map((item) => `- ${item}`),
    ``,
    `## 07. Defence Arguments`,
    ``,
    ...report.defenceArguments.map((item) => `- ${item}`),
    ``,
    `## 08. AI Legal Analysis (Synthesis — Not Primary Authority)`,
    ``,
    report.aiLegalAnalysis,
    ``,
    `## 09. Strategic Recommendations & Next Steps`,
    ``,
    ...report.recommendations.map((rec, idx) => `${idx + 1}. ${rec}`)
  );

  if (report.draftOrPreparationText) {
    lines.push(
      ``,
      `## 10. ${report.draftTitle || 'Draft / Courtroom Preparation Text'}`,
      ``,
      report.draftOrPreparationText
    );
  }

  if (shouldIncludeUrdu && report.urduExplanation) {
    lines.push(
      ``,
      `## 11. Urdu Explanation (اردو قانونی وضاحت)`,
      ``,
      report.urduExplanation
    );
  }

  lines.push(
    ``,
    `## 12. Authorities & Verification Status Matrix (${report.authorities.length})`,
    ``
  );

  if (report.authorities.length === 0) {
    lines.push(
      `No specific case citations were returned with sufficient verification confidence. Consult official Pakistan Code, Punjab Laws, Supreme Court, and Lahore High Court repositories directly.`
    );
  } else {
    report.authorities.forEach((auth, idx) => {
      lines.push(
        `### ${idx + 1}. ${auth.caseTitle}`,
        `- **Court:** ${auth.court}`,
        `- **Authority Weight:** ${auth.authorityType} — ${auth.bindingRationale}`,
        `- **Decision Date:** ${auth.decisionDate || 'Date N/A'}`,
        `- **Citation:** ${auth.citation || 'N/A'}`,
        `- **Verification Status:** ${auth.verificationStatus}`,
        `- **Legal Proposition:** ${auth.legalProposition}`,
        ...(auth.verificationNote ? [`- **Verification Note:** ${auth.verificationNote}`] : []),
        `- **Source Link:** ${auth.sourceLink ? `[${auth.sourceLink}](${auth.sourceLink})` : 'Not available'}`,
        ``
      );
    });
  }

  return lines.join('\n');
}

export function decodeBasicHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&nbsp;/g, ' ');
}

export function validateKnowledgeSourceInput(
  input: Partial<KnowledgeSourceInput>
): ValidationResult {
  const errors: string[] = [];
  if (!input.title || input.title.trim().length < 3) {
    errors.push('Source title must be at least 3 characters.');
  }
  if (!input.institution || input.institution.trim().length < 2) {
    errors.push('Institution or court name is required.');
  }
  if (!input.jurisdiction) {
    errors.push('Jurisdiction is required.');
  }
  if (!input.sourceCategory) {
    errors.push('Source category is required.');
  }
  if (!input.sourceType) {
    errors.push('Source type classification is required.');
  }
  const url = (input.url || '').trim();
  if (!url || !isSafeHttpUrl(url)) {
    errors.push('A valid public http(s) URL is required.');
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}

export function validatePdfMetadataInput(meta: {
  legislationTitle?: string;
  enactmentYear?: string;
  amendmentDate?: string;
  sourceUrl?: string;
  version?: string;
  courtOrInstitution?: string;
  sourceType?: string;
  jurisdiction?: string;
}): ValidationResult {
  const errors: string[] = [];
  if (!meta.legislationTitle || meta.legislationTitle.trim().length < 3) {
    errors.push('Legislation or judgment title must be at least 3 characters.');
  }
  const year = (meta.enactmentYear || '').trim();
  if (!/^\d{4}$/.test(year) || Number(year) < 1830 || Number(year) > 2100) {
    errors.push('Enactment / decision year must be a valid 4-digit year (1830–2100).');
  }
  if (!meta.version || meta.version.trim().length < 1) {
    errors.push('Document version or citation identifier is required.');
  }
  if (!meta.courtOrInstitution || meta.courtOrInstitution.trim().length < 2) {
    errors.push('Issuing court or institution is required.');
  }
  if (!meta.sourceType) {
    errors.push('Source type is required.');
  }
  if (!meta.jurisdiction) {
    errors.push('Jurisdiction is required.');
  }
  const sourceUrl = (meta.sourceUrl || '').trim();
  if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
    errors.push('Source URL must be a valid public http(s) URL when provided.');
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}

export function filterKnowledgeSources(
  sources: KnowledgeSourceRecord[],
  filters: KnowledgeFilterState
): KnowledgeSourceRecord[] {
  const q = filters.search.trim().toLowerCase();
  const inst = filters.institution.trim().toLowerCase();
  return sources.filter((src) => {
    if (filters.category && filters.category !== 'ALL' && src.sourceCategory !== filters.category) {
      return false;
    }
    if (filters.jurisdiction && filters.jurisdiction !== 'ALL' && src.jurisdiction !== filters.jurisdiction) {
      return false;
    }
    if (filters.sourceType && filters.sourceType !== 'ALL' && src.sourceType !== filters.sourceType) {
      return false;
    }
    if (inst && inst !== 'all' && !src.institution.toLowerCase().includes(inst)) {
      return false;
    }
    if (q) {
      const hay = `${src.title} ${src.institution} ${src.url} ${src.sourceCategory} ${src.sourceType} ${src.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterKnowledgeDocuments(
  docs: KnowledgePdfDocument[],
  filters: KnowledgeFilterState
): KnowledgePdfDocument[] {
  const q = filters.search.trim().toLowerCase();
  const inst = filters.institution.trim().toLowerCase();
  return docs.filter((doc) => {
    if (filters.jurisdiction && filters.jurisdiction !== 'ALL' && doc.jurisdiction !== filters.jurisdiction) {
      return false;
    }
    if (filters.sourceType && filters.sourceType !== 'ALL' && doc.sourceType !== filters.sourceType) {
      return false;
    }
    if (inst && inst !== 'all' && !doc.courtOrInstitution.toLowerCase().includes(inst)) {
      return false;
    }
    if (filters.category && filters.category !== 'ALL') {
      const cat = filters.category;
      if (cat === 'Federal Legislation' && doc.jurisdiction !== 'Federal (Pakistan)') return false;
      if (cat === 'Punjab Legislation' && doc.jurisdiction !== 'Punjab') return false;
      if (cat === 'Supreme Court Judgments' && doc.jurisdiction !== 'Supreme Court of Pakistan') return false;
      if (cat === 'Lahore High Court Judgments' && doc.jurisdiction !== 'Lahore High Court') return false;
      if (cat === 'Government Notifications' && doc.sourceType !== 'Official Gazette Publication') return false;
    }
    if (q) {
      const hay = `${doc.legislationTitle} ${doc.enactmentYear} ${doc.amendmentDate} ${doc.version} ${doc.courtOrInstitution} ${doc.sourceUrl} ${doc.fileName} ${doc.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export const ALLOWED_CHAT_MODELS: readonly ChatModelId[] = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
];

export function validateChatRequest(input: Partial<LegalChatRequest>): ValidationResult {
  const errors: string[] = [];
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  if (!message) {
    errors.push('Enter a legal question or follow-up message.');
  } else if (message.length > 4000) {
    errors.push('Chat message must not exceed 4,000 characters.');
  }

  if (input.model && !ALLOWED_CHAT_MODELS.includes(input.model)) {
    errors.push('Selected model is not permitted in this configuration.');
  }

  if (input.history !== undefined && !Array.isArray(input.history)) {
    errors.push('Conversation history must be an array.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function validateMapsQueryRequest(input: Partial<MapsGroundingRequest>): ValidationResult {
  const errors: string[] = [];
  const query = typeof input.query === 'string' ? input.query.trim() : '';
  if (query.length < 3) {
    errors.push('Enter at least 3 characters describing the court, police station, or legal office.');
  } else if (query.length > 500) {
    errors.push('Location search query must not exceed 500 characters.');
  }

  if (input.latitude !== undefined) {
    if (typeof input.latitude !== 'number' || !Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
      errors.push('Latitude must be a valid number between -90 and 90.');
    }
  }

  if (input.longitude !== undefined) {
    if (typeof input.longitude !== 'number' || !Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
      errors.push('Longitude must be a valid number between -180 and 180.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function extractWebGroundingChunks(rawChunks: unknown): GroundedSourceChunk[] {
  if (!Array.isArray(rawChunks)) return [];
  const retrieved: GroundedSourceChunk[] = [];
  const seen = new Set<string>();

  for (const chunk of rawChunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } })?.web;
    if (web?.uri && isSafeHttpUrl(web.uri) && !seen.has(web.uri)) {
      seen.add(web.uri);
      retrieved.push({
        title: (web.title || extractDomain(web.uri) || 'Web Source').trim(),
        url: web.uri,
        domain: extractDomain(web.uri),
        isOfficialPakistanSource: isOfficialPakistanDomain(web.uri),
      });
    }
  }

  return retrieved;
}

export function extractMapsGroundingPlaces(rawChunks: unknown): MapsGroundedPlace[] {
  if (!Array.isArray(rawChunks)) return [];
  const places: MapsGroundedPlace[] = [];
  const seenUris = new Set<string>();

  for (const chunk of rawChunks) {
    const maps = (chunk as {
      maps?: {
        uri?: string;
        title?: string;
        placeId?: string;
        placeAnswerSources?: {
          reviewSnippets?: Array<{
            content?: string;
            text?: string;
            authorAttribution?: { displayName?: string };
            googleMapsUri?: string;
            uri?: string;
          }>;
        };
      };
    })?.maps;

    if (!maps?.uri || !isSafeHttpUrl(maps.uri) || seenUris.has(maps.uri)) {
      continue;
    }

    seenUris.add(maps.uri);

    const snippetsRaw = Array.isArray(maps.placeAnswerSources?.reviewSnippets)
      ? maps.placeAnswerSources.reviewSnippets
      : [];

    const reviewSnippets: MapsReviewSnippet[] = [];
    for (const snippet of snippetsRaw) {
      const text = (snippet?.content || snippet?.text || '').trim();
      const snippetUriRaw = (snippet?.googleMapsUri || snippet?.uri || '').trim();
      const safeSnippetUri =
        snippetUriRaw && isSafeHttpUrl(snippetUriRaw) ? snippetUriRaw : undefined;
      const author = snippet?.authorAttribution?.displayName?.trim() || undefined;
      if (text || safeSnippetUri) {
        reviewSnippets.push({
          text: text || 'View review snippet on Google Maps',
          author,
          uri: safeSnippetUri,
        });
      }
    }

    places.push({
      title: (maps.title || 'Google Maps Place').trim(),
      uri: maps.uri,
      placeId: maps.placeId?.trim() || undefined,
      reviewSnippets,
    });
  }

  return places;
}

export const SEARCH_AGENT_MODES: readonly SearchAgentMode[] = [
  'Quick Legal Search',
  'Deep Legal Research',
  'Official Sources Only',
  'Recent Judgments Search',
  'Statutory Amendment Research',
  'Comparative and International Law',
  'Legal Issue Analysis',
];

export const SEARCH_AGENT_JURISDICTIONS: readonly SearchAgentJurisdiction[] = [
  'Pakistan — Punjab District Judiciary & LHC',
  'Pakistan — Federal & Supreme Court',
  'Pakistan — Other High Courts (SHC/PHC/BHC/IHC)',
  'Comparative & International Law',
];

export function validateSearchAgentRequest(
  input: Partial<SearchAgentRequest>
): ValidationResult {
  const errors: string[] = [];
  const question = typeof input.question === 'string' ? input.question.trim() : '';
  if (question.length < 8) {
    errors.push('Enter a legal research question of at least 8 characters.');
  } else if (question.length > 3000) {
    errors.push('Research question must not exceed 3,000 characters.');
  }

  if (!input.jurisdiction || !SEARCH_AGENT_JURISDICTIONS.includes(input.jurisdiction)) {
    errors.push('Select a valid target jurisdiction.');
  }

  if (!input.mode || !SEARCH_AGENT_MODES.includes(input.mode)) {
    errors.push('Select a valid research mode.');
  }

  if (Array.isArray(input.targetUrls)) {
    const cleaned = input.targetUrls.map((u) => (typeof u === 'string' ? u.trim() : '')).filter(Boolean);
    if (cleaned.length > 5) {
      errors.push('Provide at most 5 target URLs per search run.');
    }
    for (const url of cleaned) {
      if (!isSafeHttpUrl(url)) {
        errors.push(`Target URL rejected (must be a public http/https URL): ${url}`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function extractReadableTextFromHtml(html: string): {
  title: string;
  excerpt: string;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1]
    ? decodeBasicHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()).slice(0, 180)
    : '';

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  const normalized = decodeBasicHtmlEntities(stripped).replace(/\s+/g, ' ').trim();
  return {
    title,
    excerpt: normalized.slice(0, 1200),
  };
}

function isPortalDirectoryRoot(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.replace(/\/+$/, '').toLowerCase();
    return (
      pathname === '' ||
      pathname === '/english' ||
      pathname === '/law_portal' ||
      pathname === '/rulesandregs' ||
      pathname === '/criminal_laws'
    );
  } catch {
    return true;
  }
}

export function reconcileSearchAgentJudgment(
  judgment: SearchAgentJudgment,
  retrievedSources: GroundedSourceChunk[],
  openedDocs: OpenedDocumentSummary[],
  uploadedKbDocsCount = 0,
  options?: { liveSearchSucceeded?: boolean }
): SearchAgentJudgment {
  const binding = classifyAuthorityBinding(judgment.court);
  const rawLink = (judgment.sourceLink || '').trim();
  const safeLink = isSafeHttpUrl(rawLink) ? rawLink : '';
  const linkLower = safeLink.toLowerCase();
  const linkIsPortalRoot = safeLink ? isPortalDirectoryRoot(safeLink) : true;

  const specificLiveUrls = new Set<string>([
    ...retrievedSources
      .filter((s) => !isPortalDirectoryRoot(s.url) && s.verifiedReachable !== false)
      .map((s) => s.url.toLowerCase()),
    ...openedDocs
      .filter((d) => d.accessible && !isPortalDirectoryRoot(d.url))
      .map((d) => d.url.toLowerCase()),
  ]);

  const anyAccessibleDoc = openedDocs.some((d) => d.accessible);
  const matchedSpecificUrl =
    Boolean(safeLink) && !linkIsPortalRoot && specificLiveUrls.has(linkLower);

  const liveEvidencePresent =
    Boolean(options?.liveSearchSucceeded) || anyAccessibleDoc || uploadedKbDocsCount > 0;

  const validStatuses: VerificationStatus[] = [
    'VERIFIED',
    'PARTIALLY VERIFIED',
    'UNVERIFIED',
    'NOT FOUND',
  ];
  let verificationStatus: VerificationStatus = validStatuses.includes(judgment.verificationStatus)
    ? judgment.verificationStatus
    : 'UNVERIFIED';
  let verificationNote = (judgment.verificationNote || '').trim();

  if (!liveEvidencePresent && verificationStatus !== 'NOT FOUND') {
    verificationStatus = 'UNVERIFIED';
    verificationNote =
      'Unverified model recall: live Google Search / external document inspection did not retrieve or verify this judgment. Confirm reported citation or certified copy before citing.';
  } else if (verificationStatus === 'VERIFIED' && !matchedSpecificUrl) {
    if (specificLiveUrls.size > 0 || uploadedKbDocsCount > 0) {
      verificationStatus = 'PARTIALLY VERIFIED';
      verificationNote =
        (verificationNote ? `${verificationNote} ` : '') +
        'Downgraded from VERIFIED: source link is absent or points only to a portal homepage rather than an inspected judgment document.';
    } else {
      verificationStatus = 'UNVERIFIED';
      verificationNote =
        (verificationNote ? `${verificationNote} ` : '') +
        'Downgraded to UNVERIFIED: no specific judgment document was retrieved or opened.';
    }
  }

  let authorityStatus: SearchAuthorityStatus = judgment.authorityStatus || binding.authorityType;
  let statusRationale = (judgment.statusRationale || binding.rationale).trim();

  const rawOverruled = (judgment.overruledEvidenceNote || '').trim();
  let overruledEvidenceNote =
    !rawOverruled || /^(n\/?a|none|not applicable|nil|-+)$/i.test(rawOverruled)
      ? undefined
      : rawOverruled;

  // Strictly forbid claiming OVERRULED without evidence in retrieved/opened/KB sources
  if (authorityStatus === 'OVERRULED') {
    const hasEvidence =
      Boolean(overruledEvidenceNote && overruledEvidenceNote.length >= 10) &&
      (specificLiveUrls.size > 0 || uploadedKbDocsCount > 0);
    if (!hasEvidence) {
      authorityStatus = 'POTENTIALLY OUTDATED';
      overruledEvidenceNote =
        'Overruled status NOT confirmed: no retrieved official judgment or uploaded record verified that this precedent was overruled.';
      statusRationale = `${statusRationale} (${overruledEvidenceNote})`.trim();
    }
  }

  return {
    ...judgment,
    caseNumber: (judgment.caseNumber || 'Not confirmed in retrieved sources').trim(),
    decisionDate: (judgment.decisionDate || 'Date not confirmed').trim(),
    reportedCitation: (judgment.reportedCitation || 'Unreported / Not confirmed').trim(),
    relevantParagraphOrPage: (judgment.relevantParagraphOrPage || 'Not confirmed').trim(),
    sourceLink: linkIsPortalRoot && !matchedSpecificUrl ? '' : safeLink,
    authorityStatus,
    statusRationale,
    overruledEvidenceNote,
    verificationStatus,
    verificationNote: verificationNote || binding.rationale,
  };
}

export function formatSearchAgentReportAsMarkdown(report: SearchAgentReport): string {
  const lines: string[] = [
    `# HASSAN'S AI SEARCH AGENT — LEGAL RESEARCH REPORT`,
    ``,
    `- **Research Question:** ${report.question}`,
    `- **Jurisdiction:** ${report.jurisdiction}`,
    `- **Research Mode:** ${report.mode}`,
    `- **Model Used:** ${report.modelUsed} (Free-Tier Only)`,
    `- **Generated:** ${report.generatedAtIso}`,
    ``,
    `## 1. Executive Summary & Legal Analysis`,
    report.executiveSummary,
    ``,
    `## 2. Legal Issues Identified`,
    ...report.legalIssuesIdentified.map((i) => `- ${i}`),
    ``,
    `## 3. Statutory Framework & Gazette Amendments`,
    ...report.statutoryFramework.map((s) => `- ${s}`),
    ``,
    `## 4. Authorities & Judgment Verification`,
  ];

  if (report.judgments.length === 0) {
    lines.push(`No verified case judgments returned for this query.`);
  } else {
    report.judgments.forEach((j, idx) => {
      lines.push(
        `### ${idx + 1}. ${j.caseTitle} (${j.reportedCitation})`,
        `- **Court:** ${j.court}`,
        `- **Case Number:** ${j.caseNumber}`,
        `- **Decision Date:** ${j.decisionDate}`,
        `- **Relevant Paragraph / Page:** ${j.relevantParagraphOrPage}`,
        `- **Authority Status:** ${j.authorityStatus} — ${j.statusRationale}`,
        `- **Verification Status:** ${j.verificationStatus} — ${j.verificationNote}`,
        `- **Legal Proposition:** ${j.legalProposition}`,
        `- **Source Link:** ${j.sourceLink || 'Not available'}`,
        ``
      );
    });
  }

  lines.push(
    `## 5. Comparative Analysis of Authorities`,
    ...report.authorityComparison.map((c) => `- ${c}`),
    ``,
    `## 6. Knowledge Gaps & Official Access Limitations`,
    ...report.knowledgeGapsAndLimitations.map((g) => `- ${g}`),
    ``,
    `## 7. Retrieved External Sources (${report.retrievedSources.length})`,
    ...(report.retrievedSources.length > 0
      ? report.retrievedSources.map((s, i) => `${i + 1}. [${s.title}](${s.url}) (${s.domain})`)
      : ['None retrieved.']),
    ``,
    `## 8. Search Provider Audit`,
    ...report.providerAttempts.map(
      (p) => `- **${p.providerLabel}** [${p.costTier}]: ${p.succeeded ? 'Succeeded' : 'Limited/Skipped'} (${p.resultCount} results) — ${p.note}`
    )
  );

  if (report.urduSummary) {
    lines.push(``, `## 9. Urdu Summary (اردو خلاصہ)`, report.urduSummary);
  }

  return lines.join('\n');
}


