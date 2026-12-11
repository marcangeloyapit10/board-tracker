import { AppError } from '../utils/errors.js';

export const LATE_PENALTY_RATE_PER_30_DAYS = 0.02;
export const DAYS_PER_PENALTY_PERIOD = 30;

/**
 * Validates and computes the late penalty for a rent bill synchronously.
 * Adds 2% of (baseRent + utilitiesFee) for every 30 full days past dueDate.
 *
 * @param {object} params
 * @param {number} params.baseRent
 * @param {number} [params.utilitiesFee=0]
 * @param {string} params.dueDate - YYYY-MM-DD
 * @param {Date} [params.asOfDate=new Date()]
 * @returns {number}
 */
export function calculateLatePenalty({
  baseRent,
  utilitiesFee = 0,
  dueDate,
  asOfDate = new Date(),
}) {
  if (typeof baseRent !== 'number' || Number.isNaN(baseRent) || baseRent < 0) {
    throw new AppError('Base rent must be a non-negative number.', 400);
  }
  if (typeof utilitiesFee !== 'number' || Number.isNaN(utilitiesFee) || utilitiesFee < 0) {
    throw new AppError('Utilities fee must be a non-negative number.', 400);
  }

  const due = new Date(`${dueDate}T00:00:00Z`);
  if (Number.isNaN(due.getTime())) {
    throw new AppError('Invalid due date format; expected YYYY-MM-DD.', 400);
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  const diffDays = Math.floor((asOfDate.getTime() - due.getTime()) / msPerDay);
  if (diffDays <= 0) {
    return 0;
  }

  const periodsLate = Math.max(1, Math.ceil(diffDays / DAYS_PER_PENALTY_PERIOD));
  const principal = baseRent + utilitiesFee;
  return Number((principal * LATE_PENALTY_RATE_PER_30_DAYS * periodsLate).toFixed(2));
}

/**
 * Computes total due, remaining balance, and canonical bill status.
 *
 * @param {object} params
 * @param {number} params.baseRent
 * @param {number} [params.utilitiesFee=0]
 * @param {number} [params.penalty=0]
 * @param {number} [params.amountPaid=0]
 * @param {boolean} [params.isOverdue=false]
 * @returns {{ totalDue: number, balanceDue: number, status: string }}
 */
export function calculateRentSummary({
  baseRent,
  utilitiesFee = 0,
  penalty = 0,
  amountPaid = 0,
  isOverdue = false,
}) {
  if (baseRent < 0 || utilitiesFee < 0 || penalty < 0 || amountPaid < 0) {
    throw new AppError('Rent, fees, penalty, and paid amounts cannot be negative.', 400);
  }

  const totalDue = Number((baseRent + utilitiesFee + penalty).toFixed(2));
  const balanceDue = Number(Math.max(0, totalDue - amountPaid).toFixed(2));

  let status = 'unpaid';
  if (balanceDue === 0) {
    status = 'paid';
  } else if (amountPaid > 0) {
    status = 'partial';
  } else if (isOverdue) {
    status = 'overdue';
  }

  return { totalDue, balanceDue, status };
}

/**
 * Aggregates rent bills by status and computes collection totals.
 * Demonstrates array iteration, reduce, and Object.entries().
 *
 * @param {Array<object>} bills
 * @returns {object}
 */
export function summarizeBillsByStatus(bills) {
  if (!Array.isArray(bills)) {
    throw new AppError('Bills input must be an array.', 400);
  }

  const initialCounts = { paid: 0, partial: 0, overdue: 0, unpaid: 0 };
  let totalBilled = 0;
  let totalCollected = 0;
  let totalOutstanding = 0;

  for (const bill of bills) {
    const total = Number(bill.base_rent || 0) + Number(bill.utilities_fee || 0) + Number(bill.penalty || 0);
    const paid = Number(bill.amount_paid || 0);
    const balance = Math.max(0, total - paid);

    totalBilled += total;
    totalCollected += paid;
    totalOutstanding += balance;

    if (Object.hasOwn(initialCounts, bill.status)) {
      initialCounts[bill.status] += 1;
    }
  }

  const statusBreakdown = Object.entries(initialCounts).map(([status, count]) => ({
    status,
    count,
  }));

  return {
    totalBills: bills.length,
    totalBilled: Number(totalBilled.toFixed(2)),
    totalCollected: Number(totalCollected.toFixed(2)),
    totalOutstanding: Number(totalOutstanding.toFixed(2)),
    counts: initialCounts,
    statusBreakdown,
  };
}
