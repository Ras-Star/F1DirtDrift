import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPodiumScene } from './podiumBuilder';
import { driverIdentity } from '../data/driverIdentity';

test('Winning engineer shares the top step without displacing the three drivers', () => {
  const rows = ['A. Vega', 'K. Osei', 'L. Mensah'].map((name, i) => ({
    racerId: String(i), name, position: i + 1, isPlayer: false, carName: 'Formula',
    finished: true, rawTimeMs: 50000 + i, penaltySeconds: 0, classifiedTimeMs: 50000 + i,
    bestLapMs: null, pitStops: 0, points: 0,
  }));
  const scene = buildPodiumScene(rows, new Map());
  const engineer = scene.group.getObjectByName('Winning race engineer');
  assert.ok(engineer);
  assert.equal(scene.raisedArms.length, 8);
  assert.equal(scene.raisedArms.filter(arm => arm.parent === engineer).length, 2);
  assert.equal(new Set(rows.map(row => driverIdentity(row.name).helmet)).size, 3);
});
