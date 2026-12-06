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
  "staticDirs": [{ "from": "../public/favicon.svg", "to": "/favicon.svg" }],
  "framework": "@storybook/react-vite",
  // A design library, not an onboarding flow: no "what's new" toast and no
  // "become an expert" checklist in the sidebar.
  "core": { "disableTelemetry": true, "disableWhatsNewNotifications": true },
  "features": { "sidebarOnboardingChecklist": false }
};
export default config;