/**
 * Frontend mirror of the backend contract (src/models.ts) plus tiny runtime
 * validators. Anything that does not validate throws ParseError, so a
 * contract-breaking response surfaces as 解析失败 instead of a blank screen
 * (FR-4 / design D9).
 *
 * Optional fields (`displayName`, `*Estimated`, `redacted`, `exitCode`, …) are
 * only checked "well-typed when present"; unknown extra fields are ignored so
 * that additive backend changes do not break the UI.
 */
import { ParseError } from './errors';

export interface AgentInfo {
  id: string;
  name: string;
  sessionRootPath: string;
  detected: boolean;
  sessionCount?: number;
}

export interface SessionSummary {
  id: string;
  agentId: string;
  agentName: string;
  dirName: string;
  workingDir: string;
  workingDirEstimated?: boolean;
  filePath: string;
  fileSize: number;
  startTime: string;
  lastModified: string;
  messageCount: number;
  messageCountEstimated: boolean;
  displayName?: string;
  summary: string;
}

/**
 * One content block. Five kinds are known (text / thinking / toolCall /
 * toolResult / bashExecution); anything else renders as a placeholder. Fields
 * are read through the tolerant helpers in lib/blocks.ts so that unexpected
 * shapes degrade instead of crashing (AC-3.4).
 */
export interface MessageBlock {
  type: string;
  [key: string]: unknown;
}

export type MessageRole = 'user' | 'assistant' | 'toolResult';

export interface SessionMessage {
  id: string;
  role: MessageRole;
  /** ISO timestamp; empty string when the row carries none (never rendered). */
  timestamp: string;
  blocks: MessageBlock[];
}

export interface SessionDetail {
  id: string;
  agentId: string;
  workingDir: string;
  startTime: string;
  totalMessages: number;
  messages: SessionMessage[];
  hasMore: boolean;
  nextOffset: number;
}

export interface HealthInfo {
  status: string;
  version?: string;
  pid?: number;
}

// ---------------------------------------------------------------------------
// runtime validation helpers
// ---------------------------------------------------------------------------

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function requireFields(value: unknown, fields: string[]): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new ParseError(`期望对象，实际为 ${Array.isArray(value) ? '数组' : typeof value}`);
  }
  const missing = fields.filter((f) => value[f] === undefined);
  if (missing.length > 0) {
    throw new ParseError(`响应缺少字段: ${missing.join(', ')}`);
  }
  return value;
}

export function validateAgents(value: unknown): AgentInfo[] {
  if (!Array.isArray(value)) throw new ParseError('期望 /api/agents 返回数组');
  return value.map((item, i) => {
    const rec = requireFields(item, ['id', 'name', 'sessionRootPath', 'detected']);
    if (typeof rec.detected !== 'boolean') throw new ParseError(`agents[${i}].detected 应为布尔值`);
    const agent: AgentInfo = {
      id: asString(rec.id) ?? '',
      name: asString(rec.name) ?? '',
      sessionRootPath: asString(rec.sessionRootPath) ?? '',
      detected: rec.detected,
    };
    if (agent.id === '' || agent.name === '') throw new ParseError(`agents[${i}] 缺少 id/name 文本`);
    const sessionCount = asNumber(rec.sessionCount);
    if (rec.sessionCount !== undefined && sessionCount === undefined) {
      throw new ParseError(`agents[${i}].sessionCount 应为数字`);
    }
    if (sessionCount !== undefined) agent.sessionCount = sessionCount;
    return agent;
  });
}

export function validateSessionSummaries(value: unknown): SessionSummary[] {
  if (!Array.isArray(value)) throw new ParseError('期望 /api/sessions 返回数组');
  return value.map((item, i) => {
    const rec = requireFields(item, [
      'id',
      'agentId',
      'agentName',
      'dirName',
      'workingDir',
      'filePath',
      'fileSize',
      'startTime',
      'lastModified',
      'messageCount',
      'messageCountEstimated',
      'summary',
    ]);
    if (typeof rec.messageCountEstimated !== 'boolean') {
      throw new ParseError(`sessions[${i}].messageCountEstimated 应为布尔值`);
    }
    const messageCount = asNumber(rec.messageCount);
    const fileSize = asNumber(rec.fileSize);
    if (messageCount === undefined || fileSize === undefined) {
      throw new ParseError(`sessions[${i}] 的数字字段异常`);
    }
    const summary: SessionSummary = {
      id: asString(rec.id) ?? '',
      agentId: asString(rec.agentId) ?? '',
      agentName: asString(rec.agentName) ?? '',
      dirName: asString(rec.dirName) ?? '',
      workingDir: asString(rec.workingDir) ?? '',
      filePath: asString(rec.filePath) ?? '',
      fileSize,
      startTime: asString(rec.startTime) ?? '',
      lastModified: asString(rec.lastModified) ?? '',
      messageCount,
      messageCountEstimated: rec.messageCountEstimated,
      summary: asString(rec.summary) ?? '',
    };
    const estimated = asOptionalBoolean(rec.workingDirEstimated);
    if (estimated !== undefined) summary.workingDirEstimated = estimated;
    const displayName = asString(rec.displayName);
    if (displayName !== undefined) summary.displayName = displayName;
    return summary;
  });
}

const KNOWN_ROLES = ['user', 'assistant', 'toolResult'];

function validateBlocks(value: unknown, label: string): MessageBlock[] {
  if (!Array.isArray(value)) throw new ParseError(`${label}.blocks 应为数组`);
  return value.map((block): MessageBlock => {
    if (!isRecord(block) || typeof block.type !== 'string') {
      throw new ParseError(`${label} 中存在没有 type 的内容块`);
    }
    // Known kinds are checked shallowly; anything unknown is passed through
    // and rendered as a placeholder (never crashes).
    if (block.type === 'text' && asString(block.text) === undefined) {
      throw new ParseError(`${label} 的 text 块缺少文本`);
    }
    return block as MessageBlock;
  });
}

export function validateSessionDetail(value: unknown): SessionDetail {
  const rec = requireFields(value, [
    'id',
    'agentId',
    'workingDir',
    'startTime',
    'totalMessages',
    'messages',
    'hasMore',
    'nextOffset',
  ]);
  const totalMessages = asNumber(rec.totalMessages);
  const nextOffset = asNumber(rec.nextOffset);
  if (totalMessages === undefined || nextOffset === undefined) {
    throw new ParseError('详情的 totalMessages/nextOffset 应为数字');
  }
  if (typeof rec.hasMore !== 'boolean') throw new ParseError('详情的 hasMore 应为布尔值');
  if (!Array.isArray(rec.messages)) throw new ParseError('详情的 messages 应为数组');

  const messages = rec.messages.map((item, i) => {
    const m = requireFields(item, ['id', 'role', 'timestamp', 'blocks']);
    const role = asString(m.role);
    if (role === undefined) throw new ParseError(`messages[${i}].role 应为字符串`);
    // Unknown roles are tolerated (rendered neutrally); known roles must be exact.
    if (!KNOWN_ROLES.includes(role) && role !== '') {
      // keep as-is; MessageView falls back to a neutral rendering
    }
    return {
      id: asString(m.id) ?? `m${i}`,
      role: role as MessageRole,
      timestamp: asString(m.timestamp) ?? '',
      blocks: validateBlocks(m.blocks, `messages[${i}]`),
    };
  });

  return {
    id: asString(rec.id) ?? '',
    agentId: asString(rec.agentId) ?? '',
    workingDir: asString(rec.workingDir) ?? '',
    startTime: asString(rec.startTime) ?? '',
    totalMessages,
    messages,
    hasMore: rec.hasMore,
    nextOffset,
  };
}

export function validateHealth(value: unknown): HealthInfo {
  const rec = requireFields(value, ['status']);
  const info: HealthInfo = { status: asString(rec.status) ?? '' };
  const version = asString(rec.version);
  if (version !== undefined) info.version = version;
  const pid = asNumber(rec.pid);
  if (pid !== undefined) info.pid = pid;
  return info;
}
