import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Loader2,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { SimpleMarkdown } from './SimpleMarkdown';
import { validateChatRequest } from '../lib/legalValidation';
import type {
  ChatModelId,
  ChatTurnMessage,
  LegalChatResponse,
  StructuredLegalReport,
} from '../types/legal';

interface LegalAssistantChatProps {
  messages: ChatTurnMessage[];
  onAppendMessages: (newMessages: ChatTurnMessage[]) => void;
  onClearMessages: () => void;
  activeReport: StructuredLegalReport | null;
}

const STARTER_PROMPTS = [
  'Explain pre-arrest vs post-arrest bail requirements under Section 497 & 498 CrPC in Punjab.',
  'What are the mandatory requirements for an identification parade under Article 22 QSO 1984?',
  'Outline the timeline and Magistrate cognizance rules for Section 173 CrPC challan submission.',
  'When can a Judicial Magistrate discharge an accused under Section 63 / 249-A CrPC?',
];

export const LegalAssistantChat: React.FC<LegalAssistantChatProps> = ({
  messages,
  onAppendMessages,
  onClearMessages,
  activeReport,
}) => {
  const [input, setInput] = useState('');
  const [model, setModel] = useState<ChatModelId>('gemini-4-hydrogen');
  const [useGoogleSearch, setUseGoogleSearch] = useState(true);
  const [includeUrdu, setIncludeUrdu] = useState(false);
  const [attachMatterContext, setAttachMatterContext] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isSending]);

  const activeContextString =
    attachMatterContext && activeReport
      ? [
          `Matter: ${activeReport.matterTitle}`,
          `Forum: ${activeReport.forum}`,
          `Sections: ${activeReport.offenceSections || 'Not specified'}`,
          `Legal Issues: ${activeReport.legalIssues.join('; ')}`,
          `Analysis Summary: ${activeReport.aiLegalAnalysis.slice(0, 900)}`,
        ].join('\n')
      : undefined;

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    const validation = validateChatRequest({
      message: trimmed,
      model,
      history: messages.map((m) => ({ role: m.role, text: m.text })),
    });
    if (!validation.valid) {
      setErrorMsg(validation.errors.join(' '));
      return;
    }

    setErrorMsg(null);
    const userTurn: ChatTurnMessage = {
      id: `chat-u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      createdAtIso: new Date().toISOString(),
    };

    const historyForApi = messages.map((m) => ({ role: m.role, text: m.text }));
    onAppendMessages([userTurn]);
    if (!textOverride) {
      setInput('');
    }
    setIsSending(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: historyForApi,
          model,
          useGoogleSearch,
          includeUrdu,
          activeMatterContext: activeContextString,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error || 'Legal assistant could not answer this turn.');
        return;
      }

      const payload = data as LegalChatResponse;
      const assistantTurn: ChatTurnMessage = {
        id: `chat-m-${Date.now()}`,
        role: 'model',
        text: payload.reply,
        createdAtIso: new Date().toISOString(),
        model: payload.modelUsed,
        searchExecuted: payload.searchExecuted,
        searchQueries: payload.searchQueries,
        retrievedSources: payload.retrievedSources,
        limitationNote: payload.limitationNote,
      };
      onAppendMessages([assistantTurn]);
    } catch {
      setErrorMsg('Unable to reach server chat endpoint. Ensure the backend server is running.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Header & Controls Card */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-[#0B1F3A] flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-[#0B1F3A]" aria-hidden="true" />
              Legal Assistant Chat (Criminal Litigation — Punjab)
            </h1>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-3xl">
              Multi-turn conversational assistant configured for Pakistani criminal practice. Retrieved Google Search links are displayed separately from AI reasoning; confirm every citation on official portals before court use.
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearMessages}
              disabled={isSending}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 shrink-0 self-start"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear Thread
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
          <div>
            <label htmlFor="chat-model-select" className="block text-xs font-semibold text-slate-700 mb-1">
              Assistant Mode
            </label>
            <select
              id="chat-model-select"
              value={model}
              onChange={(e) => setModel(e.target.value as ChatModelId)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            >
              <option value="gemini-4-hydrogen">Standard Legal Assistant (Gemini 4 Flash)</option>
              <option value="gemini-3.1-flash-lite">Fast Quick Q&amp;A (Flash Lite)</option>
            </select>
          </div>

          <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={useGoogleSearch}
              onChange={(e) => setUseGoogleSearch(e.target.checked)}
              className="h-4 w-4 accent-[#0B1F3A]"
            />
            <span>
              <span className="font-semibold block">Google Search Grounding</span>
              <span className="text-[11px] text-slate-500">Live web &amp; official portal links</span>
            </span>
          </label>

          <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={includeUrdu}
              onChange={(e) => setIncludeUrdu(e.target.checked)}
              className="h-4 w-4 accent-[#0B1F3A]"
            />
            <span>
              <span className="font-semibold block">Include Urdu Summary</span>
              <span className="text-[11px] text-slate-500">English + اردو خلاصہ</span>
            </span>
          </label>

          <label
            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
              activeReport
                ? 'border-slate-200 bg-slate-50 text-slate-800 cursor-pointer'
                : 'border-slate-100 bg-slate-50/50 text-slate-400 cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              disabled={!activeReport}
              checked={attachMatterContext && Boolean(activeReport)}
              onChange={(e) => setAttachMatterContext(e.target.checked)}
              className="h-4 w-4 accent-[#0B1F3A]"
            />
            <span className="min-w-0">
              <span className="font-semibold block truncate">Attach Active Matter</span>
              <span className="text-[11px] truncate block">
                {activeReport ? activeReport.matterTitle : 'No active report'}
              </span>
            </span>
          </label>
        </div>
      </section>

      {/* Scrollable Conversation Thread */}
      <section className="rounded-lg border border-slate-200 bg-white flex flex-col">
        <div
          aria-label="Legal assistant conversation thread"
          className="p-5 space-y-4 max-h-[540px] min-h-[300px] overflow-y-auto"
        >
          {messages.length === 0 ? (
            <div className="py-6 space-y-5">
              <div className="flex items-start gap-3 text-slate-700">
                <ShieldCheck className="h-5 w-5 text-[#0B1F3A] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#0B1F3A]">
                    Ask a Criminal Law Follow-Up or Procedure Question
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                    Conversation history is kept strictly in browser session memory for client confidentiality. Start with a question below or pick a starter prompt:
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((promptText, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isSending}
                    onClick={() => void sendMessage(promptText)}
                    className="rounded-md border border-slate-200 bg-slate-50 p-3 text-left text-xs font-medium text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-white transition-colors"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <article
                  key={msg.id}
                  className={`rounded-lg border p-4 ${
                    isUser
                      ? 'border-[#0B1F3A]/20 bg-[#0B1F3A]/5 ml-0 sm:ml-10'
                      : 'border-slate-200 bg-white mr-0 sm:mr-6'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-[#0B1F3A]">
                      {isUser ? 'Counsel Query' : "Hassan's AI Legal Assistant"}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      {!isUser && msg.searchExecuted && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">
                          <Globe className="h-3 w-3" aria-hidden="true" />
                          Google Search Grounded
                        </span>
                      )}
                      <time dateTime={msg.createdAtIso}>
                        {new Date(msg.createdAtIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                  </div>

                  {isUser ? (
                    <p className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <SimpleMarkdown text={msg.text} />

                      {msg.limitationNote && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 flex items-start gap-2 text-xs text-amber-900">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                          <span>{msg.limitationNote}</span>
                        </div>
                      )}

                      {msg.retrievedSources && msg.retrievedSources.length > 0 && (
                        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
                          <p className="text-xs font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                            Retrieved Search Grounding Links ({msg.retrievedSources.length})
                          </p>
                          <ul className="space-y-1.5">
                            {msg.retrievedSources.map((src, sIdx) => (
                              <li key={sIdx} className="text-xs flex flex-wrap items-center gap-2">
                                <a
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-[#0B1F3A] underline hover:text-[#163661] break-all"
                                >
                                  <span>{src.title}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                </a>
                                <span className="text-[11px] text-slate-500">({src.domain})</span>
                                {src.isOfficialPakistanSource && (
                                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                    Official PK Domain
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}

          {isSending && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex items-center gap-2.5 text-xs text-slate-700">
              <Loader2 className="h-4 w-4 animate-spin text-[#0B1F3A]" aria-hidden="true" />
              <span>Consulting legal assistant{useGoogleSearch ? ' with Google Search grounding' : ''}...</span>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Input Composer */}
        <form onSubmit={handleSubmit} noValidate className="border-t border-slate-200 p-4 space-y-3 bg-slate-50/70">
          {errorMsg && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
              {errorMsg}
            </div>
          )}

          <div>
            <label htmlFor="legal-chat-input" className="sr-only">
              Message to Hassan&apos;s AI Legal Assistant
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
              <textarea
                id="legal-chat-input"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about PPC/CrPC sections, Punjab bail strategy, QSO admissibility, or follow up on the conversation..."
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none resize-y"
              />
              <button
                type="submit"
                disabled={isSending}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0B1F3A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#163661] disabled:opacity-50 shrink-0"
              >
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Send</span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
};
