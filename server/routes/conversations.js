import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { db, nowIso } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';
import { resolveModel } from '../services/gemini.js';

const router = Router();
router.use(requireAuth);

function mapAttachment(row) {
  return {
    id: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    kind: row.kind,
    truncated: Boolean(row.truncated),
    url: `/api/uploads/${row.id}/file`,
    createdAt: row.created_at,
  };
}

function getMessagesWithAttachments(conversationId, userId) {
  const messages = db
    .prepare(
      `SELECT id, conversation_id, role, content, model, error, created_at
       FROM messages
       WHERE conversation_id = ? AND user_id = ?
       ORDER BY created_at ASC, rowid ASC`
    )
    .all(conversationId, userId);

  const attachments = db
    .prepare(
      `SELECT id, message_id, original_name, mime_type, size_bytes, kind, truncated, created_at
       FROM attachments
       WHERE conversation_id = ? AND user_id = ? AND message_id IS NOT NULL`
    )
    .all(conversationId, userId);

  const byMsg = new Map();
  for (const att of attachments) {
    if (!byMsg.has(att.message_id)) byMsg.set(att.message_id, []);
    byMsg.get(att.message_id).push(mapAttachment(att));
  }

  return messages.map((m) => ({
    id: m.id,
    conversationId: m.conversation_id,
    role: m.role,
    content: m.content,
    model: m.model,
    error: m.error,
    createdAt: m.created_at,
    attachments: byMsg.get(m.id) || [],
  }));
}

// List conversations or search by title / message content
router.get('/', (req, res) => {
  const q = String(req.query.q || '').trim();

  let rows;
  if (q) {
    const pattern = `%${q}%`;
    rows = db
      .prepare(
        `SELECT DISTINCT c.id, c.title, c.model, c.created_at, c.updated_at,
          (SELECT COUNT(*) FROM messages m2 WHERE m2.conversation_id = c.id) AS message_count,
          (SELECT m3.content FROM messages m3 WHERE m3.conversation_id = c.id ORDER BY m3.created_at DESC, m3.rowid DESC LIMIT 1) AS last_message
         FROM conversations c
         LEFT JOIN messages m ON m.conversation_id = c.id AND m.user_id = c.user_id
         WHERE c.user_id = ? AND (c.title LIKE ? OR m.content LIKE ?)
         ORDER BY c.updated_at DESC
         LIMIT 100`
      )
      .all(req.user.id, pattern, pattern);
  } else {
    rows = db
      .prepare(
        `SELECT c.id, c.title, c.model, c.created_at, c.updated_at,
          (SELECT COUNT(*) FROM messages m2 WHERE m2.conversation_id = c.id) AS message_count,
          (SELECT m3.content FROM messages m3 WHERE m3.conversation_id = c.id ORDER BY m3.created_at DESC, m3.rowid DESC LIMIT 1) AS last_message
         FROM conversations c
         WHERE c.user_id = ?
         ORDER BY c.updated_at DESC
         LIMIT 100`
      )
      .all(req.user.id);
  }

  return res.json({
    conversations: rows.map((r) => ({
      id: r.id,
      title: r.title,
      model: r.model,
      messageCount: r.message_count,
      preview: r.last_message ? r.last_message.slice(0, 90) : '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

router.post('/', (req, res) => {
  const id = crypto.randomUUID();
  const title = String(req.body?.title || 'New chat').trim().slice(0, 120) || 'New chat';
  const model = resolveModel(req.body?.model);
  const ts = nowIso();

  db.prepare(
    'INSERT INTO conversations (id, user_id, title, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, req.user.id, title, model, ts, ts);

  return res.status(201).json({
    conversation: { id, title, model, messageCount: 0, preview: '', createdAt: ts, updatedAt: ts },
    messages: [],
  });
});

router.get('/export-all', (req, res) => {
  const convs = db
    .prepare(
      'SELECT id, title, model, created_at, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC'
    )
    .all(req.user.id);

  const payload = convs.map((c) => ({
    id: c.id,
    title: c.title,
    model: c.model,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    messages: getMessagesWithAttachments(c.id, req.user.id),
  }));

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nuvoraai-conversations.json"');
  return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), conversations: payload }, null, 2));
});

router.get('/:id', (req, res) => {
  const conv = db
    .prepare(
      'SELECT id, title, model, created_at, updated_at FROM conversations WHERE id = ? AND user_id = ?'
    )
    .get(req.params.id, req.user.id);

  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  return res.json({
    conversation: {
      id: conv.id,
      title: conv.title,
      model: conv.model,
      createdAt: conv.created_at,
      updatedAt: conv.updated_at,
    },
    messages: getMessagesWithAttachments(conv.id, req.user.id),
  });
});

router.patch('/:id', (req, res) => {
  const conv = db
    .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const title =
    req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 120) : undefined;
  const model = req.body?.model !== undefined ? resolveModel(req.body.model) : undefined;

  if (title !== undefined && !title) {
    return res.status(400).json({ error: 'Title cannot be empty.' });
  }

  const ts = nowIso();
  if (title !== undefined && model !== undefined) {
    db.prepare('UPDATE conversations SET title = ?, model = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      title,
      model,
      ts,
      req.params.id,
      req.user.id
    );
  } else if (title !== undefined) {
    db.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      title,
      ts,
      req.params.id,
      req.user.id
    );
  } else if (model !== undefined) {
    db.prepare('UPDATE conversations SET model = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      model,
      ts,
      req.params.id,
      req.user.id
    );
  }

  const updated = db
    .prepare('SELECT id, title, model, created_at, updated_at FROM conversations WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  return res.json({
    conversation: {
      id: updated.id,
      title: updated.title,
      model: updated.model,
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
    },
  });
});

router.get('/:id/export', (req, res) => {
  const format = req.query.format === 'json' ? 'json' : 'md';
  const conv = db
    .prepare('SELECT id, title, model, created_at, updated_at FROM conversations WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const messages = getMessagesWithAttachments(conv.id, req.user.id);
  const safeSlug = conv.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'chat';

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.json"`);
    return res.send(
      JSON.stringify(
        {
          id: conv.id,
          title: conv.title,
          model: conv.model,
          createdAt: conv.created_at,
          updatedAt: conv.updated_at,
          exportedAt: new Date().toISOString(),
          messages,
        },
        null,
        2
      )
    );
  }

  const lines = [
    `# ${conv.title}`,
    '',
    `> Exported from **NuvoraAi – Your Personal AI Companion** on ${new Date().toLocaleString()}`,
    `> Model: \`${conv.model}\``,
    '',
    '---',
    '',
  ];

  for (const m of messages) {
    const label = m.role === 'user' ? '### You' : '### NuvoraAi';
    lines.push(label);
    if (m.attachments?.length) {
      lines.push(`*Attachments: ${m.attachments.map((a) => a.originalName).join(', ')}*`);
      lines.push('');
    }
    lines.push(m.content || (m.error ? `> Error: ${m.error}` : ''));
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.md"`);
  return res.send(lines.join('\n'));
});

router.delete('/', async (req, res) => {
  const files = db
    .prepare('SELECT stored_name FROM attachments WHERE user_id = ?')
    .all(req.user.id);

  db.prepare('DELETE FROM conversations WHERE user_id = ?').run(req.user.id);
  db.prepare('DELETE FROM attachments WHERE user_id = ? AND message_id IS NULL').run(req.user.id);

  for (const f of files) {
    try {
      await fs.unlink(path.join(config.uploadDir, path.basename(f.stored_name)));
    } catch {
      // Ignore missing files
    }
  }

  return res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  const conv = db
    .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const files = db
    .prepare('SELECT stored_name FROM attachments WHERE conversation_id = ? AND user_id = ?')
    .all(req.params.id, req.user.id);

  db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(
    req.params.id,
    req.user.id
  );

  for (const f of files) {
    try {
      await fs.unlink(path.join(config.uploadDir, path.basename(f.stored_name)));
    } catch {
      // Ignore missing files
    }
  }

  return res.json({ ok: true });
});

export default router;
