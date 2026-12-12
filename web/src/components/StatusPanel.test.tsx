// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { StatusPanel } from './StatusPanel';
import '../test/testUtils';

describe('StatusPanel (AC-F4.1)', () => {
  it('renders the loading state as a polite status', () => {
    render(<StatusPanel variant="loading" />);
    const panel = screen.getByRole('status');
    expect(panel.getAttribute('aria-live')).toBe('polite');
    expect(panel.textContent).toContain('加载中');
  });

  it('renders empty states with their targeted copy', () => {
    render(<StatusPanel variant="empty-agents">~/.claude/projects</StatusPanel>);
    expect(screen.getByRole('status').textContent).toContain('未检测到任何 Agent');
    expect(screen.getByText('~/.claude/projects')).toBeTruthy();

    const { unmount } = render(<StatusPanel variant="empty-filtered" actionLabel="清除筛选" onAction={() => {}} />);
    expect(screen.getByText('没有匹配的会话')).toBeTruthy();
    expect(screen.getByRole('button', { name: '清除筛选' })).toBeTruthy();
    unmount();

    render(<StatusPanel variant="empty-session" />);
    expect(screen.getByText('这是一个空会话')).toBeTruthy();
  });

  it('renders failures as assertive alerts with a retry path', async () => {
    const onAction = vi.fn();
    render(
      <StatusPanel variant="error" description={'agent "gemini-cli" was not detected'} actionLabel="重试" onAction={onAction} />,
    );
    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('aria-live')).toBe('assertive');
    expect(alert.textContent).toContain('接口错误');
    expect(alert.textContent).toContain('gemini-cli');
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('covers parse failure and unreachable wording', () => {
    const { unmount } = render(<StatusPanel variant="parseError" />);
    expect(screen.getByRole('alert').textContent).toContain('响应格式异常');
    unmount();
    render(<StatusPanel variant="unreachable" />);
    expect(screen.getByRole('alert').textContent).toContain('服务不可达');
  });
});
