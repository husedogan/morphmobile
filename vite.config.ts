import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')) as {
  version?: string;
};

export default defineConfig(() => {
  return {
    define: {
      __MORPH_VERSION__: JSON.stringify(pkg.version || '1.4.9-beta.2'),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'morph-mark.png',
          'morph-wordmark.png',
          'morph-wordmark-light.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Morph',
          short_name: 'Morph',
          description: 'Cihaz içi görsel, PDF, video, ses ve arşiv uygulaması.',
          theme_color: '#101722',
          background_color: '#101722',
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
          share_target: {
            action: '/',
            method: 'GET',
            enctype: 'application/x-www-form-urlencoded',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
            },
          },
          shortcuts: [
            {
              name: 'Bağlantı İndir',
              short_name: 'İndir',
              description: 'Bağlantıdan medya veya dosya indir',
              url: '/?action=download',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Kitaplık',
              short_name: 'Kitaplık',
              description: 'Kaydedilen dosya ve çıktıları aç',
              url: '/?action=library',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png'}],
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,ttf,mjs}'],
          globIgnores: ['ffmpeg/**', 'pdf-core/**', 'android-icons/**', 'ic_launcher*.png', '**/nle_filter_reference_*.jpg', '**/lut_reference_scene_*.jpg'],
          navigateFallbackDenylist: [/^\/api\//, /^\/ffmpeg\//, /^\/pdf-core\//],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /\/ffmpeg\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'ffmpeg-core-cache',
                expiration: {
                  maxEntries: 6,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/pdf-core\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'morph-pdf-core-cache',
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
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
          const distFfmpegDir = path.resolve(distDir, 'ffmpeg');
          const ffmpegBundles: Array<{dir: string; files: Array<[string, string]>}> = [
            {
              dir: path.resolve(import.meta.dirname, 'node_modules/@ffmpeg/core/dist/esm'),
              files: [
                ['ffmpeg-core.js', 'ffmpeg-core.js'],
                ['ffmpeg-core.wasm', 'ffmpeg-core.wasm'],
              ],
            },
            {
              dir: path.resolve(import.meta.dirname, 'node_modules/@ffmpeg/core-mt/dist/esm'),
              files: [
                ['ffmpeg-core.js', 'mt-ffmpeg-core.js'],
                ['ffmpeg-core.wasm', 'mt-ffmpeg-core.wasm'],
                ['ffmpeg-core.worker.js', 'mt-ffmpeg-core.worker.js'],
              ],
            },
          ];
          if (fs.existsSync(distDir)) {
            fs.mkdirSync(distFfmpegDir, {recursive: true});
            for (const bundle of ffmpegBundles) {
              if (!fs.existsSync(bundle.dir)) continue;
              for (const [srcName, outName] of bundle.files) {
                const src = path.join(bundle.dir, srcName);
                if (fs.existsSync(src)) {
                  fs.copyFileSync(src, path.join(distFfmpegDir, outName));
                }
              }
            }
          }
          // Strip android-icons helper folder from dist so APK assets stay lean
          const distAndroidIcons = path.resolve(distDir, 'android-icons');
          if (fs.existsSync(distAndroidIcons)) {
            fs.rmSync(distAndroidIcons, {recursive: true, force: true});
          }
          if (fs.existsSync(distDir)) {
            for (const entry of fs.readdirSync(distDir)) {
              if (/^ic_launcher.*\.png$/i.test(entry)) {
                fs.rmSync(path.join(distDir, entry), {force: true});
              }
            }
          }
        },
      },
    ],
    worker: {
      format: 'es' as const,
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        '@capacitor/core',
        '@capacitor/filesystem',
        '@capacitor/share',
        'jszip',
        'pdf-lib',
        'pdfjs-dist',
        '@cantoo/pdf-lib',
        '@pdf-lib/fontkit',
        'heic2any',
        'jsqr',
        'qrcode',
        'tesseract.js',
        'node-forge',
        'node-unrar-js',
        '7z-wasm',
      ],
      exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/@ffmpeg/')) return 'vendor-ffmpeg';
            if (id.includes('node_modules/@cantoo/pdf-lib')) return 'vendor-pdf-crypto';
            if (id.includes('node_modules/pdf-lib')) return 'vendor-pdf-lib';
            if (id.includes('node_modules/pdfjs-dist')) return 'vendor-pdfjs';
            if (id.includes('node_modules/jszip')) return 'vendor-jszip';
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: false,
      watch: null,
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
    },
    preview: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
    },
  };
});
