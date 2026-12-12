/**
 * Hash routes (design D2 — the backend static server has no SPA fallback, so
 * the router must live in the URL fragment).
 *
 *   #/                            → session list
 *   #/?agentId=pi&dirName=…&q=…   → session list with filters
 *   #/session/<id>                → session detail
 *
 * Pure string functions; no DOM access (unit-testable in node).
 */

export interface ListFilters {
  agentId: string | null;
  dirName: string | null;
  q: string;
}

export type Route = ListFilters &
  (
    | { view: 'list' }
    | { view: 'session'; sessionId: string }
  );

export const SESSION_PATH_PREFIX = '/session/';

export const EMPTY_FILTERS: ListFilters = { agentId: null, dirName: null, q: '' };

function filtersToSearch(filters: ListFilters): string {
  const search = new URLSearchParams();
  if (filters.agentId) search.set('agentId', filters.agentId);
  if (filters.dirName) search.set('dirName', filters.dirName);
  if (filters.q) search.set('q', filters.q);
  const query = search.toString();
  return query.length > 0 ? `?${query}` : '';
}

export function listHash(filters: ListFilters): string {
  return `/${filtersToSearch(filters)}`;
}

/** Filters ride along in the query so 返回列表 restores them exactly (design D3). */
export function sessionHash(sessionId: string, filters: ListFilters): string {
  return `${SESSION_PATH_PREFIX}${encodeURIComponent(sessionId)}${filtersToSearch(filters)}`;
}

export function filtersFromRoute(route: Route): ListFilters {
  return { agentId: route.agentId, dirName: route.dirName, q: route.q };
}

/** Normalize an empty `q` to '' so effect keys stay stable. */
function clean(value: string | null): string | null {
  if (value === null) return null;
  return value.length > 0 ? value : null;
}

/**
 * Parse `location.hash` (with or without the leading '#'). Anything
 * unrecognized falls back to the list view so the app never renders nothing.
 * The query carries the filters for both views (design D3).
 */
export function parseHash(hash: string): Route {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const [pathPart = '', queryPart = ''] = splitOnce(raw, '?');
  const path = pathPart.length > 0 ? pathPart : '/';
  const params = new URLSearchParams(queryPart);
  const filters: ListFilters = {
    agentId: clean(params.get('agentId')),
    dirName: clean(params.get('dirName')),
    q: params.get('q') ?? '',
  };

  if (path === '/' || path === '') {
    return { view: 'list', ...filters };
  }

  if (path.startsWith(SESSION_PATH_PREFIX)) {
    const encoded = path.slice(SESSION_PATH_PREFIX.length);
    const sessionId = safeDecode(encoded);
    if (sessionId.length > 0) return { view: 'session', sessionId, ...filters };
  }

  return { view: 'list', ...filters };
}

function splitOnce(value: string, separator: string): [string, string] {
  const index = value.indexOf(separator);
  if (index === -1) return [value, ''];
  return [value.slice(0, index), value.slice(index + separator.length)];
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** True when only filters changed (list → list): used for history.replaceState. */
export function isSameViewRoute(a: Route, b: Route): boolean {
  if (a.view !== b.view) return false;
  if (a.view === 'list' && b.view === 'list') return true;
  return a.view === 'session' && b.view === 'session' && a.sessionId === b.sessionId;
}
