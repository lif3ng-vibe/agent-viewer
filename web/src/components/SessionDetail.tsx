/**
 * Session detail (FR-3): header meta, message stream in interface order, and
 * append-only pagination with the F-3 stall guard.
 */
import { useEffect, useRef } from 'react';

import { useSessionDetail } from '../hooks/useSessionDetail';
import { useInView } from '../hooks/useInView';
import { formatDateTime } from '../lib/format';
import { DETAIL_PAGE_SIZE } from '../lib/pagination';
import type { AgentInfo } from '../lib/types';
import { StatusPanel } from './StatusPanel';
import { MessageView } from './blocks/MessageView';

export interface SessionDetailProps {
  sessionId: string;
  /** Agent display name resolved from /api/agents; falls back to the raw id. */
  agentName: string | null;
  agentId: string;
  /** /api/agents result — used to resolve the header Agent name from the detail's own agentId when no filter is set (design §3.4). */
  agents?: AgentInfo[];
  /** False while the list pane is on screen — pauses the scroll sentinel. */
  active: boolean;
  onBack: () => void;
}

export function SessionDetail({ sessionId, agentName, agentId, agents = [], active, onBack }: SessionDetailProps) {
  const detail = useSessionDetail(sessionId);
  const sentinelRef = useInView<HTMLDivElement>(
    active && detail.status === 'ready' && detail.nextOffset !== null && !detail.loadingMore && detail.appendError === null,
    () => detail.loadMore(),
  );

  const meta = detail.detail;
  const backButtonRef = useRef<HTMLButtonElement | null>(null);

  // Keyboard focus (AC-F8.2): entering the detail lands on 「返回列表」, so the
  // next Tab continues inside the detail instead of restarting from <body>.
  useEffect(() => {
    if (active) backButtonRef.current?.focus({ preventScroll: true });
  }, [active]);

  // FR-3 header: the Agent name is resolved from /api/agents by agentId — from
  // the active filter first, otherwise from the detail's own agentId (design
  // §3.4: 反查不到显示 agentId 原文).
  const agentLabel =
    agentName ??
    (meta !== null
      ? (agents.find((agent) => agent.id === meta.agentId)?.name ?? meta.agentId)
      : agentId.length > 0
        ? agentId
        : null);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
        <button
          type="button"
          ref={backButtonRef}
          onClick={onBack}
          className="mb-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <span aria-hidden="true">←</span> 返回列表
        </button>
        <h2 className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
          {agentLabel !== null && agentLabel.length > 0 ? (
            <>
              {agentLabel}
              <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">会话详情</span>
            </>
          ) : (
            <span className="font-normal text-slate-500 dark:text-slate-400">会话详情</span>
          )}
        </h2>
        {meta !== null && (
          <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex min-w-0 gap-1">
              <dt>目录</dt>
              <dd className="truncate" title={meta.workingDir}>
                {meta.workingDir.length > 0 ? meta.workingDir : '（未知）'}
              </dd>
            </div>
            {formatDateTime(meta.startTime).length > 0 && (
              <div className="flex gap-1">
                <dt>开始</dt>
                <dd>
                  <time dateTime={meta.startTime}>{formatDateTime(meta.startTime)}</time>
                </dd>
              </div>
            )}
            <div className="flex gap-1">
              <dt>消息</dt>
              <dd>
                {meta.totalMessages} 条
                <span className="ml-1 text-slate-500 dark:text-slate-400" title="合并后的消息总数，与会话列表的原始行数口径不同">
                  （合并后）
                </span>
              </dd>
            </div>
          </dl>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {detail.status === 'loading' && <StatusPanel variant="loading" />}
        {detail.status === 'error' || detail.status === 'parseError' || detail.status === 'unreachable' ? (
          <div>
            <StatusPanel
              variant={
                detail.status === 'parseError'
                  ? 'parseError'
                  : detail.status === 'unreachable'
                    ? 'unreachable'
                    : 'error'
              }
              description={detail.errorMessage ?? undefined}
              actionLabel="重试"
              onAction={detail.reload}
            />
            <p className="text-center text-sm">
              <button
                type="button"
                onClick={onBack}
                className="font-medium text-sky-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:text-sky-400"
              >
                ← 返回会话列表
              </button>
            </p>
          </div>
        ) : null}

        {detail.status === 'ready' && detail.messages.length === 0 && <StatusPanel variant="empty-session" />}

        {detail.status === 'ready' && detail.messages.length > 0 && (
          <>
            <div className="space-y-3" aria-label="消息流">
              {detail.messages.map((message) => (
                <MessageView key={message.id} message={message} />
              ))}
            </div>

            <div className="space-y-2 py-4 text-center text-sm">
              {detail.appendError !== null && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-left text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                  <span role="alert">加载更多失败：{detail.appendError}</span>
                  <button
                    type="button"
                    onClick={detail.retryAppend}
                    className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-medium hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-rose-800 dark:hover:bg-rose-900/40"
                  >
                    重试
                  </button>
                </div>
              )}

              {detail.loadingMore && <p role="status">正在加载更多消息…</p>}

              {detail.stopReason === 'stalled' && (
                <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  分页游标未前进，已停止加载（服务端分页异常）。已显示 {detail.messages.length} / {meta?.totalMessages ?? '?'} 条消息。
                </p>
              )}

              {!detail.loadingMore && detail.appendError === null && detail.stopReason === null && detail.nextOffset !== null && (
                <button
                  type="button"
                  onClick={() => detail.loadMore()}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  加载更多（每页 {DETAIL_PAGE_SIZE} 条）
                </button>
              )}

              {detail.stopReason === 'no-more' && (
                <p role="status" className="text-xs text-slate-500 dark:text-slate-400">
                  已到会话末尾（共 {detail.messages.length} 条消息）
                </p>
              )}

              <div ref={sentinelRef} aria-hidden="true" className="h-1" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
