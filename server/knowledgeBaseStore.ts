import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  isSafeHttpUrl,
  validateKnowledgeSourceInput,
  validatePdfMetadataInput,
} from '../src/lib/legalValidation';
import type {
  AmendmentVerificationStatus,
  KnowledgePdfDocument,
  KnowledgePdfUploadInput,
  KnowledgeSourceInput,
  KnowledgeSourceRecord,
  UrlVerificationResult,
  VerificationStatus,
} from '../src/types/legal';

const DATA_DIR = path.resolve(process.cwd(), 'data', 'knowledge-base');
const SOURCES_FILE = path.join(DATA_DIR, 'sources.json');
const DOCUMENTS_FILE = path.join(DATA_DIR, 'documents.json');
const PDFS_DIR = path.join(DATA_DIR, 'pdfs');

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB limit
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ensureStorageDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PDFS_DIR, { recursive: true });
}

function buildInitialSources(): KnowledgeSourceRecord[] {
  const now = new Date().toISOString();
  const seeds: Array<Omit<KnowledgeSourceRecord, 'createdAtIso' | 'updatedAtIso'>> = [
    {
      id: 'src-pakistan-code',
      title: 'The Pakistan Code (Federal Legislation Portal)',
      institution: 'Ministry of Law & Justice, Government of Pakistan',
      jurisdiction: 'Federal (Pakistan)',
      sourceCategory: 'Federal Legislation',
      sourceType: 'Official Consolidated Legislation',
      url: 'https://pakistancode.gov.pk/english/',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes:
        'Primary federal statutory repository for PPC 1860, CrPC 1898, QSO 1984, CNSA 1997, and PECA 2016. Cross-check latest Gazette amendments before citing.',
    },
    {
      id: 'src-pitb-law-portal',
      title: 'Punjab Law Portal (PITB)',
      institution: 'Punjab Information Technology Board / Government of Punjab',
      jurisdiction: 'Punjab',
      sourceCategory: 'Punjab Legislation',
      sourceType: 'Official Consolidated Legislation',
      url: 'https://www.pitb.gov.pk/law_portal',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes:
        'Digital portal indexing Punjab provincial laws and statutory portals; confirm exact text against official Punjab Gazette notifications.',
    },
    {
      id: 'src-lhc-portal',
      title: 'Lahore High Court — Official Portal & Judgments',
      institution: 'Lahore High Court',
      jurisdiction: 'Lahore High Court',
      sourceCategory: 'Lahore High Court Judgments',
      sourceType: 'Official Court Judgment',
      url: 'https://www.lhc.gov.pk/',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes:
        'Binding precedent on Punjab District Judiciary under Article 201 of the Constitution. Verify certified copies and approved judgment status.',
    },
    {
      id: 'src-punjab-police-rules',
      title: 'Punjab Police — Rules & Regulations',
      institution: 'Punjab Police / Home Department, Government of Punjab',
      jurisdiction: 'Punjab',
      sourceCategory: 'Government Notifications',
      sourceType: 'Official Consolidated Legislation',
      url: 'https://punjabpolice.gov.pk/RulesandRegs',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes:
        'Police Rules 1934, standing orders, and departmental regulations governing FIR registration, investigation, and police custody in Punjab.',
    },
    {
      id: 'src-pcps-criminal-laws',
      title: 'Punjab Criminal Prosecution Service — Criminal Laws',
      institution: 'Punjab Criminal Prosecution Service (PCPS)',
      jurisdiction: 'Punjab',
      sourceCategory: 'Punjab Legislation',
      sourceType: 'Official Consolidated Legislation',
      url: 'https://pcps.punjab.gov.pk/criminal_laws',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes:
        'Consolidated provincial criminal law reference compiled by the Punjab Prosecution Department; verify recent amendments in Punjab Gazette.',
    },
    {
      id: 'src-supreme-court',
      title: 'Supreme Court of Pakistan — Judgments & Cause Lists',
      institution: 'Supreme Court of Pakistan',
      jurisdiction: 'Supreme Court of Pakistan',
      sourceCategory: 'Supreme Court Judgments',
      sourceType: 'Official Court Judgment',
      url: 'https://www.supremecourt.gov.pk/',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes:
        'Apex court judgments binding nationwide under Article 189 of the Constitution. Confirm full-bench / larger-bench status and certified text.',
    },
    {
      id: 'src-punjab-laws-gazette',
      title: 'Punjab Laws Online — Official Statutes & Gazette',
      institution: 'Law & Parliamentary Affairs Department, Government of Punjab',
      jurisdiction: 'Punjab',
      sourceCategory: 'Government Notifications',
      sourceType: 'Official Gazette Publication',
      url: 'https://punjablaws.gov.pk/',
      dateAccessed: null,
      verificationStatus: 'UNVERIFIED',
      amendmentStatus: 'Unverified Amendment Status',
      notes:
        'Primary Punjab Provincial Assembly enactments, ordinances, and Punjab Gazette publications.',
    },
  ];

  return seeds.map((s) => ({
    ...s,
    createdAtIso: now,
    updatedAtIso: now,
  }));
}

function readJsonArray<T>(filePath: string, fallbackFactory?: () => T[]): T[] {
  ensureStorageDirs();
  if (!fs.existsSync(filePath)) {
    const initial = fallbackFactory ? fallbackFactory() : [];
    fs.writeFileSync(filePath, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(filePath: string, data: T[]): void {
  ensureStorageDirs();
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function getKnowledgeBaseStorageInfo() {
  return {
    mode: 'local-filesystem',
    directory: 'data/knowledge-base',
    persistentAcrossServerRestarts: true,
    note: 'Source records and uploaded PDFs are stored locally on the server disk (data/knowledge-base) with no paid external services. Client case facts and FIR details remain session-only and are never stored here.',
  };
}

export function listKnowledgeSources(): KnowledgeSourceRecord[] {
  return readJsonArray<KnowledgeSourceRecord>(SOURCES_FILE, buildInitialSources);
}

export function createKnowledgeSource(input: KnowledgeSourceInput): {
  source?: KnowledgeSourceRecord;
  errors?: string[];
} {
  const validation = validateKnowledgeSourceInput(input);
  if (!validation.valid) {
    return { errors: validation.errors };
  }

  const now = new Date().toISOString();
  const sources = listKnowledgeSources();
  const allowedStatuses: VerificationStatus[] = [
    'VERIFIED',
    'PARTIALLY VERIFIED',
    'UNVERIFIED',
    'NOT FOUND',
  ];
  const verificationStatus: VerificationStatus =
    input.verificationStatus && allowedStatuses.includes(input.verificationStatus)
      ? input.verificationStatus
      : 'UNVERIFIED';

  const allowedAmendments: AmendmentVerificationStatus[] = [
    'Verified Against Gazette',
    'Unverified Amendment Status',
    'Superseded / Historical',
  ];
  const amendmentStatus: AmendmentVerificationStatus =
    input.amendmentStatus && allowedAmendments.includes(input.amendmentStatus)
      ? input.amendmentStatus
      : 'Unverified Amendment Status';

  const record: KnowledgeSourceRecord = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    institution: input.institution.trim(),
    jurisdiction: input.jurisdiction,
    sourceCategory: input.sourceCategory,
    sourceType: input.sourceType,
    url: input.url.trim(),
    dateAccessed: input.dateAccessed?.trim() ? input.dateAccessed.trim() : null,
    verificationStatus,
    amendmentStatus,
    notes: (input.notes || '').trim(),
    createdAtIso: now,
    updatedAtIso: now,
  };

  sources.unshift(record);
  writeJsonArray(SOURCES_FILE, sources);
  return { source: record };
}

export function updateKnowledgeSource(
  id: string,
  input: KnowledgeSourceInput
): { source?: KnowledgeSourceRecord; errors?: string[]; notFound?: boolean } {
  const validation = validateKnowledgeSourceInput(input);
  if (!validation.valid) {
    return { errors: validation.errors };
  }

  const sources = listKnowledgeSources();
  const idx = sources.findIndex((s) => s.id === id);
  if (idx === -1) {
    return { notFound: true };
  }

  const existing = sources[idx];
  const updated: KnowledgeSourceRecord = {
    ...existing,
    title: input.title.trim(),
    institution: input.institution.trim(),
    jurisdiction: input.jurisdiction,
    sourceCategory: input.sourceCategory,
    sourceType: input.sourceType,
    url: input.url.trim(),
    dateAccessed:
      input.dateAccessed !== undefined
        ? input.dateAccessed?.trim() || null
        : existing.dateAccessed,
    verificationStatus: input.verificationStatus || existing.verificationStatus,
    amendmentStatus: input.amendmentStatus || existing.amendmentStatus,
    notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
    updatedAtIso: new Date().toISOString(),
  };

  sources[idx] = updated;
  writeJsonArray(SOURCES_FILE, sources);
  return { source: updated };
}

export function deleteKnowledgeSource(id: string): boolean {
  const sources = listKnowledgeSources();
  const next = sources.filter((s) => s.id !== id);
  if (next.length === sources.length) {
    return false;
  }
  writeJsonArray(SOURCES_FILE, next);
  return true;
}

export function markSourceVerificationCheck(
  id: string,
  urlResult: UrlVerificationResult
): KnowledgeSourceRecord | null {
  const sources = listKnowledgeSources();
  const idx = sources.findIndex((s) => s.id === id);
  if (idx === -1) return null;

  const now = new Date().toISOString();
  let nextStatus: VerificationStatus = 'UNVERIFIED';
  if (urlResult.allowedOfficialDomain && urlResult.reachable) {
    // HTTP reachability confirms host/endpoint exists, not full Gazette amendment parity
    nextStatus = 'PARTIALLY VERIFIED';
  } else if (urlResult.httpStatus === 404 || urlResult.httpStatus === 410) {
    nextStatus = 'NOT FOUND';
  }

  const updated: KnowledgeSourceRecord = {
    ...sources[idx],
    dateAccessed: now.slice(0, 10),
    verificationStatus: nextStatus,
    lastCheckNote: urlResult.pageTitle
      ? `${urlResult.note} Page title: "${urlResult.pageTitle}"`
      : urlResult.note,
    updatedAtIso: now,
  };

  sources[idx] = updated;
  writeJsonArray(SOURCES_FILE, sources);
  return updated;
}

export function listKnowledgeDocuments(): KnowledgePdfDocument[] {
  return readJsonArray<KnowledgePdfDocument>(DOCUMENTS_FILE);
}

function sanitizePdfFileName(raw: string): string {
  const base = path.basename(raw || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
  const ensured = base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
  return ensured.slice(0, 120) || 'document.pdf';
}

export function saveKnowledgePdfDocument(input: KnowledgePdfUploadInput): {
  document?: KnowledgePdfDocument;
  errors?: string[];
} {
  const validation = validatePdfMetadataInput(input);
  if (!validation.valid) {
    return { errors: validation.errors };
  }

  const rawBase64 = typeof input.fileBase64 === 'string' ? input.fileBase64.trim() : '';
  const cleanedBase64 = rawBase64.replace(/^data:application\/pdf;base64,/i, '');
  if (!cleanedBase64) {
    return { errors: ['Please select a PDF file to upload.'] };
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(cleanedBase64, 'base64');
  } catch {
    return { errors: ['Invalid PDF file encoding.'] };
  }

  if (buffer.length === 0) {
    return { errors: ['Uploaded PDF file is empty.'] };
  }
  if (buffer.length > MAX_PDF_BYTES) {
    return { errors: ['Uploaded PDF exceeds the 10 MB maximum file size.'] };
  }
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    return { errors: ['Invalid file format: uploaded file must be a valid PDF (%PDF- header).'] };
  }

  const id = crypto.randomUUID();
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeFileName = sanitizePdfFileName(input.fileName);

  ensureStorageDirs();
  const pdfPath = path.join(PDFS_DIR, `${id}.pdf`);
  fs.writeFileSync(pdfPath, buffer);

  const sourceUrl = (input.sourceUrl || '').trim();
  const doc: KnowledgePdfDocument = {
    id,
    legislationTitle: input.legislationTitle.trim(),
    enactmentYear: input.enactmentYear.trim(),
    amendmentDate: (input.amendmentDate || '').trim() || 'Not specified',
    sourceUrl: sourceUrl && isSafeHttpUrl(sourceUrl) ? sourceUrl : '',
    version: input.version.trim(),
    sourceType: input.sourceType,
    jurisdiction: input.jurisdiction,
    courtOrInstitution: input.courtOrInstitution.trim(),
    fileName: safeFileName,
    fileSizeBytes: buffer.length,
    sha256,
    uploadedAtIso: new Date().toISOString(),
    // Never automatically treat uploaded documents as current law
    amendmentStatus:
      input.amendmentStatus === 'Superseded / Historical'
        ? 'Superseded / Historical'
        : 'Unverified Amendment Status',
    authenticityStatus: 'UNVERIFIED',
    treatedAsCurrentLaw: false,
    notes: (input.notes || '').trim(),
  };

  const docs = listKnowledgeDocuments();
  docs.unshift(doc);
  writeJsonArray(DOCUMENTS_FILE, docs);
  return { document: doc };
}

export function updateKnowledgeDocumentMetadata(
  id: string,
  patch: {
    legislationTitle?: string;
    enactmentYear?: string;
    amendmentDate?: string;
    sourceUrl?: string;
    version?: string;
    sourceType?: KnowledgePdfDocument['sourceType'];
    jurisdiction?: KnowledgePdfDocument['jurisdiction'];
    courtOrInstitution?: string;
    amendmentStatus?: AmendmentVerificationStatus;
    authenticityStatus?: VerificationStatus;
    notes?: string;
  }
): { document?: KnowledgePdfDocument; errors?: string[]; notFound?: boolean } {
  if (!UUID_RE.test(id)) {
    return { notFound: true };
  }
  const docs = listKnowledgeDocuments();
  const idx = docs.findIndex((d) => d.id === id);
  if (idx === -1) return { notFound: true };

  const current = docs[idx];
  const candidate = {
    legislationTitle: patch.legislationTitle ?? current.legislationTitle,
    enactmentYear: patch.enactmentYear ?? current.enactmentYear,
    amendmentDate: patch.amendmentDate ?? current.amendmentDate,
    sourceUrl: patch.sourceUrl ?? current.sourceUrl,
    version: patch.version ?? current.version,
    sourceType: patch.sourceType ?? current.sourceType,
    jurisdiction: patch.jurisdiction ?? current.jurisdiction,
    courtOrInstitution: patch.courtOrInstitution ?? current.courtOrInstitution,
  };

  const validation = validatePdfMetadataInput(candidate);
  if (!validation.valid) {
    return { errors: validation.errors };
  }

  const updated: KnowledgePdfDocument = {
    ...current,
    legislationTitle: candidate.legislationTitle.trim(),
    enactmentYear: candidate.enactmentYear.trim(),
    amendmentDate: candidate.amendmentDate.trim() || 'Not specified',
    sourceUrl: candidate.sourceUrl.trim(),
    version: candidate.version.trim(),
    sourceType: candidate.sourceType,
    jurisdiction: candidate.jurisdiction,
    courtOrInstitution: candidate.courtOrInstitution.trim(),
    amendmentStatus: patch.amendmentStatus ?? current.amendmentStatus,
    authenticityStatus: patch.authenticityStatus ?? current.authenticityStatus,
    // Always false: uploaded copies require independent legal verification
    treatedAsCurrentLaw: false,
    notes: patch.notes !== undefined ? patch.notes.trim() : current.notes,
  };

  docs[idx] = updated;
  writeJsonArray(DOCUMENTS_FILE, docs);
  return { document: updated };
}

export function deleteKnowledgeDocument(id: string): boolean {
  if (!UUID_RE.test(id)) return false;
  const docs = listKnowledgeDocuments();
  const next = docs.filter((d) => d.id !== id);
  if (next.length === docs.length) return false;

  const pdfPath = path.join(PDFS_DIR, `${id}.pdf`);
  if (fs.existsSync(pdfPath)) {
    fs.unlinkSync(pdfPath);
  }
  writeJsonArray(DOCUMENTS_FILE, next);
  return true;
}

export function getKnowledgePdfFilePath(id: string): {
  filePath: string;
  fileName: string;
} | null {
  if (!UUID_RE.test(id)) return null;
  const docs = listKnowledgeDocuments();
  const doc = docs.find((d) => d.id === id);
  if (!doc) return null;

  const pdfPath = path.join(PDFS_DIR, `${id}.pdf`);
  if (!fs.existsSync(pdfPath)) return null;
  return { filePath: pdfPath, fileName: doc.fileName };
}
