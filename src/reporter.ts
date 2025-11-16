import { resolve } from 'path';
import { readFileSync, existsSync } from 'fs';
import nunjucks from 'nunjucks';
import * as ts from 'typescript';
import type { ReconciliationResult, BankTransaction, AppTransaction } from './types.js';
import type { SerializedReconciliationResult } from './frontend/types.js';

// Configure Nunjucks environment
const env = new nunjucks.Environment(
  new nunjucks.FileSystemLoader(resolve('templates'), {
    noCache: true
  }),
  {
    autoescape: true
  }
);

// Add custom filters matching .eleventy.js configuration
env.addFilter('formatDate', (date: Date) => {
  if (date instanceof Date) {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  }
  return date;
});

env.addFilter('formatAmount', (amount: number) => {
  if (typeof amount === 'number') {
    return amount.toFixed(2);
  }
  return amount;
});

env.addFilter('amountClass', (amount: number) => {
  return amount >= 0 ? 'positive' : 'negative';
});

env.addFilter('dateISO', (date: Date) => {
  if (date instanceof Date) {
    return date.toISOString().split('T')[0]; // Returns YYYY-MM-DD
  }
  return date;
});

env.addFilter('tojson', (obj: unknown) => {
  // JSON.stringify already escapes special characters properly for JSON
  // Return as SafeString to prevent HTML escaping
  const jsonStr = JSON.stringify(obj);
  return new nunjucks.runtime.SafeString(jsonStr);
});

// Runtime TypeScript compilation function
// Uses transpile to avoid resolving imports and including code from imported files
function compileTypeScriptFile(filePath: string, options: ts.CompilerOptions): string {
  try {
    const sourceCode = readFileSync(filePath, 'utf-8');
    
    // Use transpile instead of createProgram to avoid resolving imports
    // This ensures imports remain as-is and we can remove them manually
    const result = ts.transpile(sourceCode, options);
    return result;
  } catch (error) {
    console.error(`Error compiling ${filePath}:`, error);
    return '';
  }
}

// Get frontend TypeScript compiler options
function getFrontendCompilerOptions(): ts.CompilerOptions {
  return {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    lib: ['ES2022', 'DOM'],
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    forceConsistentCasingInFileNames: true,
    declaration: false,
    sourceMap: false,
  };
}

// Compile frontend files at runtime
function compileFrontendFiles(): {
  constantsJs: string;
  utilsJs: string;
  typesJs: string;
  mainJs: string;
} {
  const compilerOptions = getFrontendCompilerOptions();
  const srcPath = resolve('src');
  
  // Compile constants.js (from src/constants.ts)
  const constantsPath = resolve(srcPath, 'constants.ts');
  let constantsJs = '';
  if (existsSync(constantsPath)) {
    constantsJs = compileTypeScriptFile(constantsPath, compilerOptions);
  }
  
  // Compile frontend files
  const frontendPath = resolve(srcPath, 'frontend');
  const utilsJs = existsSync(resolve(frontendPath, 'utils.ts'))
    ? compileTypeScriptFile(resolve(frontendPath, 'utils.ts'), compilerOptions)
    : '';
  
  const typesJs = existsSync(resolve(frontendPath, 'types.ts'))
    ? compileTypeScriptFile(resolve(frontendPath, 'types.ts'), compilerOptions)
    : '';
  
  const mainJs = existsSync(resolve(frontendPath, 'main.ts'))
    ? compileTypeScriptFile(resolve(frontendPath, 'main.ts'), compilerOptions)
    : '';
  
  return { constantsJs, utilsJs, typesJs, mainJs };
}

function readJsFile(basePath: string, fileName: string): string {
  // Check multiple possible paths due to TypeScript output structure
  const possiblePaths = [
    resolve(basePath, fileName),                           // dist/frontend/utils.js
    resolve(basePath, 'frontend', fileName),               // dist/frontend/frontend/utils.js
    resolve(basePath, basePath, fileName)                  // dist/frontend/frontend/utils.js (alternative)
  ];
  
  for (const jsPath of possiblePaths) {
    if (existsSync(jsPath)) {
      try {
        return readFileSync(jsPath, 'utf-8');
      } catch (error) {
        // Continue to next path
      }
    }
  }
  return '';
}

/**
 * Applies manual joins from cookies to the reconciliation result.
 * Handles conflicts between automatic matches and manual corrections.
 * Supports both legacy format (string[]) and new format (Array<{banks: string[], apps: string[]}>).
 */
export function applyManualJoins(result: ReconciliationResult, joins: string[] | Array<{banks: string[]; apps: string[]}>): ReconciliationResult {
  if (!joins || joins.length === 0) {
    return result;
  }

  // Normalize joins to new format
  const joinGroups: Array<{banks: string[]; apps: string[]}> = [];
  for (const join of joins) {
    if (typeof join === 'string') {
      // Legacy format: "bankId|appId"
      const [bankId, appId] = join.split('|');
      if (bankId && appId) {
        joinGroups.push({ banks: [bankId], apps: [appId] });
      }
    } else if (join.banks && join.apps) {
      // New format
      joinGroups.push(join);
    }
  }

  if (joinGroups.length === 0) {
    return result;
  }

  // Create a copy to avoid mutating the original
  const newResult: ReconciliationResult = {
    matched: [...result.matched],
    onlyInBank: [...result.onlyInBank],
    onlyInApp: [...result.onlyInApp],
    probableMatches: [...result.probableMatches],
    probableMatchesForBank: [...result.probableMatchesForBank],
    totals: { ...result.totals }
  };

  // Helper function to find bank transaction by hash (supports legacy id for migration)
  function findBankTransaction(hashOrId: string): { transaction: BankTransaction; source: 'matched' | 'onlyInBank' | null; matchIndex?: number } | null {
    // Check in matched (support both old and new format)
    for (let i = 0; i < newResult.matched.length; i++) {
      const match = newResult.matched[i];
      const banks = match.banks;
      const bankIndex = banks.findIndex(tx => tx.hash === hashOrId || tx.orderNumber === hashOrId);
      if (bankIndex !== -1) {
        return { transaction: banks[bankIndex], source: 'matched', matchIndex: i };
      }
    }
    // Check in onlyInBank
    const bankIndex = newResult.onlyInBank.findIndex(tx => tx.hash === hashOrId || tx.orderNumber === hashOrId);
    if (bankIndex !== -1) {
      return { transaction: newResult.onlyInBank[bankIndex], source: 'onlyInBank' };
    }
    return null;
  }

  // Helper function to find app transaction by hash (supports legacy id for migration)
  function findAppTransaction(hashOrId: string): { transaction: AppTransaction; source: 'matched' | 'onlyInApp' | 'probableMatches' | 'probableMatchesForBank' | null; matchIndex?: number; probableMatchIndex?: number; probableMatchForBankIndex?: number } | null {
    // Check in matched (support both old and new format)
    for (let i = 0; i < newResult.matched.length; i++) {
      const match = newResult.matched[i];
      const apps = match.apps;
      const appIndex = apps.findIndex(tx => tx.hash === hashOrId || tx.orderNumber === hashOrId);
      if (appIndex !== -1) {
        return { transaction: apps[appIndex], source: 'matched', matchIndex: i };
      }
    }
    // Check in onlyInApp
    const appIndex = newResult.onlyInApp.findIndex(tx => tx.hash === hashOrId || tx.orderNumber === hashOrId);
    if (appIndex !== -1) {
      return { transaction: newResult.onlyInApp[appIndex], source: 'onlyInApp' };
    }
    // Check in probableMatches
    for (let i = 0; i < newResult.probableMatches.length; i++) {
      if (newResult.probableMatches[i].app.hash === hashOrId || newResult.probableMatches[i].app.orderNumber === hashOrId) {
        return { transaction: newResult.probableMatches[i].app, source: 'probableMatches', probableMatchIndex: i };
      }
    }
    // Check in probableMatchesForBank (as app candidates)
    for (let i = 0; i < newResult.probableMatchesForBank.length; i++) {
      const appCandidate = newResult.probableMatchesForBank[i].appCandidates.find(app => app.hash === hashOrId || app.orderNumber === hashOrId);
      if (appCandidate) {
        return { transaction: appCandidate, source: 'probableMatchesForBank', probableMatchForBankIndex: i };
      }
    }
    return null;
  }

  // Process each join group
  for (const group of joinGroups) {
    if (group.banks.length === 0 || group.apps.length === 0) {
      continue;
    }

    // Collect all bank and app transactions for this group
    const bankTransactions: BankTransaction[] = [];
    const appTransactions: AppTransaction[] = [];
    const matchedIndicesToRemove = new Set<number>();

    // Find all bank transactions
    for (const bankId of group.banks) {
      const bankInfo = findBankTransaction(bankId);
      if (bankInfo) {
        bankTransactions.push(bankInfo.transaction);
        if (bankInfo.source === 'matched' && bankInfo.matchIndex !== undefined) {
          matchedIndicesToRemove.add(bankInfo.matchIndex);
        }
      }
    }

    // Find all app transactions
    for (const appId of group.apps) {
      const appInfo = findAppTransaction(appId);
      if (appInfo) {
        appTransactions.push(appInfo.transaction);
        if (appInfo.source === 'matched' && appInfo.matchIndex !== undefined) {
          matchedIndicesToRemove.add(appInfo.matchIndex);
        }
      }
    }

    if (bankTransactions.length === 0 || appTransactions.length === 0) {
      continue;
    }

    // Remove transactions from their current locations
    // Remove from matched (remove higher indices first to avoid index shift)
    const indicesToRemove = Array.from(matchedIndicesToRemove).sort((a, b) => b - a);
    for (const index of indicesToRemove) {
      newResult.matched.splice(index, 1);
    }

    // Remove from onlyInBank
    for (const bankHash of group.banks) {
      const bankIndex = newResult.onlyInBank.findIndex(tx => tx.hash === bankHash || tx.orderNumber === bankHash);
      if (bankIndex !== -1) {
        newResult.onlyInBank.splice(bankIndex, 1);
      }
    }

    // Remove from onlyInApp
    for (const appHash of group.apps) {
      const appIndex = newResult.onlyInApp.findIndex(tx => tx.hash === appHash || tx.orderNumber === appHash);
      if (appIndex !== -1) {
        newResult.onlyInApp.splice(appIndex, 1);
      }
    }

    // Remove from probableMatches
    newResult.probableMatches = newResult.probableMatches.filter(pm => !group.apps.includes(pm.app.hash) && !group.apps.includes(pm.app.orderNumber));

    // Remove from probableMatchesForBank
    for (const pm of newResult.probableMatchesForBank) {
      pm.appCandidates = pm.appCandidates.filter(app => !group.apps.includes(app.hash) && !group.apps.includes(app.orderNumber));
    }
    newResult.probableMatchesForBank = newResult.probableMatchesForBank.filter(pm => pm.appCandidates.length > 0);

    // Create new match with all transactions
    newResult.matched.push({
      banks: bankTransactions,
      apps: appTransactions,
      isHypothetical: true,
      hasConflict: indicesToRemove.length > 0 // Mark as conflict if transactions were already matched
    });
  }

  // Clean up probableMatches: remove candidates that are already matched
  // and remove source transactions that are already matched
  const matchedBankHashes = new Set(newResult.matched.flatMap(m => m.banks.map(b => b.hash)));
  const matchedAppHashes = new Set(newResult.matched.flatMap(m => m.apps.map(a => a.hash)));

  /**
   * Cleans up probable matches by removing matched source transactions and matched candidates.
   */
  function cleanupProbableMatches<T extends { app: AppTransaction; bankCandidates: BankTransaction[] } | { bank: BankTransaction; appCandidates: AppTransaction[] }>(
    probableMatches: T[],
    direction: 'app-to-bank' | 'bank-to-app'
  ): T[] {
    if (direction === 'app-to-bank') {
      const pm = probableMatches as Array<{ app: AppTransaction; bankCandidates: BankTransaction[] }>;
      // Filter out probableMatches where app is already matched
      let filtered = pm.filter(p => !matchedAppHashes.has(p.app.hash));
      
      // Remove matched bank transactions from bankCandidates
      for (const p of filtered) {
        p.bankCandidates = p.bankCandidates.filter(bank => !matchedBankHashes.has(bank.hash));
      }
      
      // Remove probableMatches that have no bank candidates left
      return filtered.filter(p => p.bankCandidates.length > 0) as T[];
    } else {
      const pm = probableMatches as Array<{ bank: BankTransaction; appCandidates: AppTransaction[] }>;
      // Filter out probableMatchesForBank where bank is already matched
      let filtered = pm.filter(p => !matchedBankHashes.has(p.bank.hash));
      
      // Remove matched app transactions from appCandidates
      for (const p of filtered) {
        p.appCandidates = p.appCandidates.filter(app => !matchedAppHashes.has(app.hash));
      }
      
      // Remove probableMatchesForBank that have no app candidates left
      return filtered.filter(p => p.appCandidates.length > 0) as T[];
    }
  }

  newResult.probableMatches = cleanupProbableMatches(newResult.probableMatches, 'app-to-bank');
  newResult.probableMatchesForBank = cleanupProbableMatches(newResult.probableMatchesForBank, 'bank-to-app');

  // Recalculate totals
  newResult.totals.bankTotal = newResult.matched.reduce((sum, m) => sum + m.banks.reduce((s, tx) => s + tx.amount, 0), 0) +
                                newResult.onlyInBank.reduce((sum, tx) => sum + tx.amount, 0);
  newResult.totals.appTotal = newResult.matched.reduce((sum, m) => sum + m.apps.reduce((s, tx) => s + tx.amount, 0), 0) +
                               newResult.onlyInApp.reduce((sum, tx) => sum + tx.amount, 0);
  newResult.totals.difference = newResult.totals.bankTotal - newResult.totals.appTotal;
  newResult.totals.unmatchedTotal = newResult.onlyInBank.reduce((sum, tx) => sum + tx.amount, 0);
  newResult.totals.totalTransactions = newResult.matched.reduce((sum, m) => sum + m.banks.length + m.apps.length, 0) + newResult.onlyInBank.length + newResult.onlyInApp.length;

  return newResult;
}

export function generateHtmlReport(result: ReconciliationResult): string {
  // Try to compile frontend files at runtime first, fallback to reading from dist
  let constantsJs = '';
  let utilsJs = '';
  let typesJs = '';
  let mainJs = '';
  
  // Try runtime compilation first
  try {
    const compiled = compileFrontendFiles();
    if (compiled.constantsJs && compiled.utilsJs && compiled.mainJs) {
      constantsJs = compiled.constantsJs;
      utilsJs = compiled.utilsJs;
      typesJs = compiled.typesJs;
      mainJs = compiled.mainJs;
    } else {
      throw new Error('Runtime compilation incomplete');
    }
  } catch (error) {
    // Fallback to reading from dist
    console.warn('Runtime compilation failed, falling back to dist files:', error);
    const basePath = 'dist/frontend';
    // For constants.js, also check the parent dist directory as fallback
    constantsJs = readJsFile(basePath, 'constants.js');
    if (!constantsJs) {
      const distConstantsPath = resolve('dist', 'constants.js');
      if (existsSync(distConstantsPath)) {
        constantsJs = readFileSync(distConstantsPath, 'utf-8');
      }
    }
    utilsJs = readJsFile(basePath, 'utils.js');
    typesJs = readJsFile(basePath, 'types.js');
    mainJs = readJsFile(basePath, 'main.js');
  }
  
  // Combine all JS files, replacing imports with inline code
  let frontendJs = '';
  
  // Helper function to clean up JS code for inline embedding
  function cleanJsCode(code: string): string {
    let cleaned = code;
    // Remove source map comments
    cleaned = cleaned.replace(/\/\/# sourceMappingURL=.*$/gm, '');
    // Remove export {} statements
    cleaned = cleaned.replace(/export\s*\{\s*\};?\s*/g, '');
    // Remove export keywords from function/const/let/var declarations
    cleaned = cleaned.replace(/export\s+(function|const|let|var|class|enum|interface|type)\s+/g, '$1 ');
    // Remove standalone export statements
    cleaned = cleaned.replace(/export\s*\{[^}]*\}\s*;?\s*/g, '');
    // Remove export default
    cleaned = cleaned.replace(/export\s+default\s+/g, '');
    // Remove any remaining export keywords
    cleaned = cleaned.replace(/^\s*export\s+/gm, '');
    return cleaned.trim();
  }
  
  // Add constants.js first (needed by main.js)
  if (constantsJs) {
    frontendJs += cleanJsCode(constantsJs) + '\n\n';
  }
  
  // Add types.js (if needed, though it's just type definitions)
  if (typesJs) {
    frontendJs += cleanJsCode(typesJs) + '\n\n';
  }
  
  // Add utils.js
  if (utilsJs) {
    frontendJs += cleanJsCode(utilsJs) + '\n\n';
  }
  
  // Add main.js, replacing imports
  if (mainJs) {
    let processedMainJs = mainJs;
    // Remove import statements (we've already inlined the code)
    // Match imports more carefully to avoid removing code that looks like imports
    processedMainJs = processedMainJs.replace(/import\s+(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)\s+from\s+['"][^'"]+['"];?\s*/g, '');
    // Remove type-only imports
    processedMainJs = processedMainJs.replace(/import\s+type\s+.*?from\s+['"][^'"]+['"];?\s*/g, '');
    // Remove default imports
    processedMainJs = processedMainJs.replace(/import\s+\w+\s+from\s+['"][^'"]+['"];?\s*/g, '');
    // Clean up exports
    processedMainJs = cleanJsCode(processedMainJs);
    
    // Remove duplicate constant declarations that might have been included from imports
    // This is a safety measure in case TypeScript compiler included constants from imported files
    if (constantsJs) {
      // Extract constant names from constantsJs
      const constantNames = constantsJs.match(/(?:export\s+)?(?:const|let|var)\s+([A-Z_][A-Z0-9_]*)\s*=/g);
      if (constantNames) {
        const names = constantNames.map(m => {
          const match = m.match(/([A-Z_][A-Z0-9_]*)\s*=/);
          return match ? match[1] : null;
        }).filter(Boolean) as string[];
        
        // Remove duplicate declarations from mainJs
        for (const name of names) {
          // Remove duplicate const/let/var declarations
          const duplicatePattern = new RegExp(`(?:const|let|var)\\s+${name}\\s*=[^;]+;?\\s*`, 'g');
          // Only remove if it's not the first occurrence (we want to keep the one from constantsJs)
          const matches = processedMainJs.match(duplicatePattern);
          if (matches && matches.length > 0) {
            // Remove all but keep the structure
            processedMainJs = processedMainJs.replace(duplicatePattern, '');
          }
        }
      }
    }
    
    frontendJs += processedMainJs;
  }
  
  // Serialize result for frontend (convert Dates to ISO strings)
  function serializeResultForFrontend(result: ReconciliationResult): SerializedReconciliationResult {
    return {
      matched: result.matched.map(m => ({
        banks: m.banks.map(b => ({
          ...b,
          valueDate: b.valueDate instanceof Date ? b.valueDate.toISOString() : b.valueDate,
          date: b.date instanceof Date ? b.date.toISOString() : b.date
        })),
        apps: m.apps.map(a => ({
          ...a,
          date: a.date instanceof Date ? a.date.toISOString() : a.date
        })),
        isHypothetical: m.isHypothetical,
        hasConflict: m.hasConflict
      })),
      onlyInBank: result.onlyInBank.map(tx => ({
        ...tx,
        valueDate: tx.valueDate instanceof Date ? tx.valueDate.toISOString() : tx.valueDate,
        date: tx.date instanceof Date ? tx.date.toISOString() : tx.date
      })),
      onlyInApp: result.onlyInApp.map(tx => ({
        ...tx,
        date: tx.date instanceof Date ? tx.date.toISOString() : tx.date
      })),
      probableMatches: result.probableMatches.map(pm => ({
        app: {
          ...pm.app,
          date: pm.app.date instanceof Date ? pm.app.date.toISOString() : pm.app.date
        },
        bankCandidates: pm.bankCandidates.map(b => ({
          ...b,
          valueDate: b.valueDate instanceof Date ? b.valueDate.toISOString() : b.valueDate,
          date: b.date instanceof Date ? b.date.toISOString() : b.date
        }))
      })),
      probableMatchesForBank: result.probableMatchesForBank.map(pm => ({
        bank: {
          ...pm.bank,
          valueDate: pm.bank.valueDate instanceof Date ? pm.bank.valueDate.toISOString() : pm.bank.valueDate,
          date: pm.bank.date instanceof Date ? pm.bank.date.toISOString() : pm.bank.date
        },
        appCandidates: pm.appCandidates.map(a => ({
          ...a,
          date: a.date instanceof Date ? a.date.toISOString() : a.date
        }))
      })),
      totals: result.totals
    };
  }

  const serializedResult = serializeResultForFrontend(result);

  // Render the template with the reconciliation result data and embedded JS
  const html = env.render('report.njk', { result, frontendJs, serializedResult });
  return html;
}
