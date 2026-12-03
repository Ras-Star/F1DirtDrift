import type { CSSProperties } from 'react';
import type { RaceHudSnapshot } from '../types/game';

interface Props {
  hud: RaceHudSnapshot;
  surfaceLabel: string;
  touchControls: boolean;
  onShiftGear: (delta: 1 | -1) => void;
  onCyclePaceMode: () => void;
}

/** A compact instrument cluster: speed first, with gear, shift lights and energy in one sight line. */
export function RaceTelemetry({ hud, surfaceLabel, touchControls, onShiftGear, onCyclePaceMode }: Props) {
  const rally = hud.drivingMode === 'rally';
  const energy = Math.round(Math.max(0, Math.min(1, hud.ersEnergy)) * 100);
  const manual = hud.transmission === 'manual';
  const gear = hud.gear === 0 ? 'R' : hud.gear < 0 ? 'N' : hud.gear;
  const style = { '--dash-accent': rally ? '#fbbf24' : '#5cd9ff' } as CSSProperties;

  return (
    <section className="race-dash" style={style} aria-label="Driving instruments">
      <div className="race-dash-lights" aria-label={`Engine revs ${Math.round(hud.rpmRatio * 100)} percent`}>
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} data-lit={hud.rpmRatio >= (i + 1) / 12} data-zone={i < 6 ? 'low' : i < 9 ? 'mid' : 'high'} />
        ))}
      </div>
      <div className="race-dash-main">
        <div className="race-dash-speed">
          <strong data-testid="hud-speed">{hud.speedKmh}</strong>
          <span>KM/H</span>
        </div>
        <div className="race-dash-gear">
          {manual && touchControls && <button type="button" onClick={() => onShiftGear(-1)} aria-label="Shift down">−</button>}
          <div><strong>{gear}</strong><span>{manual ? 'MANUAL' : 'AUTO'}</span></div>
          {manual && touchControls && <button type="button" onClick={() => onShiftGear(1)} aria-label="Shift up">+</button>}
        </div>
        <div className="race-dash-mode" data-testid="hud-mode-indicator">
          <strong>{rally ? 'RALLY' : 'FORMULA'}</strong>
          <span>{surfaceLabel}</span>
        </div>
      </div>
      <button type="button" className="race-dash-energy" data-testid="hud-pace-toggle" onClick={onCyclePaceMode} title="Cycle energy deployment [O]" aria-label={`Energy deployment ${hud.paceMode}, ${energy} percent. Cycle pace mode.`}>
        <span>{hud.paceMode === 'overtake' ? 'OVERTAKE' : hud.paceMode === 'eco' ? 'HARVEST' : 'BALANCED'}</span>
        <span className="race-dash-energy-track" role="meter" aria-label="ERS charge" aria-valuemin={0} aria-valuemax={100} aria-valuenow={energy}>
          <span style={{ width: `${energy}%` }} />
        </span>
        <span>{energy}%</span>
      </button>
    </section>
  );
}
