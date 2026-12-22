import type { GraphicsQuality } from '../types/game';

/** Limit framebuffer area as well as density: a tablet or 4K monitor need not render at phone DPR. */
export function renderPixelRatio(quality: GraphicsQuality, mobile: boolean, software: boolean,
  width: number, height: number, density: number, autoScale: number): number {
  const pixels = Math.max(1, width * height);
  if (software) return Math.min(mobile ? .8 : 1, Math.sqrt(920_000 / pixels));
  const maxRatio = Math.min(Math.max(1, density), mobile ? 1.75 : 2);
  const budget = mobile ? 1_500_000 : 3_700_000;
  const full = Math.min(maxRatio, Math.sqrt(budget / pixels));
  if (quality === 'high') return full;
  if (quality === 'medium') return Math.min(full, mobile ? 1.15 : 1);
  if (quality === 'low') return Math.min(full, .75);
  return Math.min(full, Math.max(.75, full * autoScale));
}
