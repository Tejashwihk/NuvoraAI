import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { db, getOrCreateSettings, nowIso } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSessionByToken,
  deleteAllUserSessions,
  setSessionCookie,
  clearSessionCookie,
} from '../services/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { isGeminiConfigured } from '../services/gemini.js';
import { AVAILABLE_MODELS } from '../config.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/signup', authLimiter, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
  }
  if (!EMAIL_REGEX.test(email) || email.length > 160) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const userId = crypto.randomUUID();
  const passwordHash = hashPassword(password);
  const ts = nowIso();

  db.prepare(
    'INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, email, name, passwordHash, ts, ts);

  const settings = getOrCreateSettings(userId);
  const { rawToken } = createSession(userId);
  setSessionCookie(res, rawToken);

  return res.status(201).json({
    user: { id: userId, email, name, createdAt: ts, updatedAt: ts },
    settings,
    aiStatus: { configured: isGeminiConfigured(), models: AVAILABLE_MODELS },
  });
});

router.post('/login', authLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const row = db
    .prepare('SELECT id, email, name, password_hash, created_at, updated_at FROM users WHERE email = ?')
    .get(email);

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const { rawToken } = createSession(row.id);
  setSessionCookie(res, rawToken);
  const settings = getOrCreateSettings(row.id);

  return res.json({
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    settings,
    aiStatus: { configured: isGeminiConfigured(), models: AVAILABLE_MODELS },
  });
});

router.post('/logout', (req, res) => {
  if (req.sessionToken) {
    deleteSessionByToken(req.sessionToken);
  }
  clearSessionCookie(res);
  return res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) {
    return res.status(200).json({
      user: null,
      settings: null,
      aiStatus: { configured: isGeminiConfigured(), models: AVAILABLE_MODELS },
    });
  }
  const settings = getOrCreateSettings(req.user.id);
  return res.json({
    user: req.user,
    settings,
    aiStatus: { configured: isGeminiConfigured(), models: AVAILABLE_MODELS },
  });
});

router.patch('/profile', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
  }
  const ts = nowIso();
  db.prepare('UPDATE users SET name = ?, updated_at = ? WHERE id = ?').run(name, ts, req.user.id);
  return res.json({
    user: { ...req.user, name, updatedAt: ts },
  });
});

router.post('/password', requireAuth, authLimiter, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }

  const newHash = hashPassword(newPassword);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    newHash,
    nowIso(),
    req.user.id
  );

  // Rotate sessions for safety and keep current user signed in
  deleteAllUserSessions(req.user.id);
  const { rawToken } = createSession(req.user.id);
  setSessionCookie(res, rawToken);

  return res.json({ ok: true });
});

router.delete('/account', requireAuth, async (req, res) => {
  const password = String(req.body?.password || '');
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(400).json({ error: 'Password confirmation is incorrect.' });
  }

  const files = db
    .prepare('SELECT stored_name FROM attachments WHERE user_id = ?')
    .all(req.user.id);

  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  clearSessionCookie(res);

  for (const f of files) {
    try {
      await fs.unlink(path.join(config.uploadDir, path.basename(f.stored_name)));
    } catch {
      // Ignore already-deleted files
    }
  }

  return res.json({ ok: true });
});

export default router;
