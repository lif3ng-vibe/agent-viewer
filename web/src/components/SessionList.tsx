/**
 * Session list (FR-2): interface order is display order (no re-sorting),
 * infinite scroll via the bottom sentinel with the 「加载更多」 button as the
 * keyboard-accessible fallback, and per-state footers.
 */
import { useInView } from '../hooks/useInView';
import type { DataStatus } from '../lib/errors';
import { LIST_PAGE_SIZE } from '../lib/pagination';
import type { SessionSummary } from '../lib/types';
import { StatusPanel } from './StatusPanel';
import { SessionListItem } from './SessionListItem';

export interface SessionListProps {
  /** False while the detail pane is on screen — pauses the scroll sentinel. */
  active: boolean;
  status: DataStatus;
  sessions: SessionSummary[];
  errorMessage: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  appendError: string | null;
  hasFilters: boolean;
  onLoadMore: () => void;
  onRetryAppend: () => void;
  onReload: () => void;
  onOpenSession: (sessionId: string) => void;
  onClearFilters: () => void;
}

export function SessionList(props: SessionListProps) {
  const {
    active,
    status,
    sessions,
    errorMessage,
    hasMore,
    loadingMore,
    appendError,
    hasFilters,
    onLoadMore,
    onRetryAppend,
    onReload,
    onOpenSession,
    onClearFilters,
  } = props;

  const showAgentBadge = true;
  const sentinelRef = useInView<HTMLDivElement>(
    active && status === 'ready' && hasMore && !loadingMore && !appendError,
    onLoadMore,
  );

  if (status === 'loading') {
    return <StatusPanel variant="loading" />;
  }
  if (status === 'error' || status === 'parseError' || status === 'unreachable') {
    return (
      <StatusPanel
        variant={status === 'parseError' ? 'parseError' : status === 'unreachable' ? 'unreachable' : 'error'}
        description={errorMessage ?? undefined}
        actionLabel="重试"
        onAction={onReload}
      />
    );
  }
  if (sessions.length === 0) {
    return hasFilters ? (
      <StatusPanel variant="empty-filtered" actionLabel="清除筛选" onAction={onClearFilters} />
    ) : (
      <StatusPanel variant="empty-filtered" title="没有会话" description="该范围内还没有检测到任何会话文件。" />
    );
  }

  const loadedAll = !hasMore && !loadingMore;

  return (
    <div>
      <ul aria-label="会话列表" className="divide-y divide-slate-100 dark:divide-slate-800">
        {sessions.map((session) => (
          <SessionListItem key={session.id} session={session} showAgent={showAgentBadge} onOpen={onOpenSession} />
        ))}
      </ul>

      <div className="px-4 py-3">
        {appendError !== null && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <span role="alert">加载更多失败：{appendError}</span>
            <button
              type="button"
              onClick={onRetryAppend}
              className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-medium hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-rose-800 dark:hover:bg-rose-900/40"
            >
              重试
            </button>
          </div>
        )}

        {loadingMore && <p role="status">正在加载更多会话…</p>}

        {!loadingMore && appendError === null && hasMore && (
          <button
            type="button"
            onClick={() => onLoadMore()}
            className="mx-auto block rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            加载更多（每页 {LIST_PAGE_SIZE} 条）
          </button>
        )}

        <div ref={sentinelRef} aria-hidden="true" className="h-1" />

        {loadedAll && (
          <p role="status" className="text-center text-xs text-slate-500 dark:text-slate-400">
            已加载全部 {sessions.length} 条会话
          </p>
        )}
      </div>
    </div>
  );
}
