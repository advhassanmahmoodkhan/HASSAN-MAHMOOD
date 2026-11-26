import React, { useState } from 'react';
import { Scale, AlertCircle, BookOpenCheck, ShieldCheck } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { ResearchForm } from './components/ResearchForm';
import { ReportView } from './components/ReportView';
import { HistoryPanel } from './components/HistoryPanel';
import { ChecklistPanel } from './components/ChecklistPanel';
import { KnowledgeBasePanel } from './components/KnowledgeBasePanel';
import { LegalAssistantChat } from './components/LegalAssistantChat';
import { MapsLocatorPanel } from './components/MapsLocatorPanel';
import { SearchAgentPanel } from './components/SearchAgentPanel';
import { DRAFTING_TYPES, LEGAL_MODULES, PUNJAB_FORUMS, getModuleConfig } from './lib/modules';
import { buildVerificationChecklist, validateResearchRequest } from './lib/legalValidation';
import type {
  ChatTurnMessage,
  LegalModuleId,
  LegalResearchRequest,
  SearchAgentFollowUpTurn,
  SearchAgentHistoryEntry,
  SearchAgentReport,
  SearchAgentRequest,
  SessionHistoryEntry,
  StructuredLegalReport,
  VerificationChecklistItem,
} from './types/legal';

function createEmptyRequest(moduleId: LegalModuleId): LegalResearchRequest {
  return {
    moduleId,
    matterTitle: '',
    forum: PUNJAB_FORUMS[1],
    offenceSections: '',
    factsAndContext: '',
    specificQuestions: '',
    citationOrUrlToVerify: '',
    draftingReliefType: moduleId === 'legal_drafting' ? DRAFTING_TYPES[0] : undefined,
    includeUrdu: false,
  };
}

export default function App() {
  const [activeModuleId, setActiveModuleId] = useState<LegalModuleId>('legal_research');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('desk');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [formState, setFormState] = useState<LegalResearchRequest>(() =>
    createEmptyRequest('legal_research')
  );
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Ephemeral session-only state (never written to localStorage/DB by default)
  const [historyEntries, setHistoryEntries] = useState<SessionHistoryEntry[]>([]);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatTurnMessage[]>([]);
  const [searchAgentHistory, setSearchAgentHistory] = useState<SearchAgentHistoryEntry[]>([]);
  const [activeSearchAgentEntryId, setActiveSearchAgentEntryId] = useState<string | null>(null);

  const activeEntry = historyEntries.find((e) => e.id === activeEntryId) ?? null;
  const activeReport: StructuredLegalReport | null = activeEntry?.report ?? null;
  const activeChecklist: VerificationChecklistItem[] = activeEntry?.checklist ?? [];

  const checklistCompleted = activeChecklist.filter((i) => i.checked).length;

  const handleSelectModule = (nextModuleId: LegalModuleId) => {
    setActiveModuleId(nextModuleId);
    setActiveTab('desk');
    setValidationErrors([]);
    setApiError(null);
    setFormState((prev) => ({
      ...prev,
      moduleId: nextModuleId,
      draftingReliefType:
        nextModuleId === 'legal_drafting'
          ? prev.draftingReliefType || DRAFTING_TYPES[0]
          : undefined,
    }));
  };

  const handleLoadSample = () => {
    const mod = getModuleConfig(activeModuleId);
    setValidationErrors([]);
    setApiError(null);
    setFormState({
      moduleId: activeModuleId,
      ...mod.sampleRequest,
    });
  };

  const handleResetForm = () => {
    setValidationErrors([]);
    setApiError(null);
    setFormState(createEmptyRequest(activeModuleId));
  };

  const handleNewMatter = () => {
    setActiveEntryId(null);
    setActiveTab('desk');
    setValidationErrors([]);
    setApiError(null);
    setFormState(createEmptyRequest(activeModuleId));
  };

  const handleSubmitResearch = async (req: LegalResearchRequest) => {
    const validation = validateResearchRequest(req);
    if (!validation.valid) {
      setValidationErrors(validation.errors);
      return;
    }

    setValidationErrors([]);
    setApiError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });

      const data = await response.json();
      if (!response.ok) {
        setApiError(data.error || 'Legal research request failed.');
        return;
      }

      const report = data as StructuredLegalReport;
      const checklist = buildVerificationChecklist(report);
      const newEntry: SessionHistoryEntry = {
        id: report.id,
        createdAtIso: report.generatedAtIso,
        request: { ...req },
        report,
        checklist,
      };

      setHistoryEntries((prev) => [newEntry, ...prev]);
      setActiveEntryId(newEntry.id);
    } catch {
      setApiError('Unable to reach server research API. Ensure the backend server is running.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectHistoryEntry = (entry: SessionHistoryEntry) => {
    setActiveEntryId(entry.id);
    setActiveModuleId(entry.request.moduleId);
    setFormState({ ...entry.request });
    setValidationErrors([]);
    setApiError(null);
    setActiveTab('desk');
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setHistoryEntries((prev) => prev.filter((e) => e.id !== id));
    if (activeEntryId === id) {
      setActiveEntryId(null);
    }
  };

  const handleClearAllHistory = () => {
    setHistoryEntries([]);
    setActiveEntryId(null);
  };

  const handleToggleChecklistItem = (itemId: string) => {
    if (!activeEntryId) return;
    setHistoryEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== activeEntryId) return entry;
        return {
          ...entry,
          checklist: entry.checklist.map((item) =>
            item.id === itemId ? { ...item, checked: !item.checked } : item
          ),
        };
      })
    );
  };

  const handleAddCustomChecklistItem = (label: string) => {
    if (!activeEntryId) return;
    const customItem: VerificationChecklistItem = {
      id: `chk-custom-${Date.now()}`,
      category: 'Procedural',
      label,
      detail: 'Added by counsel during pre-filing review.',
      checked: false,
    };
    setHistoryEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== activeEntryId) return entry;
        return {
          ...entry,
          checklist: [...entry.checklist, customItem],
        };
      })
    );
  };

  const handleUrduGenerated = (reportId: string, urduExplanation: string) => {
    setHistoryEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== reportId) return entry;
        return {
          ...entry,
          report: {
            ...entry.report,
            urduRequested: true,
            urduExplanation,
          },
        };
      })
    );
  };

  const handleSaveSearchAgentRun = (
    request: SearchAgentRequest,
    report: SearchAgentReport
  ) => {
    const newEntry: SearchAgentHistoryEntry = {
      id: report.id,
      createdAtIso: report.generatedAtIso,
      request,
      report,
      followUps: [],
    };
    setSearchAgentHistory((prev) => [newEntry, ...prev]);
    setActiveSearchAgentEntryId(newEntry.id);
  };

  const handleDeleteSearchAgentEntry = (id: string) => {
    setSearchAgentHistory((prev) => prev.filter((e) => e.id !== id));
    if (activeSearchAgentEntryId === id) {
      setActiveSearchAgentEntryId(null);
    }
  };

  const handleAppendSearchAgentFollowUp = (
    entryId: string,
    turns: SearchAgentFollowUpTurn[]
  ) => {
    setSearchAgentHistory((prev) =>
      prev.map((entry) =>
        entry.id === entryId
          ? { ...entry, followUps: [...entry.followUps, ...turns] }
          : entry
      )
    );
  };

  const sidebarUtilityTab =
    activeTab === 'desk' ||
    activeTab === 'search_agent' ||
    activeTab === 'chat' ||
    activeTab === 'maps' ||
    activeTab === 'repositories'
      ? activeTab
      : 'other';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeModuleId={activeModuleId}
        activeUtilityTab={sidebarUtilityTab}
        onSelectModule={handleSelectModule}
        onOpenSearchAgent={() => setActiveTab('search_agent')}
        onOpenChat={() => setActiveTab('chat')}
        onOpenMapsLocator={() => setActiveTab('maps')}
        onOpenKnowledgeBase={() => setActiveTab('repositories')}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          historyCount={historyEntries.length}
          chatCount={chatMessages.length}
          checklistSummary={{
            completed: checklistCompleted,
            total: activeChecklist.length,
          }}
          onNewMatter={handleNewMatter}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeTab === 'desk' && (
            <div className="mx-auto max-w-[1360px] flex flex-col xl:flex-row gap-6 items-start">
              {/* Primary Workspace Column */}
              <div className="flex-1 min-w-0 w-full space-y-6">
                <ResearchForm
                  moduleId={activeModuleId}
                  value={formState}
                  onChange={setFormState}
                  onSubmit={handleSubmitResearch}
                  onLoadSample={handleLoadSample}
                  onReset={handleResetForm}
                  isSubmitting={isSubmitting}
                  validationErrors={validationErrors}
                />

                {apiError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-start gap-3 text-sm text-red-900"
                  >
                    <AlertCircle className="h-5 w-5 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Research Request Could Not Be Completed</p>
                      <p className="mt-1 text-xs text-red-800">{apiError}</p>
                    </div>
                  </div>
                )}

                {isSubmitting && (
                  <div
                    aria-live="polite"
                    className="rounded-lg border border-slate-200 bg-white p-6 space-y-4 animate-pulse"
                  >
                    <div className="h-5 w-1/3 rounded bg-slate-200" />
                    <div className="h-3 w-2/3 rounded bg-slate-100" />
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                      <div className="h-24 rounded bg-slate-100" />
                      <div className="h-24 rounded bg-slate-100" />
                      <div className="h-24 rounded bg-slate-100" />
                    </div>
                    <div className="h-32 rounded bg-slate-100" />
                  </div>
                )}

                {!isSubmitting && activeReport && (
                  <ReportView
                    report={activeReport}
                    onOpenChecklist={() => setActiveTab('checklist')}
                    onUrduGenerated={handleUrduGenerated}
                  />
                )}

                {!isSubmitting && !activeReport && !apiError && (
                  <section className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex items-start gap-3">
                      <Scale className="h-5 w-5 text-[#0B1F3A] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <h2 className="text-base font-bold text-[#0B1F3A]">
                          Ready for Criminal Litigation Research — Punjab, Pakistan
                        </h2>
                        <p className="mt-1 text-sm text-slate-600 leading-relaxed max-w-3xl">
                          Select any of the {LEGAL_MODULES.length} criminal litigation modules on the left, enter your matter particulars above (or click <strong className="font-semibold text-[#0B1F3A]">Load Sample Matter</strong> to test immediately), and run grounded legal research.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 pt-2 border-t border-slate-100 sm:grid-cols-3 text-xs text-slate-600">
                      <div className="space-y-1">
                        <p className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                          <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                          Authority Hierarchy
                        </p>
                        <p>
                          Prioritizes Pakistan Code, Punjab Gazette, Supreme Court (Art. 189), and Lahore High Court (Art. 201), marking every authority as VERIFIED, PARTIALLY VERIFIED, UNVERIFIED, or NOT FOUND.
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                          <Scale className="h-4 w-4" aria-hidden="true" />
                          Strict Analytical Separation
                        </p>
                        <p>
                          Separates retrieved grounded sources from AI synthesis, and divides Established Facts, Allegations, Disputed Facts, Prosecution Arguments, and Defence Arguments.
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          Zero Client Storage Default
                        </p>
                        <p>
                          Client names, FIR details, and session history stay strictly in temporary browser memory and are cleared when you close the tab or click Clear All.
                        </p>
                      </div>
                    </div>
                  </section>
                )}
              </div>

              {/* Docked Right Utility Rail on Wide Desktop (1280px+) */}
              <aside className="no-print hidden xl:block w-[320px] shrink-0 space-y-6">
                <HistoryPanel
                  entries={historyEntries}
                  activeEntryId={activeEntryId}
                  onSelectEntry={handleSelectHistoryEntry}
                  onDeleteEntry={handleDeleteHistoryEntry}
                  onClearAll={handleClearAllHistory}
                  compact
                />
                <ChecklistPanel
                  items={activeChecklist}
                  matterTitle={activeReport?.matterTitle}
                  onToggleItem={handleToggleChecklistItem}
                  onAddCustomItem={handleAddCustomChecklistItem}
                  compact
                />
              </aside>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="mx-auto max-w-4xl">
              <HistoryPanel
                entries={historyEntries}
                activeEntryId={activeEntryId}
                onSelectEntry={handleSelectHistoryEntry}
                onDeleteEntry={handleDeleteHistoryEntry}
                onClearAll={handleClearAllHistory}
              />
            </div>
          )}

          {activeTab === 'checklist' && (
            <div className="mx-auto max-w-4xl">
              <ChecklistPanel
                items={activeChecklist}
                matterTitle={activeReport?.matterTitle}
                onToggleItem={handleToggleChecklistItem}
                onAddCustomItem={handleAddCustomChecklistItem}
              />
            </div>
          )}

          {activeTab === 'search_agent' && (
            <SearchAgentPanel
              historyEntries={searchAgentHistory}
              activeEntryId={activeSearchAgentEntryId}
              onSaveRun={handleSaveSearchAgentRun}
              onSelectEntry={setActiveSearchAgentEntryId}
              onDeleteEntry={handleDeleteSearchAgentEntry}
              onClearHistory={() => {
                setSearchAgentHistory([]);
                setActiveSearchAgentEntryId(null);
              }}
              onAppendFollowUp={handleAppendSearchAgentFollowUp}
              onOpenKnowledgeBase={() => setActiveTab('repositories')}
            />
          )}

          {activeTab === 'chat' && (
            <LegalAssistantChat
              messages={chatMessages}
              onAppendMessages={(newMsgs) =>
                setChatMessages((prev) => [...prev, ...newMsgs])
              }
              onClearMessages={() => setChatMessages([])}
              activeReport={activeReport}
            />
          )}

          {activeTab === 'maps' && <MapsLocatorPanel />}

          {activeTab === 'repositories' && <KnowledgeBasePanel />}
        </main>
      </div>
    </div>
  );
}
