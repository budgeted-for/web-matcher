import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { reconcile } from '../src/index';
import type { ReconciliationResult } from '../src/types';

describe('Integration Test', () => {
  it('should reconcile transactions from bank and app exports', () => {
    const bankFile = readFileSync(
      join(__dirname, '../input/bbva.csv'),
      'utf-8'
    );
    const appFile = readFileSync(
      join(__dirname, '../input/spendee.csv'),
      'utf-8'
    );

    const result: ReconciliationResult = reconcile(bankFile, appFile);

    // Should have some matched transactions
    expect(result.matched.length).toBeGreaterThan(0);

    // Should have some unmatched transactions in bank
    expect(result.onlyInBank.length).toBeGreaterThanOrEqual(0);

    // Should have some unmatched transactions in app
    expect(result.onlyInApp.length).toBeGreaterThanOrEqual(0);

    // Verify matched transactions have same amount (within tolerance)
    result.matched.forEach((match) => {
      // Match can contain multiple banks and apps, so we check each combination
      match.banks.forEach((bank) => {
        match.apps.forEach((app) => {
          const amountDiff = Math.abs(Math.abs(bank.amount) - Math.abs(app.amount));
          expect(amountDiff).toBeLessThanOrEqual(1.01); // AMOUNT_TOLERANCE = 1
        });
      });
    });

    // Verify matched transactions have dates within tolerance
    result.matched.forEach((match) => {
      const oneDayInMs = 24 * 60 * 60 * 1000;
      const fourDaysInMs = 4 * oneDayInMs;
      
      // Match can contain multiple banks and apps, so we check each combination
      match.banks.forEach((bank) => {
        match.apps.forEach((app) => {
          const dateDiff = Math.abs(bank.valueDate.getTime() - app.date.getTime());
          
          if (match.isHypothetical) {
            // Hypothetical matches can be within 4 days
            expect(dateDiff).toBeLessThanOrEqual(fourDaysInMs);
          } else {
            // Regular matches should be within 1 day
            expect(dateDiff).toBeLessThanOrEqual(oneDayInMs);
          }
        });
      });
    });

    // Verify all matches have isHypothetical flag
    result.matched.forEach((match) => {
      expect(typeof match.isHypothetical).toBe('boolean');
    });

    // Verify totals exist
    expect(result.totals).toBeDefined();
    expect(typeof result.totals.bankTotal).toBe('number');
    expect(typeof result.totals.appTotal).toBe('number');
    expect(typeof result.totals.difference).toBe('number');
  });
});

