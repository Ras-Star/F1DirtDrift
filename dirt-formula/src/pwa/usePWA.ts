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
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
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

function checkIsMobilePortrait(): boolean {
  if (typeof window === 'undefined') return false;
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  return window.innerHeight > window.innerWidth && (isTouch || window.innerWidth < 900);
}

export function useIsPortrait(): boolean {
  const [portrait, setPortrait] = useState<boolean>(checkIsMobilePortrait);

  useEffect(() => {
    const check = () => {
      setPortrait(checkIsMobilePortrait());
    };
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  return portrait;
}

export async function requestLandscapeFullscreen(): Promise<void> {
  try {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (!isTouch) return;
    const docEl = document.documentElement;
    if (docEl.requestFullscreen && !document.fullscreenElement) {
      await docEl.requestFullscreen().catch(() => {});
    }
    const orient = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
    if (orient?.lock) {
      await orient.lock('landscape').catch(() => {});
    }
  } catch {
    // Gracefully fallback to RotateDeviceGuard if refused
  }
}
