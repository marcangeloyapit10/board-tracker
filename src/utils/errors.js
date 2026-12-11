/**
 * Custom operational error class for consistent REST API JSON error responses.
 */
export class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message.
   * @param {number} [statusCode=400] - HTTP status code.
   */
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

/**
 * Wraps an async Express route handler so rejected Promises flow to error middleware.
 * @param {Function} fn - Async controller function (req, res, next).
 * @returns {Function} Wrapped Express middleware.
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
