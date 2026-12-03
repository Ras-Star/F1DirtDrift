import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../data/tracks';
import { getCarById } from '../data/cars';
import { normalizeDriverName } from '../data/driverProfile';
import { applyRaceRewardToSave, createDefaultSaveData, loadSaveData, purchaseCar, setDriverName } from '../storage/saveSystem';
import { computeAiInput, computeEffectiveGrip, createInitialCarPhysics, resolveCarCollisions, resolveWallAndObstacleConstraints } from './physics';
import { RaceTiming } from './raceTiming';
import { buildRaceSummary, createInitialRaceRules, getSortedStandings } from './raceRules';
import { sampleSessionConditions } from './sessionConditions';
import { BARRIER_INNER_OFFSET, CAR_HULL_RADIUS, compileTrack, getInterpolatedTrackPoint } from './trackMath';

const track = compileTrack(TRACKS[0]);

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
