import { ArrowRight, Trophy } from 'lucide-react';
import { getLiveryById } from '../data/cars';
import { podiumConstructor, TeamMark } from './TeamMark';
import type { RaceResultSummary } from '../types/game';

export function PodiumCeremony({ summary, venue, reducedMotion, onResults }: {
  summary: RaceResultSummary;
  venue: string;
  reducedMotion: boolean;
  onResults: () => void;
}) {
  const podium = summary.classification.slice(0, 3);
  const constructor = podiumConstructor(summary.classification);
  return (
    <section aria-labelledby="podium-title" className="absolute inset-0 z-20 flex flex-col justify-between overflow-auto safe-area-inset">
      {!reducedMotion && <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {Array.from({ length: 30 }, (_, index) => (
          <i key={index} className="podium-confetti" style={{
            left: ((index * 37) % 100) + '%',
            backgroundColor: ['#fbbf24', '#dbeafe', '#2dd4bf', '#fb7185'][index % 4],
            animationDelay: (index % 10) * 0.19 + 's',
            animationDuration: 2.7 + (index % 5) * 0.37 + 's',
          }} />
        ))}
      </div>}
      <header className="relative bg-linear-to-b from-slate-950 via-slate-950/80 to-transparent px-4 pb-10 pt-4 text-center sm:pt-6">
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-sky-200">{venue}</div>
        <h1 id="podium-title" className="mt-1 font-display text-2xl font-bold uppercase text-white sm:text-4xl">Podium ceremony</h1>
        {constructor && <div className="mx-auto mt-2 inline-flex items-center gap-2 rounded-lg border border-white/25 bg-slate-950/90 px-2.5 py-1.5 text-left">
          <TeamMark id={constructor.id} liveryId={constructor.liveryId} />
          <div><div className="text-[9px] font-bold uppercase tracking-widest text-amber-300">Winning constructor</div>
            <div className="text-sm font-bold text-white">{constructor.name}</div></div>
          <span className="pl-2 font-mono-num text-xs text-slate-300">{constructor.points} pts</span>
        </div>}
      </header>
      <div className="relative bg-linear-to-t from-slate-950 via-slate-950/90 to-transparent px-3 pb-3 pt-5 sm:pb-6">
        <ol className="mx-auto grid max-w-xl grid-cols-3 gap-1.5 sm:gap-3">
          {podium.map((row) => (
            <li key={row.racerId} className="min-w-0 rounded-lg border border-white/20 bg-slate-900/85 px-2 py-1.5 text-center sm:px-3 sm:py-2"
              style={{ gridColumn: [2, 1, 3][row.position - 1], gridRow: 1 }}>
              <span className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-widest text-amber-200"><TeamMark id={row.teamId ?? row.liveryId ?? row.racerId} liveryId={row.liveryId} />{['Winner', 'Second', 'Third'][row.position - 1]}</span>
              <span className="block truncate text-xs font-bold text-white sm:text-sm">{row.name}{row.isPlayer && row.name.toLowerCase() !== 'you' ? ' · You' : ''}</span>
              {row.finished && row.classified !== false ? <span className="text-[9px] text-slate-400">{getLiveryById(row.liveryId ?? 'savanna_gold').team}</span>
                : <span className="text-[9px] text-slate-400">Track order · not classified</span>}
            </li>
          ))}
        </ol>
        <div className="mt-3 flex justify-center">
          <button type="button" onClick={onResults} className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950">
            <Trophy size={15} /> Race results <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
