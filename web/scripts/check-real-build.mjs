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
//
// It also fails if the build holds any of the sports art (src/assets/sports: team logos and
// player headshots, the leagues' and ESPN's property, for the Storybook and the prototype only).
// Every built file is compared with every picture by content, and the JavaScript is searched for
// a picture inlined as text, so a renamed or inlined copy is caught too.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const FORBIDDEN = [
  // the Prototype controls panel
  'Prototype controls', 'Live replay · Oct 8 show', 'Sign out · see the login flow', 'Reset votes, follows & comments',
  // the sports art's list of files (src/assets/sports/manifest.json)
  'build-sports-art',
  // Vercel's git details (commit message, author, repo): stripped in vite.config.ts
  'VITE_VERCEL_', 'girardjustin1', 'github.io/handicap-follower', 'github.io/roar',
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

// ---- sports art ---------------------------------------------------------------------
const every = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? every(p) : [p]; });
const sha = (buf) => createHash('sha1').update(buf).digest('hex');
const artDir = join(dirname(fileURLToPath(import.meta.url)), '../src/assets/sports');
const art = existsSync(artDir) ? every(artDir).filter((p) => p.endsWith('.webp')).map((p) => { const buf = readFileSync(p); return { name: relative(artDir, p), sha: sha(buf), b64: buf.toString('base64') }; }) : [];
const bySha = new Map(art.map((a) => [a.sha, a.name]));
const built = every(dir);
const texts = files.map((f) => [f, readFileSync(f, 'utf8')]);
const artHits = [
  ...built.filter((p) => bySha.has(sha(readFileSync(p)))).map((p) => `${p} is ${bySha.get(sha(readFileSync(p)))}`),
  ...art.flatMap((a) => texts.filter(([, text]) => text.includes(a.b64)).map(([f]) => `${f} has ${a.name} inlined`)),
  ...['sports', 'sports-library'].filter((d) => existsSync(join(dir, d))).map((d) => `${join(dir, d)}: the sports library folder`),
];
if (artHits.length) {
  console.error(`The real build contains sports art (${artHits.length}):\n  ` + artHits.slice(0, 12).join('\n  ') + (artHits.length > 12 ? `\n  … and ${artHits.length - 12} more` : ''));
  process.exit(1);
}
console.log(`ok: ${files.length} files, no prototype tools; ${built.length} built files, none of the ${art.length} sports pictures`);
