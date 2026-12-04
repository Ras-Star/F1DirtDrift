import { ChevronDown, ChevronUp } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import type { DrivingMode, TouchShifterStyle } from '../types/game';

interface Props {
  mode: DrivingMode;
  manual: boolean;
  shifterStyle: TouchShifterStyle;
  gear: number;
  onMode: () => void;
  onShift: (delta: 1 | -1) => void;
}

export function MobileShiftRail({ mode, manual, shifterStyle, gear, onMode, onShift }: Props) {
  const gesture = useRef<{ pointerId: number; startY: number; shifted: boolean } | null>(null);
  const [travel, setTravel] = useState(0);
  const gearLabel = gear < 0 ? 'N' : gear === 0 ? 'R' : gear;

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { pointerId: event.pointerId, startY: event.clientY, shifted: false };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const offset = event.clientY - active.startY;
    setTravel(Math.max(-22, Math.min(22, offset)));
    if (active.shifted || Math.abs(offset) < 19) return;
    active.shifted = true;
    onShift(offset < 0 ? 1 : -1);
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    setTravel(0);
  }

  return (
    <div className="touch-shift-rail" aria-label="Driving mode and gearbox">
      <button type="button" className="touch-mode-shift order-last" data-testid="hud-mode-toggle" data-rally={mode === 'rally'}
        aria-label={'Switch driving mode (current ' + mode + ')'} onClick={onMode}>
        <small>Mode</small>{mode}
      </button>
      {manual && (
        <div className="touch-gear-control" data-shifter={shifterStyle} role="group" aria-label="Manual gearbox">
          {shifterStyle === 'buttons' ? <div className="touch-gear-buttons">
            <button type="button" aria-label="Shift up" onClick={() => onShift(1)}><ChevronUp size={20} /></button>
            <button type="button" aria-label="Shift down" onClick={() => onShift(-1)}><ChevronDown size={20} /></button>
          </div> : <button type="button" className="touch-gear-stick" data-testid="sequential-stick"
            aria-label={'Sequential gear stick, gear ' + gearLabel + '. Flick up or down to shift.'}
            onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
              event.preventDefault();
              event.stopPropagation();
              if (!event.repeat) onShift(event.key === 'ArrowUp' ? 1 : -1);
            }}>
            <span className="touch-gear-knob" style={{ transform: 'translateY(' + travel + 'px)' }}>{gearLabel}</span>
          </button>}
        </div>
      )}
    </div>
  );
}
