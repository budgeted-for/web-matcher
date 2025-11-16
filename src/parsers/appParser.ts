import { parse } from 'csv-parse/sync';
import type { AppTransaction } from '../types.js';
import { generateAppTransactionHash } from '../utils/hashing.js';

export function parseAppExport(csvContent: string): AppTransaction[] {
  const records = parse(csvContent, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
  });

  const transactions: AppTransaction[] = [];
  const hashCounts = new Map<string, number>(); // Track collisions per day

  for (const record of records) {
    if (!record || !record.Date) continue;

    try {
      // Parse ISO 8601 date
      const date = new Date(record.Date);
      
      if (isNaN(date.getTime())) {
        continue;
      }

      const amount = parseFloat(record.Amount || '0');
      
      if (isNaN(amount)) {
        continue;
      }

      const note = record.Note || '';

      // Generate hash with collision detection
      // Use date string as key for collision tracking (same day)
      const dateKey = date.toISOString().split('T')[0];
      const hashKey = `${dateKey}_${amount.toFixed(2)}_${note.trim().toLowerCase()}`;
      const collisionNumber = hashCounts.get(hashKey) || 0;
      hashCounts.set(hashKey, collisionNumber + 1);

      const hash = generateAppTransactionHash(date, amount, note, collisionNumber);
      const orderNumber = `app-${transactions.length + 1}`;

      transactions.push({
        orderNumber,
        hash,
        date,
        wallet: record.Wallet || '',
        type: record.Type || '',
        category: record['Category name'] || '',
        amount,
        currency: record.Currency || 'EUR',
        note,
        labels: record.Labels || '',
        author: record.Author || '',
      });
    } catch (error) {
      // Skip invalid records
      continue;
    }
  }

  return transactions;
}

