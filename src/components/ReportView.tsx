import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  HelpCircle,
  Loader2,
  Printer,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  formatReportAsMarkdown,
  formatReportAsTextBrief,
} from '../lib/legalValidation';
import type {
  LegalAuthority,
  StructuredLegalReport,
  VerificationStatus,
} from '../types/legal';

export type ReportLanguageMode = 'en' | 'en_ur';

interface ReportViewProps {
  report: StructuredLegalReport;
  onOpenChecklist: () => void;
  onUrduGenerated: (reportId: string, urduExplanation: string) => void;
}

function StatusBadge({ status }: { status: VerificationStatus }) {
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

function AuthorityTypeLabel({ authority }: { authority: LegalAuthority }) {
  const labelMap = {
    BINDING: 'Binding Authority',
    PERSUASIVE: 'Persuasive Only',
    STATUTORY: 'Statutory Law',
  } as const;
  const colorMap = {
    BINDING: 'text-[#0B1F3A] border-[#0B1F3A]/20 bg-[#F2F6FA]',
    PERSUASIVE: 'text-slate-700 border-slate-200 bg-slate-50',
    STATUTORY: 'text-indigo-900 border-indigo-200 bg-indigo-50',
  } as const;

  return (
    <span
      className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${colorMap[authority.authorityType]}`}
    >
      {labelMap[authority.authorityType]}
    </span>
  );
}

export const ReportView: React.FC<ReportViewProps> = ({
  report,
  onOpenChecklist,
  onUrduGenerated,
}) => {
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [languageMode, setLanguageMode] = useState<ReportLanguageMode>(
    report.urduExplanation ? 'en_ur' : 'en'
  );
  const [urduLoading, setUrduLoading] = useState(false);
  const [urduError, setUrduError] = useState<string | null>(null);

  useEffect(() => {
    setLanguageMode(report.urduExplanation ? 'en_ur' : 'en');
    setUrduLoading(false);
    setUrduError(null);
  }, [report.id]);

  const requestUrduExplanation = async () => {
    setUrduLoading(true);
    setUrduError(null);
    try {
      const response = await fetch('/api/urdu-explanation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ report }),
      });
      const data = await response.json();
      if (!response.ok) {
        setUrduError(data.error || 'Could not generate Urdu explanation.');
        return;
      }
      if (typeof data.urduExplanation === 'string' && data.urduExplanation.trim()) {
        onUrduGenerated(report.id, data.urduExplanation.trim());
      } else {
        setUrduError('Empty Urdu explanation received.');
      }
    } catch {
      setUrduError('Network error while generating Urdu explanation.');
    } finally {
      setUrduLoading(false);
    }
  };

  const handleSelectLanguageMode = (mode: ReportLanguageMode) => {
    setLanguageMode(mode);
    if (mode === 'en_ur' && !report.urduExplanation && !urduLoading) {
      void requestUrduExplanation();
    }
  };

  const copyTextWithFallback = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyBrief = async () => {
    const ok = await copyTextWithFallback(
      formatReportAsTextBrief(report, { includeUrdu: languageMode === 'en_ur' })
    );
    if (ok) {
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    }
  };

  const triggerDownload = (content: string, mimeType: string, extension: 'txt' | 'md') => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeSlug = report.matterTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    link.download = `legal-brief-${safeSlug || 'pakistan'}.${extension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadTxt = () => {
    const content = formatReportAsTextBrief(report, {
      includeUrdu: languageMode === 'en_ur',
    });
    triggerDownload(content, 'text/plain;charset=utf-8', 'txt');
  };

  const handleDownloadMarkdown = () => {
    const content = formatReportAsMarkdown(report, {
      includeUrdu: languageMode === 'en_ur',
    });
    triggerDownload(content, 'text/markdown;charset=utf-8', 'md');
  };

  const handleCopyDraft = async () => {
    if (!report.draftOrPreparationText) return;
    const ok = await copyTextWithFallback(report.draftOrPreparationText);
    if (ok) {
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 2000);
    }
  };

  return (
    <article className="print-container space-y-6">
      {/* Header & Export Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
        <div className="space-y-4 border-b border-slate-200 pb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-[#0B1F3A]">{report.moduleTitle}</span>
              <span aria-hidden="true">·</span>
              <span>{report.forum}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {new Date(report.generatedAtIso).toLocaleString()}
              </span>
            </div>
            <h2 className="text-xl font-bold text-[#0B1F3A]">{report.matterTitle}</h2>
            {report.offenceSections && (
              <p className="font-mono text-xs text-slate-600 tabular-nums">
                Provisions: {report.offenceSections}
              </p>
            )}
          </div>

          <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-1">
            <div
              role="group"
              aria-label="Analysis language mode"
              className="inline-flex items-center rounded-md border border-slate-300 bg-slate-100 p-0.5 shrink-0"
            >
              <button
                type="button"
                aria-pressed={languageMode === 'en'}
                onClick={() => handleSelectLanguageMode('en')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  languageMode === 'en'
                    ? 'bg-white text-[#0B1F3A] shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                English Only
              </button>
              <button
                type="button"
                aria-pressed={languageMode === 'en_ur'}
                onClick={() => handleSelectLanguageMode('en_ur')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  languageMode === 'en_ur'
                    ? 'bg-white text-[#0B1F3A] shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                English + Urdu
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenChecklist}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Audit Checklist
              </button>
              <button
                type="button"
                onClick={handleCopyBrief}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copiedBrief ? 'Copied Brief' : 'Copy Brief'}
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export .txt
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export .md
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#163661] whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print Brief
              </button>
            </div>
          </div>
        </div>

        {/* Epistemic Boundary: Retrieved Source Material vs AI Analysis */}
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-xs font-bold tracking-wide text-[#0B1F3A]">
              Part A · Retrieved Grounded Sources
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              {report.searchExecuted
                ? `Live web grounding executed (${report.searchQueries.length} search ${
                    report.searchQueries.length === 1 ? 'query' : 'queries'
                  }). Links below were actually observed during retrieval.`
                : 'No live search grounding links were returned for this query.'}
            </p>

            {report.searchQueries.length > 0 && (
              <p className="mt-2 font-mono text-xs text-slate-500">
                Queries: {report.searchQueries.join(' | ')}
              </p>
            )}

            {report.retrievedSources.length > 0 ? (
              <ul className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-md">
                {report.retrievedSources.map((src, idx) => (
                  <li key={idx} className="px-3 py-2.5 text-xs flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{src.title}</p>
                      <p className="font-mono text-slate-500 truncate mt-0.5">
                        {src.domain} · {src.isOfficialPakistanSource ? 'Official .gov.pk Source' : 'External Web Source'}
                      </p>
                    </div>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#0B1F3A] hover:underline whitespace-nowrap shrink-0"
                    >
                      Open
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                No direct external URLs retrieved. Rely strictly on primary statutes and verified court copies before citing.
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-bold tracking-wide text-[#0B1F3A]">
              Official Access Limitations &amp; Verification Boundary
            </h3>
            <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-2">
              <div className="flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                <p className="font-medium text-slate-900">
                  Source Material vs. AI Synthesis: Sections 01–09 below represent AI-structured analysis of your case inputs and retrieved web snippets—never a substitute for certified judgments or official Gazettes.
                </p>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-slate-600">
                {report.officialAccessLimitations.map((lim, idx) => (
                  <li key={idx}>{lim}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Separated Facts, Allegations & Disputed Facts */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              01. Established Facts
            </h3>
            <ul className="mt-3 list-disc pl-4 space-y-1.5 text-sm text-slate-700 leading-relaxed">
              {report.establishedFacts.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              02. Allegations (FIR / Prosecution)
            </h3>
            <ul className="mt-3 list-disc pl-4 space-y-1.5 text-sm text-slate-700 leading-relaxed">
              {report.allegations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              03. Disputed Facts
            </h3>
            <ul className="mt-3 list-disc pl-4 space-y-1.5 text-sm text-slate-700 leading-relaxed">
              {report.disputedFacts.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>

        <hr className="border-slate-200" />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              04. Legal Issues Framed
            </h3>
            <ol className="mt-3 list-decimal pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
              {report.legalIssues.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ol>
          </div>

          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              05. Applicable Law
            </h3>
            <ul className="mt-3 list-disc pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
              {report.applicableLaw.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>

        <hr className="border-slate-200" />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              06. Prosecution Arguments
            </h3>
            <ul className="mt-3 list-disc pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
              {report.prosecutionArguments.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              07. Defence Arguments
            </h3>
            <ul className="mt-3 list-disc pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
              {report.defenceArguments.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>

        <hr className="border-slate-200" />

        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                08. AI Legal Analysis
              </h3>
              <span className="text-xs font-medium text-slate-500">
                AI Synthesis · Not Primary Authority
              </span>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-sm text-slate-800 leading-relaxed">
              {report.aiLegalAnalysis}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] border-b border-slate-200 pb-2">
              09. Strategic Recommendations &amp; Next Steps
            </h3>
            <ol className="mt-3 list-decimal pl-5 space-y-1.5 text-sm text-slate-800 leading-relaxed">
              {report.recommendations.map((rec, idx) => (
                <li key={idx}>{rec}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Conditional Draft or Courtroom Preparation Output */}
      {report.draftOrPreparationText && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#0B1F3A]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                10. {report.draftTitle || 'Draft / Courtroom Preparation Text'}
              </h3>
            </div>
            <button
              type="button"
              onClick={handleCopyDraft}
              className="no-print inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copiedDraft ? 'Copied Draft' : 'Copy Draft'}
            </button>
          </div>
          <pre className="mt-4 whitespace-pre-wrap font-mono text-xs sm:text-sm text-slate-800 leading-relaxed bg-slate-50 p-4 rounded-md border border-slate-200">
            {report.draftOrPreparationText}
          </pre>
        </div>
      )}

      {/* Toggleable Urdu Explanation */}
      {languageMode === 'en_ur' && (
        <div
          aria-label="Urdu explanation section"
          className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              11. Urdu Explanation
            </h3>
            <span dir="rtl" lang="ur" className="urdu-text text-sm font-bold text-[#0B1F3A]">
              اردو قانونی وضاحت
            </span>
          </div>

          {urduLoading && (
            <div className="mt-4 flex items-center gap-2 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-[#0B1F3A]" aria-hidden="true" />
              <span>Generating Urdu explanation for the analysis sections...</span>
            </div>
          )}

          {!urduLoading && urduError && (
            <div className="mt-4 flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between">
              <span>{urduError}</span>
              <button
                type="button"
                onClick={requestUrduExplanation}
                className="rounded border border-red-300 bg-white px-3 py-1 font-medium text-red-800 hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                Retry Urdu Generation
              </button>
            </div>
          )}

          {!urduLoading && !urduError && report.urduExplanation && (
            <p className="mt-4 urdu-text text-base text-slate-900 whitespace-pre-wrap">
              {report.urduExplanation}
            </p>
          )}
        </div>
      )}

      {/* Authorities & Verification Matrix */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-1 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              12. Authorities &amp; Verification Status Matrix
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Supreme Court (Art. 189) &amp; Lahore High Court (Art. 201) are binding on Punjab District Judiciary; other High Courts are persuasive only.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            {report.authorities.length} {report.authorities.length === 1 ? 'Authority' : 'Authorities'}
          </span>
        </div>

        {report.authorities.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">
            No specific case citations were returned with sufficient verification confidence. Consult official Pakistan Code, Punjab Laws, Supreme Court, and Lahore High Court repositories directly.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <th className="py-2.5 px-3">Court &amp; Weight</th>
                  <th className="py-2.5 px-3">Case Title &amp; Date</th>
                  <th className="py-2.5 px-3">Citation</th>
                  <th className="py-2.5 px-3">Legal Proposition</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.authorities.map((auth, idx) => (
                  <tr key={idx} className="align-top hover:bg-slate-50/60">
                    <td className="py-3 px-3 space-y-1.5 min-w-[160px]">
                      <p className="font-medium text-slate-900">{auth.court}</p>
                      <AuthorityTypeLabel authority={auth} />
                      <p className="text-xs text-slate-500">{auth.bindingRationale}</p>
                    </td>
                    <td className="py-3 px-3 min-w-[180px]">
                      <p className="font-semibold text-slate-900">{auth.caseTitle}</p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums mt-1">
                        {auth.decisionDate || 'Date N/A'}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-800 whitespace-nowrap tabular-nums">
                      {auth.citation || 'N/A'}
                    </td>
                    <td className="py-3 px-3 text-xs sm:text-sm text-slate-700 min-w-[240px]">
                      <p>{auth.legalProposition}</p>
                      {auth.verificationNote && (
                        <p className="mt-1.5 text-xs text-slate-500">
                          Note: {auth.verificationNote}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {auth.sourceLink ? (
                        <a
                          href={auth.sourceLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1F3A] hover:underline"
                        >
                          Source
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">Not available</span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusBadge status={auth.verificationStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </article>
  );
};
