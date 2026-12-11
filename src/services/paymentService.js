import { execute, queryOne, runInTransaction } from '../db/database.js';
import { AppError } from '../utils/errors.js';
import { computeWebhookSignature, generateReceiptNumber } from '../utils/cryptoHelper.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { calculateRentSummary } from './rentCalculator.js';

function getWebhookSecret() {
  return process.env.PAYMENT_WEBHOOK_SECRET || 'boardtrack-sandbox-webhook-secret';
}

/**
 * Determines which payment gateway mode is configured via environment variables.
 * Never exposes secret keys to the client.
 */
export function getGatewayStatus() {
  if (process.env.XENDIT_SECRET_KEY) {
    return {
      enabled: true,
      mode: 'test',
      provider: 'Xendit (Test Mode)',
      message: 'Test mode: uses Xendit test environment. No real money moves.',
    };
  }
  if (process.env.STRIPE_SECRET_KEY) {
    return {
      enabled: true,
      mode: 'test',
      provider: 'Stripe (Test Mode)',
      message: 'Test mode: uses Stripe test environment. Never enter a real card number.',
    };
  }
  return {
    enabled: true,
    mode: 'sandbox-simulator',
    provider: 'BoardTrack Sandbox Checkout (HMAC-verified Webhook)',
    message: 'Sandbox test mode: simulates hosted GCash/QR Ph/Card checkout. No real money moves.',
  };
}

/**
 * Creates an online test checkout session for a rent bill.
 * Always computes the amount due from the database, never trusting client amounts.
 *
 * @param {{ billId: number, tenantId: number, baseUrl: string }} params
 * @returns {Promise<object>}
 */
export async function createOnlineCheckout({ billId, tenantId, baseUrl }) {
  const bill = queryOne(
    `SELECT rb.*, bh.name AS house_name, r.room_number, u.email AS tenant_email, u.full_name AS tenant_name
     FROM rent_bills rb
     JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
     JOIN rooms r ON r.id = rb.room_id
     JOIN users u ON u.id = rb.tenant_id
     WHERE rb.id = ?`,
    [billId]
  );

  if (!bill) {
    throw new AppError('Rent bill not found.', 404);
  }
  if (Number(bill.tenant_id) !== Number(tenantId)) {
    throw new AppError('You can only pay your own rent bills.', 403);
  }

  const summary = calculateRentSummary({
    baseRent: Number(bill.base_rent),
    utilitiesFee: Number(bill.utilities_fee),
    penalty: Number(bill.penalty),
    amountPaid: Number(bill.amount_paid),
    isOverdue: bill.status === 'overdue',
  });

  if (summary.balanceDue <= 0) {
    throw new AppError('This rent bill is already paid in full.', 409);
  }

  const externalId = `BT-${bill.id}-${Date.now()}`;
  const description = `${bill.house_name} Room ${bill.room_number} (${bill.billing_month}) [TEST MODE]`;
  const gateway = getGatewayStatus();

  let checkoutUrl = `${baseUrl}/sandbox-checkout.html?externalId=${encodeURIComponent(externalId)}&amount=${summary.balanceDue}&desc=${encodeURIComponent(description)}`;
  let providerName = 'sandbox';

  // Real Xendit Test API integration when XENDIT_SECRET_KEY is configured
  if (process.env.XENDIT_SECRET_KEY) {
    providerName = 'xendit';
    const authHeader = Buffer.from(`${process.env.XENDIT_SECRET_KEY}:`).toString('base64');
    const res = await fetch('https://api.xendit.co/v2/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        external_id: externalId,
        amount: summary.balanceDue,
        payer_email: bill.tenant_email,
        description,
        currency: 'PHP',
        success_redirect_url: `${baseUrl}/?payment=success&ref=${externalId}`,
        failure_redirect_url: `${baseUrl}/?payment=failed&ref=${externalId}`,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      throw new AppError(`Xendit test checkout error (${res.status}).`, 502);
    }
    const invoice = await res.json();
    checkoutUrl = invoice.invoice_url;
  } else if (process.env.STRIPE_SECRET_KEY) {
    providerName = 'stripe';
    const form = new URLSearchParams({
      mode: 'payment',
      'line_items[0][price_data][currency]': 'php',
      'line_items[0][price_data][product_data][name]': description,
      'line_items[0][price_data][unit_amount]': String(Math.round(summary.balanceDue * 100)),
      'line_items[0][quantity]': '1',
      success_url: `${baseUrl}/?payment=success&ref=${externalId}`,
      cancel_url: `${baseUrl}/?payment=cancelled&ref=${externalId}`,
      client_reference_id: externalId,
    });
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      throw new AppError(`Stripe test checkout error (${res.status}).`, 502);
    }
    const session = await res.json();
    checkoutUrl = session.url;
  }

  const sandboxToken =
    providerName === 'sandbox'
      ? computeWebhookSignature(externalId, getWebhookSecret())
      : undefined;

  if (providerName === 'sandbox' && sandboxToken) {
    checkoutUrl += `&sig=${encodeURIComponent(sandboxToken)}`;
  }

  const insertRes = execute(
    `INSERT INTO payments (
      bill_id, tenant_id, amount, method, provider, external_id, checkout_url, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [bill.id, tenantId, summary.balanceDue, 'online', providerName, externalId, checkoutUrl]
  );

  logAuditEvent('CHECKOUT_CREATED', `Created ${providerName} checkout ${externalId} for bill #${bill.id}`);

  return {
    paymentId: insertRes.lastInsertRowid,
    externalId,
    amount: summary.balanceDue,
    provider: gateway.provider,
    mode: gateway.mode,
    checkoutUrl,
    sandboxToken,
  };
}

/**
 * Verifies the webhook signature and updates the payment & rent bill in a transaction.
 *
 * @param {object} params
 * @param {object} params.body
 * @param {string} params.rawBody
 * @param {object} params.headers
 * @returns {object}
 */
export function processPaymentWebhook({ body, rawBody, headers }) {
  const externalId = body.external_id || body.data?.object?.client_reference_id;
  if (!externalId) {
    throw new AppError('Webhook payload missing external_id.', 400);
  }

  const payment = queryOne('SELECT * FROM payments WHERE external_id = ?', [externalId]);
  if (!payment) {
    throw new AppError(`Payment with external_id ${externalId} not found.`, 404);
  }

  // Verify signature before trusting any payment status update
  if (payment.provider === 'xendit') {
    const token = headers['x-callback-token'];
    if (!process.env.XENDIT_CALLBACK_TOKEN || token !== process.env.XENDIT_CALLBACK_TOKEN) {
      throw new AppError('Invalid Xendit webhook callback token.', 401);
    }
  } else {
    const providedSig = headers['x-boardtrack-signature'];
    const expectedSig = computeWebhookSignature(externalId, getWebhookSecret());
    if (!providedSig || providedSig !== expectedSig) {
      throw new AppError('Invalid payment webhook signature.', 401);
    }
  }

  const incomingStatus = String(body.status || '').toUpperCase();
  const channel = String(body.channel || body.payment_method || 'GCASH').toUpperCase();

  if (payment.status === 'paid') {
    return { alreadyProcessed: true, payment };
  }

  if (incomingStatus === 'FAILED' || incomingStatus === 'CANCELLED' || incomingStatus === 'EXPIRED') {
    const mapped = incomingStatus === 'CANCELLED' ? 'cancelled' : 'failed';
    execute(
      `UPDATE payments SET status = ?, channel = ?, updated_at = datetime('now') WHERE id = ?`,
      [mapped, channel, payment.id]
    );
    logAuditEvent('PAYMENT_FAILED', `Payment ${externalId} marked ${mapped}`);
    return { updated: true, status: mapped, externalId };
  }

  if (incomingStatus !== 'PAID' && incomingStatus !== 'SETTLED') {
    throw new AppError(`Unsupported webhook payment status: ${body.status}`, 400);
  }

  const receiptNo = generateReceiptNumber();
  const paidAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

  const result = runInTransaction(() => {
    execute(
      `UPDATE payments
       SET status = 'paid', receipt_no = ?, channel = ?, paid_at = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [receiptNo, channel, paidAt, payment.id]
    );

    const bill = queryOne('SELECT * FROM rent_bills WHERE id = ?', [payment.bill_id]);
    const newPaidAmount = Number((Number(bill.amount_paid) + Number(payment.amount)).toFixed(2));
    const summary = calculateRentSummary({
      baseRent: Number(bill.base_rent),
      utilitiesFee: Number(bill.utilities_fee),
      penalty: Number(bill.penalty),
      amountPaid: newPaidAmount,
      isOverdue: bill.status === 'overdue',
    });

    execute(
      `UPDATE rent_bills
       SET amount_paid = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [newPaidAmount, summary.status, bill.id]
    );

    return {
      receiptNo,
      billStatus: summary.status,
      amountPaid: newPaidAmount,
    };
  });

  logAuditEvent('PAYMENT_PAID', `Payment ${externalId} confirmed via webhook; receipt ${result.receiptNo}`);
  return {
    updated: true,
    status: 'paid',
    externalId,
    receiptNo: result.receiptNo,
    billStatus: result.billStatus,
  };
}
