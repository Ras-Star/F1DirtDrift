import { freshTyreTemperature, stepTyreStint, tyreTemperatureGrip } from './tyres';
import { COMPOUND_SPECS, getCarById } from '../data/cars';
import { captureAiTraffic, planAiTraffic } from './aiTraffic';
import {
  AssistSettings,
  CarBaseStats,
  Difficulty,
  DrivetrainMode,
  DrivingMode,
  ModeAssistSetting,
  PaceMode,
  PartDamage,
  PitStatus,
  ResolvedWeather,
  RacerRaceState,
  SurfaceType,
  TransmissionMode,
  TyreCompound,
} from '../types/game';
import {
  addRutWear,
  BARRIER_INNER_OFFSET,
  CAR_HULL_RADIUS,
  CAR_HULL_SPHERES,
  CompiledTrack,
  getInterpolatedTrackPoint,
  getPitPointAtP,
  hasOuterBarrier,
  terrainHeightAt,
  PIT_GARAGE_WALL_LAT,
  TEAM_SERVICE_LATERAL,
  PIT_FAST_LANE_LATERAL,
  PIT_WALL_MID_LAT,
  PIT_WALL_PIT_SIDE_LAT,
  PIT_WALL_TRACK_SIDE_LAT,
  PitProjection,
  projectOntoPit,
  projectOntoTrack,
  TrackProjection,
} from './trackMath';

export interface SurfaceHandlingProfile {
  grip: number;
  rollingDrag: number;
  lateralDamping: number;
  bumpAmplitude: number;
  wearMult: number;
}

export const SURFACE_PROFILES: Record<SurfaceType, SurfaceHandlingProfile> = {
  asphalt: {
    grip: 1.08,
    rollingDrag: 0.14,
    lateralDamping: 8.6,
    bumpAmplitude: 0.01,
    wearMult: 0.85,
  },
  gravel: {
    grip: 0.74,
    rollingDrag: 0.42,
    lateralDamping: 4.5,
    bumpAmplitude: 0.14,
    wearMult: 1.15,
  },
  dirt: {
    grip: 0.79,
    rollingDrag: 0.36,
    lateralDamping: 4.9,
    bumpAmplitude: 0.1,
    wearMult: 1.05,
  },
  mud: {
    grip: 0.56,
    rollingDrag: 0.68,
    lateralDamping: 3.1,
    bumpAmplitude: 0.18,
    wearMult: 1.35,
  },
};

export interface CollisionEvent {
  type: 'car' | 'barrier';
  carAId: string;
  carBId?: string;
  x: number;
  y: number;
  z: number;
  severity: number; // 0..1
  responsibleId?: string;
  unsafeRejoinId?: string;
  label?: string;
}

export interface CarPhysicsState {
  id: string;
  isPlayer: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number; // radians, 0 = +Z, PI = -Z
  angularVel: number;
  steerAngle: number;
  wheelSpin: number;
  pitch: number;
  roll: number;
  suspensionBounce: number;
  grime: number; // 0..1
  tyreTemperatureC: number;
  speed: number; // m/s signed forward
  gear: number;
  rpmRatio: number;
  engineLoad: number;
  reverseHold: number;
  surface: SurfaceType;
  slipAngle: number;
  isDrifting: boolean;
  driftScoreThisTick: number;
  offTrack: boolean;
  inPitCorridor: boolean;
  inPitLane: boolean;
  inPitBox: boolean;
  pitLaneP: number;
  pitBayP?: number;
  stuckTimer: number;
  pitLimiterActive: boolean;
  lastProj?: TrackProjection;
  lastPitProj?: PitProjection;
  aiTargetOffset: number;
  aiLineOffset: number;
  aiGridDistance: number;
  aiGridLane: number;
  aiPass?: { rival: string; lane: number };
  brakeDemand: number;
  aiSeed: number;
  // Track steering pull bias sign (+1 or -1) when steering damaged
  steerPullSign: number;
  // Cockpit Formula / Rally mode telemetry
  targetDrivingMode: DrivingMode;
  modeBlend: number; // 0 = Formula, 1 = Rally
  autoModeConfirmTimer: number;
  autoModeCandidate: DrivingMode | null;
  manualOverrideCooldown: number;
  aiModeStrategy: 'early' | 'entry' | 'late';
  // Pace mode (ERS), transmission, & drivetrain parity state
  paceMode: PaceMode;
  ersEnergy: number; // 0..1
  transmission: TransmissionMode;
  drivetrain: DrivetrainMode;
  manualGear: number; // -1 = N, 0 = R, 1..6 = forward gears
  gearShiftTimer: number;
  lastShiftDir: -1 | 0 | 1;
  shiftBlipRpm: number;
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left) in Three.js yaw
  handbrake: boolean;
  reverseOnBrake?: boolean;
}

export function createInitialCarPhysics(
  id: string,
  isPlayer: boolean,
  x: number,
  y: number,
  z: number,
  yaw: number,
  seed = 0
): CarPhysicsState {
  const strategies: Array<'early' | 'entry' | 'late'> = ['early', 'entry', 'late'];
  return {
    id,
    isPlayer,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    yaw,
    angularVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    suspensionBounce: 0,
    grime: 0,
    tyreTemperatureC: freshTyreTemperature('hybrid_medium'),
    speed: 0,
    gear: 1,
    rpmRatio: 0.2,
    engineLoad: 0,
    reverseHold: 0,
    surface: 'asphalt',
    slipAngle: 0,
    isDrifting: false,
    driftScoreThisTick: 0,
    offTrack: false,
    inPitCorridor: false,
    inPitLane: false,
    inPitBox: false,
    pitLaneP: 0,
    stuckTimer: 0,
    pitLimiterActive: false,
    aiLineOffset: 0,
    aiGridDistance: 0,
    aiGridLane: 0,
    brakeDemand: 0,
    aiTargetOffset: ((seed % 3) - 1) * 2.6,
    aiSeed: seed,
    steerPullSign: seed % 2 === 0 ? 1 : -1,
    targetDrivingMode: 'formula',
    modeBlend: 0,
    autoModeConfirmTimer: 0,
    autoModeCandidate: null,
    manualOverrideCooldown: 0,
    aiModeStrategy: strategies[seed % strategies.length],
    paceMode: 'balanced',
    ersEnergy: 1.0,
    transmission: 'automatic',
    drivetrain: '4wd',
    manualGear: 1,
    gearShiftTimer: 0,
    lastShiftDir: 0,
    shiftBlipRpm: 0,
  };
}

export function shiftCarGear(car: CarPhysicsState, delta: 1 | -1): number {
  const prev = car.manualGear;
  const lowSpeed = Math.abs(car.speed) < 5.5;
  let next = prev;

  if (delta > 0) {
    if (prev === 0) {
      next = car.speed > 1.0 ? 1 : -1;
    } else if (prev < 0) {
      next = 1;
    } else {
      next = Math.min(6, prev + 1);
    }
  } else {
    if (prev > 1) {
      next = prev - 1;
    } else if (prev === 1) {
      next = lowSpeed ? -1 : 1;
    } else if (prev < 0) {
      next = lowSpeed ? 0 : -1;
    }
  }

  if (next !== prev) {
    car.manualGear = next;
    car.lastShiftDir = delta;
    car.gearShiftTimer = next >= 1 ? 0.085 : 0.05;
    if (delta < 0 && next >= 1) {
      car.shiftBlipRpm = 0.24;
    }
  }
  return car.manualGear;
}

export function aggregateDamage(part: PartDamage): number {
  return Math.min(1, (part.frontWing + part.suspension + part.steering) / 2.4);
}

export function applyImpactDamage(
  part: PartDamage,
  severity: number,
  localFrontRatio: number,
  localSideRatio: number
): void {
  if (severity < 0.16) return;
  const dmg = (severity - 0.12) * 0.44;
  if (localFrontRatio > 0.45) {
    part.frontWing = Math.min(1, part.frontWing + dmg * 1.15);
  }
  if (localSideRatio > 0.35 || localFrontRatio <= 0.45) {
    part.suspension = Math.min(1, part.suspension + dmg * 0.78);
    part.steering = Math.min(1, part.steering + dmg * 0.85);
  }
}

/**
 * Resolves solid outer track barriers, two-sided pit lane concrete walls,
 * and solid trackside obstacles (gantry pillars) against the full 3-sphere car hull
 * aligned 1:1 with visible barriers so nose, tail, and sides never clip or tunnel.
 */
export function resolveWallAndObstacleConstraints(
  car: CarPhysicsState,
  track: CompiledTrack,
  nextDamage: PartDamage,
  barrierEvents: CollisionEvent[],
  hintSampleIndex?: number
): void {
  const nfx = Math.sin(car.yaw);
  const nfz = Math.cos(car.yaw);

  const centerProj = projectOntoTrack(track, car.x, car.z, hintSampleIndex ?? car.lastProj?.sampleIndex);
  const centerPit = projectOntoPit(track, car.x, car.z, car.pitBayP);

  const MAX_BARRIER_PUSH = 2.2;

  const applyWallImpulse = (
    nx: number,
    nz: number,
    contactX: number,
    contactY: number,
    contactZ: number,
    leverOffset: number,
    damageScale: number,
    label: string
  ) => {
    const rxArm = nfx * leverOffset - nx * CAR_HULL_RADIUS;
    const rzArm = nfz * leverOffset - nz * CAR_HULL_RADIUS;
    const vContactX = car.vx + car.angularVel * rzArm;
    const vContactZ = car.vz - car.angularVel * rxArm;
    const vn = vContactX * nx + vContactZ * nz;
    if (vn >= -0.001) return;

    const impactSpeed = -vn;
    const incidence = impactSpeed / Math.max(0.001, Math.hypot(vContactX, vContactZ));
    const severity = Math.min(1, impactSpeed / 24);
    const isScrape = incidence < 0.26 && impactSpeed < 5.5;
    const outerBarrier = label === 'outer_barrier';
    const restitution = isScrape || impactSpeed < 4 ? 0 : outerBarrier ? 0.11 : 0.065;
    const inverseInertia = 1 / 2.7; // yaw inertia per unit chassis mass in the X/Z plane
    const normalArm = rzArm * nx - rxArm * nz;
    const normalImpulse = (1 + restitution) * impactSpeed / (1 + normalArm ** 2 * inverseInertia);
    car.vx += nx * normalImpulse;
    car.vz += nz * normalImpulse;
    car.angularVel += normalArm * normalImpulse * inverseInertia;

    // The wall removes tangential speed only up to its friction limit.
    // Applying the same impulse to translation and yaw keeps an offset strike from adding energy.
    const tx = -nz;
    const tz = nx;
    const tangentArm = rzArm * tx - rxArm * tz;
    const tangentSpeed = car.vx * tx + car.vz * tz + car.angularVel * tangentArm;
    const frictionLimit = normalImpulse * (outerBarrier ? 0.20 : 0.29);
    const tangentImpulse = Math.max(-frictionLimit, Math.min(frictionLimit,
      -tangentSpeed / (1 + tangentArm ** 2 * inverseInertia)));
    car.vx += tx * tangentImpulse;
    car.vz += tz * tangentImpulse;
    car.angularVel = Math.max(-5.5, Math.min(5.5, car.angularVel + tangentArm * tangentImpulse * inverseInertia));

    const noseIntoWall = Math.max(0, -nfx * nx - nfz * nz);
    const frontHit = Math.min(1, noseIntoWall + (leverOffset > 0.5 ? 0.18 : 0));
    if (!isScrape) applyImpactDamage(nextDamage, severity * damageScale, frontHit, 1 - noseIntoWall);

    if (impactSpeed >= (isScrape ? 2.7 : 2.2)) {
      barrierEvents.push({
        type: 'barrier',
        carAId: car.id,
        x: contactX,
        y: contactY,
        z: contactZ,
        severity: Math.max(0.1, severity),
        label,
      });
    }
  };

  // 1. Outer safety barriers — deduplicated to deepest penetrating sphere per barrier
  let bestOuterExcess = 0;
  let bestOuterHit: {
    nx: number;
    nz: number;
    cx: number;
    cy: number;
    cz: number;
    sOff: number;
  } | null = null;

  for (const sOff of CAR_HULL_SPHERES) {
    const sx = car.x + nfx * sOff;
    const sz = car.z + nfz * sOff;
    const spProj = projectOntoTrack(track, sx, sz, centerProj.sampleIndex);
    const spPit = projectOntoPit(track, sx, sz);

    const barrierExists = hasOuterBarrier(track, spProj.s, spProj.lateralOffset);
    const maxRunoff = spProj.halfWidth + BARRIER_INNER_OFFSET;

    if (!spPit.inPitCorridor && barrierExists && spProj.absLateral + CAR_HULL_RADIUS > maxRunoff) {
      const excess = spProj.absLateral + CAR_HULL_RADIUS - maxRunoff;
      if (excess > bestOuterExcess) {
        const sign = Math.sign(spProj.lateralOffset) || 1;
        bestOuterExcess = excess;
        bestOuterHit = {
          nx: -spProj.rx * sign,
          nz: -spProj.rz * sign,
          cx: sx + spProj.rx * sign * CAR_HULL_RADIUS,
          cy: terrainHeightAt(track, sx + spProj.rx * sign * CAR_HULL_RADIUS,
            sz + spProj.rz * sign * CAR_HULL_RADIUS) + 0.45,
          cz: sz + spProj.rz * sign * CAR_HULL_RADIUS,
          sOff,
        };
      }
    }
  }

  if (bestOuterHit && bestOuterExcess > 0) {
    const push = Math.min(MAX_BARRIER_PUSH, bestOuterExcess);
    car.x += bestOuterHit.nx * push;
    car.z += bestOuterHit.nz * push;
    applyWallImpulse(
      bestOuterHit.nx,
      bestOuterHit.nz,
      bestOuterHit.cx,
      bestOuterHit.cy,
      bestOuterHit.cz,
      bestOuterHit.sOff,
      1.0,
      'outer_barrier'
    );
  }

  // 2A. Pit lane interior walls (pit-side concrete wall & garage wall for p in [0.18..0.82])
  if (centerPit.inPitCorridor) {
    let bestInnerExcess = 0;
    let bestInnerHit: { nx: number; nz: number; cx: number; cy: number; cz: number; sOff: number } | null = null;
    let bestGarageExcess = 0;
    let bestGarageHit: { nx: number; nz: number; cx: number; cy: number; cz: number; sOff: number } | null = null;

    for (const sOff of CAR_HULL_SPHERES) {
      const sx = car.x + nfx * sOff;
      const sz = car.z + nfz * sOff;
      const spPit = projectOntoPit(track, sx, sz);
      if (spPit.p < 0.18 || spPit.p > 0.82) continue;

      if (spPit.lateralOffset - CAR_HULL_RADIUS < PIT_WALL_PIT_SIDE_LAT) {
        const excess = PIT_WALL_PIT_SIDE_LAT - (spPit.lateralOffset - CAR_HULL_RADIUS);
        if (excess > bestInnerExcess) {
          bestInnerExcess = excess;
          bestInnerHit = {
            nx: spPit.rx,
            nz: spPit.rz,
            cx: sx - spPit.rx * CAR_HULL_RADIUS,
            cy: spPit.y + 0.45,
            cz: sz - spPit.rz * CAR_HULL_RADIUS,
            sOff,
          };
        }
      } else if (spPit.lateralOffset + CAR_HULL_RADIUS > PIT_GARAGE_WALL_LAT) {
        const excess = spPit.lateralOffset + CAR_HULL_RADIUS - PIT_GARAGE_WALL_LAT;
        if (excess > bestGarageExcess) {
          bestGarageExcess = excess;
          bestGarageHit = {
            nx: -spPit.rx,
            nz: -spPit.rz,
            cx: sx + spPit.rx * CAR_HULL_RADIUS,
            cy: spPit.y + 0.45,
            cz: sz + spPit.rz * CAR_HULL_RADIUS,
            sOff,
          };
        }
      }
    }

    if (bestInnerHit && bestInnerExcess > 0) {
      const push = Math.min(MAX_BARRIER_PUSH, bestInnerExcess);
      car.x += bestInnerHit.nx * push;
      car.z += bestInnerHit.nz * push;
      applyWallImpulse(
        bestInnerHit.nx,
        bestInnerHit.nz,
        bestInnerHit.cx,
        bestInnerHit.cy,
        bestInnerHit.cz,
        bestInnerHit.sOff,
        0.85,
        'pit_wall_inner'
      );
    }
    if (bestGarageHit && bestGarageExcess > 0) {
      const push = Math.min(MAX_BARRIER_PUSH, bestGarageExcess);
      car.x += bestGarageHit.nx * push;
      car.z += bestGarageHit.nz * push;
      applyWallImpulse(
        bestGarageHit.nx,
        bestGarageHit.nz,
        bestGarageHit.cx,
        bestGarageHit.cy,
        bestGarageHit.cz,
        bestGarageHit.sOff,
        0.85,
        'pit_garage_wall'
      );
    }
  } else {
    // 2B. Track-side face of the concrete pit wall (guarded by PIT_WALL_MID_LAT so garage-side cars never cross-snap)
    let bestPitTrackExcess = 0;
    let bestPitTrackHit: { nx: number; nz: number; cx: number; cy: number; cz: number; sOff: number } | null = null;

    for (const sOff of CAR_HULL_SPHERES) {
      const sx = car.x + nfx * sOff;
      const sz = car.z + nfz * sOff;
      const spPit = projectOntoPit(track, sx, sz);
      if (
        !spPit.inPitCorridor &&
        spPit.p >= 0.185 &&
        spPit.p <= 0.815 &&
        spPit.lateralOffset + CAR_HULL_RADIUS > PIT_WALL_TRACK_SIDE_LAT &&
        spPit.lateralOffset < PIT_WALL_MID_LAT &&
        spPit.lateralOffset > -8.5
      ) {
        const excess = spPit.lateralOffset + CAR_HULL_RADIUS - PIT_WALL_TRACK_SIDE_LAT;
        if (excess > bestPitTrackExcess) {
          bestPitTrackExcess = excess;
          bestPitTrackHit = {
            nx: -spPit.rx,
            nz: -spPit.rz,
            cx: sx + spPit.rx * CAR_HULL_RADIUS,
            cy: spPit.y + 0.45,
            cz: sz + spPit.rz * CAR_HULL_RADIUS,
            sOff,
          };
        }
      }
    }

    if (bestPitTrackHit && bestPitTrackExcess > 0) {
      const push = Math.min(MAX_BARRIER_PUSH, bestPitTrackExcess);
      car.x += bestPitTrackHit.nx * push;
      car.z += bestPitTrackHit.nz * push;
      applyWallImpulse(
        bestPitTrackHit.nx,
        bestPitTrackHit.nz,
        bestPitTrackHit.cx,
        bestPitTrackHit.cy,
        bestPitTrackHit.cz,
        bestPitTrackHit.sOff,
        1.0,
        'pit_wall_track'
      );
    }
  }

  // 3. Solid trackside objects (gantry pillars) — deduplicated per obstacle
  for (const obs of track.staticObstacles) {
    const minD = CAR_HULL_RADIUS + obs.radius;
    let bestPush = 0;
    let bestObsHit: { nx: number; nz: number; cx: number; cz: number; sOff: number } | null = null;

    for (const sOff of CAR_HULL_SPHERES) {
      const sx = car.x + nfx * sOff;
      const sz = car.z + nfz * sOff;
      const dx = sx - obs.x;
      const dz = sz - obs.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minD) {
        const push = minD - d;
        if (push > bestPush) {
          const nx = dx / d;
          const nz = dz / d;
          bestPush = push;
          bestObsHit = {
            nx,
            nz,
            cx: obs.x + nx * obs.radius,
            cz: obs.z + nz * obs.radius,
            sOff,
          };
        }
      }
    }

    if (bestObsHit && bestPush > 0) {
      const push = Math.min(MAX_BARRIER_PUSH, bestPush);
      car.x += bestObsHit.nx * push;
      car.z += bestObsHit.nz * push;
      applyWallImpulse(
        bestObsHit.nx,
        bestObsHit.nz,
        bestObsHit.cx,
        centerProj.y + 0.5,
        bestObsHit.cz,
        bestObsHit.sOff,
        1.15,
        obs.id
      );
    }
  }
}

export function computeEffectiveGrip(
  stats: CarBaseStats,
  surface: SurfaceType,
  compound: TyreCompound,
  weather: ResolvedWeather,
  tyreWear: number,
  rutDepth: number,
  offTrack: boolean,
  speedMs: number,
  partDamage?: PartDamage,
  wetness = weather === 'rain' ? 1 : 0
): number {
  const surfProf = SURFACE_PROFILES[surface];
  const compSpec = COMPOUND_SPECS[compound];

  const isAsphalt = surface === 'asphalt';
  const chassisGrip = isAsphalt ? stats.asphaltGrip : stats.looseGrip;
  const compoundMult = isAsphalt ? compSpec.asphaltMult : compSpec.looseMult;
  const wetGrip = compSpec.wetMult * (isAsphalt ? 0.84 : 0.78);
  const moistureGrip = 1 + (wetGrip - 1) * Math.min(1, Math.max(0, wetness));
  const weatherBase = weather === 'snow'
    ? (compound === 'snow_studded' ? 1.03 : isAsphalt ? .68 : .74) * moistureGrip
    : weather === 'dust' ? (isAsphalt ? .91 : .97) * moistureGrip : moistureGrip;

  // Front wing damage cuts high-speed aerodynamic downforce
  const wingHealth = partDamage ? Math.max(0.2, 1 - partDamage.frontWing * 0.8) : 1;
  const aeroBonus = 1 + stats.aeroDownforce * wingHealth * Math.min(0.45, (speedMs / 65) * 0.34);

  const degradation = Math.max(0, Math.min(1, tyreWear));
  const cliff = Math.max(0, (degradation - .55) / .45);
  const wearFactor = 1 - degradation * .22 - cliff * cliff * .17;

  // Suspension damage reduces rough/loose surface mechanical grip
  const suspPenalty = partDamage && !isAsphalt ? 1 - partDamage.suspension * 0.22 : 1 - (partDamage?.suspension ?? 0) * 0.08;

  // Worn ruts on loose surfaces reduce grip, mitigated by suspension travel
  const effTravel = stats.suspensionTravel * (1 - (partDamage?.suspension ?? 0) * 0.35);
  const rutPenalty =
    surface === 'asphalt'
      ? 1
      : 1 - rutDepth * Math.max(0.05, 0.18 - (effTravel - 0.8) * 0.12);

  const offTrackMult = offTrack ? 0.62 : 1.0;

  return (
    surfProf.grip *
    chassisGrip *
    compoundMult *
    weatherBase *
    aeroBonus *
    wearFactor *
    suspPenalty *
    rutPenalty *
    offTrackMult
  );
}

/**
 * Optional steering guidance that helps the player stay centered in the pit entry,
 * lane, and exit while still using the player's normal throttle and braking.
 */
export function computePitSteerAssist(
  car: CarPhysicsState,
  track: CompiledTrack,
  pitRequested: boolean,
  pitStatus: PitStatus
): number | null {
  const proj = car.lastProj ?? projectOntoTrack(track, car.x, car.z);
  const pitProj = car.lastPitProj ?? projectOntoPit(track, car.x, car.z, car.pitBayP);
  const approachingEntry =
    pitRequested &&
    pitStatus === 'requested' &&
    (proj.s >= track.spec.pitEntryS - 0.06 || proj.s < 0.03);
  const insidePit = car.inPitCorridor && pitStatus !== 'on_track';

  if (!approachingEntry && !insidePit) return null;

  const targetP = insidePit ? Math.min(1, pitProj.p + 0.08) : 0.06;
  const targetPt = getPitPointAtP(track, targetP);
  const side = car.pitBayP === undefined || !insidePit || pitProj.p <= .16 || pitProj.p >= .83 ? 0
    : pitStatus !== 'released' && Math.abs(pitProj.boxP - pitProj.p) < .095 ? TEAM_SERVICE_LATERAL : PIT_FAST_LANE_LATERAL;
  const dx = targetPt.x + targetPt.rx * side - car.x;
  const dz = targetPt.z + targetPt.rz * side - car.z;
  const targetYaw = Math.atan2(dx, dz);
  let yawErr = targetYaw - car.yaw;
  while (yawErr > Math.PI) yawErr -= Math.PI * 2;
  while (yawErr < -Math.PI) yawErr += Math.PI * 2;
  return Math.max(-0.85, Math.min(0.85, yawErr * 1.95));
}

export function aerodynamicWake(car: CarPhysicsState, others: readonly CarPhysicsState[]) {
  if (car.surface !== 'asphalt' || car.inPitCorridor || car.offTrack || car.speed < 18) return 0;
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  let strength = 0;
  for (const other of others) {
    if (other.id === car.id || other.inPitCorridor || other.offTrack || other.speed < 14 || Math.abs(car.y - other.y) > 2.2) continue;
    const dx = other.x - car.x, dz = other.z - car.z;
    const ahead = dx * fx + dz * fz;
    const lateral = Math.abs(dx * fz - dz * fx);
    if (ahead < 3 || ahead > 36 || lateral > 2.8 || Math.cos(other.yaw - car.yaw) < .83) continue;
    strength = Math.max(strength, (1 - (ahead - 3) / 33) * (1 - lateral / 2.8));
  }
  return strength;
}

function carSpeedLimit(stats: CarBaseStats, asphalt: boolean, rallyBlend: number, car: CarPhysicsState): number {
  const surfaceTrim = asphalt ? 1.11 - rallyBlend * .025 : 1.04;
  const pace = car.paceMode === 'overtake' && car.ersEnergy > .01 ? 1.04 : car.paceMode === 'eco' ? .985 : 1;
  const gearing = asphalt ? stats.topSpeed : stats.looseTopSpeed ?? stats.topSpeed;
  return gearing * surfaceTrim * pace * (car.drivetrain === '4wd' ? 1 : 1.015);
}

export function stepCarPhysics(
  car: CarPhysicsState,
  input: ControlInput,
  carId: string,
  stats: CarBaseStats,
  compound: TyreCompound,
  tyreWear: number,
  partDamage: PartDamage,
  weather: ResolvedWeather,
  assists: AssistSettings,
  track: CompiledTrack,
  dt: number,
  pitSpeedLimitKmh: number,
  allowMovement: boolean,
  timeElapsed: number,
  wetness = weather === 'rain' ? 1 : 0,
  wake = 0,
): { wearDelta: number; barrierEvents: CollisionEvent[]; newDamage: PartDamage } {
  car.brakeDemand = input.brake;
  const proj = projectOntoTrack(track, car.x, car.z, car.lastProj?.sampleIndex);
  car.lastProj = proj;
  const pitProj = projectOntoPit(track, car.x, car.z, car.pitBayP);
  car.lastPitProj = pitProj;
  car.inPitCorridor = pitProj.inPitCorridor;
  car.inPitLane = pitProj.inPitLane;
  car.inPitBox = pitProj.inPitBox;
  car.pitLaneP = pitProj.p;

  const effectiveSurface: SurfaceType = pitProj.inPitCorridor ? 'asphalt' : proj.surface;
  car.surface = effectiveSurface;
  car.offTrack = !pitProj.inPitCorridor && proj.offTrack;

  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  const rx = -fz;
  const rz = fx;

  let forwardSpeed = car.vx * fx + car.vz * fz;
  let lateralSpeed = car.vx * rx + car.vz * rz;
  const totalSpeed = Math.hypot(car.vx, car.vz);
  const barrierEvents: CollisionEvent[] = [];
  const nextDamage: PartDamage = { ...partDamage };

  // Blend Formula (0) <-> Rally (1) electronic mapping smoothly over ~0.45s
  // Preserving car velocity, momentum, tyre wear, and part damage identically!
  const targetBlend = car.targetDrivingMode === 'rally' ? 1 : 0;
  const maxStep = dt / 0.45;
  if (Math.abs(targetBlend - car.modeBlend) <= maxStep) {
    car.modeBlend = targetBlend;
  } else {
    car.modeBlend += Math.sign(targetBlend - car.modeBlend) * maxStep;
  }
  const rallyWeight = car.modeBlend;
  const formulaWeight = 1 - rallyWeight;
  const isAsphalt = effectiveSurface === 'asphalt';

  if (!allowMovement) {
    car.vx = 0;
    car.vz = 0;
    car.speed = 0;
    car.angularVel = 0;
    car.rpmRatio = 0.22 + input.throttle * 0.55;
    car.engineLoad = input.throttle;
    car.gear = car.transmission === 'manual' ? car.manualGear : 1;
    if (car.transmission === 'automatic') car.manualGear = 1;
    car.y = pitProj.inPitCorridor ? pitProj.y : proj.y;
    car.isDrifting = false;
    car.driftScoreThisTick = 0;
    return { wearDelta: 0, barrierEvents, newDamage: nextDamage };
  }

  // Steering damage pulls slightly to one side & reduces max lock authority
  const steerPull = partDamage.steering * car.steerPullSign * 0.14 * Math.min(1, totalSpeed / 18);
  const steerAuthority = 1 - partDamage.steering * 0.22;
  const effSteerInput = Math.max(-1, Math.min(1, input.steer * steerAuthority + steerPull));

  // Formula: sharper steering filter & crisp high-speed nose; Rally: wider drift lock & progressive smoothing
  const maxLock = 0.50 * formulaWeight + 0.58 * rallyWeight;
  const speedSteerFade = 0.0115 * formulaWeight + 0.0175 * rallyWeight;
  const steerFilterRate = 17.0 * formulaWeight + 12.2 * rallyWeight;
  const targetSteer = effSteerInput * (maxLock / (1 + Math.abs(forwardSpeed) * speedSteerFade));
  const isReturning = Math.abs(targetSteer) < Math.abs(car.steerAngle);
  const effFilterRate = isReturning ? steerFilterRate * 1.45 : steerFilterRate;
  car.steerAngle += (targetSteer - car.steerAngle) * (1 - Math.exp(-dt * effFilterRate));

  const baseGrip = computeEffectiveGrip(
    stats,
    effectiveSurface,
    compound,
    weather,
    tyreWear,
    proj.rutDepth,
    car.offTrack,
    totalSpeed,
    partDamage,
    wetness
  ) * tyreTemperatureGrip(compound, car.tyreTemperatureC) * (1 - (isAsphalt ? wake * formulaWeight * .085 : 0));
  // Subtle real electronic diff/suspension & drivetrain balance without breaking gameplay:
  // 4WD gives slight loose-surface traction confidence; 2WD gives nimble turn-in & slight top-end aero efficiency
  const is4wd = car.drivetrain === '4wd';
  const drivetrainGrip = is4wd ? (isAsphalt ? 1.0 : 1.025) : isAsphalt ? 1.01 : 0.985;
  const modeGripFactor =
    (isAsphalt
      ? 1 + formulaWeight * 0.03 - rallyWeight * 0.035
      : 1 + rallyWeight * 0.08 - formulaWeight * 0.03) * drivetrainGrip;
  const grip = baseGrip * modeGripFactor;

  const aggDamage = aggregateDamage(partDamage);
  const damagePowerMult = 1 - aggDamage * 0.22;
  const surfProf = SURFACE_PROFILES[effectiveSurface];

  // ERS Pace Mode energy & delivery (Overtake boosts accel & top speed while ERS > 0; Eco saves tyres & regens ERS)
  if (allowMovement) {
    if (car.paceMode === 'overtake') {
      if (input.throttle > 0.15) {
        car.ersEnergy = Math.max(0, car.ersEnergy - dt * 0.14);
      }
      if (car.ersEnergy <= 0.01) {
        car.paceMode = 'balanced';
      }
    } else if (car.paceMode === 'eco') {
      car.ersEnergy = Math.min(1, car.ersEnergy + dt * (0.085 + (input.brake > 0.15 ? 0.055 : 0)));
    } else if (input.brake > 0.15 || input.throttle < 0.1) {
      car.ersEnergy = Math.min(1, car.ersEnergy + dt * 0.055);
    }
  }
  const paceAccelMult =
    car.paceMode === 'overtake' && car.ersEnergy > 0.01 ? 1.09 : car.paceMode === 'eco' ? 0.96 : 1.0;

  // Formula: direct torque delivery; Rally: progressive throttle map + loose-surface e-diff traction
  // Manual & Automatic share identical peak power curve, with sequential shift feel, Neutral free-rev, & Reverse gear
  car.gearShiftTimer = Math.max(0, car.gearShiftTimer - dt);
  car.shiftBlipRpm = Math.max(0, car.shiftBlipRpm - dt * 1.45);
  const gearThresholds = getCarById(carId).gearThresholds;
  const askingForReverse = car.transmission === 'automatic' && input.reverseOnBrake &&
    input.brake > .65 && input.throttle < .05 && forwardSpeed < .3 && !car.inPitLane;
  car.reverseHold = askingForReverse ? car.reverseHold + dt : 0;
  const autoReverse = car.reverseHold >= .45;
  if (car.transmission === 'automatic' && car.gearShiftTimer === 0) {
    const gear = Math.max(1, car.gear);
    const upshift = gear < 6 && input.throttle > .28 && input.brake < .1 &&
      !input.handbrake && forwardSpeed >= gearThresholds[gear] &&
      Math.abs(lateralSpeed) < Math.max(3, forwardSpeed * .22);
    const downshift = gear > 1 && forwardSpeed < gearThresholds[gear - 1] * (input.brake > .25 ? .87 : .74);
    const reversing = forwardSpeed < -.8 || (autoReverse && forwardSpeed < .1);
    const next = reversing ? 0 : upshift ? gear + 1 : downshift ? gear - 1 : gear;
    if (car.gear !== next) {
      car.lastShiftDir = next > car.gear ? 1 : -1;
      car.gearShiftTimer = next > car.gear ? .22 : .16;
      if (downshift) car.shiftBlipRpm = .17;
      car.gear = next;
    }
    car.manualGear = car.gear;
  }
  const modeTopSpeed = carSpeedLimit(stats, isAsphalt, rallyWeight, car);
  const gear = Math.max(1, car.manualGear);
  const powerLimit = Math.min(1, Math.max(0, (modeTopSpeed - forwardSpeed) / 5 + .7));
  const cutWindow = car.transmission === 'automatic' ? .145 : 0;
  const shiftCut = car.gearShiftTimer > cutWindow && car.lastShiftDir > 0 ? 0.52 : 1.0;
  const limiter = gear < 6 && forwardSpeed > gearThresholds[gear] * 1.04 ? .14 : 1;
  car.engineLoad = autoReverse ? input.brake * .45 : 0;
  let accel = 0;
  if (input.throttle > 0.01) {
    const mappedThrottle =
      formulaWeight * Math.pow(input.throttle, 0.88) +
      rallyWeight * Math.pow(input.throttle, 1.24);
    let effThrottle = mappedThrottle;
    if (assists.tractionAssist && (!isAsphalt || wetness > 0.35)) {
      // Gentle wheelspin modulation that keeps corners & launches lively
      const slipExcess = Math.max(0, Math.abs(lateralSpeed) - (4.8 + rallyWeight * 2.4));
      effThrottle *= Math.max(0.84, 1 - slipExcess * (0.02 - rallyWeight * 0.008));
    }
    const powerSpeed = isAsphalt ? stats.topSpeed : stats.looseTopSpeed ?? stats.topSpeed;
    const speedRatio = Math.max(0, forwardSpeed / (powerSpeed * damagePowerMult));
    const torqueCurve = Math.max(0.29, 1.15 - speedRatio * 0.85);
    const asphaltPowerTradeoff = isAsphalt ? 1 - rallyWeight * 0.035 : 1 + rallyWeight * 0.05;

    if (car.transmission === 'manual' && car.manualGear < 0) {
      // Neutral: free-rev engine without driving wheels
      car.engineLoad = mappedThrottle;
    } else if (car.transmission === 'manual' && car.manualGear === 0) {
      // Reverse gear engages rear drive smoothly
      car.engineLoad = effThrottle * (1 - input.brake);
      accel -= effThrottle * 16.5 * Math.min(1.12, 0.72 + grip * 0.35);
    } else {
      const underRevving = gear > 1 && forwardSpeed < gearThresholds[gear - 1] * .86;
      const gearMatch = underRevving ? Math.max(.38, forwardSpeed / gearThresholds[gear - 1]) : 1;
      const driveLoad = effThrottle * gearMatch * limiter * powerLimit * shiftCut;
      car.engineLoad = driveLoad * (1 - input.brake);
      accel +=
        driveLoad *
        stats.acceleration *
        torqueCurve *
        asphaltPowerTradeoff *
        paceAccelMult *
        Math.min(1.18, 0.72 + grip * 0.35);
    }
  } else if (input.brake < 0.05 && forwardSpeed > 2.2) {
    // Realistic compression engine braking when lifting off throttle
    const activeGearNum = Math.max(1, car.gear);
    accel -= (0.42 + activeGearNum * 0.1) * Math.max(0.3, car.rpmRatio);
  }

  if (car.pitLimiterActive && (car.inPitLane || (car.inPitCorridor && pitProj.p > 0.14 && pitProj.p < 0.86))) {
    const limitMs = pitSpeedLimitKmh / 3.6;
    if (forwardSpeed >= limitMs) {
      // A limiter cuts power; it cannot brake a car instantly at the timing line.
      accel = Math.min(accel, 0);
      car.engineLoad *= .32;
    }
  }

  const offTrackDrag = car.offTrack ? 1.45 : 0;
  // Damaged front wing adds turbulent aero drag; Rally mode has softer ride/aero trim penalty at high asphalt speed
  const aeroDrag =
    0.0007 * (1 - (isAsphalt && forwardSpeed > 0 ? wake * .24 : 0)) *
    (1 + stats.aeroDownforce * 0.25 + partDamage.frontWing * 0.32 + (isAsphalt ? rallyWeight * 0.09 : 0)) *
    forwardSpeed *
    Math.abs(forwardSpeed);
  // Surface drag is a rolling-resistance coefficient; keep it distinct from the strong runoff penalty.
  const rolling = (surfProf.rollingDrag * 0.06 + offTrackDrag) * forwardSpeed;
  accel -= aeroDrag + rolling;
  if (!isAsphalt) accel -= Math.max(0, forwardSpeed - modeTopSpeed) * .14;

  if (input.handbrake) {
    accel -= Math.sign(forwardSpeed) * Math.min(Math.abs(forwardSpeed) * 4, 14);
  }

  forwardSpeed += accel * dt;
  if (autoReverse) forwardSpeed -= input.brake * 9 * dt;
  else if (input.brake > .01) {
    const response = isAsphalt ? 1 + formulaWeight * .04 : 1 + rallyWeight * .06;
    const braking = input.brake * stats.brakingPower * response * Math.min(1.15, .68 + grip * .42);
    forwardSpeed = Math.sign(forwardSpeed) * Math.max(0, Math.abs(forwardSpeed) - braking * dt);
  }
  // Changing terrain changes available power and rolling drag, not road speed in one tick.
  forwardSpeed = Math.max(-18, Math.min(stats.topSpeed * 1.25, forwardSpeed));

  const steerDir = forwardSpeed >= -0.5 ? 1 : -1;
  const speedSteerAuthority = totalSpeed < 0.25 ? 0 : Math.min(1, 0.24 + (totalSpeed / 6.2) * 0.76);
  const driftHandbrakeMult = input.handbrake ? 1.48 + rallyWeight * 0.24 : 1.0;
  const drivetrainTurnMult = is4wd ? 1.0 : 1.03;

  // Abrupt steering/throttle in Formula mode on loose/rutted surfaces unsettles the rear end
  const abruptLooseFormula =
    !isAsphalt &&
    formulaWeight > 0.2 &&
    totalSpeed > 15 &&
    (Math.abs(effSteerInput) > 0.52 || (input.throttle > 0.72 && Math.abs(lateralSpeed) > 2.2));
  const formulaLooseSnap = abruptLooseFormula ? 1 + formulaWeight * (0.28 + proj.rutDepth * 0.25) : 1.0;

  const unboundedYawRate =
    car.steerAngle *
    4.4 *
    speedSteerAuthority *
    steerDir *
    driftHandbrakeMult *
    drivetrainTurnMult *
    formulaLooseSnap *
    (0.75 + grip * 0.28);
  // At high speed steering is limited by lateral grip, not just by wheel lock.
  const yawLimit = (isAsphalt ? 29 : 21) * Math.max(.45, Math.min(1.45, grip)) / Math.max(18, totalSpeed);
  const highSpeedAssist = input.handbrake ? 0 : Math.max(0, Math.min(1, (totalSpeed - 43) / 22));
  const limitedYawRate = Math.max(-yawLimit, Math.min(yawLimit, unboundedYawRate));
  const desiredYawRate = unboundedYawRate + (limitedYawRate - unboundedYawRate) * highSpeedAssist;

  let yawDamp = 5.5 + stats.driftControl * 2.5 + (!isAsphalt ? rallyWeight * 2.4 : formulaWeight * 1.6);
  // Countersteer assist damps excessive uncontrolled spin without fighting active driver countersteer!
  const activelyCountersteering =
    Math.abs(input.steer) > 0.22 && Math.sign(input.steer) !== Math.sign(car.angularVel);
  if (assists.countersteerAssist && Math.abs(lateralSpeed) > 4.2 && !activelyCountersteering) {
    yawDamp += 1.9 + rallyWeight * 1.2;
  }

  car.angularVel += (desiredYawRate - car.angularVel) * Math.min(1, dt * yawDamp);
  car.yaw += car.angularVel * dt;

  const nfx = Math.sin(car.yaw);
  const nfz = Math.cos(car.yaw);
  const nrx = -nfz;
  const nrz = nfx;

  const lateralGripDamp =
    (input.handbrake ? 1.35 : surfProf.lateralDamping) *
    (0.6 + grip * 0.52) *
    (assists.countersteerAssist && !activelyCountersteering ? 1.05 : 1.0) *
    (!isAsphalt && abruptLooseFormula ? 0.82 : 1.0);

  const turnSlip =
    -car.angularVel *
    forwardSpeed *
    (input.handbrake ? 0.34 + rallyWeight * 0.06 : 0.16 + (abruptLooseFormula ? 0.08 * formulaWeight : 0));
  lateralSpeed += turnSlip * dt;
  lateralSpeed *= Math.exp(-lateralGripDamp * dt);

  car.vx = nfx * forwardSpeed + nrx * lateralSpeed;
  car.vz = nfz * forwardSpeed + nrz * lateralSpeed;

  // Substepped position integration & swept barrier / solid object collision checks (4 substeps)
  const substeps = 4;
  const subDt = dt / substeps;
  for (let step = 0; step < substeps; step++) {
    car.x += car.vx * subDt;
    car.z += car.vz * subDt;
    resolveWallAndObstacleConstraints(car, track, nextDamage, barrierEvents, proj.sampleIndex);
  }

  const finalProj = projectOntoTrack(track, car.x, car.z, proj.sampleIndex);
  const finalPit = projectOntoPit(track, car.x, car.z, car.pitBayP);
  car.lastProj = finalProj;
  car.lastPitProj = finalPit;
  car.inPitCorridor = finalPit.inPitCorridor;
  car.inPitLane = finalPit.inPitLane;
  car.inPitBox = finalPit.inPitBox;
  car.pitLaneP = finalPit.p;
  car.offTrack = !finalPit.inPitCorridor && finalProj.offTrack;
  car.surface = finalPit.inPitCorridor ? 'asphalt' : finalProj.surface;

  car.y = finalPit.inPitCorridor ? finalPit.y
    : finalProj.absLateral <= finalProj.halfWidth + 2.6 ? finalProj.y : terrainHeightAt(track, car.x, car.z, finalProj) - .16;

  // Recompute forwardSpeed after collision response so HUD & audio reflect real momentum loss!
  const finalForward = car.vx * nfx + car.vz * nfz;
  const finalLateral = car.vx * nrx + car.vz * nrz;
  car.speed = finalForward;
  car.wheelSpin += (finalForward / 0.36) * dt;

  const targetPitch = Math.max(-0.075, Math.min(0.075, -accel * 0.0019));
  const targetRoll = Math.max(-0.095, Math.min(0.095, car.angularVel * (finalForward / 35) * 0.048));
  car.pitch += (targetPitch - car.pitch) * Math.min(1, dt * 10);
  car.roll += (targetRoll - car.roll) * Math.min(1, dt * 10);

  const bumpMult = 1 + partDamage.suspension * 0.68;
  const speedNorm = Math.min(1, Math.hypot(car.vx, car.vz) / 25);
  const kerbBump = finalProj.onKerb && !finalPit.inPitCorridor
    ? Math.sin(timeElapsed * 56) * 0.042 * speedNorm * bumpMult
    : 0;
  const bumpAmp =
    (surfProf.bumpAmplitude + finalProj.rutDepth * 0.06) *
    bumpMult *
    speedNorm *
    Math.max(0.35, 1.3 - stats.suspensionTravel * 0.45);
  const bounce = Math.sin(timeElapsed * 28 + car.x * 0.5) * bumpAmp + kerbBump;
  car.suspensionBounce += (bounce - car.suspensionBounce) * (1 - Math.exp(-dt * 18));

  if (car.surface === 'mud' && totalSpeed > 5) {
    car.grime = Math.min(1, car.grime + dt * 0.09);
  } else if ((car.surface === 'dirt' || car.surface === 'gravel') && totalSpeed > 8) {
    car.grime = Math.min(1, car.grime + dt * 0.035);
  } else if (weather === 'rain' && car.surface === 'asphalt' && totalSpeed > 15) {
    car.grime = Math.max(0, car.grime - dt * 0.02);
  } else if (weather === 'dust' && totalSpeed > 5) {
    car.grime = Math.min(1, car.grime + dt * .075);
  }

  const finalTotalSpeed = Math.hypot(car.vx, car.vz);
  const slipAngle = finalTotalSpeed > 2 ? Math.atan2(finalLateral, Math.abs(finalForward)) : 0;
  car.slipAngle = slipAngle;
  const absSlip = Math.abs(slipAngle);
  const headingDotTrack = nfx * finalProj.tx + nfz * finalProj.tz;
  const usefulDrift =
    absSlip > 0.16 &&
    absSlip < 1.15 &&
    finalForward > 11 &&
    !car.offTrack &&
    headingDotTrack > 0.25;

  car.isDrifting = usefulDrift;
  car.driftScoreThisTick = usefulDrift ? absSlip * finalForward * dt * 12 : 0;

  // Road speed drives engine RPM in the engaged gear, not the other way around.
  const speedAbs = Math.abs(finalForward);
  const engagedGear = car.transmission === 'manual' ? car.manualGear : car.gear;

  let rawRpm = 0.22;
  if (engagedGear < 0) {
    // Neutral free-rev
    rawRpm = 0.22 + input.throttle * 0.74;
  } else if (engagedGear === 0) {
    // Reverse ratio
    rawRpm = 0.26 + (speedAbs / 18) * 0.68;
  } else {
    const redlineSpeed = engagedGear === 6 ? Math.max(gearThresholds[5] + 5, stats.topSpeed * 1.18) : gearThresholds[engagedGear];
    rawRpm = Math.max(.22, speedAbs / redlineSpeed * .96);
    if (engagedGear === 1) {
      // The clutch slips briefly at launch, so the engine doesn't fall to idle at lights-out.
      const clutchSlip = Math.max(0, 1 - speedAbs / (redlineSpeed * .85));
      rawRpm = Math.max(rawRpm, .22 + input.throttle * .55 * clutchSlip);
    }
    const wheelspinFlare =
      (!isAsphalt && input.throttle > 0.55 ? 0.07 : 0) +
      (usefulDrift ? 0.08 : 0) +
      car.shiftBlipRpm;
    rawRpm += wheelspinFlare;
  }
  car.gear = engagedGear;
  if (rawRpm >= 0.96 && engagedGear > 0 && engagedGear < 6 && speedAbs >= gearThresholds[engagedGear]) {
    // Rev-limiter bounce near redline
    car.rpmRatio = Math.min(0.99, 0.945 + Math.sin(timeElapsed * 44) * 0.032);
  } else {
    car.rpmRatio = Math.max(0.2, Math.min(0.99, rawRpm));
  }

  if (finalTotalSpeed < 1.0 && (input.throttle > 0.4 || car.offTrack)) {
    car.stuckTimer += dt;
  } else {
    car.stuckTimer = Math.max(0, car.stuckTimer - dt * 2);
  }

  if (finalTotalSpeed > 8 && !car.offTrack && !car.inPitCorridor) {
    addRutWear(track, finalProj.sampleIndex, finalProj.lateralOffset, finalProj.halfWidth, dt * (usefulDrift ? 0.018 : 0.004));
  }

  const tyres = stepTyreStint({
    compound, surface: effectiveSurface, abrasiveness: surfProf.wearMult, paceMode: car.paceMode,
    temperatureC: car.tyreTemperatureC, wetness, speedMs: finalTotalSpeed,
    slipAngle, brakeDemand: input.brake, dt,
  });
  car.tyreTemperatureC = tyres.temperatureC;
  const wearDelta = tyres.wearDelta;

  return { wearDelta, barrierEvents, newDamage: nextDamage };
}

/**
 * 3-sphere capsule collision solver with realistic momentum transfer,
 * offset rotational spin torque, part-damage calculation, and multi-iteration crowd stability.
 */
export function resolveCarCollisions(
  cars: CarPhysicsState[],
  carIds: string[],
  damages: PartDamage[],
  track?: CompiledTrack
): CollisionEvent[] {
  const events: CollisionEvent[] = [];
  const minDist = CAR_HULL_RADIUS * 2;
  const maxReachSq = (2 * CAR_HULL_SPHERES[2] + minDist) ** 2;
  const pairHit = new Set<number>();

  for (let iter = 0; iter < 3; iter++) {
    const displaced = new Set<number>();
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        if (Math.abs(a.y - b.y) > 1.2 || (b.x - a.x) ** 2 + (b.z - a.z) ** 2 >= maxReachSq) continue;
        const massA = getCarById(carIds[i] ?? 'vanguard').massKg;
        const massB = getCarById(carIds[j] ?? 'vanguard').massKg;
        const invMassA = 1 / massA;
        const invMassB = 1 / massB;

        const afx = Math.sin(a.yaw);
        const afz = Math.cos(a.yaw);
        const bfx = Math.sin(b.yaw);
        const bfz = Math.cos(b.yaw);

        // Find deepest overlapping capsule pair
        let bestDist = Infinity;
        let bestNx = 0;
        let bestNz = 0;
        let bestAx = a.x;
        let bestAz = a.z;
        let bestBx = b.x;
        let bestBz = b.z;

        for (const sa of CAR_HULL_SPHERES) {
          const ax = a.x + afx * sa;
          const az = a.z + afz * sa;
          for (const sb of CAR_HULL_SPHERES) {
            const bx = b.x + bfx * sb;
            const bz = b.z + bfz * sb;
            const dx = bx - ax;
            const dz = bz - az;
            const d = Math.hypot(dx, dz);
            if (d < bestDist) {
              bestDist = d;
              if (d > 0.0005) {
                bestNx = dx / d;
                bestNz = dz / d;
              } else {
                bestNx = 1;
                bestNz = 0;
              }
              bestAx = ax;
              bestAz = az;
              bestBx = bx;
              bestBz = bz;
            }
          }
        }

        if (bestDist < minDist) {
          const overlap = minDist - bestDist;
          const totalInv = invMassA + invMassB;
          const sepFactor = 0.85;
          const pushA = overlap * sepFactor * (invMassA / totalInv);
          const pushB = overlap * sepFactor * (invMassB / totalInv);

          a.x -= bestNx * pushA;
          a.z -= bestNz * pushA;
          b.x += bestNx * pushB;
          b.z += bestNz * pushB;
          displaced.add(i);
          displaced.add(j);

          const rvx = b.vx - a.vx;
          const rvz = b.vz - a.vz;
          const contactX = (bestAx + bestBx) * 0.5;
          const contactZ = (bestAz + bestBz) * 0.5;
          const leverA = (contactZ - a.z) * bestNx - (contactX - a.x) * bestNz;
          const leverB = (contactZ - b.z) * bestNx - (contactX - b.x) * bestNz;
          const velAlongNormal = rvx * bestNx + rvz * bestNz + b.angularVel * leverB - a.angularVel * leverA;

          if (velAlongNormal < 0) {
            const relImpactSpeed = -velAlongNormal;
            // Low restitution for light side scrapes so crowded packs never vibrate or launch
            const restitution = relImpactSpeed < 2.6 ? 0.035 : 0.16;
            const invInertiaA = invMassA / 2.2;
            const invInertiaB = invMassB / 2.2;
            const effectiveMass = totalInv + leverA * leverA * invInertiaA + leverB * leverB * invInertiaB;
            const jScalar = (-(1 + restitution) * velAlongNormal) / effectiveMass;
            const ix = jScalar * bestNx;
            const iz = jScalar * bestNz;

            a.vx -= ix * invMassA;
            a.vz -= iz * invMassA;
            b.vx += ix * invMassB;
            b.vz += iz * invMassB;

            // Use the same lever in the rotational response as in the effective contact mass.
            const dYawA = Math.max(-2.6, Math.min(2.6, -leverA * jScalar * invInertiaA));
            const dYawB = Math.max(-2.6, Math.min(2.6, leverB * jScalar * invInertiaB));
            a.angularVel = Math.max(-5.5, Math.min(5.5, a.angularVel + dYawA));
            b.angularVel = Math.max(-5.5, Math.min(5.5, b.angularVel + dYawB));

            // Friction along contact tangent (sideswipe drag)
            const tx = -bestNz;
            const tz = bestNx;
            const vt = rvx * tx + rvz * tz;
            const maxFriction = 0.26 * jScalar;
            const frictionJ = Math.max(-maxFriction, Math.min(maxFriction, (-0.16 * vt) / totalInv));
            a.vx -= frictionJ * tx * invMassA;
            a.vz -= frictionJ * tz * invMassA;
            b.vx += frictionJ * tx * invMassB;
            b.vz += frictionJ * tz * invMassB;

            const pairKey = i * cars.length + j;
            if (!pairHit.has(pairKey) && relImpactSpeed > 1.8) {
              pairHit.add(pairKey);
              const severity = Math.min(1, relImpactSpeed / 22);
              const frontA = Math.abs(afx * bestNx + afz * bestNz);
              const frontB = Math.abs(bfx * bestNx + bfz * bestNz);
              // Light side scrapes nudge apart cleanly; harder impacts apply damage
              if (severity > 0.24) {
                if (damages[i]) applyImpactDamage(damages[i], severity, frontA, 1 - frontA);
                if (damages[j]) applyImpactDamage(damages[j], severity, frontB, 1 - frontB);
              }

              const headingA = afx * bestNx + afz * bestNz;
              const headingB = bfx * bestNx + bfz * bestNz;
              const rejoining = a.offTrack !== b.offTrack ? (a.offTrack ? a : b) : undefined;
              const rejoinProjection = rejoining?.lastProj;
              const inwardSpeed = rejoining && rejoinProjection ? (rejoining.vx * rejoinProjection.rx + rejoining.vz * rejoinProjection.rz) * -Math.sign(rejoinProjection.lateralOffset) : 0;
              const unsafeRejoinId = inwardSpeed > 2 ? rejoining?.id : undefined;
              const responsibleId = headingA > .78 && headingB > .78 ? a.id : headingA < -.78 && headingB < -.78 ? b.id : undefined;
              events.push({
                type: 'car',
                responsibleId,
                unsafeRejoinId,
                carAId: a.id,
                carBId: b.id,
                x: (bestAx + bestBx) * 0.5,
                y: (a.y + b.y) * 0.5 + 0.45,
                z: (bestAz + bestBz) * 0.5,
                severity,
              });
            }
          }
        }
      }
    }

    if (!displaced.size) break;
    if (track) {
      for (const k of displaced) {
        resolveWallAndObstacleConstraints(
          cars[k],
          track,
          damages[k] ?? { frontWing: 0, suspension: 0, steering: 0 },
          events,
          cars[k].lastProj?.sampleIndex
        );
      }
    }
  }

  return events;
}

type AiCarSetup = Pick<RacerRaceState, 'compound' | 'tyreWear' | 'partDamage'> & { stats: CarBaseStats };
const AI_BRAKING_LOOKAHEAD = [5, 14, 26, 42, 61, 83, 108, 136, 167, 201];
const AI_DIFFICULTY = {
  rookie: { cornering: .70, straight: .80, throttle: .80, braking: .81, gap: 9 },
  pro: { cornering: .93, straight: .95, throttle: .96, braking: .94, gap: 6.8 },
  legend: { cornering: 1.04, straight: 1, throttle: 1, braking: 1, gap: 5.5 },
};

export function computeAiInput(
  car: CarPhysicsState,
  allCars: CarPhysicsState[],
  pitStatuses: Record<string, PitStatus>,
  track: CompiledTrack,
  difficulty: Difficulty,
  paceFactor: number,
  weather: ResolvedWeather,
  needsPit: boolean,
  wetness = weather === 'rain' ? 1 : 0,
  dt = 1 / 60,
  allowPassing = true,
  setup?: AiCarSetup,
  traffic?: ReturnType<typeof captureAiTraffic>,
): ControlInput {
  const proj = car.lastProj ?? projectOntoTrack(track, car.x, car.z);
  const pitProj = car.lastPitProj ?? projectOntoPit(track, car.x, car.z, car.pitBayP);
  const myPitStatus = pitStatuses[car.id] ?? 'on_track';
  const skill = AI_DIFFICULTY[difficulty];
  const cornerCommitment = skill.cornering * paceFactor;

  // 1. Full AI pit-lane execution: leave racing line -> speed limit -> queue if box busy -> stop in box -> service -> rejoin!
  const approachingPit =
    needsPit &&
    ((proj.s >= track.spec.pitEntryS - 0.055 && proj.s <= track.spec.pitEntryS + 0.015) ||
      car.inPitCorridor) &&
    myPitStatus !== 'released';
  const activeInPit =
    myPitStatus === 'in_lane' ||
    myPitStatus === 'queueing' ||
    myPitStatus === 'servicing' ||
    myPitStatus === 'released' ||
    (car.inPitCorridor && needsPit);

  if (approachingPit || activeInPit) {
    if (myPitStatus === 'servicing') {
      return { throttle: 0, brake: 0, steer: 0, handbrake: false };
    }

    // Check if another car is currently servicing or queueing ahead in the box
    const anotherCarBusyInBox = allCars.some(
      (other) =>
        other.id !== car.id &&
        Math.abs((other.pitBayP ?? track.spec.pitBoxProgress) - (car.pitBayP ?? track.spec.pitBoxProgress)) < .035 &&
        (pitStatuses[other.id] === 'servicing' ||
          (other.inPitCorridor && other.pitLaneP > pitProj.p && other.pitLaneP <= pitProj.boxP + 0.08))
    );

    const lookAheadP =
      myPitStatus === 'released'
        ? Math.min(1, pitProj.p + 0.1)
        : Math.min(1, Math.max(0.06, pitProj.p + 0.08));
    const targetSample = getPitPointAtP(track, lookAheadP);
    const side = car.pitBayP === undefined || !car.inPitCorridor || pitProj.p <= .16 || pitProj.p >= .83 ? 0
      : myPitStatus !== 'released' && !anotherCarBusyInBox && Math.abs(pitProj.boxP - pitProj.p) < .09
        ? TEAM_SERVICE_LATERAL : PIT_FAST_LANE_LATERAL;
    const dx = targetSample.x + targetSample.rx * side - car.x;
    const dz = targetSample.z + targetSample.rz * side - car.z;
    const targetYaw = Math.atan2(dx, dz);
    let yawErr = targetYaw - car.yaw;
    while (yawErr > Math.PI) yawErr -= Math.PI * 2;
    while (yawErr < -Math.PI) yawErr += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, yawErr * 2.2));

    const speed = Math.hypot(car.vx, car.vz);
    let limitMs = (track.spec.pitSpeedLimitKmh - 6) / 3.6;
    if (car.inPitCorridor) {
      for (const other of allCars) {
        if (other.id === car.id || !other.lastPitProj?.inPitCorridor || other.pitLaneP <= pitProj.p ||
            Math.abs(other.lastPitProj.lateralOffset - side) >= 2.35) continue;
        const distance = Math.hypot(other.x - car.x, other.z - car.z);
        if (distance > 27) continue;
        const gap = distance - 5.7 - speed * .17;
        const leaderSpeed = Math.max(0, other.vx * other.lastPitProj.tx + other.vz * other.lastPitProj.tz);
        limitMs = Math.min(limitMs, Math.max(0, leaderSpeed + gap * .83));
      }
    }

    // Exiting pit lane back onto main track
    if (myPitStatus === 'released') {
      const merge = getPitPointAtP(track, 0.99);
      const mergeBlocked = pitProj.p > 0.87 && allCars.some((other) => {
        if (other === car || other.inPitLane) return false;
        const dx = merge.x - other.x;
        const dz = merge.z - other.z;
        return Math.hypot(dx, dz) < 16 + Math.hypot(other.vx, other.vz) * .7 && dx * other.vx + dz * other.vz > 2;
      });
      const exitSpeed = mergeBlocked ? Math.min(4, limitMs) : limitMs;
      return {
        throttle: speed < exitSpeed ? 0.78 : 0,
        brake: speed > exitSpeed + 1.2 ? 0.45 : 0,
        steer,
        handbrake: false,
      };
    }

    // Queue cleanly ~12m before box if another car is inside/ahead
    if (anotherCarBusyInBox && pitProj.p >= pitProj.boxP - 0.18 && pitProj.p < pitProj.boxP) {
      const nearestAhead = allCars.reduce((closest, other) => {
        if (other === car || !other.inPitCorridor || other.pitLaneP <= pitProj.p ||
          Math.abs((other.pitBayP ?? track.spec.pitBoxProgress) - (car.pitBayP ?? track.spec.pitBoxProgress)) >= .035) return closest;
        return Math.min(closest, Math.hypot(other.x - car.x, other.z - car.z));
      }, Infinity);
      const hold = nearestAhead < 7 || pitProj.p >= pitProj.boxP - 0.025;
      return {
        throttle: !hold && speed < 3 ? 0.16 : 0,
        brake: speed > (hold ? 0.5 : 4) ? 0.85 : 0,
        steer,
        handbrake: hold && speed < 0.5,
      };
    }

    // Decelerate to a full stop inside the service box without reversing
    const distToBox = Math.hypot(pitProj.boxX - car.x, pitProj.boxZ - car.z);
    if (pitProj.p <= pitProj.boxP + 0.05 && distToBox < 18) {
      const targetStopSpeed = Math.min(limitMs, Math.max(0, (distToBox - 2.2) * 1.1));
      if (pitProj.inPitBox || (car.pitBayP === undefined && distToBox < 3.4)) {
        return { throttle: 0, brake: speed > 0.6 ? 1 : 0, steer, handbrake: true };
      }
      return {
        throttle: speed < targetStopSpeed ? 0.35 : 0,
        brake: speed > targetStopSpeed + 1.2 ? 0.75 : 0,
        steer,
        handbrake: false,
      };
    }

    // Otherwise cruise smoothly down pit entry / pit lane under speed limit
    return {
      throttle: speed < limitMs ? 0.65 : 0,
      brake: speed > limitMs + 1.5 ? 0.72 : 0,
      steer,
      handbrake: false,
    };
  }

  // AI dynamically picks Formula or Rally based on individual transition timing strategy
  const strategyOffsetMeters =
    car.aiModeStrategy === 'early' ? 50 : car.aiModeStrategy === 'entry' ? 18 : -8;
  const modeLookS =
    (((proj.s + strategyOffsetMeters / Math.max(100, track.totalLength)) % 1) + 1) % 1;
  const modeSample = getInterpolatedTrackPoint(track, modeLookS);
  car.targetDrivingMode =
    car.inPitCorridor || modeSample.surface === 'asphalt' ? 'formula' : 'rally';

  const speed = Math.hypot(car.vx, car.vz);
  const stats = setup?.stats ?? getCarById('vanguard').stats;
  const compound = setup?.compound ?? (weather === 'rain' ? 'wet_tread' : 'hybrid_medium');
  const sampleSpacing = track.totalLength / track.samples.length;
  const brakingAccel = Math.min(14, stats.brakingPower * .53) * (1 - wetness * .24) * skill.braking;
  const speedLimit = carSpeedLimit(stats, proj.surface === 'asphalt', car.modeBlend, car) * skill.straight;
  // Driver skill changes corner commitment and how early the driver brakes, not the engine's output.
  let targetSpeed = speedLimit;
  // Back-propagate safe corner and surface speeds through the available braking distance.
  for (const meters of AI_BRAKING_LOOKAHEAD) {
    if (meters > 40 + speed * 2.5) break;
    const sampleIndex = (proj.sampleIndex + Math.round(meters / sampleSpacing)) % track.samples.length;
    const point = track.samples[sampleIndex];
    const grip = computeEffectiveGrip(stats, point.surface, compound, weather, setup?.tyreWear ?? 0, 0, false,
      speed, setup?.partDamage, wetness);
    const cornerSpeed = Math.sqrt(16 * grip * cornerCommitment / Math.max(.0005, Math.abs(point.curvature)));
    const surfaceSpeed = carSpeedLimit(stats, point.surface === 'asphalt', car.modeBlend, car) *
      Math.min(1, Math.sqrt(grip / .86));
    const safeSpeed = Math.min(cornerSpeed, surfaceSpeed);
    targetSpeed = Math.min(targetSpeed, Math.sqrt(safeSpeed ** 2 + 2 * brakingAccel * meters));
  }

  const lookMeters = Math.min(34, 7 + speed * 0.43);
  const look = getInterpolatedTrackPoint(track, proj.s + lookMeters / track.totalLength);
  const lookCurvature = track.samples[(proj.sampleIndex + Math.round(lookMeters / sampleSpacing)) % track.samples.length].curvature;
  const laneLimit = Math.min(proj.halfWidth, look.width * .5) - 2;
  const plan = planAiTraffic({
    car, proj, traffic: traffic ?? captureAiTraffic(track, allCars), trackLength: track.totalLength, speed,
    laneLimit, gap: skill.gap, braking: brakingAccel, dt,
    holdPosition: !allowPassing,
    mayPass: allowPassing && Math.abs(lookCurvature) < .008 && Math.abs(proj.curvature) < .01,
  });
  targetSpeed = Math.min(targetSpeed, plan.speed);
  car.aiLineOffset += (plan.lane - car.aiLineOffset) * (1 - Math.exp(-2.6 * dt));
  const targetYaw = Math.atan2(look.x + look.rx * car.aiLineOffset - car.x, look.z + look.rz * car.aiLineOffset - car.z);
  const yawError = targetYaw - car.yaw;
  const steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(yawError), Math.cos(yawError)) * 2.05));
  const error = targetSpeed - speed;
  const facingForward = Math.sin(car.yaw) * proj.tx + Math.cos(car.yaw) * proj.tz;
  const throttle = targetSpeed >= speedLimit - .25 ? 1 : Math.min(1, .2 + Math.max(0, error) * .23);
  return {
    throttle: targetSpeed > .35 && error >= -.4 ? Math.min(facingForward < .35 ? .35 : skill.throttle, throttle) : 0,
    brake: Math.min(.98, Math.max(0, (-error - .35) * .145)),
    steer,
    handbrake: false,
  };
}

const SURFACE_CUE_NAMES: Record<SurfaceType, string> = {
  asphalt: 'ASPHALT',
  dirt: 'RED CLAY',
  gravel: 'GRAVEL',
  mud: 'WET MUD',
};

/**
 * Evaluates upcoming surface transitions and Formula / Rally cockpit mode assist state.
 * - manual: no prompts or automatic changes
 * - suggested: flags upcoming/mismatched surface transitions and waits for driver confirmation
 * - automatic: confirms surface changes over 0.40s before switching and honors manual overrides
 */
export function evaluateModeAssist(
  car: CarPhysicsState,
  track: CompiledTrack,
  modeAssist: ModeAssistSetting,
  dt: number
): { suggestedMode: DrivingMode | null; upcomingCue: string | null } {
  const proj = car.lastProj ?? projectOntoTrack(track, car.x, car.z);
  const aheadDistMeters = 58;
  const aheadS = (proj.s + aheadDistMeters / Math.max(100, track.totalLength)) % 1;
  const ahead2S = (proj.s + (aheadDistMeters + 24) / Math.max(100, track.totalLength)) % 1;
  const aheadPt = getInterpolatedTrackPoint(track, aheadS);
  const ahead2Pt = getInterpolatedTrackPoint(track, ahead2S);
  const aheadTurn = Math.abs(
    Math.atan2(aheadPt.tx * ahead2Pt.tz - aheadPt.tz * ahead2Pt.tx, aheadPt.tx * ahead2Pt.tx + aheadPt.tz * ahead2Pt.tz)
  );

  let upcomingCue: string | null = null;
  if (!car.inPitCorridor && aheadPt.surface !== proj.surface) {
    upcomingCue = `${SURFACE_CUE_NAMES[aheadPt.surface]} AHEAD`;
  } else if (!car.inPitCorridor && aheadTurn > 0.34) {
    upcomingCue = aheadPt.surface === 'asphalt' ? 'BRAKING ZONE AHEAD' : 'LOOSE HAIRPIN AHEAD';
  }

  const currentIdeal: DrivingMode =
    car.inPitCorridor || proj.surface === 'asphalt' ? 'formula' : 'rally';
  const aheadIdeal: DrivingMode =
    car.inPitCorridor || aheadPt.surface === 'asphalt' ? 'formula' : 'rally';

  if (modeAssist === 'manual') {
    car.autoModeConfirmTimer = 0;
    car.autoModeCandidate = null;
    return { suggestedMode: null, upcomingCue };
  }

  if (modeAssist === 'suggested') {
    car.autoModeConfirmTimer = 0;
    car.autoModeCandidate = null;
    if (car.targetDrivingMode !== currentIdeal) {
      return { suggestedMode: currentIdeal, upcomingCue };
    }
    if (!car.inPitCorridor && aheadPt.surface !== proj.surface && car.targetDrivingMode !== aheadIdeal) {
      return { suggestedMode: aheadIdeal, upcomingCue };
    }
    return { suggestedMode: null, upcomingCue };
  }

  // Automatic assist with 0.40s confirmation delay + manual override cooldown
  car.manualOverrideCooldown = Math.max(0, car.manualOverrideCooldown - dt);
  if (car.manualOverrideCooldown > 0) {
    car.autoModeConfirmTimer = 0;
    car.autoModeCandidate = null;
    return { suggestedMode: null, upcomingCue };
  }

  if (currentIdeal !== car.targetDrivingMode) {
    if (car.autoModeCandidate === currentIdeal) {
      car.autoModeConfirmTimer += dt;
      if (car.autoModeConfirmTimer >= 0.4) {
        car.targetDrivingMode = currentIdeal;
        car.autoModeConfirmTimer = 0;
        car.autoModeCandidate = null;
      }
    } else {
      car.autoModeCandidate = currentIdeal;
      car.autoModeConfirmTimer = dt;
    }
  } else {
    car.autoModeConfirmTimer = 0;
    car.autoModeCandidate = null;
  }

  return { suggestedMode: null, upcomingCue };
}
