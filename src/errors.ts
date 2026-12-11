/**
 * Error types that the HTTP layer maps to response codes.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class NotFoundError extends ApiError {
  constructor(message: string) {
    super(404, message);
    this.name = 'NotFoundError';
  }
}

export class BadRequestError extends ApiError {
  constructor(message: string) {
    super(400, message);
    this.name = 'BadRequestError';
  }
}

/**
 * Thrown when a session file cannot be interpreted at all (Codex
 * experimental path): the session is skipped from listings and a detail
 * request maps to 404.
 */
export class SessionParseError extends ApiError {
  constructor(message: string) {
    super(404, message);
    this.name = 'SessionParseError';
  }
}
