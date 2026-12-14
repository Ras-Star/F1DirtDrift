import type { TrackSpec } from '../types/game';

export const RALLY_FINISH_S = .78;
export const RALLY_SERVICE_S = .446;
export const RALLY_SERVICE_START_S = .432;
export const RALLY_SERVICE_END_S = .463;
export const RALLY_SERVICE_SECONDS = 8;

export function rallyFinishFraction(track: TrackSpec): number {
  return track.stageFinishS ?? RALLY_FINISH_S;
}
