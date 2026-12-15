import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte()],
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
