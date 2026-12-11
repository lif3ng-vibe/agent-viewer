import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { PiAdapter } from '../../src/adapters/pi.js';
import { FIXTURES_HOME } from '../helpers.js';

const adapter = new PiAdapter();
const ctx = { home: FIXTURES_HOME, countEstimateThreshold: 50 * 1024 * 1024, warn: () => {} };

const DEMO_DIR = path.join(FIXTURES_HOME, '.pi/agent/sessions/--workspace-demo--');

async function getDetail(file: string, opts: { offset?: number; limit?: number } = {}) {
  return adapter.getSessionDetail(file, { offset: 0, limit: 50, home: FIXTURES_HOME, ...opts });
}

describe('PiAdapter.listSessions (AC-B5)', () => {
  it('lists all five PI fixture sessions', async () => {
    const sessions = await adapter.listSessions(ctx);
    expect(sessions).toHaveLength(5);
    expect(sessions.every((s) => s.agentId === 'pi' && s.agentName === 'PI')).toBe(true);
  });

  it('extracts displayName from session_info (F4)', async () => {
    const sessions = await adapter.listSessions(ctx);
    const rich = sessions.find((s) => s.filePath.startsWith(DEMO_DIR) && s.messageCount === 6)!;
    expect(rich.displayName).toBe('Demo listing session');
    expect(rich.summary).toBe('list the files in /workspace/demo');
    expect(rich.messageCount).toBe(6);
    expect(rich.startTime).toBe('2026-12-11T10:00:00.500Z');
  });

  it('takes workingDir from the session header row (exact, not estimated)', async () => {
    const sessions = await adapter.listSessions(ctx);
    const rich = sessions.find((s) => s.filePath.startsWith(DEMO_DIR) && s.messageCount === 6)!;
    expect(rich.workingDir).toBe('/workspace/demo');
    expect(rich.workingDirEstimated).toBeUndefined();
    const headerOnly = sessions.find((s) => s.filePath.includes('cccc'))!;
    expect(headerOnly.workingDir).toBe('/workspace/demo');
    expect(headerOnly.workingDirEstimated).toBeUndefined();
    expect(headerOnly.displayName).toBe('Header-only PI session');
  });

  it('decodes --workspace-- to /workspace when no cwd exists anywhere (estimated)', async () => {
    const sessions = await adapter.listSessions(ctx);
    const noCwd = sessions.find((s) => s.dirName === '--workspace--')!;
    expect(noCwd.workingDir).toBe('/workspace');
    expect(noCwd.workingDirEstimated).toBe(true);
    expect(noCwd.messageCount).toBe(1);
  });

  it('keeps empty and header-only sessions (F8) and skips half lines (F7)', async () => {
    const sessions = await adapter.listSessions(ctx);
    const empty = sessions.find((s) => s.filePath.includes('bbbb'))!;
    expect(empty.messageCount).toBe(0);
    expect(empty.summary).toBe('');
    expect(empty.workingDir).toBe('/workspace/demo'); // dir decode fallback
    expect(empty.workingDirEstimated).toBe(true);
    const half = sessions.find((s) => s.filePath.includes('dddd'))!;
    expect(half.messageCount).toBe(1);
    expect(half.summary).toBe('half-written session should still parse');
  });
});

describe('PiAdapter.getSessionDetail (F1/F3/F5/F12, linear tree)', () => {
  it('filters row types and roles per the r2 table', async () => {
    const detail = await getDetail(path.join(DEMO_DIR, '2026-12-11T10-00-00-000Z_aaaae45f-1111-4111-8111-111111111111.jsonl'));
    expect(detail.totalMessages).toBe(6);
    expect(detail.messages.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'toolResult',
      'user',
      'user',
      'assistant',
    ]);
    // system role (m1), context_edit (F1), compaction, branch_summary,
    // custom_message, label, usage and unknown types are all absent.
    const texts = detail.messages.flatMap((m) => m.blocks.map((b) => ('text' in b ? b.text : '')));
    expect(texts.join('\n')).not.toContain('You are a coding agent');
    expect(detail.workingDir).toBe('/workspace/demo');
  });

  it('maps PI thinking blocks from the `thinking` field (F5)', async () => {
    const detail = await getDetail(path.join(DEMO_DIR, '2026-12-11T10-00-00-000Z_aaaae45f-1111-4111-8111-111111111111.jsonl'));
    const blocks = detail.messages[1]!.blocks;
    expect(blocks[0]).toMatchObject({
      type: 'thinking',
      text: 'the user wants a directory listing',
    });
  });

  it('maps toolCall blocks and renders image blocks as [image]', async () => {
    const detail = await getDetail(path.join(DEMO_DIR, '2026-12-11T10-00-00-000Z_aaaae45f-1111-4111-8111-111111111111.jsonl'));
    const blocks = detail.messages[1]!.blocks;
    expect(blocks[1]).toMatchObject({
      type: 'toolCall',
      id: 'call_pi_1',
      name: 'read',
      arguments: { path: '/workspace/demo' },
    });
    expect(blocks[2]).toEqual({ type: 'text', text: '[image]' });
  });

  it('concatenates toolResult (TextContent|ImageContent)[] content (F12)', async () => {
    const detail = await getDetail(path.join(DEMO_DIR, '2026-12-11T10-00-00-000Z_aaaae45f-1111-4111-8111-111111111111.jsonl'));
    const block = detail.messages[2]!.blocks[0]!;
    expect(block).toMatchObject({
      type: 'toolResult',
      toolCallId: 'call_pi_1',
      toolName: 'read',
      content: '- a.txt\n- b.txt\n[image]',
      isError: false,
    });
  });

  it('maps bashExecution rows to a user message with a bashExecution block (F3)', async () => {
    const detail = await getDetail(path.join(DEMO_DIR, '2026-12-11T10-00-00-000Z_aaaae45f-1111-4111-8111-111111111111.jsonl'));
    const ok = detail.messages[3]!.blocks[0]!;
    expect(ok).toEqual({
      type: 'bashExecution',
      command: 'ls -la',
      output: 'total 0\n- a.txt',
      exitCode: 0,
      isError: false, // exitCode !== undefined && exitCode !== 0
    });
    const failed = detail.messages[4]!.blocks[0]!;
    expect(failed).toEqual({
      type: 'bashExecution',
      command: 'grep missing a.txt',
      output: '',
      exitCode: 1,
      isError: true,
    });
  });

  it('paginates the linear row order', async () => {
    const detail = await getDetail(
      path.join(DEMO_DIR, '2026-12-11T10-00-00-000Z_aaaae45f-1111-4111-8111-111111111111.jsonl'),
      { offset: 4, limit: 3 },
    );
    expect(detail.totalMessages).toBe(6);
    expect(detail.messages).toHaveLength(2);
    expect(detail.messages[0]!.blocks[0]).toMatchObject({ type: 'bashExecution', command: 'grep missing a.txt' });
    expect(detail.hasMore).toBe(false);
    expect(detail.nextOffset).toBe(6);
  });
});
