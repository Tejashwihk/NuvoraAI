import crypto from 'node:crypto';
import path from 'node:path';
import { getStore } from '@netlify/blobs';
import {
  AVAILABLE_MODELS,
  ALLOWED_MODEL_IDS,
  BLOB_STORE_NAME,
  getDefaultModel,
  getMaxUploadBytes,
} from './_lib/config.mjs';
import { getDb, getOrCreateSettings, pruneExpiredSessions, toIso } from './_lib/db.mjs';
import {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSessionByToken,
  deleteAllUserSessions,
  readSessionToken,
  getUserBySessionToken,
  buildSetCookieHeader,
  buildClearCookieHeader,
} from './_lib/auth.mjs';
import { isAllowedUpload, parseUploadedBuffer } from './_lib/fileParser.mjs';
import {
  isGeminiConfigured,
  resolveModel,
  streamChatResponse,
  generateConversationTitle,
  extractMemoriesFromTurn,
  formatGeminiError,
} from './_lib/gemini.mjs';
import { checkSensitiveMemory } from '../../server/services/memoryGuard.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_MEMORY_CATEGORIES = new Set([
  'preference',
  'profile',
  'goal',
  'work',
  'study',
  'general',
]);
const ALLOWED_THEMES = new Set(['light', 'dark', 'system']);
const ALLOWED_FONT_SIZES = new Set(['small', 'medium', 'large']);
const ALLOWED_TONES = new Set(['friendly', 'professional', 'concise', 'tutor', 'creative']);
const ALLOWED_LENGTHS = new Set(['brief', 'balanced', 'detailed']);

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function unauthorized() {
  return json(
    {
      error: 'Authentication required. Please sign in to continue.',
      code: 'UNAUTHORIZED',
    },
    401
  );
}

async function readJsonBody(req) {
  try {
    return (await req.json()) || {};
  } catch {
    return {};
  }
}

function getAiStatus() {
  return {
    configured: isGeminiConfigured(),
    models: AVAILABLE_MODELS,
  };
}

function mapAttachment(row) {
  return {
    id: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    kind: row.kind,
    truncated: Boolean(row.truncated),
    url: `/api/uploads/${row.id}/file`,
    createdAt: toIso(row.created_at),
  };
}

function mapMemory(row) {
  return {
    id: row.id,
    content: row.content,
    category: row.category,
    source: row.source,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function getMessagesWithAttachments(conversationId, userId) {
  const { sql } = getDb();
  const messages = await sql`
    SELECT id, conversation_id, role, content, model, error, created_at
    FROM messages
    WHERE conversation_id = ${conversationId} AND user_id = ${userId}
    ORDER BY created_at ASC, seq ASC
  `;

  const attachments = await sql`
    SELECT id, message_id, original_name, mime_type, size_bytes, kind, truncated, created_at
    FROM attachments
    WHERE conversation_id = ${conversationId} AND user_id = ${userId} AND message_id IS NOT NULL
  `;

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
    createdAt: toIso(m.created_at),
    attachments: byMsg.get(m.id) || [],
  }));
}

async function loadConversationHistoryForAi(conversationId, userId) {
  const { sql } = getDb();
  const messages = await sql`
    SELECT id, role, content, model, error, created_at
    FROM messages
    WHERE conversation_id = ${conversationId}
      AND user_id = ${userId}
      AND (error IS NULL OR error = '' OR role = 'user')
    ORDER BY created_at ASC, seq ASC
  `;

  const attachments = await sql`
    SELECT id, message_id, original_name, stored_name, mime_type, size_bytes, kind, extracted_text, truncated
    FROM attachments
    WHERE conversation_id = ${conversationId} AND user_id = ${userId} AND message_id IS NOT NULL
  `;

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

async function deleteBlobsQuietly(storedNames) {
  if (!storedNames.length) return;
  const uploads = getStore({ name: BLOB_STORE_NAME, consistency: 'strong' });
  await Promise.allSettled(storedNames.map((name) => uploads.delete(name)));
}

function createSseStreamResponse({ req, user, conversation, userText, isFirstTurn, metaPayload, requestedModel }) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Client disconnected
        }
      };

      const abortController = new AbortController();
      const onAbort = () => abortController.abort();
      req.signal?.addEventListener?.('abort', onAbort);

      try {
        send('meta', metaPayload);

        const { sql } = getDb();
        const settings = await getOrCreateSettings(user.id);
        let model = resolveModel(requestedModel || conversation.model || settings.model);

        const memories = await sql`
          SELECT id, content, category
          FROM memories
          WHERE user_id = ${user.id}
          ORDER BY updated_at DESC
          LIMIT 50
        `;

        const historyMessages = (
          await loadConversationHistoryForAi(conversation.id, user.id)
        ).filter((m) => m.role === 'user' || (m.content && m.content.trim().length > 0));

        let fullText = '';
        let streamError = null;

        try {
          for await (const chunk of streamChatResponse({
            historyMessages,
            user,
            settings,
            memories,
            model,
            signal: abortController.signal,
            onModelResolved: (actualModel) => {
              model = actualModel;
            },
          })) {
            fullText += chunk;
            send('delta', { text: chunk });
          }
        } catch (err) {
          if (!abortController.signal.aborted) {
            streamError = formatGeminiError(err);
          }
        }

        const assistantId = crypto.randomUUID();
        const now = new Date().toISOString();

        if (fullText.trim().length > 0) {
          await sql`
            INSERT INTO messages (id, conversation_id, user_id, role, content, model, error, created_at)
            VALUES (${assistantId}, ${conversation.id}, ${user.id}, 'assistant', ${fullText}, ${model}, ${streamError ? streamError.message : null}, ${now})
          `;
        } else if (streamError) {
          await sql`
            INSERT INTO messages (id, conversation_id, user_id, role, content, model, error, created_at)
            VALUES (${assistantId}, ${conversation.id}, ${user.id}, 'assistant', '', ${model}, ${streamError.message}, ${now})
          `;
        }

        await sql`
          UPDATE conversations
          SET model = ${model}, updated_at = ${now}
          WHERE id = ${conversation.id} AND user_id = ${user.id}
        `;

        if (streamError && !fullText.trim()) {
          send('error', {
            code: streamError.code,
            message: streamError.message,
            messageId: assistantId,
            createdAt: toIso(now),
            model,
          });
          return;
        }

        // Emit done immediately so the UI finishes replying without waiting on background metadata tasks
        send('done', {
          message: {
            id: assistantId,
            conversationId: conversation.id,
            role: 'assistant',
            content: fullText,
            model,
            error: streamError ? streamError.message : null,
            createdAt: toIso(now),
            attachments: [],
          },
          title: null,
          newMemories: [],
          stopped: abortController.signal.aborted,
        });

        if (!abortController.signal.aborted && !streamError && fullText.trim()) {
          const [updatedTitle, extracted] = await Promise.all([
            isFirstTurn
              ? generateConversationTitle(userText || 'Document analysis', fullText)
              : Promise.resolve(null),
            settings.autoMemory && userText
              ? extractMemoriesFromTurn({ userMessage: userText, existingMemories: memories })
              : Promise.resolve([]),
          ]);

          if (updatedTitle) {
            await sql`
              UPDATE conversations
              SET title = ${updatedTitle}
              WHERE id = ${conversation.id} AND user_id = ${user.id}
            `;
            send('title', { conversationId: conversation.id, title: updatedTitle });
          }

          if (Array.isArray(extracted) && extracted.length > 0) {
            const newMemories = [];
            for (const item of extracted) {
              const memId = crypto.randomUUID();
              const mts = new Date().toISOString();
              await sql`
                INSERT INTO memories (id, user_id, content, category, source, created_at, updated_at)
                VALUES (${memId}, ${user.id}, ${item.content}, ${item.category}, 'auto', ${mts}, ${mts})
              `;
              newMemories.push({
                id: memId,
                content: item.content,
                category: item.category,
                source: 'auto',
                createdAt: toIso(mts),
                updatedAt: toIso(mts),
              });
            }
            send('memories', { newMemories });
          }
        }
      } catch (err) {
        const msg = err?.message || 'Unexpected streaming error.';
        send('error', { code: 'STREAM_ERROR', message: msg });
      } finally {
        req.signal?.removeEventListener?.('abort', onAbort);
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

async function handleRequest(req, context) {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  // Normalize trailing slash (except root /api)
  const rawPath = url.pathname.replace(/\/+$/, '') || '/';
  const subPath = rawPath.startsWith('/api') ? rawPath.slice(4) || '/' : rawPath;

  // Health check
  if (method === 'GET' && subPath === '/health') {
    return json({
      ok: true,
      service: 'NuvoraAi Backend',
      runtime: 'netlify-functions',
      aiConfigured: isGeminiConfigured(),
      model: getDefaultModel(),
      timestamp: new Date().toISOString(),
    });
  }

  // Resolve current session user
  const sessionToken = readSessionToken(req, context);
  const user = sessionToken ? await getUserBySessionToken(sessionToken) : null;

  // Opportunity cleanup of expired sessions in the background
  if (context?.waitUntil && Math.random() < 0.05) {
    context.waitUntil(pruneExpiredSessions());
  }

  // Anonymous session check doesn't need a DB query
  if (method === 'GET' && subPath === '/auth/me' && !user) {
    return json({ user: null, settings: null, aiStatus: getAiStatus() }, 200);
  }

  // ---------------- AUTH ROUTES ----------------
  if (method === 'POST' && subPath === '/auth/signup') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (name.length < 2 || name.length > 80) {
      return json({ error: 'Name must be between 2 and 80 characters.' }, 400);
    }
    if (!EMAIL_REGEX.test(email) || email.length > 160) {
      return json({ error: 'Please enter a valid email address.' }, 400);
    }
    if (password.length < 8 || password.length > 128) {
      return json({ error: 'Password must be at least 8 characters long.' }, 400);
    }

    const { sql } = getDb();

    const existing = await sql`SELECT id FROM users WHERE LOWER(email) = ${email} LIMIT 1`;
    if (existing.length) {
      return json({ error: 'An account with this email already exists.' }, 409);
    }

    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(password);
    const now = new Date().toISOString();

    await sql`
      INSERT INTO users (id, email, name, password_hash, created_at, updated_at)
      VALUES (${userId}, ${email}, ${name}, ${passwordHash}, ${now}, ${now})
    `;

    const settings = await getOrCreateSettings(userId);
    const { rawToken } = await createSession(userId);

    return json(
      {
        user: {
          id: userId,
          email,
          name,
          createdAt: toIso(now),
          updatedAt: toIso(now),
        },
        settings,
        aiStatus: getAiStatus(),
      },
      201,
      { 'Set-Cookie': buildSetCookieHeader(req, rawToken) }
    );
  }

  if (method === 'POST' && subPath === '/auth/login') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return json({ error: 'Email and password are required.' }, 400);
    }

    const { sql } = getDb();

    const rows = await sql`
      SELECT id, email, name, password_hash, created_at, updated_at
      FROM users
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      return json({ error: 'Invalid email or password.' }, 401);
    }

    const { rawToken } = await createSession(row.id);
    const settings = await getOrCreateSettings(row.id);

    return json(
      {
        user: {
          id: row.id,
          email: row.email,
          name: row.name,
          createdAt: toIso(row.created_at),
          updatedAt: toIso(row.updated_at),
        },
        settings,
        aiStatus: getAiStatus(),
      },
      200,
      { 'Set-Cookie': buildSetCookieHeader(req, rawToken) }
    );
  }

  if (method === 'POST' && subPath === '/auth/logout') {
    if (sessionToken) {
      await deleteSessionByToken(sessionToken);
    }
    return json({ ok: true }, 200, { 'Set-Cookie': buildClearCookieHeader(req) });
  }

  if (method === 'GET' && subPath === '/auth/me') {
    if (!user) {
      return json({ user: null, settings: null, aiStatus: getAiStatus() }, 200);
    }
    const settings = await getOrCreateSettings(user.id);
    return json({ user, settings, aiStatus: getAiStatus() }, 200);
  }

  // All remaining routes require authentication
  if (!user) return unauthorized();

  const { sql } = getDb();

  if (method === 'PATCH' && subPath === '/auth/profile') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    if (name.length < 2 || name.length > 80) {
      return json({ error: 'Name must be between 2 and 80 characters.' }, 400);
    }
    const now = new Date().toISOString();
    await sql`UPDATE users SET name = ${name}, updated_at = ${now} WHERE id = ${user.id}`;
    return json({ user: { ...user, name, updatedAt: toIso(now) } });
  }

  if (method === 'POST' && subPath === '/auth/password') {
    const body = await readJsonBody(req);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');

    if (!currentPassword || !newPassword) {
      return json({ error: 'Current password and new password are required.' }, 400);
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return json({ error: 'New password must be at least 8 characters long.' }, 400);
    }

    const rows = await sql`SELECT password_hash FROM users WHERE id = ${user.id} LIMIT 1`;
    if (!rows.length || !verifyPassword(currentPassword, rows[0].password_hash)) {
      return json({ error: 'Current password is incorrect.' }, 400);
    }

    const newHash = hashPassword(newPassword);
    const now = new Date().toISOString();
    await sql`UPDATE users SET password_hash = ${newHash}, updated_at = ${now} WHERE id = ${user.id}`;

    await deleteAllUserSessions(user.id);
    const { rawToken } = await createSession(user.id);

    return json({ ok: true }, 200, { 'Set-Cookie': buildSetCookieHeader(req, rawToken) });
  }

  if (method === 'DELETE' && subPath === '/auth/account') {
    const body = await readJsonBody(req);
    const password = String(body.password || '');
    const rows = await sql`SELECT password_hash FROM users WHERE id = ${user.id} LIMIT 1`;
    if (!rows.length || !verifyPassword(password, rows[0].password_hash)) {
      return json({ error: 'Password confirmation is incorrect.' }, 400);
    }

    const files = await sql`SELECT stored_name FROM attachments WHERE user_id = ${user.id}`;
    await sql`DELETE FROM users WHERE id = ${user.id}`;
    await deleteBlobsQuietly(files.map((f) => f.stored_name));

    return json({ ok: true }, 200, { 'Set-Cookie': buildClearCookieHeader(req) });
  }

  // ---------------- SETTINGS ROUTES ----------------
  if (method === 'GET' && subPath === '/settings') {
    const settings = await getOrCreateSettings(user.id);
    return json({ settings, aiStatus: getAiStatus() });
  }

  if (method === 'PATCH' && subPath === '/settings') {
    const current = await getOrCreateSettings(user.id);
    const body = await readJsonBody(req);

    const next = {
      theme: ALLOWED_THEMES.has(body.theme) ? body.theme : current.theme,
      fontSize: ALLOWED_FONT_SIZES.has(body.fontSize) ? body.fontSize : current.fontSize,
      assistantTone: ALLOWED_TONES.has(body.assistantTone)
        ? body.assistantTone
        : current.assistantTone,
      responseLength: ALLOWED_LENGTHS.has(body.responseLength)
        ? body.responseLength
        : current.responseLength,
      customInstructions:
        body.customInstructions !== undefined
          ? String(body.customInstructions).slice(0, 1500)
          : current.customInstructions,
      model: ALLOWED_MODEL_IDS.has(body.model) ? body.model : current.model,
      autoMemory: body.autoMemory !== undefined ? Boolean(body.autoMemory) : current.autoMemory,
      voiceName:
        body.voiceName !== undefined ? String(body.voiceName).slice(0, 200) : current.voiceName,
      voiceRate:
        body.voiceRate !== undefined
          ? Math.min(2, Math.max(0.5, Number(body.voiceRate) || 1.0))
          : current.voiceRate,
      voicePitch:
        body.voicePitch !== undefined
          ? Math.min(1.8, Math.max(0.6, Number(body.voicePitch) || 1.0))
          : current.voicePitch,
      autoSpeak: body.autoSpeak !== undefined ? Boolean(body.autoSpeak) : current.autoSpeak,
    };

    const now = new Date().toISOString();
    await sql`
      UPDATE user_settings
      SET theme = ${next.theme},
          font_size = ${next.fontSize},
          assistant_tone = ${next.assistantTone},
          response_length = ${next.responseLength},
          custom_instructions = ${next.customInstructions},
          model = ${next.model},
          auto_memory = ${next.autoMemory},
          voice_name = ${next.voiceName},
          voice_rate = ${next.voiceRate},
          voice_pitch = ${next.voicePitch},
          auto_speak = ${next.autoSpeak},
          updated_at = ${now}
      WHERE user_id = ${user.id}
    `;

    return json({ settings: { ...next, updatedAt: toIso(now) }, aiStatus: getAiStatus() });
  }

  // ---------------- MEMORIES ROUTES ----------------
  if (method === 'GET' && subPath === '/memories') {
    const q = String(url.searchParams.get('q') || '').trim();
    const rows = q
      ? await sql`
          SELECT id, content, category, source, created_at, updated_at
          FROM memories
          WHERE user_id = ${user.id} AND (content ILIKE ${'%' + q + '%'} OR category ILIKE ${'%' + q + '%'})
          ORDER BY updated_at DESC
        `
      : await sql`
          SELECT id, content, category, source, created_at, updated_at
          FROM memories
          WHERE user_id = ${user.id}
          ORDER BY updated_at DESC
        `;
    return json({ memories: rows.map(mapMemory) });
  }

  if (method === 'POST' && subPath === '/memories') {
    const body = await readJsonBody(req);
    const content = String(body.content || '').trim();
    const category = ALLOWED_MEMORY_CATEGORIES.has(body.category) ? body.category : 'general';
    const allowSensitive = Boolean(body.confirmSensitive);

    if (content.length < 3 || content.length > 500) {
      return json({ error: 'Memory must be between 3 and 500 characters.' }, 400);
    }

    const guard = checkSensitiveMemory(content);
    if (guard.sensitive && !allowSensitive) {
      return json(
        {
          error: `For your privacy, NuvoraAi blocked saving what looks like a ${guard.reason}.`,
          code: 'SENSITIVE_MEMORY_BLOCKED',
        },
        400
      );
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await sql`
      INSERT INTO memories (id, user_id, content, category, source, created_at, updated_at)
      VALUES (${id}, ${user.id}, ${content}, ${category}, 'manual', ${now}, ${now})
    `;
    return json(
      {
        memory: {
          id,
          content,
          category,
          source: 'manual',
          createdAt: toIso(now),
          updatedAt: toIso(now),
        },
      },
      201
    );
  }

  if (method === 'DELETE' && subPath === '/memories') {
    await sql`DELETE FROM memories WHERE user_id = ${user.id}`;
    return json({ ok: true });
  }

  const memMatch = subPath.match(/^\/memories\/([^/]+)$/);
  if (memMatch) {
    const memId = decodeURIComponent(memMatch[1]);
    if (method === 'PATCH') {
      const existingRows = await sql`
        SELECT id, content, category, source, created_at
        FROM memories
        WHERE id = ${memId} AND user_id = ${user.id}
        LIMIT 1
      `;
      if (!existingRows.length) return json({ error: 'Memory not found.' }, 404);
      const existing = existingRows[0];
      const body = await readJsonBody(req);
      const content = body.content !== undefined ? String(body.content).trim() : existing.content;
      const category =
        body.category !== undefined && ALLOWED_MEMORY_CATEGORIES.has(body.category)
          ? body.category
          : existing.category;

      if (content.length < 3 || content.length > 500) {
        return json({ error: 'Memory must be between 3 and 500 characters.' }, 400);
      }

      const guard = checkSensitiveMemory(content);
      if (guard.sensitive) {
        return json(
          {
            error: `For your privacy, NuvoraAi blocked saving what looks like a ${guard.reason}.`,
            code: 'SENSITIVE_MEMORY_BLOCKED',
          },
          400
        );
      }

      const now = new Date().toISOString();
      await sql`
        UPDATE memories
        SET content = ${content}, category = ${category}, updated_at = ${now}
        WHERE id = ${memId} AND user_id = ${user.id}
      `;
      return json({
        memory: {
          id: existing.id,
          content,
          category,
          source: existing.source,
          createdAt: toIso(existing.created_at),
          updatedAt: toIso(now),
        },
      });
    }

    if (method === 'DELETE') {
      const deleted = await sql`
        DELETE FROM memories WHERE id = ${memId} AND user_id = ${user.id} RETURNING id
      `;
      if (!deleted.length) return json({ error: 'Memory not found.' }, 404);
      return json({ ok: true });
    }
  }

  // ---------------- CONVERSATIONS ROUTES ----------------
  if (method === 'GET' && subPath === '/conversations') {
    const q = String(url.searchParams.get('q') || '').trim();
    const pattern = `%${q}%`;
    const rows = q
      ? await sql`
          SELECT DISTINCT c.id, c.title, c.model, c.created_at, c.updated_at,
            (SELECT COUNT(*)::int FROM messages m2 WHERE m2.conversation_id = c.id) AS message_count,
            (SELECT m3.content FROM messages m3 WHERE m3.conversation_id = c.id ORDER BY m3.created_at DESC, m3.seq DESC LIMIT 1) AS last_message
          FROM conversations c
          LEFT JOIN messages m ON m.conversation_id = c.id AND m.user_id = c.user_id
          WHERE c.user_id = ${user.id} AND (c.title ILIKE ${pattern} OR m.content ILIKE ${pattern})
          ORDER BY c.updated_at DESC
          LIMIT 100
        `
      : await sql`
          SELECT c.id, c.title, c.model, c.created_at, c.updated_at,
            (SELECT COUNT(*)::int FROM messages m2 WHERE m2.conversation_id = c.id) AS message_count,
            (SELECT m3.content FROM messages m3 WHERE m3.conversation_id = c.id ORDER BY m3.created_at DESC, m3.seq DESC LIMIT 1) AS last_message
          FROM conversations c
          WHERE c.user_id = ${user.id}
          ORDER BY c.updated_at DESC
          LIMIT 100
        `;

    return json({
      conversations: rows.map((r) => ({
        id: r.id,
        title: r.title,
        model: r.model,
        messageCount: Number(r.message_count || 0),
        preview: r.last_message ? String(r.last_message).slice(0, 90) : '',
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
    });
  }

  if (method === 'POST' && subPath === '/conversations') {
    const body = await readJsonBody(req);
    const id = crypto.randomUUID();
    const title = String(body.title || 'New chat').trim().slice(0, 120) || 'New chat';
    const model = resolveModel(body.model);
    const now = new Date().toISOString();

    await sql`
      INSERT INTO conversations (id, user_id, title, model, created_at, updated_at)
      VALUES (${id}, ${user.id}, ${title}, ${model}, ${now}, ${now})
    `;

    return json(
      {
        conversation: {
          id,
          title,
          model,
          messageCount: 0,
          preview: '',
          createdAt: toIso(now),
          updatedAt: toIso(now),
        },
        messages: [],
      },
      201
    );
  }

  if (method === 'GET' && subPath === '/conversations/export-all') {
    const convs = await sql`
      SELECT id, title, model, created_at, updated_at
      FROM conversations
      WHERE user_id = ${user.id}
      ORDER BY updated_at DESC
    `;

    const payload = [];
    for (const c of convs) {
      payload.push({
        id: c.id,
        title: c.title,
        model: c.model,
        createdAt: toIso(c.created_at),
        updatedAt: toIso(c.updated_at),
        messages: await getMessagesWithAttachments(c.id, user.id),
      });
    }

    return new Response(
      JSON.stringify({ exportedAt: new Date().toISOString(), conversations: payload }, null, 2),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="nuvoraai-conversations.json"',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  if (method === 'DELETE' && subPath === '/conversations') {
    const files = await sql`SELECT stored_name FROM attachments WHERE user_id = ${user.id}`;
    await sql`DELETE FROM conversations WHERE user_id = ${user.id}`;
    await sql`DELETE FROM attachments WHERE user_id = ${user.id} AND message_id IS NULL`;
    await deleteBlobsQuietly(files.map((f) => f.stored_name));
    return json({ ok: true });
  }

  const convExportMatch = subPath.match(/^\/conversations\/([^/]+)\/export$/);
  if (method === 'GET' && convExportMatch) {
    const convId = decodeURIComponent(convExportMatch[1]);
    const format = url.searchParams.get('format') === 'json' ? 'json' : 'md';
    const convRows = await sql`
      SELECT id, title, model, created_at, updated_at
      FROM conversations
      WHERE id = ${convId} AND user_id = ${user.id}
      LIMIT 1
    `;
    if (!convRows.length) return json({ error: 'Conversation not found.' }, 404);
    const conv = convRows[0];
    const messages = await getMessagesWithAttachments(conv.id, user.id);
    const safeSlug =
      conv.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50) || 'chat';

    if (format === 'json') {
      return new Response(
        JSON.stringify(
          {
            id: conv.id,
            title: conv.title,
            model: conv.model,
            createdAt: toIso(conv.created_at),
            updatedAt: toIso(conv.updated_at),
            exportedAt: new Date().toISOString(),
            messages,
          },
          null,
          2
        ),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="${safeSlug}.json"`,
            'Cache-Control': 'no-store',
          },
        }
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

    return new Response(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeSlug}.md"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const convMatch = subPath.match(/^\/conversations\/([^/]+)$/);
  if (convMatch) {
    const convId = decodeURIComponent(convMatch[1]);
    if (method === 'GET') {
      const rows = await sql`
        SELECT id, title, model, created_at, updated_at
        FROM conversations
        WHERE id = ${convId} AND user_id = ${user.id}
        LIMIT 1
      `;
      if (!rows.length) return json({ error: 'Conversation not found.' }, 404);
      const conv = rows[0];
      return json({
        conversation: {
          id: conv.id,
          title: conv.title,
          model: conv.model,
          createdAt: toIso(conv.created_at),
          updatedAt: toIso(conv.updated_at),
        },
        messages: await getMessagesWithAttachments(conv.id, user.id),
      });
    }

    if (method === 'PATCH') {
      const existing = await sql`
        SELECT id FROM conversations WHERE id = ${convId} AND user_id = ${user.id} LIMIT 1
      `;
      if (!existing.length) return json({ error: 'Conversation not found.' }, 404);
      const body = await readJsonBody(req);
      const title = body.title !== undefined ? String(body.title).trim().slice(0, 120) : undefined;
      const model = body.model !== undefined ? resolveModel(body.model) : undefined;
      if (title !== undefined && !title) {
        return json({ error: 'Title cannot be empty.' }, 400);
      }

      const now = new Date().toISOString();
      if (title !== undefined && model !== undefined) {
        await sql`
          UPDATE conversations SET title = ${title}, model = ${model}, updated_at = ${now}
          WHERE id = ${convId} AND user_id = ${user.id}
        `;
      } else if (title !== undefined) {
        await sql`
          UPDATE conversations SET title = ${title}, updated_at = ${now}
          WHERE id = ${convId} AND user_id = ${user.id}
        `;
      } else if (model !== undefined) {
        await sql`
          UPDATE conversations SET model = ${model}, updated_at = ${now}
          WHERE id = ${convId} AND user_id = ${user.id}
        `;
      }

      const updatedRows = await sql`
        SELECT id, title, model, created_at, updated_at
        FROM conversations
        WHERE id = ${convId} AND user_id = ${user.id}
        LIMIT 1
      `;
      const updated = updatedRows[0];
      return json({
        conversation: {
          id: updated.id,
          title: updated.title,
          model: updated.model,
          createdAt: toIso(updated.created_at),
          updatedAt: toIso(updated.updated_at),
        },
      });
    }

    if (method === 'DELETE') {
      const existing = await sql`
        SELECT id FROM conversations WHERE id = ${convId} AND user_id = ${user.id} LIMIT 1
      `;
      if (!existing.length) return json({ error: 'Conversation not found.' }, 404);
      const files = await sql`
        SELECT stored_name FROM attachments WHERE conversation_id = ${convId} AND user_id = ${user.id}
      `;
      await sql`DELETE FROM conversations WHERE id = ${convId} AND user_id = ${user.id}`;
      await deleteBlobsQuietly(files.map((f) => f.stored_name));
      return json({ ok: true });
    }
  }

  // ---------------- UPLOADS ROUTES (Netlify Blobs) ----------------
  if (method === 'POST' && subPath === '/uploads') {
    let formData;
    try {
      formData = await req.formData();
    } catch {
      return json({ error: 'Invalid upload request.' }, 400);
    }
    const file = formData.get('file');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
      return json({ error: 'No file provided.' }, 400);
    }

    const originalName = String(file.name || 'file').slice(0, 200);
    const mimeType = String(file.type || 'application/octet-stream');
    if (!isAllowedUpload(originalName, mimeType)) {
      return json(
        {
          error:
            'Unsupported file type. Upload PDF, DOCX, TXT, MD, CSV, JSON, or image files (PNG, JPG, WebP, GIF).',
          code: 'UNSUPPORTED_FILE_TYPE',
        },
        400
      );
    }

    const maxBytes = getMaxUploadBytes();
    if (file.size > maxBytes) {
      return json(
        {
          error: `File exceeds the maximum upload size of ${(maxBytes / (1024 * 1024)).toFixed(1)} MB on cloud hosting.`,
        },
        413
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let parsed;
    try {
      parsed = await parseUploadedBuffer(buffer, originalName, mimeType);
    } catch (parseErr) {
      return json(
        {
          error: `Could not read this file: ${parseErr?.message || 'unsupported or corrupted file.'}`,
        },
        400
      );
    }

    const id = crypto.randomUUID();
    const ext = path.extname(originalName).toLowerCase();
    const storedName = `${user.id}/${id}${ext}`;
    const uploads = getStore({ name: BLOB_STORE_NAME, consistency: 'strong' });
    await uploads.set(storedName, buffer, {
      metadata: {
        userId: user.id,
        originalName,
        mimeType: parsed.normalizedMime,
      },
    });

    const now = new Date().toISOString();
    await sql`
      INSERT INTO attachments
      (id, user_id, original_name, stored_name, mime_type, size_bytes, kind, extracted_text, truncated, created_at)
      VALUES (${id}, ${user.id}, ${originalName}, ${storedName}, ${parsed.normalizedMime}, ${buffer.length}, ${parsed.kind}, ${parsed.extractedText}, ${parsed.truncated}, ${now})
    `;

    return json(
      {
        attachment: {
          id,
          originalName,
          mimeType: parsed.normalizedMime,
          sizeBytes: buffer.length,
          kind: parsed.kind,
          truncated: parsed.truncated,
          textLength: parsed.extractedText ? parsed.extractedText.length : 0,
          url: `/api/uploads/${id}/file`,
          createdAt: toIso(now),
        },
      },
      201
    );
  }

  const uploadFileMatch = subPath.match(/^\/uploads\/([^/]+)\/file$/);
  if (method === 'GET' && uploadFileMatch) {
    const attId = decodeURIComponent(uploadFileMatch[1]);
    const rows = await sql`
      SELECT stored_name, original_name, mime_type
      FROM attachments
      WHERE id = ${attId} AND user_id = ${user.id}
      LIMIT 1
    `;
    if (!rows.length) return json({ error: 'File not found.' }, 404);
    const row = rows[0];
    const uploads = getStore({ name: BLOB_STORE_NAME, consistency: 'strong' });
    const data = await uploads.get(row.stored_name, { type: 'arrayBuffer' });
    if (data === null) return json({ error: 'File no longer exists.' }, 404);

    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': row.mime_type,
        'Content-Disposition': `inline; filename="${row.original_name.replace(/["\r\n]/g, '')}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }

  const uploadDeleteMatch = subPath.match(/^\/uploads\/([^/]+)$/);
  if (method === 'DELETE' && uploadDeleteMatch) {
    const attId = decodeURIComponent(uploadDeleteMatch[1]);
    const rows = await sql`
      SELECT id, stored_name, message_id
      FROM attachments
      WHERE id = ${attId} AND user_id = ${user.id}
      LIMIT 1
    `;
    if (!rows.length) return json({ error: 'Attachment not found.' }, 404);
    if (rows[0].message_id) {
      return json({ error: 'Cannot delete an attachment already sent in a message.' }, 400);
    }
    await sql`DELETE FROM attachments WHERE id = ${attId} AND user_id = ${user.id}`;
    await deleteBlobsQuietly([rows[0].stored_name]);
    return json({ ok: true });
  }

  // ---------------- CHAT STREAMING ROUTES ----------------
  if (method === 'POST' && subPath === '/chat/stream') {
    const body = await readJsonBody(req);
    const rawContent = String(body.content || '').trim();
    const attachmentIds = Array.isArray(body.attachmentIds)
      ? body.attachmentIds.filter((id) => typeof id === 'string').slice(0, 6)
      : [];
    const requestedConvId = body.conversationId ? String(body.conversationId) : null;

    if (!rawContent && attachmentIds.length === 0) {
      return json({ error: 'Please enter a message or attach a file.' }, 400);
    }
    if (rawContent.length > 32000) {
      return json({ error: 'Message is too long (maximum 32,000 characters).' }, 400);
    }

    const settings = await getOrCreateSettings(user.id);
    const model = resolveModel(body.model || settings.model);

    let conversation;
    let isFirstTurn = false;

    if (requestedConvId) {
      const convRows = await sql`
        SELECT id, title, model FROM conversations WHERE id = ${requestedConvId} AND user_id = ${user.id} LIMIT 1
      `;
      if (!convRows.length) return json({ error: 'Conversation not found.' }, 404);
      conversation = convRows[0];
      const cntRows = await sql`
        SELECT COUNT(*)::int AS cnt FROM messages WHERE conversation_id = ${conversation.id}
      `;
      isFirstTurn = Number(cntRows[0]?.cnt || 0) === 0;
    } else {
      const convId = crypto.randomUUID();
      const fallbackTitle = (rawContent || 'File analysis').replace(/\s+/g, ' ').slice(0, 48);
      const now = new Date().toISOString();
      await sql`
        INSERT INTO conversations (id, user_id, title, model, created_at, updated_at)
        VALUES (${convId}, ${user.id}, ${fallbackTitle}, ${model}, ${now}, ${now})
      `;
      conversation = { id: convId, title: fallbackTitle, model };
      isFirstTurn = true;
    }

    const linkedAttachments = [];
    for (const attId of attachmentIds) {
      const attRows = await sql`
        SELECT id, original_name, mime_type, size_bytes, kind, truncated, created_at
        FROM attachments
        WHERE id = ${attId} AND user_id = ${user.id} AND message_id IS NULL
        LIMIT 1
      `;
      if (attRows.length) linkedAttachments.push(attRows[0]);
    }

    const userMsgId = crypto.randomUUID();
    const now = new Date().toISOString();
    await sql`
      INSERT INTO messages (id, conversation_id, user_id, role, content, model, created_at)
      VALUES (${userMsgId}, ${conversation.id}, ${user.id}, 'user', ${rawContent}, ${model}, ${now})
    `;

    for (const att of linkedAttachments) {
      await sql`
        UPDATE attachments
        SET conversation_id = ${conversation.id}, message_id = ${userMsgId}
        WHERE id = ${att.id} AND user_id = ${user.id}
      `;
    }

    await sql`UPDATE conversations SET updated_at = ${now} WHERE id = ${conversation.id}`;

    return createSseStreamResponse({
      req,
      user,
      conversation,
      userText: rawContent,
      isFirstTurn,
      requestedModel: model,
      metaPayload: {
        conversation: { id: conversation.id, title: conversation.title, model },
        userMessage: {
          id: userMsgId,
          conversationId: conversation.id,
          role: 'user',
          content: rawContent,
          model,
          error: null,
          createdAt: toIso(now),
          attachments: linkedAttachments.map(mapAttachment),
        },
      },
    });
  }

  if (method === 'POST' && subPath === '/chat/regenerate') {
    const body = await readJsonBody(req);
    const conversationId = String(body.conversationId || '');
    const targetMessageId = body.messageId ? String(body.messageId) : null;

    const convRows = await sql`
      SELECT id, title, model FROM conversations WHERE id = ${conversationId} AND user_id = ${user.id} LIMIT 1
    `;
    if (!convRows.length) return json({ error: 'Conversation not found.' }, 404);
    const conversation = convRows[0];

    if (targetMessageId) {
      const targetRows = await sql`
        SELECT id, role, seq FROM messages
        WHERE id = ${targetMessageId} AND conversation_id = ${conversation.id} AND user_id = ${user.id}
        LIMIT 1
      `;
      if (targetRows.length && targetRows[0].role === 'assistant') {
        await sql`
          DELETE FROM messages
          WHERE conversation_id = ${conversation.id} AND user_id = ${user.id} AND seq >= ${targetRows[0].seq}
        `;
      }
    } else {
      const lastRows = await sql`
        SELECT id, role FROM messages
        WHERE conversation_id = ${conversation.id} AND user_id = ${user.id}
        ORDER BY created_at DESC, seq DESC
        LIMIT 1
      `;
      if (lastRows.length && lastRows[0].role === 'assistant') {
        await sql`DELETE FROM messages WHERE id = ${lastRows[0].id} AND user_id = ${user.id}`;
      }
    }

    const lastUserRows = await sql`
      SELECT id, content FROM messages
      WHERE conversation_id = ${conversation.id} AND user_id = ${user.id} AND role = 'user'
      ORDER BY created_at DESC, seq DESC
      LIMIT 1
    `;
    if (!lastUserRows.length) {
      return json({ error: 'No user message found to regenerate from.' }, 400);
    }

    return createSseStreamResponse({
      req,
      user,
      conversation,
      userText: lastUserRows[0].content,
      isFirstTurn: false,
      requestedModel: body.model || conversation.model,
      metaPayload: {
        conversation: { id: conversation.id, title: conversation.title, model: conversation.model },
        regenerating: true,
      },
    });
  }

  return json({ error: 'API endpoint not found.' }, 404);
}

export default async (req, context) => {
  try {
    return await handleRequest(req, context);
  } catch (err) {
    console.error('[NuvoraAi Netlify Function Error]', err);
    return json(
      {
        error: err?.message?.includes('has not been configured')
          ? 'Database is not yet provisioned. Please deploy with @netlify/database enabled.'
          : 'Internal server error.',
      },
      500
    );
  }
};

export const config = {
  path: '/api/*',
};
