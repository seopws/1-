import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { Client } from '@libsql/client';
import compression from 'compression';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { apiNotFound, errorHandler } from './lib/errors.js';
import { createAiLimiter, createApiLimiter } from './middleware/rateLimit.js';
import { createSessionGate } from './middleware/session.js';
import { journalRoutes } from './routes/journals.js';
import { missionRoutes } from './routes/missions.js';
import { polishRoutes } from './routes/polish.js';
import { roleplayRoutes } from './routes/roleplay.js';
import { sessionRoutes } from './routes/session.js';
import { signalRoutes } from './routes/signals.js';
import type { Ai } from './services/gemini.js';

export interface AppOptions {
  db: Client;
  ai: Ai;
  corsOrigins?: string[];
  trustProxyHops?: number;
}

/** 빌드 결과는 dist/server/app.js이므로 형제 폴더 dist/client를 가리킨다. 개발 중에는 없다. */
const CLIENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client');
const PRETENDARD_CDN = 'https://cdn.jsdelivr.net';

export function createApp({ db, ai, corsOrigins = [], trustProxyHops = 0 }: AppOptions): Express {
  const app = express();
  app.set('trust proxy', trustProxyHops);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", PRETENDARD_CDN],
          fontSrc: ["'self'", PRETENDARD_CDN],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          // 로컬에서 빌드 결과를 http로 열어 볼 수 있게 둔다. Render는 이미 https로 넘긴다.
          upgradeInsecureRequests: null,
        },
      },
    }),
  );
  app.use(compression());

  const api = express.Router();
  if (corsOrigins.length > 0) {
    api.use(cors({ origin: corsOrigins, allowedHeaders: ['Content-Type', 'X-Session-Id'], maxAge: 86_400 }));
  }
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.get('/health', async (_req, res) => {
    await db.execute('SELECT 1');
    res.json({ ok: true, ai: ai.enabled });
  });

  const gate = createSessionGate(db);
  const aiLimiter = createAiLimiter();
  api.use(createApiLimiter(), express.json({ limit: '32kb' }), gate.requireSession);
  api.use('/session', sessionRoutes(db, gate));
  api.use('/missions', missionRoutes(db));
  api.use('/roleplay', roleplayRoutes(db, ai, aiLimiter));
  api.use('/signals', signalRoutes(db, ai, aiLimiter));
  api.use('/polish', polishRoutes(ai, aiLimiter));
  api.use('/journals', journalRoutes(db));
  api.use(apiNotFound);
  app.use('/api', api);

  if (existsSync(path.join(CLIENT_DIR, 'index.html'))) {
    app.use(
      '/assets',
      express.static(path.join(CLIENT_DIR, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }),
    );
    app.use(express.static(CLIENT_DIR, { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(CLIENT_DIR, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
