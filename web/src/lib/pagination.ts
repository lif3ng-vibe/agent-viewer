/**
 * Pagination constants and pure cursor logic (design D7).
 *
 * The backend has no total counts: the list ends when a page returns fewer
 * rows than `limit`; the detail ends when `hasMore` is false. F-3 additionally
 * requires a stall guard — a detail page whose `nextOffset` does not advance
 * past the offset we requested must stop pagination instead of looping.
 */
import type { SessionDetail } from './types';

export const LIST_PAGE_SIZE = 100;
export const DETAIL_PAGE_SIZE = 50;

/**
 * Next list offset given the sizes of the loaded pages.
 *  - no pages loaded yet      → 0 (first page)
 *  - last page short / empty  → null (reached the end, AC-F2.6)
 */
export function nextListOffset(pageSizes: number[], limit: number): number | null {
  const last = pageSizes.at(-1);
  if (last === undefined) return 0;
  if (last < limit) return null;
  return pageSizes.reduce((sum, size) => sum + size, 0);
}

export type DetailStopReason = 'no-more' | 'stalled';

export interface DetailAdvance {
  /** Offset for the next request; null = stop loading. */
  offset: number | null;
  stopReason?: DetailStopReason;
}

/**
 * Decide the next detail offset from a fetched page.
 *  - `hasMore: false`                          → stop ('no-more')
 *  - `nextOffset <= requestedOffset` (F-3)     → stop ('stalled')
 *  - otherwise continue at `nextOffset`
 */
export function nextDetailOffset(requestedOffset: number, page: SessionDetail): DetailAdvance {
  if (!page.hasMore) return { offset: null, stopReason: 'no-more' };
  const { nextOffset } = page;
  if (!Number.isInteger(nextOffset) || nextOffset <= requestedOffset) {
    return { offset: null, stopReason: 'stalled' };
  }
  return { offset: nextOffset };
}

/**
 * True when a list page means "end of data": fewer rows than requested.
 * An empty page at offset > 0 is the end, not an error (design §4.2 rule 3).
 */
export function isListEnd(pageSize: number, limit: number): boolean {
  return pageSize < limit;
}
