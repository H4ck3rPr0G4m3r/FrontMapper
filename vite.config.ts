import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';
import { serviceWorker } from './scripts/pwa/plugin.ts';

/** Every browser that runs the app reads woff2, so drop Phosphor's woff/ttf/svg copies (about 7 MB) from the CSS and the build. */
const phosphorWoff2Only: Plugin = {
  name: 'fm-phosphor-woff2-only',
  enforce: 'pre',
  transform(code, id) {
    if (!/@phosphor-icons[\\/]web[\\/].*\.css$/.test(id.split('?')[0])) return null;
    return code.replace(/,\s*url\((["']?)[^)]*\.(?:woff|ttf|svg)[^)]*\1\)\s*format\([^)]*\)/g, '');
  },
};

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
  plugins: [phosphorWoff2Only, preact(), serviceWorker()],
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
