import { GLOBAL_VENUES } from './globalCircuits';

export const VENUE_RULES = {
  lake_victoria: { access: 'test', start: 'gantry', cue: 'Lake straight · slipstream to Turn 1' },
  rift_valley: { access: 'closed', start: 'marshal', cue: 'Loose launch · brake before the first crest' },
  dune_basin: { access: 'closed', start: 'tower', cue: 'Night launch · avoid wheelspin on sand' },
  kalahari_flats: { access: 'test', start: 'marshal', cue: 'Wide gravel launch · find clean air' },
  kilimanjaro_pass: { access: 'closed', start: 'marshal', cue: 'Uphill grid · build traction before the climb' },
  atlantic_coast: { access: 'test', start: 'tower', cue: 'Coastal grid · leave room into the first bend' },
  nordic_timber: { access: 'closed', start: 'marshal', cue: 'Forest start · tight approach to Turn 1' },
  serengeti_circuit: { access: 'test', start: 'gantry', cue: 'Wide grid · set up the outside line' },
  ngong_ridge: { access: 'test', start: 'marshal', cue: 'Highland launch · rally mode on loose surfaces' },
  maputo_harbor: { access: 'closed', start: 'tower', cue: 'Harbor launch · space closes at the wall' },
} as const;

export function getVenueRules(trackId: string) {
  return VENUE_RULES[trackId as keyof typeof VENUE_RULES] ?? GLOBAL_VENUES[trackId]?.rules ?? VENUE_RULES.lake_victoria;
}
