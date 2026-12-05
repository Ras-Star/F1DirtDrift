import type { LiveRaceStrategy, PartDamage, PaceMode, PitStrategyStop, RaceIncident, RaceStrategyCall, StewardReview, TyreCompound } from '../types/game';

export const STRATEGY_CALLS: Record<RaceStrategyCall, { label: string; driver: string }> = {
  push: { label: 'Push now', driver: 'I have clear air. Can we push this stint?' },
  protect: { label: 'Protect the tyres', driver: 'The tyres are sliding. Let’s manage this stint.' },
  crossover: { label: 'Cover the weather', driver: 'Grip is changing. Set up the crossover stop.' },
  extend: { label: 'Extend one lap', driver: 'Can we stay out one more lap?' },
  box: { label: 'Box this lap', driver: 'Box this lap. Confirm the tyres.' },
};

export function reviseRacePlan(call: RaceStrategyCall, facts: {
  lap: number; totalLaps: number; wetness: number; rainExpected: boolean; current: TyreCompound;
  dry: TyreCompound; wear: number; ers: number; nextStop?: PitStrategyStop; critical: boolean;
}): { label: string; reply: string; pace?: PaceMode; stop?: PitStrategyStop; box?: boolean } {
  const tyre = facts.wetness > .5 || (call === 'crossover' && facts.rainExpected) ? 'wet_tread' : facts.dry;
  if (facts.critical && call !== 'box') return { label: 'Damage priority', reply: 'The chassis isn’t safe. Disregard the stint plan and bring the car in now.', stop: { lap: facts.lap, compound: tyre }, box: true };
  switch (call) {
    case 'push':
      return facts.ers < .18 || facts.wear > .71
        ? { label: 'Hold the baseline', pace: 'balanced', reply: facts.ers < .18 ? 'Not yet. Deployment is too low; build charge first.' : 'The tyres won’t take it. Keep your current pace.' }
        : { label: 'Push stint', pace: 'overtake', reply: 'Push approved. Deploy now and check back when the tyres start going off.' };
    case 'protect':
      return { label: 'Tyre conservation', pace: 'eco', reply: 'Copy. Harvest energy and avoid sliding on entry. The pit window stays open.' };
    case 'extend': {
      const lap = Math.max(facts.lap, facts.nextStop?.lap ?? facts.lap) + 1;
      if (facts.wear > .77 || facts.wetness > .68 && facts.current !== 'wet_tread' || lap >= facts.totalLaps) {
        return { label: 'Keep the current window', reply: 'Extension declined. Grip or remaining distance is too tight.' };
      }
      return { label: 'Extended stint', pace: 'eco', stop: { lap, compound: facts.nextStop?.compound ?? tyre }, reply: 'Extend to lap ' + lap + '. Keep the tyre temperatures down.' };
    }
    case 'crossover':
      return { label: 'Weather crossover', stop: { lap: facts.lap, compound: tyre }, box: facts.current !== tyre,
        reply: tyre === 'wet_tread' ? 'Prepare wets. We’re covering rain at the next visit.' : 'Prepare the dry compound. The readings don’t justify wets.' };
    case 'box':
      return { label: 'Box confirmed', stop: { lap: facts.lap, compound: tyre }, box: true, reply: 'Box confirmed. Brake before the limiter line and stop on your marks.' };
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
    (event.driverIds ?? []).includes('player') && (event.driverIds ?? []).includes(report.driverId) &&
    Math.abs(report.filedAtMs - event.timeMs) <= 14_000 &&
    (report.reason === 'unsafe_rejoin' ? event.unsafeRejoinId === report.driverId : event.responsibleId === report.driverId));
  return { ...report, verdict: support ? 'penalty' : 'no_action',
    explanation: support ? 'Telemetry confirms the infringement. Five seconds added.' : 'No further action. The telemetry did not establish an infringement.' };
}

export function appendRadio(log: LiveRaceStrategy['transcript'], message: LiveRaceStrategy['transcript'][number]) {
  return [...log.slice(-11), message];
}
