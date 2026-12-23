export function getEnv(name, fallback = '') {
  try {
    if (typeof Netlify !== 'undefined' && Netlify.env?.get) {
      const val = Netlify.env.get(name);
      if (val !== undefined && val !== null && val !== '') return String(val).trim();
    }
  } catch {
    // Fallback to process.env outside Netlify runtime
  }
  const val = process.env[name];
  return val !== undefined && val !== null && val !== '' ? String(val).trim() : fallback;
}

export const AVAILABLE_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    description: 'Fastest & recommended for instant everyday chat, coding, and documents',
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash Preview',
    description: 'Fast, balanced reasoning for complex questions and analysis',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    description: 'Capable model (can be slower during peak demand)',
  },
];

export const ALLOWED_MODEL_IDS = new Set(AVAILABLE_MODELS.map((m) => m.id));

export const COOKIE_NAME = 'myai_session';
export const BLOB_STORE_NAME = 'nuvoraai-uploads';

export function getGeminiApiKey() {
  return getEnv('GEMINI_API_KEY', '');
}

export function getDefaultModel() {
  const configured = getEnv('GEMINI_MODEL', 'gemini-3.5-flash-lite');
  return ALLOWED_MODEL_IDS.has(configured) ? configured : 'gemini-3.5-flash-lite';
}

export function getSessionTtlDays() {
  const n = Number.parseInt(getEnv('SESSION_TTL_DAYS', '30'), 10);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

export function getMaxUploadBytes() {
  // Keep uploads safe within serverless payload limits (~4.5 MB effective binary limit)
  const configuredMb = Number.parseFloat(getEnv('MAX_UPLOAD_MB', '4'));
  const clampedMb = Number.isFinite(configuredMb) ? Math.min(Math.max(configuredMb, 0.5), 4.2) : 4;
  return Math.round(clampedMb * 1024 * 1024);
}
