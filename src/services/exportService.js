import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXPORT_DIR = path.resolve(__dirname, '../../logs');

/**
 * Formats rent bills into RFC-4180 CSV and persists an export snapshot asynchronously.
 * @param {Array<object>} bills
 * @param {string} userLabel
 * @returns {Promise<{ csv: string, filePath: string }>}
 */
export async function exportBillsToCsv(bills, userLabel) {
  const headers = [
    'Bill ID',
    'Boarding House',
    'Room',
    'Tenant',
    'Billing Month',
    'Due Date',
    'Base Rent',
    'Utilities',
    'Penalty',
    'Amount Paid',
    'Status',
  ];

  const escapeCell = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  };

  const rows = bills.map((b) =>
    [
      b.id,
      b.house_name,
      b.room_number,
      b.tenant_name,
      b.billing_month,
      b.due_date,
      b.base_rent,
      b.utilities_fee,
      b.penalty,
      b.amount_paid,
      b.status,
    ]
      .map(escapeCell)
      .join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');

  await fs.mkdir(EXPORT_DIR, { recursive: true });
  const safeName = String(userLabel || 'ledger').replace(/[^a-z0-9_-]/gi, '_');
  const filePath = path.join(EXPORT_DIR, `rent-export-${safeName}.csv`);
  await fs.writeFile(filePath, csv, 'utf8');

  return { csv, filePath };
}
