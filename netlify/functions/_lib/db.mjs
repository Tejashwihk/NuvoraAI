import { getDatabase } from '@netlify/database';
import { getDefaultModel } from './config.mjs';

let dbInstance = null;

export function getDb() {
  if (!dbInstance) {
    dbInstance = getDatabase();
  }
  return dbInstance;
}

export function toIso(val) {
  if (!val) return new Date().toISOString().replace('T', ' ').slice(0, 19);
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

export function formatSettings(row) {
  return {
    theme: row.theme,
    fontSize: row.font_size,
    assistantTone: row.assistant_tone,
    responseLength: row.response_length,
    customInstructions: row.custom_instructions,
    model: row.model,
    autoMemory: Boolean(row.auto_memory),
    voiceName: row.voice_name,
    voiceRate: Number(row.voice_rate),
    voicePitch: Number(row.voice_pitch),
    autoSpeak: Boolean(row.auto_speak),
    updatedAt: toIso(row.updated_at),
  };
}

export async function getOrCreateSettings(userId) {
  const { sql } = getDb();
  let rows = await sql`SELECT * FROM user_settings WHERE user_id = ${userId} LIMIT 1`;
  if (!rows.length) {
    const model = getDefaultModel();
    await sql`
      INSERT INTO user_settings (user_id, model)
      VALUES (${userId}, ${model})
      ON CONFLICT (user_id) DO NOTHING
    `;
    rows = await sql`SELECT * FROM user_settings WHERE user_id = ${userId} LIMIT 1`;
  }
  return formatSettings(rows[0]);
}

export async function pruneExpiredSessions() {
  try {
    const { sql } = getDb();
    await sql`DELETE FROM sessions WHERE expires_at <= NOW()`;
  } catch {
    // Non-fatal cleanup
  }
}
