import { useMemo, useState } from 'react';
import { ArrowLeft, Flag, Headphones, Plus, Wrench } from 'lucide-react';
import { COMPOUND_SPECS, getCarById, getLiveryById } from '../data/cars';
import { getTrackById } from '../data/tracks';
import { getWeekendSponsor } from '../data/sponsors';
import { getVenueRules } from '../data/venueRules';
import { formatRaceTime } from '../sim/raceTiming';
import { formatSeasonDate, recommendedStrategy, savedSeasonCalendar, simulatedTeamSessionOrder, TEAM_STRATEGIES } from '../sim/weekend';
import { getConstructorStandings } from '../sim/championship';
import type { ChampionshipState, MediaFocus, PaceMode, TeamSession, TeamWeekend, TyreCompound, WeatherMode } from '../types/game';
import { TEAM_GOALS } from '../sim/teamProgress';
import { TeamMark, teamName } from './TeamMark';
import { TeamDebriefPanel } from './ChampionshipAwards';
import type { ChampionshipStanding, StrategyProfile, TeamGoal } from '../types/game';
import { departureImpact } from '../sim/careerContracts';
import { TrackBriefing } from './TrackBriefing';
import { ChassisSetupSelector } from './ChassisSetupSelector';
import { compileTrack } from '../sim/trackMath';
import { rallyFinishFraction, weekendLayout } from '../sim/rallyRoute';

const MEDIA: Record<MediaFocus, { label: string; response: string }> = {
  pace: { label: 'Find one clean lap', response: 'Get one clear lap in qualifying. We’ll use that time to choose your starting place.' },
  team: { label: 'Score together', response: 'Both cars count. We’ll use separate pit laps so we can score with both cars.' },
  conditions: { label: 'Watch the track', response: 'Check how wet and slippery the track gets after the start before we choose tyres.' },
};
const COMPOUNDS = Object.keys(COMPOUND_SPECS) as TyreCompound[];

export function TeamWeekendView({ season, weekend, laps, weather, grid, ownedLiveryIds, onChange, onNumberOne, onMeeting, onDrive, onLeave, onRace, onBack }: {
  season: ChampionshipState;
  weekend: TeamWeekend;
  laps: number;
  weather: WeatherMode;
  grid: Array<{ driver: ChampionshipStanding; bestMs: number | null }>;
  ownedLiveryIds: string[];
  onChange: (next: TeamWeekend) => void;
  onNumberOne: (racerId: string, forSeason: boolean) => void;
  onLeave: () => void;
  onMeeting: (driverChoice: StrategyProfile, agreed: StrategyProfile, wholeSeason: boolean) => void;
  onDrive: (session: TeamSession) => void;
  onRace: () => void;
  onBack: () => void;
}) {
  const rallyWeekend = season.format === 'club';
  const rallyStageIndex = weekend.rallyStageIndex ?? 0;
  const currentTrackId = rallyWeekend ? weekend.rallyStageTrackIds?.[rallyStageIndex] ?? season.trackIds[season.roundIndex] : season.trackIds[season.roundIndex];
  const track = useMemo(() => weekendLayout(getTrackById(currentTrackId), season.format === 'club' ? 'rally' : season.format, rallyStageIndex),
    [currentTrackId, rallyWeekend, season.format, rallyStageIndex]);
  const layout = useMemo(() => compileTrack(track), [track]);
  const [inspectTrackId, setInspectTrackId] = useState<string>();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const impact = departureImpact(season);
  const year = season.seasonYear ?? 2026;
  const calendar = savedSeasonCalendar(season);
  const eventDate = calendar[season.roundIndex];
  const sponsor = getWeekendSponsor(season.trackIds[season.roundIndex], year);
  const profile = weekend.profile ?? season.teamStrategy ?? 'adaptive';
  const recommended = useMemo(() => recommendedStrategy(track.id, laps, weather, profile, layout), [track.id, laps, weather, profile, layout]);
  const practiceOrder = useMemo(() => simulatedTeamSessionOrder(season, recommended.lapKm * 1000, weather, 'practice', recommended.looseShare),
    [season, weather, recommended.lapKm, recommended.looseShare]);
  const teamLiveries = [...new Map(grid.map(({ driver }) => [driver.teamId ?? driver.liveryId, driver])).values()];
  const playerLivery = grid.find(({ driver }) => driver.isPlayer)?.driver.liveryId;
  const goal = weekend.goal ?? 'clean';
  const gridPosition = grid.findIndex(({ driver }) => driver.isPlayer) + 1;
  const practiceRuns = weekend.practiceRuns?.length ?? (weekend.practiceBestMs === null ? 0 : 1);
  const qualifyingComplete = Boolean(weekend.qualifyingComplete || weekend.qualifyingBestMs !== null);
  const practiceTargets = ['Systems check', 'Tyre test', 'Qualifying rehearsal'];
  const setupLocked = rallyWeekend ? rallyStageIndex > 0 : qualifyingComplete;
  const nextSession: TeamSession | 'race' = rallyWeekend
    ? practiceRuns === 0 && rallyStageIndex === 0 ? 'practice' : 'race'
    : qualifyingComplete ? 'race' : practiceRuns < 3 ? 'practice' : 'qualifying';
  const nextSessionLabel = rallyWeekend
    ? nextSession === 'practice' ? 'Run shakedown' : 'Start SS' + (rallyStageIndex + 1) + (weekend.powerStage ? ' · Power Stage' : '')
    : nextSession === 'practice' ? 'FP' + (practiceRuns + 1) + ' · ' + practiceTargets[practiceRuns]
      : nextSession === 'qualifying' ? 'Start qualifying' : 'Start Grand Prix';
  const stopsValid = rallyWeekend || weekend.stops.every((stop, index) => stop.lap >= 2 && stop.lap < laps &&
    (index === 0 || stop.lap > weekend.stops[index - 1].lap));
  const selectClass = 'rounded border border-slate-600 bg-slate-950 px-2 py-2 text-xs text-slate-100';
  const actionClass = 'rounded bg-sky-300 px-3 py-2 text-xs font-bold text-slate-950';
  const nextStopLap = Math.max(2, (weekend.stops.at(-1)?.lap ?? Math.floor(laps / 3) - 1) + Math.max(1, weekend.stops.length ? 4 : 1));
  const constructors = getConstructorStandings(season.standings);

  return (
    <section aria-labelledby="weekend-title" className="absolute inset-0 z-20 overflow-y-auto bg-slate-950/92 px-3 pb-5 pt-3 text-white touch-pan-y safe-area-inset">
      <div className="mx-auto max-w-6xl space-y-3 px-3 py-3">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 pb-3">
          <div>
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-bold text-slate-300"><ArrowLeft size={14} /> Paddock</button>
            <div className="mt-1 text-xs font-bold uppercase tracking-widest text-sky-300">{year} season · Round {season.roundIndex + 1}/{season.trackIds.length}{eventDate && ' · ' + formatSeasonDate(eventDate.date)}</div>
            <h1 id="weekend-title" className="font-display text-2xl font-bold sm:text-3xl">{track.name}</h1>
            <p className="text-xs text-slate-300">{getCarById(season.carId).name} · {rallyWeekend
              ? (layout.totalLength * rallyFinishFraction(track) / 1000).toFixed(1) + ' km timed'
              : laps + ' laps · ' + recommended.lapKm.toFixed(1) + ' km/lap'} · {getVenueRules(track.id).cue}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {rallyWeekend && nextSession === 'practice' && <button type="button" onClick={onRace} className="career-button">
              Start stage without recce
            </button>}
            <button type="button" disabled={nextSession === 'race' && !stopsValid} onClick={() => nextSession === 'race' ? onRace() : onDrive(nextSession)}
              className="inline-flex items-center gap-2 rounded bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-45">
              <Flag size={16} /> {nextSessionLabel}{nextSession === 'race' ? ' · P' + gridPosition : ''}
            </button>
          </div>
        </header>

        <nav className="weekend-flow" aria-label="Race weekend flow">
          <strong>{rallyWeekend ? 'Rally weekend' : 'Grand Prix weekend'}</strong>
          <ol>{(rallyWeekend
            ? ['Shakedown', 'Road order', 'SS1', 'Service park', 'SS2', 'Service park', 'Power Stage']
            : ['Media day', 'FP1', 'FP2', 'FP3', 'Qualifying', 'Formation lap', 'Grand Prix']).map((step, index, steps) => {
              const current = rallyWeekend
                ? index === (practiceRuns === 0 && rallyStageIndex === 0 ? 0 : 2 + rallyStageIndex * 2)
                : index === (qualifyingComplete ? 6 : !weekend.mediaFocus && practiceRuns === 0 ? 0 : Math.min(4, practiceRuns + 1));
              const complete = rallyWeekend
                ? index === 0 && practiceRuns > 0 || index === 1 || index >= 2 && index < 2 + rallyStageIndex * 2
                : index === 0 && Boolean(weekend.mediaFocus) || index > 0 && index <= practiceRuns || index === 4 && qualifyingComplete;
              return <li key={step} data-current={current} data-complete={complete}><span>{complete ? '✓' : String(index + 1).padStart(2, '0')}</span>{step}{index < steps.length - 1 && <i aria-hidden="true" />}</li>;
            })}</ol>
          <span>{rallyWeekend ? '14 rallies · three special stages per event' : 'Practice informs the set-up · qualifying decides the grid'}</span>
        </nav>

        <details className="career-card">
          <summary className="cursor-pointer font-bold text-sky-200">Season schedule · {season.trackIds.length} rounds</summary>
          <ol className="mt-2 grid gap-1 sm:grid-cols-2" aria-label="Season schedule">
            {calendar.map(({ trackId, date }, index) => <li key={trackId} aria-current={season.roundIndex === index ? 'step' : undefined}
              className={season.roundIndex === index ? 'text-amber-300' : 'text-slate-300'}>
              <time dateTime={date}>{formatSeasonDate(date)}</time> · {index + 1}. {getTrackById(trackId).name}
            </li>)}
          </ol>
        </details>
        <details className="career-card"><summary className="cursor-pointer font-bold text-sky-200">Season standings · drivers and teams</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <ol aria-label="Championship drivers" className="space-y-1">{[...season.standings].sort((a, b) => b.points - a.points || b.wins - a.wins).map((driver, index) =>
              <li key={driver.racerId} className="flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-1.5"><TeamMark id={driver.teamId ?? driver.liveryId} liveryId={driver.liveryId} /><span className="truncate">P{index + 1} · {driver.name}{driver.isPlayer ? ' (you)' : ''}</span></span><b>{driver.points} pts</b></li>)}</ol>
            <ol aria-label={rallyWeekend ? 'Rally team standings' : 'Constructor standings'} className="space-y-1">{constructors.map((team, index) =>
              <li key={team.id} className="flex justify-between gap-2"><span className="truncate">{index + 1}. {team.name}{team.isPlayer ? ' (your team)' : ''}</span><b>{team.points} pts</b></li>)}</ol>
          </div>
        </details>
        <details className="career-card">
          <summary className="cursor-pointer font-bold text-sky-200">3D track analysis and strategy meeting</summary>
          <TrackBriefing track={inspectTrackId && inspectTrackId !== track.id ? getTrackById(inspectTrackId) : track}
            season={season} weekend={weekend} weather={weather} laps={laps} onInspect={setInspectTrackId} onAgree={onMeeting} />
        </details>
        {season.contract && <section className="career-card" aria-label="Season driver announcement">
          <div className="mb-2 flex gap-2">
            <img className="size-10 rounded bg-slate-800" alt="Driver" src={import.meta.env.BASE_URL + 'portraits/driver.svg'} />
            <img className="size-10 rounded bg-slate-800" alt="Teammate" src={import.meta.env.BASE_URL + 'portraits/teammate.svg'} />
          </div>
          <h2 className="font-bold">{season.contract.teamName} driver line-up</h2>
          <p>Race drivers: {grid.find(({ driver }) => driver.isPlayer)?.driver.name} and {season.contract.teammate}</p>
          {weekend.announceUpgrade && weekend.upgrade && weekend.upgrade !== 'standard' &&
            <p className="text-xs text-amber-200">Team news: {weekend.upgrade === 'low_drag' ? 'Low-drag package fitted' : 'Loose-surface package fitted'}.</p>}
          <p className="flex items-center gap-2"><img className="size-8 rounded bg-slate-800" alt="" src={import.meta.env.BASE_URL + 'portraits/reserve.svg'} />Reserve: {season.contract.reserve}</p>
          <label className="mt-2 flex flex-wrap items-center gap-2 text-xs">Number-one driver
            <select className={selectClass} value={weekend.numberOneDriverRacerId ?? season.numberOneDriverRacerId ?? 'player'}
              onChange={(event) => onNumberOne(event.target.value, false)}>
              {grid.filter(({ driver }) => driver.teamId === 'player_team').map(({ driver }) =>
                <option key={driver.racerId} value={driver.racerId}>{driver.isPlayer ? driver.name + ' (you)' : driver.name}</option>)}
            </select>
          </label>
          <button type="button" className="career-button mt-1" onClick={() =>
            onNumberOne(weekend.numberOneDriverRacerId ?? season.numberOneDriverRacerId ?? 'player', true)}>
            Set as season team order
          </button>
        </section>}
        <section className="career-card" aria-label="Championship withdrawal">
          <button type="button" className="career-button" aria-expanded={confirmLeave} onClick={() => setConfirmLeave((open) => !open)}>Leave championship</button>
          {confirmLeave && <div className="mt-2"><p>Existing results stay on record: {impact.driverPoints} driver points{impact.constructorPoints !== null && ', ' + impact.constructorPoints + ' team points'}. No further personal points for the {impact.roundsMissed} remaining rounds. {season.contract ? 'The reserve becomes the team’s replacement; you lose ' + impact.reputationLoss + ' reputation.' : 'Custom entries carry no reputation penalty.'}</p>
            <button type="button" className="career-button mt-2 !border-rose-500" onClick={onLeave}>Confirm withdrawal</button>
          </div>}
        </section>
        {season.lastDebrief && <TeamDebriefPanel debrief={season.lastDebrief} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-3">
            <section className="career-card" aria-label="Pre-race team talk">
              <h2 className="font-display font-bold">Pre-race team talk</h2>
              <div className="mt-2 flex flex-wrap gap-2">{(Object.keys(TEAM_GOALS) as TeamGoal[])
                .filter((id) => id !== 'team' || season.format === 'world').map((id) =>
                <button key={id} type="button" aria-pressed={goal === id} onClick={() => onChange({ ...weekend, goal: id })}
                  className="career-button">{TEAM_GOALS[id].label}</button>)}</div>
              <p className="mt-2 text-xs text-sky-200">Engineer: {TEAM_GOALS[goal].briefing}</p>
            </section>
            <details className="career-card" open>
              <summary className="cursor-pointer font-bold text-sky-200">Weekend livery showcase</summary>
              <label className="mt-2 flex flex-wrap items-center gap-2">Weekend team livery
                <select aria-label="Choose this weekend's team livery" className={selectClass} value={playerLivery ?? ''} onChange={(event) => onChange({ ...weekend, liveryId: event.target.value })}>
                  {[...new Set([playerLivery, ...ownedLiveryIds].filter((id): id is string => Boolean(id)))].map((id) =>
                    <option key={id} value={id}>{getLiveryById(id).name}</option>)}
                </select>
              </label>
              <p className="mt-1 text-xs text-slate-400">Choose any owned paint for both team cars this weekend. This does not change your garage livery.</p>
              <ul className="mt-2 grid grid-cols-2 gap-1.5">{teamLiveries.map((driver) => {
                const livery = getLiveryById(driver.liveryId);
                return <li key={driver.teamId ?? driver.liveryId} className="rounded bg-slate-950/70 p-2">
                  <span className="flex items-center gap-1.5 font-bold"><TeamMark id={driver.teamId ?? driver.liveryId} liveryId={driver.liveryId} />{teamName(driver.teamId, driver.liveryId)}</span>
                  <span className="mt-1 flex h-2 overflow-hidden rounded" aria-hidden="true">{[livery.primary, livery.secondary, livery.accent].map((color, index) =>
                    <i key={index} className="flex-1" style={{ backgroundColor: color }} />)}</span>
                  <span className="mt-1 block text-slate-300">{livery.name}</span>
                </li>;
              })}</ul>
            </details>
            <section aria-label="Media day" className="rounded-lg border border-slate-700 bg-[#121b2a] p-3">
              <a href={'https://www.' + sponsor.storeUrl} target="_blank" rel="noopener noreferrer" className="mb-2 block rounded border-l-2 bg-slate-950 px-2 py-1 text-xs font-bold" style={{ borderColor: sponsor.accentColor, color: sponsor.accentColor }}>Weekend sponsor · {sponsor.title}</a>
              <h2 className="flex items-center gap-2 font-display font-bold"><Headphones size={16} className="text-amber-300" /> Media day</h2>
              <p className="mt-1 text-xs text-slate-300">What’s the focus for this weekend?</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(Object.keys(MEDIA) as MediaFocus[]).map((focus) => <button key={focus} type="button" disabled={Boolean(weekend.mediaFocus)} aria-pressed={weekend.mediaFocus === focus}
                  onClick={() => onChange({ ...weekend, mediaFocus: focus })} className={weekend.mediaFocus === focus
                    ? 'rounded bg-amber-300 px-2 py-1.5 text-xs font-bold text-slate-950'
                    : 'rounded border border-slate-600 px-2 py-1.5 text-xs'}>
                    {MEDIA[focus].label}
                  </button>)}
              </div>
              {weekend.mediaFocus && <p role="status" className="mt-2 text-xs text-sky-100">Engineer: {MEDIA[weekend.mediaFocus].response}</p>}
            </section>

            <section aria-label={rallyWeekend ? 'Rally reconnaissance and start order' : 'Team sessions'} className="rounded-lg border border-slate-700 bg-[#121b2a] p-3">
              <div className="flex items-center justify-between gap-2">
                <div><h2 className="font-display font-bold">{rallyWeekend ? 'Recce · learn the route' : 'Practice · check the set-up'}</h2><p className="text-xs text-slate-300">{rallyWeekend ? 'Best recce run: ' + formatRaceTime(weekend.practiceBestMs) : 'Best lap: ' + formatRaceTime(weekend.practiceBestMs)}</p></div>
                {nextSession === 'practice'
                  ? <button type="button" className={actionClass} onClick={() => onDrive('practice')}>{rallyWeekend ? 'Drive shakedown' : 'Drive FP' + (practiceRuns + 1)}</button>
                  : <span className="text-xs text-emerald-200">{practiceRuns ? 'Practice closed' : 'Practice skipped'}</span>}
              </div>
              {Boolean(weekend.practiceRuns?.length) && <ol className="mt-2 space-y-1 text-xs text-slate-300">
                {weekend.practiceRuns?.map(({ bestMs, telemetry }, index) => <li key={index}>
                  <strong>{rallyWeekend ? 'Shakedown' : practiceTargets[index]}</strong> · {formatRaceTime(bestMs)}
                  {telemetry && <span> · {telemetry.peakSpeedKmh.toFixed(0)} km/h · {telemetry.peakTyreTempC.toFixed(0)}°C peak · {(telemetry.tyreWearUsed * 100).toFixed(1)}% tyre wear · {Math.round(telemetry.peakRpmRatio * 100)}% rev range</span>}
                </li>)}
              </ol>}
              {season.contract && !rallyWeekend && <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-700 pt-2">
                <div><h3 className="font-bold">Practice · reserve driver</h3><p>{season.contract.reserve} · Best lap: {formatRaceTime(weekend.reserveBestMs ?? null)}</p></div>
                <button type="button" className={actionClass} onClick={() => onDrive('reserve_practice')}>Watch reserve practice</button>
              </div>}
              {!rallyWeekend && <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-700 pt-3">
                <div><h2 className="font-display font-bold">Qualifying</h2>
                  <p className="text-xs text-slate-300">6 minutes · your fastest clean lap sets your starting place</p>
                  <p className="font-mono-num text-xs text-sky-200">Best lap: {formatRaceTime(weekend.qualifyingBestMs)}</p>
                </div>
                {!qualifyingComplete && <button type="button" className={actionClass} onClick={() => onDrive('qualifying')}>
                  {practiceRuns < 3 ? 'Skip to qualifying' : 'Drive qualifying'}
                </button>}
              </div>}
              {rallyWeekend && <div className="mt-3 border-t border-slate-700 pt-3">
                {weekend.rallyCarCondition && <section className="mb-3 rounded border border-slate-700 bg-slate-950/80 p-2 text-xs">
                  <h3 className="font-bold">Service park</h3>
                  <p>{weekend.rallyServiced ? 'Service signed off. Fresh tyres fitted and the car repaired.'
                    : 'Tyres at ' + Math.round((1 - weekend.rallyCarCondition.tyreWear) * 100) + '%. The car keeps its wear and damage if you skip service.'}</p>
                  {!weekend.rallyServiced && <button type="button" className="career-button mt-1"
                    onClick={() => onChange({ ...weekend, rallyServiced: true })}>
                    Service and fit {COMPOUND_SPECS[weekend.startingCompound].name}
                  </button>}
                </section>}
                <h2 className="font-display font-bold">SS{rallyStageIndex + 1} road order · 2-second starts</h2>
                <p className="text-xs text-slate-300">The provisional rally leader starts first. Stage times carry forward, and your clock begins at release.</p>
                <ol className="mt-2 grid gap-1 sm:grid-cols-2" aria-label="Rally stage start order">
                  {grid.map(({ driver }, index) => <li key={driver.racerId} className={'flex items-center gap-2 rounded bg-slate-950/70 p-1.5 text-xs ' + (driver.isPlayer ? 'text-amber-200' : 'text-slate-200')}>
                    <b className="font-mono-num">{String(index + 1).padStart(2, '0')}</b><TeamMark id={driver.liveryId} liveryId={driver.liveryId} />{driver.name}{driver.isPlayer ? ' · You' : ''}
                  </li>)}
                </ol>
                {(weekend.rallyStageTimesByRacer?.player?.length ?? 0) > 0 && <div className="mt-2 flex flex-wrap gap-2" aria-label="Your stage times">
                  {weekend.rallyStageTimesByRacer?.player.map((stage, index) => <span key={index} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs">
                    SS{index + 1} · {stage.finished && stage.rawTimeMs !== null ? formatRaceTime(stage.rawTimeMs + stage.penaltySeconds * 1000) : 'DNF'}
                  </span>)}
                </div>}
                <ol className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-400" aria-label="Rally routebook">
                  {weekend.rallyStageTrackIds?.map((stageTrackId, index) => <li key={stageTrackId} aria-current={index === rallyStageIndex ? 'step' : undefined} className={index === rallyStageIndex ? 'text-amber-200' : ''}>
                    SS{index + 1} · {getTrackById(stageTrackId).name}
                  </li>)}
                </ol>
                <p className="mt-2 text-xs text-slate-300">One optional 8-second service stop. The stage clock keeps running.</p>
                {weekend.powerStage && <p className="mt-2 rounded border border-amber-400/40 bg-amber-400/10 p-2 text-xs text-amber-100">Power Stage finale · bonus points for the five fastest crews.</p>}
              </div>}
              {!rallyWeekend && <details className="mt-2 rounded bg-slate-950/70 px-2 py-1.5 text-xs">
                <summary className="cursor-pointer font-bold text-sky-200">{weekend.practiceTimesByDriver ? 'Practice timing' : 'Practice pace estimate'}</summary>
                <ol className="mt-1 max-h-32 overflow-y-auto" aria-label="Practice timing order">
                  {practiceOrder.map(({ driver, bestMs }, index) => <li key={driver.racerId} className="flex items-center justify-between gap-2 py-1">
                    <span className="flex min-w-0 items-center gap-1.5"><TeamMark id={driver.teamId ?? driver.liveryId} liveryId={driver.liveryId} />P{index + 1} · {driver.name}</span><time className="font-mono-num">{formatRaceTime(bestMs)}</time>
                  </li>)}
                </ol>
              </details>}
              <details className="mt-2 rounded bg-slate-950/70 px-2 py-1.5 text-xs">
                <summary className="cursor-pointer font-bold text-sky-200">Qualifying results · fastest clean lap sets the grid</summary>
                <ol className="mt-1 max-h-32 overflow-y-auto" aria-label="Team qualifying order">
                  {grid.map(({ driver, bestMs }, index) => <li key={driver.racerId} className={'flex items-center justify-between gap-2 py-1 ' + (driver.isPlayer ? 'text-amber-300' : 'text-slate-300')}>
                    <span className="flex items-center gap-1.5"><TeamMark id={driver.teamId ?? driver.liveryId} liveryId={driver.liveryId} /> P{index + 1} · {driver.name}{driver.isPlayer ? ' · You' : driver.teamId === 'player_team' ? ' · Teammate' : ''}</span><time className="font-mono-num">{formatRaceTime(bestMs)}</time>
                  </li>)}
                </ol>
              </details>
            </section>
          </div>

          <section className="space-y-3">
            {season.contract && <details className="career-card">
              <summary className="font-bold">Weekend upgrade</summary>
              <label className="my-2 flex items-center gap-2 text-xs">Fit package
                <select className={selectClass} disabled={setupLocked || weekend.announceUpgrade} value={weekend.upgrade ?? 'standard'} onChange={(event) =>
                  onChange({ ...weekend, upgrade: event.target.value as TeamWeekend['upgrade'] })}>
                  <option value="standard">Standard</option>
                  <option value="low_drag">Low drag / faster straights</option>
                  <option value="rough_surface">Loose grip / lower top speed</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={setupLocked || weekend.announceUpgrade} checked={Boolean(weekend.announceUpgrade)}
                onChange={event => onChange({ ...weekend, announceUpgrade: event.target.checked })} /> Announce in the paddock</label>
            </details>}
            {setupLocked ? <p className="mt-2 text-xs text-amber-200">Parc fermé · chassis and upgrades are locked.</p>
              : <ChassisSetupSelector value={weekend.chassisSetup ?? 'balanced'} onChange={(chassisSetup) => onChange({ ...weekend, chassisSetup })} />}
            <div className="rounded-lg border border-slate-700 bg-[#121b2a] p-3" data-weekend-kind={rallyWeekend ? 'rally' : 'grand-prix'}>
              <h2 className="flex items-center gap-2 font-display font-bold"><Wrench size={16} className="text-amber-300" /> {rallyWeekend ? 'Service park ' + '·' + ' prepare the car' : 'Race strategy'}</h2>
              <p className="mt-1 text-xs text-slate-300">{recommended.lapKm.toFixed(2)} km per lap · {Math.round(recommended.looseShare * 100)}% loose surface · {weather === 'auto' ? 'Changeable forecast' : weather}</p>
              <p className="mt-1 text-xs text-slate-300">Tyre guide: hybrid for mixed or paved laps · gravel for loose ground · wet for a rain-soaked track.</p>
              <p hidden={!rallyWeekend} className="mt-1 text-xs text-slate-300">Set up here between stages, or use the timed bay on the route.</p>
              <label hidden={rallyWeekend} className="mt-2 flex flex-wrap items-center gap-2 text-xs">Pit crew plan
                <select className={selectClass} value={weekend.pitCrewPlan ?? 'balanced'}
                  onChange={(event) => onChange({ ...weekend, pitCrewPlan: event.target.value as TeamWeekend['pitCrewPlan'] })}>
                  <option value="fast">Quick tyre change · shortest stop</option>
                  <option value="balanced">Balanced service · standard stop</option>
                  <option value="careful">Careful service · slower repairs</option>
                </select>
              </label>
              <label hidden={rallyWeekend} className="mt-2 flex flex-wrap items-center gap-2 text-xs">Weekend tactics
                <select className={selectClass} value={weekend.profile ?? ''} onChange={(event) => {
                  const profile = (event.target.value || undefined) as StrategyProfile | undefined;
                  const { startingCompound, pace, stops } = recommendedStrategy(track.id, laps, weather, profile ?? season.teamStrategy, layout);
                  onChange({ ...weekend, profile, startingCompound, pace, stops });
                }}>
                  <option value="">Season default · {TEAM_STRATEGIES[season.teamStrategy ?? 'adaptive'].label}</option>
                  {(Object.keys(TEAM_STRATEGIES) as StrategyProfile[]).map((id) => <option key={id} value={id}>{TEAM_STRATEGIES[id].label}</option>)}
                </select>
              </label>
              {!rallyWeekend && <p className="mt-1 text-xs text-slate-300">{TEAM_STRATEGIES[profile].briefing}</p>}
              {rallyWeekend
                ? <button type="button" className="mt-2 text-xs font-bold text-sky-200" onClick={() => onChange({ ...weekend, startingCompound: recommended.startingCompound })}>Use stage tyre recommendation · {COMPOUND_SPECS[recommended.startingCompound].name}</button>
                : <button type="button" className="mt-2 text-xs font-bold text-sky-200" onClick={() => onChange({ ...weekend, startingCompound: recommended.startingCompound, pace: recommended.pace, stops: recommended.stops })}>Use engineer’s plan</button>}
              <div className="my-2 grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs text-slate-300">Starting tyre · {COMPOUND_SPECS[weekend.startingCompound].short}
                  <select className={selectClass} value={weekend.startingCompound} onChange={(event) => onChange({ ...weekend, startingCompound: event.target.value as TyreCompound })}>
                    {COMPOUNDS.map((compound) => <option key={compound} value={compound}>{COMPOUND_SPECS[compound].name}</option>)}
                  </select>
                </label>
                <label hidden={rallyWeekend} className="flex flex-col gap-1 text-xs text-slate-300">First-stint pace
                  <select className={selectClass} value={weekend.pace} onChange={(event) => onChange({ ...weekend, pace: event.target.value as PaceMode })}>
                  <option value="eco">Save energy and tyres</option><option value="balanced">Balanced</option><option value="overtake">Use boost to attack</option>
                  </select>
                </label>
              </div>
              {weekend.stops.map((stop, index) => (
                <div key={index} className="mt-1 grid grid-cols-[5.5rem_1fr_auto] items-center gap-2">
                  <label className="flex items-center gap-1 text-xs text-slate-300">Lap
                    <input type="number" min={2} max={laps - 1} value={stop.lap} className={selectClass + ' w-14'}
                      onChange={(event) => onChange({ ...weekend, stops: weekend.stops.map((value, current) => current === index ? { ...value, lap: Number(event.target.value) } : value) })} />
                  </label>
                  <select aria-label={'Tyre at stop ' + (index + 1)} className={selectClass} value={stop.compound}
                    onChange={(event) => onChange({ ...weekend, stops: weekend.stops.map((value, current) => current === index ? { ...value, compound: event.target.value as TyreCompound } : value) })}>
                    {COMPOUNDS.map((compound) => <option key={compound} value={compound}>{COMPOUND_SPECS[compound].name}</option>)}
                  </select>
                  <button type="button" className="text-xs font-bold text-slate-300" onClick={() => onChange({ ...weekend, stops: weekend.stops.filter((_, current) => current !== index) })}>Remove</button>
                </div>
              ))}
              {weekend.stops.length < 3 && nextStopLap < laps && <button type="button" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-sky-200"
                onClick={() => onChange({ ...weekend, stops: [...weekend.stops, { lap: nextStopLap, compound: weekend.startingCompound }] })}>
                <Plus size={14} /> Add planned pit stop
              </button>}
              <p className="mt-2 text-xs text-slate-300">{stopsValid ? 'The engineer calls your windows. You decide when to box.' : 'Choose pit laps before the finish.'}</p>
              {season.format === 'world' && <p className="mt-1 text-xs text-slate-300">Each works team has its own pit bay and crew. Your teammate aims to pit one lap later, unless tyre wear or rain changes the plan.</p>}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
