import { AppError } from '../utils/errors.js';

/**
 * 404 handler for unmatched API routes.
 */
export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
  });
}

/**
 * Centralized Express error-handling middleware.
 * Always returns one consistent JSON error shape: { "error": "..." }.
 */
export function errorHandler(err, _req, res, _next) {
  const statusCode = err instanceof AppError ? err.statusCode : err.status || 500;
  const message =
    statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error. Please try again later.'
      : err.message || 'Unexpected server error.';

  if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
    console.error('[Error]', err);
  }

  res.status(statusCode).json({ error: message });
}
