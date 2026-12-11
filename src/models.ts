/**
 * Unified, agent-agnostic data model (docs/design.md §4.1 r2 + implement design §3.3).
 *
 * The only additive field vs. r2 §4.1 is `SessionSummary.workingDirEstimated?`
 * (implement design decision D7). Everything else matches r2 verbatim.
 */

/** An agent detected on this machine. */
export interface AgentInfo {
  /** "claude-code" | "codex" | "pi" | ... */
  id: string;
  /** Display name, e.g. "Claude Code". */
  name: string;
  /** Absolute path of the session root directory. */
  sessionRootPath: string;
  /** Whether the agent was detected (has a session root with sessions). */
  detected: boolean;
  /** Total number of detected sessions. */
  sessionCount?: number;
}

/** One row of the session list. */
export interface SessionSummary {
  /** URL-safe id: base64url(`${agentId}:${dirName}:${fileName}`). */
  id: string;
  agentId: string;
  agentName: string;
  /** Encoded on-disk directory name (e.g. `-workspace-a`, `--workspace-demo--`, `2026/12/11`). */
  dirName: string;
  /** Best-effort decoded working directory (exact when read from file content). */
  workingDir: string;
  /**
   * D7: true when `workingDir` came from the directory-name fallback decode
   * (no cwd found in the file) — the UI should present it as a guessed path.
   */
  workingDirEstimated?: boolean;
  /** Absolute path of the session file. */
  filePath: string;
  /** File size in bytes. */
  fileSize: number;
  /** ISO timestamp of session start (first display row, else file mtime). */
  startTime: string;
  /** ISO timestamp of the file's last modification. */
  lastModified: string;
  /**
   * Number of *displayed raw message rows* (before merging):
   * Claude Code = user/assistant rows (non-meta), PI = message rows,
   * Codex = response_item rows (experimental).
   */
  messageCount: number;
  /** F2: true when `messageCount` is an estimate (file larger than threshold). */
  messageCountEstimated: boolean;
  /** F4: PI `session_info.name`; preferred over `summary` in the list UI. */
  displayName?: string;
  /** First user message truncated to 100 chars; empty string when absent. */
  summary: string;
}

/** Unified content block. */
export type MessageBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; text: string; redacted?: boolean }
  | { type: 'toolCall'; id: string; name: string; arguments: Record<string, any> }
  | { type: 'toolResult'; toolCallId: string; toolName: string; content: string; isError: boolean }
  /** F3: PI bash execution message, carried verbatim. */
  | { type: 'bashExecution'; command: string; output: string; exitCode?: number; isError: boolean };

/** One message in a session detail. */
export interface SessionMessage {
  /** Native id when available (Claude Code / PI message id), else `l<lineNumber>`. */
  id: string;
  role: 'user' | 'assistant' | 'toolResult';
  /** ISO timestamp for display (empty string when the row carries none). */
  timestamp: string;
  blocks: MessageBlock[];
}

/** Paginated session detail. */
export interface SessionDetail {
  id: string;
  agentId: string;
  workingDir: string;
  startTime: string;
  /** Total number of merged messages (differs from SessionSummary.messageCount by design). */
  totalMessages: number;
  /** Page of messages for [offset, offset + limit). */
  messages: SessionMessage[];
  hasMore: boolean;
  /** Next offset to request; equals totalMessages when hasMore is false. */
  nextOffset: number;
}

/**
 * Data-access abstraction (docs/design.md §4.2 r2). v1 ships LocalProvider
 * only; a future RemoteProvider implements the same interface.
 */
export interface SessionProvider {
  listAgents(): Promise<AgentInfo[]>;
  listSessions(
    agentId: string,
    opts?: { dirName?: string; offset?: number; limit?: number },
  ): Promise<SessionSummary[]>;
  getSessionDetail(
    sessionId: string,
    opts?: { offset?: number; limit?: number },
  ): Promise<SessionDetail>;
}
