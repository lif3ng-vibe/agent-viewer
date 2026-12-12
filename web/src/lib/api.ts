/**
 * Read-only fetch client for the four API endpoints (README "HTTP API").
 * Every call goes through `request`, which classifies failures into
 * NetworkError / ApiError / ParseError (design D9) and passes through aborts.
 */
import { ApiError, NetworkError, ParseError, isAbortError } from './errors';
import {
  validateAgents,
  validateHealth,
  validateSessionDetail,
  validateSessionSummaries,
  type AgentInfo,
  type HealthInfo,
  type SessionDetail,
  type SessionSummary,
} from './types';

export { ApiError, NetworkError, ParseError, isAbortError };

async function request<T>(url: string, signal: AbortSignal | undefined, validate: (value: unknown) => T): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new NetworkError(undefined, { cause: err });
  }

  if (!response.ok) {
    // Errors are `{ error: string }`; do not assume any other field exists.
    let message = `请求失败（HTTP ${response.status}）`;
    try {
      const body: unknown = await response.json();
      if (
        typeof body === 'object' &&
        body !== null &&
        !Array.isArray(body) &&
        typeof (body as Record<string, unknown>).error === 'string' &&
        ((body as Record<string, unknown>).error as string).length > 0
      ) {
        message = (body as Record<string, unknown>).error as string;
      }
    } catch {
      /* keep the fallback message */
    }
    throw new ApiError(response.status, message);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ParseError('响应不是有效的 JSON');
  }
  return validate(data);
}

export function listAgents(signal?: AbortSignal): Promise<AgentInfo[]> {
  return request('/api/agents', signal, validateAgents);
}

export function getHealth(signal?: AbortSignal): Promise<HealthInfo> {
  return request('/api/health', signal, validateHealth);
}

export interface SessionListQuery {
  agentId?: string | null;
  dirName?: string | null;
  q?: string | null;
  offset: number;
  limit: number;
}

/** Build the /api/sessions query string. `limit` is always emitted and always >= 1 (F-3, design D7). */
export function buildSessionsQuery(params: SessionListQuery): string {
  const search = new URLSearchParams();
  if (params.agentId) search.set('agentId', params.agentId);
  if (params.dirName) search.set('dirName', params.dirName);
  if (params.q) search.set('q', params.q);
  const offset = Math.max(0, Math.trunc(params.offset));
  search.set('offset', String(offset));
  // F-3 hardening: limit=0 would produce an empty page with a non-advancing
  // cursor; the client therefore never emits anything below 1.
  const limit = Math.max(1, Math.trunc(params.limit));
  search.set('limit', String(limit));
  return search.toString();
}

export function listSessions(params: SessionListQuery, signal?: AbortSignal): Promise<SessionSummary[]> {
  return request(`/api/sessions?${buildSessionsQuery(params)}`, signal, validateSessionSummaries);
}

export function getSessionDetail(
  id: string,
  params: { offset: number; limit: number },
  signal?: AbortSignal,
): Promise<SessionDetail> {
  const offset = Math.max(0, Math.trunc(params.offset));
  // Same F-3 hardening as the list: the detail endpoint never sees limit < 1.
  const limit = Math.max(1, Math.trunc(params.limit));
  const search = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  return request(`/api/sessions/${encodeURIComponent(id)}?${search}`, signal, validateSessionDetail);
}
