import type { TouchShifterStyle } from '../types/game';

export function TouchShifterSelector({ value, onChange }: {
  value: TouchShifterStyle;
  onChange: (style: TouchShifterStyle) => void;
}) {
  return (
    <fieldset className="mt-2">
      <legend className="mb-1 text-xs font-semibold text-slate-300">Touch gear shifter</legend>
      <div className="grid grid-cols-2 gap-1">
        {([['buttons', 'Shift buttons'], ['stick', 'Sequential stick']] as const).map(([style, label]) => (
          <button key={style} type="button" aria-pressed={value === style} onClick={() => onChange(style)}
            className={value === style ? 'rounded bg-amber-400 px-2 py-1.5 text-xs font-bold text-slate-950' : 'rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-slate-200'}>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-slate-400">Used with the manual gearbox.</p>
    </fieldset>
  );
}
