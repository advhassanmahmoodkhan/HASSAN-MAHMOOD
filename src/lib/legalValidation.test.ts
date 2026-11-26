import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVerificationChecklist,
  classifyAuthorityBinding,
  decodeBasicHtmlEntities,
  extractMapsGroundingPlaces,
  extractReadableTextFromHtml,
  extractWebGroundingChunks,
  filterKnowledgeDocuments,
  filterKnowledgeSources,
  formatReportAsMarkdown,
  formatReportAsTextBrief,
  formatSearchAgentReportAsMarkdown,
  isOfficialPakistanDomain,
  isSafeHttpUrl,
  reconcileAuthorityVerification,
  reconcileSearchAgentJudgment,
  validateChatRequest,
  validateKnowledgeSourceInput,
  validateMapsQueryRequest,
  validatePdfMetadataInput,
  validateResearchRequest,
  validateSearchAgentRequest,
} from './legalValidation';
import type {
  KnowledgePdfDocument,
  KnowledgeSourceRecord,
  LegalAuthority,
  SearchAgentJudgment,
  SearchAgentReport,
  StructuredLegalReport,
} from '../types/legal';

test('validateResearchRequest rejects empty or short inputs', () => {
  const res = validateResearchRequest({
    moduleId: 'legal_research',
    matterTitle: 'A',
    forum: 'Punjab District Judiciary — Magistrate (Sec. 30)',
    offenceSections: '302 PPC',
    factsAndContext: 'Short',
    specificQuestions: 'Bail?',
    includeUrdu: false,
  });
  assert.equal(res.valid, false);
  assert.equal(res.errors.length, 3);
});

test('validateResearchRequest enforces citation or safe URL on judgment_verification', () => {
  const missingTarget = validateResearchRequest({
    moduleId: 'judgment_verification',
    matterTitle: 'Verify SC Case',
    forum: 'Supreme Court of Pakistan',
    offenceSections: '497 CrPC',
    factsAndContext: 'Checking whether opposing counsel citation supports post-arrest bail.',
    specificQuestions: 'Verify judgment existence, date, and legal proposition.',
    citationOrUrlToVerify: '',
    includeUrdu: false,
  });
  assert.equal(missingTarget.valid, false);

  const ssrfUrl = validateResearchRequest({
    moduleId: 'judgment_verification',
    matterTitle: 'Verify SC Case',
    forum: 'Supreme Court of Pakistan',
    offenceSections: '497 CrPC',
    factsAndContext: 'Checking whether opposing counsel citation supports post-arrest bail.',
    specificQuestions: 'Verify judgment existence, date, and legal proposition.',
    citationOrUrlToVerify: 'http://127.0.0.1:8080/internal',
    includeUrdu: false,
  });
  assert.equal(ssrfUrl.valid, false);
});

test('isSafeHttpUrl blocks private and loopback addresses and allows public https URLs', () => {
  assert.equal(isSafeHttpUrl('https://www.supremecourt.gov.pk/'), true);
  assert.equal(isSafeHttpUrl('https://pakistancode.gov.pk/english/index.php'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000'), false);
  assert.equal(isSafeHttpUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeHttpUrl('http://10.0.0.5/admin'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
});

test('isOfficialPakistanDomain accurately identifies official Pakistan legal domains', () => {
  assert.equal(isOfficialPakistanDomain('https://pakistancode.gov.pk/english/UY2FqaJw1'), true);
  assert.equal(isOfficialPakistanDomain('https://punjablaws.gov.pk/laws/123.html'), true);
  assert.equal(isOfficialPakistanDomain('https://sys.lhc.gov.pk/appjudgments/2023LHC1.pdf'), true);
  assert.equal(isOfficialPakistanDomain('https://www.supremecourt.gov.pk/downloads_judgements/'), true);
  assert.equal(isOfficialPakistanDomain('https://example.com/fake-judgment'), false);
});

test('classifyAuthorityBinding distinguishes SC/LHC binding from other High Courts persuasive', () => {
  assert.equal(classifyAuthorityBinding('Supreme Court of Pakistan').authorityType, 'BINDING');
  assert.equal(classifyAuthorityBinding('Lahore High Court').authorityType, 'BINDING');
  assert.equal(classifyAuthorityBinding('Sindh High Court').authorityType, 'PERSUASIVE');
  assert.equal(classifyAuthorityBinding('Pakistan Penal Code 1860 (Statute)').authorityType, 'STATUTORY');
});

test('reconcileAuthorityVerification downgrades ungrounded VERIFIED claims', () => {
  const claimedVerified: LegalAuthority = {
    court: 'Supreme Court of Pakistan',
    caseTitle: 'State v. Example',
    decisionDate: '2022-05-10',
    citation: '2022 SCMR 9999',
    authorityType: 'BINDING',
    bindingRationale: 'Binding under Art 189',
    legalProposition: 'Sample proposition',
    sourceLink: 'https://supremecourt.gov.pk/fake.pdf',
    verificationStatus: 'VERIFIED',
    verificationNote: 'Claimed verified',
  };

  // No grounding chunks -> cannot stay VERIFIED
  const downgradedNoSources = reconcileAuthorityVerification(claimedVerified, []);
  assert.equal(downgradedNoSources.verificationStatus, 'UNVERIFIED');

  // Grounding chunks exist but do not match the URL -> PARTIALLY VERIFIED
  const downgradedMismatch = reconcileAuthorityVerification(claimedVerified, [
    {
      title: 'Pakistan Code',
      url: 'https://pakistancode.gov.pk/english/index.php',
      domain: 'pakistancode.gov.pk',
      isOfficialPakistanSource: true,
    },
  ]);
  assert.equal(downgradedMismatch.verificationStatus, 'PARTIALLY VERIFIED');

  // Grounding chunks match -> remains VERIFIED
  const verified = reconcileAuthorityVerification(claimedVerified, [
    {
      title: 'SC Judgment',
      url: 'https://supremecourt.gov.pk/fake.pdf',
      domain: 'supremecourt.gov.pk',
      isOfficialPakistanSource: true,
    },
  ]);
  assert.equal(verified.verificationStatus, 'VERIFIED');
});

test('buildVerificationChecklist and formatReportAsTextBrief produce complete structured output', () => {
  const sampleReport: StructuredLegalReport = {
    id: 'rep-1',
    moduleId: 'bail_strategy',
    moduleTitle: 'Bail Strategy',
    matterTitle: 'Bail u/s 497 CrPC',
    forum: 'Punjab District Judiciary — Sessions / ASJ Court',
    jurisdiction: 'Pakistan — Punjab District Judiciary',
    offenceSections: '489-F PPC',
    generatedAtIso: '2026-11-26T12:00:00Z',
    urduRequested: false,
    searchExecuted: true,
    searchQueries: ['489-F PPC bail non prohibitory clause Supreme Court'],
    retrievedSources: [],
    officialAccessLimitations: ['Full judgment PDFs require manual verification on supremecourt.gov.pk'],
    establishedFacts: ['Accused is in judicial lock-up.'],
    allegations: ['Cheque dishonoured on presentation.'],
    disputedFacts: ['Whether cheque was security or toward existing liability.'],
    legalIssues: ['Whether Section 489-F PPC falls within the prohibitory clause of Section 497(1) CrPC.'],
    applicableLaw: ['Section 489-F PPC', 'Section 497 CrPC'],
    prosecutionArguments: ['Dishonour of instrument prima facie attracts Section 489-F PPC.'],
    defenceArguments: ['Offence carries 3 years maximum; outside prohibitory clause.'],
    aiLegalAnalysis: 'AI synthesis of non-prohibitory clause principles.',
    recommendations: ['File post-arrest bail u/s 497 CrPC citing civil pendency.'],
    authorities: [
      {
        court: 'Supreme Court of Pakistan',
        caseTitle: 'Tariq Bashir v. The State',
        decisionDate: '1995-01-01',
        citation: 'PLD 1995 SC 34',
        authorityType: 'BINDING',
        bindingRationale: 'Binding under Art. 189',
        legalProposition: 'Bail is rule and refusal exception in non-prohibitory offences.',
        sourceLink: '',
        verificationStatus: 'UNVERIFIED',
        verificationNote: 'Confirm primary text in law library.',
      },
    ],
  };

  const checklist = buildVerificationChecklist(sampleReport);
  assert.equal(checklist.length, 5);
  const brief = formatReportAsTextBrief(sampleReport);
  assert.ok(brief.includes('ESTABLISHED FACTS'));
  assert.ok(brief.includes('DISPUTED FACTS'));
  assert.ok(brief.includes('PLD 1995 SC 34'));

  const reportWithUrdu: StructuredLegalReport = {
    ...sampleReport,
    urduExplanation: 'یہ ضمانت کا معاملہ ہے۔',
  };
  const briefEnOnly = formatReportAsTextBrief(reportWithUrdu, { includeUrdu: false });
  assert.equal(briefEnOnly.includes('URDU EXPLANATION'), false);
  const briefEnUrdu = formatReportAsTextBrief(reportWithUrdu, { includeUrdu: true });
  assert.ok(briefEnUrdu.includes('یہ ضمانت کا معاملہ ہے۔'));
});

test('decodeBasicHtmlEntities decodes numeric and named HTML entities cleanly', () => {
  assert.equal(
    decodeBasicHtmlEntities('Supreme Court of Pakistan &#8211; Judgments &amp; Orders'),
    'Supreme Court of Pakistan – Judgments & Orders'
  );
  assert.equal(
    decodeBasicHtmlEntities('Section 497&#x2014;CrPC &quot;Bail&quot;'),
    'Section 497—CrPC "Bail"'
  );
});

test('isOfficialPakistanDomain includes PITB, Punjab Police, and PCPS portals', () => {
  assert.equal(isOfficialPakistanDomain('https://www.pitb.gov.pk/law_portal'), true);
  assert.equal(isOfficialPakistanDomain('https://punjabpolice.gov.pk/RulesandRegs'), true);
  assert.equal(isOfficialPakistanDomain('https://pcps.punjab.gov.pk/criminal_laws'), true);
});

test('validateKnowledgeSourceInput and validatePdfMetadataInput enforce required fields and safe URLs', () => {
  const badSrc = validateKnowledgeSourceInput({
    title: 'ab',
    institution: '',
    url: 'http://127.0.0.1/secret',
  });
  assert.equal(badSrc.valid, false);
  assert.ok(badSrc.errors.length >= 3);

  const okSrc = validateKnowledgeSourceInput({
    title: 'Pakistan Code',
    institution: 'Ministry of Law & Justice',
    jurisdiction: 'Federal (Pakistan)',
    sourceCategory: 'Federal Legislation',
    sourceType: 'Official Consolidated Legislation',
    url: 'https://pakistancode.gov.pk/english/',
  });
  assert.equal(okSrc.valid, true);

  const badPdf = validatePdfMetadataInput({
    legislationTitle: 'PPC',
    enactmentYear: '1700',
    version: '',
    sourceUrl: 'javascript:alert(1)',
    courtOrInstitution: 'Parliament',
    sourceType: 'Official Gazette Publication',
    jurisdiction: 'Federal (Pakistan)',
  });
  assert.equal(badPdf.valid, false);
  assert.ok(badPdf.errors.length >= 3);
});

test('filterKnowledgeSources and filterKnowledgeDocuments filter by legislation, court, jurisdiction, and source type', () => {
  const sources: KnowledgeSourceRecord[] = [
    {
      id: 's1',
      title: 'The Pakistan Code',
      institution: 'Ministry of Law & Justice',
      jurisdiction: 'Federal (Pakistan)',
      sourceCategory: 'Federal Legislation',
      sourceType: 'Official Consolidated Legislation',
      url: 'https://pakistancode.gov.pk/english/',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes: '',
      createdAtIso: '2026-11-26T00:00:00Z',
      updatedAtIso: '2026-11-26T00:00:00Z',
    },
    {
      id: 's2',
      title: 'Lahore High Court Judgments',
      institution: 'Lahore High Court',
      jurisdiction: 'Lahore High Court',
      sourceCategory: 'Lahore High Court Judgments',
      sourceType: 'Official Court Judgment',
      url: 'https://www.lhc.gov.pk/',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes: '',
      createdAtIso: '2026-11-26T00:00:00Z',
      updatedAtIso: '2026-11-26T00:00:00Z',
    },
  ];

  const byJur = filterKnowledgeSources(sources, {
    search: '',
    category: 'ALL',
    jurisdiction: 'Lahore High Court',
    institution: 'ALL',
    sourceType: 'ALL',
  });
  assert.equal(byJur.length, 1);
  assert.equal(byJur[0].id, 's2');

  const docs: KnowledgePdfDocument[] = [
    {
      id: 'd1',
      legislationTitle: 'Code of Criminal Procedure 1898',
      enactmentYear: '1898',
      amendmentDate: '2024-06-01',
      sourceUrl: 'https://pakistancode.gov.pk/english/',
      version: 'Consolidated v2024',
      sourceType: 'Official Consolidated Legislation',
      jurisdiction: 'Federal (Pakistan)',
      courtOrInstitution: 'Ministry of Law & Justice',
      fileName: 'crpc-1898.pdf',
      fileSizeBytes: 1024,
      sha256: 'abc',
      uploadedAtIso: '2026-11-26T00:00:00Z',
      amendmentStatus: 'Unverified Amendment Status',
      authenticityStatus: 'UNVERIFIED',
      treatedAsCurrentLaw: false,
      notes: '',
    },
  ];

  const docMatch = filterKnowledgeDocuments(docs, {
    search: 'criminal procedure',
    category: 'Federal Legislation',
    jurisdiction: 'Federal (Pakistan)',
    institution: 'Ministry of Law',
    sourceType: 'Official Consolidated Legislation',
  });
  assert.equal(docMatch.length, 1);
});

test('validateChatRequest and validateMapsQueryRequest enforce input constraints', () => {
  assert.equal(validateChatRequest({ message: '   ' }).valid, false);
  assert.equal(
    validateChatRequest({
      message: 'Explain Section 497(2) CrPC further inquiry rule.',
      model: 'gemini-4-hydrogen',
      history: [{ role: 'user', text: 'Hello' }],
    }).valid,
    true
  );

  assert.equal(validateMapsQueryRequest({ query: 'ab' }).valid, false);
  assert.equal(
    validateMapsQueryRequest({
      query: 'Lahore High Court',
      latitude: 120,
      longitude: 74.32,
    }).valid,
    false
  );
  assert.equal(
    validateMapsQueryRequest({
      query: 'District and Sessions Courts Lahore',
      latitude: 31.5546,
      longitude: 74.3239,
    }).valid,
    true
  );
});

test('extractWebGroundingChunks and extractMapsGroundingPlaces extract safe URLs and review snippets', () => {
  const web = extractWebGroundingChunks([
    { web: { uri: 'https://supremecourt.gov.pk/judgment.pdf', title: 'Supreme Court Judgment' } },
    { web: { uri: 'http://127.0.0.1/internal', title: 'Blocked SSRF' } },
    { web: { uri: 'https://supremecourt.gov.pk/judgment.pdf', title: 'Duplicate' } },
  ]);
  assert.equal(web.length, 1);
  assert.equal(web[0].isOfficialPakistanSource, true);

  const places = extractMapsGroundingPlaces([
    {
      maps: {
        uri: 'https://maps.google.com/?cid=12345',
        title: 'Lahore High Court',
        placeId: 'places/lhc-1',
        placeAnswerSources: {
          reviewSnippets: [
            {
              content: 'Principal Seat on Mall Road, Lahore.',
              authorAttribution: { displayName: 'Advocate Review' },
              googleMapsUri: 'https://maps.google.com/review/1',
            },
            {
              content: 'Unsafe link filtered',
              googleMapsUri: 'javascript:alert(1)',
            },
          ],
        },
      },
    },
    {
      maps: {
        uri: 'http://localhost:3000/bad',
        title: 'Localhost Rejected',
      },
    },
  ]);

  assert.equal(places.length, 1);
  assert.equal(places[0].title, 'Lahore High Court');
  assert.equal(places[0].reviewSnippets.length, 2);
  assert.equal(places[0].reviewSnippets[0].uri, 'https://maps.google.com/review/1');
  assert.equal(places[0].reviewSnippets[1].uri, undefined);
});

test('validateSearchAgentRequest enforces question length, valid mode, and safe target URLs', () => {
  assert.equal(
    validateSearchAgentRequest({
      question: 'short',
      jurisdiction: 'Pakistan — Punjab District Judiciary & LHC',
      mode: 'Quick Legal Search',
    }).valid,
    false
  );

  assert.equal(
    validateSearchAgentRequest({
      question: 'Bail principles under Section 497(2) CrPC for further inquiry in Punjab',
      jurisdiction: 'Pakistan — Punjab District Judiciary & LHC',
      mode: 'Deep Legal Research',
      targetUrls: ['http://127.0.0.1:3000/secret'],
    }).valid,
    false
  );

  assert.equal(
    validateSearchAgentRequest({
      question: 'Bail principles under Section 497(2) CrPC for further inquiry in Punjab',
      jurisdiction: 'Pakistan — Punjab District Judiciary & LHC',
      mode: 'Deep Legal Research',
      targetUrls: ['https://www.supremecourt.gov.pk/'],
    }).valid,
    true
  );
});

test('extractReadableTextFromHtml strips scripts/styles and extracts title & text', () => {
  const html = `<html><head><title>LHC &amp; Supreme Court Portal</title><style>.a{color:red}</style></head><body><script>alert(1)</script><h1>Bail Judgment</h1><p>Section 497 CrPC further inquiry.</p></body></html>`;
  const parsed = extractReadableTextFromHtml(html);
  assert.equal(parsed.title, 'LHC & Supreme Court Portal');
  assert.ok(parsed.excerpt.includes('Bail Judgment'));
  assert.equal(parsed.excerpt.includes('alert(1)'), false);
});

test('reconcileSearchAgentJudgment blocks unverified VERIFIED status and unsupported OVERRULED claims', () => {
  const sampleJudgment: SearchAgentJudgment = {
    caseTitle: 'State v. Test Accused',
    court: 'Lahore High Court',
    caseNumber: 'Crl. Misc. No. 100/2023',
    decisionDate: '2023-04-12',
    reportedCitation: '2023 PCrLJ 100',
    relevantParagraphOrPage: 'Para 7',
    legalProposition: 'Bail granted on further inquiry.',
    authorityStatus: 'OVERRULED',
    statusRationale: 'Claimed overruled.',
    sourceLink: 'https://sys.lhc.gov.pk/fake-100.pdf',
    verificationStatus: 'VERIFIED',
    verificationNote: 'Claimed verified',
  };

  // No live sources -> cannot be VERIFIED and cannot claim OVERRULED
  const reconciled = reconcileSearchAgentJudgment(sampleJudgment, [], [], 0, {
    liveSearchSucceeded: false,
  });
  assert.equal(reconciled.verificationStatus, 'UNVERIFIED');
  assert.equal(reconciled.authorityStatus, 'POTENTIALLY OUTDATED');
  assert.ok(reconciled.overruledEvidenceNote?.includes('NOT confirmed'));

  // Portal homepage URL only (even if in KB catalog) cannot mark a judgment VERIFIED; N/A note stripped
  const portalOnly = reconcileSearchAgentJudgment(
    {
      ...sampleJudgment,
      authorityStatus: 'BINDING',
      overruledEvidenceNote: 'N/A',
      sourceLink: 'https://pakistancode.gov.pk/english/',
    },
    [
      {
        title: 'Pakistan Code',
        url: 'https://pakistancode.gov.pk/english/',
        domain: 'pakistancode.gov.pk',
        isOfficialPakistanSource: true,
        verifiedReachable: false,
      },
    ],
    [],
    0,
    { liveSearchSucceeded: false }
  );
  assert.equal(portalOnly.verificationStatus, 'UNVERIFIED');
  assert.equal(portalOnly.overruledEvidenceNote, undefined);
  assert.equal(portalOnly.sourceLink, '');

  // With matching non-portal live source & explicit overruled evidence -> allowed
  const withEvidence = reconcileSearchAgentJudgment(
    {
      ...sampleJudgment,
      overruledEvidenceNote: 'Overruled by Larger Bench in 2024 SCMR 500 per retrieved PDF.',
    },
    [
      {
        title: 'LHC Judgment',
        url: 'https://sys.lhc.gov.pk/fake-100.pdf',
        domain: 'sys.lhc.gov.pk',
        isOfficialPakistanSource: true,
      },
    ],
    [],
    0,
    { liveSearchSucceeded: true }
  );
  assert.equal(withEvidence.verificationStatus, 'VERIFIED');
  assert.equal(withEvidence.authorityStatus, 'OVERRULED');
});

test('formatSearchAgentReportAsMarkdown generates complete downloadable markdown report', () => {
  const report: SearchAgentReport = {
    id: 'sa-1',
    question: 'Scope of Section 497(2) CrPC',
    jurisdiction: 'Pakistan — Punjab District Judiciary & LHC',
    mode: 'Official Sources Only',
    generatedAtIso: '2026-11-26T12:00:00Z',
    modelUsed: 'gemini-4-hydrogen',
    freeTierOnly: true,
    workflowSteps: [],
    generatedQueries: ['497(2) CrPC further inquiry Supreme Court Pakistan'],
    providerAttempts: [
      {
        providerId: 'gemini-search',
        providerLabel: 'Gemini Google Search Grounding',
        costTier: 'FREE_TIER',
        executed: true,
        succeeded: true,
        resultCount: 1,
        note: '1 source retrieved',
      },
    ],
    retrievedSources: [
      {
        title: 'Pakistan Code',
        url: 'https://pakistancode.gov.pk/english/',
        domain: 'pakistancode.gov.pk',
        isOfficialPakistanSource: true,
      },
    ],
    openedDocuments: [],
    uploadedKbDocsConsulted: [],
    executiveSummary: 'Further inquiry entitles accused to bail as of right.',
    legalIssuesIdentified: ['Does further inquiry apply?'],
    statutoryFramework: ['Section 497(2) CrPC 1898'],
    judgments: [],
    authorityComparison: ['Supreme Court binds all courts under Art. 189.'],
    knowledgeGapsAndLimitations: ['Verify latest Gazette notifications.'],
  };
  const md = formatSearchAgentReportAsMarkdown(report);
  assert.ok(md.includes("HASSAN'S AI SEARCH AGENT"));
  assert.ok(md.includes('Section 497(2) CrPC 1898'));
  assert.ok(md.includes('https://pakistancode.gov.pk/english/'));
});

test('formatReportAsMarkdown outputs structured Markdown sections and respects includeUrdu toggle', () => {
  const sampleReport: StructuredLegalReport = {
    id: 'rep-md-1',
    moduleId: 'bail_strategy',
    moduleTitle: 'Bail Strategy',
    matterTitle: 'Post-Arrest Bail — FIR No. 214/26',
    forum: 'Punjab District Judiciary — Sessions / ASJ Court',
    jurisdiction: 'Pakistan (Punjab Default)',
    offenceSections: 'Sec 489-F PPC · Sec 497(2) CrPC',
    generatedAtIso: '2026-11-26T12:00:00Z',
    searchExecuted: true,
    searchQueries: ['489-F PPC further inquiry Supreme Court Pakistan'],
    retrievedSources: [
      {
        title: 'Supreme Court of Pakistan',
        url: 'https://www.supremecourt.gov.pk/judgment.pdf',
        domain: 'supremecourt.gov.pk',
        isOfficialPakistanSource: true,
      },
    ],
    officialAccessLimitations: ['Verify certified copy from court archive.'],
    establishedFacts: ['FIR registered at PS Model Town, Lahore.'],
    allegations: ['Cheque dishonour alleged under Section 489-F PPC.'],
    disputedFacts: ['Whether cheque was issued as security.'],
    legalIssues: ['Does the offence fall outside the prohibitory clause?'],
    applicableLaw: ['Section 497(2) CrPC 1898'],
    prosecutionArguments: ['Accused issued instrument knowingly.'],
    defenceArguments: ['Maximum sentence is 3 years; bail is the rule.'],
    aiLegalAnalysis: 'Further inquiry applies pending commercial ledger audit.',
    recommendations: ['Press post-arrest bail under Section 497(2) CrPC.'],
    draftOrPreparationText: 'BEFORE THE SESSIONS JUDGE, LAHORE\nBail Petition',
    draftTitle: 'Post-Arrest Bail Grounds',
    urduRequested: true,
    urduExplanation: 'ضمانت بطور حق بنتی ہے۔',
    authorities: [
      {
        court: 'Supreme Court of Pakistan',
        caseTitle: 'Tariq Bashir v. The State',
        decisionDate: '1995',
        citation: 'PLD 1995 SC 34',
        legalProposition: 'Grant of bail is the rule in non-prohibitory offences.',
        sourceLink: 'https://www.supremecourt.gov.pk/judgment.pdf',
        verificationStatus: 'VERIFIED',
        verificationNote: 'Matched retrieved PDF.',
        authorityType: 'BINDING',
        bindingRationale: 'Binding under Art. 189.',
      },
    ],
  };

  const mdWithUrdu = formatReportAsMarkdown(sampleReport, { includeUrdu: true });
  assert.ok(mdWithUrdu.includes("# HASSAN'S AI LEGAL RESEARCH DESK — PAKISTAN"));
  assert.ok(mdWithUrdu.includes('## Part A. Retrieved Grounded Sources'));
  assert.ok(mdWithUrdu.includes('[Supreme Court of Pakistan](https://www.supremecourt.gov.pk/judgment.pdf)'));
  assert.ok(mdWithUrdu.includes('## 01. Established Facts'));
  assert.ok(mdWithUrdu.includes('## 10. Post-Arrest Bail Grounds'));
  assert.ok(mdWithUrdu.includes('## 11. Urdu Explanation (اردو قانونی وضاحت)'));
  assert.ok(mdWithUrdu.includes('## 12. Authorities & Verification Status Matrix (1)'));
  assert.ok(mdWithUrdu.includes('### 1. Tariq Bashir v. The State'));

  const mdEnglishOnly = formatReportAsMarkdown(sampleReport, { includeUrdu: false });
  assert.equal(mdEnglishOnly.includes('## 11. Urdu Explanation'), false);
});



