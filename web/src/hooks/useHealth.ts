/** GET /api/health: optional header display of the service version (FR §6). */
import { useEffect, useState } from 'react';

import { getHealth } from '../lib/api';
import { isAbortError } from '../lib/errors';
import type { HealthInfo } from '../lib/types';

export function useHealth(): { health: HealthInfo | null; unreachable: boolean } {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        setHealth(await getHealth(controller.signal));
      } catch (err) {
        if (isAbortError(err)) return;
        setUnreachable(true);
      }
    })();
    return () => controller.abort();
  }, []);

  return { health, unreachable };
}
