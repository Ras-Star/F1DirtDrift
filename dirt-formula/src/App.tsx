import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { contractOffers, seasonKey, withdrawFromSeason } from './sim/careerContracts';
import { canEnterTrack, unlockedBonusTracks } from './data/trackRewards';
import { activeSeasons, isCarCommitted, createChampionshipGrid, nextChampionshipEvent, scoreChampionshipRound, worldRaceLaps } from './sim/championship';
import { getTrackById, TRACKS } from './data/tracks';
import { TeamWeekendView } from './components/TeamWeekendView';
import { aggregateRallyWeekendResult, getTeamWeekend, getWeekendDay, qualifyingOrder, rallyRoadOrder, rallySeasonCalendar, RALLY_STAGES_PER_EVENT, recordRallyStageTimes, recordWeekendSession, recommendedStrategy, seasonCalendar } from './sim/weekend';
import { weekendLayout } from './sim/rallyRoute';
import { evaluateTeamGoal, makeChampionshipCertificate } from './sim/teamProgress';
import { allocation, quote, setPrice, type Part } from './sim/weekendStock';
import { DriverLook } from './components/DriverPhoto';
import { careerRewardProgress, CAREER_REWARDS, equippedAppearance } from './data/careerRewards';
import { getVenueRules } from './data/venueRules';
import { PodiumCeremony } from './components/PodiumCeremony';
import { soundEngine } from './audio/soundEngine';
import { GarageShopView } from './components/GarageShopView';
import { HomeMenu } from './components/HomeMenu';
import { IntroOverlay } from './components/IntroOverlay';
import { RaceHUD } from './components/RaceHUD';
import { RaceSetupModal } from './components/RaceSetupModal';
import { ResultsModal } from './components/ResultsModal';
import { RotateDeviceGuard } from './components/RotateDeviceGuard';
import { SettingsTutorialModal } from './components/SettingsTutorialModal';
import { canRequestFullscreen, exitLandscapeFullscreen, isFullscreenActive, isInstalledDisplay, isTouchPrimaryDevice, requestLandscapeFullscreen, useFullscreenActive, useIsPortrait } from './pwa/usePWA';
import { useTiltControls } from './pwa/useTiltControls';
import {
  applyRaceRewardToSave,
  equipLiveryForCar,
  equipSteeringWheelForCar,
  equipUpgradeForCar,
  getCameraForCar,
  getEquippedForCar,
  loadSaveDataWithStatus,
  persistSaveData,
  purchaseCar,
  purchaseLivery,
  purchaseUpgrade,
  recordBestTimeTrialLap,
  saveActiveChampionship,
  setCameraForCar,
  setDriverName,
  updateLastRaceSetup,
  settingsForDiscipline, saveDisciplineSettings,
} from './storage/saveSystem';
import type { EngineRaceLaunchConfig, RaceEngine } from './three/RaceEngine';
import { compileTrack } from './sim/trackMath';
import type { ControlInput } from './sim/physics';
import {
  CameraMode,
  ChampionshipFormat,
  ChampionshipStanding,
  ChassisSetup,
  ChampionshipState,
  Difficulty,
  DriverReview,
  StrategyProfile,
  GameScreen,
  GhostFrame,
  ModeAssistSetting,
  RaceHudSnapshot,
  RaceMode,
  RaceResultSummary,
  SaveData,
  SessionLight,
  TeamSession,
  TeamWeekend,
  SteeringWheelType,
  TutorialLesson,
  TyreCompound,
  UpgradeCategory,
  WeatherMode,
  WorldRaceDistance,
} from './types/game';

const GoogleDriveSyncModal = lazy(() =>
  import('./components/GoogleDriveSyncModal').then((module) => ({ default: module.GoogleDriveSyncModal }))
);

function weekendDetails(season: ChampionshipState) {
  const stageIndex = season.weekend?.rallyStageIndex ?? 0;
  const rallyTrackId = season.weekend?.rallyStageTrackIds?.[stageIndex];
  const venue = getTrackById(season.format === 'club' ? rallyTrackId ?? season.trackIds[season.roundIndex] : season.trackIds[season.roundIndex]);
  const track = weekendLayout(venue, season.format === 'club' ? 'rally' : season.format, stageIndex);
  const length = compileTrack(track).totalLength;
  const laps = season.format === 'club' ? 1 : season.format === 'world' && season.distance ? worldRaceLaps(length, season.distance) : season.laps ?? 2;
  const round = season.roundIndex;
  const weather = season.format === 'club' ? round === 0 ? season.opener?.weather ?? 'auto' : 'auto'
    : round === 0 ? season.opener?.weather ?? 'clear' : round === 1 ? 'rain' : round >= 3 ? 'auto' : 'clear';
  const light: SessionLight = season.format === 'club' && stageIndex > 0 ? stageIndex === 2 ? 'dusk' : 'day'
    : round === 0 ? season.opener?.light ?? 'venue' : round % 3 === 2 ? 'cycle' : 'venue';
  return { track, length, laps, weather, light };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  const pendingRaceRef = useRef<EngineRaceLaunchConfig | null>(null);
  const handleTouchInput = useCallback((input: Partial<ControlInput>) => engineRef.current?.setTouchInput(input), []);

  const initialLoadRef = useRef<ReturnType<typeof loadSaveDataWithStatus> | null>(null);
  if (!initialLoadRef.current) {
    initialLoadRef.current = loadSaveDataWithStatus();
  }

  const [save, setSave] = useState<SaveData>(() => initialLoadRef.current!.save);
  const [saveRecoveryNotice, setSaveRecoveryNotice] = useState<string | null>(() =>
    initialLoadRef.current!.recoveredFromCorruption
      ? 'Corrupted local save data was detected and safely reset to defaults.'
      : null
  );
  const [screen, setScreen] = useState<GameScreen>('intro');
  const [setupMode, setSetupMode] = useState<RaceMode>('quick_race');
  const [hud, setHud] = useState<RaceHudSnapshot | null>(null);
  const [lastConfig, setLastConfig] = useState<EngineRaceLaunchConfig | null>(null);
  const lastConfigRef = useRef<EngineRaceLaunchConfig | null>(null);
  const [entryNotice, setEntryNotice] = useState('');
  const [pressRelease, setPressRelease] = useState('');
  const [victory, setVictory] = useState(false);
  const handleRadioPanelChange = useCallback((open: boolean) => {
    if (engineRef.current) engineRef.current.setRadioPanel(open);
  }, []);
  const [results, setResults] = useState<RaceResultSummary | null>(null);
  const [giftCarIds, setGiftCarIds] = useState<string[]>([]);
  const [championship, setChampionship] = useState<ChampionshipState | null>(
    () => initialLoadRef.current!.save.activeChampionship
  );
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => soundEngine.isUnlocked());
  const [webglError, setWebglError] = useState<string | null>(null);
  const [webglContextLost, setWebglContextLost] = useState(false);
  const [engineMountKey, setEngineMountKey] = useState(0);
  const [showDriveModal, setShowDriveModal] = useState(false);

  const isPortrait = useIsPortrait();
  const fullscreenActive = useFullscreenActive();
  const mobileDevice = isTouchPrimaryDevice();
  const installedDisplay = isInstalledDisplay();
  const ipad = /iPad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const viewportRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const shell = viewportRef.current;
    if (!mobileDevice || !viewport || !shell) return;
    const update = () => {
      // Let CSS track rotation and browser chrome. Only constrain it for a raised keyboard.
      const editing = document.activeElement?.matches('input, textarea, [contenteditable=true]');
      if (editing && viewport.height < window.innerHeight) {
        shell.style.setProperty('--available-height', Math.round(viewport.height) + 'px');
      } else {
        shell.style.removeProperty('--available-height');
      }
      shell.style.setProperty('--visible-top', Math.max(0, Math.round(viewport.offsetTop)) + 'px');
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('focusout', update);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('focusout', update);
    };
  }, [mobileDevice]);
  const [fullscreenUnavailable, setFullscreenUnavailable] = useState(false);
  const needsFullscreen = screen === 'race' && !webglError && mobileDevice && !fullscreenUnavailable &&
    !installedDisplay && !fullscreenActive && canRequestFullscreen();
  const displayBlocked = isPortrait || needsFullscreen;
  const displayBlockedRef = useRef(displayBlocked);
  displayBlockedRef.current = displayBlocked;
  const [fullscreenNotice, setFullscreenNotice] = useState('');
  const fullscreenPending = useRef(false);
  const changeFullscreen = useCallback(async (enterOnly = false) => {
    if (fullscreenPending.current) return;
    fullscreenPending.current = true;
    try {
      setFullscreenNotice('');
      if (isFullscreenActive() && !enterOnly) {
        await exitLandscapeFullscreen();
        return;
      }
      const status = await requestLandscapeFullscreen();
      if (status === 'fullscreen' && window.matchMedia('(orientation: portrait)').matches) {
        setFullscreenNotice('Fullscreen is on. Rotate your device to landscape.');
      }
      if (status === 'unavailable') {
        setFullscreenUnavailable(true);
        setFullscreenNotice('Browser controls are visible. Add Dirt Formula to your Home Screen to play without them.');
      }
    } catch {
      setFullscreenUnavailable(true);
      setFullscreenNotice('This browser refused fullscreen. You can still race in landscape.');
    } finally {
      fullscreenPending.current = false;
    }
  }, []);
  const enableFullscreen = useCallback(() => void changeFullscreen(), [changeFullscreen]);
  const enterLandscape = useCallback(() => void changeFullscreen(true), [changeFullscreen]);
  const saveRef = useRef(save);
  saveRef.current = save;

  const championshipRef = useRef(championship);
  championshipRef.current = championship;

  const activeCarIdRef = useRef<string>(save.selectedCarId);

  // Persist save changes automatically
  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleTiltSteerSample = useCallback((steer: number, rawDeg = 0) => {
    engineRef.current?.setTiltSteer(steer, rawDeg);
  }, []);

  const tiltActive =
    (screen === 'race' && save.settings.touch.steeringMode === 'tilt' && save.settings.tilt.enabled) ||
    (screen === 'settings' && save.settings.touch.steeringMode === 'tilt');

  const {
    liveSteer: liveTiltSteer,
    rawDeg: tiltRawDeg,
    orientationLabel: tiltOrientationLabel,
    isSupported: tiltSupported,
    hasSensorSignal: tiltHasSignal,
    requestPermission: requestTiltPerm,
    calibrateNeutral: calibrateTiltNeutral,
  } = useTiltControls(tiltActive, save.settings.tilt, handleTiltSteerSample);

  const handleEnableTilt = useCallback(async () => {
    const res = await requestTiltPerm();
    if (res === 'granted') {
      const neutral = calibrateTiltNeutral();
      updateSave((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          touch: { ...prev.settings.touch, steeringMode: 'tilt' },
          tilt: {
            ...prev.settings.tilt,
            enabled: true,
            permissionState: 'granted',
            neutralBeta: neutral,
          },
        },
      }));
    } else {
      updateSave((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          touch: { ...prev.settings.touch, steeringMode: 'pad' },
          tilt: {
            ...prev.settings.tilt,
            enabled: false,
            permissionState: res,
          },
        },
      }));
    }
  }, [calibrateTiltNeutral, requestTiltPerm, updateSave]);

  const handleCalibrateTilt = useCallback(() => {
    const neutral = calibrateTiltNeutral();
    updateSave((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        tilt: { ...prev.settings.tilt, neutralBeta: neutral },
      },
    }));
  }, [calibrateTiltNeutral, updateSave]);

  // Unlock Web Audio immediately if permitted, and retry on every user gesture until running
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const unlockAudioOnce = useCallback(() => {
    soundEngine.updateSettings(saveRef.current.settings.audio);
    soundEngine.unlock(() => {
      if (screenRef.current !== 'race' && screenRef.current !== 'results') {
        soundEngine.playOpeningChime();
        soundEngine.startIntroMusic();
      }
    });
  }, []);

  useEffect(() => {
    const unsub = soundEngine.subscribeState(setAudioUnlocked);
    const navWithActivation = navigator as Navigator & {
      userActivation?: { hasBeenActive?: boolean };
    };
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    if (navWithActivation.userActivation?.hasBeenActive || isStandalone) {
      unlockAudioOnce();
    }
    const onGesture = () => {
      unlockAudioOnce();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('pointerup', onGesture, { passive: true, capture: true });
    window.addEventListener('keydown', onGesture);
    return () => {
      unsub();
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('pointerup', onGesture, true);
      window.removeEventListener('keydown', onGesture);
    };
  }, [unlockAudioOnce]);

  // Sync body dataset.state for game shell state machine
  useEffect(() => {
    if (
      screen === 'intro' ||
      screen === 'home' ||
      screen === 'setup' ||
      screen === 'weekend' ||
      screen === 'garage' ||
      screen === 'shop' ||
      screen === 'rewards' ||
      screen === 'settings'
    ) {
      document.body.dataset.state = 'title';
    } else if (screen === 'race') {
      document.body.dataset.state = hud?.phase === 'paused' || displayBlocked ? 'paused' : 'playing';
    } else if (screen === 'results' || screen === 'podium') {
      document.body.dataset.state = 'gameover';
    }
  }, [screen, hud?.phase, displayBlocked]);

  useLayoutEffect(() => {
    engineRef.current?.setDisplayBlocked(displayBlocked);
    engineRef.current?.setSceneCovered(showDriveModal || ['setup', 'weekend', 'settings', 'results'].includes(screen));
  }, [displayBlocked, screen, engineMountKey, showDriveModal]);

  const handleRaceComplete = useCallback(
    (summary: RaceResultSummary) => {
      const champ = championshipRef.current;
      const ledger = summary.serviceLedger;
      const stock = ledger && {sets:ledger.sets,selected:ledger.selected,damage:ledger.damage};
      const settle = (save: SaveData) => ({...save,credits:Math.max(0,save.credits-(ledger?.bill ?? 0))});
      const session = lastConfigRef.current?.teamSession;
      if (session && champ?.weekend) {
        const next = { ...champ, weekend: {...recordWeekendSession(champ.weekend, session, summary),stock} };
        championshipRef.current = next;
        setChampionship(next);
        updateSave((prev) => saveActiveChampionship(settle(prev), next));
        engineRef.current?.enterMenuFlyover(champ.carId, champ.weekend.liveryId ?? getEquippedForCar(saveRef.current, champ.carId).liveryId);
        setScreen('weekend');
        return;
      }
      if (summary.rallyStage && champ?.active && champ.format === 'club' && champ.weekend) {
        const stageIndex = champ.weekend.rallyStageIndex ?? 0;
        const stageTimes = recordRallyStageTimes(champ.weekend.rallyStageTimesByRacer, summary);
        if (stageIndex < RALLY_STAGES_PER_EVENT - 1) {
          const nextStageTrackId = champ.weekend.rallyStageTrackIds?.[stageIndex + 1] ?? champ.trackIds[champ.roundIndex];
          const nextRoute = weekendLayout(getTrackById(nextStageTrackId), 'rally', stageIndex + 1);
          const nextStagePlan = recommendedStrategy(nextStageTrackId, 1, 'auto', champ.weekend.profile ?? champ.teamStrategy, compileTrack(nextRoute));
          const next = { ...champ, weekend: {
            ...champ.weekend,
            stock, rallyStageIndex: stageIndex + 1,
            rallyStageTimesByRacer: stageTimes,
            rallyCarCondition: summary.rallyCarCondition,
            rallyServiced: false,
            startingCompound: stock?.sets[stock.selected]?.compound ?? nextStagePlan.startingCompound,
            pace: nextStagePlan.pace,
            stops: [],
            powerStage: stageIndex + 1 === RALLY_STAGES_PER_EVENT - 1,
          } };
          championshipRef.current = next;
          setChampionship(next);
          updateSave((prev) => saveActiveChampionship(settle(prev), next));
          engineRef.current?.enterMenuFlyover(next.carId, next.weekend!.liveryId ?? getEquippedForCar(saveRef.current, next.carId).liveryId);
          setResults(null);
          setScreen('weekend');
          return;
        }
        const rallyResult = aggregateRallyWeekendResult(summary, stageTimes);
        const rallyVenue = getTrackById(champ.trackIds[champ.roundIndex]);
        summary = { ...rallyResult, trackId: rallyVenue.id, trackName: rallyVenue.name };
      }
      let nextChampState: ChampionshipState | null = null;
      if (summary.mode === 'championship' && champ?.active) {
        if (summary.trackId !== champ.trackIds[champ.roundIndex] && champ.format !== 'club') return;
        nextChampState = scoreChampionshipRound(champ, summary);
        if (nextChampState === champ) return;
        nextChampState = { ...nextChampState, workshopDamage:stock?.damage, lastDebrief: evaluateTeamGoal(champ, summary) };
        championshipRef.current = nextChampState;
        setChampionship(nextChampState);
      }

      const certificate = nextChampState && makeChampionshipCertificate(nextChampState, summary, new Date().toISOString());
      setGiftCarIds(applyRaceRewardToSave(saveRef.current, summary).giftCarIds);
      updateSave((prev) => {
        let nextSave = applyRaceRewardToSave(settle(prev), summary).save;
        if (nextChampState) {
          if (nextChampState.contract) {
            const adjustment = nextChampState.lastDebrief?.achieved ? 2 : summary.classification.some((row) => row.isPlayer && row.retirement) ? 0 : -1;
            nextSave = { ...nextSave, careerReputation: Math.max(0, Math.min(100, (nextSave.careerReputation ?? 50) + adjustment + (certificate ? 5 : 0))) };
          }
          if (certificate && !nextSave.championshipCertificates?.some(({ id }) => id === certificate.id)) {
            nextSave = { ...nextSave, championshipCertificates: [...(nextSave.championshipCertificates ?? []), certificate] };
          }
          nextSave = saveActiveChampionship(
            nextSave,
            nextChampState.completedRounds === nextChampState.trackIds.length ? null : nextChampState
          );
        }
        return nextSave;
      });

      setResults(summary);
      const hasPodium = (summary.mode === 'championship' || summary.mode === 'quick_race') &&
        summary.classification.some((row) => row.finished && row.classified !== false && row.position === 1);
      if (hasPodium && summary.classification.some(row => row.isPlayer && row.finished && !row.retirement && row.classified !== false && row.position === 1)) {
        engineRef.current?.celebrateWin('signature');
        setVictory(true);
        return;
      }
      if (hasPodium) engineRef.current?.enterPodium(summary);
      setScreen(hasPodium ? 'podium' : 'results');
    },
    [updateSave]
  );

  const handleBestTimeTrialLap = useCallback(
    (trackId: string, carId: string, lapMs: number, ghost: GhostFrame[]) => {
      updateSave((prev) => recordBestTimeTrialLap(prev, trackId, carId, lapMs, ghost).save);
    },
    [updateSave]
  );

  // Mount Three.js RaceEngine ONCE
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    let cancelled = false;
    let engine: RaceEngine | null = null;
    void import('./three/RaceEngine').then(({ RaceEngine: RaceEngineImpl }) => {
      if (cancelled) return;
      try {
        setWebglError(null);
        setWebglContextLost(false);
        engine = new RaceEngineImpl(mountEl, saveRef.current.settings);
      } catch (err) {
        setWebglError(err instanceof Error ? err.message : '3D WebGL could not start in this browser.');
        return;
      }
      if (!engine || cancelled) return;
      const activeEngine = engine;

    engineRef.current = activeEngine;
    activeEngine.setDisplayBlocked(displayBlockedRef.current);
    activeEngine.setSceneCovered(['setup', 'weekend', 'settings', 'results'].includes(screenRef.current));

    activeEngine.onHudUpdate = (snapshot) => setHud(snapshot);
    activeEngine.onRaceFinished = (summary) => handleRaceComplete(summary);
    activeEngine.onBestTimeTrialLap = (trackId, carId, lapMs, ghost) =>
      handleBestTimeTrialLap(trackId, carId, lapMs, ghost);
    activeEngine.onRequestPause = () => {
      activeEngine.setPaused(true);
    };
    activeEngine.onCameraChange = (mode: CameraMode) => {
      updateSave((prev) => setCameraForCar(prev, activeCarIdRef.current, mode));
    };
    activeEngine.onContextLost = () => {
      setWebglContextLost(true);
    };
    activeEngine.onContextRestored = () => {
      setWebglContextLost(false);
    };

    if (pendingRaceRef.current) {
      const pendingRace = pendingRaceRef.current;
      pendingRaceRef.current = null;
      activeEngine.applySettings(settingsForDiscipline(saveRef.current, pendingRace.carId));
      activeEngine.startRace(pendingRace);
      return;
    }

    // ?autostart=1 launches straight into Lake Victoria Quick Race for rapid play/testing
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !isCarCommitted(saveRef.current, saveRef.current.selectedCarId)) {
      const currentSave = saveRef.current;
      activeCarIdRef.current = currentSave.selectedCarId;
      const perCarCam = getCameraForCar(currentSave, currentSave.selectedCarId);
      if (perCarCam !== currentSave.settings.cameraMode) {
        activeEngine.applySettings({ ...currentSave.settings, cameraMode: perCarCam });
      }
      const eq = getEquippedForCar(currentSave, currentSave.selectedCarId);
      const cfg: EngineRaceLaunchConfig = {
        raceId: `race_${Date.now()}`,
        mode: 'quick_race',
        trackId: TRACKS[0].id,
        carId: currentSave.selectedCarId,
        driverName: currentSave.driverName,
        ...equippedAppearance(currentSave),
        equipped: eq,
        laps: 2,
        difficulty: 'pro',
        weather: 'clear',
        startingCompound: currentSave.lastRaceSetup.startingCompound,
        modeAssist: currentSave.settings.assists.modeAssist,
        previousBestLapMs: currentSave.bestLapsByTrack[TRACKS[0].id]?.bestLapMs ?? null,
        skipIntro: true,
      };
      lastConfigRef.current = cfg;
      setLastConfig(cfg);
      setScreen('race');
      activeEngine.applySettings({ ...settingsForDiscipline(currentSave, cfg.carId), cameraMode: perCarCam });
      activeEngine.startRace(cfg);
    } else {
      const currentSave = saveRef.current;
      const eq = getEquippedForCar(currentSave, currentSave.selectedCarId);
      activeEngine.enterMenuFlyover(currentSave.selectedCarId, eq.liveryId, eq);
    }
    }).catch((err: unknown) => {
      if (!cancelled) setWebglError(err instanceof Error ? err.message : '3D race assets could not be loaded.');
    });
    return () => {
      cancelled = true;
      engine?.dispose();
      if (engineRef.current === engine) engineRef.current = null;
      soundEngine.stopIntroMusic();
    };
  }, [engineMountKey, handleBestTimeTrialLap, handleRaceComplete, updateSave]);

  // Apply settings updates to engine & sound
  useEffect(() => {
    engineRef.current?.applySettings(screen === 'race' && lastConfig ? settingsForDiscipline(save, lastConfig.carId) : save.settings);
    soundEngine.updateSettings(save.settings.audio);
  }, [save.settings, save.gearboxByDiscipline, screen, lastConfig, save]);

  const launchRace = useCallback(
    (opts: {
      mode: RaceMode;
      trackId: string;
      carId: string;
      difficulty: Difficulty;
      weather: WeatherMode;
      light?: SessionLight;
      laps: number;
      showGhost?: boolean;
      modeAssist?: ModeAssistSetting;
      startingCompound?: TyreCompound;
      tutorialLesson?: TutorialLesson;
      skipIntro?: boolean;
      keepChamp?: boolean;
      championshipFormat?: ChampionshipFormat;
      contractId?: string;
      bonusTrackIds?: string[];
      sessionDriverName?: string;
      championshipDistance?: WorldRaceDistance;
      seasonYear?: number;
      teamStrategy?: StrategyProfile;
      teamSession?: TeamSession;
      teamGrid?: ChampionshipStanding[];
      strategy?: TeamWeekend;
      chassisSetup?: ChassisSetup;
    }) => {
      unlockAudioOnce();
      soundEngine.stopIntroMusic();
      setFullscreenNotice('');
      setFullscreenUnavailable(false);


      const currentSave = saveRef.current;
      const joining = opts.mode === 'championship' && !opts.keepChamp;
      const contract = joining ? contractOffers(currentSave, opts.seasonYear ?? 2026).find(({ id }) => id === opts.contractId) : undefined;
      if (opts.contractId && (!contract || contract.carId !== opts.carId || activeSeasons(currentSave).some((season) => season.contract))) {
        setEntryNotice('That seat is unavailable. Finish or leave your current team contract before signing another.');
        return;
      }
      if (!canEnterTrack(currentSave, opts.trackId) && !opts.keepChamp) {
        setEntryNotice('Earn this circuit in Rewards before entering.');
        return;
      }
      const competitiveEntry = opts.mode === 'quick_race' || (opts.mode === 'championship' && !opts.keepChamp);
      if (competitiveEntry && isCarCommitted(currentSave, opts.carId)) {
        setEntryNotice('That car is entered in a championship. Finish its season or choose a different car.');
        setSetupMode(opts.mode);
        setScreen('setup');
        return;
      }
      if (opts.mode === 'free_run' && getVenueRules(opts.trackId).access !== 'test') {
        setEntryNotice('This circuit is closed to public free driving. Choose a test venue or enter an organized session.');
        setSetupMode('free_run');
        setScreen('setup');
        return;
      }
      setEntryNotice('');
      const resolvedAssist = opts.modeAssist ?? currentSave.settings.assists.modeAssist;
      const resolvedCompound =
        opts.startingCompound ?? currentSave.lastRaceSetup.startingCompound ?? 'hybrid_medium';

      if (opts.mode === 'championship' && !opts.keepChamp) {
        const enteredAt = new Date().toISOString();
        const freshChamp: ChampionshipState = {
          enteredAt,
          contract,
          teamStrategy: opts.teamStrategy ?? contract?.recommendedProfile,
          active: true,
          roundIndex: 0,
          trackIds: [...(contract ? seasonCalendar(opts.seasonYear ?? 2026, enteredAt) : (opts.championshipFormat ?? 'world') === 'club'
            ? rallySeasonCalendar(opts.seasonYear ?? 2026, enteredAt) : seasonCalendar(opts.seasonYear ?? 2026, enteredAt)).map((event) => event.trackId),
            ...(!contract ? unlockedBonusTracks(currentSave).filter(({ id }) => opts.bonusTrackIds?.includes(id)).map(({ id }) => id) : [])],
          seasonYear: opts.seasonYear ?? 2026,
          difficulty: opts.difficulty,
          carId: opts.carId,
          format: contract ? 'world' : opts.championshipFormat ?? 'world',
          distance: opts.championshipDistance,
          laps: opts.laps,
          opener: { weather: opts.weather, light: opts.light },
          completedRounds: 0,
          standings: createChampionshipGrid(contract ? 'world' : opts.championshipFormat ?? 'world', {
            name: currentSave.driverName, carId: opts.carId,
            liveryId: contract?.teamId ?? getEquippedForCar(currentSave, opts.carId).liveryId,
          }, contract),
        };
        freshChamp.weekend = {
          ...getTeamWeekend(freshChamp, weekendDetails(freshChamp).laps, opts.weather), chassisSetup: opts.chassisSetup,
        };
        freshChamp.weekend.stock = allocation(weekendDetails(freshChamp).laps);
        championshipRef.current = freshChamp;
        setChampionship(freshChamp);
        if (contract) setPressRelease(contract.teamName + ' confirms ' + currentSave.driverName + ' and ' + contract.teammate + ' for ' + freshChamp.seasonYear + '. ' + contract.reserve + ' joins as reserve.');
        updateSave((prev) => saveActiveChampionship(prev, freshChamp));
        setScreen('weekend');
        return;
      } else if (opts.mode !== 'championship' && !opts.teamSession) {
        setChampionship(null);
      }

      activeCarIdRef.current = opts.carId;
      const perCarCam = getCameraForCar(currentSave, opts.carId);
      if (perCarCam !== currentSave.settings.cameraMode) {
        engineRef.current?.applySettings({ ...currentSave.settings, cameraMode: perCarCam });
      }

      updateSave((prev) => {
        let next = prev;
        if (perCarCam !== next.settings.cameraMode) {
          next = {
            ...next,
            settings: { ...next.settings, cameraMode: perCarCam },
          };
        }
        if (opts.showGhost !== undefined && opts.showGhost !== prev.settings.showGhost) {
          next = {
            ...next,
            settings: { ...next.settings, showGhost: opts.showGhost },
          };
        }
        if (resolvedAssist !== next.settings.assists.modeAssist) {
          next = {
            ...next,
            settings: {
              ...next.settings,
              assists: { ...next.settings.assists, modeAssist: resolvedAssist },
            },
          };
        }
        if (opts.mode !== 'tutorial' && !opts.teamSession) {
          next = {
            ...updateLastRaceSetup(next, {
              trackId: opts.trackId,
              carId: opts.carId,
              difficulty: opts.difficulty,
              weather: opts.weather,
              light: opts.light,
              laps: opts.mode === 'time_trial' || opts.mode === 'free_run' || opts.mode === 'championship'
                ? next.lastRaceSetup.laps : opts.laps,
              modeAssist: resolvedAssist,
              startingCompound: resolvedCompound,
              chassisSetup: opts.chassisSetup,
            }),
            selectedCarId: next.ownedCarIds.includes(opts.carId) ? opts.carId : next.selectedCarId,
          };
        }
        return next;
      });

      const equipped = getEquippedForCar(currentSave, opts.carId);
      const eq = opts.strategy?.liveryId ? { ...equipped, liveryId: opts.strategy.liveryId } : equipped;
      const bestRec = currentSave.bestLapsByTrack[opts.trackId];
      const cfg: EngineRaceLaunchConfig = {
        raceId: `race_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        mode: opts.mode,
        trackId: opts.trackId,
        carId: opts.carId,
        driverName: opts.sessionDriverName ?? currentSave.driverName,
        ...equippedAppearance(currentSave),
        championshipGrid: opts.teamGrid ?? (opts.mode === 'championship' && championshipRef.current?.format === 'world'
          ? championshipRef.current.standings : undefined),
        teamSession: opts.teamSession,
        rallyStage: Boolean(opts.keepChamp && championshipRef.current?.format === 'club' &&
          (opts.mode === 'championship' || opts.teamSession === 'practice')),
        weekendLayout: opts.keepChamp ? championshipRef.current?.format === 'club' ? 'rally' : championshipRef.current?.format : undefined,
        strategy: opts.strategy, serviceBudget:currentSave.credits,
        chassisSetup: opts.chassisSetup,
        mediaFocus: opts.strategy?.mediaFocus,
        seasonYear: opts.strategy ? championshipRef.current?.seasonYear : undefined,
        sponsorTrackId: championshipRef.current?.weekend && opts.keepChamp
          ? championshipRef.current.trackIds[championshipRef.current.roundIndex] : opts.trackId,
        equipped: eq,
        laps: opts.laps,
        difficulty: opts.difficulty,
        weather: opts.weather,
        light: opts.light,
        startingCompound: resolvedCompound,
        modeAssist: resolvedAssist,
        ghostFrames: opts.mode === 'time_trial' && !opts.teamSession ? bestRec?.ghost : undefined,
        previousBestLapMs: opts.teamSession ? null : bestRec?.bestLapMs ?? null,
        tutorialLesson: opts.tutorialLesson,
        skipIntro: opts.skipIntro,
      };
      lastConfigRef.current = cfg;
      setLastConfig(cfg);
      setResults(null);
      setHud(null);
      setScreen('race');
      const engine = engineRef.current;
      if (engine) {
        pendingRaceRef.current = null;
        try {
          engine.applySettings({ ...settingsForDiscipline(currentSave, cfg.carId), cameraMode: perCarCam });
          engine.startRace(cfg);
        } catch (error) {
          setWebglError(error instanceof Error ? error.message : 'The race could not start.');
        }
      } else {
        pendingRaceRef.current = cfg;
      }
    },
    [unlockAudioOnce, updateSave]
  );

  const handleQuickRaceNow = useCallback(() => {
    const currentSave = saveRef.current;
    const last = currentSave.lastRaceSetup;
    const carId = [last.carId, currentSave.selectedCarId, ...currentSave.ownedCarIds]
      .find((id) => currentSave.ownedCarIds.includes(id) && !isCarCommitted(currentSave, id)) ?? currentSave.selectedCarId;
    launchRace({
      mode: 'quick_race',
      trackId: last.trackId || TRACKS[0].id,
      carId,
      difficulty: last.difficulty,
      weather: last.weather,
      light: last.light,
      laps: last.laps,
      modeAssist: last.modeAssist,
      startingCompound: last.startingCompound,
      chassisSetup: last.chassisSetup,
    });
  }, [launchRace]);

  const resumeChampionship = useCallback((state: ChampionshipState | null) => {
    const event = state && nextChampionshipEvent(state);
    if (!event) return;
    const { laps, weather } = weekendDetails(event);
    event.weekend = getTeamWeekend(event, laps, weather);
    if (!event.weekend.stock) {
      event.weekend.stock = allocation(laps);
      if (event.workshopDamage) event.weekend.stock.damage = {...event.workshopDamage};
      const carried = event.weekend.rallyCarCondition;
      if (carried) {
        event.weekend.stock.damage = {...carried.damage};
        event.weekend.stock.sets[0] = {compound:carried.compound,wear:carried.tyreWear};
      }
    }
    championshipRef.current = event;
    setChampionship(event);
    updateSave((prev) => saveActiveChampionship(prev, event));
    const eq = getEquippedForCar(saveRef.current, event.carId);
    engineRef.current?.enterMenuFlyover(event.carId, eq.liveryId, eq);
    setScreen('weekend');
  }, [updateSave]);

  const handleContinueChampionship = useCallback((carId: string) => {
    resumeChampionship(activeSeasons(saveRef.current).find((season) => seasonKey(season) === carId) ?? null);
  }, [resumeChampionship]);

  const handleLeaveSeason = useCallback(() => {
    const season = championshipRef.current;
    if (!season) return;
    updateSave((prev) => withdrawFromSeason(prev, seasonKey(season)));
    championshipRef.current = null;
    setChampionship(null);
    setScreen('home');
  }, [updateSave]);

  const workshop = (action: Part | 'buy' | number) => {
    const season = championshipRef.current;
    const weekend = season?.weekend;
    if (!season || !weekend?.stock) return;
    const stock = structuredClone(weekend.stock);
    let cost = 0;
    if (action === 'buy') {
      cost = setPrice;
      stock.sets.push({wear:0});
      stock.selected = stock.sets.length-1;
    } else if (typeof action === 'number') {
      if (!stock.sets[action]) return;
      stock.selected = action;
    } else {
      cost = quote(action,stock.damage[action]);
      stock.damage[action] = 0;
    }
    if (cost > saveRef.current.credits) return;
    const startingCompound = stock.sets[stock.selected].compound ?? weekend.startingCompound;
    const rallyCarCondition = weekend.rallyCarCondition && {compound:startingCompound,damage:stock.damage,tyreWear:stock.sets[stock.selected].wear};
    const next = {...season,weekend:{...weekend,stock,startingCompound,rallyCarCondition}};
    championshipRef.current = next;
    setChampionship(next);
    updateSave(prev => saveActiveChampionship({...prev,credits:prev.credits-cost},next));
  };

  const handleWeekendChange = useCallback((weekend: TeamWeekend) => {
    const season = championshipRef.current;
    const previous = season?.weekend;
    if (!season || !previous) return;
    const day = getWeekendDay(previous, season.format === 'club');
    const setupLocked = season.format === 'club' ? (previous.rallyStageIndex ?? 0) > 0 : day === 'race';
    const mediaClosed = day !== 'media';
    const service = !previous.rallyServiced && weekend.rallyServiced && previous.rallyCarCondition;
    const rallyCarCondition = service
      ? { compound: weekend.startingCompound, tyreWear: 0, damage: {
        frontWing: 0, suspension: service.damage.suspension * .25, steering: service.damage.steering * .25,
      } }
      : previous.rallyCarCondition;
    const next = { ...season, weekend: {
      ...weekend,
      mediaFocus: mediaClosed ? previous.mediaFocus : weekend.mediaFocus,
      mediaPublished: previous.mediaPublished || (!mediaClosed && weekend.mediaPublished && Boolean(weekend.mediaFocus)),
      liveryId: mediaClosed || previous.paintConfirmed ? previous.liveryId : weekend.liveryId,
      announceUpgrade: mediaClosed ? previous.announceUpgrade : weekend.announceUpgrade,
      upgrade: setupLocked || (mediaClosed && previous.announceUpgrade) ? previous.upgrade : weekend.upgrade,
      startingCompound: previous.stock?.sets[previous.stock.selected]?.compound ?? weekend.startingCompound,
      chassisSetup: setupLocked ? previous.chassisSetup : weekend.chassisSetup,
      rallyCarCondition,
      rallyServiced: previous.rallyServiced || weekend.rallyServiced,
    } };
    championshipRef.current = next;
    setChampionship(next);
    updateSave((prev) => saveActiveChampionship(prev, next));
  }, [updateSave]);

  const handleNumberOneDriver = useCallback((racerId: string, forSeason: boolean) => {
    const season = championshipRef.current;
    if (!season?.weekend) return;
    const next = {
      ...season,
      numberOneDriverRacerId: forSeason ? racerId : season.numberOneDriverRacerId,
      weekend: { ...season.weekend, numberOneDriverRacerId: racerId },
    };
    championshipRef.current = next;
    setChampionship(next);
    updateSave((previous) => saveActiveChampionship(previous, next));
  }, [updateSave]);

  const handleDriverReview = useCallback((review: DriverReview) => {
    const season = championshipRef.current;
    if (!season?.lastDebrief || season.lastDebrief.review) return;
    const next = { ...season, lastDebrief: { ...season.lastDebrief, review } };
    championshipRef.current = next;
    setChampionship(next);
    if ((next.completedRounds ?? 0) < next.trackIds.length) updateSave((prev) => saveActiveChampionship(prev, next));
  }, [updateSave]);

  const handleMeetingDecision = useCallback((driverChoice: StrategyProfile, agreed: StrategyProfile, wholeSeason: boolean) => {
    const season = championshipRef.current;
    if (!season?.weekend || season.weekend.meeting) return;
    const { track, laps, weather } = weekendDetails(season);
    const { startingCompound, pace, stops } = recommendedStrategy(track.id, laps, weather, agreed, compileTrack(track));
    const next = { ...season, teamStrategy: wholeSeason ? agreed : season.teamStrategy,
      weekend: { ...season.weekend,
        startingCompound: season.format === 'club' && season.weekend.rallyServiced ? season.weekend.startingCompound : startingCompound,
        pace, stops, profile: wholeSeason ? undefined : agreed, meeting: { driverChoice, agreed } } };
    championshipRef.current = next;
    setChampionship(next);
    updateSave((prev) => saveActiveChampionship(prev, next));
  }, [updateSave]);

  const handleWeekendDrive = useCallback((teamSession?: TeamSession) => {
    const season = championshipRef.current;
    if (!season?.weekend) return;
    const stage = getWeekendDay(season.weekend, season.format === 'club');
    const requested = teamSession === 'qualifying' ? 'qualifying' : teamSession ? 'practice' : 'race';
    if (stage !== requested || (teamSession === 'reserve_practice' && !season.contract)) return;
    const { track, length, laps, weather, light } = weekendDetails(season);
    const grid = (season.format === 'club' ? rallyRoadOrder(season) : qualifyingOrder(season, length, weather)).map(({ driver }) => driver);
    const liveryId = grid.find((driver) => driver.isPlayer)?.liveryId;
    launchRace({
      mode: teamSession ? 'time_trial' : 'championship',
      trackId: track.id, carId: season.carId, difficulty: season.difficulty, weather,
      light: teamSession === 'qualifying' ? 'dusk' : teamSession ? 'day' : light,
      laps: teamSession === 'qualifying' ? 99 : teamSession ? season.format === 'club' ? 1 : 2 : laps,
      teamSession, keepChamp: true,
      sessionDriverName: teamSession === 'reserve_practice' ? season.contract?.reserve : undefined,
      startingCompound: season.weekend.startingCompound,
      strategy: {
        ...season.weekend,
        liveryId,
        numberOneDriverRacerId: season.weekend.numberOneDriverRacerId ?? season.numberOneDriverRacerId ?? 'player',
      },
      chassisSetup: season.weekend.chassisSetup, skipIntro: Boolean(teamSession) || season.format === 'club',
      teamGrid: teamSession === 'practice' && season.format === 'club' ? undefined : grid,
    });
  }, [launchRace]);

  const handleStartPractice = useCallback(
    (lesson: TutorialLesson) => {
      launchRace({
        mode: 'tutorial',
        trackId: TRACKS[0].id,
        carId: saveRef.current.selectedCarId,
        difficulty: 'rookie',
        weather: 'clear',
        laps: 2,
        tutorialLesson: lesson,
        skipIntro: true,
      });
    },
    [launchRace]
  );

  const handleRestartRace = useCallback(() => {
    if (!lastConfig) return;
    launchRace({
      mode: lastConfig.mode,
      trackId: lastConfig.trackId,
      carId: lastConfig.carId,
      difficulty: lastConfig.difficulty,
      weather: lastConfig.weather,
      light: lastConfig.light,
      laps: lastConfig.laps,
      modeAssist: lastConfig.modeAssist,
      startingCompound: lastConfig.startingCompound,
      tutorialLesson: lastConfig.tutorialLesson,
      teamSession: lastConfig.teamSession,
      sessionDriverName: lastConfig.driverName,
      teamGrid: lastConfig.championshipGrid,
      strategy: lastConfig.strategy,
      chassisSetup: lastConfig.chassisSetup,
      skipIntro: true,
      keepChamp: championship?.active,
    });
  }, [championship?.active, lastConfig, launchRace]);

  const handleNextEvent = useCallback(() => {
    const eligibleTracks = [...TRACKS, ...unlockedBonusTracks(saveRef.current)];
    const currentIdx = eligibleTracks.findIndex((t) => t.id === (lastConfig?.trackId ?? TRACKS[0].id));
    const nextTrack = eligibleTracks[(currentIdx + 1) % eligibleTracks.length];
    const last = saveRef.current.lastRaceSetup;
    launchRace({
      mode: lastConfig?.mode === 'time_trial' ? 'time_trial' : 'quick_race',
      trackId: nextTrack.id,
      carId: lastConfig?.carId ?? saveRef.current.selectedCarId,
      difficulty: lastConfig?.difficulty ?? last.difficulty,
      weather: lastConfig?.weather ?? last.weather,
      light: lastConfig?.light ?? last.light,
      laps: lastConfig?.mode === 'time_trial' ? 99
        : lastConfig?.mode === 'free_run' || lastConfig?.mode === 'tutorial' ? last.laps
        : lastConfig?.laps ?? last.laps,
      modeAssist: lastConfig?.modeAssist ?? last.modeAssist,
      startingCompound: lastConfig?.startingCompound ?? last.startingCompound,
      chassisSetup: lastConfig?.chassisSetup,
    });
  }, [lastConfig, launchRace]);

  const handleNextChampionshipRound = useCallback(() => {
    resumeChampionship(championshipRef.current);
  }, [resumeChampionship]);

  const openGarage = useCallback(() => {
    unlockAudioOnce();
    soundEngine.playMenuClick();
    const currentSave = saveRef.current;
    const eq = getEquippedForCar(currentSave, currentSave.selectedCarId);
    setResults(null);
    engineRef.current?.enterGarageShowroom(currentSave.selectedCarId, eq.liveryId, eq);
    setScreen('garage');
  }, [unlockAudioOnce]);

  const openRewards = useCallback(() => {
    unlockAudioOnce();
    soundEngine.playMenuClick();
    setScreen('rewards');
  }, [unlockAudioOnce]);

  const returnToHome = useCallback(() => {
    soundEngine.silenceLooping();
    const currentSave = saveRef.current;
    const eq = getEquippedForCar(currentSave, currentSave.selectedCarId);
    setChampionship(currentSave.activeChampionship);
    setResults(null);
    setScreen('home');
    engineRef.current?.enterMenuFlyover(currentSave.selectedCarId, eq.liveryId, eq);
    soundEngine.startIntroMusic();
  }, []);

  // Predictable Escape key navigation from menus back to Home
  useEffect(() => {
    if (screen !== 'weekend' && screen !== 'setup' && screen !== 'garage' && screen !== 'shop' && screen !== 'settings' && screen !== 'rewards' && screen !== 'podium') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPortrait || e.code !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      soundEngine.playMenuClick();
      if (screen === 'podium') {
        setScreen('results');
      } else if (screen === 'weekend' || screen === 'garage' || screen === 'shop' || screen === 'rewards') {
        returnToHome();
      } else {
        setScreen('home');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPortrait, returnToHome, screen]);

  return (
    <DriverLook.Provider value={{slot:save.avatarSlot,headwear:save.photoHeadwear}}><main ref={viewportRef} data-touch-device={mobileDevice} data-ipad={ipad} data-fullscreen={fullscreenActive} className="game-viewport relative w-full overflow-hidden bg-[#0B0F14]" data-reduced-motion={save.settings.reducedMotion}>
      <div inert={displayBlocked} className="absolute inset-0">
      {/* Dedicated WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas-container"
        className="absolute inset-0 z-0 w-full h-full"
      />

      {screen === 'intro' && (
        <IntroOverlay
          audioUnlocked={audioUnlocked}
          onUnlockAudio={() => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
          }}
          onEnter={() => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
            soundEngine.startIntroMusic();
            setScreen('home');
          }}
          onQuickRace={handleQuickRaceNow}
          onPractice={() => handleStartPractice('first_drive')}
        />
      )}

      {screen === 'home' && (
        <HomeMenu
          displayControl={!isPortrait && mobileDevice && !installedDisplay && (
            <div>
              <button type="button" onClick={enableFullscreen} className="career-button">{fullscreenActive ? 'Exit fullscreen' : 'Enter fullscreen'}</button>
              {fullscreenNotice && <p role="status" className="text-xs text-sky-100">{fullscreenNotice}</p>}
            </div>
          )}
          save={save}
          onSaveDriverName={(value, avatarSlot, photoHeadwear) => {
            updateSave(previous => ({...setDriverName(previous, value),avatarSlot,photoHeadwear}));
            setChampionship(previous => previous ? {
              ...previous,
              standings: previous.standings.map(row => row.isPlayer ? { ...row, name: value } : row),
            } : previous);
          }}
          audioUnlocked={audioUnlocked}
          onUnlockAudio={() => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
          }}
          saveRecoveryNotice={saveRecoveryNotice}
          onDismissSaveNotice={() => setSaveRecoveryNotice(null)}
          onQuickLaunchNow={handleQuickRaceNow}
          onContinueChampionship={handleContinueChampionship}
          onStartPractice={handleStartPractice}
          onStartMode={(mode) => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
            setEntryNotice('');
            setSetupMode(mode);
            setScreen('setup');
          }}
          onOpenGarage={openGarage}
          onOpenRewards={openRewards}
          onOpenShop={() => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
            const eq = getEquippedForCar(save, save.selectedCarId);
            engineRef.current?.enterGarageShowroom(save.selectedCarId, eq.liveryId, eq);
            setScreen('shop');
          }}
          onOpenSettings={() => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
            setScreen('settings');
          }}
          onOpenDriveSync={() => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
            setShowDriveModal(true);
          }}
        />
      )}

      {screen === 'setup' && (
        <RaceSetupModal
          mode={setupMode}
          save={save}
          entryNotice={entryNotice}
          onBack={() => setScreen('home')}
          onOpenGarage={openGarage}
          onUpdateSettings={(nextSettings, carId) =>
            updateSave((prev) => saveDisciplineSettings(prev, carId, nextSettings))
          }
          onLaunch={(opts) => launchRace(opts)}
        />
      )}

      {(screen === 'garage' || screen === 'shop' || screen === 'rewards') && (
        <GarageShopView
          initialTab={screen}
          save={save}
          onEquipMerch={(id) => updateSave((prev) => {
            const reward = CAREER_REWARDS.find((item) => item.id === id);
            if (!reward?.slot || careerRewardProgress(prev, reward) < reward.amount) return prev;
            const slot = reward.slot;
            return { ...prev, [slot]: prev[slot] === id ? undefined : id };
          })}
          onPreviewCar={(carId, liveryId, equipped) => {
            engineRef.current?.enterGarageShowroom(carId, liveryId, equipped);
          }}
          onSelectCar={(carId) => {
            soundEngine.playMenuClick();
            updateSave((prev) => ({ ...prev, selectedCarId: carId }));
          }}
          onBuyCar={(carId) => {
            soundEngine.playMenuClick();
            const res = purchaseCar(saveRef.current, carId);
            if (res.ok) {
              setSave(res.save);
              persistSaveData(res.save);
            }
            return { ok: res.ok, error: res.error };
          }}
          onBuyLivery={(liveryId) => {
            soundEngine.playMenuClick();
            const res = purchaseLivery(saveRef.current, liveryId);
            if (res.ok) {
              setSave(res.save);
              persistSaveData(res.save);
            }
            return { ok: res.ok, error: res.error };
          }}
          onEquipLivery={(carId, liveryId) => {
            soundEngine.playMenuClick();
            updateSave((prev) => equipLiveryForCar(prev, carId, liveryId));
          }}
          onEquipSteeringWheel={(carId, wheelType: SteeringWheelType) => {
            soundEngine.playMenuClick();
            updateSave((prev) => equipSteeringWheelForCar(prev, carId, wheelType));
          }}
          onBuyUpgrade={(upgradeId) => {
            soundEngine.playMenuClick();
            const res = purchaseUpgrade(saveRef.current, upgradeId);
            if (res.ok) {
              setSave(res.save);
              persistSaveData(res.save);
            }
            return { ok: res.ok, error: res.error };
          }}
          onEquipUpgrade={(carId, cat: UpgradeCategory, upgradeId) => {
            soundEngine.playMenuClick();
            updateSave((prev) => equipUpgradeForCar(prev, carId, cat, upgradeId));
          }}
          onBack={returnToHome}
        />
      )}

      {screen === 'weekend' && championship?.weekend && (() => {
        const { laps, length, weather } = weekendDetails(championship);
        return <TeamWeekendView ownedLiveryIds={save.ownedLiveryIds} season={championship} weekend={championship.weekend} laps={laps} weather={weather}
          credits={save.credits} workshop={workshop} grid={championship.format === 'club' ? rallyRoadOrder(championship) : qualifyingOrder(championship, length, weather)} onChange={handleWeekendChange}
          onNumberOne={handleNumberOneDriver}
          onDrive={handleWeekendDrive} onMeeting={handleMeetingDecision} onLeave={handleLeaveSeason} onRace={() => handleWeekendDrive()} onBack={returnToHome} />;
      })()}

      {screen === 'settings' && (
        <SettingsTutorialModal
          settings={save.settings}
          liveTiltSteer={liveTiltSteer}
          tiltRawDeg={tiltRawDeg}
          tiltOrientationLabel={tiltOrientationLabel}
          tiltSupported={tiltSupported}
          tiltHasSignal={tiltHasSignal}
          onUpdateSettings={(nextSettings) =>
            updateSave((prev) => ({ ...prev, settings: nextSettings }))
          }
          onEnableTilt={handleEnableTilt}
          onCalibrateTilt={handleCalibrateTilt}
          onStartTutorial={handleStartPractice}
          onBack={() => setScreen('home')}
          onOpenDriveSync={() => {
            unlockAudioOnce();
            soundEngine.playMenuClick();
            setShowDriveModal(true);
          }}
          onPreviewVoice={(role) => {
            const examples = {
              engineer: 'Copy. Save the tyres now and pit at the planned lap.',
              adviser: 'The track is drying. Grip is improving through the next sector.',
              teammate: 'I am behind you in clean air.',
              codriver: 'Tight left onto gravel.',
            };
            soundEngine.playCoachCallout(examples[role], 'high', role);
          }}
        />
      )}

      {screen === 'weekend' && pressRelease && <div className="absolute inset-0 z-50 grid place-items-center bg-black/75 p-4">
        <section role="dialog" aria-label="Team announcement" className="max-w-lg rounded-xl border-l-4 border-teal-400 bg-slate-900 p-5 text-white">
          <small className="uppercase tracking-widest text-teal-300">Team announcement / Driver line-up</small>
          <h2 className="my-4 text-xl font-bold">{pressRelease}</h2>
          <button className="career-button" onClick={() => setPressRelease('')}>Join the team</button>
        </section>
      </div>}
      {screen === 'race' && victory && results && <div className="absolute inset-x-0 bottom-[8%] z-40 flex flex-wrap items-center justify-center gap-2 bg-black/75 p-2 text-white">
        <strong className="text-amber-300">P1 / {save.driverName}</strong>
        <button className="career-button" onClick={() => engineRef.current?.celebrateWin('pump')}>Fist pump</button>
        <button className="career-button" onClick={() => engineRef.current?.celebrateWin('signature')}>Signature</button>
        <button className="career-button" onClick={() => engineRef.current?.celebrateWin('badge')}>Tap team badge</button>
        <button className="career-button" onClick={() => engineRef.current?.celebrateWin('salute')}>Salute fans</button>
        <button className="career-button" onClick={() => engineRef.current?.celebrateWin('double')}>Both fists</button>
        <button className="career-button" onClick={() => engineRef.current?.celebrateWin('point')}>Tribute to fans</button>
        <button className="career-button" onClick={() => {
          setVictory(false);
          engineRef.current?.enterPodium(results);
          setScreen('podium');
        }}>To podium</button>
      </div>}
      {screen === 'race' && !victory && !isPortrait && hud && lastConfig && (
        <RaceHUD
          hud={hud}
          mode={lastConfig.mode}
          teamSession={lastConfig.teamSession}
          spectatorSession={lastConfig.teamSession === 'reserve_practice'}
          completedRaces={save.totalRaces}
          driveMs={save.competitiveDriveMs ?? 0}
          onStrategyCall={(call) => engineRef.current?.changeRaceStrategy(call)}
          onReportDriver={(driver, reason) => engineRef.current?.reportDriver(driver, reason)}
          onSkipFormation={() => engineRef.current?.skipFormationLap()}
          trackId={lastConfig.trackId}
          settings={settingsForDiscipline(save, lastConfig.carId)}
          liveTiltSteer={liveTiltSteer}
          tiltRawDeg={tiltRawDeg}
          tiltOrientationLabel={tiltOrientationLabel}
          onUpdateSettings={(nextSettings) =>
            updateSave((prev) => saveDisciplineSettings(prev, lastConfig.carId, nextSettings))
          }
          onEnableTilt={handleEnableTilt}
          onCalibrateTilt={handleCalibrateTilt}
          onTouchInput={handleTouchInput}
          onToggleDrivingMode={() => engineRef.current?.toggleDrivingMode()}
          onCyclePaceMode={() => engineRef.current?.cyclePaceMode()}
          onRadioPanelChange={handleRadioPanelChange}
          onTeamRadio={(topic) => engineRef.current?.requestTeamRadio(save.totalRaces, save.competitiveDriveMs ?? 0, topic)}
          onHorn={(down) => engineRef.current?.setHornPressed(down)}
          onToggleIndicator={(dir) => engineRef.current?.toggleIndicator(dir)}
          onShiftGear={(delta) => engineRef.current?.shiftGear(delta)}
          onRepeatPractice={() => engineRef.current?.repeatPracticeRun()}
          onCycleCamera={() => {
            engineRef.current?.cycleCamera();
          }}
          onSetCamera={(camMode: CameraMode) => {
            engineRef.current?.setCameraMode(camMode);
          }}
          onTogglePause={() => {
            engineRef.current?.setPaused(hud.phase !== 'paused');
          }}
          onResume={() => engineRef.current?.setPaused(false)}
          onFullscreen={mobileDevice && !installedDisplay ? enableFullscreen : undefined}
          fullscreenActive={fullscreenActive}
          fullscreenNotice={fullscreenNotice}
          onRestart={handleRestartRace}
          onExitToMenu={lastConfig.teamSession ? () => resumeChampionship(championshipRef.current) : returnToHome}
          onRequestPit={(compound: TyreCompound) =>
            engineRef.current?.requestPitStop(compound)
          }
          onSelectCompound={(compound: TyreCompound) =>
            engineRef.current?.setPitCompound(compound)
          }
          onTriggerRecovery={() => engineRef.current?.triggerManualRecovery()}
          onSkipIntro={() => engineRef.current?.skipIntroCam()}
          onFinishTimeTrialEarly={() => engineRef.current?.finishSessionEarly()}
          onFinishFreeRun={() => engineRef.current?.finishSessionEarly()}
        />
      )}

      {screen === 'podium' && results && (
        <PodiumCeremony summary={results} venue={getTrackById(results.trackId).name}
          reducedMotion={save.settings.reducedMotion} onResults={() => setScreen('results')} />
      )}

      {screen === 'results' && results && (
        <ResultsModal
          summary={results}
          giftCarIds={giftCarIds}
          save={save}
          championship={championship}
          onDriverReview={handleDriverReview}
          onRestart={handleRestartRace}
          onNextEvent={handleNextEvent}
          onNextChampRound={handleNextChampionshipRound}
          onOpenGarage={openGarage}
          onOpenRewards={openRewards}
          onExitMenu={returnToHome}
        />
      )}

      {/* WebGL Context Lost Banner */}
      {webglContextLost && !webglError && (
        <div
          role="status"
          data-testid="webgl-context-lost-banner"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded bg-amber-950/95 border border-amber-400 text-amber-200 text-xs font-semibold shadow-lg"
        >
          3D graphics context paused by browser — restoring track view automatically…
        </div>
      )}

      {/* WebGL Unavailable Fallback */}
      {webglError && (
        <div
          role="alert"
          data-testid="webgl-error-fallback"
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0B0F14]/96 text-center"
        >
          <div className="max-w-md rounded-lg bg-[#111720] border border-rose-500/60 p-6 space-y-3">
            <h2 className="font-display text-xl font-bold uppercase text-white">
              3D WebGL Renderer Unavailable
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {webglError} Enable hardware acceleration or WebGL in your browser settings to render the 3D circuit.
            </p>
            <button
              type="button"
              onClick={() => setEngineMountKey((k) => k + 1)}
              className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase text-xs cursor-pointer"
            >
              Retry 3D Graphics
            </button>
          </div>
        </div>
      )}

      {/* Google Drive Cloud Save Modal */}
      {showDriveModal && (
        <Suspense fallback={<div role="status" className="fixed inset-0 z-40 grid place-items-center bg-slate-950/80 text-sm text-white">Opening cloud saves…</div>}>
          <GoogleDriveSyncModal
            save={save}
            onRestoreSave={(restored) => {
              setSave(restored);
              persistSaveData(restored);
              setChampionship(restored.activeChampionship);
              soundEngine.updateSettings(restored.settings.audio);
              engineRef.current?.applySettings(restored.settings);
              if (screen === 'home') {
                const eq = getEquippedForCar(restored, restored.selectedCarId);
                engineRef.current?.enterMenuFlyover(restored.selectedCarId, eq.liveryId, eq);
              }
            }}
            onClose={() => setShowDriveModal(false)}
          />
        </Suspense>
      )}

      </div>

      {displayBlocked && (
        <RotateDeviceGuard
          portrait={isPortrait}
          onForceLandscape={needsFullscreen || (!fullscreenActive && !installedDisplay && canRequestFullscreen()) ? enterLandscape : undefined}
          onBack={needsFullscreen && !isPortrait ? returnToHome : undefined}
          status={fullscreenNotice}
          racing={screen === 'race'}
        />
      )}
    </main></DriverLook.Provider>
  );
}
