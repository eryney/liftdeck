/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Set BASE_PATH env var when deploying under a subpath (e.g. GitHub Pages):
//   BASE_PATH=/liftdeck/ npm run build
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'LIFTDECK',
        short_name: 'LIFTDECK',
        description: 'Bodyweight strength on a pull-up bar: progression chains, exact targets, stall handling.',
        theme_color: '#0d0f13',
        background_color: '#0d0f13',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,woff2}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  server: { host: true },
  test: { include: ['tests/**/*.test.ts'] },
});
