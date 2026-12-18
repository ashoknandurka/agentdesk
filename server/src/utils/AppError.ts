/**
 * An error we throw on purpose ("expected" errors): not found, forbidden, invalid input...
 * The error handler turns it into a clean JSON response with the right status code.
 * Any other thrown error is treated as a bug and answered with a generic 500.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AppError';
  }

  static notFound(message = 'Resource not found') {
    return new AppError(404, 'NOT_FOUND', message);
  }

  static tooManyRequests(message = 'Too many requests, please slow down') {
    return new AppError(429, 'RATE_LIMITED', message);
  }

  static serviceUnavailable(code: string, message: string, cause?: unknown) {
    return new AppError(503, code, message, { cause });
  }
}
