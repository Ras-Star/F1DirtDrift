export interface SponsorEntry {
  id: string;
  title: string;
  tagline: string;
  eyebrow: string;
  accentColor: string;
  secondaryColor: string;
  bgColor: string;
  /** Bundled local asset path under public/sponsors/ when official artwork is available */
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
    localArtworkPath: '/sponsors/cruze-games.png',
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
    localArtworkPath: '/sponsors/hill-cruze.svg',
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
    localArtworkPath: '/sponsors/history-quest.png',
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
    localArtworkPath: '/sponsors/bible-quest.png',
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
    localArtworkPath: '/sponsors/quran-quest.svg',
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

export function getSponsorsForVenue(trackId: string): SponsorEntry[] {
  const ids = VENUE_SPONSOR_ROTATIONS[trackId] ?? VENUE_SPONSOR_ROTATIONS.lake_victoria;
  return ids
    .map((id) => CRUZE_SPONSOR_CATALOG.find((s) => s.id === id))
    .filter((s): s is SponsorEntry => Boolean(s));
}
