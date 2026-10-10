/* ROAR service worker: Web Push only.
 *
 * Registered by src/live/push.ts — only in production builds, and only after someone taps
 * "Turn on notifications". It does exactly two things:
 *   push               show the alert the engine sent (engine/src/push.ts): title, body, the
 *                      ROAR icon, and a tag so a newer alert about the same thing replaces it.
 *   notificationclick  bring ROAR to the front (or open it) on the alert's deep link
 *                      (#/idea/<id>, #/thread/<take|moment>/<id>, #/capper/<slug>, #/bets, #/inbox).
 *
 * No fetch handler and no caches, on purpose: every request goes straight to the network,
 * so a deploy shows up on the next load. Paths are relative to this file, so it works at
 * / (www.roarbet.app) and under a base path (/handicap-follower/ on GitHub Pages).
 */
const SCOPE = self.registration.scope; // ends with "/"
const ICON = new URL('icons/icon-192.png', SCOPE).href;
const BADGE = new URL('icons/favicon-32.png', SCOPE).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** A deep link we're willing to open: only our own hash routes. */
function safeHash(h) {
  return typeof h === 'string' && /^#\/[A-Za-z0-9/_\-.]*$/.test(h) ? h : '#/inbox';
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'ROAR', body: event.data ? event.data.text() : '' };
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'ROAR';
  const options = {
    body: typeof data.body === 'string' ? data.body : '',
    icon: ICON,
    badge: BADGE,
    tag: typeof data.tag === 'string' && data.tag ? data.tag : undefined,
    // A replaced alert (same tag) still buzzes: it's news.
    renotify: !!data.tag,
    timestamp: typeof data.at === 'string' ? Date.parse(data.at) || Date.now() : Date.now(),
    data: { hash: safeHash(data.hash), id: data.id ?? null, kind: data.kind ?? null },
  };
  // Tests watch for this line (Playwright reads the service worker's console).
  console.log('[roar-sw] push', JSON.stringify({ title, body: options.body, tag: options.tag ?? null, hash: options.data.hash }));
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const hash = safeHash(event.notification.data && event.notification.data.hash);
  const url = new URL(hash, SCOPE).href;
  console.log('[roar-sw] open', hash);
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const mine = wins.find((c) => c.url.startsWith(SCOPE));
      if (mine) {
        // The app routes by hash: tell it where to go (src/live/push.ts listens), then focus.
        mine.postMessage({ type: 'roar:open', hash });
        try {
          await mine.focus();
        } catch {
          /* focus can be refused; the message still moved the page */
        }
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
