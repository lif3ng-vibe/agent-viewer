// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BlockView } from './blocks/BlockView';
import { MessageView } from './blocks/MessageView';
import type { MessageBlock, SessionMessage } from '../lib/types';
import '../test/testUtils';

function block(partial: Record<string, unknown>): MessageBlock {
  return { type: 'text', ...partial } as MessageBlock;
}

describe('text block (FR-3 / FR-5)', () => {
  it('renders GFM markdown: emphasis, tables and task lists', () => {
    render(
      <BlockView
        block={block({
          type: 'text',
          text: '**bold** text\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo',
        })}
      />,
    );
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('row', { name: /a/ })).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });

  it('renders fenced code blocks as monospace <pre>', () => {
    render(<BlockView block={block({ text: '```ts\nconst x = 1;\n```' })} />);
    const pre = screen.getByText('const x = 1;').closest('pre');
    expect(pre).toBeTruthy();
  });

  it('shows a placeholder for an empty text block', () => {
    render(<BlockView block={block({ text: '' })} />);
    expect(screen.getByText('（空文本块）')).toBeTruthy();
  });
});

describe('thinking block (FR-3)', () => {
  it('shows the redacted placeholder instead of an empty panel', () => {
    const { unmount } = render(<BlockView block={block({ type: 'thinking', text: '', redacted: true })} />);
    expect(screen.getByText('思考内容已隐藏')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    render(<BlockView block={block({ type: 'thinking' })} />);
    expect(screen.getByText('思考内容已隐藏')).toBeTruthy();
  });

  it('renders collapsible thinking, collapsed by default (D12)', async () => {
    render(<BlockView block={block({ type: 'thinking', text: 'let me look at the failing test' })} />);
    const toggle = screen.getByRole('button', { name: /思考过程/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('let me look at the failing test')).toBeNull();
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/let me look at the failing test/)).toBeTruthy();
  });
});

describe('toolCall block (FR-3)', () => {
  it('renders the tool name with JSON arguments, collapsed by default', async () => {
    render(
      <BlockView
        block={block({ type: 'toolCall', id: 'call_1', name: 'Read', arguments: { file_path: '/workspace/a/src/app.ts' } })}
      />,
    );
    const toggle = screen.getByRole('button', { name: /工具调用 · Read/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(toggle);
    expect(screen.getByText(/file_path/).textContent).toContain('/workspace/a/src/app.ts');
  });

  it('degrades non-serializable arguments without crashing', async () => {
    const circular: Record<string, unknown> = { name: 'self' };
    circular['self'] = circular;
    render(<BlockView block={block({ type: 'toolCall', name: 'Weird', arguments: circular })} />);
    await userEvent.click(screen.getByRole('button', { name: /工具调用 · Weird/ }));
    expect(screen.getByText(/\[object Object\]/)).toBeTruthy();
  });

  it('shows a placeholder when arguments are absent', async () => {
    render(<BlockView block={block({ type: 'toolCall', name: 'NoArgs' })} />);
    await userEvent.click(screen.getByRole('button', { name: /工具调用 · NoArgs/ }));
    expect(screen.getByText('（无参数）')).toBeTruthy();
  });
});

describe('toolResult block (AC-3.3)', () => {
  it('marks errors with a badge and rose styling', () => {
    render(
      <BlockView
        block={block({ type: 'toolResult', toolCallId: 'c1', toolName: 'Bash', content: 'command failed', isError: true })}
      />,
    );
    expect(screen.getByText('错误')).toBeTruthy();
    expect(screen.getByText('command failed')).toBeTruthy();
    expect(screen.getByText(/工具结果 · Bash/)).toBeTruthy();
  });

  it('shows （无输出） for an empty result', () => {
    render(<BlockView block={block({ type: 'toolResult', toolName: 'Read', content: '', isError: false })} />);
    expect(screen.getByText('（无输出）')).toBeTruthy();
  });

  it('collapses long results behind a disclosure (design §3.4)', async () => {
    const long = Array.from({ length: 15 }, (_, i) => `line ${i + 1}`).join('\n');
    render(<BlockView block={block({ type: 'toolResult', toolName: 'Read', content: long, isError: false })} />);
    expect(screen.getByText(/15 行，已折叠/)).toBeTruthy();
    expect(screen.queryByText((_, element) => element?.tagName === 'PRE' && (element.textContent ?? '').includes('line 15'))).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /展开完整结果/ }));
    expect(screen.getByText((_, element) => element?.tagName === 'PRE' && (element.textContent ?? '').includes('line 15'))).toBeTruthy();
  });
});

describe('bashExecution block (FR-3, PI)', () => {
  it('renders command, output and exit code', () => {
    render(
      <BlockView
        block={block({ type: 'bashExecution', command: 'ls -la', output: 'total 0', exitCode: 0, isError: false })}
      />,
    );
    expect(screen.getByText('$ ls -la')).toBeTruthy();
    expect(screen.getByText('total 0')).toBeTruthy();
    expect(screen.getByText('退出码 0')).toBeTruthy();
  });

  it('marks failing commands with 错误 and shows the placeholder for empty output', () => {
    render(
      <BlockView
        block={block({ type: 'bashExecution', command: 'grep missing a.txt', output: '', exitCode: 1, isError: true })}
      />,
    );
    expect(screen.getByText('错误')).toBeTruthy();
    expect(screen.getByText('退出码 1')).toBeTruthy();
    expect(screen.getByText('（无输出）')).toBeTruthy();
  });
});

describe('unknown blocks and messages (AC-3.4)', () => {
  it('renders an unknown block kind as a placeholder, not a crash', () => {
    render(<BlockView block={block({ type: 'hologram', brightness: 1 })} />);
    expect(screen.getByText(/未知内容块（hologram）/)).toBeTruthy();
  });

  it('renders the three roles distinctly and skips empty timestamps', () => {
    const message: SessionMessage = { id: 'm1', role: 'assistant', timestamp: '', blocks: [block({ text: 'hi' })] };
    const { container, unmount } = render(<MessageView message={message} />);
    expect(screen.getByText('助手')).toBeTruthy();
    expect(container.querySelector('article')?.getAttribute('data-role')).toBe('assistant');
    expect(container.querySelector('time')).toBeNull();
    unmount();

    render(<MessageView message={{ id: 'm2', role: 'user', timestamp: '2026-12-11T09:00:01.000Z', blocks: [] }} />);
    expect(screen.getByText('用户')).toBeTruthy();
    expect(screen.getByRole('article').getAttribute('data-role')).toBe('user');
    expect(screen.getByRole('article').querySelector('time')?.getAttribute('datetime')).toBe('2026-12-11T09:00:01.000Z');
  });
});
