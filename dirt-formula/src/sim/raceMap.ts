import { racingLine } from './racingLine';
import type { RaceMapGuide, RaceMapLayout, RaceMapPoint } from '../types/game';
import { RALLY_START_DISTANCE } from './raceRules';
import { rallyFinishFraction, RALLY_SERVICE_S } from './rallyRoute';
import { getInterpolatedTrackPoint, getPitPointAtP, type CompiledTrack } from './trackMath';

const horizontal = ({ x, y, z }: RaceMapPoint) => ({ x, y, z });

/** Use the session's geometry, not the short route from the venue catalogue. */
export function createRaceMap(track: CompiledTrack, rally: boolean): RaceMapLayout {
  const samples = track.samples.filter((_, index) => index % 2 === 0);
  const finish = rallyFinishFraction(track.spec);
  const path = rally
    ? [getInterpolatedTrackPoint(track, 1 - RALLY_START_DISTANCE / track.totalLength),
      ...samples.filter(sample => sample.s < finish), getInterpolatedTrackPoint(track, finish)]
    : samples;
  const route = path.map(horizontal);
  const surfaces: RaceMapLayout['surfaces'] = [];
  for (let i = 0; i < path.length - (rally ? 1 : 0); i++) {
    const surface = path[i].surface;
    const end = route[(i + 1) % route.length];
    const section = surfaces.at(-1);
    if (section?.surface === surface) section.points.push(end);
    else surfaces.push({ surface, points: [route[i], end] });
  }
  const pit = rally ? [] : track.pitSamples.filter((_, index, all) => index % 2 === 0 || index === all.length - 1).map(horizontal);
  const boundPoints = rally ? route : [...track.samples, ...track.pitSamples];
  const xs = boundPoints.map(entry => entry.x);
  const zs = boundPoints.map(entry => entry.z);
  const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  const line = racingLine(track);
  const braking: RaceMapPoint[][] = [];
  let section: RaceMapPoint[] | undefined;
  track.samples.forEach((sample,i) => {
    if (!line[i].brake || (rally && sample.s >= finish)) { section = undefined; return; }
    if (!section) { section=[horizontal(sample)]; braking.push(section); }
    section.push(horizontal(track.samples[(i+1)%line.length]));
  });
  return { route, pit, surfaces, bounds, braking, closed: !rally };
}

export function raceMapGuidance(track: CompiledTrack, s: number, speed: number, rally: boolean,
  pitRequested: boolean, pit?: { p: number; boxP: number; released: boolean }): RaceMapGuide {
  if (pit) {
    const toBox = !pit.released && pit.p < pit.boxP + .015;
    const goal = toBox ? pit.boxP : 1;
    const end = Math.max(pit.p, Math.min(goal, pit.p + 150 / track.pitLength));
    return { label: toBox ? 'Pit box' : 'Pit exit', metres: Math.max(0, (goal - pit.p) * track.pitLength), pit: true,
      points: Array.from({ length: 12 }, (_, i) => horizontal(getPitPointAtP(track, pit.p + (end - pit.p) * i / 11))) };
  }
  const length = track.totalLength;
  const course = (m: number) => getInterpolatedTrackPoint(track, s + m / length);
  const distanceTo = (fraction: number) => ((fraction - s + 1) % 1) * length;
  const finish = rally ? distanceTo(rallyFinishFraction(track.spec)) : Infinity;
  const horizon = Math.min(finish, Math.max(130, Math.min(300, Math.abs(speed) * 4.1)));
  const pitEntry = !rally && pitRequested ? distanceTo(track.pitEntryS) : Infinity;
  const service = rally && pitRequested ? distanceTo(RALLY_SERVICE_S) : Infinity;
  const points = Array.from({ length: 18 }, (_, i) => horizontal(course(Math.min(horizon, pitEntry) * i / 17)));
  if (pitEntry <= horizon) {
    points.push(...track.pitSamples.slice(0, 14).map(horizontal));
    return { label: 'Pit entry', metres: pitEntry, points, pit: true };
  }
  if (service <= horizon) return { label: 'Service bay', metres: service, points, pit: true };
  if (finish <= horizon) return { label: 'Stage finish', metres: finish, points, pit: false };

  const surface = course(0).surface;
  for (let distance = 18; distance < horizon; distance += 12) {
    const a = course(distance);
    const b = course(Math.min(horizon, distance + 35));
    const turn = Math.atan2(b.tx * a.tz - b.tz * a.tx, b.tx * a.tx + b.tz * a.tz);
    if (Math.abs(turn) > .22) {
      const direction = turn > 0 ? 'left' : 'right';
      return { label: (Math.abs(turn) > .48 ? 'Tight ' : 'Bend ') + direction, metres: distance, points, pit: false };
    }
    if (a.surface !== surface) return { label: a.surface[0].toUpperCase() + a.surface.slice(1) + ' ahead', metres: distance, points, pit: false };
  }
  return { label: 'Straight ahead', points, pit: false };
}

export function raceMapCoordinates(bounds: RaceMapLayout['bounds']) {
  const { minX, maxX, minZ, maxZ } = bounds;
  const scale = 82 / Math.max(maxX - minX, maxZ - minZ, 1);
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  return ({ x, z }: RaceMapPoint) => ({ x: 50 + (x - centerX) * scale, y: 50 + (z - centerZ) * scale });
}
