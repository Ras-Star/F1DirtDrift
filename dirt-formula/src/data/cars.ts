import { CarBaseStats, CarSpec, EquippedSetup, LiverySpec, TyreCompound, UpgradeSpec } from '../types/game';

const FACTORY_CARS: CarSpec[] = [
  {
    id: 'vanguard',
    name: 'DF-01 Vanguard',
    code: 'DF-01',
    tagline: 'Balanced Hybrid Grand Prix Chassis',
    specialty: 'Balanced across asphalt & red clay',
    price: 0,
    unlockWins: 0,
    silhouette: 'vanguard',
    defaultLiveryId: 'savanna_gold',
    massKg: 760,
    enginePitchBase: 62,
    gearThresholds: [0, 15, 27, 40, 54, 69, 95],
    stats: {
      topSpeed: 89,
      looseTopSpeed: 66,
      acceleration: 30,
      asphaltGrip: 1.02,
      looseGrip: 0.94,
      aeroDownforce: 0.85,
      brakingPower: 36,
      driftControl: 0.92,
      suspensionTravel: 0.88,
    },
    cockpit: {
      defaultWheelType: 'formula',
      hasHalo: true,
      cockpitCamLocal: [0, 0.695, 0.14],
      cockpitLookPitch: -0.115,
      driverEyeLocal: [0, 0.665, -0.04],
      driverLookPitch: -0.095,
      wheelLocal: [0, 0.54, 0.38],
      wheelTiltX: -0.26,
      dashPodLocal: [0, 0.595, 0.50],
      mirrorX: 0.305,
      mirrorY: 0.58,
      mirrorZ: 0.50,
      shoulderLocal: [0.165, 0.37, -0.04],
      handbrakeLocal: [0.185, 0.38, 0.25],
    },
  },
  {
    id: 'apex_aero',
    name: 'DF-02 Apex Aero',
    code: 'DF-02',
    tagline: 'High-Downforce Tarmac Specialist',
    specialty: 'Asphalt speed, high rev aero & late braking',
    price: 2400,
    unlockWins: 0,
    silhouette: 'apex_aero',
    defaultLiveryId: 'cobalt_factory',
    massKg: 720,
    enginePitchBase: 76,
    gearThresholds: [0, 16, 29, 43, 58, 74, 103],
    stats: {
      topSpeed: 96,
      looseTopSpeed: 68,
      acceleration: 33,
      asphaltGrip: 1.2,
      looseGrip: 0.8,
      aeroDownforce: 1.22,
      brakingPower: 42,
      driftControl: 0.8,
      suspensionTravel: 0.68,
    },
    cockpit: {
      defaultWheelType: 'formula',
      hasHalo: true,
      cockpitCamLocal: [0, 0.675, 0.15],
      cockpitLookPitch: -0.11,
      driverEyeLocal: [0, 0.645, -0.03],
      driverLookPitch: -0.09,
      wheelLocal: [0, 0.525, 0.39],
      wheelTiltX: -0.24,
      dashPodLocal: [0, 0.58, 0.51],
      mirrorX: 0.305,
      mirrorY: 0.565,
      mirrorZ: 0.51,
      shoulderLocal: [0.165, 0.355, -0.04],
      handbrakeLocal: [0.185, 0.37, 0.26],
    },
  },
  {
    id: 'terra_raid',
    name: 'DF-03 Terra Raid',
    code: 'DF-03',
    tagline: 'Long-Travel Rallycross Formula',
    specialty: 'Gravel, mud & rutted drift control',
    price: 3200,
    unlockWins: 1,
    silhouette: 'terra_raid',
    defaultLiveryId: 'crimson_rift',
    massKg: 825,
    enginePitchBase: 52,
    gearThresholds: [0, 12, 21, 31, 42, 53, 74],
    stats: {
      topSpeed: 64.5, // ~232 km/h
      acceleration: 27.5,
      asphaltGrip: 0.94,
      looseGrip: 1.18,
      aeroDownforce: 0.76,
      brakingPower: 37,
      driftControl: 1.2,
      suspensionTravel: 1.26,
    },
    cockpit: {
      defaultWheelType: 'rally',
      hasHalo: false,
      cockpitCamLocal: [0, 0.72, 0.13],
      cockpitLookPitch: -0.115,
      driverEyeLocal: [0, 0.685, -0.04],
      driverLookPitch: -0.095,
      wheelLocal: [0, 0.55, 0.38],
      wheelTiltX: -0.28,
      dashPodLocal: [0, 0.61, 0.50],
      mirrorX: 0.315,
      mirrorY: 0.595,
      mirrorZ: 0.50,
      shoulderLocal: [0.17, 0.38, -0.04],
      handbrakeLocal: [0.19, 0.39, 0.25],
    },
  },
];

const rallyChassis = FACTORY_CARS[2];

export const CARS: CarSpec[] = [
  ...FACTORY_CARS,
  {
    ...rallyChassis,
    id: 'rift_scout', rallyModel: 'rift-scout', name: 'DF-04 Rift Scout', code: 'DF-04',
    tagline: 'Club Rally Works', specialty: 'Light chassis, sharp rotation on gravel',
    price: 0, unlockWins: 0, giftGoal: { amount: 2, metric: 'podiums' },
    defaultLiveryId: 'rift_works', massKg: 790, enginePitchBase: 57,
    stats: { ...rallyChassis.stats, topSpeed: 62, acceleration: 28.7, driftControl: 1.25, suspensionTravel: 1.17 },
  },
  {
    ...rallyChassis,
    id: 'storm_raid', rallyModel: 'storm-raid', name: 'DF-05 Storm Raid', code: 'DF-05',
    tagline: 'All-Weather Works', specialty: 'Stable in mud and ruts; trades straight-line pace for grip',
    price: 0, unlockWins: 0, giftGoal: { amount: 4, metric: 'circuits' },
    defaultLiveryId: 'storm_works', massKg: 860, enginePitchBase: 48,
    stats: { ...rallyChassis.stats, topSpeed: 61.8, acceleration: 26, looseGrip: 1.26, suspensionTravel: 1.4, driftControl: 1.28 },
  },
  {
    ...rallyChassis,
    id: 'ember_sprint', rallyModel: 'rift-scout', name: 'DF-06 Ember Sprint', code: 'DF-06',
    tagline: 'Rallycross Edition', specialty: 'Fast launch and short gearing for mixed-surface sprints',
    price: 0, unlockWins: 0, giftGoal: { amount: 7, metric: 'podiums' },
    defaultLiveryId: 'ember_works', massKg: 770, enginePitchBase: 59,
    gearThresholds: [0, 14, 24, 35, 45, 54, 62],
    stats: { ...rallyChassis.stats, topSpeed: 63.5, acceleration: 29.6, driftControl: 1.2, looseGrip: 1.16 },
  },
  {
    ...rallyChassis,
    id: 'icefall_enduro', rallyModel: 'storm-raid', name: 'DF-07 Icefall Enduro', code: 'DF-07',
    tagline: 'Cross-Country Edition', specialty: 'Long-travel suspension for rough stages and wet endurance',
    price: 0, unlockWins: 0, giftGoal: { amount: 8, metric: 'circuits' },
    defaultLiveryId: 'icefall_works', massKg: 890, enginePitchBase: 45,
    stats: { ...rallyChassis.stats, topSpeed: 59.5, acceleration: 25.2, looseGrip: 1.31, suspensionTravel: 1.49, driftControl: 1.26 },
  },
];

export const LIVERIES: LiverySpec[] = [
  {
    id: 'rift_works', name: 'Rift Works', team: 'Ngong Rally Works',
    primary: '#F2BF42', secondary: '#192B23', accent: '#F5F8EA', number: '41', price: 0,
  },
  { id: 'ember_works', name: 'Ember Sprint', team: 'Ember Rallycross', primary: '#fa5b24', secondary: '#31242c', accent: '#ffdcb0', number: '66', price: 0 },
  { id: 'icefall_works', name: 'Icefall Works', team: 'Polar Raid', primary: '#99d9f6', secondary: '#1d4363', accent: '#e6fcff', number: '71', price: 0 },
  {
    id: 'storm_works', name: 'Storm Works', team: 'Tidal Motorsport',
    primary: '#096F96', secondary: '#101D31', accent: '#A7F3D0', number: '52', price: 0,
  },
  {
    id: 'savanna_gold',
    name: 'Savanna Works',
    team: 'Kivu Motorsport',
    primary: '#EAB308',
    secondary: '#111827',
    accent: '#EF4444',
    number: '14',
    price: 0,
  },
  {
    id: 'cobalt_factory',
    name: 'Cobalt Carbon',
    team: 'Equator Aero',
    primary: '#0284C7',
    secondary: '#0F172A',
    accent: '#38BDF8',
    number: '07',
    price: 0,
  },
  {
    id: 'crimson_rift',
    name: 'Laterite Corsa',
    team: 'Rift Raid Racing',
    primary: '#DC2626',
    secondary: '#18181B',
    accent: '#F59E0B',
    number: '22',
    price: 0,
  },
  {
    id: 'emerald_victoria',
    name: 'Victoria Emerald',
    team: 'Nile Works GP',
    primary: '#059669',
    secondary: '#0F172A',
    accent: '#FACC15',
    number: '03',
    price: 550,
  },
  {
    id: 'pearl_dune',
    name: 'Mirage Pearl',
    team: 'Basin Endurance',
    primary: '#E2E8F0',
    secondary: '#1E293B',
    accent: '#F97316',
    number: '88',
    price: 750,
  },
  {
    id: 'stealth_ochre',
    name: 'Obsidian Ochre',
    team: 'Apex Privateer',
    primary: '#1E293B',
    secondary: '#090D16',
    accent: '#F59E0B',
    number: '41',
    price: 900,
  },
  { id: 'tundra_aurora', name: 'Tundra Aurora', team: 'Northlight Motorsport', primary: '#4cc9e8', secondary: '#10253c', accent: '#d8ff8a', number: '27', price: 1050 },
  { id: 'terra_rust', name: 'Terra Rust', team: 'Redline Works', primary: '#b8442e', secondary: '#272226', accent: '#f1bd62', number: '58', price: 1050 },
  { id: 'night_spectrum', name: 'Night Spectrum', team: 'Spectrum Racing', primary: '#252c42', secondary: '#11131b', accent: '#34f5c5', number: '09', price: 1250 },
  { id: 'heritage_blue', name: 'Heritage Blue', team: 'Bluecrest Competition', primary: '#1856a4', secondary: '#e4e1d5', accent: '#f0b74e', number: '36', price: 1250 },
  { id: 'canyon_rally', name: 'Canyon Rally', team: 'Summit Rally Works', primary: '#cd6834', secondary: '#253021', accent: '#f2df9c', number: '84', price: 1150 },
];

export const UPGRADES: UpgradeSpec[] = [
  {
    id: 'tyre_allterrain_1',
    name: 'Semi-Slick Asphalt Bias',
    category: 'tyres',
    tier: 1,
    description: 'Stiffer shoulder compound sharpens asphalt turn-in at a small gravel cost.',
    tradeoffNote: '+Asphalt Grip, +Braking · -Loose Grip',
    price: 600,
    deltas: { asphaltGrip: 0.09, brakingPower: 2.0, looseGrip: -0.04 },
  },
  {
    id: 'tyre_rally_pro_2',
    name: 'Aramid Gravel Knobby Set',
    category: 'tyres',
    tier: 2,
    description: 'Deep shoulder blocks claw through clay & gravel, trading tarmac precision & top speed.',
    tradeoffNote: '+Loose Grip, +Drift Control · -Asphalt Grip, -Top Speed',
    price: 1350,
    deltas: { looseGrip: 0.17, driftControl: 0.1, asphaltGrip: -0.06, topSpeed: -1.6 },
  },
  {
    id: 'susp_dakar_1',
    name: 'Twin-Tube Rally Dampers',
    category: 'suspension',
    tier: 1,
    description: 'Extra stroke absorbs ruts & crests cleanly, slightly softening tarmac roll.',
    tradeoffNote: '+Suspension, +Drift Control · -Asphalt Grip',
    price: 650,
    deltas: { suspensionTravel: 0.16, driftControl: 0.08, asphaltGrip: -0.02 },
  },
  {
    id: 'susp_active_2',
    name: 'Long-Travel Hydraulic Bypass',
    category: 'suspension',
    tier: 2,
    description: 'Full rallycross travel keeps tyres planted over deep ruts, trading crisp tarmac roll.',
    tradeoffNote: '+Suspension, +Loose Grip, +Drift · -Asphalt Grip',
    price: 1450,
    deltas: { suspensionTravel: 0.26, looseGrip: 0.09, driftControl: 0.11, asphaltGrip: -0.05 },
  },
  {
    id: 'aero_split_1',
    name: 'High-Downforce Dual Wing',
    category: 'aero',
    tier: 1,
    description: 'Steeper wing planes glue high-speed corners at the expense of straight-line drag.',
    tradeoffNote: '+Aero Downforce, +Asphalt Grip, +Braking · -Top Speed',
    price: 700,
    deltas: { aeroDownforce: 0.18, asphaltGrip: 0.07, brakingPower: 2.5, topSpeed: -2.2 },
  },
  {
    id: 'aero_ground_2',
    name: 'Low-Drag Venturi Floor',
    category: 'aero',
    tier: 2,
    description: 'Seals underfloor airflow for top speed & paved cornering, reducing bump clearance.',
    tradeoffNote: '+Aero, +Asphalt, +Top Speed · -Suspension Travel',
    price: 1600,
    deltas: { aeroDownforce: 0.22, asphaltGrip: 0.08, topSpeed: 2.8, suspensionTravel: -0.08 },
  },
  {
    id: 'power_ecu_1',
    name: 'Short-Ratio Rally Gearbox',
    category: 'powertrain',
    tier: 1,
    description: 'Snappier exit punch out of clay hairpins, trading V-max on long straights.',
    tradeoffNote: '+Acceleration · -Top Speed',
    price: 750,
    deltas: { acceleration: 3.4, topSpeed: -1.8 },
  },
  {
    id: 'power_hybrid_2',
    name: 'MGU-K Long-Gear Spec Boost',
    category: 'powertrain',
    tier: 2,
    description: 'Tall gearing and electric deployment raise top speed, slightly softening launch bite.',
    tradeoffNote: '+Top Speed, +Acceleration · -Drift Control',
    price: 1800,
    deltas: { acceleration: 3.8, topSpeed: 4.8, brakingPower: 1.5, driftControl: -0.04 },
  },
  {
    id: 'tyre_studded_3', name: 'Winter Stud & Ice Compound', category: 'tyres', tier: 3,
    description: 'Studded shoulders bite into ice and hard snow, with extra rolling resistance on tarmac.',
    tradeoffNote: '+Loose Grip, +Drift Control · -Asphalt Grip, -Top Speed', price: 2100,
    deltas: { looseGrip: 0.15, driftControl: 0.08, asphaltGrip: -0.06, topSpeed: -1.2 },
  },
  {
    id: 'susp_rebound_3', name: 'Progressive Rebound Dampers', category: 'suspension', tier: 3,
    description: 'Controls long jumps and repeated crests; the softer return costs some sharp tarmac response.',
    tradeoffNote: '+Suspension Travel, +Loose Grip · -Asphalt Grip, -Braking', price: 1950,
    deltas: { suspensionTravel: 0.24, looseGrip: 0.07, asphaltGrip: -0.04, brakingPower: -1.4 },
  },
  {
    id: 'aero_gravel_guard', name: 'Gravel-Spec Floor Guards', category: 'aero', tier: 3,
    description: 'A sealed, reinforced floor steadies the car over rough ground but adds drag on long straights.',
    tradeoffNote: '+Loose Grip, +Downforce · -Top Speed', price: 2200,
    deltas: { looseGrip: 0.1, aeroDownforce: 0.12, topSpeed: -2.1 },
  },
  {
    id: 'power_stage_map', name: 'Stage Attack Engine Map', category: 'powertrain', tier: 3,
    description: 'A short-burst response map sharpens stage launches and hairpin exits at the cost of top speed.',
    tradeoffNote: '+Acceleration, +Braking · -Top Speed', price: 2050,
    deltas: { acceleration: 4.1, brakingPower: 1.2, topSpeed: -2.4 },
  },
];

export const COMPOUND_SPECS: Record<
  TyreCompound,
  {
    name: string;
    short: string;
    asphaltMult: number;
    looseMult: number;
    wetMult: number;
    wearRate: number;
    color: string;
  }
> = {
  hybrid_medium: {
    name: 'Hybrid Medium',
    short: 'MED',
    asphaltMult: 1.05,
    looseMult: 0.94,
    wetMult: 0.8,
    wearRate: 0.011,
    color: '#F59E0B',
  },
  gravel_knobby: {
    name: 'Gravel Knobby',
    short: 'GRV',
    asphaltMult: 0.89,
    looseMult: 1.15,
    wetMult: 0.94,
    wearRate: 0.009,
    color: '#D97706',
  },
  wet_tread: {
    name: 'Inter / Wet',
    short: 'WET',
    asphaltMult: 0.93,
    looseMult: 1.02,
    wetMult: 1.2,
    wearRate: 0.013,
    color: '#38BDF8',
  },
  snow_studded: {
    name: 'Snow Stud',
    short: 'SNO',
    asphaltMult: .78,
    looseMult: 1.24,
    wetMult: .93,
    wearRate: .012,
    color: '#dcecff',
  },
};

export const AI_RIVAL_PROFILES = [
  { id: 'ai_1', name: 'K. Osei', carId: 'apex_aero', liveryId: 'cobalt_factory', pace: 0.99 },
  { id: 'ai_2', name: 'M. Lindqvist', carId: 'terra_raid', liveryId: 'crimson_rift', pace: 0.96 },
  { id: 'ai_3', name: 'S. Al-Mansoor', carId: 'vanguard', liveryId: 'pearl_dune', pace: 0.93 },
  { id: 'ai_4', name: 'A. Moreau', carId: 'vanguard', liveryId: 'emerald_victoria', pace: 0.9 },
  { id: 'ai_5', name: 'T. Navarro', carId: 'terra_raid', liveryId: 'stealth_ochre', pace: 0.87 },
];

export function getCarById(carId: string): CarSpec {
  return CARS.find((c) => c.id === carId) ?? CARS[0];
}

export function getLiveryById(liveryId: string): LiverySpec {
  const [id, edition] = liveryId.split(':');
  const base = LIVERIES.find((livery) => livery.id === id) ?? LIVERIES[0];
  return edition === 'weekend'
    ? { ...base, id: liveryId, name: base.name + ' · Weekend edition', primary: base.secondary, secondary: base.primary }
    : base;
}

export function getUpgradeById(upgradeId: string | null): UpgradeSpec | undefined {
  if (!upgradeId) return undefined;
  return UPGRADES.find((u) => u.id === upgradeId);
}

export function computeEffectiveCarStats(carId: string, equipped?: EquippedSetup): CarBaseStats {
  const base = { ...getCarById(carId).stats };
  if (!equipped) return base;
  const ids = [
    equipped.tyresUpgradeId,
    equipped.suspensionUpgradeId,
    equipped.aeroUpgradeId,
    equipped.powertrainUpgradeId,
  ];
  for (const id of ids) {
    const up = getUpgradeById(id);
    if (!up) continue;
    for (const [k, v] of Object.entries(up.deltas)) {
      const key = k as keyof CarBaseStats;
      if (typeof v === 'number') {
        base[key] = Math.max(0.35, (base[key] ?? base.topSpeed) + v);
      }
    }
  }
  return base;
}
