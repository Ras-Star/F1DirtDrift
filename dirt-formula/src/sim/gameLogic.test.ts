import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../data/tracks';
import { CARS, LIVERIES, UPGRADES, computeEffectiveCarStats, getCarById } from '../data/cars';
import {
  compileTrack,
  getInterpolatedTrackPoint,
  getPitPointAtP,
  projectOntoPit,
  projectOntoTrack,
} from './trackMath';
import {
  CollisionEvent,
  computeAiInput,
  computeEffectiveGrip,
  createInitialCarPhysics,
  evaluateModeAssist,
  resolveCarCollisions,
  resolveWallAndObstacleConstraints,
  shiftCarGear,
  stepCarPhysics,
} from './physics';
import {
  combinePlayerInputs,
  extractTiltDegreesFromValues,
  mapTouchWheelOffsetToSteer,
} from './controls';
import {
  buildRaceSummary,
  createInitialRaceRules,
  performManualRecovery,
  resetHybridPracticeRun,
  stepRaceRules,
} from './raceRules';
import {
  applyRaceRewardToSave,
  createDefaultSaveData,
  DEFAULT_IN_CAR_SETTINGS,
  DEFAULT_SETTINGS,
  equipSteeringWheelForCar,
  equipUpgradeForCar,
  getCameraForCar,
  getEquippedForCar,
  loadSaveData,
  loadSaveDataWithStatus,
  purchaseCar,
  purchaseUpgrade,
  recordBestTimeTrialLap,
  resetInCarCameraSettings,
  saveActiveChampionship,
  setCameraForCar,
  updateLastRaceSetup,
} from '../storage/saveSystem';
import { PartDamage, PitStatus } from '../types/game';

const ZERO_DAMAGE: PartDamage = { frontWing: 0, suspension: 0, steering: 0 };

test('All 24 circuits compile smoothly (>1500m) with connected pit corridor, box, and exit', () => {
  assert.equal(TRACKS.length, 24);
  for (const spec of TRACKS) {
    const compiled = compileTrack(spec);
    assert.ok(compiled.totalLength > 1500, `${spec.id} length (${compiled.totalLength.toFixed(0)}m) should exceed 1500m`);
    assert.equal(compiled.samples.length, 420);

    const pitProj = projectOntoPit(compiled, compiled.pitBoxPos.x, compiled.pitBoxPos.z);
    assert.equal(pitProj.inPitBox, true, `${spec.id} pitBoxPos should be inside pit box`);
    assert.equal(pitProj.inPitLane, true, `${spec.id} pitBoxPos should be inside pit lane`);

    // Verify pit entry & pit exit connect seamlessly to track corridor (within halfWidth + 5m)
    const entryTrackProj = projectOntoTrack(
      compiled,
      compiled.pitSamples[0].x,
      compiled.pitSamples[0].z
    );
    const exitTrackProj = projectOntoTrack(
      compiled,
      compiled.pitSamples[compiled.pitSamples.length - 1].x,
      compiled.pitSamples[compiled.pitSamples.length - 1].z
    );
    assert.ok(
      entryTrackProj.absLateral <= entryTrackProj.halfWidth + 5.5,
      `${spec.id} pit entry must connect smoothly to track`
    );
    assert.ok(
      exitTrackProj.absLateral <= exitTrackProj.halfWidth + 5.5,
      `${spec.id} pit exit must connect smoothly to track`
    );
  }
});

test('Asphalt, gravel, dirt, and mud produce distinct effective grip values and part damage degrades handling', () => {
  const stats = CARS[0].stats;
  const gAsphalt = computeEffectiveGrip(stats, 'asphalt', 'hybrid_medium', 'clear', 0, 0, false, 30, ZERO_DAMAGE);
  const gDirt = computeEffectiveGrip(stats, 'dirt', 'hybrid_medium', 'clear', 0, 0, false, 30, ZERO_DAMAGE);
  const gGravel = computeEffectiveGrip(stats, 'gravel', 'hybrid_medium', 'clear', 0, 0, false, 30, ZERO_DAMAGE);
  const gMud = computeEffectiveGrip(stats, 'mud', 'hybrid_medium', 'clear', 0, 0, false, 30, ZERO_DAMAGE);

  assert.ok(gAsphalt > gDirt, 'Asphalt grip must exceed dirt');
  assert.ok(gDirt > gGravel, 'Dirt grip must exceed gravel');
  assert.ok(gGravel > gMud, 'Gravel grip must exceed mud');

  const gRain = computeEffectiveGrip(stats, 'asphalt', 'hybrid_medium', 'rain', 0, 0, false, 30, ZERO_DAMAGE);
  assert.ok(gRain < gAsphalt, 'Rain must reduce dry-tyre asphalt grip');

  const gWetTreadRain = computeEffectiveGrip(stats, 'asphalt', 'wet_tread', 'rain', 0, 0, false, 30, ZERO_DAMAGE);
  assert.ok(gWetTreadRain > gRain, 'Wet tread must outperform medium tyres in rain');

  // Front wing damage cuts high-speed aero grip
  const gWingDamaged = computeEffectiveGrip(stats, 'asphalt', 'hybrid_medium', 'clear', 0, 0, false, 55, {
    frontWing: 0.85,
    suspension: 0,
    steering: 0,
  });
  const gWingFresh = computeEffectiveGrip(stats, 'asphalt', 'hybrid_medium', 'clear', 0, 0, false, 55, ZERO_DAMAGE);
  assert.ok(gWingDamaged < gWingFresh, 'Damaged front wing must reduce high-speed aero grip');
});

test('Car upgrades expose real positive and negative trade-offs and drift ignores off-track spins', () => {
  assert.equal(new Set(LIVERIES.map(({ id }) => id)).size, LIVERIES.length, 'livery IDs must be unique for shop selection');
  for (const up of UPGRADES) {
    const vals = Object.values(up.deltas).filter((v): v is number => typeof v === 'number');
    assert.ok(vals.some((v) => v > 0), `${up.id} must have at least one positive stat delta`);
    assert.ok(vals.some((v) => v < 0), `${up.id} must have at least one negative trade-off delta`);
  }

  const track = compileTrack(TRACKS[0]);
  const car = createInitialCarPhysics(
    'player',
    true,
    track.samples[0].x,
    track.samples[0].y,
    track.samples[0].z,
    Math.atan2(track.samples[0].tx, track.samples[0].tz)
  );
  const baseStats = computeEffectiveCarStats('vanguard');
  const upgradedStats = computeEffectiveCarStats('vanguard', {
    liveryId: 'savanna_gold',
    tyresUpgradeId: 'tyre_rally_pro_2',
    suspensionUpgradeId: null,
    aeroUpgradeId: null,
    powertrainUpgradeId: 'power_hybrid_2',
  });
  assert.ok(upgradedStats.looseGrip > baseStats.looseGrip);
  assert.ok(upgradedStats.asphaltGrip < baseStats.asphaltGrip, 'Rally knobby tyres trade off asphalt grip');
  assert.ok(upgradedStats.topSpeed > baseStats.topSpeed);

  // Off-track donut spin should yield zero drift score
  car.x += track.samples[0].rx * 25;
  car.z += track.samples[0].rz * 25;
  car.vx = 4;
  car.vz = 4;
  stepCarPhysics(
    car,
    { throttle: 1, brake: 0, steer: 1, handbrake: true },
    'vanguard',
    baseStats,
    'hybrid_medium',
    0,
    { ...ZERO_DAMAGE },
    'clear',
    DEFAULT_SETTINGS.assists,
    track,
    1 / 60,
    80,
    true,
    1
  );
  assert.equal(car.driftScoreThisTick, 0);
});

test('OBB car-to-car and substepped barrier collisions produce momentum loss, spin, and part damage', () => {
  const track = compileTrack(TRACKS[0]);
  const pt = getInterpolatedTrackPoint(track, 0.05);

  const striker = createInitialCarPhysics('player', true, pt.x, pt.y, pt.z, pt.yaw, 0);
  const target = createInitialCarPhysics(
    'ai_1',
    false,
    pt.x + pt.tx * 3.1 + pt.rx * 0.7,
    pt.y,
    pt.z + pt.tz * 3.1 + pt.rz * 0.7,
    pt.yaw,
    1
  );

  striker.vx = pt.tx * 28;
  striker.vz = pt.tz * 28;
  target.vx = pt.tx * 12;
  target.vz = pt.tz * 12;

  const damages: PartDamage[] = [
    { frontWing: 0, suspension: 0, steering: 0 },
    { frontWing: 0, suspension: 0, steering: 0 },
  ];
  const events = resolveCarCollisions([striker, target], ['vanguard', 'apex_aero'], damages);
  assert.equal(events.length, 1, 'Offset hit should produce collision event');
  assert.ok(Math.hypot(striker.vx, striker.vz) < 28, 'Striker must lose speed on impact');
  assert.ok(Math.hypot(target.vx, target.vz) > 12, 'Target must gain forward momentum');
  assert.ok(Math.abs(target.angularVel) > 0.05, 'Offset hit must impart yaw spin torque');
  assert.ok(damages[0].frontWing > 0 || damages[0].steering > 0, 'Heavy impact must damage car parts');

  // High-speed barrier check (substepped prevents tunneling outside maxRunoff)
  const barrierPt = getInterpolatedTrackPoint(track, 0.45);
  const fastCar = createInitialCarPhysics(
    'player',
    true,
    barrierPt.x + barrierPt.rx * (barrierPt.width * 0.5 + 5.8),
    barrierPt.y,
    barrierPt.z + barrierPt.rz * (barrierPt.width * 0.5 + 5.8),
    barrierPt.yaw,
    0
  );
  fastCar.vx = barrierPt.rx * 45;
  fastCar.vz = barrierPt.rz * 45;
  const barrierRes = stepCarPhysics(
    fastCar,
    { throttle: 1, brake: 0, steer: 0, handbrake: false },
    'vanguard',
    CARS[0].stats,
    'hybrid_medium',
    0,
    { ...ZERO_DAMAGE },
    'clear',
    DEFAULT_SETTINGS.assists,
    track,
    1 / 60,
    80,
    true,
    1
  );
  assert.ok(barrierRes.barrierEvents.length > 0, 'Fast barrier impact should trigger barrier collision event');
  const postProj = projectOntoTrack(track, fastCar.x, fastCar.z);
  assert.ok(postProj.absLateral <= postProj.halfWidth + 7.1, 'Car must not tunnel past outer track barrier');
});

test('Race rules require stationary stop in box, repair part damage, detect missed pit entry, and support AI pit drive-through & queueing', () => {
  const track = compileTrack(TRACKS[0]);
  const { rules, physicsCars } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 2, 'pro', 'clear');
  const player = rules.racers.find((r) => r.isPlayer)!;
  const playerPhys = physicsCars.find((c) => c.isPlayer)!;
  const ai1 = rules.racers[0];
  const ai1Phys = physicsCars[0];

  // Jump start during countdown
  rules.countdownLights = 3;
  rules.countdownTimer = 1.5;
  stepRaceRules(rules, track, physicsCars, 0.016, true);
  assert.equal(player.penaltySeconds, 5);
  assert.equal(player.penalties[0].reason, 'jump_start');

  // Advance to racing, verify AI physically enters pit lane, queues if player servicing, and repairs
  rules.countdownLights = -1;
  player.partDamage = { frontWing: 0.75, suspension: 0.4, steering: 0.5 };
  player.pitTargetCompound = 'gravel_knobby';
  player.tyreWear = 0.65;

  // Player enters pit box moving fast -> pit speed penalty AND does NOT start servicing until stationary
  playerPhys.x = track.pitBoxPos.x;
  playerPhys.z = track.pitBoxPos.z;
  playerPhys.vx = Math.sin(track.pitBoxPos.yaw) * 35; // 126 km/h > 80 limit
  playerPhys.vz = Math.cos(track.pitBoxPos.yaw) * 35;
  playerPhys.lastProj = projectOntoTrack(track, playerPhys.x, playerPhys.z);
  playerPhys.inPitCorridor = true;
  playerPhys.inPitLane = true;
  playerPhys.inPitBox = true;
  playerPhys.pitLaneP = track.pitBoxP;

  stepRaceRules(rules, track, physicsCars, 0.016, false);
  assert.equal(player.penaltySeconds, 10, 'Pit speeding should add +5s');
  assert.equal(player.pitStatus, 'in_lane', 'Moving car must NOT start service until stationary');

  // Come to stationary stop in box -> service begins
  playerPhys.vx = 0;
  playerPhys.vz = 0;
  stepRaceRules(rules, track, physicsCars, 0.016, false);
  assert.equal(player.pitStatus, 'servicing');

  // Meanwhile AI rival approaching behind player in pit lane should queue & brake cleanly
  const queuePt = track.pitSamples[Math.floor((track.pitBoxP - 0.1) * (track.pitSamples.length - 1))];
  ai1Phys.x = queuePt.x;
  ai1Phys.z = queuePt.z;
  ai1Phys.vx = queuePt.tx * 8;
  ai1Phys.vz = queuePt.tz * 8;
  ai1Phys.yaw = Math.atan2(queuePt.tx, queuePt.tz);
  ai1Phys.lastProj = projectOntoTrack(track, ai1Phys.x, ai1Phys.z);
  ai1Phys.inPitCorridor = true;
  ai1Phys.inPitLane = true;
  ai1Phys.pitLaneP = queuePt.p;
  stepRaceRules(rules, track, physicsCars, 0.016, false);
  assert.equal(ai1.pitStatus, 'queueing', 'AI rival must queue behind occupied pit box');
  const pitStatuses: Record<string, PitStatus> = {};
  for (const r of rules.racers) pitStatuses[r.id] = r.pitStatus;
  const aiCmd = computeAiInput(ai1Phys, physicsCars, pitStatuses, track, 'pro', 0.95, 'clear', true);
  assert.ok(aiCmd.brake > 0.5, 'Queueing AI rival must brake before occupied box');

  // The crew commits to the selected set on arrival, and can replace only the wing.
  player.pitTargetCompound = 'wet_tread';
  for (let i = 0; i < Math.ceil(player.pitServiceDuration / 0.016) + 1; i++) {
    stepRaceRules(rules, track, physicsCars, 0.016, false);
  }
  assert.equal(player.pitStatus, 'released');
  assert.equal(player.tyreWear, 0);
  assert.ok(player.damage > 0, 'Structural damage should remain after pit service');
  assert.deepEqual(player.partDamage, { frontWing: 0, suspension: 0.4, steering: 0.5 });
  assert.equal(player.compound, 'gravel_knobby');
  assert.equal(player.pitServedPenaltySeconds, 5, 'A stop-and-go penalty is served during the longer pit service');
  assert.equal(player.penaltySeconds - player.pitServedPenaltySeconds, 5, 'The separate pit-speed penalty remains outstanding');

  // Missed pit entry guidance check
  player.pitStatus = 'requested';
  const pastEntryPt = getInterpolatedTrackPoint(track, 0.08);
  playerPhys.x = pastEntryPt.x;
  playerPhys.z = pastEntryPt.z;
  playerPhys.inPitCorridor = false;
  playerPhys.inPitLane = false;
  playerPhys.inPitBox = false;
  playerPhys.lastProj = projectOntoTrack(track, playerPhys.x, playerPhys.z);
  stepRaceRules(rules, track, physicsCars, 0.016, false);
  assert.equal(player.pitMissedNotified, true, 'Missing pit entry should notify driver');
  assert.equal(player.pitStatus, 'requested', 'Pit request stays active for next lap');

  // Manual recovery places car back at last valid checkpoint with +5s and no checkpoint advancement
  const prevCp = player.nextCheckpoint;
  const offPt = getInterpolatedTrackPoint(track, 0.55);
  playerPhys.x = offPt.x + offPt.rx * 20;
  playerPhys.z = offPt.z + offPt.rz * 20;
  performManualRecovery(rules, track, player, playerPhys);
  assert.equal(player.nextCheckpoint, prevCp);
  assert.equal(player.penaltySeconds, 15);
});

test('Save system prevents duplicate payouts, duplicate purchases, and persists upgrades and ghosts', () => {
  const track = compileTrack(TRACKS[0]);
  const { rules } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 2, 'rookie', 'clear');
  const player = rules.racers.find((r) => r.isPlayer)!;
  player.finished = true;
  player.rawFinishTimeMs = 54000;
  const summary = buildRaceSummary('race_unique_1', rules, track, null);

  let save = createDefaultSaveData();
  const initialCredits = save.credits;
  const r1 = applyRaceRewardToSave(save, summary);
  assert.equal(r1.applied, true);
  assert.equal(r1.save.credits, initialCredits + summary.creditsEarned);

  const r2 = applyRaceRewardToSave(r1.save, summary);
  assert.equal(r2.applied, false);
  assert.equal(r2.save.credits, r1.save.credits);

  save = { ...r2.save, credits: 2000 };
  const p1 = purchaseUpgrade(save, 'tyre_allterrain_1');
  assert.equal(p1.ok, true);
  const creditsAfterBuy = p1.save.credits;
  const p2 = purchaseUpgrade(p1.save, 'tyre_allterrain_1');
  assert.equal(p2.ok, false);
  assert.equal(p2.save.credits, creditsAfterBuy);

  const equippedSave = equipUpgradeForCar(p1.save, 'vanguard', 'tyres', 'tyre_allterrain_1');
  assert.equal(equippedSave.equippedByCar.vanguard.tyresUpgradeId, 'tyre_allterrain_1');

  const lockedCarAttempt = purchaseCar({ ...equippedSave, credits: 5000, totalWins: 0 }, 'terra_raid');
  assert.equal(lockedCarAttempt.ok, false);

  const tt1 = recordBestTimeTrialLap(equippedSave, 'lake_victoria', 'vanguard', 28400, [
    { t: 0, x: 1, y: 0, z: 2, yaw: 0, pitch: 0, roll: 0, steer: 0 },
  ]);
  assert.equal(tt1.isNewBest, true);
  const ttSlower = recordBestTimeTrialLap(tt1.save, 'lake_victoria', 'vanguard', 29500, []);
  assert.equal(ttSlower.isNewBest, false);
  assert.equal(ttSlower.save.bestLapsByTrack.lake_victoria.bestLapMs, 28400);
});

test('Formula vs Rally modes blend smoothly over 0.45s, preserve momentum/wear/damage, and differentiate asphalt vs loose handling', () => {
  const track = compileTrack(TRACKS[0]);
  const asphaltPt = getInterpolatedTrackPoint(track, 0.05);
  const looseSample = track.samples.find((s) => s.surface === 'dirt' || s.surface === 'gravel')!;
  const stats = CARS[0].stats;

  // 1. Clean asphalt trade-off: Formula accelerates faster & reaches higher asphalt pace than Rally
  const fAsphalt = createInitialCarPhysics('f_a', true, asphaltPt.x, asphaltPt.y, asphaltPt.z, asphaltPt.yaw);
  const rAsphalt = createInitialCarPhysics('r_a', true, asphaltPt.x, asphaltPt.y, asphaltPt.z, asphaltPt.yaw);
  fAsphalt.targetDrivingMode = 'formula';
  fAsphalt.modeBlend = 0;
  rAsphalt.targetDrivingMode = 'rally';
  rAsphalt.modeBlend = 1;
  fAsphalt.vx = asphaltPt.tx * 40;
  fAsphalt.vz = asphaltPt.tz * 40;
  rAsphalt.vx = asphaltPt.tx * 40;
  rAsphalt.vz = asphaltPt.tz * 40;

  for (let i = 0; i < 60; i++) {
    stepCarPhysics(
      fAsphalt,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      'vanguard',
      stats,
      'hybrid_medium',
      0,
      { ...ZERO_DAMAGE },
      'clear',
      DEFAULT_SETTINGS.assists,
      track,
      1 / 60,
      80,
      true,
      i / 60
    );
    stepCarPhysics(
      rAsphalt,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      'vanguard',
      stats,
      'hybrid_medium',
      0,
      { ...ZERO_DAMAGE },
      'clear',
      DEFAULT_SETTINGS.assists,
      track,
      1 / 60,
      80,
      true,
      i / 60
    );
  }
  assert.ok(fAsphalt.speed > rAsphalt.speed, 'Formula mode must outperform Rally mode on clean straight asphalt');

  // 2. Abrupt steering on loose dirt unsettles Formula more than Rally
  const fLoose = createInitialCarPhysics('f_l', true, looseSample.x, looseSample.y, looseSample.z, Math.atan2(looseSample.tx, looseSample.tz));
  const rLoose = createInitialCarPhysics('r_l', true, looseSample.x, looseSample.y, looseSample.z, Math.atan2(looseSample.tx, looseSample.tz));
  fLoose.targetDrivingMode = 'formula';
  fLoose.modeBlend = 0;
  rLoose.targetDrivingMode = 'rally';
  rLoose.modeBlend = 1;
  fLoose.vx = looseSample.tx * 34;
  fLoose.vz = looseSample.tz * 34;
  rLoose.vx = looseSample.tx * 34;
  rLoose.vz = looseSample.tz * 34;

  for (let i = 0; i < 20; i++) {
    stepCarPhysics(
      fLoose,
      { throttle: 1, brake: 0, steer: 0.9, handbrake: false },
      'vanguard',
      stats,
      'hybrid_medium',
      0,
      { ...ZERO_DAMAGE },
      'clear',
      DEFAULT_SETTINGS.assists,
      track,
      1 / 60,
      80,
      true,
      i / 60
    );
    stepCarPhysics(
      rLoose,
      { throttle: 1, brake: 0, steer: 0.9, handbrake: false },
      'vanguard',
      stats,
      'hybrid_medium',
      0,
      { ...ZERO_DAMAGE },
      'clear',
      DEFAULT_SETTINGS.assists,
      track,
      1 / 60,
      80,
      true,
      i / 60
    );
  }
  assert.ok(
    Math.abs(fLoose.angularVel) > Math.abs(rLoose.angularVel),
    'Abrupt loose-surface steering in Formula mode must induce sharper yaw instability than Rally mode'
  );

  // 3. Switching modes mid-corner blends smoothly over ~0.45s without resetting momentum or damage
  const switchCar = createInitialCarPhysics('sw', true, asphaltPt.x, asphaltPt.y, asphaltPt.z, asphaltPt.yaw);
  switchCar.vx = asphaltPt.tx * 35;
  switchCar.vz = asphaltPt.tz * 35;
  const dmg: PartDamage = { frontWing: 0.4, suspension: 0.25, steering: 0.1 };
  const wear = 0.32;
  switchCar.targetDrivingMode = 'rally';
  const step1 = stepCarPhysics(
    switchCar,
    { throttle: 0.5, brake: 0, steer: 0.2, handbrake: false },
    'vanguard',
    stats,
    'hybrid_medium',
    wear,
    dmg,
    'clear',
    DEFAULT_SETTINGS.assists,
    track,
    0.15,
    80,
    true,
    0.15
  );
  assert.ok(switchCar.modeBlend > 0.2 && switchCar.modeBlend < 0.5, 'Mode blend should transition progressively (~0.33 after 0.15s)');
  assert.ok(Math.hypot(switchCar.vx, switchCar.vz) > 30, 'Switching mode must preserve car momentum');
  assert.deepEqual(step1.newDamage, dmg, 'Switching mode must preserve part damage');
});

test('Full throttle can reach useful top speed in both Formula and Rally maps', () => {
  const track = compileTrack(TRACKS[0]);
  const carId = 'terra_raid';
  const stats = getCarById(carId).stats;
  const speeds = (mode: 'formula' | 'rally') => {
    const point = getInterpolatedTrackPoint(track, 0.03);
    const car = createInitialCarPhysics(mode, true, point.x, point.y, point.z, point.yaw);
    car.targetDrivingMode = mode;
    car.modeBlend = mode === 'rally' ? 1 : 0;
    const upshifts: number[] = [];
    let peak = 0;
    for (let tick = 0; tick < 900; tick++) {
      const proj = projectOntoTrack(track, car.x, car.z, car.lastProj?.sampleIndex);
      const target = getInterpolatedTrackPoint(track, (proj.s + 34 / track.totalLength) % 1);
      let yawError = Math.atan2(target.x - car.x, target.z - car.z) - car.yaw;
      yawError = Math.atan2(Math.sin(yawError), Math.cos(yawError));
      const gearBefore = car.gear;
      stepCarPhysics(car, { throttle: 1, brake: 0, steer: Math.max(-.45, Math.min(.45, yawError * 1.5)), handbrake: false },
        carId, stats, 'hybrid_medium', 0, { ...ZERO_DAMAGE }, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, tick / 60);
      if (car.gear > gearBefore) {
        assert.equal(car.gear - gearBefore, 1, 'Automatic gearbox cannot skip gears on upshift');
        if (gearBefore >= 1) upshifts.push(car.gear);
      }
      peak = Math.max(peak, car.speed);
    }
    assert.deepEqual([...new Set(upshifts)], [2, 3, 4, 5, 6]);
    return peak;
  };
  assert.ok(speeds('formula') > stats.topSpeed * .85, 'Formula mode should reach the high-speed part of its gear range');
  assert.ok(speeds('rally') > stats.topSpeed * .8, 'Rally mapping should not bog down on a straight');

  const manualPoint = getInterpolatedTrackPoint(track, 0.03);
  const manual = createInitialCarPhysics('manual-speed-test', true, manualPoint.x, manualPoint.y, manualPoint.z, manualPoint.yaw);
  manual.transmission = 'manual';
  let manualPeak = 0;
  for (let tick = 0; tick < 900; tick++) {
    const projection = projectOntoTrack(track, manual.x, manual.z, manual.lastProj?.sampleIndex);
    const target = getInterpolatedTrackPoint(track, (projection.s + 34 / track.totalLength) % 1);
    let yawError = Math.atan2(target.x - manual.x, target.z - manual.z) - manual.yaw;
    yawError = Math.atan2(Math.sin(yawError), Math.cos(yawError));
    const nextGearSpeed = getCarById(carId).gearThresholds[manual.manualGear];
    if (manual.manualGear < 6 && manual.speed >= nextGearSpeed * .94) shiftCarGear(manual, 1);
    stepCarPhysics(manual, { throttle: 1, brake: 0, steer: Math.max(-.45, Math.min(.45, yawError * 1.5)), handbrake: false },
      carId, stats, 'hybrid_medium', 0, { ...ZERO_DAMAGE }, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, tick / 60);
    manualPeak = Math.max(manualPeak, manual.speed);
  }
  assert.equal(manual.manualGear, 6, 'Sequential transmission should progress to top gear under full throttle');
  assert.ok(manualPeak > stats.topSpeed * .8, 'Manual gearing should retain enough pull to reach high speed');
});

test('Mode assists (manual/suggested/automatic), AI mode strategies, Hybrid Practice runs, and Race Weekend save migration work consistently', () => {
  const track = compileTrack(TRACKS[0]);
  const looseIdx = track.samples.findIndex((s) => s.surface === 'dirt' || s.surface === 'gravel');
  const loosePt = track.samples[looseIdx];

  // Manual: never suggests or switches
  const carManual = createInitialCarPhysics('m', true, loosePt.x, loosePt.y, loosePt.z, Math.atan2(loosePt.tx, loosePt.tz));
  carManual.lastProj = projectOntoTrack(track, carManual.x, carManual.z);
  const resManual = evaluateModeAssist(carManual, track, 'manual', 0.5);
  assert.equal(resManual.suggestedMode, null);
  assert.equal(carManual.targetDrivingMode, 'formula');

  // Suggested: flags Rally on loose surface without switching
  const resSuggested = evaluateModeAssist(carManual, track, 'suggested', 0.1);
  assert.equal(resSuggested.suggestedMode, 'rally');
  assert.equal(carManual.targetDrivingMode, 'formula');

  // Automatic: confirms over 0.40s and honors manualOverrideCooldown
  const carAuto = createInitialCarPhysics('a', true, loosePt.x, loosePt.y, loosePt.z, Math.atan2(loosePt.tx, loosePt.tz));
  carAuto.lastProj = projectOntoTrack(track, carAuto.x, carAuto.z);
  evaluateModeAssist(carAuto, track, 'automatic', 0.25);
  assert.equal(carAuto.targetDrivingMode, 'formula', 'Must wait for 0.40s stability window');
  evaluateModeAssist(carAuto, track, 'automatic', 0.20);
  assert.equal(carAuto.targetDrivingMode, 'rally', 'Must switch after 0.45s on loose surface');

  // Manual override sets cooldown preventing immediate flip back
  carAuto.targetDrivingMode = 'formula';
  carAuto.manualOverrideCooldown = 3.0;
  evaluateModeAssist(carAuto, track, 'automatic', 0.5);
  assert.equal(carAuto.targetDrivingMode, 'formula', 'Manual override cooldown must block automatic flip');

  // AI mode strategy varies transition timing ahead of loose surface
  const preLooseS = (((track.samples[looseIdx].s - 35 / track.totalLength) % 1) + 1) % 1;
  const prePt = getInterpolatedTrackPoint(track, preLooseS);
  const aiEarly = createInitialCarPhysics('ai_e', false, prePt.x, prePt.y, prePt.z, prePt.yaw, 0); // early (+50m)
  const aiLate = createInitialCarPhysics('ai_l', false, prePt.x, prePt.y, prePt.z, prePt.yaw, 2); // late (-8m)
  aiEarly.lastProj = projectOntoTrack(track, aiEarly.x, aiEarly.z);
  aiLate.lastProj = projectOntoTrack(track, aiLate.x, aiLate.z);
  const pitStatuses: Record<string, PitStatus> = { ai_e: 'on_track', ai_l: 'on_track' };
  computeAiInput(aiEarly, [aiEarly, aiLate], pitStatuses, track, 'pro', 1, 'clear', false);
  computeAiInput(aiLate, [aiEarly, aiLate], pitStatuses, track, 'pro', 1, 'clear', false);
  assert.equal(aiEarly.targetDrivingMode, 'rally', 'Early AI strategy switches before transition');
  assert.equal(aiLate.targetDrivingMode, 'formula', 'Late AI strategy holds Formula until past transition');

  // Hybrid Practice sector splits & repeat reset
  const { rules, physicsCars } = createInitialRaceRules(track, 'tutorial', 'vanguard', 'savanna_gold', 2, 'rookie', 'clear', 'hybrid_practice');
  assert.ok(rules.practice?.active);
  rules.countdownLights = -1;
  const pPhys = physicsCars[0];
  pPhys.lastProj = projectOntoTrack(track, track.samples[Math.floor(track.samples.length * 0.25)].x, track.samples[Math.floor(track.samples.length * 0.25)].z);
  stepRaceRules(rules, track, physicsCars, 1.5, false);
  assert.ok(rules.practice!.sectorTimesMs[0] !== null, 'S1 should record when entering S2');
  resetHybridPracticeRun(rules, track, pPhys);
  assert.equal(rules.practice!.sectorTimesMs[0], null);
  assert.equal(pPhys.targetDrivingMode, 'formula');

  // Save migration & persistence of lastRaceSetup + activeChampionship
  const legacyPayload = JSON.stringify({ version: 1, credits: 900, settings: { graphics: 'high' } });
  const migrated = loadSaveData({ getItem: () => legacyPayload });
  assert.equal(migrated.credits, 900);
  assert.equal(migrated.settings.modeToggleKey, 'KeyM');
  assert.equal(migrated.settings.assists.modeAssist, 'suggested');
  assert.equal(migrated.lastRaceSetup.trackId, 'lake_victoria');

  const updatedSetup = updateLastRaceSetup(migrated, { trackId: 'rift_valley', weather: 'rain', modeAssist: 'manual' });
  assert.equal(updatedSetup.lastRaceSetup.trackId, 'rift_valley');
  assert.equal(updatedSetup.lastRaceSetup.weather, 'rain');
  const withChamp = saveActiveChampionship(updatedSetup, {
    active: true,
    roundIndex: 1,
    trackIds: TRACKS.map((t) => t.id),
    difficulty: 'pro',
    carId: 'vanguard',
    standings: [],
  });
  assert.equal(withChamp.activeChampionship?.roundIndex, 1);
});

test('Two-sided Pit Wall blocks track-side clipping into pit lane and contains pit-lane cars', () => {
  for (const trackId of ['rift_valley', 'dune_basin']) {
    const spec = TRACKS.find((t) => t.id === trackId)!;
    const track = compileTrack(spec);
    const pitMid = getPitPointAtP(track, 0.5);

    // 1. Car on track side pressing against the concrete pit wall (-4.45m from pit centerline)
    const trackSideCar = createInitialCarPhysics(
      'p_wall_t',
      true,
      pitMid.x - pitMid.rx * 4.45,
      pitMid.y,
      pitMid.z - pitMid.rz * 4.45,
      Math.atan2(pitMid.tx, pitMid.tz)
    );
    trackSideCar.vx = pitMid.rx * 22; // sliding toward pit wall from track
    trackSideCar.vz = pitMid.rz * 22;
    const wallDmg: PartDamage = { frontWing: 0, suspension: 0, steering: 0 };
    const wallEvents: CollisionEvent[] = [];
    resolveWallAndObstacleConstraints(trackSideCar, track, wallDmg, wallEvents);

    const postPit = projectOntoPit(track, trackSideCar.x, trackSideCar.z);
    assert.equal(postPit.inPitCorridor, false, `${trackId}: track-side car must stay outside pit corridor`);
    assert.ok(postPit.lateralOffset <= -5.45, `${trackId}: pit wall must push car back onto track side`);
    assert.ok(wallEvents.length > 0, `${trackId}: pit wall strike must emit barrier event`);

    // 2. Car inside pit lane pressing against pit wall (-3.8m) must stay inside pit lane
    const pitSideCar = createInitialCarPhysics(
      'p_wall_p',
      true,
      pitMid.x - pitMid.rx * 3.8,
      pitMid.y,
      pitMid.z - pitMid.rz * 3.8,
      Math.atan2(pitMid.tx, pitMid.tz)
    );
    pitSideCar.vx = -pitMid.rx * 12;
    pitSideCar.vz = -pitMid.rz * 12;
    resolveWallAndObstacleConstraints(pitSideCar, track, { ...ZERO_DAMAGE }, []);
    const postPitInner = projectOntoPit(track, pitSideCar.x, pitSideCar.z);
    assert.ok(postPitInner.lateralOffset >= -3.25, `${trackId}: pit-lane car must stay on pit side of wall`);
  }
});

test('Crowded 4-car contact separates cleanly without jitter/NaN, light scrapes leave 0 damage, and kerbs ripple suspension without invisible walls', () => {
  const track = compileTrack(TRACKS[0]);
  const pt = getInterpolatedTrackPoint(track, 0.12);

  // 1. Crowded 4-car cluster in a corner
  const cars = [0, 1, 2, 3].map((idx) =>
    createInitialCarPhysics(
      `c_${idx}`,
      idx === 0,
      pt.x + pt.tx * (idx * 0.9) + pt.rx * ((idx % 2) * 0.65),
      pt.y,
      pt.z + pt.tz * (idx * 0.9) + pt.rz * ((idx % 2) * 0.65),
      pt.yaw,
      idx
    )
  );
  cars.forEach((c, idx) => {
    c.vx = pt.tx * (22 + idx * 2);
    c.vz = pt.tz * (22 + idx * 2);
  });
  const damages: PartDamage[] = [0, 1, 2, 3].map(() => ({ frontWing: 0, suspension: 0, steering: 0 }));

  for (let step = 0; step < 3; step++) {
    resolveCarCollisions(cars, ['vanguard', 'apex_aero', 'terra_raid', 'vanguard'], damages, track);
  }
  for (const c of cars) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.vx) && Number.isFinite(c.angularVel), 'Physics must remain finite');
    assert.ok(Math.abs(c.angularVel) <= 6.51, 'Angular velocity must stay bounded');
  }
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const dist = Math.hypot(cars[i].x - cars[j].x, cars[i].z - cars[j].z);
      assert.ok(dist > 1.5, `Crowded cars ${i} & ${j} must separate cleanly (dist=${dist.toFixed(2)})`);
    }
  }

  // 2. Light side scrape (low relative speed) should nudge cleanly without damaging parts
  const a = createInitialCarPhysics('s1', true, pt.x, pt.y, pt.z, pt.yaw);
  const b = createInitialCarPhysics('s2', false, pt.x + pt.rx * 1.5, pt.y, pt.z + pt.rz * 1.5, pt.yaw);
  a.vx = pt.tx * 20 + pt.rx * 1.2;
  a.vz = pt.tz * 20 + pt.rz * 1.2;
  b.vx = pt.tx * 20;
  b.vz = pt.tz * 20;
  const scrapeDmg: PartDamage[] = [
    { frontWing: 0, suspension: 0, steering: 0 },
    { frontWing: 0, suspension: 0, steering: 0 },
  ];
  resolveCarCollisions([a, b], ['vanguard', 'vanguard'], scrapeDmg, track);
  assert.equal(scrapeDmg[0].frontWing, 0, 'Light scrape must not damage front wing');
  assert.equal(scrapeDmg[0].steering, 0, 'Light scrape must not damage steering');

  // 3. Driving across a corner kerb produces suspension bounce without acting like a lateral wall
  const kerbSample = track.samples.find((s) => s.surface === 'asphalt' && Math.abs(s.curvature) > 0.014)!;
  const kerbLat = kerbSample.width * 0.5 + 0.35;
  const kerbCar = createInitialCarPhysics(
    'kerb',
    true,
    kerbSample.x + kerbSample.rx * kerbLat,
    kerbSample.y,
    kerbSample.z + kerbSample.rz * kerbLat,
    Math.atan2(kerbSample.tx, kerbSample.tz)
  );
  kerbCar.vx = kerbSample.tx * 28;
  kerbCar.vz = kerbSample.tz * 28;
  const kerbProj = projectOntoTrack(track, kerbCar.x, kerbCar.z);
  assert.equal(kerbProj.onKerb, true, 'Curved asphalt edge should report onKerb=true');
  const kerbRes = stepCarPhysics(
    kerbCar,
    { throttle: 0.7, brake: 0, steer: 0, handbrake: false },
    'vanguard',
    CARS[0].stats,
    'hybrid_medium',
    0,
    { ...ZERO_DAMAGE },
    'clear',
    DEFAULT_SETTINGS.assists,
    track,
    1 / 60,
    80,
    true,
    0.25
  );
  assert.equal(kerbRes.barrierEvents.length, 0, 'Kerb must not behave like an invisible barrier wall');
  assert.ok(kerbCar.speed > 26, 'Kerb must preserve forward racing speed');
});

test('Corrupted localStorage triggers safe default recovery with status flag', () => {
  const res = loadSaveDataWithStatus({ getItem: () => '{broken-json:::' });
  assert.equal(res.recoveredFromCorruption, true);
  assert.equal(res.save.credits, createDefaultSaveData().credits);
  assert.equal(res.save.selectedCarId, 'vanguard');

  const nonObject = loadSaveDataWithStatus({ getItem: () => '"hello"' });
  assert.equal(nonObject.recoveredFromCorruption, true);
});

test('Per-car cockpit configs, steering wheel selection, per-car camera persistence, and in-car defaults reset cleanly', () => {
  // Every car defines distinct cockpit & driver anchors with valid mirror & wheel geometry
  for (const car of CARS) {
    assert.ok(car.cockpit.cockpitCamLocal[1] > car.cockpit.wheelLocal[1], `${car.id} cockpit cam must sit above wheel`);
    assert.ok(car.cockpit.driverEyeLocal[1] > car.cockpit.shoulderLocal[1], `${car.id} driver eyes must sit above shoulders`);
    assert.ok(car.cockpit.mirrorX > 0.3 && car.cockpit.mirrorX < 0.45, `${car.id} mirrors must frame inside cockpit view`);
  }
  assert.equal(CARS[0].cockpit.defaultWheelType, 'formula');
  assert.equal(CARS[2].cockpit.defaultWheelType, 'rally');
  assert.equal(CARS[2].cockpit.hasHalo, false);

  // Per-car camera persistence & steering wheel equip
  let save = createDefaultSaveData();
  assert.equal(getEquippedForCar(save, 'terra_raid').steeringWheelType, 'rally');
  save = equipSteeringWheelForCar(save, 'vanguard', 'rally');
  assert.equal(getEquippedForCar(save, 'vanguard').steeringWheelType, 'rally');

  save = setCameraForCar(save, 'vanguard', 'cockpit');
  save = setCameraForCar(save, 'terra_raid', 'driver');
  assert.equal(getCameraForCar(save, 'vanguard'), 'cockpit');
  assert.equal(getCameraForCar(save, 'terra_raid'), 'driver');
  assert.equal(getCameraForCar(save, 'apex_aero'), 'driver'); // falls back to settings.cameraMode when car has no override

  // Legacy migration preserves defaults for new inCar settings
  const migrated = loadSaveData({ getItem: () => JSON.stringify({ version: 1, settings: { cameraMode: 'cockpit' } }) });
  assert.deepEqual(migrated.settings.inCar, DEFAULT_IN_CAR_SETTINGS);

  // Reset in-car camera settings restores defaults
  const tweaked = {
    ...migrated.settings,
    cameraShake: 0.2,
    inCar: {
      seatHeight: 0.06,
      seatDistance: -0.05,
      inCarFov: 80,
      headMotion: 0.1,
      lookAhead: 0.0,
      compactHud: true,
    },
  };
  const reset = resetInCarCameraSettings(tweaked);
  assert.deepEqual(reset.inCar, DEFAULT_IN_CAR_SETTINGS);
  assert.equal(reset.cameraShake, DEFAULT_SETTINGS.cameraShake);
});

test('controls.ts: Touch wheel monotonicity, dual-landscape tilt extraction, and non-stacking input priority', () => {
  // Touch wheel: left drag (dx < 0) -> positive left steer, right drag (dx > 0) -> negative right steer
  const leftSteer = mapTouchWheelOffsetToSteer(-48, -30, 56);
  const centerSteer = mapTouchWheelOffsetToSteer(0, 0, 56);
  const rightSteer = mapTouchWheelOffsetToSteer(48, -30, 56);
  const bottomLeftSteer = mapTouchWheelOffsetToSteer(-48, 30, 56);
  assert.ok(leftSteer > 0.3, `Dragging wheel left must produce positive steer (${leftSteer})`);
  assert.equal(centerSteer, 0);
  assert.ok(rightSteer < -0.3, `Dragging wheel right must produce negative steer (${rightSteer})`);
  assert.ok(bottomLeftSteer > 0.3, 'Dragging wheel bottom-left must never flip steering sign');

  // Dual landscape tilt orientation: lowering left edge produces +deg across both landscape orientations
  assert.equal(
    extractTiltDegreesFromValues(-18, 0, { angle: 90, type: 'landscape-primary' }),
    18
  );
  assert.equal(
    extractTiltDegreesFromValues(18, 0, { angle: 270, type: 'landscape-secondary' }),
    18
  );

  // Input priority: Keyboard > Touch > Gamepad > Tilt (never stacked!)
  const kbdOverTouch = combinePlayerInputs({
    touchInput: { throttle: 0, brake: 0, steer: -0.9, handbrake: false },
    tiltSteer: -0.5,
    tiltEnabledInRace: true,
    gamepadInput: { throttle: 0, brake: 0, steer: -0.6, handbrake: false },
    keysHeld: new Set(['KeyA', 'KeyW']),
    touchSensitivity: 1.0,
  });
  assert.equal(kbdOverTouch.activeSource, 'keyboard');
  assert.equal(kbdOverTouch.input.steer, 1, 'Keyboard left must override touch/gamepad/tilt without stacking');
  assert.equal(kbdOverTouch.input.throttle, 1);

  const touchOverTilt = combinePlayerInputs({
    touchInput: { throttle: 0.8, brake: 0, steer: 0.65, handbrake: false },
    tiltSteer: -0.9,
    tiltEnabledInRace: true,
    gamepadInput: { throttle: 0, brake: 0, steer: 0, handbrake: false },
    keysHeld: new Set(),
    touchSensitivity: 1.0,
  });
  assert.equal(touchOverTilt.activeSource, 'touch');
  assert.equal(touchOverTilt.input.steer, 0.65);
});

test('Free Run mode launches solo track, Manual vs Auto & 4WD vs 2WD maintain pace parity, ERS pace modes & 75 m/s anti-tunneling hold', () => {
  const track = compileTrack(TRACKS[0]);
  const { rules } = createInitialRaceRules(track, 'free_run', 'vanguard', 'savanna_gold', 99, 'pro', 'clear');
  assert.equal(rules.racers.length, 1, 'Free Run should launch solo player with no AI traffic');
  assert.equal(rules.racers[0].isPlayer, true);

  // Manual vs Automatic transmission & 4WD vs 2WD drivetrain competitive pace parity
  const pt = getInterpolatedTrackPoint(track, 0.05);
  const autoCar = createInitialCarPhysics('auto', true, pt.x, pt.y, pt.z, pt.yaw);
  const manCar = createInitialCarPhysics('man', true, pt.x, pt.y, pt.z, pt.yaw);
  const rwdCar = createInitialCarPhysics('2wd', true, pt.x, pt.y, pt.z, pt.yaw);
  autoCar.transmission = 'automatic';
  autoCar.drivetrain = '4wd';
  manCar.transmission = 'manual';
  manCar.drivetrain = '4wd';
  rwdCar.transmission = 'automatic';
  rwdCar.drivetrain = '2wd';

  for (let i = 0; i < 120; i++) {
    stepCarPhysics(autoCar, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 'vanguard', CARS[0].stats, 'hybrid_medium', 0, ZERO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, i / 60);
    // Simulate player shifting up cleanly at speed thresholds in manual
    if (i === 25 || i === 55 || i === 90) {
      manCar.gear = shiftCarGear(manCar, 1);
    }
    stepCarPhysics(manCar, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 'vanguard', CARS[0].stats, 'hybrid_medium', 0, ZERO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, i / 60);
    stepCarPhysics(rwdCar, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 'vanguard', CARS[0].stats, 'hybrid_medium', 0, ZERO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, i / 60);
  }
  assert.ok(manCar.speed > 35 && autoCar.speed > 35 && rwdCar.speed > 35, 'All transmission/drivetrain options must accelerate strongly without stalling');
  const spreadRatio = Math.abs(autoCar.speed - rwdCar.speed) / Math.max(1, autoCar.speed);
  assert.ok(spreadRatio < 0.08, `4WD vs 2WD straight pace should stay within parity bounds (diff=${(spreadRatio * 100).toFixed(1)}%)`);

  // Overtake vs Eco ERS pace modes
  const ovkCar = createInitialCarPhysics('ovk', true, pt.x, pt.y, pt.z, pt.yaw);
  const ecoCar = createInitialCarPhysics('eco', true, pt.x, pt.y, pt.z, pt.yaw);
  ovkCar.paceMode = 'overtake';
  ecoCar.paceMode = 'eco';
  ovkCar.vx = pt.tx * 35;
  ovkCar.vz = pt.tz * 35;
  ecoCar.vx = pt.tx * 35;
  ecoCar.vz = pt.tz * 35;
  let ovkWear = 0;
  let ecoWear = 0;
  for (let i = 0; i < 60; i++) {
    ovkWear += stepCarPhysics(ovkCar, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 'vanguard', CARS[0].stats, 'hybrid_medium', 0, ZERO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, i / 60).wearDelta;
    ecoWear += stepCarPhysics(ecoCar, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 'vanguard', CARS[0].stats, 'hybrid_medium', 0, ZERO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, i / 60).wearDelta;
  }
  assert.ok(ovkCar.speed > ecoCar.speed, 'Overtake ERS mode must deliver higher pace than Eco mode');
  assert.ok(ovkCar.ersEnergy < ecoCar.ersEnergy, 'Overtake mode drains ERS while Eco harvests');
  assert.ok(ecoWear < ovkWear, 'Eco mode must conserve tyre wear compared to Overtake');

  // 75 m/s extreme speed wall anti-tunneling check (on non-pit outer barrier section)
  const wallPt = getInterpolatedTrackPoint(track, 0.45);
  const rocketCar = createInitialCarPhysics(
    'rocket',
    true,
    wallPt.x + wallPt.rx * (wallPt.width * 0.5 + 5.8),
    wallPt.y,
    wallPt.z + wallPt.rz * (wallPt.width * 0.5 + 5.8),
    wallPt.yaw
  );
  rocketCar.vx = wallPt.rx * 75;
  rocketCar.vz = wallPt.rz * 75;
  const rocketRes = stepCarPhysics(rocketCar, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 'vanguard', CARS[0].stats, 'hybrid_medium', 0, ZERO_DAMAGE, 'clear', DEFAULT_SETTINGS.assists, track, 1 / 60, 80, true, 0);
  assert.ok(rocketRes.barrierEvents.length > 0, '75 m/s wall strike must trigger barrier collision');
  const postRocketProj = projectOntoTrack(track, rocketCar.x, rocketCar.z);
  assert.ok(postRocketProj.absLateral <= postRocketProj.halfWidth + 7.1, '75 m/s car must not tunnel outside barrier');
});

test('Anti-teleport pit-wall & barrier constraints, gentle scrape vs frontal crash scaling, and realistic manual gearbox (R/N/1..6)', () => {
  const track = compileTrack(TRACKS[0]);
  const pitMid = getPitPointAtP(track, 0.5);

  // 1. Grazing pit wall on pit-lane side must NOT cross-teleport car over wall
  const pitCar = createInitialCarPhysics(
    'pit_graze',
    true,
    pitMid.x - pitMid.rx * 3.25,
    pitMid.y,
    pitMid.z - pitMid.rz * 3.25,
    Math.atan2(pitMid.tx, pitMid.tz)
  );
  pitCar.vx = pitMid.tx * 18 - pitMid.rx * 2.5;
  pitCar.vz = pitMid.tz * 18 - pitMid.rz * 2.5;
  const startX = pitCar.x;
  const startZ = pitCar.z;
  resolveWallAndObstacleConstraints(pitCar, track, { ...ZERO_DAMAGE }, []);
  const tickJump = Math.hypot(pitCar.x - startX, pitCar.z - startZ);
  assert.ok(tickJump <= 2.5, `Pit graze displacement (${tickJump.toFixed(2)}m) must never teleport across walls`);

  // 2. Gentle wall scrape vs heavy frontal barrier crash
  const wallPt = getInterpolatedTrackPoint(track, 0.48);
  const scrapeCar = createInitialCarPhysics(
    'scrape',
    true,
    wallPt.x + wallPt.rx * (wallPt.width * 0.5 + 5.7),
    wallPt.y,
    wallPt.z + wallPt.rz * (wallPt.width * 0.5 + 5.7),
    wallPt.yaw
  );
  scrapeCar.vx = wallPt.tx * 32 + wallPt.rx * 2.2;
  scrapeCar.vz = wallPt.tz * 32 + wallPt.rz * 2.2;
  const scrapeDmg: PartDamage = { frontWing: 0, suspension: 0, steering: 0 };
  resolveWallAndObstacleConstraints(scrapeCar, track, scrapeDmg, []);
  const scrapeSpeed = Math.hypot(scrapeCar.vx, scrapeCar.vz);

  const crashCar = createInitialCarPhysics(
    'crash',
    true,
    wallPt.x + wallPt.rx * (wallPt.width * 0.5 + 5.7),
    wallPt.y,
    wallPt.z + wallPt.rz * (wallPt.width * 0.5 + 5.7),
    wallPt.yaw
  );
  crashCar.vx = wallPt.rx * 32;
  crashCar.vz = wallPt.rz * 32;
  const crashDmg: PartDamage = { frontWing: 0, suspension: 0, steering: 0 };
  resolveWallAndObstacleConstraints(crashCar, track, crashDmg, []);
  const crashSpeed = Math.hypot(crashCar.vx, crashCar.vz);

  assert.ok(scrapeSpeed > 26, 'Gentle wall scrape should retain most forward racing momentum');
  assert.ok(crashSpeed < scrapeSpeed * 0.6, 'Head-on barrier crash must shed substantially more speed than grazing scrape');
  assert.ok(crashDmg.frontWing + crashDmg.suspension > scrapeDmg.frontWing + scrapeDmg.suspension);

  // 3. Realistic manual shifting: R <-> N <-> 1..6 + high-speed N/R lockout + Neutral free-rev
  const pt = getInterpolatedTrackPoint(track, 0.05);
  const gCar = createInitialCarPhysics('gearbox', true, pt.x, pt.y, pt.z, pt.yaw);
  gCar.transmission = 'manual';
  gCar.manualGear = 1;
  gCar.speed = 2.0; // below 5.5 m/s safety gate
  assert.equal(shiftCarGear(gCar, -1), -1, 'At low speed, downshift from 1st enters Neutral (-1)');
  assert.equal(shiftCarGear(gCar, -1), 0, 'At low speed, downshift from Neutral enters Reverse (0)');
  gCar.speed = 0;
  assert.equal(shiftCarGear(gCar, 1), -1, 'Stationary upshift from Reverse enters Neutral (-1)');
  assert.equal(shiftCarGear(gCar, 1), 1, 'Upshift from Neutral enters 1st (1)');

  // Neutral free-rev raises RPM without propelling forward
  gCar.manualGear = -1;
  gCar.vx = 0;
  gCar.vz = 0;
  gCar.speed = 0;
  for (let i = 0; i < 20; i++) {
    stepCarPhysics(
      gCar,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      'vanguard',
      CARS[0].stats,
      'hybrid_medium',
      0,
      { ...ZERO_DAMAGE },
      'clear',
      DEFAULT_SETTINGS.assists,
      track,
      1 / 60,
      80,
      true,
      i / 60
    );
  }
  assert.ok(gCar.rpmRatio > 0.6, 'Holding throttle in Neutral should rev engine RPM');
  assert.ok(Math.abs(gCar.speed) < 0.25, 'Car in Neutral must not launch forward');

  // High-speed safety gate blocks accidental shift into Neutral
  gCar.manualGear = 1;
  gCar.speed = 18;
  assert.equal(shiftCarGear(gCar, -1), 1, 'Fast downshift from 1st must not accidentally enter Neutral');
});
