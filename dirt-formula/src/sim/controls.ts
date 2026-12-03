import { TiltSettings } from '../types/game';
import { ControlInput } from './physics';

export type ActiveInputSource = 'keyboard' | 'touch' | 'tilt' | 'gamepad' | 'none';

export interface CombinedInputDiagnostics {
  input: ControlInput;
  activeSource: ActiveInputSource;
  rawSteer: number;
}

/**
 * Combines keyboard, touch, gamepad, and tilt inputs cleanly WITHOUT stacking steering sources.
 * Priority: Keyboard > Active Touch > Gamepad > Active Tilt.
 */
export function combinePlayerInputs(params: {
  touchInput: ControlInput;
  tiltSteer: number;
  tiltEnabledInRace: boolean;
  gamepadInput: ControlInput;
  keysHeld: Set<string>;
  touchSensitivity: number;
}): CombinedInputDiagnostics {
  const { touchInput, tiltSteer, tiltEnabledInRace, gamepadInput, keysHeld, touchSensitivity } = params;

  const kbdLeft = keysHeld.has('KeyA') || keysHeld.has('ArrowLeft') ? 1 : 0;
  const kbdRight = keysHeld.has('KeyD') || keysHeld.has('ArrowRight') ? 1 : 0;
  const kbdSteer = kbdLeft - kbdRight; // +1 left, -1 right

  const kbdThrottle = keysHeld.has('KeyW') || keysHeld.has('ArrowUp') ? 1 : 0;
  const kbdBrake = keysHeld.has('KeyS') || keysHeld.has('ArrowDown') ? 1 : 0;
  const kbdHandbrake = keysHeld.has('Space');

  let activeSource: ActiveInputSource = 'none';
  let rawSteer = 0;
  let steer = 0;

  if (kbdLeft || kbdRight) {
    activeSource = 'keyboard';
    rawSteer = kbdSteer;
    steer = kbdSteer;
  } else if (Math.abs(touchInput.steer) > 0.005) {
    activeSource = 'touch';
    rawSteer = touchInput.steer;
    steer = Math.max(-1, Math.min(1, touchInput.steer * touchSensitivity));
  } else if (Math.abs(gamepadInput.steer) > 0.005) {
    activeSource = 'gamepad';
    rawSteer = gamepadInput.steer;
    steer = Math.max(-1, Math.min(1, gamepadInput.steer));
  } else if (tiltEnabledInRace && Math.abs(tiltSteer) > 0.005) {
    activeSource = 'tilt';
    rawSteer = tiltSteer;
    steer = Math.max(-1, Math.min(1, tiltSteer));
  }

  const throttle = Math.max(touchInput.throttle, gamepadInput.throttle, kbdThrottle);
  const brake = Math.max(touchInput.brake, gamepadInput.brake, kbdBrake);
  const handbrake = touchInput.handbrake || gamepadInput.handbrake || kbdHandbrake;

  return {
    input: {
      throttle: Math.max(0, Math.min(1, throttle)),
      brake: Math.max(0, Math.min(1, brake)),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake,
    },
    activeSource,
    rawSteer,
  };
}

/** Rescale the usable stick range so leaving the dead zone never snaps to 12% steering. */
export function mapGamepadSteer(axis: number, deadZone = 0.12): number {
  if (!Number.isFinite(axis)) return 0;
  const magnitude = Math.min(1, Math.abs(axis));
  const threshold = Math.max(0, Math.min(0.95, deadZone));
  if (magnitude <= threshold) return 0;
  const normalized = (magnitude - threshold) / (1 - threshold);
  return -Math.sign(axis) * Math.pow(normalized, 1.35);
}

/**
 * Maps touch wheel pointer offset (dx, dy from wheel center) to normalized steering [-1..+1].
 * Guaranteed monotonic across center and bottom: dragging left (+steer) always steers left,
 * dragging right (-steer) always steers right, with zero atan2 +/-PI discontinuities.
 */
export function mapTouchWheelOffsetToSteer(dx: number, dy: number, radiusPx: number): number {
  const safeRadius = Math.max(24, radiusPx);
  if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return 0;
  const forwardReach = Math.max(safeRadius * 0.34, -dy);
  const angle = Math.atan2(dx, forwardReach);
  const maxAngle = 1.24; // ~71 deg gives smooth full lock
  const norm = Math.max(-1, Math.min(1, angle / maxAngle));
  // dx < 0 (dragged left) -> angle < 0 -> +steer (left turn in Three.js yaw)
  return Math.abs(norm) < 0.02 ? 0 : -norm;
}

export interface ScreenOrientationInfo {
  angle: number;
  type: 'landscape-primary' | 'landscape-secondary' | 'portrait-primary' | 'portrait-secondary';
}

export function getScreenOrientationInfo(): ScreenOrientationInfo {
  if (typeof window === 'undefined') {
    return { angle: 90, type: 'landscape-primary' };
  }
  const so = window.screen?.orientation;
  if (so && typeof so.angle === 'number' && typeof so.type === 'string') {
    const angle = ((so.angle % 360) + 360) % 360;
    if (
      so.type === 'landscape-primary' ||
      so.type === 'landscape-secondary' ||
      so.type === 'portrait-primary' ||
      so.type === 'portrait-secondary'
    ) {
      return { angle, type: so.type };
    }
  }
  const winOrient = (window as unknown as { orientation?: number }).orientation;
  const angle =
    typeof winOrient === 'number'
      ? ((winOrient % 360) + 360) % 360
      : window.innerWidth >= window.innerHeight
        ? 90
        : 0;
  const type =
    angle === 90
      ? 'landscape-primary'
      : angle === 270
        ? 'landscape-secondary'
        : angle === 180
          ? 'portrait-secondary'
          : 'portrait-primary';
  return { angle, type };
}

/**
 * Extracts steering tilt degrees so lowering the LEFT edge of the screen is POSITIVE (+deg -> +steer LEFT)
 * and lowering the RIGHT edge is NEGATIVE (-deg -> -steer RIGHT) across both landscape orientations.
 */
export function extractTiltDegreesFromValues(
  beta: number | null,
  gamma: number | null,
  orientation: ScreenOrientationInfo
): number | null {
  if (beta === null && gamma === null) return null;
  if (orientation.type === 'landscape-primary' || orientation.angle === 90) {
    // Top edge of device is on the LEFT: lowering left edge makes beta negative -> invert so +deg = left
    return -(beta ?? 0);
  }
  if (orientation.type === 'landscape-secondary' || orientation.angle === 270) {
    // Top edge of device is on the RIGHT: lowering left edge raises top -> beta positive -> +deg = left
    return beta ?? 0;
  }
  if (orientation.type === 'portrait-secondary' || orientation.angle === 180) {
    return gamma ?? 0;
  }
  return -(gamma ?? 0);
}

/**
 * Applies neutral offset, inversion, dead zone, sensitivity, and exponential smoothing to tilt degrees.
 */
export function mapTiltDegreesToSteer(
  deg: number,
  cfg: TiltSettings,
  prevSmoothed: number
): number {
  let delta = deg - cfg.neutralBeta;
  if (cfg.invert) delta = -delta;

  const absDelta = Math.abs(delta);
  let normalized = 0;
  if (absDelta > cfg.deadZoneDeg) {
    const effective = absDelta - cfg.deadZoneDeg;
    const maxRange = Math.max(12, 36 / Math.max(0.4, cfg.sensitivity));
    normalized = Math.sign(delta) * Math.min(1, effective / maxRange);
  }

  const alpha = Math.max(0.1, Math.min(1, 1 - cfg.smoothing));
  const nextSmoothed = prevSmoothed + (normalized - prevSmoothed) * alpha;
  return Math.abs(nextSmoothed) < 0.005 ? 0 : nextSmoothed;
}
