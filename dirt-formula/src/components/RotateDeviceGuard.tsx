import { Maximize2, RotateCw } from 'lucide-react';

interface RotateDeviceGuardProps {
  portrait: boolean;
  onForceLandscape?: () => void;
  onBack?: () => void;
  status: string;
  racing: boolean;
}

export function RotateDeviceGuard({ portrait, onForceLandscape, onBack, status, racing }: RotateDeviceGuardProps) {
  return (
    <section role="dialog" aria-modal="true" aria-labelledby="rotate-title" data-testid="rotate-device-guard"
      data-portrait={portrait}
      className="absolute inset-0 z-50 grid place-items-center overflow-auto bg-[#0B0F14] safe-area-inset">
      <div className="mx-auto max-w-sm p-6 text-center">
        {portrait ? <RotateCw className="mx-auto mb-4 size-10 text-amber-400" />
          : <Maximize2 className="mx-auto mb-4 size-10 text-amber-400" />}
        <h2 id="rotate-title" className="font-display text-2xl font-bold text-white">{portrait ? 'Landscape required' : 'Fullscreen required'}</h2>
        <p className="my-4 text-sm text-slate-300">
          {portrait
            ? racing ? 'Your race is paused. Turn your device sideways to continue.' : 'Turn your device sideways to open Dirt Formula.'
            : 'Enter fullscreen to continue racing.'}
        </p>
        {onForceLandscape && <button type="button" onClick={onForceLandscape}
          className="inline-flex items-center gap-2 rounded bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950">
          <Maximize2 size={16} /> Enter fullscreen
        </button>}
        {onBack && <button type="button" onClick={onBack} className="mx-auto mt-3 block px-3 py-2 text-sm text-slate-300">Back to paddock</button>}
        {status && <p role="status" className="mt-3 text-xs text-slate-300">{status}</p>}
      </div>
    </section>
  );
}
