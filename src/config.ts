/**
 * Central constants (single source of truth for tunables).
 */

/** Default HTTP port (falls back to an ephemeral port when occupied). */
export const DEFAULT_PORT = 7432;

/** Host the server binds to — never 0.0.0.0 (security boundary, design §9). */
export const BIND_HOST = '127.0.0.1';

/**
 * Files larger than this are counted by estimation instead of a full stream
 * scan (`messageCountEstimated: true`). Injectable via ScanContext for tests.
 */
export const COUNT_ESTIMATE_THRESHOLD_BYTES = 50 * 1024 * 1024;

/** Lines sampled from a big file to derive the estimate and the summary. */
export const BIG_FILE_SAMPLE_LINES = 50;

/** Summary is truncated to the first N characters of the first user message. */
export const SUMMARY_MAX_CHARS = 100;

/** Default page size for the session list API. */
export const LIST_DEFAULT_LIMIT = 100;

/** Maximum page size accepted by the session list API. */
export const LIST_MAX_LIMIT = 500;

/** Default page size for the session detail API (design §7.5). */
export const DETAIL_DEFAULT_LIMIT = 50;

/** Maximum page size accepted by the session detail API. */
export const DETAIL_MAX_LIMIT = 500;
