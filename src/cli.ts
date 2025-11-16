#!/usr/bin/env node

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { reconcile } from './index.js';
import { generateHtmlReport } from './reporter.js';

function formatDateDDMMYYYY(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function main() {
  const args = process.argv.slice(2);
  
  // Use default paths if no arguments provided
  const bankFilePath = args[0] || 'input/bbva.csv';
  const appFilePath = args[1] || 'input/spendee.csv';

  try {
    // Read files
    const bankCsv = readFileSync(resolve(bankFilePath), 'utf-8');
    const appCsv = readFileSync(resolve(appFilePath), 'utf-8');

    // Reconcile transactions
    const result = reconcile(bankCsv, appCsv);

    // Generate and save HTML report
    const htmlReport = generateHtmlReport(result);
    const outputDir = 'output';
    const outputPath = resolve(outputDir, 'report.html');
    
    // Ensure output directory exists
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(outputPath, htmlReport, 'utf-8');
    
    // Copy frontend JS file if it exists
    const frontendJsPath = resolve('dist/frontend/main.js');
    const outputJsPath = resolve(outputDir, 'main.js');
    if (existsSync(frontendJsPath)) {
      copyFileSync(frontendJsPath, outputJsPath);
      console.log(`Frontend JS copied to: ${outputJsPath}`);
    } else {
      console.warn(`Warning: Frontend JS not found at ${frontendJsPath}. Make sure to run 'npm run build:frontend' first.`);
    }
    
    console.log(`\nHTML report saved to: ${outputPath}\n`);

    // Print results
    console.log('\n=== Reconciliation Results ===\n');
    const hypotheticalCount = result.matched.filter(m => m.isHypothetical).length;
    const exactCount = result.matched.length - hypotheticalCount;
    console.log(`Matched transactions: ${result.matched.length} (${exactCount} exact, ${hypotheticalCount} possibly related)`);
    console.log(`Only in bank: ${result.onlyInBank.length}`);
    console.log(`Only in app: ${result.onlyInApp.length}`);
    console.log(`\nTotals:`);
    console.log(`  Bank Total: ${result.totals.bankTotal.toFixed(2)} EUR`);
    console.log(`  App Total: ${result.totals.appTotal.toFixed(2)} EUR`);
    console.log(`  Difference: ${result.totals.difference.toFixed(2)} EUR\n`);

    if (result.matched.length > 0) {
      console.log('Matched transactions:');
      result.matched.slice(0, 10).forEach((match, index) => {
        const hypothetical = match.isHypothetical ? ' [Possibly Related]' : '';
        const firstBank = match.banks[0];
        const bankIds = match.banks.map(b => b.id.replace('bank-', '')).join(', ');
        const appIds = match.apps.map(a => a.id.replace('app-', '')).join(', ');
        const bankTotal = match.banks.reduce((sum, b) => sum + b.amount, 0);
        const description = match.banks.length > 1 
          ? `${match.banks.length} banks (B-${bankIds})` 
          : firstBank.description;
        console.log(
          `  ${index + 1}. ${formatDateDDMMYYYY(firstBank.valueDate)} | ` +
          `${description} | ${bankTotal.toFixed(2)} EUR | ` +
          `${match.apps.length} app(s) (A-${appIds})${hypothetical}`
        );
      });
      if (result.matched.length > 10) {
        console.log(`  ... and ${result.matched.length - 10} more`);
      }
      console.log('');
    }

    if (result.onlyInBank.length > 0) {
      console.log('Only in bank:');
      result.onlyInBank.slice(0, 10).forEach((tx, index) => {
        console.log(
          `  ${index + 1}. ${formatDateDDMMYYYY(tx.valueDate)} | ` +
          `${tx.description} | ${tx.amount.toFixed(2)} EUR`
        );
      });
      if (result.onlyInBank.length > 10) {
        console.log(`  ... and ${result.onlyInBank.length - 10} more`);
      }
      console.log('');
    }

    if (result.onlyInApp.length > 0) {
      console.log('Only in app:');
      result.onlyInApp.slice(0, 10).forEach((tx, index) => {
        console.log(
          `  ${index + 1}. ${formatDateDDMMYYYY(tx.date)} | ` +
          `${tx.note || tx.category} | ${tx.amount.toFixed(2)} EUR`
        );
      });
      if (result.onlyInApp.length > 10) {
        console.log(`  ... and ${result.onlyInApp.length - 10} more`);
      }
      console.log('');
    }
  } catch (error) {
    if (error instanceof Error) {
      console.error(`Error: ${error.message}`);
      if (error.message.includes('ENOENT')) {
        console.error('File not found. Please check the file paths.');
      }
    } else {
      console.error('Unknown error occurred:', error);
    }
    process.exit(1);
  }
}

main();

