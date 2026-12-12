import type { IncomingMessage } from 'node:http';

import type { SessionProvider } from '../models.js';
import { ApiError, BadRequestError, NotFoundError } from '../errors.js';
import {
  DETAIL_DEFAULT_LIMIT,
  DETAIL_MAX_LIMIT,
  LIST_DEFAULT_LIMIT,
  LIST_MAX_LIMIT,
} from '../config.js';
import { compareByLastModifiedDesc } from '../scanner.js';

export interface ApiDeps {
  provider: SessionProvider;
  version: string;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

function json(result: unknown, status = 200): ApiResponse {
  return { status, body: result };
}

function errorResponse(err: unknown): ApiResponse {
  if (err instanceof ApiError) {
    return { status: err.status, body: { error: err.message } };
  }
  const message = err instanceof Error ? err.message : String(err);
  return { status: 500, body: { error: message } };
}

export async function handleApiRequest(
  url: URL,
  _req: IncomingMessage,
  deps: ApiDeps,
): Promise<ApiResponse> {
  try {
    return await route(url, deps);
  } catch (err) {
    return errorResponse(err);
  }
}

async function route(url: URL, deps: ApiDeps): Promise<ApiResponse> {
  const { pathname } = url;

  if (pathname === '/api/health') {
    return json({ status: 'ok', version: deps.version, pid: process.pid });
  }

  if (pathname === '/api/agents') {
    return json(await deps.provider.listAgents());
  }

  if (pathname === '/api/sessions' ) {
    return json(await listSessions(url, deps));
  }

  if (pathname.startsWith('/api/sessions/')) {
    const id = pathname.slice('/api/sessions/'.length);
    if (id.length === 0) throw new NotFoundError('missing session id');
    if (id.includes('/')) throw new NotFoundError('unknown endpoint');
    return json(await getSessionDetail(id, url, deps));
  }

  throw new NotFoundError(`unknown endpoint: ${pathname}`);
}

interface Paging {
  offset: number;
  limit: number;
}

function parsePaging(url: URL, defaults: Paging, maxLimit: number): Paging {
  const offsetRaw = url.searchParams.get('offset');
  const limitRaw = url.searchParams.get('limit');
  let offset = defaults.offset;
  let limit = defaults.limit;
  if (offsetRaw !== null) {
    const value = Number(offsetRaw);
    if (!Number.isInteger(value) || value < 0) {
      throw new BadRequestError('offset must be a non-negative integer');
    }
    offset = value;
  }
  if (limitRaw !== null) {
    const value = Number(limitRaw);
    if (!Number.isInteger(value) || value < 0) {
      throw new BadRequestError('limit must be a non-negative integer');
    }
    // Requirement #5 §8.4 (F-3): limit=0 used to return an empty page whose
    // cursor never advanced, trapping naive pagers in an infinite loop. Reject
    // it outright so the trap cannot exist at the API boundary.
    if (value === 0) {
      throw new BadRequestError('limit must be >= 1');
    }
    if (value > maxLimit) {
      throw new BadRequestError(`limit must be <= ${maxLimit}`);
    }
    limit = value;
  }
  return { offset, limit };
}

/** GET /api/sessions — aggregate, filter (agentId/dirName/q) and paginate. */
async function listSessions(url: URL, deps: ApiDeps): Promise<unknown> {
  const { provider } = deps;
  const agentId = url.searchParams.get('agentId');
  const dirName = url.searchParams.get('dirName');
  const q = url.searchParams.get('q');
  const { offset, limit } = parsePaging(url, { offset: 0, limit: LIST_DEFAULT_LIMIT }, LIST_MAX_LIMIT);

  const agents = await provider.listAgents();
  const targetAgents = agentId === null ? agents : agents.filter((a) => a.id === agentId);
  if (agentId !== null && targetAgents.length === 0) {
    throw new NotFoundError(`agent "${agentId}" was not detected on this machine`);
  }

  // Fetch the full (unpaginated) list per agent so that sorting, the `q`
  // filter and pagination apply to the aggregate result.
  const all = [];
  for (const agent of targetAgents) {
    const sessions = await provider.listSessions(agent.id, dirName === null ? {} : { dirName });
    all.push(...sessions);
  }

  let filtered = all;
  if (q !== null && q.length > 0) {
    const needle = q.toLowerCase();
    filtered = filtered.filter(
      (s) =>
        s.summary.toLowerCase().includes(needle) ||
        (s.displayName ?? '').toLowerCase().includes(needle) ||
        s.workingDir.toLowerCase().includes(needle),
    );
  }

  filtered.sort(compareByLastModifiedDesc);
  return filtered.slice(offset, offset + limit);
}

/** GET /api/sessions/:id — paginated detail (default 50 messages/page). */
async function getSessionDetail(id: string, url: URL, deps: ApiDeps): Promise<unknown> {
  const { offset, limit } = parsePaging(
    url,
    { offset: 0, limit: DETAIL_DEFAULT_LIMIT },
    DETAIL_MAX_LIMIT,
  );
  return deps.provider.getSessionDetail(id, { offset, limit });
}
