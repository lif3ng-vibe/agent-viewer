// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SessionDetail } from './SessionDetail';
import type { SessionDetail as SessionDetailData } from '../lib/types';
import { installIntersectionObserverStub, mockFetch, mockFetchRaw } from '../test/testUtils';

const BASE_PROPS = { agentName: 'Claude Code', agentId: 'claude-code', active: true, onBack: vi.fn() };

const AGENTS = [
  { id: 'claude-code', name: 'Claude Code', sessionRootPath: '/h/.claude/projects', detected: true, sessionCount: 1 },
];

function pageOf(partial: {
  offset: number;
  count: number;
  hasMore: boolean;
  nextOffset: number;
  totalMessages?: number;
}): SessionDetailData {
  return {
    id: 'session-1',
    agentId: 'claude-code',
    workingDir: '/workspace/a',
    startTime: '2026-12-11T09:00:01.000Z',
    totalMessages: partial.totalMessages ?? 4,
    messages: Array.from({ length: partial.count }, (_, i) => ({
      id: `m${partial.offset + i + 1}`,
      role: 'user' as const,
      timestamp: '',
      blocks: [{ type: 'text', text: `message ${partial.offset + i + 1}` }],
    })),
    hasMore: partial.hasMore,
    nextOffset: partial.nextOffset,
  };
}

function offsetOf(url: string): string {
  return new URLSearchParams(url.split('?')[1]).get('offset') ?? '';
}

describe('SessionDetail pagination (AC-F3.6 / AC-F3.7)', () => {
  it('loads the first page with limit 50 and shows the header meta', async () => {
    const urls: string[] = [];
    mockFetch((url) => {
      urls.push(url);
      return pageOf({ offset: 0, count: 2, hasMore: false, nextOffset: 2 });
    });
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('message 1')).toBeTruthy());
    expect(urls[0]).toContain('offset=0');
    expect(urls[0]).toContain('limit=50');
    expect(screen.getByText(/已到会话末尾/).textContent).toContain('共 2 条消息');
    expect(screen.getByText('（合并后）')).toBeTruthy();
    expect(screen.getByText('/workspace/a')).toBeTruthy();
    expect(screen.getByText('Claude Code')).toBeTruthy();
    expect(urls).toHaveLength(1);
  });

  it('appends the next page via the 加载更多 button and keeps earlier rows', async () => {
    const pages = [pageOf({ offset: 0, count: 2, hasMore: true, nextOffset: 2 }), pageOf({ offset: 2, count: 2, hasMore: false, nextOffset: 4 })];
    const urls: string[] = [];
    mockFetch((url) => {
      urls.push(url);
      return (offsetOf(url) === '0' ? pages[0] : pages[1])!;
    });
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('message 1')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: /加载更多/ }));
    await waitFor(() => expect(screen.getByText('message 3')).toBeTruthy());
    expect(screen.getByText('message 1')).toBeTruthy(); // append-only, no reset
    expect(screen.getByText(/已到会话末尾/)).toBeTruthy();
    expect(urls).toHaveLength(2);
    expect(offsetOf(urls[1]!)).toBe('2');
  });

  it('auto-loads when the sentinel scrolls into view (AC-F3.6)', async () => {
    const observer = installIntersectionObserverStub();
    const pages = [pageOf({ offset: 0, count: 2, hasMore: true, nextOffset: 2 }), pageOf({ offset: 2, count: 2, hasMore: false, nextOffset: 4 })];
    mockFetch((url) => (offsetOf(url) === '0' ? pages[0] : pages[1])!);
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('message 1')).toBeTruthy());
    observer.trigger(true);
    await waitFor(() => expect(screen.getByText('message 3')).toBeTruthy());
  });

  it('stops with a stall warning when the cursor does not advance (F-3, first page)', async () => {
    // hasMore: true but nextOffset: 0 — the classic F-3 trap response.
    mockFetch(() => pageOf({ offset: 0, count: 2, hasMore: true, nextOffset: 0 }));
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText(/分页游标未前进/)).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('服务端分页异常');
    expect(screen.queryByRole('button', { name: /加载更多/ })).toBeNull();
  });

  it('stops with a stall warning and refuses further loads (F-3, second page)', async () => {
    const pages = [pageOf({ offset: 0, count: 2, hasMore: true, nextOffset: 50 }), pageOf({ offset: 50, count: 1, hasMore: true, nextOffset: 50 })];
    const urls: string[] = [];
    mockFetch((url) => {
      urls.push(url);
      return (offsetOf(url) === '0' ? pages[0] : pages[1])!;
    });
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('message 1')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: /加载更多/ }));
    await waitFor(() => expect(screen.getByText(/分页游标未前进/)).toBeTruthy());
    expect(urls).toHaveLength(2); // guard fired, no third request
    // The manual button is gone too — the same guard refuses it.
    expect(screen.queryByRole('button', { name: /加载更多/ })).toBeNull();
    expect(screen.getByText('message 1')).toBeTruthy();
    expect(screen.getByText('message 51')).toBeTruthy();
  });

  it('keeps rendered messages and offers retry when a page fails (FR-4)', async () => {
    let calls = 0;
    const fetchMock = mockFetchRaw(() => {
      calls += 1;
      if (calls === 1) return { status: 200, body: pageOf({ offset: 0, count: 2, hasMore: true, nextOffset: 2 }) };
      if (calls === 2) return { status: 500, body: { error: 'internal error' } };
      return { status: 200, body: pageOf({ offset: 2, count: 2, hasMore: false, nextOffset: 4 }) };
    });
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('message 1')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: /加载更多/ }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('internal error'));
    expect(screen.getByText('message 1')).toBeTruthy();
    expect(screen.getByText('message 2')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByText('message 3')).toBeTruthy();
    expect(screen.getByText('message 4')).toBeTruthy();
  });

  it('shows the 空会话 state for a session without messages (FR-4)', async () => {
    mockFetch(() => pageOf({ offset: 0, count: 0, hasMore: false, nextOffset: 0, totalMessages: 0 }));
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('这是一个空会话')).toBeTruthy());
  });

  it('surfaces 404 with retry and a way back to the list', async () => {
    const onBack = vi.fn();
    mockFetchRaw(() => ({ status: 404, body: { error: 'session not found' } }));
    render(<SessionDetail {...BASE_PROPS} sessionId="missing" onBack={onBack} />);
    await waitFor(() => expect(screen.getByText('session not found')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: /返回会话列表/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: /返回列表/ }));
    expect(onBack).toHaveBeenCalledTimes(2);
  });

  it('resolves the header Agent name from detail.agentId when no agent filter is set (FR-3 header meta)', async () => {
    mockFetch(() => pageOf({ offset: 0, count: 1, hasMore: false, nextOffset: 1 }));
    render(<SessionDetail {...BASE_PROPS} agentName={null} agentId="" agents={AGENTS} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('message 1')).toBeTruthy());
    const heading = screen.getByRole('heading', { name: /会话详情/ });
    expect(heading.textContent).toContain('Claude Code');
    expect(heading.textContent).toContain('会话详情');
  });

  it('falls back to the raw agentId when /api/agents cannot resolve the name (design §3.4)', async () => {
    mockFetch(() => pageOf({ offset: 0, count: 1, hasMore: false, nextOffset: 1 }));
    render(<SessionDetail {...BASE_PROPS} agentName={null} agentId="" agents={[]} sessionId="session-1" />);
    await waitFor(() => expect(screen.getByText('message 1')).toBeTruthy());
    expect(screen.getByRole('heading', { name: /会话详情/ }).textContent).toContain('claude-code');
  });

  it('moves keyboard focus to the 返回列表 button when the detail opens (AC-F8.2)', async () => {
    mockFetch(() => pageOf({ offset: 0, count: 1, hasMore: false, nextOffset: 1 }));
    render(<SessionDetail {...BASE_PROPS} sessionId="session-1" />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /返回列表/ })));
  });
});
