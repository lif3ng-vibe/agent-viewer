import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { ClaudeCodeAdapter } from '../../src/adapters/claudeCode.js';
import { FIXTURES_HOME, CLAUDE_BIG } from '../helpers.js';

const noopWarn = () => {};

function ctx(home: string, countEstimateThreshold: number) {
  return { home, countEstimateThreshold, warn: noopWarn };
}

async function findSummary(home: string, rel: string, threshold?: number) {
  const adapter = new ClaudeCodeAdapter();
  const sessions = await adapter.listSessions(ctx(home, threshold ?? 50 * 1024 * 1024));
  const target = path.resolve(home, rel);
  const found = sessions.find((s) => path.resolve(s.filePath) === target);
  if (!found) throw new Error(`session not found: ${rel}`);
  return found;
}

describe('F2 message count strategy', () => {
  it('counts precisely (messageCountEstimated=false) when the file is below the threshold', async () => {
    const summary = await findSummary(FIXTURES_HOME, CLAUDE_BIG);
    expect(summary.messageCount).toBe(40);
    expect(summary.messageCountEstimated).toBe(false);
  });

  it('estimates the count (messageCountEstimated=true) when the file exceeds an injected small threshold', async () => {
    const summary = await findSummary(FIXTURES_HOME, CLAUDE_BIG, 1024);
    expect(summary.messageCountEstimated).toBe(true);
    // The fixture has 40 uniform rows; the estimate must land close to it.
    expect(summary.messageCount).toBeGreaterThan(30);
    expect(summary.messageCount).toBeLessThan(55);
  });

  it('keeps small files exact even with a small injected threshold', async () => {
    const summary = await findSummary(
      FIXTURES_HOME,
      '.claude/projects/-workspace-a/44444444-4444-4444-8444-444444444444.jsonl',
      1024,
    );
    expect(summary.messageCountEstimated).toBe(false);
    expect(summary.messageCount).toBe(2);
  });
});

describe('F8 boundary sessions (empty / header-only / half line)', () => {
  it('keeps an empty session in the list with count 0 and empty summary', async () => {
    const summary = await findSummary(FIXTURES_HOME, '.claude/projects/-workspace-a/33333333-3333-4333-8333-333333333333.jsonl');
    expect(summary.messageCount).toBe(0);
    expect(summary.summary).toBe('');
    expect(summary.messageCountEstimated).toBe(false);
  });

  it('keeps a header-only session and falls back to the decoded directory name', async () => {
    const summary = await findSummary(FIXTURES_HOME, '.claude/projects/-workspace-a/22222222-2222-4222-8222-222222222222.jsonl');
    expect(summary.messageCount).toBe(0);
    expect(summary.summary).toBe('');
    expect(summary.workingDir).toBe('/workspace/a');
    expect(summary.workingDirEstimated).toBe(true);
  });

  it('skips the half-written tail line without crashing and keeps valid rows', async () => {
    const summary = await findSummary(FIXTURES_HOME, '.claude/projects/-workspace-a/44444444-4444-4444-8444-444444444444.jsonl');
    expect(summary.messageCount).toBe(2);
    expect(summary.summary).toBe('first user message ok');
  });
});

describe('Q7 summary extraction', () => {
  it('truncates the first user message to 100 characters', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'agent-viewer-scan-'));
    const projectDir = path.join(dir, '.claude', 'projects', '-workspace-t');
    await mkdir(projectDir, { recursive: true });
    const longMessage = 'x'.repeat(250) + '-tail-that-must-not-appear';
    await writeFile(
      path.join(projectDir, 'aaaa1111-1111-4111-8111-111111111111.jsonl'),
      `${JSON.stringify({
        type: 'user',
        message: { role: 'user', content: longMessage },
        uuid: 'u1',
        timestamp: '2026-12-11T09:00:00.000Z',
        cwd: '/workspace/t',
      })}\n`,
    );
    const summary = await findSummary(dir, '.claude/projects/-workspace-t/aaaa1111-1111-4111-8111-111111111111.jsonl');
    expect(summary.summary).toHaveLength(100);
    expect(summary.summary.startsWith('x')).toBe(true);
    expect(summary.summary.endsWith('-tail-that-must-not-appear')).toBe(false);
  });

  it('uses the first user text row as summary and ignores tool_result rows', async () => {
    const summary = await findSummary(FIXTURES_HOME, '.claude/projects/-workspace-a/11111111-1111-4111-8111-111111111111.jsonl');
    expect(summary.summary).toBe('fix the failing unit test in src/app.ts');
    expect(summary.workingDir).toBe('/workspace/a');
    expect(summary.workingDirEstimated).toBeUndefined();
    expect(summary.startTime).toBe('2026-12-11T09:00:01.000Z');
  });
});
