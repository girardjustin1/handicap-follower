/**
 * Renders the Welcome screen art from the owner's traced SVG into the two WebP files
 * the app ships (src/assets/brand/welcome-art.webp and welcome-strokes.webp).
 *
 *   node scripts/render-welcome-art.mjs [path/to/roar-brush-rush-screen-art.svg]
 *
 * Default source: ../brand-final/roar-brush-rush-screen-art.svg (1520×2688, background
 * #090B12). The SVG has the old headline baked in at y ≈ 1600–2100, so we keep only:
 *   - rows 0–1580: the graphic (wordmark, pick card, NK avatar, TAIL/FADE, book chips)
 *   - rows 2080–2688: the bottom-corner brush strokes that sit behind the buttons
 * at 780px wide (2× a 390pt phone). Needs Playwright's Chromium and `cwebp` (brew install webp).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const here = import.meta.dirname;
const svg = path.resolve(process.argv[2] ?? path.join(here, '../../brand-final/roar-brush-rush-screen-art.svg'));
const out = path.join(here, '../src/assets/brand');
const WIDTH = 1520;
const SCALE = 780 / WIDTH;
const CROPS = [
  { name: 'welcome-art', y0: 0, y1: 1580 },
  { name: 'welcome-strokes', y0: 2080, y1: 2688 },
];

const tmp = mkdtempSync(path.join(tmpdir(), 'roar-art-'));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 2688 }, deviceScaleFactor: SCALE });
  await page.goto(`file://${svg}`);
  for (const c of CROPS) {
    const png = path.join(tmp, `${c.name}.png`);
    await page.screenshot({ path: png, clip: { x: 0, y: c.y0, width: WIDTH, height: c.y1 - c.y0 } });
    execFileSync('cwebp', ['-quiet', '-q', '82', '-m', '6', png, '-o', path.join(out, `${c.name}.webp`)]);
    console.log(`wrote src/assets/brand/${c.name}.webp`);
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
