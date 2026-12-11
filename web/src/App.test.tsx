// @vitest-environment jsdom
/**
 * End-to-end journey over the mocked API (AC-F7.1 automated part):
 * 选 Agent → 看列表 → 点开详情 → 返回列表（筛选保留）.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import App from './App';
import { mockFetch, mockFetchNetworkFailure, stubMatchMedia } from './test/testUtils';

const AGENTS = [
  { id: 'claude-code', name: 'Claude Code', sessionRootPath: '/h/.claude/projects', detected: true, sessionCount: 2 },
  { id: 'pi', name: 'PI', sessionRootPath: '/h/.pi/agent/sessions', detected: true, sessionCount: 1 },
];

const SESSIONS = [
  {
    id: 'c2Vzc2lvbi1h',
    agentId: 'claude-code',
    agentName: 'Claude Code',
    dirName: '-workspace-a',
    workingDir: '/workspace/a',
    filePath: '/a.jsonl',
    fileSize: 100,
    startTime: '2026-12-11T09:00:01.000Z',
    lastModified: '2026-12-11T11:00:00.000Z',
    messageCount: 2,
    messageCountEstimated: false,
    summary: 'fix the failing unit test',
  },
  {
    id: 'c2Vzc2lvbi1i',
    agentId: 'pi',
    agentName: 'PI',
    dirName: '--workspace-demo--',
    workingDir: '/workspace/demo',
    filePath: '/b.jsonl',
    fileSize: 100,
    startTime: '2026-12-11T10:00:00.000Z',
    lastModified: '2026-12-11T10:30:00.000Z',
    messageCount: 3,
    messageCountEstimated: false,
    displayName: 'Demo listing session',
    summary: 'list the files in /workspace/demo',
  },
];

const DETAIL = {
  id: 'c2Vzc2lvbi1i',
  agentId: 'pi',
  workingDir: '/workspace/demo',
  startTime: '2026-12-11T10:00:00.000Z',
  totalMessages: 3,
  messages: [
    { id: 'm1', role: 'user', timestamp: '', blocks: [{ type: 'text', text: 'list the files in /workspace/demo' }] },
    { id: 'm2', role: 'assistant', timestamp: '', blocks: [{ type: 'text', text: 'Here are the files.' }] },
    { id: 'm3', role: 'toolResult', timestamp: '', blocks: [{ type: 'toolResult', toolCallId: 'c1', toolName: 'read', content: '- a.txt', isError: false }] },
  ],
  hasMore: false,
  nextOffset: 3,
};

function setupApi() {
  const urls: string[] = [];
  return {
    urls,
    fetchMock: mockFetch((url) => {
      urls.push(url);
      if (url.startsWith('/api/health')) return { status: 'ok', version: '0.1.0', pid: 1 };
      if (url.startsWith('/api/agents')) return AGENTS;
      if (url.startsWith('/api/sessions/')) return DETAIL;
      if (url.includes('q=')) return []; // the keyword filter finds nothing in this fixture
      if (url.includes('agentId=pi')) return [SESSIONS[1]];
      return SESSIONS;
    }),
  };
}

describe('App journey: 选 Agent → 看列表 → 点开详情 (AC-F7.1)', () => {
  it('completes the full flow with keyboard and preserved filters', async () => {
    const user = userEvent.setup();
    const { urls } = setupApi();
    render(<App />);

    // Agent overview (FR-1)
    const claude = await screen.findByRole('button', { name: '筛选 Agent：Claude Code（2 个会话）' });
    expect(claude.textContent).toContain('2 会话');
    expect(screen.getByRole('button', { name: '筛选 Agent：PI（1 个会话）' }).textContent).toContain('1 会话');

    // Session list, sorted by the interface (newest first)
    const rows = await screen.findAllByRole('button', { name: /fix the failing unit test/ });
    expect(rows).toHaveLength(1);
    expect(screen.getByText('Demo listing session')).toBeTruthy();
    expect(screen.getByText('本地服务已连接')).toBeTruthy();

    // Filter by agent
    await user.click(screen.getByRole('button', { name: '筛选 Agent：PI（1 个会话）' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '筛选 Agent：PI（1 个会话）' }).getAttribute('aria-pressed')).toBe('true'));
    await waitFor(() => expect(window.location.hash).toContain('agentId=pi'));
    await waitFor(() => {
      expect(urls.some((u) => u.startsWith('/api/sessions?') && u.includes('agentId=pi'))).toBe(true);
    });
    // Demo listing session remains (it is the PI session); the claude session is filtered out.
    await waitFor(() => expect(screen.queryByText(/fix the failing unit test/)).toBeNull());

    // Open the detail from the list. Rows are native <button>s, so Enter and
    // Space activate them in the browser; assert that contract here (jsdom
    // does not synthesize the click) and continue via a programmatic click.
    const row = screen.getByRole('button', { name: /Demo listing session/ });
    expect(row.tagName).toBe('BUTTON');
    row.focus();
    expect(document.activeElement).toBe(row);
    await user.click(row);
    await waitFor(() => expect(window.location.hash).toContain('/session/'));
    await waitFor(() => expect(screen.getByText('Here are the files.')).toBeTruthy());
    expect(screen.getByText('- a.txt')).toBeTruthy();
    expect(screen.getByText('工具结果 · read')).toBeTruthy();
    const merged = screen.getByTitle('合并后的消息总数，与会话列表的原始行数口径不同');
    expect(merged.closest('dd')?.textContent).toContain('合并后');
    expect(merged.closest('dd')?.textContent).toContain('3 条');

    // Back to the list: filters survive (design D3)
    await user.click(screen.getByRole('button', { name: /返回列表/ }));
    await waitFor(() => expect(window.location.hash).toContain('agentId=pi'));
    expect(screen.getByText('Demo listing session')).toBeTruthy();
    expect(screen.getByText('筛选：')).toBeTruthy();
    // The list is scoped to PI only.
    expect(screen.queryByText(/fix the failing unit test/)).toBeNull();
  });

  it('filters by keyword through the q query and clears it (AC-2.3)', async () => {
    const { urls } = setupApi();
    render(<App />);
    await screen.findByRole('button', { name: '筛选 Agent：Claude Code（2 个会话）' });
    await waitFor(() => expect(screen.getByText('Demo listing session')).toBeTruthy());

    window.location.hash = '#/?q=deep-in-the-matched-directory';
    await waitFor(() => expect(urls.some((u) => u.includes('q='))).toBe(true));
    await waitFor(() => expect(screen.getByText('没有匹配的会话')).toBeTruthy());
    // Recovery path: 清除筛选 resets to the unfiltered list.
    await userEvent.click(screen.getByRole('button', { name: '清除筛选' }));
    await waitFor(() => expect(screen.getByText('Demo listing session')).toBeTruthy());
    expect(window.location.hash).toBe('#/');
  });

  it('shows the agent-less empty state with the expected scan paths (AC-F1.2)', async () => {
    mockFetch((url) => (url.startsWith('/api/agents') ? [] : []));
    render(<App />);
    await screen.findByText('未检测到任何 Agent');
    expect(screen.getByText('~/.claude/projects')).toBeTruthy();
    expect(screen.getByText('~/.codex/sessions')).toBeTruthy();
    expect(screen.getByText('~/.pi/agent/sessions')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
  });

  it('reports an unreachable service instead of a blank page (FR-4)', async () => {
    mockFetchNetworkFailure();
    render(<App />);
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    expect(alerts.some((a) => a.textContent.includes('服务不可达'))).toBe(true);
    expect(alerts.some((a) => a.textContent.includes('无法连接本地服务'))).toBe(true);
  });

  it('shows the Agent name in the detail header without an agent filter and restores row focus on back (FR-3 / AC-F8.2)', async () => {
    const user = userEvent.setup();
    setupApi();
    render(<App />);

    // Open a detail from the unfiltered (全部会话) list — the default journey.
    const row = await screen.findByRole('button', { name: /Demo listing session/ });
    await user.click(row);
    await waitFor(() => expect(screen.getByText('Here are the files.')).toBeTruthy());

    // FR-3 header meta carries the Agent even though no agent filter is set.
    const heading = screen.getByRole('heading', { name: /会话详情/ });
    expect(heading.textContent).toContain('PI');
    expect(heading.textContent).toContain('会话详情');

    // Focus lands on 返回列表 so the keyboard path continues inside the detail.
    const backButton = screen.getByRole('button', { name: /返回列表/ });
    await waitFor(() => expect(document.activeElement).toBe(backButton));

    await user.click(backButton);
    await waitFor(() => expect(window.location.hash).toBe('#/'));
    // Focus returns to the row that opened the detail (no restart from <body>).
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /Demo listing session/ })),
    );
  });

  it('manages focus in the filter drawer: open moves focus in, Escape closes back to the hamburger (AC-F8.2)', async () => {
    // Pin the viewport below the lg breakpoint so the rail is the drawer overlay.
    stubMatchMedia(false);
    const user = userEvent.setup();
    setupApi();
    render(<App />);
    await screen.findByRole('button', { name: '筛选 Agent：Claude Code（2 个会话）' });

    const hamburger = screen.getByRole('button', { name: '筛选' });
    await user.click(hamburger);
    expect(hamburger.getAttribute('aria-expanded')).toBe('true');

    // Focus moves into the drawer and the content behind the overlay is inert.
    const closeButton = screen.getByRole('button', { name: '关闭筛选面板' });
    await waitFor(() => expect(document.activeElement).toBe(closeButton));
    expect(screen.getByRole('main').getAttribute('inert')).not.toBeNull();

    // Escape closes the drawer and hands focus back to the hamburger.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(hamburger));
    expect(hamburger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('main').getAttribute('inert')).toBeNull();
  });
});
