import { CHASSIS_SETUPS } from '../sim/carSetup';
import type { ChassisSetup } from '../types/game';

export function ChassisSetupSelector({ value, onChange }: { value: ChassisSetup; onChange: (setup: ChassisSetup) => void }) {
  return <fieldset className="rounded-lg border border-sky-400/40 bg-[#101b29] p-3">
    <legend className="px-1 text-sm font-bold text-sky-200">Chassis setup</legend>
    <div className="grid grid-cols-3 gap-2">
      {(Object.keys(CHASSIS_SETUPS) as ChassisSetup[]).map((setup) => (
        <button key={setup} type="button" aria-pressed={value === setup} onClick={() => onChange(setup)}
          className={value === setup ? 'rounded bg-sky-300 px-2 py-2 text-xs font-bold text-slate-950' : 'rounded border border-slate-600 px-2 py-2 text-xs text-slate-200'}>
          {CHASSIS_SETUPS[setup].name}
        </button>
      ))}
    </div>
    <p className="mt-2 text-xs text-slate-300">{CHASSIS_SETUPS[value].description}</p>
  </fieldset>;
}
