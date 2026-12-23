import crypto from 'node:crypto';
import { Router } from 'express';
import { db, nowIso } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { checkSensitiveMemory } from '../services/memoryGuard.js';

const router = Router();
router.use(requireAuth);

const ALLOWED_CATEGORIES = new Set(['preference', 'profile', 'goal', 'work', 'study', 'general']);

function mapMemory(r) {
  return {
    id: r.id,
    content: r.content,
    category: r.category,
    source: r.source,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

router.get('/', (req, res) => {
  const q = String(req.query.q || '').trim();
  let rows;
  if (q) {
    rows = db
      .prepare(
        `SELECT id, content, category, source, created_at, updated_at
         FROM memories
         WHERE user_id = ? AND (content LIKE ? OR category LIKE ?)
         ORDER BY updated_at DESC`
      )
      .all(req.user.id, `%${q}%`, `%${q}%`);
  } else {
    rows = db
      .prepare(
        `SELECT id, content, category, source, created_at, updated_at
         FROM memories
         WHERE user_id = ?
         ORDER BY updated_at DESC`
      )
      .all(req.user.id);
  }
  return res.json({ memories: rows.map(mapMemory) });
});

router.post('/', (req, res) => {
  const content = String(req.body?.content || '').trim();
  const category = ALLOWED_CATEGORIES.has(req.body?.category) ? req.body.category : 'general';
  const allowSensitive = Boolean(req.body?.confirmSensitive);

  if (content.length < 3 || content.length > 500) {
    return res.status(400).json({ error: 'Memory must be between 3 and 500 characters.' });
  }

  const guard = checkSensitiveMemory(content);
  if (guard.sensitive && !allowSensitive) {
    return res.status(400).json({
      error: `For your privacy, NuvoraAi blocked saving what looks like a ${guard.reason}.`,
      code: 'SENSITIVE_MEMORY_BLOCKED',
    });
  }

  const id = crypto.randomUUID();
  const ts = nowIso();
  db.prepare(
    'INSERT INTO memories (id, user_id, content, category, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, req.user.id, content, category, 'manual', ts, ts);

  return res.status(201).json({
    memory: { id, content, category, source: 'manual', createdAt: ts, updatedAt: ts },
  });
});

router.patch('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT id, content, category, source, created_at FROM memories WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Memory not found.' });
  }

  const content =
    req.body?.content !== undefined ? String(req.body.content).trim() : existing.content;
  const category =
    req.body?.category !== undefined && ALLOWED_CATEGORIES.has(req.body.category)
      ? req.body.category
      : existing.category;

  if (content.length < 3 || content.length > 500) {
    return res.status(400).json({ error: 'Memory must be between 3 and 500 characters.' });
  }

  const guard = checkSensitiveMemory(content);
  if (guard.sensitive) {
    return res.status(400).json({
      error: `For your privacy, NuvoraAi blocked saving what looks like a ${guard.reason}.`,
      code: 'SENSITIVE_MEMORY_BLOCKED',
    });
  }

  const ts = nowIso();
  db.prepare('UPDATE memories SET content = ?, category = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
    content,
    category,
    ts,
    req.params.id,
    req.user.id
  );

  return res.json({
    memory: {
      id: existing.id,
      content,
      category,
      source: existing.source,
      createdAt: existing.created_at,
      updatedAt: ts,
    },
  });
});

router.delete('/:id', (req, res) => {
  const result = db
    .prepare('DELETE FROM memories WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Memory not found.' });
  }
  return res.json({ ok: true });
});

router.delete('/', (req, res) => {
  db.prepare('DELETE FROM memories WHERE user_id = ?').run(req.user.id);
  return res.json({ ok: true });
});

export default router;
