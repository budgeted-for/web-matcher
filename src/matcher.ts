import type { BankTransaction, AppTransaction, ReconciliationResult } from './types.js';
import {
  DATE_TOLERANCE_MS,
  HYPOTHETICAL_DATE_TOLERANCE_MS,
  PROBABLE_DATE_TOLERANCE_MS,
  PROBABLE_AMOUNT_TOLERANCE,
} from './constants.js';

/**
 * Calculates a similarity coefficient between a bank transaction and an app transaction.
 * The coefficient is a weighted average of date proximity (30%) and amount similarity (70%).
 * Amount similarity uses a quadratic function to give significantly higher weight to exact matches,
 * especially important for floating-point numbers.
 * Returns a value between 0 and 1, where 1 is the best match.
 */
function calculateSimilarityCoefficient(
  bankTx: BankTransaction,
  appTx: AppTransaction
): number {
  const dateDiff = Math.abs(bankTx.valueDate.getTime() - appTx.date.getTime());
  const dateScore = Math.max(0, 1 - (dateDiff / PROBABLE_DATE_TOLERANCE_MS));
  
  const amountDiff = Math.abs(Math.abs(bankTx.amount) - Math.abs(appTx.amount));
  // Use quadratic function for amount score to give much higher weight to exact matches
  // This is especially important for floating-point precision
  const normalizedAmountDiff = Math.min(1, amountDiff / PROBABLE_AMOUNT_TOLERANCE);
  const amountScore = Math.max(0, 1 - (normalizedAmountDiff * normalizedAmountDiff));
  
  // Weight: 70% amount similarity, 30% date proximity
  return (dateScore * 0.3) + (amountScore * 0.7);
}

export function reconcile(
  bankTransactions: BankTransaction[],
  appTransactions: AppTransaction[]
): ReconciliationResult {
  const matched: Array<{ banks: BankTransaction[]; apps: AppTransaction[]; isHypothetical: boolean }> = [];
  const onlyInBank: BankTransaction[] = [];
  const onlyInApp: AppTransaction[] = [];
  const usedAppIndices = new Set<number>();
  const usedBankIndices = new Set<number>();

  // First pass: exact matching with ±1 day tolerance
  // Only create exact match if exactly 1 candidate exists
  for (let bankIdx = 0; bankIdx < bankTransactions.length; bankIdx++) {
    const bankTx = bankTransactions[bankIdx];
    const candidates: Array<{ appIdx: number; appTx: AppTransaction }> = [];

    // Find all candidates that match the exact criteria
    for (let i = 0; i < appTransactions.length; i++) {
      if (usedAppIndices.has(i)) continue;

      const appTx = appTransactions[i];

      // Check if dates are within tolerance (using valueDate - payment date, not transaction completion date)
      const dateDiff = Math.abs(bankTx.valueDate.getTime() - appTx.date.getTime());
      if (dateDiff > DATE_TOLERANCE_MS) continue;

      // Check if amounts match (within rounding boundaries)
      const floorAmount = Math.floor(bankTx.amount);
      const ceilAmount = Math.ceil(bankTx.amount);
      const minAmount = Math.min(floorAmount, ceilAmount);
      const maxAmount = Math.max(floorAmount, ceilAmount);
      if (!(appTx.amount >= minAmount && appTx.amount <= maxAmount)) continue;

      // Candidate found
      candidates.push({ appIdx: i, appTx });
    }

    // Only create exact match if exactly 1 candidate exists
    if (candidates.length === 1) {
      const candidate = candidates[0];
      matched.push({ banks: [bankTx], apps: [candidate.appTx], isHypothetical: false });
      usedAppIndices.add(candidate.appIdx);
      usedBankIndices.add(bankIdx);
    }
    // Multiple candidates or no candidates - don't create match automatically
    // Will be processed in second pass (hypothetical) or added to onlyInBank
  }

  // Second pass: hypothetical matching by amount with ±4 days tolerance
  // Only create "Possibly Related" match if exactly 1 candidate exists
  for (let bankIdx = 0; bankIdx < bankTransactions.length; bankIdx++) {
    if (usedBankIndices.has(bankIdx)) continue; // Skip already matched transactions

    const bankTx = bankTransactions[bankIdx];
    const candidates: Array<{ appIdx: number; appTx: AppTransaction }> = [];

    // Find all candidates that match the hypothetical criteria
    for (let i = 0; i < appTransactions.length; i++) {
      if (usedAppIndices.has(i)) continue;

      const appTx = appTransactions[i];

      // Check if dates are within ±4 days tolerance (using valueDate - payment date, not transaction completion date)
      const dateDiff = Math.abs(bankTx.valueDate.getTime() - appTx.date.getTime());
      if (dateDiff > HYPOTHETICAL_DATE_TOLERANCE_MS) continue;

      // Check if amounts match (within rounding boundaries)
      const floorAmount = Math.floor(bankTx.amount);
      const ceilAmount = Math.ceil(bankTx.amount);
      const minAmount = Math.min(floorAmount, ceilAmount);
      const maxAmount = Math.max(floorAmount, ceilAmount);
      if (!(appTx.amount >= minAmount && appTx.amount <= maxAmount)) continue;

      // Candidate found
      candidates.push({ appIdx: i, appTx });
    }

    // Only create hypothetical match if exactly 1 candidate exists
    if (candidates.length === 1) {
      const candidate = candidates[0];
      matched.push({ banks: [bankTx], apps: [candidate.appTx], isHypothetical: true });
      usedAppIndices.add(candidate.appIdx);
      usedBankIndices.add(bankIdx);
    } else {
      // Multiple candidates or no candidates - don't create match automatically
      // Add to onlyInBank (will be handled by probable matches logic)
      onlyInBank.push(bankTx);
    }
  }

  // Find transactions only in app
  for (let i = 0; i < appTransactions.length; i++) {
    if (!usedAppIndices.has(i)) {
      onlyInApp.push(appTransactions[i]);
    }
  }

  /**
   * Finds probable matches between source transactions and candidate pool.
   * Uses 30 days and 10 EUR tolerance, sorts candidates by similarity coefficient.
   */
  function findProbableMatches<T extends AppTransaction | BankTransaction>(
    sourceTransactions: T[],
    candidatePool: T extends AppTransaction ? BankTransaction[] : AppTransaction[],
    direction: 'app-to-bank' | 'bank-to-app'
  ): T extends AppTransaction
    ? Array<{ app: AppTransaction; bankCandidates: BankTransaction[] }>
    : Array<{ bank: BankTransaction; appCandidates: AppTransaction[] }> {
    const results: Array<{ app?: AppTransaction; bank?: BankTransaction; bankCandidates?: BankTransaction[]; appCandidates?: AppTransaction[] }> = [];

    for (const sourceTx of sourceTransactions) {
      const candidates: (AppTransaction | BankTransaction)[] = [];

      for (const candidateTx of candidatePool) {
        // Check if dates are within 30 days tolerance (using valueDate - payment date, not transaction completion date)
        const sourceDate = direction === 'app-to-bank' 
          ? (sourceTx as AppTransaction).date.getTime()
          : (sourceTx as BankTransaction).valueDate.getTime();
        const candidateDate = direction === 'app-to-bank'
          ? (candidateTx as BankTransaction).valueDate.getTime()
          : (candidateTx as AppTransaction).date.getTime();
        
        const dateDiff = Math.abs(sourceDate - candidateDate);
        if (dateDiff > PROBABLE_DATE_TOLERANCE_MS) continue;

        // Check if amounts match (within 10 EUR tolerance)
        // Compare absolute values since both might be negative
        const sourceAmount = Math.abs((sourceTx as AppTransaction | BankTransaction).amount);
        const candidateAmount = Math.abs((candidateTx as AppTransaction | BankTransaction).amount);
        const amountDiff = Math.abs(sourceAmount - candidateAmount);
        if (amountDiff > PROBABLE_AMOUNT_TOLERANCE) continue;

        // Probable match candidate found
        candidates.push(candidateTx);
      }

      if (candidates.length > 0) {
        // Sort candidates by similarity coefficient in descending order (best matches first)
        candidates.sort((a, b) => {
          const scoreA = direction === 'app-to-bank'
            ? calculateSimilarityCoefficient(a as BankTransaction, sourceTx as AppTransaction)
            : calculateSimilarityCoefficient(sourceTx as BankTransaction, a as AppTransaction);
          const scoreB = direction === 'app-to-bank'
            ? calculateSimilarityCoefficient(b as BankTransaction, sourceTx as AppTransaction)
            : calculateSimilarityCoefficient(sourceTx as BankTransaction, b as AppTransaction);
          return scoreB - scoreA; // Descending order
        });

        if (direction === 'app-to-bank') {
          results.push({
            app: sourceTx as AppTransaction,
            bankCandidates: candidates as BankTransaction[],
          });
        } else {
          results.push({
            bank: sourceTx as BankTransaction,
            appCandidates: candidates as AppTransaction[],
          });
        }
      }
    }

    return results as T extends AppTransaction
      ? Array<{ app: AppTransaction; bankCandidates: BankTransaction[] }>
      : Array<{ bank: BankTransaction; appCandidates: AppTransaction[] }>;
  }

  // Third pass: find probable matches for onlyInApp transactions (30 days, 10 EUR tolerance)
  // These are NOT automatically matched, but shown as candidates
  // Only use transactions from onlyInBank for probable matches
  const probableMatches = findProbableMatches(onlyInApp, onlyInBank, 'app-to-bank');

  // Fourth pass: find probable matches for onlyInBank transactions (30 days, 10 EUR tolerance)
  // These are NOT automatically matched, but shown as candidates
  // Only use transactions from onlyInApp for probable matches
  const probableMatchesForBank = findProbableMatches(onlyInBank, onlyInApp, 'bank-to-app');

  // Calculate totals
  const bankTotal = matched.reduce((sum, m) => sum + m.banks.reduce((s, tx) => s + tx.amount, 0), 0) +
                    onlyInBank.reduce((sum, tx) => sum + tx.amount, 0);
  const appTotal = matched.reduce((sum, m) => sum + m.apps.reduce((s, tx) => s + tx.amount, 0), 0) +
                   onlyInApp.reduce((sum, tx) => sum + tx.amount, 0);
  const difference = bankTotal - appTotal;
  const totalTransactions = matched.reduce((sum, m) => sum + m.banks.length + m.apps.length, 0) + onlyInBank.length + onlyInApp.length;
  const unmatchedTotal = onlyInBank.reduce((sum, tx) => sum + tx.amount, 0);
  const bankTransactionsCount = bankTransactions.length;
  const appTransactionsCount = appTransactions.length;

  const totals: ReconciliationResult['totals'] = {
    bankTotal,
    appTotal,
    difference,
    totalTransactions,
    unmatchedTotal,
    bankTransactionsCount,
    appTransactionsCount,
  };

  return {
    matched,
    onlyInBank,
    onlyInApp,
    probableMatches,
    probableMatchesForBank,
    totals,
  };
}

