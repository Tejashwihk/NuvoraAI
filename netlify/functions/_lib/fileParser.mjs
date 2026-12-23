import path from 'node:path';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';

const require = createRequire(import.meta.url);
let pdfParseFn = null;
function getPdfParse() {
  if (!pdfParseFn) {
    pdfParseFn = require('pdf-parse/lib/pdf-parse.js');
  }
  return pdfParseFn;
}

export const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_DOC_EXTS = new Set(['.pdf', '.docx', '.txt', '.md', '.csv', '.json']);
export const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

const MAX_EXTRACTED_CHARS = 120000;

export function isAllowedUpload(originalName, mimeType) {
  const ext = path.extname(originalName || '').toLowerCase();
  const isImage = ALLOWED_IMAGE_EXTS.has(ext) && ALLOWED_IMAGE_MIME.has(mimeType);
  const isDoc = ALLOWED_DOC_EXTS.has(ext);
  return isImage || isDoc;
}

export async function parseUploadedBuffer(buffer, originalName, mimeType) {
  const ext = path.extname(originalName || '').toLowerCase();

  if (ALLOWED_IMAGE_EXTS.has(ext) && String(mimeType || '').startsWith('image/')) {
    return {
      kind: 'image',
      extractedText: null,
      truncated: false,
      normalizedMime: mimeType,
    };
  }

  let rawText = '';
  let normalizedMime = mimeType || 'application/octet-stream';

  if (ext === '.pdf') {
    const pdfParse = getPdfParse();
    const data = await pdfParse(buffer);
    rawText = (data?.text || '').trim();
    normalizedMime = 'application/pdf';
  } else if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    rawText = (result?.value || '').trim();
    normalizedMime =
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  } else if (['.txt', '.md', '.csv', '.json'].includes(ext)) {
    rawText = buffer.toString('utf8').trim();
    if (ext === '.md') normalizedMime = 'text/markdown';
    else if (ext === '.csv') normalizedMime = 'text/csv';
    else if (ext === '.json') normalizedMime = 'application/json';
    else normalizedMime = 'text/plain';
  } else {
    throw new Error(`Unsupported file extension: ${ext}`);
  }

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
