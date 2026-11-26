import React, { useEffect, useState } from 'react';
import { Search, Loader2, ExternalLink, RotateCcw, Sparkles } from 'lucide-react';
import { DRAFTING_TYPES, PUNJAB_FORUMS, getModuleConfig } from '../lib/modules';
import type {
  LegalModuleId,
  LegalResearchRequest,
  PunjabForum,
  UrlVerificationResult,
} from '../types/legal';

interface ResearchFormProps {
  moduleId: LegalModuleId;
  value: LegalResearchRequest;
  onChange: (next: LegalResearchRequest) => void;
  onSubmit: (req: LegalResearchRequest) => void;
  onLoadSample: () => void;
  onReset: () => void;
  isSubmitting: boolean;
  validationErrors: string[];
}

export const ResearchForm: React.FC<ResearchFormProps> = ({
  moduleId,
  value,
  onChange,
  onSubmit,
  onLoadSample,
  onReset,
  isSubmitting,
  validationErrors,
}) => {
  const mod = getModuleConfig(moduleId);
  const [urlCheckResult, setUrlCheckResult] = useState<UrlVerificationResult | null>(null);
  const [urlChecking, setUrlChecking] = useState(false);
  const [urlCheckError, setUrlCheckError] = useState<string | null>(null);

  useEffect(() => {
    setUrlCheckResult(null);
    setUrlCheckError(null);
  }, [moduleId, value.citationOrUrlToVerify]);

  const handleUrlPreCheck = async () => {
    const raw = (value.citationOrUrlToVerify ?? '').trim();
    if (!raw || !/^https?:\/\//i.test(raw)) {
      setUrlCheckError('Enter a full http:// or https:// URL first to run a live server check.');
      setUrlCheckResult(null);
      return;
    }

    setUrlChecking(true);
    setUrlCheckError(null);
    try {
      const res = await fetch('/api/verify-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUrlCheckError(data.error || 'Could not verify URL.');
        setUrlCheckResult(null);
      } else {
        setUrlCheckResult(data as UrlVerificationResult);
      }
    } catch {
      setUrlCheckError('Network error while checking official repository URL.');
      setUrlCheckResult(null);
    } finally {
      setUrlChecking(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(value);
  };

  return (
    <section
      aria-labelledby="module-heading"
      className="no-print rounded-lg border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-mono font-medium text-[#0B1F3A] tabular-nums whitespace-nowrap">
              Module {mod.number}
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Criminal Litigation</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Pakistan (Punjab Default)</span>
          </div>
          <h1 id="module-heading" className="mt-1 text-xl font-bold text-[#0B1F3A]">
            {mod.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-3xl">{mod.description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onLoadSample}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1F3A] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Load Sample Matter
          </button>
          <button
            type="button"
            onClick={() => {
              setUrlCheckResult(null);
              setUrlCheckError(null);
              onReset();
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="matter-title"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Matter Title / Case Reference
            </label>
            <input
              id="matter-title"
              type="text"
              value={value.matterTitle}
              onChange={(e) => onChange({ ...value, matterTitle: e.target.value })}
              placeholder="e.g., Post-Arrest Bail — FIR No. 214/26, PS Model Town"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#0B1F3A]"
              required
            />
          </div>

          <div>
            <label
              htmlFor="punjab-forum"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Forum / Court Hierarchy (Punjab, Pakistan)
            </label>
            <select
              id="punjab-forum"
              value={value.forum}
              onChange={(e) =>
                onChange({ ...value, forum: e.target.value as PunjabForum })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#0B1F3A]"
            >
              {PUNJAB_FORUMS.map((forum) => (
                <option key={forum} value={forum}>
                  {forum}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="offence-sections"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Offences &amp; Statutory Provisions
            </label>
            <input
              id="offence-sections"
              type="text"
              value={value.offenceSections}
              onChange={(e) => onChange({ ...value, offenceSections: e.target.value })}
              placeholder="e.g., Sec 302, 324, 34 PPC · Sec 497 CrPC"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#0B1F3A]"
            />
          </div>

          {mod.requiresDraftingType && (
            <div>
              <label
                htmlFor="drafting-type"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Pleading / Draft Type
              </label>
              <select
                id="drafting-type"
                value={value.draftingReliefType || DRAFTING_TYPES[0]}
                onChange={(e) =>
                  onChange({ ...value, draftingReliefType: e.target.value })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#0B1F3A]"
              >
                {DRAFTING_TYPES.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(mod.requiresCitationOrUrl || moduleId === 'statutory_research' || moduleId === 'case_law_research') && (
            <div>
              <label
                htmlFor="citation-or-url"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {mod.requiresCitationOrUrl
                  ? 'Citation, Case Title, or Official URL to Verify'
                  : 'Optional Official Citation or Repository URL'}
              </label>
              <div className="flex gap-2">
                <input
                  id="citation-or-url"
                  type="text"
                  value={value.citationOrUrlToVerify ?? ''}
                  onChange={(e) =>
                    onChange({ ...value, citationOrUrlToVerify: e.target.value })
                  }
                  placeholder="e.g., https://www.supremecourt.gov.pk/... or 2023 SCMR ..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#0B1F3A]"
                />
                <button
                  type="button"
                  onClick={handleUrlPreCheck}
                  disabled={urlChecking}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {urlChecking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5" />
                  )}
                  Check URL
                </button>
              </div>
              {urlCheckError && (
                <p className="mt-1.5 text-xs text-red-700">{urlCheckError}</p>
              )}
              {urlCheckResult && (
                <p
                  className={`mt-1.5 text-xs ${
                    urlCheckResult.reachable ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {urlCheckResult.note}
                  {urlCheckResult.pageTitle ? ` Title: "${urlCheckResult.pageTitle}"` : ''}
                </p>
              )}
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="facts-context"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            {mod.primaryInputLabel}
          </label>
          <textarea
            id="facts-context"
            rows={4}
            value={value.factsAndContext}
            onChange={(e) => onChange({ ...value, factsAndContext: e.target.value })}
            placeholder={mod.primaryInputPlaceholder}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#0B1F3A]"
            required
          />
        </div>

        <div>
          <label
            htmlFor="specific-questions"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            {mod.questionsLabel}
          </label>
          <textarea
            id="specific-questions"
            rows={2}
            value={value.specificQuestions}
            onChange={(e) => onChange({ ...value, specificQuestions: e.target.value })}
            placeholder={mod.questionsPlaceholder}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none focus:ring-1 focus:ring-[#0B1F3A]"
            required
          />
        </div>

        {validationErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 space-y-1"
          >
            {validationErrors.map((err, i) => (
              <p key={i}>{err}</p>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2 border-t border-slate-100 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={value.includeUrdu}
              onChange={(e) => onChange({ ...value, includeUrdu: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-[#0B1F3A] focus:ring-[#0B1F3A]"
            />
            <span>
              Include Urdu Legal Explanation{' '}
              <span dir="rtl" lang="ur" className="text-slate-600">
                · اردو وضاحت
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#163661] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Researching Grounded Sources...
              </>
            ) : (
              <>
                <Search className="h-4 w-4" aria-hidden="true" />
                Run Legal Research
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
};
