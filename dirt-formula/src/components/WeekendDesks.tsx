import { driverIdentity } from '../data/driverIdentity';
import { Fragment, useId, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { COMPOUND_SPECS, getCarById, getLiveryById } from '../data/cars';
import { getTrackById } from '../data/tracks';
import { getConstructorStandings } from '../sim/championship';
import { departureImpact } from '../sim/careerContracts';
import { formatRaceTime } from '../sim/raceTiming';
import { TEAM_GOALS } from '../sim/teamProgress';
import { formatSeasonDate, savedSeasonCalendar, TEAM_STRATEGIES } from '../sim/weekend';
import type { recommendedStrategy } from '../sim/weekend';
import type { ChampionshipStanding, ChampionshipState, PaceMode, StrategyProfile, TeamGoal, TeamWeekend, TyreCompound } from '../types/game';
import { ChassisSetupSelector } from './ChassisSetupSelector';
import { TeamMark, teamName } from './TeamMark';

const COMPOUNDS = Object.keys(COMPOUND_SPECS) as TyreCompound[];

export type TimingOrder = Array<{ driver: ChampionshipStanding; bestMs: number | null }>;

interface WeekendData {
  season: ChampionshipState;
  weekend: TeamWeekend;
  onChange: (next: TeamWeekend) => void;
}

export function WeekendTiming({ rows, title, rally = false }: { rows: TimingOrder; title: string; rally?: boolean }) {
  const [selected, setSelected] = useState<string>();
  const gridId = useId();
  const toggleDriver = (id: string) => setSelected(current => current === id ? undefined : id);
  return (
    <table className="weekend-timing" aria-label={title}>
      <thead><tr><th scope="col">Pos</th><th scope="col">Driver</th><th scope="col">{rally ? 'Start offset' : 'Best lap'}</th></tr></thead>
      <tbody>{rows.map(({ driver, bestMs }, index) => {
        const expanded = selected === driver.racerId;
        const detailId = gridId + '-' + driver.racerId;
        const teammate = !driver.isPlayer && driver.teamId === 'player_team';
        return <Fragment key={driver.racerId}>
        <tr className="weekend-grid-entry" data-player={driver.isPlayer} data-teammate={teammate} data-selected={expanded}
          onClick={() => toggleDriver(driver.racerId)}>
          <td>{String(index + 1).padStart(2, '0')}</td>
          <th scope="row">
            <button type="button" aria-expanded={expanded} aria-controls={expanded ? detailId : undefined}
              aria-label={'Grid details: ' + driver.name} onClick={event => {
                event.stopPropagation();
                toggleDriver(driver.racerId);
              }}>
              <TeamMark id={driver.teamId ?? driver.liveryId} liveryId={driver.liveryId} />
              {driver.name}{driver.isPlayer ? ' · You' : teammate ? ' · Teammate' : ''}
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          </th>
          <td>{rally ? '+' + index * 2 + ' s' : formatRaceTime(bestMs)}</td>
        </tr>
        {expanded && <tr id={detailId} className="weekend-grid-detail"><td colSpan={3}>
          <DriverPortrait name={driver.name} liveryId={driver.liveryId} />
          <strong>{teamName(driver.teamId, driver.liveryId)}</strong>
          <span>{getCarById(driver.carId).name} · {getLiveryById(driver.liveryId).name}</span>
          <span>{rally ? 'Road order ' + (index + 1) : bestMs === null ? 'No timed lap' : 'Best lap ' + formatRaceTime(bestMs)}</span>
        </td></tr>}
        </Fragment>;
      })}</tbody>
    </table>
  );
}

export function WeekendGarage({ season, weekend, onChange, media, setupLocked }: WeekendData & { media: boolean; setupLocked: boolean }) {
  const fitted = weekend.upgrade ?? 'standard';
  return <div className="weekend-panels">
    <section className="weekend-panel">
      {setupLocked ? <><h3>Chassis setup</h3><p>Setup is locked. The car goes to the start in the same trim.</p></> :
        <ChassisSetupSelector value={weekend.chassisSetup ?? 'balanced'} onChange={chassisSetup => onChange({ ...weekend, chassisSetup })} />}
    </section>
    {season.contract && <section className="weekend-panel">
      <h3>Car package</h3>
      <label className="weekend-field">Fitted package
        <select disabled={setupLocked || (!media && weekend.announceUpgrade)} value={fitted} onChange={event =>
          onChange({ ...weekend, upgrade: event.target.value as TeamWeekend['upgrade'],
            announceUpgrade: event.target.value !== 'standard' && weekend.announceUpgrade })}>
          <option value="standard">Standard</option>
          <option value="low_drag">Low drag / faster straights</option>
          <option value="rough_surface">Loose grip / lower top speed</option>
        </select>
      </label>
      <p>The low-drag package favours fast straights. The loose-surface package gives up top speed for grip.</p>
      {media && <label className="weekend-check"><input type="checkbox" checked={!!weekend.announceUpgrade} disabled={fitted === 'standard'}
        onChange={event => onChange({ ...weekend, announceUpgrade: event.target.checked })} /> Announce the upgrade to the press</label>}
      {!media && weekend.announceUpgrade && <p className="weekend-confirmed">Announced package locked for this weekend.</p>}
    </section>}
  </div>;
}

export function WeekendTeam({ season, weekend, onChange, grid, ownedLiveryIds, media, onNumberOne }: WeekendData & {
  grid: TimingOrder;
  ownedLiveryIds: string[];
  media: boolean;
  onNumberOne: (racerId: string, forSeason: boolean) => void;
}) {
  const player = grid.find(row => row.driver.isPlayer)?.driver;
  const teams = [...new Map(grid.map(({ driver }) => [driver.teamId ?? driver.liveryId, driver])).values()];
  const preferred = weekend.numberOneDriverRacerId ?? season.numberOneDriverRacerId ?? 'player';
  return <div className="weekend-panels">
    {season.contract && <section className="weekend-panel">
      <h3>{season.contract.teamName}</h3>
      <ul className="weekend-crew">
        {[
          { name: player?.name ?? 'Player', role: 'Race driver', image: 'driver', you: true },
          { name: season.contract.teammate, role: 'Teammate', image: 'teammate' },
          { name: season.contract.reserve, role: 'Reserve driver', image: 'reserve' },
        ].map(person => <li key={person.image}>
          <img alt="" src={import.meta.env.BASE_URL + 'portraits/' + person.image + '.svg'} />
          <div><strong>{person.name}{person.you ? ' · You' : ''}</strong><small>{person.role}</small></div>
        </li>)}
      </ul>
      <label className="weekend-field">Number-one driver
        <select value={preferred} disabled={!media} onChange={event => onNumberOne(event.target.value, false)}>
          {grid.filter(({ driver }) => driver.teamId === 'player_team').map(({ driver }) =>
            <option key={driver.racerId} value={driver.racerId}>{driver.name}{driver.isPlayer ? ' (you)' : ''}</option>)}
        </select>
      </label>
      {media && <button type="button" className="weekend-secondary" onClick={() => onNumberOne(preferred, true)}>Use for the season</button>}
    </section>}
    <section className="weekend-panel">
      <h3>Liveries</h3>
      <label className="weekend-field">Weekend team livery
        <select value={player?.liveryId ?? ''} disabled={!media}
          onChange={event => onChange({ ...weekend, liveryId: event.target.value })}>
          {[...new Set([player?.liveryId, ...ownedLiveryIds].filter((id): id is string => !!id))]
            .map(id => <option key={id} value={id}>{getLiveryById(id).name}</option>)}
        </select>
      </label>
      <ul className="weekend-liveries">
        {teams.map(driver => {
          const paint = getLiveryById(driver.liveryId);
          return <li key={driver.teamId ?? driver.liveryId}>
            <strong><TeamMark id={driver.teamId ?? driver.liveryId} liveryId={driver.liveryId} />
              {driver.teamId === 'player_team' && season.contract ? season.contract.teamName : teamName(driver.teamId, driver.liveryId)}</strong>
            <span className="weekend-colors" aria-hidden="true">{[paint.primary, paint.secondary, paint.accent].map((color, index) =>
              <i key={index} style={{ backgroundColor: color }} />)}</span>
            <small>{paint.name}</small>
          </li>;
        })}
      </ul>
    </section>
  </div>;
}

export function WeekendStrategy({ season, weekend, onChange, laps, recommended, stopsValid, raceDay, onProfile }: WeekendData & {
  laps: number;
  recommended: ReturnType<typeof recommendedStrategy>;
  stopsValid: boolean;
  raceDay: boolean;
  onProfile: (profile?: StrategyProfile) => void;
}) {
  const rally = season.format === 'club';
  const profile = weekend.profile ?? season.teamStrategy ?? 'adaptive';
  const goal = weekend.goal ?? 'clean';
  const nextStop = Math.max(2, weekend.stops.length ? weekend.stops[weekend.stops.length - 1].lap + 1 : Math.floor(laps / 3));
  const suggested = () => onChange(rally ? { ...weekend, startingCompound: recommended.startingCompound } : {
    ...weekend, startingCompound: recommended.startingCompound, pace: recommended.pace, stops: recommended.stops,
  });
  return <div className="weekend-panels">
    <section className="weekend-panel">
      <h3>{rally ? 'Special stage tyres' : 'Opening stint'}</h3>
      <p>{Math.round(recommended.looseShare * 100)}% loose surface. {rally ? 'Fit tyres before the start.' : 'Choose how hard to push the first set.'}</p>
      <label className="weekend-field">Starting tyre
        <select value={weekend.startingCompound} disabled={rally && weekend.rallyServiced} onChange={event =>
          onChange({ ...weekend, startingCompound: event.target.value as TyreCompound })}>
          {COMPOUNDS.map(compound => <option key={compound} value={compound}>{COMPOUND_SPECS[compound].name}</option>)}
        </select>
      </label>
      {!rally && <label className="weekend-field">First-stint pace
        <select value={weekend.pace} onChange={event => onChange({ ...weekend, pace: event.target.value as PaceMode })}>
          <option value="eco">Save energy and tyres</option><option value="balanced">Balanced</option><option value="overtake">Use boost to attack</option>
        </select>
      </label>}
      {!rally && <><label className="weekend-field">Weekend tactics
        <select value={weekend.profile ?? ''} onChange={event => onProfile((event.target.value || undefined) as StrategyProfile | undefined)}>
          <option value="">Season default · {TEAM_STRATEGIES[season.teamStrategy ?? 'adaptive'].label}</option>
          {(Object.keys(TEAM_STRATEGIES) as StrategyProfile[]).map(id => <option key={id} value={id}>{TEAM_STRATEGIES[id].label}</option>)}
        </select>
      </label><p>{TEAM_STRATEGIES[profile].briefing}</p></>}
      <button type="button" className="weekend-secondary" onClick={suggested} disabled={rally && weekend.rallyServiced}>
        {rally ? 'Fit recommended tyre · ' + COMPOUND_SPECS[recommended.startingCompound].short : 'Use engineer’s plan'}
      </button>
    </section>
    {!rally && <section className="weekend-panel">
      <h3>Pit stops</h3>
      <label className="weekend-field">Pit crew plan
        <select value={weekend.pitCrewPlan ?? 'balanced'} onChange={event => onChange({ ...weekend, pitCrewPlan: event.target.value as TeamWeekend['pitCrewPlan'] })}>
          <option value="fast">Quick tyre change</option><option value="balanced">Balanced service</option><option value="careful">Slower, careful repairs</option>
        </select>
      </label>
      {!weekend.stops.length && <p>No stops planned. You can still box during the race.</p>}
      {weekend.stops.map((stop, index) => <div key={index} className="weekend-stop">
        <label className="weekend-field">Lap
          <input aria-label={'Lap for stop ' + (index + 1)} type="number" min={2} max={laps - 1} value={stop.lap} onChange={event =>
            onChange({ ...weekend, stops: weekend.stops.map((entry, i) => i === index ? { ...entry, lap: Number(event.target.value) } : entry) })} />
        </label>
        <label className="weekend-field">Next tyre
          <select aria-label={'Tyre for stop ' + (index + 1)} value={stop.compound} onChange={event =>
            onChange({ ...weekend, stops: weekend.stops.map((entry, i) => i === index ? { ...entry, compound: event.target.value as TyreCompound } : entry) })}>
            {COMPOUNDS.map(compound => <option key={compound} value={compound}>{COMPOUND_SPECS[compound].name}</option>)}
          </select>
        </label>
        <button type="button" className="weekend-secondary" aria-label={'Remove stop ' + (index + 1)} onClick={() =>
          onChange({ ...weekend, stops: weekend.stops.filter((_, i) => i !== index) })}>Remove</button>
      </div>)}
      {weekend.stops.length < 3 && nextStop < laps && <button className="weekend-secondary" type="button"
        onClick={() => onChange({ ...weekend, stops: [...weekend.stops, { lap: nextStop, compound: weekend.startingCompound }] })}>
        <Plus size={15} /> Add stop
      </button>}
      {!stopsValid && <p role="alert" className="weekend-warning">Choose increasing lap numbers between lap 2 and lap {laps - 1}.</p>}
    </section>}
    {raceDay && <section className="weekend-panel">
      <h3>Pre-race team talk</h3>
      <div className="weekend-options">{(Object.keys(TEAM_GOALS) as TeamGoal[]).filter(id => id !== 'team' || season.format === 'world').map(id =>
        <button key={id} type="button" aria-pressed={goal === id} className="weekend-secondary" onClick={() => onChange({ ...weekend, goal: id })}>{TEAM_GOALS[id].label}</button>)}</div>
      <p aria-live="polite">{TEAM_GOALS[goal].briefing}</p>
    </section>}
  </div>;
}

export function WeekendSeason({ season, onLeave, onDebrief }: { season: ChampionshipState; onLeave: () => void; onDebrief: () => void }) {
  const calendar = savedSeasonCalendar(season);
  const impact = departureImpact(season);
  const drivers = [...season.standings].sort((a, b) => b.points - a.points || b.wins - a.wins);
  const constructors = getConstructorStandings(season.standings);
  return <div className="weekend-panels">
    <section className="weekend-panel">
      <h3>Race calendar</h3>
      <ol className="weekend-calendar">{calendar.map(({ trackId, date }, index) => <li key={trackId + index} aria-current={season.roundIndex === index ? 'step' : undefined}>
        <b>{String(index + 1).padStart(2, '0')}</b><span>{getTrackById(trackId).name}</span><time dateTime={date}>{formatSeasonDate(date)}</time>
      </li>)}</ol>
    </section>
    <section className="weekend-panel">
      <h3>Driver standings</h3>
      <ol className="weekend-points">{drivers.map(driver => <li key={driver.racerId}>
        <span><TeamMark id={driver.teamId ?? driver.liveryId} liveryId={driver.liveryId} />{driver.name}{driver.isPlayer ? ' · You' : ''}</span><b>{driver.points} pts</b>
      </li>)}</ol>
      <h3>{season.format === 'club' ? 'Rally teams' : 'Constructors'}</h3>
      <ol className="weekend-points">{constructors.map(team => <li key={team.id}>
        <span>{team.isPlayer && season.contract ? season.contract.teamName : team.name}</span><b>{team.points} pts</b>
      </li>)}</ol>
      {season.lastDebrief && <button className="weekend-secondary" type="button" onClick={onDebrief}>Previous round debrief</button>}
    </section>
    <details className="weekend-panel weekend-withdrawal">
      <summary>Leave championship</summary>
      <p>You keep {impact.driverPoints} driver points{impact.constructorPoints !== null && ' and ' + impact.constructorPoints + ' team points'}.
        {' '}You won’t score in the {impact.roundsMissed} remaining rounds.
        {' '}{season.contract ? 'The reserve takes over and you lose ' + impact.reputationLoss + ' reputation.' : 'There is no reputation penalty for custom entries.'}</p>
      <button type="button" className="weekend-secondary weekend-warning" onClick={onLeave}>Confirm withdrawal</button>
    </details>
  </div>;
}

function DriverPortrait({name, liveryId}: {name: string; liveryId: string}) {
  const face = driverIdentity(name);
  const paint = getLiveryById(liveryId);
  return <svg role="img" aria-label={name + ' portrait'} width="64" height="72" viewBox="0 0 72 80" className="mr-3 inline-block rounded-lg">
    <rect width="72" height="80" fill="#192739"/>
    <path d="M0 0H72L0 62Z" fill={face.helmet} opacity=".36"/>
    <path d="M3 80Q5 59 36 59T69 80" fill={paint.primary}/>
    <path d="M14 65L26 80M58 65L46 80" stroke={paint.accent} strokeWidth="5"/>
    <rect x="29" y="49" width="14" height="16" rx="5" fill={face.skin}/>
    <ellipse cx="36" cy="36" rx={face.width} ry="21" fill={face.skin}/>
    <path d={'M18 36Q12 6 36 10T54 36L49 23L28 '+(21+face.fringe)+'L22 24Z'} fill={face.hair}/>
    {[-1,1].map(side => <g transform={'translate('+(36+side*face.eyes)+' 35)'} key={side}>
      <path d="M-4 -4Q0 -6 4 -4" fill="none" stroke={face.hair} strokeWidth="2"/>
      <ellipse rx="3.5" ry="1.9" fill="white"/><circle r="1.8" fill="#121723"/>
    </g>)}
    <path d={'M30 45Q36 '+face.smile+' 42 45'} fill="none" stroke="#562e29" strokeWidth="1.6"/>
  </svg>;
}
