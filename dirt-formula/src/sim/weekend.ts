import type { ChampionshipStanding, StrategyProfile } from '../types/game';
import { CHAMPIONSHIP_AI } from './championship';
import type { ChampionshipState, SeasonDate, TeamWeekend, TyreCompound, WeatherMode } from '../types/game';
import { compileTrack, type CompiledTrack } from './trackMath';
import { sampleSessionConditions } from './sessionConditions';
import { getTrackById, TRACKS } from '../data/tracks';

export const SEASON_YEARS = [2026, 2027, 2028, 2029, 2030];
const WEEKS = [0, 3, 6, 10, 14, 18, 22, 26, 31, 35];

export function seasonCalendar(year: number, enteredAt?: string): SeasonDate[] {
  const offset = ((year - SEASON_YEARS[0]) * 3 % TRACKS.length + TRACKS.length) % TRACKS.length;
  const firstMarch = new Date(Date.UTC(year, 2, 1));
  const firstSunday = 1 + ((7 - firstMarch.getUTCDay()) % 7);
  return TRACKS.map((_, index) => ({
    trackId: TRACKS[(index + offset) % TRACKS.length].id,
    date: enteredAt ? roundDate(enteredAt, index) : new Date(Date.UTC(year, 2, firstSunday + Math.round(index * 35 / (TRACKS.length - 1)) * 7)).toISOString().slice(0, 10),
  }));
}

const ROUND_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000;

function roundDate(enteredAt: string, index: number) {
  return new Date(Date.parse(enteredAt) + index * ROUND_INTERVAL_MS).toISOString();
}

export function savedSeasonCalendar(season: ChampionshipState): SeasonDate[] {
  const year = season.seasonYear ?? SEASON_YEARS[0];
  const { enteredAt } = season;
  if (enteredAt && Number.isFinite(Date.parse(enteredAt))) {
    return season.trackIds.map((trackId, index) => ({ trackId, date: roundDate(enteredAt, index) }));
  }
  const march = new Date(Date.UTC(year, 2, 1));
  const sunday = 1 + (7 - march.getUTCDay()) % 7;
  return season.trackIds.map((trackId, index) => ({
    trackId, date: new Date(Date.UTC(year, 2, sunday + (WEEKS[index] ?? index * 2) * 7)).toISOString().slice(0, 10),
  }));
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
  return surfaceRoughness(track) >= 0.48 ? 'gravel_knobby' : 'hybrid_medium';
}

export const TEAM_STRATEGIES: Record<StrategyProfile, { label: string; briefing: string; stint: number; wetAt: number }> = {
  adaptive: { label: 'Adaptive', briefing: 'Balance track position against tyre life. Change the plan as conditions evolve.', stint: 1, wetAt: .56 },
  attack: { label: 'Early attack', briefing: 'Deploy energy early and plan shorter stints. Use clear air when you find it.', stint: .77, wetAt: .59 },
  conserve: { label: 'Long stints', briefing: 'Save energy and protect the tyres. Extend the stint if the pace holds.', stint: 1.16, wetAt: .56 },
  weather: { label: 'Weather first', briefing: 'Leave the pit window flexible and switch sooner as water builds up.', stint: .93, wetAt: .47 },
};

export function recommendedStrategy(trackId: string, laps: number, weather: WeatherMode, profile: StrategyProfile = 'adaptive') {
  const plan = TEAM_STRATEGIES[profile];
  const venue = getTrackById(trackId);
  const track = compileTrack(venue);
  const looseShare = track.samples.filter((sample) => sample.surface !== 'asphalt').length / track.samples.length;
  const roughness = surfaceRoughness(track);
  const lapKm = track.totalLength / 1000;
  const lapSeconds = track.totalLength / Math.max(24, 43 - 12 * roughness);
  const dryTyre: TyreCompound = roughness >= 0.48 ? 'gravel_knobby' : 'hybrid_medium';
  const compoundAt = (lap: number): TyreCompound => {
    const conditions = sampleSessionConditions(venue, weather, 'venue', (lap - 1) * lapSeconds, true);
    return conditions.weather === 'rain' || conditions.wetness >= plan.wetAt ? 'wet_tread' : dryTyre;
  };
  const startingCompound = compoundAt(1);
  const stops: TeamWeekend['stops'] = [];
  let fitted = startingCompound;
  let stintStart = 1;
  for (let lap = 2; lap < laps && stops.length < 3; lap++) {
    const preferred = compoundAt(lap);
    const wetSwitch = preferred !== fitted && preferred === compoundAt(lap + 1);
    const sustainableKm = (fitted === 'wet_tread' ? 43 : fitted === 'gravel_knobby' ? 55 : 59) * plan.stint / (1 + roughness * .42);
    const canFinish = (laps - lap) * lapKm < Math.min(4, sustainableKm * .18);
    if (wetSwitch || (!canFinish && (lap - stintStart) * lapKm >= sustainableKm)) {
      fitted = preferred;
      stintStart = lap;
      stops.push({ lap, compound: fitted });
    }
  }
  const pace: TeamWeekend['pace'] = profile === 'attack' ? 'overtake' :
    (profile === 'conserve' || lapKm * laps > 65 || startingCompound === 'wet_tread') ? 'eco' : 'balanced';
  return { startingCompound, pace: pace as TeamWeekend['pace'], stops, lapKm, looseShare };
}

export function getTeamWeekend(season: ChampionshipState, laps: number, weather: WeatherMode): TeamWeekend {
  if (season.weekend?.roundIndex === season.roundIndex) return season.weekend;
  const { startingCompound, pace, stops } = recommendedStrategy(season.trackIds[season.roundIndex], laps, weather, season.teamStrategy);
  return { roundIndex: season.roundIndex, goal: season.contract?.goal, practiceBestMs: null, qualifyingBestMs: null, startingCompound, pace, stops };
}

function weekendPaint(season: ChampionshipState, driver: ChampionshipStanding) {
  if (driver.isPlayer || driver.teamId === 'player_team') return season.weekend?.liveryId ?? driver.liveryId;
  const base = driver.teamId ?? driver.liveryId;
  const playerPaint = season.weekend?.liveryId ?? season.standings.find((entrant) => entrant.isPlayer)?.liveryId;
  return base === playerPaint || ((season.seasonYear ?? 2026) + season.roundIndex) % 2 ? base + ':weekend' : base;
}

export function qualifyingOrder(season: ChampionshipState, lapLength: number, weather: WeatherMode) {
  const benchmark = lapLength / (weather === 'rain' ? 28 : 36) * 1000;
  return season.standings.map((driver, index) => {
    const pace = CHAMPIONSHIP_AI.find((entry) => entry.id === driver.racerId)?.pace ?? 0.91;
    const variance = ((index * 13 + season.roundIndex * 7) % 11) * 95;
    const bestMs = driver.isPlayer ? season.weekend?.qualifyingBestMs ?? null : Math.round(benchmark / pace + variance);
    return { driver: { ...driver, liveryId: weekendPaint(season, driver) }, bestMs };
  }).sort((a, b) => (a.bestMs ?? Infinity) - (b.bestMs ?? Infinity));
}
