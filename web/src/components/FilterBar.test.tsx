// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { FilterBar } from './FilterBar';
import '../test/testUtils';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup(overrides: Partial<Parameters<typeof FilterBar>[0]> = {}) {
  const props: Parameters<typeof FilterBar>[0] = {
    q: '',
    onQChange: vi.fn(),
    agentName: null,
    dirLabel: null,
    hasFilters: false,
    onClearFilters: vi.fn(),
    onRemoveAgent: vi.fn(),
    onRemoveDir: vi.fn(),
    ...overrides,
  };
  render(<FilterBar {...props} />);
  return props;
}

const input = () => screen.getByLabelText('关键词') as HTMLInputElement;

describe('FilterBar (AC-2.3)', () => {
  it('debounces keyword input by 300ms before triggering the query', async () => {
    const props = setup();
    fireEvent.change(input(), { target: { value: 'abc' } });
    expect(props.onQChange).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(props.onQChange).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(props.onQChange).toHaveBeenCalledWith('abc');
  });

  it('does not fire for keystrokes cancelled by re-typing within the window', async () => {
    const props = setup();
    fireEvent.change(input(), { target: { value: 'ab' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    fireEvent.change(input(), { target: { value: 'abc' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(props.onQChange).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(props.onQChange).toHaveBeenCalledWith('abc');
  });

  it('has a visible label and a hint describing the match scope', () => {
    setup();
    expect(input()).toBeTruthy();
    expect(screen.getByText(/匹配会话摘要/).textContent).toContain('工作目录');
  });

  it('shows chips for the active filters with remove actions', () => {
    const props = setup({ agentName: 'PI', dirLabel: '/workspace/demo', hasFilters: true });
    expect(screen.getByText('筛选：')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '移除 Agent 筛选 PI' }));
    expect(props.onRemoveAgent).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '移除目录筛选 /workspace/demo' }));
    expect(props.onRemoveDir).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '清除筛选' }));
    expect(props.onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('hides chips and the clear entry when no filter is active', () => {
    setup();
    expect(screen.queryByText('筛选：')).toBeNull();
    expect(screen.queryByRole('button', { name: '清除筛选' })).toBeNull();
  });

  it('syncs the input when the committed keyword is cleared from outside', async () => {
    const { rerender } = render(
      <FilterBar
        q="demo"
        onQChange={vi.fn()}
        agentName={null}
        dirLabel={null}
        hasFilters
        onClearFilters={vi.fn()}
        onRemoveAgent={vi.fn()}
        onRemoveDir={vi.fn()}
      />,
    );
    expect(input().value).toBe('demo');
    rerender(
      <FilterBar
        q=""
        onQChange={vi.fn()}
        agentName={null}
        dirLabel={null}
        hasFilters={false}
        onClearFilters={vi.fn()}
        onRemoveAgent={vi.fn()}
        onRemoveDir={vi.fn()}
      />,
    );
    expect(input().value).toBe('');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
  });

  it('does not re-trigger the query when the debounced value equals the committed one', async () => {
    const props = setup({ q: 'demo' });
    fireEvent.change(input(), { target: { value: 'demo' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(props.onQChange).not.toHaveBeenCalled();
  });
});
