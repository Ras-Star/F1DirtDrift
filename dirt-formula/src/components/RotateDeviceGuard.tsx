import React from 'react';
import { Maximize2, RotateCw } from 'lucide-react';

interface RotateDeviceGuardProps {
  isRacing?: boolean;
  onForceLandscape?: () => void;
}

export const RotateDeviceGuard: React.FC<RotateDeviceGuardProps> = ({
  isRacing = false,
  onForceLandscape,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate device to landscape"
      data-testid="rotate-device-guard"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-8 bg-[#0B0F14]/98 text-center"
    >
      <div className="w-16 h-16 rounded-2xl bg-[#161E29] border border-amber-500/40 flex items-center justify-center mb-6">
        <RotateCw className="w-8 h-8 text-amber-400" />
      </div>
      <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
        Rotate Device to Landscape
      </h2>
      <p className="mt-3 text-sm text-slate-300 max-w-xs leading-relaxed">
        {isRacing
          ? 'Your race is safely paused. Turn your phone or tablet sideways for full-width steering and pedal controls.'
          : 'F1 Dirt Drift is built for widescreen landscape play. Turn your phone or tablet sideways to continue.'}
      </p>
      {onForceLandscape && (
        <button
          type="button"
          onClick={onForceLandscape}
          className="mt-6 flex items-center gap-2 px-5 py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-xs cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
          Lock Landscape Fullscreen
        </button>
      )}
    </div>
  );
};
