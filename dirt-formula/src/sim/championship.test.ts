import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRACKS } from '../data/tracks';
import { getCarById } from '../data/cars';
import { getVenueDesign } from '../data/venueDesign';
import type { ChampionshipState } from '../types/game';
import { createChampionshipGrid, getConstructorStandings, nextChampionshipEvent, scoreChampionshipRound, worldRaceLaps, WORLD_RACE_DISTANCE_KM } from './championship';
import { buildRaceSummary, createInitialRaceRules, stepRaceRules } from './raceRules';
import { compileTrack, getInterpolatedTrackPoint, projectOntoTrack } from './trackMath';

const player = { name: 'Nia Kamau', carId: 'vanguard', liveryId: 'cobalt_factory' };

test('World lines up twelve separate cars and six pairs; Club and Quick Race keep six', () => {
  const grid = createChampionshipGrid('world', player);
  assert.equal(new Set(grid.map((driver) => driver.racerId)).size, 12);
  assert.equal(getConstructorStandings(grid).length, 6);
  assert.equal(new Set(grid.map((driver) => driver.raceNumber)).size, 12);
  assert.equal(new Set(grid.filter((driver) => driver.teamId !== 'player_team').map((driver) => driver.liveryId)).size, 5);
  for (const team of getConstructorStandings(grid)) {
    assert.equal(grid.filter((driver) => driver.teamId === team.id).length, 2);
  }
  for (const venue of TRACKS) {
    const track = compileTrack(venue);
    const { rules, physicsCars } = createInitialRaceRules(track, 'championship', player.carId, player.liveryId, 2, 'pro', 'clear', undefined, undefined, player.name, grid);
    assert.equal(rules.racers.length, 12);
    assert.equal(physicsCars.length, new Set(physicsCars.map(({ x, z }) => x + ',' + z)).size);
    assert.equal(rules.racers.filter((driver) => driver.isPlayer).length, 1);
  }
  const rallyGrid = createChampionshipGrid('club', { ...player, carId: 'terra_raid' });
  assert.equal(rallyGrid.length, 6);
  assert.equal(new Set(rallyGrid.map(({ teamId }) => teamId)).size, 6);
  assert.equal(new Set(rallyGrid.map(({ raceNumber }) => raceNumber)).size, 6);
  assert.ok(rallyGrid.every(({ carId }) => getCarById(carId).cockpit.defaultWheelType === 'rally'));
  const quick = createInitialRaceRules(compileTrack(TRACKS[0]), 'quick_race', player.carId, player.liveryId, 2, 'pro', 'clear');
  assert.equal(quick.rules.racers.length, 6);
});

test('The full grid scores through tenth, updates both titles once, and resumes after reload', () => {
  const track = compileTrack(TRACKS[0]);
  const standings = createChampionshipGrid('world', player);
  const { rules } = createInitialRaceRules(track, 'championship', player.carId, player.liveryId, 2, 'pro', 'clear', undefined, undefined, player.name, standings);
  rules.racers.forEach((driver, index) => {
    driver.finished = index !== 11;
    driver.rawFinishTimeMs = index === 11 ? null : 100_000 + index * 1_000;
  });
  const summary = buildRaceSummary('world-test', rules, track, null);
  assert.deepEqual(summary.classification.map((entry) => entry.points), [25, 18, 15, 12, 10, 8, 6, 4, 2, 1, 0, 0]);
  assert.equal(summary.medalEarned, null);
  const season: ChampionshipState = { active: true, trackIds: TRACKS.slice(0, 2).map((venue) => venue.id),
    roundIndex: 0, completedRounds: 0, format: 'world', carId: player.carId, difficulty: 'pro', standings };
  const scored = scoreChampionshipRound(season, summary);
  assert.equal(getConstructorStandings(scored.standings)[0].points, 43);
  assert.equal(scoreChampionshipRound(scored, summary), scored);
  const reloaded = JSON.parse(JSON.stringify(scored)) as ChampionshipState;
  const secondRound = nextChampionshipEvent(reloaded);
  assert.equal(secondRound?.roundIndex, 1);
  assert.equal(nextChampionshipEvent(scoreChampionshipRound(secondRound!, summary)), null);
  assert.equal(nextChampionshipEvent({ ...season, completedRounds: undefined, roundIndex: 1 })?.roundIndex, 1);
});

test('The chosen World distance rounds up separately for every circuit', () => {
  const scheduled = TRACKS.map((venue) => {
    const { totalLength } = compileTrack(venue);
    const full = worldRaceLaps(totalLength, 'full');
    assert.ok(full * totalLength > WORLD_RACE_DISTANCE_KM.full * 1000);
    assert.ok((full - 1) * totalLength <= WORLD_RACE_DISTANCE_KM.full * 1000);
    assert.ok(worldRaceLaps(totalLength, 'quarter') < worldRaceLaps(totalLength, 'half'));
    return full;
  });
  assert.ok(new Set(scheduled).size > 1);
});

test('Lapped World drivers finish at the flag and get points only if classified', () => {
  const track = compileTrack(TRACKS[0]);
  const grid = createChampionshipGrid('world', player);
  const { rules, physicsCars } = createInitialRaceRules(track, 'championship', player.carId, player.liveryId, 20, 'pro', 'clear', undefined, undefined, player.name, grid);
  const front = rules.racers[0];
  const playerDriver = rules.racers.at(-1)!;
  rules.countdownLights = -1;
  rules.raceElapsedMs = 900_000;
  // The leader crosses first; the player reaches the same line a lap down.
  for (const [driver, laps, start] of [[front, 19, 0.999], [playerDriver, 18, 0.998]] as const) {
    const phys = physicsCars[rules.racers.indexOf(driver)];
    const position = getInterpolatedTrackPoint(track, 0.0004);
    phys.lastProj = projectOntoTrack(track, position.x, position.z);
    driver.splineS = start;
    driver.totalProgress = laps + start;
    driver.completedLaps = laps;
    driver.nextCheckpoint = track.spec.checkpointFractions.length;
    driver.currentLapStartMs = rules.raceElapsedMs - 44_000;
  }
  const events = stepRaceRules(rules, track, physicsCars, 0.016, false);
  assert.equal(front.completedLaps, 20);
  assert.equal(playerDriver.completedLaps, 19);
  assert.equal(events.playerFinishedJustNow, true);
  const results = buildRaceSummary('lapped-world', rules, track, null);
  const lapped = results.classification.find((row) => row.isPlayer)!;
  assert.equal(lapped.lapsCompleted, 19);
  assert.equal(lapped.classified, true);
  playerDriver.completedLaps = 17;
  const belowThreshold = buildRaceSummary('lapped-world', rules, track, null).classification.find((row) => row.isPlayer)!;
  assert.equal(belowThreshold.classified, false);
  assert.equal(belowThreshold.points, 0);
});

test('Each circuit has its own skyline and service times vary across paddocks', () => {
  const venues = TRACKS.map((track) => getVenueDesign(track.id));
  assert.equal(new Set(venues.map((venue) => JSON.stringify([venue.skyline, venue.horizonProfile]))).size, TRACKS.length);
  assert.ok(new Set(venues.map((venue) => venue.pit)).size >= 5);
  assert.ok(new Set(venues.map((venue) => venue.tyreServiceSeconds)).size >= 5);
});
