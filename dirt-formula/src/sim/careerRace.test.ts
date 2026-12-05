import assert from 'node:assert/strict';
import test from 'node:test';
import { TRACK_REWARDS, canEnterTrack, unlockedBonusTracks } from '../data/trackRewards';
import { createDefaultSaveData, saveActiveChampionship } from '../storage/saveSystem';
import type { ChampionshipState, RaceIncident, StewardReview } from '../types/game';
import { contractOffers, seasonKey, withdrawFromSeason } from './careerContracts';
import { createChampionshipGrid } from './championship';
import { aerodynamicWake } from './physics';
import { reviseRacePlan, resolveStewardReport } from './raceDecisions';
import { createInitialRaceRules, buildRaceSummary, stepRaceRules } from './raceRules';
import { TRACKS, getTrackById } from '../data/tracks';
import { compileTrack, projectOntoPit, projectOntoTrack } from './trackMath';
import { radioUnlocked } from './teamRadio';

test('Team offers remain available at low reputation, lease a car and keep the lineup distinct', () => {
  const save = { ...createDefaultSaveData(), careerReputation: 0 };
  for (let year = 2026; year < 2031; year++) {
    assert.ok(contractOffers(save, year).length >= 1);
  }
  const contract = contractOffers(save, 2026)[0];
  const standings = createChampionshipGrid('world', { name: 'Driver', carId: contract.carId, liveryId: contract.teamId }, contract);
  assert.equal(standings.length, 12);
  assert.equal(new Set(standings.map(({ name }) => name)).size, 12);
  assert.equal(new Set(standings.map(({ teamId }) => teamId)).size, 6);
  assert.equal(standings.find(({ racerId }) => racerId === 'ai_teammate')?.name, contract.teammate);
});

test('Withdrawal keeps earned points, simulates the reserve season and leaves any independent entry parked', () => {
  const save = createDefaultSaveData();
  const contract = contractOffers(save, 2026)[0];
  const trackIds = TRACKS.map(({ id }) => id);
  const standings = createChampionshipGrid('world', { name: 'Driver', carId: contract.carId, liveryId: contract.teamId }, contract);
  standings.find(({ isPlayer }) => isPlayer)!.points = 18;
  const signed: ChampionshipState = { active: true, roundIndex: 3, completedRounds: 3, carId: contract.carId,
    difficulty: 'pro', contract, trackIds, standings, format: 'world' };
  const independent = { ...signed, contract: undefined };
  const started = saveActiveChampionship(saveActiveChampionship(save, independent), signed);
  assert.equal(started.parkedChampionships?.length, 1);
  const result = withdrawFromSeason(started, seasonKey(signed));
  assert.equal(result.activeChampionship, independent);
  const history = result.careerWithdrawals?.[0];
  assert.equal(history?.driverPoints, 18);
  assert.equal(history?.reserve, contract.reserve);
  assert.ok((history?.simulatedConstructorPoints ?? 0) > 18);
  assert.ok((result.careerReputation ?? 50) < 50);
  assert.equal(result.championshipCertificates?.length ?? 0, 0);
});

test('Five distinct rewards unlock only with race time and the required clean results; all have viable pit geometry', () => {
  const save = createDefaultSaveData();
  assert.equal(TRACK_REWARDS.length, 5);
  assert.equal(unlockedBonusTracks(save).length, 0);
  assert.equal(unlockedBonusTracks({ ...save, competitiveDriveMs: 90 * 60_000 }).length, 1);
  const veteran = { ...save, competitiveDriveMs: 90 * 60_000, rallyProgress: { cleanPodiums: 5, podiumCircuitIds: [] } };
  assert.equal(unlockedBonusTracks(veteran).length, 5);
  for (const { track } of TRACK_REWARDS) {
    assert.equal(canEnterTrack(save, track.id), false);
    assert.equal(getTrackById(track.id), track);
    const compiled = compileTrack(track);
    assert.ok(compiled.totalLength > 1500, track.name);
    assert.ok(projectOntoPit(compiled, compiled.pitBoxPos.x, compiled.pitBoxPos.z).inPitBox, track.name);
    for (const end of [compiled.pitSamples[0], compiled.pitSamples.at(-1)!]) {
      const projection = projectOntoTrack(compiled, end.x, end.z);
      assert.ok(projection.absLateral <= projection.halfWidth + 5.5, track.name);
    }
  }
  assert.equal(radioUnlocked('undercut', 0, 45 * 60_000), true);
  assert.equal(radioUnlocked('undercut', 0, 10 * 60_000), false);
});

test('Live strategy adapts to tyre life, energy, pit windows and rain', () => {
  const facts = { lap: 5, totalLaps: 12, wetness: .16, rainExpected: false, current: 'hybrid_medium',
    dry: 'hybrid_medium', wear: .35, ers: .6, critical: false, nextStop: { lap: 6, compound: 'hybrid_medium' } } as const;
  assert.equal(reviseRacePlan('push', facts).pace, 'overtake');
  assert.equal(reviseRacePlan('push', { ...facts, ers: .05 }).pace, 'balanced');
  assert.equal(reviseRacePlan('extend', facts).stop?.lap, 7);
  assert.equal(reviseRacePlan('extend', { ...facts, wear: .9 }).stop, undefined);
  assert.equal(reviseRacePlan('crossover', { ...facts, rainExpected: true }).stop?.compound, 'wet_tread');
  assert.equal(reviseRacePlan('protect', { ...facts, critical: true }).box, true);
});

test('Stewards only penalize reports with matching telemetry about the accused driver', () => {
  const report: StewardReview = { driverId: 'ai_1', driverName: 'Driver B', filedAtMs: 10_500, verdict: 'pending', reason: 'contact' };
  const incident: RaceIncident = { lap: 1, timeMs: 9000, s: .3, drivers: ['Driver A', 'Driver B'], driverIds: ['player', 'ai_1'],
    kind: 'contact', severity: .8, responsibleId: 'ai_1' };
  assert.equal(resolveStewardReport(report, [incident]).verdict, 'penalty');
  assert.equal(resolveStewardReport({ ...report, reason: 'unsafe_rejoin' }, [incident]).verdict, 'no_action');
  assert.equal(resolveStewardReport(report, [{ ...incident, responsibleId: 'player' }]).verdict, 'no_action');
  assert.equal(resolveStewardReport(report, [{ ...incident, timeMs: 80_000 }]).verdict, 'no_action');
});

test('Structural failures retire from a competitive race without points or podium; damaged wing alone stays repairable', () => {
  const track = compileTrack(TRACKS[0]);
  const { rules, physicsCars } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 2, 'pro', 'clear');
  rules.countdownLights = -1;
  const player = rules.racers.find(({ isPlayer }) => isPlayer)!;
  player.partDamage.frontWing = .99;
  assert.equal(stepRaceRules(rules, track, physicsCars, .02, false).playerFinishedJustNow, false);
  player.partDamage.steering = .98;
  assert.equal(stepRaceRules(rules, track, physicsCars, .02, false).playerFinishedJustNow, true);
  const result = buildRaceSummary('dnf', rules, track, null);
  const classified = result.classification.find(({ isPlayer }) => isPlayer)!;
  assert.ok(classified.retirement);
  assert.equal(classified.classified, false);
  assert.equal(classified.points, 0);
  assert.equal(result.medalEarned, null);
});

test('Aerodynamic wake applies at racing speed only behind an aligned car on asphalt', () => {
  const { physicsCars } = createInitialRaceRules(compileTrack(TRACKS[0]), 'quick_race', 'vanguard', 'savanna_gold', 2, 'pro', 'clear');
  const car = { ...physicsCars[0], yaw: 0, x: 0, y: 0, z: 0, speed: 40, surface: 'asphalt', offTrack: false, inPitCorridor: false } as const;
  const ahead = { ...physicsCars[1], yaw: 0, x: 0, y: 0, z: 8, speed: 35, offTrack: false, inPitCorridor: false };
  assert.ok(aerodynamicWake(car, [ahead]) > .5);
  assert.equal(aerodynamicWake(car, [{ ...ahead, x: 4 }]), 0);
  assert.equal(aerodynamicWake(car, [{ ...ahead, z: -8 }]), 0);
  assert.equal(aerodynamicWake({ ...car, surface: 'gravel' }, [ahead]), 0);
});
