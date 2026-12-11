import path from 'node:path';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { describe, expect, it, afterEach } from 'vitest';

import { CodexAdapter } from '../../src/adapters/codex.js';
import { SessionParseError } from '../../src/errors.js';
import { FIXTURES_HOME } from '../helpers.js';

const adapter = new CodexAdapter();
const sessionsRoot = path.join(FIXTURES_HOME, '.codex', 'sessions');

function makeCtx(warn: (w: { agentId: string; filePath?: string; message: string }) => void = () => {}) {
  return { home: FIXTURES_HOME, countEstimateThreshold: 50 * 1024 * 1024, warn };
}

const envBackup: Record<string, string | undefined> = {};

afterEach(() => {
  for (const [key, value] of Object.entries(envBackup)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    delete envBackup[key];
  }
});

describe('CodexAdapter (experimental, AC-B6)', () => {
  it('parses a well-formed rollout file', async () => {
    const sessions = await adapter.listSessions(makeCtx());
    const rich = sessions.find((s) => s.filePath.endsWith('rollout-2026-12-11T10-00-00-aaaa.jsonl'))!;
    expect(rich).toBeDefined();
    expect(rich.dirName).toBe('2026/12/11');
    expect(rich.messageCount).toBe(4);
    expect(rich.messageCountEstimated).toBe(false);
    expect(rich.summary).toBe('run the tests');
    expect(rich.workingDir).toBe('/workspace/demo');
    expect(rich.workingDirEstimated).toBeUndefined();
    expect(rich.startTime).toBe('2026-12-11T10:00:00.000Z'); // session_meta timestamp
    expect(rich.lastModified).toBeTruthy();
  });

  it('skips an unparseable session with a warning and keeps the others', async () => {
    const warnings: Array<{ agentId: string; filePath?: string; message: string }> = [];
    const sessions = await adapter.listSessions(makeCtx((w) => warnings.push(w)));
    // 3 fixture files, 1 is corrupt -> 2 kept.
    expect(sessions).toHaveLength(2);
    expect(sessions.some((s) => s.filePath.endsWith('rollout-corrupt.jsonl'))).toBe(false);
    expect(sessions.some((s) => s.filePath.endsWith('rollout-empty.jsonl'))).toBe(true);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.agentId).toBe('codex');
    expect(warnings[0]!.filePath).toContain('rollout-corrupt.jsonl');
    expect(warnings[0]!.message).toContain('skipped');
  });

  it('keeps a real empty session (0 rows, all interpretable) without a warning', async () => {
    const warnings: Array<{ filePath?: string; message: string }> = [];
    const sessions = await adapter.listSessions(makeCtx((w) => warnings.push(w)));
    const empty = sessions.find((s) => s.filePath.endsWith('rollout-empty.jsonl'))!;
    expect(empty.messageCount).toBe(0);
    expect(empty.summary).toBe('');
    // The only warning is for the corrupt fixture, never for the empty one.
    expect(warnings.every((w) => w.filePath?.includes('rollout-corrupt.jsonl'))).toBe(true);
  });

  it('maps messages, function calls and outputs in detail', async () => {
    const detail = await adapter.getSessionDetail(
      path.join(sessionsRoot, '2026/12/11', 'rollout-2026-12-11T10-00-00-aaaa.jsonl'),
      { offset: 0, limit: 50, home: FIXTURES_HOME },
    );
    expect(detail.totalMessages).toBe(4);
    expect(detail.agentId).toBe('codex');
    expect(detail.workingDir).toBe('/workspace/demo');
    expect(detail.messages[0]!.role).toBe('user');
    expect(detail.messages[0]!.blocks[0]).toEqual({ type: 'text', text: 'run the tests' });
    expect(detail.messages[1]!.role).toBe('assistant');
    expect(detail.messages[1]!.blocks[0]).toEqual({ type: 'text', text: 'Running tests now.' });
    expect(detail.messages[2]!.blocks[0]).toMatchObject({
      type: 'toolCall',
      id: 'fc1',
      name: 'shell',
      arguments: { command: 'npm test' }, // arguments is a JSON string in codex
    });
    expect(detail.messages[3]!.blocks[0]).toMatchObject({
      type: 'toolResult',
      toolCallId: 'fc1',
      toolName: 'shell',
      content: 'all tests passed',
    });
  });

  it('rejects a detail request for an unparseable session', async () => {
    await expect(
      adapter.getSessionDetail(path.join(sessionsRoot, '2026/12/11', 'rollout-corrupt.jsonl'), {
        offset: 0,
        limit: 50,
        home: FIXTURES_HOME,
      }),
    ).rejects.toBeInstanceOf(SessionParseError);
  });

  it('relocates the session root via CODEX_HOME', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'agent-viewer-codex-'));
    const sessionsDir = path.join(dir, 'sessions');
    await mkdir(path.join(sessionsDir, '2026', '01', '02'), { recursive: true });
    await writeFile(
      path.join(sessionsDir, '2026', '01', '02', 'rollout-moved.jsonl'),
      `${JSON.stringify({ type: 'session_meta', payload: { id: 'x', cwd: '/moved' }, timestamp: '2026-01-02T00:00:00.000Z' })}\n${JSON.stringify({
        type: 'response_item',
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'moved session' }] },
        timestamp: '2026-01-02T00:00:01.000Z',
      })}\n`,
    );
    envBackup.CODEX_HOME = process.env.CODEX_HOME;
    process.env.CODEX_HOME = dir;
    expect(adapter.getSessionRoot('/whatever-home')).toBe(sessionsDir);
    const sessions = await adapter.listSessions(makeCtx());
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.dirName).toBe('2026/01/02');
    expect(sessions[0]!.workingDir).toBe('/moved');
  });

  it('is marked experimental', () => {
    expect(adapter.experimental).toBe(true);
  });
});
