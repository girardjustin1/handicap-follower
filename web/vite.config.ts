/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
import path from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
const dirname = import.meta.dirname;

/** Every `@mui/...` module the app imports, found by scanning src/ — so new icons are pre-bundled automatically. */
function muiImports(): string[] {
  const found = new Set<string>();
  for (const f of readdirSync(path.join(dirname, 'src'), { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(f)) continue;
    for (const m of readFileSync(path.join(dirname, 'src', f), 'utf8').matchAll(/from '(@mui\/[^']+)'/g)) found.add(m[1]);
  }
  return [...found];
}

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
// Absolute site URL for link previews in index.html (%VITE_SITE_URL%). Set per deploy;
// defaults to the GitHub Pages address.
process.env.VITE_SITE_URL ||= 'https://girardjustin1.github.io/handicap-follower';

export default defineConfig({
  // GitHub Pages serves the site under /<repo>/ — the workflow sets VITE_BASE.
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  // Pre-bundle MUI's deep imports up front. Without this, a cold run (like CI)
  // discovers them mid-test, re-optimizes, and the first story file fails to load.
  optimizeDeps: { include: [...muiImports(), '@emotion/react', '@emotion/styled', '@supabase/supabase-js'] },
  test: {
    projects: [{
      // Fast node test that keeps Storybook and the prototype in lockstep.
      extends: true,
      test: { name: 'sync', include: ['src/**/*.test.ts'], environment: 'node' },
    }, {
      extends: true,
      plugins: [
      // The plugin will run tests for the stories defined in your Storybook config
      // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
      storybookTest({
        configDir: path.join(dirname, '.storybook')
      })],
      test: {
        name: 'storybook',
        browser: {
          enabled: true,
          headless: true,
          provider: playwright({}),
          instances: [{
            browser: 'chromium'
          }]
        }
      }
    }]
  }
});