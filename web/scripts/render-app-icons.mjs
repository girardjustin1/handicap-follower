/**
 * Home Screen / install icons from the owner's app icon (1024×1024, opaque: brand blue
 * #2F4BFF full-bleed with the white brush "R"). Default source:
 * ../brand-final/roar-app-icon.png (the brand folder isn't committed: it lives in the main
 * checkout, so from a worktree pass its path).
 *
 *   node scripts/render-app-icons.mjs [path/to/roar-app-icon.png]
 *
 * Writes public/icons/:
 *   roar-app-icon-1024.png        the source, as-is
 *   icon-192.png, icon-512.png    manifest "any"
 *   icon-maskable-512.png         manifest "maskable": the icon scaled to 84% on brand blue, so the
 *                                 R stays inside the central 80% safe circle (at full size it reaches
 *                                 ~43% from the centre; launchers may crop to a 40% radius)
 *   apple-touch-icon.png (180), apple-touch-icon-152.png, apple-touch-icon-167.png
 *                                 opaque, square corners (iOS rounds them)
 *   favicon-32.png, favicon-16.png  PNG fallbacks next to the SVG favicon
 *
 * Sizes come from macOS `sips -Z` (keeps it opaque); the maskable padding is drawn in
 * Playwright's Chromium so the padding is exactly the icon's own blue.
 */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';

const here = import.meta.dirname;
const src = path.resolve(process.argv[2] ?? path.join(here, '../../brand-final/roar-app-icon.png'));
const out = path.join(here, '../public/icons');
const SIZES = { 'icon-512.png': 512, 'icon-192.png': 192, 'apple-touch-icon.png': 180, 'apple-touch-icon-167.png': 167, 'apple-touch-icon-152.png': 152, 'favicon-32.png': 32, 'favicon-16.png': 16 };

copyFileSync(src, path.join(out, 'roar-app-icon-1024.png'));
for (const [file, size] of Object.entries(SIZES)) {
  execFileSync('sips', ['-s', 'format', 'png', '-Z', String(size), src, '--out', path.join(out, file)], { stdio: 'ignore' });
  console.log(`wrote public/icons/${file} (${size}×${size})`);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const png = await page.evaluate(async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d', { alpha: false });
    x.fillStyle = '#2F4BFF';
    x.fillRect(0, 0, 512, 512);
    const w = 512 * 0.84;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, (512 - w) / 2, (512 - w) / 2, w, w);
    return c.toDataURL('image/png').split(',')[1];
  }, `data:image/png;base64,${readFileSync(src).toString('base64')}`);
  writeFileSync(path.join(out, 'icon-maskable-512.png'), Buffer.from(png, 'base64'));
  console.log('wrote public/icons/icon-maskable-512.png (512×512, padded)');
} finally {
  await browser.close();
}
