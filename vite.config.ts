import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';
import { serviceWorker } from './scripts/pwa/plugin.ts';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
  plugins: [preact(), serviceWorker()],
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      // The app, and the static guide that search engines can read without running it.
      input: { main: page('./index.html'), guide: page('./openfront-custom-maps/index.html') },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
