import type { IndicatorState } from '../types/game';
import { AlertTriangle, ArrowLeft, ArrowRight } from 'lucide-react';

export function SignalControls({ indicator, blinking, horn, onHorn, onSignal, showHorn = true, showSignals = true, className = '' }: {
  indicator: IndicatorState;
  blinking: boolean;
  horn: boolean;
  onHorn: (down: boolean) => void;
  onSignal: (direction: Exclude<IndicatorState, 'off'>) => void;
  showHorn?: boolean;
  showSignals?: boolean;
  className?: string;
}) {
  const signals = [
    { id: 'left', icon: ArrowLeft, label: 'Left turn indicator' },
    { id: 'hazard', icon: AlertTriangle, label: 'Hazard lights' },
    { id: 'right', icon: ArrowRight, label: 'Right turn indicator' },
  ] as const;
  return <div className={'signal-controls ' + className} aria-label={showSignals ? 'Vehicle controls' : 'Horn control'}>
    {showHorn && <button type="button" className="signal-control-button" aria-label="Horn" data-testid="hud-horn-btn" data-lit={horn}
      onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); onHorn(true); }}
      onPointerUp={() => onHorn(false)} onPointerCancel={() => onHorn(false)} onLostPointerCapture={() => onHorn(false)}><span>HORN</span></button>}
    {showSignals && signals.map(({ id, icon: Icon, label }) => <button className="signal-control-button" type="button" key={id} aria-label={label}
      data-testid={'hud-indicator-' + id} aria-pressed={indicator === id}
      data-lit={indicator === id && blinking} onClick={() => onSignal(id)}><Icon size={17} /></button>)}
  </div>;
}
