import { labels, parts, quote } from '../sim/weekendStock';
import { DriverPhoto } from './DriverPhoto';
import React from 'react';
import { Award, ArrowRight, Home, RotateCcw, Trophy, Wrench } from 'lucide-react';
import { fastestTimedLap, formatRaceTime as fmt } from '../sim/raceTiming';
import { getConstructorStandings } from '../sim/championship';
import { getTrackById } from '../data/tracks';
import { getLiveryById, CARS, getCarById } from '../data/cars';
import { rallyGiftProgress } from '../storage/saveSystem';
import { CertificateDownload, TeamDebriefPanel } from './ChampionshipAwards';
import { TeamMark, teamName } from './TeamMark';
import { ChampionshipState, DriverReview, RaceResultSummary, SaveData } from '../types/game';

interface ResultsModalProps {
  summary: RaceResultSummary;
  save: SaveData;
  giftCarIds: string[];
  championship: ChampionshipState | null;
  onDriverReview: (review: DriverReview) => void;
  onRestart: () => void;
  onNextEvent: () => void;
  onNextChampRound: () => void;
  onOpenGarage: () => void;
  onOpenRewards: () => void;
  onExitMenu: () => void;
}

export const ResultsModal: React.FC<ResultsModalProps> = ({
  summary,
  save,
  giftCarIds,
  championship,
  onDriverReview,
  onRestart,
  onNextEvent,
  onNextChampRound,
  onOpenGarage,
  onOpenRewards,
  onExitMenu,
}) => {
  const isChampActive = summary.mode === 'championship' && Boolean(championship?.active);
  const openSession = summary.mode === 'free_run' || summary.mode === 'time_trial';
  const totalChampRounds = championship?.trackIds.length ?? 5;
  const hasMoreRounds = isChampActive && (championship?.roundIndex ?? 0) < totalChampRounds - 1;

  const award = isChampActive && !hasMoreRounds ? save.championshipCertificates?.find((item) => item.id === (championship?.enteredAt ? championship.enteredAt + ':' + championship.carId : summary.raceId)) : undefined;
  const fastest = fastestTimedLap(summary.classification);
  const winningLaps = summary.classification[0]?.lapsCompleted ?? 0;
  const playerResult = summary.classification.find(row => row.isPlayer);
  const [answer, setAnswer] = React.useState('');
  const paint = getLiveryById(playerResult?.liveryId ?? 'savanna_gold');
  const messages = summary.strategyLog?.filter(call => call.source !== 'Stewards' && call.source !== 'Commentary') ?? [];
  const teammate = summary.classification.find(row => row.teamId === 'player_team' && !row.isPlayer);
  const constructors = championship ? getConstructorStandings(championship.standings) : [];
  const nextTrack = championship && hasMoreRounds ? getTrackById(championship.trackIds[championship.roundIndex + 1]) : null;

  // Check car unlock / purchase readiness for reward feedback
  const nextGift = CARS.find(c => c.giftGoal && !save.ownedCarIds.includes(c.id));
  const giftProgress = nextGift ? rallyGiftProgress(save, nextGift) : null;
  const nextLockedOrUnownedCar = CARS.find((c) => c.price > 0 && !save.ownedCarIds.includes(c.id));
  let unlockCallout: string | null = null;
  if (nextLockedOrUnownedCar) {
    if (save.totalWins >= nextLockedOrUnownedCar.unlockWins && save.credits >= nextLockedOrUnownedCar.price) {
      unlockCallout = `${nextLockedOrUnownedCar.name} is unlocked & affordable in the Shop!`;
    } else if (save.totalWins < nextLockedOrUnownedCar.unlockWins) {
      const remWins = nextLockedOrUnownedCar.unlockWins - save.totalWins;
      unlockCallout = `Win ${remWins} more race${remWins > 1 ? 's' : ''} to unlock ${nextLockedOrUnownedCar.name}`;
    } else {
      const remCr = nextLockedOrUnownedCar.price - save.credits;
      unlockCallout = `${remCr.toLocaleString()} CR more to buy ${nextLockedOrUnownedCar.name}`;
    }
  }

  return (
    <div className="menu-dialog absolute inset-0 z-30 flex items-center justify-center p-3 sm:p-4 md:p-8 bg-[#0B0F14]/92 safe-area-inset">
      <div className="w-full max-w-4xl rounded-lg bg-[#111720] border border-slate-700 p-4 sm:p-5 md:p-7 menu-scroll-panel">
        {isChampActive && championship?.lastDebrief && <TeamDebriefPanel debrief={championship.lastDebrief} onReview={onDriverReview} />}
        {award && <div className="career-card mt-2"><CertificateDownload award={award} /></div>}
        {/* Header Summary */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              {openSession ? 'Session Results' : summary.rallyStage ? summary.powerStage ? 'Rally Weekend Classification' : 'Stage Classification' : 'Official Classification'} · {summary.trackName}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white mt-1">
              {summary.rallyStage
                ? summary.powerStage ? 'Rally weekend complete' : 'Stage time · P' + summary.playerPosition
                : summary.mode === 'time_trial'
                ? 'Time Trial Complete'
                : summary.mode === 'free_run'
                  ? 'Free Run Session Complete'
                  : summary.classification.find((driver) => driver.isPlayer)?.retirement ? 'Did not finish' : `Finished P${summary.playerPosition}`}
              {summary.medalEarned && (
                <span className="ml-3 text-lg text-amber-400 uppercase">
                  · {summary.medalEarned} Medal
                </span>
              )}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-4 py-2 rounded bg-amber-500/15 border border-amber-500/50 text-right">
              <div className="text-[10px] uppercase tracking-wider text-amber-300">
                Earned
              </div>
              <div className="font-mono-num text-xl font-bold text-amber-400">
                +{summary.creditsEarned} CR
              </div>
              <div className="font-mono-num text-[11px] text-slate-300">
                Balance: {save.credits.toLocaleString()} CR
              </div>
            </div>
          </div>
        </div>

        {openSession && summary.creditsEarned === 0 && (
          <p className="mt-3 text-xs text-slate-300">
            Complete a timed lap to earn session credits.
          </p>
        )}

        {giftCarIds.length > 0 && (
          <div className="mt-4 rounded border border-amber-500/60 bg-amber-950/50 p-4" role="status">
            <div className="text-xs font-bold uppercase text-amber-300">Rally gift delivered</div>
            <p className="mt-1 font-display text-lg text-white">{giftCarIds.map(id => getCarById(id).name).join(' · ')}</p>
            <p className="mt-1 text-sm text-slate-300">Ready to drive in your garage.</p>
          </div>
        )}
        {nextGift && giftProgress && !openSession && summary.mode !== 'tutorial' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-slate-700 bg-slate-900/60 p-3 text-xs">
            <span className="font-bold text-amber-300">Next rally gift: {nextGift.name}</span>
            <span className="font-mono-num text-slate-200">{giftProgress.count}/{giftProgress.target} {giftProgress.label}</span>
          </div>
        )}
        {unlockCallout && (
          <div className="mt-3 px-3.5 py-2 rounded bg-sky-500/12 border border-sky-500/40 text-xs font-semibold text-sky-300 flex items-center justify-between gap-2">
            <span>{unlockCallout}</span>
            {summary.improvedBestLap && (
              <span className="text-amber-300 uppercase font-bold">New Track Best!</span>
            )}
          </div>
        )}

        {/* Time & Bonus Breakdown */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3 rounded bg-[#161E29] border border-slate-800">
            <div className="text-[11px] uppercase text-slate-400">Raw Time</div>
            <div className="font-mono-num text-base font-bold text-white mt-0.5">
              {fmt(playerResult?.rawTimeMs)}
            </div>
          </div>
          <div className="p-3 rounded bg-[#161E29] border border-slate-800">
            <div className="text-[11px] uppercase text-slate-400">Penalties</div>
            <div
              className={`font-mono-num text-base font-bold mt-0.5 ${
                summary.penaltySeconds > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              +{summary.penaltySeconds}s
            </div>
          </div>
          <div className="p-3 rounded bg-[#161E29] border border-slate-800">
            <div className="text-[11px] uppercase text-slate-400">Classified</div>
            <div className="font-mono-num text-base font-bold text-amber-400 mt-0.5">
              {fmt(playerResult?.classifiedTimeMs)}
            </div>
          </div>
          <div className="p-3 rounded bg-[#161E29] border border-slate-800">
            <div className="text-[11px] uppercase text-slate-400">Best Lap</div>
            <div className="font-mono-num text-base font-bold text-sky-400 mt-0.5">
              {summary.bestLapMs ? fmt(summary.bestLapMs) : '—'}
            </div>
          </div>
          <div className="p-3 rounded bg-[#161E29] border border-slate-800">
            <div className="text-[11px] uppercase text-slate-400">Drift / Clean</div>
            <div className="font-mono-num text-base font-bold text-white mt-0.5">
              {summary.driftPoints} · {summary.cleanRace ? 'Clean' : 'Penalized'}
            </div>
          </div>
        </div>

        {/* Penalties Detail if any */}
        {summary.penalties.length > 0 && (
          <div className="mt-4 p-3 rounded bg-rose-950/35 border border-rose-800/60">
            <div className="text-xs font-bold uppercase text-rose-300 mb-1">
              Dirt Racing Commission rulings
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-rose-200">
              {summary.penalties.map((p) => (
                <span key={p.id}>
                  Lap {p.lap}: {p.label} (+{p.seconds}s)
                </span>
              ))}
            </div>
          </div>
        )}

        {!openSession && fastest && (
          <div className="mt-4 flex flex-wrap gap-2 rounded border border-violet-400/45 bg-violet-950/45 px-3 py-2 text-sm text-violet-200">
            <strong>{summary.rallyStage ? summary.powerStage ? 'Fastest Power Stage time' : 'Fastest stage time' : 'Fastest lap'}</strong>
            <span>{fastest.name}</span><time className="ml-auto font-mono-num">{fmt(fastest.bestLapMs)}</time>
          </div>
        )}

        {summary.serviceLedger && <section className="career-card mt-3"><h3>Workshop report / Service bill: {summary.serviceLedger.bill} CR</h3>
          {parts.map(part=>{
            const value = summary.serviceLedger!.damage[part];
            return <p key={part}>{labels[part]}: {Math.round(value*100)}% damage / {value ? 'Garage repair: '+quote(part,value)+' CR' : 'Ready'}</p>;
          })}
        </section>}
        {summary.telemetry && <details className="career-card mt-3">
          <summary className="cursor-pointer font-bold">{summary.rallyStage ? 'Stage telemetry' : 'Run telemetry'}</summary>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div><dt>Distance driven</dt><dd>{summary.telemetry.distanceKm.toFixed(2)} km</dd></div>
            <div><dt>Top speed</dt><dd>{summary.telemetry.peakSpeedKmh.toFixed(0)} km/h</dd></div>
            <div><dt>Peak tyre temperature</dt><dd>{summary.telemetry.peakTyreTempC.toFixed(0)}°C</dd></div>
            <div><dt>Tyre wear across sets</dt><dd>{(summary.telemetry.tyreWearUsed * 100).toFixed(1)}%</dd></div>
            <div><dt>Peak engine rev range</dt><dd>{(summary.telemetry.peakRpmRatio * 100).toFixed(0)}%</dd></div>
          </dl>
        </details>}
        {!openSession && summary.mode !== "tutorial" && <section className="career-card mt-3" aria-label="Post-race press conference">
          <h3 className="font-bold">Post-race press conference</h3>
          <p className="mt-1 text-xs text-slate-300">{playerResult?.classified
            ? 'You finished P' + playerResult.position + (teammate?.classified ? ' and ' + teammate.name + ' finished P' + teammate.position + '.' : '.')
            : 'Your car was not classified.'} {summary.rallyStage ? 'How did the crew manage the stages?' : 'What should the team take into the next round?'}</p>
          {answer ? <div className="mt-2 space-y-1" aria-live="polite">
            <p>You: {answer}</p>
            <p>Engineer: {answer.startsWith('The crew') ? (teammate?.classified ? teammate.name + ' brought the other car home in P' + teammate.position + '. We will compare both runs.' : 'Thanks. We will take your feedback into the debrief.') :
              playerResult?.retirement ? 'We will review the retirement with the garage before the next run.' : 'We will overlay the tyre data with your lap times and revisit the stop window.'}</p>
            <p className="text-slate-300">Reporter: {answer.startsWith('The crew') ? 'A team effort, then. Thanks for joining us.' : 'We will look out for changes to the pit plan next time. Thank you.'}</p>
          </div> : <div className="mt-2 flex flex-wrap gap-2">{['The crew deserves credit.', 'We need to review our strategy.'].map(text =>
            <button key={text} className="career-button" onClick={() => setAnswer(text)}>{text}</button>)}</div>}
        </section>}

        {Boolean(summary.stewardReviews?.length) && <section className="career-card mt-3" aria-label="Steward decisions"><h3 className="font-bold">Stewards’ decisions</h3>
          <ul>{summary.stewardReviews?.map((entry) => <li key={entry.driverId + entry.filedAtMs}>{entry.driverName} · {entry.reason.replace('_', ' ')} · {entry.explanation}</li>)}</ul>
        </section>}
        {messages.length > 0 && <details className="career-card mt-2" style={{borderLeft:'5px solid ' + paint.primary}}>
          <summary className="cursor-pointer"><TeamMark id={playerResult?.teamId ?? paint.id} liveryId={paint.id}/> {championship?.contract?.teamName ?? paint.team} / Team messages ({messages.length})</summary><ul className="mt-2 space-y-1">
          {messages.map((call, index) => <li className="rounded-lg bg-slate-950/70 p-3" key={index}>{call.driverText && <p className="text-amber-200">Driver: {call.driverText}</p>}<p>{call.rivalTeam ? call.rivalTeam + " / Rival radio" : call.source}: {call.text}</p>{call.teammateText && <p>{teammate?.name ?? "Teammate"}: {call.teammateText}</p>}</li>)}
        </ul></details>}
        {Boolean(summary.incidents?.length) && <details className="mt-4 rounded-lg border border-yellow-400/40 bg-slate-900 px-3 py-2">
          <summary className="cursor-pointer text-sm font-bold text-yellow-200">Dirt Racing Commission · {summary.incidents?.length} incidents</summary>
          <ul className="mt-1 max-h-40 space-y-1 overflow-auto text-xs text-slate-300">
            {summary.incidents?.map((incident, index) => <li key={index}>Lap {incident.lap} · {fmt(incident.timeMs)} · {incident.drivers.join(' / ')} · {incident.kind}</li>)}
          </ul>
        </details>}

        {/* Classification Table */}
        <div className="mt-5 overflow-x-auto" hidden={openSession}>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400 uppercase">
                <th className="py-2 pr-3">Pos</th>
                <th className="py-2 pr-3">Driver</th>
                <th className="py-2 pr-3">Chassis</th>
                <th className="py-2 pr-3">{summary.rallyStage ? summary.powerStage ? 'Rally time' : 'Stage time' : 'Raw'}</th>
                <th className="py-2 pr-3">Pen</th>
                <th className="py-2 pr-3">Classified</th>
                <th className="py-2 pr-3" hidden={summary.rallyStage}>Laps</th>
                <th className="py-2 pr-3" hidden={summary.rallyStage}>Best lap</th>
                <th className="py-2 pr-3" hidden={summary.rallyStage}>Pits</th>
                {isChampActive && <th className="py-2">Pts</th>}
              </tr>
            </thead>
            <tbody>
              {summary.classification.map((row) => (
                <tr
                  key={row.racerId}
                  className={`border-b border-slate-800/80 ${
                    row.isPlayer ? 'bg-amber-500/12 text-white font-semibold' : 'text-slate-300'
                  }`}
                >
                  <td className="py-2 pr-3 font-display font-bold">P{row.position}</td>
                  <td className="py-2 pr-3"><span className="flex items-center gap-1.5"><DriverPhoto player={row.isPlayer} liveryId={row.liveryId} name={row.name} />{row.teamId && <TeamMark id={row.teamId} liveryId={row.liveryId} />}{row.name}{row.isPlayer ? ' · You' : row.teamId === 'player_team' ? ' · Teammate' : ''}</span>{row.teamId && <small className="text-slate-400">{teamName(row.teamId, row.liveryId)}</small>}</td>
                  <td className="py-2 pr-3 text-slate-400">{row.carName}</td>
                  <td className="py-2 pr-3 font-mono-num">{row.finished ? fmt(row.rawTimeMs) : '—'}</td>
                  <td className="py-2 pr-3 font-mono-num text-rose-400">
                    {row.penaltySeconds > 0 ? `+${row.penaltySeconds}s` : '—'}
                  </td>
                  <td className="py-2 pr-3 font-mono-num text-amber-300">
                    {row.retirement ? <abbr title={row.retirement}>DNF</abbr> : !row.finished || row.classified === false ? <abbr title="Not classified">NC</abbr>
                      : (row.lapsCompleted ?? winningLaps) < winningLaps ? '+' + (winningLaps - row.lapsCompleted!) + 'L' : fmt(row.classifiedTimeMs)}
                  </td>
                  <td className="py-2 pr-3 font-mono-num" hidden={summary.rallyStage}>{row.lapsCompleted ?? '—'}</td>
                  <td className={row.racerId === fastest?.racerId ? 'py-2 pr-3 font-mono-num text-violet-300' : 'py-2 pr-3 font-mono-num'} hidden={summary.rallyStage}>{fmt(row.bestLapMs)}</td>
                  <td className="py-2 pr-3 font-mono-num" hidden={summary.rallyStage}>{row.pitStops}</td>
                  {isChampActive && (
                    <td className="py-2 font-mono-num text-emerald-400">+{row.points}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Championship Standings if active */}
        {isChampActive && championship && (
          <div className="mt-5 p-3.5 rounded bg-[#161E29] border border-slate-700">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-amber-400 mb-2">
              <Trophy className="w-4 h-4" />
              Championship Standings (Round {championship.roundIndex + 1} / {totalChampRounds})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {championship.standings.map((s, idx) => (
                <div
                  key={s.racerId}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded ${
                    s.isPlayer ? 'bg-amber-500/20 text-white' : 'bg-[#0E131B] text-slate-300'
                  }`}
                >
                  <span>
                    {idx + 1}. {s.name}
                  </span>
                  <span className="font-mono-num font-bold">{s.points} pts</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {isChampActive && championship && constructors.length > 0 && (
          <section className="mt-4 rounded-lg border border-slate-700 bg-slate-900 p-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-amber-300">{championship.format === 'club' ? 'Rally team standings' : 'Constructors’ standings'}</h3>
            <ol className="grid gap-2 sm:grid-cols-2">
              {constructors.map((team, index) => (
                <li key={team.id} className={team.isPlayer ? 'flex justify-between rounded bg-amber-400/15 px-3 py-2 text-sm' : 'flex justify-between rounded bg-slate-950 px-3 py-2 text-sm'}>
                  <span>{index + 1}. {team.name}</span><span className="font-mono-num">{team.points} pts</span>
                </li>
              ))}
            </ol>
            {!hasMoreRounds && <p className="mt-3 text-sm text-amber-200">{championship.format === 'club'
              ? championship.standings[0]?.name + ' wins the Rally Stage Cup · ' + constructors[0].name + ' wins the teams’ award'
              : championship.standings[0]?.name + ' wins the drivers’ title · ' + constructors[0].name + ' wins the constructors’ title'}</p>}
          </section>
        )}

        {/* Footer Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onExitMenu}
              className="flex items-center gap-2 px-4 py-2.5 rounded bg-[#1A222E] hover:bg-[#253041] border border-slate-600 text-slate-200 text-sm font-semibold cursor-pointer"
            >
              <Home className="w-4 h-4" />
              Main Menu
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              className="flex items-center gap-2 px-4 py-2.5 rounded bg-[#1A222E] hover:bg-[#253041] border border-slate-600 text-emerald-300 text-sm font-semibold cursor-pointer"
            >
              <Wrench className="w-4 h-4" />
              Tune in Garage
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(nextGift || giftCarIds.length > 0) && <button type="button" onClick={onOpenRewards} className="rounded border border-amber-500/50 px-4 py-2.5 text-sm font-bold text-amber-200">Rally Rewards</button>}
            {!isChampActive && <button
              type="button"
              onClick={onRestart}
              className="flex items-center gap-2 px-4 py-2.5 rounded bg-[#1A222E] hover:bg-[#253041] border border-slate-600 text-slate-100 font-display font-bold uppercase text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Retry
            </button>}

            {hasMoreRounds ? (
              <button
                type="button"
                data-start="true"
                onClick={onNextChampRound}
                className="flex items-center gap-2 px-6 py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase text-sm cursor-pointer"
              >
                Next: {nextTrack?.name ?? 'Round'}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : !isChampActive ? (
              <button
                type="button"
                data-start="true"
                onClick={onNextEvent}
                className="flex items-center gap-2 px-6 py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase text-sm cursor-pointer"
              >
                Next Event
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center gap-2 px-4 py-2 rounded bg-emerald-500/20 border border-emerald-500 text-emerald-300 text-sm font-bold">
                <Award className="w-4 h-4" />
                Championship Complete!
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
