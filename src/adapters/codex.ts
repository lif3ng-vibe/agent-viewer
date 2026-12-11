import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import type { AgentInfo, MessageBlock, SessionDetail, SessionMessage, SessionSummary } from '../models.js';
import { encodeSessionId } from '../sessionId.js';
import { iterateJsonl } from '../jsonl.js';
import { SessionParseError } from '../errors.js';
import { errorMessage, isoOrNull } from './shared.js';
import type { AgentAdapter, ScanContext, SessionDetailRequest } from './types.js';
import {
  concatTextBlocks,
  scanSessionFile,
  type ClassifiedRow,
  type RowClassifier,
} from './shared.js';

const AGENT_ID = 'codex';
const AGENT_NAME = 'Codex CLI';

/**
 * EXPERIMENTAL (docs/design.md §6.2 r2): the Codex CLI rollout format has not
 * been verified against a real local sample in this environment. The parser
 * follows the publicly documented rollout structure:
 *
 *   $CODEX_HOME/sessions or ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl
 *
 * Known row shapes: `session_meta` (payload.cwd / payload.id),
 * `response_item` (payload.type = message | function_call | function_call_output),
 * `event_msg` / `turn_context` (ignored). Any uninterpretable row is tolerated
 * per line, but a session with zero display rows AND at least one
 * uninterpretable row is treated as a parse failure: it is skipped from the
 * list and reported on stderr, never breaking other agents or sessions.
 */
export class CodexAdapter implements AgentAdapter {
  readonly id = AGENT_ID;
  readonly name = AGENT_NAME;
  readonly experimental = true;

  getSessionRoot(home: string): string {
    const codexHome = process.env.CODEX_HOME;
    if (codexHome && codexHome.length > 0) return path.join(codexHome, 'sessions');
    return path.join(home, '.codex', 'sessions');
  }

  async detect(ctx: ScanContext): Promise<AgentInfo | null> {
    const root = this.getSessionRoot(ctx.home);
    if (!(await isDir(root))) return null;
    const files = await listSessionFiles(root);
    if (files.length === 0) return null;
    return { id: this.id, name: this.name, sessionRootPath: root, detected: true, sessionCount: files.length };
  }

  async listSessions(ctx: ScanContext): Promise<SessionSummary[]> {
    const root = this.getSessionRoot(ctx.home);
    if (!(await isDir(root))) return [];
    const summaries: SessionSummary[] = [];
    for (const relPath of await listSessionFiles(root)) {
      const filePath = path.join(root, relPath);
      // dirName = the date directory portion, e.g. `2026/12/11`.
      const dirName = path.dirname(relPath).split(path.sep).join('/');
      const fileName = path.basename(relPath);
      try {
        const summary = await this.buildSummary(ctx, dirName, fileName, filePath);
        if (summary === null) continue; // parse failure: skipped with warning
        summaries.push(summary);
      } catch (err) {
        ctx.warn({
          agentId: this.id,
          filePath,
          message: `skipped session (${errorMessage(err)})`,
        });
      }
    }
    return summaries;
  }

  private async buildSummary(
    ctx: ScanContext,
    dirName: string,
    fileName: string,
    filePath: string,
  ): Promise<SessionSummary | null> {
    const fileStat = await stat(filePath);
    const scan = await scanSessionFile(filePath, fileStat.size, ctx.countEstimateThreshold, codexRowClassifier);
    if (scan.messageCount === 0 && scan.uninterpretableLines > 0) {
      // Experimental failure rule (implement design §3.8): a file without a
      // single interpretable message row is not a Codex session we can render.
      ctx.warn({
        agentId: this.id,
        filePath,
        message: `skipped unparseable session (${scan.uninterpretableLines} uninterpretable rows, 0 messages)`,
      });
      return null;
    }
    const workingDirEstimated = scan.cwd === null;
    const workingDir = workingDirEstimated ? decodeDateDir(dirName) : (scan.cwd as string);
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

  async getSessionDetail(filePath: string, req: SessionDetailRequest): Promise<SessionDetail> {
    const fileStat = await stat(filePath);
    const messages: SessionMessage[] = [];
    const callNames = new Map<string, string>();
    let workingDir: string | null = null;
    let startTime: string | null = null;
    let uninterpretableLines = 0;

    for await (const row of iterateJsonl(filePath)) {
      const json = row.json;
      if (json === null || typeof json !== 'object') {
        uninterpretableLines += 1;
        continue;
      }
      const o = json as Record<string, any>;
      if (o.type === 'session_meta') {
        const payload = (o.payload ?? {}) as Record<string, any>;
        const cwd = isoOrNull(payload.cwd);
        if (cwd && workingDir === null) workingDir = cwd;
        const ts = isoOrNull(o.timestamp);
        if (ts && startTime === null) startTime = ts;
        continue;
      }
      if (o.type !== 'response_item') continue;
      const payload = o.payload as Record<string, any> | undefined;
      if (!payload || typeof payload !== 'object') {
        uninterpretableLines += 1;
        continue;
      }
      if (payload.type === 'function_call' && typeof payload.call_id === 'string') {
        callNames.set(payload.call_id, typeof payload.name === 'string' ? payload.name : 'unknown');
      }
      const ts = isoOrNull(o.timestamp) ?? '';
      const msg = mapResponseItem(payload, ts, `l${row.line}`, callNames);
      if (msg) messages.push(msg);
    }

    if (messages.length === 0 && uninterpretableLines > 0) {
      throw new SessionParseError(
        `codex session cannot be parsed (${uninterpretableLines} uninterpretable rows, 0 messages)`,
      );
    }

    const totalMessages = messages.length;
    const offset = clampOffset(req.offset);
    const limit = clampLimit(req.limit);
    const page = messages.slice(offset, offset + limit);
    return {
      id: '',
      agentId: this.id,
      workingDir: workingDir ?? '',
      startTime: startTime ?? fileStat.mtime.toISOString(),
      totalMessages,
      messages: page,
      hasMore: offset + page.length < totalMessages,
      nextOffset: offset + page.length < totalMessages ? offset + page.length : totalMessages,
    };
  }
}

/** Row classifier for the scan phase (also flags uninterpretable rows). */
export const codexRowClassifier: RowClassifier = (json): ClassifiedRow | undefined => {
  const type = json.type;
  if (type === 'session_meta') {
    const payload = (json.payload ?? {}) as Record<string, any>;
    return {
      cwd: isoOrNull(payload.cwd),
      metaTimestamp: isoOrNull(json.timestamp),
    };
  }
  if (type === 'response_item') {
    const payload = json.payload as Record<string, any> | undefined;
    if (!payload || typeof payload !== 'object') return { uninterpretable: true };
    if (payload.type === 'message') {
      const role = payload.role;
      if (role !== 'user' && role !== 'assistant') return undefined; // system/unknown roles ignored
      const summaryText =
        role === 'user' ? (codexUserText(payload.content) ?? undefined) : undefined;
      return {
        display: true,
        ...(summaryText !== undefined ? { summaryText } : {}),
        timestamp: isoOrNull(json.timestamp),
      };
    }
    if (payload.type === 'function_call' || payload.type === 'function_call_output') {
      return { display: true, timestamp: isoOrNull(json.timestamp) };
    }
    return undefined; // reasoning / other payload types: whitelist ignore
  }
  if (type === 'event_msg' || type === 'turn_context') return undefined;
  // Missing or unknown top-level type: not a recognizable rollout row.
  return { uninterpretable: true };
};

function codexUserText(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return undefined;
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    const type = (block as Record<string, any>).type;
    const text = (block as Record<string, any>).text;
    if ((type === 'input_text' || type === 'text') && typeof text === 'string') {
      parts.push(text);
    }
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
}

function mapResponseItem(
  payload: Record<string, any>,
  timestamp: string,
  fallbackId: string,
  callNames: Map<string, string>,
): SessionMessage | null {
  const payloadType = payload.type;
  if (payloadType === 'message') {
    const role = payload.role;
    if (role === 'assistant') {
      const blocks = mapAssistantContent(payload.content);
      if (blocks.length === 0) return null;
      return { id: fallbackId, role: 'assistant', timestamp, blocks };
    }
    if (role === 'user') {
      const text = codexUserText(payload.content) ?? '';
      return { id: fallbackId, role: 'user', timestamp, blocks: [{ type: 'text', text }] };
    }
    return null; // system / unknown roles
  }
  if (payloadType === 'function_call') {
    return {
      id: typeof payload.call_id === 'string' ? payload.call_id : fallbackId,
      role: 'assistant',
      timestamp,
      blocks: [
        {
          type: 'toolCall',
          id: typeof payload.call_id === 'string' ? payload.call_id : '',
          name: typeof payload.name === 'string' ? payload.name : 'unknown',
          arguments: parseArguments(payload.arguments),
        },
      ],
    };
  }
  if (payloadType === 'function_call_output') {
    const toolCallId = typeof payload.call_id === 'string' ? payload.call_id : '';
    return {
      id: fallbackId,
      role: 'toolResult',
      timestamp,
      blocks: [
        {
          type: 'toolResult',
          toolCallId,
          toolName: callNames.get(toolCallId) ?? 'unknown',
          content: outputToText(payload.output),
          isError: false,
        },
      ],
    };
  }
  return null;
}

/** Codex `function_call.arguments` is a JSON-encoded string. */
function parseArguments(raw: unknown): Record<string, any> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, any>;
  if (typeof raw === 'string' && raw.length > 0) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      return { value: parsed };
    } catch {
      return { raw };
    }
  }
  return {};
}

function outputToText(output: unknown): string {
  if (typeof output === 'string') return output;
  if (output && typeof output === 'object') {
    const o = output as Record<string, any>;
    if (typeof o.output === 'string') return o.output;
    if (typeof o.content === 'string') return o.content;
    return JSON.stringify(output);
  }
  return output === undefined || output === null ? '' : String(output);
}

function mapAssistantContent(content: unknown): MessageBlock[] {
  const blocks: MessageBlock[] = [];
  const text = concatTextBlocks(content) ?? codexOutputText(content);
  if (text && text.length > 0) blocks.push({ type: 'text', text });
  return blocks;
}

function codexOutputText(content: unknown): string | undefined {
  if (!Array.isArray(content)) return undefined;
  const parts: string[] = [];
  for (const block of content) {
    if (block && typeof block === 'object' && (block as Record<string, any>).type === 'output_text') {
      const text = (block as Record<string, any>).text;
      if (typeof text === 'string') parts.push(text);
    }
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
}

/**
 * Fallback working dir when no `session_meta.cwd` exists: the date directory
 * is the best available hint (marked as estimated).
 */
function decodeDateDir(dirName: string): string {
  return `/<date:${dirName}>`;
}

async function isDir(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Recursive enumeration of `rollout-*.jsonl` files, depth ≤ 4 (YYYY/MM/DD).
 * Only basenames are collected relative to the root; every path segment is a
 * plain directory name, so the path guard accepts the reference.
 */
async function listSessionFiles(root: string, depth = 4): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.isFile() && entry.name.endsWith('.jsonl')) {
      out.push(entry.name);
    } else if (entry.isDirectory() && depth > 0) {
      for (const inner of await listSessionFiles(path.join(root, entry.name), depth - 1)) {
        out.push(path.join(entry.name, inner));
      }
    }
  }
  return out;
}

function clampOffset(value: number): number {
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function clampLimit(value: number): number {
  return Number.isInteger(value) && value > 0 ? value : 0;
}
