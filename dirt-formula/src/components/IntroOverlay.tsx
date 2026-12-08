import { BrandMark } from './BrandMark';
import React, { useEffect } from 'react';
import { ChevronRight, Volume2, VolumeX } from 'lucide-react';

interface IntroOverlayProps {
  audioUnlocked: boolean;
  onUnlockAudio: () => void;
  onEnter: () => void;
  onQuickRace: () => void;
}

export const IntroOverlay: React.FC<IntroOverlayProps> = ({
  audioUnlocked,
  onUnlockAudio,
  onEnter,
  onQuickRace,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onEnter();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEnter]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-6 md:p-12 safe-area-inset overflow-y-auto touch-pan-y bg-gradient-to-r from-[#0B0F14]/92 via-[#0B0F14]/55 to-transparent">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrandMark className="brand-mark size-11 shrink-0 sm:size-14" />
          <div>
            <span className="font-display text-[10px] sm:text-xs tracking-[0.22em] uppercase text-sky-400 font-bold block">
              Cruze Games Presents
            </span>
            <span className="font-display text-xs sm:text-sm tracking-[0.18em] uppercase text-amber-400 font-bold">
              World Hybrid Grand Prix
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="intro-audio-unlock"
            onClick={onUnlockAudio}
            aria-label={audioUnlocked ? 'Audio active' : 'Tap to enable sound'}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold uppercase tracking-wider rounded border transition-colors cursor-pointer ${
              audioUnlocked
                ? 'bg-[#0B0F14]/90 border-emerald-500/60 text-emerald-300'
                : 'bg-[#0B0F14]/92 border-amber-400 text-amber-300'
            }`}
          >
            {audioUnlocked ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{audioUnlocked ? 'Sound On' : 'Tap for Sound'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onEnter();
            }}
            className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold uppercase tracking-wider text-slate-200 bg-[#141B24] border border-slate-700 rounded hover:border-amber-500 transition-colors cursor-pointer"
          >
            Skip Intro
          </button>
        </div>
      </div>

      <div className="max-w-xl my-auto py-3">
        <h1 className="brand-wordmark font-display text-4xl sm:text-5xl md:text-7xl font-bold uppercase tracking-tight text-white leading-[0.95]">
          F1 DIRT <span className="text-amber-500">DRIFT</span>
        </h1>
        <p className="mt-2 sm:mt-4 text-sm sm:text-base md:text-lg text-slate-300 max-w-md leading-relaxed">
          Formula precision on tarmac meets rally diff control on clay, gravel, and mud. Switch modes live every lap.
        </p>

        <div className="mt-4 sm:mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
          <button
            type="button"
            data-start="true"
            onClick={() => {
              onQuickRace();
            }}
            className="flex items-center gap-2 px-5 sm:px-7 py-2.5 sm:py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-sm sm:text-base rounded shadow-lg transition-colors cursor-pointer"
          >
            Quick Race
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onEnter();
            }}
            className="px-5 sm:px-6 py-2.5 sm:py-3.5 bg-[#141B24] hover:bg-[#1C2532] text-slate-100 border border-slate-600 font-display font-bold uppercase tracking-wider text-sm sm:text-base rounded transition-colors cursor-pointer"
          >
            Enter Paddock
          </button>
        </div>
      </div>

      <div className="text-[11px] sm:text-xs text-slate-400 tracking-wide">
        WASD/Arrows Drive · [M] Formula/Rally · [O] Energy boost/save · [H] Horn · [Z/X] Blinkers · [C] Camera
      </div>
    </div>
  );
};
