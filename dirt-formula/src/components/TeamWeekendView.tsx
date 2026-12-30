import { approachHeadline, rivalWeekendPlan } from '../sim/paddockWorld';
import { minimumStops, missedStopSeconds } from '../sim/stopRules';
import { getConstructorStandings } from '../sim/championship';
import { WeekendSocial, PostActions, WireCover } from './WeekendSocial';
import { DriverPhoto } from './DriverPhoto';
import { useEffect, useMemo, useRef, useState } from 'react';
import { parts, labels, quote, setPrice, type Part } from '../sim/weekendStock';
import { Wrench, Palette, CircleDot, ArrowLeft, ArrowRight, CarFront, Check, ChevronRight, Flag, Gauge, Radio, Timer } from 'lucide-react';
import { COMPOUND_SPECS, getCarById, getLiveryById } from '../data/cars';
import { getTrackById } from '../data/tracks';
import { getWeekendSponsor } from '../data/sponsors';
import { getVenueRules } from '../data/venueRules';
import { formatRaceTime } from '../sim/raceTiming';
import { createRaceMap } from '../sim/raceMap';
import { compileTrack } from '../sim/trackMath';
import { rallyFinishFraction, weekendLayout } from '../sim/rallyRoute';
import { formatSeasonDate, getWeekendDay, recommendedStrategy, savedSeasonCalendar, simulatedTeamSessionOrder, type WeekendDay } from '../sim/weekend';
import type { ChampionshipState, MediaFocus, StrategyProfile, TeamSession, TeamWeekend, WeatherMode } from '../types/game';
import { TrackBriefing } from './TrackBriefing';
import { TeamDebriefPanel } from './ChampionshipAwards';
import { RaceMap } from './RaceMap';
import { WeekendGarage, WeekendSeason, WeekendStrategy, WeekendTeam, WeekendTiming, type TimingOrder } from './WeekendDesks';
import './weekend.css';

const PRESS: Record<MediaFocus, { label: string; response: string }> = {
  pace: { label: 'Find one clean lap', response: 'The team will give you clear track to set a time.' },
  team: { label: 'Score together', response: 'We’ll stagger stops to give both cars a clear pit lane.' },
  conditions: { label: 'Watch the track', response: 'We’ll watch grip levels before making a tyre call.' },
};
const GRAND_PRIX_DAYS: WeekendDay[] = ['media', 'practice', 'qualifying', 'race'];
const RALLY_DAYS: WeekendDay[] = ['media', 'practice', 'race'];
const WEATHER: Record<WeatherMode, string> = {
  auto: 'Changeable', clear: 'Clear', rain: 'Rain', dust: 'Dust', snow: 'Snow',
};

type Desk = 'garage' | 'briefing' | 'strategy' | 'team' | 'season' | 'debrief';
type Page = WeekendDay | Desk;
const DESKS: Array<{ page: Desk; label: string }> = [
  { page: 'team', label: 'Team' }, { page: 'garage', label: 'Garage' }, { page: 'briefing', label: 'Track briefing' },
  { page: 'strategy', label: 'Strategy' }, { page: 'season', label: 'Season' },
];

interface WeekendProps {
  credits:number;
  workshop:(action:Part | 'buy' | number)=>void;
  season: ChampionshipState;
  weekend: TeamWeekend;
  laps: number;
  weather: WeatherMode;
  grid: TimingOrder;
  ownedLiveryIds: string[];
  onChange: (next: TeamWeekend) => void;
  onNumberOne: (racerId: string, forSeason: boolean) => void;
  onLeave: () => void;
  onMeeting: (driverChoice: StrategyProfile, agreed: StrategyProfile, wholeSeason: boolean) => void;
  onDrive: (session: TeamSession) => void;
  onRace: () => void;
  onBack: () => void;
}

function PracticeReport({ season, weekend, lapLength, weather, looseShare }: {
  season: ChampionshipState;
  weekend: TeamWeekend;
  lapLength: number;
  weather: WeatherMode;
  looseShare: number;
}) {
  const timed = weekend.practiceBestMs ?? weekend.reserveBestMs;
  const order = useMemo(() => simulatedTeamSessionOrder(season, lapLength, weather, 'practice', looseShare),
    [season, lapLength, weather, looseShare]);
  return <div className="weekend-panels">
    <section className="weekend-panel">
      <h3>Run log</h3>
      {weekend.practiceRuns?.length ? <ol className="weekend-runs">
        {weekend.practiceRuns.map(({ bestMs, telemetry, driver }, index) => <li key={index}>
          <header><strong>{driver === 'reserve' ? season.contract?.reserve ?? 'Reserve' : 'Your run'}</strong><time>{formatRaceTime(bestMs)}</time></header>
          {telemetry && <dl className="weekend-run-data">
            <div><dt>Top speed</dt><dd>{telemetry.peakSpeedKmh.toFixed(0)} km/h</dd></div>
            <div><dt>Peak tyre temp.</dt><dd>{telemetry.peakTyreTempC.toFixed(0)}°C</dd></div>
            <div><dt>Tyre wear</dt><dd>{(telemetry.tyreWearUsed * 100).toFixed(1)}%</dd></div>
            <div><dt>Peak RPM</dt><dd>{Math.round(telemetry.peakRpmRatio * 100)}%</dd></div>
          </dl>}
        </li>)}
      </ol> : <p>Best lap: {formatRaceTime(timed)}</p>}
    </section>
    {season.format !== 'club' && <section className="weekend-panel">
      <h3>{weekend.practiceTimesByDriver ? 'Practice timing' : 'Practice pace estimate'}</h3>
      <WeekendTiming rows={order} title="Practice timing order" />
    </section>}
  </div>;
}

function RallyItinerary({ weekend }: { weekend: TeamWeekend }) {
  const times = weekend.rallyStageTimesByRacer?.player ?? [];
  return <ol className="weekend-calendar" aria-label="Rally routebook">
    {weekend.rallyStageTrackIds?.map((id, index) => {
      const time = times[index];
      return <li key={id + index} aria-current={index === (weekend.rallyStageIndex ?? 0) ? 'step' : undefined}>
        <b>SS{index + 1}</b><span>{getTrackById(id).name}</span>
        {time && <time>{time.finished && time.rawTimeMs !== null ? formatRaceTime(time.rawTimeMs + time.penaltySeconds * 1000) : 'DNF'}</time>}
      </li>;
    })}
  </ol>;
}

export function TeamWeekendView({
  credits, workshop, season, weekend, laps, weather, grid, ownedLiveryIds, onChange, onNumberOne, onMeeting, onDrive, onLeave, onRace, onBack,
}: WeekendProps) {
  const rally = season.format === 'club';
  const roundTrack = season.trackIds[season.roundIndex];
  const stage = weekend.rallyStageIndex ?? 0;
  const trackId = rally ? weekend.rallyStageTrackIds?.[stage] ?? roundTrack : roundTrack;
  const layoutMode = rally ? 'rally' : season.format === 'world' ? 'world' : undefined;
  const track = useMemo(() => weekendLayout(getTrackById(trackId), layoutMode, stage), [trackId, layoutMode, stage]);
  const layout = useMemo(() => compileTrack(track), [track]);
  const map = useMemo(() => createRaceMap(layout, rally), [layout, rally]);
  const profile = weekend.profile ?? season.teamStrategy ?? 'adaptive';
  const recommended = useMemo(() => recommendedStrategy(trackId, laps, weather, profile, layout), [trackId, laps, weather, profile, layout]);
  const [inspectTrackId, setInspectTrackId] = useState<string>();
  const inspectedTrack = useMemo(() => inspectTrackId && inspectTrackId !== track.id
    ? weekendLayout(getTrackById(inspectTrackId), layoutMode, stage) : track, [inspectTrackId, track, layoutMode, stage]);
  const [review, setReview] = useState<Page>();
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const day = getWeekendDay(weekend, rally);
  const page = review ?? day;
  const isToday = day === page;
  const days = rally ? RALLY_DAYS : GRAND_PRIX_DAYS;
  const active = days.indexOf(day);
  const currentFormat = rally ? 'Club Rally' : season.format === 'world' ? 'World Grand Prix' : 'Custom Grand Prix';
  const titles: Record<WeekendDay, string> = {
    media: 'Media day', practice: rally ? 'Shakedown' : 'Practice', qualifying: 'Qualifying', race: rally ? 'Special stages' : 'Race day',
  };
  const label = { ...titles, garage: 'Garage', briefing: 'Track briefing', strategy: rally ? 'Tyres and service' : 'Race strategy',
    team: 'Team', season: 'Season', debrief: 'Previous round debrief' };
  const year = season.seasonYear ?? 2026;
  const date = savedSeasonCalendar(season)[season.roundIndex]?.date;
  const sponsor = getWeekendSponsor(roundTrack, year);
  const constructorOrder = getConstructorStandings(season.standings);
  const gridPosition = grid.findIndex(row => row.driver.isPlayer) + 1;
  const setupLocked = rally ? stage > 0 : day === 'race';
  const stopsValid = rally || weekend.stops.every((stop, index) => Number.isInteger(stop.lap) && stop.lap >= 2 &&
    stop.lap < laps && (index === 0 || stop.lap > weekend.stops[index - 1].lap));
  const qualified = weekend.qualifyingBestMs;
  const lastRun = weekend.practiceRuns?.at(-1);
  const reserveRan = lastRun?.driver === 'reserve' || (weekend.reserveBestMs != null && weekend.practiceBestMs == null);
  const phaseTitle = day === 'race' && rally ? 'SS' + (stage + 1) + (weekend.powerStage ? ' · Power Stage' : '') : titles[day];
  const action = {
    media: 'Publish and open ' + (rally ? 'shakedown' : 'practice'),
    practice: rally ? 'Drive shakedown' : 'Drive practice',
    qualifying: 'Start qualifying',
    race: rally ? 'Start SS' + (stage + 1) : 'Start Grand Prix',
  }[day];
  const open = (next?: Page) => setReview(next === day ? undefined : next);
  const changeProfile = (next?: StrategyProfile) => {
    const { startingCompound, pace, stops } = recommendedStrategy(trackId, laps, weather, next ?? season.teamStrategy, layout);
    onChange({ ...weekend, profile: next, startingCompound, pace, stops });
  };
  const startSession = () => {
    if (day === 'media') onChange({ ...weekend, mediaPublished: true });
    else if (day === 'race') onRace();
    else onDrive(day);
  };

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [page, day]);

  const pressRoom = <section className="weekend-panel weekend-session-panel">
    <div className="weekend-panel-heading"><Radio size={18} /><h3>Press conference</h3></div>
    <a href={'https://www.' + sponsor.storeUrl} target="_blank" rel="noopener noreferrer" className="weekend-sponsor"
      style={{ color: sponsor.accentColor }}>Weekend partner · {sponsor.title} <ArrowRight size={13} /></a>
    {isToday ? <><p>What’s the focus for this weekend?</p><div className="weekend-options">
      {(Object.keys(PRESS) as MediaFocus[]).map(focus => <button key={focus} type="button" className="weekend-secondary"
        aria-pressed={weekend.mediaFocus === focus} onClick={() => onChange({ ...weekend, mediaFocus: focus })}>{PRESS[focus].label}</button>)}
    </div></> : <p><Check size={15} /> Published{weekend.mediaFocus ? ' · ' + PRESS[weekend.mediaFocus].label : ''}</p>}
    {weekend.mediaFocus && <p className="weekend-radio-note" aria-live="polite">{PRESS[weekend.mediaFocus].response}</p>}
    {weekend.announceUpgrade && weekend.upgrade && weekend.upgrade !== 'standard' &&
      <p>{isToday ? 'For release:' : 'Announced:'} {weekend.upgrade === 'low_drag' ? 'Low-drag package' : 'Loose-surface package'}</p>}
    <button type="button" className="weekend-text-link" onClick={() => open('team')}>View team and livery <ChevronRight size={15} /></button>
  </section>;

  const practiceSession = <section className="weekend-panel weekend-session-panel">
    <div className="weekend-panel-heading"><CarFront size={19} /><h3>{rally ? 'Timed shakedown' : 'Open practice'}</h3></div>
    <p>{rally ? 'Check grip and braking before the rally starts.' : 'Two laps to check the car and record tyre and engine data.'}</p>
    {season.contract && <div className="weekend-driver-call">
      <img alt="" src={import.meta.env.BASE_URL + 'portraits/reserve.svg'} />
      <div><strong>{season.contract.reserve} can take the session</strong><p>Watch from the team feed. The run counts as your team’s practice.</p></div>
    </div>}
    <button type="button" className="weekend-text-link" onClick={() => open('garage')}>Set up the car <ChevronRight size={15} /></button>
  </section>;

  const quali = isToday ? <section className="weekend-panel weekend-session-panel">
    <div className="weekend-panel-heading"><Timer size={19} /><h3>Six-minute qualifying</h3></div>
    <p>Your fastest clean lap sets your starting place. Untimed drivers start at the back.</p>
    <div className="weekend-radio-note">
      <Check size={16} /> Practice cleared{reserveRan ? ' by ' + (season.contract?.reserve ?? 'the reserve') : ''}
      {(lastRun?.bestMs ?? weekend.practiceBestMs ?? weekend.reserveBestMs) != null &&
        ' · ' + formatRaceTime(lastRun?.bestMs ?? weekend.practiceBestMs ?? weekend.reserveBestMs)}
    </div>
    <div className="weekend-options">
      <button className="weekend-secondary" type="button" onClick={() => open('practice')}>Practice report</button>
      <button className="weekend-secondary" type="button" onClick={() => open('garage')}>Final setup</button>
    </div>
  </section> : <section className="weekend-panel">
    <h3>Qualifying results</h3>
    <WeekendTiming rows={grid} title="Qualifying results" />
  </section>;

  const race = <div className="weekend-race-grid">
    <section className="weekend-panel weekend-session-panel">
      <div className="weekend-panel-heading"><Flag size={19} /><h3>{rally ? 'Road order' : 'Starting grid'}</h3></div>
      <p>{rally ? 'Crews run against their own clock, leaving two seconds apart.' :
        qualified != null ? 'You start P' + gridPosition + ' · ' + formatRaceTime(qualified) : 'You start P' + gridPosition + ' · No qualifying time'}</p>
      {!rally && minimumStops(laps) > 0 && <p>Required pit stops: {minimumStops(laps)}. Each missed service adds {missedStopSeconds}s.</p>}
      <WeekendTiming rows={grid} title={rally ? 'Rally road order' : 'Grand Prix starting grid'} rally={rally} />
    </section>
    <section className="weekend-panel">
      <h3>{rally ? 'Service park' : 'Race plan'}</h3>
      <dl className="weekend-key-values">
        <div><dt>Starting tyre</dt><dd>{COMPOUND_SPECS[weekend.startingCompound].name}</dd></div>
        {!rally && <div><dt>Planned stops</dt><dd>{weekend.stops.length ? 'Laps ' + weekend.stops.map(stop => stop.lap).join(', ') : 'None'}</dd></div>}
        {rally && weekend.rallyCarCondition && <div><dt>Tyre life</dt><dd>{Math.round((1 - weekend.rallyCarCondition.tyreWear) * 100)}%</dd></div>}
      </dl>
      {rally && weekend.rallyCarCondition && !weekend.stock && !weekend.rallyServiced &&
        <button type="button" className="weekend-secondary" onClick={() => onChange({ ...weekend, rallyServiced: true })}>Service the car</button>}
      {rally && !weekend.stock && weekend.rallyServiced && <p className="weekend-confirmed">Service completed. Fresh tyres fitted.</p>}
      {rally && <><p>One optional 8-second service stop during the stage. The clock keeps running.</p><RallyItinerary weekend={weekend} /></>}
      {rally && weekend.powerStage && <p className="weekend-confirmed">Bonus points for the five fastest crews.</p>}
      {!rally && <p>Formation lap before the start. Chassis setup is locked.</p>}
      <button type="button" className="weekend-text-link" onClick={() => open('strategy')}>{rally ? 'Tyres and service' : 'Edit race plan'} <ChevronRight size={15} /></button>
    </section>
  </div>;

  const panels = {
    media: pressRoom,
    practice: isToday ? practiceSession :
      <PracticeReport season={season} weekend={weekend} lapLength={layout.totalLength} weather={weather} looseShare={recommended.looseShare} />,
    qualifying: quali,
    race,
    garage: <WeekendGarage season={season} weekend={weekend} onChange={onChange} media={day === 'media'} setupLocked={setupLocked} />,
    team: <WeekendTeam season={season} weekend={weekend} onChange={onChange} grid={grid} ownedLiveryIds={ownedLiveryIds}
      media={day === 'media'} onNumberOne={onNumberOne} />,
    strategy: <WeekendStrategy season={season} weekend={weekend} onChange={onChange} laps={laps} onProfile={changeProfile}
      recommended={recommended} stopsValid={stopsValid} raceDay={day === 'race'} />,
    briefing: <TrackBriefing key={inspectedTrack.id} track={inspectedTrack} eventTrackId={track.id}
      season={season} weekend={weekend} weather={weather} laps={laps} onInspect={setInspectTrackId} onAgree={onMeeting} />,
    season: <WeekendSeason season={season} onLeave={onLeave} onDebrief={() => open('debrief')} />,
    debrief: season.lastDebrief && <TeamDebriefPanel debrief={season.lastDebrief} />,
  };

  const stock = weekend.stock;
  const player = grid.find(row=>row.driver.isPlayer)?.driver;
  const team = grid.filter(row=>row.driver.teamId === 'player_team');
  const fastest = Object.entries(weekend.practiceTimesByDriver ?? {})
    .filter((entry): entry is [string,number] => typeof entry[1] === 'number' && entry[1] > 0)
    .sort((a,b)=>a[1]-b[1])[0];
  const paceSetter = grid.find(row=>row.driver.racerId === fastest?.[0])?.driver.name;
  const paintName = getLiveryById(weekend.liveryId ?? player?.liveryId ?? 'savanna_gold').name;
  const pole = grid[0]?.driver.name ?? 'The leader';
  const headline = {
    media: paintName + ' breaks cover in ' + track.country,
    practice: weekend.mediaFocus === 'pace' ? 'You promised pace. The stopwatch is listening.' :
      weekend.mediaFocus === 'conditions' ? 'All eyes on the sky over ' + track.location : 'Two sides of the garage, one setup call',
    qualifying: fastest && paceSetter ? paceSetter + ' sets the mark: ' + formatRaceTime(fastest[1]) : 'One clean lap could change everything',
    race: rally ? pole + ' opens the road on stage ' + (stage + 1) :
      gridPosition === 1 ? 'Pole is yours. Who can catch you?' : pole + ' on pole. Your fight starts from P' + gridPosition,
  }[day];
  const wireScope = [season.enteredAt,season.carId,season.roundIndex].join(':');
  if (day === 'media' && !weekend.paintConfirmed) {
    const team = grid.filter(({driver})=>driver.isPlayer || driver.teamId === 'player_team');
    const paint = getLiveryById(weekend.liveryId ?? team[0]?.driver.liveryId ?? 'savanna_gold');
    const options = [...new Set([season.standings.find(r=>r.isPlayer)?.liveryId,paint.id,...ownedLiveryIds].filter((id):id is string=>Boolean(id)))];
    return <section className="paint-launch">
      <div><button className="weekend-secondary" onClick={onBack}><ArrowLeft size={15}/> Paddock</button>
        <h2><Palette/> Weekend livery</h2><p>{track.name} / {season.contract?.teamName ?? paint.team}</p>
        <div className="paddock-team-photo" style={{backgroundColor:paint.primary}}>
          {team.map(({driver})=><DriverPhoto key={driver.racerId} name={driver.name} player={driver.isPlayer} grid liveryId={paint.id}/>)}
        </div>
        <div className="kit-options">{options.map(id=>{
          const kit=getLiveryById(id);
          return <button key={id} aria-pressed={paint.id===id} style={{borderLeft:'6px solid '+kit.primary}}
            onClick={()=>onChange({...weekend,liveryId:id})}>{kit.name}</button>;
        })}</div>
        <button className="weekend-primary" onClick={()=>onChange({...weekend,liveryId:paint.id,paintConfirmed:true})}>Lock livery &amp; enter media day</button>
      </div>
    </section>;
  }
  return <section className="weekend-shell" aria-labelledby="weekend-title" data-weekend-day={day}>
    <div className="weekend-top">
      <header className="weekend-width weekend-topline">
        <button className="weekend-secondary weekend-paddock" type="button" onClick={onBack}><ArrowLeft size={17} /> Paddock</button>
        <div className="weekend-event">
          <p>{currentFormat} · Round {season.roundIndex + 1}/{season.trackIds.length}</p>
          <h1 id="weekend-title">{track.name}</h1>
        </div>
        {date && <time className="weekend-date" dateTime={date}>{formatSeasonDate(date)}</time>}
      </header>
      <nav className="weekend-width" aria-label="Weekend schedule">
        <ol className="weekend-schedule">
          {days.map((step, index) => <li key={step} data-step-state={index < active ? 'complete' : index === active ? 'today' : 'locked'}>
            <button type="button" disabled={index > active} aria-current={step === day ? 'step' : undefined} aria-pressed={step === page} onClick={() => open(step)}>
              <span className="weekend-step-icon" aria-hidden="true">{index < active ? <Check size={15} /> : index + 1}</span>
              <span><small>{index > active ? 'Upcoming' : index < active ? 'Complete' : 'Current session'}</small>{titles[step]}</span>
            </button>
          </li>)}
        </ol>
      </nav>
    </div>

    <div className="weekend-scroll" ref={scroller}>
      <div className="weekend-width weekend-body">
        <nav className="weekend-desks" aria-label="Weekend operations">
          {DESKS.filter(desk => desk.page !== 'strategy' || day !== 'media').map(desk =>
            <button type="button" key={desk.page} aria-pressed={page === desk.page} onClick={() => open(desk.page)}>{desk.label}</button>)}
        </nav>
        <div id="weekend-session" className="weekend-content" role="region" aria-labelledby="day-title">
          <header className="weekend-heading">
            <h2 id="day-title" ref={heading} tabIndex={-1}>{!isToday && page === 'practice' ? titles.practice + ' report' : label[page]}</h2>
            {isToday && <span>{rally && day === 'race' ? phaseTitle : 'Day ' + (active + 1) + ' of ' + days.length}</span>}
          </header>
          {stock && <details className="weekend-panel service-desk">
            <summary><Wrench size={17}/> Workshop / {credits} CR / {stock.sets.length} tyre sets</summary>
            <div className="kit-options">{stock.sets.map((set,index)=><button type="button" key={index}
              aria-pressed={stock.selected===index} onClick={()=>workshop(index)}>
              <CircleDot size={15}/> Set {index+1} / {set.compound ? COMPOUND_SPECS[set.compound].short : 'New'} / {Math.round(100*(1-set.wear))}% life
            </button>)}<button disabled={credits<setPrice} onClick={()=>workshop('buy')}>Buy fresh set / {setPrice} CR</button></div>
            <p>Race service: wing repair up to 60 CR. Steering and suspension need the garage.</p>
            <p>Used sets keep their compound. If no suitable set remains, the crew buys a fresh set for {setPrice} CR if affordable.</p>
            {parts.map(part=>{
              const damage=stock.damage[part], cost=quote(part,damage);
              return <div className="part-row" key={part}><span>{labels[part]} / {Math.round(damage*100)}% damage</span>
                <meter min={0} max={1} value={damage}/><button disabled={!cost || credits<cost} onClick={()=>workshop(part)}>{cost ? 'Repair / '+cost+' CR' : 'Ready'}</button></div>;
            })}
          </details>}
          <details className="weekend-panel mb-3 paddock-social" key={day}>
            <summary aria-label={'Paddock Wire: '+headline}><WireCover day={day} title={titles[day]} headline={headline} venue={track.name}/></summary>
            <WeekendSocial round={season.roundIndex} teammate={team.find(row=>!row.driver.isPlayer)?.driver.name}
              rally={rally} gridPosition={gridPosition} day={day} country={track.country} location={track.location} key={wireScope} scope={wireScope} name={grid.find(row => row.driver.isPlayer)?.driver.name ?? "Driver"} venue={track.name} liveryId={weekend.liveryId ?? season.standings.find(row => row.isPlayer)?.liveryId}>
            <div className="wire-posts">
            {[...new Set(grid.map(({driver}) => driver.teamId ?? driver.liveryId))].map(id => {
              const lineup = grid.filter(({driver}) => (driver.teamId ?? driver.liveryId) === id);
              const ours = lineup.some(({driver}) => driver.isPlayer);
              const paint = getLiveryById((ours && weekend.liveryId) || lineup[0].driver.liveryId);
              const constructor = constructorOrder.find(team => team.id === id);
              const members = season.standings.filter(driver => driver.teamId === id);
              const practiceTimes = lineup.flatMap(({driver}) => {
                const lap = weekend.practiceTimesByDriver?.[driver.racerId];
                return lap ? [{name:driver.name, lap}] : [];
              }).sort((a,b) => a.lap-b.lap);
              const lead = lineup[0].driver.name;
              const last = members.find(driver => driver.lastRound)?.lastRound;
              return <article key={id} className="wire-post"><header><b>{ours && season.contract ? season.contract.teamName : paint.team}</b><small>{track.name} / {day}</small></header>
                <div className="mb-2 h-3 rounded" style={{background: 'linear-gradient(115deg,' + paint.primary + ' 60%,' + paint.accent + ' 60% 68%,' + paint.secondary + ' 68%)'}}/>
                <div className="paddock-team-photo" style={{backgroundColor:paint.primary}}>{lineup.map(({driver}) => <DriverPhoto player={driver.isPlayer} key={driver.racerId} name={driver.name} grid liveryId={paint.id} />)}</div>
                <strong>{ours && season.contract ? season.contract.teamName : paint.team}</strong> / {paint.name}
                <p>{day === 'media' ? lineup.map(({driver}) => driver.name).join(' & ') + ' confirmed for ' + track.name + '.'
                  : day === 'practice' ? lead + ' leads the setup runs at ' + track.name + '. Focus: ' + approachHeadline[ours ? profile : rivalWeekendPlan(id, season.standings, season.roundIndex)].toLowerCase() + '.'
                  : day === 'qualifying' ? practiceTimes[0] ? practiceTimes[0].name + ' set our practice benchmark: ' + formatRaceTime(practiceTimes[0].lap) + '. Next up: qualifying.' : lead + ' is preparing for the first timed run.'
                  : lead + ' starts P' + (grid.indexOf(lineup[0]) + 1) + ' at ' + track.name + '.'}</p>
                {ours && weekend.announceUpgrade && weekend.upgrade && weekend.upgrade !== 'standard' &&
                  <p>Team release: {weekend.upgrade === 'low_drag' ? 'low-drag bodywork' : 'loose-surface package'} this weekend.</p>}
                {ours && season.contract && <small>Reserve: {season.contract.reserve}</small>}
                {constructor && <p>P{constructorOrder.indexOf(constructor) + 1} in constructors / {constructor.points} pts</p>}
                {!ours && <strong>{approachHeadline[rivalWeekendPlan(id, season.standings, season.roundIndex)]}</strong>}
                <PostActions id={id + ":" + day} author={lead}/>
                {last && <details><summary>Last round / {getTrackById(last.trackId).name}</summary>
                  {members.map(driver => driver.lastRound && <p key={driver.racerId}>{driver.name}: {driver.lastRound.position ? 'P' + driver.lastRound.position : 'Unclassified'} / +{driver.lastRound.points} pts</p>)}
                </details>}
                {day === 'race' && <p>Grid: {lineup.map(row => 'P' + (grid.indexOf(row) + 1)).join(' / ')}</p>}
              </article>;
            })}
            </div>
            </WeekendSocial>
          </details>
          <div className={isToday && day !== 'race' ? 'weekend-overview' : undefined}>
            {panels[page]}
            {isToday && day !== 'race' && <aside className="weekend-panel weekend-venue" aria-label="Session conditions">
              <div className="weekend-venue-map"><RaceMap layout={map} /></div>
              <dl className="weekend-key-values">
                <div><dt>{rally ? 'Stage distance' : 'Lap distance'}</dt><dd>{(layout.totalLength * (rally ? rallyFinishFraction(track) : 1) / 1000).toFixed(2)} km</dd></div>
                <div><dt>Forecast</dt><dd>{WEATHER[weather]}</dd></div>
                <div><dt>Car</dt><dd>{getCarById(season.carId).name}</dd></div>
              </dl>
              <p><Gauge size={14} /> {getVenueRules(track.id).cue}</p>
            </aside>}
          </div>
        </div>
      </div>
    </div>

    <footer className="weekend-bottom">
      <div className="weekend-width weekend-actionbar">
        {!isToday ? <button type="button" className="weekend-primary" onClick={() => open()}><ArrowLeft size={17} /> Back to {titles[day].toLowerCase()}</button> :
          <>
            <span className="weekend-action-status" aria-live="polite">
              {day === 'media' ? weekend.mediaFocus ? 'Ready to publish' : 'Choose a press answer' :
                day === 'race' && !stopsValid ? 'Check your planned stop laps' :
                  day === 'race' ? rally ? (weekend.powerStage ? 'Power Stage' : 'Special stage') : 'P' + gridPosition + ' · ' + laps + ' laps' : titles[day]}
            </span>
            {day === 'practice' && season.contract && <button type="button" className="weekend-secondary"
              onClick={() => onDrive('reserve_practice')}>Watch {season.contract.reserve} drive</button>}
            {day === 'race' && !stopsValid ?
              <button type="button" className="weekend-primary" onClick={() => open('strategy')}>Fix pit plan <ArrowRight size={17} /></button> :
              <button type="button" className="weekend-primary" disabled={day === 'media' && !weekend.mediaFocus} onClick={startSession}>
                {action} <ArrowRight size={17} />
              </button>}
          </>}
      </div>
    </footer>
  </section>;
}
