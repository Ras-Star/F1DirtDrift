import { AI_RIVAL_PROFILES, getLiveryById } from '../data/cars';
import type { ChampionshipFormat, ChampionshipStanding, ChampionshipState, EnduranceDistance, RaceResultSummary, SaveData, TeamContract, WorldRaceDistance } from '../types/game';

export const WORLD_RACE_DISTANCE_KM: Record<EnduranceDistance, number> = { quarter: 76.25, half: 152.5, full: 305 };
export const WORLD_RACE_LAPS = { sprint: 6, short: 12, standard: 24, long: 40 } as const;

export function worldRaceLaps(lapLengthMeters: number, distance: WorldRaceDistance): number {
  if (distance in WORLD_RACE_LAPS) return WORLD_RACE_LAPS[distance as keyof typeof WORLD_RACE_LAPS];
  return Math.floor(WORLD_RACE_DISTANCE_KM[distance as EnduranceDistance] * 1000 / lapLengthMeters) + 1;
}

export function activeSeasons(save: Pick<SaveData, 'activeChampionship' | 'parkedChampionships'>): ChampionshipState[] {
  const seasons = [save.activeChampionship, ...(save.parkedChampionships ?? [])];
  return seasons.filter((season): season is ChampionshipState => Boolean(season?.active && nextChampionshipEvent(season)));
}

export function isCarCommitted(save: Pick<SaveData, 'activeChampionship' | 'parkedChampionships'>, carId: string): boolean {
  return activeSeasons(save).some((season) => season.carId === carId);
}

export const CHAMPIONSHIP_PARTNERS = [
  { id: 'ai_6', name: 'N. Kimani', pace: 0.965 },
  { id: 'ai_7', name: 'L. Sørensen', pace: 0.945 },
  { id: 'ai_8', name: 'R. Sato', pace: 0.955 },
  { id: 'ai_9', name: 'I. Pereira', pace: 0.925 },
  { id: 'ai_10', name: 'Z. Dlamini', pace: 0.895 },
];
const TEAMMATE = { id: 'ai_teammate', name: 'A. Njoroge', pace: 0.942 };
const RALLY_CUP_CARS = ['rift_scout', 'storm_raid', 'ember_sprint', 'icefall_enduro', 'terra_raid'];
const RALLY_CUP_LIVERIES = ['rift_works', 'storm_works', 'ember_works', 'icefall_works', 'canyon_rally', 'pearl_dune', 'emerald_victoria', 'stealth_ochre', 'cobalt_factory', 'crimson_rift'];
export const CHAMPIONSHIP_AI = [...AI_RIVAL_PROFILES, ...CHAMPIONSHIP_PARTNERS, TEAMMATE];

export function createChampionshipGrid(
  format: ChampionshipFormat,
  player: Pick<ChampionshipStanding, 'name' | 'carId' | 'liveryId'>,
  contract?: TeamContract
): ChampionshipStanding[] {
  const world = format === 'world';
  const rivals = AI_RIVAL_PROFILES.flatMap((driver, index) => {
    const liveryId = world
      ? driver.liveryId === contract?.teamId ? 'savanna_gold' : driver.liveryId
      : RALLY_CUP_LIVERIES.filter((id) => id !== player.liveryId)[index];
    const entry: ChampionshipStanding = {
      racerId: driver.id, name: driver.liveryId === contract?.teamId ? 'A. Njoroge' : driver.name, carId: world ? driver.carId : RALLY_CUP_CARS[index], liveryId,
      raceNumber: world ? String(11 + index * 10) : String(index + 2),
      teamId: liveryId, isPlayer: false, points: 0, wins: 0,
    };
    const partner = CHAMPIONSHIP_PARTNERS[index];
    return world ? [entry, { ...entry, racerId: partner.id, name: driver.liveryId === contract?.teamId ? 'T. Otieno' : partner.name, raceNumber: String(12 + index * 10) }] : [entry];
  });
  if (world) {
    rivals.push({
      ...player, racerId: TEAMMATE.id, name: contract?.teammate ?? TEAMMATE.name, teamId: 'player_team', raceNumber: '72',
      isPlayer: false, points: 0, wins: 0,
    });
  }
  return [...rivals, {
    ...player, racerId: 'player', isPlayer: true, raceNumber: world ? '71' : '1', teamId: 'player_team', points: 0, wins: 0,
  }];
}

function compareTitle(
  a: { points: number; wins: number; finishes?: number[] },
  b: { points: number; wins: number; finishes?: number[] }
): number {
  if (a.points !== b.points) return b.points - a.points;
  if (a.wins !== b.wins) return b.wins - a.wins;
  for (let place = 1; place < Math.max(a.finishes?.length ?? 0, b.finishes?.length ?? 0); place++) {
    const difference = (b.finishes?.[place] ?? 0) - (a.finishes?.[place] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

export function scoreChampionshipRound(state: ChampionshipState, result: RaceResultSummary): ChampionshipState {
  if ((state.completedRounds ?? state.roundIndex) > state.roundIndex) return state;
  const standings = state.standings.map((driver) => {
    const row = result.classification.find((entry) => entry.racerId === driver.racerId);
    if (!row) return driver;
    const finishes = [...(driver.finishes ?? [])];
    if (row.finished) finishes[row.position - 1] = (finishes[row.position - 1] ?? 0) + 1;
    return {
      ...driver, finishes,
      lastRound: { trackId: result.trackId, position: row.finished && row.classified !== false ? row.position : null, points: row.points },
      name: driver.isPlayer ? row.name : driver.name, points: driver.points + row.points,
      wins: driver.wins + Number(row.finished && row.position === 1),
    };
  });
  standings.sort(compareTitle);
  return { ...state, standings, completedRounds: state.roundIndex + 1 };
}

export function nextChampionshipEvent(state: ChampionshipState): ChampionshipState | null {
  const roundIndex = Math.max(state.roundIndex, state.completedRounds ?? state.roundIndex);
  return state.active && roundIndex < state.trackIds.length ? { ...state, roundIndex } : null;
}

export function getConstructorStandings(standings: ChampionshipStanding[]) {
  const teams = new Map<string, { id: string; name: string; points: number; wins: number; finishes: number[]; isPlayer: boolean }>();
  standings.forEach((driver) => {
    if (!driver.teamId) return;
    const id = driver.teamId;
    const team = teams.get(id) ?? {
      id, name: id === 'player_team' ? getLiveryById(driver.liveryId).team : getLiveryById(id).team,
      points: 0, wins: 0, finishes: [], isPlayer: id === 'player_team',
    };
    team.isPlayer ||= driver.isPlayer;
    team.points += driver.points;
    team.wins += driver.wins;
    driver.finishes?.forEach((count, index) => { team.finishes[index] = (team.finishes[index] ?? 0) + (count ?? 0); });
    teams.set(id, team);
  });
  return [...teams.values()].sort(compareTitle);
}
