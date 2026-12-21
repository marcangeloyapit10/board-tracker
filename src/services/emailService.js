import { execute, queryAll } from '../db/database.js';
import { logAuditEvent } from '../utils/auditLogger.js';

function getFromEmail() {
  return process.env.EMAIL_FROM || 'BoardTrack PSU <onboarding@resend.dev>';
}

/**
 * Sends a booking approval email to the tenant via Resend, Brevo, or Sandbox Outbox.
 * Never throws on external email outages so the booking workflow completes cleanly.
 *
 * @param {object} params
 * @param {string} params.toEmail
 * @param {string} params.tenantName
 * @param {string} params.houseName
 * @param {string} params.roomNumber
 * @param {string} params.moveInDate
 * @param {string} params.status
 * @returns {Promise<{ sent: boolean, provider: string, status: string, externalId?: string, warning?: string }>}
 */
export async function sendBookingApprovalEmail({
  toEmail,
  tenantName,
  houseName,
  roomNumber,
  moveInDate,
  status,
}) {
  const subject = `Booking ${status === 'active' ? 'Confirmed & Active' : 'Approved'}: ${houseName} (Room ${roomNumber})`;
  const textBody = [
    `Hi ${tenantName},`,
    '',
    `Great news! Your boarding house booking at ${houseName} (Room ${roomNumber}) has been ${status} by the landlord.`,
    `Scheduled Move-In Date: ${moveInDate}`,
    '',
    'You can now view your room details, monthly rent schedule, and chat with your landlord inside BoardTrack PSU.',
    '',
    '— BoardTrack PSU',
  ].join('\n');

  let provider = 'sandbox-outbox';
  let deliveryStatus = 'sent';
  let externalId = `EMAIL-${Date.now()}`;
  let warning;

  try {
    if (process.env.RESEND_API_KEY) {
      provider = 'resend';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: getFromEmail(),
          to: [toEmail],
          subject,
          text: textBody,
        }),
        signal: AbortSignal.timeout(5000),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || `Resend returned ${res.status}`);
      }
      externalId = json.id || externalId;
    } else if (process.env.BREVO_API_KEY) {
      provider = 'brevo';
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'BoardTrack PSU', email: getFromEmail().replace(/.*<|>/g, '') },
          to: [{ email: toEmail, name: tenantName }],
          subject,
          textContent: textBody,
        }),
        signal: AbortSignal.timeout(5000),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.message || `Brevo returned ${res.status}`);
      }
      externalId = json.messageId || externalId;
    }
  } catch (err) {
    deliveryStatus = 'failed';
    warning = `Email delivery failed (${err.message}); logged locally.`;
  }

  execute(
    `INSERT INTO email_logs (to_email, subject, body, provider, status, external_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [toEmail, subject, textBody, provider, deliveryStatus, externalId]
  );

  logAuditEvent('EMAIL_NOTIFICATION', `${provider} (${deliveryStatus}) -> ${toEmail}: ${subject}`);

  return {
    sent: deliveryStatus === 'sent',
    provider,
    status: deliveryStatus,
    externalId,
    warning,
  };
}

export function listEmailLogsForUser(email) {
  return queryAll(
    'SELECT * FROM email_logs WHERE to_email = ? ORDER BY id DESC LIMIT 20',
    [email]
  );
}
