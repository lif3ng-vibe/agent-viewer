/**
 * GET /api/sessions/:id with append-only pagination (FR-3).
 *
 * Guards (AC-F3.7, requirement §8.1):
 *  - the client always sends limit >= 1 (DETAIL_PAGE_SIZE, see lib/api.ts);
 *  - if `hasMore` is true but `nextOffset` did not advance past the offset we
 *    requested, loading stops with stopReason 'stalled' — no further request,
 *    also not from the manual button (the cursor is null then).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { getSessionDetail } from '../lib/api';
import { classifyFailure, isAbortError, type DataStatus } from '../lib/errors';
import { DETAIL_PAGE_SIZE, nextDetailOffset, type DetailStopReason } from '../lib/pagination';
import type { SessionDetail, SessionMessage } from '../lib/types';

export interface DetailState {
  status: DataStatus;
  detail: SessionDetail | null;
  messages: SessionMessage[];
  errorMessage: string | null;
  loadingMore: boolean;
  appendError: string | null;
  /** Next offset to request; null when done or stopped (AC-F3.6/7). */
  nextOffset: number | null;
  stopReason: DetailStopReason | null;
}

const EMPTY: DetailState = {
  status: 'loading',
  detail: null,
  messages: [],
  errorMessage: null,
  loadingMore: false,
  appendError: null,
  nextOffset: null,
  stopReason: null,
};

export function useSessionDetail(sessionId: string) {
  const [state, setState] = useState<DetailState>(EMPTY);
  const controllerRef = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    let cancelled = false;
    setState({ ...EMPTY, status: 'loading' });
    (async () => {
      try {
        const page = await getSessionDetail(sessionId, { offset: 0, limit: DETAIL_PAGE_SIZE }, controller.signal);
        if (cancelled) return;
        const advance = nextDetailOffset(0, page);
        setState({
          status: 'ready',
          detail: page,
          messages: page.messages,
          errorMessage: null,
          loadingMore: false,
          appendError: null,
          nextOffset: advance.offset,
          stopReason: advance.stopReason ?? null,
        });
      } catch (err) {
        if (cancelled || isAbortError(err)) return;
        setState({ ...EMPTY, ...classifyFailure(err) });
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [sessionId, attempt]);

  /** Retry the first page (e.g. after a transient failure). */
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const loadMore = useCallback(
    async (force = false) => {
      const current = stateRef.current;
      if (current.status !== 'ready' || current.loadingMore || current.nextOffset === null) return;
      if (!force && current.appendError) return;

      const offset = current.nextOffset;
      setState((s) => ({ ...s, loadingMore: true, appendError: null }));
      try {
        const page = await getSessionDetail(sessionId, { offset, limit: DETAIL_PAGE_SIZE }, controllerRef.current?.signal);
        setState((s) => {
          const advance = nextDetailOffset(offset, page);
          return {
            ...s,
            detail: s.detail ? { ...s.detail, hasMore: page.hasMore, nextOffset: page.nextOffset } : page,
            // Append-only: existing messages and the scroll position stay put.
            messages: [...s.messages, ...page.messages],
            loadingMore: false,
            appendError: null,
            nextOffset: advance.offset,
            stopReason: advance.stopReason ?? null,
          };
        });
      } catch (err) {
        if (isAbortError(err)) return;
        setState((s) => ({
          ...s,
          loadingMore: false,
          appendError: classifyFailure(err).errorMessage,
        }));
      }
    },
    [sessionId],
  );

  const retryAppend = useCallback(() => {
    setState((s) => ({ ...s, appendError: null }));
    void loadMore(true);
  }, [loadMore]);

  return { ...state, loadMore, retryAppend, reload };
}
