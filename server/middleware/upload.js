import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from '../config.js';

export const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_DOC_EXTS = new Set([
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  '.csv',
  '.json',
]);

export const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt =
      ALLOWED_DOC_EXTS.has(ext) || ALLOWED_IMAGE_EXTS.has(ext) ? ext : '';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const isImage = ALLOWED_IMAGE_EXTS.has(ext) && ALLOWED_IMAGE_MIME.has(file.mimetype);
  const isDoc = ALLOWED_DOC_EXTS.has(ext);
  // Some browsers send application/octet-stream for .md or .csv; allow by validated extension
  if (isImage || isDoc) {
    return cb(null, true);
  }
  const err = new Error(
    'Unsupported file type. Upload PDF, DOCX, TXT, MD, CSV, JSON, or image files (PNG, JPG, WebP, GIF).'
  );
  err.status = 400;
  err.code = 'UNSUPPORTED_FILE_TYPE';
  cb(err, false);
}

export const uploadSingle = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.maxUploadMb * 1024 * 1024,
    files: 1,
  },
}).single('file');
