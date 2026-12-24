import * as THREE from 'three';
import { SponsorEntry } from '../data/sponsors';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  dirtMap: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  mudMap: THREE.CanvasTexture;
  surfaceBumpMap: THREE.CanvasTexture;
  kerbMap: THREE.CanvasTexture;
  pitLaneMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  particleSpriteMap: THREE.CanvasTexture;
  checkeredMap: THREE.CanvasTexture;
  chevronMap: THREE.CanvasTexture;
  surfaceTransitionMap: THREE.CanvasTexture;
  paddockFloorMap: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Asphalt texture with crisp white edge lines + rumble contrast
  const [ac, actx] = makeCanvas(256, 256);
  actx.fillStyle = '#242932';
  actx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4800; i++) {
    const v = 28 + Math.floor(Math.random() * 28);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    actx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // Rubbered racing groove & crisp white edge lines
  actx.fillStyle = 'rgba(13, 16, 22, 0.38)';
  actx.fillRect(64, 0, 128, 256);
  actx.fillStyle = 'rgba(203, 213, 225, 0.16)';
  actx.fillRect(126, 0, 4, 256);
  actx.fillStyle = '#F8FAFC';
  actx.fillRect(5, 0, 8, 256);
  actx.fillRect(243, 0, 8, 256);
  const asphaltMap = configureTexture(new THREE.CanvasTexture(ac), true, maxAnisotropy, 1, 1);

  // 2. Red-clay / dirt texture with graded dark shoulder edges and wheel ruts
  const [dc, dctx] = makeCanvas(256, 256);
  dctx.fillStyle = '#9D4A2A';
  dctx.fillRect(0, 0, 256, 256);
  dctx.fillStyle = 'rgba(48, 18, 8, 0.52)';
  dctx.fillRect(0, 0, 20, 256);
  dctx.fillRect(236, 0, 20, 256);
  for (let i = 0; i < 4600; i++) {
    const shade = Math.random();
    dctx.fillStyle =
      shade < 0.35 ? '#793118' : shade < 0.75 ? '#B65D38' : '#CE774C';
    dctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 4);
  }
  dctx.fillStyle = 'rgba(54, 20, 10, 0.34)';
  dctx.fillRect(66, 0, 26, 256);
  dctx.fillRect(164, 0, 26, 256);
  const dirtMap = configureTexture(new THREE.CanvasTexture(dc), true, maxAnisotropy, 1, 1);

  // 3. Gravel texture with crisp graded shoulders and stone flecks
  const [gc, gctx] = makeCanvas(256, 256);
  gctx.fillStyle = '#92836F';
  gctx.fillRect(0, 0, 256, 256);
  gctx.fillStyle = 'rgba(56, 48, 38, 0.5)';
  gctx.fillRect(0, 0, 18, 256);
  gctx.fillRect(238, 0, 18, 256);
  for (let i = 0; i < 5800; i++) {
    const c = 104 + Math.floor(Math.random() * 76);
    gctx.fillStyle = `rgb(${c},${c - 10},${c - 24})`;
    const s = 1 + Math.random() * 2.7;
    gctx.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  gctx.fillStyle = 'rgba(66, 56, 44, 0.25)';
  gctx.fillRect(68, 0, 24, 256);
  gctx.fillRect(164, 0, 24, 256);
  const gravelMap = configureTexture(new THREE.CanvasTexture(gc), true, maxAnisotropy, 1, 1);

  // 4. Mud texture with wet sheen tracks and dark outer verge
  const [mc, mctx] = makeCanvas(256, 256);
  mc.width = 256;
  mctx.fillStyle = '#472E20';
  mctx.fillRect(0, 0, 256, 256);
  mctx.fillStyle = 'rgba(28, 16, 10, 0.5)';
  mctx.fillRect(0, 0, 18, 256);
  mctx.fillRect(238, 0, 18, 256);
  for (let i = 0; i < 3400; i++) {
    mctx.fillStyle = Math.random() > 0.5 ? '#311E14' : '#634432';
    mctx.fillRect(Math.random() * 256, Math.random() * 256, 4, 5);
  }
  const mudMap = configureTexture(new THREE.CanvasTexture(mc), true, maxAnisotropy, 1, 1);

  // 5. Linear surface bump/micro-relief map
  const [bc, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const v = 90 + Math.floor(Math.random() * 90);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const surfaceBumpMap = configureTexture(new THREE.CanvasTexture(bc), false, maxAnisotropy, 1, 1);

  // 6. Kerb texture (alternating high-contrast racing blocks)
  const [kc, kctx] = makeCanvas(128, 128);
  kctx.fillStyle = '#DC2626';
  kctx.fillRect(0, 0, 128, 64);
  kctx.fillStyle = '#F8FAFC';
  kctx.fillRect(0, 64, 128, 64);
  const kerbMap = configureTexture(new THREE.CanvasTexture(kc), true, maxAnisotropy, 1, 1);

  // 7. Pit lane asphalt + amber borders + directional lane chevrons
  const [pc, pctx] = makeCanvas(256, 256);
  pctx.fillStyle = '#1B2028';
  pctx.fillRect(0, 0, 256, 256);
  pctx.fillStyle = '#F59E0B';
  pctx.fillRect(8, 0, 10, 256);
  pctx.fillRect(238, 0, 10, 256);
  pctx.fillStyle = 'rgba(245, 158, 11, 0.55)';
  for (let y = 24; y < 256; y += 64) {
    pctx.beginPath();
    pctx.moveTo(128, y + 26);
    pctx.lineTo(106, y);
    pctx.lineTo(118, y);
    pctx.lineTo(128, y + 14);
    pctx.lineTo(138, y);
    pctx.lineTo(150, y);
    pctx.closePath();
    pctx.fill();
  }
  const pitLaneMap = configureTexture(new THREE.CanvasTexture(pc), true, maxAnisotropy, 1, 1);

  // 8. Soft radial contact shadow
  const [sc, sctx] = makeCanvas(128, 128);
  const sGrad = sctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  sGrad.addColorStop(0.6, 'rgba(0,0,0,0.32)');
  sGrad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sGrad;
  sctx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(sc);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;
  contactShadowMap.needsUpdate = true;

  // 9. Soft particle sprite
  const [ptc, pttx] = makeCanvas(64, 64);
  const pGrad = pttx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
  pGrad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  pGrad.addColorStop(1, 'rgba(255,255,255,0)');
  pttx.fillStyle = pGrad;
  pttx.fillRect(0, 0, 64, 64);
  const particleSpriteMap = new THREE.CanvasTexture(ptc);
  particleSpriteMap.colorSpace = THREE.SRGBColorSpace;
  particleSpriteMap.needsUpdate = true;

  // 10. Checkered Start/Finish line
  const [cc, cctx] = makeCanvas(256, 64);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 16; col++) {
      cctx.fillStyle = (row + col) % 2 === 0 ? '#F8FAFC' : '#0F172A';
      cctx.fillRect(col * 16, row * 16, 16, 16);
    }
  }
  const checkeredMap = configureTexture(new THREE.CanvasTexture(cc), true, maxAnisotropy, 1, 1);

  // 11. Sharp-Corner Directional Chevron Board (Black / High-Vis Yellow)
  const [chc, chctx] = makeCanvas(256, 128);
  chctx.fillStyle = '#0F172A';
  chctx.fillRect(0, 0, 256, 128);
  chctx.fillStyle = '#FACC15';
  for (let x = 22; x < 240; x += 72) {
    chctx.beginPath();
    chctx.moveTo(x, 18);
    chctx.lineTo(x + 28, 18);
    chctx.lineTo(x + 54, 64);
    chctx.lineTo(x + 28, 110);
    chctx.lineTo(x, 110);
    chctx.lineTo(x + 26, 64);
    chctx.closePath();
    chctx.fill();
  }
  const chevronMap = new THREE.CanvasTexture(chc);
  chevronMap.colorSpace = THREE.SRGBColorSpace;
  chevronMap.needsUpdate = true;

  // 12. Surface Transition Rumble / Gravel Scatter Strip
  const [stc, stctx] = makeCanvas(256, 128);
  stctx.fillStyle = '#475569';
  stctx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 16) {
    stctx.fillStyle = y % 32 === 0 ? 'rgba(245, 158, 11, 0.52)' : 'rgba(15, 23, 42, 0.55)';
    stctx.fillRect(0, y, 256, 8);
  }
  for (let i = 0; i < 1600; i++) {
    const shade = 110 + Math.floor(Math.random() * 80);
    stctx.fillStyle = `rgb(${shade},${shade - 12},${shade - 26})`;
    stctx.fillRect(Math.random() * 256, Math.random() * 128, 3, 3);
  }
  const surfaceTransitionMap = configureTexture(new THREE.CanvasTexture(stc), true, maxAnisotropy, 1, 1);

  // 13. Paddock Concrete Floor with Bay Lines & Epoxied Sheen
  const [pfc, pfctx] = makeCanvas(256, 256);
  pfctx.fillStyle = '#18202C';
  pfctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const shade = 22 + Math.floor(Math.random() * 20);
    pfctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 11})`;
    pfctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  pfctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  pfctx.lineWidth = 2;
  pfctx.strokeRect(1, 1, 254, 254);
  pfctx.beginPath();
  pfctx.moveTo(128, 0);
  pfctx.lineTo(128, 256);
  pfctx.moveTo(0, 128);
  pfctx.lineTo(256, 128);
  pfctx.stroke();
  pfctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
  pfctx.fillRect(10, 0, 6, 256);
  pfctx.fillRect(240, 0, 6, 256);
  const paddockFloorMap = configureTexture(new THREE.CanvasTexture(pfc), true, maxAnisotropy, 6, 6);

  return {
    asphaltMap,
    dirtMap,
    gravelMap,
    mudMap,
    surfaceBumpMap,
    kerbMap,
    pitLaneMap,
    contactShadowMap,
    particleSpriteMap,
    checkeredMap,
    chevronMap,
    surfaceTransitionMap,
    paddockFloorMap,
  };
}

export function createNumberPlateTexture(numberText: string, primaryHex: string, accentHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 256, 46);
  ctx.fillRect(0, 210, 256, 46);
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(128, 128, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numberText, 128, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBrakingBoardTexture(metersLabel: '150' | '100' | '50'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(192, 192);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, 192, 192);
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 178, 178);
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 76px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(metersLabel, 96, 86);
  ctx.fillStyle = '#DC2626';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('METERS', 96, 146);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSurfaceAdvanceSignTexture(
  label: 'GRAVEL AHEAD' | 'RED CLAY AHEAD' | 'WET MUD AHEAD' | 'ASPHALT AHEAD'
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 160);
  const isAsphalt = label === 'ASPHALT AHEAD';
  const accent = isAsphalt ? '#38BDF8' : '#F59E0B';
  const modeTag = isAsphalt ? 'MODE: FORMULA' : 'MODE: RALLY';

  ctx.fillStyle = '#0B111B';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 256, 16);
  ctx.fillRect(0, 144, 256, 16);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 128, 72);

  ctx.fillStyle = accent;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(modeTag, 128, 118);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createPitSignTexture(
  kind: 'entry' | 'limit' | 'box' | 'exit',
  speedLimitKmh: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 160);
  if (kind === 'entry') {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 0, 256, 20);
    ctx.fillRect(0, 140, 256, 20);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PIT ENTRY', 128, 72);
    ctx.fillStyle = '#F59E0B';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('KEEP RIGHT ▶', 128, 118);
  } else if (kind === 'limit') {
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(142, 0, 114, 160);
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(72, 80, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#020617';
    ctx.font = '900 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(speedLimitKmh), 72, 83);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FACC15';
    ctx.font = '900 26px sans-serif';
    ctx.fillText('PIT', 199, 46);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 24px sans-serif';
    ctx.fillText('LIMIT', 199, 82);
    ctx.fillStyle = '#F87171';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('KM/H', 199, 118);
  } else if (kind === 'box') {
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(10, 10, 236, 140);
    ctx.fillStyle = '#F59E0B';
    ctx.font = '900 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PIT BOX', 128, 68);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('FULL STOP HERE', 128, 114);
  } else {
    ctx.fillStyle = '#064E3B';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 150);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PIT EXIT', 128, 68);
    ctx.fillStyle = '#34D399';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('MERGE CLEANLY', 128, 114);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawSponsorPanel(
  ctx: CanvasRenderingContext2D,
  entry: SponsorEntry,
  artImg: HTMLImageElement | null
): void {
  const w = 512;
  const h = 256;
  ctx.fillStyle = entry.bgColor;
  ctx.fillRect(0, 0, w, h);

  // Diagonal brand accent bar on right
  ctx.fillStyle = entry.secondaryColor;
  ctx.beginPath();
  ctx.moveTo(w - 95, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h);
  ctx.lineTo(w - 145, h);
  ctx.closePath();
  ctx.fill();

  // Top & bottom trim bars
  ctx.fillStyle = entry.accentColor;
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);

  // Left artwork frame OR monogram emblem
  const frameX = 24;
  const frameY = 34;
  const frameSize = 148;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(frameX, frameY, frameSize, frameSize);
  ctx.strokeStyle = entry.accentColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(frameX, frameY, frameSize, frameSize);

  if (artImg && artImg.naturalWidth > 0) {
    ctx.drawImage(artImg, frameX + 8, frameY + 8, frameSize - 16, frameSize - 16);
  } else {
    // Crisp monogram emblem when official preview.png is unavailable
    ctx.fillStyle = entry.accentColor;
    ctx.font = '900 60px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const initials = entry.title
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2);
    ctx.fillText(initials, frameX + frameSize / 2, frameY + frameSize / 2 - 6);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('CRUZE', frameX + frameSize / 2, frameY + frameSize - 22);
  }

  // Right typography block
  const textX = 194;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = entry.accentColor;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(entry.eyebrow, textX, 62, 292);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = entry.title.length > 14 ? '900 32px sans-serif' : '900 38px sans-serif';
  ctx.fillText(entry.title, textX, 110, 292);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 18px sans-serif';
  ctx.fillText(entry.tagline, textX, 146, 296);

  // Store URL badge
  ctx.fillStyle = entry.accentColor;
  ctx.fillRect(textX, 174, 292, 38);
  ctx.fillStyle = '#090D16';
  ctx.font = '900 20px sans-serif';
  ctx.fillText(entry.storeUrl, textX + 12, 200, 268);
}

export function createSponsorBillboardTexture(entry: SponsorEntry): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  drawSponsorPanel(ctx, entry, null);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  if (entry.localArtworkPath && typeof Image !== 'undefined') {
    const img = new Image();
    img.onload = () => {
      drawSponsorPanel(ctx, entry, img);
      tex.needsUpdate = true;
    };
    img.src = import.meta.env.BASE_URL + entry.localArtworkPath;
  }

  return tex;
}

export interface TelemetryDisplaySurface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  lastKey: string;
}

export function createTelemetryDisplaySurface(maxAnisotropy = 4): TelemetryDisplaySurface {
  const [canvas, ctx] = makeCanvas(256, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const surface: TelemetryDisplaySurface = {
    canvas,
    ctx,
    texture,
    lastKey: '',
  };
  updateTelemetryDisplaySurface(surface, {
    gear: 1,
    speedKmh: 0,
    rpmRatio: 0.25,
    drivingMode: 'formula',
    pitLimiterActive: false,
    pitSpeedLimitKmh: 80,
  });
  return surface;
}

export function updateTelemetryDisplaySurface(
  surface: TelemetryDisplaySurface,
  state: {
    gear: number;
    speedKmh: number;
    rpmRatio: number;
    drivingMode: 'formula' | 'rally';
    pitLimiterActive: boolean;
    pitSpeedLimitKmh?: number;
  }
): void {
  const rpmBars = Math.max(0, Math.min(6, Math.round(state.rpmRatio * 6)));
  const speedRounded = Math.max(0, Math.min(399, Math.round(state.speedKmh)));
  const gearLabel = state.gear === 0 ? 'R' : state.gear < 0 ? 'N' : String(state.gear);
  const limitKmh = state.pitSpeedLimitKmh ?? 80;
  const key = `${gearLabel}|${speedRounded}|${rpmBars}|${state.drivingMode}|${state.pitLimiterActive ? 1 : 0}|${limitKmh}`;
  if (key === surface.lastKey) return;
  surface.lastKey = key;

  const { ctx, texture } = surface;
  const w = 256;
  const h = 128;

  // Deep OLED panel backing
  ctx.fillStyle = '#070B12';
  ctx.fillRect(0, 0, w, h);

  // Subtle metallic inner frame
  ctx.strokeStyle = state.pitLimiterActive ? '#F59E0B' : '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Top 6-segment shift LED strip
  const ledW = 34;
  const ledH = 12;
  const startX = 14;
  for (let i = 0; i < 6; i++) {
    const active = i < rpmBars;
    ctx.fillStyle = active
      ? i >= 4
        ? '#EF4444'
        : i >= 2
          ? '#F59E0B'
          : '#22C55E'
      : '#1E293B';
    ctx.fillRect(startX + i * 38, 10, ledW, ledH);
  }

  // Left Gear readout box
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(14, 30, 82, 58);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 30, 82, 58);
  ctx.fillStyle = '#FACC15';
  ctx.font = '900 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(gearLabel, 55, 60);

  // Right Speed digital readout
  ctx.textAlign = 'right';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 44px monospace';
  ctx.fillText(String(speedRounded).padStart(3, ' '), 214, 56);
  ctx.fillStyle = '#94A3B8';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('KM/H', 240, 80);

  // Bottom Mode / Pit Limiter status bar
  if (state.pitLimiterActive) {
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(12, 94, 174, 24);
    ctx.fillStyle = '#090D16';
    ctx.font = '900 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`PIT LIMIT ${limitKmh}`, 99, 107);

    // Compact mode chip on right
    const isRally = state.drivingMode === 'rally';
    ctx.fillStyle = isRally ? '#78350F' : '#0C4A6E';
    ctx.fillRect(190, 94, 54, 24);
    ctx.fillStyle = isRally ? '#FCD34D' : '#7DD3FC';
    ctx.font = '900 14px sans-serif';
    ctx.fillText(isRally ? 'RLY' : 'FRM', 217, 107);
  } else {
    const isRally = state.drivingMode === 'rally';
    ctx.fillStyle = isRally ? '#B45309' : '#0284C7';
    ctx.fillRect(12, 94, 232, 24);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isRally ? 'MODE: RALLY DIFF' : 'MODE: FORMULA AERO', 128, 107);
  }

  texture.needsUpdate = true;
}

/** A dedicated wide layout keeps the start bridge readable at speed. */
export function createGantryTexture(venue: string, sponsor: SponsorEntry, trim: number) {
  const [canvas, ctx] = makeCanvas(1024, 128);
  const accent = '#' + trim.toString(16).padStart(6, '0');
  const background = ctx.createLinearGradient(0, 0, 0, 128);
  background.addColorStop(0, '#263447');
  background.addColorStop(1, '#080f1b');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = sponsor.bgColor;
  ctx.fillRect(708, 0, 316, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 119, 1024, 9);
  ctx.fillRect(704, 0, 5, 119);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillStyle = (row + col) % 2 ? '#e9f1fa' : '#070c12';
      ctx.fillRect(18 + col * 22, 16 + row * 22, 22, 22);
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 64px Arial';
  ctx.fillText(venue.toUpperCase(), 130, 82, 548);
  ctx.fillStyle = sponsor.accentColor;
  ctx.font = 'bold 18px Arial';
  ctx.fillText('PRESENTED BY', 733, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic 900 38px Arial';
  ctx.fillText(sponsor.title.toUpperCase(), 731, 87, 268);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
