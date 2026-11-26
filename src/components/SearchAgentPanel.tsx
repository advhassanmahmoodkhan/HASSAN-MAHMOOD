import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  History,
  Loader2,
  Scale,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { SimpleMarkdown } from './SimpleMarkdown';
import {
  SEARCH_AGENT_JURISDICTIONS,
  SEARCH_AGENT_MODES,
  formatSearchAgentReportAsMarkdown,
  validateSearchAgentRequest,
} from '../lib/legalValidation';
import type {
  SearchAgentFollowUpTurn,
  SearchAgentHistoryEntry,
  SearchAgentJurisdiction,
  SearchAgentMode,
  SearchAgentReport,
  SearchAgentRequest,
  SearchAuthorityStatus,
  VerificationStatus,
} from '../types/legal';

interface SearchAgentPanelProps {
  historyEntries: SearchAgentHistoryEntry[];
  activeEntryId: string | null;
  onSaveRun: (request: SearchAgentRequest, report: SearchAgentReport) => void;
  onSelectEntry: (id: string) => void;
  onDeleteEntry: (id: string) => void;
  onClearHistory: () => void;
  onAppendFollowUp: (entryId: string, turns: SearchAgentFollowUpTurn[]) => void;
  onOpenKnowledgeBase: () => void;
}

const PROGRESS_STAGES = [
  '1. Classifying assignment & jurisdiction hierarchy...',
  '2. Generating targeted legal search queries...',
  '3. Executing free-tier Gemini Search Grounding & fallback providers...',
  '4. Opening accessible webpages & PDF documents...',
  '5. Extracting propositions, comparing authorities & reconciling verification...',
];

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

function AuthorityBadge({ status }: { status: SearchAuthorityStatus }) {
  const styles: Record<SearchAuthorityStatus, string> = {
    BINDING: 'border-[#0B1F3A] bg-[#0B1F3A] text-white',
    PERSUASIVE: 'border-slate-300 bg-slate-100 text-slate-800',
    STATUTORY: 'border-sky-300 bg-sky-50 text-sky-900',
    COMPARATIVE: 'border-indigo-200 bg-indigo-50 text-indigo-900',
    'POTENTIALLY OUTDATED': 'border-amber-300 bg-amber-50 text-amber-900',
    OVERRULED: 'border-red-300 bg-red-50 text-red-900',
  };
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        styles[status] || styles.PERSUASIVE
      }`}
    >
      {status}
    </span>
  );
}

export const SearchAgentPanel: React.FC<SearchAgentPanelProps> = ({
  historyEntries,
  activeEntryId,
  onSaveRun,
  onSelectEntry,
  onDeleteEntry,
  onClearHistory,
  onAppendFollowUp,
  onOpenKnowledgeBase,
}) => {
  const [question, setQuestion] = useState('');
  const [jurisdiction, setJurisdiction] = useState<SearchAgentJurisdiction>(
    SEARCH_AGENT_JURISDICTIONS[0]
  );
  const [mode, setMode] = useState<SearchAgentMode>('Deep Legal Research');
  const [targetUrlsRaw, setTargetUrlsRaw] = useState('');
  const [includeUploadedKbPdfs, setIncludeUploadedKbPdfs] = useState(true);
  const [includeUrdu, setIncludeUrdu] = useState(false);

  const [kbStats, setKbStats] = useState<{ docs: number; sources: number }>({
    docs: 0,
    sources: 0,
  });

  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [progressIndex, setProgressIndex] = useState(0);

  const [copied, setCopied] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [isFollowUpSending, setIsFollowUpSending] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const activeEntry = historyEntries.find((e) => e.id === activeEntryId) ?? null;
  const activeReport = activeEntry?.report ?? null;

  useEffect(() => {
    let mounted = true;
    fetch('/api/knowledge-base')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        setKbStats({
          docs: Array.isArray(data.documents) ? data.documents.length : 0,
          sources: Array.isArray(data.sources) ? data.sources.length : 0,
        });
      })
      .catch(() => {
        // Ignore non-blocking badge lookup error
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isSearching) {
      setProgressIndex(0);
      return;
    }
    const interval = setInterval(() => {
      setProgressIndex((prev) => (prev < PROGRESS_STAGES.length - 1 ? prev + 1 : prev));
    }, 2400);
    return () => clearInterval(interval);
  }, [isSearching]);

  const handleLoadSample = () => {
    setValidationErrors([]);
    setApiError(null);
    setQuestion(
      'Analyze post-arrest bail principles under Section 497(2) CrPC for offences not falling within the prohibitory clause, comparing Supreme Court of Pakistan and Lahore High Court precedents.'
    );
    setJurisdiction('Pakistan — Punjab District Judiciary & LHC');
    setMode('Deep Legal Research');
    setTargetUrlsRaw('https://www.supremecourt.gov.pk/');
    setIncludeUploadedKbPdfs(true);
  };

  const handleClearForm = () => {
    setValidationErrors([]);
    setApiError(null);
    setQuestion('');
    setTargetUrlsRaw('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUrls = targetUrlsRaw
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean);

    const request: SearchAgentRequest = {
      question,
      jurisdiction,
      mode,
      targetUrls,
      includeUploadedKbPdfs,
      includeUrdu,
    };

    const validation = validateSearchAgentRequest(request);
    if (!validation.valid) {
      setValidationErrors(validation.errors);
      return;
    }

    setValidationErrors([]);
    setApiError(null);
    setIsSearching(true);

    try {
      const response = await fetch('/api/search-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      const data = await response.json();
      if (!response.ok) {
        setApiError(data.error || 'Search Agent request failed.');
        return;
      }
      onSaveRun(request, data as SearchAgentReport);
    } catch {
      setApiError('Unable to reach Search Agent backend endpoint.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleDownload = (format: 'md' | 'txt') => {
    if (!activeReport) return;
    const content = formatSearchAgentReportAsMarkdown(activeReport);
    const blob = new Blob([content], {
      type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle = activeReport.question
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40);
    a.download = `hassan-search-agent-${safeTitle || 'report'}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyReport = async () => {
    if (!activeReport) return;
    const text = formatSearchAgentReportAsMarkdown(activeReport);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry || !activeReport) return;
    const trimmed = followUpInput.trim();
    if (!trimmed) {
      setFollowUpError('Enter a follow-up question.');
      return;
    }

    setFollowUpError(null);
    const userTurn: SearchAgentFollowUpTurn = {
      id: `saf-u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      createdAtIso: new Date().toISOString(),
    };
    const priorTurns = activeEntry.followUps;
    onAppendFollowUp(activeEntry.id, [userTurn]);
    setFollowUpInput('');
    setIsFollowUpSending(true);

    try {
      const response = await fetch('/api/search-agent/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report: activeReport,
          history: priorTurns,
          question: trimmed,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setFollowUpError(data.error || 'Follow-up request failed.');
        return;
      }
      onAppendFollowUp(activeEntry.id, [
        {
          id: `saf-m-${Date.now()}`,
          role: 'model',
          text: data.reply,
          createdAtIso: new Date().toISOString(),
          retrievedSources: Array.isArray(data.retrievedSources) ? data.retrievedSources : [],
          limitationNote: data.limitationNote,
        },
      ]);
    } catch {
      setFollowUpError('Unable to reach follow-up API endpoint.');
    } finally {
      setIsFollowUpSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] flex flex-col xl:flex-row gap-6 items-start">
      {/* Main Search Agent Column */}
      <div className="flex-1 min-w-0 w-full space-y-6">
        {/* Search Agent Query Form */}
        <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span className="font-semibold text-[#0B1F3A]">Integrated Module</span>
                <span aria-hidden="true">·</span>
                <span>Free-Tier Grounded Search Architecture</span>
                <span aria-hidden="true">·</span>
                <span>No Paid APIs</span>
              </div>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-[#0B1F3A] flex items-center gap-2">
                <Search className="h-5 w-5 text-[#0B1F3A]" aria-hidden="true" />
                HASSAN&apos;S AI SEARCH AGENT
              </h1>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-3xl">
                Multi-step Pakistani &amp; comparative legal search agent. Prioritizes Pakistan Code, Punjab Gazette, Supreme Court (Art. 189), and Lahore High Court (Art. 201), reads accessible webpages/PDFs, and reconciles every citation against retrieved evidence.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLoadSample}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50"
              >
                Load Sample Query
              </button>
              <button
                type="button"
                onClick={handleClearForm}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="sa-question"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Legal Research Question or Statutory / Case-Law Assignment
              </label>
              <textarea
                id="sa-question"
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g., Search Supreme Court and Lahore High Court judgments on Section 497(2) CrPC further inquiry in 489-F PPC, or check recent amendments to CNSA 1997..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="sa-jurisdiction"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Target Jurisdiction &amp; Court Hierarchy
                </label>
                <select
                  id="sa-jurisdiction"
                  value={jurisdiction}
                  onChange={(e) => setJurisdiction(e.target.value as SearchAgentJurisdiction)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {SEARCH_AGENT_JURISDICTIONS.map((jur) => (
                    <option key={jur} value={jur}>
                      {jur}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="sa-mode"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Research Mode
                </label>
                <select
                  id="sa-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as SearchAgentMode)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  {SEARCH_AGENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="sa-target-urls"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Optional Specific Webpage or PDF URLs to Open &amp; Inspect (comma or newline separated)
              </label>
              <input
                id="sa-target-urls"
                type="text"
                value={targetUrlsRaw}
                onChange={(e) => setTargetUrlsRaw(e.target.value)}
                placeholder="e.g., https://www.supremecourt.gov.pk/, https://pakistancode.gov.pk/english/"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeUploadedKbPdfs}
                    onChange={(e) => setIncludeUploadedKbPdfs(e.target.checked)}
                    className="h-4 w-4 accent-[#0B1F3A]"
                  />
                  <span>
                    Include Uploaded Knowledge Base PDFs ({kbStats.docs})
                  </span>
                </label>

                <button
                  type="button"
                  onClick={onOpenKnowledgeBase}
                  className="text-xs font-medium text-[#0B1F3A] underline hover:text-[#163661]"
                >
                  Manage Knowledge Base ({kbStats.sources} sources · {kbStats.docs} PDFs)
                </button>

                <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeUrdu}
                    onChange={(e) => setIncludeUrdu(e.target.checked)}
                    className="h-4 w-4 accent-[#0B1F3A]"
                  />
                  <span>Include Urdu Summary (اردو خلاصہ)</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSearching}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0B1F3A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#163661] disabled:opacity-50 shrink-0"
              >
                {isSearching ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isSearching ? 'Searching & Verifying...' : 'Run AI Search Agent'}</span>
              </button>
            </div>

            {validationErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-1"
              >
                <p className="font-semibold">Please correct the following:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {validationErrors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {apiError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 flex items-start gap-2.5 text-xs text-red-900"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
                <span>{apiError}</span>
              </div>
            )}
          </form>
        </section>

        {/* Live Workflow Progress Indicator */}
        {isSearching && (
          <section
            aria-live="polite"
            className="rounded-lg border border-slate-200 bg-white p-5 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-sm font-bold text-[#0B1F3A]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>HASSAN&apos;S AI SEARCH AGENT — Executing Multi-Step Research Workflow</span>
            </div>
            <ol className="space-y-2 text-xs">
              {PROGRESS_STAGES.map((stage, idx) => {
                const done = idx < progressIndex;
                const active = idx === progressIndex;
                return (
                  <li
                    key={stage}
                    className={`flex items-center gap-2 ${
                      done
                        ? 'text-emerald-800 font-medium'
                        : active
                          ? 'text-[#0B1F3A] font-semibold'
                          : 'text-slate-400'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{stage}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* Active Search Agent Structured Report */}
        {!isSearching && activeReport && (
          <div className="space-y-6">
            {/* Report Header & Download Actions */}
            <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-[#0B1F3A]">{activeReport.mode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeReport.jurisdiction}</span>
                    <span aria-hidden="true">·</span>
                    <span>Model: {activeReport.modelUsed} (Free Tier)</span>
                  </div>
                  <h2 className="text-lg font-bold text-[#0B1F3A]">{activeReport.question}</h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload('md')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download .MD
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('txt')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download .TXT
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyReport}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* Workflow & Provider Audit Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#0B1F3A]">Workflow Execution Steps</p>
                  <ul className="space-y-1.5 text-xs">
                    {activeReport.workflowSteps.map((step) => (
                      <li key={step.id} className="flex items-start gap-2">
                        {step.status === 'completed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                        )}
                        <div>
                          <span className="font-semibold text-slate-900">{step.label}: </span>
                          <span className="text-slate-600">{step.detail}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    Search Providers &amp; Free-Tier Audit
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {activeReport.providerAttempts.map((p) => (
                      <li key={p.providerId} className="flex items-start gap-2">
                        {p.succeeded ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                        )}
                        <div>
                          <span className="font-semibold text-slate-900">{p.providerLabel}</span>
                          <span className="text-slate-500"> [{p.costTier} · {p.resultCount} hit(s)]</span>
                          <p className="text-slate-600">{p.note}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Gaps & Limitations Notice */}
              {activeReport.knowledgeGapsAndLimitations.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3.5 space-y-1.5 text-xs text-amber-950">
                  <p className="font-bold flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    Official Access Limitations &amp; Epistemic Gaps
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {activeReport.knowledgeGapsAndLimitations.map((gap, idx) => (
                      <li key={idx}>{gap}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Executive Summary & Statutory Framework */}
              <div className="space-y-4 pt-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0B1F3A] mb-1.5">
                    Executive Legal Synthesis (Distinguished from Primary Source Text)
                  </h3>
                  <SimpleMarkdown text={activeReport.executiveSummary} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="rounded-md border border-slate-200 p-4 space-y-2">
                    <h4 className="text-xs font-bold text-[#0B1F3A]">
                      Legal Issues Identified
                    </h4>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {activeReport.legalIssuesIdentified.map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-md border border-slate-200 p-4 space-y-2">
                    <h4 className="text-xs font-bold text-[#0B1F3A]">
                      Statutory Framework &amp; Amendments
                    </h4>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {activeReport.statutoryFramework.map((statute, idx) => (
                        <li key={idx}>{statute}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Scale className="h-4 w-4" aria-hidden="true" />
                    Comparative Analysis of Binding vs Persuasive Authorities
                  </h4>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                    {activeReport.authorityComparison.map((comp, idx) => (
                      <li key={idx}>{comp}</li>
                    ))}
                  </ul>
                </div>

                {activeReport.urduSummary && (
                  <div
                    dir="rtl"
                    lang="ur"
                    className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-right"
                  >
                    <h4 className="text-sm font-bold text-[#0B1F3A]">اردو خلاصہ</h4>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap leading-loose">
                      {activeReport.urduSummary}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Judgments & Authority Verification Cards */}
            <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  Judgments &amp; Authorities Verification ({activeReport.judgments.length})
                </h3>
                <p className="text-xs text-slate-600">
                  Every cited judgment is checked against retrieved search results and opened documents. Unmatched authorities cannot retain VERIFIED or unsupported OVERRULED status.
                </p>
              </div>

              {activeReport.judgments.length === 0 ? (
                <p className="text-xs text-slate-600">
                  No case judgments were cited for this research assignment.
                </p>
              ) : (
                <div className="space-y-3">
                  {activeReport.judgments.map((j, idx) => (
                    <article
                      key={`${j.caseTitle}-${idx}`}
                      className="rounded-md border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-[#0B1F3A]">{j.caseTitle}</h4>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {j.court} · Citation: <span className="font-medium">{j.reportedCitation}</span> · Case No: {j.caseNumber} · Date: {j.decisionDate} · Para/Page: {j.relevantParagraphOrPage}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <AuthorityBadge status={j.authorityStatus} />
                          <VerificationBadge status={j.verificationStatus} />
                        </div>
                      </div>

                      <p className="text-xs text-slate-800 leading-relaxed">
                        <span className="font-semibold text-[#0B1F3A]">Proposition: </span>
                        {j.legalProposition}
                      </p>

                      <div className="text-[11px] text-slate-600 space-y-1">
                        <p>
                          <span className="font-semibold">Authority Classification: </span>
                          {j.statusRationale}
                        </p>
                        <p>
                          <span className="font-semibold">Verification Audit: </span>
                          {j.verificationNote}
                        </p>
                        {j.overruledEvidenceNote && (
                          <p className="text-amber-900 font-medium">
                            {j.overruledEvidenceNote}
                          </p>
                        )}
                      </div>

                      {j.sourceLink && (
                        <div>
                          <a
                            href={j.sourceLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1F3A] underline hover:text-[#163661] break-all"
                          >
                            <span>Source Link: {j.sourceLink}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Retrieved External Sources & Opened Webpages/PDFs */}
            <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Globe className="h-4 w-4" aria-hidden="true" />
                    Retrieved Clickable Sources ({activeReport.retrievedSources.length})
                  </h3>
                  {activeReport.retrievedSources.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      No live external search URLs were retrieved.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {activeReport.retrievedSources.map((src, idx) => (
                        <li
                          key={`${src.url}-${idx}`}
                          className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1"
                        >
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#0B1F3A] underline hover:text-[#163661] break-all"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>{src.domain}</span>
                            {src.isOfficialPakistanSource && (
                              <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800">
                                Official PK Domain
                              </span>
                            )}
                            {src.httpStatus && <span>HTTP {src.httpStatus}</span>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    Opened Webpages &amp; PDF Inspections ({activeReport.openedDocuments.length})
                  </h3>
                  {activeReport.openedDocuments.length === 0 ? (
                    <p className="text-xs text-slate-600">
                      No target or discovered webpages/PDFs were opened in this run.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {activeReport.openedDocuments.map((doc, idx) => (
                        <li
                          key={`${doc.url}-${idx}`}
                          className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0B1F3A] truncate">
                              {doc.title || doc.domain}
                            </span>
                            <span
                              className={`text-[11px] font-semibold shrink-0 ${
                                doc.accessible ? 'text-emerald-700' : 'text-amber-800'
                              }`}
                            >
                              {doc.accessible
                                ? `Accessible (HTTP ${doc.httpStatus})`
                                : `Inaccessible (${doc.httpStatus ?? 'Blocked/Timeout'})`}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">{doc.note}</p>
                          {doc.excerpt && (
                            <p className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded p-2 line-clamp-3">
                              {doc.excerpt}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            {/* Follow-Up Conversation Section */}
            <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  Follow-Up Research Conversation
                </h3>
                <p className="text-xs text-slate-600">
                  Ask targeted follow-up questions anchored to this report&apos;s retrieved authorities and statutory framework.
                </p>
              </div>

              {activeEntry && activeEntry.followUps.length > 0 && (
                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {activeEntry.followUps.map((turn) => (
                    <div
                      key={turn.id}
                      className={`rounded-md border p-3.5 text-xs ${
                        turn.role === 'user'
                          ? 'border-[#0B1F3A]/20 bg-[#0B1F3A]/5 ml-0 sm:ml-8'
                          : 'border-slate-200 bg-slate-50 mr-0 sm:mr-8'
                      }`}
                    >
                      <p className="font-bold text-[#0B1F3A] mb-1">
                        {turn.role === 'user' ? 'Counsel Follow-Up' : "Hassan's AI Search Agent"}
                      </p>
                      <SimpleMarkdown text={turn.text} />
                      {turn.limitationNote && (
                        <p className="mt-2 text-[11px] text-amber-800">{turn.limitationNote}</p>
                      )}
                      {turn.retrievedSources && turn.retrievedSources.length > 0 && (
                        <ul className="mt-2 pt-2 border-t border-slate-200 space-y-1">
                          {turn.retrievedSources.map((s, sIdx) => (
                            <li key={sIdx}>
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B1F3A] underline"
                              >
                                <span>{s.title}</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleFollowUpSubmit} noValidate className="space-y-2">
                {followUpError && (
                  <p role="alert" className="text-xs text-red-700">
                    {followUpError}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <label htmlFor="sa-followup-input" className="sr-only">
                    Follow-up legal search question
                  </label>
                  <input
                    id="sa-followup-input"
                    type="text"
                    value={followUpInput}
                    onChange={(e) => setFollowUpInput(e.target.value)}
                    placeholder="Ask a follow-up question on the retrieved authorities, distinguishing points, or statutory wording..."
                    className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isFollowUpSending}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#163661] disabled:opacity-50 shrink-0"
                  >
                    {isFollowUpSending ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Ask Follow-Up</span>
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>

      {/* Right Rail: Search Agent Session History */}
      <aside className="w-full xl:w-[310px] shrink-0 rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <History className="h-4 w-4" aria-hidden="true" />
              Search Agent History ({historyEntries.length})
            </h2>
            <p className="text-[11px] text-slate-500">Session memory only</p>
          </div>
          {historyEntries.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs font-medium text-slate-600 hover:text-red-700"
            >
              Clear All
            </button>
          )}
        </div>

        {historyEntries.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 leading-relaxed">
            Completed AI Search Agent runs appear here for instant recall and follow-up review during this session.
          </p>
        ) : (
          <ul className="space-y-2 max-h-[540px] overflow-y-auto">
            {historyEntries.map((entry) => {
              const isActive = entry.id === activeEntryId;
              return (
                <li
                  key={entry.id}
                  className={`rounded-md border p-2.5 text-xs space-y-1.5 ${
                    isActive
                      ? 'border-[#0B1F3A] bg-[#0B1F3A]/5'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectEntry(entry.id)}
                    className="w-full text-left font-semibold text-[#0B1F3A] hover:underline line-clamp-2"
                  >
                    {entry.report.question}
                  </button>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="truncate">{entry.report.mode}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(entry.id)}
                      aria-label={`Delete search history entry ${entry.report.question}`}
                      className="text-slate-400 hover:text-red-700 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
};
