import express, { Request, Response } from 'express';
import multer from 'multer';
import cookieParser from 'cookie-parser';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { reconcile } from './index.js';
import { generateHtmlReport, applyManualJoins } from './reporter.js';

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

// Middleware для парсинга JSON
app.use(express.json());

// Middleware для парсинга cookies
app.use(cookieParser());

// Статические файлы (если нужно)
app.use(express.static('output'));

// Главная страница с формой загрузки
app.get('/', (_req: Request, res: Response) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Spendee Catcher - Reconciliation Service</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          max-width: 800px;
          margin: 50px auto;
          padding: 20px;
        }
        h1 {
          color: #333;
        }
        form {
          background: #f5f5f5;
          padding: 30px;
          border-radius: 8px;
        }
        .form-group {
          margin-bottom: 20px;
        }
        label {
          display: block;
          margin-bottom: 8px;
          font-weight: bold;
        }
        input[type="file"] {
          width: 100%;
          padding: 8px;
          border: 1px solid #ddd;
          border-radius: 4px;
        }
        button {
          background: #007bff;
          color: white;
          padding: 12px 24px;
          border: none;
          border-radius: 4px;
          cursor: pointer;
          font-size: 16px;
        }
        button:hover {
          background: #0056b3;
        }
        .info {
          margin-top: 20px;
          padding: 15px;
          background: #e7f3ff;
          border-left: 4px solid #007bff;
          border-radius: 4px;
        }
      </style>
    </head>
    <body>
      <h1>Spendee Catcher</h1>
      <p>Upload your bank and app CSV files to generate a reconciliation report.</p>
      
      <form action="/reconcile" method="post" enctype="multipart/form-data">
        <div class="form-group">
          <label for="bankFile">Bank CSV File:</label>
          <input type="file" id="bankFile" name="bankFile" accept=".csv" required>
        </div>
        
        <div class="form-group">
          <label for="appFile">App CSV File:</label>
          <input type="file" id="appFile" name="appFile" accept=".csv" required>
        </div>
        
        <button type="submit">Generate Report</button>
      </form>
      
      <div style="margin-top: 20px; text-align: center;">
        <p style="margin-bottom: 10px;">или</p>
        <a href="/reconcile/input" style="display: inline-block; background: #28a745; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px;">
          Use files from input/ folder
        </a>
      </div>
      
      <div class="info">
        <strong>API Usage:</strong><br>
        POST /reconcile with multipart/form-data containing:<br>
        - bankFile: CSV file from bank<br>
        - appFile: CSV file from app<br><br>
        <strong>Or:</strong><br>
        GET /reconcile/input - Use default files from input/bbva.csv and input/spendee.csv
      </div>
    </body>
    </html>
  `);
});

// Функция для обработки реконсиляции
function processReconciliation(bankCsv: string, appCsv: string, cookies?: { [key: string]: string }): string {
  const result = reconcile(bankCsv, appCsv);
  
  // Apply manual joins from cookies if present
  if (cookies && cookies.spendee_joins) {
    try {
      const parsed = JSON.parse(cookies.spendee_joins);
      // Support both legacy format (string[]) and new format (Array<{banks: string[], apps: string[]}>)
      // Also supports both old id format and new hash format
      if (Array.isArray(parsed)) {
        const resultWithJoins = applyManualJoins(result, parsed);
        return generateHtmlReport(resultWithJoins);
      }
    } catch (error) {
      console.error('Error parsing joins from cookies:', error);
      // Continue with original result if cookie parsing fails
    }
  }
  
  return generateHtmlReport(result);
}

// Эндпоинт для использования файлов из input/
app.get('/reconcile/input', (req: Request, res: Response) => {
  try {
    const bankFilePath = resolve('input/bbva.csv');
    const appFilePath = resolve('input/spendee.csv');

    if (!existsSync(bankFilePath)) {
      return res.status(404).send(`
        <!DOCTYPE html>
        <html>
        <head><title>File Not Found</title></head>
        <body>
          <h1>File Not Found</h1>
          <p>Bank file not found at: ${bankFilePath}</p>
          <a href="/">Go back</a>
        </body>
        </html>
      `);
    }

    if (!existsSync(appFilePath)) {
      return res.status(404).send(`
        <!DOCTYPE html>
        <html>
        <head><title>File Not Found</title></head>
        <body>
          <h1>File Not Found</h1>
          <p>App file not found at: ${appFilePath}</p>
          <a href="/">Go back</a>
        </body>
        </html>
      `);
    }

    const bankCsv = readFileSync(bankFilePath, 'utf-8');
    const appCsv = readFileSync(appFilePath, 'utf-8');

    // Генерируем HTML отчет (с рантайм компиляцией и применением cookies)
    const htmlReport = processReconciliation(bankCsv, appCsv, req.cookies);

    // Отправляем HTML отчет
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(htmlReport);
  } catch (error) {
    console.error('Error processing reconciliation from input files:', error);
    return res.status(500).send(`
      <!DOCTYPE html>
      <html>
      <head><title>Error</title></head>
      <body>
        <h1>Error</h1>
        <p>${error instanceof Error ? error.message : 'Unknown error'}</p>
        <a href="/">Go back</a>
      </body>
      </html>
    `);
  }
});

// Эндпоинт для реконсиляции с загруженными файлами
app.post('/reconcile', upload.fields([
  { name: 'bankFile', maxCount: 1 },
  { name: 'appFile', maxCount: 1 }
]), async (req: Request, res: Response) => {
  try {
    const files = req.files as { [fieldname: string]: Express.Multer.File[] };
    
    if (!files || !files.bankFile || !files.appFile) {
      return res.status(400).json({ 
        error: 'Both bankFile and appFile are required' 
      });
    }

    const bankCsv = files.bankFile[0].buffer.toString('utf-8');
    const appCsv = files.appFile[0].buffer.toString('utf-8');

    // Генерируем HTML отчет (с рантайм компиляцией и применением cookies)
    const htmlReport = processReconciliation(bankCsv, appCsv, req.cookies);

    // Отправляем HTML отчет
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(htmlReport);
  } catch (error) {
    console.error('Error processing reconciliation:', error);
    return res.status(500).json({ 
      error: 'Internal server error',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// API эндпоинт для использования файлов из input/ (JSON)
app.get('/api/reconcile/input', (_req: Request, res: Response) => {
  try {
    const bankFilePath = resolve('input/bbva.csv');
    const appFilePath = resolve('input/spendee.csv');

    if (!existsSync(bankFilePath) || !existsSync(appFilePath)) {
      return res.status(404).json({ 
        error: 'Input files not found',
        bankFile: existsSync(bankFilePath) ? 'found' : 'not found',
        appFile: existsSync(appFilePath) ? 'found' : 'not found'
      });
    }

    const bankCsv = readFileSync(bankFilePath, 'utf-8');
    const appCsv = readFileSync(appFilePath, 'utf-8');

    // Выполняем реконсиляцию
    const result = reconcile(bankCsv, appCsv);

    // Возвращаем JSON результат
    return res.json(result);
  } catch (error) {
    console.error('Error processing reconciliation from input files:', error);
    return res.status(500).json({ 
      error: 'Internal server error',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Эндпоинт для API (возвращает JSON)
app.post('/api/reconcile', upload.fields([
  { name: 'bankFile', maxCount: 1 },
  { name: 'appFile', maxCount: 1 }
]), async (req: Request, res: Response) => {
  try {
    const files = req.files as { [fieldname: string]: Express.Multer.File[] };
    
    if (!files || !files.bankFile || !files.appFile) {
      return res.status(400).json({ 
        error: 'Both bankFile and appFile are required' 
      });
    }

    const bankCsv = files.bankFile[0].buffer.toString('utf-8');
    const appCsv = files.appFile[0].buffer.toString('utf-8');

    // Выполняем реконсиляцию
    const result = reconcile(bankCsv, appCsv);

    // Возвращаем JSON результат
    return res.json(result);
  } catch (error) {
    console.error('Error processing reconciliation:', error);
    return res.status(500).json({ 
      error: 'Internal server error',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

const PORT = process.env.PORT || 1111;

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
  console.log(`Visit http://localhost:${PORT} to upload files and generate reports`);
});

