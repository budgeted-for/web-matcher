import { createHash } from 'crypto';

/**
 * Creates a short hash from a string (first 8 characters of MD5)
 */
function shortHash(input: string): string {
  return createHash('md5').update(input).digest('hex').substring(0, 8);
}

/**
 * Generates hash for a date (ISO string format)
 */
function hashDate(date: Date): string {
  return shortHash(date.toISOString().split('T')[0]); // YYYY-MM-DD
}

/**
 * Generates hash for an amount (normalized to 2 decimal places)
 */
function hashAmount(amount: number): string {
  return shortHash(amount.toFixed(2));
}

/**
 * Generates hash for description/note (normalized: trimmed, lowercase)
 */
function hashDescription(text: string): string {
  return shortHash((text || '').trim().toLowerCase());
}

/**
 * Generates transaction hash for bank transaction
 * Format: 0_hash(date)_hash(amount)_hash(description)_collisionNumber
 */
export function generateBankTransactionHash(
  valueDate: Date,
  amount: number,
  description: string,
  collisionNumber: number = 0
): string {
  const dateHash = hashDate(valueDate);
  const amountHash = hashAmount(amount);
  const descHash = hashDescription(description);
  return `0_${dateHash}_${amountHash}_${descHash}_${collisionNumber}`;
}

/**
 * Generates transaction hash for app transaction
 * Format: 1_hash(date)_hash(amount)_hash(note)_collisionNumber
 */
export function generateAppTransactionHash(
  date: Date,
  amount: number,
  note: string,
  collisionNumber: number = 0
): string {
  const dateHash = hashDate(date);
  const amountHash = hashAmount(amount);
  const noteHash = hashDescription(note);
  return `1_${dateHash}_${amountHash}_${noteHash}_${collisionNumber}`;
}

/**
 * Processes transactions and generates hashes with collision detection
 * Returns a map of hash -> collision count for tracking
 */
export function generateHashesWithCollisions<T extends { valueDate?: Date; date?: Date; amount: number; description?: string; note?: string }>(
  transactions: T[],
  isBank: boolean
): Map<string, number> {
  const hashCounts = new Map<string, number>();
  const hashToCollision = new Map<string, number>();

  for (const tx of transactions) {
    const date = isBank ? tx.valueDate! : tx.date!;
    const text = isBank ? (tx.description || '') : (tx.note || '');
    
    // Generate base hash without collision number
    const dateHash = hashDate(date);
    const amountHash = hashAmount(tx.amount);
    const textHash = hashDescription(text);
    const baseHash = `${isBank ? '0' : '1'}_${dateHash}_${amountHash}_${textHash}`;
    
    // Count occurrences
    const count = hashCounts.get(baseHash) || 0;
    hashCounts.set(baseHash, count + 1);
    
    // Set collision number
    hashToCollision.set(baseHash, count);
  }

  return hashToCollision;
}

