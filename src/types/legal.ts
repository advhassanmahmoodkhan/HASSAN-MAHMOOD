export type LegalModuleId =
  | 'legal_research'
  | 'criminal_case_analysis'
  | 'statutory_research'
  | 'case_law_research'
  | 'judgment_verification'
  | 'bail_strategy'
  | 'fir_challan_analysis'
  | 'evidence_witness_analysis'
  | 'legal_drafting'
  | 'courtroom_preparation';

export type VerificationStatus =
  | 'VERIFIED'
  | 'PARTIALLY VERIFIED'
  | 'UNVERIFIED'
  | 'NOT FOUND';

export type AuthorityBindingType = 'BINDING' | 'PERSUASIVE' | 'STATUTORY';

export type PunjabForum =
  | 'Punjab District Judiciary — Magistrate (Sec. 30)'
  | 'Punjab District Judiciary — Sessions / ASJ Court'
  | 'Punjab Special Court (CNSA / ATC / PECA)'
  | 'Lahore High Court (Principal Seat / Benches)'
  | 'Supreme Court of Pakistan';

export interface GroundedSourceChunk {
  title: string;
  url: string;
  domain: string;
  isOfficialPakistanSource: boolean;
  verifiedReachable?: boolean;
  httpStatus?: number | null;
}

export interface LegalAuthority {
  court: string;
  caseTitle: string;
  decisionDate: string;
  citation: string;
  authorityType: AuthorityBindingType;
  bindingRationale: string;
  legalProposition: string;
  sourceLink: string;
  verificationStatus: VerificationStatus;
  verificationNote: string;
}

export interface StructuredLegalReport {
  id: string;
  moduleId: LegalModuleId;
  moduleTitle: string;
  matterTitle: string;
  forum: PunjabForum;
  jurisdiction: string;
  offenceSections: string;
  generatedAtIso: string;
  urduRequested: boolean;

  // Grounding & source boundary
  searchExecuted: boolean;
  searchQueries: string[];
  retrievedSources: GroundedSourceChunk[];
  officialAccessLimitations: string[];

  // Separated factual & legal layers
  establishedFacts: string[];
  allegations: string[];
  disputedFacts: string[];
  legalIssues: string[];
  applicableLaw: string[];
  prosecutionArguments: string[];
  defenceArguments: string[];
  aiLegalAnalysis: string;
  recommendations: string[];

  // Module-specific draft or courtroom outline
  draftOrPreparationText?: string;
  draftTitle?: string;

  // Optional Urdu explanation
  urduExplanation?: string;

  // Authorities table
  authorities: LegalAuthority[];
}

export interface LegalResearchRequest {
  moduleId: LegalModuleId;
  matterTitle: string;
  forum: PunjabForum;
  offenceSections: string;
  factsAndContext: string;
  specificQuestions: string;
  citationOrUrlToVerify?: string;
  draftingReliefType?: string;
  includeUrdu: boolean;
}

export interface VerificationChecklistItem {
  id: string;
  label: string;
  category: 'Statutory' | 'Precedent' | 'Procedural' | 'Source';
  checked: boolean;
  detail: string;
}

export interface SessionHistoryEntry {
  id: string;
  createdAtIso: string;
  request: LegalResearchRequest;
  report: StructuredLegalReport;
  checklist: VerificationChecklistItem[];
}

export interface UrlVerificationResult {
  url: string;
  allowedOfficialDomain: boolean;
  domain: string;
  reachable: boolean;
  httpStatus: number | null;
  pageTitle: string | null;
  note: string;
}

export type SourceCategory =
  | 'Federal Legislation'
  | 'Punjab Legislation'
  | 'Supreme Court Judgments'
  | 'Lahore High Court Judgments'
  | 'Government Notifications';

export type KnowledgeSourceType =
  | 'Official Gazette Publication'
  | 'Official Consolidated Legislation'
  | 'Official Court Judgment'
  | 'Secondary Commentary';

export type KnowledgeJurisdiction =
  | 'Federal (Pakistan)'
  | 'Punjab'
  | 'Supreme Court of Pakistan'
  | 'Lahore High Court'
  | 'Other Provincial / Special';

export type AmendmentVerificationStatus =
  | 'Verified Against Gazette'
  | 'Unverified Amendment Status'
  | 'Superseded / Historical';

export interface KnowledgeSourceRecord {
  id: string;
  title: string;
  institution: string;
  jurisdiction: KnowledgeJurisdiction;
  sourceCategory: SourceCategory;
  sourceType: KnowledgeSourceType;
  url: string;
  dateAccessed: string | null;
  verificationStatus: VerificationStatus;
  amendmentStatus: AmendmentVerificationStatus;
  notes: string;
  lastCheckNote?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface KnowledgeSourceInput {
  title: string;
  institution: string;
  jurisdiction: KnowledgeJurisdiction;
  sourceCategory: SourceCategory;
  sourceType: KnowledgeSourceType;
  url: string;
  dateAccessed?: string | null;
  verificationStatus?: VerificationStatus;
  amendmentStatus?: AmendmentVerificationStatus;
  notes?: string;
}

export interface KnowledgePdfDocument {
  id: string;
  legislationTitle: string;
  enactmentYear: string;
  amendmentDate: string;
  sourceUrl: string;
  version: string;
  sourceType: KnowledgeSourceType;
  jurisdiction: KnowledgeJurisdiction;
  courtOrInstitution: string;
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  uploadedAtIso: string;
  amendmentStatus: AmendmentVerificationStatus;
  authenticityStatus: VerificationStatus;
  treatedAsCurrentLaw: false;
  notes: string;
}

export interface KnowledgePdfUploadInput {
  legislationTitle: string;
  enactmentYear: string;
  amendmentDate: string;
  sourceUrl: string;
  version: string;
  sourceType: KnowledgeSourceType;
  jurisdiction: KnowledgeJurisdiction;
  courtOrInstitution: string;
  amendmentStatus?: AmendmentVerificationStatus;
  authenticityStatus?: VerificationStatus;
  notes?: string;
  fileName: string;
  fileBase64: string;
}

export interface KnowledgeFilterState {
  search: string;
  category: string;
  jurisdiction: string;
  institution: string;
  sourceType: string;
}

export type ChatModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAtIso: string;
  model?: ChatModelId;
  searchExecuted?: boolean;
  searchQueries?: string[];
  retrievedSources?: GroundedSourceChunk[];
  limitationNote?: string;
}

export interface LegalChatRequest {
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  model: ChatModelId;
  useGoogleSearch: boolean;
  includeUrdu: boolean;
  activeMatterContext?: string;
}

export interface LegalChatResponse {
  reply: string;
  modelUsed: ChatModelId;
  searchExecuted: boolean;
  searchQueries: string[];
  retrievedSources: GroundedSourceChunk[];
  limitationNote?: string;
}

export interface MapsReviewSnippet {
  text: string;
  author?: string;
  uri?: string;
}

export interface MapsGroundedPlace {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets: MapsReviewSnippet[];
}

export interface MapsGroundingRequest {
  query: string;
  latitude?: number;
  longitude?: number;
  locationLabel?: string;
}

export interface MapsGroundingResponse {
  query: string;
  locationUsed: {
    latitude: number;
    longitude: number;
    label: string;
  };
  markdownText: string;
  places: MapsGroundedPlace[];
  generatedAtIso: string;
}

export type SearchAgentMode =
  | 'Quick Legal Search'
  | 'Deep Legal Research'
  | 'Official Sources Only'
  | 'Recent Judgments Search'
  | 'Statutory Amendment Research'
  | 'Comparative and International Law'
  | 'Legal Issue Analysis';

export type SearchAgentJurisdiction =
  | 'Pakistan — Punjab District Judiciary & LHC'
  | 'Pakistan — Federal & Supreme Court'
  | 'Pakistan — Other High Courts (SHC/PHC/BHC/IHC)'
  | 'Comparative & International Law';

export type SearchAuthorityStatus =
  | 'BINDING'
  | 'PERSUASIVE'
  | 'STATUTORY'
  | 'COMPARATIVE'
  | 'POTENTIALLY OUTDATED'
  | 'OVERRULED';

export interface SearchAgentWorkflowStep {
  id: string;
  label: string;
  status: 'completed' | 'limited' | 'skipped';
  detail: string;
}

export interface SearchProviderAttempt {
  providerId: string;
  providerLabel: string;
  costTier: 'FREE_TIER' | 'FREE_OPEN_API' | 'LOCAL';
  executed: boolean;
  succeeded: boolean;
  resultCount: number;
  note: string;
}

export interface OpenedDocumentSummary {
  url: string;
  title: string;
  domain: string;
  accessible: boolean;
  httpStatus: number | null;
  contentType: string;
  isPdf: boolean;
  excerpt: string;
  note: string;
}

export interface SearchAgentJudgment {
  caseTitle: string;
  court: string;
  caseNumber: string;
  decisionDate: string;
  reportedCitation: string;
  relevantParagraphOrPage: string;
  legalProposition: string;
  authorityStatus: SearchAuthorityStatus;
  statusRationale: string;
  overruledEvidenceNote?: string;
  sourceLink: string;
  verificationStatus: VerificationStatus;
  verificationNote: string;
}

export interface SearchAgentRequest {
  question: string;
  jurisdiction: SearchAgentJurisdiction;
  mode: SearchAgentMode;
  targetUrls?: string[];
  includeUploadedKbPdfs: boolean;
  includeUrdu: boolean;
}

export interface SearchAgentReport {
  id: string;
  question: string;
  jurisdiction: SearchAgentJurisdiction;
  mode: SearchAgentMode;
  generatedAtIso: string;
  modelUsed: ChatModelId;
  freeTierOnly: true;

  workflowSteps: SearchAgentWorkflowStep[];
  generatedQueries: string[];
  providerAttempts: SearchProviderAttempt[];
  retrievedSources: GroundedSourceChunk[];
  openedDocuments: OpenedDocumentSummary[];
  uploadedKbDocsConsulted: Array<{
    id: string;
    title: string;
    version: string;
    authenticityStatus: VerificationStatus;
    amendmentStatus: AmendmentVerificationStatus;
  }>;

  executiveSummary: string;
  legalIssuesIdentified: string[];
  statutoryFramework: string[];
  judgments: SearchAgentJudgment[];
  authorityComparison: string[];
  knowledgeGapsAndLimitations: string[];
  urduSummary?: string;
}

export interface SearchAgentFollowUpTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAtIso: string;
  retrievedSources?: GroundedSourceChunk[];
  limitationNote?: string;
}

export interface SearchAgentHistoryEntry {
  id: string;
  createdAtIso: string;
  request: SearchAgentRequest;
  report: SearchAgentReport;
  followUps: SearchAgentFollowUpTurn[];
}

