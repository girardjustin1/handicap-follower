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
