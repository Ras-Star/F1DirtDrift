import { SurfaceType, TrackSpec } from '../types/game';

export const BARRIER_INNER_OFFSET = 6.15;
export const BARRIER_HALF_DEPTH = 0.275;
export const TEAM_SERVICE_LATERAL = 2.55;
export const PIT_FAST_LANE_LATERAL = -1.7;
export const PIT_WALL_TRACK_SIDE_LAT = -4.6;
export const PIT_WALL_PIT_SIDE_LAT = -4.1;
export const PIT_WALL_MID_LAT = -4.35;
export const PIT_LIMIT_START = .16;
export const PIT_LIMIT_END = .85;
export const TEAM_PIT_BAYS = [.30, .38, .46, .54, .62, .70] as const;
export const CAR_HULL_SPHERES = [-1.42, 0, 1.42] as const;
export const CAR_HULL_RADIUS = 0.92;

export function isPitOpeningOnRightSide(track: CompiledTrack, s: number): boolean {
  const entry = Math.min(track.spec.pitEntryS, track.pitEntryS), exit = Math.max(track.spec.pitExitS, track.pitExitS);
  return track.pitEnabled && (s >= entry - .025 || s <= exit + .025);
}

export function hasOuterBarrier(track: CompiledTrack, s: number, side: number): boolean {
  return side <= 0 || !isPitOpeningOnRightSide(track, s);
}

export function barrierFoot(track: CompiledTrack, sample: TrackSample, side: number) {
  const edge = sample.width * 0.5 + BARRIER_INNER_OFFSET + BARRIER_HALF_DEPTH;
  const x = sample.x + side * sample.rx * edge;
  const z = sample.z + side * sample.rz * edge;
  return { x, z, y: terrainHeightAt(track, x, z), rx: sample.rx, rz: sample.rz };
}

export interface TrackSample {
  s: number; // [0, 1) arc-length normalized
  dist: number; // meters from start line
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent x
  ty: number; // unit tangent y
  tz: number; // unit tangent z
  rx: number; // unit right vector x (XZ plane)
  rz: number; // unit right vector z (XZ plane)
  width: number;
  surface: SurfaceType;
  banking: number;
  curvature: number; // signed turn rate rad/m
}

export interface PitSample {
  p: number; // [0, 1]
  dist: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
}

export interface StaticObstacle {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface CompiledTrack {
  spec: TrackSpec;
  samples: TrackSample[];
  totalLength: number;
  pitEnabled: boolean;
  pitDivider: boolean[];
  pitEntryS: number;
  pitExitS: number;
  pitSamples: PitSample[];
  pitLength: number;
  pitBoxPos: { x: number; y: number; z: number; yaw: number };
  pitBoxP: number;
  staticObstacles: StaticObstacle[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  // Dynamic rut wear: [sampleIndex * 5 + lateralBucket] in [0..1]
  rutWear: Float32Array;
}

export interface TrackProjection {
  sampleIndex: number;
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  lateralOffset: number; // signed meters (+ right, - left)
  absLateral: number;
  width: number;
  halfWidth: number;
  surface: SurfaceType;
  banking: number;
  curvature: number;
  offTrack: boolean;
  onKerb: boolean;
  rutDepth: number; // [0..1]
}

export interface PitProjection {
  p: number;
  distance: number;
  lateralOffset: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  boxX: number;
  boxY: number;
  boxZ: number;
  boxP: number;
  inPitCorridor: boolean; // anywhere along pit branch, lane, or merge
  inPitLane: boolean; // inside speed-limited pit lane zone
  inPitBox: boolean;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function compileTrack(spec: TrackSpec, sampleCount = 420, pitEnabled = true): CompiledTrack {
  const nodes = spec.nodes;
  const n = nodes.length;
  const rawPoints: Array<{
    x: number;
    y: number;
    z: number;
    width: number;
    surface: SurfaceType;
    banking: number;
  }> = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = (i / sampleCount) * n;
    const idx = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = nodes[(idx - 1 + n) % n];
    const p1 = nodes[idx];
    const p2 = nodes[(idx + 1) % n];
    const p3 = nodes[(idx + 2) % n];

    const x = catmullRom(p0.x, p1.x, p2.x, p3.x, t);
    const y = catmullRom(p0.y, p1.y, p2.y, p3.y, t);
    const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);
    const width = catmullRom(p0.width, p1.width, p2.width, p3.width, t);
    const banking = lerpAngle(p1.banking, p2.banking, t);
    const surface = t < 0.5 ? p1.surface : p2.surface;
    rawPoints.push({ x, y, z, width, surface, banking });
  }

  // Compute cumulative arc length
  const cumDist = new Float64Array(sampleCount + 1);
  for (let i = 0; i < sampleCount; i++) {
    const a = rawPoints[i];
    const b = rawPoints[(i + 1) % sampleCount];
    cumDist[i + 1] = cumDist[i] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const totalLength = cumDist[sampleCount];

  const samples: TrackSample[] = [];
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;

  for (let i = 0; i < sampleCount; i++) {
    const targetDist = (i / sampleCount) * totalLength;
    let lo = 0;
    let hi = sampleCount - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cumDist[mid] <= targetDist) lo = mid;
      else hi = mid - 1;
    }
    const segLen = Math.max(1e-5, cumDist[lo + 1] - cumDist[lo]);
    const alpha = (targetDist - cumDist[lo]) / segLen;
    const a = rawPoints[lo];
    const b = rawPoints[(lo + 1) % sampleCount];

    const x = a.x + (b.x - a.x) * alpha;
    const y = a.y + (b.y - a.y) * alpha;
    const z = a.z + (b.z - a.z) * alpha;
    const width = a.width + (b.width - a.width) * alpha;
    const banking = a.banking + (b.banking - a.banking) * alpha;
    const surface = alpha < 0.5 ? a.surface : b.surface;

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;

    samples.push({
      s: i / sampleCount,
      dist: targetDist,
      x,
      y,
      z,
      tx: 0,
      ty: 0,
      tz: -1,
      rx: 1,
      rz: 0,
      width,
      surface,
      banking,
      curvature: 0,
    });
  }

  const stepDist = totalLength / sampleCount;
  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 1 + sampleCount) % sampleCount];
    const next = samples[(i + 1) % sampleCount];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.max(1e-5, Math.hypot(dx, dy, dz));
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const xzLen = Math.max(1e-5, Math.hypot(tx, tz));
    const rx = -tz / xzLen;
    const rz = tx / xzLen;
    samples[i].tx = tx;
    samples[i].ty = ty;
    samples[i].tz = tz;
    samples[i].rx = rx;
    samples[i].rz = rz;
  }

  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 2 + sampleCount) % sampleCount];
    const next = samples[(i + 2) % sampleCount];
    const crossY = prev.tx * next.tz - prev.tz * next.tx;
    const dot = Math.max(-1, Math.min(1, prev.tx * next.tx + prev.tz * next.tz));
    const angle = Math.atan2(crossY, dot);
    samples[i].curvature = angle / (4 * stepDist);
  }

  // Compile Pit Spline (arc-length uniform so p-progress is smooth for AI & signage)
  const pNodes = spec.pitNodes;
  const pn = pNodes.length;
  const rawPitCount = 120;
  const rawPit: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < rawPitCount; i++) {
    const tTotal = (i / (rawPitCount - 1)) * (pn - 1);
    const idx = Math.min(pn - 2, Math.floor(tTotal));
    const t = tTotal - idx;
    const p0 = pNodes[Math.max(0, idx - 1)];
    const p1 = pNodes[idx];
    const p2 = pNodes[Math.min(pn - 1, idx + 1)];
    const p3 = pNodes[Math.min(pn - 1, idx + 2)];
    rawPit.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
      y: catmullRom(p0.y, p1.y, p2.y, p3.y, t),
      z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
    });
  }

  const pitCum = new Float64Array(rawPitCount);
  for (let i = 1; i < rawPitCount; i++) {
    const a = rawPit[i - 1];
    const b = rawPit[i];
    pitCum[i] = pitCum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const pitLength = pitCum[rawPitCount - 1];
  const pitCount = 96;
  const pitSamples: PitSample[] = [];
  for (let i = 0; i < pitCount; i++) {
    const targetD = (i / (pitCount - 1)) * pitLength;
    let lo = 0;
    let hi = rawPitCount - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pitCum[mid] <= targetD) lo = mid;
      else hi = mid - 1;
    }
    const segLen = Math.max(1e-5, pitCum[lo + 1] - pitCum[lo]);
    const alpha = (targetD - pitCum[lo]) / segLen;
    const a = rawPit[lo];
    const b = rawPit[lo + 1];
    pitSamples.push({
      p: i / (pitCount - 1),
      dist: targetD,
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      z: a.z + (b.z - a.z) * alpha,
      tx: 0,
      tz: -1,
      rx: 1,
      rz: 0,
    });
  }

  for (let i = 0; i < pitCount; i++) {
    const a = pitSamples[Math.max(0, i - 1)];
    const b = pitSamples[Math.min(pitCount - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.max(1e-5, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    pitSamples[i].tx = tx;
    pitSamples[i].tz = tz;
    pitSamples[i].rx = -tz;
    pitSamples[i].rz = tx;
  }

  const boxIdx = Math.min(
    pitCount - 1,
    Math.max(0, Math.round(spec.pitBoxProgress * (pitCount - 1)))
  );
  const boxS = pitSamples[boxIdx];
  const pitBoxPos = {
    x: boxS.x,
    y: boxS.y,
    z: boxS.z,
    yaw: Math.atan2(boxS.tx, boxS.tz),
  };

  // Solid trackside obstacles matching visible gantry pillars (placed clear of pit wall & pit lane)
  const s0 = samples[0];
  const staticObstacles: StaticObstacle[] = [
    {
      id: 'gantry_left',
      x: s0.x - s0.rx * (s0.width * 0.56),
      z: s0.z - s0.rz * (s0.width * 0.56),
      radius: 0.75,
    },
  ];

  const compiled: CompiledTrack = {
    spec,
    samples,
    totalLength,
    pitEnabled,
    pitDivider: [],
    pitEntryS: spec.pitEntryS,
    pitExitS: spec.pitExitS,
    pitSamples,
    pitLength,
    pitBoxPos,
    pitBoxP: boxS.p,
    staticObstacles,
    bounds: { minX, maxX, minZ, maxZ },
    rutWear: new Float32Array(sampleCount * 5),
  };
  if (pitEnabled) {
    const entry = pitSamples[0], exit = pitSamples[pitSamples.length - 1];
    compiled.pitEntryS = projectOntoTrack(compiled, entry.x, entry.z).s;
    compiled.pitExitS = projectOntoTrack(compiled, exit.x, exit.z).s;
  }
  // Keep the gantry on the same datum as its collision hull and outside both paved routes.
  let right = s0.width * .5 + (pitEnabled ? 11.2 : 2.5);
  while (pitEnabled && projectOntoPit(compiled, s0.x + s0.rx * right, s0.z + s0.rz * right).distance < 7) right += 1;
  staticObstacles.push({ id: 'gantry_right', x: s0.x + s0.rx * right, z: s0.z + s0.rz * right, radius: .75 });

  // A divider is only safe after the pit road has separated from the racing surface.
  const clearsRoad = (p: number) => {
    const point = getPitPointAtP(compiled, p);
    const road = projectOntoTrack(compiled, point.x + point.rx * PIT_WALL_TRACK_SIDE_LAT, point.z + point.rz * PIT_WALL_TRACK_SIDE_LAT);
    return road.lateralOffset >= road.halfWidth + .12;
  };
  compiled.pitDivider = pitSamples.slice(0, -1).map((point, i) => {
    const next = pitSamples[i + 1];
    return pitEnabled && point.p >= .18 && next.p <= .82 && clearsRoad(point.p) && clearsRoad((point.p + next.p) / 2) && clearsRoad(next.p);
  });
  return compiled;
}

export function hasPitDivider(track: CompiledTrack, p: number) {
  return track.pitDivider[Math.floor(p * (track.pitSamples.length - 1))] === true;
}

export function getSampleAtS(track: CompiledTrack, s: number): TrackSample {
  const n = track.samples.length;
  const wrapped = ((s % 1) + 1) % 1;
  const idx = Math.floor(wrapped * n) % n;
  return track.samples[idx];
}

export function getInterpolatedTrackPoint(
  track: CompiledTrack,
  s: number
): {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  width: number;
  surface: SurfaceType;
  banking: number;
  yaw: number;
} {
  const n = track.samples.length;
  const wrapped = ((s % 1) + 1) % 1;
  const f = wrapped * n;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const t = f - Math.floor(f);
  const a = track.samples[i0];
  const b = track.samples[i1];
  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const len = Math.max(1e-5, Math.hypot(tx, tz));
  const rx = -tz / len;
  const rz = tx / len;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx: tx / len,
    ty,
    tz: tz / len,
    rx,
    rz,
    width: a.width + (b.width - a.width) * t,
    surface: t < 0.5 ? a.surface : b.surface,
    banking: a.banking + (b.banking - a.banking) * t,
    yaw: Math.atan2(tx, tz),
  };
}

export function getPitPointAtP(track: CompiledTrack, p: number): PitSample {
  const pts = track.pitSamples;
  const clamped = Math.max(0, Math.min(1, p));
  const f = clamped * (pts.length - 1);
  const i0 = Math.min(pts.length - 2, Math.floor(f));
  const i1 = i0 + 1;
  const t = f - i0;
  const a = pts[i0];
  const b = pts[i1];
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const len = Math.max(1e-5, Math.hypot(tx, tz));
  const ux = tx / len;
  const uz = tz / len;
  return {
    p: clamped,
    dist: a.dist + (b.dist - a.dist) * t,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx: ux,
    tz: uz,
    rx: -uz,
    rz: ux,
  };
}

export function projectOntoTrack(
  track: CompiledTrack,
  x: number,
  z: number,
  hintSampleIndex?: number
): TrackProjection {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintSampleIndex !== undefined) {
    const center = hintSampleIndex;
    // Consecutive physics samples usually remain on the same or adjacent segment.
    // Keep this search local so nearby return legs cannot hijack race progress.
    const windowRadius = Math.min(12, Math.floor((n - 1) / 2));
    for (let offset = -windowRadius; offset <= windowRadius; offset++) {
      const i = (center + offset + n) % n;
      const dx = x - samples[i].x;
      const dz = z - samples[i].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  // Only fall back to global scan when truly unhinted or >50m from local track segment
  if (hintSampleIndex === undefined || bestDistSq > 2500) {
    bestDistSq = Infinity;
    for (let i = 0; i < n; i++) {
      const dx = x - samples[i].x;
      const dz = z - samples[i].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s0 = samples[bestIdx];
  const dx = x - s0.x;
  const dz = z - s0.z;
  const along = dx * s0.tx + dz * s0.tz;
  const ds = along / track.totalLength;
  const s = (((bestIdx / n + ds) % 1) + 1) % 1;
  const pt = getInterpolatedTrackPoint(track, s);

  const ldx = x - pt.x;
  const ldz = z - pt.z;
  const lateralOffset = ldx * pt.rx + ldz * pt.rz;
  const absLateral = Math.abs(lateralOffset);
  const halfWidth = pt.width * 0.5;
  const offTrack = absLateral > halfWidth + 1.15;
  const onKerb =
    pt.surface === 'asphalt' &&
    Math.abs(s0.curvature) > 0.011 &&
    absLateral >= halfWidth - 0.55 &&
    absLateral <= halfWidth + 1.15;

  const bankHeight = -lateralOffset * Math.sin(pt.banking);

  const normLat = Math.max(-1, Math.min(1, lateralOffset / Math.max(1, halfWidth)));
  const bucket = Math.min(4, Math.max(0, Math.floor((normLat + 1) * 2.499)));
  const rutDepth = track.rutWear[bestIdx * 5 + bucket] ?? 0;

  return {
    sampleIndex: bestIdx,
    s,
    x: pt.x,
    y: pt.y + bankHeight,
    z: pt.z,
    tx: pt.tx,
    ty: pt.ty,
    tz: pt.tz,
    rx: pt.rx,
    rz: pt.rz,
    lateralOffset,
    absLateral,
    width: pt.width,
    halfWidth,
    surface: pt.surface,
    banking: pt.banking,
    curvature: s0.curvature,
    offTrack,
    onKerb,
    rutDepth,
  };
}

export function addRutWear(track: CompiledTrack, sampleIndex: number, lateralOffset: number, halfWidth: number, amount: number): void {
  const sample = track.samples[sampleIndex];
  if (!sample || sample.surface === 'asphalt') return;
  const normLat = Math.max(-1, Math.min(1, lateralOffset / Math.max(1, halfWidth)));
  const bucket = Math.min(4, Math.max(0, Math.floor((normLat + 1) * 2.499)));
  const idx = sampleIndex * 5 + bucket;
  track.rutWear[idx] = Math.min(1, track.rutWear[idx] + amount);
}

export function projectOntoPit(track: CompiledTrack, x: number, z: number, assignedBoxP?: number): PitProjection {
  const pts = track.pitSamples;
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dx = x - pts[i].x;
    const dz = z - pts[i].z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  const pt = pts[bestIdx];
  const along = (x - pt.x) * pt.tx + (z - pt.z) * pt.tz;
  const p = Math.max(0, Math.min(1, pt.p + along / track.pitLength));
  const slopeSample = getPitPointAtP(track, p);
  const distance = Math.sqrt(bestDistSq);
  const lateralOffset = (x - pt.x) * pt.rx + (z - pt.z) * pt.rz;
  const inPitCorridor = track.pitEnabled && distance < 6.4 && lateralOffset >= PIT_WALL_MID_LAT;
  // Speed-limit zone covers pit lane proper between entry board (p=0.16) and exit board (p=0.85)
  const inPitLane = inPitCorridor && distance < 5.2 && p >= PIT_LIMIT_START && p <= PIT_LIMIT_END;
  const boxP = assignedBoxP ?? track.pitBoxP;
  const boxPoint = getPitPointAtP(track, boxP);
  const side = assignedBoxP === undefined ? 0 : TEAM_SERVICE_LATERAL;
  const boxX = boxPoint.x + side * boxPoint.rx;
  const boxZ = boxPoint.z + side * boxPoint.rz;
  const boxDx = x - boxX;
  const boxDz = z - boxZ;
  const inPitBox = inPitCorridor && (assignedBoxP === undefined ? Math.hypot(boxDx, boxDz) < 4.6 :
    Math.abs(boxDx * boxPoint.rx + boxDz * boxPoint.rz) < .95 &&
    Math.abs(boxDx * boxPoint.tx + boxDz * boxPoint.tz) < 3.9);

  return {
    p,
    distance,
    lateralOffset,
    x: pt.x,
    y: slopeSample.y,
    z: pt.z,
    tx: pt.tx,
    tz: pt.tz,
    rx: pt.rx,
    rz: pt.rz,
    boxX,
    boxY: boxPoint.y,
    boxZ,
    boxP,
    inPitCorridor,
    inPitLane,
    inPitBox,
  };
}

export function computeTrackForwardDelta(fromS: number, toS: number): number {
  let d = toS - fromS;
  if (d < -0.5) d += 1;
  if (d > 0.5) d -= 1;
  return d;
}

export function terrainHeightAt(track: CompiledTrack, x: number, z: number, proj = projectOntoTrack(track, x, z)): number {
  const edgeDist = Math.max(0, proj.absLateral - proj.halfWidth - 2.5);
  const isDune = track.spec.id === 'dune_basin';
  const hill = isDune
    ? Math.sin(x * 0.022 + z * 0.012) * 7.2 + Math.cos(z * 0.019 - x * 0.01) * 4.5 + 1.8
    : Math.sin(x * 0.015) * Math.cos(z * 0.014) * 5.5 +
      Math.sin(x * 0.032 + 1.2) * Math.sin(z * 0.029) * 2.5;
  const blend = Math.min(1, edgeDist / 26);
  const baseY = proj.y - 0.15;
  const waterFloor =
    track.spec.waterLevel !== null && x < -175 ? track.spec.waterLevel - 0.6 : baseY + hill;
  return baseY * (1 - blend) + waterFloor * blend;
}
