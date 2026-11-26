import React from 'react';
import { Menu } from 'lucide-react';

export type WorkspaceTab =
  | 'desk'
  | 'search_agent'
  | 'chat'
  | 'maps'
  | 'history'
  | 'checklist'
  | 'repositories';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  historyCount: number;
  chatCount: number;
  checklistSummary: { completed: number; total: number };
  onNewMatter: () => void;
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  historyCount,
  chatCount,
  checklistSummary,
  onNewMatter,
  onOpenMobileMenu,
}) => {
  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'desk', label: 'Desk' },
    { id: 'search_agent', label: 'AI Search Agent' },
    { id: 'chat', label: chatCount > 0 ? `Chat (${chatCount})` : 'Chat' },
    { id: 'maps', label: 'Courts' },
    { id: 'history', label: `History (${historyCount})` },
    {
      id: 'checklist',
      label:
        checklistSummary.total > 0
          ? `Checklist (${checklistSummary.completed}/${checklistSummary.total})`
          : 'Checklist',
    },
    { id: 'repositories', label: 'Knowledge Base' },
  ];

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open module menu"
            className="rounded-md p-2 text-[#0B1F3A] hover:bg-slate-100 lg:hidden shrink-0"
          >
            <Menu className="h-5 w-5" />
          </button>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('desk');
            }}
            className="text-sm xl:text-[15px] font-bold tracking-tight text-[#0B1F3A] whitespace-nowrap truncate"
          >
            Hassan&apos;s AI Legal Research Desk — Pakistan
          </a>
        </div>

        {/* Zone 2: Concise single-line text nav links */}
        <nav aria-label="Workspace sections" className="hidden md:flex items-center gap-3 xl:gap-4 shrink-0">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`text-xs xl:text-[13px] font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors tabular-nums ${
                  active
                    ? 'text-[#0B1F3A] border-b-2 border-[#0B1F3A]'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onNewMatter}
            className="rounded-md bg-[#0B1F3A] px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium text-white hover:bg-[#163661] transition-colors whitespace-nowrap shrink-0"
          >
            New Matter
          </button>
        </div>
      </div>

      {/* Mobile workspace section switcher */}
      <div className="flex items-center gap-4 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 px-2 rounded ${
                active
                  ? 'bg-[#0B1F3A] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
