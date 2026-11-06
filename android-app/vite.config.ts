
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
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

        // Không runtime-cache dữ liệu từ Backend.
        runtimeCaching: [],

        // Dọn precache của bản build cũ.
        cleanupOutdatedCaches: true,

        // Không tự kích hoạt SW mới.
        skipWaiting: false,
        clientsClaim: false,
      },
    }),
  ],
})
