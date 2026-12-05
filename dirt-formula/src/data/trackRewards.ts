import { SPECIAL_CIRCUITS } from './globalCircuits';
import type { SaveData } from '../types/game';

export const TRACK_REWARDS = SPECIAL_CIRCUITS.map((track, index) => ({
  track,
  minutes: [12, 25, 45, 65, 90][index],
  podiums: [0, 1, 2, 3, 5][index],
}));

export function trackRewardProgress(save: SaveData, id: string) {
  const reward = TRACK_REWARDS.find(({ track }) => track.id === id);
  if (!reward) return null;
  // Old saves already logged race completions, but not duration.
  const minutes = Math.floor((save.competitiveDriveMs ?? save.totalRaces * 60_000) / 60_000);
  const podiums = save.rallyProgress?.cleanPodiums ?? 0;
  return { ...reward, elapsed: minutes, earnedPodiums: podiums, unlocked: minutes >= reward.minutes && podiums >= reward.podiums };
}

export function canEnterTrack(save: SaveData, id: string) {
  return trackRewardProgress(save, id)?.unlocked ?? true;
}

export function unlockedBonusTracks(save: SaveData) {
  return TRACK_REWARDS.filter(({ track }) => canEnterTrack(save, track.id)).map(({ track }) => track);
}
