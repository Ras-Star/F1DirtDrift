import { serviceCar } from './weekendStock';
import { minimumStops, missedStopSeconds } from './stopRules';
import { rallyFinishFraction, RALLY_SERVICE_START_S, RALLY_SERVICE_END_S, RALLY_SERVICE_SECONDS } from './rallyRoute';
export { RALLY_FINISH_S } from './rallyRoute';
import { structuralFailure } from './raceDecisions';
import { AI_RIVAL_PROFILES, getCarById } from '../data/cars';
import { getVenueRules } from '../data/venueRules';
import { getVenueDesign } from '../data/venueDesign';
import { freshTyreTemperature } from './tyres';
import { normalizeDriverName } from '../data/driverProfile';
import {
  ChampionshipStanding,
  ClassificationRow,
  Difficulty,
  PenaltyRecord,
  RaceMode,
  RaceResultSummary,
  RacerRaceState,
  ResolvedWeather,
  TutorialLesson,
  TyreCompound,
} from '../types/game';
import { aggregateDamage, CarPhysicsState, createInitialCarPhysics } from './physics';
import { CompiledTrack, computeTrackForwardDelta, getInterpolatedTrackPoint, getPitPointAtP, PIT_FAST_LANE_LATERAL, projectOntoPit, projectOntoTrack } from './trackMath';

// A shared distance keeps the field in grid order, including through the last corner.
export function advanceFormation(distance: number, speed: number, length: number, dt: number) {
  const remaining = Math.max(0, length - distance);
  const nextSpeed = Math.min(23, speed + 4 * dt, Math.sqrt(8 * remaining));
  const nextDistance = Math.min(length, distance + (speed + nextSpeed) * .5 * dt);
  return { distance: nextDistance, speed: nextDistance === length ? 0 : nextSpeed };
}

export const RALLY_START_DISTANCE = 12;

export interface HybridPracticeState {
  active: boolean;
  sectorTimesMs: [number | null, number | null, number | null];
  bestSectorTimesMs: [number | null, number | null, number | null];
  runStartMs: number;
  currentSectorIdx: 0 | 1 | 2;
  completedRuns: number;
  lastRunTotalMs: number | null;
  bestRunTotalMs: number | null;
  runComplete: boolean;
}

export interface RaceSessionRules {
  ledger?: import('./weekendStock').ServiceLedger;
  mode: RaceMode;
  rallyStage: boolean;
  rallyPowerStage?: boolean;
  tutorialLesson?: TutorialLesson;
  totalLaps: number;
  difficulty: Difficulty;
  weather: ResolvedWeather;
  racers: RacerRaceState[];
  pitStopsByRacer: Record<string, number>;
  pitSpeedPenalizedThisVisit: Record<string, boolean>;
  countdownTimer: number; // starts at 3.5 -> 0 -> lights out
  countdownLights: number; // 0..5, -1 when racing
  jumpStartChecked: boolean;
  raceElapsedMs: number;
  checkeredFlagMs: number | null;
  countdownDuration?: number;
  practice: HybridPracticeState | null;
  activeNotice: { text: string; tone: 'info' | 'warn' | 'penalty' | 'good'; ttl: number } | null;
}

export function createInitialRaceRules(
  track: CompiledTrack,
  mode: RaceMode,
  playerCarId: string,
  playerLiveryId: string,
  totalLaps: number,
  difficulty: Difficulty,
  weather: ResolvedWeather,
  tutorialLesson?: TutorialLesson,
  startingCompound?: TyreCompound,
  driverName?: string,
  championshipGrid?: ChampionshipStanding[],
  rallyStage = false
): { rules: RaceSessionRules; physicsCars: CarPhysicsState[] } {
  const defaultCompound: TyreCompound =
    startingCompound ?? (weather === 'rain' ? 'wet_tread' : 'hybrid_medium');
  const racers: RacerRaceState[] = [];
  const physicsCars: CarPhysicsState[] = [];
  const isHybridPractice = mode === 'tutorial' && tutorialLesson === 'hybrid_practice';
  const playerName = normalizeDriverName(driverName);

  const gridList: Array<{
    id: string;
    name: string;
    isPlayer: boolean;
    carId: string;
    liveryId: string;
    teamId?: string;
    raceNumber?: string;
  }> =
    (mode === 'championship' || mode === 'time_trial') && championshipGrid?.length
      ? championshipGrid.map((driver, gridIndex) => ({
          id: driver.racerId,
          name: driver.isPlayer ? playerName : driver.name,
          isPlayer: driver.isPlayer,
          carId: driver.isPlayer ? playerCarId : driver.carId,
          liveryId: driver.isPlayer || driver.teamId === 'player_team' ? playerLiveryId : driver.liveryId,
          teamId: driver.teamId,
          raceNumber: driver.raceNumber ?? String(11 + gridIndex * 3),
        }))
      : mode === 'time_trial' || mode === 'free_run' || mode === 'tutorial'
      ? [
          {
            id: 'player',
            name: playerName,
            isPlayer: true,
            carId: playerCarId,
            liveryId: playerLiveryId,
          },
        ]
      : [
          ...AI_RIVAL_PROFILES.map((ai) => ({
            id: ai.id,
            name: ai.name,
            isPlayer: false,
            carId: ai.carId,
            liveryId: ai.liveryId,
            teamId: ai.liveryId,
            raceNumber: String(11 + AI_RIVAL_PROFILES.indexOf(ai) * 3),
          })),
          {
            id: 'player',
            name: playerName,
            isPlayer: true,
            carId: playerCarId,
            liveryId: playerLiveryId,
            teamId: 'player_team',
            raceNumber: '71',
          },
        ];

  const startStyle = getVenueRules(track.spec.id).start;
  const competitive = mode === 'championship' || mode === 'quick_race';
  const rallyStart = competitive && (startStyle === 'marshal' || rallyStage);
  const gridSpacing = rallyStart ? 11 : 9.5;
  const countdownDuration = mode === 'tutorial' || mode === 'free_run' ? 0.5
    : mode === 'time_trial' ? 1.25 : startStyle === 'marshal' ? 2.8 : startStyle === 'tower' ? 4.15 : 3.6;
  const strategies: Array<'early' | 'entry' | 'late'> = ['early', 'entry', 'late'];

  gridList.forEach((entry, gridIndex) => {
    // Staggered F1-style 2-column grid behind start line (s = 0.992 backwards),
    // or ahead of Pit Entry for Pit Strategy tutorial,
    // or Asphalt approach before Clay/Gravel transition for Hybrid Practice
    const row = rallyStage ? gridIndex : Math.floor(gridIndex / 2);
    const col = gridIndex % 2;
    const backDist = rallyStage ? RALLY_START_DISTANCE + row * 18 : 10 + row * gridSpacing + (rallyStart ? col * 3 : 0);
    const firstDrive = mode === 'tutorial' && tutorialLesson === 'first_drive';
    const gridS =
      mode === 'tutorial' && tutorialLesson === 'pitting'
        ? (((track.spec.pitEntryS - 0.06) % 1) + 1) % 1
        : firstDrive
          ? 0.023
          : isHybridPractice
          ? 0.08
          : (((1 - backDist / track.totalLength) % 1) + 1) % 1;
    const pt = getInterpolatedTrackPoint(track, gridS);
    const latOffset =
      mode === 'tutorial' && (tutorialLesson === 'pitting' || tutorialLesson === 'hybrid_practice' || firstDrive)
        ? tutorialLesson === 'pitting'
          ? 2.2
          : 0
        : rallyStage ? 0 : col === 0
          ? (rallyStart ? -2.35 : -3.1)
          : (rallyStart ? 2.35 : 3.1);
    const x = pt.x + pt.rx * latOffset;
    const z = pt.z + pt.rz * latOffset;

    racers.push({
      id: entry.id,
      name: entry.name,
      raceNumber: entry.raceNumber,
      isPlayer: entry.isPlayer,
      carId: entry.carId,
      liveryId: entry.liveryId,
      teamId: entry.teamId,
      stageStartOffsetMs: rallyStage ? gridIndex * 2000 : 0,
      stageReleased: false,
      lap: 1,
      completedLaps: 0,
      nextCheckpoint: isHybridPractice ? 0 : 0,
      lastValidCheckpoint: -1,
      lastValidS: gridS,
      splineS: gridS,
      totalProgress: isHybridPractice || firstDrive ? gridS : gridS - 1,
      finished: false,
      rawFinishTimeMs: null,
      currentLapStartMs: 0,
      lastLapMs: null,
      bestLapMs: null,
      sectorTimesMs: [null, null, null],
      currentSector: 0,
      cutWarnings: 0,
      penalties: [],
      penaltySeconds: 0,
      pitServedPenaltySeconds: 0,
      pitServicePenaltySeconds: 0,
      wrongWay: false,
      offTrack: false,
      pitStatus: 'on_track',
      pitTimer: 0,
      pitTargetCompound: defaultCompound,
      pitServiceDuration: 0,
      pitServiceCompound: null,
      pitServiceWing: false,
      pitMissedNotified: false,
      compound: defaultCompound,
      tyreWear: 0,
      damage: 0,
      partDamage: { frontWing: 0, suspension: 0, steering: 0 },
      driftScore: 0,
      isDrifting: false,
      driftDuration: 0,
      cleanRace: true,
      drivingMode: 'formula',
      aiModeStrategy: strategies[gridIndex % strategies.length],
    });

    const physics = createInitialCarPhysics(entry.id, entry.isPlayer, x, pt.y, z, pt.yaw, gridIndex);
    physics.tyreTemperatureC = freshTyreTemperature(defaultCompound);
    physics.aiLineOffset = physics.aiGridLane = latOffset;
    physics.aiGridDistance = gridList.length > 1 && !rallyStage ? 78 : 0;
    physicsCars.push(physics);
  });

  return {
    rules: {
      mode,
      rallyStage,
      tutorialLesson,
      totalLaps,
      difficulty,
      weather,
      racers,
      pitStopsByRacer: {},
      pitSpeedPenalizedThisVisit: {},
      countdownTimer: countdownDuration,
      countdownDuration,
      countdownLights: mode === 'tutorial' || mode === 'free_run' ? 1 : 0,
      jumpStartChecked: false,
      raceElapsedMs: 0,
      checkeredFlagMs: null,
      practice: isHybridPractice
        ? {
            active: true,
            sectorTimesMs: [null, null, null],
            bestSectorTimesMs: [null, null, null],
            runStartMs: 0,
            currentSectorIdx: 0,
            completedRuns: 0,
            lastRunTotalMs: null,
            bestRunTotalMs: null,
            runComplete: false,
          }
        : null,
      activeNotice: null,
    },
    physicsCars,
  };
}

export function resetHybridPracticeRun(
  rules: RaceSessionRules,
  track: CompiledTrack,
  phys: CarPhysicsState
): void {
  if (!rules.practice) return;
  const startS = 0.08;
  const pt = getInterpolatedTrackPoint(track, startS);
  phys.x = pt.x;
  phys.y = pt.y;
  phys.z = pt.z;
  phys.vx = 0;
  phys.vz = 0;
  phys.speed = 0;
  phys.yaw = pt.yaw;
  phys.angularVel = 0;
  phys.steerAngle = 0;
  phys.targetDrivingMode = 'formula';
  phys.modeBlend = 0;
  phys.offTrack = false;
  phys.stuckTimer = 0;

  const player = rules.racers.find((r) => r.isPlayer);
  if (player) {
    player.splineS = startS;
    player.lastValidS = startS;
    player.totalProgress = startS;
    player.nextCheckpoint = 0;
    player.tyreWear = 0;
    player.partDamage = { frontWing: 0, suspension: 0, steering: 0 };
    player.damage = 0;
    player.drivingMode = 'formula';
    player.wrongWay = false;
  }

  rules.practice.sectorTimesMs = [null, null, null];
  rules.practice.currentSectorIdx = 0;
  rules.practice.runStartMs = rules.raceElapsedMs;
  rules.practice.runComplete = false;
  rules.activeNotice = {
    text: 'HYBRID PRACTICE RESET — FORMULA MODE ON ASPHALT',
    tone: 'info',
    ttl: 2.2,
  };
}

function checkCompulsoryStops(rules: RaceSessionRules, racer: RacerRaceState) {
  if (rules.mode !== 'championship' || rules.rallyStage || racer.retirement) return;
  const missed = minimumStops(rules.totalLaps) - (rules.pitStopsByRacer[racer.id] ?? 0);
  if (missed > 0) applyPenalty(rules,racer,'stewards','Missed compulsory service: ' + missed,missed * missedStopSeconds);
}

export function applyPenalty(
  rules: RaceSessionRules,
  racer: RacerRaceState,
  reason: PenaltyRecord['reason'],
  label: string,
  seconds: number
): void {
  const rec: PenaltyRecord = {
    id: `${reason}_${Date.now()}_${racer.penalties.length}`,
    reason,
    label,
    seconds,
    lap: racer.lap,
    timestamp: rules.raceElapsedMs,
  };
  racer.penalties.push(rec);
  racer.penaltySeconds += seconds;
  racer.cleanRace = false;

  if (racer.isPlayer) {
    rules.activeNotice = {
      text: `+${seconds}s PENALTY: ${label}`,
      tone: 'penalty',
      ttl: 3.4,
    };
  }
}

export function stepRaceRules(
  rules: RaceSessionRules,
  track: CompiledTrack,
  physicsCars: CarPhysicsState[],
  dt: number,
  playerHoldingThrottleDuringCountdown: boolean
): {
  lightsOutJustHappened: boolean;
  playerFinishedJustNow: boolean;
  checkpointBeep: boolean;
  pitEvent: 'entered' | 'servicing' | 'released' | null;
} {
  let lightsOutJustHappened = false;
  let playerFinishedJustNow = false;
  let checkpointBeep = false;
  let pitEvent: 'entered' | 'servicing' | 'released' | null = null;

  if (rules.activeNotice) {
    rules.activeNotice.ttl -= dt;
    if (rules.activeNotice.ttl <= 0) rules.activeNotice = null;
  }

  // Countdown progression
  if (rules.countdownLights >= 0) {
    rules.countdownTimer -= dt;
    const duration = rules.countdownDuration ?? 3.6;
    const elapsedLights = Math.max(0, duration - rules.countdownTimer);
    rules.countdownLights = Math.min(5, Math.floor(elapsedLights / (duration * 0.172)) + 1);

    const player = rules.racers.find((r) => r.isPlayer);
    if (
      player &&
      !rules.jumpStartChecked &&
      rules.countdownLights >= 2 &&
      rules.countdownTimer > 0.12 &&
      playerHoldingThrottleDuringCountdown &&
      !rules.rallyStage &&
      (rules.mode === 'quick_race' || rules.mode === 'championship')
    ) {
      rules.jumpStartChecked = true;
      applyPenalty(rules, player, 'jump_start', 'Jump Start', 5);
    }

    if (rules.countdownTimer <= 0) {
      rules.countdownLights = -1;
      lightsOutJustHappened = true;
      if (rules.practice) {
        rules.practice.runStartMs = 0;
      }
      rules.activeNotice = {
        text: rules.practice ? 'HYBRID PRACTICE — PUSH & SWITCH ON ENTRY' : 'LIGHTS OUT — GO!',
        tone: 'good',
        ttl: 1.8,
      };
    }
    return { lightsOutJustHappened, playerFinishedJustNow, checkpointBeep, pitEvent };
  }

  rules.raceElapsedMs += dt * 1000;
  const stageFinish = rallyFinishFraction(track.spec);
  const cpFractions = rules.rallyStage
    ? track.spec.checkpointFractions.filter((fraction) => fraction < stageFinish)
    : track.spec.checkpointFractions;
  const circuitRace = !rules.rallyStage && (rules.mode === 'quick_race' || rules.mode === 'championship');
  const lapCrossings: Array<{ racer: RacerRaceState; time: number }> = [];

  for (let i = 0; i < rules.racers.length; i++) {
    const racer = rules.racers[i];
    const phys = physicsCars[i];
    if (!racer || !phys || racer.finished || racer.retirement || (rules.rallyStage && !racer.stageReleased)) continue;

    racer.damage = aggregateDamage(racer.partDamage);
    if (rules.mode === 'quick_race' || rules.mode === 'championship') {
      const structural = structuralFailure(racer.partDamage);
      if (structural && (structural.critical || (phys.inPitBox && Math.abs(phys.speed) < 1.6))) {
        racer.retirement = structural.reason;
        racer.cleanRace = false;
        racer.pitStatus = 'on_track';
        racer.rawFinishTimeMs = null;
        phys.vx = phys.vz = phys.speed = phys.angularVel = 0;
        if (racer.isPlayer) playerFinishedJustNow = true;
        continue;
      }
    }
    racer.drivingMode = phys.modeBlend >= 0.5 ? 'rally' : 'formula';

    const proj = phys.lastProj;
    if (!proj) continue;

    const prevS = racer.splineS;
    const newS = proj.s;
    const forwardDelta = computeTrackForwardDelta(prevS, newS);
    racer.splineS = newS;

    // Hybrid Practice 3-Sector Timing (S1: Asphalt -> Loose, S2: Loose Clay/Gravel -> Asphalt, S3: Asphalt -> Start/Finish)
    if (racer.isPlayer && rules.practice && !rules.practice.runComplete) {
      const pState = rules.practice;
      const runElapsed = Math.max(0, rules.raceElapsedMs - pState.runStartMs);
      if (pState.currentSectorIdx === 0 && newS >= 0.22 && newS < 0.85) {
        pState.sectorTimesMs[0] = Math.round(runElapsed);
        if (pState.bestSectorTimesMs[0] === null || runElapsed < pState.bestSectorTimesMs[0]) {
          pState.bestSectorTimesMs[0] = Math.round(runElapsed);
        }
        pState.currentSectorIdx = 1;
      } else if (pState.currentSectorIdx === 1 && newS >= 0.87) {
        const s1 = pState.sectorTimesMs[0] ?? 0;
        const s2 = Math.round(Math.max(0, runElapsed - s1));
        pState.sectorTimesMs[1] = s2;
        if (pState.bestSectorTimesMs[1] === null || s2 < pState.bestSectorTimesMs[1]) {
          pState.bestSectorTimesMs[1] = s2;
        }
        pState.currentSectorIdx = 2;
      } else if (pState.currentSectorIdx === 2 && prevS > 0.85 && newS < 0.15 && forwardDelta > 0) {
        const s1 = pState.sectorTimesMs[0] ?? 0;
        const s2 = pState.sectorTimesMs[1] ?? 0;
        const s3 = Math.round(Math.max(0, runElapsed - s1 - s2));
        const total = Math.round(runElapsed);
        pState.sectorTimesMs[2] = s3;
        if (pState.bestSectorTimesMs[2] === null || s3 < pState.bestSectorTimesMs[2]) {
          pState.bestSectorTimesMs[2] = s3;
        }
        pState.lastRunTotalMs = total;
        if (pState.bestRunTotalMs === null || total < pState.bestRunTotalMs) {
          pState.bestRunTotalMs = total;
        }
        pState.completedRuns += 1;
        pState.runComplete = true;
        rules.activeNotice = {
          text: `PRACTICE RUN COMPLETE (${(total / 1000).toFixed(2)}s) — REPEAT ANYTIME`,
          tone: 'good',
          ttl: 3.2,
        };
      }
    }

    // Heading wrong-way check
    const fx = Math.sin(phys.yaw);
    const fz = Math.cos(phys.yaw);
    const dirDot = fx * proj.tx + fz * proj.tz;
    racer.wrongWay = !phys.inPitCorridor && dirDot < -0.35 && Math.hypot(phys.vx, phys.vz) > 4.5;
    racer.offTrack = phys.offTrack;
    if (racer.isPlayer && !phys.offTrack && !phys.inPitCorridor && dirDot > .4 && forwardDelta >= 0 && forwardDelta < .02) {
      phys.safeTrackS = newS;
    }

    // Drift tracking
    racer.isDrifting = phys.isDrifting;
    if (phys.isDrifting) {
      racer.driftDuration += dt;
      racer.driftScore += phys.driftScoreThisTick;
    }

    // Track limits & shortcut enforcement
    if (racer.offTrack && Math.hypot(phys.vx, phys.vz) > 12 && !phys.inPitCorridor) {
      const cuttingCorner =
        (proj.curvature > 0.012 && proj.lateralOffset > proj.halfWidth + 1.5) ||
        (proj.curvature < -0.012 && proj.lateralOffset < -(proj.halfWidth + 1.5));
      if (cuttingCorner && forwardDelta > 0.002) {
        if (racer.isPlayer && (!rules.activeNotice || rules.activeNotice.ttl < 1.2)) {
          racer.cutWarnings += 1;
          if (racer.cutWarnings <= 2) {
            rules.activeNotice = {
              text: `TRACK LIMITS WARNING (${racer.cutWarnings}/2)`,
              tone: 'warn',
              ttl: 2.4,
            };
          } else {
            applyPenalty(rules, racer, 'track_cut', 'Repeated Track Limits Cut', 3);
          }
        }
      }
    }

    // Ordered checkpoint validation (legal lap progress preserved through pit lane too)
    if (racer.nextCheckpoint < cpFractions.length) {
      const targetCp = cpFractions[racer.nextCheckpoint];
      const distToCp = computeTrackForwardDelta(targetCp, newS);
      if (distToCp >= 0 && distToCp < 0.14 && forwardDelta > -0.02) {
        racer.lastValidCheckpoint = racer.nextCheckpoint;
        racer.lastValidS = targetCp;
        racer.nextCheckpoint += 1;
        if (racer.isPlayer) checkpointBeep = true;
      } else if (
        racer.nextCheckpoint + 1 < cpFractions.length &&
        computeTrackForwardDelta(cpFractions[racer.nextCheckpoint + 1], newS) >= 0 &&
        computeTrackForwardDelta(cpFractions[racer.nextCheckpoint + 1], newS) < 0.09
      ) {
        racer.nextCheckpoint += 2;
        racer.lastValidCheckpoint = racer.nextCheckpoint - 1;
        racer.lastValidS = cpFractions[racer.lastValidCheckpoint];
        if (racer.isPlayer) {
          applyPenalty(rules, racer, 'track_cut', 'Major Corner Shortcut', 10);
        }
      }
    }

    // Sector timing
    const [s1End, s2End] = track.spec.sectorFractions;
    if (racer.currentSector === 0 && newS >= s1End && newS < s2End) {
      racer.sectorTimesMs[0] = rules.raceElapsedMs - racer.currentLapStartMs;
      racer.currentSector = 1;
    } else if (racer.currentSector === 1 && newS >= s2End) {
      const s1 = racer.sectorTimesMs[0] ?? 0;
      racer.sectorTimesMs[1] = rules.raceElapsedMs - racer.currentLapStartMs - s1;
      racer.currentSector = 2;
    }

    if (rules.rallyStage && prevS < stageFinish && newS >= stageFinish &&
        forwardDelta > 0 && newS - prevS < .02 && !phys.offTrack &&
        racer.nextCheckpoint >= cpFractions.length) {
      const crossingMs = rules.raceElapsedMs - dt * 1000 * (newS - stageFinish) / forwardDelta;
      const stageMs = Math.max(0, crossingMs - (racer.stageStartOffsetMs ?? 0));
      racer.lastLapMs = racer.bestLapMs = racer.rawFinishTimeMs = stageMs;
      racer.completedLaps = 1;
      racer.totalProgress = 1;
      racer.finished = true;
      if (racer.isPlayer) playerFinishedJustNow = true;
      continue;
    }

    // Start/finish crossing detection (works cleanly on track or via pit lane)
    if (prevS > 0.85 && newS < 0.15 && forwardDelta > 0) {
      const crossingMs = rules.raceElapsedMs - dt * 1000 * Math.min(1, newS / forwardDelta);
      if (racer.totalProgress < 0) {
        racer.totalProgress = newS;
        if (!rules.rallyStage) racer.currentLapStartMs = crossingMs;
      } else if (!rules.rallyStage && racer.nextCheckpoint >= cpFractions.length) {
        const lapMs = crossingMs - racer.currentLapStartMs;
        racer.lastLapMs = lapMs;
        if (racer.bestLapMs === null || lapMs < racer.bestLapMs) {
          racer.bestLapMs = lapMs;
        }
        racer.completedLaps += 1;
        if (circuitRace) lapCrossings.push({ racer, time: crossingMs });
        racer.currentLapStartMs = crossingMs;
        racer.nextCheckpoint = 0;
        racer.currentSector = 0;
        racer.sectorTimesMs = [null, null, null];

        if (racer.completedLaps >= rules.totalLaps && rules.mode !== 'time_trial' && rules.mode !== 'free_run') {
          checkCompulsoryStops(rules, racer);
          racer.finished = true;
          racer.rawFinishTimeMs = Math.max(0, crossingMs);
          if (circuitRace) rules.checkeredFlagMs = Math.min(rules.checkeredFlagMs ?? crossingMs, crossingMs);
          if (racer.isPlayer) playerFinishedJustNow = true;
        } else {
          racer.lap = racer.completedLaps + 1;
          if (racer.isPlayer) {
            rules.activeNotice = {
              text:
                rules.mode === 'free_run' || rules.mode === 'time_trial'
                  ? `LAP ${racer.lap}`
                  : racer.lap === rules.totalLaps
                  ? 'FINAL LAP'
                  : `LAP ${racer.lap} / ${rules.totalLaps}`,
              tone: 'info',
              ttl: 2.2,
            };
          }
        }
      } else {
        if (!rules.rallyStage) racer.currentLapStartMs = crossingMs;
        racer.nextCheckpoint = 0;
        racer.currentSector = 0;
        racer.sectorTimesMs = [null, null, null];
        if (racer.isPlayer) rules.activeNotice = {
          text: 'INVALID LAP — MISSED CHECKPOINT',
          tone: 'warn',
          ttl: 2.5,
        };
      }
    }

    // Update monotonic progress for live race standings
    if (racer.totalProgress >= 0) {
      const effectiveS =
        newS > 0.88 && racer.nextCheckpoint === 0 && racer.completedLaps === 0
          ? newS - 1
          : newS;
      racer.totalProgress = racer.completedLaps + Math.max(0, effectiveS);
    } else if (newS < 0.2) {
      racer.totalProgress = newS;
    }

    if (rules.rallyStage) {
      // Dirt Formula uses one optional timed remote service stop, unlike a WRC special stage.
      if (racer.isPlayer && racer.pitStatus === 'requested' && (rules.pitStopsByRacer[racer.id] ?? 0) === 0 &&
          newS >= RALLY_SERVICE_START_S && newS <= RALLY_SERVICE_END_S &&
          proj.lateralOffset <= -proj.halfWidth * .54 && !phys.offTrack && Math.abs(phys.speed) < .55) {
        racer.pitStatus = 'servicing';
        racer.pitServiceCompound = racer.pitTargetCompound;
        racer.pitServiceWing = racer.partDamage.frontWing > .04;
        racer.pitServiceDuration = RALLY_SERVICE_SECONDS;
        racer.pitTimer = RALLY_SERVICE_SECONDS;
        phys.vx = phys.vz = phys.speed = 0;
        pitEvent = 'servicing';
      } else if (racer.pitStatus === 'servicing') {
        racer.pitTimer = Math.max(0, racer.pitTimer - dt);
        if (racer.pitTimer === 0) {
          racer.pitStatus = 'released';
          if (rules.ledger && racer.isPlayer) serviceCar(rules.ledger,racer);
          else {
            racer.compound = racer.pitServiceCompound ?? racer.compound;
            racer.tyreWear = 0;
            racer.partDamage.frontWing = 0;
            racer.partDamage.steering *= .8;
            racer.partDamage.suspension *= .8;
          }
          racer.damage = aggregateDamage(racer.partDamage);
          phys.tyreTemperatureC = freshTyreTemperature(racer.compound);
          rules.pitStopsByRacer[racer.id] = 1;
          pitEvent = 'released';
        }
      }
      continue;
    }

    // Missed pit entry guidance for player
    if (racer.pitStatus === 'requested') {
      if (!phys.inPitCorridor && newS > 0.03 && newS < 0.22 && !racer.pitMissedNotified) {
        racer.pitMissedNotified = true;
        if (racer.isPlayer) {
          rules.activeNotice = {
            text: 'MISSED PIT ENTRY — BOX NEXT LAP',
            tone: 'warn',
            ttl: 3.0,
          };
        }
      } else if (newS > 0.35 && newS < 0.8) {
        racer.pitMissedNotified = false;
      }
    }

    // Physical Pit Lane rules, queueing, stationary service box stop & part repair
    if (phys.inPitLane || (phys.inPitCorridor && phys.pitLaneP > 0.16 && phys.pitLaneP < 0.86)) {
      if (racer.pitStatus === 'on_track' || racer.pitStatus === 'requested') {
        racer.pitStatus = 'in_lane';
        racer.pitMissedNotified = false;
        rules.pitSpeedPenalizedThisVisit[racer.id] = false;
        if (racer.isPlayer) pitEvent = 'entered';
      }

      const speedKmh = Math.hypot(phys.vx, phys.vz) * 3.6;
      if (
        phys.inPitLane &&
        speedKmh > track.spec.pitSpeedLimitKmh + 5 &&
        !rules.pitSpeedPenalizedThisVisit[racer.id]
      ) {
        rules.pitSpeedPenalizedThisVisit[racer.id] = true;
        applyPenalty(rules, racer, 'pit_speed', 'Pit Lane Speeding', 5);
      }

      const anotherCarServicing = rules.racers.some(
        (other) => other.id !== racer.id && other.pitStatus === 'servicing' &&
          Math.abs((other.pitBayP ?? track.pitBoxP) - (racer.pitBayP ?? track.pitBoxP)) < .035
      );

      // AI queuing before occupied pit box
      if (
        !racer.isPlayer &&
        anotherCarServicing &&
        phys.pitLaneP >= (racer.pitBayP ?? track.pitBoxP) - 0.18 &&
        phys.pitLaneP < (racer.pitBayP ?? track.pitBoxP) &&
        (racer.pitStatus === 'in_lane' || racer.pitStatus === 'queueing')
      ) {
        racer.pitStatus = 'queueing';
      } else if (racer.pitStatus === 'queueing' && !anotherCarServicing) {
        racer.pitStatus = 'in_lane';
      }

      // Stationary stop check inside assigned pit service box
      if (phys.inPitBox && (racer.pitStatus === 'in_lane' || racer.pitStatus === 'queueing') && !anotherCarServicing) {
        if (speedKmh < 1.8) {
          racer.pitStatus = 'servicing';
          racer.pitServiceWing = racer.partDamage.frontWing > 0.08 &&
            (!racer.isPlayer || !rules.ledger || rules.ledger.budget-rules.ledger.bill >= Math.ceil(racer.partDamage.frontWing*60));
          racer.pitServiceCompound = racer.pitTargetCompound;
          racer.pitServicePenaltySeconds = racer.penalties
            .filter((penalty) => !penalty.served && (penalty.reason === 'jump_start' || penalty.reason === 'stewards'))
            .reduce((total, penalty) => total + penalty.seconds, 0);
          racer.pitServiceDuration = getVenueDesign(track.spec.id).tyreServiceSeconds * (racer.pitServiceMultiplier ?? 1) +
            (racer.pitServiceWing ? 2.4 : 0) + racer.pitServicePenaltySeconds;
          racer.pitTimer = racer.pitServiceDuration;
          phys.vx = 0;
          phys.vz = 0;
          phys.speed = 0;
          if (racer.isPlayer) {
            pitEvent = 'servicing';
            rules.activeNotice = {
              text: racer.pitServiceWing
                ? 'PIT CREW: TYRES AND FRONT WING'
                : 'PIT CREW: CHANGING TYRES',
              tone: 'info',
              ttl: 2.6,
            };
          }
        } else if (racer.isPlayer && (!rules.activeNotice || rules.activeNotice.ttl < 0.8)) {
          rules.activeNotice = {
            text: 'STOP COMPLETELY IN PIT BOX TO BEGIN SERVICE',
            tone: 'warn',
            ttl: 1.4,
          };
        }
      }

      if (racer.pitStatus === 'servicing') {
        phys.vx = 0;
        phys.vz = 0;
        phys.speed = 0;
        racer.pitTimer -= dt;
        if (racer.pitTimer <= 0) {
          racer.pitTimer = 0;
          racer.pitStatus = 'released';
          if (racer.pitServicePenaltySeconds > 0) {
            for (const penalty of racer.penalties) {
              if (!penalty.served && (penalty.reason === 'jump_start' || penalty.reason === 'stewards')) {
                penalty.served = true;
              }
            }
            racer.pitServedPenaltySeconds += racer.pitServicePenaltySeconds;
            racer.pitServicePenaltySeconds = 0;
          }
          if (rules.ledger && racer.isPlayer) serviceCar(rules.ledger,racer);
          else {
            racer.tyreWear = 0;
            if (racer.pitServiceWing) racer.partDamage.frontWing = 0;
            racer.compound = racer.pitServiceCompound ?? racer.compound;
          }
          racer.damage = aggregateDamage(racer.partDamage);
          phys.tyreTemperatureC = freshTyreTemperature(racer.compound);
          rules.pitStopsByRacer[racer.id] = (rules.pitStopsByRacer[racer.id] ?? 0) + 1;
          if (racer.isPlayer) {
            pitEvent = 'released';
            rules.activeNotice = {
              text: `PIT EXIT — ${racer.compound.replace('_', ' ').toUpperCase()}`,
              tone: 'good',
              ttl: 2.8,
            };
          }
        }
      }
    } else if (!phys.inPitCorridor) {
      if (
        racer.pitStatus === 'in_lane' ||
        racer.pitStatus === 'queueing' ||
        racer.pitStatus === 'released'
      ) {
        racer.pitStatus = 'on_track';
      }
    }
  }

  if (rules.checkeredFlagMs !== null) {
    for (const { racer, time } of lapCrossings) {
      if (racer.finished || racer.retirement || time < rules.checkeredFlagMs) continue;
      checkCompulsoryStops(rules,racer);
      racer.finished = true;
      racer.rawFinishTimeMs = time;
      if (racer.isPlayer) playerFinishedJustNow = true;
    }
  }

  return { lightsOutJustHappened, playerFinishedJustNow, checkpointBeep, pitEvent };
}

export function performManualRecovery(
  rules: RaceSessionRules,
  track: CompiledTrack,
  racer: RacerRaceState,
  phys: CarPhysicsState,
  traffic: readonly CarPhysicsState[] = [],
): boolean {
  const currentPit = projectOntoPit(track, phys.x, phys.z, phys.pitBayP);
  const fromPit = currentPit.inPitCorridor && currentPit.p > .07 && currentPit.p < .96 && racer.pitStatus !== 'on_track';
  // Only use a recent legal location in the same lap. Never back a car across the timing line.
  const validS = phys.safeTrackS ?? racer.lastValidS;
  const referenceS = validS <= racer.splineS ? validS : racer.splineS;
  for (const setback of [0, 8, 18, 34]) {
    const roadS = Math.max(0, referenceS - setback / track.totalLength);
    const point = fromPit ? getPitPointAtP(track, Math.max(.05, currentPit.p - setback / track.pitLength))
      : getInterpolatedTrackPoint(track, roadS);
    for (const lateral of fromPit ? [PIT_FAST_LANE_LATERAL, 0] : [point.rx * (phys.x - point.x) + point.rz * (phys.z - point.z) < 0 ? -3 : 3, 0]) {
      const x = point.x + lateral * point.rx, z = point.z + lateral * point.rz;
      const road = projectOntoTrack(track, x, z);
      const pit = projectOntoPit(track, x, z, phys.pitBayP);
      if (fromPit ? !pit.inPitCorridor : road.offTrack || pit.inPitLane || road.s > referenceS + 1.5 / track.totalLength) continue;
      if (track.staticObstacles.some(obstacle => Math.hypot(x - obstacle.x, z - obstacle.z) < obstacle.radius + 2.8)) continue;
      if (traffic.some(other => {
        if (other.id === phys.id || Math.abs(other.y - point.y) > 2.2) return false;
        const dx = x - other.x, dz = z - other.z;
        const lead = Math.max(0, Math.min(1.3, (dx * other.vx + dz * other.vz) / Math.max(1, other.vx ** 2 + other.vz ** 2)));
        return Math.hypot(dx - other.vx * lead, dz - other.vz * lead) < 5.2;
      })) continue;

      Object.assign(phys, {
        x, y: point.y, z, yaw: Math.atan2(point.tx, point.tz), vx: 0, vz: 0, speed: 0, angularVel: 0, steerAngle: 0,
        pitch: 0, roll: 0, suspensionBounce: 0, slipAngle: 0, stuckTimer: 0, isDrifting: false, driftScoreThisTick: 0,
        gear: 1, manualGear: 1, reverseHold: 0, rpmRatio: .22, engineLoad: 0, gearShiftTimer: 0, shiftBlipRpm: 0,
        lastProj: road, lastPitProj: pit, inPitLane: pit.inPitLane, inPitCorridor: pit.inPitCorridor, inPitBox: pit.inPitBox,
        pitLaneP: pit.p, pitLimiterActive: pit.inPitLane, surface: fromPit ? 'asphalt' : road.surface, offTrack: false,
      });
      racer.splineS = road.s;
      racer.wrongWay = racer.offTrack = false;
      racer.totalProgress = racer.totalProgress < 0 ? Math.min(racer.totalProgress, road.s - 1)
        : Math.min(racer.totalProgress, racer.completedLaps + road.s);
      applyPenalty(rules, racer, 'recovery', 'Track Recovery Assistance', 5);
      return true;
    }
  }
  return false;
}

export function getSortedStandings(racers: RacerRaceState[]): RacerRaceState[] {
  return [...racers].sort((a, b) => {
    if (Boolean(a.retirement) !== Boolean(b.retirement)) return a.retirement ? 1 : -1;
    if (a.finished && b.finished) {
      const ta = (a.rawFinishTimeMs ?? 0) + Math.max(0, a.penaltySeconds - a.pitServedPenaltySeconds) * 1000;
      const tb = (b.rawFinishTimeMs ?? 0) + Math.max(0, b.penaltySeconds - b.pitServedPenaltySeconds) * 1000;
      return b.completedLaps - a.completedLaps || ta - tb;
    }
    return b.totalProgress - a.totalProgress || Number(b.finished) - Number(a.finished);
  });
}

export function pendingClassification(rules: RaceSessionRules, trackLength: number, playerFinishMs: number): number {
  const elapsed = rules.raceElapsedMs - playerFinishMs;
  const lastReleaseMs = rules.rallyStage
    ? Math.max(0, ...rules.racers.map(racer => racer.stageStartOffsetMs ?? 0))
    : 0;
  // Allow an entire lap or stage at a conservative average speed, plus time for
  // service or caution periods. A stranded car must not hold results indefinitely.
  const graceMs = Math.max(45_000, trackLength / 14 * 1000 + 25_000) + Math.max(0, lastReleaseMs - playerFinishMs);
  return elapsed >= graceMs ? 0 : rules.racers.filter(racer => !racer.finished && !racer.retirement).length;
}

export function buildRaceSummary(
  raceId: string,
  rules: RaceSessionRules,
  track: CompiledTrack,
  previousBestLapMs: number | null,
  playerEndMs = rules.raceElapsedMs,
): RaceResultSummary {
  const player = rules.racers.find((r) => r.isPlayer) ?? rules.racers[0];
  const playerRaw = player.rawFinishTimeMs ?? Math.max(0, playerEndMs - (player.stageStartOffsetMs ?? 0));
  const competitive = rules.mode === 'quick_race' || rules.mode === 'championship';

  const sorted = getSortedStandings(rules.racers);
  const worldRace = rules.mode === 'championship' && rules.racers.length > 6;
  const minimumLaps = worldRace ? Math.floor(sorted[0].completedLaps * 0.9) : 0;
  const rows: ClassificationRow[] = sorted.map((r) => {
    const raw = r.rawFinishTimeMs;
    const unservedPenaltySeconds = Math.max(0, r.penaltySeconds - r.pitServedPenaltySeconds);
    const classified = raw === null ? null : raw + unservedPenaltySeconds * 1000;
    return {
      racerId: r.id,
      name: r.name,
      isPlayer: r.isPlayer,
      carName: getCarById(r.carId).name,
      liveryId: r.liveryId,
      teamId: r.teamId,
      position: 1,
      finished: r.finished,
      retirement: r.retirement,
      classified: r.finished && raw !== null && !r.retirement && r.completedLaps >= minimumLaps,
      lapsCompleted: r.completedLaps,
      rawTimeMs: raw === null ? null : Math.round(raw),
      penaltySeconds: unservedPenaltySeconds,
      classifiedTimeMs: classified === null ? null : Math.round(classified),
      bestLapMs: r.bestLapMs ? Math.round(r.bestLapMs) : null,
      pitStops: rules.pitStopsByRacer[r.id] ?? 0,
      points: 0,
    };
  });

  const pointsTable = rules.rallyStage ? [25, 17, 15, 12, 10, 8] : [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  rows.forEach((row, idx) => {
    row.position = idx + 1;
    row.points = competitive && row.classified ? (pointsTable[idx] ?? 0) : 0;
    if (rules.rallyStage && rules.rallyPowerStage && row.classified && idx < 5) row.points += 5 - idx;
  });

  const playerRow = rows.find((r) => r.isPlayer) ?? rows[0];
  const pos = playerRow.position;
  const medalEarned: RaceResultSummary['medalEarned'] =
    !competitive || !playerRow.classified ? null : pos === 1 ? 'gold' : pos === 2 ? 'silver' : pos === 3 ? 'bronze' : null;

  const improvedBestLap =
    player.bestLapMs !== null &&
    (previousBestLapMs === null || player.bestLapMs < previousBestLapMs);

  // Reward credits: meaningful early rewards so player can buy an upgrade after 1-2 races
  const diffBonus = rules.difficulty === 'legend' ? 1.35 : rules.difficulty === 'pro' ? 1.15 : 1.0;
  const finishBase = player.retirement ? 120 :
    rules.mode === 'free_run'
      ? 180
      : rules.mode === 'time_trial'
        ? 220
        : Math.max(260, 780 - (pos - 1) * 110);
  const podiumBonus =
    !competitive || !playerRow.classified
      ? 0
      : pos === 1
        ? 350
        : pos === 2
          ? 200
          : pos === 3
            ? 120
            : 0;
  const cleanBonus = player.cleanRace ? 150 : 0;
  const driftBonus = Math.min(250, Math.round(player.driftScore * 0.08));
  const pbBonus = improvedBestLap ? 120 : 0;

  const isOpenSession = rules.mode === 'free_run' || rules.mode === 'time_trial';
  const creditsEarned = isOpenSession && player.bestLapMs === null
    ? 0
    : Math.round((finishBase + podiumBonus + cleanBonus + driftBonus + pbBonus) * diffBonus);

  return {
    raceId,
    mode: rules.mode,
    rallyStage: rules.rallyStage,
    powerStage: rules.rallyStage && Boolean(rules.rallyPowerStage),
    trackId: track.spec.id,
    trackName: track.spec.name,
    carId: player.carId,
    weather: rules.weather,
    difficulty: rules.difficulty,
    playerPosition: pos,
    classifiedTimeMs: playerRow.classifiedTimeMs ?? Math.round(playerRaw),
    rawTimeMs: Math.round(playerRaw),
    penaltySeconds: Math.max(0, player.penaltySeconds - player.pitServedPenaltySeconds),
    bestLapMs: player.bestLapMs ? Math.round(player.bestLapMs) : null,
    cleanRace: player.cleanRace,
    driftPoints: Math.round(player.driftScore),
    improvedBestLap,
    creditsEarned,
    medalEarned,
    classification: rows,
    penalties: [...player.penalties],
  };
}
