import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { config, ALLOWED_MODEL_IDS } from '../config.js';
import { checkSensitiveMemory } from './memoryGuard.js';

let clientInstance = null;
let lastKey = null;

export function isGeminiConfigured() {
  return Boolean(config.geminiApiKey && config.geminiApiKey.length > 0);
}

function getClient() {
  if (!isGeminiConfigured()) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key to the backend .env file and restart the server.'
    );
    err.status = 503;
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  if (!clientInstance || lastKey !== config.geminiApiKey) {
    clientInstance = new GoogleGenAI({ apiKey: config.geminiApiKey });
    lastKey = config.geminiApiKey;
  }
  return clientInstance;
}

export function resolveModel(requested) {
  if (requested && ALLOWED_MODEL_IDS.has(requested)) return requested;
  if (ALLOWED_MODEL_IDS.has(config.geminiModel)) return config.geminiModel;
  return 'gemini-3.5-flash-lite';
}

const GREETING_REGEX =
  /^(hi+|hello+|hey+|heya|yo+|sup|good\s*(morning|afternoon|evening)|ok+|okay|thanks?|thank\s*you|bye+|gm|gn)[\s!.?]*$/i;

export function isTrivialGreeting(text = '') {
  const cleaned = text.trim();
  return cleaned.length > 0 && cleaned.length <= 24 && GREETING_REGEX.test(cleaned);
}

function isTransientOverloadError(err) {
  const msg = String(err?.message || '');
  return err?.status === 503 || /\b503\b|UNAVAILABLE|high demand|overloaded/i.test(msg);
}

function buildStreamConfig({ model, systemInstruction, settings, signal }) {
  const cfg = {
    systemInstruction,
    temperature: settings?.assistantTone === 'creative' ? 0.9 : 0.7,
    abortSignal: signal,
  };
  // Verified supported on gemini-3-flash-preview to avoid unnecessary thinking latency on chat replies
  if (model === 'gemini-3-flash-preview') {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return cfg;
}

const TONE_INSTRUCTIONS = {
  friendly:
    'Adopt a warm, encouraging, natural, and approachable tone while staying accurate and genuinely helpful.',
  professional:
    'Adopt a clear, polished, objective, and professional tone suitable for workplace or academic communication.',
  concise:
    'Be direct, crisp, and economical with words. Avoid fluff and get straight to the answer with structured bullet points when useful.',
  tutor:
    'Act like a patient expert tutor: explain concepts step by step from first principles, use clear analogies, and highlight common pitfalls.',
  creative:
    'Bring fresh, imaginative perspectives, vivid examples, and thoughtful brainstorming while remaining practical and coherent.',
};

const LENGTH_INSTRUCTIONS = {
  brief: 'Keep responses short and focused (typically 1–3 brief paragraphs or a compact list) unless the user explicitly asks for deep detail.',
  balanced: 'Match response length to the complexity of the question—concise for quick questions, thorough for complex topics.',
  detailed: 'Provide comprehensive, well-structured, in-depth explanations with examples, edge cases, and practical takeaways.',
};

export function buildSystemInstruction({ user, settings, memories }) {
  const sections = [
    'You are **NuvoraAi**, an intelligent, thoughtful personal AI companion built to help the user learn, code, write, plan, analyze documents, and solve everyday problems.',
    'Always provide accurate, honest, well-structured answers using clean Markdown formatting and fenced code blocks with language tags whenever showing code.',
    'If you are unsure about something or lack live information, say so clearly instead of inventing facts.',
    'When the user attaches a document or image, ground your answer carefully in its actual contents and cite relevant details or quote briefly when helpful.',
  ];

  if (user?.name) {
    sections.push(`The user's name is ${user.name}. Address them naturally when appropriate without overusing their name.`);
  }

  const tone = TONE_INSTRUCTIONS[settings?.assistantTone] || TONE_INSTRUCTIONS.friendly;
  const length = LENGTH_INSTRUCTIONS[settings?.responseLength] || LENGTH_INSTRUCTIONS.balanced;
  sections.push(`Style guidance:\n- ${tone}\n- ${length}`);

  if (settings?.customInstructions?.trim()) {
    sections.push(`User custom instructions (follow unless unsafe):\n${settings.customInstructions.trim()}`);
  }

  if (Array.isArray(memories) && memories.length > 0) {
    const formatted = memories
      .slice(0, 50)
      .map((m) => `- [${m.category}] ${m.content}`)
      .join('\n');
    sections.push(
      `Personal memories saved by or for this user (use naturally when relevant to personalize replies; do not awkwardly recite them unless asked):\n${formatted}`
    );
  }

  return sections.join('\n\n');
}

async function buildPartsForMessage(message) {
  const parts = [];

  if (Array.isArray(message.attachments) && message.attachments.length > 0) {
    for (const att of message.attachments) {
      if (att.kind === 'image') {
        try {
          const fullPath = path.join(config.uploadDir, path.basename(att.stored_name));
          const buffer = await fs.readFile(fullPath);
          parts.push({
            inlineData: {
              mimeType: att.mime_type,
              data: buffer.toString('base64'),
            },
          });
          parts.push({
            text: `[Attached image: ${att.original_name}]`,
          });
        } catch {
          parts.push({
            text: `[Attached image "${att.original_name}" could not be read from disk]`,
          });
        }
      } else if (att.kind === 'document') {
        const note = att.truncated ? ' (truncated to fit context limit)' : '';
        const body = att.extracted_text?.trim()
          ? att.extracted_text
          : '(No extractable text was found in this file.)';
        parts.push({
          text: `[Attached document: ${att.original_name}${note}]\n---\n${body}\n---`,
        });
      }
    }
  }

  if (message.content && message.content.trim().length > 0) {
    parts.push({ text: message.content });
  } else if (parts.length === 0) {
    parts.push({ text: 'Please analyze the attached file(s).' });
  }

  return parts;
}

export async function buildGeminiContents(historyMessages) {
  const contents = [];
  for (const msg of historyMessages) {
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const parts = await buildPartsForMessage(msg);
    contents.push({ role, parts });
  }
  return contents;
}

export async function* streamChatResponse({
  historyMessages,
  user,
  settings,
  memories,
  model,
  signal,
  onModelResolved,
}) {
  const ai = getClient();
  const primaryModel = resolveModel(model || settings?.model);
  const systemInstruction = buildSystemInstruction({ user, settings, memories });
  // Keep recent context window snappy while preserving conversation continuity
  const trimmedHistory = historyMessages.length > 30 ? historyMessages.slice(-30) : historyMessages;
  const contents = await buildGeminiContents(trimmedHistory);

  const fallbackModel =
    primaryModel === 'gemini-3.5-flash-lite'
      ? 'gemini-3-flash-preview'
      : 'gemini-3.5-flash-lite';

  const attemptOrder = [primaryModel, fallbackModel];

  for (let i = 0; i < attemptOrder.length; i++) {
    const currentModel = attemptOrder[i];
    let emittedAny = false;
    try {
      const responseStream = await ai.models.generateContentStream({
        model: currentModel,
        contents,
        config: buildStreamConfig({
          model: currentModel,
          systemInstruction,
          settings,
          signal,
        }),
      });

      for await (const chunk of responseStream) {
        if (signal?.aborted) break;
        const text = chunk?.text;
        if (text) {
          if (!emittedAny) {
            emittedAny = true;
            onModelResolved?.(currentModel);
          }
          yield text;
        }
      }
      return;
    } catch (err) {
      const canFallback =
        !signal?.aborted &&
        !emittedAny &&
        i < attemptOrder.length - 1 &&
        isTransientOverloadError(err);
      if (!canFallback) throw err;
    }
  }
}

export async function generateConversationTitle(firstUserMessage, firstAssistantMessage) {
  if (!isGeminiConfigured() || isTrivialGreeting(firstUserMessage)) return null;
  try {
    const ai = getClient();
    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Generate a concise, clear title (3 to 6 words, no quotes, no trailing punctuation, no markdown) summarizing this conversation:\n\nUser: ${firstUserMessage.slice(0, 500)}\nAssistant: ${firstAssistantMessage.slice(0, 500)}`,
            },
          ],
        },
      ],
      config: { temperature: 0.3, maxOutputTokens: 24 },
    });
    const raw = (res?.text || '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/[.!?]+$/, '');
    if (!raw || raw.length > 80) return null;
    return raw;
  } catch {
    return null;
  }
}

/**
 * Extracts explicit, non-sensitive personal facts or preferences worth remembering.
 * Only runs when the user has auto-memory enabled.
 */
export async function extractMemoriesFromTurn({ userMessage, existingMemories }) {
  if (
    !isGeminiConfigured() ||
    !userMessage ||
    userMessage.trim().length < 16 ||
    isTrivialGreeting(userMessage)
  ) {
    return [];
  }
  try {
    const ai = getClient();
    const existingList = (existingMemories || [])
      .slice(0, 40)
      .map((m) => `- ${m.content}`)
      .join('\n');

    const prompt = `You manage personal memory for a user's AI companion.
Analyze ONLY the user's latest message below and extract durable, useful personal facts or preferences the user EXPLICITLY stated (for example: name, job/study field, goals, coding stack, preferred language, hobbies, learning style, explicit "remember that..." statements).

STRICT PRIVACY RULES:
- NEVER extract passwords, API keys, secrets, credit card/bank numbers, SSNs, government IDs, private tokens, or exact street addresses.
- Do NOT extract temporary task details (e.g. "debug this function" or "summarize this PDF").
- Do NOT duplicate items already in Existing Memories.
- If nothing new and durable should be remembered, return [].

Existing Memories:
${existingList || '(none)'}

User Message:
${userMessage.slice(0, 1500)}

Return ONLY a valid JSON array of objects with shape:
[{"content": "Concise third-person or neutral fact under 120 chars", "category": "preference|profile|goal|work|study|general"}]`;

    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        temperature: 0.1,
        maxOutputTokens: 256,
        responseMimeType: 'application/json',
      },
    });

    const text = (res?.text || '').trim();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];

    const allowedCategories = new Set(['preference', 'profile', 'goal', 'work', 'study', 'general']);
    const existingNorm = new Set((existingMemories || []).map((m) => m.content.toLowerCase().trim()));

    return parsed
      .filter((item) => item && typeof item.content === 'string')
      .map((item) => ({
        content: item.content.trim().slice(0, 240),
        category: allowedCategories.has(item.category) ? item.category : 'general',
      }))
      .filter((item) => {
        if (item.content.length < 4) return false;
        if (existingNorm.has(item.content.toLowerCase())) return false;
        if (checkSensitiveMemory(item.content).sensitive) return false;
        return true;
      })
      .slice(0, 3);
  } catch {
    return [];
  }
}

export function formatGeminiError(err) {
  if (err?.code === 'AI_NOT_CONFIGURED') {
    return {
      status: 503,
      code: 'AI_NOT_CONFIGURED',
      message: err.message,
    };
  }
  const rawMsg = String(err?.message || 'An unexpected error occurred while contacting the AI service.');
  if (/API_KEY_INVALID|API key not valid|invalid api key/i.test(rawMsg)) {
    return {
      status: 502,
      code: 'INVALID_API_KEY',
      message: 'The configured GEMINI_API_KEY appears invalid. Please verify it in your backend .env file.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota|rate limit/i.test(rawMsg)) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message: 'The AI API rate limit or quota was reached. Please wait a moment and try again.',
    };
  }
  if (/NOT_FOUND|not found|model/i.test(rawMsg) && /gemini/i.test(rawMsg)) {
    return {
      status: 502,
      code: 'MODEL_UNAVAILABLE',
      message: 'The selected Gemini model is unavailable for this API key. Try switching models in Settings.',
    };
  }
  return {
    status: err?.status || 502,
    code: 'AI_ERROR',
    message: rawMsg.length > 320 ? `${rawMsg.slice(0, 320)}…` : rawMsg,
  };
}
