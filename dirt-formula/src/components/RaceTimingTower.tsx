import { TeamMark, teamName } from './TeamMark';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Flag, ListOrdered } from 'lucide-react';
import { COMPOUND_SPECS, getCarById } from '../data/cars';
import { fastestTimedLap, formatRaceTime } from '../sim/raceTiming';
import type { LiveStanding, StewardReview } from '../types/game';

const tyreColor = {
  hybrid_medium: '#fbd34b',
  gravel_knobby: '#f6a469',
  wet_tread: '#59d2ff',
  snow_studded: '#dcecff',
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

export function RaceTimingTower({ rows }: { rows: LiveStanding[] }) {
  const [open, setOpen] = useState(false);
  if (rows.length < 2) return null;
  const fastest = fastestTimedLap(rows);
  const player = rows.find((row) => row.isPlayer);
  if (!open) return <aside className="timing-tower timing-tower-closed" data-drawer-open="false">
    <button type="button" className="timing-tower-tab" aria-label="Open race classification" aria-expanded="false"
      onClick={() => setOpen(true)} title="Race classification">
      <ListOrdered size={17} /><strong>{player ? 'P' + player.position : 'TIMING'}</strong><span>CLASSIFICATION</span><ChevronLeft size={14} />
    </button>
  </aside>;
  return (
    <aside className="timing-tower" data-drawer-open="true">
      <div className="timing-tower-heading">
        <span><ListOrdered size={14} /> Race order</span>
        <span className="timing-tower-caption">LIVE · GAP TO LEADER</span>
        <button
          type="button"
          className="timing-tower-close"
          aria-label="Collapse race classification"
          aria-expanded="true"
          onClick={() => setOpen(false)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="timing-tower-scroll"><table aria-label="Live race classification">
        <thead><tr><th scope="col">Pos</th><th scope="col">No.</th><th scope="col">Driver / team</th><th scope="col" className="timing-compound-column">Tyre</th><th scope="col">Stops</th><th scope="col">Gap</th><th scope="col" className="timing-last-lap">Last lap</th></tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id} data-player={row.isPlayer} data-teammate={row.teamId === 'player_team' && !row.isPlayer}>
              <td>{String(row.position).padStart(2, '0')}</td>
              <td className="timing-car-number">{row.raceNumber ?? '—'}</td>
              <th scope="row" title={row.name + ' · ' + (row.teamId ? teamName(row.teamId, row.liveryId) : getCarById(row.carId ?? 'vanguard').name)}>
                <span className="timing-driver">
                {row.teamId && <TeamMark id={row.teamId} liveryId={row.liveryId} />}
                <span className="timing-driver-copy"><span className="timing-driver-name">{row.name}{row.isPlayer && row.name.trim().toUpperCase() !== 'YOU' ? ' · YOU' : row.teamId === 'player_team' && !row.isPlayer ? ' · TEAM' : ''}</span>
                  <small className="timing-team-name">{row.teamId ? teamName(row.teamId, row.liveryId) : getCarById(row.carId ?? 'vanguard').name}</small></span>
                {row.numberOneDriver && <abbr className="timing-number-one" title="Team's number-one driver">#1</abbr>}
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
      {fastest && <div className="timing-fastest-row"><span title={fastest.name}>FASTEST · {fastest.name}</span><time>{formatRaceTime(fastest.bestLapMs)}</time></div>}
    </aside>
  );
}

export function StewardReportControl({ rows, reviews, nearby, onReport }: {
  rows: LiveStanding[];
  reviews?: StewardReview[];
  nearby?: string[];
  onReport: (id: string, reason: StewardReview['reason']) => void;
}) {
  const [driver, setDriver] = useState('');
  const [reason, setReason] = useState<StewardReview['reason']>('contact');
  const rivals = rows.filter((row) => !row.isPlayer);
  const target = driver || nearby?.find((id) => rivals.some((row) => row.id === id)) || rivals[0]?.id || '';
  if (rivals.length === 0) return null;
  return <details className="steward-report-control pointer-events-auto">
    <summary aria-label="Report a driver for an incident"><Flag size={16} /><span>Report driver</span></summary>
    <form onSubmit={(event) => { event.preventDefault(); onReport(target, reason); event.currentTarget.closest('details')?.removeAttribute('open'); }}>
      <label>Driver<select value={target} onChange={(event) => setDriver(event.target.value)}>
        {rivals.map((row) => <option key={row.id} value={row.id}>{row.name}{nearby?.includes(row.id) ? ' · recent contact' : ''}</option>)}
      </select></label>
      <label>What happened?<select value={reason} onChange={(event) => setReason(event.target.value as StewardReview['reason'])}>
        <option value="contact">Contact</option><option value="unsafe_rejoin">Unsafe rejoin</option>
      </select></label>
      <button type="submit" className="career-button" disabled={!target || !nearby?.includes(target) || reviews?.some((review) => review.driverId === target && review.verdict === 'pending')}>Send report</button>
      {!nearby?.includes(target) && <p className="text-[10px] text-slate-300">Reports are available after a nearby incident.</p>}
      {reviews?.length ? <p role="status">{reviews.at(-1)?.driverName}: {reviews.at(-1)?.verdict === 'pending' ? 'Being reviewed' : reviews.at(-1)?.explanation}</p> : null}
    </form>
  </details>;
}
