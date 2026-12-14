import type { RaceIncident, RacerRaceState } from '../types/game';
import type { CarPhysicsState, CollisionEvent } from './physics';

const YELLOW_MS = 6200;
export function isUnderLocalYellow(incidents: RaceIncident[], progress: number, timeMs: number): boolean {
  return incidents.some((incident) => {
    const distance = (incident.s - progress + 1) % 1;
    return timeMs - incident.timeMs < YELLOW_MS && (distance < 0.10 || distance > 0.989);
  });
}

export function collectRaceIncidents(
  history: RaceIncident[], racers: RacerRaceState[], cars: CarPhysicsState[], collisions: CollisionEvent[], timeMs: number
): RaceIncident | undefined {
  let first: RaceIncident | undefined;
  function record(racer: RacerRaceState, kind: RaceIncident['kind'], other?: RacerRaceState, collision?: CollisionEvent) {
    const drivers = other ? [racer.name, other.name].sort() : [racer.name];
    if (history.some((event) => timeMs - event.timeMs < 8500 &&
        event.drivers.length === drivers.length && drivers.every((name) => event.drivers.includes(name)))) return;
    const event: RaceIncident = { lap: racer.lap, timeMs, s: racer.splineS, drivers, kind,
      driverIds: other ? [racer.id, other.id] : [racer.id], severity: collision?.severity,
      responsibleId: collision?.responsibleId, unsafeRejoinId: collision?.unsafeRejoinId };
    history.push(event);
    if (history.length > 48) history.shift();
    if (!first || (event.severity ?? 0) > (first.severity ?? 0)) first = event;
  }

  for (const collision of collisions) {
    if (collision.severity < (collision.type === 'car' ? 0.35 : 0.47)) continue;
    const racer = racers.find((driver) => driver.id === collision.carAId && !driver.finished);
    if (!racer) continue;
    record(racer, collision.type === 'car' ? 'contact' : 'impact',
      racers.find((driver) => driver.id === collision.carBId), collision);
  }
  for (let index = 0; index < cars.length; index++) {
    const car = cars[index];
    const driver = racers[index];
    if (driver && !driver.finished && !driver.retirement && Math.abs(car.slipAngle) > 1.05 &&
        Math.abs(car.angularVel) > 1.75 && Math.hypot(car.vx, car.vz) > 11) record(driver, 'spin');
  }
  return first;
}
