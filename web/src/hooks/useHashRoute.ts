/**
 * Hash router hook (design D2/D3). The list stays mounted while a detail is
 * open, so filters travel inside the session hash (`#/session/<id>?agentId=…`)
 * and survive back/forward navigation.
 */
import { useCallback, useEffect, useState } from 'react';

import { listHash, parseHash, sessionHash, type Route } from '../routes';

export interface NavigateOptions {
  /** replaceState instead of a new history entry (used for filter typing). */
  replace?: boolean;
}

export function routeToHash(route: Route): string {
  return route.view === 'list' ? listHash(route) : sessionHash(route.sessionId, route);
}

export function useHashRoute(): { route: Route; navigate: (next: Route, options?: NavigateOptions) => void } {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((next: Route, options?: NavigateOptions) => {
    const target = `#${routeToHash(next)}`;
    if (options?.replace) {
      // replaceState does not fire hashchange — update state directly.
      history.replaceState(null, '', target);
      setRoute(parseHash(target));
      return;
    }
    if (window.location.hash === target) {
      setRoute(parseHash(target));
      return;
    }
    window.location.hash = target;
  }, []);

  return { route, navigate };
}
