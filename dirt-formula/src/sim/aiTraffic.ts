import type { CarPhysicsState } from './physics';
import { computeTrackForwardDelta, projectOntoTrack, type CompiledTrack, type TrackProjection } from './trackMath';

const CAR_CLEARANCE = 2.55;
const PASS_WIDTH = 3.45;

export function captureAiTraffic(track: CompiledTrack, cars: readonly CarPhysicsState[]) {
  return cars.map(car => {
    const p = car.lastProj ?? projectOntoTrack(track, car.x, car.z);
    return {
      id: car.id, x: car.x, y: car.y, z: car.z, vx: car.vx, vz: car.vz, s: p.s,
      pit: car.inPitLane, lateral: p.lateralOffset, heightOffset: car.y - p.y, lateralSpeed: car.vx * p.rx + car.vz * p.rz,
      speed: Math.max(0, car.vx * p.tx + car.vz * p.tz), plannedLane: car.aiPass?.lane,
    };
  });
}

type TrafficSnapshot = ReturnType<typeof captureAiTraffic>;
type NearbyCar = Pick<TrafficSnapshot[number], 'id' | 'lateral' | 'speed' | 'plannedLane'> & { ahead: number; predictedLane: number };

export function planAiTraffic(args: {
  car: CarPhysicsState;
  proj: TrackProjection;
  traffic: TrafficSnapshot;
  trackLength: number;
  speed: number;
  gap: number;
  braking: number;
  laneLimit: number;
  mayPass: boolean;
  holdPosition: boolean;
  dt: number;
}): { lane: number; speed: number } {
  const { car, proj, traffic, trackLength, speed, gap, braking, laneLimit, mayPass, holdPosition, dt } = args;
  const lateral = proj.lateralOffset;
  const onGrid = car.aiGridDistance > 0;
  car.aiGridDistance = Math.max(0, car.aiGridDistance - speed * dt);
  const baseLane = onGrid ? car.aiGridLane : car.aiTargetOffset * .48;
  const forwardRange = 22 + speed * 1.6;
  const nearby: NearbyCar[] = [];
  const heightOffset = car.y - proj.y;
  for (const other of traffic) {
    if (other.id === car.id || other.pit || Math.abs(other.heightOffset - heightOffset) > 1.6) continue;
    const ahead = computeTrackForwardDelta(proj.s, other.s) * trackLength;
    if (ahead < -24 || ahead > forwardRange) continue;
    nearby.push({ id: other.id, lateral: other.lateral, speed: other.speed, plannedLane: other.plannedLane, ahead,
      predictedLane: other.lateral + Math.max(-3, Math.min(3, other.lateralSpeed * .55)) });
  }
  const clampLane = (lane: number) => Math.max(-laneLimit, Math.min(laneLimit, lane));
  const laneClear = (lane: number, leadDistance: number) => nearby.every(other => {
    if (other.ahead < -Math.max(9, 6 + (other.speed - speed) * .68) || other.ahead > leadDistance) return true;
    return Math.min(Math.abs(other.lateral - lane), Math.abs(other.predictedLane - lane),
      Math.abs((other.plannedLane ?? other.lateral) - lane)) >= CAR_CLEARANCE;
  });
  const lead = nearby.reduce<NearbyCar | undefined>((nearest, other) => {
    if (other.ahead <= .4 || Math.min(Math.abs(other.lateral - lateral), Math.abs(other.predictedLane - lateral)) >= CAR_CLEARANCE) return nearest;
    return !nearest || other.ahead < nearest.ahead ? other : nearest;
  }, undefined);

  let lane = clampLane(baseLane);
  if (holdPosition || onGrid) {
    car.aiPass = undefined;
    if (holdPosition && !onGrid && lead) lane = clampLane(lateral);
  } else {
    const passing = car.aiPass && nearby.find(other => other.id === car.aiPass?.rival);
    if (!passing || passing.ahead < -12) car.aiPass = undefined;
    if (car.aiPass && Math.abs(car.aiPass.lane) <= laneLimit) {
      lane = car.aiPass.lane;
    } else if (mayPass && lead && speed + 1.5 > lead.speed && lead.ahead < 26 + speed * .58) {
      const options = [lead.lateral - PASS_WIDTH, lead.lateral + PASS_WIDTH]
        .filter(candidate => Math.abs(candidate) <= laneLimit && laneClear(candidate, lead.ahead + 7))
        .sort((a, b) => Math.abs(a - lateral) - Math.abs(b - lateral));
      if (options.length) {
        lane = options[0];
        car.aiPass = { rival: lead.id, lane };
      }
    }
    // Don't cross an occupied lane just to get back to a preferred line.
    if (Math.abs(lane - lateral) > .8 && !laneClear(lane, 8)) lane = clampLane(lateral);
  }

  let safeSpeed = Infinity;
  for (const other of nearby) {
    if (other.ahead <= .4) continue;
    const projectedSelf = lateral + (lane - lateral) * Math.min(1, other.ahead / Math.max(5, speed * .7));
    const separation = Math.min(Math.abs(other.lateral - lateral), Math.abs(other.predictedLane - projectedSelf));
    if (separation >= CAR_CLEARANCE) continue;
    const freeSpace = other.ahead - gap - speed * .23;
    const followSpeed = Math.min(Math.sqrt(other.speed ** 2 + 2 * braking * Math.max(0, freeSpace)),
      Math.max(0, other.speed + freeSpace * (freeSpace < 0 ? 1.15 : .78)));
    safeSpeed = Math.min(safeSpeed, followSpeed);
  }
  // Close-range check for a spun or crossing car; spline position alone doesn't describe a rejoin.
  for (const other of traffic) {
    if (other.id === car.id || other.pit || Math.abs(other.y - car.y) > 1.2) continue;
    const dx = other.x - car.x;
    const dz = other.z - car.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > 16 ** 2 || dx * proj.tx + dz * proj.tz < .6) continue;
    const vx = other.vx - car.vx;
    const vz = other.vz - car.vz;
    const closing = -(dx * vx + dz * vz);
    if (closing <= 0) continue;
    const closest = Math.min(.6, closing / Math.max(1, vx * vx + vz * vz));
    const rightAtContact = (dx + vx * closest) * proj.rx + (dz + vz * closest) * proj.rz;
    const forwardAtContact = (dx + vx * closest) * proj.tx + (dz + vz * closest) * proj.tz;
    if (Math.abs(rightAtContact) < 2.1 && Math.abs(forwardAtContact) < 4.7) {
      safeSpeed = Math.min(safeSpeed, Math.max(0, other.speed + (Math.sqrt(distSq) - 5.3) * .52));
    }
  }
  return { lane, speed: safeSpeed };
}
