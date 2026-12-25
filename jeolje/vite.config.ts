import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 운동 중에 화면이 새로고침되지 않게, 새 버전은 사용자가 눌러서 적용한다.
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'favicon.png'],
      manifest: {
        name: '절제', short_name: '절제', description: '운동, 식단, 피부를 한곳에서 기록합니다.', lang: 'ko',
        id: '/', start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait', background_color: '#f4f5f7', theme_color: '#f4f5f7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,woff2}'], navigateFallback: '/index.html', cleanupOutdatedCaches: true },
    }),
  ],
  build: { chunkSizeWarningLimit: 900 },
});
