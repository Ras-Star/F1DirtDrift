import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveStewardReport } from './raceDecisions';
import type { RaceIncident, StewardReview } from '../types/game';

test('Commission can adjudicate AI-only contact but cannot blame the other driver or reuse another incident', () => {
  const collision: RaceIncident = {kind:'contact',lap:2,s:.32,timeMs:23000,drivers:['A','B'],driverIds:['a','b'],responsibleId:'b',severity:.82};
  const report: StewardReview = {driverId:'b',driverName:'B',reason:'contact',filedAtMs:23000,incidentMs:23000,verdict:'pending'};
  assert.equal(resolveStewardReport(report,[collision]).verdict,'penalty');
  assert.equal(resolveStewardReport({...report, driverId:'a'},[collision]).verdict,'no_action');
  assert.equal(resolveStewardReport({...report, incidentMs:21500},[collision]).verdict,'no_action');
  assert.equal(resolveStewardReport({...report, reason:'unsafe_rejoin'},[{...collision,unsafeRejoinId:'b'}]).verdict,'penalty');
});
