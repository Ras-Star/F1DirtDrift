import assert from 'node:assert/strict';
import test from 'node:test';
import { AI_RIVAL_PROFILES, getCarById } from '../data/cars';
import { TRACKS } from '../data/tracks';
import { DEFAULT_SETTINGS } from '../storage/saveSystem';
import { computeAiInput, createInitialCarPhysics, resolveCarCollisions, stepCarPhysics } from './physics';
import { buildRaceSummary, createInitialRaceRules, pendingClassification, stepRaceRules } from './raceRules';
import { rallyFinishFraction, weekendLayout } from './rallyRoute';
import { compileTrack, getInterpolatedTrackPoint, projectOntoTrack } from './trackMath';
import { getWeekendDay, recordWeekendSession, rivalPitCompound } from './weekend';
import type { Difficulty, TeamWeekend } from '../types/game';

test('Media, team practice and qualifying unlock in order; the reserve can complete all of practice', () => {
  const timing: TeamWeekend = {
    roundIndex: 0, practiceBestMs: null, qualifyingBestMs: null, stops: [], startingCompound: 'hybrid_medium', pace: 'balanced',
  };
  const track = compileTrack(TRACKS[0]);
  const { rules } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 1, 'pro', 'clear');
  const summary = buildRaceSummary('reserve-weekend', rules, track, null);
  assert.equal(getWeekendDay(timing, false), 'media');
  const published = { ...timing, mediaFocus: 'team' as const, mediaPublished: true };
  assert.equal(getWeekendDay(published, false), 'practice');
  assert.equal(getWeekendDay(recordWeekendSession(published, 'reserve_practice', summary), false), 'practice');
  const completed = recordWeekendSession(published, 'reserve_practice', { ...summary, bestLapMs: 94_000 });
  assert.equal(completed.reserveBestMs, 94_000);
  assert.equal(completed.practiceBestMs, null);
  assert.equal(completed.practiceRuns?.[0].driver, 'reserve');
  assert.equal(getWeekendDay(completed, false), 'qualifying');
  assert.equal(getWeekendDay(recordWeekendSession(completed, 'qualifying', summary), false), 'race');
  assert.equal(getWeekendDay({ ...timing, reserveBestMs: 99_000 }, false), 'qualifying', 'prior reserve sessions carry forward');
  assert.equal(getWeekendDay(completed, true), 'race', 'Rally has no circuit qualifying day');
});

test('Formula performance exceeds 300 km/h and rival pace separates across difficulty levels', () => {
  const track = compileTrack(weekendLayout(TRACKS[0], 'world'));
  const stats = getCarById('apex_aero').stats;
  const point = getInterpolatedTrackPoint(track, .009);
  function simulate(difficulty: Difficulty) {
    const car = createInitialCarPhysics(difficulty, false, point.x, point.y, point.z, point.yaw);
    let peak = 0;
    const dt = 1 / 60;
    const compound = 'hybrid_medium';
    let partDamage = { frontWing: 0, suspension: 0, steering: 0 };
    for (let tick = 0; tick < 1200; tick++) {
      const input = computeAiInput(car, [car], {}, track, difficulty, 1, 'clear', false, 0, dt, true,
        { stats, compound, tyreWear: 0, partDamage });
      const result = stepCarPhysics(car, input, 'apex_aero', stats, compound, 0, partDamage, 'clear',
        DEFAULT_SETTINGS.assists, track, dt, track.spec.pitSpeedLimitKmh, true, tick * dt);
      partDamage = result.newDamage;
      peak = Math.max(peak, car.speed * 3.6);
    }
    return { peak, progress: car.lastProj?.s ?? 0 };
  }
  const rookie = simulate('rookie');
  const pro = simulate('pro');
  const legend = simulate('legend');
  assert.ok(legend.peak > 330 && legend.peak < 400, `Legend peak: ${legend.peak.toFixed(1)} km/h`);
  assert.ok(pro.peak > rookie.peak + 25 && legend.peak > pro.peak, `peaks Rookie/Pro/Legend: ${[rookie, pro, legend].map(run => run.peak.toFixed(1)).join('/')}`);
  assert.ok(legend.progress > pro.progress && pro.progress > rookie.progress, 'Difficulty separates sustained on-track pace, not just top speeds');
});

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

test('Short and full championship distances enforce their published service quota at the finish, once per driver', () => {
  for (const [laps, served, expected] of [[3,0,45],[3,1,0],[18,1,45],[40,1,90]]) {
    const track = compileTrack(TRACKS[0]);
    const {rules, physicsCars} = createInitialRaceRules(track,'championship','vanguard','savanna_gold',laps,'pro','clear');
    rules.countdownLights = -1;
    rules.raceElapsedMs = 100000;
    const racer = rules.racers[0];
    Object.assign(racer,{lap:laps,completedLaps:laps-1,splineS:.9997,totalProgress:laps-.0003,
      currentLapStartMs:50000,nextCheckpoint:track.spec.checkpointFractions.length});
    const afterLine = getInterpolatedTrackPoint(track,.0002);
    physicsCars[0].lastProj = projectOntoTrack(track,afterLine.x,afterLine.z);
    rules.pitStopsByRacer[racer.id] = served;
    stepRaceRules(rules,track,physicsCars,1/60,false);
    stepRaceRules(rules,track,physicsCars,1/60,false);
    assert.ok(racer.finished);
    assert.equal(racer.penaltySeconds,expected);
  }
});
