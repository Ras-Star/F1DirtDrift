export const FIXED_DT = 1 / 60;
export const MAX_FRAME_TIME = 0.25;

/** Keep physics at 60 Hz, including on slow displays, without unbounded catch-up after a stall. */
export function advanceSimulation(
  remainder: number,
  elapsed: number,
  step: (dt: number) => void
): number {
  const carry = Number.isFinite(remainder) ? Math.max(0, Math.min(FIXED_DT, remainder)) : 0;
  const frame = Number.isFinite(elapsed) ? Math.max(0, Math.min(MAX_FRAME_TIME, elapsed)) : 0;
  const available = carry + frame;
  const steps = Math.min(15, Math.floor((available + 1e-10) / FIXED_DT));
  for (let i = 0; i < steps; i++) step(FIXED_DT);
  return Math.max(0, available - steps * FIXED_DT);
}
