import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceSimulation, FIXED_DT } from './simulationClock';
import { combinePlayerInputs, mapGamepadSteer } from './controls';
import { createInitialRaceRules, buildRaceSummary } from './raceRules';
import { compileTrack } from './trackMath';
import { TRACKS } from '../data/tracks';
import { applyRaceRewardToSave, createDefaultSaveData, loadSaveData } from '../storage/saveSystem';

test('Race simulation stays at 60 Hz across display rates and limits catch-up after a stall', () => {
  for (const fps of [8, 15, 30, 60, 144]) {
    let remainder = 0;
    let simulatedTime = 0;
    for (let frame = 0; frame < fps * 10; frame++) {
      remainder = advanceSimulation(remainder, 1 / fps, (dt) => {
        assert.equal(dt, FIXED_DT);
        simulatedTime += dt;
      });
    }
    assert.ok(Math.abs(simulatedTime - 10) < 1e-8, `${fps} FPS ran ${simulatedTime}s of simulation`);
    assert.ok(remainder < 1e-8);
  }

  let stallSteps = 0;
  advanceSimulation(0, 20, () => stallSteps++);
  assert.equal(stallSteps, 15);
});

test('Gamepad steering comes in progressively and is independent of touch sensitivity', () => {
  assert.equal(mapGamepadSteer(0.12), 0);
  assert.ok(Math.abs(mapGamepadSteer(0.1201)) < 0.001);
  assert.equal(mapGamepadSteer(-1), 1);
  assert.equal(mapGamepadSteer(1), -1);
  const neutral = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  const inputs = {
    touchInput: neutral,
    gamepadInput: { ...neutral, steer: 0.4 },
    tiltSteer: 0,
    tiltEnabledInRace: false,
    keysHeld: new Set<string>(),
    touchSensitivity: 2,
  };
  assert.equal(combinePlayerInputs(inputs).input.steer, 0.4);
  assert.equal(combinePlayerInputs({ ...inputs, keysHeld: new Set(['KeyA', 'KeyD']) }).input.steer, 0);
});

test('Free Run and Time Trial award credits after a timed lap without changing competitive stats', () => {
  const track = compileTrack(TRACKS[0]);
  const save = createDefaultSaveData();
  for (const mode of ['free_run', 'time_trial'] as const) {
    const { rules } = createInitialRaceRules(track, mode, 'vanguard', 'savanna_gold', 2, 'rookie', 'clear');
    const empty = buildRaceSummary(`${mode}-empty`, rules, track, null);
    assert.equal(empty.creditsEarned, 0);
    assert.equal(empty.medalEarned, null);
    assert.ok(empty.classification.every((row) => row.points === 0));

    rules.racers[0].bestLapMs = 64000;
    rules.racers[0].completedLaps = 1;
    rules.raceElapsedMs = 64000;
    const completed = buildRaceSummary(`${mode}-lap`, rules, track, null);
    assert.ok(completed.creditsEarned > 0);
    assert.equal(completed.medalEarned, null);
    // Even an old result with a solo podium must not unlock cars or inflate stats.
    const awarded = applyRaceRewardToSave(save, { ...completed, medalEarned: 'gold' }).save;
    assert.ok(awarded.credits > save.credits);
    assert.equal(awarded.totalWins, save.totalWins);
    assert.equal(awarded.totalRaces, save.totalRaces);
    assert.deepEqual(awarded.medals, save.medals);
    assert.equal(applyRaceRewardToSave(awarded, completed).applied, false);
  }
});

test('Old Free Run saves restore a usable competitive lap count without losing progress', () => {
  const save = createDefaultSaveData();
  const oldSave = { ...save, credits: 2400, lastRaceSetup: { ...save.lastRaceSetup, laps: 99 } };
  const restored = loadSaveData({ getItem: () => JSON.stringify(oldSave) });
  assert.equal(restored.lastRaceSetup.laps, save.lastRaceSetup.laps);
  assert.equal(restored.credits, 2400);
  oldSave.lastRaceSetup.laps = 5;
  assert.equal(loadSaveData({ getItem: () => JSON.stringify(oldSave) }).lastRaceSetup.laps, 5);
});
