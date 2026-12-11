import { execute, queryOne } from '../db/database.js';
import { PSU_CAMPUSES } from '../db/seed.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { hashPassword, signToken, verifyPassword } from '../utils/cryptoHelper.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { requireNonEmptyString, requireValidEmail } from '../utils/validators.js';

export const register = asyncHandler(async (req, res) => {
  const fullName = requireNonEmptyString(req.body.full_name, 'Full name', 2);
  const email = requireValidEmail(req.body.email);
  const password = requireNonEmptyString(req.body.password, 'Password', 6);
  const phone = requireNonEmptyString(req.body.phone, 'Phone number', 7);
  const role = req.body.role === 'landlord' ? 'landlord' : 'tenant';
  const campus = PSU_CAMPUSES[req.body.campus] ? req.body.campus : 'PSU Lingayen';

  if (req.body.role && !['tenant', 'landlord'].includes(req.body.role)) {
    throw new AppError('Role must be either tenant or landlord.', 400);
  }

  const existing = queryOne('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    throw new AppError('An account with that email already exists.', 409);
  }

  const passwordHash = hashPassword(password);
  const result = execute(
    `INSERT INTO users (full_name, email, password_hash, role, phone, campus)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [fullName, email, passwordHash, role, phone, campus]
  );

  const user = queryOne(
    'SELECT id, full_name, email, role, phone, campus, created_at FROM users WHERE id = ?',
    [result.lastInsertRowid]
  );
  const token = signToken({ id: user.id, role: user.role, email: user.email });
  logAuditEvent('USER_REGISTERED', `${user.role} ${user.email} registered`);

  res.status(201).json({ user, token });
});

export const login = asyncHandler(async (req, res) => {
  const email = requireValidEmail(req.body.email);
  const password = requireNonEmptyString(req.body.password, 'Password', 1);

  const userRecord = queryOne('SELECT * FROM users WHERE email = ?', [email]);
  if (!userRecord || !verifyPassword(password, userRecord.password_hash)) {
    throw new AppError('Invalid email or password.', 401);
  }

  const { password_hash: _removed, ...user } = userRecord;
  const token = signToken({ id: user.id, role: user.role, email: user.email });
  logAuditEvent('USER_LOGIN', `${user.role} ${user.email} signed in`);

  res.json({ user, token });
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});
