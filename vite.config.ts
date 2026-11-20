import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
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
});
