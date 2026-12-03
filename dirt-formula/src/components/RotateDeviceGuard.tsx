import { Maximize2, RotateCw } from 'lucide-react';

interface RotateDeviceGuardProps {
  onForceLandscape?: () => void;
  status: string;
  racing: boolean;
}

export function RotateDeviceGuard({ onForceLandscape, status, racing }: RotateDeviceGuardProps) {
  return (
    <section role="dialog" aria-modal="true" aria-labelledby="rotate-title" data-testid="rotate-device-guard"
      className="absolute inset-0 z-50 grid place-items-center overflow-auto bg-[#0B0F14] safe-area-inset">
      <div className="mx-auto max-w-sm p-6 text-center">
        <RotateCw className="mx-auto mb-4 size-10 text-amber-400" />
        <h2 id="rotate-title" className="font-display text-2xl font-bold text-white">Landscape required</h2>
        <p className="my-4 text-sm text-slate-300">
          {racing ? 'Your race is paused. Turn your device sideways to resume.' : 'Turn your device sideways to open Dirt Formula.'}
        </p>
        {onForceLandscape && <button type="button" onClick={onForceLandscape}
          className="inline-flex items-center gap-2 rounded bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950">
          <Maximize2 size={16} /> Enter fullscreen
        </button>}
        {status && <p role="status" className="mt-3 text-xs text-slate-300">{status}</p>}
      </div>
    </section>
  );
}
