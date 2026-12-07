import { addons } from 'storybook/manager-api';
import { roarManagerTheme } from './roar-chrome';

// The ROAR wordmark replaces the Storybook logo; the small label beside it
// (set in manager-head.html) says what this site is.
const PRODUCT_TITLE = 'ROAR Design System';

addons.setConfig({
  theme: roarManagerTheme(PRODUCT_TITLE),
  // A first-time visitor sees the story first: Start here, Case study, Architecture and
  // Foundations open. The reference sections are all kept, and start closed.
  sidebar: { collapsedRoots: ['components', 'flows', 'screens', 'explorations', 'prototype', 'reference'] },
});

// Links shared before the sections were renamed still land on the right page.
const MOVED: [RegExp, string][] = [
  [/^overview-welcome--/, 'start-here-overview--'],
  [/^overview-screen-tracker--/, 'reference-screen-tracker--'],
  [/^overview-flow-map--/, 'reference-flow-map--'],
  [/^concepts-/, 'explorations-'],
  [/^app-chrome--/, 'components-app-chrome--'],
];
const url = new URL(window.location.href);
const path = url.searchParams.get('path');
const m = path?.match(/^\/(docs|story)\/(.+)$/);
if (m) {
  const rule = MOVED.find(([from]) => from.test(m[2]));
  if (rule) {
    url.searchParams.set('path', `/${m[1]}/${m[2].replace(rule[0], rule[1])}`);
    window.location.replace(url.toString());
  }
}

// Storybook titles the tab "<page> ⋅ Storybook". Put the product's name where "Storybook" is,
// and keep it there as you move between stories.
const applyTitle = () => {
  if (document.title.includes(PRODUCT_TITLE)) return;
  const page = document.title.replace(/\s*⋅?\s*Storybook\s*$/, '');
  document.title = page ? `${page} ⋅ ${PRODUCT_TITLE}` : PRODUCT_TITLE;
};
applyTitle();
const titleEl = document.querySelector('title');
if (titleEl) new MutationObserver(applyTitle).observe(titleEl, { childList: true });
