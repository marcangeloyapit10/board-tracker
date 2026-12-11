import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLatePenalty,
  calculateRentSummary,
  summarizeBillsByStatus,
} from '../src/services/rentCalculator.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  generateReceiptNumber,
} from '../src/utils/cryptoHelper.js';
import { exportBillsToCsv } from '../src/services/exportService.js';

describe('rentCalculator business logic', () => {
  test('calculateLatePenalty: positive case (15 days overdue = 2% of principal)', () => {
    const penalty = calculateLatePenalty({
      baseRent: 2500,
      utilitiesFee: 500,
      dueDate: '2026-11-05',
      asOfDate: new Date('2026-11-20T00:00:00Z'),
    });
    assert.equal(penalty, 60);
  });

  test('calculateLatePenalty: boundary case (paid on due date = 0 penalty)', () => {
    const penalty = calculateLatePenalty({
      baseRent: 2500,
      utilitiesFee: 500,
      dueDate: '2026-11-05',
      asOfDate: new Date('2026-11-05T00:00:00Z'),
    });
    assert.equal(penalty, 0);
  });

  test('calculateLatePenalty: negative case (throws on negative rent or bad date)', () => {
    assert.throws(
      () =>
        calculateLatePenalty({
          baseRent: -100,
          utilitiesFee: 300,
          dueDate: '2026-11-05',
        }),
      /non-negative/
    );
    assert.throws(
      () =>
        calculateLatePenalty({
          baseRent: 2000,
          utilitiesFee: 300,
          dueDate: 'invalid-date',
        }),
      /Invalid due date/
    );
  });

  test('calculateRentSummary: positive, boundary (partial), and negative cases', () => {
    const paid = calculateRentSummary({
      baseRent: 3000,
      utilitiesFee: 300,
      penalty: 0,
      amountPaid: 3300,
    });
    assert.deepEqual(paid, { totalDue: 3300, balanceDue: 0, status: 'paid' });

    const partial = calculateRentSummary({
      baseRent: 3000,
      utilitiesFee: 300,
      penalty: 0,
      amountPaid: 1000,
    });
    assert.equal(partial.balanceDue, 2300);
    assert.equal(partial.status, 'partial');

    assert.throws(
      () =>
        calculateRentSummary({
          baseRent: 3000,
          utilitiesFee: -50,
          penalty: 0,
          amountPaid: 0,
        }),
      /cannot be negative/
    );
  });

  test('summarizeBillsByStatus: aggregates totals and counts; rejects non-array', () => {
    const summary = summarizeBillsByStatus([
      { base_rent: 2000, utilities_fee: 300, penalty: 0, amount_paid: 2300, status: 'paid' },
      { base_rent: 2000, utilities_fee: 300, penalty: 46, amount_paid: 0, status: 'overdue' },
    ]);
    assert.equal(summary.totalBills, 2);
    assert.equal(summary.totalBilled, 4646);
    assert.equal(summary.totalCollected, 2300);
    assert.equal(summary.totalOutstanding, 2346);
    assert.equal(summary.counts.paid, 1);
    assert.equal(summary.counts.overdue, 1);

    assert.throws(() => summarizeBillsByStatus(null), /must be an array/);
  });
});

describe('cryptoHelper & exportService', () => {
  test('hashes and verifies passwords, signs/verifies JWT, and generates OR codes', () => {
    const hash = hashPassword('Secret123!');
    assert.equal(verifyPassword('Secret123!', hash), true);
    assert.equal(verifyPassword('WrongPass', hash), false);
    assert.throws(() => hashPassword('123'), /at least 6/);

    const token = signToken({ id: 7, role: 'tenant' }, 60);
    const decoded = verifyToken(token);
    assert.equal(decoded.id, 7);
    assert.equal(verifyToken(`${token}tampered`), null);

    const receipt = generateReceiptNumber(new Date('2026-12-08T00:00:00Z'));
    assert.match(receipt, /^OR-20261208-[A-F0-9]{6}$/);
  });

  test('exportBillsToCsv resolves with RFC-4180 CSV string', async () => {
    const result = await exportBillsToCsv(
      [
        {
          id: 1,
          house_name: 'Casa Lingayen, Dorm',
          room_number: '101',
          tenant_name: 'Carlo Mendoza',
          billing_month: '2026-12',
          due_date: '2026-12-05',
          base_rent: 2500,
          utilities_fee: 300,
          penalty: 0,
          amount_paid: 0,
          status: 'unpaid',
        },
      ],
      'unit-test'
    );
    assert.match(result.csv, /^Bill ID,Boarding House/);
    assert.match(result.csv, /"Casa Lingayen, Dorm"/);
  });
});
