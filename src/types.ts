export interface BankTransaction {
  orderNumber: string;
  hash: string;
  valueDate: Date;
  date: Date;
  description: string;
  type: string;
  amount: number;
  currency: string;
  balance: number;
  notes: string;
}

export interface AppTransaction {
  orderNumber: string;
  hash: string;
  date: Date;
  wallet: string;
  type: string;
  category: string;
  amount: number;
  currency: string;
  note: string;
  labels: string;
  author: string;
}

export interface ReconciliationResult {
  matched: Array<{
    banks: BankTransaction[];
    apps: AppTransaction[];
    isHypothetical: boolean;
    hasConflict?: boolean;
  }>;
  onlyInBank: BankTransaction[];
  onlyInApp: AppTransaction[];
  probableMatches: Array<{
    app: AppTransaction;
    bankCandidates: BankTransaction[];
  }>;
  probableMatchesForBank: Array<{
    bank: BankTransaction;
    appCandidates: AppTransaction[];
  }>;
  totals: {
    bankTotal: number;
    appTotal: number;
    difference: number;
    totalTransactions: number;
    unmatchedTotal: number;
    bankTransactionsCount: number;
    appTransactionsCount: number;
  };
}

