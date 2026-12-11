// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SessionList } from './SessionList';
import type { SessionSummary } from '../lib/types';
import { installIntersectionObserverStub } from '../test/testUtils';

function sessionOf(id: string, summary: string): SessionSummary {
  return {
    id,
    agentId: 'claude-code',
    agentName: 'Claude Code',
    dirName: '-workspace-a',
    workingDir: '/workspace/a',
    filePath: '/f.jsonl',
    fileSize: 100,
    startTime: '',
    lastModified: '2026-12-11T11:00:00.000Z',
    messageCount: 3,
    messageCountEstimated: false,
    summary,
  };
}

const BASE = {
  active: true,
  status: 'ready' as const,
  sessions: [sessionOf('s1', 'first session'), sessionOf('s2', 'second session')],
  errorMessage: null,
  hasMore: false,
  loadingMore: false,
  appendError: null,
  hasFilters: false,
  onLoadMore: vi.fn(),
  onRetryAppend: vi.fn(),
  onReload: vi.fn(),
  onOpenSession: vi.fn(),
  onClearFilters: vi.fn(),
};

describe('SessionList (FR-2)', () => {
  it('renders rows in interface order and opens a session on click', async () => {
    render(<SessionList {...BASE} />);
    const list = screen.getByRole('list', { name: '会话列表' });
    expect(list.textContent.indexOf('first session')).toBeLessThan(list.textContent.indexOf('second session'));
    await userEvent.click(screen.getByText('first session'));
    expect(BASE.onOpenSession).toHaveBeenCalledWith('s1');
  });

  it('announces the complete list when the end is reached (no total count)', () => {
    render(<SessionList {...BASE} />);
    expect(screen.getByText('已加载全部 2 条会话')).toBeTruthy();
  });

  it('shows a loading panel on first page load', () => {
    render(<SessionList {...BASE} status="loading" sessions={[]} />);
    expect(screen.getByText(/加载中/)).toBeTruthy();
  });

  it('offers targeted empty states for filtered vs unfiltered ranges', async () => {
    const { unmount } = render(<SessionList {...BASE} sessions={[]} hasFilters />);
    expect(screen.getByText('没有匹配的会话')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '清除筛选' }));
    expect(BASE.onClearFilters).toHaveBeenCalledTimes(1);
    unmount();

    render(<SessionList {...BASE} sessions={[]} hasFilters={false} />);
    expect(screen.getByText('没有会话')).toBeTruthy();
  });

  it('surfaces first-page failures with a retry (FR-4)', async () => {
    render(<SessionList {...BASE} status="error" sessions={[]} errorMessage="agent x not detected" />);
    expect(screen.getByText('agent x not detected')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(BASE.onReload).toHaveBeenCalledTimes(1);
  });

  it('exposes a keyboard fallback to load the next page', async () => {
    const onLoadMore = vi.fn();
    render(<SessionList {...BASE} hasMore onLoadMore={onLoadMore} />);
    expect(screen.queryByText('已加载全部 2 条会话')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /加载更多/ }));
    expect(onLoadMore).toHaveBeenCalled();
  });

  it('auto-loads when the sentinel scrolls into view (AC-F3.6)', () => {
    const observer = installIntersectionObserverStub();
    const onLoadMore = vi.fn();
    render(<SessionList {...BASE} hasMore onLoadMore={onLoadMore} />);
    observer.trigger(true);
    expect(onLoadMore).toHaveBeenCalled();
  });

  it('pauses the sentinel while the detail pane is on screen', () => {
    const observer = installIntersectionObserverStub();
    const onLoadMore = vi.fn();
    render(<SessionList {...BASE} active={false} hasMore onLoadMore={onLoadMore} />);
    observer.trigger(true);
    expect(onLoadMore).not.toHaveBeenCalled();
  });

  it('keeps loaded rows and shows a retry after a failed append (FR-4)', async () => {
    const onRetryAppend = vi.fn();
    render(<SessionList {...BASE} appendError="加载失败" hasMore onRetryAppend={onRetryAppend} />);
    expect(screen.getByText('first session')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('加载失败');
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(onRetryAppend).toHaveBeenCalledTimes(1);
  });

  it('shows an in-flight note while appending', () => {
    render(<SessionList {...BASE} hasMore loadingMore />);
    expect(screen.getByText('正在加载更多会话…')).toBeTruthy();
  });
});
