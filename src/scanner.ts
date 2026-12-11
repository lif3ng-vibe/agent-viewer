import type { AgentInfo, SessionSummary } from './models.js';
import { adapters } from './registry.js';
import { NotFoundError } from './errors.js';
import { COUNT_ESTIMATE_THRESHOLD_BYTES } from './config.js';
import type { ScanContext, ScanWarning } from './adapters/types.js';
import { stderrWarn } from './adapters/types.js';
import { errorMessage } from './adapters/shared.js';

export interface ScannerOptions {
  home: string;
  countEstimateThreshold?: number;
  onWarning?: (warning: ScanWarning) => void;
}

interface ScanState {
  agents: AgentInfo[];
  sessionsByAgent: Map<string, SessionSummary[]>;
}

/**
 * Scan orchestration with lazy execution and a process-lifetime cache (D10):
 * the first data request triggers the scan, CLI startup pre-warms it in the
 * background. The cache is never invalidated in v1 (a restart re-scans).
 *
 * Each adapter is scanned independently: an adapter that throws is reported
 * via the warning sink and skipped, never blocking the other agents.
 */
export class Scanner {
  private state: ScanState | null = null;
  private inflight: Promise<ScanState> | null = null;
  private readonly ctx: ScanContext;

  constructor(options: ScannerOptions) {
    this.ctx = {
      home: options.home,
      countEstimateThreshold: options.countEstimateThreshold ?? COUNT_ESTIMATE_THRESHOLD_BYTES,
      warn: options.onWarning ?? stderrWarn,
    };
  }

  /** Scan once and cache; concurrent callers share the same in-flight promise. */
  ensureScanned(): Promise<ScanState> {
    if (this.state) return Promise.resolve(this.state);
    if (!this.inflight) {
      this.inflight = this.runScan()
        .then((state) => {
          this.state = state;
          this.inflight = null;
          return state;
        })
        .catch((err) => {
          this.inflight = null;
          throw err;
        });
    }
    return this.inflight;
  }

  private async runScan(): Promise<ScanState> {
    const agents: AgentInfo[] = [];
    const sessionsByAgent = new Map<string, SessionSummary[]>();

    await Promise.all(
      adapters.map(async (adapter) => {
        try {
          const info = await adapter.detect(this.ctx);
          if (!info || !info.detected) return;
          const sessions = await adapter.listSessions(this.ctx);
          sessionsByAgent.set(adapter.id, sessions);
          agents.push({ ...info, sessionCount: sessions.length });
        } catch (err) {
          this.ctx.warn({
            agentId: adapter.id,
            message: `agent scan failed and was skipped (${errorMessage(err)})`,
          });
        }
      }),
    );

    agents.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return { agents, sessionsByAgent };
  }

  async listAgents(): Promise<AgentInfo[]> {
    const state = await this.ensureScanned();
    return state.agents;
  }

  /** Sessions of one agent, sorted by lastModified desc. Unknown agent -> 404. */
  async listSessions(agentId: string, dirName?: string): Promise<SessionSummary[]> {
    const state = await this.ensureScanned();
    if (!state.sessionsByAgent.has(agentId)) {
      throw new NotFoundError(`agent "${agentId}" was not detected on this machine`);
    }
    let sessions = state.sessionsByAgent.get(agentId) ?? [];
    if (dirName !== undefined) sessions = sessions.filter((session) => session.dirName === dirName);
    return [...sessions].sort(compareByLastModifiedDesc);
  }
}

export function compareByLastModifiedDesc(a: SessionSummary, b: SessionSummary): number {
  if (a.lastModified < b.lastModified) return 1;
  if (a.lastModified > b.lastModified) return -1;
  return 0;
}
