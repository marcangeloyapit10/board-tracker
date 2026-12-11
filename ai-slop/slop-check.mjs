// Run with `npm run test:slop` to prove which tests the unreviewed AI slop version fails.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateLatePenalty, calculateRentSummary } from './rent-slop.js';

describe('AI Slop rent-slop.js (expected failures vs. engineered rules)', () => {
  test('rejects negative baseRent', () => {
    assert.throws(() =>
      calculateLatePenalty({ baseRent: -500, utilitiesFee: 100, dueDate: '2026-11-05' })
    );
  });

  test('rejects invalid dueDate format', () => {
    assert.throws(() =>
      calculateLatePenalty({ baseRent: 3000, utilitiesFee: 300, dueDate: 'not-a-date' })
    );
  });

  test('marks partial payments as partial', () => {
    const res = calculateRentSummary({
      baseRent: 3000,
      utilitiesFee: 300,
      penalty: 0,
      amountPaid: 1500,
    });
    assert.equal(res.status, 'partial');
  });
});
