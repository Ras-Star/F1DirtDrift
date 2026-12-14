import type { RacerRaceState } from '../types/game';
import type { CarPhysicsState } from './physics';

export interface RaceNeutralization {
  kind: 'virtual' | 'physical';
  untilMs: number;
  restartLap: number | null;
  order: string[];
  passed: Set<string>;
  carProgress: number;
}

export function startNeutralization(severity: number, raceElapsedMs: number, order: RacerRaceState[], length: number): RaceNeutralization {
  return {
    kind: severity >= .88 ? 'physical' : 'virtual',
    untilMs: raceElapsedMs + (severity >= .88 ? 20_000 : 12_000),
    restartLap: null,
    order: order.filter(driver => !driver.retirement && !driver.finished).map(driver => driver.id),
    passed: new Set(),
    carProgress: (order[0]?.totalProgress ?? 0) + 45 / length,
  };
}

export function neutralizedSpeed(period: RaceNeutralization, racer: RacerRaceState, racers: RacerRaceState[],
  cars: CarPhysicsState[], length: number, wet: boolean): number {
  const cap = period.kind === 'physical' ? (wet ? 17 : 21) : (wet ? 22 : 27);
  const index = period.order.indexOf(racer.id);
  for (let i = index - 1; i >= 0; i--) {
    const aheadIndex = racers.findIndex(item => item.id === period.order[i] && !item.finished && !item.retirement);
    const ahead = racers[aheadIndex];
    const car = cars[aheadIndex];
    if (!ahead || !car || car.inPitCorridor || ahead.wrongWay || ahead.offTrack || Math.abs(car.speed) < 2) continue;
    const gap = (ahead.totalProgress - racer.totalProgress) * length;
    // Let the driver return the place without stopping the entire field.
    if (gap < -7) continue;
    return Math.min(cap, Math.max(5, Math.abs(car.speed) + (gap - 13) * .85));
  }
  if (period.kind === 'physical' && period.restartLap === null) {
    return Math.min(cap, Math.max(5, (period.carProgress - racer.totalProgress) * length - 16));
  }
  return cap;
}

export function illegalNeutralizationPass(period: RaceNeutralization, racer: RacerRaceState, racers: RacerRaceState[], cars: CarPhysicsState[], length: number): boolean {
  const player = cars[racers.indexOf(racer)];
  const index = period.order.indexOf(racer.id);
  if (!player || player.inPitCorridor || index <= 0 || racer.offTrack) return false;
  return period.order.slice(0, index).some((id) => {
    const aheadIndex = racers.findIndex(item => item.id === id);
    const ahead = racers[aheadIndex];
    const car = cars[aheadIndex];
    return ahead && car && !ahead.retirement && !ahead.finished && !ahead.offTrack &&
      !ahead.wrongWay && !car.inPitCorridor && Math.abs(car.speed) > 4 &&
      (racer.totalProgress - ahead.totalProgress) * length > 8;
  });
}
