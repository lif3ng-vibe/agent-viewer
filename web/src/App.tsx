/**
 * Application shell (design §3.1): header, filter rail (Agent + directory),
 * and the main pane that keeps BOTH views mounted — the inactive one is only
 * hidden (visibility), so returning from a detail restores the list's scroll
 * position and filters exactly (FR-3 / design D3).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';

import { useAgents } from './hooks/useAgents';
import { useHealth } from './hooks/useHealth';
import { useHashRoute } from './hooks/useHashRoute';
import { useSessions } from './hooks/useSessions';
import { collectDirectoryOptions } from './lib/directory';
import { filtersFromRoute, type ListFilters } from './routes';
import { AgentSidebar } from './components/AgentSidebar';
import { FilterBar } from './components/FilterBar';
import { SessionList } from './components/SessionList';
import { SessionDetail } from './components/SessionDetail';
import { StatusPanel } from './components/StatusPanel';

const EXPECTED_PATHS = ['~/.claude/projects', '~/.codex/sessions', '~/.pi/agent/sessions'];

/** Tailwind `lg` breakpoint — below it the filter rail is a drawer overlay. */
const DESKTOP_QUERY = '(min-width: 64rem)';

export default function App() {
  const { route, navigate } = useHashRoute();
  const agentsState = useAgents();
  const { health, unreachable } = useHealth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Track the Tailwind `lg` breakpoint so the drawer's inert/focus handling
  // only applies while the rail is actually an overlay (<1024px).
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(DESKTOP_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    query.addEventListener('change', onChange);
    setIsDesktop(query.matches);
    return () => query.removeEventListener('change', onChange);
  }, []);
  // Crossing to the desktop layout turns the drawer into the static rail.
  useEffect(() => {
    if (isDesktop) setSidebarOpen(false);
  }, [isDesktop]);

  // Keyboard focus (AC-F8.2): the drawer moves focus to its close button on
  // open, Escape closes it back to the hamburger, and the content behind the
  // overlay is inert while it is open.
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null);
  const listPaneRef = useRef<HTMLDivElement | null>(null);
  const lastOpenedSessionRef = useRef<string | null>(null);
  const restoreListFocusRef = useRef(false);

  useEffect(() => {
    if (sidebarOpen && !isDesktop) drawerCloseRef.current?.focus();
  }, [sidebarOpen, isDesktop]);

  const handleDrawerKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if (event.key === 'Escape' && sidebarOpen) {
        setSidebarOpen(false);
        hamburgerRef.current?.focus();
      }
    },
    [sidebarOpen],
  );

  const filters: ListFilters = useMemo(() => filtersFromRoute(route), [route]);
  const sessions = useSessions(filters);
  const directoryOptions = useMemo(() => collectDirectoryOptions(sessions.sessions), [sessions.sessions]);

  const isDetailView = route.view === 'session';

  /** Apply a filter patch; lands on the list view (also when clicked in the rail while a detail is open). */
  const setFilters = useCallback(
    (patch: Partial<ListFilters>) => {
      navigate({ view: 'list', ...filtersFromRoute(route), ...patch }, { replace: true });
    },
    [navigate, route],
  );

  const handleSelectAgent = useCallback(
    (agentId: string | null) => {
      setFilters({ agentId });
      setSidebarOpen(false);
    },
    [setFilters],
  );

  const handleSelectDir = useCallback(
    (dirName: string | null) => {
      setFilters({ dirName });
      setSidebarOpen(false);
    },
    [setFilters],
  );

  const handleQChange = useCallback((q: string) => setFilters({ q }), [setFilters]);

  const clearFilters = useCallback(() => setFilters({ agentId: null, dirName: null, q: '' }), [setFilters]);

  const openSession = useCallback(
    (sessionId: string) => {
      lastOpenedSessionRef.current = sessionId;
      navigate({ view: 'session', sessionId, ...filtersFromRoute(route) });
    },
    [navigate, route],
  );

  const backToList = useCallback(() => {
    restoreListFocusRef.current = true;
    navigate({ view: 'list', ...filtersFromRoute(route) });
  }, [navigate, route]);

  // Returning via 返回列表 restores focus to the row that opened the detail
  // (filter changes keep focus where the user clicked, so they opt out).
  useEffect(() => {
    if (isDetailView || !restoreListFocusRef.current) return;
    restoreListFocusRef.current = false;
    const sessionId = lastOpenedSessionRef.current;
    const pane = listPaneRef.current;
    if (sessionId === null || pane === null) return;
    for (const row of pane.querySelectorAll<HTMLButtonElement>('[data-session-id]')) {
      if (row.dataset.sessionId === sessionId) {
        row.focus();
        break;
      }
    }
  }, [isDetailView]);

  // FR-3 header: the Agent name resolves from /api/agents by agentId — from
  // the active filter, or from the opened session when no filter is set.
  const scopedAgentId =
    filters.agentId ??
    (route.view === 'session'
      ? (sessions.sessions.find((session) => session.id === route.sessionId)?.agentId ?? null)
      : null);
  const agentName =
    scopedAgentId !== null
      ? (agentsState.agents.find((agent) => agent.id === scopedAgentId)?.name ?? scopedAgentId)
      : null;
  const dirLabel = directoryOptions.find((option) => option.dirName === filters.dirName)?.workingDir ?? filters.dirName;
  const hasFilters = filters.agentId !== null || filters.dirName !== null || filters.q.length > 0;

  const noAgents = agentsState.status === 'ready' && agentsState.agents.length === 0;

  return (
    <div
      className="flex h-dvh flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      onKeyDown={handleDrawerKeyDown}
    >
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-900">
        <button
          type="button"
          ref={hamburgerRef}
          onClick={() => setSidebarOpen((open) => !open)}
          aria-expanded={sidebarOpen}
          aria-controls="filter-sidebar"
          className="rounded-lg border border-slate-300 px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-slate-600 lg:hidden"
        >
          <span aria-hidden="true">☰</span> 筛选
        </button>
        <h1 className="text-base font-semibold tracking-tight">AgentViewer</h1>
        {health?.version !== undefined && (
          <span className="text-xs text-slate-500 dark:text-slate-400">v{health.version}</span>
        )}
        <p className="ml-auto text-xs" role="status">
          {unreachable ? (
            <span className="text-rose-600 dark:text-rose-400">服务不可达</span>
          ) : health !== null ? (
            <span className="text-slate-500 dark:text-slate-400">本地服务已连接</span>
          ) : (
            ''
          )}
        </p>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-slate-900/40 lg:hidden"
            aria-hidden="true"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        <nav
          id="filter-sidebar"
          aria-label="筛选"
          className={`fixed inset-y-0 left-0 z-30 w-72 shrink-0 overflow-y-auto border-r border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 lg:static lg:z-auto lg:shadow-none ${
            sidebarOpen ? 'block shadow-lg' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between px-3 pt-3 lg:hidden">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">筛选</span>
            <button
              type="button"
              ref={drawerCloseRef}
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg px-2 py-1 text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:hover:bg-slate-800"
              aria-label="关闭筛选面板"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <AgentSidebar
            agents={agentsState.agents}
            agentsStatus={agentsState.status}
            agentsErrorMessage={agentsState.errorMessage}
            onRetryAgents={agentsState.reload}
            selectedAgentId={filters.agentId}
            onSelectAgent={handleSelectAgent}
            directoryOptions={directoryOptions}
            selectedDirName={filters.dirName}
            onSelectDir={handleSelectDir}
          />
        </nav>

        <main inert={sidebarOpen && !isDesktop ? true : undefined} className="relative min-w-0 flex-1 bg-white dark:bg-slate-900">
          {noAgents ? (
            <StatusPanel variant="empty-agents" actionLabel="重试" onAction={agentsState.reload}>
              <ul className="mt-3 space-y-1 font-mono text-xs">
                {EXPECTED_PATHS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </StatusPanel>
          ) : (
            <>
              {/* List pane: stays mounted (hidden) while the detail is open. */}
              <div
                ref={listPaneRef}
                aria-hidden={!isDetailView ? undefined : true}
                className={`absolute inset-0 flex min-h-0 flex-col ${isDetailView ? 'invisible' : 'visible'}`}
              >
                <FilterBar
                  q={filters.q}
                  onQChange={handleQChange}
                  agentName={filters.agentId !== null ? (agentName ?? filters.agentId) : null}
                  dirLabel={filters.dirName !== null ? (dirLabel ?? filters.dirName) : null}
                  hasFilters={hasFilters}
                  onClearFilters={clearFilters}
                  onRemoveAgent={() => handleSelectAgent(null)}
                  onRemoveDir={() => handleSelectDir(null)}
                />
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <SessionList
                    active={!isDetailView}
                    status={sessions.status}
                    sessions={sessions.sessions}
                    errorMessage={sessions.errorMessage}
                    hasMore={sessions.hasMore}
                    loadingMore={sessions.loadingMore}
                    appendError={sessions.appendError}
                    hasFilters={hasFilters}
                    onLoadMore={sessions.loadMore}
                    onRetryAppend={sessions.retryAppend}
                    onReload={sessions.reload}
                    onOpenSession={openSession}
                    onClearFilters={clearFilters}
                  />
                </div>
              </div>

              {/* Detail pane */}
              <div
                aria-hidden={isDetailView ? undefined : true}
                className={`absolute inset-0 min-h-0 ${isDetailView ? 'visible' : 'invisible'}`}
              >
                {route.view === 'session' && (
                  <SessionDetail
                    sessionId={route.sessionId}
                    agentId={scopedAgentId ?? ''}
                    agentName={agentName}
                    agents={agentsState.agents}
                    active={isDetailView}
                    onBack={backToList}
                  />
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
