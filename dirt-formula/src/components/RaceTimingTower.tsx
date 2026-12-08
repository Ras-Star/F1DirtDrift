import { TeamMark, teamName } from './TeamMark';
import { useState } from 'react';
import { COMPOUND_SPECS, getCarById } from '../data/cars';
import { fastestTimedLap, formatRaceTime } from '../sim/raceTiming';
import type { LiveStanding, StewardReview } from '../types/game';

const tyreColor = {
  hybrid_medium: '#fbd34b',
  gravel_knobby: '#f6a469',
  wet_tread: '#59d2ff',
};

function interval(row: LiveStanding): string {
  if (row.retirement) return 'DNF';
  if (row.pitStatus === 'servicing' || row.pitStatus === 'queueing' || row.pitStatus === 'in_lane') return 'PIT';
  if (row.pitStatus === 'requested') return 'BOX';
  if (row.pitStatus === 'released') return 'OUT';
  if (row.lapsBehind > 0) return `+${row.lapsBehind}L`;
  if (row.position === 1) return row.finished ? 'FIN' : 'LEAD';
  if (row.gapMs === null) return '—';
  return `+${(row.gapMs / 1000).toFixed(row.gapMs < 10_000 ? 2 : 1)}`;
}

export function RaceTimingTower({ rows, reviews, nearby, onReport }: {
  rows: LiveStanding[];
  reviews?: StewardReview[];
  nearby?: string[];
  onReport?: (id: string, reason: StewardReview['reason']) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [driver, setDriver] = useState('');
  const [reason, setReason] = useState<StewardReview['reason']>('contact');
  const rivals = rows.filter((row) => !row.isPlayer);
  const reportDriver = driver || nearby?.find((id) => rivals.some((row) => row.id === id)) || rivals[0]?.id || '';
  if (rows.length < 2) return null;
  const fastest = fastestTimedLap(rows);
  return (
    <div className="timing-tower" data-expanded={expanded} data-large-grid={rows.length > 6}>
      <div className="timing-tower-heading">
        <span>Race classification</span>
        <span className="timing-tower-caption">GAP TO LEADER</span>
        <button
          type="button"
          className="timing-tower-expand"
          aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}
        >
          {expanded ? 'Compact' : 'All cars'}
        </button>
      </div>
      <div className="timing-tower-scroll"><table aria-label="Live race standings">
        <thead><tr><th scope="col">Pos</th><th scope="col">No.</th><th scope="col">Driver / team</th><th scope="col" className="timing-compound-column">Tyre</th><th scope="col">Stops</th><th scope="col">Gap</th><th scope="col" className="timing-last-lap">Last lap</th></tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id} data-player={row.isPlayer} data-teammate={row.teamId === 'player_team' && !row.isPlayer} data-compact={row.position <= 2 || row.isPlayer || row.teamId === 'player_team'}>
              <td>{String(row.position).padStart(2, '0')}</td>
              <td className="timing-car-number">{row.raceNumber ?? '—'}</td>
              <th scope="row" title={row.name + ' · ' + (row.teamId ? teamName(row.teamId, row.liveryId) : getCarById(row.carId ?? 'vanguard').name)}>
                <span className="timing-driver">
                {row.teamId && <TeamMark id={row.teamId} liveryId={row.liveryId} />}
                <span className="timing-driver-copy"><span className="timing-driver-name">{row.name}{row.isPlayer && row.name.trim().toUpperCase() !== 'YOU' ? ' · YOU' : row.teamId === 'player_team' && !row.isPlayer ? ' · TEAM' : ''}</span>
                  <small className="timing-team-name">{row.teamId ? teamName(row.teamId, row.liveryId) : getCarById(row.carId ?? 'vanguard').name}</small></span>
                {row.id === fastest?.id && <span className="timing-fastest" title="Fastest lap" aria-label="Fastest lap"> FL</span>}
                </span>
              </th>
              <td className="timing-compound-column">
                <span className="timing-tyre" style={{ color: tyreColor[row.compound] }} title={COMPOUND_SPECS[row.compound].name}>
                  {COMPOUND_SPECS[row.compound].short[0]}
                </span>
              </td>
              <td className="timing-pit-stops" title="Completed pit stops">{row.pitStops ?? 0}</td>
              <td title={row.penaltySeconds ? `Includes +${row.penaltySeconds}s of penalties at classification` : undefined}>
                {interval(row)}{row.penaltySeconds > 0 && <span className="timing-penalty"> *</span>}
              </td>
              <td className="timing-last-lap">{row.lastLapMs ? formatRaceTime(row.lastLapMs) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {onReport && <details className="steward-picker"><summary>Report driver</summary>
        <form onSubmit={(event) => {
          event.preventDefault(); onReport(reportDriver, reason);
        }}>
          <label>Driver<select value={reportDriver} onChange={(event) => setDriver(event.target.value)}>{rivals.map((row) => <option key={row.id} value={row.id}>{row.name}{nearby?.includes(row.id) ? ' · recent contact' : ''}</option>)}</select></label>
          <label>Incident<select value={reason} onChange={(event) => setReason(event.target.value as StewardReview['reason'])}><option value="contact">Avoidable contact</option><option value="unsafe_rejoin">Unsafe rejoin</option></select></label>
          <button type="submit" className="career-button" disabled={!reportDriver || reviews?.some((review) => review.driverId === reportDriver && review.verdict === 'pending')}>Send to stewards</button>
          {reviews?.length ? <p role="status">{reviews.at(-1)?.driverName}: {reviews.at(-1)?.verdict === 'pending' ? 'Under investigation' : reviews.at(-1)?.explanation}</p> : null}
        </form>
      </details>}
      {fastest && <div className="timing-fastest-row"><span title={fastest.name}>FASTEST · {fastest.name}</span><time>{formatRaceTime(fastest.bestLapMs)}</time></div>}
    </div>
  );
}
