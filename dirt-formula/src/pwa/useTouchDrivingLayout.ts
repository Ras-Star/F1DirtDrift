import { useEffect, useState, useSyncExternalStore } from 'react';

const COARSE_POINTER = '(pointer: coarse)';
const NO_POINTER = '(pointer: none)';

function subscribe(onChange: () => void) {
  const queries = [window.matchMedia(COARSE_POINTER), window.matchMedia(NO_POINTER)];
  queries.forEach(query => query.addEventListener('change', onChange));
  return () => queries.forEach(query => query.removeEventListener('change', onChange));
}

function prefersTouchDriving() {
  return window.matchMedia(COARSE_POINTER).matches ||
    (navigator.maxTouchPoints > 0 && window.matchMedia(NO_POINTER).matches);
}

export function useTouchDrivingLayout(): boolean {
  const primaryTouch = useSyncExternalStore(subscribe, prefersTouchDriving, () => false);
  const [usingTouch, setUsingTouch] = useState(false);

  useEffect(() => {
    // Hybrid PCs keep the keyboard layout until a real touch is used during play.
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch') setUsingTouch(true);
      else if (event.pointerType === 'mouse') setUsingTouch(false);
    };
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  return primaryTouch || usingTouch;
}
