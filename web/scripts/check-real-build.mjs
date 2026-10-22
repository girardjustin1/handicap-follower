// The real site must never ship the clickable prototype's tools (owner, 2026-10-22: a visitor on a
// laptop got the "Jump to" screen directory instead of the app). Run on a build made with a Clerk
// key, like Vercel's:
//
//   VITE_CLERK_PUBLISHABLE_KEY=pk_test_ci pnpm exec vite build --outDir dist-real
//   node scripts/check-real-build.mjs dist-real
//
// Fails if any of the Prototype controls' text, or Vercel's git details, is in the built JavaScript. `pnpm build` runs it too,
// so Vercel (which builds with the key) refuses to deploy such a build. A demo build (no key) is
// skipped: the prototype is the point there.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN = [
  // the Prototype controls panel
  'Prototype controls', 'Live replay · Oct 8 show', 'Sign out · see the login flow', 'Reset votes, follows & comments',
  // Vercel's git details (commit message, author, repo): stripped in vite.config.ts
  'VITE_VERCEL_', 'girardjustin1', 'github.io/handicap-follower',
];

if (!process.env.VITE_CLERK_PUBLISHABLE_KEY) {
  console.log('skipped: demo build (no VITE_CLERK_PUBLISHABLE_KEY), the prototype belongs there');
  process.exit(0);
}
const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/check-real-build.mjs <build dir>');
  process.exit(2);
}
const files = (function walk(d) {
  return readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') || p.endsWith('.html') ? [p] : [];
  });
})(dir);
if (!files.length) {
  console.error(`no .js or .html files under ${dir}`);
  process.exit(2);
}
const hits = files.flatMap((f) => {
  const text = readFileSync(f, 'utf8');
  return FORBIDDEN.filter((s) => text.includes(s)).map((s) => {
    const i = text.indexOf(s);
    return `${f}: "${s}"\n    …${text.slice(Math.max(0, i - 300), i + 80)}…`;
  });
});
if (hits.length) {
  console.error('The real build contains prototype tools:\n  ' + hits.join('\n  '));
  process.exit(1);
}
console.log(`ok: ${files.length} files, no prototype tools`);
