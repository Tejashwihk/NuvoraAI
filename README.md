# NuvoraAi – Your Personal AI Companion

A full-stack personal AI chatbot built with **React**, **Tailwind CSS v4**, **Node.js + Express**, **SQLite (`node:sqlite`)**, and the **Google Gemini API (`@google/genai`)**.

## Features

- **Real AI Streaming Chat** — Connects to Gemini (`gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-3-flash-preview`) with real-time Server-Sent Events (SSE) streaming, stop generation, copy, regenerate, Markdown formatting, and syntax-highlighted code blocks with copy buttons.
- **User Authentication & Privacy** — Sign up, log in, log out, change password, and delete account. Passwords are salted and hashed with `scrypt`, sessions use opaque SHA-256-hashed HttpOnly cookies in SQLite, and every API query is strictly scoped to the signed-in user.
- **Personal Memory System** — Remembers explicit, non-sensitive preferences and facts across conversations (with automatic extraction toggle), plus full manual view/add/edit/delete/clear management. Includes a server-side safety guard blocking passwords, API keys, card numbers, and SSNs.
- **Document & Image Analysis** — Upload **PDF, DOCX, TXT, MD, CSV, JSON**, and **images (PNG, JPG, WebP, GIF)**. Extracted document text and image data are passed directly to Gemini so you can ask follow-up questions across turns.
- **Voice Input & Text-to-Speech** — Speak prompts with the browser's Web Speech API and listen to any response aloud with configurable voice, speed, pitch, and auto-speak.
- **Search & Export** — Search across conversation titles and message contents; export any chat as Markdown (`.md`) or JSON (`.json`), or export your entire archive.
- **Modern Pastel UI** — Soft lavender, light blue, and subtle purple accents, light/dark/system themes, smooth animations, responsive collapsible sidebar drawer, and customizable typography & tone.

## Project Structure

```
ai_chatbot/
├── server/
│   ├── index.js              # Express server & SPA static serving
│   ├── config.js             # Environment config & model catalog
│   ├── db.js                 # SQLite schema & helpers
│   ├── middleware/           # Auth & Multer upload validation
│   ├── routes/               # auth, conversations, chat, memories, settings, uploads
│   └── services/             # auth crypto, fileParser, gemini AI, memoryGuard
├── src/
│   ├── App.jsx               # Main chat workspace & auth gate
│   ├── index.css             # Tailwind v4 + pastel light/dark design tokens
│   ├── context/              # Auth, Theme, Toast providers
│   ├── lib/                  # API/SSE client, speech helpers, formatting
│   └── components/           # AuthPage, Sidebar, ChatHeader, MessageList,
│                             # MessageBubble, MarkdownContent, ChatInput,
│                             # SettingsModal, WelcomeScreen, ConfirmDialog
├── .env.example
└── vite.config.js
```

## Setup & Running Locally

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and add your Gemini API key:
   ```bash
   cp .env.example .env
   ```
   Then edit `.env`:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash
   ```
   Get a key from [Google AI Studio](https://aistudio.google.com/apikey).

   > **Security:** `GEMINI_API_KEY` is read exclusively by the Node.js backend and is never sent to or bundled in the frontend.

3. **Run in development mode** (starts both backend `:3001` and Vite frontend `:5173`):
   ```bash
   npm run dev
   ```
   Open [http://localhost:5173](http://localhost:5173).

4. **Build & run in production mode**
   ```bash
   npm run build
   npm start
   ```
   Open [http://localhost:3001](http://localhost:3001).

5. **Run API smoke tests** (with the backend running on port `3001`):
   ```bash
   npm run test:api
   ```

## Deploying to Netlify

The project includes a full **Netlify Functions + Netlify Database (Postgres) + Netlify Blobs** backend under `netlify/` so signup, login, private chat history, memory, uploads, and Gemini AI streaming all work on Netlify without `404` errors:

1. **Commit/upload the full repo** (including `netlify.toml`, `netlify/`, `package.json`, `server/services/memoryGuard.js`, `src/`, etc. — do **not** upload only `dist/`).
2. **Add your environment variable in Netlify**:
   - Go to **Site configuration → Environment variables**
   - Add `GEMINI_API_KEY` = your Gemini API key (mark as **Secret**, scope: **Functions**)
   - Optional: `GEMINI_MODEL` = `gemini-3.5-flash`
3. **Deploy** (push to Git or run `netlify deploy --prod` from the Netlify CLI). Netlify automatically provisions the Postgres database (triggered by `@netlify/database` in `package.json`), applies `netlify/database/migrations/20261221094000_init_nuvoraai.sql`, and bundles `netlify/functions/api.mjs` at `/api/*`.
4. Note: **Netlify Database** requires a Credit-based Netlify plan. Do **not** set `GEMINI_API_KEY` inside `netlify.toml` (it won't be available to Functions at runtime) or with a `VITE_` prefix (it would leak to the browser).
   
   **Live Demo Link:** https://cool-cupcake-ff6d5c.netlify.app/

## Security Notes

- SQLite database and uploaded files are stored under `./data/` (git-ignored).
- All user data routes require a valid session cookie and scope queries with `WHERE user_id = ?`.
- File uploads validate extension & MIME type, enforce size limits, and serve files with `X-Content-Type-Options: nosniff` only to their owning user.
- For production HTTPS deployments, set `COOKIE_SECURE=true` and `NODE_ENV=production` in `.env`.
