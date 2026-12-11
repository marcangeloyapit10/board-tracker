import { AppError } from './errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

export function requireNonEmptyString(value, fieldName, minLen = 1) {
  if (typeof value !== 'string' || value.trim().length < minLen) {
    throw new AppError(`${fieldName} must be at least ${minLen} character(s).`, 400);
  }
  return value.trim();
}

export function requireValidEmail(email) {
  const cleaned = requireNonEmptyString(email, 'Email', 5).toLowerCase();
  if (!EMAIL_RE.test(cleaned)) {
    throw new AppError('Please enter a valid email address.', 400);
  }
  return cleaned;
}

export function requirePositiveNumber(value, fieldName) {
  const num = Number(value);
  if (Number.isNaN(num) || num <= 0) {
    throw new AppError(`${fieldName} must be a positive number.`, 400);
  }
  return num;
}

export function requireNonNegativeNumber(value, fieldName, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (Number.isNaN(num) || num < 0) {
    throw new AppError(`${fieldName} must be zero or greater.`, 400);
  }
  return num;
}

export function requireDateString(value, fieldName) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) {
    throw new AppError(`${fieldName} must be in YYYY-MM-DD format.`, 400);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`${fieldName} is not a valid calendar date.`, 400);
  }
  return value;
}

export function requireMonthString(value, fieldName) {
  if (typeof value !== 'string' || !MONTH_RE.test(value)) {
    throw new AppError(`${fieldName} must be in YYYY-MM format.`, 400);
  }
  return value;
}
