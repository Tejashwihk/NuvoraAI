import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { db, getOrCreateSettings, nowIso } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  streamChatResponse,
  generateConversationTitle,
  extractMemoriesFromTurn,
  resolveModel,
  formatGeminiError,
} from '../services/gemini.js';

const router = Router();
router.use(requireAuth);

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'You are sending messages too quickly. Please pause for a moment.' },
});

function loadConversationHistory(conversationId, userId) {
  const messages = db
    .prepare(
      `SELECT id, role, content, model, error, created_at
       FROM messages
       WHERE conversation_id = ? AND user_id = ? AND (error IS NULL OR error = '' OR role = 'user')
       ORDER BY created_at ASC, rowid ASC`
    )
    .all(conversationId, userId);

  const attachments = db
    .prepare(
      `SELECT id, message_id, original_name, stored_name, mime_type, size_bytes, kind, extracted_text, truncated
       FROM attachments
       WHERE conversation_id = ? AND user_id = ? AND message_id IS NOT NULL`
    )
    .all(conversationId, userId);

  const byMsg = new Map();
  for (const att of attachments) {
    if (!byMsg.has(att.message_id)) byMsg.set(att.message_id, []);
    byMsg.get(att.message_id).push(att);
  }

  return messages.map((m) => ({
    ...m,
    attachments: byMsg.get(m.id) || [],
  }));
}

function sendSseEvent(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function initSse(res) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

async function runStreamTurn({ req, res, conversation, userText, isFirstTurn }) {
  const abortController = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  const settings = getOrCreateSettings(req.user.id);
  let model = resolveModel(req.body?.model || conversation.model || settings.model);
  const memories = db
    .prepare('SELECT id, content, category FROM memories WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50')
    .all(req.user.id);

  const historyMessages = loadConversationHistory(conversation.id, req.user.id).filter(
    (m) => m.role === 'user' || (m.content && m.content.trim().length > 0)
  );

  let fullText = '';
  let streamError = null;

  try {
    for await (const chunk of streamChatResponse({
      historyMessages,
      user: req.user,
      settings,
      memories,
      model,
      signal: abortController.signal,
      onModelResolved: (actualModel) => {
        model = actualModel;
      },
    })) {
      fullText += chunk;
      sendSseEvent(res, 'delta', { text: chunk });
    }
  } catch (err) {
    if (!clientClosed) {
      streamError = formatGeminiError(err);
    }
  }

  const assistantId = crypto.randomUUID();
  const ts = nowIso();

  if (fullText.trim().length > 0) {
    db.prepare(
      `INSERT INTO messages (id, conversation_id, user_id, role, content, model, error, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)`
    ).run(
      assistantId,
      conversation.id,
      req.user.id,
      fullText,
      model,
      streamError ? streamError.message : null,
      ts
    );
  } else if (streamError) {
    db.prepare(
      `INSERT INTO messages (id, conversation_id, user_id, role, content, model, error, created_at)
       VALUES (?, ?, ?, 'assistant', '', ?, ?, ?)`
    ).run(assistantId, conversation.id, req.user.id, model, streamError.message, ts);
  }

  db.prepare('UPDATE conversations SET model = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
    model,
    ts,
    conversation.id,
    req.user.id
  );

  if (streamError && !fullText.trim()) {
    sendSseEvent(res, 'error', {
      code: streamError.code,
      message: streamError.message,
      messageId: assistantId,
      createdAt: ts,
      model,
    });
    res.end();
    return;
  }

  // Emit done immediately so the UI finishes replying without waiting on background metadata tasks
  sendSseEvent(res, 'done', {
    message: {
      id: assistantId,
      conversationId: conversation.id,
      role: 'assistant',
      content: fullText,
      model,
      error: streamError ? streamError.message : null,
      createdAt: ts,
      attachments: [],
    },
    title: null,
    newMemories: [],
    stopped: clientClosed,
  });

  if (!clientClosed && !streamError && fullText.trim()) {
    const [updatedTitle, extracted] = await Promise.all([
      isFirstTurn
        ? generateConversationTitle(userText || 'Document analysis', fullText)
        : Promise.resolve(null),
      settings.autoMemory && userText
        ? extractMemoriesFromTurn({ userMessage: userText, existingMemories: memories })
        : Promise.resolve([]),
    ]);

    if (updatedTitle) {
      db.prepare('UPDATE conversations SET title = ? WHERE id = ? AND user_id = ?').run(
        updatedTitle,
        conversation.id,
        req.user.id
      );
      sendSseEvent(res, 'title', { conversationId: conversation.id, title: updatedTitle });
    }

    if (Array.isArray(extracted) && extracted.length > 0) {
      const newMemories = [];
      for (const item of extracted) {
        const memId = crypto.randomUUID();
        const mts = nowIso();
        db.prepare(
          `INSERT INTO memories (id, user_id, content, category, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'auto', ?, ?)`
        ).run(memId, req.user.id, item.content, item.category, mts, mts);
        newMemories.push({
          id: memId,
          content: item.content,
          category: item.category,
          source: 'auto',
          createdAt: mts,
          updatedAt: mts,
        });
      }
      sendSseEvent(res, 'memories', { newMemories });
    }
  }

  res.end();
}

router.post('/stream', chatLimiter, async (req, res) => {
  const rawContent = String(req.body?.content || '').trim();
  const attachmentIds = Array.isArray(req.body?.attachmentIds)
    ? req.body.attachmentIds.filter((id) => typeof id === 'string').slice(0, 6)
    : [];
  const requestedConvId = req.body?.conversationId ? String(req.body.conversationId) : null;

  if (!rawContent && attachmentIds.length === 0) {
    return res.status(400).json({ error: 'Please enter a message or attach a file.' });
  }
  if (rawContent.length > 32000) {
    return res.status(400).json({ error: 'Message is too long (maximum 32,000 characters).' });
  }

  const settings = getOrCreateSettings(req.user.id);
  const model = resolveModel(req.body?.model || settings.model);

  let conversation;
  let isFirstTurn = false;

  if (requestedConvId) {
    conversation = db
      .prepare('SELECT id, title, model FROM conversations WHERE id = ? AND user_id = ?')
      .get(requestedConvId, req.user.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM messages WHERE conversation_id = ?')
      .get(conversation.id);
    isFirstTurn = countRow.cnt === 0;
  } else {
    const convId = crypto.randomUUID();
    const fallbackTitle = (rawContent || 'File analysis').replace(/\s+/g, ' ').slice(0, 48);
    const ts = nowIso();
    db.prepare(
      'INSERT INTO conversations (id, user_id, title, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(convId, req.user.id, fallbackTitle, model, ts, ts);
    conversation = { id: convId, title: fallbackTitle, model };
    isFirstTurn = true;
  }

  // Validate pending attachments belong to this user
  const linkedAttachments = [];
  if (attachmentIds.length > 0) {
    for (const attId of attachmentIds) {
      const att = db
        .prepare(
          `SELECT id, original_name, mime_type, size_bytes, kind, truncated, created_at
           FROM attachments WHERE id = ? AND user_id = ? AND message_id IS NULL`
        )
        .get(attId, req.user.id);
      if (att) linkedAttachments.push(att);
    }
  }

  const userMsgId = crypto.randomUUID();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO messages (id, conversation_id, user_id, role, content, model, created_at)
     VALUES (?, ?, ?, 'user', ?, ?, ?)`
  ).run(userMsgId, conversation.id, req.user.id, rawContent, model, ts);

  for (const att of linkedAttachments) {
    db.prepare('UPDATE attachments SET conversation_id = ?, message_id = ? WHERE id = ?').run(
      conversation.id,
      userMsgId,
      att.id
    );
  }

  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(ts, conversation.id);

  initSse(res);
  sendSseEvent(res, 'meta', {
    conversation: {
      id: conversation.id,
      title: conversation.title,
      model,
    },
    userMessage: {
      id: userMsgId,
      conversationId: conversation.id,
      role: 'user',
      content: rawContent,
      model,
      error: null,
      createdAt: ts,
      attachments: linkedAttachments.map((a) => ({
        id: a.id,
        originalName: a.original_name,
        mimeType: a.mime_type,
        sizeBytes: a.size_bytes,
        kind: a.kind,
        truncated: Boolean(a.truncated),
        url: `/api/uploads/${a.id}/file`,
        createdAt: a.created_at,
      })),
    },
  });

  await runStreamTurn({
    req,
    res,
    conversation,
    userText: rawContent,
    isFirstTurn,
  });
});

router.post('/regenerate', chatLimiter, async (req, res) => {
  const conversationId = String(req.body?.conversationId || '');
  const targetMessageId = req.body?.messageId ? String(req.body.messageId) : null;

  const conversation = db
    .prepare('SELECT id, title, model FROM conversations WHERE id = ? AND user_id = ?')
    .get(conversationId, req.user.id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  // Delete the targeted assistant message (and any later messages) or the latest assistant message
  const lastMsg = db
    .prepare(
      `SELECT id, role FROM messages WHERE conversation_id = ? AND user_id = ?
       ORDER BY created_at DESC, rowid DESC LIMIT 1`
    )
    .get(conversation.id, req.user.id);

  if (targetMessageId) {
    const target = db
      .prepare('SELECT id, role, rowid FROM messages WHERE id = ? AND conversation_id = ? AND user_id = ?')
      .get(targetMessageId, conversation.id, req.user.id);
    if (target && target.role === 'assistant') {
      db.prepare('DELETE FROM messages WHERE conversation_id = ? AND user_id = ? AND rowid >= ?').run(
        conversation.id,
        req.user.id,
        target.rowid
      );
    }
  } else if (lastMsg && lastMsg.role === 'assistant') {
    db.prepare('DELETE FROM messages WHERE id = ? AND user_id = ?').run(lastMsg.id, req.user.id);
  }

  const lastUserMsg = db
    .prepare(
      `SELECT id, content FROM messages WHERE conversation_id = ? AND user_id = ? AND role = 'user'
       ORDER BY created_at DESC, rowid DESC LIMIT 1`
    )
    .get(conversation.id, req.user.id);

  if (!lastUserMsg) {
    return res.status(400).json({ error: 'No user message found to regenerate from.' });
  }

  initSse(res);
  sendSseEvent(res, 'meta', {
    conversation: { id: conversation.id, title: conversation.title, model: conversation.model },
    regenerating: true,
  });

  await runStreamTurn({
    req,
    res,
    conversation,
    userText: lastUserMsg.content,
    isFirstTurn: false,
  });
});

export default router;
