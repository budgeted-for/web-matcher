import { parse } from 'csv-parse/sync';
import { parse as parseDate } from 'date-fns';
import type { BankTransaction } from '../types.js';
import { generateBankTransactionHash } from '../utils/hashing.js';

export function parseBankExport(csvContent: string): BankTransaction[] {
  const lines = csvContent.split('\n');
  
  // Skip header lines (first 6 lines)
  const dataLines = lines.slice(6).filter(line => line.trim() !== '');
  
  const records = parse(dataLines.join('\n'), {
    delimiter: ';',
    skip_empty_lines: true,
    relax_column_count: true,
  });

  const transactions: BankTransaction[] = [];
  const hashCounts = new Map<string, number>(); // Track collisions per day

  for (const record of records) {
    if (!record || record.length < 6) continue;
    
    const valueDateStr = record[1]?.trim();
    const dateStr = record[2]?.trim();
    const description = record[3]?.trim() || '';
    const type = record[4]?.trim() || '';
    const amountStr = record[5]?.trim() || '0';
    const currency = record[6]?.trim() || 'EUR';
    const balanceStr = record[7]?.trim() || '0';
    const notes = record[9]?.trim() || '';

    if (!valueDateStr || !dateStr) continue;

    try {
      // Parse dates in DD/MM/YYYY format
      const valueDate = parseDate(valueDateStr, 'dd/MM/yyyy', new Date());
      const date = parseDate(dateStr, 'dd/MM/yyyy', new Date());
      
      // Parse amount: replace comma with dot and convert to number
      const amount = parseFloat(amountStr.replace(',', '.'));
      
      // Parse balance: replace comma with dot and convert to number
      const balance = parseFloat(balanceStr.replace(',', '.'));

      if (isNaN(amount) || isNaN(valueDate.getTime()) || isNaN(date.getTime())) {
        continue;
      }

      // Generate hash with collision detection
      // Use date string as key for collision tracking (same day)
      const dateKey = valueDate.toISOString().split('T')[0];
      const hashKey = `${dateKey}_${amount.toFixed(2)}_${description.trim().toLowerCase()}`;
      const collisionNumber = hashCounts.get(hashKey) || 0;
      hashCounts.set(hashKey, collisionNumber + 1);

      const hash = generateBankTransactionHash(valueDate, amount, description, collisionNumber);
      const orderNumber = `bank-${transactions.length + 1}`;

      transactions.push({
        orderNumber,
        hash,
        valueDate,
        date,
        description,
        type,
        amount,
        currency,
        balance,
        notes,
      });
    } catch (error) {
      // Skip invalid records
      continue;
    }
  }

  return transactions;
}

