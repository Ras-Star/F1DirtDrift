import type { ChampionshipStanding, StrategyProfile, TeamSession } from '../types/game';
import { CHAMPIONSHIP_AI } from './championship';
import type { ChampionshipState, RaceResultSummary, RallyStageTime, SeasonDate, TeamWeekend, TyreCompound, WeatherMode } from '../types/game';
import { compileTrack, type CompiledTrack } from './trackMath';
import { sampleSessionConditions } from './sessionConditions';
import { getTrackById, TRACKS } from '../data/tracks';
import { COMPOUND_SPECS } from '../data/cars';
import { weekendLayout } from './rallyRoute';

export const SEASON_YEARS = [2026, 2027, 2028, 2029, 2030];
const WEEKS = [0, 3, 6, 10, 14, 18, 22, 26, 31, 35];
export const RALLY_ROUNDS_PER_SEASON = 14;
export const RALLY_STAGES_PER_EVENT = 3;

export type WeekendDay = 'media' | 'practice' | 'qualifying' | 'race';

export function getWeekendDay(weekend: TeamWeekend, rally: boolean): WeekendDay {
  if (rally && (weekend.rallyStageIndex ?? 0) > 0) return 'race';
  // Existing saves already through a session should not be sent back to Day 1.
  if (!rally && (weekend.qualifyingComplete || weekend.qualifyingBestMs != null)) return 'race';
  if (weekend.practiceComplete || weekend.practiceBestMs != null || weekend.reserveBestMs != null || weekend.practiceRuns?.length) {
    return rally ? 'race' : 'qualifying';
  }
  return weekend.mediaPublished ? 'practice' : 'media';
}

export function recordWeekendSession(weekend: TeamWeekend, session: TeamSession, summary: RaceResultSummary): TeamWeekend {
  const times = Object.fromEntries(summary.classification.map(driver => [driver.racerId, driver.bestLapMs]));
  if (session === 'qualifying') {
    const best = summary.penaltySeconds === 0 ? summary.bestLapMs : null;
    return { ...weekend, qualifyingBestMs: best, qualifyingTimesByDriver: { ...times, player: best }, qualifyingComplete: true };
  }
  const reserve = session === 'reserve_practice';
  // Merely entering and immediately leaving the session does not complete its mileage.
  const best = summary.bestLapMs;
  if (best === null) return weekend;
  return {
    ...weekend,
    practiceComplete: true,
    practiceBestMs: reserve ? weekend.practiceBestMs : best,
    reserveBestMs: reserve ? best : weekend.reserveBestMs,
    practiceRuns: [...(weekend.practiceRuns ?? []), { bestMs: best, telemetry: summary.telemetry, driver: reserve ? 'reserve' : 'player' }],
    practiceTimesByDriver: { ...times, player: best },
  };
}

export function seasonCalendar(year: number, enteredAt?: string): SeasonDate[] {
  const offset = ((year - SEASON_YEARS[0]) * 3 % TRACKS.length + TRACKS.length) % TRACKS.length;
  const firstMarch = new Date(Date.UTC(year, 2, 1));
  const firstSunday = 1 + ((7 - firstMarch.getUTCDay()) % 7);
  return TRACKS.map((_, index) => ({
    trackId: TRACKS[(index + offset) % TRACKS.length].id,
    date: enteredAt ? roundDate(enteredAt, index) : new Date(Date.UTC(year, 2, firstSunday + Math.round(index * 35 / (TRACKS.length - 1)) * 7)).toISOString().slice(0, 10),
  }));
}

/** A 14-round gravel calendar using one stage venue per rally weekend. */
export function rallySeasonCalendar(year: number, enteredAt?: string): SeasonDate[] {
  const offset = ((year - SEASON_YEARS[0]) * 5 % TRACKS.length + TRACKS.length) % TRACKS.length;
  const firstMarch = new Date(Date.UTC(year, 2, 1));
  const firstSunday = 1 + ((7 - firstMarch.getUTCDay()) % 7);
  return Array.from({ length: Math.min(RALLY_ROUNDS_PER_SEASON, TRACKS.length) }, (_, index) => ({
    trackId: TRACKS[(offset + index * 5) % TRACKS.length].id,
    date: enteredAt
      ? roundDate(enteredAt, index, 21)
      : new Date(Date.UTC(year, 2, firstSunday + index * 21)).toISOString().slice(0, 10),
  }));
}

function roundDate(enteredAt: string, index: number, intervalDays = 14) {
  return new Date(Date.parse(enteredAt) + index * intervalDays * 24 * 60 * 60 * 1000).toISOString();
}

export function savedSeasonCalendar(season: ChampionshipState): SeasonDate[] {
  const year = season.seasonYear ?? SEASON_YEARS[0];
  const { enteredAt } = season;
  const intervalDays = season.format === 'club' ? 21 : 14;
  if (enteredAt && Number.isFinite(Date.parse(enteredAt))) {
    return season.trackIds.map((trackId, index) => ({ trackId, date: roundDate(enteredAt, index, intervalDays) }));
  }
  const march = new Date(Date.UTC(year, 2, 1));
  const sunday = 1 + (7 - march.getUTCDay()) % 7;
  return season.trackIds.map((trackId, index) => ({
    trackId, date: new Date(Date.UTC(year, 2, sunday + index * (intervalDays / 7) * 7)).toISOString().slice(0, 10),
  }));
}

/** WRC-style road order follows the current championship leaders. */
export function rallyRoadOrder(season: ChampionshipState) {
  const stageTimes = season.weekend?.rallyStageTimesByRacer ?? {};
  const isOpeningRound = season.roundIndex === 0 && season.standings.every((driver) => driver.points === 0 && driver.wins === 0);
  return [...season.standings]
    .sort((a, b) => {
      const aTimes = stageTimes[a.racerId] ?? [];
      const bTimes = stageTimes[b.racerId] ?? [];
      if (aTimes.length > 0 && bTimes.length > 0) {
        const aTotal = aTimes.every((time) => time.finished && time.rawTimeMs !== null)
          ? aTimes.reduce((total, time) => total + (time.rawTimeMs ?? 0) + time.penaltySeconds * 1000, 0) : Infinity;
        const bTotal = bTimes.every((time) => time.finished && time.rawTimeMs !== null)
          ? bTimes.reduce((total, time) => total + (time.rawTimeMs ?? 0) + time.penaltySeconds * 1000, 0) : Infinity;
        if (aTotal !== bTotal) return aTotal - bTotal;
      }
      if ((aTimes.length > 0) !== (bTimes.length > 0)) return aTimes.length > 0 ? -1 : 1;
      if (isOpeningRound && a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
      return b.points - a.points || b.wins - a.wins || a.racerId.localeCompare(b.racerId);
    })
    .map((driver) => ({ driver: { ...driver, liveryId: weekendPaint(season, driver) }, bestMs: null as number | null }));
}

export function rallyStageTrackIds(season: ChampionshipState): [string, string, string] {
  const venue = season.trackIds[season.roundIndex] ?? TRACKS[0].id;
  const baseIndex = Math.max(0, TRACKS.findIndex(({ id }) => id === venue));
  const first = venue;
  let secondIndex = (baseIndex + 7) % TRACKS.length;
  while (TRACKS[secondIndex].id === first) secondIndex = (secondIndex + 1) % TRACKS.length;
  const second = TRACKS[secondIndex].id;
  let thirdIndex = (baseIndex + 13) % TRACKS.length;
  while (TRACKS[thirdIndex].id === first || TRACKS[thirdIndex].id === second) thirdIndex = (thirdIndex + 1) % TRACKS.length;
  return [first, second, TRACKS[thirdIndex].id];
}

export function recordRallyStageTimes(
  current: Record<string, RallyStageTime[]> | undefined,
  result: RaceResultSummary
): Record<string, RallyStageTime[]> {
  const next = { ...(current ?? {}) };
  for (const row of result.classification) {
    next[row.racerId] = [...(next[row.racerId] ?? []), {
      rawTimeMs: row.finished && row.classified ? row.rawTimeMs : null,
      penaltySeconds: row.penaltySeconds,
      finished: Boolean(row.finished && row.classified),
    }];
  }
  return next;
}

/** Combine three road-order stage clocks; only the final stage adds Power Stage points. */
export function aggregateRallyWeekendResult(
  finalStage: RaceResultSummary,
  stageTimes: Record<string, RallyStageTime[]>
): RaceResultSummary {
  const accumulated = finalStage.classification.map((row) => {
    const times = stageTimes[row.racerId] ?? [];
    const completed = times.length === RALLY_STAGES_PER_EVENT && times.every((time) => time.finished && time.rawTimeMs !== null);
    const rawTimeMs = completed ? times.reduce((total, time) => total + (time.rawTimeMs ?? 0), 0) : null;
    const penaltySeconds = times.reduce((total, time) => total + time.penaltySeconds, 0);
    return { ...row, finished: row.finished && completed, classified: row.classified && completed,
      rawTimeMs, penaltySeconds, classifiedTimeMs: rawTimeMs === null ? null : rawTimeMs + penaltySeconds * 1000 };
  }).sort((a, b) => Number(b.finished) - Number(a.finished) || (a.classifiedTimeMs ?? 0) - (b.classifiedTimeMs ?? 0));
  const mainPoints = [25, 17, 15, 12, 10, 8];
  const powerOrder = [...finalStage.classification].filter((row) => row.finished && row.classified)
    .sort((a, b) => (a.classifiedTimeMs ?? 0) - (b.classifiedTimeMs ?? 0));
  accumulated.forEach((row, index) => {
    row.position = index + 1;
    row.points = row.finished && row.classified ? mainPoints[index] ?? 0 : 0;
    const powerPosition = powerOrder.findIndex(({ racerId }) => racerId === row.racerId);
    if (row.finished && row.classified && powerPosition >= 0 && powerPosition < 5) row.points += 5 - powerPosition;
  });
  const player = accumulated.find((row) => row.isPlayer) ?? accumulated[0];
  const medalEarned = player.classified ? (['gold', 'silver', 'bronze'] as const)[player.position - 1] ?? null : null;
  return {
    ...finalStage,
    rallyStage: true,
    powerStage: true,
    classification: accumulated,
    playerPosition: player.position,
    medalEarned,
    rawTimeMs: player.rawTimeMs ?? finalStage.rawTimeMs,
    classifiedTimeMs: player.classifiedTimeMs ?? finalStage.classifiedTimeMs,
    penaltySeconds: player.penaltySeconds,
    cleanRace: finalStage.cleanRace && player.penaltySeconds === 0,
  };
}

export function formatSeasonDate(date: string): string {
  if (date.includes('T')) {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
  }
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date));
}

function surfaceRoughness(track: CompiledTrack): number {
  return track.samples.reduce((load, sample) => load +
    (sample.surface === 'mud' ? 1.25 : sample.surface === 'gravel' ? 1 : sample.surface === 'dirt' ? 0.72 : 0), 0) / track.samples.length;
}

export function dryCompoundForTrack(track: CompiledTrack): TyreCompound {
  if (track.spec.weatherCharacter === 'snow') return 'snow_studded';
  return surfaceRoughness(track) >= 0.48 ? 'gravel_knobby' : 'hybrid_medium';
}

export const TEAM_STRATEGIES: Record<StrategyProfile, { label: string; briefing: string; stint: number; wetAt: number }> = {
  adaptive: { label: 'Balanced plan', briefing: 'Keep a steady pace; change tyres or energy use when the track starts to change.', stint: 1, wetAt: .56 },
  attack: { label: 'Push early', briefing: 'Use the energy reserve early to pass, but expect to pit sooner for fresh tyres.', stint: .77, wetAt: .59 },
  conserve: { label: 'Save the tyres', briefing: 'Drive smoothly, save energy, and stay out longer if grip is still good.', stint: 1.16, wetAt: .56 },
  weather: { label: 'Plan for rain', briefing: 'Keep the pit call open and change to rain tyres when the wet track starts to cost grip.', stint: .93, wetAt: .47 },
};

export function recommendedStrategy(trackId: string, laps: number, weather: WeatherMode, profile: StrategyProfile = 'adaptive',
  track = compileTrack(getTrackById(trackId))) {
  const plan = TEAM_STRATEGIES[profile];
  const venue = track.spec;
  const looseShare = track.samples.filter((sample) => sample.surface !== 'asphalt').length / track.samples.length;
  const roughness = surfaceRoughness(track);
  const lapKm = track.totalLength / 1000;
  const lapSeconds = track.totalLength / Math.max(24, 43 - 12 * roughness);
  const dryTyre = dryCompoundForTrack(track);
  const compoundAt = (lap: number): TyreCompound => {
    const conditions = sampleSessionConditions(venue, weather, 'venue', (lap - 1) * lapSeconds, true);
    return conditions.weather === 'rain' || conditions.wetness >= plan.wetAt ? 'wet_tread'
      : conditions.weather === 'snow' ? 'snow_studded' : dryTyre;
  };
  const startingCompound = compoundAt(1);
  const stops: TeamWeekend['stops'] = [];
  let fitted = startingCompound;
  let stintStart = 1;
  for (let lap = 2; lap < laps && stops.length < 3; lap++) {
    const preferred = compoundAt(lap);
    const wetSwitch = preferred !== fitted && preferred === compoundAt(lap + 1);
    const sustainableKm = .63 * plan.stint / (COMPOUND_SPECS[fitted].wearRate * (1.18 + roughness * .63));
    const canFinish = (laps - lap) * lapKm < Math.min(4, sustainableKm * .18);
    if (wetSwitch || (!canFinish && (lap - stintStart) * lapKm >= sustainableKm)) {
      fitted = preferred;
      stintStart = lap;
      stops.push({ lap, compound: fitted });
    }
  }
  const pace: TeamWeekend['pace'] = profile === 'attack' ? 'overtake' :
    (profile === 'conserve' || lapKm * laps > 65 || startingCompound === 'wet_tread' || startingCompound === 'snow_studded') ? 'eco' : 'balanced';
  return { startingCompound, pace: pace as TeamWeekend['pace'], stops, lapKm, looseShare };
}

/** Decide near pit entry, using a team-specific crossover band and stint target. */
export function rivalPitCompound(input: {
  profile: StrategyProfile;
  wetness: number;
  weather: WeatherMode;
  driverOrder: number;
  teams: number;
  current: TyreCompound;
  dry: TyreCompound;
  wear: number;
  lap: number;
  totalLaps: number;
  lastStopLap: number;
  teamBoxBusy: boolean;
  damage: number;
  scheduled?: { lap: number; compound: TyreCompound };
}): TyreCompound | null {
  const { profile, wetness, weather, driverOrder, teams, current, dry, wear, lap, totalLaps, lastStopLap, teamBoxBusy, damage, scheduled } = input;
  const plan = TEAM_STRATEGIES[profile];
  const stagger = (driverOrder / Math.max(1, teams - 1) - .5) * .18;
  const wetAt = plan.wetAt + stagger;
  const dryAt = .34 + stagger * .75;
  const preferred = weather === 'snow' ? 'snow_studded'
    : current === 'wet_tread' ? (wetness > dryAt ? 'wet_tread' : dry)
      : wetness >= wetAt ? 'wet_tread' : dry;
  const urgent = damage > .55 || wear > .87;
  if (urgent) return preferred;
  if (lap >= totalLaps || lap <= lastStopLap + 1 || teamBoxBusy) return null;
  // Hysteresis lets different crews split the crossover rather than reacting to
  // the weather label. Skip stale forecast stops for the wrong surface.
  if (preferred !== current && (preferred === 'wet_tread' || preferred === 'snow_studded' || current === 'wet_tread')) return preferred;
  const stintLimit = Math.min(.76, .62 * plan.stint + stagger * .25);
  if (wear >= stintLimit) return preferred;
  if (scheduled && lap >= scheduled.lap && scheduled.lap > lastStopLap &&
      scheduled.compound === preferred && wear >= stintLimit * .68) return preferred;
  return null;
}

export function getTeamWeekend(season: ChampionshipState, laps: number, weather: WeatherMode): TeamWeekend {
  const rally = season.format === 'club';
  const rallyStageIndex = rally ? season.weekend?.rallyStageIndex ?? 0 : undefined;
  const powerStage = rally && rallyStageIndex === RALLY_STAGES_PER_EVENT - 1;
  if (season.weekend?.roundIndex === season.roundIndex) return {
    ...season.weekend, powerStage,
    rallyStageIndex,
    rallyStageTrackIds: rally ? season.weekend.rallyStageTrackIds ?? rallyStageTrackIds(season) : undefined,
  };
  const venue = getTrackById(season.trackIds[season.roundIndex]);
  const layout = rally ? 'rally' : season.format === 'world' ? 'world' : undefined;
  const { startingCompound, pace, stops } = recommendedStrategy(venue.id, laps, weather, season.teamStrategy,
    compileTrack(weekendLayout(venue, layout)));
  return { roundIndex: season.roundIndex, goal: season.contract?.goal, practiceBestMs: null, qualifyingBestMs: null, startingCompound, pace, stops, powerStage,
    rallyStageIndex: rally ? 0 : undefined, rallyStageTrackIds: rally ? rallyStageTrackIds(season) : undefined,
    rallyStageTimesByRacer: rally ? {} : undefined };
}

function weekendPaint(season: ChampionshipState, driver: ChampionshipStanding) {
  if (driver.isPlayer || driver.teamId === 'player_team') return season.weekend?.liveryId ?? driver.liveryId;
  const base = driver.teamId ?? driver.liveryId;
  const playerPaint = season.weekend?.liveryId ?? season.standings.find((entrant) => entrant.isPlayer)?.liveryId;
  return base === playerPaint || ((season.seasonYear ?? 2026) + season.roundIndex) % 2 ? base + ':weekend' : base;
}

export type SimulatedSessionKind = 'practice' | 'qualifying';

/** Stable rival times use each circuit's terrain, weather and season form. Player times stay earned. */
export function simulatedTeamSessionOrder(
  season: ChampionshipState,
  lapLength: number,
  weather: WeatherMode,
  session: SimulatedSessionKind,
  knownLooseShare?: number,
) {
  const recorded = session === 'qualifying' ? season.weekend?.qualifyingTimesByDriver : season.weekend?.practiceTimesByDriver;
  if (recorded) {
    return season.standings.map(driver => ({
      driver: {
        ...driver,
        name: session === 'practice' && driver.isPlayer && season.weekend?.practiceRuns?.at(-1)?.driver === 'reserve'
          ? season.contract?.reserve ?? driver.name : driver.name,
        liveryId: weekendPaint(season, driver),
      },
      bestMs: recorded[driver.racerId] ?? null,
    })).sort((a, b) => (a.bestMs ?? Infinity) - (b.bestMs ?? Infinity));
  }
  const looseShare = knownLooseShare ?? (() => {
    const track = compileTrack(getTrackById(season.trackIds[season.roundIndex]));
    return track.samples.filter(({ surface }) => surface !== 'asphalt').length / track.samples.length;
  })();
  const averagePace = season.standings.reduce((total, driver) => total + driver.points, 0) /
    Math.max(1, season.standings.length);
  const wet = weather === 'rain';
  const paceBase = lapLength / (wet ? 31 - looseShare * 2.5 : 36 - looseShare * 3.2) * 1000;
  const seedText = season.trackIds[season.roundIndex] + ':' + (season.seasonYear ?? 2026) + ':' + season.roundIndex + ':' + session;
  const seed = Array.from(seedText).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 65_521, 17);
  return season.standings.map((driver, index) => {
    const pace = CHAMPIONSHIP_AI.find((entry) => entry.id === driver.racerId)?.pace ?? 0.91;
    const form = Math.max(-.04, Math.min(.04, (driver.points - averagePace) / 1_200));
    const nameSeed = Array.from(driver.racerId).reduce((sum, char) => sum + char.charCodeAt(0), 0);
    const variation = Math.sin(seed + nameSeed * 1.73) * (session === 'qualifying' ? 360 : 630) +
      Math.sin(seed * .37 + nameSeed * .81) * 210;
    const bestPace = Math.max(.83, pace + form + (session === 'qualifying' ? .015 : -.004));
    const savedTime = driver.isPlayer
      ? session === 'practice' ? season.weekend?.practiceBestMs : season.weekend?.qualifyingBestMs
      : null;
    const bestMs = driver.isPlayer ? savedTime ?? null : Math.max(1, Math.round(paceBase / bestPace + variation));
    return { driver: { ...driver, liveryId: weekendPaint(season, driver) }, bestMs };
  }).sort((a, b) => (a.bestMs ?? Infinity) - (b.bestMs ?? Infinity));
}

export function qualifyingOrder(season: ChampionshipState, lapLength: number, weather: WeatherMode) {
  return simulatedTeamSessionOrder(season, lapLength, weather, 'qualifying');
}
