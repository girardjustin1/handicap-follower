/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// https://vite.dev/config/
import path from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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

/** The commit this build is from (feedback notes and Account › version carry it): Vercel's or CI's SHA, else git, else 'dev'. */
function commit(): string {
  const ci = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA;
  if (ci) return ci.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: dirname, encoding: 'utf8' }).trim() || 'dev';
  } catch {
    return 'dev';
  }
}

// Vercel hands every build its git details as VITE_VERCEL_* (commit message, author login, repo,
// branch, PR, project ids), and a dependency reads import.meta.env whole, so they all ended up in
// the public bundle (found 2026-10-22). The app uses none of them: drop them before Vite loads env.
for (const k of Object.keys(process.env)) if (k.startsWith('VITE_VERCEL_')) delete process.env[k];

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
// Absolute site URL for link previews in index.html (%VITE_SITE_URL%). Set per deploy;
// defaults to the real site.
process.env.VITE_SITE_URL ||= 'https://www.roarbet.app';

/**
 * The real site (built with a Clerk key) must not ship the sports art: team logos are the leagues'
 * trademarks and the headshots are ESPN's photos. They are for the Storybook and the prototype.
 * Dropping the code that uses them is not enough, because Vite writes an imported picture to the
 * build even when nothing refers to it any more. So on a real build the one module that imports
 * the pictures (src/sports/artFiles.ts) is swapped for an empty stand-in before anything is read.
 * Storybook removes this swap (.storybook/main.ts); scripts/check-real-build.mjs checks the result.
 */
export const SPORTS_ART_SWAP = /^.*\/sports\/artFiles$/;
const realSite = (mode: string) => !!loadEnv(mode, dirname, 'VITE_').VITE_CLERK_PUBLISHABLE_KEY;

export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the site under /<repo>/ — the workflow sets VITE_BASE.
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  resolve: {
    alias: realSite(mode) ? [{ find: SPORTS_ART_SWAP, replacement: path.join(dirname, 'src/sports/artFiles.none.ts') }] : [],
  },
  define: {
    'import.meta.env.VITE_APP_COMMIT': JSON.stringify(commit()),
    // ROAR's version (web/package.json): bump the minor for every feature deploy, the patch for fixes-only.
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(JSON.parse(readFileSync(path.join(dirname, 'package.json'), 'utf8')).version),
    'import.meta.env.VITE_APP_BUILT_AT': JSON.stringify(new Date().toISOString()),
  },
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
}));
