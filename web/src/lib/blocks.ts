/**
 * Pure render decisions for content blocks (requirement FR-3 table).
 * Keeping them free of React makes the edge cases directly testable.
 */
import type { MessageBlock } from './types';
import { placeholderWhenEmpty } from './format';

// ---------------------------------------------------------------------------
// tolerant field accessors — a block with a missing/mistyped field degrades to
// an empty value instead of throwing (AC-3.4)
// ---------------------------------------------------------------------------

export function blockString(block: MessageBlock, key: string): string {
  const value = block[key];
  return typeof value === 'string' ? value : '';
}

export function blockBool(block: MessageBlock, key: string): boolean {
  return block[key] === true;
}

export function blockNumber(block: MessageBlock, key: string): number | undefined {
  const value = block[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Tool results longer than this many lines start collapsed (design §3.4). */
export const LONG_TEXT_COLLAPSE_LINES = 12;

export interface ThinkingLikeBlock {
  redacted?: unknown;
  text?: unknown;
}

/**
 * `redacted: true` or an empty thinking text → show 「思考内容已隐藏」 instead
 * of an empty collapsible (FR-3 / AC-3.3).
 */
export function isRedactedThinking(block: Record<string, unknown>): boolean {
  if (block.redacted === true) return true;
  return typeof block.text !== 'string' || (block.text as string).length === 0;
}

/**
 * Serialize tool-call arguments for display. `JSON.stringify` with 2-space
 * indent; any non-serializable / non-object value degrades to `String()`
 * instead of crashing (FR-3).
 */
export function formatToolArguments(args: unknown): string {
  if (typeof args === 'string') return args;
  try {
    const json = JSON.stringify(args, null, 2);
    return json === undefined ? String(args) : json;
  } catch {
    return String(args);
  }
}

export function countLines(text: string): number {
  if (text.length === 0) return 0;
  return text.split('\n').length;
}

export function shouldCollapseLongText(text: string, threshold = LONG_TEXT_COLLAPSE_LINES): boolean {
  return countLines(text) > threshold;
}

/** Tool/bash output placeholder (never an empty box). */
export function outputPlaceholder(output: string): string {
  return placeholderWhenEmpty(output, '（无输出）');
}

/** bash exit code badge decision: 0 → 正常, otherwise the code itself. */
export function formatExitCode(exitCode: number | undefined, isError: boolean): string {
  if (typeof exitCode === 'number') return `退出码 ${exitCode}`;
  return isError ? '退出码未知' : '已完成';
}

/** Role label shown as the message badge (FR-3 role rendering). */
export function roleLabel(role: string): string {
  switch (role) {
    case 'user':
      return '用户';
    case 'assistant':
      return '助手';
    case 'toolResult':
      return '工具结果';
    default:
      return '未知来源';
  }
}
