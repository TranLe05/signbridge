import { readFileSync, existsSync } from 'node:fs'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const manifest = existsSync('public/offline-assets.json') ? JSON.parse(readFileSync('public/offline-assets.json', 'utf8')) : { version: 'dev' }
const publicCache = 'signbridge-public-assets-' + manifest.version

export default defineConfig({
  define: { __SB_PUBLIC_CACHE__: JSON.stringify(publicCache) },
  plugins: [
    react(),

    VitePWA({
      strategies: 'generateSW',

      // Sử dụng manifest.webmanifest đã tạo.
      manifest: false,

      // Đăng ký service worker thủ công
      // trong PwaUpdatePrompt.tsx.
      injectRegister: null,

      // Không tự cập nhật và reload ứng dụng.
      registerType: 'prompt',

      devOptions: {
        enabled: false,
      },

      workbox: {
        // Cache phần giao diện tĩnh của SignBridge.
        globPatterns: [
          '**/*.{html,js,css,svg,png,webmanifest,woff2}',
        ],

        // Cho phép React Router mở lại app shell
        // khi ngoại tuyến.
        navigateFallback: '/index.html',

        // Không áp dụng navigation fallback cho API.
        navigateFallbackDenylist: [
          /^\/api(?:\/|$)/,
        ],

        // Chỉ cache tài nguyên công khai; không cache API, video riêng tư hoặc JWT.
        runtimeCaching: [{
          urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/(?:models\/|mediapipe\/wasm\/|motion\/retargeting\/harry\.glb$|offline-assets\.json$|data\/text-simplifier\.v1\.json$|videos\/sol\/south\/catalog-videos\.json$)/.test(url.pathname),
          handler: 'NetworkFirst',
          options: { cacheName: publicCache, networkTimeoutSeconds: 4, cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 60 * 60, purgeOnQuotaError: true } },
        }],

        // Dọn precache của bản build cũ.
        cleanupOutdatedCaches: true,

        // Không tự kích hoạt SW mới.
        skipWaiting: false,
        clientsClaim: false,
      },
    }),
  ],
})
