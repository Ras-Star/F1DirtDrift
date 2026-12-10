import { AI_RIVAL_PROFILES, getCarById, getLiveryById } from '../data/cars';
import { activeSeasons, CHAMPIONSHIP_AI, CHAMPIONSHIP_PARTNERS, getConstructorStandings } from './championship';
import type { CareerWithdrawal, ChampionshipState, SaveData, TeamContract } from '../types/game';

const RESERVES = ['L. Mensah', 'E. Aalto', 'Y. Tanaka', 'S. Bianchi', 'M. Abebe'];
const APPROACHES = ['attack', 'conserve', 'weather', 'adaptive', 'conserve'] as const;
const GOALS = ['points', 'team', 'clean', 'points', 'clean'] as const;

export function contractOffers(save: SaveData, year: number): TeamContract[] {
  const occupied = new Set(activeSeasons(save).flatMap((season) => season.contract ? [season.contract.teamId] : []));
  const round = Math.floor(save.totalRaces / 2);
  const identity = Array.from(save.driverName).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 0);
  const start = (identity + year + round + (save.careerWithdrawals?.length ?? 0)) % AI_RIVAL_PROFILES.length;
  const count = (save.careerReputation ?? 50) >= 65 ? 4 : (save.careerReputation ?? 50) >= 35 ? 3 : 2;
  const offers = AI_RIVAL_PROFILES.map((_, offset) => {
    const index = (start + offset) % AI_RIVAL_PROFILES.length;
    const team = AI_RIVAL_PROFILES[index];
    return {
      id: year + ':' + team.liveryId,
      teamId: team.liveryId,
      teamName: getLiveryById(team.liveryId).team,
      carId: team.carId,
      teammate: CHAMPIONSHIP_PARTNERS[index].name,
      reserve: RESERVES[index],
      goal: GOALS[index],
      recommendedProfile: APPROACHES[index],
    };
  });
  return offers.filter((offer) => getCarById(offer.carId).cockpit.defaultWheelType === 'formula' && !occupied.has(offer.teamId)).slice(0, count);
}

export function seasonKey(season: ChampionshipState) {
  return season.contract ? season.contract.id : season.carId;
}

export function departureImpact(season: ChampionshipState): CareerWithdrawal {
  const roundsCompleted = season.completedRounds ?? season.roundIndex;
  const roundsMissed = season.trackIds.length - roundsCompleted;
  return {
    teamName: season.contract?.teamName ?? 'Independent entry', year: season.seasonYear ?? 2026,
    driverPoints: season.standings.find((driver) => driver.isPlayer)?.points ?? 0,
    constructorPoints: getConstructorStandings(season.standings).find((team) => team.isPlayer)?.points ?? null,
    roundsCompleted, roundsMissed,
    reputationLoss: season.contract ? Math.min(18, 7 + Math.ceil(roundsMissed / 3)) : 0,
  };
}

function simulateReserveSeason(season: ChampionshipState, reserve: string) {
  const grid = season.standings.map((row) => row.isPlayer
    ? [{ ...row, isPlayer: false }, { ...row, racerId: 'reserve', name: reserve, isPlayer: false, points: 0, wins: 0, finishes: [] }]
    : [{ ...row }]).flat();
  const starts = grid.filter((driver) => driver.racerId !== 'player');
  const timetable = season.trackIds.slice(season.completedRounds ?? season.roundIndex);
  const points = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  timetable.forEach((trackId, round) => {
    const seed = [...trackId].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
    const roundOrder = starts.map((driver, index) => ({
      driver, pace: (CHAMPIONSHIP_AI.find(({ id }) => id === driver.racerId)?.pace ?? .889) +
        Math.sin(seed * .87 + index * 2.8 + round * 1.57) * .10,
    })).sort((a, b) => b.pace - a.pace);
    roundOrder.forEach(({ driver }, place) => {
      driver.points += points[place] ?? 0;
      if (place === 0) driver.wins += 1;
    });
  });
  const constructors = getConstructorStandings(grid);
  const index = constructors.findIndex(({ isPlayer }) => isPlayer);
  return { points: constructors[index]?.points ?? 0, position: index + 1 };
}

export function withdrawFromSeason(save: SaveData, key: string): SaveData {
  const leaving = activeSeasons(save).find((season) => seasonKey(season) === key);
  if (!leaving) return save;
  const impact = departureImpact(leaving);
  if (leaving.contract) {
    const reserve = leaving.contract.reserve;
    const forecast = simulateReserveSeason(leaving, reserve);
    impact.reserve = reserve;
    impact.simulatedConstructorPoints = forecast.points;
    impact.simulatedConstructorPosition = forecast.position;
  }
  const remaining = activeSeasons(save).filter((season) => seasonKey(season) !== key);
  return {
    ...save, activeChampionship: remaining[0] ?? null, parkedChampionships: remaining.slice(1),
    careerReputation: Math.max(0, (save.careerReputation ?? 50) - impact.reputationLoss),
    careerWithdrawals: [...(save.careerWithdrawals ?? []), impact],
  };
}
