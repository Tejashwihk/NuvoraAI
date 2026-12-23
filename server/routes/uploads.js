import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { db, nowIso } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { parseUploadedFile } from '../services/fileParser.js';
import { config } from '../config.js';

const router = Router();
router.use(requireAuth);

router.post('/', (req, res) => {
  uploadSingle(req, res, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: `File exceeds the maximum upload size of ${config.maxUploadMb} MB.`,
        });
      }
      return res.status(err.status || 400).json({
        error: err.message || 'File upload failed.',
      });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file provided.' });
    }

    try {
      const parsed = await parseUploadedFile(
        req.file.path,
        req.file.originalname,
        req.file.mimetype
      );

      const id = crypto.randomUUID();
      const ts = nowIso();
      db.prepare(
        `INSERT INTO attachments
         (id, user_id, original_name, stored_name, mime_type, size_bytes, kind, extracted_text, truncated, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        req.user.id,
        req.file.originalname.slice(0, 200),
        req.file.filename,
        parsed.normalizedMime,
        req.file.size,
        parsed.kind,
        parsed.extractedText,
        parsed.truncated ? 1 : 0,
        ts
      );

      return res.status(201).json({
        attachment: {
          id,
          originalName: req.file.originalname.slice(0, 200),
          mimeType: parsed.normalizedMime,
          sizeBytes: req.file.size,
          kind: parsed.kind,
          truncated: parsed.truncated,
          textLength: parsed.extractedText ? parsed.extractedText.length : 0,
          url: `/api/uploads/${id}/file`,
          createdAt: ts,
        },
      });
    } catch (parseErr) {
      try {
        await fs.unlink(req.file.path);
      } catch {
        // ignore cleanup error
      }
      return res.status(400).json({
        error: `Could not read this file: ${parseErr.message || 'unsupported or corrupted file.'}`,
      });
    }
  });
});

router.get('/:id/file', (req, res) => {
  const row = db
    .prepare('SELECT stored_name, original_name, mime_type FROM attachments WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!row) {
    return res.status(404).json({ error: 'File not found.' });
  }

  const safePath = path.join(config.uploadDir, path.basename(row.stored_name));
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${row.original_name.replace(/["\r\n]/g, '')}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.sendFile(safePath, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ error: 'File no longer exists on disk.' });
    }
  });
});

router.delete('/:id', async (req, res) => {
  const row = db
    .prepare('SELECT id, stored_name, message_id FROM attachments WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!row) {
    return res.status(404).json({ error: 'Attachment not found.' });
  }
  if (row.message_id) {
    return res.status(400).json({ error: 'Cannot delete an attachment already sent in a message.' });
  }

  db.prepare('DELETE FROM attachments WHERE id = ? AND user_id = ?').run(row.id, req.user.id);
  try {
    await fs.unlink(path.join(config.uploadDir, path.basename(row.stored_name)));
  } catch {
    // ignore
  }
  return res.json({ ok: true });
});

export default router;
