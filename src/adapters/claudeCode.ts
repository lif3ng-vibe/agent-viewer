import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import type { AgentInfo, MessageBlock, SessionDetail, SessionMessage, SessionSummary } from '../models.js';
import { encodeSessionId } from '../sessionId.js';
import { iterateJsonl } from '../jsonl.js';
import { errorMessage } from './shared.js';
import type { AgentAdapter, ScanContext, SessionDetailRequest } from './types.js';
import {
  concatTextBlocks,
  decodeClaudeCodeDirName,
  isoOrNull,
  scanSessionFile,
  type RowClassifier,
} from './shared.js';

const AGENT_ID = 'claude-code';
const AGENT_NAME = 'Claude Code';

/**
 * Claude Code session layout (docs/design.md §6.1 r2, verified against a real
 * 482KB local session):
 *
 *   ~/.claude/projects/<encoded-cwd>/<session-uuid>.jsonl
 *
 * The encoding replaces `/` and `.` with `-`. Rows are whitelisted: only
 * `type === 'user' | 'assistant'` rows are displayed; everything else
 * (queue-operation, attachment, api-request*, atis-latch, last-prompt,
 * tools-used, cost-state, ...) is ignored by default. `isMeta`/`isSidechain`
 * rows are ignored for both user AND assistant rows (D13).
 */
export class ClaudeCodeAdapter implements AgentAdapter {
  readonly id = AGENT_ID;
  readonly name = AGENT_NAME;

  getSessionRoot(home: string): string {
    return path.join(home, '.claude', 'projects');
  }

  async detect(ctx: ScanContext): Promise<AgentInfo | null> {
    const root = this.getSessionRoot(ctx.home);
    if (!(await isDir(root))) return null;
    const dirs = await listSessionDirs(root);
    let count = 0;
    for (const dir of dirs) count += (await listJsonlFiles(path.join(root, dir))).length;
    if (count === 0) return null;
    return { id: this.id, name: this.name, sessionRootPath: root, detected: true, sessionCount: count };
  }

  async listSessions(ctx: ScanContext): Promise<SessionSummary[]> {
    const root = this.getSessionRoot(ctx.home);
    if (!(await isDir(root))) return [];
    const summaries: SessionSummary[] = [];
    for (const dirName of await listSessionDirs(root)) {
      const dirPath = path.join(root, dirName);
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
    const scan = await scanSessionFile(
      filePath,
      fileStat.size,
      ctx.countEstimateThreshold,
      claudeCodeRowClassifier,
    );
    const workingDirEstimated = scan.cwd === null;
    const workingDir = workingDirEstimated ? decodeClaudeCodeDirName(dirName) : (scan.cwd as string);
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
   * Detail parse (F11): only assistant rows are merged, grouped by
   * `message.id`. A real Claude Code transcript can split one assistant
   * message across non-adjacent rows (a user tool_result row may be appended
   * between two rows of the same assistant message), so the merge groups by
   * id over the whole file and keeps the position of the first row. User rows
   * are never merged.
   */
  async getSessionDetail(filePath: string, req: SessionDetailRequest): Promise<SessionDetail> {
    const fileStat = await stat(filePath);
    const toolNames = new Map<string, string>();
    const messages: SessionMessage[] = [];
    const openAssistantById = new Map<string, SessionMessage>();
    let workingDir: string | null = null;
    let firstTimestamp: string | null = null;

    for await (const row of iterateJsonl(filePath)) {
      const json = row.json;
      if (json === null || typeof json !== 'object') continue;
      const o = json as Record<string, any>;
      const type = o.type;
      if (type !== 'user' && type !== 'assistant') continue; // whitelist filter
      if (o.isMeta === true || o.isSidechain === true) continue; // D13

      const cwd = isoOrNull(o.cwd);
      if (cwd && workingDir === null) workingDir = cwd;
      const ts = isoOrNull(o.timestamp);
      if (ts && firstTimestamp === null) firstTimestamp = ts;

      const message = (o.message ?? {}) as Record<string, any>;
      const content = message.content;

      if (type === 'assistant') {
        // Collect tool names for later tool_result backfill.
        if (Array.isArray(content)) {
          for (const block of content) {
            if (block && block.type === 'tool_use' && typeof block.id === 'string') {
              toolNames.set(block.id, typeof block.name === 'string' ? block.name : 'unknown');
            }
          }
        }
        const blocks = mapAssistantBlocks(content);
        const id = typeof message.id === 'string' && message.id.length > 0 ? message.id : null;
        const open = id !== null ? openAssistantById.get(id) : undefined;
        if (open) {
          open.blocks.push(...blocks);
          continue; // merged into the existing assistant message (F11)
        }
        const msg: SessionMessage = {
          id: id ?? `l${row.line}`,
          role: 'assistant',
          timestamp: ts ?? '',
          blocks,
        };
        if (id !== null) openAssistantById.set(id, msg);
        messages.push(msg);
        continue;
      }

      // user row: text -> role user; tool_result blocks -> role toolResult
      // (one row maps to one message; the top-level `toolUseResult` field is
      // auxiliary and not mapped, per r2 §6.1).
      if (isToolResultContent(content)) {
        const blocks: MessageBlock[] = [];
        for (const block of content) {
          if (!block || block.type !== 'tool_result') continue;
          const toolCallId = typeof block.tool_use_id === 'string' ? block.tool_use_id : '';
          blocks.push({
            type: 'toolResult',
            toolCallId,
            toolName: toolNames.get(toolCallId) ?? 'unknown',
            content: toolResultText(block.content),
            isError: block.is_error === true,
          });
        }
        messages.push({
          id: `l${row.line}`,
          role: 'toolResult',
          timestamp: ts ?? '',
          blocks,
        });
        continue;
      }

      const text = userRowText(content);
      messages.push({
        id: `l${row.line}`,
        role: 'user',
        timestamp: ts ?? '',
        blocks: [{ type: 'text', text }],
      });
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

/** Row classifier for the scan phase (counting + summary extraction only). */
export const claudeCodeRowClassifier: RowClassifier = (json) => {
  const type = json.type;
  if (type !== 'user' && type !== 'assistant') return undefined; // whitelist
  if (json.isMeta === true || json.isSidechain === true) return undefined; // D13
  const message = (json.message ?? {}) as Record<string, any>;
  const base = {
    cwd: isoOrNull(json.cwd),
    timestamp: isoOrNull(json.timestamp),
  };
  if (type === 'assistant') return { display: true, ...base };
  // user row: only rows with actual text content act as the summary source.
  const summaryText = userRowText(message.content);
  return { display: true, ...base, ...(summaryText.length > 0 ? { summaryText } : {}) };
};

function userRowText(content: unknown): string {
  if (typeof content === 'string') return content;
  const text = concatTextBlocks(content);
  return text ?? '';
}

function isToolResultContent(content: unknown): content is Array<Record<string, any>> {
  return (
    Array.isArray(content) &&
    content.some((b) => b && typeof b === 'object' && b.type === 'tool_result')
  );
}

/** `tool_result.content` may be a string or an array of content blocks. */
function toolResultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
      else if (block.type === 'image') parts.push('[image]');
    }
    return parts.join('\n');
  }
  if (content === undefined || content === null) return '';
  return JSON.stringify(content);
}

function mapAssistantBlocks(content: unknown): MessageBlock[] {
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
        // Real Claude Code transcripts carry the thinking payload in the
        // `thinking` field (same shape as PI, cf. review fix F5).
        const text = typeof block.thinking === 'string' ? block.thinking : typeof block.text === 'string' ? block.text : '';
        blocks.push({
          type: 'thinking',
          text,
          ...(block.redacted === true ? { redacted: true } : {}),
        });
        break;
      }
      case 'tool_use':
        blocks.push({
          type: 'toolCall',
          id: typeof block.id === 'string' ? block.id : '',
          name: typeof block.name === 'string' ? block.name : 'unknown',
          arguments: isPlainObject(block.input) ? block.input : {},
        });
        break;
      default:
        break; // unknown block type: ignore (whitelist)
    }
  }
  return blocks;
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

async function listSessionDirs(root: string): Promise<string[]> {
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

function clampOffset(value: number): number {
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function clampLimit(value: number): number {
  return Number.isInteger(value) && value > 0 ? value : 0;
}
