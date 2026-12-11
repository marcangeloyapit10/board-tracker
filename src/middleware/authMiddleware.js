import { queryOne } from '../db/database.js';
import { verifyToken } from '../utils/cryptoHelper.js';
import { AppError } from '../utils/errors.js';

/**
 * Verifies the Bearer JWT token and loads the active user into req.user.
 */
export function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const token = bearerToken || queryToken;

  if (!token) {
    return next(new AppError('Authentication required. Please sign in.', 401));
  }

  const decoded = verifyToken(token);
  if (!decoded || !decoded.id) {
    return next(new AppError('Invalid or expired session token.', 401));
  }

  const user = queryOne(
    'SELECT id, full_name, email, role, phone, campus, created_at FROM users WHERE id = ?',
    [decoded.id]
  );

  if (!user) {
    return next(new AppError('Account no longer exists.', 401));
  }

  req.user = user;
  next();
}

/**
 * Role-based access control middleware.
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(`Access denied. Required role: ${allowedRoles.join(' or ')}.`, 403)
      );
    }
    next();
  };
}
