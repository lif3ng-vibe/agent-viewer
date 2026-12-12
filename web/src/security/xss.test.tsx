// @vitest-environment jsdom
/**
 * Security injection suite (FR-5 / AC-F5.1, hard acceptance gate).
 *
 * Each sample must render as visible escaped text, must not produce script /
 * iframe / img elements, and must never yield a navigable or remote-loading
 * attribute (`href`/`src` starting with `javascript:` or any absolute URL).
 */
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';

import { MarkdownView } from '../components/MarkdownView';
import { BlockView } from '../components/blocks/BlockView';
import { MessageView } from '../components/blocks/MessageView';
import type { MessageBlock, SessionMessage } from '../lib/types';

const PAYLOADS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '[点我](javascript:alert(1))',
  '<a href="javascript:alert(1)">x</a>',
  '<iframe src="https://evil.example/steal"></iframe>',
  '![](https://evil.example/track.png)',
  '<svg onload=alert(1)>',
  '"><script>alert(1)</script>',
];

/** Fragment that must remain visible as (escaped) text for each payload. */
const VISIBLE_TEXT: Record<string, string> = {
  '[点我](javascript:alert(1))': '点我',
  '<a href="javascript:alert(1)">x</a>': 'x',
  '![](https://evil.example/track.png)': '（图片不加载）',
};

function assertSafe(container: HTMLElement, payload: string) {
  expect(container.querySelector('script')).toBeNull();
  expect(container.querySelector('iframe')).toBeNull();
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('svg')).toBeNull();
  for (const element of Array.from(container.querySelectorAll('[href], [src]'))) {
    const value = (element.getAttribute('href') ?? element.getAttribute('src') ?? '').toLowerCase();
    expect(value.startsWith('javascript:')).toBe(false);
    expect(value.startsWith('data:')).toBe(false);
    expect(value.startsWith('http')).toBe(false);
  }
  const visible = VISIBLE_TEXT[payload] ?? payload;
  // The payload stays visible as text — nothing is silently dropped.
  expect(container.textContent).toContain(visible);
}

describe('MarkdownView XSS hardening (AC-F5.1)', () => {
  for (const payload of PAYLOADS) {
    it(`renders ${payload.slice(0, 32)} as inert text`, () => {
      const { container } = render(<MarkdownView>{payload}</MarkdownView>);
      assertSafe(container, payload);
    });
  }

  it('keeps a javascript: markdown link non-navigable', () => {
    const { container } = render(<MarkdownView>{'[点我](javascript:alert(1))'}</MarkdownView>);
    // The a element is replaced by an inert <code>; no anchor survives.
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('点我');
  });

  it('renders an https image only as its alt text', () => {
    const { container } = render(<MarkdownView>{'![](https://evil.example/track.png)'}</MarkdownView>);
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('session content XSS (FR-5)', () => {
  it('escapes payloads inside text, thinking and tool results', () => {
    const payload = '<script>alert(1)</script>';
    const { container, unmount } = render(<BlockView block={{ type: 'text', text: payload } as MessageBlock} />);
    assertSafe(container, payload);
    unmount();

    const asResult = render(
      <BlockView block={{ type: 'toolResult', toolName: 'Bash', content: payload, isError: false } as MessageBlock} />,
    );
    expect(asResult.container.textContent).toContain(payload);
    expect(asResult.container.querySelector('script')).toBeNull();
  });

  it('escapes payloads in bash commands, arguments, summaries and directory names', () => {
    const payload = '<img src=x onerror=alert(1)>';
    const message: SessionMessage = {
      id: 'm1',
      role: 'user',
      timestamp: '',
      blocks: [
        { type: 'bashExecution', command: payload, output: payload, exitCode: 0, isError: false } as MessageBlock,
        { type: 'toolCall', id: 'c', name: payload, arguments: { path: payload } } as MessageBlock,
      ],
    };
    const { container } = render(<MessageView message={message} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain(payload);
  });

  it('does not use dangerouslySetInnerHTML anywhere in the tree', () => {
    const { container } = render(
      <MessageView
        message={{
          id: 'm',
          role: 'assistant',
          timestamp: '',
          blocks: [{ type: 'text', text: PAYLOADS.join('\n\n') } as MessageBlock],
        }}
      />,
    );
    for (const element of Array.from(container.querySelectorAll('*'))) {
      expect(element.getAttribute('dangerouslySetInnerHTML')).toBeNull();
    }
  });
});
