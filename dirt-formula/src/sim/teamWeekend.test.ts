import assert from 'node:assert/strict';
import test from 'node:test';
import { TRACKS, getTrackById } from '../data/tracks';
import { getVenueRules } from '../data/venueRules';
import { getWeekendSponsor } from '../data/sponsors';
import { createDefaultSaveData, saveActiveChampionship } from '../storage/saveSystem';
import type { ChampionshipState, RaceIncident } from '../types/game';
import { applyChassisSetup } from './carSetup';
import { getCarById } from '../data/cars';
import { isCarCommitted, createChampionshipGrid, worldRaceLaps } from './championship';
import { createInitialRaceRules } from './raceRules';
import { barrierFoot, compileTrack, hasOuterBarrier, terrainHeightAt } from './trackMath';
import { collectRaceIncidents, isUnderLocalYellow } from './incidents';
import { getTeamWeekend, qualifyingOrder, recommendedStrategy, SEASON_YEARS, seasonCalendar } from './weekend';

function season(carId = 'vanguard'): ChampionshipState {
  return {
    active: true, trackIds: TRACKS.map((track) => track.id), carId, difficulty: 'pro',
    roundIndex: 0, format: 'world', distance: 'sprint',
    standings: createChampionshipGrid('world', { name: 'Racer', carId, liveryId: 'savanna_gold' }),
  };
}

test('Every published season has dated rounds, distinct venue partners and accessible test venues', () => {
  for (const year of SEASON_YEARS) {
    const calendar = seasonCalendar(year);
    assert.equal(new Set(calendar.map(({ trackId }) => trackId)).size, TRACKS.length);
    assert.ok(calendar.every(({ date }, index) => date.startsWith(String(year)) && (!index || date > calendar[index - 1].date)));
    assert.equal(new Set(calendar.map(({ trackId }) => getWeekendSponsor(trackId, year).id)).size, TRACKS.length);
  }
  assert.notEqual(seasonCalendar(2026)[0].trackId, seasonCalendar(2027)[0].trackId);
  assert.ok(TRACKS.some(({ id }) => getVenueRules(id).access === 'closed'));
  assert.ok(TRACKS.some(({ id }) => getVenueRules(id).access === 'test'));
  assert.deepEqual(['sprint', 'short', 'standard', 'long'].map((distance) =>
    worldRaceLaps(2700, distance as 'sprint' | 'short' | 'standard' | 'long')), [6, 12, 24, 40]);
});

test('A chassis stays reserved across parked seasons and is released only when its own season ends', () => {
  const first = season();
  const second = season('terra_raid');
  let save = saveActiveChampionship(createDefaultSaveData(), first);
  save = saveActiveChampionship(save, second);
  assert.equal(isCarCommitted(save, first.carId), true);
  assert.equal(isCarCommitted(save, second.carId), true);
  save = saveActiveChampionship(save, { ...first, roundIndex: 1, completedRounds: 1 });
  assert.equal(save.activeChampionship?.roundIndex, 1);
  assert.equal(save.parkedChampionships?.[0].carId, second.carId);
  save = saveActiveChampionship(save, null);
  assert.equal(save.activeChampionship?.carId, second.carId);
  assert.equal(isCarCommitted(save, first.carId), false);
});

test('Qualifying promotes a clean fast lap and defaults an untimed driver to the back', () => {
  const state = season();
  const track = compileTrack(getTrackById(state.trackIds[0]));
  state.weekend = getTeamWeekend(state, 6, 'clear');
  assert.equal(qualifyingOrder(state, track.totalLength, 'clear').at(-1)?.driver.isPlayer, true);
  state.weekend.qualifyingBestMs = 10_000;
  const grid = qualifyingOrder(state, track.totalLength, 'clear').map(({ driver }) => driver);
  assert.equal(grid[0].isPlayer, true);
  const { rules } = createInitialRaceRules(track, 'championship', state.carId, 'savanna_gold', 6, 'pro', 'clear',
    undefined, undefined, undefined, grid);
  assert.equal(rules.racers[0].isPlayer, true);
});

test('Longer, rougher and wet sessions use different pit plans and setup changes physics', () => {
  const sprint = recommendedStrategy('kalahari_flats', 6, 'clear');
  const endurance = recommendedStrategy('kalahari_flats', 80, 'clear');
  assert.ok(endurance.stops.length > sprint.stops.length);
  assert.equal(recommendedStrategy('kalahari_flats', 40, 'rain').startingCompound, 'wet_tread');
  assert.ok(endurance.stops.every((stop, index) => stop.lap > (endurance.stops[index - 1]?.lap ?? 1) && stop.lap < 80));
  const baseline = getCarById('vanguard').stats;
  assert.ok(applyChassisSetup(baseline, 'tarmac').asphaltGrip > baseline.asphaltGrip);
  assert.ok(applyChassisSetup(baseline, 'gravel').suspensionTravel > baseline.suspensionTravel);
  assert.ok(applyChassisSetup(baseline, 'gravel').asphaltGrip < baseline.asphaltGrip);
});

test('The DRC reports measured incidents once and limits yellows to the affected sector', () => {
  const track = compileTrack(TRACKS[0]);
  const { rules, physicsCars } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 6, 'pro', 'clear');
  const racer = rules.racers[0];
  racer.splineS = 0.25;
  const history: RaceIncident[] = [];
  const impact = { type: 'barrier' as const, x: 1, y: 0, z: 0, carAId: racer.id, severity: 0.6 };
  assert.equal(collectRaceIncidents(history, rules.racers, physicsCars, [{ ...impact, severity: 0.05 }], 1000), undefined);
  assert.equal(collectRaceIncidents(history, rules.racers, physicsCars, [impact], 2000)?.kind, 'impact');
  assert.equal(collectRaceIncidents(history, rules.racers, physicsCars, [impact], 2300), undefined);
  assert.equal(isUnderLocalYellow(history, 0.2, 3500), true);
  assert.equal(isUnderLocalYellow(history, 0.55, 3500), false);
  assert.equal(isUnderLocalYellow(history, 0.2, 9000), false);
});

test('Barrier rails follow the terrain without closing the pit entrance, and launch styles vary', () => {
  const starts = new Set<number>();
  for (const venue of TRACKS) {
    const track = compileTrack(venue);
    const section = track.samples[0];
    assert.equal(hasOuterBarrier(track, section.s, 1), false);
    assert.equal(hasOuterBarrier(track, section.s, -1), true);
    const foot = barrierFoot(track, section, -1);
    assert.equal(foot.y, terrainHeightAt(track, foot.x, foot.z));
    const { rules } = createInitialRaceRules(track, 'quick_race', 'vanguard', 'savanna_gold', 6, 'pro', 'clear');
    starts.add(rules.countdownTimer);
  }
  assert.equal(starts.size, 3);
});
