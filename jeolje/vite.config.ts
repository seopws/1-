/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

/** 파일 내용이 바뀌면 주소도 바뀌게 한다. 캐시 우선으로 읽는 큰 파일이 옛 버전에 머물지 않는다. */
const version = (file: string) => {
  try { return createHash('sha1').update(readFileSync(new URL(`./public/${file}`, import.meta.url))).digest('hex').slice(0, 8); } catch { return '0'; }
};
/** 파일이 없을 때 index.html을 200으로 돌려주는 호스팅이 있다. 그 응답은 캐시하지 않는다. */
const notHtml = {
  cacheWillUpdate: async ({ response }: { response: Response }) =>
    (response.status === 200 && !(response.headers.get('content-type') || '').includes('text/html') ? response : null),
};

export default defineConfig(({ mode }) => {
  // GitHub Pages는 저장소 이름이 주소에 붙는다. 다른 호스팅은 최상위 주소를 쓴다.
  const base = mode === 'pages' ? '/1-/' : '/';
  return {
    base,
    define: { __MODEL_V__: JSON.stringify(version('models/muscle_body.glb')), __FOODS_V__: JSON.stringify(version('data/foods.json')) },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        // 운동 중에 화면이 멋대로 새로고침되지 않도록 사용자가 눌러서 적용한다.
        registerType: 'prompt',
        includeAssets: ['icons/*.png', 'icons/icon.svg'],
        manifest: {
          id: base,
          name: '절제',
          short_name: '절제',
          description: '운동·식단·피부를 기록하고 근육량과 체지방의 변화를 확인하는 개인용 앱',
          lang: 'ko',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#000000',
          theme_color: '#000000',
          icons: [
            { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
            { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
            { src: `${base}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,woff2,wasm,svg,png}'],
          globIgnores: ['models/**', 'data/foods*.json'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [/\/models\//, /\/data\//],
          cleanupOutdatedCaches: true,
          // 첫 실행부터 페이지를 맡아야 그때 받은 3D 모델도 캐시에 남는다. 새 버전은 여전히 눌러야 적용된다.
          clientsClaim: true,
          // 아래 함수는 글자 그대로 sw.js에 들어가므로 바깥 변수를 쓰지 않는다.
          runtimeCaching: [
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/models\/[^/]+$/.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'jeolje-models',
                expiration: { maxEntries: 4 },
                plugins: [notHtml],
              },
            },
            {
              urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/data\/foods.*\.json$/.test(url.pathname),
              handler: 'CacheFirst',
              options: { cacheName: 'jeolje-foods', expiration: { maxEntries: 40 }, plugins: [notHtml] },
            },
          ],
        },
      }),
    ],
    build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
    test: { environment: 'node', include: ['tests/**/*.test.ts'], env: { TZ: 'Asia/Seoul' } },
  };
});
