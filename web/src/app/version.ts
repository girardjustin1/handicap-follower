/**
 * Which ROAR is this? Version from web/package.json (minor = a feature deploy, patch = fixes),
 * plus the commit and build time stamped by vite.config.ts. Shown at the bottom of Account.
 */
export interface AppVersion {
  version: string;
  commit: string;
  builtAt: string;
}

export const APP_VERSION: AppVersion = {
  version: import.meta.env.VITE_APP_VERSION ?? '0.0.0',
  commit: import.meta.env.VITE_APP_COMMIT ?? 'dev',
  builtAt: import.meta.env.VITE_APP_BUILT_AT ?? new Date(0).toISOString(),
};

/** "ROAR v0.6.0 · build a1b2c3d · Oct 10, 2:15 PM ET" (built time, Eastern). */
export const versionLine = (v: AppVersion) => {
  const t = new Date(v.builtAt);
  const day = t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  const time = t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  return `ROAR v${v.version} · build ${v.commit} · ${day}, ${time} ET`;
};
