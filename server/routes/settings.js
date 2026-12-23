import { Router } from 'express';
import { db, getOrCreateSettings, nowIso } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { ALLOWED_MODEL_IDS, AVAILABLE_MODELS } from '../config.js';
import { isGeminiConfigured } from '../services/gemini.js';

const router = Router();
router.use(requireAuth);

const ALLOWED_THEMES = new Set(['light', 'dark', 'system']);
const ALLOWED_FONT_SIZES = new Set(['small', 'medium', 'large']);
const ALLOWED_TONES = new Set(['friendly', 'professional', 'concise', 'tutor', 'creative']);
const ALLOWED_LENGTHS = new Set(['brief', 'balanced', 'detailed']);

router.get('/', (req, res) => {
  return res.json({
    settings: getOrCreateSettings(req.user.id),
    aiStatus: {
      configured: isGeminiConfigured(),
      models: AVAILABLE_MODELS,
    },
  });
});

router.patch('/', (req, res) => {
  const current = getOrCreateSettings(req.user.id);
  const body = req.body || {};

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

  const ts = nowIso();
  db.prepare(
    `UPDATE user_settings
     SET theme = ?, font_size = ?, assistant_tone = ?, response_length = ?,
         custom_instructions = ?, model = ?, auto_memory = ?, voice_name = ?,
         voice_rate = ?, voice_pitch = ?, auto_speak = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    next.theme,
    next.fontSize,
    next.assistantTone,
    next.responseLength,
    next.customInstructions,
    next.model,
    next.autoMemory ? 1 : 0,
    next.voiceName,
    next.voiceRate,
    next.voicePitch,
    next.autoSpeak ? 1 : 0,
    ts,
    req.user.id
  );

  return res.json({
    settings: { ...next, updatedAt: ts },
    aiStatus: {
      configured: isGeminiConfigured(),
      models: AVAILABLE_MODELS,
    },
  });
});

export default router;
