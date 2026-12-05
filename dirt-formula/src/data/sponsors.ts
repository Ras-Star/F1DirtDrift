export interface SponsorEntry {
  id: string;
  title: string;
  tagline: string;
  eyebrow: string;
  accentColor: string;
  secondaryColor: string;
  bgColor: string;
  /** Asset path relative to the public directory, when official artwork is available. */
  localArtworkPath: string | null;
  /** Whether official artwork from cruzegames.store resolved for offline bundling */
  hasOfficialArtwork: boolean;
  storeUrl: string;
}

/**
 * Editable Cruze Games sponsor catalog sourced from https://www.cruzegames.store/.
 * All assets are local or procedurally typeset so billboards work 100% offline.
 */
export const CRUZE_SPONSOR_CATALOG: SponsorEntry[] = [
  {
    id: 'cruze-games',
    title: 'CRUZE GAMES',
    tagline: 'African Interactive Games Platform',
    eyebrow: 'OFFICIAL STOREFRONT',
    accentColor: '#F59E0B',
    secondaryColor: '#0EA5A4',
    bgColor: '#0B1220',
    localArtworkPath: 'sponsors/cruze-games.png',
    hasOfficialArtwork: true,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'hill-cruze',
    title: 'HILL CRUZE',
    tagline: 'Endless Cycling Arcade · Combos & Boosts',
    eyebrow: 'PLAY NOW AT',
    accentColor: '#0EA5E9',
    secondaryColor: '#84CC16',
    bgColor: '#0B1624',
    localArtworkPath: 'sponsors/hill-cruze.svg',
    hasOfficialArtwork: true,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'history-quest',
    title: 'HISTORY QUEST',
    tagline: "Story Missions Through Uganda's Heritage",
    eyebrow: 'HERITAGE ADVENTURE',
    accentColor: '#38BDF8',
    secondaryColor: '#123F52',
    bgColor: '#0B1D28',
    localArtworkPath: 'sponsors/history-quest.png',
    hasOfficialArtwork: true,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'bible-quest',
    title: 'BIBLE QUEST',
    tagline: 'Interactive Scripture Games & Adventures',
    eyebrow: 'FAITH ADVENTURE',
    accentColor: '#D97706',
    secondaryColor: '#FDE68A',
    bgColor: '#1F140A',
    localArtworkPath: 'sponsors/bible-quest.png',
    hasOfficialArtwork: true,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'quran-quest',
    title: 'QURAN QUEST',
    tagline: 'Quran Teaching & Learning Edutainment',
    eyebrow: 'JOURNEY OF LIGHT',
    accentColor: '#14B8A6',
    secondaryColor: '#5EEAD4',
    bgColor: '#091521',
    localArtworkPath: 'sponsors/quran-quest.svg',
    hasOfficialArtwork: true,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'matatu-empire',
    title: 'MATATU EMPIRE',
    tagline: 'Manage an East African Transport Business',
    eyebrow: 'TRANSPORT STRATEGY',
    accentColor: '#F59E0B',
    secondaryColor: '#0EA5A4',
    bgColor: '#101826',
    localArtworkPath: null, // Official preview.png unavailable (404); typeset Cruze Games branded panel
    hasOfficialArtwork: false,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'junior-code-quest',
    title: 'JUNIOR CODE QUEST',
    tagline: 'Learn Programming Through Guided Challenges',
    eyebrow: 'CODING FOUNDATIONS',
    accentColor: '#34D399',
    secondaryColor: '#3B82F6',
    bgColor: '#0B1723',
    localArtworkPath: null,
    hasOfficialArtwork: false,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'street-hustle',
    title: 'STREET HUSTLE',
    tagline: 'Grow Businesses Across Four Ugandan Cities',
    eyebrow: 'BUSINESS TYCOON',
    accentColor: '#FB923C',
    secondaryColor: '#FACC15',
    bgColor: '#1B130B',
    localArtworkPath: null,
    hasOfficialArtwork: false,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'snake-game',
    title: 'SNAKE GAME',
    tagline: 'Classic Arcade Gameplay · Focused Score Runs',
    eyebrow: 'ARCADE SPRINT',
    accentColor: '#10B981',
    secondaryColor: '#EC4899',
    bgColor: '#0B1916',
    localArtworkPath: null,
    hasOfficialArtwork: false,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'py-champ',
    title: 'PY-CHAMP',
    tagline: 'Practice Python Through Structured Challenges',
    eyebrow: 'PYTHON PRACTICE',
    accentColor: '#FCD34D',
    secondaryColor: '#2563EB',
    bgColor: '#0D1528',
    localArtworkPath: null,
    hasOfficialArtwork: false,
    storeUrl: 'cruzegames.store',
  },
  {
    id: 'word-safari',
    title: 'WORD SAFARI',
    tagline: 'Build Vocabulary on a Safari Word Adventure',
    eyebrow: 'WORD ADVENTURE',
    accentColor: '#CA8A04',
    secondaryColor: '#16A34A',
    bgColor: '#121A0E',
    localArtworkPath: null,
    hasOfficialArtwork: false,
    storeUrl: 'cruzegames.store',
  },
];

const SYSTEMS_SPONSORS: SponsorEntry[] = [
  { id: 'cruze-cloud', title: 'CRUZE CLOUD', tagline: 'Managed Hosting & Cloud Solutions', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#38bdf8', secondaryColor: '#6366f1', bgColor: '#0a162d', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
  { id: 'cruze-mobile', title: 'CRUZE MOBILE', tagline: 'Cross-Platform Apps & Offline Design', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#2dd4bf', secondaryColor: '#14b8a6', bgColor: '#0a2226', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
  { id: 'cruze-automation', title: 'CRUZE AUTOMATION', tagline: 'Intelligent Systems & Workflows', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#c084fc', secondaryColor: '#7c3aed', bgColor: '#201435', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
  { id: 'cruze-data', title: 'CRUZE DATA & AI', tagline: 'Data Platforms & Predictive Analytics', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#f5be54', secondaryColor: '#f97316', bgColor: '#24180e', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
  { id: 'cruze-sacco', title: 'CRUZE SACCO SYSTEM', tagline: 'Membership, Savings & Loans', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#6ee7b7', secondaryColor: '#10b981', bgColor: '#08251d', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
  { id: 'cruze-schools', title: 'CRUZE SCHOOL SYSTEM', tagline: 'Enrolment, Fees, Results & Timetables', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#a5b4fc', secondaryColor: '#6366f1', bgColor: '#15193a', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
  { id: 'cruze-clinics', title: 'CRUZE CLINIC SYSTEM', tagline: 'Patient Records, Appointments & Billing', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#7dd3fc', secondaryColor: '#06b6d4', bgColor: '#0c2331', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
  { id: 'cruze-software', title: 'CRUZE SOFTWARE', tagline: 'Custom Applications & Integrations', eyebrow: 'CRUZE INTELLIGENT SYSTEMS', accentColor: '#7dd3fc', secondaryColor: '#0ea5e9', bgColor: '#101d30', localArtworkPath: null, hasOfficialArtwork: false, storeUrl: 'cruzeintelligentsystems.com' },
];

import { GLOBAL_CIRCUITS } from './globalCircuits';

const FEATURED_ROSTER: Record<string, string> = {
  lake_victoria: 'cruze-cloud', rift_valley: 'hill-cruze', dune_basin: 'py-champ', kalahari_flats: 'word-safari',
  kilimanjaro_pass: 'history-quest', atlantic_coast: 'cruze-mobile', nordic_timber: 'cruze-automation',
  serengeti_circuit: 'cruze-data', ngong_ridge: 'junior-code-quest', maputo_harbor: 'street-hustle',
};

const SPONSORS = new Map([...CRUZE_SPONSOR_CATALOG, ...SYSTEMS_SPONSORS].map((sponsor) => [sponsor.id, sponsor]));

export function getWeekendSponsor(trackId: string, seasonYear = 2026): SponsorEntry {
  const rotation = [...new Set([...Object.values(FEATURED_ROSTER), ...SPONSORS.keys()])];
  const expansionIndex = GLOBAL_CIRCUITS.findIndex((track) => track.id === trackId);
  const start = FEATURED_ROSTER[trackId] ? rotation.indexOf(FEATURED_ROSTER[trackId])
    : expansionIndex < 0 ? 0 : Object.keys(FEATURED_ROSTER).length + expansionIndex;
  const index = ((start + (seasonYear - 2026) * 4) % rotation.length + rotation.length) % rotation.length;
  return SPONSORS.get(rotation[index]) ?? CRUZE_SPONSOR_CATALOG[0];
}

/**
 * Per-venue billboard & barrier sponsor rotation (editable in one place).
 */
export const VENUE_SPONSOR_ROTATIONS: Record<string, string[]> = {
  lake_victoria: [
    'cruze-games',
    'matatu-empire',
    'hill-cruze',
    'word-safari',
    'history-quest',
    'junior-code-quest',
    'snake-game',
  ],
  rift_valley: [
    'cruze-games',
    'hill-cruze',
    'street-hustle',
    'py-champ',
    'bible-quest',
    'matatu-empire',
    'history-quest',
  ],
  dune_basin: [
    'cruze-games',
    'quran-quest',
    'snake-game',
    'junior-code-quest',
    'street-hustle',
    'py-champ',
    'word-safari',
  ],
  kalahari_flats: [
    'cruze-games',
    'word-safari',
    'matatu-empire',
    'street-hustle',
    'hill-cruze',
    'junior-code-quest',
    'snake-game',
  ],
  kilimanjaro_pass: [
    'cruze-games',
    'history-quest',
    'bible-quest',
    'py-champ',
    'hill-cruze',
    'quran-quest',
    'matatu-empire',
  ],
  atlantic_coast: [
    'cruze-games',
    'hill-cruze',
    'matatu-empire',
    'junior-code-quest',
    'word-safari',
    'snake-game',
    'history-quest',
  ],
  nordic_timber: [
    'cruze-games',
    'py-champ',
    'junior-code-quest',
    'hill-cruze',
    'street-hustle',
    'snake-game',
    'bible-quest',
  ],
  serengeti_circuit: [
    'cruze-games',
    'word-safari',
    'history-quest',
    'matatu-empire',
    'quran-quest',
    'street-hustle',
    'hill-cruze',
  ],
};

export function getSponsorsForVenue(trackId: string, seasonYear?: number): SponsorEntry[] {
  const rotation = VENUE_SPONSOR_ROTATIONS[trackId] ?? VENUE_SPONSOR_ROTATIONS.lake_victoria;
  const featured = getWeekendSponsor(trackId, seasonYear);
  const ids = new Set([featured.id, ...rotation, 'cruze-software', 'cruze-data']);
  return [...ids].flatMap((id) => {
    const sponsor = SPONSORS.get(id);
    return sponsor ? [sponsor] : [];
  });
}
