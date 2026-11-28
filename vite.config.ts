/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { relay } from './api/_relay.js';

/** En développement, reproduit la fonction Vercel /api/llm. */
const devRelay = (): Plugin => ({
  name: 'dev-llm-relay',
  configureServer(server) {
    server.middlewares.use('/api/llm', async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const request = new Request(`http://localhost${req.originalUrl ?? req.url}`, {
        method: req.method,
        headers: {
          authorization: String(req.headers.authorization ?? ''),
          origin: String(req.headers.origin ?? req.headers.referer ?? 'http://localhost'),
        },
        body: req.method === 'POST' ? Buffer.concat(chunks).toString() : undefined,
      });
      const response = await relay(request);
      res.statusCode = response.status;
      res.setHeader('Content-Type', response.headers.get('content-type') ?? 'application/json');
      res.end(await response.text());
    });
  },
});

// BASE_PATH est défini par la GitHub Action pour GitHub Pages (/another-trip-planner/).
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [
    devRelay(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['brand/icon/favicon.svg', 'brand/icon/favicon.ico', 'brand/png/app-icon-180.png', 'brand/logo/*.svg'],
      manifest: {
        name: 'Another Trip Planner',
        short_name: 'Trip Planner',
        description: 'Planifiez vos journées et roadtrips avec Gemini et OpenStreetMap.',
        lang: 'fr',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#FFFFFF',
        theme_color: '#E32D52',
        icons: [
          { src: 'brand/png/app-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'brand/png/app-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'brand/png/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        // La bibliothèque des horaires (700 Ko) n'est utile qu'après une génération : pas de préchargement.
        globIgnores: ['**/opening_hours*.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/assets\/opening_hours[^/]*\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'lazy-libs', expiration: { maxEntries: 5 } },
          },
          {
            urlPattern: /^https:\/\/([abc]\.)?tile\.openstreetmap\.org\//,
            handler: 'CacheFirst',
            options: { cacheName: 'osm-tiles', expiration: { maxEntries: 800, maxAgeSeconds: 60 * 60 * 24 * 14 } },
          },
          {
            // Police Inter (Google Fonts, chargée par brand/tokens.css) : disponible hors ligne.
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            urlPattern: /^https:\/\/upload\.wikimedia\.org\//,
            handler: 'CacheFirst',
            options: { cacheName: 'wiki-images', expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
        ],
      },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
