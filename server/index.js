import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config, ROOT_DIR } from './config.js';
import { pruneExpiredSessions } from './db.js';
import { attachUser } from './middleware/auth.js';
import { isGeminiConfigured } from './services/gemini.js';
import authRoutes from './routes/auth.js';
import conversationsRoutes from './routes/conversations.js';
import memoriesRoutes from './routes/memories.js';
import settingsRoutes from './routes/settings.js';
import uploadsRoutes from './routes/uploads.js';
import chatRoutes from './routes/chat.js';

const app = express();

// Trust proxy when deployed behind a reverse proxy (e.g., Render/Fly/Nginx)
if (config.isProd) {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.corsOrigin.includes(origin)) {
        return callback(null, true);
      }
      if (!config.isProd && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));
app.use(attachUser);

// Periodically prune expired sessions
pruneExpiredSessions();
setInterval(pruneExpiredSessions, 60 * 60 * 1000).unref();

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'NuvoraAi Backend',
    aiConfigured: isGeminiConfigured(),
    model: config.geminiModel,
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/memories', memoriesRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/uploads', uploadsRoutes);
app.use('/api/chat', chatRoutes);

// 404 handler for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve built React app in production
const distPath = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[NuvoraAi Server Error]', err);
  const status = err.status || 500;
  res.status(status).json({
    error: config.isProd && status >= 500 ? 'Internal server error.' : err.message || 'Server error.',
  });
});

const server = app.listen(config.port, (err) => {
  if (err) {
    console.error(`\n✖ Failed to start NuvoraAi backend on port ${config.port}:`, err.message);
    process.exit(1);
  }
  console.log(`\n✨ NuvoraAi backend listening on http://localhost:${config.port}`);
  console.log(`   Database: ${config.dbPath}`);
  console.log(
    `   Gemini AI: ${isGeminiConfigured() ? `Configured (default: ${config.geminiModel})` : 'NOT configured (set GEMINI_API_KEY in .env)'}\n`
  );
});

server.on('error', (err) => {
  console.error(`\n✖ Server error on port ${config.port}:`, err.message);
  process.exit(1);
});
