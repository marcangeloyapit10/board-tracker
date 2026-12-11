import { execute, queryAll, queryOne, runInTransaction } from '../db/database.js';
import {
  createOnlineCheckout,
  getGatewayStatus,
  processPaymentWebhook,
} from '../services/paymentService.js';
import { calculateRentSummary } from '../services/rentCalculator.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { generateReceiptNumber } from '../utils/cryptoHelper.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { requirePositiveNumber } from '../utils/validators.js';

export const getOnlineStatus = asyncHandler(async (_req, res) => {
  res.json(getGatewayStatus());
});

export const listPayments = asyncHandler(async (req, res) => {
  let payments;
  if (req.user.role === 'tenant') {
    payments = queryAll(
      `SELECT p.*, rb.billing_month, bh.name AS house_name, r.room_number
       FROM payments p
       JOIN rent_bills rb ON rb.id = p.bill_id
       JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
       JOIN rooms r ON r.id = rb.room_id
       WHERE p.tenant_id = ?
       ORDER BY p.id DESC`,
      [req.user.id]
    );
  } else {
    payments = queryAll(
      `SELECT p.*, rb.billing_month, bh.name AS house_name, r.room_number,
              t.full_name AS tenant_name
       FROM payments p
       JOIN rent_bills rb ON rb.id = p.bill_id
       JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
       JOIN rooms r ON r.id = rb.room_id
       JOIN users t ON t.id = p.tenant_id
       WHERE bh.landlord_id = ?
       ORDER BY p.id DESC`,
      [req.user.id]
    );
  }

  res.json({ payments });
});

export const startOnlineCheckout = asyncHandler(async (req, res) => {
  const billId = Number(req.body.bill_id);
  if (!billId || Number.isNaN(billId)) {
    throw new AppError('Valid bill_id is required.', 400);
  }

  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const session = await createOnlineCheckout({
    billId,
    tenantId: req.user.id,
    baseUrl,
  });

  res.status(201).json(session);
});

export const recordCashPayment = asyncHandler(async (req, res) => {
  const billId = Number(req.body.bill_id);
  const amount = requirePositiveNumber(req.body.amount, 'Payment amount');
  const method = ['cash', 'gcash'].includes(req.body.method) ? req.body.method : 'cash';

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
    throw new AppError('Only the property landlord can record manual payments.', 403);
  }

  const beforeSummary = calculateRentSummary({
    baseRent: Number(bill.base_rent),
    utilitiesFee: Number(bill.utilities_fee),
    penalty: Number(bill.penalty),
    amountPaid: Number(bill.amount_paid),
    isOverdue: bill.status === 'overdue',
  });

  if (beforeSummary.balanceDue <= 0) {
    throw new AppError('This bill is already paid in full.', 409);
  }
  if (amount > beforeSummary.balanceDue) {
    throw new AppError(
      `Payment amount (${amount}) exceeds remaining balance (${beforeSummary.balanceDue}).`,
      400
    );
  }

  const receiptNo = generateReceiptNumber();
  const paidAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

  const payment = runInTransaction(() => {
    const newPaid = Number((Number(bill.amount_paid) + amount).toFixed(2));
    const afterSummary = calculateRentSummary({
      baseRent: Number(bill.base_rent),
      utilitiesFee: Number(bill.utilities_fee),
      penalty: Number(bill.penalty),
      amountPaid: newPaid,
      isOverdue: bill.status === 'overdue',
    });

    execute(
      "UPDATE rent_bills SET amount_paid = ?, status = ?, updated_at = datetime('now') WHERE id = ?",
      [newPaid, afterSummary.status, bill.id]
    );

    const insertRes = execute(
      `INSERT INTO payments (
        bill_id, tenant_id, receipt_no, amount, method, provider,
        external_id, channel, status, paid_at
      ) VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, 'paid', ?)`,
      [
        bill.id,
        bill.tenant_id,
        receiptNo,
        amount,
        method,
        `CASH-${bill.id}-${Date.now()}`,
        method.toUpperCase(),
        paidAt,
      ]
    );

    return queryOne('SELECT * FROM payments WHERE id = ?', [insertRes.lastInsertRowid]);
  });

  logAuditEvent('CASH_PAYMENT', `Landlord #${req.user.id} recorded ${method} ${receiptNo}`);
  res.status(201).json({ payment });
});

export const handleWebhook = asyncHandler(async (req, res) => {
  const rawBody = req.rawBody || JSON.stringify(req.body);
  const result = processPaymentWebhook({
    body: req.body,
    rawBody,
    headers: req.headers,
  });
  res.json(result);
});
