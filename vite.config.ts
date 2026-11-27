import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const LOCAL_FUNCTIONS_EMULATOR_ORIGIN = 'http://127.0.0.1:5001';
const LOCAL_CATALOGUE_FUNCTION_PATH = '/demo-tumaapp/us-central1/onlineServiceCatalogue';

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
      ...(isDevServer
        ? {
            proxy: {
              '^/api/online-catalogue(?:\\?|$)': {
                target: LOCAL_FUNCTIONS_EMULATOR_ORIGIN,
                changeOrigin: false,
                rewrite: (path: string) =>
                  path.replace(/^\/api\/online-catalogue/, LOCAL_CATALOGUE_FUNCTION_PATH),
                configure: (proxy) => {
                  proxy.on('proxyReq', (proxyReq) => {
                    // Keep production function CORS intact while avoiding local preview Origin noise.
                    proxyReq.removeHeader('origin');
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
                          error: 'emulator-unavailable',
                          message:
                            'Local Firebase Functions Emulator is unavailable on 127.0.0.1:5001. Start the local emulator to load online services.',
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
      include: ['src/**/*.test.{js,ts,jsx,tsx}', 'src/**/*.spec.{js,ts,jsx,tsx}'],
      hookTimeout: 30000,
    },
  };
});
