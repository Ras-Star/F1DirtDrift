import { TeamMark, teamName } from './TeamMark';
import { useState } from 'react';
import { COMPOUND_SPECS } from '../data/cars';
import { fastestTimedLap, formatRaceTime } from '../sim/raceTiming';
import type { LiveStanding } from '../types/game';

const tyreColor = {
  hybrid_medium: '#fbd34b',
  gravel_knobby: '#f6a469',
  wet_tread: '#59d2ff',
};

function interval(row: LiveStanding): string {
  if (row.pitStatus === 'servicing' || row.pitStatus === 'queueing' || row.pitStatus === 'in_lane') return 'PIT';
  if (row.lapsBehind > 0) return `+${row.lapsBehind}L`;
  if (row.position === 1) return row.finished ? 'FIN' : 'LEAD';
  if (row.gapMs === null) return '—';
  return `+${(row.gapMs / 1000).toFixed(row.gapMs < 10_000 ? 2 : 1)}`;
}

export function RaceTimingTower({ rows }: { rows: LiveStanding[] }) {
  const [expanded, setExpanded] = useState(false);
  if (rows.length < 2) return null;
  const fastest = fastestTimedLap(rows);
  return (
    <div className="timing-tower" data-expanded={expanded} data-large-grid={rows.length > 6}>
      <div className="timing-tower-heading">
        <span>Race order</span>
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
        <thead className="sr-only"><tr><th>Position</th><th>Driver</th><th>Tyres</th><th>Gap to leader</th></tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id} data-player={row.isPlayer} data-teammate={row.teamId === 'player_team' && !row.isPlayer} data-compact={row.position <= 2 || row.isPlayer || row.teamId === 'player_team'}>
              <td>{String(row.position).padStart(2, '0')}</td>
              <th scope="row" title={row.name + (row.teamId ? ' · ' + teamName(row.teamId, row.liveryId) : '')}>
                {row.teamId && <TeamMark id={row.teamId} liveryId={row.liveryId} />}
                {row.teamId === 'player_team' && !row.isPlayer && <abbr className="text-sky-300" title="Teammate" aria-label="Teammate"> TM</abbr>} {row.name}
                {row.id === fastest?.id && <span className="timing-fastest" title="Fastest lap" aria-label="Fastest lap"> ●</span>}
              </th>
              <td>
                <span className="timing-tyre" style={{ color: tyreColor[row.compound] }} title={COMPOUND_SPECS[row.compound].name}>
                  {COMPOUND_SPECS[row.compound].short[0]}
                </span>
              </td>
              <td title={row.penaltySeconds ? `Includes +${row.penaltySeconds}s of penalties at classification` : undefined}>
                {interval(row)}{row.penaltySeconds > 0 && <span className="timing-penalty"> *</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {fastest && <div className="timing-fastest-row"><span title={fastest.name}>FL · {fastest.name}</span><time>{formatRaceTime(fastest.bestLapMs)}</time></div>}
    </div>
  );
}
