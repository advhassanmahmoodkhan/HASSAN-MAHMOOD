import React, { useState } from 'react';
import { Clock, Search, Trash2, ArrowUpRight, ShieldCheck } from 'lucide-react';
import type { SessionHistoryEntry } from '../types/legal';

interface HistoryPanelProps {
  entries: SessionHistoryEntry[];
  activeEntryId: string | null;
  onSelectEntry: (entry: SessionHistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  compact?: boolean;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  entries,
  activeEntryId,
  onSelectEntry,
  onDeleteEntry,
  onClearAll,
  compact = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = entries.filter((entry) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.report.matterTitle.toLowerCase().includes(q) ||
      entry.report.moduleTitle.toLowerCase().includes(q) ||
      entry.report.offenceSections.toLowerCase().includes(q)
    );
  });

  return (
    <section
      aria-label="Session research history"
      className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#0B1F3A]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#0B1F3A]">
              Research History ({entries.length})
            </h2>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            Session memory only · Nothing saved to disk
          </p>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-red-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Clear All
          </button>
        )}
      </div>

      {entries.length > 0 && (
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter session matters..."
            aria-label="Filter session research history"
            className="w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:bg-white focus:outline-none"
          />
        </div>
      )}

      {entries.length === 0 ? (
        <div className="py-6 text-center space-y-1.5">
          <p className="text-xs font-medium text-slate-700">No queries in this session yet</p>
          <p className="text-xs text-slate-500">
            Completed research briefs appear here for quick recall during your session.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">
          No matching matters found.
        </p>
      ) : (
        <ul className={`divide-y divide-slate-100 ${compact ? 'max-h-[300px] overflow-y-auto' : ''}`}>
          {filtered.map((entry) => {
            const isActive = entry.id === activeEntryId;
            return (
              <li key={entry.id} className="py-2.5 first:pt-0 last:pb-0">
                <div
                  className={`rounded-md p-2.5 transition-colors ${
                    isActive ? 'bg-[#F2F6FA] border border-[#0B1F3A]/20' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectEntry(entry)}
                      className="text-left min-w-0 flex-1 group"
                    >
                      <p className="text-xs font-semibold text-[#0B1F3A] group-hover:underline truncate">
                        {entry.report.matterTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        {entry.report.moduleTitle} ·{' '}
                        <span className="font-mono tabular-nums">
                          {new Date(entry.createdAtIso).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </p>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectEntry(entry)}
                        aria-label={`Open matter ${entry.report.matterTitle}`}
                        className="rounded p-1 text-slate-500 hover:bg-white hover:text-[#0B1F3A]"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(entry.id)}
                        aria-label={`Remove matter ${entry.report.matterTitle} from session`}
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
