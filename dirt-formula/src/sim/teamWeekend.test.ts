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
import { evaluateTeamGoal, makeChampionshipCertificate } from './teamProgress';
import { careerRewardProgress, CAREER_REWARDS, equippedAppearance } from '../data/careerRewards';
import type { RaceResultSummary } from '../types/game';
import { createInitialRaceRules } from './raceRules';
import { barrierFoot, compileTrack, hasOuterBarrier, terrainHeightAt } from './trackMath';
import { collectRaceIncidents, isUnderLocalYellow } from './incidents';
import { getTeamWeekend, qualifyingOrder, rallyRoadOrder, rallySeasonCalendar, recommendedStrategy, savedSeasonCalendar, SEASON_YEARS, seasonCalendar } from './weekend';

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
    assert.equal(new Set(calendar.map(({ trackId }) => getWeekendSponsor(trackId, year).id)).size, 19);
    assert.ok(calendar.slice(1).every(({ trackId }, index) => getWeekendSponsor(trackId, year).id !== getWeekendSponsor(calendar[index].trackId, year).id));
  }
  assert.notEqual(seasonCalendar(2026)[0].trackId, seasonCalendar(2027)[0].trackId);
  assert.ok(TRACKS.some(({ id }) => getVenueRules(id).access === 'closed'));
  assert.ok(TRACKS.some(({ id }) => getVenueRules(id).access === 'test'));
  assert.deepEqual(['sprint', 'short', 'standard', 'long'].map((distance) =>
    worldRaceLaps(2700, distance as 'sprint' | 'short' | 'standard' | 'long')), [6, 12, 24, 40]);
});

test('A saved season uses its exact signup time and retains the original circuit list', () => {
  const enteredAt = '2026-12-05T12:43:10.113Z';
  const fresh = { ...season(), seasonYear: 2027, enteredAt, teamStrategy: 'conserve' as const };
  const calendar = savedSeasonCalendar(fresh);
  assert.equal(calendar[0].date, enteredAt);
  assert.equal(calendar[1].date, '2026-12-19T12:43:10.113Z');
  assert.equal(calendar.length, 24);
  const legacy = { ...fresh, enteredAt: undefined, trackIds: fresh.trackIds.slice(0, 10) };
  assert.equal(savedSeasonCalendar(legacy).length, 10);
  assert.equal(savedSeasonCalendar(legacy)[9].date.length, 10);
  assert.equal(getTeamWeekend(fresh, 6, 'clear').pace, 'eco');
  assert.equal(recommendedStrategy('rift_valley', 40, 'clear', 'attack').pace, 'overtake');
});

test('Rally calendars use 14 spaced rounds and road order follows the championship standings', () => {
  const enteredAt = '2026-12-10T09:00:00.000Z';
  const calendar = rallySeasonCalendar(2026, enteredAt);
  assert.equal(calendar.length, 14);
  assert.equal(new Set(calendar.map(({ trackId }) => trackId)).size, 14);
  assert.equal(calendar[0].date, enteredAt);
  assert.equal(calendar[1].date, '2026-12-31T09:00:00.000Z');
  const state = { ...season(), format: 'club' as const, trackIds: calendar.map(({ trackId }) => trackId) };
  assert.equal(rallyRoadOrder(state)[0].driver.isPlayer, true, 'opening-stage ties start the player first');
  state.standings[0].points = 14;
  state.standings[1].points = 22;
  assert.equal(rallyRoadOrder(state)[0].driver.racerId, state.standings[1].racerId);
  const rallyWeekend = getTeamWeekend(state, 1, 'auto');
  assert.equal(rallyWeekend.rallyStageTrackIds?.length, 3);
  assert.equal(new Set(rallyWeekend.rallyStageTrackIds).size, 3, 'a rally weekend uses three distinct stage routes');
  assert.equal(rallyWeekend.powerStage, false);
  state.weekend = { ...rallyWeekend, liveryId: 'cobalt_factory' };
  assert.equal(rallyRoadOrder(state).find(({ driver }) => driver.isPlayer)?.driver.liveryId, 'cobalt_factory');
  const nextStage = { ...state, weekend: { ...rallyWeekend, rallyStageIndex: 1, rallyStageTimesByRacer: {
    ai_1: [{ rawTimeMs: 80_000, penaltySeconds: 0, finished: true }],
    ai_2: [{ rawTimeMs: 70_000, penaltySeconds: 0, finished: true }],
  } } };
  assert.equal(rallyRoadOrder(nextStage)[0].driver.racerId, 'ai_2', 'next-stage order follows the provisional rally times');
  const finalWeekend = getTeamWeekend({ ...state, roundIndex: 13 }, 1, 'clear');
  assert.equal(finalWeekend.powerStage, false);
  assert.equal(getTeamWeekend({ ...state, roundIndex: 13, weekend: { ...finalWeekend, rallyStageIndex: 2 } }, 1, 'clear').powerStage, true);
});

test('A contracted team can choose a weekend livery for both cars without erasing constructor identity', () => {
  const entered = season();
  entered.contract = {
    id: '2026:cobalt_factory', teamId: 'cobalt_factory', teamName: 'Cobalt Works', carId: entered.carId,
    teammate: 'T. Otieno', reserve: 'L. Mensah', goal: 'points', recommendedProfile: 'adaptive',
  };
  entered.weekend = { ...getTeamWeekend(entered, 6, 'clear'), liveryId: 'cobalt_factory' };
  const grid = qualifyingOrder(entered, 2700, 'clear').map(({ driver }) => driver);
  assert.equal(grid.filter((driver) => driver.teamId === 'player_team').length, 2);
  assert.ok(grid.filter((driver) => driver.teamId === 'player_team').every((driver) => driver.liveryId === 'cobalt_factory'));
  assert.ok(grid.filter((driver) => driver.teamId === 'cobalt_factory').every((driver) => driver.liveryId === 'cobalt_factory:weekend'));
  assert.equal(new Set(grid.map(({ teamId }) => teamId)).size, 6);
});

test('Round goals rely on actual driver results and the PNG award is gated on season completion', () => {
  const state = { ...season(), enteredAt: '2026-12-05T12:00:00.000Z' };
  const finalRound = state.trackIds.length - 1;
  const result = {
    mode: 'championship', trackId: state.trackIds.at(-1), playerPosition: 3, cleanRace: true, penaltySeconds: 0,
    classification: [
      { isPlayer: true, teamId: 'player_team', position: 3, finished: true, classified: true, points: 15 },
      { isPlayer: false, teamId: 'player_team', position: 8, finished: true, classified: true, points: 4 },
    ],
  } as RaceResultSummary;
  state.roundIndex = finalRound;
  state.weekend = { ...getTeamWeekend(state, 6, 'clear'), goal: 'team' };
  const debrief = evaluateTeamGoal(state, result);
  assert.equal(debrief.achieved, true);
  assert.equal(debrief.teammatePoints, 4);
  assert.equal(evaluateTeamGoal(state, { ...result, classification: result.classification.slice(0, 1) }).achieved, false);
  assert.equal(makeChampionshipCertificate(state, result, state.enteredAt), null);
  const award = makeChampionshipCertificate({ ...state, completedRounds: finalRound + 1 }, result, state.enteredAt);
  assert.equal(award?.rounds, 24);
  assert.equal(award?.driver, 'Racer');
  assert.equal(makeChampionshipCertificate({ ...state, completedRounds: 24 }, { ...result, trackId: state.trackIds[0] }, state.enteredAt), null);

  const save = { ...createDefaultSaveData(), driverKit: 'season-kit' };
  assert.equal(equippedAppearance(save).driverAppearance, undefined);
  const completed = { ...save, championshipCertificates: [award!] };
  assert.equal(careerRewardProgress(completed, CAREER_REWARDS.find(({ id }) => id === 'season-kit')!), 1);
  assert.ok(equippedAppearance(completed).driverAppearance?.helmet);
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
