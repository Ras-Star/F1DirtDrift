import type { IndicatorState } from '../types/game';

export function SignalControls({ indicator, blinking, horn, onHorn, onSignal }: {
  indicator: IndicatorState;
  blinking: boolean;
  horn: boolean;
  onHorn: (down: boolean) => void;
  onSignal: (direction: Exclude<IndicatorState, 'off'>) => void;
}) {
  const signals = [
    { id: 'left', symbol: '◀', label: 'Left turn indicator' },
    { id: 'hazard', symbol: '⚠', label: 'Hazard lights' },
    { id: 'right', symbol: '▶', label: 'Right turn indicator' },
  ] as const;
  return <div className="signal-controls" aria-label="Horn and signal controls">
    <button type="button" className="career-button" aria-label="Horn" data-testid="hud-horn-btn" data-lit={horn}
      onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); onHorn(true); }}
      onPointerUp={() => onHorn(false)} onPointerCancel={() => onHorn(false)} onLostPointerCapture={() => onHorn(false)}>Horn</button>
    {signals.map(({ id, symbol, label }) => <button className="career-button" type="button" key={id} aria-label={label}
      data-testid={'hud-indicator-' + id} aria-pressed={indicator === id}
      data-lit={blinking && (indicator === id || indicator === 'hazard')} onClick={() => onSignal(id)}>{symbol}</button>)}
  </div>;
}
