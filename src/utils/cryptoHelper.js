import crypto from 'node:crypto';

const getJwtSecret = () =>
  process.env.JWT_SECRET || 'boardtrack-psu-dev-secret-do-not-use-in-prod';

/**
 * Hashes a plaintext password using scrypt with a random 16-byte salt.
 * Synchronous helper suitable for seed scripts and controlled auth checks.
 * @param {string} password
 * @returns {string} Stored format "salt:derivedHex"
 */
export function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored "salt:hash" string in constant time.
 * @param {string} password
 * @param {string} storedHash
 * @returns {boolean}
 */
export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

/**
 * Signs a compact HMAC-SHA256 JWT token using Node built-in crypto.
 * @param {object} payload
 * @param {number} [expiresInSeconds=86400]
 * @returns {string}
 */
export function signToken(payload, expiresInSeconds = 86400) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

/**
 * Verifies an HMAC-SHA256 JWT token and returns the decoded payload or null.
 * @param {string} token
 * @returns {object|null}
 */
export function verifyToken(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, signature] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getJwtSecret())
      .update(`${header}.${body}`)
      .digest('base64url');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Generates an Official Receipt number (e.g. OR-20261208-A7F3C2).
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function generateReceiptNumber(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `OR-${y}${m}${d}-${code}`;
}

/**
 * Signs or verifies a payment webhook payload using HMAC-SHA256.
 * @param {string} rawBody
 * @param {string} secret
 * @returns {string}
 */
export function computeWebhookSignature(rawBody, secret) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}
