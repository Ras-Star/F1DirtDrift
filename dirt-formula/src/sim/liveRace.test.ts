import assert from 'node:assert/strict';
import test from 'node:test';
import { getCarById } from '../data/cars';
import { TRACKS } from '../data/tracks';
import { DEFAULT_SETTINGS } from '../storage/saveSystem';
import { captureAiTraffic, planAiTraffic } from './aiTraffic';
import { CHAMPIONSHIP_AI, createChampionshipGrid } from './championship';
import { combinePlayerInputs } from './controls';
import { computeAiInput, createInitialCarPhysics, resolveCarCollisions, resolveWallAndObstacleConstraints, stepCarPhysics } from './physics';
import { createRaceMap, raceMapCoordinates, raceMapGuidance } from './raceMap';
import { createInitialRaceRules, performManualRecovery, RALLY_START_DISTANCE, stepRaceRules } from './raceRules';
import { rallyFinishFraction, weekendLayout } from './rallyRoute';
import { compileTrack, getInterpolatedTrackPoint, getPitPointAtP, PIT_FAST_LANE_LATERAL, PIT_WALL_TRACK_SIDE_LAT, projectOntoPit, projectOntoTrack, TEAM_SERVICE_LATERAL } from './trackMath';

const DT = 1 / 60;
const NO_DAMAGE = { frontWing: 0, suspension: 0, steering: 0 };
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false };

test('Player input reaches sixth gear and 345 km/h on a World straight without skipping ratios', () => {
  const track = compileTrack(weekendLayout(TRACKS[0], 'world'));
  const start = getInterpolatedTrackPoint(track, .006);
  const car = createInitialCarPhysics('player', true, start.x, start.y, start.z, start.yaw);
  const stats = getCarById('vanguard').stats;
  const input = combinePlayerInputs({
    touchInput: IDLE, tiltSteer: 0, tiltEnabledInRace: false, gamepadInput: IDLE,
    keysHeld: new Set(['KeyW']), touchSensitivity: 1,
  }).input;
  assert.equal(input.throttle, 1);
  stepCarPhysics(car, input, 'vanguard', stats, 'hybrid_medium', 0, NO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, DT, 80, false, 0);
  const gridRpm = car.rpmRatio;
  let peak = 0;
  let shifts = 0;
  for (let tick = 0; tick < 900 && peak < 345; tick++) {
    const proj = car.lastProj ?? projectOntoTrack(track, car.x, car.z);
    const look = getInterpolatedTrackPoint(track, proj.s + (12 + Math.abs(car.speed) * .37) / track.totalLength);
    const direction = Math.atan2(look.x - car.x, look.z - car.z) - car.yaw;
    const lastGear = car.gear;
    input.steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(direction), Math.cos(direction)) * 2.05));
    const result = stepCarPhysics(car, input, 'vanguard', stats, 'hybrid_medium', 0, NO_DAMAGE, 'clear',
      DEFAULT_SETTINGS.assists, track, DT, 80, true, tick * DT);
    assert.equal(result.barrierEvents.length, 0);
    if (tick === 0) assert.ok(gridRpm - car.rpmRatio < .08, 'Revs do not snap to idle at lights-out');
    if (car.gear > lastGear) {
      assert.equal(car.gear, lastGear + 1);
      assert.ok(car.engineLoad < .6, 'The audio input sees the simulated shift cut');
      shifts++;
    }
    peak = Math.max(peak, car.speed * 3.6);
  }
  assert.equal(car.gear, 6);
  assert.equal(shifts, 5);
  assert.ok(peak >= 345, 'Measured player peak: ' + peak.toFixed(1) + ' km/h');
});

test('Loose surfaces slow a car progressively and AI braking does not select reverse', () => {
  const track = compileTrack(weekendLayout(TRACKS[0], 'world'));
  const loose = track.samples.find(point => point.s > .2 && point.s < .7 && point.surface !== 'asphalt')!;
  assert.ok(loose);
  const car = createInitialCarPhysics('rival', false, loose.x, loose.y, loose.z, Math.atan2(loose.tx, loose.tz));
  const stats = getCarById('vanguard').stats;
  Object.assign(car, { gear: 6, manualGear: 6, surface: 'asphalt', speed: 91, vx: loose.tx * 91, vz: loose.tz * 91 });
  stepCarPhysics(car, { ...IDLE, throttle: 1 }, 'vanguard', stats, 'hybrid_medium', 0, NO_DAMAGE, 'clear',
    DEFAULT_SETTINGS.assists, track, DT, 80, true, 0);
  assert.equal(car.surface, loose.surface);
  assert.ok(car.speed < 91 && car.speed > 89, 'Grip and drag change without a hard speed clamp');
  assert.ok(car.engineLoad < .5, 'The audio input reflects an actual power cut above the loose-surface limit');

  Object.assign(car, { speed: .55, vx: loose.tx * .55, vz: loose.tz * .55 });
  for (let tick = 0; tick < 75; tick++) {
    stepCarPhysics(car, { ...IDLE, brake: 1 }, 'vanguard', stats, 'hybrid_medium', 0, NO_DAMAGE, 'clear',
      DEFAULT_SETTINGS.assists, track, DT, 80, true, tick * DT);
  }
  assert.ok(Math.abs(car.speed) < .01);
  assert.notEqual(car.gear, 0);

  for (let tick = 0; tick < 55; tick++) {
    stepCarPhysics(car, { ...IDLE, brake: 1, reverseOnBrake: true }, 'vanguard', stats, 'hybrid_medium', 0, NO_DAMAGE, 'clear',
      DEFAULT_SETTINGS.assists, track, DT, 80, true, tick * DT);
  }
  assert.equal(car.gear, 0, 'A driver can deliberately reverse with the automatic controls');
  assert.ok(car.speed < -1);
});

test('World opening pack holds grid lanes and avoids a contact train', () => {
  const track = compileTrack(weekendLayout(TRACKS[0], 'world'));
  const grid = createChampionshipGrid('world', { name: 'Driver', carId: 'vanguard', liveryId: 'savanna_gold' });
  const { rules, physicsCars } = createInitialRaceRules(track, 'championship', 'vanguard', 'savanna_gold', 2,
    'pro', 'clear', undefined, undefined, undefined, grid);
  rules.countdownLights = -1;
  let carContacts = 0;
  let heavyContacts = 0;
  for (let tick = 0; tick < 28 / DT; tick++) {
    const traffic = captureAiTraffic(track, physicsCars);
    for (const [index, car] of physicsCars.entries()) {
      const racer = rules.racers[index];
      const stats = getCarById(racer.carId).stats;
      const driverPace = CHAMPIONSHIP_AI.find(({ id }) => id === racer.id)?.pace ?? .93;
      const input = computeAiInput(car, physicsCars, {}, track, 'pro', driverPace, 'clear', false, 0, DT, true,
        { ...racer, stats }, traffic);
      const result = stepCarPhysics(car, input, racer.carId, stats, racer.compound, racer.tyreWear, racer.partDamage, 'clear',
        DEFAULT_SETTINGS.assists, track, DT, 80, true, tick * DT);
      racer.partDamage = result.newDamage;
      racer.tyreWear += result.wearDelta;
    }
    const contacts = resolveCarCollisions(physicsCars, rules.racers.map(racer => racer.carId), rules.racers.map(racer => racer.partDamage), track);
    carContacts += contacts.filter(event => event.type === 'car').length;
    heavyContacts += contacts.filter(event => event.type === 'car' && event.severity > .35).length;
    stepRaceRules(rules, track, physicsCars, DT, false);
  }
  assert.equal(heavyContacts, 0);
  assert.ok(carContacts < 8, carContacts + ' car contacts from a 12-car start');
  assert.ok(rules.racers.every(racer => racer.totalProgress > .23), 'Every car gets away, not just the front row');
});

test('AI chooses a clear side and does not switch into a closing car', () => {
  const track = compileTrack(weekendLayout(TRACKS[0], 'world'));
  const s = .05;
  const onRoad = (id: string, gap: number, lateral: number, speed: number) => {
    const point = getInterpolatedTrackPoint(track, s + gap / track.totalLength);
    const car = createInitialCarPhysics(id, false, point.x + point.rx * lateral, point.y, point.z + point.rz * lateral, point.yaw);
    Object.assign(car, { vx: point.tx * speed, vz: point.tz * speed, speed });
    return car;
  };
  const driver = onRoad('driver', 0, 0, 50);
  const leader = onRoad('leader', 25, 0, 27);
  const closing = onRoad('closing', -11, -3.45, 70);
  const plan = (cars: typeof driver[], neutralized = false) => planAiTraffic({
    car: driver, proj: projectOntoTrack(track, driver.x, driver.z), traffic: captureAiTraffic(track, cars),
    trackLength: track.totalLength, speed: 50, gap: 7, braking: 12, laneLimit: 5, mayPass: !neutralized,
    holdPosition: neutralized, dt: DT,
  });
  const pass = plan([driver, leader, closing]);
  assert.ok(pass.lane > 2.9, 'Leaves the closing car its lane');
  assert.ok(pass.speed < 50, 'Slows while moving to the side');
  const hold = plan([driver, leader, closing], true);
  assert.ok(Math.abs(hold.lane) < .2);
  assert.equal(driver.aiPass, undefined);
});

test('The map uses the active championship geometry and draws rally as an open stage', () => {
  const world = compileTrack(weekendLayout(TRACKS[0], 'world'));
  const circuit = createRaceMap(world, false);
  assert.equal(circuit.closed, true);
  assert.ok(circuit.pit.length > 2);
  const mapPosition = raceMapCoordinates(circuit.bounds);
  for (const point of [...circuit.route, ...circuit.pit]) {
    const mapped = mapPosition(point);
    assert.ok(mapped.x >= 9 && mapped.x <= 91 && mapped.y >= 9 && mapped.y <= 91);
  }
  const rally = compileTrack(weekendLayout(TRACKS[0], 'rally', 2));
  const stage = createRaceMap(rally, true);
  const start = getInterpolatedTrackPoint(rally, 1 - RALLY_START_DISTANCE / rally.totalLength);
  const finish = getInterpolatedTrackPoint(rally, rallyFinishFraction(rally.spec));
  assert.equal(stage.closed, false);
  assert.equal(stage.pit.length, 0);
  assert.deepEqual(stage.route[0], { x: start.x, y:start.y, z: start.z });
  assert.deepEqual(stage.route.at(-1), { x: finish.x, y:finish.y, z: finish.z });
  assert.ok(Math.hypot(start.x - finish.x, start.z - finish.z) > 50);
});


test('No pit approach, fast lane or service line hits a fixed obstruction on the 24 circuit layouts', () => {
  for (const spec of TRACKS) for (const mode of [undefined, 'world'] as const) {
    const track = compileTrack(weekendLayout(spec, mode));
    assert.ok(track.pitDivider.some(Boolean));
    for (const [index, exists] of track.pitDivider.entries()) {
      if (!exists) continue;
      const p = (track.pitSamples[index].p + track.pitSamples[index + 1].p) / 2;
      assert.ok(p > .18 && p < .82);
      const at = getPitPointAtP(track, p);
      const road = projectOntoTrack(track, at.x + at.rx * PIT_WALL_TRACK_SIDE_LAT, at.z + at.rz * PIT_WALL_TRACK_SIDE_LAT);
      assert.ok(road.lateralOffset > road.halfWidth, spec.id + ' divider stays beyond the road edge');
    }
    for (let sample = 0; sample <= 50; sample++) {
      const progress = sample / 50;
      const at = getPitPointAtP(track, progress);
      for (const offset of [0, PIT_FAST_LANE_LATERAL, TEAM_SERVICE_LATERAL]) {
        const x = at.x + at.rx * offset, z = at.z + at.rz * offset;
        const car = createInitialCarPhysics('pit-check', true, x, at.y, z, Math.atan2(at.tx, at.tz));
        resolveWallAndObstacleConstraints(car, track, { ...NO_DAMAGE }, []);
        assert.ok(Math.hypot(car.x - x, car.z - z) < .03, [spec.id, mode ?? 'quick', progress, offset].join(' '));
      }
    }
  }
  const rally = compileTrack(weekendLayout(TRACKS[0], 'rally'), undefined, false);
  const bay = getPitPointAtP(rally, .55);
  assert.equal(projectOntoPit(rally, bay.x, bay.z).inPitCorridor, false);
  assert.ok(!rally.pitDivider.some(Boolean));
});

test('Race-map pit guidance uses the physical fork and the assigned box', () => {
  const track = compileTrack(weekendLayout(TRACKS[0], 'world'));
  assert.ok(track.pitEntryS > track.spec.pitEntryS);
  const s = track.pitEntryS - 90 / track.totalLength;
  const guide = raceMapGuidance(track, s, 28, false, true);
  assert.ok(guide.pit);
  assert.equal(guide.label, 'Pit entry');
  assert.ok(Math.abs(guide.metres! - 90) < .01);
  assert.ok(guide.points.length > 18);
  const box = raceMapGuidance(track, s, 12, false, true, { p: .22, boxP: .54, released: false });
  assert.equal(box.label, 'Pit box');
  assert.ok(Math.abs(box.metres! - .32 * track.pitLength) < .01);
});

test('Barrier recovery waits for a gap, then resets the chassis without earning progress or repairs', () => {
  const track = compileTrack(TRACKS[0]);
  const { rules, physicsCars } = createInitialRaceRules(track, 'time_trial', 'vanguard', 'savanna_gold', 2, 'pro', 'clear');
  const car = physicsCars[0], driver = rules.racers[0];
  const ref = .38;
  const base = getInterpolatedTrackPoint(track, ref);
  Object.assign(driver, { splineS: ref, totalProgress: 1 + ref, completedLaps: 1, nextCheckpoint: 2 });
  Object.assign(car, {
    x: base.x + base.rx * 13, z: base.z + base.rz * 13, y: base.y, yaw: base.yaw - Math.PI / 2,
    safeTrackS: ref, offTrack: true, gear: 6, speed: 2, vx: 2, angularVel: 1, stuckTimer: 3,
  });
  driver.partDamage.frontWing = .34;
  const occupied = [0, 8, 18, 34].map(distance => {
    const p = getInterpolatedTrackPoint(track, ref - distance / track.totalLength);
    return createInitialCarPhysics(String(distance), false, p.x, p.y, p.z, p.yaw);
  });
  assert.equal(performManualRecovery(rules, track, driver, car, occupied), false);
  assert.equal(driver.penaltySeconds, 0);
  assert.equal(performManualRecovery(rules, track, driver, car), true);
  assert.ok(Math.abs(driver.splineS - ref) < .01);
  assert.ok(driver.totalProgress <= 1 + ref);
  assert.equal(driver.nextCheckpoint, 2);
  assert.equal(driver.completedLaps, 1);
  assert.equal(driver.partDamage.frontWing, .34);
  assert.equal(driver.penaltySeconds, 5);
  assert.equal(car.speed, 0);
  assert.equal(car.gear, 1);
  assert.equal(car.lastProj?.offTrack, false);
});

test('A stopped automatic car can reverse away from a pit wall without launching backward', () => {
  const track = compileTrack(TRACKS[0]);
  const at = getPitPointAtP(track, .5);
  const car = createInitialCarPhysics('pinned', true, at.x - at.rx * 2.55, at.y, at.z - at.rz * 2.55,
    Math.atan2(-at.rx, -at.rz));
  const start = projectOntoPit(track, car.x, car.z).lateralOffset;
  for (let tick = 0; tick < 80; tick++) {
    stepCarPhysics(car, { ...IDLE, brake: 1, reverseOnBrake: true }, 'vanguard', getCarById('vanguard').stats,
      'hybrid_medium', 0, NO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, DT, 80, true, tick * DT);
  }
  assert.equal(car.gear, 0);
  assert.ok(car.inPitLane && car.speed >= -3.7);
  assert.ok(car.lastPitProj!.lateralOffset > start + 1.25);
});
