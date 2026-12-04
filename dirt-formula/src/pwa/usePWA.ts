import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      isInstalledDisplay();
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

let swReadyGlobal = false;
const swListeners = new Set<() => void>();
let swInitialized = false;

function ensureSWRegistered() {
  if (swInitialized || typeof window === 'undefined') return;
  swInitialized = true;
  const notifyReady = () => {
    swReadyGlobal = true;
    swListeners.forEach((fn) => fn());
  };
  try {
    const updateSW = registerSW({
      immediate: true,
      onOfflineReady: notifyReady,
      onRegisteredSW(_url, reg) {
        if (reg?.active) notifyReady();
      },
    });
    void updateSW;
  } catch {
    // Dev/headless environment fallback
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(notifyReady).catch(() => {});
  }
}

if (typeof window !== 'undefined') {
  ensureSWRegistered();
}

export function useOfflineReadiness() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineReady, setOfflineReady] = useState(swReadyGlobal);

  useEffect(() => {
    ensureSWRegistered();
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onReady = () => setOfflineReady(true);

    swListeners.add(onReady);
    if (swReadyGlobal) setOfflineReady(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      swListeners.delete(onReady);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return { isOnline, offlineReady };
}

export function isTouchPrimaryDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const mobileAgent = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const touchIPad = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return mobileAgent || touchIPad || window.matchMedia('(pointer: coarse)').matches;
}

function checkIsMobilePortrait(): boolean {
  return isTouchPrimaryDevice() && window.matchMedia('(orientation: portrait)').matches;
}

export function useIsPortrait(): boolean {
  const [portrait, setPortrait] = useState(checkIsMobilePortrait);
  useEffect(() => {
    const orientation = window.matchMedia('(orientation: portrait)');
    const pointer = window.matchMedia('(pointer: coarse)');
    const check = () => setPortrait(checkIsMobilePortrait());
    orientation.addEventListener('change', check);
    pointer.addEventListener('change', check);
    check();
    return () => {
      orientation.removeEventListener('change', check);
      pointer.removeEventListener('change', check);
    };
  }, []);
  return portrait;
}

export function isInstalledDisplay(): boolean {
  return window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function canRequestFullscreen(): boolean {
  return Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
}

export type FullscreenStatus = 'landscape' | 'fullscreen' | 'unavailable';

export async function requestLandscapeFullscreen(): Promise<FullscreenStatus> {
  const standalone = isInstalledDisplay();
  if (!document.fullscreenElement && !standalone) {
    if (!canRequestFullscreen()) return 'unavailable';
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      return 'unavailable';
    }
  }
  const orientation = screen.orientation as ScreenOrientation & { lock?: (type: 'landscape') => Promise<void> };
  if (orientation?.lock) {
    try {
      await orientation.lock('landscape');
      return 'landscape';
    } catch {
      // Fullscreen and rotation permission are independent.
    }
  }
  return 'fullscreen';
}
