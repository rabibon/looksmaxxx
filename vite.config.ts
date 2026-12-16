import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: false, // свой manifest в public/
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,png,svg}"],
        globIgnores: ["mediapipe/**"],
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // WASM MediaPipe (локально) и модель лица (CDN Google) — кешируем после первой загрузки
            urlPattern: ({ url }) =>
              url.pathname.startsWith("/mediapipe/") || url.hostname === "storage.googleapis.com",
            handler: "CacheFirst",
            options: {
              cacheName: "mediapipe",
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
        ],
      },
    }),
  ],
  server: { host: true },
});
