import type { LiveStanding, RacerRaceState } from '../types/game';

export function formatRaceTime(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const time = Math.round(Math.max(0, ms));
  const minutes = Math.floor(time / 60_000);
  const seconds = String(Math.floor(time / 1_000) % 60).padStart(2, '0');
  return minutes + ':' + seconds + '.' + String(time % 1_000).padStart(3, '0');
}

export function fastestTimedLap<T extends { bestLapMs: number | null }>(rows: T[]): T | null {
  return rows.reduce<T | null>((best, row) =>
    row.bestLapMs !== null && row.bestLapMs > 0 && (!best || row.bestLapMs < best.bestLapMs!) ? row : best, null);
}

/** Compare cars at the same measured position, rather than dividing separation by current speed. */
export class RaceTiming {
  private readonly gatesPerLap: number;
  private readonly crossings = new Map<string, Map<number, number>>();
  private readonly previous = new Map<string, { progress: number; time: number; finished: boolean }>();

  constructor(trackLength: number) {
    this.gatesPerLap = Math.max(1, Math.ceil(trackLength / 18));
  }

  record(racers: RacerRaceState[], time: number): void {
    for (const racer of racers) {
      const progress = racer.totalProgress;
      const prev = this.previous.get(racer.id);
      if (prev?.finished) continue;
      this.previous.set(racer.id, { progress, time, finished: racer.finished });
      if (!prev || time <= prev.time || racer.wrongWay || (racer.offTrack && racer.pitStatus === 'on_track')) continue;
      const distance = progress - prev.progress;
      // Reject recovery jumps and invalid-lap wraps. First crossings stay immutable.
      if (distance <= 0 || distance > 0.045) continue;
      let times = this.crossings.get(racer.id);
      if (!times) this.crossings.set(racer.id, times = new Map());
      const end = Math.floor(progress * this.gatesPerLap);
      const start = Math.max(0, Math.floor(prev.progress * this.gatesPerLap) + 1);
      if (end >= start) {
        // Gaps only compare cars on the same lap. Keep a spare lap of gates for live timing.
        const oldestUsefulGate = end - 2 * this.gatesPerLap;
        for (const gate of times.keys()) {
          if (gate >= oldestUsefulGate) break;
          times.delete(gate);
        }
      }
      for (let gate = start; gate <= end; gate++) {
        if (!times.has(gate)) {
          const fraction = (gate / this.gatesPerLap - prev.progress) / distance;
          times.set(gate, prev.time + (time - prev.time) * fraction);
        }
      }
    }
  }

  standings(sorted: RacerRaceState[]): LiveStanding[] {
    const leader = sorted[0];
    const leaderCrossings = leader && this.crossings.get(leader.id);
    return sorted.map((racer, index) => {
      let gapMs: number | null = null;
      const lapsBehind = leader.finished && racer.finished
        ? Math.max(0, leader.completedLaps - racer.completedLaps)
        : Math.max(0, Math.floor(leader.totalProgress - racer.totalProgress));
      if (index && lapsBehind === 0) {
        if (leader.rawFinishTimeMs !== null && racer.rawFinishTimeMs !== null) {
          const racerPenalty = Math.max(0, racer.penaltySeconds - racer.pitServedPenaltySeconds);
          const leaderPenalty = Math.max(0, leader.penaltySeconds - leader.pitServedPenaltySeconds);
          gapMs = Math.max(0, racer.rawFinishTimeMs + racerPenalty * 1000 -
            leader.rawFinishTimeMs - leaderPenalty * 1000);
        } else {
          const times = this.crossings.get(racer.id);
          const latest = Math.floor(racer.totalProgress * this.gatesPerLap);
          for (let gate = latest; gate >= Math.max(0, latest - 8); gate--) {
            const entry = times?.get(gate);
            const lead = leaderCrossings?.get(gate);
            if (entry === undefined || lead === undefined || entry < lead) continue;
            gapMs = entry - lead;
            break;
          }
        }
      }
      return {
        id: racer.id, name: racer.name, isPlayer: racer.isPlayer, numberOneDriver: racer.numberOneDriver, teamId: racer.teamId, liveryId: racer.liveryId,
        raceNumber: racer.raceNumber, carId: racer.carId, lastLapMs: racer.lastLapMs,
        tyreWear: racer.tyreWear, position: index + 1,
        gapMs, lapsBehind, pitStatus: racer.pitStatus, compound: racer.compound,
        finished: racer.finished, retirement: racer.retirement, penaltySeconds: racer.penaltySeconds, bestLapMs: racer.bestLapMs,
      };
    });
  }
}
