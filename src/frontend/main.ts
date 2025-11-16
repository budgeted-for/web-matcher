import type { InitialData, CurrentStats, SerializedBankTransaction, SerializedAppTransaction } from './types.js';
import { formatDate, formatAmount, getAmountClass } from './utils.js';
import {
  PROBABLE_DATE_TOLERANCE_MS,
  PROBABLE_AMOUNT_TOLERANCE,
} from '../constants.js';

// Store initial totals for recalculation
let initialData: InitialData;
let currentStats: CurrentStats;

// Initialize data from window object (injected by template)
function initializeData(): void {
  if (window.__INITIAL_DATA__) {
    initialData = window.__INITIAL_DATA__;
    currentStats = { ...initialData };
  } else {
    console.error('Initial data not found. Make sure __INITIAL_DATA__ is set in the template.');
  }
}

// Cookie key for storing JOIN pairs
const STORAGE_KEY = 'spendee_joins';

// Cookie helper functions
function getCookie(name: string): string | null {
  const nameEQ = name + '=';
  const ca = document.cookie.split(';');
  for (let i = 0; i < ca.length; i++) {
    let c = ca[i];
    while (c.charAt(0) === ' ') c = c.substring(1, c.length);
    if (c.indexOf(nameEQ) === 0) return decodeURIComponent(c.substring(nameEQ.length, c.length));
  }
  return null;
}

function setCookie(name: string, value: string, days: number = 365): void {
  const expires = new Date();
  expires.setTime(expires.getTime() + days * 24 * 60 * 60 * 1000);
  document.cookie = `${name}=${encodeURIComponent(value)};expires=${expires.toUTCString()};path=/`;
}

function deleteCookie(name: string): void {
  document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 UTC;path=/;`;
}

// Type for join groups
interface JoinGroup {
  banks: string[];
  apps: string[];
}

// Save a JOIN group to cookies
function saveJoinToStorage(banks: string[], apps: string[]): void {
  try {
    const joins = loadJoinsFromStorage();
    // Check if this exact group already exists
    const exists = joins.some(group => 
      group.banks.length === banks.length &&
      group.apps.length === apps.length &&
      group.banks.every(id => banks.includes(id)) &&
      group.apps.every(id => apps.includes(id))
    );
    if (!exists) {
      joins.push({ banks: [...banks], apps: [...apps] });
      setCookie(STORAGE_KEY, JSON.stringify(joins));
    }
  } catch (error) {
    console.error('Failed to save join to cookies:', error);
  }
}

// Load all saved JOIN groups from cookies
function loadJoinsFromStorage(): JoinGroup[] {
  try {
    const stored = getCookie(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      // Support legacy format (array of "bankId|appId" strings)
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (typeof parsed[0] === 'string') {
          // Legacy format: convert to new format
          const groups: JoinGroup[] = [];
          for (const pair of parsed) {
            const [bankId, appId] = pair.split('|');
            if (bankId && appId) {
              groups.push({ banks: [bankId], apps: [appId] });
            }
          }
          return groups;
        } else if (parsed[0].banks && parsed[0].apps) {
          // New format
          return parsed as JoinGroup[];
        }
      }
    }
  } catch (error) {
    console.error('Failed to load joins from cookies:', error);
  }
  return [];
}

// Remove a JOIN group from cookies
function removeJoinFromStorage(banks: string[], apps: string[]): void {
  try {
    const joins = loadJoinsFromStorage();
    const filtered = joins.filter(group => 
      !(group.banks.length === banks.length &&
        group.apps.length === apps.length &&
        group.banks.every(id => banks.includes(id)) &&
        group.apps.every(id => apps.includes(id)))
    );
    if (filtered.length !== joins.length) {
      if (filtered.length > 0) {
        setCookie(STORAGE_KEY, JSON.stringify(filtered));
      } else {
        deleteCookie(STORAGE_KEY);
      }
    }
  } catch (error) {
    console.error('Failed to remove join from cookies:', error);
  }
}

function updateSummary(): void {
  if (!currentStats) return;

  // Update matched count
  const matchedCard = document.querySelector('a.summary-card.matched h2, .summary-card.matched h2');
  if (matchedCard) {
    matchedCard.textContent = String(currentStats.matchedCount);
  }

  // Update only in bank count
  const onlyBankCard = document.querySelector('a.summary-card.only-bank h2, .summary-card.only-bank h2');
  if (onlyBankCard) {
    onlyBankCard.textContent = String(currentStats.onlyInBankCount);
  }

  // Update only in app count
  const onlyAppCard = document.querySelector('a.summary-card.only-app h2, .summary-card.only-app h2');
  if (onlyAppCard) {
    onlyAppCard.textContent = String(currentStats.onlyInAppCount);
  }

  // Update totals - find by label to ensure correct order
  const totalItems = document.querySelectorAll('.total-item');
  if (totalItems.length >= 7) {
    // Bank Total
    const bankTotalItem = Array.from(totalItems).find(item => 
      item.querySelector('.label')?.textContent === 'Bank Total'
    );
    if (bankTotalItem) {
      const valueEl = bankTotalItem.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = formatAmount(currentStats.bankTotal) + ' EUR';
      }
    }

    // Unmatched Total
    const unmatchedTotalItem = Array.from(totalItems).find(item => 
      item.querySelector('.label')?.textContent === 'Unmatched Total'
    );
    if (unmatchedTotalItem) {
      const valueEl = unmatchedTotalItem.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = formatAmount(currentStats.unmatchedTotal) + ' EUR';
      }
    }

    // App Total
    const appTotalItem = Array.from(totalItems).find(item => 
      item.querySelector('.label')?.textContent === 'App Total'
    );
    if (appTotalItem) {
      const valueEl = appTotalItem.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = formatAmount(currentStats.appTotal) + ' EUR';
      }
    }

    // Difference
    const differenceItem = Array.from(totalItems).find(item => 
      item.querySelector('.label')?.textContent === 'Difference'
    );
    if (differenceItem) {
      const valueEl = differenceItem.querySelector('.value') as HTMLElement;
      if (valueEl) {
        valueEl.textContent = formatAmount(currentStats.difference) + ' EUR';
        valueEl.className = 'value ' + getAmountClass(currentStats.difference);
      }
    }

    // Bank Transactions Count
    const bankCountItem = Array.from(totalItems).find(item => 
      item.querySelector('.label')?.textContent === 'Bank Transactions Count'
    );
    if (bankCountItem) {
      const valueEl = bankCountItem.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = String(currentStats.bankTransactionsCount);
      }
    }

    // App Transactions Count
    const appCountItem = Array.from(totalItems).find(item => 
      item.querySelector('.label')?.textContent === 'App Transactions Count'
    );
    if (appCountItem) {
      const valueEl = appCountItem.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = String(currentStats.appTransactionsCount);
      }
    }

    // Total Transactions
    const totalTransactionsItem = Array.from(totalItems).find(item => 
      item.querySelector('.label')?.textContent === 'Total Transactions'
    );
    if (totalTransactionsItem) {
      const valueEl = totalTransactionsItem.querySelector('.value');
      if (valueEl) {
        valueEl.textContent = String(currentStats.totalTransactions);
      }
    }
  }
}

function rerenderTables(): void {
  // Recalculate transaction numbers for all tables
  let transactionNumber = 0;

  // Update matched table numbers
  const matchedRows = document.querySelectorAll('#matched-table tbody tr.match-row');
  matchedRows.forEach((row) => {
    const numberCell = row.querySelector('.number-column');
    if (numberCell) {
      transactionNumber++;
      numberCell.textContent = String(transactionNumber);
    }
  });

  // Update only in bank table numbers
  const onlyBankRows = document.querySelectorAll('#only-bank-table tbody tr:not(.transaction-id-row)');
  onlyBankRows.forEach((row) => {
    const numberCell = row.querySelector('.number-column');
    if (numberCell) {
      transactionNumber++;
      numberCell.textContent = String(transactionNumber);
    }
  });

  // Update only in app table numbers
  const onlyAppRows = document.querySelectorAll('#only-app-table tbody tr.app-transaction-row');
  onlyAppRows.forEach((row) => {
    const numberCell = row.querySelector('.number-column');
    if (numberCell) {
      transactionNumber++;
      numberCell.textContent = String(transactionNumber);
    }
  });
}

// Find probable matches for a bank transaction (search in app transactions)
function findAppCandidatesForBank(bankDate: string, bankAmount: number): Array<{
  appHash: string;
  appDate: string;
  appCategory: string;
  appNote: string;
  appAmount: number;
  appWallet: string;
  appType: string;
  appCurrency: string;
  appLabels: string;
  appAuthor: string;
}> {
  const candidates: Array<{
    appHash: string;
    appDate: string;
    appCategory: string;
    appNote: string;
    appAmount: number;
    appWallet: string;
    appType: string;
    appCurrency: string;
    appLabels: string;
    appAuthor: string;
  }> = [];
  
  const bankDateObj = new Date(bankDate);
  const allAppRows = document.querySelectorAll('#only-app-table tbody tr.app-transaction-row');
  
  for (const appRow of Array.from(allAppRows)) {
    const appDate = appRow.getAttribute('data-app-date') || '';
    const appAmount = parseFloat(appRow.getAttribute('data-app-amount') || '0');
    
    if (!appDate) continue;
    
    const appDateObj = new Date(appDate);
    const dateDiff = Math.abs(bankDateObj.getTime() - appDateObj.getTime());
    if (dateDiff > PROBABLE_DATE_TOLERANCE_MS) continue;
    
    const amountDiff = Math.abs(Math.abs(bankAmount) - Math.abs(appAmount));
    if (amountDiff > PROBABLE_AMOUNT_TOLERANCE) continue;
    
    candidates.push({
      appHash: appRow.getAttribute('data-app-hash') || '',
      appDate: appDate,
      appCategory: appRow.getAttribute('data-app-category') || '',
      appNote: appRow.getAttribute('data-app-note') || '',
      appAmount: appAmount,
      appWallet: appRow.getAttribute('data-app-wallet') || '',
      appType: appRow.getAttribute('data-app-type') || '',
      appCurrency: appRow.getAttribute('data-app-currency') || '',
      appLabels: appRow.getAttribute('data-app-labels') || '',
      appAuthor: appRow.getAttribute('data-app-author') || '',
    });
  }
  
  return candidates;
}

// Find probable matches for an app transaction (search in bank transactions)
function findBankCandidatesForApp(appDate: string, appAmount: number): Array<{
  bankHash: string;
  bankDate: string;
  bankDescription: string;
  bankType: string;
  bankAmount: number;
}> {
  const candidates: Array<{
    bankHash: string;
    bankDate: string;
    bankDescription: string;
    bankType: string;
    bankAmount: number;
  }> = [];
  
  const appDateObj = new Date(appDate);
  const allBankRows = document.querySelectorAll('#only-bank-table tbody tr[data-bank-hash]');
  
  for (const bankRow of Array.from(allBankRows)) {
    const bankDate = bankRow.getAttribute('data-bank-date') || '';
    const bankAmount = parseFloat(bankRow.getAttribute('data-bank-amount') || '0');
    
    if (!bankDate) continue;
    
    const bankDateObj = new Date(bankDate);
    const dateDiff = Math.abs(bankDateObj.getTime() - appDateObj.getTime());
    const amountDiff = Math.abs(Math.abs(bankAmount) - Math.abs(appAmount));

    if (dateDiff > PROBABLE_DATE_TOLERANCE_MS) continue;
    if (amountDiff > PROBABLE_AMOUNT_TOLERANCE) continue;
    
    candidates.push({
      bankHash: bankRow.getAttribute('data-bank-hash') || '',
      bankDate: bankDate,
      bankDescription: bankRow.getAttribute('data-bank-description') || '',
      bankType: bankRow.getAttribute('data-bank-type') || '',
      bankAmount: bankAmount,
    });
  }
  
  return candidates;
}

/**
 * Search for unmatched transactions by name/description or amount.
 * Returns transactions that match the search query and are not already in the probable matches list.
 */
function searchUnmatchedTransactions(
  direction: 'bank-to-app' | 'app-to-bank',
  searchQuery: string,
  probableMatchesDiv: HTMLElement
): Array<{
  hash: string;
  date: string;
  description: string;
  amount: number;
  // For app transactions
  category?: string;
  note?: string;
  wallet?: string;
  type?: string;
  currency?: string;
  labels?: string;
  author?: string;
  // For bank transactions
  bankType?: string;
}> {
  const results: Array<{
    hash: string;
    date: string;
    description: string;
    amount: number;
    category?: string;
    note?: string;
    wallet?: string;
    type?: string;
    currency?: string;
    labels?: string;
    author?: string;
    bankType?: string;
  }> = [];

  if (!searchQuery || searchQuery.trim().length === 0) {
    return results;
  }

  const query = searchQuery.trim().toLowerCase();
  const queryAsNumber = parseFloat(query);

  // Get already added transaction hashes to exclude them
  const excludeHashes = new Set<string>();
  const existingItems = probableMatchesDiv.querySelectorAll('.probable-match-item');
  for (const item of Array.from(existingItems)) {
    const checkbox = item.querySelector('.probable-match-checkbox') as HTMLInputElement;
    if (checkbox) {
      const bankHash = checkbox.getAttribute('data-bank-hash');
      const appHash = checkbox.getAttribute('data-app-hash');
      if (bankHash) excludeHashes.add(bankHash);
      if (appHash) excludeHashes.add(appHash);
    }
  }

  if (direction === 'bank-to-app') {
    // Search in app transactions
    const allAppRows = document.querySelectorAll('#only-app-table tbody tr.app-transaction-row');
    
    for (const appRow of Array.from(allAppRows)) {
      const appHash = appRow.getAttribute('data-app-hash') || '';
      
      // Skip if already in exclude list
      if (excludeHashes.has(appHash)) {
        continue;
      }
      
      // Skip if already matched
      const matchedRow = document.querySelector(`#matched-table tbody tr[data-app-hashes*="${appHash}"]`);
      if (matchedRow) {
        continue;
      }

      const appDate = appRow.getAttribute('data-app-date') || '';
      const appCategory = appRow.getAttribute('data-app-category') || '';
      const appNote = appRow.getAttribute('data-app-note') || '';
      const appAmount = parseFloat(appRow.getAttribute('data-app-amount') || '0');
      
      // Search by name/description (note or category)
      const searchText = (appNote || appCategory).toLowerCase();
      const matchesText = searchText.includes(query);
      
      // Search by amount
      const matchesAmount = !isNaN(queryAsNumber) && 
        Math.abs(Math.abs(appAmount) - Math.abs(queryAsNumber)) < 0.01;
      
      if (matchesText || matchesAmount) {
        results.push({
          hash: appHash,
          date: appDate,
          description: appNote || appCategory,
          amount: appAmount,
          category: appCategory,
          note: appNote,
          wallet: appRow.getAttribute('data-app-wallet') || '',
          type: appRow.getAttribute('data-app-type') || '',
          currency: appRow.getAttribute('data-app-currency') || '',
          labels: appRow.getAttribute('data-app-labels') || '',
          author: appRow.getAttribute('data-app-author') || '',
        });
      }
    }
  } else {
    // Search in bank transactions
    const allBankRows = document.querySelectorAll('#only-bank-table tbody tr[data-bank-hash]');
    
    for (const bankRow of Array.from(allBankRows)) {
      const bankHash = bankRow.getAttribute('data-bank-hash') || '';
      
      // Skip if already in exclude list
      if (excludeHashes.has(bankHash)) {
        continue;
      }
      
      // Skip if already matched
      const matchedRow = document.querySelector(`#matched-table tbody tr[data-bank-hashes*="${bankHash}"]`);
      if (matchedRow) {
        continue;
      }

      const bankDate = bankRow.getAttribute('data-bank-date') || '';
      const bankDescription = bankRow.getAttribute('data-bank-description') || '';
      const bankType = bankRow.getAttribute('data-bank-type') || '';
      const bankAmount = parseFloat(bankRow.getAttribute('data-bank-amount') || '0');
      
      // Search by name/description
      const searchText = bankDescription.toLowerCase();
      const matchesText = searchText.includes(query);
      
      // Search by amount
      const matchesAmount = !isNaN(queryAsNumber) && 
        Math.abs(Math.abs(bankAmount) - Math.abs(queryAsNumber)) < 0.01;
      
      if (matchesText || matchesAmount) {
        results.push({
          hash: bankHash,
          date: bankDate,
          description: bankDescription,
          amount: bankAmount,
          bankType: bankType,
        });
      }
    }
  }

  return results;
}

/**
 * Adds a transaction from search results to the probable matches list.
 * Checks for duplicates before adding.
 */
function addTransactionFromSearch(
  direction: 'bank-to-app' | 'app-to-bank',
  sourceHash: string,
  transaction: {
    hash: string;
    date: string;
    description: string;
    amount: number;
    category?: string;
    note?: string;
    wallet?: string;
    type?: string;
    currency?: string;
    labels?: string;
    author?: string;
    bankType?: string;
  },
  probableMatchesDiv: HTMLElement
): boolean {
  // Check if transaction is already in the list
  const existingCheckbox = probableMatchesDiv.querySelector(
    direction === 'bank-to-app'
      ? `.probable-match-checkbox[data-app-hash="${transaction.hash}"]`
      : `.probable-match-checkbox[data-bank-hash="${transaction.hash}"]`
  );
  
  if (existingCheckbox) {
    return false; // Already exists
  }

  // Create probable-match-item
  const item = document.createElement('div');
  item.className = 'probable-match-item';
  
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'probable-match-checkbox';
  
  const info = document.createElement('div');
  info.className = 'probable-match-info';
  
  const dateSpan = document.createElement('span');
  dateSpan.className = 'probable-match-date';
  
  const descSpan = document.createElement('span');
  descSpan.className = 'probable-match-description';
  
  const amountSpan = document.createElement('span');
  amountSpan.className = 'probable-match-amount';
  
  const idSpan = document.createElement('span');
  idSpan.className = 'probable-match-id';
  
  if (direction === 'bank-to-app') {
    // Adding an app transaction
    checkbox.setAttribute('data-app-hash', transaction.hash);
    checkbox.setAttribute('data-app-date', transaction.date);
    checkbox.setAttribute('data-app-category', transaction.category || '');
    checkbox.setAttribute('data-app-note', transaction.note || '');
    checkbox.setAttribute('data-app-amount', String(transaction.amount));
    checkbox.setAttribute('data-app-wallet', transaction.wallet || '');
    checkbox.setAttribute('data-app-type', transaction.type || '');
    checkbox.setAttribute('data-app-currency', transaction.currency || '');
    checkbox.setAttribute('data-app-labels', transaction.labels || '');
    checkbox.setAttribute('data-app-author', transaction.author || '');
    
    dateSpan.textContent = formatDate(transaction.date);
    descSpan.textContent = transaction.note || transaction.category || transaction.description;
    amountSpan.textContent = formatAmount(transaction.amount) + ' EUR';
    amountSpan.className += ' ' + getAmountClass(transaction.amount);
    // Display orderNumber for ID (extract from hash or use orderNumber if available)
    const orderNumber = transaction.hash ? (window.__INITIAL_RESULT__?.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === transaction.hash)?.orderNumber?.replace('app-', '') || 
      window.__INITIAL_RESULT__?.matched?.flatMap(m => m.apps || []).find((tx: SerializedAppTransaction) => tx.hash === transaction.hash)?.orderNumber?.replace('app-', '') || 
      transaction.hash.substring(0, 8)) : transaction.hash.substring(0, 8);
    idSpan.textContent = 'A-' + orderNumber;
  } else {
    // Adding a bank transaction
    checkbox.setAttribute('data-bank-hash', transaction.hash);
    checkbox.setAttribute('data-bank-date', transaction.date);
    checkbox.setAttribute('data-bank-description', transaction.description);
    checkbox.setAttribute('data-bank-type', transaction.bankType || '');
    checkbox.setAttribute('data-bank-amount', String(transaction.amount));
    
    // Get additional bank transaction attributes from the row if available
    const bankRow = document.querySelector(`#only-bank-table tbody tr[data-bank-hash="${transaction.hash}"]`);
    if (bankRow) {
      checkbox.setAttribute('data-bank-value-date', bankRow.getAttribute('data-bank-date') || transaction.date);
      checkbox.setAttribute('data-bank-currency', bankRow.getAttribute('data-bank-currency') || '');
      checkbox.setAttribute('data-bank-balance', bankRow.getAttribute('data-bank-balance') || '');
      checkbox.setAttribute('data-bank-notes', bankRow.getAttribute('data-bank-notes') || '');
    }
    
    dateSpan.textContent = formatDate(transaction.date);
    descSpan.textContent = transaction.description;
    amountSpan.textContent = formatAmount(transaction.amount) + ' EUR';
    amountSpan.className += ' ' + getAmountClass(transaction.amount);
    // Display orderNumber for ID (extract from hash or use orderNumber if available)
    const orderNumber = transaction.hash ? (window.__INITIAL_RESULT__?.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === transaction.hash)?.orderNumber?.replace('bank-', '') || 
      window.__INITIAL_RESULT__?.matched?.flatMap(m => m.banks || []).find((tx: SerializedBankTransaction) => tx.hash === transaction.hash)?.orderNumber?.replace('bank-', '') || 
      transaction.hash.substring(0, 8)) : transaction.hash.substring(0, 8);
    idSpan.textContent = 'B-' + orderNumber;
  }
  
  info.appendChild(dateSpan);
  info.appendChild(descSpan);
  info.appendChild(amountSpan);
  info.appendChild(idSpan);
  
  item.appendChild(checkbox);
  item.appendChild(info);
  
  // Insert before the join button
  const joinButton = probableMatchesDiv.querySelector('.join-button');
  if (joinButton) {
    probableMatchesDiv.insertBefore(item, joinButton);
  } else {
    probableMatchesDiv.appendChild(item);
  }
  
  return true; // Successfully added
}

/**
 * Creates probable matches section for a transaction.
 * Works for both bank-to-app and app-to-bank directions.
 */
function createProbableMatches(
  direction: 'bank-to-app' | 'app-to-bank',
  sourceHash: string,
  sourceDate: string,
  sourceAmount: number,
  sourceData: {
    bankDescription?: string;
    bankType?: string;
    appCategory?: string;
    appNote?: string;
  }
): HTMLElement | null {
  // Get candidates based on direction
  const candidates = direction === 'bank-to-app'
    ? findAppCandidatesForBank(sourceDate, sourceAmount)
    : findBankCandidatesForApp(sourceDate, sourceAmount);
  
  const matchesRow = document.createElement('tr');
  const matchesCell = document.createElement('td');
  matchesCell.colSpan = 5;
  
  const matchesDiv = document.createElement('div');
  matchesDiv.className = 'probable-matches';
  
  // Set source hash attribute
  if (direction === 'bank-to-app') {
    matchesDiv.setAttribute('data-bank-hash', sourceHash);
  } else {
    matchesDiv.setAttribute('data-app-hash', sourceHash);
  }
  
  const header = document.createElement('div');
  header.className = 'probable-matches-header';
  header.textContent = 'Possible matches:';
  matchesDiv.appendChild(header);

  // Create search block
  const searchBlock = document.createElement('div');
  searchBlock.className = 'probable-matches-search';
  
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.className = 'search-input';
  searchInput.placeholder = 'Поиск по названию или сумме...';
  
  const searchResults = document.createElement('div');
  searchResults.className = 'search-results';
  searchResults.style.display = 'none';
  
  // Handle search input
  let searchTimeout: number | null = null;
  searchInput.addEventListener('input', () => {
    if (searchTimeout !== null) {
      clearTimeout(searchTimeout);
    }
    
    searchTimeout = window.setTimeout(() => {
      const query = searchInput.value.trim();
      if (query.length === 0) {
        searchResults.style.display = 'none';
        searchResults.innerHTML = '';
        return;
      }
      
      const results = searchUnmatchedTransactions(direction, query, matchesDiv);
      
      if (results.length === 0) {
        searchResults.style.display = 'none';
        searchResults.innerHTML = '';
        return;
      }
      
      searchResults.innerHTML = '';
      searchResults.style.display = 'block';
      
      for (const result of results) {
        const resultItem = document.createElement('div');
        resultItem.className = 'search-result-item';
        
        const dateSpan = document.createElement('span');
        dateSpan.className = 'probable-match-date';
        dateSpan.textContent = formatDate(result.date);
        
        const descSpan = document.createElement('span');
        descSpan.className = 'probable-match-description';
        descSpan.textContent = result.description;
        
        const amountSpan = document.createElement('span');
        amountSpan.className = 'probable-match-amount';
        amountSpan.textContent = formatAmount(result.amount) + ' EUR';
        amountSpan.className += ' ' + getAmountClass(result.amount);
        
        const idSpan = document.createElement('span');
        idSpan.className = 'probable-match-id';
        if (direction === 'bank-to-app') {
          // Find orderNumber from hash
          const appOrderNumber = window.__INITIAL_RESULT__?.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === result.hash)?.orderNumber?.replace('app-', '') || 
            window.__INITIAL_RESULT__?.matched?.flatMap(m => m.apps || []).find((tx: SerializedAppTransaction) => tx.hash === result.hash)?.orderNumber?.replace('app-', '') || 
            result.hash.substring(0, 8);
          idSpan.textContent = 'A-' + appOrderNumber;
        } else {
          // Find orderNumber from hash
          const bankOrderNumber = window.__INITIAL_RESULT__?.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === result.hash)?.orderNumber?.replace('bank-', '') || 
            window.__INITIAL_RESULT__?.matched?.flatMap(m => m.banks || []).find((tx: SerializedBankTransaction) => tx.hash === result.hash)?.orderNumber?.replace('bank-', '') || 
            result.hash.substring(0, 8);
          idSpan.textContent = 'B-' + bankOrderNumber;
        }
        
        const resultInfo = document.createElement('div');
        resultInfo.className = 'probable-match-info';
        resultInfo.appendChild(dateSpan);
        resultInfo.appendChild(descSpan);
        resultInfo.appendChild(amountSpan);
        resultInfo.appendChild(idSpan);
        
        resultItem.appendChild(resultInfo);
        
        resultItem.addEventListener('click', () => {
          const sourceHash = direction === 'bank-to-app' 
            ? (matchesDiv as HTMLElement).getAttribute('data-bank-hash') || ''
            : (matchesDiv as HTMLElement).getAttribute('data-app-hash') || '';
          const added = addTransactionFromSearch(direction, sourceHash, result, matchesDiv);
          if (added) {
            // Clear search input and results
            searchInput.value = '';
            searchResults.style.display = 'none';
            searchResults.innerHTML = '';
          }
        });
        
        searchResults.appendChild(resultItem);
      }
    }, 300); // Debounce search
  });
  
  // Hide search results when clicking outside
  document.addEventListener('click', (e) => {
    if (!searchBlock.contains(e.target as Node)) {
      searchResults.style.display = 'none';
    }
  });
  
  searchBlock.appendChild(searchInput);
  searchBlock.appendChild(searchResults);
  matchesDiv.appendChild(searchBlock);
  
  // Create candidate items
  for (const candidate of candidates) {
    const item = document.createElement('div');
    item.className = 'probable-match-item';
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'probable-match-checkbox';
    
    const info = document.createElement('div');
    info.className = 'probable-match-info';
    
    const dateSpan = document.createElement('span');
    dateSpan.className = 'probable-match-date';
    
    const descSpan = document.createElement('span');
    descSpan.className = 'probable-match-description';
    
    const amountSpan = document.createElement('span');
    amountSpan.className = 'probable-match-amount';
    
    const idSpan = document.createElement('span');
    idSpan.className = 'probable-match-id';
    
    if (direction === 'bank-to-app') {
      // Bank-to-app: candidate is an app transaction
      const appCandidate = candidate as {
        appHash: string;
        appDate: string;
        appCategory: string;
        appNote: string;
        appAmount: number;
        appWallet: string;
        appType: string;
        appCurrency: string;
        appLabels: string;
        appAuthor: string;
      };
      
      checkbox.setAttribute('data-app-hash', appCandidate.appHash);
      checkbox.setAttribute('data-app-date', appCandidate.appDate);
      checkbox.setAttribute('data-app-category', appCandidate.appCategory);
      checkbox.setAttribute('data-app-note', appCandidate.appNote);
      checkbox.setAttribute('data-app-amount', String(appCandidate.appAmount));
      checkbox.setAttribute('data-app-wallet', appCandidate.appWallet);
      checkbox.setAttribute('data-app-type', appCandidate.appType);
      checkbox.setAttribute('data-app-currency', appCandidate.appCurrency);
      checkbox.setAttribute('data-app-labels', appCandidate.appLabels);
      checkbox.setAttribute('data-app-author', appCandidate.appAuthor);
      
      dateSpan.textContent = formatDate(appCandidate.appDate);
      descSpan.textContent = appCandidate.appNote || appCandidate.appCategory;
      amountSpan.textContent = formatAmount(appCandidate.appAmount) + ' EUR';
      amountSpan.className += ' ' + getAmountClass(appCandidate.appAmount);
      // Display orderNumber for ID
      const appOrderNumber = window.__INITIAL_RESULT__?.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === appCandidate.appHash)?.orderNumber?.replace('app-', '') || 
        window.__INITIAL_RESULT__?.matched?.flatMap(m => m.apps || []).find((tx: SerializedAppTransaction) => tx.hash === appCandidate.appHash)?.orderNumber?.replace('app-', '') || 
        appCandidate.appHash.substring(0, 8);
      idSpan.textContent = 'A-' + appOrderNumber;
    } else {
      // App-to-bank: candidate is a bank transaction
      const bankCandidate = candidate as {
        bankHash: string;
        bankDate: string;
        bankDescription: string;
        bankType: string;
        bankAmount: number;
      };
      
      checkbox.setAttribute('data-bank-hash', bankCandidate.bankHash);
      checkbox.setAttribute('data-bank-date', bankCandidate.bankDate);
      checkbox.setAttribute('data-bank-description', bankCandidate.bankDescription);
      checkbox.setAttribute('data-bank-type', bankCandidate.bankType);
      checkbox.setAttribute('data-bank-amount', String(bankCandidate.bankAmount));
      
      dateSpan.textContent = formatDate(bankCandidate.bankDate);
      descSpan.textContent = bankCandidate.bankDescription;
      amountSpan.textContent = formatAmount(bankCandidate.bankAmount) + ' EUR';
      amountSpan.className += ' ' + getAmountClass(bankCandidate.bankAmount);
      // Display orderNumber for ID
      const bankOrderNumber = window.__INITIAL_RESULT__?.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === bankCandidate.bankHash)?.orderNumber?.replace('bank-', '') || 
        window.__INITIAL_RESULT__?.matched?.flatMap(m => m.banks || []).find((tx: SerializedBankTransaction) => tx.hash === bankCandidate.bankHash)?.orderNumber?.replace('bank-', '') || 
        bankCandidate.bankHash.substring(0, 8);
      idSpan.textContent = 'B-' + bankOrderNumber;
    }
    
    info.appendChild(dateSpan);
    info.appendChild(descSpan);
    info.appendChild(amountSpan);
    info.appendChild(idSpan);
    
    item.appendChild(checkbox);
    item.appendChild(info);
    matchesDiv.appendChild(item);
  }
  
  // Create join button
  const joinButton = document.createElement('button');
  joinButton.className = 'join-button';
  joinButton.textContent = 'Join';
  
  if (direction === 'bank-to-app') {
    joinButton.onclick = () => joinTransactionFromBank(joinButton);
    joinButton.setAttribute('data-bank-hash', sourceHash);
    joinButton.setAttribute('data-bank-date', sourceDate);
    joinButton.setAttribute('data-bank-description', sourceData.bankDescription || '');
    joinButton.setAttribute('data-bank-type', sourceData.bankType || '');
    joinButton.setAttribute('data-bank-amount', String(sourceAmount));
  } else {
    joinButton.onclick = () => joinTransactionFromApp(joinButton);
    joinButton.setAttribute('data-app-hash', sourceHash);
    joinButton.setAttribute('data-app-date', sourceDate);
    joinButton.setAttribute('data-app-category', sourceData.appCategory || '');
    joinButton.setAttribute('data-app-note', sourceData.appNote || '');
    joinButton.setAttribute('data-app-amount', String(sourceAmount));
  }
  
  matchesDiv.appendChild(joinButton);
  
  matchesCell.appendChild(matchesDiv);
  matchesRow.appendChild(matchesCell);
  
  return matchesRow;
}

// Wrapper functions for backward compatibility
function createProbableMatchesForBank(bankHash: string, bankDate: string, bankDescription: string, bankType: string, bankAmount: number): HTMLElement | null {
  return createProbableMatches('bank-to-app', bankHash, bankDate, bankAmount, {
    bankDescription,
    bankType,
  });
}

function createProbableMatchesForApp(appHash: string, appDate: string, appCategory: string, appNote: string, appAmount: number): HTMLElement | null {
  return createProbableMatches('app-to-bank', appHash, appDate, appAmount, {
    appCategory,
    appNote,
  });
}

export function splitTransaction(button: HTMLButtonElement): void {
  const row = button.closest('tr') as HTMLTableRowElement;
  if (!row || row.classList.contains('split')) {
    return;
  }

  // Get transaction hashes from data attributes (support both old and new format for migration)
  const bankHashes = (row.dataset.bankHashes || row.dataset.bankHash || row.dataset.bankIds || row.dataset.bankId || '').split(',').filter(h => h.trim());
  const appHashes = (row.dataset.appHashes || row.dataset.appHash || row.dataset.appIds || row.dataset.appId || '').split(',').filter(h => h.trim());

  // Remove the matched row and its ID row from DOM
  const idRow = row.nextElementSibling;
  if (idRow && idRow.classList.contains('transaction-id-row')) {
    idRow.remove();
  }
  row.remove();

  // Remove join from cookies if it exists
  if (bankHashes.length > 0 && appHashes.length > 0) {
    removeJoinFromStorage(bankHashes, appHashes);
  }

  // Calculate next transaction number
  const allRows = document.querySelectorAll('#matched-table tbody tr.match-row, #only-bank-table tbody tr:not(.transaction-id-row), #only-app-table tbody tr.app-transaction-row');
  let nextNumber = allRows.length + 1;
  let totalBankAmount = 0;

  // Helper function to find bank transaction data (supports hash or legacy id)
  function findBankTransactionData(bankHashOrId: string): { valueDate: string; description: string; type: string; amount: number; hash: string } | null {
    // Try to get from __INITIAL_RESULT__ if available
    if (window.__INITIAL_RESULT__) {
      const result = window.__INITIAL_RESULT__;
      // Search in onlyInBank first (support both hash and legacy id)
      let bankTx = result.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === bankHashOrId || tx.orderNumber === bankHashOrId);
      // If not found, search in matched transactions
      if (!bankTx && result.matched) {
        for (const match of result.matched) {
          const banks = match.banks || [];
          bankTx = banks.find((tx: SerializedBankTransaction) => tx.hash === bankHashOrId || tx.orderNumber === bankHashOrId);
          if (bankTx) break;
        }
      }
      if (bankTx) {
        // valueDate is already serialized as ISO string
        return {
          valueDate: bankTx.valueDate || new Date().toISOString(),
          description: bankTx.description || '',
          type: bankTx.type || '',
          amount: bankTx.amount || 0,
          hash: bankTx.hash || ''
        };
      }
    }
    // If not found, we need to reload the page to get full data
    return null;
  }

  // Helper function to find app transaction data (supports hash or legacy id)
  function findAppTransactionData(appHashOrId: string): { date: string; category: string; note: string; amount: number; hash: string } | null {
    // Try to get from __INITIAL_RESULT__ if available
    if (window.__INITIAL_RESULT__) {
      const result = window.__INITIAL_RESULT__;
      // Search in onlyInApp first (support both hash and legacy id)
      let appTx = result.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === appHashOrId || tx.orderNumber === appHashOrId);
      // If not found, search in matched transactions
      if (!appTx && result.matched) {
        for (const match of result.matched) {
          const apps = match.apps || [];
          appTx = apps.find((tx: SerializedAppTransaction) => tx.hash === appHashOrId || tx.orderNumber === appHashOrId);
          if (appTx) break;
        }
      }
      if (appTx) {
        // date is already serialized as ISO string
        return {
          date: appTx.date || new Date().toISOString(),
          category: appTx.category || '',
          note: appTx.note || '',
          amount: appTx.amount || 0,
          hash: appTx.hash || ''
        };
      }
    }
    return null;
  }

  // Add all bank transactions to "Only in Bank" table
  const onlyBankTable = document.querySelector('#only-bank-table tbody');
  if (onlyBankTable) {
    for (const bankHash of bankHashes) {
      const bankTxData = findBankTransactionData(bankHash);
      if (!bankTxData) {
        // If we can't find the data, reload the page to get it from the server
        console.warn(`Cannot find bank transaction data for ${bankHash}, reloading page...`);
        window.location.reload();
        return;
      }

      const bankRow = document.createElement('tr');
      bankRow.setAttribute('data-bank-hash', bankTxData.hash || bankHash);
      bankRow.setAttribute('data-bank-date', bankTxData.valueDate);
      bankRow.setAttribute('data-bank-description', bankTxData.description);
      bankRow.setAttribute('data-bank-type', bankTxData.type);
      bankRow.setAttribute('data-bank-amount', String(bankTxData.amount));
      totalBankAmount += bankTxData.amount;
      
      const numberCell = document.createElement('td');
      numberCell.className = 'number-column';
      numberCell.textContent = String(nextNumber++);
      
      const dateCell = document.createElement('td');
      dateCell.className = 'date';
      dateCell.textContent = formatDate(bankTxData.valueDate);
      
      const descCell = document.createElement('td');
      descCell.className = 'description';
      descCell.textContent = bankTxData.description;
      
      const typeCell = document.createElement('td');
      typeCell.textContent = bankTxData.type;
      
      const amountCell = document.createElement('td');
      amountCell.className = 'amount ' + getAmountClass(bankTxData.amount);
      amountCell.textContent = formatAmount(bankTxData.amount) + ' EUR';
      
      bankRow.appendChild(numberCell);
      bankRow.appendChild(dateCell);
      bankRow.appendChild(descCell);
      bankRow.appendChild(typeCell);
      bankRow.appendChild(amountCell);
      onlyBankTable.appendChild(bankRow);
      
      // Add ID row
      const idRow = document.createElement('tr');
      idRow.className = 'transaction-id-row';
      const idCell = document.createElement('td');
      idCell.colSpan = 5;
      // Get orderNumber from transaction data for display
      const orderNumber = bankTxData.hash ? (window.__INITIAL_RESULT__?.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === bankTxData.hash)?.orderNumber || 
        window.__INITIAL_RESULT__?.matched?.flatMap(m => m.banks || []).find((tx: SerializedBankTransaction) => tx.hash === bankTxData.hash)?.orderNumber || 
        bankHash.replace('bank-', '')) : bankHash.replace('bank-', '');
      const displayNumber = orderNumber.replace('bank-', '');
      idCell.textContent = 'B-' + displayNumber;
      idRow.appendChild(idCell);
      onlyBankTable.appendChild(idRow);
      
      // Add probable matches if any
      const probableMatchesRow = createProbableMatchesForBank(
        bankTxData.hash || bankHash,
        bankTxData.valueDate,
        bankTxData.description,
        bankTxData.type,
        bankTxData.amount
      );
      if (probableMatchesRow) {
        onlyBankTable.appendChild(probableMatchesRow);
      }
    }
  }

  // Add all app transactions to "Only in App" table
  const onlyAppTable = document.querySelector('#only-app-table tbody');
  if (onlyAppTable) {
    for (const appHash of appHashes) {
      const appTxData = findAppTransactionData(appHash);
      if (!appTxData) {
        // If we can't find the data, reload the page to get it from the server
        console.warn(`Cannot find app transaction data for ${appHash}, reloading page...`);
        window.location.reload();
        return;
      }

      const appRow = document.createElement('tr');
      appRow.className = 'app-transaction-row';
      appRow.setAttribute('data-app-hash', appTxData.hash || appHash);
      appRow.setAttribute('data-app-date', appTxData.date);
      appRow.setAttribute('data-app-category', appTxData.category);
      appRow.setAttribute('data-app-note', appTxData.note);
      appRow.setAttribute('data-app-amount', String(appTxData.amount));
      // Set additional attributes that might be needed for probable matches
      // Try to get from initial data if available
      if (window.__INITIAL_RESULT__) {
        const result = window.__INITIAL_RESULT__;
        let appTx = result.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === appHash || tx.orderNumber === appHash);
        if (!appTx && result.matched) {
          for (const match of result.matched) {
            const apps = match.apps || [];
            appTx = apps.find((tx: SerializedAppTransaction) => tx.hash === appHash || tx.orderNumber === appHash);
            if (appTx) break;
          }
        }
        if (appTx) {
          appRow.setAttribute('data-app-wallet', appTx.wallet || '');
          appRow.setAttribute('data-app-type', appTx.type || '');
          appRow.setAttribute('data-app-currency', appTx.currency || '');
          appRow.setAttribute('data-app-labels', appTx.labels || '');
          appRow.setAttribute('data-app-author', appTx.author || '');
        }
      }
      
      const numberCell = document.createElement('td');
      numberCell.className = 'number-column';
      numberCell.textContent = String(nextNumber++);
      
      const dateCell = document.createElement('td');
      dateCell.className = 'date';
      dateCell.textContent = formatDate(appTxData.date);
      
      const categoryCell = document.createElement('td');
      categoryCell.textContent = appTxData.category;
      
      const noteCell = document.createElement('td');
      noteCell.className = 'description';
      noteCell.textContent = appTxData.note;
      
      const amountCell = document.createElement('td');
      amountCell.className = 'amount ' + getAmountClass(appTxData.amount);
      amountCell.textContent = formatAmount(appTxData.amount) + ' EUR';
      
      appRow.appendChild(numberCell);
      appRow.appendChild(dateCell);
      appRow.appendChild(categoryCell);
      appRow.appendChild(noteCell);
      appRow.appendChild(amountCell);
      onlyAppTable.appendChild(appRow);
      
      // Add ID row
      const idRow = document.createElement('tr');
      idRow.className = 'transaction-id-row';
      const idCell = document.createElement('td');
      idCell.colSpan = 5;
      // Get orderNumber from transaction data for display
      const orderNumber = appTxData.hash ? (window.__INITIAL_RESULT__?.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === appTxData.hash)?.orderNumber || 
        window.__INITIAL_RESULT__?.matched?.flatMap(m => m.apps || []).find((tx: SerializedAppTransaction) => tx.hash === appTxData.hash)?.orderNumber || 
        appHash.replace('app-', '')) : appHash.replace('app-', '');
      const displayNumber = orderNumber.replace('app-', '');
      idCell.textContent = 'A-' + displayNumber;
      idRow.appendChild(idCell);
      onlyAppTable.appendChild(idRow);
      
      // Add probable matches if any
      const probableMatchesRow = createProbableMatchesForApp(
        appTxData.hash || appHash,
        appTxData.date,
        appTxData.category,
        appTxData.note,
        appTxData.amount
      );
      if (probableMatchesRow) {
        onlyAppTable.appendChild(probableMatchesRow);
      }
    }
  }

  // Update statistics
  if (currentStats) {
    currentStats.matchedCount--;
    currentStats.onlyInBankCount += bankHashes.length;
    currentStats.onlyInAppCount += appHashes.length;
    currentStats.unmatchedTotal += totalBankAmount;
    rerenderTables();
    updateSummary();
  }
  
  // Recalculate probable matches for all bank transactions to include newly added app transactions
  const allBankRows = document.querySelectorAll('#only-bank-table tbody tr[data-bank-hash]');
  for (const bankRow of Array.from(allBankRows)) {
    const bankHash = bankRow.getAttribute('data-bank-hash') || '';
    const bankDate = bankRow.getAttribute('data-bank-date') || '';
    const bankDescription = bankRow.getAttribute('data-bank-description') || '';
    const bankType = bankRow.getAttribute('data-bank-type') || '';
    const bankAmount = parseFloat(bankRow.getAttribute('data-bank-amount') || '0');
    
    // Check if probable matches row already exists and remove it
    const currentSibling = bankRow.nextElementSibling;
    if (currentSibling && currentSibling.classList.contains('transaction-id-row')) {
      const nextAfterId = currentSibling.nextElementSibling;
      if (nextAfterId && nextAfterId.querySelector('.probable-matches')) {
        // Remove old probable matches to recalculate
        nextAfterId.remove();
      }
    } else if (currentSibling && currentSibling.querySelector('.probable-matches')) {
      currentSibling.remove();
    }
    
    // Create new probable matches (will include newly added app transactions)
    const probableMatchesRow = createProbableMatchesForBank(bankHash, bankDate, bankDescription, bankType, bankAmount);
    if (probableMatchesRow) {
      // Insert after ID row (if exists) or after the bank row itself
      const idRowAfterBank = bankRow.nextElementSibling;
      if (idRowAfterBank && idRowAfterBank.classList.contains('transaction-id-row')) {
        idRowAfterBank.after(probableMatchesRow);
      } else {
        bankRow.after(probableMatchesRow);
      }
    }
  }
  
  // Recalculate probable matches for all app transactions to include newly added bank transactions
  const allAppRows = document.querySelectorAll('#only-app-table tbody tr.app-transaction-row');
  for (const appRow of Array.from(allAppRows)) {
    const appHash = appRow.getAttribute('data-app-hash') || '';
    const appDate = appRow.getAttribute('data-app-date') || '';
    const appCategory = appRow.getAttribute('data-app-category') || '';
    const appNote = appRow.getAttribute('data-app-note') || '';
    const appAmount = parseFloat(appRow.getAttribute('data-app-amount') || '0');
    
    // Check if probable matches row already exists
    const currentSibling = appRow.nextElementSibling;
    let probableMatchesRowToRemove: HTMLElement | null = null;
    
    if (currentSibling && currentSibling.classList.contains('transaction-id-row')) {
      const nextAfterId = currentSibling.nextElementSibling;
      if (nextAfterId && nextAfterId.querySelector('.probable-matches')) {
        probableMatchesRowToRemove = nextAfterId as HTMLElement;
      }
    } else if (currentSibling && currentSibling.querySelector('.probable-matches')) {
      probableMatchesRowToRemove = currentSibling as HTMLElement;
    }
    
    // Remove old probable matches if they exist
    if (probableMatchesRowToRemove) {
      probableMatchesRowToRemove.remove();
    }
    
    // Create new probable matches (will include newly added bank transactions)
    const newProbableMatchesRow = createProbableMatchesForApp(appHash, appDate, appCategory, appNote, appAmount);
    if (newProbableMatchesRow) {
      // Insert after ID row (if exists) or after the app row itself
      const idRowAfterApp = appRow.nextElementSibling;
      if (idRowAfterApp && idRowAfterApp.classList.contains('transaction-id-row')) {
        idRowAfterApp.after(newProbableMatchesRow);
      } else {
        appRow.after(newProbableMatchesRow);
      }
    }
  }
}

// Helper function to create a matched row with multiple transactions
function createMatchedRow(banks: Array<{ hash: string; date: string; description: string; type: string; amount: number }>, 
                          apps: Array<{ hash: string; date: string; category: string; note: string; amount: number }>,
                          isHypothetical: boolean = true): { matchRow: HTMLTableRowElement; idRow: HTMLTableRowElement } {
  const matchRow = document.createElement('tr');
  matchRow.className = 'match-row';
  if (isHypothetical) {
    matchRow.setAttribute('data-is-hypothetical', 'true');
  }
  matchRow.setAttribute('data-bank-hashes', banks.map(b => b.hash).join(','));
  matchRow.setAttribute('data-app-hashes', apps.map(a => a.hash).join(','));
  
  const allRows = document.querySelectorAll('#matched-table tbody tr.match-row, #only-bank-table tbody tr:not(.transaction-id-row), #only-app-table tbody tr.app-transaction-row');
  const nextNumber = allRows.length + 1;
  
  const numberCell = document.createElement('td');
  numberCell.className = 'number-column';
  numberCell.textContent = String(nextNumber);
  
  const dateCell = document.createElement('td');
  dateCell.className = 'date';
  dateCell.textContent = formatDate(banks[0].date);
  
  const bankDescCell = document.createElement('td');
  bankDescCell.className = 'description';
  const bankDescText = document.createTextNode(banks.length > 1 ? banks.map(b => b.description).join('; ') : banks[0].description);
  bankDescCell.appendChild(bankDescText);
  if (isHypothetical) {
    const badge = document.createElement('span');
    badge.className = 'hypothetical-badge';
    badge.textContent = 'Possibly Related';
    bankDescCell.appendChild(badge);
  }
  
  const appDescCell = document.createElement('td');
  appDescCell.className = 'description';
  appDescCell.textContent = apps.length > 1 ? apps.map(a => a.note || a.category).join('; ') : (apps[0].note || apps[0].category);
  
  const appTotalAmount = apps.reduce((sum, a) => sum + a.amount, 0);
  const appAmountCell = document.createElement('td');
  appAmountCell.className = 'amount ' + getAmountClass(appTotalAmount);
  appAmountCell.textContent = formatAmount(appTotalAmount) + ' EUR';
  
  const bankTotalAmount = banks.reduce((sum, b) => sum + b.amount, 0);
  const amountCell = document.createElement('td');
  amountCell.className = 'amount ' + getAmountClass(bankTotalAmount);
  amountCell.textContent = formatAmount(bankTotalAmount) + ' EUR';
  
  const actionsCell = document.createElement('td');
  actionsCell.className = 'actions-column';
  const splitButton = document.createElement('button');
  splitButton.className = 'split-button';
  splitButton.textContent = 'Split';
  splitButton.onclick = () => splitTransaction(splitButton);
  splitButton.setAttribute('title', 'Split transactions');
  actionsCell.appendChild(splitButton);
  
  matchRow.appendChild(numberCell);
  matchRow.appendChild(dateCell);
  matchRow.appendChild(bankDescCell);
  matchRow.appendChild(appDescCell);
  matchRow.appendChild(appAmountCell);
  matchRow.appendChild(amountCell);
  matchRow.appendChild(actionsCell);
  
  // Create ID row
  const idRow = document.createElement('tr');
  idRow.className = 'transaction-id-row';
  const idCell = document.createElement('td');
  idCell.colSpan = 7;
  // Get orderNumbers for display
  const bankNumbers = banks.map(b => {
    const orderNumber = window.__INITIAL_RESULT__?.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === b.hash)?.orderNumber?.replace('bank-', '') || 
      window.__INITIAL_RESULT__?.matched?.flatMap(m => m.banks || []).find((tx: SerializedBankTransaction) => tx.hash === b.hash)?.orderNumber?.replace('bank-', '') || 
      '?';
    return 'B-' + orderNumber;
  }).join(', ');
  const appNumbers = apps.map(a => {
    const orderNumber = window.__INITIAL_RESULT__?.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === a.hash)?.orderNumber?.replace('app-', '') || 
      window.__INITIAL_RESULT__?.matched?.flatMap(m => m.apps || []).find((tx: SerializedAppTransaction) => tx.hash === a.hash)?.orderNumber?.replace('app-', '') || 
      '?';
    return 'A-' + orderNumber;
  }).join(', ');
  idCell.textContent = bankNumbers + (bankNumbers && appNumbers ? ', ' : '') + appNumbers;
  idRow.appendChild(idCell);
  
  return { matchRow, idRow };
}

// Join transaction from bank side (1 bank -> many apps)
export function joinTransactionFromBank(button: HTMLButtonElement): void {
  if (button.disabled || !currentStats) {
    return;
  }
  
  const bankHash = button.dataset.bankHash || button.dataset.bankId || '';
  if (!bankHash) return;
  
  // Find the probable matches container
  const probableMatchesDiv = button.closest('.probable-matches');
  if (!probableMatchesDiv) return;
  
  // Get all checked checkboxes
  const checkedCheckboxes = probableMatchesDiv.querySelectorAll('.probable-match-checkbox:checked') as NodeListOf<HTMLInputElement>;
  if (checkedCheckboxes.length === 0) {
    alert('Please select at least one transaction to join');
    return;
  }
  
  // Get bank transaction data (support both hash and legacy id)
  const bankRow = document.querySelector(`#only-bank-table tbody tr[data-bank-hash="${bankHash}"], #only-bank-table tbody tr[data-bank-id="${bankHash}"]`) as HTMLTableRowElement;
  if (!bankRow) return;
  
  const bankData = {
    hash: bankHash,
    date: bankRow.getAttribute('data-bank-date') || '',
    description: bankRow.getAttribute('data-bank-description') || '',
    type: bankRow.getAttribute('data-bank-type') || '',
    amount: parseFloat(bankRow.getAttribute('data-bank-amount') || '0')
  };
  
  // Get selected app transactions
  const appTransactions: Array<{ hash: string; date: string; category: string; note: string; amount: number }> = [];
  const appHashes: string[] = [];
  
  for (const checkbox of Array.from(checkedCheckboxes)) {
    const appHash = checkbox.getAttribute('data-app-hash') || checkbox.getAttribute('data-app-id') || '';
    if (appHash) {
      appHashes.push(appHash);
      appTransactions.push({
        hash: appHash,
        date: checkbox.getAttribute('data-app-date') || '',
        category: checkbox.getAttribute('data-app-category') || '',
        note: checkbox.getAttribute('data-app-note') || '',
        amount: parseFloat(checkbox.getAttribute('data-app-amount') || '0')
      });
    }
  }
  
  if (appTransactions.length === 0) return;
  
  // Add to matched table
  let matchedTable = document.querySelector('#matched-table tbody') as HTMLTableSectionElement;
  if (!matchedTable) {
    const container = document.querySelector('.container');
    if (container) {
      const matchedH2 = document.createElement('h2');
      matchedH2.textContent = 'Matched Transactions';
      const matchedTableEl = document.createElement('table');
      matchedTableEl.id = 'matched-table';
      matchedTableEl.innerHTML = `
        <thead>
          <tr>
            <th class="number-column">№</th>
            <th>Date</th>
            <th>Bank Description</th>
            <th>App Description</th>
            <th>App Amount</th>
            <th>Amount</th>
            <th class="actions-column">Actions</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;
      matchedTable = matchedTableEl.querySelector('tbody') as HTMLTableSectionElement;
      const firstH2 = container.querySelector('h2:not(:first-child)');
      if (firstH2) {
        container.insertBefore(matchedH2, firstH2);
        container.insertBefore(matchedTableEl, matchedH2.nextSibling);
      }
    }
  }
  
  if (matchedTable) {
    const { matchRow, idRow } = createMatchedRow([bankData], appTransactions, true);
    matchedTable.appendChild(matchRow);
    matchedTable.appendChild(idRow);
  }
  
  // Remove bank transaction from onlyInBank
  const onlyBankTable = document.querySelector('#only-bank-table tbody');
  if (onlyBankTable && bankRow) {
    const idRow = bankRow.nextElementSibling;
    if (idRow && idRow.classList.contains('transaction-id-row')) {
      const probableMatchesRow = idRow.nextElementSibling;
      if (probableMatchesRow && probableMatchesRow.querySelector('.probable-matches')) {
        probableMatchesRow.remove();
      }
      idRow.remove();
    }
    bankRow.remove();
    currentStats.onlyInBankCount--;
    currentStats.unmatchedTotal -= bankData.amount;
  }
  
  // Remove app transactions from onlyInApp
  for (const appHash of appHashes) {
    const appRow = document.querySelector(`#only-app-table tbody tr.app-transaction-row[data-app-hash="${appHash}"], #only-app-table tbody tr.app-transaction-row[data-app-id="${appHash}"]`) as HTMLTableRowElement;
    if (appRow) {
      const idRow = appRow.nextElementSibling;
      if (idRow && idRow.classList.contains('transaction-id-row')) {
        const probableMatchesRow = idRow.nextElementSibling;
        if (probableMatchesRow && probableMatchesRow.querySelector('.probable-matches')) {
          probableMatchesRow.remove();
        }
        idRow.remove();
      }
      appRow.remove();
      currentStats.onlyInAppCount--;
    }
  }
  
  // Remove probable matches from other transactions
  removeProbableMatchesForTransactions([bankHash], appHashes);
  
  // Save to cookies
  saveJoinToStorage([bankHash], appHashes);
  
  // Update statistics
  currentStats.matchedCount++;
  currentStats.difference = currentStats.bankTotal - currentStats.appTotal;
  
  rerenderTables();
  updateSummary();
}

// Join transaction from app side (1 app -> many banks)
export function joinTransactionFromApp(button: HTMLButtonElement): void {
  if (button.disabled || !currentStats) {
    return;
  }
  
  const appHash = button.dataset.appHash || button.dataset.appId || '';
  if (!appHash) return;
  
  // Find the probable matches container
  const probableMatchesDiv = button.closest('.probable-matches');
  if (!probableMatchesDiv) return;
  
  // Get all checked checkboxes
  const checkedCheckboxes = probableMatchesDiv.querySelectorAll('.probable-match-checkbox:checked') as NodeListOf<HTMLInputElement>;
  if (checkedCheckboxes.length === 0) {
    alert('Please select at least one transaction to join');
    return;
  }
  
  // Get app transaction data (support both hash and legacy id)
  const appRow = document.querySelector(`#only-app-table tbody tr.app-transaction-row[data-app-hash="${appHash}"], #only-app-table tbody tr.app-transaction-row[data-app-id="${appHash}"]`) as HTMLTableRowElement;
  if (!appRow) return;
  
  const appData = {
    hash: appHash,
    date: appRow.getAttribute('data-app-date') || '',
    category: appRow.getAttribute('data-app-category') || '',
    note: appRow.getAttribute('data-app-note') || '',
    amount: parseFloat(appRow.getAttribute('data-app-amount') || '0')
  };
  
  // Get selected bank transactions
  const bankTransactions: Array<{ hash: string; date: string; description: string; type: string; amount: number }> = [];
  const bankHashes: string[] = [];
  
  for (const checkbox of Array.from(checkedCheckboxes)) {
    const bankHash = checkbox.getAttribute('data-bank-hash') || checkbox.getAttribute('data-bank-id') || '';
    if (bankHash) {
      bankHashes.push(bankHash);
      bankTransactions.push({
        hash: bankHash,
        date: checkbox.getAttribute('data-bank-date') || '',
        description: checkbox.getAttribute('data-bank-description') || '',
        type: checkbox.getAttribute('data-bank-type') || '',
        amount: parseFloat(checkbox.getAttribute('data-bank-amount') || '0')
      });
    }
  }
  
  if (bankTransactions.length === 0) return;
  
  // Add to matched table
  let matchedTable = document.querySelector('#matched-table tbody') as HTMLTableSectionElement;
  if (!matchedTable) {
    const container = document.querySelector('.container');
    if (container) {
      const matchedH2 = document.createElement('h2');
      matchedH2.textContent = 'Matched Transactions';
      const matchedTableEl = document.createElement('table');
      matchedTableEl.id = 'matched-table';
      matchedTableEl.innerHTML = `
        <thead>
          <tr>
            <th class="number-column">№</th>
            <th>Date</th>
            <th>Bank Description</th>
            <th>App Description</th>
            <th>App Amount</th>
            <th>Amount</th>
            <th class="actions-column">Actions</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;
      matchedTable = matchedTableEl.querySelector('tbody') as HTMLTableSectionElement;
      const firstH2 = container.querySelector('h2:not(:first-child)');
      if (firstH2) {
        container.insertBefore(matchedH2, firstH2);
        container.insertBefore(matchedTableEl, matchedH2.nextSibling);
      }
    }
  }
  
  if (matchedTable) {
    const { matchRow, idRow } = createMatchedRow(bankTransactions, [appData], true);
    matchedTable.appendChild(matchRow);
    matchedTable.appendChild(idRow);
  }
  
  // Remove app transaction from onlyInApp
  const onlyAppTable = document.querySelector('#only-app-table tbody');
  if (onlyAppTable && appRow) {
    const idRow = appRow.nextElementSibling;
    if (idRow && idRow.classList.contains('transaction-id-row')) {
      const probableMatchesRow = idRow.nextElementSibling;
      if (probableMatchesRow && probableMatchesRow.querySelector('.probable-matches')) {
        probableMatchesRow.remove();
      }
      idRow.remove();
    }
    appRow.remove();
    currentStats.onlyInAppCount--;
  }
  
  // Remove bank transactions from onlyInBank
  let totalBankAmount = 0;
  for (const bankHash of bankHashes) {
    const bankRow = document.querySelector(`#only-bank-table tbody tr[data-bank-hash="${bankHash}"], #only-bank-table tbody tr[data-bank-id="${bankHash}"]`) as HTMLTableRowElement;
    if (bankRow) {
      totalBankAmount += parseFloat(bankRow.getAttribute('data-bank-amount') || '0');
      const idRow = bankRow.nextElementSibling;
      if (idRow && idRow.classList.contains('transaction-id-row')) {
        const probableMatchesRow = idRow.nextElementSibling;
        if (probableMatchesRow && probableMatchesRow.querySelector('.probable-matches')) {
          probableMatchesRow.remove();
        }
        idRow.remove();
      }
      bankRow.remove();
      currentStats.onlyInBankCount--;
    }
  }
  currentStats.unmatchedTotal -= totalBankAmount;
  
  // Remove probable matches from other transactions
  removeProbableMatchesForTransactions(bankHashes, [appHash]);
  
  // Save to cookies
  saveJoinToStorage(bankHashes, [appHash]);
  
  // Update statistics
  currentStats.matchedCount++;
  currentStats.difference = currentStats.bankTotal - currentStats.appTotal;
  
  rerenderTables();
  updateSummary();
}

// Helper function to remove probable matches for given transactions
function removeProbableMatchesForTransactions(bankHashes: string[], appHashes: string[]): void {
  // Remove from all probable matches sections
  const allProbableMatches = document.querySelectorAll('.probable-matches');
  for (const matchesDiv of Array.from(allProbableMatches)) {
    let removedAny = false;
    const items = matchesDiv.querySelectorAll('.probable-match-item');
    for (const item of Array.from(items)) {
      const checkbox = item.querySelector('.probable-match-checkbox') as HTMLInputElement;
      if (checkbox) {
        const itemBankHash = checkbox.getAttribute('data-bank-hash') || checkbox.getAttribute('data-bank-id');
        const itemAppHash = checkbox.getAttribute('data-app-hash') || checkbox.getAttribute('data-app-id');
        if ((itemBankHash && bankHashes.includes(itemBankHash)) || (itemAppHash && appHashes.includes(itemAppHash))) {
          item.remove();
          removedAny = true;
        }
      }
    }
    // If no items left, remove the entire section
    if (removedAny) {
      const remainingItems = matchesDiv.querySelectorAll('.probable-match-item');
      if (remainingItems.length === 0) {
        const probableMatchesRow = matchesDiv.closest('tr');
        if (probableMatchesRow) {
          probableMatchesRow.remove();
        }
      }
    }
  }
}

// Legacy function for backward compatibility (1-to-1 joins)
export function joinTransaction(button: HTMLButtonElement): void {
  if (button.disabled || !currentStats) {
    return;
  }

  // Get transaction data from data attributes (support both hash and legacy id)
  const bankHash = button.dataset.bankHash || button.dataset.bankId || '';
  const bankDate = button.dataset.bankDate || '';
  const bankDescription = button.dataset.bankDescription || '';
  const bankType = button.dataset.bankType || '';
  const bankAmount = parseFloat(button.dataset.bankAmount || '0');

  const appHash = button.dataset.appHash || button.dataset.appId || '';
  const appDate = button.dataset.appDate || '';
  const appCategory = button.dataset.appCategory || '';
  const appNote = button.dataset.appNote || '';
  const appAmount = parseFloat(button.dataset.appAmount || '0');

  if (!bankHash || !appHash) return;

  // Add to matched table (create if doesn't exist)
  let matchedTable = document.querySelector('#matched-table tbody') as HTMLTableSectionElement;
  if (!matchedTable) {
    const container = document.querySelector('.container');
    if (container) {
      const matchedH2 = document.createElement('h2');
      matchedH2.textContent = 'Matched Transactions';
      const matchedTableEl = document.createElement('table');
      matchedTableEl.id = 'matched-table';
      matchedTableEl.innerHTML = `
        <thead>
          <tr>
            <th class="number-column">№</th>
            <th>Date</th>
            <th>Bank Description</th>
            <th>App Description</th>
            <th>App Amount</th>
            <th>Amount</th>
            <th class="actions-column">Actions</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;
      matchedTable = matchedTableEl.querySelector('tbody') as HTMLTableSectionElement;
      const firstH2 = container.querySelector('h2:not(:first-child)');
      if (firstH2) {
        container.insertBefore(matchedH2, firstH2);
        container.insertBefore(matchedTableEl, matchedH2.nextSibling);
      }
    }
  }
  
  if (matchedTable) {
    const bankData = { hash: bankHash, date: bankDate, description: bankDescription, type: bankType, amount: bankAmount };
    const appData = { hash: appHash, date: appDate, category: appCategory, note: appNote, amount: appAmount };
    const { matchRow, idRow } = createMatchedRow([bankData], [appData], true);
    matchedTable.appendChild(matchRow);
    matchedTable.appendChild(idRow);
  }

  // Remove bank transaction from "Only in Bank" table if it exists there
  // Search by data-bank-hash or data-bank-id attribute for exact match
  // DOM structure: bank-transaction-row -> transaction-id-row -> probable-matches-row (optional)
  const onlyBankTable = document.querySelector('#only-bank-table tbody');
  if (onlyBankTable && bankHash) {
    // Find row by data-bank-hash or data-bank-id attribute
    const bankRow = onlyBankTable.querySelector(`tr[data-bank-hash="${bankHash}"], tr[data-bank-id="${bankHash}"]`) as HTMLTableRowElement;
    if (bankRow) {
      // Remove ID row if it's the next sibling
      const idRow = bankRow.nextElementSibling;
      if (idRow && idRow.classList.contains('transaction-id-row')) {
        // Check if there's a probable matches row after the ID row
        const probableMatchesRow = idRow.nextElementSibling;
        if (probableMatchesRow && probableMatchesRow.querySelector('.probable-matches')) {
          probableMatchesRow.remove();
        }
        idRow.remove();
      }
      bankRow.remove();
      currentStats.onlyInBankCount--;
      currentStats.unmatchedTotal -= bankAmount;
    }
  }

  // Find and remove the app transaction row and probable matches section
  // DOM structure: app-transaction-row -> transaction-id-row -> tr (with probable-matches)
  const probableMatchesRow = button.closest('tr') as HTMLTableRowElement;
  if (probableMatchesRow) {
    // Find the transaction-id-row (previous sibling)
    const idRow = probableMatchesRow.previousElementSibling as HTMLTableRowElement | null;
    
    // Find the app-transaction-row (previous sibling of idRow)
    const appTransactionRow = idRow?.previousElementSibling as HTMLTableRowElement | null;
    
    if (appTransactionRow && appTransactionRow.classList.contains('app-transaction-row')) {
      // Remove in order: app-transaction-row -> transaction-id-row -> probable-matches-row
      appTransactionRow.remove();
      if (idRow && idRow.classList.contains('transaction-id-row')) {
        idRow.remove();
      }
      currentStats.onlyInAppCount--;
    }
    // Remove the probable matches row (which contains the button we clicked)
    probableMatchesRow.remove();
  }

  // Remove probable matches from other transactions
  removeProbableMatchesForTransactions([bankHash], [appHash]);
  
  // Disable the button
  button.disabled = true;
  button.textContent = 'Joined';

  // Save to cookies
  saveJoinToStorage([bankHash], [appHash]);

  // Update statistics
  currentStats.matchedCount++;
  // bankTotal and appTotal don't change (matched transactions are already included)
  // unmatchedTotal is updated when bank transaction is removed from onlyInBank
  // difference is recalculated
  currentStats.difference = currentStats.bankTotal - currentStats.appTotal;
  // Total transactions count stays the same (2 transactions become 1 match)

  // Re-render tables to update numbering
  rerenderTables();
  // Update summary with new statistics
  updateSummary();
}

export function scrollToTop(): void {
  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}

// Restore all saved JOIN pairs from cookies
function restoreJoinsFromStorage(): void {
  try {
    const joins = loadJoinsFromStorage();
    if (joins.length === 0) {
      return;
    }

    // Process each join group
    for (const group of joins) {
      if (group.banks.length === 0 || group.apps.length === 0) {
        continue;
      }
      
      // For 1-to-1 joins, try to use legacy joinTransaction
      if (group.banks.length === 1 && group.apps.length === 1) {
        const bankId = group.banks[0];
        const appId = group.apps[0];
        
        // Try to find a join button for this pair (legacy format)
        const joinButton = document.querySelector(`.join-button[data-bank-id="${bankId}"][data-app-id="${appId}"]`) as HTMLButtonElement;
        if (joinButton && !joinButton.disabled) {
          joinTransaction(joinButton);
          continue;
        }
      }
      
      // For 1-to-many joins, we need to programmatically create the match
      // Since we don't have buttons for these, we'll need to create the matched row directly
      // This is a simplified approach - in a full implementation, we'd need to get transaction data
      // from the initial result data
      if (window.__INITIAL_RESULT__) {
        const result = window.__INITIAL_RESULT__;
        
        // Get bank transactions (support both hash and legacy id/orderNumber)
        const bankTransactions: SerializedBankTransaction[] = [];
        for (const bankHashOrId of group.banks) {
          let bankTx = result.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === bankHashOrId || tx.orderNumber === bankHashOrId);
          if (!bankTx && result.matched) {
            for (const match of result.matched) {
              const banks = match.banks || [];
              bankTx = banks.find((tx: SerializedBankTransaction) => tx.hash === bankHashOrId || tx.orderNumber === bankHashOrId);
              if (bankTx) break;
            }
          }
          if (bankTx) {
            bankTransactions.push(bankTx);
          }
        }
        
        // Get app transactions (support both hash and legacy id/orderNumber)
        const appTransactions: SerializedAppTransaction[] = [];
        for (const appHashOrId of group.apps) {
          let appTx = result.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === appHashOrId || tx.orderNumber === appHashOrId);
          if (!appTx && result.matched) {
            for (const match of result.matched) {
              const apps = match.apps || [];
              appTx = apps.find((tx: SerializedAppTransaction) => tx.hash === appHashOrId || tx.orderNumber === appHashOrId);
              if (appTx) break;
            }
          }
          if (appTx) {
            appTransactions.push(appTx);
          }
        }
        
        if (bankTransactions.length > 0 && appTransactions.length > 0) {
          // Create matched row programmatically
          let matchedTable = document.querySelector('#matched-table tbody') as HTMLTableSectionElement;
          if (!matchedTable) {
            const container = document.querySelector('.container');
            if (container) {
              const matchedH2 = document.createElement('h2');
              matchedH2.textContent = 'Matched Transactions';
              const matchedTableEl = document.createElement('table');
              matchedTableEl.id = 'matched-table';
              matchedTableEl.innerHTML = `
                <thead>
                  <tr>
                    <th class="number-column">№</th>
                    <th>Date</th>
                    <th>Bank Description</th>
                    <th>App Description</th>
                    <th>App Amount</th>
                    <th>Amount</th>
                    <th class="actions-column">Actions</th>
                  </tr>
                </thead>
                <tbody></tbody>
              `;
              matchedTable = matchedTableEl.querySelector('tbody') as HTMLTableSectionElement;
              const firstH2 = container.querySelector('h2:not(:first-child)');
              if (firstH2) {
                container.insertBefore(matchedH2, firstH2);
                container.insertBefore(matchedTableEl, matchedH2.nextSibling);
              }
            }
          }
          
          if (matchedTable) {
            const banksData = bankTransactions.map((tx: SerializedBankTransaction) => ({
              hash: tx.hash,
              date: tx.valueDate || '',
              description: tx.description || '',
              type: tx.type || '',
              amount: tx.amount || 0
            }));
            
            const appsData = appTransactions.map((tx: SerializedAppTransaction) => ({
              hash: tx.hash,
              date: tx.date || '',
              category: tx.category || '',
              note: tx.note || '',
              amount: tx.amount || 0
            }));
            
            const { matchRow, idRow } = createMatchedRow(banksData, appsData, true);
            matchedTable.appendChild(matchRow);
            matchedTable.appendChild(idRow);
            
            // Remove transactions from onlyInBank and onlyInApp tables
            for (const bankHashOrId of group.banks) {
              const bankRow = document.querySelector(`#only-bank-table tbody tr[data-bank-hash="${bankHashOrId}"], #only-bank-table tbody tr[data-bank-id="${bankHashOrId}"]`);
              if (bankRow) {
                const idRow = bankRow.nextElementSibling;
                if (idRow && idRow.classList.contains('transaction-id-row')) {
                  const probableMatchesRow = idRow.nextElementSibling;
                  if (probableMatchesRow && probableMatchesRow.querySelector('.probable-matches')) {
                    probableMatchesRow.remove();
                  }
                  idRow.remove();
                }
                bankRow.remove();
                if (currentStats) {
                  currentStats.onlyInBankCount--;
                  const bankTx = bankTransactions.find((tx: SerializedBankTransaction) => tx.hash === bankHashOrId || tx.orderNumber === bankHashOrId);
                  if (bankTx) {
                    currentStats.unmatchedTotal -= bankTx.amount || 0;
                  }
                }
              }
            }
            
            for (const appHashOrId of group.apps) {
              const appRow = document.querySelector(`#only-app-table tbody tr.app-transaction-row[data-app-hash="${appHashOrId}"], #only-app-table tbody tr.app-transaction-row[data-app-id="${appHashOrId}"]`);
              if (appRow) {
                const idRow = appRow.nextElementSibling;
                if (idRow && idRow.classList.contains('transaction-id-row')) {
                  const probableMatchesRow = idRow.nextElementSibling;
                  if (probableMatchesRow && probableMatchesRow.querySelector('.probable-matches')) {
                    probableMatchesRow.remove();
                  }
                  idRow.remove();
                }
                appRow.remove();
                if (currentStats) {
                  currentStats.onlyInAppCount--;
                }
              }
            }
            
            if (currentStats) {
              currentStats.matchedCount++;
              currentStats.difference = currentStats.bankTotal - currentStats.appTotal;
            }
          }
        }
      }
    }
    
    if (currentStats) {
      rerenderTables();
      updateSummary();
    }
  } catch (error) {
    console.error('Failed to restore joins from cookies:', error);
  }
}

// Clear all cookies and reload the page
export function clearAllJoins(): void {
  try {
    deleteCookie(STORAGE_KEY);
    window.location.reload();
  } catch (error) {
    console.error('Failed to clear cookies:', error);
  }
}

// Make functions available globally for onclick handlers
declare global {
  interface Window {
    splitTransaction: typeof splitTransaction;
    joinTransaction: typeof joinTransaction;
    joinTransactionFromBank: typeof joinTransactionFromBank;
    joinTransactionFromApp: typeof joinTransactionFromApp;
    scrollToTop: typeof scrollToTop;
    clearAllJoins: typeof clearAllJoins;
  }
}

// Make functions globally available immediately (before DOM is ready)
// This is needed because HTML has inline onclick handlers
window.splitTransaction = splitTransaction;
window.joinTransaction = joinTransaction;
window.joinTransactionFromBank = joinTransactionFromBank;
window.joinTransactionFromApp = joinTransactionFromApp;
window.scrollToTop = scrollToTop;
window.clearAllJoins = clearAllJoins;

/**
 * Initialize search functionality for existing probable-matches blocks from template.
 */
function initializeSearchForExistingBlocks(): void {
  const allProbableMatches = document.querySelectorAll('.probable-matches');
  
  for (const matchesDiv of Array.from(allProbableMatches)) {
    // Check if search is already initialized (has event listener)
    const searchInput = matchesDiv.querySelector('.search-input') as HTMLInputElement;
    if (!searchInput || searchInput.dataset.initialized === 'true') {
      continue;
    }
    
    const direction = matchesDiv.hasAttribute('data-bank-id') ? 'bank-to-app' : 'app-to-bank';
    const searchResults = matchesDiv.querySelector('.search-results') as HTMLElement;
    
    if (!searchResults) {
      continue;
    }
    
    // Mark as initialized
    searchInput.dataset.initialized = 'true';
    
    // Handle search input
    let searchTimeout: number | null = null;
    searchInput.addEventListener('input', () => {
      if (searchTimeout !== null) {
        clearTimeout(searchTimeout);
      }
      
      searchTimeout = window.setTimeout(() => {
        const query = searchInput.value.trim();
        if (query.length === 0) {
          searchResults.style.display = 'none';
          searchResults.innerHTML = '';
          return;
        }
        
        const results = searchUnmatchedTransactions(direction, query, matchesDiv as HTMLElement);
        
        if (results.length === 0) {
          searchResults.style.display = 'none';
          searchResults.innerHTML = '';
          return;
        }
        
        searchResults.innerHTML = '';
        searchResults.style.display = 'block';
        
        for (const result of results) {
          const resultItem = document.createElement('div');
          resultItem.className = 'search-result-item';
          
          const dateSpan = document.createElement('span');
          dateSpan.className = 'probable-match-date';
          dateSpan.textContent = formatDate(result.date);
          
          const descSpan = document.createElement('span');
          descSpan.className = 'probable-match-description';
          descSpan.textContent = result.description;
          
          const amountSpan = document.createElement('span');
          amountSpan.className = 'probable-match-amount';
          amountSpan.textContent = formatAmount(result.amount) + ' EUR';
          amountSpan.className += ' ' + getAmountClass(result.amount);
          
          const idSpan = document.createElement('span');
          idSpan.className = 'probable-match-id';
          if (direction === 'bank-to-app') {
            // Find orderNumber from hash
            const appOrderNumber = window.__INITIAL_RESULT__?.onlyInApp?.find((tx: SerializedAppTransaction) => tx.hash === result.hash)?.orderNumber?.replace('app-', '') || 
              window.__INITIAL_RESULT__?.matched?.flatMap(m => m.apps || []).find((tx: SerializedAppTransaction) => tx.hash === result.hash)?.orderNumber?.replace('app-', '') || 
              result.hash.substring(0, 8);
            idSpan.textContent = 'A-' + appOrderNumber;
          } else {
            // Find orderNumber from hash
            const bankOrderNumber = window.__INITIAL_RESULT__?.onlyInBank?.find((tx: SerializedBankTransaction) => tx.hash === result.hash)?.orderNumber?.replace('bank-', '') || 
              window.__INITIAL_RESULT__?.matched?.flatMap(m => m.banks || []).find((tx: SerializedBankTransaction) => tx.hash === result.hash)?.orderNumber?.replace('bank-', '') || 
              result.hash.substring(0, 8);
            idSpan.textContent = 'B-' + bankOrderNumber;
          }
          
          const resultInfo = document.createElement('div');
          resultInfo.className = 'probable-match-info';
          resultInfo.appendChild(dateSpan);
          resultInfo.appendChild(descSpan);
          resultInfo.appendChild(amountSpan);
          resultInfo.appendChild(idSpan);
          
          resultItem.appendChild(resultInfo);
          
          resultItem.addEventListener('click', () => {
            const sourceId = direction === 'bank-to-app' 
              ? (matchesDiv as HTMLElement).getAttribute('data-bank-id') || ''
              : (matchesDiv as HTMLElement).getAttribute('data-app-id') || '';
            
            const added = addTransactionFromSearch(direction, sourceId, result, matchesDiv as HTMLElement);
            if (added) {
              // Clear search input and results
              searchInput.value = '';
              searchResults.style.display = 'none';
              searchResults.innerHTML = '';
            }
          });
          
          searchResults.appendChild(resultItem);
        }
      }, 300); // Debounce search
    });
    
    // Hide search results when clicking outside
    document.addEventListener('click', (e) => {
      const searchBlock = matchesDiv.querySelector('.probable-matches-search');
      if (searchBlock && !searchBlock.contains(e.target as Node)) {
        searchResults.style.display = 'none';
      }
    });
  }
}

// Initialize when DOM is ready
function init(): void {
  initializeData();
  // Initialize search for existing probable-matches blocks
  initializeSearchForExistingBlocks();
  // Restore saved JOIN pairs after a short delay to ensure DOM is fully ready
  setTimeout(() => {
    restoreJoinsFromStorage();
    // Re-initialize search after restoring joins (in case new blocks were created)
    initializeSearchForExistingBlocks();
  }, 100);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
