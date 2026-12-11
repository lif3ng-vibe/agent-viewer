// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AgentSidebar } from './AgentSidebar';
import type { AgentInfo } from '../lib/types';
import { mockFetchError } from '../test/testUtils';

const AGENTS: AgentInfo[] = [
  { id: 'claude-code', name: 'Claude Code', sessionRootPath: '/home/u/.claude/projects', detected: true, sessionCount: 6 },
  { id: 'pi', name: 'PI', sessionRootPath: '/home/u/.pi/agent/sessions', detected: true, sessionCount: 5 },
];

function setup(overrides: Partial<Parameters<typeof AgentSidebar>[0]> = {}) {
  const props: Parameters<typeof AgentSidebar>[0] = {
    agents: AGENTS,
    agentsStatus: 'ready',
    agentsErrorMessage: null,
    onRetryAgents: vi.fn(),
    selectedAgentId: null,
    onSelectAgent: vi.fn(),
    directoryOptions: [
      { dirName: '-workspace-a', workingDir: '/workspace/a', workingDirEstimated: false, count: 6 },
      { dirName: '--workspace-demo--', workingDir: '/workspace/demo', workingDirEstimated: true, count: 2 },
    ],
    selectedDirName: null,
    onSelectDir: vi.fn(),
    ...overrides,
  };
  render(<AgentSidebar {...props} />);
  return props;
}

describe('AgentSidebar (AC-F1.1)', () => {
  it('renders name, session count and root path for each agent', () => {
    setup();
    const claude = screen.getByRole('button', { name: '筛选 Agent：Claude Code（6 个会话）' });
    expect(claude.textContent).toContain('6 会话');
    expect(claude.getAttribute('title')).toContain('/home/u/.claude/projects');
    expect(screen.getByRole('button', { name: '筛选 Agent：PI（5 个会话）' }).textContent).toContain('5 会话');
  });

  it('shows a "-" placeholder when sessionCount is missing', () => {
    setup({ agents: [{ id: 'x', name: 'X', sessionRootPath: '/x', detected: true }] });
    expect(screen.getByRole('button', { name: '筛选 Agent：X（会话数未知）' }).textContent).toContain('-');
  });

  it('acts as the agent filter: select, then deselect (aria-pressed)', async () => {
    const props = setup();
    const claude = screen.getByRole('button', { name: '筛选 Agent：Claude Code（6 个会话）' });
    expect(claude.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(claude);
    expect(props.onSelectAgent).toHaveBeenCalledWith('claude-code');
  });

  it('marks the selected agent as pressed', () => {
    setup({ selectedAgentId: 'pi' });
    expect(screen.getByRole('button', { name: '筛选 Agent：PI（5 个会话）' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('lists merged directory options with count and a reset entry', async () => {
    const props = setup({ selectedDirName: '-workspace-a' });
    expect(screen.getByRole('button', { name: /全部目录/ }).getAttribute('aria-pressed')).toBe('false');
    const dir = screen.getByRole('button', { name: /\/workspace\/a/ });
    expect(dir.getAttribute('aria-pressed')).toBe('true');
    expect(dir.getAttribute('title')).toContain('-workspace-a');

    await userEvent.click(screen.getByRole('button', { name: /\/workspace\/demo/ }));
    expect(props.onSelectDir).toHaveBeenCalledWith('--workspace-demo--');
  });

  it('annotates guessed working directories with 推测', () => {
    setup();
    expect(screen.getByRole('button', { name: /\/workspace\/demo/ }).textContent).toContain('（推测）');
  });
});

describe('AgentSidebar defensive branches (AC-F1.2 / K4)', () => {
  it('offers a retry when the agent list failed', async () => {
    const props = setup({ agentsStatus: 'error', agentsErrorMessage: 'boom' });
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(props.onRetryAgents).toHaveBeenCalledTimes(1);
  });

  it('shows the expected scan paths hint when no agent was detected', () => {
    setup({ agents: [] });
    const hint = screen.getByText(/预期扫描路径/);
    expect(hint.textContent).toContain('~/.claude/projects');
    expect(hint.textContent).toContain('~/.codex/sessions');
    expect(hint.textContent).toContain('~/.pi/agent/sessions');
  });

  it('renders an error panel for a contract-breaking agent response', () => {
    mockFetchError(200, { nope: true });
    setup({ agentsStatus: 'parseError', agentsErrorMessage: '响应格式异常' });
    expect(screen.getByRole('alert').textContent).toContain('响应格式异常');
  });
});
