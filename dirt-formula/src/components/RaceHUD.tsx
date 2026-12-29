import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CloudRain,
  CloudSnow,
  Compass,
  Flag,
  Maximize2,
  Pause,
  RotateCcw,
  Sun,
  Volume2,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import { DriverPhoto } from "./DriverPhoto";
import { getLiveryById, COMPOUND_SPECS } from '../data/cars';
import { STRATEGY_CALLS } from '../sim/raceDecisions';
import { SignalControls } from './SignalControls';
import { RADIO_PROMPTS, radioUnlocked, type RadioTopic } from '../sim/teamRadio';
import { RaceTelemetry } from './RaceTelemetry';
import { TouchShifterSelector } from './TouchShifterSelector';
import { Headphones, Radio, ShieldAlert } from 'lucide-react';
import type { RaceStrategyCall, StewardReview, TeamSession } from '../types/game';
import { MobileShiftRail } from './MobileShiftRail';
import { formatRaceTime as formatLapTime } from '../sim/raceTiming';
import { RaceTimingTower, StewardReportControl } from './RaceTimingTower';
import { KeyboardControls } from './KeyboardControls';
import { useTouchDrivingLayout } from '../pwa/useTouchDrivingLayout';
import { isTouchPrimaryDevice } from '../pwa/usePWA';
import { getTrackById } from '../data/tracks';
import { mapTouchWheelOffsetToSteer } from '../sim/controls';
import { RaceMap } from './RaceMap';
import { resetInCarCameraSettings } from '../storage/saveSystem';
import {
  CameraMode,
  DrivetrainMode,
  GameSettings,
  GraphicsQuality,
  ModeAssistSetting,
  RaceHudSnapshot,
  RaceMode,
  SteeringMode,
  TransmissionMode,
  TyreCompound,
} from '../types/game';

interface RaceHUDProps {
  hud: RaceHudSnapshot;
  mode: RaceMode;
  teamSession?: TeamSession;
  spectatorSession?: boolean;
  completedRaces: number;
  driveMs: number;
  onStrategyCall: (call: RaceStrategyCall) => void;
  onReportDriver: (id: string, reason: StewardReview['reason']) => void;
  onSkipFormation: () => void;
  onRadioPanelChange: (open: boolean) => void;
  onTeamRadio: (topic: RadioTopic) => void;
  trackId: string;
  settings: GameSettings;
  liveTiltSteer: number;
  tiltRawDeg?: number;
  tiltOrientationLabel?: string;
  onUpdateSettings: (next: GameSettings) => void;
  onEnableTilt: () => Promise<void>;
  onCalibrateTilt: () => void;
  onTouchInput: (input: {
    throttle?: number;
    brake?: number;
    steer?: number;
    handbrake?: boolean;
  }) => void;
  onToggleDrivingMode: () => void;
  onCyclePaceMode: () => void;
  onHorn: (down: boolean) => void;
  onToggleIndicator: (dir: 'left' | 'right' | 'hazard') => void;
  onShiftGear: (delta: 1 | -1) => void;
  onRepeatPractice: () => void;
  onCycleCamera: () => void;
  onSetCamera: (mode: CameraMode) => void;
  onTogglePause: () => void;
  onResume: () => void;
  onFullscreen?: () => void;
  fullscreenActive: boolean;
  fullscreenNotice?: string;
  onRestart: () => void;
  onExitToMenu: () => void;
  onRequestPit: (compound: TyreCompound) => void;
  onSelectCompound: (compound: TyreCompound) => void;
  onTriggerRecovery: () => void;
  onSkipIntro: () => void;
  onFinishTimeTrialEarly: () => void;
  onFinishFreeRun: () => void;
}

function formatKeyCodeShort(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

const SURFACE_LABELS: Record<string, { text: string; color: string }> = {
  asphalt: { text: 'ASPHALT', color: 'text-slate-200' },
  dirt: { text: 'RED CLAY', color: 'text-amber-400' },
  gravel: { text: 'GRAVEL', color: 'text-orange-300' },
  mud: { text: 'WET MUD', color: 'text-yellow-500' },
};

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'near_chase', label: 'Near Chase' },
  { id: 'far_chase', label: 'Far Chase' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'driver', label: 'Driver View' },
  { id: 'nose', label: 'Nose Cam' },
];

export const RaceHUD: React.FC<RaceHUDProps> = ({
  hud,
  mode,
  trackId,
  settings,
  liveTiltSteer,
  tiltRawDeg = 0,
  tiltOrientationLabel = 'landscape-primary',
  onUpdateSettings,
  onEnableTilt,
  onCalibrateTilt,
  onTouchInput,
  onToggleDrivingMode,
  onCyclePaceMode,
  onRadioPanelChange,
  onTeamRadio,
  driveMs,
  onStrategyCall,
  onReportDriver,
  onSkipFormation,
  teamSession,
  spectatorSession = false,
  completedRaces,
  onHorn,
  onToggleIndicator,
  onShiftGear,
  onRepeatPractice,
  onCycleCamera,
  onSetCamera,
  onTogglePause,
  onResume,
  onFullscreen,
  fullscreenActive,
  fullscreenNotice,
  onRestart,
  onExitToMenu,
  onRequestPit,
  onSelectCompound,
  onTriggerRecovery,
  onSkipIntro,
  onFinishTimeTrialEarly,
  onFinishFreeRun,
}) => {
  const [selectedCompound, setSelectedCompound] = useState<TyreCompound>(hud.compound);
  const [radioOpen, setRadioOpen] = useState(false);
  useEffect(() => { if (hud.phase !== "racing") setRadioOpen(false); }, [hud.phase]);
  useEffect(() => {
    onRadioPanelChange(radioOpen);
    return () => onRadioPanelChange(false);
  }, [radioOpen, onRadioPanelChange]);
  const [mapExpanded, setMapExpanded] = useState(false);
  const steerPadRef = useRef<HTMLDivElement | null>(null);
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const rightToolbarRef = useRef<HTMLDivElement | null>(null);
  const pedalsRef = useRef<HTMLDivElement | null>(null);
  const activeSteerPointerId = useRef<number | null>(null);
  const [steerKnobX, setSteerKnobX] = useState(0);
  const [wheelSteer, setWheelSteer] = useState(0);

  const radioPaint = getLiveryById(hud.standings.find(r => r.isPlayer)?.liveryId ?? 'savanna_gold');
  const introTeam = hud.introTeamId;
  const introDrivers = hud.phase === 'intro_cam' ? hud.standings.filter(row => (row.teamId ?? row.liveryId) === introTeam) : [];
  const touchSettings = settings.touch;
  const touchLayout = useTouchDrivingLayout();
  const touchControls = touchLayout || isTouchPrimaryDevice();
  const showDriveControls = !spectatorSession && hud.phase !== 'intro_cam' && hud.phase !== 'paused' && hud.phase !== 'finished';
  useLayoutEffect(() => {
    const toolbar = rightToolbarRef.current;
    const pedals = pedalsRef.current;
    if (!toolbar || !pedals) return;
    const fitTimingTower = () => {
      const room = pedals.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom - 14;
      toolbar.style.setProperty('--timing-available-height', Math.max(0, Math.floor(room)) + 'px');
    };
    const observer = new ResizeObserver(fitTimingTower);
    observer.observe(toolbar);
    observer.observe(pedals);
    window.addEventListener('resize', fitTimingTower);
    fitTimingTower();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitTimingTower);
      toolbar.style.removeProperty('--timing-available-height');
    };
  }, [showDriveControls, touchControls, touchSettings.bottomOffset, touchSettings.size]);
  useEffect(() => {
    if (!touchControls) onTouchInput({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  }, [touchControls, onTouchInput]);
  const cameraMode = settings.cameraMode;
  const modeKeyLabel = formatKeyCodeShort(settings.modeToggleKey || 'KeyM');

  const sizeScale =
    touchSettings.size === 'compact'
      ? 'scale-90'
      : touchSettings.size === 'large'
        ? 'scale-110'
        : 'scale-100';

  const handleSteerPadPointer = (e: React.PointerEvent<HTMLDivElement>, active: boolean) => {
    if (!active) {
      if (activeSteerPointerId.current === e.pointerId) {
        activeSteerPointerId.current = null;
        setSteerKnobX(0);
        onTouchInput({ steer: 0 });
      }
      return;
    }
    if (e.type === 'pointerdown') {
      activeSteerPointerId.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (activeSteerPointerId.current !== e.pointerId) return;
    const rect = steerPadRef.current?.getBoundingClientRect();
    if (!rect) return;
    const rel = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const clamped = Math.max(-1, Math.min(1, rel));
    setSteerKnobX(clamped);
    onTouchInput({ steer: -clamped });
  };

  const handleWheelPointer = (e: React.PointerEvent<HTMLDivElement>, active: boolean) => {
    if (!active) {
      if (activeSteerPointerId.current === e.pointerId) {
        activeSteerPointerId.current = null;
        setWheelSteer(0);
        onTouchInput({ steer: 0 });
      }
      return;
    }
    if (e.type === 'pointerdown') {
      activeSteerPointerId.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (activeSteerPointerId.current !== e.pointerId) return;
    const rect = wheelRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const steerCmd = mapTouchWheelOffsetToSteer(dx, dy, rect.width * 0.5);
    setWheelSteer(steerCmd);
    onTouchInput({ steer: steerCmd });
  };

  const surfMeta = SURFACE_LABELS[hud.surface] ?? SURFACE_LABELS.asphalt;
  const wearPct = Math.round((1 - hud.tyreWear) * 100);
  const showDamageChip =
    hud.partDamage.frontWing > 0.08 ||
    hud.partDamage.suspension > 0.08 ||
    hud.partDamage.steering > 0.08;

  const partLabelClass = (dmg: number) =>
    dmg > 0.45 ? 'text-rose-400' : dmg > 0.16 ? 'text-amber-400' : 'text-emerald-400';

  const isRallyMode = hud.drivingMode === 'rally';
  const weatherMeta = hud.weather === 'rain'
    ? { label: 'RAIN', icon: <CloudRain className="w-2.5 h-2.5" />, style: 'bg-sky-500/20 text-sky-300' }
    : hud.weather === 'snow'
      ? { label: 'SNOW', icon: <CloudSnow className="w-2.5 h-2.5" />, style: 'bg-cyan-100/15 text-cyan-100' }
      : hud.weather === 'dust'
        ? { label: 'DUST', icon: <Wind className="w-2.5 h-2.5" />, style: 'bg-orange-400/15 text-orange-200' }
        : { label: hud.trackWetness > 0.05 ? 'DRYING' : 'DRY', icon: <Sun className="w-2.5 h-2.5" />, style: 'bg-amber-500/15 text-amber-300' };
  const isInCarView = cameraMode === 'cockpit' || cameraMode === 'driver';
  const compactInCarActive = Boolean(settings.inCar.compactHud && isInCarView);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none safe-area-inset select-none">
      {/* Intro Camera Skip Control */}
      {hud.phase === 'intro_cam' && (
        <div className="absolute inset-x-0 bottom-8 flex flex-col items-center gap-3 pointer-events-auto">
          <div className="px-4 py-1.5 rounded bg-[#0B0F14]/85 border border-slate-700 text-xs font-semibold uppercase tracking-widest text-amber-400">
            {getTrackById(trackId).name} · {hud.drivingMode.toUpperCase()} ({hud.modeAssist}) · {cameraMode.replace('_', ' ')}
          </div>
          {introDrivers.length > 0 && <section className="grid-reveal" style={{borderColor:getLiveryById(introDrivers[0].liveryId ?? 'savanna_gold').primary}}>
            <strong>{getLiveryById(introDrivers[0].liveryId ?? 'savanna_gold').team}</strong>
            <div>{introDrivers.map(row => <figure key={row.id}><DriverPhoto grid player={row.isPlayer} name={row.name} liveryId={introDrivers.find(r => r.isPlayer)?.liveryId ?? introDrivers[0].liveryId}/><figcaption>{row.name}</figcaption></figure>)}</div>
          </section>}
          <button
            type="button"
            onClick={onSkipIntro}
            className="px-5 py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase text-sm cursor-pointer"
          >
            Skip Intro
          </button>
        </div>
      )}

      {/* Top-Left Telemetry Cluster */}
      {hud.phase !== 'intro_cam' && (
        <div className="race-session-top absolute top-2.5 left-2.5 md:top-4 md:left-4 flex flex-col items-start gap-1.5">
          <div className="timing-ribbon flex items-stretch" style={{borderLeftColor:radioPaint.primary}}>
            {mode === 'free_run' ? (
              <div className="px-2.5 md:px-3 py-1.5 rounded bg-[#0B0F14]/88 border border-emerald-500/60 flex items-center gap-2 pointer-events-auto">
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-widest text-emerald-400">
                    FREE RUN
                  </div>
                  <div className="font-display text-sm md:text-base font-bold text-white leading-none">
                    LAP {hud.lap}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="hud-finish-free-run"
                  onClick={onFinishFreeRun}
                  className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500 hover:text-slate-950 border border-emerald-400/60 text-emerald-200 text-[10px] font-bold uppercase cursor-pointer flex items-center gap-1"
                >
                  <Flag className="w-3 h-3" />
                  Finish
                </button>
              </div>
            ) : (
              mode !== 'time_trial' &&
              mode !== 'tutorial' && (
                <div className="px-2.5 md:px-3.5 py-1.5 md:py-2 rounded bg-[#0B0F14]/88 border border-slate-700/80 flex flex-col justify-center">
                  <div className="text-[9px] md:text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                    Position
                  </div>
                  <div className="font-display text-xl md:text-3xl font-bold text-amber-400 leading-none">
                    P{hud.position}
                    <span className="text-[11px] md:text-xs text-slate-400 ml-0.5">/{hud.totalCars}</span>
                  </div>
                </div>
              )
            )}

            <div className="px-2.5 md:px-3.5 py-1.5 md:py-2 rounded bg-[#0B0F14]/88 border border-slate-700/80 flex flex-col justify-center">
              <div className="flex items-center gap-2 text-[9px] md:text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                <span>
                  {hud.practiceTelemetry?.active
                    ? 'SECTOR RUN'
                    : hud.rallyStage ? hud.powerStage ? 'POWER STAGE' : 'SPECIAL STAGE'
                    : mode === 'time_trial' || mode === 'free_run'
                      ? teamSession === 'qualifying' ? 'QUALIFYING' : teamSession === 'practice' ? 'PRACTICE' : 'LAP TIME'
                      : `LAP ${hud.lap}/${hud.totalLaps}`}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[8px] font-bold ${weatherMeta.style}`}
                >
                  {weatherMeta.icon}{weatherMeta.label}
                </span>
              </div>
              <div className="font-mono-num text-base md:text-xl font-bold text-white leading-tight">
                {formatLapTime(
                  hud.practiceTelemetry?.active
                    ? hud.practiceTelemetry.currentRunMs
                    : hud.currentLapMs
                )}
              </div>
              {hud.sessionRemainingMs !== undefined && <span className="font-mono-num text-xs text-amber-200">{formatLapTime(hud.sessionRemainingMs)} left</span>}
              {hud.bestLapMs !== null && !hud.practiceTelemetry?.active && (
                <div className="font-mono-num text-[10px] md:text-[11px] text-sky-400">
                  <span className="block">BEST {formatLapTime(hud.bestLapMs)}</span>
                  <span className="block text-slate-300">LAST {formatLapTime(hud.lastLapMs)}</span>
                </div>
              )}
            </div>
          </div>

          {hud.phase === 'racing' && (mode === 'championship' || mode === 'quick_race') &&
            <StewardReportControl rows={hud.standings} reviews={hud.stewardReviews} nearby={hud.recentlyInvolved} onReport={onReportDriver} />}
          <div className="race-weather-strip" aria-label="Track conditions">
            <span>{hud.lightLabel}</span>
            {hud.trackWetness > 0.05 && <span>{Math.round(hud.trackWetness * 100)}% wet</span>}
            {hud.weatherForecast && (
              <span>{hud.weatherForecast.weather === 'rain' ? 'Rain' : hud.weatherForecast.weather === 'snow' ? 'Snow' : hud.weatherForecast.weather === 'dust' ? 'Dust' : 'Clearing'} in {hud.weatherForecast.seconds}s</span>
            )}
          </div>

          {(hud.penaltySeconds > 0 || showDamageChip) && (
            <div className="flex items-stretch gap-1.5 md:gap-2">
              {hud.penaltySeconds > 0 && (
                <div className="px-2.5 py-1 rounded bg-rose-950/90 border border-rose-500 flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    PENALTY
                  </span>
                  <span className="font-mono-num text-sm md:text-base font-bold text-white">
                    +{hud.penaltySeconds}s
                  </span>
                  {Boolean(hud.pitServablePenaltySeconds) && <span className="text-[9px] text-rose-200">serve {hud.pitServablePenaltySeconds}s in pit</span>}
                </div>
              )}

              {showDamageChip && (
                <div
                  data-testid="damage-hud"
                  className="px-2.5 py-1 rounded bg-[#0B0F14]/92 border border-amber-500/70 flex flex-col justify-center"
                >
                  <div className="text-[9px] font-bold uppercase tracking-widest text-amber-400">
                      Damage / repair window
                  </div>
                  <div className="flex items-center gap-2 text-[10px] md:text-[11px] font-mono-num font-bold mt-0.5">
                    <span className={partLabelClass(hud.partDamage.frontWing)}>
                      Wing {Math.round(hud.partDamage.frontWing * 100)}% / pit
                    </span>
                    <span className={partLabelClass(hud.partDamage.suspension)}>
                      Suspension {Math.round(hud.partDamage.suspension * 100)}% / garage
                    </span>
                    <span className={partLabelClass(hud.partDamage.steering)}>
                      Steering {Math.round(hud.partDamage.steering * 100)}% / garage
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-Right Minimap, Surface & Pause/Camera Utility Buttons */}
      <div ref={rightToolbarRef} className="race-right-toolbar">
        {hud.phase !== 'intro_cam' && (
          <>
            {!compactInCarActive && (
              <div className="race-surface-chip hidden lg:flex flex-col items-end px-3 py-2 rounded bg-[#0B0F14]/88 border border-slate-700/80">
                <span className={`font-display text-xs font-bold tracking-wider ${surfMeta.color}`}>
                  {surfMeta.text}
                </span>
                <span className="text-[11px] font-mono-num text-slate-300 mt-0.5">
                  {COMPOUND_SPECS[hud.compound].short} · {wearPct}% TYRE LIFE
                  {hud.tyreTemperatureC !== undefined && <span className="ml-1 font-mono-num text-slate-300">{hud.tyreTemperatureC}°C</span>}
                </span>
              </div>
            )}

            <div className="race-minimap" data-expanded={mapExpanded}>
              <button type="button" aria-label={mapExpanded ? 'Shrink race map' : 'Enlarge race map'}
                aria-expanded={mapExpanded} onClick={() => setMapExpanded(expanded => !expanded)}>
                <RaceMap layout={hud.raceMap} cars={hud.minimapCars} guide={hud.raceMapGuide} />
              </button>
              {mapExpanded && <div className="map-assists"><span><b>Red</b> Brake zone</span><button type="button" aria-pressed={settings.assists.racingLine} onClick={() => onUpdateSettings({...settings,assists:{...settings.assists,racingLine:!settings.assists.racingLine}})}>Racing line: {settings.assists.racingLine ? 'on' : 'off'}</button></div>}
              {hud.raceMapGuide && <div className="race-map-directions" data-pit={hud.raceMapGuide.pit}>
                <strong>{hud.raceMapGuide.label}</strong>
                {hud.raceMapGuide.metres !== undefined && <span>{Math.max(0, Math.round(hud.raceMapGuide.metres / 5) * 5)} m</span>}
              </div>}
            </div>
          </>
        )}

        <div className="flex gap-1.5 pointer-events-auto">
              {hud.phase === 'racing' && <div className="race-radio-picker">
                <button type="button" aria-label="Radio" aria-expanded={radioOpen} onClick={() => setRadioOpen(!radioOpen)} className="flex min-h-9 cursor-pointer items-center gap-1 rounded border border-sky-400/60 bg-slate-950/90 px-2 text-[11px] font-bold text-sky-100">
                  <Headphones size={14} /> Radio
                </button>
                {radioOpen && <div className="radio-content"><p className="text-xs text-slate-300">Race held during radio selection</p>
                  {mode === 'championship' && hud.liveStrategy && <section aria-label="Live race strategy" className="mb-2 border-b border-slate-600 pb-2">
                    <p className="px-1 text-xs font-bold text-amber-300">{hud.liveStrategy.label}{hud.liveStrategy.stop ? ' · Box L' + hud.liveStrategy.stop.lap + ' · ' + COMPOUND_SPECS[hud.liveStrategy.stop.compound].short : ''}</p>
                    <div className="mt-1 grid grid-cols-2 gap-1">{(Object.keys(STRATEGY_CALLS) as RaceStrategyCall[]).map((call) => <button key={call} type="button" className="career-button" onClick={(event) => {
                      setRadioOpen(false); onStrategyCall(call);
                    }}>{STRATEGY_CALLS[call].label}</button>)}</div>
                  </section>}
                <ul aria-label="Driver radio calls">
                  {(Object.keys(RADIO_PROMPTS) as RadioTopic[]).map((topic) => {
                    const prompt = RADIO_PROMPTS[topic];
                    const locked = !radioUnlocked(topic, completedRaces, driveMs);
                    return <li key={topic}><button type="button" className="career-button" disabled={locked}
                      onClick={(event) => {
                        setRadioOpen(false);
                        onTeamRadio(topic);
                      }}>{prompt.label}{locked && <small>{prompt.unlockAt} races{'minutes' in prompt ? ' / ' + prompt.minutes + ' min' : ''}</small>}</button></li>;
                  })}
                </ul>
                {hud.liveStrategy?.transcript.length ? <details className="mt-2 p-1 text-xs"><summary>Radio &amp; pit wall interviews</summary>
                  <ol className="mt-1 space-y-2">{hud.liveStrategy.transcript.slice().reverse().map((message, index) => <li key={index}>
                    {message.driverText && <p className="text-amber-200">Driver: {message.driverText}</p>}
                    <p><b>{message.rivalTeam ?? message.source}</b>: {message.text}</p>
                      {message.teammateText && <p className="text-teal-200">Teammate: {message.teammateText}</p>}
                  </li>)}</ol></details> : null}
                </div>}
              </div>}
          <button
            type="button"
            onClick={onTogglePause}
            aria-label="Pause race"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded bg-[#0B0F14]/90 hover:bg-[#1E293B] border border-slate-700 flex items-center justify-center text-white cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onCycleCamera}
            aria-label={`Switch camera (${cameraMode})`}
            title={`Camera: ${cameraMode.replace('_', ' ')} (C)`}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded bg-[#0B0F14]/90 hover:bg-[#1E293B] border border-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>
          {onFullscreen && <button type="button" onClick={onFullscreen}
            aria-label={fullscreenActive ? 'Exit fullscreen' : 'Enter fullscreen and lock landscape'}
            title={fullscreenActive ? 'Exit fullscreen' : 'Enter fullscreen · lock landscape'}
            className="w-10 h-10 sm:w-11 sm:h-11 gap-1 rounded bg-[#0B0F14]/90 hover:bg-[#1E293B] border border-slate-700 flex items-center justify-center text-slate-200 cursor-pointer">
            <Maximize2 className="w-3.5 h-3.5" /><span className="text-[8px] font-bold uppercase">Full</span>
          </button>}
        </div>

        {hud.phase !== 'intro_cam' && hud.phase !== 'paused' && (
          <RaceTimingTower rows={hud.standings} rally={hud.rallyStage} startCollapsed={touchControls || isTouchPrimaryDevice()} />
        )}

        {/* Debug-only diagnostics readout (?debug=1) */}
        {hud.diagnostics && (
          <div
            data-testid="hud-debug-diagnostics"
            className="hidden sm:block px-2.5 py-1.5 rounded bg-[#0B0F14]/92 border border-sky-500/60 text-[10px] font-mono-num text-sky-200 leading-tight"
          >
            <div>SRC: {hud.diagnostics.activeInputSource.toUpperCase()}</div>
            <div>STR: {hud.diagnostics.normalizedSteer.toFixed(2)} ({hud.diagnostics.frontWheelAngleDeg.toFixed(1)}°)</div>
            <div>YAW: {hud.diagnostics.yawRateDegSec.toFixed(1)}°/s</div>
            {hud.diagnostics.lastCollisionLabel && (
              <div className="text-amber-300">HIT: {hud.diagnostics.lastCollisionLabel}</div>
            )}
          </div>
        )}
      </div>

      {/* Top-Center Start Lights / Upcoming Cue / Practice Splits / Pit Servicing */}
      <div className="race-session-top absolute top-3 lg:top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[260px] sm:max-w-[330px] lg:max-w-md w-full px-2">
        {hud.phase === 'formation' && (
          <div className="formation-lap-banner">
            <span className="formation-lights" aria-hidden="true"><i /><i /><i /><i /></span>
            <strong>Formation lap</strong>
            <span>Take control at lights out.</span>
            <progress aria-label="Formation lap progress" value={hud.formationProgress ?? 0} max={1} />
            <button type="button" className="formation-skip" onClick={onSkipFormation}>Skip formation lap</button>
          </div>
        )}
        {hud.phase === 'racing' && (hud.stageStartDelaySeconds ?? 0) > 0 && <div role="status" className="rally-stage-start-banner"><strong>ROAD ORDER</strong><span>Your stage start in {hud.stageStartDelaySeconds}s · hold position</span></div>}
        {hud.neutralization && hud.phase === 'racing' && <div role="status" className="virtual-safety-car-banner">
          <ShieldAlert size={15} /> {hud.neutralization === 'restart' ? 'No passing until the line' : hud.neutralization === 'physical' ? 'Safety car / No passing' : 'Virtual safety car / No passing'}
        </div>}
        {hud.localYellow && hud.phase === 'racing' && <div role="status" className="rounded bg-yellow-300 px-3 py-1 text-xs font-bold text-slate-950">Stewards · Slow down near the incident</div>}
        {hud.phase === 'countdown' && hud.countdownLights >= 0 && (
          <div className="px-5 py-3 rounded-lg bg-[#0B0F14]/95 border border-slate-700 flex flex-col items-center gap-2">
            <div className="flex items-center gap-3">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className={`w-6 h-6 rounded-full border ${
                    hud.countdownLights >= n
                      ? 'bg-red-600 border-red-400 shadow-[0_0_12px_rgba(239,68,68,0.8)]'
                      : 'bg-slate-800 border-slate-600'
                  }`}
                />
              ))}
            </div>
            <div className="font-display text-xs uppercase tracking-widest text-slate-300">
              {hud.startCue ?? 'Hold brakes · Watch the lights'}
            </div>
          </div>
        )}

        {/* Hybrid Sector Practice Telemetry & Repeat Trigger */}
        {hud.practiceTelemetry?.active && hud.phase === 'racing' && (
          <div
            data-testid="practice-telemetry-bar"
            className="w-full px-3 py-1.5 rounded bg-[#0B0F14]/92 border border-sky-500/50 flex items-center justify-between gap-2 pointer-events-auto"
          >
            <div className="flex items-center gap-2 text-[10px] font-mono-num">
              {[0, 1, 2].map((idx) => {
                const cur = hud.practiceTelemetry?.sectorTimesMs[idx];
                const best = hud.practiceTelemetry?.bestSectorTimesMs[idx];
                const label = idx === 0 ? 'S1' : idx === 1 ? 'S2' : 'S3';
                return (
                  <div key={idx} className="flex flex-col leading-tight">
                    <span className="text-slate-400 font-bold">{label}</span>
                    <span className={cur ? 'text-white font-bold' : 'text-slate-500'}>
                      {cur ? `${(cur / 1000).toFixed(2)}s` : '—'}
                    </span>
                    {best && (
                      <span className="text-sky-400 text-[9px]">
                        B {(best / 1000).toFixed(2)}s
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              data-testid="repeat-practice-btn"
              onClick={onRepeatPractice}
              className="px-2.5 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold uppercase text-[10px] cursor-pointer shrink-0"
            >
              Repeat{!touchControls && ' [R]'}
            </button>
          </div>
        )}

        {/* Surface & Mode Cue */}
        {(hud.upcomingCue || hud.suggestedMode) && hud.phase === 'racing' && !hud.wrongWay && (
          <button
            type="button"
            data-testid="upcoming-mode-cue"
            onClick={(e) => {
              e.stopPropagation();
              if (hud.suggestedMode) onToggleDrivingMode();
            }}
            className={`px-3.5 py-1 rounded border text-[11px] font-display font-bold uppercase tracking-wider text-center pointer-events-auto ${
              hud.suggestedMode === 'rally'
                ? 'bg-amber-500/92 border-amber-300 text-slate-950 cursor-pointer'
                : hud.suggestedMode === 'formula'
                  ? 'bg-sky-500/92 border-sky-300 text-slate-950 cursor-pointer'
                  : 'bg-[#0B0F14]/90 border-slate-700 text-slate-200 pointer-events-none'
            }`}
          >
            {hud.upcomingCue ??
              `SWITCH TO ${hud.suggestedMode?.toUpperCase()}${touchControls ? '' : ' [' + modeKeyLabel + ']'}`}
          </button>
        )}

        {teamSession && hud.phase === 'racing' && <button type="button" onClick={onFinishTimeTrialEarly}
          className="pointer-events-auto rounded border border-sky-300/45 bg-slate-950/90 px-2 py-1.5 text-xs font-bold text-sky-100">
          {teamSession === 'qualifying' ? 'Finish qualifying' : 'End practice'}
        </button>}
        {hud.raceControlRadio && hud.phase === 'racing' && <section role="status" aria-label="Race control message" className="race-control-message">
          <ShieldAlert size={16} /><div><strong>Race control</strong><p>{hud.raceControlRadio.text}</p></div>
        </section>}

        {hud.wrongWay && (
          <div className="px-4 py-2 rounded bg-rose-600 text-white font-display font-bold uppercase tracking-wider text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            WRONG WAY — TURN AROUND OR PRESS RECOVER
          </div>
        )}

        {hud.phase === 'racing' && hud.inPitLane && hud.pitStatus !== 'servicing' && (
          <div className="px-4 py-1.5 rounded bg-amber-500 text-slate-950 font-display font-bold uppercase tracking-wider text-xs text-center">
            {hud.inPitBox && hud.speedKmh >= 2 && hud.pitStatus !== 'released'
              ? 'INSIDE PIT BOX — BRAKE TO A FULL STOP!'
              : `PIT LANE LIMIT: ${hud.pitSpeedLimitKmh} KM/H (${hud.speedKmh} KM/H)`}
          </div>
        )}

        {hud.rallyStage && hud.rallyServiceOpen && hud.pitRequested && hud.pitStatus !== 'servicing' &&
          <div className="rally-stage-start-banner"><strong>Service requested</strong><span>Stop in the yellow bay. The clock keeps running.</span></div>}
        {hud.pitStatus === 'servicing' && (
          <div className="race-pit-service">
            <span>{COMPOUND_SPECS[hud.pitServiceCompound ?? hud.compound].name}{hud.pitServiceWing ? ' + front wing' : ''}{hud.pitServicePenaltySeconds > 0 ? ' + ' + hud.pitServicePenaltySeconds + 's penalty' : ''}</span>
            <strong>{hud.pitTimer.toFixed(1)}s</strong>
            <progress aria-label="Pit service progress" max={hud.pitServiceDuration || 1}
              value={Math.max(0, hud.pitServiceDuration - hud.pitTimer)} />
          </div>
        )}

        {hud.phase === 'racing' && (hud.wake ?? 0) > .33 && !hud.localYellow && <div className="rounded border border-sky-400/60 bg-slate-950/90 px-2 py-1 text-[10px] font-bold uppercase text-sky-200">Slipstream <span className="font-normal normal-case">· less downforce in corners</span></div>}
        {hud.phase === 'finished' && (
          <div className="race-finish-banner" role="status"><Flag className="w-4 h-4" /> {hud.retirement ? 'DNF · ' + hud.retirement : hud.rallyStage ? 'Stage complete' : 'Chequered flag'} · {hud.classificationRemaining ? hud.classificationRemaining + ' still racing' : 'Finalizing results'}</div>
        )}

        {hud.activeNotice && hud.pitStatus !== 'servicing' && (
          <div
            className={`px-4 py-2 rounded border font-display font-bold uppercase tracking-wider text-xs text-center ${
              hud.activeNotice.tone === 'penalty'
                ? 'bg-rose-950/95 border-rose-500 text-rose-200'
                : hud.activeNotice.tone === 'warn'
                  ? 'bg-amber-950/95 border-amber-500 text-amber-200'
                  : hud.activeNotice.tone === 'good'
                    ? 'bg-emerald-950/95 border-emerald-500 text-emerald-200'
                    : 'bg-[#0B0F14]/95 border-sky-500 text-sky-200'
            }`}
          >
            {hud.activeNotice.text}
          </div>
        )}

        {hud.tutorialHint && (
          <div className="race-coach" role="status">
            <div className="race-coach-progress" aria-label={`${hud.tutorialCompletedSteps} of ${hud.tutorialTotalSteps} steps complete`}>
              {Array.from({ length: hud.tutorialTotalSteps }, (_, i) => (
                <span key={i} data-complete={i < hud.tutorialCompletedSteps} />
              ))}
            </div>
            <p>{hud.tutorialHint}</p>
            {hud.tutorialCompletedSteps >= hud.tutorialTotalSteps && (
              <button type="button" onClick={onExitToMenu}>Return to paddock</button>
            )}
          </div>
        )}
      </div>

        {hud.radio && (hud.phase === 'racing' || hud.phase === 'formation') && <section role="status" aria-label={'Team radio message'}
          className="race-radio-chat race-team-radio" style={{borderLeftColor:radioPaint.primary}} data-touch={touchControls}>
          <span className="race-radio-avatar" aria-hidden="true">
            <img alt="" width="32" height="32" src={import.meta.env.BASE_URL + 'portraits/' +
              (hud.radio.source === 'Co-driver' ? 'codriver' : hud.radio.source === 'Teammate' ? 'teammate' : 'engineer') + '.svg'} />
          </span>
          <div className="race-radio-copy">
            <strong>{hud.radio.rivalTeam ? (hud.radio.source === 'Commentary' ? 'Pit wall / ' : 'Rival feed / ') + hud.radio.rivalTeam : radioPaint.team} / {hud.radio.source === 'Co-driver' ? 'Co-driver' : hud.radio.source === 'Commentary' ? 'Race adviser' : hud.radio.source === 'Teammate' ? 'Teammate' : 'Engineer'}</strong>

            {hud.radio.rivalTeam && hud.radio.source === 'Commentary'
              ? <><p className="text-amber-200">{hud.radio.text.split(' / ')[0]}</p><p>{hud.radio.text.split(' / ')[1]}</p></>
              : <p>{hud.radio.text}</p>}
            {hud.radio.teammateText && <p className="race-radio-teammate">{hud.radio.teammateText}</p>}

          </div>
        </section>}

      {/* Bottom Perimeter: Speedometer + Simultaneous Touch Controls */}
      {spectatorSession && hud.phase !== 'paused' && hud.phase !== 'finished' && <aside className="reserve-spectator-panel" aria-label="Reserve driver practice">
        <div><strong>Reserve practice · watch-only</strong><span>{hud.driverName} · Lap {hud.lap}/{hud.totalLaps} · P{hud.position}/{hud.totalCars}</span></div>
        <button type="button" className="career-button" onClick={onFinishTimeTrialEarly}>Finish practice</button>
      </aside>}
      {showDriveControls && (
        <div
          className="race-controls absolute inset-x-3 md:inset-x-5 flex items-end justify-between gap-2 md:gap-4"
          data-layout={touchControls ? 'touch' : 'keyboard'}
          style={{ bottom: touchControls ? `calc(${12 + touchSettings.bottomOffset}px + env(safe-area-inset-bottom, 0px))` : '12px' }}
        >
          {/* Left-Thumb Steering + Contextual Pit/Recover + Horn & Indicators */}
          <div className={`race-controls-left flex flex-col items-start gap-1.5 pointer-events-auto origin-bottom-left ${touchControls ? sizeScale : ''}`}>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={onCyclePaceMode} data-testid="hud-pace-toggle"
                className="race-deployment" data-pace={hud.paceMode} aria-label={'Cycle energy deployment: ' + hud.paceMode}
                title={touchControls ? 'Change energy mode' : 'Change energy mode [O]'}>
                Energy · {hud.paceMode === 'overtake' ? 'Boost' : hud.paceMode === 'eco' ? 'Save' : 'Balanced'}
              </button>
              {touchControls && <SignalControls indicator={hud.indicator} blinking={hud.indicatorBlinkOn} horn={hud.hornActive}
                onHorn={onHorn} onSignal={onToggleIndicator} showSignals={false} className="signal-controls-left" />}
              {mode !== 'time_trial' && (!hud.rallyStage || hud.rallyServiceOpen) && hud.phase === 'racing' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = !hud.pitRequested && hud.plannedStop && hud.lap >= hud.plannedStop.lap
                      ? hud.plannedStop.compound : selectedCompound;
                    setSelectedCompound(target);
                    onRequestPit(target);
                  }}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded border text-[11px] font-bold uppercase cursor-pointer min-h-[36px] ${
                    hud.pitRequested || hud.recommendedPitNow
                      ? 'bg-amber-500 border-amber-300 text-slate-950'
                      : 'bg-[#0B0F14]/88 border-slate-700 text-slate-200'
                  }`}
                >
                  <Wrench className="w-3 h-3" />
                  {hud.rallyStage ? (hud.pitRequested ? 'Cancel service' : 'Request service') : hud.pitRequested
                    ? 'Box'
                    : hud.partDamage.frontWing > 0.3
                      ? 'Box: Wing'
                      : hud.recommendedPitNow
                        ? 'Box Lap'
                        : 'Pit'}{Boolean(hud.requiredStops) && <small> {hud.completedStops}/{hud.requiredStops}</small>}
                </button>
              )}

              {hud.phase === 'racing' && hud.speedKmh < 25 && hud.pitStatus !== 'servicing' &&
                (hud.offTrack || hud.wrongWay || hud.stuckOrOverturned) && (
                <button
                  type="button"
                  onClick={onTriggerRecovery}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white border border-rose-400 text-[11px] font-bold uppercase cursor-pointer min-h-[36px]"
                >
                  <RotateCcw className="w-3 h-3" />
                  Recover (+5s)
                </button>
              )}
            </div>
            {hud.phase === 'racing' && hud.stuckOrOverturned && hud.pitStatus !== 'servicing' && (
              <p className="race-reverse-hint">{settings.transmission === 'manual' ? 'Select R to back away' : 'Hold brake to back away'}</p>
            )}

            {(hud.pitRequested || hud.inPitLane) && hud.pitStatus !== 'servicing' && hud.pitStatus !== 'released' && (
              <div className="flex items-center gap-1 bg-[#0B0F14]/92 border border-slate-700 rounded p-1">
                {(['hybrid_medium', 'gravel_knobby', 'wet_tread'] as TyreCompound[]).map((comp) => (
                  <button
                    key={comp}
                    type="button"
                    onClick={() => {
                      setSelectedCompound(comp);
                      onSelectCompound(comp);
                    }}
                    className={`px-2 py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                      selectedCompound === comp
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {COMPOUND_SPECS[comp].short}
                  </button>
                ))}
              </div>
            )}

            {touchControls && touchSettings.steeringMode === 'pad' && (
              <div
                ref={steerPadRef}
                role="slider"
                aria-label="Touch Steering Pad"
                aria-valuemin={-1}
                aria-valuemax={1}
                aria-valuenow={steerKnobX}
                onPointerDown={(e) => handleSteerPadPointer(e, true)}
                onPointerMove={(e) => handleSteerPadPointer(e, true)}
                onPointerUp={(e) => handleSteerPadPointer(e, false)}
                onPointerCancel={(e) => handleSteerPadPointer(e, false)}
                onLostPointerCapture={(e) => handleSteerPadPointer(e, false)}
                className="relative w-40 md:w-44 h-16 rounded-xl bg-[#0B0F14]/82 border border-slate-600/80 flex items-center justify-center touch-none cursor-pointer"
              >
                <div className="w-28 md:w-32 h-1 bg-slate-700 rounded-full" />
                <div
                  className="absolute w-12 h-12 rounded-lg bg-amber-500/90 border border-amber-300 flex items-center justify-center text-slate-950 font-bold text-xs shadow"
                  style={{ transform: `translateX(${steerKnobX * 52}px)` }}
                >
                  STEER
                </div>
              </div>
            )}

            {touchControls && touchSettings.steeringMode === 'buttons' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Steer Left"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onTouchInput({ steer: 1 });
                  }}
                  onPointerUp={() => onTouchInput({ steer: 0 })}
                  onPointerCancel={() => onTouchInput({ steer: 0 })}
                  onLostPointerCapture={() => onTouchInput({ steer: 0 })}
                  className="w-18 h-16 rounded-xl bg-[#0B0F14]/85 active:bg-amber-500 active:text-slate-950 border border-slate-600 text-white font-display font-bold text-lg touch-none cursor-pointer"
                >
                  ◀
                </button>
                <button
                  type="button"
                  aria-label="Steer Right"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onTouchInput({ steer: -1 });
                  }}
                  onPointerUp={() => onTouchInput({ steer: 0 })}
                  onPointerCancel={() => onTouchInput({ steer: 0 })}
                  onLostPointerCapture={() => onTouchInput({ steer: 0 })}
                  className="w-18 h-16 rounded-xl bg-[#0B0F14]/85 active:bg-amber-500 active:text-slate-950 border border-slate-600 text-white font-display font-bold text-lg touch-none cursor-pointer"
                >
                  ▶
                </button>
              </div>
            )}

            {touchControls && touchSettings.steeringMode === 'wheel' && (
              <div
                ref={wheelRef}
                role="slider"
                aria-label="Touch Steering Wheel"
                aria-valuemin={-1}
                aria-valuemax={1}
                aria-valuenow={wheelSteer}
                onPointerDown={(e) => handleWheelPointer(e, true)}
                onPointerMove={(e) => handleWheelPointer(e, true)}
                onPointerUp={(e) => handleWheelPointer(e, false)}
                onPointerCancel={(e) => handleWheelPointer(e, false)}
                onLostPointerCapture={(e) => handleWheelPointer(e, false)}
                className="w-24 h-24 md:w-28 md:h-28 rounded-full bg-[#0B0F14]/84 border-2 border-slate-500/80 flex items-center justify-center touch-none cursor-pointer relative"
              >
                <div
                  className="w-20 h-20 md:w-24 md:h-24 rounded-full border-4 border-slate-300 relative flex items-center justify-center transition-transform duration-75"
                  style={{ transform: `rotate(${-wheelSteer * 105}deg)` }}
                >
                  <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-amber-400" />
                  <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 bg-slate-400/90" />
                  <div className="w-2 h-1/2 bg-slate-400/90 absolute bottom-0 left-1/2 -translate-x-1/2" />
                  <div className="relative z-10 w-6 h-6 rounded-full bg-slate-900 border border-amber-400 flex items-center justify-center text-[8px] font-bold text-amber-400">
                    DF
                  </div>
                </div>
              </div>
            )}

            {touchControls && touchSettings.steeringMode === 'tilt' && (
              <div className="w-40 p-2 rounded-xl bg-[#0B0F14]/86 border border-slate-600/80 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-amber-400">
                  <span className="flex items-center gap-1">
                    <Compass className="w-3 h-3" />
                    Tilt {tiltRawDeg >= 0 ? `+${tiltRawDeg.toFixed(0)}` : tiltRawDeg.toFixed(0)}°
                  </span>
                  <button
                    type="button"
                    onClick={onCalibrateTilt}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    CAL
                  </button>
                </div>
                <div className="h-2 w-full rounded bg-slate-800 relative overflow-hidden">
                  <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-slate-500" />
                  <div
                    className="absolute top-0 bottom-0 w-3 bg-amber-400 rounded"
                    style={{
                      left: 'calc(50% - 6px)',
                      transform: `translateX(${-liveTiltSteer * 64}px)`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Center-Bottom Speedometer, Pace Mode/ERS & Drift Telemetry */}
          {!compactInCarActive ? (
            <div className="race-telemetry flex flex-col items-center gap-1 pointer-events-auto">
              {hud.isDrifting && (
                <div className="px-3 py-0.5 rounded bg-amber-500 text-slate-950 font-display font-bold uppercase text-[11px] tracking-wider">
                  DRIFT · {hud.driftScore} PTS
                </div>
              )}
              {isInCarView ? (
                <div className="px-2.5 py-1 rounded bg-[#0B0F14]/88 border border-slate-700/80 flex items-center gap-2">
                  <span className="font-mono-num text-sm font-bold text-white leading-none">
                    {hud.speedKmh} <span className="text-[9px] text-slate-400 font-sans">KM/H</span>
                  </span>
                  <span className="w-px h-3.5 bg-slate-700" />
                  <span
                    className={`font-display text-sm font-bold leading-none ${
                      hud.gear === 0
                        ? 'text-rose-400'
                        : hud.gear < 0
                          ? 'text-sky-300'
                          : 'text-amber-400'
                    }`}
                  >
                    {hud.gear === 0 ? 'R' : hud.gear < 0 ? 'N' : `G${hud.gear}`}
                  </span>
                  <span className="w-px h-3.5 bg-slate-700" />
                  <div
                    data-testid="hud-mode-indicator"
                    className="flex items-center gap-1.5"
                  >
                    <span
                      className={`font-display text-[11px] font-bold uppercase leading-none ${
                        isRallyMode ? 'text-amber-400' : 'text-sky-400'
                      }`}
                    >
                      {isRallyMode ? 'RALLY' : 'FORMULA'}
                    </span>
                    <span className="text-[9px] text-emerald-300">{Math.round(hud.ersEnergy * 100)}% energy</span>
                  </div>
                </div>
              ) : (
                <RaceTelemetry hud={hud} surfaceLabel={surfMeta.text} />
              )}
            </div>
          ) : (
            <div data-testid="hud-compact-mode-pill" className="race-telemetry flex flex-col items-center gap-1 pointer-events-auto">
              {hud.isDrifting && (
                <div className="px-3 py-0.5 rounded bg-amber-500 text-slate-950 font-display font-bold uppercase text-[11px] tracking-wider">
                  DRIFT · {hud.driftScore} PTS
                </div>
              )}
              <span className="px-2.5 py-0.5 rounded bg-slate-950/90 text-[10px] font-bold uppercase text-emerald-300">
                {Math.round(hud.ersEnergy * 100)}% energy
              </span>
            </div>
          )}

          {/* Right-thumb controls: independent shift rail and pedals. */}
          {touchControls ? (
          <div ref={pedalsRef} className={`race-controls-right pointer-events-auto origin-bottom-right ${sizeScale}`}>
            <div className="race-controls-right-upper">
              <MobileShiftRail mode={hud.drivingMode} manual={hud.transmission === 'manual'} gear={hud.gear}
                shifterStyle={touchSettings.shifterStyle}
                onMode={onToggleDrivingMode} onShift={onShiftGear} />
              <SignalControls indicator={hud.indicator} blinking={hud.indicatorBlinkOn} horn={hud.hornActive}
                onHorn={onHorn} onSignal={onToggleIndicator} showHorn={false} />
            </div>
            <div className="race-controls-right-pedals">
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                aria-label="Handbrake"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onTouchInput({ handbrake: true });
                }}
                onPointerUp={() => onTouchInput({ handbrake: false })}
                onPointerCancel={() => onTouchInput({ handbrake: false })}
                onLostPointerCapture={() => onTouchInput({ handbrake: false })}
                className="race-handbrake w-15 sm:w-16 h-11 rounded-xl bg-[#141B24]/90 active:bg-rose-600 border border-slate-600 text-slate-200 font-display font-bold text-xs uppercase touch-none cursor-pointer"
              >
                HB
              </button>
            </div>

            <button
              type="button"
              aria-label="Brake"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onTouchInput({ brake: 1 });
              }}
              onPointerUp={() => onTouchInput({ brake: 0 })}
              onPointerCancel={() => onTouchInput({ brake: 0 })}
              onLostPointerCapture={() => onTouchInput({ brake: 0 })}
              className="race-pedal-brake w-15 sm:w-16 h-20 rounded-xl bg-rose-950/85 active:bg-rose-600 border border-rose-500/70 text-white font-display font-bold text-xs uppercase touch-none cursor-pointer"
            >
              BRAKE
            </button>

            <button
              type="button"
              aria-label="Throttle"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onTouchInput({ throttle: 1 });
              }}
              onPointerUp={() => onTouchInput({ throttle: 0 })}
              onPointerCancel={() => onTouchInput({ throttle: 0 })}
              onLostPointerCapture={() => onTouchInput({ throttle: 0 })}
              className="race-pedal-throttle w-16 sm:w-18 h-24 rounded-xl bg-emerald-950/85 active:bg-emerald-500 active:text-slate-950 border border-emerald-500/80 text-white font-display font-bold text-xs uppercase touch-none cursor-pointer"
            >
              GAS
            </button>
            </div>
          </div>
          ) : (
            <KeyboardControls modeKey={modeKeyLabel} manualTransmission={hud.transmission === 'manual'} />
          )}
        </div>
      )}

      {/* Enhanced Pause Modal */}
      {hud.phase === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Race Paused"
          className="menu-dialog absolute inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 md:p-6 bg-[#0B0F14]/82 pointer-events-auto"
        >
          <div className="w-full max-w-xl rounded-lg bg-[#111720]/96 border border-slate-700 p-4 md:p-6 menu-scroll-panel">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="font-display text-xl md:text-2xl font-bold uppercase text-white">
                  Session Paused
                </h2>
                <p className="text-xs text-slate-400">
                  Lap {hud.lap}/{hud.totalLaps} · {surfMeta.text} · {hud.drivingMode.toUpperCase()} · {cameraMode.replace('_', ' ')} · {touchControls ? touchSettings.steeringMode.toUpperCase() : 'KEYBOARD / GAMEPAD'}
                </p>
              </div>
              <button
                type="button"
                onClick={onResume}
                className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase text-xs tracking-wider cursor-pointer"
              >
                Resume
              </button>
            </div>

            {onFullscreen && <button type="button" onClick={onFullscreen} className="mt-3 rounded border border-slate-600 px-3 py-2 text-xs font-bold text-slate-100" >{fullscreenActive ? 'Exit fullscreen' : 'Enter fullscreen'}</button>}
            {fullscreenNotice && <p role="status" className="mt-2 text-xs text-slate-300">{fullscreenNotice}</p>}
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Left column: Camera, Steering Mode, Audio, Graphics */}
              <div className="space-y-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-1.5">
                    Camera View
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CAMERA_OPTIONS.map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onSetCamera(cam.id)}
                        className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                          cameraMode === cam.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#0E141D] text-slate-300 border border-slate-700'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>

                  {isInCarView && (
                    <div className="mt-2.5 p-2.5 rounded bg-[#0E141D] border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                          In-Car Tuning
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings(resetInCarCameraSettings(settings))}
                          className="text-[10px] font-bold uppercase text-slate-400 hover:text-white cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>
                      <label className="flex items-center justify-between text-[11px] text-slate-300">
                        <span>Seat Height ({Math.round(settings.inCar.seatHeight * 100)}cm)</span>
                        <input
                          type="range"
                          min={-0.06}
                          max={0.08}
                          step={0.01}
                          value={settings.inCar.seatHeight}
                          onChange={(e) =>
                            onUpdateSettings({
                              ...settings,
                              inCar: { ...settings.inCar, seatHeight: Number(e.target.value) },
                            })
                          }
                          className="w-24 accent-amber-500"
                        />
                      </label>
                      <label className="flex items-center justify-between text-[11px] text-slate-300">
                        <span>In-Car FOV ({settings.inCar.inCarFov}°)</span>
                        <input
                          type="range"
                          min={56}
                          max={82}
                          step={2}
                          value={settings.inCar.inCarFov}
                          onChange={(e) =>
                            onUpdateSettings({
                              ...settings,
                              inCar: { ...settings.inCar, inCarFov: Number(e.target.value) },
                            })
                          }
                          className="w-24 accent-amber-500"
                        />
                      </label>
                      <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                        <span>Compact In-Car HUD</span>
                        <input
                          type="checkbox"
                          checked={settings.inCar.compactHud}
                          onChange={(e) =>
                            onUpdateSettings({
                              ...settings,
                              inCar: { ...settings.inCar, compactHud: e.target.checked },
                            })
                          }
                          className="accent-amber-500 w-3.5 h-3.5"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {touchControls ? <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-1.5">
                    Steering Mode
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['pad', 'buttons', 'wheel', 'tilt'] as SteeringMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            touch: { ...settings.touch, steeringMode: m },
                          })
                        }
                        className={`py-1.5 rounded text-[11px] font-bold uppercase cursor-pointer ${
                          touchSettings.steeringMode === m
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#0E141D] text-slate-300 border border-slate-700'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <TouchShifterSelector value={touchSettings.shifterStyle} onChange={(shifterStyle) =>
                    onUpdateSettings({ ...settings, touch: { ...settings.touch, shifterStyle } })} />
                  {touchSettings.steeringMode === 'tilt' && (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                        <span>Raw: {tiltRawDeg >= 0 ? `+${tiltRawDeg.toFixed(1)}` : tiltRawDeg.toFixed(1)}°</span>
                        <span>{tiltOrientationLabel}</span>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void onEnableTilt();
                          }}
                          className="flex-1 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold uppercase cursor-pointer"
                        >
                          {settings.tilt.permissionState === 'granted' ? 'Tilt Ready' : 'Enable Tilt'}
                        </button>
                        <button
                          type="button"
                          onClick={onCalibrateTilt}
                          className="flex-1 py-1.5 rounded bg-[#1A222E] hover:bg-[#232E3F] border border-slate-600 text-slate-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Recalibrate Neutral
                        </button>
                      </div>
                    </div>
                  )}
                </div> : (
                  <KeyboardControls modeKey={modeKeyLabel} manualTransmission={hud.transmission === 'manual'} expanded />
                )}

                <label className="flex items-center justify-between text-xs text-slate-300 pt-1">
                  <span className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                    Master Audio ({Math.round(settings.audio.master * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.audio.master}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        audio: { ...settings.audio, master: Number(e.target.value) },
                      })
                    }
                    className="w-28 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Audio Coach Voice</span>
                  <input
                    type="checkbox"
                    checked={settings.audio.coachVoice !== false}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        audio: { ...settings.audio, coachVoice: e.target.checked },
                      })
                    }
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>

                <div>
                  <div className="text-[11px] text-slate-400 mb-1">Graphics Quality</div>
                  <div className="flex gap-1">
                    {(['auto', 'low', 'medium', 'high'] as GraphicsQuality[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, graphics: g })}
                        className={`flex-1 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                          settings.graphics === g
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#0E141D] text-slate-300 border border-slate-700'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right column: Assists + Session Actions */}
              <div className="space-y-3">
                <div className="p-3 rounded bg-[#0E141D] border border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Driving Assists
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 mb-1">Mode Assist</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['manual', 'suggested', 'automatic'] as ModeAssistSetting[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              assists: { ...settings.assists, modeAssist: m },
                            })
                          }
                          className={`py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                            settings.assists.modeAssist === m
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-[#161E29] text-slate-300'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>Pit Lane Steer Assist</span>
                    <input
                      type="checkbox"
                      checked={settings.assists.pitSteerAssist}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          assists: { ...settings.assists, pitSteerAssist: e.target.checked },
                        })
                      }
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>Traction Assist</span>
                    <input
                      type="checkbox"
                      checked={settings.assists.tractionAssist}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          assists: { ...settings.assists, tractionAssist: e.target.checked },
                        })
                      }
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>Countersteer Assist</span>
                    <input
                      type="checkbox"
                      checked={settings.assists.countersteerAssist}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          assists: { ...settings.assists, countersteerAssist: e.target.checked },
                        })
                      }
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>Dynamic Racing Line</span>
                    <input
                      type="checkbox"
                      checked={settings.assists.racingLine}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          assists: { ...settings.assists, racingLine: e.target.checked },
                        })
                      }
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <div>
                      <div className="text-[10px] text-slate-400 mb-1">Gearbox</div>
                      <div className="grid grid-cols-2 gap-1">
                        {(['automatic', 'manual'] as TransmissionMode[]).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => onUpdateSettings({ ...settings, transmission: t })}
                            aria-pressed={settings.transmission === t}
                            className={`py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                              settings.transmission === t
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-[#161E29] text-slate-300'
                            }`}
                          >
                            {t === 'automatic' ? 'Auto' : 'Manual'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 mb-1">Drivetrain</div>
                      <div className="grid grid-cols-2 gap-1">
                        {(['4wd', '2wd'] as DrivetrainMode[]).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => onUpdateSettings({ ...settings, drivetrain: d })}
                            className={`py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                              settings.drivetrain === d
                                ? 'bg-sky-500 text-slate-950'
                                : 'bg-[#161E29] text-slate-300'
                            }`}
                          >
                            {d.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={onTriggerRecovery}
                    className="w-full py-2 rounded bg-[#1A222E] hover:bg-[#232E3F] border border-slate-600 text-slate-200 font-semibold text-xs uppercase cursor-pointer"
                  >
                    Recover to Track (+5s)
                  </button>
                  {mode === 'time_trial' && (
                    <button
                      type="button"
                      onClick={onFinishTimeTrialEarly}
                      className="w-full py-2 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs uppercase cursor-pointer"
                    >
                      {teamSession ? (teamSession === 'qualifying' ? 'Finish qualifying' : 'End practice') : 'End time trial & save'}
                    </button>
                  )}
                  {mode === 'free_run' && (
                    <button
                      type="button"
                      onClick={onFinishFreeRun}
                      className="w-full py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs uppercase cursor-pointer"
                    >
                      End Free Run &amp; Save Rewards
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRestart}
                    className="w-full py-2 rounded bg-[#1A222E] hover:bg-[#232E3F] border border-slate-600 text-slate-200 font-semibold text-xs uppercase cursor-pointer"
                  >
                    Restart Session
                  </button>
                  <button
                    type="button"
                    onClick={onExitToMenu}
                    className="w-full py-2 rounded bg-transparent hover:bg-slate-800 text-slate-400 text-xs uppercase cursor-pointer"
                  >
                    Exit to Paddock Menu
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
