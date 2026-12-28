import React, { useState } from 'react';
import {
  Award,
  Clock,
  Cloud,
  Compass,
  Download,
  Flag,
  Play,
  Settings,
  ShoppingBag,
  Sliders,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { getCarById } from '../data/cars';
import { BrandMark } from './BrandMark';
import { DriverProfile } from './DriverProfile';
import { seasonKey } from '../sim/careerContracts';
import { activeSeasons, isCarCommitted, nextChampionshipEvent } from '../sim/championship';
import { getTrackById, TRACKS } from '../data/tracks';
import { RaceMode, SaveData, TutorialLesson } from '../types/game';
import { useOfflineReadiness, usePWAInstall } from '../pwa/usePWA';

interface HomeMenuProps {
  displayControl?: React.ReactNode;
  save: SaveData;
  onSaveDriverName: (name: string, slot: number, hat: import('../types/game').PhotoHeadwear) => void;
  audioUnlocked: boolean;
  onUnlockAudio: () => void;
  saveRecoveryNotice?: string | null;
  onDismissSaveNotice?: () => void;
  onStartMode: (mode: RaceMode) => void;
  onQuickLaunchNow: () => void;
  onContinueChampionship: (carId: string) => void;
  onStartPractice: (lesson: TutorialLesson) => void;
  onOpenGarage: () => void;
  onOpenRewards: () => void;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onOpenDriveSync: () => void;
}

export const HomeMenu: React.FC<HomeMenuProps> = ({
  save,
  displayControl,
  onSaveDriverName,
  audioUnlocked,
  onUnlockAudio,
  saveRecoveryNotice,
  onDismissSaveNotice,
  onStartMode,
  onQuickLaunchNow,
  onContinueChampionship,
  onStartPractice,
  onOpenGarage,
  onOpenRewards,
  onOpenShop,
  onOpenSettings,
  onOpenDriveSync,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { isOnline, offlineReady } = useOfflineReadiness();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const steeringLabel =
    save.settings.touch.steeringMode === 'pad'
      ? 'Touch Pad'
      : save.settings.touch.steeringMode === 'buttons'
        ? 'Touch Buttons'
        : save.settings.touch.steeringMode === 'wheel'
          ? 'Touch Wheel'
          : 'Tilt steering';

  const selectedCar = getCarById(save.selectedCarId);
  const lastSetup = save.lastRaceSetup;
  const lastTrack = getTrackById(lastSetup.trackId);
  const lastCar = getCarById([lastSetup.carId, save.selectedCarId, ...save.ownedCarIds]
    .find((id) => save.ownedCarIds.includes(id) && !isCarCommitted(save, id)) ?? lastSetup.carId);
  const championships = activeSeasons(save).flatMap((season) => {
    const next = nextChampionshipEvent(season);
    return next ? [next] : [];
  });

  return (
    <div className="home-paddock absolute inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4 md:p-8 safe-area-inset bg-gradient-to-r from-[#0B0F14]/92 via-[#0B0F14]/55 to-[#0B0F14]/25 overflow-y-auto touch-pan-y">
      {/* Top Broadcast Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <BrandMark className="brand-mark size-10 shrink-0 sm:size-12" />
          <div>
            <div className="font-display text-lg sm:text-2xl font-bold uppercase tracking-tight text-white leading-none">
              F1 DIRT <span className="text-amber-500">DRIFT</span>
            </div>
            <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1">
              {selectedCar.name} · {save.totalWins} Wins · {save.medals.gold}G / {save.medals.silver}S / {save.medals.bronze}B
            </div>
          </div>
        </div>

        <div className="home-tools flex flex-wrap items-center gap-3">
          {displayControl}
          {!audioUnlocked ? (
            <button
              type="button"
              data-testid="home-audio-unlock"
              onClick={onUnlockAudio}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0B0F14]/92 border border-amber-400 text-xs font-semibold text-amber-300 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Enable Sound</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onUnlockAudio}
              aria-label="Audio active"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#141B24] border border-slate-700 text-xs text-emerald-300 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sound</span>
            </button>
          )}
          {/* Offline / Ready Status */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-[#141B24] border border-slate-700 text-xs text-slate-300">
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>
              {!isOnline ? 'Offline Mode' : offlineReady ? 'Ready offline' : 'Online'}
            </span>
          </div>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => {
                void install();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Install App
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#141B24] border border-slate-600 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Install on iOS
            </button>
          )}

          {/* Credits Display */}
          <DriverProfile avatarSlot={save.avatarSlot} headwear={save.photoHeadwear} name={save.driverName} onSave={onSaveDriverName} />
          <div className="px-4 py-1.5 rounded bg-[#141B24] border border-amber-500/40 font-mono-num text-sm font-bold text-amber-400">
            {save.credits.toLocaleString()} CR
          </div>

          <button
            type="button"
            data-testid="home-drive-sync"
            onClick={onOpenDriveSync}
            aria-label="Google Drive Cloud Save"
            className="flex items-center gap-1.5 px-3 py-2 rounded bg-[#141B24] hover:bg-[#1E293B] border border-sky-500/40 text-sky-300 text-xs font-semibold uppercase tracking-wider cursor-pointer"
          >
            <Cloud className="w-4 h-4" />
            <span className="hidden sm:inline">Drive</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings and Tutorial"
            className="flex items-center gap-2 px-3.5 py-2 rounded bg-[#141B24] hover:bg-[#1E293B] border border-slate-700 text-slate-200 text-xs font-semibold uppercase tracking-wider cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {saveRecoveryNotice && (
        <div
          role="status"
          className="mt-3 max-w-6xl px-4 py-2 rounded bg-amber-950/90 border border-amber-500/70 text-xs text-amber-200 flex items-center justify-between gap-3"
        >
          <span>{saveRecoveryNotice}</span>
          {onDismissSaveNotice && (
            <button
              type="button"
              onClick={onDismissSaveNotice}
              className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold uppercase text-[10px] cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Main Race Hub Grid (Side-by-side on mobile landscape >= 640px, anchored lower so 3D Paddock shows clearly above) */}
      <div className="home-dock mt-auto mb-1 py-1.5 sm:py-2 md:py-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-3.5 md:gap-4 items-end max-w-6xl w-full">
        {/* Primary Quick Race Focal Anchor */}
        <div className="paddock-feature sm:col-span-5 bg-[#111720]/95 border border-slate-700/80 rounded-lg p-3 sm:p-4 md:p-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-widest text-amber-400">
              {save.totalRaces > 0 ? 'Last Race Weekend Setup' : 'Signature Hybrid Grand Prix'}
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold uppercase text-sky-400 whitespace-nowrap">
              {save.settings.transmission === 'manual' ? 'Manual' : 'Auto'} · {save.settings.drivetrain.toUpperCase()}
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-xl md:text-3xl font-bold uppercase text-white mt-0.5 sm:mt-1 leading-tight">
            {lastTrack.name}
          </h2>
          <p className="text-[11px] sm:text-xs md:text-sm text-slate-300 mt-1 sm:mt-1.5 leading-snug sm:leading-relaxed">
            {lastCar.name} · {lastSetup.laps} Laps ·{' '}
            {lastSetup.weather === 'auto' ? 'Auto Weather' : lastSetup.weather === 'rain' ? 'Wet Rain' : 'Dry'} ·{' '}
            {lastSetup.difficulty.toUpperCase()} AI · {steeringLabel}.
          </p>
          <div className="mt-2.5 sm:mt-3.5 md:mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              data-start="true"
              onClick={() => {
                onQuickLaunchNow();
              }}
              className="flex-1 min-w-[120px] flex items-center justify-center gap-1.5 px-3 sm:px-4 md:px-5 py-2 sm:py-2.5 md:py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-xs sm:text-sm rounded cursor-pointer transition-colors"
            >
              <Flag className="w-4 h-4" />
              {save.totalRaces > 0 ? 'Race Again' : 'Start Race Now'}
            </button>
            <button
              type="button"
              onClick={() => onStartMode('quick_race')}
              className="flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 sm:py-3 bg-[#1A222E] hover:bg-[#232E3F] text-slate-100 border border-slate-600 font-display font-bold uppercase tracking-wider text-xs sm:text-sm rounded cursor-pointer transition-colors"
            >
              <Sliders className="w-4 h-4 text-sky-400" />
              Event Setup
            </button>
          </div>
          {Boolean(save.careerWithdrawals?.length) && <details className="career-card mt-2"><summary>Championship record · Reputation {save.careerReputation ?? 50}/100</summary><ol className="mt-1 space-y-2">
            {save.careerWithdrawals?.slice().reverse().map((record, index) => <li key={index}>
              <strong>{record.year} {record.teamName}</strong> · withdrew after {record.roundsCompleted} rounds · {record.driverPoints} driver points retained · {record.reputationLoss} reputation lost.
              {record.reserve && <p>{record.reserve} replaced you. Simulated team finish: P{record.simulatedConstructorPosition}, {record.simulatedConstructorPoints} points (had {record.constructorPoints} at withdrawal).</p>}
            </li>)}
          </ol></details>}
          {championships.map((nextChampionship) => (
            <button key={seasonKey(nextChampionship)}
              type="button"
              onClick={() => {
                onContinueChampionship(seasonKey(nextChampionship));
              }}
              className="mt-2.5 w-full flex items-center justify-between px-3.5 py-2 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/50 text-sky-200 text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <span>
                Resume {nextChampionship.format === 'club' ? 'Rally Stage Cup' : 'Grand Prix'} · {nextChampionship.seasonYear ?? 2026} · {nextChampionship.contract?.teamName ?? getCarById(nextChampionship.carId).code} · Round {nextChampionship.roundIndex + 1}/{nextChampionship.trackIds.length}
              </span>
              <Play className="w-3.5 h-3.5 text-sky-400" />
            </button>
          ))}
        </div>

        {/* Mode & Paddock Actions */}
        <div className="paddock-actions sm:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            data-testid="home-free-run"
            onClick={() => onStartMode('free_run')}
            className="col-span-2 sm:col-span-3 flex items-center justify-between gap-2.5 px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg bg-[#111720]/90 hover:bg-[#192230] border border-emerald-500/40 hover:border-emerald-400 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Compass className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-display text-xs sm:text-sm md:text-base font-bold uppercase text-white leading-tight truncate">
                  Free Run · Open Track Session
                </div>
                <div className="text-[10px] sm:text-xs text-slate-400 truncate">
                  Solo drive on any circuit, test Overtake ERS, pits, and Formula–Rally grip
                </div>
              </div>
            </div>
            <span className="text-[10px] sm:text-[11px] font-bold uppercase text-emerald-300 shrink-0 hidden sm:inline">
              Select Track →
            </span>
          </button>

          <button
            type="button"
            onClick={() => onStartMode('championship')}
            className="flex flex-col justify-between p-2.5 sm:p-3 md:p-4 rounded-lg bg-[#111720]/90 hover:bg-[#192230] border border-slate-700 hover:border-amber-500/60 text-left transition-colors cursor-pointer min-h-[64px] sm:min-h-[76px] md:min-h-[100px]"
          >
            <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
            <div>
              <div className="font-display text-xs sm:text-sm md:text-lg font-bold uppercase text-white leading-tight">Grand Prix & Rally Series</div>
              <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5">24 Grand Prix rounds · 14 rallies / 42 stages</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onStartMode('time_trial')}
            className="flex flex-col justify-between p-2.5 sm:p-3 md:p-4 rounded-lg bg-[#111720]/90 hover:bg-[#192230] border border-slate-700 hover:border-sky-400/60 text-left transition-colors cursor-pointer min-h-[64px] sm:min-h-[76px] md:min-h-[100px]"
          >
            <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400" />
            <div>
              <div className="font-display text-xs sm:text-sm md:text-lg font-bold uppercase text-white leading-tight">Time Trial</div>
              <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5">Beat your best lap</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onStartPractice(save.totalRaces === 0 ? 'first_drive' : 'hybrid_practice')}
            className="flex flex-col justify-between p-2.5 sm:p-3 md:p-4 rounded-lg bg-[#111720]/90 hover:bg-[#192230] border border-slate-700 hover:border-sky-400/60 text-left transition-colors cursor-pointer min-h-[64px] sm:min-h-[76px] md:min-h-[100px]"
          >
            <Play className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400" />
            <div>
              <div className="font-display text-xs sm:text-sm md:text-lg font-bold uppercase text-white leading-tight">
                {save.totalRaces === 0 ? 'First Drive' : 'Hybrid Practice'}
              </div>
              <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5">
                {save.totalRaces === 0 ? 'Accelerate, steer & brake' : 'Tarmac ↔ Gravel Runs'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="flex flex-col justify-between p-2.5 sm:p-3 md:p-4 rounded-lg bg-[#111720]/90 hover:bg-[#192230] border border-slate-700 hover:border-emerald-400/60 text-left transition-colors cursor-pointer min-h-[64px] sm:min-h-[76px] md:min-h-[100px]"
          >
            <Wrench className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
            <div>
              <div className="font-display text-xs sm:text-sm md:text-lg font-bold uppercase text-white leading-tight">3D Garage</div>
              <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5">Inspect &amp; Equip</div>
            </div>
          </button>

          <button type="button" onClick={onOpenRewards}
            className="flex min-h-[64px] flex-col justify-between rounded-lg border border-amber-400/50 bg-amber-950/80 p-2.5 text-left hover:bg-amber-950 sm:p-3 md:min-h-[100px] md:p-4">
            <Award className="w-5 h-5 text-amber-300" />
            <div><div className="font-display text-sm font-bold uppercase text-white md:text-lg">Rally Rewards</div>
              <div className="text-xs text-amber-100/80">Earn cars &amp; works liveries</div></div>
          </button>

          <button
            type="button"
            onClick={onOpenShop}
            className="flex flex-col justify-between p-2.5 sm:p-3 md:p-4 rounded-lg bg-[#111720]/90 hover:bg-[#192230] border border-slate-700 hover:border-amber-400/60 text-left transition-colors cursor-pointer min-h-[64px] sm:min-h-[76px] md:min-h-[100px]"
          >
            <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
            <div>
              <div className="font-display text-xs sm:text-sm md:text-lg font-bold uppercase text-white leading-tight">Paddock Shop</div>
              <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5">Cars, Parts &amp; Liveries</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onStartMode('tutorial')}
            className="flex flex-col justify-between p-2.5 sm:p-3 md:p-4 rounded-lg bg-[#111720]/90 hover:bg-[#192230] border border-slate-700 hover:border-rose-400/60 text-left transition-colors cursor-pointer min-h-[64px] sm:min-h-[76px] md:min-h-[100px]"
          >
            <Award className="w-4 h-4 sm:w-5 sm:h-5 text-rose-400" />
            <div>
              <div className="font-display text-xs sm:text-sm md:text-lg font-bold uppercase text-white leading-tight">Driver School</div>
              <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5">Mode · Drift · Pit · Rejoin</div>
            </div>
          </button>
        </div>
      </div>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <div className="max-w-sm w-full rounded-lg bg-[#141B24] border border-slate-700 p-6">
            <h3 className="font-display text-xl font-bold uppercase text-white">
              Install F1 Dirt Drift on iPhone or iPad
            </h3>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              1. Tap the <strong>Share</strong> button in Safari.<br />
              2. Select <strong>Add to Home Screen</strong> and turn on <strong>Open as Web App</strong> if shown.<br />
              3. Open the new icon in landscape. This removes Safari’s toolbar; iOS or iPadOS may still show its status bar.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full py-2.5 rounded bg-amber-500 text-slate-950 font-bold text-sm cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
