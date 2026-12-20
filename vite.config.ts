import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [tailwindcss(), svelte()],
  resolve: { alias: { $lib: fileURLToPath(new URL('./src/app/lib', import.meta.url)) } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'headless', include: ['tests/**/*.test.ts'], exclude: ['**/battle-inspector.test.ts', '**/ui-*.test.ts'] },
      },
      {
        extends: true,
        resolve: { conditions: ['browser'] },
        test: { name: 'browser-dom', include: ['tests/**/battle-inspector.test.ts', 'tests/**/ui-*.test.ts'] },
      },
    ],
  },
});
