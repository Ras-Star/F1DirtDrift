import type { ChampionshipCertificate, ChampionshipState, DriverReview, RaceResultSummary, TeamDebrief, TeamGoal } from '../types/game';

export const TEAM_GOALS: Record<TeamGoal, { label: string; briefing: string }> = {
  clean: { label: 'Clean finish', briefing: 'Bring the car home classified with no penalties or major contacts.' },
  points: { label: 'Score points', briefing: 'Finish in the points. Leave margin around slower traffic.' },
  team: { label: 'Both cars score', briefing: 'Get both cars into the points. Give your teammate room to race.' },
};

export const DRIVER_REVIEWS: Record<DriverReview, { label: string; answer: string }> = {
  balance: { label: 'The rear felt loose', answer: 'We’ll compare the corner-entry traces. Try the gravel setup or a gentler throttle pickup next round.' },
  tyres: { label: 'Grip faded late', answer: 'Let’s check the stint lengths. An earlier stop or a more durable compound may help.' },
  traffic: { label: 'Traffic cost us time', answer: 'We’ll review the pit window and see where we can release you into cleaner air.' },
};

export function evaluateTeamGoal(season: ChampionshipState, result: RaceResultSummary): TeamDebrief {
  const goal = season.weekend?.goal ?? 'clean';
  const player = result.classification.find((row) => row.isPlayer);
  const teammate = result.classification.find((row) => row.teamId === 'player_team' && !row.isPlayer);
  const points = player?.points ?? 0;
  const cleanRace = Boolean(player?.finished && player.classified !== false && result.cleanRace && !result.penaltySeconds);
  const teammatePoints = teammate?.points ?? null;
  const achieved = goal === 'clean' ? cleanRace : goal === 'points' ? points > 0 : points > 0 && (teammatePoints ?? 0) > 0;
  return { round: season.roundIndex + 1, goal, achieved, position: player?.position ?? result.playerPosition, points, teammatePoints, cleanRace };
}

export function makeChampionshipCertificate(season: ChampionshipState, result: RaceResultSummary, completedAt: string): ChampionshipCertificate | null {
  const driverIndex = season.standings.findIndex((driver) => driver.isPlayer);
  if (driverIndex < 0 || !season.trackIds.length || season.completedRounds !== season.trackIds.length ||
      season.roundIndex !== season.trackIds.length - 1 || result.mode !== 'championship' ||
      result.trackId !== season.trackIds.at(-1)) return null;
  const driver = season.standings[driverIndex];
  return {
    id: season.enteredAt ? season.enteredAt + ':' + season.carId : result.raceId,
    driver: driver.name, carId: season.carId, year: season.seasonYear ?? 2026, format: season.format ?? 'club',
    rounds: season.trackIds.length, position: driverIndex + 1, points: driver.points, wins: driver.wins,
    enteredAt: season.enteredAt, completedAt,
  };
}
