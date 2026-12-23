import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';

const require = createRequire(import.meta.url);
// Import lib directly to avoid pdf-parse's debug file lookup when loaded via ESM
let pdfParseFn = null;
function getPdfParse() {
  if (!pdfParseFn) {
    pdfParseFn = require('pdf-parse/lib/pdf-parse.js');
  }
  return pdfParseFn;
}

const MAX_EXTRACTED_CHARS = 120000;

export async function parseUploadedFile(filePath, originalName, mimeType) {
  const ext = path.extname(originalName || '').toLowerCase();

  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) && mimeType.startsWith('image/')) {
    return {
      kind: 'image',
      extractedText: null,
      truncated: false,
      normalizedMime: mimeType,
    };
  }

  let rawText = '';
  let normalizedMime = mimeType;

  if (ext === '.pdf') {
    const buffer = await fs.readFile(filePath);
    const pdfParse = getPdfParse();
    const data = await pdfParse(buffer);
    rawText = (data?.text || '').trim();
    normalizedMime = 'application/pdf';
  } else if (ext === '.docx') {
    const result = await mammoth.extractRawText({ path: filePath });
    rawText = (result?.value || '').trim();
    normalizedMime =
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  } else if (['.txt', '.md', '.csv', '.json'].includes(ext)) {
    rawText = (await fs.readFile(filePath, 'utf8')).trim();
    if (ext === '.md') normalizedMime = 'text/markdown';
    else if (ext === '.csv') normalizedMime = 'text/csv';
    else if (ext === '.json') normalizedMime = 'application/json';
    else normalizedMime = 'text/plain';
  } else {
    throw new Error(`Unsupported file extension: ${ext}`);
  }

  // Clean excessive blank lines while preserving code/structure
  rawText = rawText.replace(/\r\n/g, '\n').replace(/\n{4,}/g, '\n\n\n');

  let truncated = false;
  if (rawText.length > MAX_EXTRACTED_CHARS) {
    rawText = rawText.slice(0, MAX_EXTRACTED_CHARS);
    truncated = true;
  }

  return {
    kind: 'document',
    extractedText: rawText,
    truncated,
    normalizedMime,
  };
}
