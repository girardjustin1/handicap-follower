// Captures app screens from the running Storybook for the front pages' device mockups.
//
//   node scripts/capture-hub-screens.mjs [port] [outDir] [name ...]   (names: capture only those)
//
// Each screen is a real story. The story's phone frame is stripped and the screen is
// captured bare at iPhone 18 Pro size (402 × 874 pt, @3x = 1206 × 2622 px), with the
// story's stand-in status row redrawn as an iOS status bar. The mockup adds the device.
// The mockups themselves are rendered with ls.graphics (iPhone 18 Pro scenes) from
// these captures; the finished pictures live in src/docs/hub/devices/.
//
// To add a screen: add a [story id, file name] pair to SCREENS, run this with
// Storybook up, then render the mockup again.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const [port = '6007', out = 'src/docs/hub/screens', ...only] = process.argv.slice(2);

export const SCREENS = [
  ['screens-feed-feed--feed-following', 'feed'],
  ['screens-feed-feed--feed-live', 'feed-live'],
  ['screens-feed-bet-idea--idea-not-voted', 'pick'],
  ['screens-feed-bet-idea--idea-live', 'pick-live'],
  ['screens-feed-bet-idea--idea-tailed', 'pick-tailed'],
  // The ideal case: a real pick and real prices with illustrative votes and takes.
  ['screens-feed-bet-idea--idea-real-ideal', 'pick-ideal'],
  ['screens-feed-bet-idea--idea-real-ideal-tailed', 'pick-ideal-tailed'],
  ['screens-feed-bet-idea--idea-real-ideal', 'pick-ideal-line', 'THE LINE'],
  ['screens-cappers-cappers--cappers-streaks', 'cappers'],
    ['screens-cappers-profile--profile-record-league-picked', 'record'],
  ['screens-cappers-profile--profile-top', 'profile'],
  // Real data, for collateral: a real graded pick and a real record read from the database.
  ['screens-feed-bet-idea--idea-real-graded', 'pick-real'],
  ['screens-cappers-profile--profile-record-real', 'record-real'],
  ['screens-cappers-profile--profile-kostos-real', 'profile-kostos-real'],
  ['screens-feed-bet-idea--idea-real-spread', 'tailfade-real'],
  // A third item scrolls the screen until that heading sits under the top bar.
  ['screens-feed-bet-idea--idea-real-spread', 'line-real', 'THE LINE'],
  ['screens-feed-bet-idea--idea-real-teaser', 'teaser-real'],
  // Edge cases, for the poster series.
  ['screens-feed-bet-idea--idea-parlay-missed-by-one', 'edge-parlay'],
  ['screens-top-bar-inbox--inbox', 'edge-line-moved'],
  ['screens-feed-bet-idea--idea-guest', 'edge-guest'],
  ['screens-feed-feed--feed-parlay', 'parlay'],
  ['screens-board-board--board-live', 'board'],
  ['screens-board-game--game-live', 'game-live'],
  ['screens-account-review-queue--idea', 'review'],
  ['screens-login-sign-up-splash--splash', 'splash'],
];

const W = 402;
const H = 874;

// Strip Storybook's PhoneFrame: the screen box becomes a bare W × H rectangle, and the
// stand-in status row ("9:41 ▪▪▪ ◒ ▭") is redrawn as an iOS status bar in the row's own colour.
const strip = ([w, h]) => {
  const outer = document.querySelector('#storybook-root > *');
  const box = outer?.firstElementChild;
  if (!box || box.getBoundingClientRect().width < 300) return false;
  Object.assign(outer.style, { padding: '0', background: 'transparent', minHeight: '0' });
  Object.assign(box.style, { width: `${w}px`, height: `${h}px`, borderRadius: '0', boxShadow: 'none' });
  const time = [...box.querySelectorAll('p, span')].find((el) => el.textContent.trim() === '9:41');
  const bar = time?.parentElement;
  if (bar) {
    const c = getComputedStyle(time).color;
    Object.assign(bar.style, { height: '62px', padding: '21px 34px 0 52px', boxSizing: 'border-box', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', color: c, flexShrink: '0' });
    bar.innerHTML = `
      <span style="font: 600 17px/22px -apple-system, 'SF Pro Text', system-ui, sans-serif; letter-spacing: -0.2px">9:41</span>
      <span style="display: flex; align-items: center; gap: 6px; height: 22px">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="0.8"/><rect x="5" y="5.5" width="3" height="6.5" rx="0.8"/><rect x="10" y="3" width="3" height="9" rx="0.8"/><rect x="15" y="0" width="3" height="12" rx="0.8"/></svg>
        <svg width="17" height="12" viewBox="0 0 17 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M1.2 4.3a10.3 10.3 0 0 1 14.6 0"/><path d="M3.9 7a6.5 6.5 0 0 1 9.2 0"/><circle cx="8.5" cy="10" r="1.2" fill="currentColor" stroke="none"/></svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none"><rect x="0.6" y="0.6" width="22.8" height="11.8" rx="3.6" stroke="currentColor" stroke-opacity="0.4" stroke-width="1.1"/><rect x="2.2" y="2.2" width="19.6" height="8.6" rx="2.2" fill="currentColor"/><path d="M25 4.4v4.2c.9-.3 1.5-1.1 1.5-2.1s-.6-1.800-1.500-2.100z" fill="currentColor" fill-opacity="0.45"/></svg>
      </span>`;
  }
  return true;
};

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 620, height: 1040 }, deviceScaleFactor: 3 });
let failed = 0;
for (const [id, name, scrollTo] of SCREENS.filter(([, n]) => only.length === 0 || only.includes(n))) {
  try {
    await page.goto(`http://localhost:${port}/iframe.html?id=${id}&viewMode=story`, { waitUntil: 'networkidle', timeout: 45000 });
    await page.waitForTimeout(1200);
    if (!(await page.evaluate(strip, [W, H]))) throw new Error('no phone frame in this story');
    if (scrollTo) {
      const found = await page.evaluate((text) => {
        const el = [...document.querySelectorAll('#storybook-root *')].find((e) => e.children.length === 0 && e.textContent.trim().toLowerCase() === text.toLowerCase());
        let sc = el?.parentElement;
        while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
        if (!el || !sc) return false;
        sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 24;
        return true;
      }, scrollTo);
      if (!found) throw new Error(`nothing to scroll to: ${scrollTo}`);
    }
    await page.waitForTimeout(400);
    await page.locator('#storybook-root > * > *').first().screenshot({ path: `${out}/${name}.png` });
    console.log('ok  ', name, '←', id);
  } catch (e) {
    failed += 1;
    console.log('FAIL', name, '←', id, '·', e.message.split('\n')[0]);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
