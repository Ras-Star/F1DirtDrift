import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Gift, Lock, ShoppingBag, Wrench } from 'lucide-react';
import {
  CARS,
  LIVERIES,
  UPGRADES,
  computeEffectiveCarStats,
  getCarById,
  getLiveryById,
} from '../data/cars';
import { TRACK_REWARDS, trackRewardProgress } from '../data/trackRewards';
import { CAREER_REWARDS, careerRewardProgress } from '../data/careerRewards';
import { CertificateDownload } from './ChampionshipAwards';
import { getEquippedForCar, rallyGiftProgress } from '../storage/saveSystem';
import {
  CarBaseStats,
  EquippedSetup,
  SaveData,
  SteeringWheelType,
  UpgradeCategory,
  UpgradeSpec,
} from '../types/game';

interface PurchaseOutcome {
  ok: boolean;
  error?: string;
}

interface GarageShopViewProps {
  initialTab: 'garage' | 'shop' | 'rewards';
  save: SaveData;
  onPreviewCar: (carId: string, liveryId: string, equipped?: EquippedSetup) => void;
  onEquipMerch: (id: string) => void;
  onSelectCar: (carId: string) => void;
  onBuyCar: (carId: string) => PurchaseOutcome;
  onBuyLivery: (liveryId: string) => PurchaseOutcome;
  onEquipLivery: (carId: string, liveryId: string) => void;
  onEquipSteeringWheel: (carId: string, wheelType: SteeringWheelType) => void;
  onBuyUpgrade: (upgradeId: string) => PurchaseOutcome;
  onEquipUpgrade: (carId: string, category: UpgradeCategory, upgradeId: string | null) => void;
  onBack: () => void;
}

function getUpgradeSurfaceTags(up: UpgradeSpec): { asphalt: string | null; loose: string | null } {
  const a = (up.deltas.asphaltGrip ?? 0) + (up.deltas.aeroDownforce ?? 0) * 0.35;
  const l = (up.deltas.looseGrip ?? 0) + (up.deltas.suspensionTravel ?? 0) * 0.4;
  return {
    asphalt: a > 0.01 ? '+Asphalt' : a < -0.01 ? '-Asphalt' : null,
    loose: l > 0.01 ? '+Loose' : l < -0.01 ? '-Loose' : null,
  };
}

export const GarageShopView: React.FC<GarageShopViewProps> = ({
  initialTab,
  save,
  onPreviewCar,
  onEquipMerch,
  onSelectCar,
  onBuyCar,
  onBuyLivery,
  onEquipLivery,
  onEquipSteeringWheel,
  onBuyUpgrade,
  onEquipUpgrade,
  onBack,
}) => {
  const [tab, setTab] = useState(initialTab);
  const rewards = CARS.filter((car) => car.giftGoal);
  const [rewardSection, setRewardSection] = useState<'cars' | 'merch' | 'certificates' | 'circuits'>('cars');
  const [rewardId, setRewardId] = useState(rewards[0].id);
  const [inspectCarId, setInspectCarId] = useState<string>(save.selectedCarId);
  const [hoveredUpgrade, setHoveredUpgrade] = useState<UpgradeSpec | null>(null);
  const [shopFilter, setShopFilter] = useState<'all' | 'cars' | 'upgrades' | 'liveries'>('all');
  const [mobileSubPanel, setMobileSubPanel] = useState<'catalog' | 'specs'>('catalog');
  const [feedback, setFeedback] = useState<{ tone: 'good' | 'warn'; text: string } | null>(null);

  const equipped = getEquippedForCar(save, inspectCarId);
  const [previewLiveryId, setPreviewLiveryId] = useState<string>(equipped.liveryId);

  useEffect(() => {
    if (tab === 'rewards') {
      const reward = getCarById(rewardId);
      onPreviewCar(reward.id, reward.defaultLiveryId, getEquippedForCar(save, reward.id));
      return;
    }
    const eq = getEquippedForCar(save, inspectCarId);
    setPreviewLiveryId(eq.liveryId);
    onPreviewCar(inspectCarId, eq.liveryId, eq);
  }, [
    inspectCarId,
    tab,
    rewardId,
    equipped.liveryId,
    equipped.tyresUpgradeId,
    equipped.suspensionUpgradeId,
    equipped.aeroUpgradeId,
    equipped.powertrainUpgradeId,
    equipped.steeringWheelType,
  ]);

  const handleLiveryPreview = (liveryId: string) => {
    setPreviewLiveryId(liveryId);
    onPreviewCar(inspectCarId, liveryId, equipped);
  };

  const currentStats = computeEffectiveCarStats(inspectCarId, equipped);
  const previewStats: CarBaseStats = (() => {
    if (!hoveredUpgrade) return currentStats;
    const fieldMap: Record<UpgradeCategory, keyof typeof equipped> = {
      tyres: 'tyresUpgradeId',
      suspension: 'suspensionUpgradeId',
      aero: 'aeroUpgradeId',
      powertrain: 'powertrainUpgradeId',
    };
    const simulated = { ...equipped, [fieldMap[hoveredUpgrade.category]]: hoveredUpgrade.id };
    return computeEffectiveCarStats(inspectCarId, simulated);
  })();

  const carSpec = getCarById(inspectCarId);
  const isCarOwned = save.ownedCarIds.includes(inspectCarId);
  const inspectedGift = rallyGiftProgress(save, carSpec);
  const isSelected = save.selectedCarId === inspectCarId;

  if (tab === 'rewards') {
    const earned = rewards.filter((car) => save.ownedCarIds.includes(car.id)).length;
    return (
      <section className="absolute inset-0 z-20 flex flex-col justify-between pointer-events-none overflow-hidden safe-area-inset" aria-label="Rally Rewards">
        <header className="mx-3 mt-3 flex flex-wrap items-center gap-2 sm:mx-6 sm:mt-6">
          <button className="pointer-events-auto rounded border border-slate-600 bg-slate-950/90 px-3 py-2 text-xs font-bold" onClick={onBack}>← Paddock</button>
          <button className="pointer-events-auto rounded border border-slate-600 bg-slate-950/90 px-3 py-2 text-xs font-bold" onClick={() => setTab('garage')}>3D Garage</button>
          <h2 className="ml-auto flex items-center gap-2 rounded bg-slate-950/90 px-3 py-2 text-sm font-bold text-amber-300"><Gift size={16} /> Rally Rewards · {earned}/{rewards.length}</h2>
        </header>
        <div className="pointer-events-auto max-h-[50dvh] overflow-y-auto touch-pan-y bg-slate-950/90 px-3 pb-3 pt-2 backdrop-blur sm:mx-auto sm:mb-5 sm:max-w-4xl sm:rounded-xl sm:border sm:border-slate-700 sm:p-4">
          <nav className="mb-2 flex flex-wrap gap-2" aria-label="Reward collection">
            <button type="button" className="career-button" aria-pressed={rewardSection === 'cars'} onClick={() => setRewardSection('cars')}>Rally gifts</button>
            <button type="button" className="career-button" aria-pressed={rewardSection === 'merch'} onClick={() => setRewardSection('merch')}>Digital merch</button>
            <button type="button" className="career-button" aria-pressed={rewardSection === 'circuits'} onClick={() => setRewardSection('circuits')}>Reward circuits</button>
            <button type="button" className="career-button" aria-pressed={rewardSection === 'certificates'} onClick={() => setRewardSection('certificates')}>Certificates</button>
          </nav>
          {rewardSection === 'circuits' && <section aria-label="Reward circuits" className="grid gap-2 sm:grid-cols-2">{TRACK_REWARDS.map(({ track }) => {
            const progress = trackRewardProgress(save, track.id)!;
            return <article key={track.id} className="career-card"><h3 className="font-bold">{track.name}</h3>
              <p>{track.surfaceMixLabel}</p><p className="text-sky-200">{progress.unlocked ? 'Unlocked · available in event setup' : Math.min(progress.elapsed, progress.minutes) + '/' + progress.minutes + ' race minutes' + (progress.podiums ? ' · ' + Math.min(progress.earnedPodiums, progress.podiums) + '/' + progress.podiums + ' clean podiums' : '')}</p>
            </article>;
          })}</section>}
          {rewardSection === 'merch' && <ul className="grid gap-2 sm:grid-cols-2" aria-label="Digital merchandise">{CAREER_REWARDS.map((reward) => {
            const progress = careerRewardProgress(save, reward);
            const unlocked = progress === reward.amount;
            const equipped = reward.slot && save[reward.slot] === reward.id;
            return <li key={reward.id} className="career-card flex flex-wrap items-center gap-3" style={{ borderLeftColor: reward.color }}>
              <Gift size={22} color={reward.color} aria-hidden="true" />
              <div className="flex-1"><h3 className="font-bold">{reward.name}</h3><p className="text-slate-300">{reward.kind} · {unlocked ? 'Unlocked' : progress + '/' + reward.amount + ' ' + reward.milestone}</p></div>
              {reward.slot && <button type="button" disabled={!unlocked} aria-pressed={Boolean(equipped)} className="career-button" onClick={() => onEquipMerch(reward.id)}>{equipped ? 'Unequip' : 'Equip'}</button>}
            </li>;
          })}</ul>}
          {rewardSection === 'certificates' && <section aria-label="Championship certificates">
            {!save.championshipCertificates?.length && <p className="career-card">Complete all rounds of a championship to earn its Cruze Games certificate.</p>}
            <ul className="grid gap-2 sm:grid-cols-2">{[...(save.championshipCertificates ?? [])].reverse().map((award) =>
              <li key={award.id} className="career-card">
                <h3 className="font-bold">{award.year} {award.format === 'world' ? 'World' : 'Club'} Championship</h3>
                <p className="mb-2 text-slate-300">{award.driver} · {getCarById(award.carId).name} · P{award.position} · {award.rounds} rounds</p>
                <CertificateDownload award={award} />
              </li>)}</ul>
          </section>}
          {rewardSection === 'cars' && <><div className="grid gap-2 sm:grid-cols-2">
            {rewards.map((car) => {
              const owned = save.ownedCarIds.includes(car.id);
              const progress = rallyGiftProgress(save, car)!;
              const livery = getLiveryById(car.defaultLiveryId);
              return (
                <article key={car.id} className={car.id === rewardId ? 'rounded-lg border border-amber-400 bg-slate-900 p-3' : 'rounded-lg border border-slate-700 bg-slate-900 p-3'}>
                  <button className="w-full text-left" onClick={() => setRewardId(car.id)} aria-pressed={car.id === rewardId}>
                    <span className="flex items-center justify-between gap-2 text-sm font-display font-bold text-white">{car.name} {owned ? <Check size={16} /> : <Lock size={15} />}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                      {[livery.primary, livery.secondary, livery.accent].map((color) => <span key={color} className="size-3 rounded-full border border-white/30" style={{ backgroundColor: color }} />)}
                      {livery.name} · #{livery.number}
                    </span>
                  </button>
                  <p className="mt-2 text-xs text-slate-300">{owned ? car.specialty : progress.count + '/' + progress.target + ' ' + progress.label}</p>
                  {owned ? (
                    <button className="mt-2 rounded bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:bg-slate-700 disabled:text-slate-300" disabled={save.selectedCarId === car.id && save.equippedByCar[car.id]?.liveryId === livery.id}
                      onClick={() => { setRewardId(car.id); onSelectCar(car.id); onEquipLivery(car.id, livery.id); }}>
                      {save.selectedCarId === car.id && save.equippedByCar[car.id]?.liveryId === livery.id ? 'Equipped' : 'Equip car & livery'}
                    </button>
                  ) : <progress aria-label={car.name + ' unlock progress'} value={progress.count} max={progress.target} className="mt-2 block h-1.5 w-full accent-amber-400" />}
                </article>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-400">Preview any car. Earn its works livery with penalty-free podiums in Quick Race or Championship.</p></>}
        </div>
      </section>
    );
  }

  const statRows: Array<{ label: string; key: keyof Omit<CarBaseStats, 'looseTopSpeed'>; max: number }> = [
    { label: 'Top Speed', key: 'topSpeed', max: 108 },
    { label: 'Asphalt Grip', key: 'asphaltGrip', max: 1.4 },
    { label: 'Loose Grip', key: 'looseGrip', max: 1.45 },
    { label: 'Aero Downforce', key: 'aeroDownforce', max: 1.45 },
    { label: 'Drift Control', key: 'driftControl', max: 1.4 },
    { label: 'Suspension', key: 'suspensionTravel', max: 1.5 },
  ];

  return (
    <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 md:p-6 safe-area-inset">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 pointer-events-auto">
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded bg-[#111720]/95 hover:bg-[#1E293B] border border-slate-700 text-slate-200 text-xs font-semibold uppercase cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Paddock
          </button>

          <div className="flex rounded bg-[#111720]/95 p-1 border border-slate-700">
            <button
              type="button"
              onClick={() => setTab('garage')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                tab === 'garage' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              3D Garage
            </button>
            <button
              type="button"
              onClick={() => setTab('shop')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                tab === 'shop' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Shop
            </button>
            <button type="button" onClick={() => setTab('rewards')} className="flex items-center gap-1 rounded px-2 text-xs font-bold uppercase text-amber-300 hover:text-amber-100"><Gift size={14} /> Rally Rewards</button>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="sm:hidden flex rounded bg-[#111720]/95 p-0.5 border border-slate-700">
            <button
              type="button"
              onClick={() => setMobileSubPanel('catalog')}
              className={`px-2 py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                mobileSubPanel === 'catalog' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
              }`}
            >
              Parts/Shop
            </button>
            <button
              type="button"
              onClick={() => setMobileSubPanel('specs')}
              className={`px-2 py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                mobileSubPanel === 'specs' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
              }`}
            >
              Car/Stats
            </button>
          </div>
          <div className="text-xs text-slate-300 hidden md:block">
            Drag car to rotate 360°
          </div>
          <div className="px-3 sm:px-4 py-1 sm:py-1.5 rounded bg-[#111720]/95 border border-amber-500/40 font-mono-num text-xs sm:text-sm font-bold text-amber-400">
            {save.credits.toLocaleString()} CR
          </div>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div className="mx-auto pointer-events-auto my-1">
          <div
            data-testid="garage-feedback-banner"
            role="status"
            className={`px-3 sm:px-4 py-1 rounded border text-[11px] sm:text-xs font-bold uppercase tracking-wider ${
              feedback.tone === 'good'
                ? 'bg-emerald-950/95 border-emerald-500 text-emerald-200'
                : 'bg-amber-950/95 border-amber-500 text-amber-200'
            }`}
          >
            {feedback.text}
          </div>
        </div>
      )}

      {/* Bottom & Left Docked Panels leaving center 3D car visible */}
      <div className="mt-auto grid grid-cols-1 sm:grid-cols-12 gap-2.5 sm:gap-4 items-end pointer-events-auto max-h-[66dvh] sm:max-h-[60dvh]">
        {/* Car Selector & Stat Preview Card */}
        <div
          className={`${
            mobileSubPanel === 'specs' ? 'block' : 'hidden sm:block'
          } sm:col-span-5 lg:col-span-4 rounded-lg bg-[#0E141D]/92 border border-slate-700 p-2.5 sm:p-3.5 max-h-[58dvh] overflow-y-auto touch-pan-y`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">
                {carSpec.code} · {isCarOwned ? 'In Garage' : inspectedGift ? 'Rally gift' : `${carSpec.price} CR`}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold uppercase text-white">
                {carSpec.name}
              </h2>
            </div>

            {isCarOwned ? (
              <button
                type="button"
                disabled={isSelected}
                onClick={() => {
                  onSelectCar(inspectCarId);
                  setFeedback({ tone: 'good', text: `Active car set to ${carSpec.name}` });
                }}
                className={`px-3.5 py-1.5 rounded text-xs font-bold uppercase ${
                  isSelected
                    ? 'bg-emerald-500/20 border border-emerald-500 text-emerald-300'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                }`}
              >
                {isSelected ? 'Active' : 'Select Car'}
              </button>
            ) : inspectedGift ? (
              <span className="text-right text-xs text-amber-300">
                {inspectedGift.count}/{inspectedGift.target} {inspectedGift.label}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const res = onBuyCar(inspectCarId);
                  if (res.ok) {
                    setFeedback({ tone: 'good', text: `Purchased & selected ${carSpec.name}!` });
                  } else {
                    setFeedback({
                      tone: 'warn',
                      text:
                        save.totalWins < carSpec.unlockWins
                          ? `Locked: Win ${carSpec.unlockWins} race(s) to unlock ${carSpec.name}`
                          : res.error ?? `Need ${carSpec.price} CR to purchase ${carSpec.name}`,
                    });
                  }
                }}
                className={`px-3.5 py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                  save.credits < carSpec.price || save.totalWins < carSpec.unlockWins
                    ? 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {save.totalWins < carSpec.unlockWins
                  ? `Need ${carSpec.unlockWins} Win`
                  : `Buy ${carSpec.price} CR`}
              </button>
            )}
          </div>

          <p className="text-xs text-slate-400 mt-1">{carSpec.specialty}</p>

          {/* Chassis Switcher Pills */}
          <div className="mt-3 flex gap-1.5">
            {CARS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setInspectCarId(c.id)}
                className={`flex-1 py-1.5 rounded text-xs font-bold uppercase border cursor-pointer ${
                  inspectCarId === c.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-[#151D29] border-slate-700 text-slate-300'
                }`}
              >
                {c.code}
              </button>
            ))}
          </div>

          {/* Stat Bars with Pre-Equip Positive & Negative Trade-Off Delta */}
          <div className="mt-3 space-y-1.5">
            {statRows.map((row) => {
              const baseVal = currentStats[row.key];
              const nextVal = previewStats[row.key];
              const basePct = Math.min(100, (baseVal / row.max) * 100);
              const nextPct = Math.min(100, (nextVal / row.max) * 100);
              const pctDelta = Math.round(nextPct - basePct);
              const isPos = nextVal - baseVal > 0.005;
              const isNeg = nextVal - baseVal < -0.005;
              return (
                <div key={row.key} className="text-[11px]">
                  <div className="flex justify-between text-slate-300">
                    <span>{row.label}</span>
                    <span className="font-mono-num">
                      {Math.round(basePct)}
                      {isPos && (
                        <span className="text-emerald-400 ml-1">
                          (+{Math.max(1, pctDelta)})
                        </span>
                      )}
                      {isNeg && (
                        <span className="text-rose-400 ml-1">
                          ({Math.min(-1, pctDelta)})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden flex">
                    <div
                      className="h-full bg-amber-400"
                      style={{ width: `${isNeg ? nextPct : basePct}%` }}
                    />
                    {isPos && (
                      <div
                        className="h-full bg-emerald-400"
                        style={{ width: `${Math.max(0, nextPct - basePct)}%` }}
                      />
                    )}
                    {isNeg && (
                      <div
                        className="h-full bg-rose-500"
                        style={{ width: `${Math.max(0, basePct - nextPct)}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {hoveredUpgrade && (
              <div className="mt-1.5 pt-1.5 border-t border-slate-800 text-[10px] text-amber-300">
                <span className="font-bold uppercase">{hoveredUpgrade.name}:</span> {hoveredUpgrade.tradeoffNote}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Garage Equip OR Paddock Shop */}
        <div
          className={`${
            mobileSubPanel === 'catalog' ? 'block' : 'hidden sm:block'
          } sm:col-span-7 lg:col-span-8 rounded-lg bg-[#0E141D]/92 border border-slate-700 p-3 sm:p-3.5 overflow-y-auto touch-pan-y max-h-[56dvh]`}
        >
          {tab === 'garage' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Liveries */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Livery Paintwork
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {LIVERIES.map((liv) => {
                    const owned = save.ownedLiveryIds.includes(liv.id);
                    const isEq = equipped.liveryId === liv.id;
                    return (
                      <button
                        key={liv.id}
                        type="button"
                        onClick={() => {
                          handleLiveryPreview(liv.id);
                          if (owned && isCarOwned) {
                            onEquipLivery(inspectCarId, liv.id);
                            setFeedback({ tone: 'good', text: `Equipped ${liv.name} livery` });
                          } else if (!owned) {
                            setFeedback({
                              tone: 'warn',
                              text: `Previewing ${liv.name} — buy in Shop for ${liv.price} CR`,
                            });
                          } else {
                            setFeedback({
                              tone: 'warn',
                              text: `Purchase ${carSpec.name} first to equip liveries`,
                            });
                          }
                        }}
                        className={`flex items-center gap-2.5 p-2 rounded border text-left cursor-pointer ${
                          previewLiveryId === liv.id
                            ? 'border-amber-500 bg-amber-500/12'
                            : 'border-slate-700 bg-[#151D29]'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-sm shrink-0 border border-white/20"
                          style={{ backgroundColor: liv.primary }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">
                            {liv.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {isEq ? 'Equipped' : owned ? 'Owned' : `${liv.price} CR`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Cockpit Steering Wheel Selector */}
                <div className="mt-3 pt-2.5 border-t border-slate-800">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Cockpit Steering Wheel
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        {
                          id: 'formula',
                          name: 'Formula Wheel',
                          desc: 'Integrated rim MFD & shift LEDs',
                        },
                        {
                          id: 'rally',
                          name: 'Rally Wheel',
                          desc: 'Separate dash pod & handbrake lever',
                        },
                      ] as Array<{ id: SteeringWheelType; name: string; desc: string }>
                    ).map((w) => {
                      const active = (equipped.steeringWheelType ?? carSpec.cockpit.defaultWheelType) === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          data-testid={`wheel-select-${w.id}`}
                          onClick={() => {
                            if (isCarOwned) {
                              onEquipSteeringWheel(inspectCarId, w.id);
                              setFeedback({
                                tone: 'good',
                                text: `Equipped ${w.name} on ${carSpec.code}`,
                              });
                            } else {
                              onPreviewCar(inspectCarId, previewLiveryId, {
                                ...equipped,
                                steeringWheelType: w.id,
                              });
                              setFeedback({
                                tone: 'warn',
                                text: `Previewing ${w.name} — buy ${carSpec.name} to equip`,
                              });
                            }
                          }}
                          className={`p-2.5 rounded border text-left cursor-pointer ${
                            active
                              ? 'border-amber-500 bg-amber-500/12'
                              : 'border-slate-700 bg-[#151D29]'
                          }`}
                        >
                          <div className="text-xs font-bold text-white">{w.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                            {w.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Upgrades Equip Slots */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Equipped Performance Parts
                </div>
                <div className="space-y-2">
                  {UPGRADES.map((up) => {
                    const owned = save.ownedUpgradeIds.includes(up.id);
                    const equippedId =
                      up.category === 'tyres'
                        ? equipped.tyresUpgradeId
                        : up.category === 'suspension'
                          ? equipped.suspensionUpgradeId
                          : up.category === 'aero'
                            ? equipped.aeroUpgradeId
                            : equipped.powertrainUpgradeId;
                    const isEq = equippedId === up.id;
                    const bias = getUpgradeSurfaceTags(up);
                    return (
                      <div
                        key={up.id}
                        onMouseEnter={() => setHoveredUpgrade(up)}
                        onMouseLeave={() => setHoveredUpgrade(null)}
                        className="flex items-center justify-between gap-2 p-2.5 rounded bg-[#151D29] border border-slate-700"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-white truncate">
                              {up.name}
                            </span>
                            {bias.asphalt && (
                              <span
                                className={`text-[9px] font-bold px-1 rounded ${
                                  bias.asphalt.startsWith('+')
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {bias.asphalt}
                              </span>
                            )}
                            {bias.loose && (
                              <span
                                className={`text-[9px] font-bold px-1 rounded ${
                                  bias.loose.startsWith('+')
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {bias.loose}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {up.category.toUpperCase()} · Tier {up.tier}
                          </div>
                          <div className="text-[10px] text-amber-300/90 truncate">
                            {up.tradeoffNote}
                          </div>
                        </div>

                        {owned ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isCarOwned) {
                                setFeedback({
                                  tone: 'warn',
                                  text: `Buy ${carSpec.name} first to equip parts`,
                                });
                                return;
                              }
                              onEquipUpgrade(inspectCarId, up.category, isEq ? null : up.id);
                              setFeedback({
                                tone: 'good',
                                text: isEq
                                  ? `Removed ${up.name} from ${carSpec.code}`
                                  : `Equipped ${up.name} on ${carSpec.code}`,
                              });
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-bold uppercase shrink-0 cursor-pointer ${
                              !isCarOwned
                                ? 'bg-slate-700 text-slate-400'
                                : isEq
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-700 hover:bg-slate-600 text-white'
                            }`}
                          >
                            {isEq ? 'Equipped' : 'Equip'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const res = onBuyUpgrade(up.id);
                              if (res.ok) {
                                setFeedback({
                                  tone: 'good',
                                  text: `Purchased ${up.name} for ${up.price} CR`,
                                });
                              } else {
                                setFeedback({
                                  tone: 'warn',
                                  text: res.error ?? `Need ${up.price} CR for ${up.name}`,
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-bold uppercase shrink-0 cursor-pointer ${
                              save.credits < up.price
                                ? 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            }`}
                          >
                            {up.price} CR
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Paddock Shop */
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Paddock Motorsport Catalog
                </div>
                <div className="flex gap-1 bg-[#151D29] p-1 rounded border border-slate-700">
                  {(['all', 'cars', 'upgrades', 'liveries'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setShopFilter(f)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase cursor-pointer ${
                        shopFilter === f ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(shopFilter === 'all' || shopFilter === 'cars') &&
                  CARS.filter((c) => c.price > 0).map((c) => {
                    const owned = save.ownedCarIds.includes(c.id);
                    const lockedWins = save.totalWins < c.unlockWins;
                    return (
                      <div
                        key={c.id}
                        className="p-3 rounded bg-[#151D29] border border-slate-700 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-display font-bold text-sm text-white">
                            {c.name}
                          </div>
                          <div className="text-[11px] text-slate-400">{c.specialty}</div>
                          {lockedWins && (
                            <div className="text-[10px] text-rose-400 mt-0.5 flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Unlock: {c.unlockWins} Race Win
                            </div>
                          )}
                        </div>
                        {owned ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-emerald-400 whitespace-nowrap shrink-0">
                            <Check className="w-3.5 h-3.5" /> Owned
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectCarId(c.id);
                              const res = onBuyCar(c.id);
                              if (res.ok) {
                                setFeedback({ tone: 'good', text: `Purchased & selected ${c.name}!` });
                              } else {
                                setFeedback({
                                  tone: 'warn',
                                  text: lockedWins
                                    ? `Locked: Win ${c.unlockWins} race(s) to unlock ${c.name}`
                                    : res.error ?? `Need ${c.price} CR for ${c.name}`,
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer ${
                              save.credits < c.price || lockedWins
                                ? 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            }`}
                          >
                            {lockedWins ? `Win ${c.unlockWins}` : `${c.price} CR`}
                          </button>
                        )}
                      </div>
                    );
                  })}

                {(shopFilter === 'all' || shopFilter === 'upgrades') &&
                  UPGRADES.map((up) => {
                    const owned = save.ownedUpgradeIds.includes(up.id);
                    const bias = getUpgradeSurfaceTags(up);
                    return (
                      <div
                        key={up.id}
                        onMouseEnter={() => setHoveredUpgrade(up)}
                        onMouseLeave={() => setHoveredUpgrade(null)}
                        className="p-3 rounded bg-[#151D29] border border-slate-700 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-white">{up.name}</span>
                            {bias.asphalt && (
                              <span
                                className={`text-[9px] font-bold px-1 rounded ${
                                  bias.asphalt.startsWith('+')
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {bias.asphalt}
                              </span>
                            )}
                            {bias.loose && (
                              <span
                                className={`text-[9px] font-bold px-1 rounded ${
                                  bias.loose.startsWith('+')
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {bias.loose}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">{up.description}</div>
                          <div className="text-[10px] text-amber-300 mt-0.5">{up.tradeoffNote}</div>
                        </div>
                        {owned ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-emerald-400 shrink-0">
                            <Check className="w-3.5 h-3.5" /> Owned
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const res = onBuyUpgrade(up.id);
                              if (res.ok) {
                                setFeedback({
                                  tone: 'good',
                                  text: `Purchased ${up.name} for ${up.price} CR`,
                                });
                              } else {
                                setFeedback({
                                  tone: 'warn',
                                  text: res.error ?? `Need ${up.price} CR for ${up.name}`,
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-bold uppercase shrink-0 cursor-pointer ${
                              save.credits < up.price
                                ? 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            }`}
                          >
                            {up.price} CR
                          </button>
                        )}
                      </div>
                    );
                  })}

                {(shopFilter === 'all' || shopFilter === 'liveries') &&
                  LIVERIES.filter((l) => l.price > 0).map((liv) => {
                    const owned = save.ownedLiveryIds.includes(liv.id);
                    return (
                      <div
                        key={liv.id}
                        onMouseEnter={() => handleLiveryPreview(liv.id)}
                        className="p-3 rounded bg-[#151D29] border border-slate-700 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-6 h-6 rounded border border-white/20"
                            style={{ backgroundColor: liv.primary }}
                          />
                          <div>
                            <div className="text-xs font-bold text-white">{liv.name}</div>
                            <div className="text-[11px] text-slate-400">{liv.team}</div>
                          </div>
                        </div>
                        {owned ? (
                          <span className="flex items-center gap-1 text-xs font-bold text-emerald-400 whitespace-nowrap shrink-0">
                            <Check className="w-3.5 h-3.5" /> Owned
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const res = onBuyLivery(liv.id);
                              if (res.ok) {
                                setFeedback({
                                  tone: 'good',
                                  text: `Purchased ${liv.name} livery!`,
                                });
                              } else {
                                setFeedback({
                                  tone: 'warn',
                                  text: res.error ?? `Need ${liv.price} CR for ${liv.name}`,
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer ${
                              save.credits < liv.price
                                ? 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            }`}
                          >
                            {liv.price} CR
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
