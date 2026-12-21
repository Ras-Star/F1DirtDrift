import { TeamMark, teamName } from './TeamMark';
import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';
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

function driverActivity(row: LiveStanding) {
  if (row.retirement) return 'Retired · ' + row.retirement;
  if (row.finished) return 'Finished';
  if (row.pitStatus === 'servicing') return 'Pit crew servicing car';
  if (row.pitStatus === 'queueing') return 'Waiting for pit box';
  if (row.pitStatus === 'in_lane') return 'In pit lane';
  if (row.pitStatus === 'requested') return 'Pit stop called';
  if (row.pitStatus === 'released') return 'Leaving the pits';
  return 'On track';
}

export function RaceTimingTower({ rows, rally = false, startCollapsed = false }: {
  rows: LiveStanding[]; rally?: boolean; startCollapsed?: boolean;
}) {
  const [open, setOpen] = useState(!startCollapsed);
  const [selected, setSelected] = useState<string>();
  const tableId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const activity = useRef<HTMLTableRowElement>(null);
  const toggleDriver = (id: string) => setSelected(current => current === id ? undefined : id);
  useLayoutEffect(() => {
    if (!scroll.current || !activity.current) return;
    const extra = activity.current.getBoundingClientRect().bottom - scroll.current.getBoundingClientRect().bottom;
    if (extra > 0) scroll.current.scrollTop += extra;
  }, [selected]);
  const player = rows.find(row => row.isPlayer);
  const fastest = fastestTimedLap(rows);
  if (rows.length < 2) return null;
  return (
    <aside className="race-classification" data-open={open} aria-label={rally ? 'Stage timing' : 'Race classification'}>
      <button type="button" className="classification-toggle" aria-expanded={open}
        aria-controls={tableId}
        aria-label={open ? 'Collapse race classification' : 'Open race classification'} onClick={() => {
          setOpen(!open);
          if (open) setSelected(undefined);
        }}>
        {open ? <><span>{rally ? 'Stage timing' : 'Race order'}</span><ChevronRight size={15} /></>
          : <><ChevronLeft size={15} /><strong>{player ? 'P' + player.position : '—'}</strong></>}
      </button>
      {open && <>
        <div className="classification-scroll" ref={scroll} id={tableId}>
          <table aria-label="Live race classification">
            <thead><tr><th scope="col">P</th><th scope="col">Driver</th><th scope="col">{rally ? 'Stage' : 'Gap'}</th>
              {!rally && <th scope="col" title="Tyre compound">Tyre</th>}</tr></thead>
            <tbody>{rows.map(row => {
              const team = row.teamId ? teamName(row.teamId, row.liveryId) : getCarById(row.carId ?? 'vanguard').name;
              const teammate = row.teamId === 'player_team' && !row.isPlayer;
              const stageTime = row.retirement ? 'DNF' : row.bestLapMs
                ? formatRaceTime(row.bestLapMs + row.penaltySeconds * 1000) : '—';
              const expanded = selected === row.id;
              const activityId = tableId + '-' + row.id;
              return <Fragment key={row.id}><tr className="classification-entry" data-player={row.isPlayer}
                data-teammate={teammate} data-selected={expanded} onClick={() => toggleDriver(row.id)}>
                <td>{row.position}</td>
                <th scope="row" title={row.name + ' · ' + team + (teammate ? ' · Teammate' : '')}>
                  <button type="button" className="classification-driver" aria-expanded={expanded}
                    aria-controls={expanded ? activityId : undefined} aria-label={'Driver activity: ' + row.name} onClick={event => {
                      event.stopPropagation();
                      toggleDriver(row.id);
                    }}>
                    {row.teamId && <TeamMark id={row.teamId} liveryId={row.liveryId} />}
                    <span>{row.name}</span>
                    {row.id === fastest?.id && !rally && <abbr title="Fastest lap">FL</abbr>}
                  </button>
                </th>
                <td title={row.penaltySeconds ? '+' + row.penaltySeconds + 's penalty' : undefined}>
                  {rally ? stageTime : interval(row)}{row.penaltySeconds > 0 ? '*' : ''}
                </td>
                {!rally && <td><span className="classification-tyre" style={{ color: tyreColor[row.compound] }}
                  title={COMPOUND_SPECS[row.compound].name}>{COMPOUND_SPECS[row.compound].short[0]}</span></td>}
              </tr>
              {expanded && <tr id={activityId} className="classification-activity" ref={activity}><td colSpan={rally ? 3 : 4}>
                <strong>{row.name}</strong>
                <span>{team}{teammate ? ' · Teammate' : ''}</span>
                <span>{driverActivity(row)}{row.penaltySeconds > 0 ? ' · +' + row.penaltySeconds + 's' : ''}</span>
                <span>{rally ? 'Stage ' + stageTime : 'Best ' + formatRaceTime(row.bestLapMs)}</span>
                {!rally && <span>{COMPOUND_SPECS[row.compound].name} · {row.pitStops ?? 0} stops</span>}
              </td></tr>}
              </Fragment>;
            })}</tbody>
          </table>
        </div>
        {!rally && fastest?.bestLapMs && <div className="classification-fastest"><span>{fastest.name}</span><time>{formatRaceTime(fastest.bestLapMs)}</time></div>}
      </>}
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
