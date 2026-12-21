import type { RaceMapLayout, RaceMapPoint } from '../types/game';
import { RALLY_START_DISTANCE } from './raceRules';
import { rallyFinishFraction } from './rallyRoute';
import { getInterpolatedTrackPoint, type CompiledTrack } from './trackMath';

/** Use the session's geometry, not the short route from the venue catalogue. */
export function createRaceMap(track: CompiledTrack, rally: boolean): RaceMapLayout {
  const point = ({ x, z }: RaceMapPoint) => ({ x, z });
  const samples = track.samples.filter((_, index) => index % 2 === 0);
  const finish = rallyFinishFraction(track.spec);
  const route = rally
    ? [point(getInterpolatedTrackPoint(track, 1 - RALLY_START_DISTANCE / track.totalLength)),
      ...samples.filter(sample => sample.s < finish).map(point), point(getInterpolatedTrackPoint(track, finish))]
    : samples.map(point);
  const pit = rally ? [] : track.pitSamples.filter((_, index, all) => index % 2 === 0 || index === all.length - 1).map(point);
  const boundPoints = rally ? route : [...track.samples, ...track.pitSamples];
  const xs = boundPoints.map(entry => entry.x);
  const zs = boundPoints.map(entry => entry.z);
  const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  return { route, pit, bounds, closed: !rally };
}

export function raceMapCoordinates(bounds: RaceMapLayout['bounds']) {
  const { minX, maxX, minZ, maxZ } = bounds;
  const scale = 82 / Math.max(maxX - minX, maxZ - minZ, 1);
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  return ({ x, z }: RaceMapPoint) => ({ x: 50 + (x - centerX) * scale, y: 50 + (z - centerZ) * scale });
}
