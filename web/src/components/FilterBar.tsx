/**
 * Keyword filter (q, 300ms debounce) + chips for the active filters with a
 * single 清除筛选 entry (FR-2 / AC-2.3).
 */
import { useEffect, useState } from 'react';

export interface FilterBarProps {
  /** Committed keyword (mirrors the hash query). */
  q: string;
  onQChange: (q: string) => void;
  /** Label of the active agent filter, or null. */
  agentName: string | null;
  /** Label of the active directory filter, or null. */
  dirLabel: string | null;
  hasFilters: boolean;
  onClearFilters: () => void;
  /** Remove only the agent / directory chip. */
  onRemoveAgent: () => void;
  onRemoveDir: () => void;
}

const Q_DEBOUNCE_MS = 300;

export function FilterBar(props: FilterBarProps) {
  const { q, onQChange, agentName, dirLabel, hasFilters, onClearFilters, onRemoveAgent, onRemoveDir } = props;
  const [text, setText] = useState(q);

  // Keep the input in sync when the committed filter changes from outside
  // (清除筛选, back/forward, hash navigation).
  useEffect(() => {
    setText(q);
  }, [q]);

  // Debounced commit: while the input holds a value that differs from the
  // committed one, restart a timer; it commits only if the value survived the
  // full window. An outside q change cancels the pending commit (text is
  // re-synced first), so a stale value can never overwrite the URL state.
  useEffect(() => {
    if (text === q) return;
    const timer = setTimeout(() => onQChange(text), Q_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, q, onQChange]);

  const showChips = agentName !== null || dirLabel !== null;

  return (
    <div className="space-y-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
      <form role="search" onSubmit={(event) => event.preventDefault()} className="flex flex-wrap items-center gap-2">
        <label htmlFor="session-filter" className="text-sm font-medium text-slate-700 dark:text-slate-200">
          关键词
        </label>
        <input
          id="session-filter"
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="搜索摘要或目录…"
          aria-describedby="session-filter-hint"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400"
        />
        <p id="session-filter-hint" className="order-last w-full text-xs text-slate-500 dark:text-slate-400">
          不区分大小写，匹配会话摘要、显示名与工作目录。
        </p>
      </form>

      {showChips && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">筛选：</span>
          {agentName !== null && (
            <button
              type="button"
              onClick={onRemoveAgent}
              className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 hover:bg-sky-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:bg-sky-900/60 dark:text-sky-200"
              aria-label={`移除 Agent 筛选 ${agentName}`}
            >
              {agentName}
              <span aria-hidden="true">×</span>
            </button>
          )}
          {dirLabel !== null && (
            <button
              type="button"
              onClick={onRemoveDir}
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:bg-slate-800 dark:text-slate-200"
              aria-label={`移除目录筛选 ${dirLabel}`}
            >
              <span className="max-w-[16rem] truncate">{dirLabel}</span>
              <span aria-hidden="true">×</span>
            </button>
          )}
          {hasFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="text-xs font-medium text-sky-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:text-sky-400"
            >
              清除筛选
            </button>
          )}
        </div>
      )}
    </div>
  );
}
