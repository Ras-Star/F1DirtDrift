import { useMemo } from 'react';
import { ArrowLeft, Flag, Headphones, Plus, Wrench } from 'lucide-react';
import { COMPOUND_SPECS, getCarById } from '../data/cars';
import { getTrackById } from '../data/tracks';
import { getWeekendSponsor } from '../data/sponsors';
import { getVenueRules } from '../data/venueRules';
import { formatRaceTime } from '../sim/raceTiming';
import { formatSeasonDate, recommendedStrategy, seasonCalendar } from '../sim/weekend';
import type { ChampionshipState, MediaFocus, PaceMode, TeamSession, TeamWeekend, TyreCompound, WeatherMode } from '../types/game';
import { ChassisSetupSelector } from './ChassisSetupSelector';

const MEDIA: Record<MediaFocus, { label: string; response: string }> = {
  pace: { label: 'One lap at a time', response: 'Find a clean lap in qualifying, then we can build our race around track position.' },
  team: { label: 'A team result', response: 'Both cars count. We’ll try to keep the pit windows apart and collect points with both.' },
  conditions: { label: 'Read the conditions', response: 'Watch the surface and temperature after the start. We won’t make the tyre call too early.' },
};
const COMPOUNDS = Object.keys(COMPOUND_SPECS) as TyreCompound[];

export function TeamWeekendView({ season, weekend, laps, weather, grid, onChange, onDrive, onRace, onBack }: {
  season: ChampionshipState;
  weekend: TeamWeekend;
  laps: number;
  weather: WeatherMode;
  grid: Array<{ driver: { name: string; racerId: string; isPlayer: boolean }; bestMs: number | null }>;
  onChange: (next: TeamWeekend) => void;
  onDrive: (session: TeamSession) => void;
  onRace: () => void;
  onBack: () => void;
}) {
  const track = getTrackById(season.trackIds[season.roundIndex]);
  const year = season.seasonYear ?? 2026;
  const eventDate = seasonCalendar(year).find((event) => event.trackId === track.id);
  const sponsor = getWeekendSponsor(track.id, year);
  const recommended = useMemo(() => recommendedStrategy(track.id, laps, weather), [track.id, laps, weather]);
  const gridPosition = grid.findIndex(({ driver }) => driver.isPlayer) + 1;
  const stopsValid = weekend.stops.every((stop, index) => stop.lap >= 2 && stop.lap < laps &&
    (index === 0 || stop.lap > weekend.stops[index - 1].lap));
  const selectClass = 'rounded border border-slate-600 bg-slate-950 px-2 py-2 text-xs text-slate-100';
  const actionClass = 'rounded bg-sky-300 px-3 py-2 text-xs font-bold text-slate-950';
  const nextStopLap = Math.max(2, (weekend.stops.at(-1)?.lap ?? Math.floor(laps / 3) - 1) + Math.max(1, weekend.stops.length ? 4 : 1));

  return (
    <section aria-labelledby="weekend-title" className="absolute inset-0 z-20 overflow-y-auto bg-slate-950/92 px-3 pb-5 pt-3 text-white touch-pan-y safe-area-inset">
      <div className="mx-auto max-w-6xl space-y-3 px-3 py-3">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 pb-3">
          <div>
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-bold text-slate-300"><ArrowLeft size={14} /> Paddock</button>
            <div className="mt-1 text-xs font-bold uppercase tracking-widest text-sky-300">{year} season · Round {season.roundIndex + 1}/{season.trackIds.length}{eventDate && ' · ' + formatSeasonDate(eventDate.date)}</div>
            <h1 id="weekend-title" className="font-display text-2xl font-bold sm:text-3xl">{track.name}</h1>
            <p className="text-xs text-slate-300">{getCarById(season.carId).name} · {laps} laps · {getVenueRules(track.id).cue}</p>
          </div>
          <button type="button" disabled={!stopsValid} onClick={onRace}
            className="inline-flex items-center gap-2 rounded bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-45">
            <Flag size={16} /> {weekend.qualifyingBestMs === null ? 'Race from the back' : 'Start race · P' + gridPosition}
          </button>
        </header>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-3">
            <section aria-label="Media day" className="rounded-lg border border-slate-700 bg-[#121b2a] p-3">
              <a href={'https://www.' + sponsor.storeUrl} target="_blank" rel="noopener noreferrer" className="mb-2 block rounded border-l-2 bg-slate-950 px-2 py-1 text-xs font-bold" style={{ borderColor: sponsor.accentColor, color: sponsor.accentColor }}>Weekend sponsor · {sponsor.title}</a>
              <h2 className="flex items-center gap-2 font-display font-bold"><Headphones size={16} className="text-amber-300" /> Media day</h2>
              <p className="mt-1 text-xs text-slate-300">What’s the focus for this weekend?</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(Object.keys(MEDIA) as MediaFocus[]).map((focus) => <button key={focus} type="button" aria-pressed={weekend.mediaFocus === focus}
                  onClick={() => onChange({ ...weekend, mediaFocus: focus })} className={weekend.mediaFocus === focus
                    ? 'rounded bg-amber-300 px-2 py-1.5 text-xs font-bold text-slate-950'
                    : 'rounded border border-slate-600 px-2 py-1.5 text-xs'}>
                    {MEDIA[focus].label}
                  </button>)}
              </div>
              {weekend.mediaFocus && <p role="status" className="mt-2 text-xs text-sky-100">Engineer: {MEDIA[weekend.mediaFocus].response}</p>}
            </section>

            <section aria-label="Team sessions" className="rounded-lg border border-slate-700 bg-[#121b2a] p-3">
              <div className="flex items-center justify-between gap-2">
                <div><h2 className="font-display font-bold">Free practice</h2><p className="text-xs text-slate-300">Best lap: {formatRaceTime(weekend.practiceBestMs)}</p></div>
                <button type="button" className={actionClass} onClick={() => onDrive('practice')}>Drive practice</button>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-700 pt-3">
                <div><h2 className="font-display font-bold">Qualifying</h2>
                  <p className="text-xs text-slate-300">6 minutes · best clean lap sets your grid spot</p>
                  <p className="font-mono-num text-xs text-sky-200">Best lap: {formatRaceTime(weekend.qualifyingBestMs)}</p>
                </div>
                <button type="button" className={actionClass} onClick={() => onDrive('qualifying')}>Drive qualifying</button>
              </div>
              <details className="mt-2 rounded bg-slate-950/70 px-2 py-1.5 text-xs">
                <summary className="cursor-pointer font-bold text-sky-200">Grid · AI benchmark times</summary>
                <ol className="mt-1 max-h-32 overflow-y-auto" aria-label="Team qualifying order">
                  {grid.map(({ driver, bestMs }, index) => <li key={driver.racerId} className={'flex items-center justify-between gap-2 py-1 ' + (driver.isPlayer ? 'text-amber-300' : 'text-slate-300')}>
                    <span>P{index + 1} · {driver.name}</span><time className="font-mono-num">{formatRaceTime(bestMs)}</time>
                  </li>)}
                </ol>
              </details>
            </section>
          </div>

          <section className="space-y-3">
            <ChassisSetupSelector value={weekend.chassisSetup ?? 'balanced'} onChange={(chassisSetup) => onChange({ ...weekend, chassisSetup })} />
            <div className="rounded-lg border border-slate-700 bg-[#121b2a] p-3">
              <h2 className="flex items-center gap-2 font-display font-bold"><Wrench size={16} className="text-amber-300" /> Race strategy</h2>
              <p className="mt-1 text-xs text-slate-300">{recommended.lapKm.toFixed(2)} km per lap · {Math.round(recommended.looseShare * 100)}% loose surface · {weather === 'auto' ? 'Changeable forecast' : weather}</p>
              <button type="button" className="mt-2 text-xs font-bold text-sky-200" onClick={() => onChange({ ...weekend, startingCompound: recommended.startingCompound, pace: recommended.pace, stops: recommended.stops })}>Apply engineer’s plan</button>
              <div className="my-2 grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs text-slate-300">Starting tyre
                  <select className={selectClass} value={weekend.startingCompound} onChange={(event) => onChange({ ...weekend, startingCompound: event.target.value as TyreCompound })}>
                    {COMPOUNDS.map((compound) => <option key={compound} value={compound}>{COMPOUND_SPECS[compound].name}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-300">Opening pace
                  <select className={selectClass} value={weekend.pace} onChange={(event) => onChange({ ...weekend, pace: event.target.value as PaceMode })}>
                    <option value="eco">Conserve tyres</option><option value="balanced">Balanced</option><option value="overtake">Attack</option>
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
                <Plus size={14} /> Add pit window
              </button>}
              <p className="mt-2 text-xs text-slate-300">{stopsValid ? 'The engineer calls your windows. You decide when to box.' : 'Enter increasing lap numbers before the final lap.'}</p>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
