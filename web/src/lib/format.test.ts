import { describe, expect, it } from 'vitest';

import { formatBytes, formatDateTime, formatMessageCount, formatRelativeTime, placeholderWhenEmpty } from './format';

describe('formatDateTime', () => {
  it('formats an ISO timestamp in the local zone', () => {
    const iso = '2026-12-11T09:00:01.000Z';
    const formatted = formatDateTime(iso);
    // Deterministic assertions that do not depend on the sandbox timezone:
    expect(formatted).toMatch(/^2026\/12\/11 \d{2}:\d{2}$/);
    expect(formatted).toContain('2026/12/11');
  });

  it('returns "" for empty and invalid input (K12)', () => {
    expect(formatDateTime('')).toBe('');
    expect(formatDateTime('not-a-date')).toBe('');
  });
});

describe('formatRelativeTime', () => {
  const now = Date.parse('2026-12-11T12:00:00.000Z');

  it('labels recent deltas in Chinese', () => {
    expect(formatRelativeTime('2026-12-11T11:59:30.000Z', now)).toBe('刚刚');
    expect(formatRelativeTime('2026-12-11T11:30:00.000Z', now)).toBe('30 分钟前');
    expect(formatRelativeTime('2026-12-11T09:00:00.000Z', now)).toBe('3 小时前');
    expect(formatRelativeTime('2026-12-10T12:00:00.000Z', now)).toBe('1 天前');
  });

  it('handles empty/invalid/future input', () => {
    expect(formatRelativeTime('', now)).toBe('');
    expect(formatRelativeTime('nope', now)).toBe('');
    expect(formatRelativeTime('2026-12-11T12:00:01.000Z', now)).toBe('刚刚');
  });
});

describe('formatBytes / formatMessageCount / placeholderWhenEmpty', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(Number.NaN)).toBe('-');
  });

  it('formats counts and placeholders', () => {
    expect(formatMessageCount(12)).toBe('12 条');
    expect(placeholderWhenEmpty('', '（无输出）')).toBe('（无输出）');
    expect(placeholderWhenEmpty('real output', '（无输出）')).toBe('real output');
  });
});
