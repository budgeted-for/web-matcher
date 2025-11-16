import type { BankTransaction, AppTransaction, ReconciliationResult } from '../types.js';

export interface InitialData {
  matchedCount: number;
  onlyInBankCount: number;
  onlyInAppCount: number;
  bankTotal: number;
  appTotal: number;
  difference: number;
  totalTransactions: number;
  unmatchedTotal: number;
  bankTransactionsCount: number;
  appTransactionsCount: number;
}

export interface CurrentStats extends InitialData {}

// Serialized versions where Date objects are converted to ISO strings
export interface SerializedBankTransaction extends Omit<BankTransaction, 'valueDate' | 'date'> {
  valueDate: string;
  date: string;
}

export interface SerializedAppTransaction extends Omit<AppTransaction, 'date'> {
  date: string;
}

export interface SerializedReconciliationResult {
  matched: Array<{
    banks: SerializedBankTransaction[];
    apps: SerializedAppTransaction[];
    isHypothetical: boolean;
    hasConflict?: boolean;
  }>;
  onlyInBank: SerializedBankTransaction[];
  onlyInApp: SerializedAppTransaction[];
  probableMatches: Array<{
    app: SerializedAppTransaction;
    bankCandidates: SerializedBankTransaction[];
  }>;
  probableMatchesForBank: Array<{
    bank: SerializedBankTransaction;
    appCandidates: SerializedAppTransaction[];
  }>;
  totals: ReconciliationResult['totals'];
}

declare global {
  interface Window {
    __INITIAL_DATA__?: InitialData;
    __INITIAL_RESULT__?: SerializedReconciliationResult;
  }
}

