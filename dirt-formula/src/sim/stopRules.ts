/** Sporting rule for our circuit championship, not for rally or timed sessions. */
export function minimumStops(laps: number) {
  if (laps < 2) return 0;
  return laps < 12 ? 1 : laps < 30 ? 2 : 3;
}
export const missedStopSeconds = 45;
