import { stat } from 'node:fs/promises';

import type { AgentInfo, SessionDetail, SessionProvider, SessionSummary } from '../models.js';
import { Scanner } from '../scanner.js';
import type { ScannerOptions } from '../scanner.js';
import { NotFoundError } from '../errors.js';
import { DETAIL_DEFAULT_LIMIT } from '../config.js';
import { decodeSessionIdOrThrow } from '../sessionId.js';
import { resolveSessionPath } from '../pathGuard.js';
import { getAdapter } from '../registry.js';

export type { ScannerOptions };

/**
 * LocalProvider (docs/design.md §4.2 r2): the only provider in v1. Data comes
 * from the local filesystem through the agent adapters.
 *
 * RemoteProvider (later version) implements the same `SessionProvider`
 * interface against a remote HTTP backend — the server layer never needs to
 * change. Intentionally NOT implemented here (no networking code in v1).
 */
export class LocalProvider implements SessionProvider {
  private readonly scanner: Scanner;
  private readonly home: string;

  constructor(options: ScannerOptions) {
    this.home = options.home;
    this.scanner = new Scanner(options);
  }

  async listAgents(): Promise<AgentInfo[]> {
    return this.scanner.listAgents();
  }

  async listSessions(
    agentId: string,
    opts: { dirName?: string; offset?: number; limit?: number } = {},
  ): Promise<SessionSummary[]> {
    const sessions = await this.scanner.listSessions(agentId, opts.dirName);
    if (opts.offset === undefined && opts.limit === undefined) return sessions;
    const offset = Math.max(0, opts.offset ?? 0);
    const limit = Math.max(0, opts.limit ?? sessions.length);
    return sessions.slice(offset, offset + limit);
  }

  /**
   * Decode the session id, validate the path against the agent root (F13) and
   * delegate to the adapter. Everything that must not reach the filesystem is
   * rejected before the adapter is called.
   */
  async getSessionDetail(
    sessionId: string,
    opts: { offset?: number; limit?: number } = {},
  ): Promise<SessionDetail> {
    const { agentId, dirName, fileName } = decodeSessionIdOrThrow(sessionId);
    const adapter = getAdapter(agentId);
    if (!adapter) {
      throw new NotFoundError(`agent "${agentId}" is not supported`);
    }
    const root = adapter.getSessionRoot(this.home);
    const resolved = resolveSessionPath(root, dirName, fileName);
    if (resolved === null) {
      throw new NotFoundError('session path failed validation');
    }
    let fileStat;
    try {
      fileStat = await stat(resolved);
    } catch {
      throw new NotFoundError(`session file does not exist: ${fileName}`);
    }
    if (!fileStat.isFile()) {
      throw new NotFoundError(`session file does not exist: ${fileName}`);
    }
    const detail = await adapter.getSessionDetail(resolved, {
      offset: opts.offset ?? 0,
      limit: opts.limit ?? DETAIL_DEFAULT_LIMIT,
      home: this.home,
    });
    // Review F-2: the session id must round-trip. Adapters build the detail
    // from the file alone and leave `id` empty, so the provider (the single
    // point that knows the decoded id) backfills it with the id as passed in.
    return { ...detail, id: sessionId };
  }
}
