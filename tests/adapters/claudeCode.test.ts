import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { ClaudeCodeAdapter } from '../../src/adapters/claudeCode.js';
import { FIXTURES_HOME } from '../helpers.js';

const adapter = new ClaudeCodeAdapter();
const ctx = { home: FIXTURES_HOME, countEstimateThreshold: 50 * 1024 * 1024, warn: () => {} };

const FILES = {
  rich: '11111111-1111-4111-8111-111111111111.jsonl',
  headerOnly: '22222222-2222-4222-8222-222222222222.jsonl',
  empty: '33333333-3333-4333-8333-333333333333.jsonl',
  halfLine: '44444444-4444-4444-8444-444444444444.jsonl',
  noCwd: '55555555-5555-4555-8555-555555555555.jsonl',
  big: '66666666-6666-4666-8666-666666666666.jsonl',
};

async function getDetail(name: keyof typeof FILES) {
  return adapter.getSessionDetail(path.join(FIXTURES_HOME, '.claude/projects/-workspace-a', FILES[name]), {
    offset: 0,
    limit: 50,
    home: FIXTURES_HOME,
  });
}

describe('ClaudeCodeAdapter.listSessions (AC-B4)', () => {
  it('lists all fixture sessions of the -workspace-a project', async () => {
    const sessions = await adapter.listSessions(ctx);
    expect(sessions).toHaveLength(7); // 6 in -workspace-a + 1 XSS fixture in -workspace-xss
    expect(sessions.every((s) => s.agentId === 'claude-code' && s.agentName === 'Claude Code')).toBe(true);
  });

  it('detect() reports the agent with its root path', async () => {
    const info = await adapter.detect(ctx);
    expect(info).not.toBeNull();
    expect(info?.id).toBe('claude-code');
    expect(info?.name).toBe('Claude Code');
    expect(info?.sessionRootPath).toBe(path.join(FIXTURES_HOME, '.claude', 'projects'));
    expect(info?.sessionCount).toBe(7); // 6 in -workspace-a + 1 XSS fixture
  });

  it('whitelist filter: metadata rows and unknown types are not counted', async () => {
    const sessions = await adapter.listSessions(ctx);
    const rich = sessions.find((s) => s.filePath.endsWith(FILES.rich))!;
    // 17 rows: queue-operation, attachment, 2 meta/sidechain users, 2 api rows,
    // last-prompt, tools-used, unknown type and one assistant sidechain row are
    // all ignored; 8 user/assistant display rows are counted.
    expect(rich.messageCount).toBe(8);
    expect(rich.messageCountEstimated).toBe(false);
  });

  it('isMeta/isSidechain rows are ignored for user AND assistant rows (D13)', async () => {
    const detail = await getDetail('rich');
    const ids = detail.messages.map((m) => m.id);
    expect(ids).not.toContain('msg_S'); // sidechain assistant row
    const texts = detail.messages.flatMap((m) => m.blocks.map((b) => ('text' in b ? b.text : '')));
    expect(texts.join('\n')).not.toContain('meta context injection');
    expect(texts.join('\n')).not.toContain('sidechain');
  });

  it('workingDir comes from the first display row cwd, even when cwd changes later', async () => {
    const sessions = await adapter.listSessions(ctx);
    const rich = sessions.find((s) => s.filePath.endsWith(FILES.rich))!;
    expect(rich.workingDir).toBe('/workspace/a'); // later rows carry /workspace/b
    expect(rich.workingDirEstimated).toBeUndefined();
  });

  it('falls back to the decoded directory name when no row carries cwd (D7)', async () => {
    const sessions = await adapter.listSessions(ctx);
    const noCwd = sessions.find((s) => s.filePath.endsWith(FILES.noCwd))!;
    expect(noCwd.workingDir).toBe('/workspace/a');
    expect(noCwd.workingDirEstimated).toBe(true);
  });
});

describe('ClaudeCodeAdapter.getSessionDetail (F11 merge, tool_result mapping)', () => {
  it('merges assistant rows by message.id while user rows stay independent', async () => {
    const detail = await getDetail('rich');
    // 8 display rows -> 6 messages? No: 8 rows = user, msg_A x3, toolResult,
    // msg_B x2, toolResult -> merged to 5 messages.
    expect(detail.totalMessages).toBe(5);
    expect(detail.messages.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'toolResult',
      'assistant',
      'toolResult',
    ]);
  });

  it('keeps the first-row position and merges non-adjacent rows of one assistant message', async () => {
    const detail = await getDetail('rich');
    const msgA = detail.messages[1]!;
    expect(msgA.id).toBe('msg_A');
    expect(msgA.blocks.map((b) => b.type)).toEqual(['thinking', 'text', 'toolCall']);
    // msg_B rows are non-adjacent (a tool_result row sits between them) and
    // must still merge into a single message (observed in a real transcript).
    const msgB = detail.messages[3]!;
    expect(msgB.id).toBe('msg_B');
    expect(msgB.blocks.map((b) => b.type)).toEqual(['toolCall', 'text']);
    expect(msgB.blocks[0]).toMatchObject({ type: 'toolCall', id: 'call_2', name: 'Bash', arguments: { command: 'npm test' } });
    expect(msgB.blocks[1]).toMatchObject({ type: 'text', text: 'All tests pass now.' });
  });

  it('maps the thinking payload from the `thinking` field', async () => {
    const detail = await getDetail('rich');
    const thinking = detail.messages[1]!.blocks[0]!;
    expect(thinking).toMatchObject({ type: 'thinking', text: 'let me look at the failing test first' });
  });

  it('maps user tool_result rows to role toolResult with the tool name backfilled', async () => {
    const detail = await getDetail('rich');
    const tr1 = detail.messages[2]!;
    expect(tr1.role).toBe('toolResult');
    expect(tr1.blocks[0]).toMatchObject({
      type: 'toolResult',
      toolCallId: 'call_1',
      toolName: 'Read', // backfilled from the assistant tool_use row
      content: '1 export function add(a, b) {\n2   return a + b;\n3 }',
      isError: false,
    });
    // String-vs-array tool_result content are both flattened.
    const tr2 = detail.messages[4]!;
    expect(tr2.blocks[0]).toMatchObject({ toolCallId: 'call_2', toolName: 'Bash', content: 'all 3 tests passed' });
  });

  it('preserves file row order and row timestamps', async () => {
    const detail = await getDetail('rich');
    expect(detail.startTime).toBe('2026-12-11T09:00:01.000Z');
    expect(detail.workingDir).toBe('/workspace/a');
    expect(detail.messages[0]!.timestamp).toBe('2026-12-11T09:00:01.000Z');
    expect(detail.messages[1]!.timestamp).toBe('2026-12-11T09:00:02.000Z');
  });

  it('paginates with hasMore / nextOffset', async () => {
    const detail = await adapter.getSessionDetail(
      path.join(FIXTURES_HOME, '.claude/projects/-workspace-a', FILES.rich),
      { offset: 2, limit: 2, home: FIXTURES_HOME },
    );
    expect(detail.totalMessages).toBe(5);
    expect(detail.messages).toHaveLength(2);
    // Message order: user, msg_A, toolResult, msg_B, toolResult -> offset 2
    // starts at the toolResult row (line 9).
    expect(detail.messages[0]!.id).toBe('l9');
    expect(detail.messages[0]!.role).toBe('toolResult');
    expect(detail.messages[1]!.id).toBe('msg_B');
    expect(detail.hasMore).toBe(true);
    expect(detail.nextOffset).toBe(4);
  });

  it('returns an empty page for empty/header-only sessions', async () => {
    for (const name of ['empty', 'headerOnly'] as const) {
      const detail = await getDetail(name);
      expect(detail.totalMessages).toBe(0);
      expect(detail.messages).toEqual([]);
      expect(detail.hasMore).toBe(false);
      expect(detail.nextOffset).toBe(0);
    }
  });

  it('tolerates a half-written tail line (F7)', async () => {
    const detail = await getDetail('halfLine');
    expect(detail.totalMessages).toBe(2);
    expect(detail.messages[0]!.role).toBe('user');
  });
});
