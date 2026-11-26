import React from 'react';
import { X, Scale, ShieldCheck, BookMarked, MessageSquare, MapPin, Search } from 'lucide-react';
import { LEGAL_MODULES } from '../lib/modules';
import type { LegalModuleId } from '../types/legal';

interface SidebarProps {
  activeModuleId: LegalModuleId;
  activeUtilityTab: 'desk' | 'search_agent' | 'chat' | 'maps' | 'repositories' | 'other';
  onSelectModule: (id: LegalModuleId) => void;
  onOpenSearchAgent: () => void;
  onOpenChat: () => void;
  onOpenMapsLocator: () => void;
  onOpenKnowledgeBase: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeModuleId,
  activeUtilityTab,
  onSelectModule,
  onOpenSearchAgent,
  onOpenChat,
  onOpenMapsLocator,
  onOpenKnowledgeBase,
  mobileOpen,
  onCloseMobile,
}) => {
  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0B1F3A] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <Scale className="h-5 w-5 shrink-0 text-slate-200" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight text-white truncate">
              Criminal Litigation
            </p>
            <p className="text-xs text-slate-300 truncate">
              Punjab District Judiciary
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Criminal litigation modules" className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-3 pb-2 text-xs font-medium text-slate-400">
          Practice Modules
        </p>
        <ul className="space-y-1">
          {LEGAL_MODULES.map((mod) => {
            const isActive = activeUtilityTab === 'desk' && mod.id === activeModuleId;
            return (
              <li key={mod.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectModule(mod.id);
                    onCloseMobile();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2.5 text-left text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                    isActive
                      ? 'bg-white text-[#0B1F3A] font-semibold'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white font-medium'
                  }`}
                >
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      isActive ? 'text-[#163661]' : 'text-slate-400'
                    }`}
                  >
                    {mod.number}.
                  </span>
                  <span className="truncate">{mod.title}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 pt-4 border-t border-white/10 space-y-1">
          <p className="px-3 pb-1 text-xs font-medium text-slate-400">
            Search Agent, Assistant &amp; Sources
          </p>
          <button
            type="button"
            onClick={() => {
              onOpenSearchAgent();
              onCloseMobile();
            }}
            aria-current={activeUtilityTab === 'search_agent' ? 'page' : undefined}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2.5 text-left text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              activeUtilityTab === 'search_agent'
                ? 'bg-white text-[#0B1F3A] font-semibold'
                : 'text-slate-200 hover:bg-white/10 hover:text-white font-medium'
            }`}
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug">Hassan&apos;s AI Search Agent</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenChat();
              onCloseMobile();
            }}
            aria-current={activeUtilityTab === 'chat' ? 'page' : undefined}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2.5 text-left text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              activeUtilityTab === 'chat'
                ? 'bg-white text-[#0B1F3A] font-semibold'
                : 'text-slate-200 hover:bg-white/10 hover:text-white font-medium'
            }`}
          >
            <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug">Legal Assistant Chat</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenMapsLocator();
              onCloseMobile();
            }}
            aria-current={activeUtilityTab === 'maps' ? 'page' : undefined}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2.5 text-left text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              activeUtilityTab === 'maps'
                ? 'bg-white text-[#0B1F3A] font-semibold'
                : 'text-slate-200 hover:bg-white/10 hover:text-white font-medium'
            }`}
          >
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug">Courts &amp; Stations Locator</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenKnowledgeBase();
              onCloseMobile();
            }}
            aria-current={activeUtilityTab === 'repositories' ? 'page' : undefined}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2.5 text-left text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              activeUtilityTab === 'repositories'
                ? 'bg-white text-[#0B1F3A] font-semibold'
                : 'text-slate-200 hover:bg-white/10 hover:text-white font-medium'
            }`}
          >
            <BookMarked className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug">Legal Knowledge Base &amp; Official Sources</span>
          </button>
        </div>
      </nav>

      <div className="border-t border-white/10 px-5 py-4 text-xs text-slate-300 space-y-1.5">
        <div className="flex items-center gap-2 font-medium text-white">
          <ShieldCheck className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
          <span>Session-Only Privacy</span>
        </div>
        <p className="leading-relaxed text-slate-300">
          Pakistan · Punjab Courts · Client facts are held in session memory only and never stored by default.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="no-print hidden lg:block w-[276px] shrink-0 border-r border-slate-200 bg-[#0B1F3A]">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Module navigation">
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-900/60"
          />
          <div className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
