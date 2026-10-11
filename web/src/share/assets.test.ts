/**
 * The share image fetches each handicapper's photo from /og/cappers/<slug>.jpg (a stable URL;
 * the app's own copies in src/assets are hashed at build time). Keep the two in step.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const web = path.resolve(import.meta.dirname, '../..');
const avatars = readdirSync(path.join(web, 'src/assets/cappers')).filter((f) => f.endsWith('.jpg') && !f.includes('-banner'));

describe('share-card photos', () => {
  it.each(avatars)('public/og/cappers/%s is the same photo as src/assets/cappers', (f) => {
    expect(readFileSync(path.join(web, 'public/og/cappers', f)).equals(readFileSync(path.join(web, 'src/assets/cappers', f)))).toBe(true);
  });

  it('no stale photos in public/og/cappers', () => {
    expect(readdirSync(path.join(web, 'public/og/cappers')).sort()).toEqual([...avatars].sort());
  });

  it('the image function ships the Inter weights it registers', () => {
    const fn = readFileSync(path.join(web, 'api/_lib/og.ts'), 'utf8');
    const weights = fn.match(/\[([\d, ]+)\] as const\)\.map/)![1].split(',').map((w) => w.trim());
    expect(weights).toEqual(['500', '600', '700', '800']);
    for (const w of weights) expect(readdirSync(path.join(web, 'api/_fonts'))).toContain(`inter-latin-${w}-normal.woff`);
    const vercel = JSON.parse(readFileSync(path.join(web, 'vercel.json'), 'utf8'));
    for (const f of ['api/og/idea.ts', 'api/og/capper.ts']) expect(vercel.functions[f].includeFiles).toBe('{api/_fonts/**,public/og/cappers/**}');
  });
});

/**
 * Vercel runs api/ as plain Node ESM (each file compiled, not bundled), where a relative
 * import needs its extension. Walk every file the functions load and check.
 */
describe('the functions’ import graph', () => {
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/^(?:import|export) (?!type\b)[^;]*?from '(\.[^']+)'/gm)) {
      const spec = m[1];
      expect(spec, `${path.relative(web, file)} imports '${spec}' without .js`).toMatch(/\.js$/);
      walk(path.resolve(path.dirname(file), spec.replace(/\.js$/, '.ts')));
    }
  };
  it('every relative runtime import ends in .js', () => {
    for (const f of ['api/og/idea.ts', 'api/share/idea.ts']) walk(path.join(web, f));
    expect(seen.size).toBeGreaterThan(8);
  });
});
