import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Flag, Lock, MapPin, Play, Sliders, Wrench } from 'lucide-react';
import { CARS, COMPOUND_SPECS, computeEffectiveCarStats, getCarById } from '../data/cars';
import { TEAM_GOALS } from '../sim/teamProgress';
import { contractOffers } from '../sim/careerContracts';
import { unlockedBonusTracks } from '../data/trackRewards';
import { getTrackById, TRACKS } from '../data/tracks';
import { activeSeasons, WORLD_RACE_DISTANCE_KM, WORLD_RACE_LAPS, isCarCommitted, worldRaceLaps } from '../sim/championship';
import { RALLY_ROUNDS_PER_SEASON, SEASON_YEARS, rallySeasonCalendar, seasonCalendar, TEAM_STRATEGIES } from '../sim/weekend';
import { getVenueRules } from '../data/venueRules';
import { isTouchPrimaryDevice } from '../pwa/usePWA';
import { applyChassisSetup } from '../sim/carSetup';
import { ChassisSetupSelector } from './ChassisSetupSelector';
import { compileTrack, getInterpolatedTrackPoint } from '../sim/trackMath';
import { weekendLayout } from '../sim/rallyRoute';
import { getEquippedForCar, settingsForDiscipline } from '../storage/saveSystem';
import {
  ChampionshipFormat,
  StrategyProfile,
  ChassisSetup,
  Difficulty,
  DrivetrainMode,
  GameSettings,
  ModeAssistSetting,
  RaceMode,
  SaveData,
  SurfaceType,
  TransmissionMode,
  TutorialLesson,
  SessionLight,
  TyreCompound,
  WeatherMode,
  WorldRaceDistance,
} from '../types/game';

interface RaceSetupModalProps {
  mode: RaceMode;
  save: SaveData;
  entryNotice?: string;
  onBack: () => void;
  onOpenGarage: () => void;
  onUpdateSettings: (next: GameSettings, carId: string) => void;
  onLaunch: (opts: {
    mode: RaceMode;
    trackId: string;
    carId: string;
    difficulty: Difficulty;
    weather: WeatherMode;
    light?: SessionLight;
    laps: number;
    championshipFormat?: ChampionshipFormat;
    contractId?: string;
    bonusTrackIds?: string[];
    teamStrategy?: StrategyProfile;
    championshipDistance?: WorldRaceDistance;
    seasonYear?: number;
    chassisSetup?: ChassisSetup;
    showGhost: boolean;
    modeAssist: ModeAssistSetting;
    startingCompound: TyreCompound;
    tutorialLesson?: TutorialLesson;
  }) => void;
}

const SURFACE_HEX: Record<SurfaceType, string> = {
  asphalt: '#38BDF8',
  dirt: '#D97706',
  gravel: '#A8A29E',
  mud: '#92400E',
};

const LIGHT_OPTIONS: Array<{ value: SessionLight; label: string }> = [
  { value: 'venue', label: 'Venue' },
  { value: 'day', label: 'Day' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'night', label: 'Night' },
  { value: 'cycle', label: 'Day → Night' },
];

function formatMs(ms: number): string {
  const sec = ms / 1000;
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(2).padStart(5, '0');
  return `${m}:${s}`;
}

export const RaceSetupModal: React.FC<RaceSetupModalProps> = ({
  mode,
  save,
  onBack,
  onOpenGarage,
  onUpdateSettings,
  onLaunch,
  entryNotice,
}) => {
  const competing = mode === 'championship' || mode === 'quick_race';
  const canEnter = (id: string) => save.ownedCarIds.includes(id) && (!competing || !isCarCommitted(save, id));
  const initialCarId = [save.lastRaceSetup.carId, save.selectedCarId, ...save.ownedCarIds].find(canEnter) ?? save.selectedCarId;
  const bonusTracks = useMemo(() => unlockedBonusTracks(save), [save]);
  const entryTracks = useMemo(() => [...TRACKS, ...bonusTracks], [bonusTracks]);
  const availableTracks = mode === 'free_run' ? entryTracks.filter((track) => getVenueRules(track.id).access === 'test') : entryTracks;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [trackId, setTrackId] = useState(
    availableTracks.some((track) => track.id === save.lastRaceSetup.trackId) ? save.lastRaceSetup.trackId : availableTracks[0].id
  );
  const [carId, setCarId] = useState(initialCarId);
  const [difficulty, setDifficulty] = useState<Difficulty>(save.lastRaceSetup.difficulty);
  const [weather, setWeather] = useState<WeatherMode>(
    mode === 'time_trial' && save.lastRaceSetup.weather === 'auto' ? 'clear' : save.lastRaceSetup.weather
  );
  const [light, setLight] = useState<SessionLight>(save.lastRaceSetup.light ?? 'venue');
  const [teamStrategy, setTeamStrategy] = useState<StrategyProfile>('adaptive');
  const [championshipFormat, setChampionshipFormat] = useState<ChampionshipFormat>('world');
  const [championshipDistance, setChampionshipDistance] = useState<WorldRaceDistance>('sprint');
  const [entryKind, setEntryKind] = useState<'contract' | 'custom'>('contract');
  const [review, setReview] = useState(false);
  const [scout, setScout] = useState('');
  const [offerId, setOfferId] = useState('');
  const [includeBonus, setIncludeBonus] = useState(false);
  const [seasonYear, setSeasonYear] = useState(SEASON_YEARS[0]);
  const [chassisSetup, setChassisSetup] = useState<ChassisSetup>(save.lastRaceSetup.chassisSetup ?? 'balanced');
  const [laps, setLaps] = useState(save.lastRaceSetup.laps);
  const [showGhost, setShowGhost] = useState(save.settings.showGhost);
  const [modeAssist, setModeAssist] = useState<ModeAssistSetting>(
    save.lastRaceSetup.modeAssist ?? save.settings.assists.modeAssist
  );
  const [startingCompound, setStartingCompound] = useState<TyreCompound>(
    save.lastRaceSetup.startingCompound ?? 'hybrid_medium'
  );
  const [tutorialLesson, setTutorialLesson] = useState<TutorialLesson>('first_drive');

  const contracted = mode === 'championship' && entryKind === 'contract';
  const rallySeries = mode === 'championship' && !contracted && championshipFormat === 'club';
  const worldSeries = mode === 'championship' && (contracted || championshipFormat === 'world');
  const rallyLoan = rallySeries && carId === 'terra_raid' && !save.ownedCarIds.includes('terra_raid');
  const hasContract = activeSeasons(save).some((season) => season.contract);
  const offers = contractOffers(save, seasonYear);
  const offer = contracted ? offers.find(({ id }) => id === offerId) : undefined;
  const correctSeriesCar = !worldSeries && !rallySeries ||
    getCarById(carId).cockpit.defaultWheelType === (rallySeries ? 'rally' : 'formula');
  const validEntry = contracted ? Boolean(offer && !hasContract && !isCarCommitted(save, offer.carId)) :
    (rallyLoan ? !isCarCommitted(save, carId) : canEnter(carId)) && correctSeriesCar;
  const bonusTrackIds = mode === 'championship' && !contracted && includeBonus ? bonusTracks.map(({ id }) => id) : undefined;
  const calendar = [...(championshipFormat === 'club' ? rallySeasonCalendar(seasonYear) : seasonCalendar(seasonYear)), ...(bonusTrackIds ?? []).map((trackId) => ({ trackId, date: '' }))];
  const activeTrackId = mode === 'championship' ? calendar[0].trackId : mode === 'tutorial' ? TRACKS[0].id : trackId;
  const driveSettings = settingsForDiscipline(save, offer?.carId ?? carId);
  const selectedTrack = getTrackById(activeTrackId);
  const worldSeason = worldSeries;
  const seasonLengths = useMemo(() => mode === 'championship'
    ? new Map(entryTracks.map((track) => [track.id, compileTrack(weekendLayout(track, worldSeason ? 'world' : 'rally')).totalLength]))
    : new Map<string, number>(), [entryTracks, mode, worldSeason]);
  const worldLaps = worldSeason ? worldRaceLaps(seasonLengths.get(activeTrackId)!, championshipDistance) : null;
  const effectiveStats = useMemo(
    () => applyChassisSetup(computeEffectiveCarStats(carId, getEquippedForCar(save, carId)), chassisSetup),
    [carId, save, chassisSetup]
  );

  const circuitPreview = useMemo(() => {
    const compiled = compileTrack(selectedTrack, 120);
    const { minX, maxX, minZ, maxZ } = compiled.bounds;
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const pad = 16;
    const viewSize = 180;
    const scale = (viewSize - pad * 2) / span;
    const offsetX = (viewSize - (maxX - minX) * scale) * 0.5;
    const offsetY = (viewSize - (maxZ - minZ) * scale) * 0.5;
    const toSvg = (x: number, z: number) => ({
      sx: offsetX + (x - minX) * scale,
      sy: offsetY + (z - minZ) * scale,
    });

    const segments = compiled.samples.map((sample, idx) => {
      const next = compiled.samples[(idx + 1) % compiled.samples.length];
      const a = toSvg(sample.x, sample.z);
      const b = toSvg(next.x, next.z);
      return {
        key: idx,
        x1: a.sx,
        y1: a.sy,
        x2: b.sx,
        y2: b.sy,
        color: SURFACE_HEX[sample.surface] ?? '#38BDF8',
      };
    });

    const pitPts = compiled.pitSamples.map((p) => {
      const pt = toSvg(p.x, p.z);
      return `${pt.sx.toFixed(1)},${pt.sy.toFixed(1)}`;
    });

    const startPt = toSvg(compiled.samples[0].x, compiled.samples[0].z);
    const pitBoxPt = toSvg(compiled.pitBoxPos.x, compiled.pitBoxPos.z);

    const zones = (selectedTrack.briefingZones ?? []).map((z) => {
      const pt = getInterpolatedTrackPoint(compiled, z.fractionS);
      const svg = toSvg(pt.x, pt.z);
      return { ...z, ...svg };
    });

    return {
      viewSize,
      segments,
      pitPathD: pitPts.length > 1 ? `M ${pitPts.join(' L ')}` : '',
      startPt,
      pitBoxPt,
      zones,
    };
  }, [selectedTrack]);

  const modeTitle =
    mode === 'championship'
      ? (contracted || championshipFormat === 'world' ? 'Grand Prix Championship · 24 rounds' : `Rally Stage Cup · ${RALLY_ROUNDS_PER_SEASON} rounds`)
      : mode === 'time_trial'
        ? 'Time Trial & Ghost Attack'
        : mode === 'free_run'
          ? 'Free Run · Solo Open Track'
          : mode === 'tutorial'
            ? 'Driver School & Hybrid Practice'
            : 'Race Weekend Setup';

  const triggerLaunch = () => contracted && !review ? setReview(true) :
    onLaunch({
      mode,
      trackId: activeTrackId,
      carId: offer?.carId ?? carId,
      contractId: offer?.id,
      bonusTrackIds,
      difficulty,
      weather,
      light: mode === 'tutorial' ? 'day' : light,
      laps: mode === 'championship' && !contracted && championshipFormat === 'club' ? 1
        : worldLaps ?? (mode === 'time_trial' || mode === 'free_run' ? 99 : mode === 'tutorial' ? 2 : laps),
      championshipDistance: worldSeason ? championshipDistance : undefined,
      seasonYear: mode === 'championship' ? seasonYear : undefined,
      chassisSetup,
      teamStrategy: mode === 'championship' ? teamStrategy : undefined,
      championshipFormat: mode === 'championship' ? (contracted ? 'world' : championshipFormat) : undefined,
      showGhost,
      modeAssist,
      startingCompound,
      tutorialLesson,
    });

  if (review && offer) return (
    <div className="absolute inset-0 z-40 overflow-auto bg-slate-950/95 p-5 text-white">
      <section className="mx-auto max-w-lg rounded-xl border border-slate-600 bg-slate-900 p-5">
        <small className="uppercase tracking-widest text-teal-300">{seasonYear} / Race seat</small>
        <h2 className="text-2xl font-bold">{offer.teamName}</h2>
        <p className="my-3">{save.driverName} & {offer.teammate} / Reserve: {offer.reserve}</p>
        <p>{getCarById(offer.carId).name} / 24 rounds / {TEAM_STRATEGIES[teamStrategy].label}</p>
        <p className="my-3 text-teal-200">Target: {TEAM_GOALS[offer.goal].label}</p>
        <p className="text-sm text-slate-300">This car is reserved for the season. Leaving early costs reputation and the reserve takes your seat.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button className="career-button" onClick={() => setReview(false)}>Back to setup</button>
          <button className="career-button" disabled={!validEntry} onClick={triggerLaunch}>Sign as {save.driverName}</button>
        </div>
      </section>
    </div>
  );

  return (
    <div className="menu-dialog absolute inset-0 z-30 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-[#0B0F14]/94 safe-area-inset">
      <div className="w-full max-w-5xl rounded-lg bg-[#111720] border border-slate-700 p-3 sm:p-4 md:p-6 menu-workspace">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 sm:pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded bg-[#1A222E] hover:bg-[#253041] text-slate-200 cursor-pointer shrink-0"
              aria-label="Back to menu"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-xl md:text-2xl font-bold uppercase text-white truncate">
                {modeTitle}
              </h2>
              <p className="hidden md:block text-xs text-slate-400">
                {mode === 'tutorial'
                  ? 'Choose a focused driving drill and chassis'
                  : mode === 'free_run'
                    ? 'Open track practice with no AI traffic — test pits, mode shifts & weather anytime'
                    : 'Event Selection → Car & Setup → Race Briefing → Grid'}
              </p>
            </div>
          </div>

          {mode !== 'tutorial' && (
            <div className="flex items-center gap-1 bg-[#0B0F14] p-1 rounded border border-slate-800 shrink-0">
              {(
                [
                  { id: 1, label: '1. Event' },
                  { id: 2, label: '2. Car & Setup' },
                  { id: 3, label: '3. Briefing' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id)}
                  className={`px-2 sm:px-3 py-1 sm:py-1.5 rounded text-[11px] sm:text-xs font-bold uppercase whitespace-nowrap cursor-pointer transition-colors ${
                    step === item.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {step < 3 && rallySeries && validEntry && (
            <button type="button" className="career-button" onClick={triggerLaunch}>Enter Rally Cup</button>
          )}
          {mode === 'tutorial' ? (
            <button
              type="button"
              data-start="true"
              onClick={triggerLaunch}
              className="flex items-center gap-1.5 px-3.5 sm:px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Session
            </button>
          ) : step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="flex items-center gap-1.5 px-3.5 sm:px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              {step === 1 ? 'Next: Car & Setup' : 'Next: Race Briefing'}
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={triggerLaunch}
              disabled={!validEntry}
              className="disabled:opacity-45 flex items-center gap-1.5 px-4 sm:px-6 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              {contracted ? 'Review contract' : mode === 'championship' ? 'Enter custom championship' : 'Go to Grid'}
            </button>
          )}
        </div>

        <div key={step} className="menu-workspace-body">
        {entryNotice && <p role="status" className="mt-2 rounded border border-amber-400/40 px-3 py-2 text-xs text-amber-200">{entryNotice}</p>}
        {competing && !contracted && !canEnter(carId) && <p role="status" className="mt-2 text-xs text-amber-200">Finish an active season or use another eligible chassis to enter.</p>}

        {/* Tutorial View */}
        {mode === 'tutorial' && (
          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Training Module
              </div>
              <div className="space-y-2.5">
                {(
                  [
                    {
                      id: 'first_drive',
                      title: 'First Drive: launch, turn and stop',
                      desc: 'Start on a quiet stretch of tarmac. Learn to get moving, make a small steering correction, then stop under control.',
                    },
                    {
                      id: 'hybrid_practice',
                      title: '1. Hybrid Sector Practice (Asphalt ↔ Gravel)',
                      desc: 'Repeatable Lake Victoria hybrid loop: brake on tarmac in Formula, switch to Rally for red clay, and switch back for the main straight.',
                    },
                    {
                      id: 'drifting',
                      title: '2. Loose-Surface Drifting',
                      desc: 'Initiate slides on red clay with braking or handbrake and hold with throttle + countersteer.',
                    },
                    {
                      id: 'pitting',
                      title: '3. Pit Lane & Tyre Strategy',
                      desc: 'Request pit service, obey the pit speed limiter, and stop inside the crew service box.',
                    },
                    {
                      id: 'rejoining',
                      title: '4. Track Limits & Recovery',
                      desc: 'Rejoin safely from off-track runoff or trigger checkpoint recovery.',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTutorialLesson(item.id)}
                    className={`w-full text-left p-3.5 rounded border cursor-pointer transition-colors ${
                      tutorialLesson === item.id
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-[#161E29] border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="font-display font-bold uppercase text-sm">{item.title}</div>
                    <div className="text-xs text-slate-400 mt-1">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Training Chassis & Mode Assist
              </div>
              <div className="space-y-2">
                {CARS.map((c) => {
                  const owned = save.ownedCarIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!owned}
                      onClick={() => setCarId(c.id)}
                      className={`w-full flex items-center justify-between p-3 rounded border text-left ${
                        !owned
                          ? 'bg-[#0E131B] border-slate-800 text-slate-500 cursor-not-allowed'
                          : carId === c.id
                            ? 'bg-amber-500/15 border-amber-500 text-white cursor-pointer'
                            : 'bg-[#161E29] border-slate-700 text-slate-200 cursor-pointer'
                      }`}
                    >
                      <div>
                        <div className="font-display font-bold uppercase text-sm">{c.name}</div>
                        <div className="text-xs text-slate-400">{c.specialty}</div>
                      </div>
                      {!owned && <Lock className="w-4 h-4 text-slate-500" />}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Cockpit Mode Assist
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['manual', 'suggested', 'automatic'] as ModeAssistSetting[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setModeAssist(m)}
                      className={`py-2 rounded text-xs font-bold uppercase cursor-pointer ${
                        modeAssist === m
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-[#161E29] border border-slate-700 text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 1: Event Selection */}
        {mode !== 'tutorial' && step === 1 && (
          <div className="mt-2.5 sm:mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-5">
            <div className="sm:col-span-6 space-y-2.5 sm:space-y-3.5">
              {mode === 'championship' ? (
                <div className="p-3 sm:p-4 rounded bg-[#161E29] border border-slate-700">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                    {calendar.length}-Round Championship Calendar
                  </div>
                  <label className="mt-2 flex items-center gap-3 text-xs text-slate-300">Season year
                    <select value={seasonYear} onChange={(event) => setSeasonYear(Number(event.target.value))}
                      className="rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-sm text-white">
                      {SEASON_YEARS.map((year) => <option key={year}>{year}</option>)}
                    </select>
                  </label>
                  <nav className="my-3 flex flex-wrap gap-2" aria-label="Championship entry">
                    <button type="button" className="career-button" aria-pressed={contracted} onClick={() => setEntryKind('contract')}>Team contracts</button>
                    <button type="button" className="career-button" aria-pressed={!contracted} onClick={() => { setEntryKind('custom'); setCarId(initialCarId); }}>Custom championship</button>
                  </nav>
                  {contracted && <section className="career-card" aria-label="Available team offers">
                    <h3 className="font-bold">Available seats · Reputation {save.careerReputation ?? 50}/100</h3>
                    <p className="mb-2 text-slate-300">{hasContract ? 'Finish or leave your active team contract before signing another.' : 'Choose a team and review its line-up before signing. A team supplies its car.'}</p>
                    <div className="grid gap-2"><label>Scout by strategy
                      <select className="ml-2 rounded bg-slate-800 p-2" value={scout} onChange={e => setScout(e.target.value)}>
                        <option value="">All offers ({offers.length})</option>
                        {[...new Set(offers.map(s => s.recommendedProfile))].map(p => <option key={p} value={p}>{TEAM_STRATEGIES[p].label}</option>)}
                      </select></label>
                    <small>Reputation {save.careerReputation ?? 50} / Market refresh in {2 - save.totalRaces % 2} race(s)</small>
                    {offers.filter(s => !scout || scout === s.recommendedProfile).map((seat) => <button disabled={isCarCommitted(save, seat.carId)} key={seat.id} type="button" className="career-button !justify-start !text-left" aria-pressed={offerId === seat.id}
                      onClick={() => { setOfferId(seat.id); setCarId(seat.carId); setTeamStrategy(seat.recommendedProfile); }}>
                      <span><strong>{seat.teamName}</strong> {isCarCommitted(save, seat.carId) && "Car committed"} · {getCarById(seat.carId).name}<br />
                        {save.driverName} / {seat.teammate} · Reserve: {seat.reserve}<br />
                        {TEAM_GOALS[seat.goal].label} / {TEAM_STRATEGIES[seat.recommendedProfile].label}</span>
                    </button>)}</div>
                  </section>}
                  {!contracted && bonusTracks.length > 0 && <label className="my-2 flex gap-2 text-sm">
                    <input type="checkbox" checked={includeBonus} onChange={(event) => setIncludeBonus(event.target.checked)} /> Add unlocked reward circuits
                  </label>}
                  {!contracted && <div className="my-3 grid grid-cols-2 gap-2" aria-label="Championship format">
                    {(['world', 'club'] as const).map((format) => (
                      <button type="button" key={format} aria-pressed={championshipFormat === format}
                        onClick={() => {
                          setChampionshipFormat(format);
                          if (format === 'club') {
                            const ownedRallyCar = CARS.find((car) => car.cockpit.defaultWheelType === 'rally' && save.ownedCarIds.includes(car.id) && !isCarCommitted(save, car.id));
                            setCarId(!isCarCommitted(save, 'terra_raid') ? 'terra_raid' : ownedRallyCar?.id ?? 'terra_raid');
                          } else if (getCarById(carId).cockpit.defaultWheelType === 'rally') {
                            setCarId(CARS.find((car) => car.cockpit.defaultWheelType === 'formula' && canEnter(car.id))?.id ?? 'vanguard');
                          }
                        }}
                        className={championshipFormat === format
                          ? 'rounded border border-amber-400 bg-amber-400/15 p-2 text-left text-amber-200'
                          : 'rounded border border-slate-600 p-2 text-left text-slate-300'}>
                        <span className="block font-bold">{format === 'world' ? 'Grand Prix Championship' : 'Rally Stage Cup'}</span>
                        <span className="text-xs">{format === 'world' ? '12 drivers · six teams · constructors title · one-lap formation' : '14 rallies · three timed stages per event · road order · Power Stage'}</span>
                      </button>
                    ))}
                  </div>}
                  <label className="mt-2 flex items-center gap-3 text-xs text-slate-300">Season tactics
                    <select className="career-button" value={teamStrategy} onChange={(event) => setTeamStrategy(event.target.value as StrategyProfile)}>
                      {(Object.keys(TEAM_STRATEGIES) as StrategyProfile[]).map((id) => <option key={id} value={id}>{TEAM_STRATEGIES[id].label}</option>)}
                    </select>
                  </label>
                  <p className="mt-2 text-xs text-slate-300">Round 1 is scheduled when you enter; later rounds are two weeks apart. You can drive them anytime.</p>
                  <details className="mt-2 sm:mt-3"><summary className="career-button">Season calendar ({calendar.length} rounds)</summary><div className="space-y-2">
                    {calendar.map(({ trackId: id }, i) => {
                      const t = getTrackById(id);
                      return <div
                        key={t.id}
                        className="flex items-center justify-between py-2 border-b border-slate-800 last:border-0"
                      >
                        <div>
                          <div className="font-display font-bold text-sm text-white">
                            Round {i + 1}: {t.name}
                          </div>
                          <div className="text-xs text-slate-400">{t.surfaceMixLabel}{worldSeason ? ' · ' + worldRaceLaps(seasonLengths.get(t.id)!, championshipDistance) + ' laps' : ''}</div>
                        </div>
                        <Flag className="w-4 h-4 text-amber-400" />
                      </div>;
                    })}
                  </div></details>
                </div>
              ) : (
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    {mode === 'free_run' ? 'Public test venues' : 'Select Circuit Venue'} ({availableTracks.length} circuits)
                  </div>
                  <select aria-label="Circuit venue" value={trackId} onChange={event => setTrackId(event.target.value)} className="compact-venue-picker career-button w-full">
                    {availableTracks.map(t => <option key={t.id} value={t.id}>{t.name} · {t.country}</option>)}
                  </select>
                  <div className="venue-cards space-y-2 max-h-[34vh] sm:max-h-[38vh] overflow-y-auto pr-1 touch-pan-y">
                    {availableTracks.map((t) => {
                      const best = save.bestLapsByTrack[t.id];
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTrackId(t.id)}
                          className={`w-full text-left p-3 rounded border cursor-pointer transition-colors ${
                            trackId === t.id
                              ? 'bg-amber-500/15 border-amber-500'
                              : 'bg-[#161E29] border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-display font-bold uppercase text-white">
                              {t.name}
                            </span>
                            <span className="text-xs text-slate-400">{t.country}</span>
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">{t.surfaceMixLabel} · {getVenueRules(t.id).access === 'closed' ? 'Scheduled sessions only' : 'Public testing'}</div>
                          {best && (
                            <div className="text-xs font-mono-num text-sky-400 mt-1">
                              Personal Best: {formatMs(best.bestLapMs)}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mode !== 'time_trial' && mode !== 'free_run' && (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                      AI Difficulty
                    </div>
                    <div className="flex rounded bg-[#161E29] p-1 border border-slate-700">
                      {(['rookie', 'pro', 'legend'] as Difficulty[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDifficulty(d)}
                          className={`flex-1 py-1.5 text-xs font-semibold uppercase rounded cursor-pointer ${
                            difficulty === d
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className={mode === 'time_trial' || mode === 'free_run' ? 'sm:col-span-2' : ''}>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Weather
                  </div>
                  <div className="flex rounded bg-[#161E29] p-1 border border-slate-700">
                    {(mode === 'time_trial' ? ['clear', 'rain', 'snow', 'dust'] as const : ['auto', 'clear', 'rain', 'snow', 'dust'] as const).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setWeather(w)}
                        className={`flex-1 py-1.5 text-xs font-semibold uppercase rounded cursor-pointer ${
                          weather === w
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                          {w === 'auto' ? 'Track climate' : w === 'clear' ? 'Dry' : w === 'rain' ? 'Rain' : w === 'snow' ? 'Snow & ice' : 'Dust storm'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <fieldset>
                <legend className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Session light</legend>
                <div className="flex flex-wrap rounded bg-[#161E29] p-1 gap-1 border border-slate-700">
                  {LIGHT_OPTIONS.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={light === value}
                      onClick={() => setLight(value)}
                      className={`flex-1 min-w-12 px-2 py-2 text-xs font-semibold rounded cursor-pointer ${light === value ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>

              {mode !== 'time_trial' && mode !== 'free_run' && (
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Race Distance
                  </div>
                  {mode === 'championship' && championshipFormat === 'club' && !contracted
                    ? <p className="rounded border border-orange-400/40 bg-orange-400/10 p-2 text-xs text-orange-100">Three timed special stages on distinct routes · recce before SS1 · service park between stages.</p>
                    : worldSeason ? (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        {([['sprint', 'Sprint'], ['short', 'Short'], ['standard', 'Standard'], ['long', 'Long'],
                          ...(!isTouchPrimaryDevice() ? [['quarter', '25%'], ['half', '50%'], ['full', 'Full GP']] as const : [])] as const).map(([distance, label]) => (
                          <button type="button" key={distance} aria-pressed={championshipDistance === distance}
                            onClick={() => setChampionshipDistance(distance)}
                            className={championshipDistance === distance ? 'rounded border border-amber-400 bg-amber-400/15 px-2 py-2 text-sm font-bold text-amber-200' : 'rounded border border-slate-700 px-2 py-2 text-sm text-slate-200'}>
                            <span className="block">{label}</span>
                            <span className="block text-[11px]">{distance in WORLD_RACE_LAPS
                              ? WORLD_RACE_LAPS[distance as keyof typeof WORLD_RACE_LAPS] + ' laps'
                              : WORLD_RACE_DISTANCE_KM[distance as keyof typeof WORLD_RACE_DISTANCE_KM] + ' km'}</span>
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-slate-300">Round one: <strong>{worldLaps} laps</strong>. Laps are fixed for Sprint through Long; endurance distances vary by circuit.</p>
                    </>
                  ) : <div className="flex gap-2">
                    {[2, 3, 5].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setLaps(count)}
                        className={`flex-1 py-2 rounded border text-xs font-bold uppercase cursor-pointer ${
                          laps === count
                            ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                            : 'bg-[#161E29] border-slate-700 text-slate-300'
                        }`}
                      >
                        {count} Laps {count >= 3 ? '(Pit Recommended)' : ''}
                      </button>
                    ))}
                  </div>}
                </div>
              )}
            </div>

            {/* Circuit & Surface Preview */}
            <div className="sm:col-span-6 p-2.5 sm:p-4 rounded bg-[#161E29] border border-slate-700 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-amber-400 truncate">
                      Circuit Preview · {selectedTrack.location}
                    </div>
                    <div className="font-display text-base sm:text-lg font-bold text-white uppercase truncate">
                      {selectedTrack.name}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-300 px-2 py-1 rounded bg-[#0B0F14] border border-slate-700 whitespace-nowrap shrink-0">
                    Pit Limit {selectedTrack.pitSpeedLimitKmh} km/h
                  </span>
                </div>

                <div className="mt-2 sm:mt-3 rounded bg-[#0B0F14] border border-slate-800 p-2 sm:p-3 flex items-center justify-center">
                  <svg
                    viewBox={`0 0 ${circuitPreview.viewSize} ${circuitPreview.viewSize}`}
                    className="w-full max-w-[240px] h-24 sm:h-32 md:h-44"
                    aria-label={`${selectedTrack.name} circuit preview`}
                  >
                    {circuitPreview.pitPathD && (
                      <path
                        d={circuitPreview.pitPathD}
                        fill="none"
                        stroke="#F59E0B"
                        strokeWidth="3"
                        strokeDasharray="4 3"
                        strokeLinecap="round"
                      />
                    )}
                    {circuitPreview.segments.map((seg) => (
                      <line
                        key={seg.key}
                        x1={seg.x1}
                        y1={seg.y1}
                        x2={seg.x2}
                        y2={seg.y2}
                        stroke={seg.color}
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                    ))}
                    <circle
                      cx={circuitPreview.startPt.sx}
                      cy={circuitPreview.startPt.sy}
                      r="5"
                      fill="#FFFFFF"
                      stroke="#0B0F14"
                      strokeWidth="1.5"
                    />
                    <rect
                      x={circuitPreview.pitBoxPt.sx - 4}
                      y={circuitPreview.pitBoxPt.sy - 4}
                      width="8"
                      height="8"
                      rx="1.5"
                      fill="#F59E0B"
                      stroke="#0B0F14"
                      strokeWidth="1.5"
                    />
                  </svg>
                </div>

                <div className="mt-2 sm:mt-3 flex flex-wrap gap-2.5 sm:gap-3 text-[11px] text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-400" /> Asphalt
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-600" /> Red Clay
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-stone-400" /> Gravel
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-900" /> Mud
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Pit Box
                  </span>
                </div>
              </div>

              <div className="mt-2 pt-2 border-t border-slate-800 text-[11px] sm:text-xs text-slate-400 leading-snug sm:leading-relaxed">
                {selectedTrack.pitSummary ?? selectedTrack.description}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Car & Setup */}
        {mode !== 'tutorial' && step === 2 && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5">
            <div className="sm:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Select Garage Chassis
                </div>
                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Open 3D Garage
                </button>
              </div>
              <div className="space-y-2">
                {(contracted ? offer ? [getCarById(offer.carId)] : [] : rallySeries
                  ? CARS.filter((car) => car.cockpit.defaultWheelType === 'rally')
                  : worldSeries ? CARS.filter((car) => car.cockpit.defaultWheelType === 'formula') : CARS).map((c) => {
                  const loan = rallySeries && c.id === 'terra_raid' && !save.ownedCarIds.includes(c.id);
                  const owned = Boolean(offer) || save.ownedCarIds.includes(c.id) || loan;
                  const reserved = !contracted && competing && isCarCommitted(save, c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={contracted ? !offer : loan ? reserved : !canEnter(c.id)}
                      onClick={() => setCarId(c.id)}
                      className={`w-full flex items-center justify-between p-3.5 rounded border text-left transition-colors ${
                        !owned || reserved
                          ? 'bg-[#0E131B] border-slate-800 text-slate-500 cursor-not-allowed'
                          : carId === c.id
                            ? 'bg-amber-500/15 border-amber-500 text-white cursor-pointer'
                            : 'bg-[#161E29] border-slate-700 text-slate-200 hover:border-slate-500 cursor-pointer'
                      }`}
                    >
                      <div>
                        <div className="font-display font-bold uppercase text-sm">{c.name}</div>
                        <div className="text-xs text-slate-400">{c.specialty}</div>
                        {loan && <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-emerald-300">Free cup loan · returned when the season ends</div>}
                      </div>
                      {(!owned || reserved) && (
                        <span className="flex items-center gap-1 text-[11px] text-slate-500">
                          <Lock className="w-3.5 h-3.5" />
                          {reserved ? 'In championship' : loan ? 'Free series loan' : c.price + ' CR'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <ChassisSetupSelector value={chassisSetup} onChange={setChassisSetup} />

              {/* Effective Stats Preview */}
              <div className="p-3.5 rounded bg-[#161E29] border border-slate-700 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Equipped Spec Sheet
                </div>
                {[
                  { label: 'Top Speed', val: Math.round((effectiveStats.topSpeed / 76) * 100) },
                  { label: 'Asphalt Grip', val: Math.round(effectiveStats.asphaltGrip * 80) },
                  { label: 'Loose Grip', val: Math.round(effectiveStats.looseGrip * 85) },
                  { label: 'Drift Control', val: Math.round(effectiveStats.driftControl * 85) },
                ].map((s) => (
                  <div key={s.label} className="flex items-center gap-3 text-xs">
                    <span className="w-24 text-slate-400">{s.label}</span>
                    <div className="flex-1 h-1.5 rounded bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-400"
                        style={{ width: `${Math.min(100, s.val)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="sm:col-span-6 space-y-3.5">
              {/* Starting Tyre Compound */}
              <div className="p-4 rounded bg-[#161E29] border border-slate-700">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-2">
                  Starting Tyre Compound
                </div>
                <div className="space-y-2">
                  {(['hybrid_medium', 'gravel_knobby', 'wet_tread', 'snow_studded'] as TyreCompound[]).map((c) => {
                    const spec = COMPOUND_SPECS[c];
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setStartingCompound(c)}
                        className={`w-full flex items-center justify-between p-2.5 rounded border text-left cursor-pointer ${
                          startingCompound === c
                            ? 'bg-amber-500/15 border-amber-500 text-white'
                            : 'bg-[#0E141D] border-slate-700 text-slate-300'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold uppercase">{spec.name}</div>
                          <div className="text-[11px] text-slate-400">
                            Tarmac {(spec.asphaltMult * 100).toFixed(0)}% · Loose {(spec.looseMult * 100).toFixed(0)}% · Rain {(spec.wetMult * 100).toFixed(0)}%
                          </div>
                        </div>
                        <span className="text-[10px] font-mono-num uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                          {spec.short}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Formula / Rally Mode Assist */}
              <div className="p-4 rounded bg-[#161E29] border border-slate-700">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5" />
                    Formula / Rally Mode Assist
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'manual', title: 'Manual', sub: 'Full driver switch [M]' },
                      { id: 'suggested', title: 'Suggested', sub: 'Live HUD cues + switch' },
                      { id: 'automatic', title: 'Automatic', sub: 'Auto surface blend' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModeAssist(opt.id)}
                      className={`p-2.5 rounded border text-left cursor-pointer ${
                        modeAssist === opt.id
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : 'bg-[#0E141D] border-slate-700 text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-bold uppercase">{opt.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Transmission & Drivetrain Quick Setup (Equal Pace Parity) */}
              <div className="p-3.5 rounded bg-[#161E29] border border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                    Transmission &amp; Drivetrain
                  </span>
                  <span className="text-[10px] text-slate-400">Balanced Pace Parity</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="text-[10px] uppercase text-slate-400 mb-1">Gearbox</div>
                    <div className="flex rounded bg-[#0E141D] p-1 border border-slate-700">
                      {(['automatic', 'manual'] as TransmissionMode[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => onUpdateSettings({ ...driveSettings, transmission: t }, offer?.carId ?? carId)}
                          className={`flex-1 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                            driveSettings.transmission === t
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {t === 'automatic' ? 'Auto' : 'Manual'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-400 mb-1">Drivetrain</div>
                    <div className="flex rounded bg-[#0E141D] p-1 border border-slate-700">
                      {(['4wd', '2wd'] as DrivetrainMode[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => onUpdateSettings({ ...driveSettings, drivetrain: d }, offer?.carId ?? carId)}
                          className={`flex-1 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                            driveSettings.drivetrain === d
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {d.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {mode === 'time_trial' && (
                <div className="flex items-center justify-between p-3.5 rounded bg-[#161E29] border border-slate-700">
                  <div>
                    <div className="text-sm font-semibold text-white">Best Lap Ghost</div>
                    <div className="text-xs text-slate-400">
                      Race against your recorded clean personal best
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGhost(!showGhost)}
                    className={`px-3.5 py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                      showGhost ? 'bg-sky-500 text-slate-950' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {showGhost ? 'Enabled' : 'Off'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 3: Race Briefing */}
        {mode !== 'tutorial' && step === 3 && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5">
            {/* Annotated Strategy Map */}
            <div className="sm:col-span-5 p-4 rounded bg-[#161E29] border border-slate-700">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                Mode Strategy Map · {selectedTrack.name}
              </div>
              <div className="mt-3 rounded bg-[#0B0F14] border border-slate-800 p-3 flex items-center justify-center">
                <svg
                  viewBox={`0 0 ${circuitPreview.viewSize} ${circuitPreview.viewSize}`}
                  className="w-full max-w-[260px] h-48"
                  aria-label="Race briefing strategy map"
                >
                  {circuitPreview.pitPathD && (
                    <path
                      d={circuitPreview.pitPathD}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="3"
                      strokeDasharray="4 3"
                    />
                  )}
                  {circuitPreview.segments.map((seg) => (
                    <line
                      key={seg.key}
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke={seg.color}
                      strokeWidth="5.5"
                      strokeLinecap="round"
                    />
                  ))}
                  {circuitPreview.zones.map((z, i) => (
                    <g key={i}>
                      <circle
                        cx={z.sx}
                        cy={z.sy}
                        r="8.5"
                        fill={z.recommendedMode === 'formula' ? '#0284C7' : '#D97706'}
                        stroke="#0B0F14"
                        strokeWidth="1.5"
                      />
                      <text
                        x={z.sx}
                        y={z.sy + 3}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="bold"
                        fill="#FFFFFF"
                      >
                        {z.recommendedMode === 'formula' ? 'F' : 'R'}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-300">
                <span className="text-sky-400 font-semibold">F = Formula Mode</span>
                <span className="text-amber-400 font-semibold">R = Rally Mode</span>
                <span className="text-slate-400">Toggle: [M] / HUD</span>
              </div>
            </div>

            {/* Sector Callouts & Pit Brief */}
            <div className="sm:col-span-7 space-y-3">
              <div className="p-4 rounded bg-[#161E29] border border-slate-700 space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  Key Mode Switch Sectors
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(selectedTrack.briefingZones ?? []).map((z, i) => (
                    <div
                      key={i}
                      className="p-2.5 rounded bg-[#0E141D] border border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{z.label}</span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            z.recommendedMode === 'formula'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {z.recommendedMode}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">{z.tip}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded bg-[#161E29] border border-slate-700 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300 max-w-lg">
                  <span className="font-bold text-amber-400 uppercase mr-1.5">Pit Strategy:</span>
                  {selectedTrack.pitSummary}
                </div>
                <div className="text-xs font-mono-num text-slate-200 bg-[#0E141D] px-3 py-1.5 rounded border border-slate-700">
                  {COMPOUND_SPECS[startingCompound].short} · {weather.toUpperCase()} · {mode === 'free_run' || mode === 'time_trial' ? 'OPEN' : `${worldLaps ?? laps}L`} · {driveSettings.transmission.toUpperCase()} · {driveSettings.drivetrain.toUpperCase()}
                </div>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
