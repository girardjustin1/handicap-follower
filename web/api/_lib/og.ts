/**
 * What both preview-image functions (/api/og/idea, /api/og/capper) need: Inter and the
 * handicapper photos. `here` is the calling function's own directory (api/og) — Vercel runs
 * these on Node and compiles them to CommonJS (no import.meta.url there), so each caller
 * works it out itself and passes it in.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { OG_FONT } from '../../src/share/OgCard.js';

// Inter, static weights (latin subset, OFL — see ../_fonts/LICENSE-Inter.txt). vercel.json's
// `includeFiles` ships them (and the capper photos) with each function; read once per instance.
export function ogAssets(here: string) {
  const font = async (file: string) => {
    const b = await readFile(path.join(here, '../_fonts', file));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
  let fontsOnce: Promise<{ name: string; data: ArrayBuffer; weight: 500 | 600 | 700 | 800; style: 'normal' }[]> | null = null;
  const fonts = () => (fontsOnce ??= Promise.all(([500, 600, 700, 800] as const).map(async (weight) => ({ name: OG_FONT, data: await font(`inter-latin-${weight}-normal.woff`), weight, style: 'normal' as const }))));

  /**
   * The handicapper's photo, public/og/cappers/<slug>.jpg (also served at that stable URL), as a
   * data URI. Read from disk first — vercel.json ships the folder with the function, and a
   * protected preview would answer a fetch to itself with its login page. A photo added after
   * this deploy is fetched by URL (with Vercel's automation-bypass header, when there is one).
   * No photo → initials on the handicapper's colour.
   */
  async function photo(origin: string, slug: string): Promise<string | undefined> {
    if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
    try {
      return `data:image/jpeg;base64,${(await readFile(path.join(here, '../../public/og/cappers', `${slug}.jpg`))).toString('base64')}`;
    } catch {
      // Not in this deploy's files: try the site.
    }
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    try {
      const res = await fetch(`${origin}/og/cappers/${slug}.jpg`, {
        headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {},
        signal: AbortSignal.timeout(3000),
      });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/')) {
        console.warn(`og photo ${slug}: ${res.status} ${type}`);
        return undefined;
      }
      return `data:${type.split(';')[0]};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
    } catch (e) {
      console.warn(`og photo ${slug}: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    }
  }

  return { fonts, photo };
}
