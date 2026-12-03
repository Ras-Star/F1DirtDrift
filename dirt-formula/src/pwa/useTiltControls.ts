import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractTiltDegreesFromValues,
  getScreenOrientationInfo,
  mapTiltDegreesToSteer,
} from '../sim/controls';
import { TiltSettings } from '../types/game';

interface UseTiltControlsResult {
  liveSteer: number;
  rawDeg: number;
  orientationLabel: string;
  isSupported: boolean;
  hasSensorSignal: boolean;
  requestPermission: () => Promise<'granted' | 'denied' | 'unsupported'>;
  calibrateNeutral: () => number;
  resetSmoothedTilt: () => void;
}

export function useTiltControls(
  active: boolean,
  tilt: TiltSettings,
  onSteerSample?: (steer: number, rawDeg?: number) => void
): UseTiltControlsResult {
  const [liveSteer, setLiveSteer] = useState(0);
  const [rawDeg, setRawDeg] = useState(0);
  const [hasSensorSignal, setHasSensorSignal] = useState(false);
  const [orientationLabel, setOrientationLabel] = useState(() => getScreenOrientationInfo().type);
  const lastRawRef = useRef(0);
  const smoothedRef = useRef(0);
  const tiltRef = useRef(tilt);
  tiltRef.current = tilt;

  const isSupported =
    typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined';

  const resetSmoothedTilt = useCallback(() => {
    smoothedRef.current = 0;
    setLiveSteer(0);
    onSteerSample?.(0, lastRawRef.current);
  }, [onSteerSample]);

  const requestPermission = useCallback(async (): Promise<'granted' | 'denied' | 'unsupported'> => {
    if (!isSupported) return 'unsupported';
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient.requestPermission === 'function') {
      try {
        const res = await DevOrient.requestPermission();
        return res === 'granted' ? 'granted' : 'denied';
      } catch {
        return 'denied';
      }
    }
    return 'granted';
  }, [isSupported]);

  const calibrateNeutral = useCallback((): number => {
    smoothedRef.current = 0;
    setLiveSteer(0);
    onSteerSample?.(0, lastRawRef.current);
    return Number(lastRawRef.current.toFixed(1));
  }, [onSteerSample]);

  useEffect(() => {
    if (!active || !isSupported || tilt.permissionState === 'denied') {
      smoothedRef.current = 0;
      setLiveSteer(0);
      onSteerSample?.(0, lastRawRef.current);
      return;
    }

    const handleOrientation = (e: DeviceOrientationEvent) => {
      const beta = typeof e.beta === 'number' ? e.beta : null;
      const gamma = typeof e.gamma === 'number' ? e.gamma : null;
      const orient = getScreenOrientationInfo();
      const deg = extractTiltDegreesFromValues(beta, gamma, orient);
      if (deg === null) return;
      setHasSensorSignal(true);
      setOrientationLabel(orient.type);
      lastRawRef.current = deg;
      setRawDeg(deg);

      const nextSmoothed = mapTiltDegreesToSteer(deg, tiltRef.current, smoothedRef.current);
      smoothedRef.current = nextSmoothed;
      setLiveSteer(nextSmoothed);
      onSteerSample?.(nextSmoothed, deg);
    };

    const handleOrientOrFocusReset = () => {
      setOrientationLabel(getScreenOrientationInfo().type);
      smoothedRef.current = 0;
      setLiveSteer(0);
      onSteerSample?.(0, lastRawRef.current);
    };

    const handleVisibility = () => {
      if (document.hidden) handleOrientOrFocusReset();
    };

    window.addEventListener('deviceorientation', handleOrientation);
    window.addEventListener('orientationchange', handleOrientOrFocusReset);
    window.screen?.orientation?.addEventListener?.('change', handleOrientOrFocusReset);
    window.addEventListener('blur', handleOrientOrFocusReset);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      window.removeEventListener('orientationchange', handleOrientOrFocusReset);
      window.screen?.orientation?.removeEventListener?.('change', handleOrientOrFocusReset);
      window.removeEventListener('blur', handleOrientOrFocusReset);
      document.removeEventListener('visibilitychange', handleVisibility);
      smoothedRef.current = 0;
      onSteerSample?.(0, lastRawRef.current);
    };
  }, [active, isSupported, tilt.permissionState, onSteerSample]);

  return {
    liveSteer,
    rawDeg,
    orientationLabel,
    isSupported,
    hasSensorSignal,
    requestPermission,
    calibrateNeutral,
    resetSmoothedTilt,
  };
}
