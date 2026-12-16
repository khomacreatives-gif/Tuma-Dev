import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In local dev the browser talks to Vite (port 3000) only, so every /api/*
// call has to be forwarded to the Netlify Dev server, which mounts every
// function at its `config.path` (/api/ask-tuma, /api/online-catalogue, ...).
//
// The target is Netlify Dev — NOT the legacy Firebase Functions emulator on
// port 5001. `netlify/functions/` is the migrated, actively maintained stack
// (v2 runtime, Firestore REST, own auth); the legacy `functions/` directory
// is only kept for the old emulator tests. Pointing the proxy at 5001 made
// the Online Services page fail with a 503 "emulator-unavailable" because the
// new dev stack never starts that emulator, and it left every other /api/*
// route 404-ing because they were not proxied at all.
const NETLIFY_DEV_ORIGIN = 'http://127.0.0.1:8888';

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const isDevServer = command === 'serve' && mode === 'development';

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: 3000,
      strictPort: true,
      allowedHosts: true,
      watch: {
        // Netlify Dev's bundler writes/deletes build output under
        // .netlify/functions-serve while Vite watches the project root;
        // on Windows that ends in an EBUSY watcher crash that kills Vite
        // (and with it Netlify Dev). Generated dirs never need watching.
        ignored: [
          '**/node_modules/**',
          '**/.git/**',
          '**/.netlify/**',
          '**/dist/**',
          '**/.artifacts/**',
        ],
      },
      ...(isDevServer
        ? {
            proxy: {
              '^/api/(?:.*)$': {
                target: NETLIFY_DEV_ORIGIN,
                changeOrigin: false,
                configure: (proxy) => {
                  proxy.on('proxyReq', (proxyReq) => {
                    // Forward the browser Origin untouched so the function's own
                    // CORS allow-list decides. `isAllowedCatalogueOrigin` permits
                    // http://localhost / http://127.0.0.1 in non-production, which
                    // is exactly the Vite dev origin.
                    if (proxyReq.getHeader('origin')) {
                      proxyReq.setHeader('origin', proxyReq.getHeader('origin') as string);
                    }
                  });
                  proxy.on('error', (_err, _req, res) => {
                    if ('writeHead' in res && !res.headersSent) {
                      res.writeHead(503, {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store',
                      });
                      res.end(
                        JSON.stringify({
                          success: false,
                          error: 'api-server-unavailable',
                          message:
                            'The local API server is unavailable on 127.0.0.1:8888. Start it with: npm run dev',
                        })
                      );
                    }
                  });
                },
              },
            },
          }
        : {}),
    },
    build: {
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks: {
            // Core React runtime — shared across every chunk
            'vendor-react': ['react', 'react-dom'],

            // Firebase Auth is statically imported in AuthContext and auth.service,
            // so it cannot be lazily split further. Keep it in its own named chunk
            // so it is at least isolated from the Firebase Firestore SDK.
            'vendor-firebase-auth': ['firebase/auth'],

            // Firebase App initialisation — required before any other SDK package
            'vendor-firebase-app': ['firebase/app'],

            // Firestore client SDK — the largest Firebase package
            'vendor-firebase-firestore': ['firebase/firestore'],

            // Lucide icon tree (many small files; grouping avoids dozens of tiny chunks)
            'vendor-lucide': ['lucide-react'],
          },
        },
      },
    },
    test: {
      alias: {
        '@netlify-functions': fileURLToPath(new URL('./netlify/functions', import.meta.url)),
      },
      include: [
        'src/**/*.test.{js,mjs,ts,jsx,tsx}',
        'src/**/*.spec.{js,mjs,ts,jsx,tsx}',
        'tests/**/*.test.{js,mjs,ts,jsx,tsx}',
      ],
      hookTimeout: 30000,
      // Several suites do real password hashing (scrypt) — roughly 1s per
      // hash by design. The default 5s per-test budget is not enough for
      // tests that register then log in, and it collapses when the suite
      // runs serially (npm test uses --no-file-parallelism) and competes for
      // CPU. 20s leaves headroom without masking a genuine hang.
      testTimeout: 20000,
    },
  };
});
