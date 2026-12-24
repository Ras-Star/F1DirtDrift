import { getInterpolatedTrackPoint, isPitOpeningOnRightSide, projectOntoPit, projectOntoTrack, type CompiledTrack } from '../sim/trackMath';

/** Test the whole footprint, including bends where a different stretch of road is closer. */
export function hasScenerySpace(track: CompiledTrack, x: number, z: number, radius: number) {
  const road = projectOntoTrack(track, x, z);
  return road.absLateral > road.halfWidth + radius + 1 &&
    (!track.pitEnabled || projectOntoPit(track, x, z).distance > radius + 5);
}

export function billboardSites(track: CompiledTrack, finish = 1) {
  const sites: { x: number; z: number; yaw: number }[] = [];
  const count = Math.min(26, Math.max(8, Math.round(track.totalLength * finish / 155)));
  for (let index = 0; index < count; index++) {
    const fraction = finish * (index + .5) / count;
    const point = getInterpolatedTrackPoint(track, fraction);
    const preferred = isPitOpeningOnRightSide(track, fraction) || index % 2 === 0 ? -1 : 1;
    for (const side of [preferred, -preferred]) {
      const offset = side * (point.width / 2 + 10);
      const x = point.x + point.rx * offset;
      const z = point.z + point.rz * offset;
      if (!hasScenerySpace(track, x, z, 5) || sites.some(site => Math.hypot(site.x - x, site.z - z) < 14)) continue;
      const yaw = Math.atan2(point.x - point.tx * 28 - x, point.z - point.tz * 28 - z);
      sites.push({ x, z, yaw });
      break;
    }
  }
  return sites;
}
