import * as THREE from 'three';
import type { SponsorEntry } from '../data/sponsors';
import { barrierFoot, BARRIER_HALF_DEPTH, hasOuterBarrier, PIT_WALL_MID_LAT, type CompiledTrack } from '../sim/trackMath';

interface Point { x: number; y: number; z: number; rx: number; rz: number; dist: number }

function sponsorStrip(entry: SponsorEntry) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = entry.bgColor;
    ctx.fillRect(0, 0, 768, 96);
    ctx.fillStyle = entry.accentColor;
    ctx.fillRect(0, 0, 768, 5);
    ctx.fillRect(0, 91, 768, 5);
    ctx.fillRect(0, 5, 21, 86);
    ctx.fillStyle = '#fff';
    ctx.font = '900 61px sans-serif';
    ctx.fillText(entry.title, 40, 69, 530);
    ctx.fillStyle = entry.accentColor;
    ctx.font = '700 25px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(entry.storeUrl, 742, 62, 172);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: .84, side: THREE.DoubleSide });
}

/** Paint on the existing faces, with one mesh per sponsor and no new colliders. */
export function addBarrierAdvertising(group: THREE.Group, track: CompiledTrack, sponsors: SponsorEntry[], lowDetail: boolean, ownedTextures: { dispose: () => void }[]) {
  if (!sponsors.length) return;
  const panels = sponsors.map(() => ({ vertices: [] as number[], uv: [] as number[] }));
  const add = (a: Point, b: Point, face: number, start: number, end: number, material: number) => {
    const panel = panels[material % panels.length];
    const width = Math.max(1, end - start);
    const quad = ([a, b]).map(point => {
      const x = point.x + point.rx * face;
      const z = point.z + point.rz * face;
      const u = (point.dist - start) / width;
      return { x, y: point.y, z, u: face < 0 ? 1 - u : u };
    });
    for (const [side, vertical] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) {
      const p = quad[side];
      panel.vertices.push(p.x, p.y + (vertical ? .81 : .26), p.z);
      panel.uv.push(p.u, vertical);
    }
  };
  const interval = lowDetail ? 102 : 69;
  for (const side of [-1, 1]) {
    const points = track.samples.map(sample => ({ ...barrierFoot(track, sample, side), dist: sample.dist }));
    for (let i = 0; i + 1 < points.length; i++) {
      if (!hasOuterBarrier(track, track.samples[i].s, side) || !hasOuterBarrier(track, track.samples[i + 1].s, side)) continue;
      const a = points[i], b = points[i + 1];
      const slot = Math.floor(a.dist / interval);
      const start = slot * interval;
      if (b.dist > start + interval * .5) continue;
      add(a, b, -side * (BARRIER_HALF_DEPTH + .034), start, start + interval * .5, slot + (side > 0 ? 2 : 0));
    }
  }
  for (const [index, exists] of track.pitDivider.entries()) {
    if (!exists || index % 5 >= 2) continue;
    const points = track.pitSamples.slice(index, index + 2).map(p => ({ ...p,
      x: p.x + p.rx * PIT_WALL_MID_LAT, z: p.z + p.rz * PIT_WALL_MID_LAT }));
    for (const side of [-1, 1]) add(points[0], points[1], side * .29, points[0].dist, points[1].dist, Math.floor(index / 5));
  }
  for (const [index, panel] of panels.entries()) {
    if (!panel.vertices.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(panel.vertices, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(panel.uv, 2));
    geo.computeVertexNormals();
    const material = sponsorStrip(sponsors[index]);
    if (material.map) ownedTextures.push(material.map);
    const strip = new THREE.Mesh(geo, material);
    strip.name = 'Wall sponsor · ' + sponsors[index].title;
    group.add(strip);
  }
}
