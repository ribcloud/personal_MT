import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  if (mode === 'staging') {
    const env = loadEnv(mode, __dirname, 'VITE_FIREBASE_');
    const project = 'financas-mt-staging';
    if (
      env.VITE_FIREBASE_PROJECT_ID !== project ||
      env.VITE_FIREBASE_AUTH_DOMAIN !== project + '.firebaseapp.com' ||
      env.VITE_FIREBASE_DATABASE_URL !== 'https://' + project + '-default-rtdb.europe-west1.firebasedatabase.app' ||
      env.VITE_FIREBASE_STORAGE_BUCKET !== project + '.firebasestorage.app' ||
      env.VITE_FIREBASE_MESSAGING_SENDER_ID !== '553408042854' ||
      !env.VITE_FIREBASE_APP_ID?.startsWith('1:553408042854:web:') ||
      !env.VITE_FIREBASE_API_KEY
    ) {
      throw new Error('Configuração Firebase de staging ausente ou incompatível. Verifique .env.staging.local.');
    }
  }
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
