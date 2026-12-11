import { execute, queryAll, queryOne } from '../db/database.js';
import { exportBillsToCsv } from '../services/exportService.js';
import {
  calculateLatePenalty,
  calculateRentSummary,
  summarizeBillsByStatus,
} from '../services/rentCalculator.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  requireDateString,
  requireMonthString,
  requireNonNegativeNumber,
  requirePositiveNumber,
} from '../utils/validators.js';

function getVisibleBillsForUser(user) {
  if (user.role === 'tenant') {
    return queryAll(
      `SELECT rb.*, bh.name AS house_name, r.room_number, t.full_name AS tenant_name
       FROM rent_bills rb
       JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
       JOIN rooms r ON r.id = rb.room_id
       JOIN users t ON t.id = rb.tenant_id
       WHERE rb.tenant_id = ?
       ORDER BY rb.billing_month DESC, rb.id DESC`,
      [user.id]
    );
  }
  return queryAll(
    `SELECT rb.*, bh.name AS house_name, r.room_number, t.full_name AS tenant_name
     FROM rent_bills rb
     JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
     JOIN rooms r ON r.id = rb.room_id
     JOIN users t ON t.id = rb.tenant_id
     WHERE bh.landlord_id = ?
     ORDER BY rb.billing_month DESC, rb.id DESC`,
    [user.id]
  );
}

function enrichBill(bill) {
  const computedPenalty =
    bill.status === 'paid'
      ? Number(bill.penalty)
      : Math.max(
          Number(bill.penalty),
          calculateLatePenalty({
            baseRent: Number(bill.base_rent),
            utilitiesFee: Number(bill.utilities_fee),
            dueDate: bill.due_date,
          })
        );

  const isOverdue = computedPenalty > 0 || bill.status === 'overdue';
  const summary = calculateRentSummary({
    baseRent: Number(bill.base_rent),
    utilitiesFee: Number(bill.utilities_fee),
    penalty: computedPenalty,
    amountPaid: Number(bill.amount_paid),
    isOverdue,
  });

  return {
    ...bill,
    penalty: computedPenalty,
    total_due: summary.totalDue,
    balance_due: summary.balanceDue,
    status: summary.status,
  };
}

export const listBills = asyncHandler(async (req, res) => {
  const rawBills = getVisibleBillsForUser(req.user);
  const bills = rawBills.map(enrichBill);
  const summary = summarizeBillsByStatus(bills);
  res.json({ bills, summary });
});

export const createBill = asyncHandler(async (req, res) => {
  const bookingId = Number(req.body.booking_id);
  const billingMonth = requireMonthString(req.body.billing_month, 'Billing month');
  const dueDate = requireDateString(req.body.due_date, 'Due date');

  const booking = queryOne(
    `SELECT b.*, bh.landlord_id, r.monthly_rent, r.utilities_fee
     FROM bookings b
     JOIN boarding_houses bh ON bh.id = b.boarding_house_id
     JOIN rooms r ON r.id = b.room_id
     WHERE b.id = ?`,
    [bookingId]
  );

  if (!booking) {
    throw new AppError('Booking not found.', 404);
  }
  if (Number(booking.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only issue rent bills for your own properties.', 403);
  }

  const baseRent =
    req.body.base_rent !== undefined
      ? requirePositiveNumber(req.body.base_rent, 'Base rent')
      : Number(booking.monthly_rent);
  const utilitiesFee =
    req.body.utilities_fee !== undefined
      ? requireNonNegativeNumber(req.body.utilities_fee, 'Utilities fee')
      : Number(booking.utilities_fee);

  const duplicate = queryOne(
    'SELECT id FROM rent_bills WHERE booking_id = ? AND billing_month = ?',
    [bookingId, billingMonth]
  );
  if (duplicate) {
    throw new AppError(`A bill for ${billingMonth} already exists for this booking.`, 409);
  }

  const insertRes = execute(
    `INSERT INTO rent_bills (
      booking_id, tenant_id, boarding_house_id, room_id, billing_month,
      due_date, base_rent, utilities_fee, penalty, amount_paid, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'unpaid')`,
    [
      booking.id,
      booking.tenant_id,
      booking.boarding_house_id,
      booking.room_id,
      billingMonth,
      dueDate,
      baseRent,
      utilitiesFee,
    ]
  );

  const bill = queryOne('SELECT * FROM rent_bills WHERE id = ?', [insertRes.lastInsertRowid]);
  logAuditEvent('BILL_CREATED', `Landlord #${req.user.id} issued bill #${bill.id}`);
  res.status(201).json({ bill: enrichBill(bill) });
});

export const updateBill = asyncHandler(async (req, res) => {
  const billId = Number(req.params.id);
  const bill = queryOne(
    `SELECT rb.*, bh.landlord_id
     FROM rent_bills rb
     JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
     WHERE rb.id = ?`,
    [billId]
  );

  if (!bill) {
    throw new AppError('Rent bill not found.', 404);
  }
  if (Number(bill.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only update rent bills for your own properties.', 403);
  }
  if (bill.status === 'paid') {
    throw new AppError('Paid bills cannot be modified.', 400);
  }

  const baseRent =
    req.body.base_rent !== undefined
      ? requirePositiveNumber(req.body.base_rent, 'Base rent')
      : Number(bill.base_rent);
  const utilitiesFee =
    req.body.utilities_fee !== undefined
      ? requireNonNegativeNumber(req.body.utilities_fee, 'Utilities fee')
      : Number(bill.utilities_fee);
  const dueDate = req.body.due_date
    ? requireDateString(req.body.due_date, 'Due date')
    : bill.due_date;

  execute(
    `UPDATE rent_bills
     SET base_rent = ?, utilities_fee = ?, due_date = ?, updated_at = datetime('now')
     WHERE id = ?`,
    [baseRent, utilitiesFee, dueDate, billId]
  );

  const updated = queryOne('SELECT * FROM rent_bills WHERE id = ?', [billId]);
  res.json({ bill: enrichBill(updated) });
});

export const deleteBill = asyncHandler(async (req, res) => {
  const billId = Number(req.params.id);
  const bill = queryOne(
    `SELECT rb.*, bh.landlord_id
     FROM rent_bills rb
     JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
     WHERE rb.id = ?`,
    [billId]
  );

  if (!bill) {
    throw new AppError('Rent bill not found.', 404);
  }
  if (Number(bill.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only delete rent bills for your own properties.', 403);
  }
  if (Number(bill.amount_paid) > 0) {
    throw new AppError('Cannot delete a bill that already has payments recorded.', 400);
  }

  execute('DELETE FROM rent_bills WHERE id = ?', [billId]);
  res.status(204).send();
});

export const exportCsv = asyncHandler(async (req, res) => {
  const bills = getVisibleBillsForUser(req.user).map(enrichBill);
  const { csv } = await exportBillsToCsv(bills, `${req.user.role}-${req.user.id}`);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="boardtrack-rent-ledger.csv"');
  res.send(csv);
});
