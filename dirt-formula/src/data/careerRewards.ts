import type { SaveData } from '../types/game';

export interface DriverAppearance {
  helmet?: string;
  suit?: string;
}

type Milestone = 'races' | 'wins' | 'clean podiums' | 'podium circuits' | 'completed championships';
export interface CareerReward {
  id: string;
  name: string;
  kind: string;
  color: string;
  milestone: Milestone;
  amount: number;
  slot?: 'driverKit' | 'venueSkin';
  appearance?: DriverAppearance;
}

export const CAREER_REWARDS: CareerReward[] = [
  { id: 'paddock-pass', name: 'Cruze Paddock Pass', kind: 'Collectible pass', color: '#f8cb71', milestone: 'races', amount: 1 },
  { id: 'night-helmet', name: 'Night Shift Visor', kind: 'Helmet skin', color: '#61b1fb', milestone: 'races', amount: 3, slot: 'driverKit', appearance: { helmet: '#61b1fb', suit: '#182d53' } },
  { id: 'clay-kit', name: 'Red Clay Overalls', kind: 'Driver suit and helmet', color: '#fb8258', milestone: 'clean podiums', amount: 2, slot: 'driverKit', appearance: { helmet: '#ffd5a0', suit: '#bc361d' } },
  { id: 'podium-cap', name: 'Winner’s Cap', kind: 'Collectible cap', color: '#ffda86', milestone: 'wins', amount: 1 },
  { id: 'coast-signage', name: 'Aqua Trackside Pack', kind: 'Barrier and pit trim', color: '#47d9c0', milestone: 'podium circuits', amount: 3, slot: 'venueSkin' },
  { id: 'works-patch', name: 'Works Team Patch', kind: 'Collectible patch', color: '#a9b9f8', milestone: 'races', amount: 12 },
  { id: 'night-signage', name: 'Floodlight Purple Pack', kind: 'Barrier and pit trim', color: '#c59aff', milestone: 'wins', amount: 5, slot: 'venueSkin' },
  { id: 'season-kit', name: 'Cruze Championship Whites', kind: 'Driver suit and helmet', color: '#f9efd2', milestone: 'completed championships', amount: 1, slot: 'driverKit', appearance: { helmet: '#ffc950', suit: '#f0e2cc' } },
];

export function careerRewardProgress(save: SaveData, reward: CareerReward): number {
  const counts: Record<Milestone, number> = {
    races: save.totalRaces,
    wins: save.totalWins,
    'clean podiums': save.rallyProgress?.cleanPodiums ?? 0,
    'podium circuits': save.rallyProgress?.podiumCircuitIds.length ?? 0,
    'completed championships': save.championshipCertificates?.length ?? 0,
  };
  return Math.min(counts[reward.milestone], reward.amount);
}

export function equippedAppearance(save: SaveData) {
  const unlocked = CAREER_REWARDS.filter((reward) => careerRewardProgress(save, reward) === reward.amount);
  return {
    avatarSlot: save.avatarSlot, photoHeadwear:save.photoHeadwear,
    driverAppearance: unlocked.find((item) => item.id === save.driverKit && item.slot === 'driverKit')?.appearance,
    venueSkinColor: unlocked.find((item) => item.id === save.venueSkin && item.slot === 'venueSkin')?.color,
  };
}
