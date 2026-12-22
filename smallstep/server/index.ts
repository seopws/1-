import { createApp } from './app.js';
import { createDb, initDb } from './db/index.js';
import { env } from './env.js';
import { createGemini } from './services/gemini.js';

const db = createDb(env.databaseUrl, env.databaseToken);
await initDb(db);

const ai = createGemini({
  apiKey: env.geminiApiKey,
  model: env.geminiModel,
  fallbackModel: env.geminiFallbackModel,
});
if (!ai.enabled) {
  console.warn('GEMINI_API_KEY가 없어 연습·시그널·다듬기 기능이 꺼져 있습니다.');
}

const app = createApp({ db, ai, corsOrigins: env.corsOrigins, trustProxyHops: env.trustProxyHops });
const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`SmallStep 서버가 ${env.port} 포트에서 실행 중입니다.`);
});

// Render는 재배포할 때 SIGTERM을 보낸다. 처리 중인 요청을 마치고 내려간다.
process.on('SIGTERM', () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
});
