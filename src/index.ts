import { parseBankExport } from './parsers/bankParser.js';
import { parseAppExport } from './parsers/appParser.js';
import { reconcile as reconcileTransactions } from './matcher.js';
import type { ReconciliationResult } from './types.js';

export function reconcile(bankCsv: string, appCsv: string): ReconciliationResult {
  const bankTransactions = parseBankExport(bankCsv);
  const appTransactions = parseAppExport(appCsv);
  
  return reconcileTransactions(bankTransactions, appTransactions);
}

export type { BankTransaction, AppTransaction, ReconciliationResult } from './types.js';

