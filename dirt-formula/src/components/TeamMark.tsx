import { getLiveryById } from '../data/cars';
import type { ClassificationRow } from '../types/game';

const EMBLEMS = [
  'M4 15 12 5 20 15 15 15 12 11 9 15Z',
  'M4 9 8 5 20 5 15 10 20 10 14 19 4 19 10 14Z',
  'M4 5 20 5 20 10 12 19 4 10Z M8 8 12 14 16 8Z',
  'M5 18 8 6 13 6 12 10 19 6 21 9 14 13 19 18 13 18 10 14 9 18Z',
  'M4 16 9 6 12 12 15 6 20 16 16 16 14 13 12 17 10 13 8 16Z',
  'M4 8 13 4 20 8 16 12 20 16 13 20 4 16 7 12Z',
];

export function teamName(teamId: string | undefined, liveryId?: string) {
  return teamId === 'player_team' ? 'Cruze Works' : getLiveryById(teamId ?? liveryId ?? 'savanna_gold').team;
}

const GRID_EMBLEMS: Record<string, number> = {
  player_team: 0, cobalt_factory: 1, crimson_rift: 2, pearl_dune: 3, emerald_victoria: 4, stealth_ochre: 5,
};

export function TeamMark({ id, liveryId }: { id: string; liveryId?: string }) {
  const livery = getLiveryById(liveryId ?? 'savanna_gold');
  const key = GRID_EMBLEMS[id] ?? Array.from(id).reduce((acc, character) => (acc * 19 + character.charCodeAt(0)) % EMBLEMS.length, 0);
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" className="inline-block shrink-0 rounded-sm border border-white/30"
    style={{ background: livery.secondary }}><path d={EMBLEMS[key]} fill={livery.accent} fillRule="evenodd" /></svg>;
}

export function podiumConstructor(classification: ClassificationRow[]) {
  const teamResults = new Map<string, { id: string; name: string; points: number; best: number; liveryId?: string }>();
  for (const row of classification) {
    if (!row.finished || row.classified === false) continue;
    const id = row.teamId ?? row.liveryId ?? row.racerId;
    const team = teamResults.get(id) ?? {
      id, name: teamName(row.teamId, row.liveryId),
      points: 0, best: row.position, liveryId: row.liveryId,
    };
    team.points += row.points;
    team.best = Math.min(team.best, row.position);
    teamResults.set(id, team);
  }
  return [...teamResults.values()].sort((a, b) => b.points - a.points || a.best - b.best)[0];
}
