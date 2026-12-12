/** GET /api/agents: the agent overview + filter source (FR-1). */
import { useCallback, useEffect, useRef, useState } from 'react';

import { classifyFailure, isAbortError, type DataStatus } from '../lib/errors';
import { listAgents } from '../lib/api';
import type { AgentInfo } from '../lib/types';

export interface AgentsState {
  status: DataStatus;
  agents: AgentInfo[];
  errorMessage: string | null;
}

const EMPTY: AgentsState = { status: 'loading', agents: [], errorMessage: null };

export function useAgents(): AgentsState & { reload: () => void } {
  const [state, setState] = useState<AgentsState>(EMPTY);
  const controllerRef = useRef<AbortController | null>(null);
  // Bumped by reload() to re-run the effect.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    let cancelled = false;
    setState({ ...EMPTY });
    (async () => {
      try {
        const agents = await listAgents(controller.signal);
        if (cancelled) return;
        setState({ status: 'ready', agents, errorMessage: null });
      } catch (err) {
        if (cancelled || isAbortError(err)) return;
        setState({ ...EMPTY, ...classifyFailure(err) });
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
