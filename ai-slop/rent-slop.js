// UNREVIEWED AI SLOP VERSION — kept intentionally in ai-slop/ for Section 8 comparison.
// Problems: hardcoded secret, no input validation, silently accepts negative rent, returns NaN on bad dates.

export const HARDCODED_API_KEY = 'sk_live_fake_hardcoded_secret_do_not_ship';

export function calculateLatePenalty({ baseRent, utilitiesFee = 0, dueDate }) {
  // Missing validation: negative baseRent or invalid dueDate silently produces wrong/NaN results!
  const diff = Date.now() - new Date(dueDate).getTime();
  if (diff > 0) {
    return (baseRent + utilitiesFee) * 0.02; // Fails to scale by 30-day periods and ignores negative inputs
  }
  return 0;
}

export function calculateRentSummary({ baseRent, utilitiesFee = 0, penalty = 0, amountPaid = 0 }) {
  // Missing negative guards & returns wrong status when balance > 0
  const totalDue = baseRent + utilitiesFee + penalty;
  const balanceDue = totalDue - amountPaid;
  return {
    totalDue,
    balanceDue,
    status: balanceDue <= 0 ? 'paid' : 'unpaid', // Never handles 'partial' or 'overdue'
  };
}
