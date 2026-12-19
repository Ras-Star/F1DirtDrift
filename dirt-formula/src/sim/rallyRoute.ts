import type { TrackSpec } from '../types/game';
import { compileTrack, projectOntoTrack } from './trackMath';

export const RALLY_FINISH_S = .78;
export const RALLY_SERVICE_S = .446;
export const RALLY_SERVICE_START_S = .432;
export const RALLY_SERVICE_END_S = .463;
export const RALLY_SERVICE_SECONDS = 8;

export function rallyFinishFraction(track: TrackSpec): number {
  return track.stageFinishS ?? RALLY_FINISH_S;
}

/** Keep the published short loop for Quick Race; championship layouts use longer runs between landmarks. */
export function weekendLayout(track: TrackSpec, layout?: 'world' | 'rally', stageIndex = 0): TrackSpec {
  if (!layout) return track;
  const stage = Math.min(2, Math.max(0, stageIndex));
  const world = layout === 'world';
  const original = compileTrack(track);
  const finish = [track.stageFinishS ?? RALLY_FINISH_S, .86, .92][stage];
  const variation = track.unlockOrder % 5;
  const stageLength = [2000, 3300, 4500][stage] + variation * 110;
  const lengthScale = world ? 1.95 + variation * .12 : stageLength / (original.totalLength * finish);
  const scalePoint = <T extends { x: number; z: number }>(point: T): T =>
    ({ ...point, x: point.x * lengthScale, z: point.z * lengthScale });
  const pitNodes = track.pitNodes.map((node, index, nodes) => {
    const road = projectOntoTrack(original, node.x, node.z);
    // Lengthen the pit straight with the venue without widening the lane or its approach.
    const endpoint = index === 0 || index === nodes.length - 1;
    const lateral = endpoint ? Math.max(-road.halfWidth, Math.min(road.halfWidth, road.lateralOffset)) : road.lateralOffset;
    return { x: road.x * lengthScale + road.rx * lateral, y: node.y, z: road.z * lengthScale + road.rz * lateral };
  });
  return {
    ...track,
    nodes: track.nodes.map((node) => ({
      ...scalePoint(node),
      width: world ? node.width : Math.max(8, node.width * .76),
      banking: world ? node.banking : node.banking * .55,
    })),
    pitNodes,
    stageFinishS: world ? track.stageFinishS : finish,
  };
}
