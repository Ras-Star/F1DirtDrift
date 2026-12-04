import type { CarBaseStats, ChassisSetup } from '../types/game';

export const CHASSIS_SETUPS: Record<ChassisSetup, { name: string; description: string; scales: Partial<CarBaseStats> }> = {
  balanced: { name: 'Balanced', description: 'Neutral ride height and damping. A baseline for mixed surfaces.', scales: {} },
  tarmac: { name: 'Tarmac', description: 'Firmer platform: more asphalt grip and aero support, less compliance and loose grip.', scales: { asphaltGrip: 1.05, aeroDownforce: 1.04, looseGrip: 0.96, suspensionTravel: 0.91 } },
  gravel: { name: 'Gravel', description: 'Softer, longer travel: more grip and stability across ruts, less support on asphalt.', scales: { looseGrip: 1.06, suspensionTravel: 1.12, driftControl: 1.035, asphaltGrip: 0.97, aeroDownforce: 0.94 } },
};

export function applyChassisSetup(stats: CarBaseStats, setup: ChassisSetup = 'balanced'): CarBaseStats {
  const tuned = { ...stats };
  for (const [key, scale] of Object.entries(CHASSIS_SETUPS[setup].scales) as [keyof CarBaseStats, number][]) {
    tuned[key] *= scale;
  }
  return tuned;
}
