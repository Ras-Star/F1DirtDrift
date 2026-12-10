import type { CSSProperties } from 'react';
import type { RaceHudSnapshot } from '../types/game';
import { ArrowLeft, ArrowRight } from 'lucide-react';

interface Props {
  hud: RaceHudSnapshot;
  surfaceLabel: string;
}

/** A compact instrument cluster: speed first, with gear, shift lights and energy in one sight line. */
export function RaceTelemetry({ hud, surfaceLabel }: Props) {
  const rally = hud.drivingMode === 'rally';
  const energy = Math.round(Math.max(0, Math.min(1, hud.ersEnergy)) * 100);
  const manual = hud.transmission === 'manual';
  const gear = hud.gear === 0 ? 'R' : hud.gear < 0 ? 'N' : hud.gear;
  const style = { '--dash-accent': rally ? '#fbbf24' : '#5cd9ff' } as CSSProperties;

  return (
    <section className="race-dash" style={style} aria-label="Driving instruments">
      <div className="race-dash-topline">
        <div className="race-dash-lights" aria-label={`Engine revs ${Math.round(hud.rpmRatio * 100)} percent`}>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} data-lit={hud.rpmRatio >= (i + 1) / 12} data-zone={i < 6 ? 'low' : i < 9 ? 'mid' : 'high'} />
          ))}
        </div>
        <div className="race-dash-indicators" aria-label={'Turn indicators ' + (hud.indicator === 'off' ? 'off' : hud.indicator)}>
          <ArrowLeft data-lit={hud.indicatorBlinkOn && (hud.indicator === 'left' || hud.indicator === 'hazard')} />
          <ArrowRight data-lit={hud.indicatorBlinkOn && (hud.indicator === 'right' || hud.indicator === 'hazard')} />
        </div>
      </div>
      <div className="race-dash-main">
        <div className="race-dash-speed">
          <strong data-testid="hud-speed">{hud.speedKmh}</strong>
          <span>KM/H</span>
        </div>
        <div className="race-dash-gear">
          <div><strong>{gear}</strong><span>{manual ? 'MANUAL' : 'AUTO'}</span></div>
        </div>
        <div className="race-dash-mode" data-testid="hud-mode-indicator">
          <strong>{rally ? 'RALLY' : 'FORMULA'}</strong>
          <span>{surfaceLabel}</span>
        </div>
      </div>
      <div className="race-dash-energy">
        <span>{hud.paceMode === 'overtake' ? 'BOOST' : hud.paceMode === 'eco' ? 'SAVE ENERGY' : 'BALANCED'}</span>
        <span className="race-dash-energy-track" role="meter" aria-label="Energy reserve" aria-valuemin={0} aria-valuemax={100} aria-valuenow={energy}>
          <span style={{ width: `${energy}%` }} />
        </span>
        <span>{energy}%</span>
      </div>
    </section>
  );
}
