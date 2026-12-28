import type { LiveRaceStrategy, PartDamage, PaceMode, PitStrategyStop, RaceIncident, RaceStrategyCall, StewardReview, TyreCompound } from '../types/game';

export const STRATEGY_CALLS: Record<RaceStrategyCall, { label: string; driver: string }> = {
  push: { label: 'Use boost', driver: 'I have clear track. Can I use the energy boost now?' },
  protect: { label: 'Save the tyres', driver: 'The tyres are sliding. Let’s slow the wear this lap.' },
  crossover: { label: 'Prepare rain tyres', driver: 'Grip is changing. Should we prepare for wet tyres?' },
  extend: { label: 'Stay out one more lap', driver: 'Can we stay out one more lap?' },
  box: { label: 'Pit this lap', driver: 'Pit this lap. Confirm the tyres.' },
};

export function reviseRacePlan(call: RaceStrategyCall, facts: {
  lap: number; totalLaps: number; wetness: number; rainExpected: boolean; current: TyreCompound;
  dry: TyreCompound; wear: number; ers: number; nextStop?: PitStrategyStop; critical: boolean;
}): { label: string; reply: string; pace?: PaceMode; stop?: PitStrategyStop; box?: boolean } {
  const tyre = facts.wetness > .5 || (call === 'crossover' && facts.rainExpected) ? 'wet_tread' : facts.dry;
  if (facts.critical && call !== 'box') return { label: 'Car damage: pit now', reply: 'The car is no longer safe to race. Ignore the tyre plan and pit now.', stop: { lap: facts.lap, compound: tyre }, box: true };
  switch (call) {
    case 'push':
      return facts.ers < .18 || facts.wear > .71
        ? { label: 'Save the energy', pace: 'balanced', reply: facts.ers < .18 ? 'Not yet. The energy reserve is low; build it first.' : 'The tyres need care. Keep the balanced pace.' }
        : { label: 'Boost approved', pace: 'overtake', reply: 'Boost approved. Use the energy now; we’ll check the tyres again next lap.' };
    case 'protect':
      return { label: 'Saving tyres', pace: 'eco', reply: 'Copy. Save energy and avoid sliding into the corners. You can still pit if grip drops.' };
    case 'extend': {
      const lap = Math.max(facts.lap, facts.nextStop?.lap ?? facts.lap) + 1;
      if (facts.wear > .77 || facts.wetness > .68 && facts.current !== 'wet_tread' || lap >= facts.totalLaps) {
        return { label: 'Pit plan unchanged', reply: 'Stay with the current pit lap; tyre grip or race distance makes extending too risky.' };
      }
      return { label: 'Stay out to lap ' + lap, pace: 'eco', stop: { lap, compound: facts.nextStop?.compound ?? tyre }, reply: 'Stay out to lap ' + lap + '. Use smooth steering to protect the tyres.' };
    }
    case 'crossover':
      return { label: 'Rain tyre check', stop: { lap: facts.lap, compound: tyre }, box: facts.current !== tyre,
        reply: tyre === 'wet_tread' ? 'Prepare the rain tyres. The track is wet enough to switch.' : 'Keep the dry tyres. The track is not wet enough to switch.' };
    case 'box':
      return { label: 'Pit stop confirmed', stop: { lap: facts.lap, compound: tyre }, box: true, reply: 'Pit stop confirmed. Slow down at the pit entry and stop at your team’s mark.' };
  }
}

export function structuralFailure(parts: PartDamage) {
  if (parts.steering >= .96 || parts.suspension >= .96) return { critical: true, reason: 'Structural failure · steering or suspension' };
  if (parts.steering >= .8 && parts.suspension >= .72 || parts.suspension >= .86 && parts.frontWing >= .67) {
    return { critical: false, reason: 'Chassis damage beyond pit repair' };
  }
  return null;
}

export function resolveStewardReport(report: StewardReview, incidents: RaceIncident[]): StewardReview {
  const support = incidents.find((event) => event.kind === 'contact' && (event.severity ?? 0) >= .55 &&
    (report.incidentMs === undefined ? (event.driverIds ?? []).includes('player') : event.timeMs === report.incidentMs) && (event.driverIds ?? []).includes(report.driverId) &&
    Math.abs(report.filedAtMs - event.timeMs) <= 14_000 &&
    (report.reason === 'unsafe_rejoin' ? event.unsafeRejoinId === report.driverId : event.responsibleId === report.driverId));
  return { ...report, verdict: support ? 'penalty' : 'no_action',
    explanation: support ? 'Telemetry confirms the infringement. Five seconds added.' : 'No further action. The telemetry did not establish an infringement.' };
}

export function appendRadio(log: LiveRaceStrategy['transcript'], message: LiveRaceStrategy['transcript'][number]) {
  return [...log.slice(-11), message];
}
