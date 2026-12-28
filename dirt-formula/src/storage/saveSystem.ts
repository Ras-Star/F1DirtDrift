import { seasonKey } from '../sim/careerContracts';
import { CARS, LIVERIES, UPGRADES, getCarById } from '../data/cars';
import { DEFAULT_DRIVER_NAME, normalizeDriverName } from '../data/driverProfile';
import {
  CameraMode,
  CarSpec,
  ChampionshipState,
  EquippedSetup,
  GameSettings,
  GhostFrame,
  InCarCameraSettings,
  LastRaceSetup,
  RaceResultSummary,
  SaveData,
  SteeringWheelType,
  UpgradeCategory,
} from '../types/game';

const STORAGE_KEY = 'dirt_formula_save_v1';

export const DEFAULT_IN_CAR_SETTINGS: InCarCameraSettings = {
  seatHeight: 0,
  seatDistance: 0,
  inCarFov: 70,
  headMotion: 0.75,
  lookAhead: 0.7,
  compactHud: false,
};

export const DEFAULT_LAST_RACE_SETUP: LastRaceSetup = {
  trackId: 'lake_victoria',
  carId: 'vanguard',
  difficulty: 'pro',
  weather: 'auto',
  laps: 2,
  modeAssist: 'suggested',
  startingCompound: 'hybrid_medium',
};

export const DEFAULT_SETTINGS: GameSettings = {
  graphics: 'auto',
  cameraMode: 'near_chase',
  cameraShake: 0.7,
  reducedMotion: false,
  modeToggleKey: 'KeyM',
  inCar: { ...DEFAULT_IN_CAR_SETTINGS },
  touch: {
    size: 'standard',
    steeringMode: 'pad',
    shifterStyle: 'buttons',
    steeringSensitivity: 1.0,
    bottomOffset: 8,
  },
  tilt: {
    enabled: false,
    permissionState: 'unknown',
    neutralBeta: 0,
    sensitivity: 1.1,
    deadZoneDeg: 3,
    invert: false,
    smoothing: 0.35,
  },
  assists: {
    tractionAssist: true,
    countersteerAssist: true,
    racingLine: true,
    pitSteerAssist: true,
    modeAssist: 'suggested',
  },
  audio: {
    master: 0.85,
    engine: 0.8,
    effects: 0.85,
    ambience: 0.65,
    music: 0.55,
    coachVoice: true,
    radioVoices: {
      engineer: { gender: 'feminine', style: 'calm' },
      adviser: { gender: 'masculine', style: 'competitive' },
      teammate: { gender: 'feminine', style: 'team_builder' },
    },
  },
  transmission: 'automatic',
  drivetrain: '4wd',
  showGhost: true,
};

export function createDefaultSaveData(): SaveData {
  return {
    version: 1,
    driverName: DEFAULT_DRIVER_NAME,
    credits: 450,
    totalWins: 0,
    totalRaces: 0,
    rallyProgress: { cleanPodiums: 0, podiumCircuitIds: [] },
    medals: { gold: 0, silver: 0, bronze: 0 },
    selectedCarId: 'vanguard',
    ownedCarIds: ['vanguard'],
    ownedLiveryIds: ['savanna_gold', 'cobalt_factory', 'crimson_rift'],
    ownedUpgradeIds: [],
    equippedByCar: {
      vanguard: {
        liveryId: 'savanna_gold',
        tyresUpgradeId: null,
        suspensionUpgradeId: null,
        aeroUpgradeId: null,
        powertrainUpgradeId: null,
        steeringWheelType: 'formula',
      },
    },
    cameraByCar: {},
    bestLapsByTrack: {},
    rewardedRaceIds: [],
    lastRaceSetup: { ...DEFAULT_LAST_RACE_SETUP },
    activeChampionship: null,
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

export function loadSaveDataWithStatus(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): { save: SaveData; recoveredFromCorruption: boolean } {
  const fallback = createDefaultSaveData();
  if (!storage) return { save: fallback, recoveredFromCorruption: false };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { save: fallback, recoveredFromCorruption: false };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!parsed || typeof parsed !== 'object') {
      return { save: fallback, recoveredFromCorruption: true };
    }
    const lastRaceSetup = { ...fallback.lastRaceSetup, ...parsed.lastRaceSetup };
    // Earlier versions could store an open session's 99-lap placeholder here.
    if (![2, 3, 5].includes(lastRaceSetup.laps)) lastRaceSetup.laps = fallback.lastRaceSetup.laps;
    return {
      recoveredFromCorruption: false,
      save: {
        ...fallback,
        ...parsed,
        driverName: normalizeDriverName(parsed.driverName),
        avatarSlot: Number.isInteger(parsed.avatarSlot) && parsed.avatarSlot! >= 0 && parsed.avatarSlot! < 12 ? parsed.avatarSlot : undefined,
        photoHeadwear: parsed.photoHeadwear === 'cap' || parsed.photoHeadwear === 'helmet' ? parsed.photoHeadwear : 'bare',
        medals: { ...fallback.medals, ...(parsed.medals ?? {}) },
        equippedByCar: { ...fallback.equippedByCar, ...(parsed.equippedByCar ?? {}) },
        cameraByCar: { ...(parsed.cameraByCar ?? {}) },
        bestLapsByTrack: { ...(parsed.bestLapsByTrack ?? {}) },
        lastRaceSetup,
        championshipCertificates: Array.isArray(parsed.championshipCertificates) ? parsed.championshipCertificates : [],
        activeChampionship: parsed.activeChampionship ?? null,
        parkedChampionships: Array.isArray(parsed.parkedChampionships) ? parsed.parkedChampionships : [],
        settings: {
          ...fallback.settings,
          ...(parsed.settings ?? {}),
          inCar: { ...fallback.settings.inCar, ...(parsed.settings?.inCar ?? {}) },
          touch: { ...fallback.settings.touch, ...(parsed.settings?.touch ?? {}) },
          tilt: { ...fallback.settings.tilt, ...(parsed.settings?.tilt ?? {}) },
          assists: { ...fallback.settings.assists, ...(parsed.settings?.assists ?? {}) },
          audio: { ...fallback.settings.audio, ...(parsed.settings?.audio ?? {}),
            radioVoices: { ...fallback.settings.audio.radioVoices, ...(parsed.settings?.audio?.radioVoices ?? {}) } },
        },
      },
    };
  } catch {
    return { save: fallback, recoveredFromCorruption: true };
  }
}

export function loadSaveData(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): SaveData {
  return loadSaveDataWithStatus(storage).save;
}

export function updateLastRaceSetup(save: SaveData, patch: Partial<LastRaceSetup>): SaveData {
  return {
    ...save,
    lastRaceSetup: {
      ...save.lastRaceSetup,
      ...patch,
    },
  };
}

export function setDriverName(save: SaveData, value: string): SaveData {
  const driverName = normalizeDriverName(value);
  const championship = save.activeChampionship;
  return {
    ...save,
    driverName,
    parkedChampionships: save.parkedChampionships?.map((season) => ({
      ...season, standings: season.standings.map((row) => row.isPlayer ? { ...row, name: driverName } : row),
    })),
    activeChampionship: championship ? {
      ...championship,
      standings: championship.standings.map(row => row.isPlayer ? { ...row, name: driverName } : row),
    } : null,
  };
}

export function saveActiveChampionship(save: SaveData, champ: ChampionshipState | null): SaveData {
  const parked = (save.parkedChampionships ?? []).filter((season) => !champ || seasonKey(season) !== seasonKey(champ));
  if (champ && save.activeChampionship?.active && seasonKey(save.activeChampionship) !== seasonKey(champ)) {
    parked.push(save.activeChampionship);
  }
  return { ...save, activeChampionship: champ ?? parked.shift() ?? null, parkedChampionships: parked };
}

export function persistSaveData(
  data: SaveData,
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getEquippedForCar(save: SaveData, carId: string): EquippedSetup {
  const car = getCarById(carId);
  const existing = save.equippedByCar[carId];
  if (existing) {
    return {
      ...existing,
      steeringWheelType: existing.steeringWheelType ?? car.cockpit.defaultWheelType,
    };
  }
  return {
    liveryId: car.defaultLiveryId,
    tyresUpgradeId: null,
    suspensionUpgradeId: null,
    aeroUpgradeId: null,
    powertrainUpgradeId: null,
    steeringWheelType: car.cockpit.defaultWheelType,
  };
}

export function getCameraForCar(save: SaveData, carId: string): CameraMode {
  return save.cameraByCar?.[carId] ?? save.settings.cameraMode;
}

export function setCameraForCar(save: SaveData, carId: string, mode: CameraMode): SaveData {
  return {
    ...save,
    cameraByCar: {
      ...(save.cameraByCar ?? {}),
      [carId]: mode,
    },
    settings: {
      ...save.settings,
      cameraMode: mode,
    },
  };
}

export function resetInCarCameraSettings(settings: GameSettings): GameSettings {
  return {
    ...settings,
    cameraShake: DEFAULT_SETTINGS.cameraShake,
    inCar: { ...DEFAULT_IN_CAR_SETTINGS },
  };
}

export function rallyGiftProgress(save: SaveData, car: CarSpec) {
  const goal = car.giftGoal;
  if (!goal) return null;
  const progress = save.rallyProgress;
  const count = goal.metric === 'podiums' ? progress?.cleanPodiums ?? 0 : progress?.podiumCircuitIds.length ?? 0;
  return {
    count: Math.min(count, goal.amount),
    target: goal.amount,
    label: goal.metric === 'podiums' ? 'clean race podiums' : 'circuits with a clean podium',
  };
}

export function applyRaceRewardToSave(save: SaveData, summary: RaceResultSummary): { save: SaveData; applied: boolean; giftCarIds: string[] } {
  // Prevent duplicate payouts on results reload
  if (save.rewardedRaceIds.includes(summary.raceId)) {
    return { save, applied: false, giftCarIds: [] };
  }

  const competitive = summary.mode === 'quick_race' || summary.mode === 'championship';
  const medal = competitive ? summary.medalEarned : null;
  const next: SaveData = {
    ...save,
    credits: save.credits + summary.creditsEarned,
    totalRaces: save.totalRaces + (competitive ? 1 : 0),
    competitiveDriveMs: (save.competitiveDriveMs ?? save.totalRaces * 60_000) + (competitive ? Math.max(0, summary.rawTimeMs) : 0),
    totalWins: save.totalWins + (competitive && summary.classification.some((row) => row.isPlayer && row.position === 1 && row.classified !== false && row.finished && !row.retirement) ? 1 : 0),
    medals: {
      gold: save.medals.gold + (medal === 'gold' ? 1 : 0),
      silver: save.medals.silver + (medal === 'silver' ? 1 : 0),
      bronze: save.medals.bronze + (medal === 'bronze' ? 1 : 0),
    },
    rewardedRaceIds: [...save.rewardedRaceIds.slice(-30), summary.raceId],
  };

  const giftCarIds: string[] = [];
  const qualifies = competitive && summary.playerPosition <= 3 && summary.cleanRace &&
    summary.penaltySeconds === 0 && summary.bestLapMs !== null &&
    summary.classification.some(row => row.isPlayer && row.finished);
  if (qualifies) {
    const progress = save.rallyProgress ?? { cleanPodiums: 0, podiumCircuitIds: [] };
    next.rallyProgress = {
      cleanPodiums: progress.cleanPodiums + 1,
      podiumCircuitIds: [...new Set([...progress.podiumCircuitIds, summary.trackId])],
    };
    for (const car of CARS) {
      const gift = rallyGiftProgress(next, car);
      if (!gift || gift.count < gift.target || next.ownedCarIds.includes(car.id)) continue;
      giftCarIds.push(car.id);
      next.ownedCarIds = [...next.ownedCarIds, car.id];
      next.ownedLiveryIds = [...new Set([...next.ownedLiveryIds, car.defaultLiveryId])];
    }
  }
  return { save: next, applied: true, giftCarIds };
}

export function recordBestTimeTrialLap(
  save: SaveData,
  trackId: string,
  carId: string,
  lapMs: number,
  ghost: GhostFrame[]
): { save: SaveData; isNewBest: boolean } {
  const existing = save.bestLapsByTrack[trackId];
  if (existing && existing.bestLapMs <= lapMs) {
    return { save, isNewBest: false };
  }
  return {
    save: {
      ...save,
      bestLapsByTrack: {
        ...save.bestLapsByTrack,
        [trackId]: {
          bestLapMs: Math.round(lapMs),
          carId,
          ghost: ghost.slice(0, 900), // compact ~10Hz ghost up to 90s
          updatedAt: Date.now(),
        },
      },
    },
    isNewBest: true,
  };
}

export function purchaseCar(save: SaveData, carId: string): { save: SaveData; ok: boolean; error?: string } {
  if (save.ownedCarIds.includes(carId)) {
    return { save, ok: false, error: 'Already owned' };
  }
  const car = CARS.find((c) => c.id === carId);
  if (!car) return { save, ok: false, error: 'Car not found' };
  if (car.giftGoal) return { save, ok: false, error: 'Earn the career objective to unlock this gift.' };
  if (save.totalWins < car.unlockWins) {
    return { save, ok: false, error: `Requires ${car.unlockWins} race win(s)` };
  }
  if (save.credits < car.price) {
    return { save, ok: false, error: 'Insufficient credits' };
  }
  const equipped = getEquippedForCar(save, carId);
  return {
    save: {
      ...save,
      credits: save.credits - car.price,
      ownedCarIds: [...save.ownedCarIds, carId],
      selectedCarId: carId,
      equippedByCar: {
        ...save.equippedByCar,
        [carId]: equipped,
      },
    },
    ok: true,
  };
}

export function purchaseLivery(save: SaveData, liveryId: string): { save: SaveData; ok: boolean; error?: string } {
  if (save.ownedLiveryIds.includes(liveryId)) {
    return { save, ok: false, error: 'Already owned' };
  }
  const liv = LIVERIES.find((l) => l.id === liveryId);
  if (!liv) return { save, ok: false, error: 'Livery not found' };
  if (CARS.some((car) => car.giftGoal && car.defaultLiveryId === liveryId)) {
    return { save, ok: false, error: 'Earn this livery in Rally Rewards' };
  }
  if (save.credits < liv.price) {
    return { save, ok: false, error: 'Insufficient credits' };
  }
  return {
    save: {
      ...save,
      credits: save.credits - liv.price,
      ownedLiveryIds: [...save.ownedLiveryIds, liveryId],
    },
    ok: true,
  };
}

export function purchaseUpgrade(save: SaveData, upgradeId: string): { save: SaveData; ok: boolean; error?: string } {
  if (save.ownedUpgradeIds.includes(upgradeId)) {
    return { save, ok: false, error: 'Already owned' };
  }
  const up = UPGRADES.find((u) => u.id === upgradeId);
  if (!up) return { save, ok: false, error: 'Upgrade not found' };
  if (save.credits < up.price) {
    return { save, ok: false, error: 'Insufficient credits' };
  }
  return {
    save: {
      ...save,
      credits: save.credits - up.price,
      ownedUpgradeIds: [...save.ownedUpgradeIds, upgradeId],
    },
    ok: true,
  };
}

export function equipLiveryForCar(save: SaveData, carId: string, liveryId: string): SaveData {
  if (!save.ownedLiveryIds.includes(liveryId)) return save;
  const current = getEquippedForCar(save, carId);
  return {
    ...save,
    equippedByCar: {
      ...save.equippedByCar,
      [carId]: { ...current, liveryId },
    },
  };
}

export function equipUpgradeForCar(
  save: SaveData,
  carId: string,
  category: UpgradeCategory,
  upgradeId: string | null
): SaveData {
  if (upgradeId !== null && !save.ownedUpgradeIds.includes(upgradeId)) return save;
  const current = getEquippedForCar(save, carId);
  const fieldMap: Record<UpgradeCategory, keyof EquippedSetup> = {
    tyres: 'tyresUpgradeId',
    suspension: 'suspensionUpgradeId',
    aero: 'aeroUpgradeId',
    powertrain: 'powertrainUpgradeId',
  };
  return {
    ...save,
    equippedByCar: {
      ...save.equippedByCar,
      [carId]: {
        ...current,
        [fieldMap[category]]: upgradeId,
      },
    },
  };
}

export function equipSteeringWheelForCar(
  save: SaveData,
  carId: string,
  steeringWheelType: SteeringWheelType
): SaveData {
  const current = getEquippedForCar(save, carId);
  return {
    ...save,
    equippedByCar: {
      ...save.equippedByCar,
      [carId]: {
        ...current,
        steeringWheelType,
      },
    },
  };
}

function driveDiscipline(carId: string) {
  return getCarById(carId).cockpit.defaultWheelType === 'rally' ? 'rally' : 'formula';
}

export function settingsForDiscipline(save: SaveData, carId: string): GameSettings {
  const profile = save.gearboxByDiscipline?.[driveDiscipline(carId)];
  return profile ? { ...save.settings, ...profile } : save.settings;
}

export function saveDisciplineSettings(save: SaveData, carId: string, next: GameSettings): SaveData {
  const { transmission, drivetrain } = next;
  return {
    ...save,
    settings: { ...next, transmission: save.settings.transmission, drivetrain: save.settings.drivetrain },
    gearboxByDiscipline: { ...save.gearboxByDiscipline, [driveDiscipline(carId)]: { transmission, drivetrain } },
  };
}
