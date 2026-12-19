import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const expoTsDeclarationsShim = () => ({
  name: 'expo-ts-declarations-shim',
  enforce: 'pre' as const,
  load(id: string) {
    const cleanId = id.split('?')[0].replace(/\\/g, '/');
    if (cleanId.endsWith('expo-modules-core/build/ts-declarations/global.js')) {
      return 'export {};';
    }
    return null;
  },
});

export default defineConfig(() => {
  return {
    define: {
      __DEV__: 'false',
      'process.env.EXPO_OS': JSON.stringify('web'),
      'process.env.EXPO_SERVER': JSON.stringify(''),
    },
    plugins: [
      expoTsDeclarationsShim(),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'sw-notifications.js'],
        manifest: {
          id: '/',
          name: 'NEMO — Money Companion',
          short_name: 'NEMO',
          description: 'Understand your money, manage monthly finances, and make confident everyday decisions with Nemo.',
          lang: 'en',
          dir: 'ltr',
          orientation: 'portrait',
          categories: ['finance', 'productivity'],
          theme_color: '#FAF8F5',
          background_color: '#FAF8F5',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Quick Log',
              short_name: 'Log',
              description: 'Log an expense or income entry right away',
              url: '/?action=quicklog',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Activity',
              short_name: 'Activity',
              description: 'Review your recent expenses and income',
              url: '/?screen=activity',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Ask Nemo',
              short_name: 'Nemo',
              description: 'Chat with Nemo about your finances',
              url: '/?screen=nemo',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          importScripts: ['/sw-notifications.js'],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/@/, /^\/__\//],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'nemo-google-fonts-stylesheets',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
              handler: 'CacheFirst',
              options: {
                cacheName: 'nemo-google-fonts-webfonts',
                cacheableResponse: { statuses: [0, 200] },
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'react-native-web', 'invariant'],
      rolldownOptions: {
        resolve: {
          extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
        },
        plugins: [expoTsDeclarationsShim()],
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
        'react-native': path.resolve(import.meta.dirname, 'src/shims/react-native-web.ts'),
      },
    },
    server: {
      ws: false as const,
      hmr: false as const,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
