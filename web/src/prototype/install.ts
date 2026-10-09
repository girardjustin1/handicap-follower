/**
 * Add to Home Screen: which phone we're on, whether ROAR is already running from the
 * Home Screen, and Chrome's one-tap install prompt when it offers one. The steps
 * themselves are InstallSheet (Welcome.tsx), opened from Account.
 */
import { useEffect, useState } from 'react';

/** Chrome / Android's install prompt event (not in the DOM typings). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'ios' | 'android' | 'other';

export function installPlatform(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent): InstallPlatform {
  // iPadOS reports itself as a Mac; it has touch, a Mac doesn't.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/** Opened from the Home Screen (or as an installed app)? */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * Whether ROAR could be added to the Home Screen from here, and Chrome's one-tap
 * install when it offers one. `standalone`: already opened as the app.
 */
export function useInstall() {
  const [standalone] = useState(isStandalone);
  const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault(); // keep Chrome's mini-infobar away; the Account row offers it instead
      setDeferred(e as InstallPromptEvent);
    };
    const done = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', on);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('beforeinstallprompt', on);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  const prompt = deferred
    ? async () => {
        await deferred.prompt();
        await deferred.userChoice.catch(() => undefined);
        setDeferred(null);
      }
    : null;
  return { standalone, platform: installPlatform(), prompt };
}

