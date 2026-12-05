type PitArchitecture = 'canopies' | 'workshops' | 'containers' | 'lodge' | 'hangar';
type Landmark = 'islands' | 'scarps' | 'dunes' | 'mesas' | 'summit' | 'cliffs' | 'pines' | 'kopjes' | 'ridges' | 'breakwater';

import { GLOBAL_VENUES } from './globalCircuits';

export interface VenueDesign {
  pit: PitArchitecture;
  pad: number;
  wall: number;
  trim: number;
  skyline: Landmark;
  horizonProfile?: { phase: number; elevationScale: number; depthScale: number };
  horizon: number;
  tyreServiceSeconds: number;
}

const VENUES: Record<string, VenueDesign> = {
  lake_victoria:     { pit: 'canopies',   pad: 0x6e6354, wall: 0xe2dbbd, trim: 0x29bfb1, skyline: 'islands',    horizon: 0x567771, tyreServiceSeconds: 2.45 },
  rift_valley:       { pit: 'workshops',  pad: 0x735747, wall: 0x633e30, trim: 0xf28c47, skyline: 'scarps',     horizon: 0x815c50, tyreServiceSeconds: 2.75 },
  dune_basin:        { pit: 'canopies',   pad: 0xa4835a, wall: 0xffdfad, trim: 0xc34e25, skyline: 'dunes',      horizon: 0xb07852, tyreServiceSeconds: 3.05 },
  kalahari_flats:    { pit: 'hangar',     pad: 0x6b554c, wall: 0x525c73, trim: 0xffbf40, skyline: 'mesas',      horizon: 0x7e5648, tyreServiceSeconds: 2.55 },
  kilimanjaro_pass:  { pit: 'lodge',      pad: 0x62635b, wall: 0x535c59, trim: 0xdf573b, skyline: 'summit',     horizon: 0x647183, tyreServiceSeconds: 3.15 },
  atlantic_coast:    { pit: 'workshops',  pad: 0x728586, wall: 0xcad4cf, trim: 0xf26e73, skyline: 'cliffs',     horizon: 0x51717a, tyreServiceSeconds: 2.65 },
  nordic_timber:     { pit: 'lodge',      pad: 0x5f665d, wall: 0x7d3933, trim: 0xe8dcb8, skyline: 'pines',      horizon: 0x416058, tyreServiceSeconds: 2.90 },
  serengeti_circuit: { pit: 'canopies',   pad: 0x887353, wall: 0xe5ce8e, trim: 0x9c252d, skyline: 'kopjes',     horizon: 0x8c7353, tyreServiceSeconds: 2.85 },
  ngong_ridge:       { pit: 'hangar',     pad: 0x626d74, wall: 0x8ba0a7, trim: 0x61da91, skyline: 'ridges',     horizon: 0x526958, tyreServiceSeconds: 2.60 },
  maputo_harbor:     { pit: 'containers', pad: 0x5d666d, wall: 0x244762, trim: 0xf6b547, skyline: 'breakwater', horizon: 0x536879, tyreServiceSeconds: 2.50 },
};

export function getVenueDesign(trackId: string): VenueDesign {
  return VENUES[trackId] ?? GLOBAL_VENUES[trackId]?.design ?? VENUES.lake_victoria;
}
