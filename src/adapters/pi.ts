import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import type { AgentInfo, MessageBlock, SessionDetail, SessionMessage, SessionSummary } from '../models.js';
import { encodeSessionId } from '../sessionId.js';
import { iterateJsonl } from '../jsonl.js';
import { errorMessage, isoOrNull } from './shared.js';
import type { AgentAdapter, ScanContext, SessionDetailRequest } from './types.js';
import {
  concatTextBlocks,
  decodePiDirName,
  scanSessionFile,
  type RowClassifier,
} from './shared.js';

const AGENT_ID = 'pi';
const AGENT_NAME = 'PI';

/**
 * PI (pi coding agent) session layout (docs/design.md §6.3 r2, encoding rule
 * confirmed against the official session-format.md):
 *
 *   $PI_CODING_AGENT_SESSION_DIR or ~/.pi/agent/sessions/--<path>--/<timestamp>_<uuid>.jsonl
 *
 * `<path>` = cwd without its leading separator, with `/`, `\` and `:` replaced
 * by `-`. Rows are whitelisted by top-level `type`; `message` rows are shown
 * by `message.role` (system/custom/branchSummary/compactionSummary ignored).
 * The session is a tree, but v1 renders rows linearly in file order (F14).
 */
export class PiAdapter implements AgentAdapter {
  readonly id = AGENT_ID;
  readonly name = AGENT_NAME;

  getSessionRoot(_home: string): string {
    return process.env.PI_CODING_AGENT_SESSION_DIR || path.join(_home, '.pi', 'agent', 'sessions');
  }

  async detect(ctx: ScanContext): Promise<AgentInfo | null> {
    const root = this.getSessionRoot(ctx.home);
    if (!(await isDir(root))) return null;
    const count = await countJsonlFiles(root, 2);
    if (count === 0) return null;
    return { id: this.id, name: this.name, sessionRootPath: root, detected: true, sessionCount: count };
  }

  async listSessions(ctx: ScanContext): Promise<SessionSummary[]> {
    const root = this.getSessionRoot(ctx.home);
    if (!(await isDir(root))) return [];
    const summaries: SessionSummary[] = [];
    // Session files live one level down in `--<path>--` directories; files
    // sitting directly in the root are tolerated as well.
    const dirs = (await listSubDirs(root)).concat('');
    for (const dirName of dirs) {
      const dirPath = dirName === '' ? root : path.join(root, dirName);
      for (const fileName of await listJsonlFiles(dirPath)) {
        const filePath = path.join(dirPath, fileName);
        try {
          summaries.push(await this.buildSummary(ctx, dirName, fileName, filePath));
        } catch (err) {
          ctx.warn({
            agentId: this.id,
            filePath,
            message: `skipped session (${errorMessage(err)})`,
          });
        }
      }
    }
    return summaries;
  }

  private async buildSummary(
    ctx: ScanContext,
    dirName: string,
    fileName: string,
    filePath: string,
  ): Promise<SessionSummary> {
    const fileStat = await stat(filePath);
    const scan = await scanSessionFile(filePath, fileStat.size, ctx.countEstimateThreshold, piRowClassifier);
    const workingDirEstimated = scan.cwd === null;
    const workingDir = workingDirEstimated ? decodePiDirName(dirName) : (scan.cwd as string);
    return {
      id: encodeSessionId(this.id, dirName, fileName),
      agentId: this.id,
      agentName: this.name,
      dirName,
      workingDir,
      ...(workingDirEstimated ? { workingDirEstimated: true } : {}),
      filePath,
      fileSize: fileStat.size,
      startTime: scan.startTime || fileStat.mtime.toISOString(),
      lastModified: fileStat.mtime.toISOString(),
      messageCount: scan.messageCount,
      messageCountEstimated: scan.messageCountEstimated,
      ...(scan.displayName !== undefined ? { displayName: scan.displayName } : {}),
      summary: scan.summary,
    };
  }

  /**
   * Detail parse: one `message` row = one SessionMessage (no merging), file
   * row order. The top-level `timestamp` (ISO) is used; `message.timestamp`
   * (Unix ms) is only a display fallback, never an ordering key.
   */
  async getSessionDetail(filePath: string, req: SessionDetailRequest): Promise<SessionDetail> {
    const fileStat = await stat(filePath);
    const messages: SessionMessage[] = [];
    let workingDir: string | null = null;
    let firstTimestamp: string | null = null;

    for await (const row of iterateJsonl(filePath)) {
      const json = row.json;
      if (json === null || typeof json !== 'object') continue;
      const o = json as Record<string, any>;
      if (o.type === 'session') {
        const cwd = isoOrNull(o.cwd);
        if (cwd && workingDir === null) workingDir = cwd;
        continue;
      }
      if (o.type !== 'message') continue;

      const cwd = isoOrNull(o.cwd);
      if (cwd && workingDir === null) workingDir = cwd;
      const ts = piTimestamp(o);
      if (ts && firstTimestamp === null) firstTimestamp = ts;

      const message = (o.message ?? {}) as Record<string, any>;
      const msg = mapMessageRow(message, ts ?? '', `l${row.line}`);
      if (msg) messages.push(msg);
    }

    const totalMessages = messages.length;
    const offset = clampOffset(req.offset);
    const limit = clampLimit(req.limit);
    const page = messages.slice(offset, offset + limit);
    return {
      id: '',
      agentId: this.id,
      workingDir: workingDir ?? '',
      startTime: firstTimestamp ?? fileStat.mtime.toISOString(),
      totalMessages,
      messages: page,
      hasMore: offset + page.length < totalMessages,
      nextOffset: offset + page.length < totalMessages ? offset + page.length : totalMessages,
    };
  }
}

/** Row classifier for the scan phase. */
export const piRowClassifier: RowClassifier = (json) => {
  switch (json.type) {
    case 'session':
      // Header row: only contributes the exact working directory.
      return { cwd: isoOrNull(json.cwd) };
    case 'session_info':
      // F4: display name.
      return { displayName: isoOrNull(json.name) };
    case 'message': {
      const message = json.message as Record<string, any> | undefined;
      if (!message || typeof message !== 'object') return undefined;
      const role = message.role;
      if (
        role !== 'user' &&
        role !== 'assistant' &&
        role !== 'toolResult' &&
        role !== 'bashExecution'
      ) {
        return undefined; // system/custom/branchSummary/compactionSummary/unknown: ignored
      }
      const summaryText =
        role === 'user' ? (concatTextBlocks(message.content) ?? undefined) : undefined;
      return {
        display: true,
        ...(summaryText !== undefined ? { summaryText } : {}),
        cwd: isoOrNull(json.cwd),
        timestamp: piTimestamp(json),
      };
    }
    default:
      // model_change / thinking_level_change / context_edit (F1) / compaction /
      // branch_summary / usage / custom / custom_message / label / unknown.
      return undefined;
  }
};

function piTimestamp(row: Record<string, any>): string | undefined {
  if (typeof row.timestamp === 'string' && row.timestamp.length > 0) return row.timestamp;
  // message.timestamp is Unix milliseconds: display fallback only.
  const message = row.message as Record<string, any> | undefined;
  if (message && typeof message.timestamp === 'number' && Number.isFinite(message.timestamp)) {
    return new Date(message.timestamp).toISOString();
  }
  return undefined;
}

/**
 * Map one PI `message` row to the unified model. Returns null for rows that
 * carry no renderable content.
 */
function mapMessageRow(message: Record<string, any>, timestamp: string, fallbackId: string): SessionMessage | null {
  const role = message.role;
  const id = typeof message.id === 'string' && message.id.length > 0 ? message.id : fallbackId;

  if (role === 'bashExecution') {
    // F3: no content-block array — map the dedicated fields onto a single
    // bashExecution block inside a user message.
    const exitCode = typeof message.exitCode === 'number' ? message.exitCode : undefined;
    return {
      id,
      role: 'user',
      timestamp,
      blocks: [
        {
          type: 'bashExecution',
          command: typeof message.command === 'string' ? message.command : '',
          output: typeof message.output === 'string' ? message.output : '',
          ...(exitCode !== undefined ? { exitCode } : {}),
          isError: exitCode !== undefined && exitCode !== 0,
        },
      ],
    };
  }

  if (role === 'toolResult') {
    // F12: content is (TextContent | ImageContent)[].
    return {
      id,
      role: 'toolResult',
      timestamp,
      blocks: [
        {
          type: 'toolResult',
          toolCallId: typeof message.toolCallId === 'string' ? message.toolCallId : '',
          toolName: typeof message.toolName === 'string' ? message.toolName : 'unknown',
          content: piToolResultContent(message.content),
          isError: message.isError === true,
        },
      ],
    };
  }

  if (role === 'user' || role === 'assistant') {
    const blocks = mapPiBlocks(message.content);
    if (blocks.length === 0) return null;
    return { id, role, timestamp, blocks };
  }

  return null; // system / custom / branchSummary / compactionSummary / unknown
}

function mapPiBlocks(content: unknown): MessageBlock[] {
  const blocks: MessageBlock[] = [];
  if (typeof content === 'string') {
    if (content.length > 0) blocks.push({ type: 'text', text: content });
    return blocks;
  }
  if (!Array.isArray(content)) return blocks;
  for (const raw of content) {
    if (!raw || typeof raw !== 'object') continue;
    const block = raw as Record<string, any>;
    switch (block.type) {
      case 'text':
        if (typeof block.text === 'string' && block.text.length > 0) {
          blocks.push({ type: 'text', text: block.text });
        }
        break;
      case 'thinking': {
        // F5: PI's ThinkingContent has `thinking`/`thinkingSignature`/`redacted`
        // (no `text` field) — read `thinking` into the unified `text`.
        const text = typeof block.thinking === 'string' ? block.thinking : typeof block.text === 'string' ? block.text : '';
        blocks.push({
          type: 'thinking',
          text,
          ...(block.redacted === true ? { redacted: true } : {}),
        });
        break;
      }
      case 'toolCall':
        blocks.push({
          type: 'toolCall',
          id: typeof block.id === 'string' ? block.id : '',
          name: typeof block.name === 'string' ? block.name : 'unknown',
          arguments: isPlainObject(block.arguments) ? block.arguments : {},
        });
        break;
      case 'image':
        blocks.push({ type: 'text', text: '[image]' });
        break;
      default:
        break; // unknown block type: ignore (whitelist)
    }
  }
  return blocks;
}

/** F12: TextContent text concatenated in order; ImageContent -> `[image]`. */
function piToolResultContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return content === undefined || content === null ? '' : JSON.stringify(content);
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
    else if (block.type === 'image') parts.push('[image]');
  }
  return parts.join('\n');
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function isDir(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function listSubDirs(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

async function listJsonlFiles(dirPath: string): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries.filter((e) => e.isFile() && e.name.endsWith('.jsonl')).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

async function countJsonlFiles(root: string, depth: number): Promise<number> {
  let count = (await listJsonlFiles(root)).length;
  if (depth <= 0) return count;
  for (const dir of await listSubDirs(root)) {
    count += await countJsonlFiles(path.join(root, dir), depth - 1);
  }
  return count;
}

function clampOffset(value: number): number {
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function clampLimit(value: number): number {
  return Number.isInteger(value) && value > 0 ? value : 0;
}
