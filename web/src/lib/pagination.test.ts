import { describe, expect, it } from 'vitest';

import { buildSessionsQuery } from './api';
import { DETAIL_PAGE_SIZE, isListEnd, LIST_PAGE_SIZE, nextDetailOffset, nextListOffset } from './pagination';
import type { SessionDetail } from './types';

function detailOf(partial: Partial<SessionDetail>): SessionDetail {
  return {
    id: 'id',
    agentId: 'claude-code',
    workingDir: '/workspace/a',
    startTime: '',
    totalMessages: 100,
    messages: [],
    hasMore: true,
    nextOffset: 0,
    ...partial,
  };
}

describe('nextListOffset (AC-F2.6)', () => {
  it('starts at offset 0 when nothing is loaded', () => {
    expect(nextListOffset([], LIST_PAGE_SIZE)).toBe(0);
  });

  it('continues at the accumulated count while pages are full', () => {
    expect(nextListOffset([100], LIST_PAGE_SIZE)).toBe(100);
    expect(nextListOffset([100, 100], LIST_PAGE_SIZE)).toBe(200);
  });

  it('stops when the last page is shorter than the limit', () => {
    expect(nextListOffset([100, 37], LIST_PAGE_SIZE)).toBeNull();
  });

  it('treats an empty page (offset > 0) as the end, not an error', () => {
    expect(nextListOffset([100, 0], LIST_PAGE_SIZE)).toBeNull();
  });

  it('isListEnd mirrors the page-size comparison', () => {
    expect(isListEnd(100, 100)).toBe(false);
    expect(isListEnd(99, 100)).toBe(true);
    expect(isListEnd(0, 100)).toBe(true);
  });
});

describe('nextDetailOffset (AC-F3.7 / F-3 guard)', () => {
  it('continues at nextOffset when it advances', () => {
    const page = detailOf({ hasMore: true, nextOffset: 50 });
    expect(nextDetailOffset(0, page)).toEqual({ offset: 50 });
    expect(nextDetailOffset(50, detailOf({ hasMore: true, nextOffset: 100 }))).toEqual({ offset: 100 });
  });

  it('stops with no-more when hasMore is false', () => {
    const page = detailOf({ hasMore: false, nextOffset: 60 });
    expect(nextDetailOffset(0, page)).toEqual({ offset: null, stopReason: 'no-more' });
  });

  it('stops with stalled when nextOffset does not advance (F-3)', () => {
    const page = detailOf({ hasMore: true, nextOffset: 0 });
    expect(nextDetailOffset(0, page)).toEqual({ offset: null, stopReason: 'stalled' });
    const repeated = detailOf({ hasMore: true, nextOffset: 50 });
    expect(nextDetailOffset(50, repeated)).toEqual({ offset: null, stopReason: 'stalled' });
  });

  it('stops with stalled on a backwards or non-integer cursor', () => {
    expect(nextDetailOffset(50, detailOf({ hasMore: true, nextOffset: 30 }))).toEqual({
      offset: null,
      stopReason: 'stalled',
    });
    expect(nextDetailOffset(50, detailOf({ hasMore: true, nextOffset: Number.NaN }))).toEqual({
      offset: null,
      stopReason: 'stalled',
    });
  });

  it('uses the documented page sizes', () => {
    expect(LIST_PAGE_SIZE).toBe(100);
    expect(DETAIL_PAGE_SIZE).toBe(50);
  });
});

describe('buildSessionsQuery (F-3 hardening)', () => {
  it('always emits a limit >= 1', () => {
    expect(buildSessionsQuery({ offset: 0, limit: 0 })).toBe('offset=0&limit=1');
    expect(buildSessionsQuery({ offset: 0, limit: -5 })).toBe('offset=0&limit=1');
    expect(buildSessionsQuery({ offset: 0, limit: 100 })).toBe('offset=0&limit=100');
  });

  it('clamps a negative offset to 0 and encodes filter values', () => {
    const query = buildSessionsQuery({ agentId: 'codex', dirName: '2026/12/11', q: 'unit test', offset: -3, limit: 50 });
    const params = new URLSearchParams(query);
    expect(params.get('offset')).toBe('0');
    expect(params.get('limit')).toBe('50');
    expect(params.get('agentId')).toBe('codex');
    expect(params.get('dirName')).toBe('2026/12/11');
    expect(params.get('q')).toBe('unit test');
  });

  it('omits absent filters', () => {
    const params = new URLSearchParams(buildSessionsQuery({ offset: 20, limit: 10 }));
    expect(params.get('agentId')).toBeNull();
    expect(params.get('dirName')).toBeNull();
    expect(params.get('q')).toBeNull();
  });
});
