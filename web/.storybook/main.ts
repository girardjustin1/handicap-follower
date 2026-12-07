import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  "stories": [
    "../src/**/*.mdx",
    "../src/**/*.stories.@(js|jsx|mjs|ts|tsx)"
  ],
  "addons": [
    "@storybook/addon-vitest",
    "@storybook/addon-a11y",
    "@storybook/addon-docs",
    "@storybook/addon-mcp",
    "@storybook/addon-themes"
  ],
  // favicon.svg (ROAR's own tab icon) and nothing else from public/: the app's service worker,
  // manifest and the local-only sports assets stay out of the Storybook build.
  "staticDirs": [{ "from": "../public/favicon.svg", "to": "/favicon.svg" }, { "from": "./og-design.jpg", "to": "/og-design.jpg" }],
  "framework": "@storybook/react-vite",
  // A design library, not an onboarding flow: no "what's new" toast and no
  // "become an expert" checklist in the sidebar.
  "core": { "disableTelemetry": true, "disableWhatsNewNotifications": true },
  "features": { "sidebarOnboardingChecklist": false },
  // The Storybook always shows the sports art (team logos, player headshots). vite.config.ts
  // swaps the pictures out of any build that has a Clerk key, which is right for the real site
  // and wrong here, so that swap is removed whatever this build's environment holds.
  viteFinal(config) {
    const alias = config.resolve?.alias;
    if (Array.isArray(alias)) config.resolve!.alias = alias.filter((a) => !(a.find instanceof RegExp && a.find.source.includes('artFiles')));
    return config;
  },
};
export default config;