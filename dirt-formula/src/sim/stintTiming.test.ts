import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fastestTimedLap, formatRaceTime } from './raceTiming';
import { freshTyreTemperature, stepTyreStint, tyreTemperatureGrip } from './tyres';
import { loadSaveData } from '../storage/saveSystem';

test('Tyres accumulate stress with distance; sliding and dry wet-tyre use heat and wear more', () => {
  const dry = { surface: 'asphalt', abrasiveness: 0.9, paceMode: 'balanced',
    speedMs: 45, slipAngle: 0.02, brakeDemand: 0.1, wetness: 0, dt: 0.25 } as const;
  function stint(compound: 'hybrid_medium' | 'wet_tread', overrides: Partial<Parameters<typeof stepTyreStint>[0]>) {
    let temperatureC = freshTyreTemperature(compound);
    let wear = 0;
    for (let frame = 0; frame < 600; frame++) {
      const next = stepTyreStint({ ...dry, compound, temperatureC, ...overrides });
      temperatureC = next.temperatureC;
      wear += next.wearDelta;
    }
    return { temperatureC, wear };
  }
  const normal = stint('hybrid_medium', {});
  const slide = stint('hybrid_medium', { slipAngle: 0.31, brakeDemand: 0.6 });
  const wetOnDry = stint('wet_tread', {});
  const wetInRain = stint('wet_tread', { wetness: 0.85 });
  assert.ok(normal.wear > 0);
  assert.ok(slide.temperatureC > normal.temperatureC && slide.wear > normal.wear);
  assert.ok(wetOnDry.temperatureC > wetInRain.temperatureC && wetOnDry.wear > wetInRain.wear);
  assert.equal(stint('hybrid_medium', { speedMs: 0 }).wear, 0);
  assert.ok(tyreTemperatureGrip('hybrid_medium', slide.temperatureC) < tyreTemperatureGrip('hybrid_medium', 83));
});

test('Lap times carry across minute boundaries and untimed drivers cannot set fastest lap', () => {
  assert.equal(formatRaceTime(59_999.8), '1:00.000');
  assert.equal(formatRaceTime(68_392), '1:08.392');
  assert.equal(formatRaceTime(null), '—');
  assert.equal(fastestTimedLap([{ bestLapMs: null }, { bestLapMs: 0 }, { bestLapMs: 61_900 }, { bestLapMs: 59_900 }])?.bestLapMs, 59_900);
});

test('Older touch settings default to shift buttons; selecting a stick survives loading', () => {
  const load = (touch: object) => loadSaveData({ getItem: () => JSON.stringify({ settings: { touch } }) });
  assert.equal(load({ steeringMode: 'wheel' }).settings.touch.shifterStyle, 'buttons');
  assert.equal(load({ steeringMode: 'wheel', shifterStyle: 'stick' }).settings.touch.shifterStyle, 'stick');
});
