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

  it('the image function bundles the Inter weights it registers', () => {
    const fn = readFileSync(path.join(web, 'api/og/idea.ts'), 'utf8');
    for (const w of [...fn.matchAll(/inter-latin-(\d+)-normal\.woff/g)].map((m) => m[0])) expect(readdirSync(path.join(web, 'api/_fonts'))).toContain(w);
  });
});
