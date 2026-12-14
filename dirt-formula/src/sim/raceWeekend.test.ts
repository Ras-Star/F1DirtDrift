import { illegalNeutralizationPass, startNeutralization } from './raceNeutralization';
import { RALLY_SERVICE_S, RALLY_SERVICE_SECONDS, rallyFinishFraction } from './rallyRoute';
import { saveDisciplineSettings, settingsForDiscipline } from '../storage/saveSystem';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../data/tracks';
import { createChampionshipGrid } from './championship';
import { getCarById } from '../data/cars';
import { normalizeDriverName } from '../data/driverProfile';
import { applyRaceRewardToSave, createDefaultSaveData, loadSaveData, purchaseCar, setDriverName } from '../storage/saveSystem';
import { computeAiInput, computeEffectiveGrip, createInitialCarPhysics, resolveCarCollisions, resolveWallAndObstacleConstraints } from './physics';
import { RaceTiming } from './raceTiming';
import { buildRaceSummary, createInitialRaceRules, advanceFormation, getSortedStandings, RALLY_FINISH_S, stepRaceRules } from './raceRules';
import { sampleSessionConditions } from './sessionConditions';
import { BARRIER_INNER_OFFSET, CAR_HULL_RADIUS, compileTrack, getInterpolatedTrackPoint, getPitPointAtP, projectOntoPit, projectOntoTrack, PIT_FAST_LANE_LATERAL, TEAM_SERVICE_LATERAL } from './trackMath';
import { aggregateRallyWeekendResult, recordRallyStageTimes } from './weekend';

const track = compileTrack(TRACKS[0]);

test('Formation completes one full lap at controlled speed and stops on the grid', () => {
  let state = { distance: 0, speed: 0 };
  for (let n = 0; n < 14_000 && state.distance < track.totalLength; n++) {
    const next = advanceFormation(state.distance, state.speed, track.totalLength, 1 / 60);
    assert.ok(next.distance >= state.distance && next.speed <= 23);
    state = next;
  }
  assert.equal(state.distance, track.totalLength);
  assert.equal(state.speed, 0);
});

test('Six-car rally stages start in road order and the Power Stage rewards the fastest five', () => {
  const grid = createChampionshipGrid('club', { name: 'Driver', carId: 'terra_raid', liveryId: 'crimson_rift' });
  assert.ok(grid.every(({ carId }) => getCarById(carId).cockpit.defaultWheelType === 'rally'));
  const { rules } = createInitialRaceRules(track, 'championship', 'terra_raid', 'crimson_rift', 1, 'pro', 'clear', undefined, undefined, 'Driver', grid, true);
  assert.equal(rules.rallyStage, true);
  assert.deepEqual(rules.racers.map((racer) => racer.stageStartOffsetMs), [0, 2000, 4000, 6000, 8000, 10000]);
  rules.countdownLights = 3;
  rules.countdownTimer = 1.5;
  stepRaceRules(rules, track, [], 0.016, true);
  assert.equal(rules.racers.find((racer) => racer.isPlayer)?.penaltySeconds, 0, 'A stage marshal release is not a standing-start false start');
  rules.rallyPowerStage = true;
  rules.racers.forEach((racer, index) => {
    racer.finished = true;
    racer.completedLaps = 1;
    racer.rawFinishTimeMs = (index + 1) * 1000;
  });
  const summary = buildRaceSummary('power-stage-test', rules, track, null);
  assert.deepEqual(summary.classification.map(({ points }) => points), [30, 21, 18, 14, 11, 8]);
});

test('Rally crews finish at the separate stage gate on their own clock', () => {
  const grid = createChampionshipGrid('club', { name: 'Driver', carId: 'terra_raid', liveryId: 'crimson_rift' });
  const { rules, physicsCars } = createInitialRaceRules(track, 'championship', 'terra_raid', 'crimson_rift',
    1, 'pro', 'clear', undefined, undefined, 'Driver', grid, true);
  rules.countdownLights = -1;
  rules.raceElapsedMs = 54_000;
  const index = rules.racers.findIndex(racer => racer.isPlayer);
  const racer = rules.racers[index];
  const car = physicsCars[index];
  racer.splineS = RALLY_FINISH_S - .0005;
  racer.totalProgress = racer.splineS;
  racer.nextCheckpoint = track.spec.checkpointFractions.filter(s => s < RALLY_FINISH_S).length;
  const gate = getInterpolatedTrackPoint(track, RALLY_FINISH_S + .001);
  car.lastProj = projectOntoTrack(track, gate.x, gate.z);
  stepRaceRules(rules, track, physicsCars, 1 / 60, false);
  assert.equal(racer.finished, false, 'Stage clock does not start before marshal release');
  racer.stageReleased = true;
  assert.equal(stepRaceRules(rules, track, physicsCars, 1 / 60, false).playerFinishedJustNow, true);
  assert.ok(racer.rawFinishTimeMs && Math.abs(racer.rawFinishTimeMs - (54_000 - (racer.stageStartOffsetMs ?? 0))) < 50);
});

test('Three stage clocks combine for the rally classification and the Power Stage adds its own points', () => {
  const grid = createChampionshipGrid('club', { name: 'Driver', carId: 'terra_raid', liveryId: 'crimson_rift' });
  const runStage = (times: number[], powerStage = false) => {
    const { rules } = createInitialRaceRules(track, 'championship', 'terra_raid', 'crimson_rift', 1, 'pro', 'clear', undefined, undefined, 'Driver', grid, true);
    rules.rallyPowerStage = powerStage;
    rules.raceElapsedMs = 90_000;
    rules.racers.forEach((racer, index) => { racer.finished = true; racer.completedLaps = 1; racer.rawFinishTimeMs = times[index]; });
    return buildRaceSummary('rally-stage', rules, track, null);
  };
  let times = recordRallyStageTimes(undefined, runStage([1000, 2000, 3000, 4000, 5000, 6000]));
  times = recordRallyStageTimes(times, runStage([6000, 5000, 4000, 3000, 2000, 1000]));
  const finalStage = runStage([3000, 2000, 1000, 6000, 5000, 4000], true);
  times = recordRallyStageTimes(times, finalStage);
  const result = aggregateRallyWeekendResult(finalStage, times);
  const player = result.classification.find(({ isPlayer }) => isPlayer)!;
  assert.equal(player.rawTimeMs, 11_000);
  assert.equal(player.position, 4);
  assert.equal(player.points, 14);
  assert.equal(result.powerStage, true);
});

test('Three rally stage times aggregate before event points and final-stage bonus points', () => {
  const grid = createChampionshipGrid('club', { name: 'Driver', carId: 'terra_raid', liveryId: 'crimson_rift' });
  const makeStage = (times: number[], powerStage = false) => {
    const { rules } = createInitialRaceRules(track, 'championship', 'terra_raid', 'crimson_rift', 1, 'pro', 'clear', undefined, undefined, 'Driver', grid, true);
    rules.rallyPowerStage = powerStage;
    rules.raceElapsedMs = 90000;
    rules.racers.forEach((racer, index) => {
      racer.finished = true;
      racer.completedLaps = 1;
      racer.rawFinishTimeMs = times[index];
    });
    return buildRaceSummary('stage-run', rules, track, null);
  };
  let times = recordRallyStageTimes(undefined, makeStage([1000, 2000, 3000, 4000, 5000, 6000]));
  times = recordRallyStageTimes(times, makeStage([6000, 5000, 4000, 3000, 2000, 1000]));
  const finalStage = makeStage([3000, 2000, 1000, 6000, 5000, 4000], true);
  times = recordRallyStageTimes(times, finalStage);
  const result = aggregateRallyWeekendResult(finalStage, times);
  const player = result.classification.find(({ isPlayer }) => isPlayer)!;
  assert.equal(player.rawTimeMs, 11000);
  assert.equal(player.position, 4);
  assert.equal(player.points, 14, 'overall result plus fourth-place Power Stage bonus');
  assert.equal(result.rallyStage, true);
  assert.equal(result.powerStage, true);
});

test('A driver name survives save reload and appears in timed race results', () => {
  assert.equal(loadSaveData({ getItem: () => '{"version":1}' }).driverName, 'YOU');
  assert.equal(normalizeDriverName(' \t\n '), 'YOU');
  assert.equal(normalizeDriverName('a'.repeat(60)), 'a'.repeat(24));
  const save = setDriverName(createDefaultSaveData(), '  Amara   Njeri  ');
  const reloaded = loadSaveData({ getItem: () => JSON.stringify(save) });
  const { rules } = createInitialRaceRules(
    track, 'quick_race', 'vanguard', 'savanna_gold', 2, 'pro', 'clear', undefined, undefined, reloaded.driverName
  );
  assert.equal(reloaded.driverName, 'Amara Njeri');
  assert.equal(buildRaceSummary('name-test', rules, track, null).classification.find(row => row.isPlayer)?.name, 'Amara Njeri');
  assert.equal(setDriverName(reloaded, '').driverName, 'YOU');
});

test('Shallow barrier contact retains forward speed, turns the nose inward and does not damage the wing', () => {
  const point = getInterpolatedTrackPoint(track, 0.08);
  const wallDistance = point.width * 0.5 + BARRIER_INNER_OFFSET - CAR_HULL_RADIUS + 0.16;
  const yaw = Math.atan2(point.tx - point.rx * 0.21, point.tz - point.rz * 0.21);
  const car = createInitialCarPhysics('driver', true, point.x - point.rx * wallDistance, point.y, point.z - point.rz * wallDistance, yaw);
  car.vx = point.tx * 33 - point.rx * 3.4;
  car.vz = point.tz * 33 - point.rz * 3.4;
  const damage = { frontWing: 0, suspension: 0, steering: 0 };
  resolveWallAndObstacleConstraints(car, track, damage, []);
  const forward = point.tx * car.vx + point.tz * car.vz;
  const rotationIntoTrack = car.angularVel * (Math.cos(yaw) * point.rx - Math.sin(yaw) * point.rz);
  assert.ok(forward > 31 && forward <= 33.1, `unexpected forward speed ${forward}`);
  assert.ok(rotationIntoTrack > 0.05, 'nose contact should turn the car away from the wall');
  assert.deepEqual(damage, { frontWing: 0, suspension: 0, steering: 0 });
});

test('A rear-first hit into a barrier damages the chassis without taking out the front wing', () => {
  const point = getInterpolatedTrackPoint(track, 0.08);
  const wallDistance = point.width * 0.5 + BARRIER_INNER_OFFSET - CAR_HULL_RADIUS - 1;
  const car = createInitialCarPhysics('driver', true, point.x - point.rx * wallDistance, point.y, point.z - point.rz * wallDistance, Math.atan2(point.rx, point.rz));
  car.vx = -point.rx * 24;
  car.vz = -point.rz * 24;
  const damage = { frontWing: 0, suspension: 0, steering: 0 };
  resolveWallAndObstacleConstraints(car, track, damage, []);
  assert.equal(damage.frontWing, 0);
  assert.ok(damage.suspension > 0);
  assert.ok(Math.hypot(car.vx, car.vz) < 6);
});

test('Live race gaps use common timing gates and remain unchanged by a timing correction', () => {
  const { rules } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 3, 'pro', 'clear');
  const [leader, following] = rules.racers;
  const timing = new RaceTiming(1800);
  leader.totalProgress = -0.01;
  following.totalProgress = -0.02;
  timing.record([leader, following], 0);
  leader.totalProgress = 0.03;
  following.totalProgress = 0.01;
  timing.record([leader, following], 4000);
  leader.totalProgress = 0.04;
  following.totalProgress = 0.02;
  timing.record([leader, following], 5000);
  const rows = timing.standings([leader, following]);
  assert.equal(rows[1].gapMs, 2000);
  following.wrongWay = true;
  following.totalProgress = 0.03;
  timing.record([leader, following], 6000);
  assert.equal(timing.standings([leader, following])[1].gapMs, 2000);
  leader.totalProgress = 1.2;
  assert.equal(timing.standings([leader, following])[1].lapsBehind, 1);
});

test('Changing conditions forecast rain, develop grip loss progressively and keep the track wet after rain', () => {
  const spec = TRACKS[0];
  const sample = (time: number) => sampleSessionConditions(spec, 'auto', 'cycle', time);
  assert.equal(sample(0).forecast?.weather, 'rain');
  assert.equal(sample(28).weather, 'rain');
  assert.equal(sample(28).wetness, 0);
  assert.ok(sample(40).wetness > 0 && sample(40).wetness < 1);
  assert.equal(sample(50).wetness, 1);
  assert.equal(sample(83).weather, 'clear');
  assert.ok(sample(83).wetness > 0.9);
  assert.equal(sample(170).lightLabel, 'Night');
  assert.equal(sample(170).wetness, 0);
  assert.equal(sampleSessionConditions(spec, 'auto', 'day', 50, false).weather, 'clear');
  const stats = getCarById('vanguard').stats;
  const grip = (wetness: number) => computeEffectiveGrip(stats, 'asphalt', 'hybrid_medium', 'clear', 0, 0, false, 30, undefined, wetness);
  assert.ok(grip(0) > grip(0.5) && grip(0.5) > grip(1));
});

test('An AI driver brakes behind traffic and leaves space for an alongside car', () => {
  const point = getInterpolatedTrackPoint(track, 0.08);
  const ai = createInitialCarPhysics('driver', false, point.x, point.y, point.z, point.yaw);
  ai.vx = point.tx * 30;
  ai.vz = point.tz * 30;
  const rival = createInitialCarPhysics('stationary', false, point.x + point.tx * 12, point.y, point.z + point.tz * 12, point.yaw);
  const clear = computeAiInput(ai, [ai], {}, track, 'pro', 1, 'clear', false);
  const traffic = computeAiInput(ai, [ai, rival], {}, track, 'pro', 1, 'clear', false);
  assert.ok(clear.throttle > 0.3 && clear.brake === 0);
  assert.ok(traffic.brake > 0.5 && traffic.throttle === 0);
  assert.ok(Math.abs(ai.aiLineOffset) < 0.6, 'a pass should begin progressively');
});

test('Cars on different levels do not collide, and unfinished rivals get no invented result time or points', () => {
  const a = createInitialCarPhysics('a', true, 0, 0, 0, 0);
  const b = createInitialCarPhysics('b', false, 0, 4, 2, 0);
  a.vz = 40;
  assert.deepEqual(resolveCarCollisions([a, b], ['vanguard', 'vanguard'], []), []);
  assert.equal(a.vz, 40);
  const { rules } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 2, 'pro', 'clear');
  const player = rules.racers.find(racer => racer.isPlayer)!;
  player.finished = true;
  player.rawFinishTimeMs = 50000;
  player.totalProgress = 2;
  rules.raceElapsedMs = 62000;
  const result = buildRaceSummary('finish', rules, track, null);
  assert.equal(getSortedStandings(rules.racers)[0], player);
  assert.equal(result.classification[0].rawTimeMs, 50000);
  assert.ok(result.classification.slice(1).every(row => !row.finished && row.points === 0));
});

test('Rally gifts require clean competitive podiums and grant cars and liveries once without spending credits', () => {
  const { rules } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 2, 'pro', 'clear');
  const player = rules.racers.find(racer => racer.isPlayer)!;
  Object.assign(player, { finished: true, rawFinishTimeMs: 100000, bestLapMs: 48000, totalProgress: 2 });
  const result = buildRaceSummary('podium-1', rules, track, null);
  let save = createDefaultSaveData();
  assert.equal(purchaseCar(save, 'rift_scout').ok, false);
  save = applyRaceRewardToSave(save, { ...result, mode: 'free_run', raceId: 'solo' }).save;
  save = applyRaceRewardToSave(save, { ...result, cleanRace: false, raceId: 'penalized' }).save;
  assert.equal(save.rallyProgress?.cleanPodiums, 0);
  save = applyRaceRewardToSave(save, result).save;
  assert.deepEqual(applyRaceRewardToSave(save, result).giftCarIds, []);
  const scout = applyRaceRewardToSave(save, { ...result, raceId: 'podium-2' });
  assert.deepEqual(scout.giftCarIds, ['rift_scout']);
  assert.equal(scout.save.credits, save.credits + result.creditsEarned);
  assert.ok(scout.save.ownedLiveryIds.includes('rift_works'));
  save = scout.save;
  for (const [index, spec] of TRACKS.slice(1, 4).entries()) {
    save = applyRaceRewardToSave(save, { ...result, raceId: `distinct-${index}`, trackId: spec.id }).save;
  }
  assert.ok(save.ownedCarIds.includes('storm_raid'));
  assert.ok(save.ownedLiveryIds.includes('storm_works'));
});

test('Rally service requires a requested stop in the marked bay and consumes stage time', () => {
  const grid = createChampionshipGrid('club', { name: 'Driver', carId: 'terra_raid', liveryId: 'crimson_rift' });
  const {rules, physicsCars} = createInitialRaceRules(track, 'championship', 'terra_raid', 'crimson_rift',
    1, 'pro', 'clear', undefined, undefined, 'Driver', grid, true);
  const index = rules.racers.findIndex(driver => driver.isPlayer);
  const racer = rules.racers[index];
  const car = physicsCars[index];
  rules.countdownLights = -1;
  racer.stageReleased = true;
  racer.pitStatus = 'requested';
  racer.splineS = RALLY_SERVICE_S;
  racer.totalProgress = RALLY_SERVICE_S;
  racer.tyreWear = .7;
  racer.pitTargetCompound = 'wet_tread';
  const bay = getInterpolatedTrackPoint(track, RALLY_SERVICE_S);
  car.lastProj = projectOntoTrack(track, bay.x, bay.z);
  assert.equal(stepRaceRules(rules, track, physicsCars, 1 / 60, false).pitEvent, null);
  car.lastProj = projectOntoTrack(track, bay.x - bay.rx * bay.width * .40, bay.z - bay.rz * bay.width * .40);
  car.speed = 6;
  assert.equal(stepRaceRules(rules, track, physicsCars, 1 / 60, false).pitEvent, null);
  car.speed = 0;
  assert.equal(stepRaceRules(rules, track, physicsCars, 1 / 60, false).pitEvent, 'servicing');
  const before = rules.raceElapsedMs;
  assert.equal(stepRaceRules(rules, track, physicsCars, RALLY_SERVICE_SECONDS, false).pitEvent, 'released');
  assert.equal(rules.raceElapsedMs - before, RALLY_SERVICE_SECONDS * 1000);
  assert.equal(racer.compound, 'wet_tread');
  assert.equal(racer.tyreWear, 0);
  assert.equal(rules.pitStopsByRacer[racer.id], 1);
});

test('Safety phases distinguish severe incidents and exempt legitimate pit lane passes', () => {
  const {rules, physicsCars} = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 3, 'pro', 'clear');
  const [leader, follower] = rules.racers;
  const period = startNeutralization(.95, 2000, rules.racers, track.totalLength);
  assert.equal(period.kind, 'physical');
  assert.equal(startNeutralization(.75, 2000, rules.racers, track.totalLength).kind, 'virtual');
  leader.totalProgress = .44;
  follower.totalProgress = .46;
  physicsCars[0].speed = 20;
  assert.equal(illegalNeutralizationPass(period, follower, rules.racers, physicsCars, track.totalLength), true);
  physicsCars[0].inPitCorridor = true;
  assert.equal(illegalNeutralizationPass(period, follower, rules.racers, physicsCars, track.totalLength), false);
});

test('Rally transmission changes do not alter Formula and survive saved settings', () => {
  const save = createDefaultSaveData();
  const next = saveDisciplineSettings(save, 'terra_raid', { ...save.settings, transmission: 'manual' });
  const restored = loadSaveData({ getItem: () => JSON.stringify(next) });
  assert.equal(settingsForDiscipline(restored, 'terra_raid').transmission, 'manual');
  assert.equal(settingsForDiscipline(restored, 'vanguard').transmission, 'automatic');
  assert.ok(new Set(TRACKS.map(rallyFinishFraction)).size > 4);
});

test('Team service bays are clear of the pit fast lane', () => {
  const p = .44;
  const bay = getPitPointAtP(track, p);
  const parked = projectOntoPit(track, bay.x + bay.rx * TEAM_SERVICE_LATERAL, bay.z + bay.rz * TEAM_SERVICE_LATERAL, p);
  const passing = projectOntoPit(track, bay.x + bay.rx * PIT_FAST_LANE_LATERAL, bay.z + bay.rz * PIT_FAST_LANE_LATERAL, p);
  assert.equal(parked.inPitBox, true);
  assert.equal(passing.inPitLane, true);
  assert.equal(passing.inPitBox, false);
});
