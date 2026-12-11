import { describe, expect, it } from 'vitest';

import {
  blockBool,
  blockNumber,
  blockString,
  countLines,
  formatExitCode,
  formatToolArguments,
  isRedactedThinking,
  outputPlaceholder,
  roleLabel,
  shouldCollapseLongText,
} from './blocks';
import type { MessageBlock } from './types';

function blockOf(partial: Record<string, unknown>): MessageBlock {
  return { type: 'text', ...partial };
}

describe('tolerant field accessors (AC-3.4)', () => {
  it('degrades missing/mistyped fields instead of throwing', () => {
    const block = blockOf({ name: 42, exitCode: 'x', isError: 'yes' });
    expect(blockString(block, 'name')).toBe('');
    expect(blockNumber(block, 'exitCode')).toBeUndefined();
    expect(blockBool(block, 'isError')).toBe(false);
    expect(blockString(block, 'doesNotExist')).toBe('');
  });

  it('reads present fields', () => {
    const block = blockOf({ name: 'Read', exitCode: 2, isError: true });
    expect(blockString(block, 'name')).toBe('Read');
    expect(blockNumber(block, 'exitCode')).toBe(2);
    expect(blockBool(block, 'isError')).toBe(true);
  });
});

describe('isRedactedThinking (FR-3)', () => {
  it('hides when redacted is true or text is empty/missing', () => {
    expect(isRedactedThinking({ redacted: true, text: 'secret' })).toBe(true);
    expect(isRedactedThinking({ redacted: false, text: '' })).toBe(true);
    expect(isRedactedThinking({})).toBe(true);
  });

  it('shows when there is visible thinking text', () => {
    expect(isRedactedThinking({ redacted: false, text: 'thinking…' })).toBe(false);
    expect(isRedactedThinking({ text: 'thinking…' })).toBe(false);
  });
});

describe('formatToolArguments (FR-3 degradation)', () => {
  it('pretty-prints objects', () => {
    expect(formatToolArguments({ file_path: '/a', limit: 3 })).toBe('{\n  "file_path": "/a",\n  "limit": 3\n}');
  });

  it('passes strings through unchanged', () => {
    expect(formatToolArguments('{"already":"json"}')).toBe('{"already":"json"}');
  });

  it('degrades circular structures to String() without crashing', () => {
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    expect(formatToolArguments(circular)).toBe('[object Object]');
  });

  it('handles primitives and undefined', () => {
    expect(formatToolArguments(42)).toBe('42');
    expect(formatToolArguments(undefined)).toBe('undefined');
    expect(formatToolArguments(null)).toBe('null');
  });
});

describe('long text collapse (design §3.4)', () => {
  it('counts lines and collapses past the threshold', () => {
    expect(countLines('a\nb\nc')).toBe(3);
    const long = Array.from({ length: 13 }, (_, i) => `line ${i + 1}`).join('\n');
    expect(shouldCollapseLongText(long)).toBe(true);
    expect(shouldCollapseLongText('short output')).toBe(false);
    expect(shouldCollapseLongText('')).toBe(false);
  });
});

describe('output placeholder and exit code badge', () => {
  it('shows a placeholder for empty output', () => {
    expect(outputPlaceholder('')).toBe('（无输出）');
    expect(outputPlaceholder('done')).toBe('done');
  });

  it('formats exit codes', () => {
    expect(formatExitCode(0, false)).toBe('退出码 0');
    expect(formatExitCode(1, true)).toBe('退出码 1');
    expect(formatExitCode(undefined, true)).toBe('退出码未知');
    expect(formatExitCode(undefined, false)).toBe('已完成');
  });
});

describe('roleLabel (AC-3.2)', () => {
  it('maps the three roles and falls back for unknown roles', () => {
    expect(roleLabel('user')).toBe('用户');
    expect(roleLabel('assistant')).toBe('助手');
    expect(roleLabel('toolResult')).toBe('工具结果');
    expect(roleLabel('system')).toBe('未知来源');
  });
});
