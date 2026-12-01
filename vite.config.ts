import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '小股神新聞交易室',
        short_name: '新聞交易室',
        description: '5 天快局或 10 天雙週局的親子新聞交易遊戲',
        lang: 'zh-Hant',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'landscape',
        background_color: '#EEE7D3',
        theme_color: '#243956',
        icons: [
          { src: './art/app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: './art/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: './icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,webmanifest,mp3}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
