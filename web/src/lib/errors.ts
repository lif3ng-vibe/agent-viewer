/**
 * Frontend error taxonomy (design D9). Three failure classes, each mapped to a
 * distinct user-facing state in StatusPanel:
 *  - NetworkError  → 服务不可达 (fetch itself failed)
 *  - ApiError      → 接口错误 (HTTP non-2xx, message from the `{ error }` body)
 *  - ParseError    → 解析失败 (2xx but the body does not match the contract)
 */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export class NetworkError extends Error {
  constructor(message = '无法连接本地服务', options?: { cause?: unknown }) {
    super(message);
    this.name = 'NetworkError';
    if (options?.cause !== undefined) this.cause = options.cause;
  }
}

export class ParseError extends Error {
  constructor(message = '响应格式异常（与接口契约不符）') {
    super(message);
    this.name = 'ParseError';
  }
}

/** True when the error is a request abort (expected cancellation, not a failure). */
export function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

export type DataStatus = 'loading' | 'ready' | 'error' | 'unreachable' | 'parseError';

/**
 * Map a thrown failure to (status, user message) for the state machine
 * (design D9). The field is named `errorMessage` to spread directly into the
 * hook state shapes.
 */
export function classifyFailure(err: unknown): { status: DataStatus; errorMessage: string } {
  if (err instanceof ApiError) return { status: 'error', errorMessage: err.message };
  if (err instanceof NetworkError) return { status: 'unreachable', errorMessage: err.message };
  if (err instanceof ParseError) return { status: 'parseError', errorMessage: err.message };
  return { status: 'error', errorMessage: err instanceof Error ? err.message : String(err) };
}
