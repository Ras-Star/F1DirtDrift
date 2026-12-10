import { COMPOUND_SPECS } from '../data/cars';
import type { PaceMode, SurfaceType, TyreCompound } from '../types/game';

const OPERATING_TEMP_C: Record<TyreCompound, number> = { hybrid_medium: 83, gravel_knobby: 69, wet_tread: 55, snow_studded: 42 };

export function freshTyreTemperature(compound: TyreCompound): number {
  return OPERATING_TEMP_C[compound] - 12;
}

export function tyreTemperatureGrip(compound: TyreCompound, temperatureC: number): number {
  const difference = temperatureC - OPERATING_TEMP_C[compound];
  const offWindow = difference < -10 ? (-difference - 10) * 0.0017 : Math.max(0, difference - 8) * 0.0032;
  return 1 - Math.min(0.16, offWindow);
}

export function stepTyreStint(input: {
  compound: TyreCompound;
  surface: SurfaceType;
  abrasiveness: number;
  paceMode: PaceMode;
  temperatureC: number;
  wetness: number;
  speedMs: number;
  slipAngle: number;
  brakeDemand: number;
  dt: number;
}) {
  const { compound, surface, speedMs, slipAngle, brakeDemand, wetness, dt } = input;
  const wetTyre = compound === 'wet_tread';
  const load = Math.min(1.2, speedMs / 51);
  const slide = Math.min(1, Math.abs(slipAngle) / 0.32) * Math.min(1, load * 1.8);
  const operating = OPERATING_TEMP_C[compound];
  const ambient = 26 - 5 * wetness;
  const incompatibleDry = wetTyre ? Math.max(0, 1 - wetness * 1.8) : 0;
  const incorrectSurface = surface !== 'asphalt' && compound === 'hybrid_medium' ? 0.18 : 0;
  const heatLoad = (operating - ambient + 9 + brakeDemand * 9) * load + slide * 35;
  const target = ambient + heatLoad - wetness * 12 + 32 * incompatibleDry * load;
  const timeConstant = target > input.temperatureC ? 13 : 25;
  const temperatureC = input.temperatureC + (target - input.temperatureC) * (1 - Math.exp(-dt / timeConstant));
  const overheating = Math.max(0, temperatureC - operating - 8);
  const pace = input.paceMode === 'eco' ? 0.85 : input.paceMode === 'overtake' ? 1.15 : 1;
  const wearPerKm = COMPOUND_SPECS[compound].wearRate * 0.72 * input.abrasiveness * pace;
  const workload = 1 + slide * 0.85 + brakeDemand * 0.12 + overheating * 0.024 + incompatibleDry * 0.65 + incorrectSurface;
  return { temperatureC, wearDelta: wearPerKm * workload * speedMs * dt / 1000 };
}
