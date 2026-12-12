// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SessionListItem } from './SessionListItem';
import type { SessionSummary } from '../lib/types';
import '../test/testUtils';

function sessionOf(partial: Partial<SessionSummary>): SessionSummary {
  return {
    id: 's1',
    agentId: 'claude-code',
    agentName: 'Claude Code',
    dirName: '-workspace-a',
    workingDir: '/workspace/a',
    filePath: '/f.jsonl',
    fileSize: 100,
    startTime: '2026-12-11T09:00:01.000Z',
    lastModified: '2026-12-11T11:00:00.000Z',
    messageCount: 8,
    messageCountEstimated: false,
    summary: 'fix the failing unit test',
    ...partial,
  };
}

describe('SessionListItem (AC-2.2 / AC-F2.5)', () => {
  it('prefers displayName over summary', () => {
    render(<SessionListItem session={sessionOf({ displayName: 'Demo listing session' })} showAgent onOpen={vi.fn()} />);
    const row = screen.getByRole('button');
    expect(row.textContent).toContain('Demo listing session');
    expect(row.textContent).not.toContain('fix the failing unit test');
  });

  it('falls back to the summary when displayName is absent', () => {
    render(<SessionListItem session={sessionOf({})} showAgent onOpen={vi.fn()} />);
    expect(screen.getByRole('button').textContent).toContain('fix the failing unit test');
  });

  it('shows the 空会话 placeholder for an empty summary', () => {
    render(<SessionListItem session={sessionOf({ summary: '' })} showAgent onOpen={vi.fn()} />);
    expect(screen.getByRole('button').textContent).toContain('（空会话）');
  });

  it('marks an estimated message count and a guessed working directory', () => {
    render(
      <SessionListItem
        session={sessionOf({ messageCount: 12000, messageCountEstimated: true, workingDirEstimated: true })}
        showAgent
        onOpen={vi.fn()}
      />,
    );
    const row = screen.getByRole('button');
    expect(row.textContent).toContain('估算');
    expect(row.textContent).toContain('推测');
    const estimated = screen.getByTitle('会话文件过大，消息数按文件大小估算');
    expect(estimated.textContent).toBe('估算');
    expect(screen.getByTitle('未能从会话内容读取工作目录，此路径由目录名推测')).toBeTruthy();
  });

  it('shows the local time with the ISO timestamp as title', () => {
    render(<SessionListItem session={sessionOf({})} showAgent onOpen={vi.fn()} />);
    const time = screen.getByText(/^2026\/12\/11/);
    expect(time.getAttribute('title')).toContain('2026-12-11T11:00:00.000Z');
    expect(time.getAttribute('datetime')).toBe('2026-12-11T11:00:00.000Z');
  });

  it('opens the detail on click and shows the agent badge', async () => {
    const onOpen = vi.fn();
    render(<SessionListItem session={sessionOf({})} showAgent onOpen={onOpen} />);
    expect(screen.getByText('Claude Code')).toBeTruthy();
    await userEvent.click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledWith('s1');
  });

  it('omits the agent badge when the list is already scoped to one agent', () => {
    render(<SessionListItem session={sessionOf({})} showAgent={false} onOpen={vi.fn()} />);
    expect(screen.queryByText('Claude Code')).toBeNull();
  });
});
