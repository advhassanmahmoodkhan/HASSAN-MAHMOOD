import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileText,
  FileUp,
  Globe,
  HelpCircle,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  filterKnowledgeDocuments,
  filterKnowledgeSources,
  validateKnowledgeSourceInput,
  validatePdfMetadataInput,
} from '../lib/legalValidation';
import type {
  AmendmentVerificationStatus,
  KnowledgeFilterState,
  KnowledgeJurisdiction,
  KnowledgePdfDocument,
  KnowledgeSourceInput,
  KnowledgeSourceRecord,
  KnowledgeSourceType,
  SourceCategory,
  UrlVerificationResult,
  VerificationStatus,
} from '../types/legal';

const SOURCE_CATEGORIES: SourceCategory[] = [
  'Federal Legislation',
  'Punjab Legislation',
  'Supreme Court Judgments',
  'Lahore High Court Judgments',
  'Government Notifications',
];

const SOURCE_TYPES: KnowledgeSourceType[] = [
  'Official Gazette Publication',
  'Official Consolidated Legislation',
  'Official Court Judgment',
  'Secondary Commentary',
];

const JURISDICTIONS: KnowledgeJurisdiction[] = [
  'Federal (Pakistan)',
  'Punjab',
  'Supreme Court of Pakistan',
  'Lahore High Court',
  'Other Provincial / Special',
];

const AMENDMENT_STATUSES: AmendmentVerificationStatus[] = [
  'Unverified Amendment Status',
  'Verified Against Gazette',
  'Superseded / Historical',
];

const VERIFICATION_STATUSES: VerificationStatus[] = [
  'UNVERIFIED',
  'PARTIALLY VERIFIED',
  'VERIFIED',
  'NOT FOUND',
];

function emptySourceForm(): KnowledgeSourceInput {
  return {
    title: '',
    institution: '',
    jurisdiction: 'Punjab',
    sourceCategory: 'Punjab Legislation',
    sourceType: 'Official Consolidated Legislation',
    url: '',
    dateAccessed: '',
    verificationStatus: 'UNVERIFIED',
    amendmentStatus: 'Unverified Amendment Status',
    notes: '',
  };
}

function VerificationBadge({ status }: { status: VerificationStatus }) {
  switch (status) {
    case 'VERIFIED':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          VERIFIED
        </span>
      );
    case 'PARTIALLY VERIFIED':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          PARTIALLY VERIFIED
        </span>
      );
    case 'NOT FOUND':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 whitespace-nowrap">
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          NOT FOUND
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded border border-orange-200 bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-800 whitespace-nowrap">
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          UNVERIFIED
        </span>
      );
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const KnowledgeBasePanel: React.FC = () => {
  const [sources, setSources] = useState<KnowledgeSourceRecord[]>([]);
  const [documents, setDocuments] = useState<KnowledgePdfDocument[]>([]);
  const [storageNote, setStorageNote] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [filters, setFilters] = useState<KnowledgeFilterState>({
    search: '',
    category: 'ALL',
    jurisdiction: 'ALL',
    institution: 'ALL',
    sourceType: 'ALL',
  });

  // Live ad-hoc URL check bar
  const [quickUrl, setQuickUrl] = useState('https://pakistancode.gov.pk/english/');
  const [quickChecking, setQuickChecking] = useState(false);
  const [quickResult, setQuickResult] = useState<UrlVerificationResult | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Per-row URL check state
  const [verifyingSourceId, setVerifyingSourceId] = useState<string | null>(null);
  const [rowFeedback, setRowFeedback] = useState<Record<string, string>>({});

  // Add/Edit Source modal/drawer form
  const [showSourceForm, setShowSourceForm] = useState(false);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [sourceForm, setSourceForm] = useState<KnowledgeSourceInput>(emptySourceForm);
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const [savingSource, setSavingSource] = useState(false);

  // PDF upload form
  const [showPdfForm, setShowPdfForm] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfMeta, setPdfMeta] = useState({
    legislationTitle: '',
    enactmentYear: '',
    amendmentDate: '',
    sourceUrl: '',
    version: '',
    sourceType: 'Official Consolidated Legislation' as KnowledgeSourceType,
    jurisdiction: 'Punjab' as KnowledgeJurisdiction,
    courtOrInstitution: '',
    notes: '',
  });
  const [pdfErrors, setPdfErrors] = useState<string[]>([]);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  // Edit uploaded PDF metadata inline
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docEditForm, setDocEditForm] = useState<{
    legislationTitle: string;
    enactmentYear: string;
    amendmentDate: string;
    sourceUrl: string;
    version: string;
    sourceType: KnowledgeSourceType;
    jurisdiction: KnowledgeJurisdiction;
    courtOrInstitution: string;
    amendmentStatus: AmendmentVerificationStatus;
    authenticityStatus: VerificationStatus;
    notes: string;
  } | null>(null);
  const [savingDocEdit, setSavingDocEdit] = useState(false);
  const [docEditErrors, setDocEditErrors] = useState<string[]>([]);

  const loadKnowledgeBase = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/knowledge-base');
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error || 'Could not load Legal Knowledge Base.');
        return;
      }
      setSources(Array.isArray(data.sources) ? data.sources : []);
      setDocuments(Array.isArray(data.documents) ? data.documents : []);
      setStorageNote(data.storage?.note || '');
    } catch {
      setLoadError('Network error while loading Legal Knowledge Base.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadKnowledgeBase();
  }, []);

  const institutionOptions = useMemo(() => {
    const set = new Set<string>();
    sources.forEach((s) => s.institution && set.add(s.institution));
    documents.forEach((d) => d.courtOrInstitution && set.add(d.courtOrInstitution));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sources, documents]);

  const filteredSources = useMemo(
    () => filterKnowledgeSources(sources, filters),
    [sources, filters]
  );

  const filteredDocuments = useMemo(
    () => filterKnowledgeDocuments(documents, filters),
    [documents, filters]
  );

  const hasActiveFilters =
    filters.search.trim() !== '' ||
    filters.category !== 'ALL' ||
    filters.jurisdiction !== 'ALL' ||
    filters.institution !== 'ALL' ||
    filters.sourceType !== 'ALL';

  const handleQuickVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickChecking(true);
    setQuickError(null);
    setQuickResult(null);
    try {
      const res = await fetch('/api/verify-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: quickUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuickError(data.error || 'URL verification failed.');
      } else {
        setQuickResult(data as UrlVerificationResult);
      }
    } catch {
      setQuickError('Network error reaching server URL verifier.');
    } finally {
      setQuickChecking(false);
    }
  };

  const handleVerifySourceRow = async (sourceId: string) => {
    setVerifyingSourceId(sourceId);
    try {
      const res = await fetch(`/api/knowledge-base/sources/${sourceId}/verify`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.source) {
        setSources((prev) =>
          prev.map((item) => (item.id === sourceId ? (data.source as KnowledgeSourceRecord) : item))
        );
        if (data.urlCheck?.note) {
          setRowFeedback((prev) => ({ ...prev, [sourceId]: data.urlCheck.note }));
        }
      }
    } catch {
      setRowFeedback((prev) => ({
        ...prev,
        [sourceId]: 'Network error running live URL check.',
      }));
    } finally {
      setVerifyingSourceId(null);
    }
  };

  const openAddSource = () => {
    setEditingSourceId(null);
    setSourceForm(emptySourceForm());
    setSourceErrors([]);
    setShowSourceForm(true);
  };

  const openEditSource = (src: KnowledgeSourceRecord) => {
    setEditingSourceId(src.id);
    setSourceForm({
      title: src.title,
      institution: src.institution,
      jurisdiction: src.jurisdiction,
      sourceCategory: src.sourceCategory,
      sourceType: src.sourceType,
      url: src.url,
      dateAccessed: src.dateAccessed || '',
      verificationStatus: src.verificationStatus,
      amendmentStatus: src.amendmentStatus,
      notes: src.notes,
    });
    setSourceErrors([]);
    setShowSourceForm(true);
  };

  const handleSaveSource = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateKnowledgeSourceInput(sourceForm);
    if (!validation.valid) {
      setSourceErrors(validation.errors);
      return;
    }

    setSavingSource(true);
    setSourceErrors([]);
    try {
      const endpoint = editingSourceId
        ? `/api/knowledge-base/sources/${editingSourceId}`
        : '/api/knowledge-base/sources';
      const method = editingSourceId ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sourceForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setSourceErrors(Array.isArray(data.errors) ? data.errors : [data.error || 'Could not save source.']);
        return;
      }
      if (editingSourceId) {
        setSources((prev) =>
          prev.map((s) => (s.id === editingSourceId ? (data as KnowledgeSourceRecord) : s))
        );
      } else {
        setSources((prev) => [data as KnowledgeSourceRecord, ...prev]);
      }
      setShowSourceForm(false);
      setEditingSourceId(null);
    } catch {
      setSourceErrors(['Network error while saving source record.']);
    } finally {
      setSavingSource(false);
    }
  };

  const handleDeleteSource = async (id: string) => {
    try {
      const res = await fetch(`/api/knowledge-base/sources/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setSources((prev) => prev.filter((s) => s.id !== id));
      }
    } catch {
      // ignore transient network failure
    }
  };

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validatePdfMetadataInput(pdfMeta);
    const errors = [...validation.errors];
    if (!pdfFile) {
      errors.push('Select a PDF document file to upload.');
    } else if (pdfFile.size > 10 * 1024 * 1024) {
      errors.push('PDF file must be 10 MB or smaller.');
    }
    if (errors.length > 0) {
      setPdfErrors(errors);
      return;
    }

    setUploadingPdf(true);
    setPdfErrors([]);
    try {
      const fileBase64 = await readFileAsBase64(pdfFile!);
      const res = await fetch('/api/knowledge-base/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...pdfMeta,
          fileName: pdfFile!.name,
          fileBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPdfErrors(Array.isArray(data.errors) ? data.errors : [data.error || 'PDF upload failed.']);
        return;
      }
      setDocuments((prev) => [data as KnowledgePdfDocument, ...prev]);
      setPdfFile(null);
      setPdfMeta({
        legislationTitle: '',
        enactmentYear: '',
        amendmentDate: '',
        sourceUrl: '',
        version: '',
        sourceType: 'Official Consolidated Legislation',
        jurisdiction: 'Punjab',
        courtOrInstitution: '',
        notes: '',
      });
      setShowPdfForm(false);
    } catch {
      setPdfErrors(['Network error while uploading PDF document.']);
    } finally {
      setUploadingPdf(false);
    }
  };

  const startEditDocument = (doc: KnowledgePdfDocument) => {
    setEditingDocId(doc.id);
    setDocEditErrors([]);
    setDocEditForm({
      legislationTitle: doc.legislationTitle,
      enactmentYear: doc.enactmentYear,
      amendmentDate: doc.amendmentDate === 'Not specified' ? '' : doc.amendmentDate,
      sourceUrl: doc.sourceUrl,
      version: doc.version,
      sourceType: doc.sourceType,
      jurisdiction: doc.jurisdiction,
      courtOrInstitution: doc.courtOrInstitution,
      amendmentStatus: doc.amendmentStatus,
      authenticityStatus: doc.authenticityStatus,
      notes: doc.notes,
    });
  };

  const handleSaveDocEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDocId || !docEditForm) return;
    const validation = validatePdfMetadataInput(docEditForm);
    if (!validation.valid) {
      setDocEditErrors(validation.errors);
      return;
    }
    setSavingDocEdit(true);
    setDocEditErrors([]);
    try {
      const res = await fetch(`/api/knowledge-base/documents/${editingDocId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(docEditForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setDocEditErrors(Array.isArray(data.errors) ? data.errors : [data.error || 'Could not update metadata.']);
        return;
      }
      setDocuments((prev) =>
        prev.map((d) => (d.id === editingDocId ? (data as KnowledgePdfDocument) : d))
      );
      setEditingDocId(null);
      setDocEditForm(null);
    } catch {
      setDocEditErrors(['Network error updating PDF metadata.']);
    } finally {
      setSavingDocEdit(false);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    try {
      const res = await fetch(`/api/knowledge-base/documents/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setDocuments((prev) => prev.filter((d) => d.id !== id));
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      {/* Header & Safeguard Notice */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-mono font-semibold text-[#0B1F3A]">Reference Library</span>
              <span aria-hidden="true">·</span>
              <span>Pakistan &amp; Punjab Criminal Litigation</span>
            </div>
            <h1 className="text-xl font-bold text-[#0B1F3A]">
              Legal Knowledge Base &amp; Official Sources
            </h1>
            <p className="text-sm text-slate-600 max-w-3xl">
              Manage official federal and Punjab statutory portals, Supreme Court and Lahore High Court judgment repositories, government notifications, and uploaded PDF reference texts with transparent verification tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openAddSource}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Source Record
            </button>
            <button
              type="button"
              onClick={() => {
                setPdfErrors([]);
                setShowPdfForm((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163661] whitespace-nowrap shrink-0"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              Upload PDF Document
            </button>
          </div>
        </div>

        {/* Epistemic Distinction & Warning Banner */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-2">
            <div className="flex items-start gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
              <span>Strict Legal Verification &amp; Current-Law Safeguard</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-amber-900">
              <li>
                Uploaded PDF documents are <strong>never automatically treated as current law</strong>. Every file requires manual amendment verification against Official Gazettes before reliance in Court.
              </li>
              <li>
                Unverified amendment statuses and unauthenticated judgment copies trigger explicit warnings. We never fabricate citations or pretend unreachable sites were retrieved.
              </li>
            </ul>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1.5">
            <p className="font-semibold text-[#0B1F3A]">Source Type Hierarchy</p>
            <p>
              <strong>Official Gazette Publication:</strong> Primary enacted statute or government notification text as notified.
            </p>
            <p>
              <strong>Official Consolidated Legislation:</strong> Pakistan Code, Punjab Laws, Police Rules, or PCPS compilations (confirm latest Gazette amendments).
            </p>
            <p>
              <strong>Official Court Judgment:</strong> Supreme Court (Art. 189) &amp; Lahore High Court (Art. 201) rulings.
              <span className="ml-2">
                <strong>Secondary Commentary:</strong> Digests/articles — persuasive background only.
              </span>
            </p>
            {storageNote && (
              <p className="pt-1 text-slate-500 border-t border-slate-200">{storageNote}</p>
            )}
          </div>
        </div>

        {/* Quick Live Official URL Verifier */}
        <form onSubmit={handleQuickVerify} className="flex flex-col gap-2 sm:flex-row pt-1">
          <label htmlFor="kb-quick-url" className="sr-only">
            Check official Pakistan legal URL reachability
          </label>
          <input
            id="kb-quick-url"
            type="url"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="https://pakistancode.gov.pk/english/"
            className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            required
          />
          <button
            type="submit"
            disabled={quickChecking}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {quickChecking ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Checking Host...
              </>
            ) : (
              <>
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                Check Official URL
              </>
            )}
          </button>
        </form>

        {quickError && (
          <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {quickError}
          </p>
        )}
        {quickResult && (
          <div
            className={`rounded-md border p-3 text-xs space-y-1 ${
              quickResult.reachable
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <p className="font-semibold">{quickResult.note}</p>
            {quickResult.pageTitle && (
              <p className="font-mono">Observed Title: {quickResult.pageTitle}</p>
            )}
          </div>
        )}
      </section>

      {/* Add / Edit Source Record Form */}
      {showSourceForm && (
        <section
          aria-label={editingSourceId ? 'Edit source record' : 'Add source record'}
          className="rounded-lg border border-[#0B1F3A]/30 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-base font-bold text-[#0B1F3A]">
              {editingSourceId ? 'Edit Source Record' : 'Add New Legal Source Record'}
            </h2>
            <button
              type="button"
              onClick={() => setShowSourceForm(false)}
              aria-label="Close source form"
              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSaveSource} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="src-title" className="block text-xs font-semibold text-slate-700 mb-1">
                  Source Title
                </label>
                <input
                  id="src-title"
                  type="text"
                  value={sourceForm.title}
                  onChange={(e) => setSourceForm({ ...sourceForm, title: e.target.value })}
                  placeholder="e.g., Gazette of Pakistan — Criminal Law Amendment Act"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="src-institution" className="block text-xs font-semibold text-slate-700 mb-1">
                  Court / Institution
                </label>
                <input
                  id="src-institution"
                  type="text"
                  value={sourceForm.institution}
                  onChange={(e) => setSourceForm({ ...sourceForm, institution: e.target.value })}
                  placeholder="e.g., Ministry of Law & Justice / Lahore High Court"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label htmlFor="src-category" className="block text-xs font-semibold text-slate-700 mb-1">
                  Directory Category
                </label>
                <select
                  id="src-category"
                  value={sourceForm.sourceCategory}
                  onChange={(e) =>
                    setSourceForm({ ...sourceForm, sourceCategory: e.target.value as SourceCategory })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {SOURCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="src-jurisdiction" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jurisdiction
                </label>
                <select
                  id="src-jurisdiction"
                  value={sourceForm.jurisdiction}
                  onChange={(e) =>
                    setSourceForm({ ...sourceForm, jurisdiction: e.target.value as KnowledgeJurisdiction })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {JURISDICTIONS.map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="src-type" className="block text-xs font-semibold text-slate-700 mb-1">
                  Source Type Classification
                </label>
                <select
                  id="src-type"
                  value={sourceForm.sourceType}
                  onChange={(e) =>
                    setSourceForm({ ...sourceForm, sourceType: e.target.value as KnowledgeSourceType })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {SOURCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label htmlFor="src-url" className="block text-xs font-semibold text-slate-700 mb-1">
                  Source URL
                </label>
                <input
                  id="src-url"
                  type="url"
                  value={sourceForm.url}
                  onChange={(e) => setSourceForm({ ...sourceForm, url: e.target.value })}
                  placeholder="https://pakistancode.gov.pk/english/"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="src-accessed" className="block text-xs font-semibold text-slate-700 mb-1">
                  Date Accessed
                </label>
                <input
                  id="src-accessed"
                  type="date"
                  value={sourceForm.dateAccessed || ''}
                  onChange={(e) => setSourceForm({ ...sourceForm, dateAccessed: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="src-verification" className="block text-xs font-semibold text-slate-700 mb-1">
                  Verification Status
                </label>
                <select
                  id="src-verification"
                  value={sourceForm.verificationStatus || 'UNVERIFIED'}
                  onChange={(e) =>
                    setSourceForm({
                      ...sourceForm,
                      verificationStatus: e.target.value as VerificationStatus,
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {VERIFICATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="src-amendment" className="block text-xs font-semibold text-slate-700 mb-1">
                  Amendment Status
                </label>
                <select
                  id="src-amendment"
                  value={sourceForm.amendmentStatus || 'Unverified Amendment Status'}
                  onChange={(e) =>
                    setSourceForm({
                      ...sourceForm,
                      amendmentStatus: e.target.value as AmendmentVerificationStatus,
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {AMENDMENT_STATUSES.map((am) => (
                    <option key={am} value={am}>
                      {am}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="src-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                Scope &amp; Verification Notes
              </label>
              <textarea
                id="src-notes"
                rows={2}
                value={sourceForm.notes || ''}
                onChange={(e) => setSourceForm({ ...sourceForm, notes: e.target.value })}
                placeholder="Note coverage, latest checked Gazette date, or access caveats..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
              />
            </div>

            {sourceErrors.length > 0 && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-1">
                {sourceErrors.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSourceForm(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSource}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163661] disabled:opacity-60"
              >
                {savingSource && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingSourceId ? 'Save Source Changes' : 'Save Source Record'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Upload PDF Document Form */}
      {showPdfForm && (
        <section
          aria-label="Upload PDF document"
          className="rounded-lg border border-[#0B1F3A]/30 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Upload Reference PDF Document
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Uploaded PDFs are indexed as reference copies only and are never automatically treated as current law.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPdfForm(false)}
              aria-label="Close PDF upload form"
              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleUploadPdf} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="pdf-file" className="block text-xs font-semibold text-slate-700 mb-1">
                  PDF File (Max 10 MB)
                </label>
                <input
                  id="pdf-file"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                  className="block w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 file:mr-3 file:rounded file:border-0 file:bg-[#0B1F3A] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white hover:file:bg-[#163661]"
                />
              </div>

              <div>
                <label htmlFor="pdf-title" className="block text-xs font-semibold text-slate-700 mb-1">
                  Legislation / Judgment Title
                </label>
                <input
                  id="pdf-title"
                  type="text"
                  value={pdfMeta.legislationTitle}
                  onChange={(e) => setPdfMeta({ ...pdfMeta, legislationTitle: e.target.value })}
                  placeholder="e.g., Punjab Control of Narcotic Substances Act 2024"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
              <div>
                <label htmlFor="pdf-year" className="block text-xs font-semibold text-slate-700 mb-1">
                  Enactment / Decision Year
                </label>
                <input
                  id="pdf-year"
                  type="text"
                  value={pdfMeta.enactmentYear}
                  onChange={(e) => setPdfMeta({ ...pdfMeta, enactmentYear: e.target.value })}
                  placeholder="e.g., 1898 or 2024"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pdf-amendment-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Amendment Date
                </label>
                <input
                  id="pdf-amendment-date"
                  type="date"
                  value={pdfMeta.amendmentDate}
                  onChange={(e) => setPdfMeta({ ...pdfMeta, amendmentDate: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pdf-version" className="block text-xs font-semibold text-slate-700 mb-1">
                  Version / Gazette Ref
                </label>
                <input
                  id="pdf-version"
                  type="text"
                  value={pdfMeta.version}
                  onChange={(e) => setPdfMeta({ ...pdfMeta, version: e.target.value })}
                  placeholder="e.g., Consolidated 2024 / Gazette Extra."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pdf-institution" className="block text-xs font-semibold text-slate-700 mb-1">
                  Court / Institution
                </label>
                <input
                  id="pdf-institution"
                  type="text"
                  value={pdfMeta.courtOrInstitution}
                  onChange={(e) => setPdfMeta({ ...pdfMeta, courtOrInstitution: e.target.value })}
                  placeholder="e.g., Provincial Assembly of Punjab"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label htmlFor="pdf-source-url" className="block text-xs font-semibold text-slate-700 mb-1">
                  Source URL (Where Obtained)
                </label>
                <input
                  id="pdf-source-url"
                  type="url"
                  value={pdfMeta.sourceUrl}
                  onChange={(e) => setPdfMeta({ ...pdfMeta, sourceUrl: e.target.value })}
                  placeholder="https://pakistancode.gov.pk/..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pdf-jurisdiction" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jurisdiction
                </label>
                <select
                  id="pdf-jurisdiction"
                  value={pdfMeta.jurisdiction}
                  onChange={(e) =>
                    setPdfMeta({ ...pdfMeta, jurisdiction: e.target.value as KnowledgeJurisdiction })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {JURISDICTIONS.map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pdf-source-type" className="block text-xs font-semibold text-slate-700 mb-1">
                  Source Type Classification
                </label>
                <select
                  id="pdf-source-type"
                  value={pdfMeta.sourceType}
                  onChange={(e) =>
                    setPdfMeta({ ...pdfMeta, sourceType: e.target.value as KnowledgeSourceType })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {SOURCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pdf-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                Editorial / Amendment Audit Notes
              </label>
              <textarea
                id="pdf-notes"
                rows={2}
                value={pdfMeta.notes}
                onChange={(e) => setPdfMeta({ ...pdfMeta, notes: e.target.value })}
                placeholder="Record Gazette issue number, sections amended, or verification reminders..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
              />
            </div>

            {pdfErrors.length > 0 && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-1">
                {pdfErrors.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPdfForm(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingPdf}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163661] disabled:opacity-60"
              >
                {uploadingPdf && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Upload Reference PDF
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search & Multi-Facet Filter Bar */}
      <section aria-label="Search and filter knowledge base" className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="Search by legislation, court, institution, URL, year, or version..."
              aria-label="Search knowledge base by legislation, court, or URL"
              className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() =>
                setFilters({
                  search: '',
                  category: 'ALL',
                  jurisdiction: 'ALL',
                  institution: 'ALL',
                  sourceType: 'ALL',
                })
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600 mb-1">
              Legislation / Category
            </label>
            <select
              id="filter-category"
              value={filters.category}
              onChange={(e) => setFilters({ ...filters, category: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            >
              <option value="ALL">All Categories</option>
              {SOURCE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-jurisdiction" className="block text-xs font-medium text-slate-600 mb-1">
              Jurisdiction
            </label>
            <select
              id="filter-jurisdiction"
              value={filters.jurisdiction}
              onChange={(e) => setFilters({ ...filters, jurisdiction: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            >
              <option value="ALL">All Jurisdictions</option>
              {JURISDICTIONS.map((j) => (
                <option key={j} value={j}>
                  {j}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-institution" className="block text-xs font-medium text-slate-600 mb-1">
              Court / Institution
            </label>
            <select
              id="filter-institution"
              value={filters.institution}
              onChange={(e) => setFilters({ ...filters, institution: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            >
              <option value="ALL">All Courts &amp; Institutions</option>
              {institutionOptions.map((inst) => (
                <option key={inst} value={inst}>
                  {inst}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-source-type" className="block text-xs font-medium text-slate-600 mb-1">
              Source Type
            </label>
            <select
              id="filter-source-type"
              value={filters.sourceType}
              onChange={(e) => setFilters({ ...filters, sourceType: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            >
              <option value="ALL">All Source Types</option>
              {SOURCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {loadError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {loadError}
        </div>
      )}

      {/* Official & Custom Source Directory */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-[#0B1F3A]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Official &amp; Curated Legal Source Directory
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            Showing {filteredSources.length} of {sources.length} sources
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading official source directory...
          </div>
        ) : filteredSources.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              No source records match the current filters.
            </p>
            <p className="text-xs text-slate-500">
              Adjust your search terms or click Add Source Record to add a new legislation or judgment portal.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredSources.map((src) => {
              const needsWarning =
                src.verificationStatus !== 'VERIFIED' ||
                src.amendmentStatus !== 'Verified Against Gazette';
              return (
                <article key={src.id} className="p-5 hover:bg-slate-50/60 space-y-3">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-semibold text-[#0B1F3A]">{src.sourceCategory}</span>
                        <span aria-hidden="true">·</span>
                        <span>{src.sourceType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{src.jurisdiction}</span>
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-[#0B1F3A]">
                        {src.title}
                      </h3>

                      <p className="text-xs text-slate-700">
                        <span className="font-semibold">Institution:</span> {src.institution}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[#0B1F3A] hover:underline break-all"
                        >
                          {src.url}
                        </a>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Accessed: {src.dateAccessed || 'Not yet accessed'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <VerificationBadge status={src.verificationStatus} />
                      <button
                        type="button"
                        disabled={verifyingSourceId === src.id}
                        onClick={() => handleVerifySourceRow(src.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                      >
                        {verifyingSourceId === src.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Globe className="h-3.5 w-3.5" />
                        )}
                        Check URL
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditSource(src)}
                        aria-label={`Edit source ${src.title}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSource(src.id)}
                        aria-label={`Remove source ${src.title}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:border-red-200 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#163661] whitespace-nowrap"
                      >
                        Open
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  {src.notes && <p className="text-xs text-slate-600 leading-relaxed">{src.notes}</p>}

                  {(rowFeedback[src.id] || src.lastCheckNote) && (
                    <p className="text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                      Server Check: {rowFeedback[src.id] || src.lastCheckNote}
                    </p>
                  )}

                  {needsWarning && (
                    <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong>Verification Warning:</strong> {src.amendmentStatus} · Source Verification: {src.verificationStatus}. Confirm latest amendments and judgment authenticity directly before citing in Court.
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Uploaded Reference PDF Library */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#0B1F3A]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Uploaded Reference PDF Library
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            Showing {filteredDocuments.length} of {documents.length} PDFs
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading uploaded PDF documents...</div>
        ) : filteredDocuments.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              {documents.length === 0
                ? 'No reference PDFs uploaded yet.'
                : 'No uploaded PDFs match the current search or filters.'}
            </p>
            <p className="text-xs text-slate-500">
              Upload official statutes, Gazette notifications, or judgment PDFs with full enactment and amendment metadata.
            </p>
            {documents.length === 0 && (
              <button
                type="button"
                onClick={() => setShowPdfForm(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163661]"
              >
                <FileUp className="h-3.5 w-3.5" />
                Upload First PDF
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredDocuments.map((doc) => {
              const isEditing = editingDocId === doc.id && docEditForm;
              return (
                <article key={doc.id} className="p-5 space-y-3">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-semibold text-[#0B1F3A]">{doc.sourceType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.jurisdiction}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Year: {doc.enactmentYear}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Version: {doc.version}</span>
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-[#0B1F3A]">
                        {doc.legislationTitle}
                      </h3>

                      <div className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-slate-700 sm:grid-cols-2">
                        <p>
                          <span className="font-semibold">Court / Institution:</span> {doc.courtOrInstitution}
                        </p>
                        <p className="font-mono tabular-nums">
                          <span className="font-sans font-semibold">Amendment Date:</span> {doc.amendmentDate}
                        </p>
                        <p>
                          <span className="font-semibold">File:</span>{' '}
                          <span className="font-mono">{doc.fileName}</span> ({formatBytes(doc.fileSizeBytes)})
                        </p>
                        <p className="font-mono tabular-nums truncate">
                          <span className="font-sans font-semibold">SHA-256:</span> {doc.sha256.slice(0, 16)}…
                        </p>
                      </div>

                      {doc.sourceUrl && (
                        <p className="text-xs">
                          <span className="font-semibold text-slate-700">Source URL:</span>{' '}
                          <a
                            href={doc.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[#0B1F3A] hover:underline break-all"
                          >
                            {doc.sourceUrl}
                          </a>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <VerificationBadge status={doc.authenticityStatus} />
                      <a
                        href={`/api/knowledge-base/documents/${doc.id}/file`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#163661] whitespace-nowrap"
                      >
                        Open PDF
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() => startEditDocument(doc)}
                        aria-label={`Edit metadata for ${doc.legislationTitle}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit Metadata
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDocument(doc.id)}
                        aria-label={`Delete PDF ${doc.legislationTitle}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:border-red-200 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>

                  {doc.notes && <p className="text-xs text-slate-600">{doc.notes}</p>}

                  {/* Mandatory Safeguard Warning: Never automatically treated as current law */}
                  <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Uploaded Reference Copy — Not Automatically Treated as Current Law.</strong> Amendment Status: <strong>{doc.amendmentStatus}</strong> · Authenticity Status: <strong>{doc.authenticityStatus}</strong>. Verify subsequent amendments or court authenticity against Official Gazettes / Pakistan Code / Punjab Laws / Certified Court Copies.
                    </span>
                  </div>

                  {isEditing && docEditForm && (
                    <form
                      onSubmit={handleSaveDocEdit}
                      noValidate
                      className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3"
                    >
                      <p className="text-xs font-bold text-[#0B1F3A]">Update Document Metadata &amp; Audit Status</p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Legislation Title
                          </label>
                          <input
                            type="text"
                            value={docEditForm.legislationTitle}
                            onChange={(e) =>
                              setDocEditForm({ ...docEditForm, legislationTitle: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Version
                          </label>
                          <input
                            type="text"
                            value={docEditForm.version}
                            onChange={(e) =>
                              setDocEditForm({ ...docEditForm, version: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Amendment Date
                          </label>
                          <input
                            type="date"
                            value={docEditForm.amendmentDate}
                            onChange={(e) =>
                              setDocEditForm({ ...docEditForm, amendmentDate: e.target.value })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Manual Amendment Review
                          </label>
                          <select
                            value={docEditForm.amendmentStatus}
                            onChange={(e) =>
                              setDocEditForm({
                                ...docEditForm,
                                amendmentStatus: e.target.value as AmendmentVerificationStatus,
                              })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            {AMENDMENT_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Document Authenticity Status
                          </label>
                          <select
                            value={docEditForm.authenticityStatus}
                            onChange={(e) =>
                              setDocEditForm({
                                ...docEditForm,
                                authenticityStatus: e.target.value as VerificationStatus,
                              })
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            {VERIFICATION_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {docEditErrors.length > 0 && (
                        <div role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                          {docEditErrors.join(' ')}
                        </div>
                      )}

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDocId(null);
                            setDocEditForm(null);
                          }}
                          className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingDocEdit}
                          className="rounded bg-[#0B1F3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163661]"
                        >
                          {savingDocEdit ? 'Saving...' : 'Save Metadata'}
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
