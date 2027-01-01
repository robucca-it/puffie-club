import { defineConfig } from 'vite';

// base './' supaya hasil build bisa ditaruh di folder mana saja.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
