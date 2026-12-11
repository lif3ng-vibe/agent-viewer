import type { AgentInfo, SessionDetail, SessionSummary } from '../models.js';

/** A warning produced while scanning (D9: reported on stderr, not in the API). */
export interface ScanWarning {
  agentId: string;
  filePath?: string;
  message: string;
}

/** Context injected into every adapter call (test seams included). */
export interface ScanContext {
  /** Home directory; `--home` overrides `os.homedir()` (integration-test seam). */
  home: string;
  /** Files above this size are counted by estimation (default 50MB; small in tests). */
  countEstimateThreshold: number;
  /** Warning sink; default writes to stderr. */
  warn: (warning: ScanWarning) => void;
}

export interface SessionDetailRequest {
  offset: number;
  limit: number;
  home: string;
}

/**
 * One agent adapter = path rules + row parsing for a single coding agent
 * (docs/design.md §5.1 r2). Adding an agent = implement this interface and
 * register it in `src/registry.ts`.
 */
export interface AgentAdapter {
  readonly id: string;
  readonly name: string;
  /** Experimental support (Codex): sessions that cannot be parsed are skipped with a warning. */
  readonly experimental?: boolean;
  /** Session root directory (honours env relocation like CODEX_HOME). */
  getSessionRoot(home: string): string;
  /** Detect the agent on this machine; null when absent. */
  detect(ctx: ScanContext): Promise<AgentInfo | null>;
  /** Enumerate session summaries (scan phase; one streaming pass per file). */
  listSessions(ctx: ScanContext): Promise<SessionSummary[]>;
  /** Paginated detail for one session file. */
  getSessionDetail(filePath: string, req: SessionDetailRequest): Promise<SessionDetail>;
}

export function stderrWarn(warning: ScanWarning): void {
  const file = warning.filePath ? ` file=${warning.filePath}` : '';
  process.stderr.write(
    `[agent-viewer] warning agent=${warning.agentId}${file} ${warning.message}\n`,
  );
}
