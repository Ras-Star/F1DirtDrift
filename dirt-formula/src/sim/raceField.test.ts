import assert from 'node:assert/strict';
import test from 'node:test';
import { AI_RIVAL_PROFILES, getCarById } from '../data/cars';
import { TRACKS } from '../data/tracks';
import { DEFAULT_SETTINGS } from '../storage/saveSystem';
import { computeAiInput, resolveCarCollisions, stepCarPhysics } from './physics';
import { buildRaceSummary, createInitialRaceRules, pendingClassification, stepRaceRules } from './raceRules';
import { rallyFinishFraction, weekendLayout } from './rallyRoute';
import { compileTrack, getInterpolatedTrackPoint, projectOntoTrack } from './trackMath';
import { rivalPitCompound } from './weekend';

test('A whole field drives a real two-lap race, using each car’s performance and recording every finish', () => {
  const track = compileTrack(TRACKS[0]);
  const { rules, physicsCars } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 2, 'pro', 'clear');
  rules.countdownLights = -1;
  const dt = 1 / 60;
  let frontRivalTopSpeed = 0;
  for (let step = 0; step < 125 / dt; step++) {
    const field = rules.racers.flatMap((racer, index) => racer.finished || racer.retirement ? [] : [{ racer, car: physicsCars[index] }]);
    if (!field.length) break;
    const cars = field.map(({ car }) => car);
    for (const { car, racer } of field) {
      const stats = getCarById(racer.carId).stats;
      const driverSkill = AI_RIVAL_PROFILES.find(({ id }) => id === racer.id)?.pace ?? .93;
      const input = computeAiInput(car, cars, {}, track, 'pro', driverSkill, 'clear', false, 0, dt, true, { ...racer, stats });
      const result = stepCarPhysics(car, input, racer.carId, stats, racer.compound, racer.tyreWear, racer.partDamage,
        'clear', DEFAULT_SETTINGS.assists, track, dt, track.spec.pitSpeedLimitKmh, true, step * dt);
      racer.partDamage = result.newDamage;
      racer.tyreWear = Math.min(1, racer.tyreWear + result.wearDelta);
      if (racer.id === 'ai_1') frontRivalTopSpeed = Math.max(frontRivalTopSpeed, car.speed * 3.6);
    }
    resolveCarCollisions(cars, field.map(({ racer }) => racer.carId), field.map(({ racer }) => racer.partDamage), track);
    stepRaceRules(rules, track, physicsCars, dt, false);
  }
  const summary = buildRaceSummary('field', rules, track, null);
  assert.ok(frontRivalTopSpeed > 250, 'The faster AI chassis reaches sixth-gear road speed');
  assert.ok(summary.classification.every(row => row.classified && row.rawTimeMs && row.bestLapMs));
  assert.equal(new Set(summary.classification.map(({ rawTimeMs }) => rawTimeMs)).size, 6);
  assert.deepEqual(summary.classification.map(({ position }) => position), [1, 2, 3, 4, 5, 6]);
});

test('Circuit and rally finishers still receive measured results beyond the former 12-second cut-off', () => {
  for (const rally of [false, true]) {
    const track = compileTrack(TRACKS[0]);
    const { rules, physicsCars } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold',
      2, 'pro', 'clear', undefined, undefined, undefined, undefined, rally);
    const playerFinish = 50_000;
    const rival = rules.racers[1];
    const player = rules.racers.find(driver => driver.isPlayer)!;
    for (const racer of rules.racers) if (racer !== rival && racer !== player) racer.retirement = 'Test retirement';
    Object.assign(player, { finished: true, rawFinishTimeMs: playerFinish, completedLaps: rally ? 1 : 2, totalProgress: rally ? 1 : 2 });
    rules.countdownLights = -1;
    rules.checkeredFlagMs = rally ? null : playerFinish;
    rules.raceElapsedMs = playerFinish + 18_000;
    assert.equal(pendingClassification(rules, track.totalLength, playerFinish), 1);
    assert.equal(buildRaceSummary('pending', rules, track, null).classification[1].rawTimeMs, null);

    const finish = rally ? rallyFinishFraction(track.spec) : 1;
    Object.assign(rival, { stageReleased: true, splineS: finish - .0003, totalProgress: finish - .0003,
      currentLapStartMs: 35_000, nextCheckpoint: track.spec.checkpointFractions.filter(cp => cp < finish).length });
    const position = getInterpolatedTrackPoint(track, finish + .0002);
    physicsCars[1].lastProj = projectOntoTrack(track, position.x, position.z);
    stepRaceRules(rules, track, physicsCars, 1 / 60, false);

    assert.equal(pendingClassification(rules, track.totalLength, playerFinish), 0);
    const result = buildRaceSummary('measured', rules, track, null).classification[1];
    assert.equal(result.position, 2);
    assert.equal(result.lapsCompleted, 1);
    assert.ok(result.rawTimeMs! > 65_500 && result.rawTimeMs! < 68_100);
    assert.ok(result.bestLapMs! > 30_000);
  }
});

test('Rival weather calls have different thresholds and respect a teammate already committed to pit', () => {
  const common = { wetness: .56, weather: 'rain', teams: 6, current: 'hybrid_medium', dry: 'hybrid_medium',
    wear: .24, lap: 4, totalLaps: 16, lastStopLap: -1, teamBoxBusy: false, damage: 0 } as const;
  assert.equal(rivalPitCompound({ ...common, profile: 'weather', driverOrder: 0 }), 'wet_tread');
  assert.equal(rivalPitCompound({ ...common, profile: 'attack', driverOrder: 5 }), null);
  assert.equal(rivalPitCompound({ ...common, profile: 'weather', driverOrder: 0, teamBoxBusy: true }), null);
  assert.equal(rivalPitCompound({ ...common, profile: 'weather', driverOrder: 0, teamBoxBusy: true, damage: .9 }), 'wet_tread');
});

test('The same starting venue has a longer World layout and progressively longer timed Rally routes', () => {
  const original = compileTrack(TRACKS[0]).totalLength;
  const world = compileTrack(weekendLayout(TRACKS[0], 'world'));
  assert.ok(world.totalLength > original * 1.8);
  const rally = [0, 1, 2].map(index => {
    const stage = compileTrack(weekendLayout(TRACKS[0], 'rally', index));
    return stage.totalLength * rallyFinishFraction(stage.spec);
  });
  assert.ok(rally[1] > rally[0] && rally[2] > rally[1]);
  for (const venue of TRACKS) {
    const compiled = compileTrack(weekendLayout(venue, 'world'));
    for (const endpoint of [compiled.pitSamples[0], compiled.pitSamples.at(-1)!]) {
      const road = projectOntoTrack(compiled, endpoint.x, endpoint.z);
      assert.ok(road.absLateral < road.halfWidth + 2, venue.id + ' pit lane must merge with the circuit');
    }
  }
});
