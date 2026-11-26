import React, { useState } from 'react';
import { CheckSquare, Plus } from 'lucide-react';
import type { VerificationChecklistItem } from '../types/legal';

interface ChecklistPanelProps {
  items: VerificationChecklistItem[];
  matterTitle?: string;
  onToggleItem: (id: string) => void;
  onAddCustomItem: (label: string) => void;
  compact?: boolean;
}

export const ChecklistPanel: React.FC<ChecklistPanelProps> = ({
  items,
  matterTitle,
  onToggleItem,
  onAddCustomItem,
  compact = false,
}) => {
  const [customLabel, setCustomLabel] = useState('');
  const completedCount = items.filter((i) => i.checked).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customLabel.trim();
    if (!trimmed) return;
    onAddCustomItem(trimmed);
    setCustomLabel('');
  };

  return (
    <section
      aria-label="Authority verification checklist"
      className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-4 w-4 text-[#0B1F3A] shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#0B1F3A] truncate">
              Authority Verification Checklist
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {matterTitle
              ? `Pre-filing audit: ${matterTitle}`
              : 'Run a research query to populate citation checks'}
          </p>
        </div>

        <span className="font-mono text-xs font-semibold text-[#0B1F3A] tabular-nums shrink-0">
          {completedCount}/{items.length}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="py-6 text-center space-y-1.5">
          <p className="text-xs font-medium text-slate-700">No active checklist</p>
          <p className="text-xs text-slate-500">
            Every generated brief automatically builds an authority &amp; statutory audit checklist here.
          </p>
        </div>
      ) : (
        <>
          <ul className={`space-y-2.5 ${compact ? 'max-h-[340px] overflow-y-auto pr-1' : ''}`}>
            {items.map((item) => (
              <li key={item.id}>
                <label className="flex items-start gap-2.5 rounded-md border border-slate-200 p-2.5 hover:bg-slate-50 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => onToggleItem(item.id)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B1F3A] focus:ring-[#0B1F3A] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-medium ${
                          item.checked ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {item.category}
                      </span>
                    </div>
                    {item.detail && (
                      <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                        {item.detail}
                      </p>
                    )}
                  </div>
                </label>
              </li>
            ))}
          </ul>

          <form onSubmit={handleAdd} className="flex gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="Add custom court filing check..."
              aria-label="Add custom authority verification check"
              className="flex-1 min-w-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#163661] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </button>
          </form>
        </>
      )}
    </section>
  );
};
