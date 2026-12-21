import { useEffect, useMemo, useRef, useState } from 'react';
import { compileTrack, getInterpolatedTrackPoint } from '../sim/trackMath';
import { formatRaceTime } from '../sim/raceTiming';
import { RALLY_START_DISTANCE } from '../sim/raceRules';
import { rallyFinishFraction } from '../sim/rallyRoute';
import { getTrackById } from '../data/tracks';
import { TEAM_STRATEGIES } from '../sim/weekend';
import type { ChampionshipState, StrategyProfile, SurfaceType, TeamWeekend, TrackSpec, WeatherMode } from '../types/game';

const PALETTE: Record<SurfaceType, string> = {
  asphalt: '#83d9fc', gravel: '#ead5a7', dirt: '#e78a53', mud: '#8d7bc2',
};
const PROFILES = Object.keys(TEAM_STRATEGIES) as StrategyProfile[];

export function TrackBriefing({ track, eventTrackId, season, weekend, weather, laps, onAgree, onInspect }: {
  track: TrackSpec;
  eventTrackId: string;
  season: ChampionshipState;
  weekend: TeamWeekend;
  weather: WeatherMode;
  laps: number;
  onAgree: (driverChoice: StrategyProfile, agreed: StrategyProfile, wholeSeason: boolean) => void;
  onInspect: (trackId: string) => void;
}) {
  const venue = useMemo(() => compileTrack(track), [track]);
  const rally = season.format === 'club';
  const startS = rally ? -RALLY_START_DISTANCE / venue.totalLength : 0;
  const finishS = rally ? rallyFinishFraction(track) : 1;
  const samples = useMemo(() => rally ? [
    { ...getInterpolatedTrackPoint(venue, startS), s: startS },
    ...venue.samples.filter(sample => sample.s < finishS),
    { ...getInterpolatedTrackPoint(venue, finishS), s: finishS },
  ] : venue.samples, [venue, rally, startS, finishS]);
  const [angle, setAngle] = useState(.55);
  const [sector, setSector] = useState(0);
  const [vote, setVote] = useState<StrategyProfile>(weekend.meeting?.driverChoice ?? season.teamStrategy ?? 'adaptive');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sectorStops = useMemo(() => [startS, ...track.sectorFractions.filter(gate => gate < finishS), finishS], [track, startS, finishS]);
  const selected = samples.filter(({ s }) => s >= sectorStops[sector] && s < sectorStops[sector + 1]);
  const rough = selected.filter(({ surface }) => surface !== 'asphalt').length / Math.max(1, selected.length);
  const totalRough = samples.filter(({ surface }) => surface !== 'asphalt').length / samples.length;
  const elevations = samples.map(({ y }) => y);
  const elevation = Math.max(...elevations) - Math.min(...elevations);
  const engineer: StrategyProfile = weather !== 'clear' ? 'weather' : laps * venue.totalLength > 65_000 || totalRough > .57 ? 'conserve' : 'adaptive';
  const partner: StrategyProfile = season.contract?.recommendedProfile ?? (weekend.qualifyingBestMs ? 'attack' : 'conserve');
  const consensus = engineer === partner ? engineer : vote === engineer || vote === partner ? vote : weather === 'rain' ? 'weather' : vote;
  const partnerName = season.standings.find(({ racerId }) => racerId === 'ai_teammate')?.name;
  const advice = rough > .58 ? 'Use Rally through the loose sequence; straighten the car before braking.' :
    rough > .23 ? 'Watch the surface crossover. Use the clean line for traction on exit.' : 'The firm surface supports Formula braking and earlier deployment.';
  const sectorTip = track.briefingZones?.find(({ fractionS }) => fractionS >= sectorStops[sector] && fractionS < sectorStops[sector + 1]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { width, height } = canvas;
    const xCenter = (Math.max(...samples.map(({ x }) => x)) + Math.min(...samples.map(({ x }) => x))) / 2;
    const zCenter = (Math.max(...samples.map(({ z }) => z)) + Math.min(...samples.map(({ z }) => z))) / 2;
    const floor = Math.min(...samples.map(({ y }) => y));
    const extent = Math.max(...samples.map(({ x, z }) => Math.hypot(x - xCenter, z - zCenter)));
    const scale = Math.min(width, height * 1.48) / Math.max(50, extent * 2.3);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const project = ({ x, y, z }: { x: number; y: number; z: number }) => {
      const dx = x - xCenter, dz = z - zCenter;
      const depth = dx * sin + dz * cos;
      const perspective = 1 + depth / (extent * 4);
      return [width * .5 + (dx * cos - dz * sin) * scale * perspective,
        height * .56 + (depth * .62 - (y - floor) * 1.35) * scale * perspective] as const;
    };
    const stroke = (a: readonly [number, number], b: readonly [number, number], color: string, lineWidth: number) => {
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.stroke();
    };
    ctx.fillStyle = '#0b1523';
    ctx.fillRect(0, 0, width, height);
    for (let i = -4; i <= 4; i++) {
      const n = i * extent / 4;
      stroke(project({ x: xCenter + n, y: floor, z: zCenter - extent }), project({ x: xCenter + n, y: floor, z: zCenter + extent }), '#213246', 1);
      stroke(project({ x: xCenter - extent, y: floor, z: zCenter + n }), project({ x: xCenter + extent, y: floor, z: zCenter + n }), '#213246', 1);
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < samples.length; i += 12) {
      const point = samples[i];
      stroke(project({ ...point, y: floor }), project(point), '#47617b', 2);
    }
    for (const [index, point] of samples.entries()) {
      const next = samples[index + 1] ?? (rally ? undefined : samples[0]);
      if (!next) continue;
      const highlight = point.s >= sectorStops[sector] && point.s < sectorStops[sector + 1];
      ctx.globalAlpha = highlight ? 1 : .35;
      stroke(project(point), project(next), PALETTE[point.surface], highlight ? 9 : 6);
    }
    ctx.globalAlpha = 1;
    if (!rally) venue.pitSamples.forEach((point, index) => {
      const next = venue.pitSamples[index + 1];
      if (next) stroke(project(point), project(next), '#5ce9a5', 3);
    });
    const [x, y] = project(samples[0]);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.font = 'bold 14px monospace';
    ctx.fillText('START', x + 8, y - 7);
    if (rally) {
      const [endX, endY] = project(samples[samples.length - 1]);
      ctx.fillRect(endX - 4, endY - 4, 8, 8);
      ctx.fillText('FINISH', endX + 8, endY - 7);
    }
  }, [angle, samples, sector, sectorStops, venue.pitSamples, rally]);

  return <section className="career-card" aria-labelledby="analysis-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="analysis-heading" className="font-display text-base font-bold">3D track briefing</h2>
      <label className="flex items-center gap-2">Inspect venue
        <select className="career-button" value={track.id} onChange={(event) => onInspect(event.target.value)}>
          <option value={eventTrackId}>{getTrackById(eventTrackId).name} · Current {rally ? 'stage' : 'round'}</option>
          {season.trackIds.filter(id => id !== eventTrackId).map(id => <option key={id} value={id}>{getTrackById(id).name}</option>)}
        </select>
      </label>
    </div>
    <canvas className="mt-2 w-full rounded border border-slate-700" width={680} height={270} ref={canvasRef}
      role="img" aria-label={'Rotatable elevation map of ' + track.name + '; highlighted sector ' + (sector + 1)} />
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex gap-1">{sectorStops.slice(1).map((_, index) =>
        <button className="career-button" type="button" key={index} aria-pressed={sector === index} onClick={() => setSector(index)}>Sector {index + 1}</button>)}</div>
      <label className="flex items-center gap-2">Rotate view <input type="range" min={-3.14} max={3.14} step={.03} value={angle} onChange={(event) => setAngle(Number(event.target.value))} /></label>
    </div>
    <p className="mt-2 flex flex-wrap gap-x-3">
      {Object.entries(PALETTE).map(([surface, color]) => <span key={surface} style={{ color }}>{surface}</span>)}{!rally && <span className="text-emerald-300">pit lane</span>}
    </p>
    <p className="mt-2">{(venue.totalLength * (finishS - startS) / 1000).toFixed(2)} km · {Math.round(elevation)} m elevation range
      {!rally && ' · ' + track.pitSpeedLimitKmh + ' km/h pit limit'}</p>
    <p className="mt-1 text-slate-300">{Math.round(rough * 100)}% loose in Sector {sector + 1}. {advice} {sectorTip?.tip}</p>
    <div className="mt-3 border-t border-slate-600 pt-3">
      <h3 className="font-display text-base font-bold">Strategy board meeting</h3>
      <label className="mt-1 flex items-center gap-2">Driver recommendation
        <select className="career-button" value={vote} disabled={Boolean(weekend.meeting)} onChange={(event) => setVote(event.target.value as StrategyProfile)}>
          {PROFILES.map((profile) => <option key={profile} value={profile}>{TEAM_STRATEGIES[profile].label}</option>)}
        </select>
      </label>
      <p className="mt-2"><strong>Driver:</strong> {TEAM_STRATEGIES[vote].briefing}</p>
      {partnerName && <p className="mt-1"><strong>{partnerName}:</strong> I’d run {TEAM_STRATEGIES[partner].label.toLowerCase()}. {TEAM_STRATEGIES[partner].briefing}</p>}
      <p className="mt-1"><strong>Engineering:</strong> {TEAM_STRATEGIES[engineer].briefing}
        {weekend.reserveBestMs != null && ' The reserve logged ' + formatRaceTime(weekend.reserveBestMs) + ' in practice.'}</p>
      <p className="my-2 text-amber-200"><strong>Board recommendation:</strong> {TEAM_STRATEGIES[consensus].label}
        {consensus === 'weather' && weather === 'rain' ? ' · Wet-weather safety takes priority on a split vote.' :
          consensus === vote && vote !== engineer && vote !== partner ? ' · No majority; the board backs the driver’s call.' : ' · Agreed by the meeting.'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="career-button" disabled={track.id !== eventTrackId || Boolean(weekend.meeting)} onClick={() => onAgree(vote, consensus, false)}>Adopt for this weekend</button>
        <button type="button" className="career-button" disabled={Boolean(weekend.meeting)} onClick={() => onAgree(vote, consensus, true)}>Use as season default</button>
      </div>
      {weekend.meeting && <p className="mt-2 text-sky-200">Recorded decision: {TEAM_STRATEGIES[weekend.meeting.agreed].label}</p>}
    </div>
  </section>;
}
