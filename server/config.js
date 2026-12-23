import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const dataDirRaw = process.env.DATA_DIR || './data';
export const DATA_DIR = path.isAbsolute(dataDirRaw)
  ? dataDirRaw
  : path.resolve(ROOT_DIR, dataDirRaw);
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'myai.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const config = {
  port: Number.parseInt(process.env.PORT || '3001', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  cookieName: 'myai_session',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  sessionTtlDays: Number.parseInt(process.env.SESSION_TTL_DAYS || '30', 10),
  maxUploadMb: Number.parseInt(process.env.MAX_UPLOAD_MB || '15', 10),
  dataDir: DATA_DIR,
  uploadDir: UPLOAD_DIR,
  dbPath: DB_PATH,
};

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
