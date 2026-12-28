import type { ChampionshipStanding, StrategyProfile } from '../types/game';

// A team's public weekend approach is also the input to its actual pit plan.
export function rivalWeekendPlan(teamId: string, grid: ChampionshipStanding[], round: number): StrategyProfile {
  const members = grid.filter(driver => driver.teamId === teamId);
  const last = members.flatMap(driver => driver.lastRound ? [driver.lastRound] : []);
  if (last.some(result => result.position === null)) return 'conserve';
  if (last.some(result => result.position === 1)) return 'adaptive';
  if (last.length && last.every(result => result.points === 0)) return 'attack';
  const profiles: StrategyProfile[] = ['adaptive', 'attack', 'conserve', 'weather'];
  const seed = Array.from(teamId).reduce((sum, char) => sum + char.charCodeAt(0), round);
  return profiles[seed % profiles.length];
}

export const approachHeadline: Record<StrategyProfile, string> = {
  adaptive: 'Keeping the pit window flexible',
  attack: 'Targeting an attacking stint',
  conserve: 'Prioritising a clean finish and tyre life',
  weather: 'Planning around the forecast',
};
