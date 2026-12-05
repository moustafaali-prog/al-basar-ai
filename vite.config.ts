import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    // Relative base keeps the compiled dist/ portable on GitHub Pages subpaths,
    // while VITE_BASE still allows an explicit override when needed.
    base: process.env.VITE_BASE || './',
    plugins: [react(), tailwindcss()],
    build: {
      // Stations, camera tooling and admin panels are lazy-loaded, so each
      // individual chunk should stay small enough for a classroom handset.
      chunkSizeWarningLimit: 500,
      // The service worker reads this manifest to precache every lazy station
      // chunk, so a device that was online once can run the full 4-step flow
      // offline without ever having opened a later step.
      manifest: 'manifest.json',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('@supabase')) return 'supabase';
            if (id.includes('jsqr')) return 'qr-vendor';
            if (id.includes('lucide-react')) return 'icons';
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
              return 'react-vendor';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {
        ignored: ['**/dist/**', '**/node_modules/**'],
      },
    },
  };
});
