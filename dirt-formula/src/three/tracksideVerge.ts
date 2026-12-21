import * as THREE from 'three';
import type { VenueDesign } from '../data/venueDesign';
import { groundInstance } from './terrainGrounding';
import { BARRIER_INNER_OFFSET, hasOuterBarrier, projectOntoPit, projectOntoTrack, type CompiledTrack } from '../sim/trackMath';

type Ground = (x: number, z: number) => number;

const PALETTES = {
  coastal: [0xafad69, 0x7d8951, 0x557c65],
  alpine: [0x8e906b, 0x596c55, 0x75805b],
  dry: [0xae925a, 0x918358, 0x806e48],
  grassland: [0xa9a15b, 0x6e844f, 0x939253],
};

function tuftGeometry() {
  const vertices: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const x = Math.cos(a), z = Math.sin(a);
    const spread = .14 + (i % 3) * .045;
    vertices.push(x * .17 - z * spread, 0, z * .17 + x * spread,
      x * .17 + z * spread, 0, z * .17 - x * spread, x * .51, .61 + (i % 4) * .135, z * .51);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Clusters follow the actual ground outside the safety zone, not a flat ring at the horizon. */
export function addTracksideVerge(group: THREE.Group, track: CompiledTrack, style: VenueDesign, ground: Ground,
  lowDetail: boolean, stageFinish?: number) {
  const coast = ['islands', 'breakwater', 'cliffs'].includes(style.skyline);
  const alpine = ['summit', 'pines', 'ridges'].includes(style.skyline);
  const dry = ['dunes', 'mesas', 'scarps'].includes(style.skyline);
  const palette = PALETTES[coast ? 'coastal' : alpine ? 'alpine' : dry ? 'dry' : 'grassland'];
  const step = lowDetail ? 15 : 10;
  const blades = tuftGeometry();
  const scrub = new THREE.IcosahedronGeometry(1, 0);
  const clusters: Array<{ x: number; z: number; size: number; yaw: number; tint: number; shrub: boolean }> = [];
  for (let i = 1; i < track.samples.length; i += step) {
    const point = track.samples[i];
    if (stageFinish !== undefined && point.s > stageFinish + .025) break;
    const side = Math.floor(i / step) % 3 === 1 ? 1 : -1;
    if (!hasOuterBarrier(track, point.s, side)) continue;
    for (let j = 0; j < (lowDetail ? 4 : 6); j++) {
      const wave = Math.sin(7.39 * i + 2.22 * j);
      const depth = point.width / 2 + BARRIER_INNER_OFFSET + 1.65 + j * .95 + Math.abs(wave) * 2.2;
      const along = (j - 2) * (dry ? 2.5 : 1.4);
      const x = point.x + point.rx * side * depth + point.tx * along;
      const z = point.z + point.rz * side * depth + point.tz * along;
      const nearest = projectOntoTrack(track, x, z);
      if (nearest.absLateral < nearest.halfWidth + BARRIER_INNER_OFFSET + 1 ||
          (track.pitEnabled && projectOntoPit(track, x, z).distance < 12)) continue;
      const tint = palette[(i + j) % palette.length];
      clusters.push({ x, z, yaw: wave * Math.PI, tint, size: .68 + Math.abs(wave) * (coast ? .95 : .65), shrub: j === 3 && i % 4 !== 1 });
    }
  }
  const foliage = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, flatShading: true });
  const pose = new THREE.Object3D();
  for (const [geo, isShrub] of [[blades, false], [scrub, true]] as const) {
    const plants = clusters.filter(entry => entry.shrub === isShrub);
    const instances = new THREE.InstancedMesh(geo, foliage, plants.length);
    instances.name = isShrub ? 'Trackside scrub' : 'Trackside verge';
    plants.forEach(({ x, z, tint, size, yaw }, i) => {
      pose.position.set(x, 0, z);
      pose.rotation.y = yaw;
      pose.scale.set(size * (isShrub ? 1.4 : 1), size * (isShrub ? .57 : dry ? .57 : 1.1), size);
      groundInstance(pose, geo, ground(x, z), isShrub ? .27 : .07);
      pose.updateMatrix();
      instances.setMatrixAt(i, pose.matrix);
      instances.setColorAt(i, new THREE.Color(tint));
    });
    instances.computeBoundingSphere();
    group.add(instances);
  }
}
