/**
 * GET /api/sessions with infinite scroll pagination (FR-2).
 *
 * Filter changes (agentId/dirName/q) reset the list and cancel the in-flight
 * request (design D10). The list ends when a page returns fewer rows than
 * `limit` — there is no total count (AC-F2.6).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { listSessions } from '../lib/api';
import { classifyFailure, isAbortError, type DataStatus } from '../lib/errors';
import { isListEnd, LIST_PAGE_SIZE } from '../lib/pagination';
import type { SessionSummary } from '../lib/types';

export interface ListFiltersInput {
  agentId: string | null;
  dirName: string | null;
  q: string;
}

export interface SessionsState {
  status: DataStatus;
  sessions: SessionSummary[];
  errorMessage: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  /** Failure of the last append attempt; already rendered rows stay (FR-4). */
  appendError: string | null;
}

const EMPTY: SessionsState = {
  status: 'loading',
  sessions: [],
  errorMessage: null,
  hasMore: false,
  loadingMore: false,
  appendError: null,
};

export function useSessions(filters: ListFiltersInput) {
  const [state, setState] = useState<SessionsState>(EMPTY);
  const controllerRef = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [attempt, setAttempt] = useState(0);
  const { agentId, dirName, q } = filters;

  useEffect(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    let cancelled = false;
    setState({ ...EMPTY, status: 'loading' });
    (async () => {
      try {
        const page = await listSessions(
          { agentId, dirName, q, offset: 0, limit: LIST_PAGE_SIZE },
          controller.signal,
        );
        if (cancelled) return;
        setState({
          status: 'ready',
          sessions: page,
          errorMessage: null,
          hasMore: !isListEnd(page.length, LIST_PAGE_SIZE),
          loadingMore: false,
          appendError: null,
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
  }, [agentId, dirName, q, attempt]);

  /** Retry the first page after a failure (FR-4 recovery path). */
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const loadMore = useCallback(
    async (force = false) => {
      const current = stateRef.current;
      if (current.status !== 'ready' || current.loadingMore || !current.hasMore) return;
      if (!force && current.appendError) return; // retry via the button, not the sentinel

      const offset = current.sessions.length;
      setState((s) => ({ ...s, loadingMore: true, appendError: null }));
      try {
        const page = await listSessions(
          { agentId, dirName, q, offset, limit: LIST_PAGE_SIZE },
          controllerRef.current?.signal,
        );
        setState((s) => {
          // A filter change reset the list while this page was in flight — drop it.
          if (s.sessions.length !== offset) return s;
          return {
            ...s,
            sessions: [...s.sessions, ...page],
            loadingMore: false,
            hasMore: !isListEnd(page.length, LIST_PAGE_SIZE),
            appendError: null,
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
    [agentId, dirName, q],
  );

  /** Manual retry after a failed append (clears the error first). */
  const retryAppend = useCallback(() => {
    setState((s) => ({ ...s, appendError: null }));
    void loadMore(true);
  }, [loadMore]);

  return { ...state, loadMore, retryAppend, reload };
}
