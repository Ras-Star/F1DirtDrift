import { useState } from 'react';
import { Download } from 'lucide-react';
import { getCarById } from '../data/cars';
import { DRIVER_REVIEWS, TEAM_GOALS } from '../sim/teamProgress';
import type { ChampionshipCertificate, DriverReview, TeamDebrief } from '../types/game';

async function certificatePng(award: ChampionshipCertificate): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable.');
  ctx.fillStyle = '#0b1422';
  ctx.fillRect(0, 0, 1600, 1000);
  ctx.fillStyle = '#111e32';
  ctx.beginPath();
  ctx.moveTo(1000, 0); ctx.lineTo(1600, 0); ctx.lineTo(1600, 1000); ctx.lineTo(370, 1000); ctx.fill();
  ctx.strokeStyle = '#e8af4a'; ctx.lineWidth = 5; ctx.strokeRect(36, 36, 1528, 928);
  const text = (value: string, y: number, font: string, color: string) => {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(value, 800, y, 1390);
  };
  const logo = new Image();
  logo.src = import.meta.env.BASE_URL + 'icon.svg';
  const publisher = new Image();
  publisher.src = import.meta.env.BASE_URL + 'sponsors/cruze-games.png';
  await Promise.all([
    logo.decode().then(() => ctx.drawImage(logo, 732, 77, 136, 136)).catch(() => {}),
    publisher.decode().then(() => {
      const scale = Math.min(124 / publisher.width, 77 / publisher.height);
      ctx.drawImage(publisher, 1375, 846, publisher.width * scale, publisher.height * scale);
    }).catch(() => {}),
  ]);
  text('C R U Z E   G A M E S   /   F 1   D I R T   D R I F T', 267, 'bold 31px sans-serif', '#ffc964');
  text('Championship Completion', 367, 'bold 75px sans-serif', '#f9f5e9');
  text('Awarded to', 444, '28px sans-serif', '#b6c8db');
  text(award.driver, 557, 'bold 96px sans-serif', '#fff');
  text(award.year + ' ' + (award.format === 'world' ? 'World Hybrid Grand Prix' : 'Rally Stage Cup'), 651, 'bold 38px sans-serif', '#83dfff');
  text(getCarById(award.carId).name + '   /   ' + award.rounds + ' rounds completed', 719, '30px sans-serif', '#edf3fa');
  text('P' + award.position + ' OVERALL    /    ' + award.points + ' POINTS    /    ' + award.wins + ' WINS', 800, 'bold 31px sans-serif', '#ffc964');
  text('COMPLETED  ' + new Date(award.completedAt).toLocaleDateString(undefined, { dateStyle: 'long' }), 894, '24px sans-serif', '#b6c8db');
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG export failed.')), 'image/png');
  });
}

export function CertificateDownload({ award }: { award: ChampionshipCertificate }) {
  const [status, setStatus] = useState('');
  const [working, setWorking] = useState(false);
  async function download() {
    setWorking(true); setStatus('');
    try {
      const url = URL.createObjectURL(await certificatePng(award));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cruze-games-' + award.year + '-' + award.format + '-certificate.png';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setStatus('Could not create the PNG. Try the download again.');
    } finally {
      setWorking(false);
    }
  }
  return <div><button type="button" onClick={() => void download()} disabled={working} className="career-button">
    <Download size={16} /> {working ? 'Preparing PNG…' : 'Download certificate · PNG'}
  </button>{status && <p role="status" className="mt-1 text-xs text-amber-200">{status}</p>}</div>;
}

export function TeamDebriefPanel({ debrief, onReview }: { debrief: TeamDebrief; onReview?: (review: DriverReview) => void }) {
  return <section className="career-card" aria-label="Post-race team talk">
    <h2 className="font-display font-bold">Post-race team talk · Round {debrief.round}</h2>
    <p className="mt-1 text-sm">Engineer: <strong className={debrief.achieved ? 'text-emerald-300' : 'text-amber-300'}>
      {TEAM_GOALS[debrief.goal].label} — {debrief.achieved ? 'achieved' : 'not achieved'}.</strong>
      {' '}P{debrief.position}, {debrief.points} pts{debrief.teammatePoints !== null && ', teammate ' + debrief.teammatePoints + ' pts'}.
      {' '}{debrief.cleanRace ? 'Clean finish.' : 'Not recorded as a clean finish.'}</p>
    {onReview && <div className="mt-2 flex flex-wrap gap-2">{(Object.keys(DRIVER_REVIEWS) as DriverReview[]).map((id) =>
      <button key={id} type="button" disabled={Boolean(debrief.review)} aria-pressed={debrief.review === id} onClick={() => onReview(id)} className="career-button">{DRIVER_REVIEWS[id].label}</button>)}</div>}
    {debrief.review && <p className="mt-2 text-xs text-sky-200">Engineer: {DRIVER_REVIEWS[debrief.review].answer}</p>}
  </section>;
}
