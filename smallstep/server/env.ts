const isProduction = process.env.NODE_ENV === 'production';

function read(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function readInt(name: string, fallback: number): number {
  const value = Number(read(name));
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function databaseUrl(): string {
  const url = read('TURSO_DATABASE_URL');
  if (url) return url;
  if (isProduction) {
    // Render 디스크는 재배포 때 비워진다. 조용히 로컬 파일로 넘어가면 기록이 사라지므로 바로 멈춘다.
    throw new Error('TURSO_DATABASE_URL 환경변수가 필요합니다.');
  }
  return 'file:local.db';
}

export const env = {
  isProduction,
  port: readInt('PORT', 3001),
  databaseUrl: databaseUrl(),
  databaseToken: read('TURSO_AUTH_TOKEN'),
  geminiApiKey: read('GEMINI_API_KEY'),
  geminiModel: read('GEMINI_MODEL') ?? 'gemini-3.8-flash',
  geminiFallbackModel: read('GEMINI_FALLBACK_MODEL') ?? 'gemini-3.5-flash-lite',
  corsOrigins: (read('CORS_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
  trustProxyHops: readInt('TRUST_PROXY_HOPS', read('RENDER') ? 3 : 0),
};
