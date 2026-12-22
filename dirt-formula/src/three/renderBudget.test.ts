import assert from 'node:assert/strict';
import test from 'node:test';
import { renderPixelRatio } from './renderBudget';

test('small high-density phones get a sharper auto image without exceeding the framebuffer budget', () => {
  const ratio = (scale: number) => renderPixelRatio('auto', true, false, 844, 390, 3, scale);
  assert.ok(ratio(.85) > 1.4);
  assert.ok(ratio(.4) < ratio(.85));
  assert.ok(844 * 390 * ratio(1) ** 2 <= 1_500_001);
  assert.equal(renderPixelRatio('medium', true, false, 844, 390, 3, 1), 1.15);
});

test('large and software displays respect pixel budgets even at maximum quality', () => {
  for (const [width, height, mobile, software, budget] of [
    [1366, 1024, true, false, 1_500_000],
    [3840, 2160, false, false, 3_700_000],
    [3840, 2160, false, true, 920_000],
  ] as const) {
    for (const quality of ['high', 'auto', 'medium', 'low'] as const) {
      const ratio = renderPixelRatio(quality, mobile, software, width, height, 3, 1);
      assert.ok(width * height * ratio ** 2 <= budget + 1);
    }
  }
});
