import { describe, expect, it } from 'vitest';

import { collectDirectoryOptions } from './directory';
import type { SessionSummary } from './types';

function summaryOf(partial: Partial<SessionSummary>): SessionSummary {
  return {
    id: 'id',
    agentId: 'claude-code',
    agentName: 'Claude Code',
    dirName: '-workspace-a',
    workingDir: '/workspace/a',
    filePath: '/f.jsonl',
    fileSize: 1,
    startTime: '',
    lastModified: '',
    messageCount: 1,
    messageCountEstimated: false,
    summary: '',
    ...partial,
  };
}

describe('collectDirectoryOptions (requirement §8.3)', () => {
  it('merges by dirName, keeps first-seen workingDir and counts sessions', () => {
    const options = collectDirectoryOptions([
      summaryOf({ id: '1', dirName: '-workspace-a', workingDir: '/workspace/a' }),
      summaryOf({ id: '2', dirName: '-workspace-a', workingDir: '/workspace/a' }),
      summaryOf({ id: '3', dirName: '2026/12/11', workingDir: '/workspace/demo' }),
    ]);
    expect(options).toHaveLength(2);
    expect(options[0]).toEqual({
      dirName: '-workspace-a',
      workingDir: '/workspace/a',
      workingDirEstimated: false,
      count: 2,
    });
    expect(options[1]?.count).toBe(1);
  });

  it('sorts by count desc, then workingDir asc', () => {
    const options = collectDirectoryOptions([
      summaryOf({ id: '1', dirName: 'b', workingDir: '/b' }),
      summaryOf({ id: '2', dirName: 'a2', workingDir: '/a2' }),
      summaryOf({ id: '3', dirName: 'a1', workingDir: '/a1' }),
    ]);
    expect(options.map((o) => o.workingDir)).toEqual(['/a1', '/a2', '/b']);
  });

  it('passes the estimated flag through', () => {
    const options = collectDirectoryOptions([summaryOf({ workingDirEstimated: true })]);
    expect(options[0]?.workingDirEstimated).toBe(true);
  });

  it('handles codex-style dirNames containing slashes', () => {
    const options = collectDirectoryOptions([
      summaryOf({ id: '1', agentId: 'codex', dirName: '2026/12/11', workingDir: '/workspace/demo' }),
    ]);
    expect(options[0]?.dirName).toBe('2026/12/11');
  });

  it('returns [] for an empty session list', () => {
    expect(collectDirectoryOptions([])).toEqual([]);
  });
});
