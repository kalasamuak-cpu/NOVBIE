import { useCallback, useEffect, useState } from 'react';

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
export const APP_BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev';

const RELOAD_GUARD_KEY = 'novbie_sw_reloaded_for';

export function useAppVersionUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let hadController = Boolean(navigator.serviceWorker.controller);

    const onControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      setUpdateAvailable(true);
      try {
        const lastReloaded = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
        if (lastReloaded !== APP_BUILD_ID) {
          window.sessionStorage.setItem(RELOAD_GUARD_KEY, APP_BUILD_ID);
          window.location.reload();
        }
      } catch {
        // Ignore sessionStorage restrictions; user can apply update manually
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    // Lightly check for updated service worker on visibility return (no polling loop)
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update().catch(() => {}))
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg) return;
        if (reg.waiting) setUpdateAvailable(true);
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              setUpdateAvailable(true);
            }
          });
        });
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const checkForUpdates = useCallback(async () => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      setStatusMessage('Service Worker updates are not supported in this browser.');
      return;
    }
    setChecking(true);
    setStatusMessage('');
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        setStatusMessage('Running latest web bundle (no active Service Worker yet).');
        return;
      }
      await reg.update();
      if (reg.waiting) {
        setUpdateAvailable(true);
        setStatusMessage('A new version is ready. Tap Refresh app cache to apply.');
      } else {
        setStatusMessage(`You are on NOVBIE v${APP_VERSION} (${APP_BUILD_ID}).`);
      }
    } catch {
      setStatusMessage('Could not check for updates right now. Check your connection.');
    } finally {
      setChecking(false);
    }
  }, []);

  // Clears stale HTTP/Workbox caches ONLY — NEVER deletes IndexedDB (Firestore/Auth persistence) or localStorage
  const refreshAppCache = useCallback(async () => {
    setChecking(true);
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
      try {
        window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
      } catch {
        // ignore
      }
      window.location.reload();
    } catch {
      setStatusMessage('Unable to refresh cache automatically. Try reloading manually.');
      setChecking(false);
    }
  }, []);

  return {
    appVersion: APP_VERSION,
    buildId: APP_BUILD_ID,
    updateAvailable,
    checking,
    statusMessage,
    checkForUpdates,
    refreshAppCache,
  };
}
