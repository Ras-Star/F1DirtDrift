import * as THREE from 'three';
import { barrierFoot, BARRIER_HALF_DEPTH, getPitPointAtP, hasOuterBarrier, PIT_LIMIT_END, PIT_LIMIT_START, projectOntoTrack, type CompiledTrack } from '../sim/trackMath';
import { loadImportedModel } from './importedModels';
import { disposeResources } from './disposeResources';

interface BarrierPoint { x: number; y: number; z: number; rx: number; rz: number }

export function addGroundedBarriers(group: THREE.Group, track: CompiledTrack, rally: boolean, accent: number): void {
  const shell = new THREE.MeshStandardMaterial({ color: rally ? 0x62533d : 0xabb9c8, roughness: rally ? 0.92 : 0.5, metalness: rally ? 0 : 0.38, side: THREE.DoubleSide });
  const rail = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6, side: THREE.DoubleSide });

  function wall(halfDepth: number, bottom: number, top: number, material: THREE.Material) {
    const vertices: number[] = [];
    const indices: number[] = [];
    function segment(a: BarrierPoint, b: BarrierPoint) {
      const offset = vertices.length / 3;
      for (const point of [a, b]) {
        for (const height of [bottom, top]) {
          for (const side of [-1, 1]) {
            vertices.push(point.x + point.rx * side * halfDepth, point.y + height,
              point.z + point.rz * side * halfDepth);
          }
        }
      }
      for (const vertex of [0, 2, 4, 4, 2, 6, 1, 5, 3, 5, 7, 3, 2, 3, 6, 6, 3, 7]) indices.push(offset + vertex);
    }
    for (const side of [-1, 1]) {
      const feet = track.samples.map((sample) => barrierFoot(track, sample, side));
      track.samples.forEach((sample, index) => {
        const next = (index + 1) % track.samples.length;
        if (hasOuterBarrier(track, sample.s, side) && hasOuterBarrier(track, track.samples[next].s, side)) {
          segment(feet[index], feet[next]);
        }
      });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  wall(BARRIER_HALF_DEPTH, -0.30, 0.95, shell);
  wall(BARRIER_HALF_DEPTH + 0.015, rally ? 0.66 : 0.76, 0.90, rail);
}

export function addPitApproachPaint(group: THREE.Group, track: CompiledTrack) {
  const stripes: number[] = [];
  const paint = (p: number, offset: number, depth: number, width: number) => {
    const points = [-1, 1].flatMap(along => {
      const at = getPitPointAtP(track, p + along * depth / (2 * track.pitLength));
      return [-1, 1].map(side => {
        const lat = offset + side * width / 2;
        const x = at.x + at.rx * lat, z = at.z + at.rz * lat;
        const road = projectOntoTrack(track, x, z);
        const y = Math.max(at.y, road.offTrack ? -Infinity : road.y);
        return [x, y + .115, z];
      });
    });
    for (const index of [0, 1, 2, 1, 3, 2]) stripes.push(...points[index]);
  };
  for (const [start, end] of [[.018, PIT_LIMIT_START], [PIT_LIMIT_END, .985]]) {
    for (let p = start; p < end; p += 7 / track.pitLength) {
      for (const offset of [-2.7, 2.7]) paint(p, offset, 4, .19);
    }
  }
  for (const line of [PIT_LIMIT_START, PIT_LIMIT_END]) paint(line, 0, .28, 7.15);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(stripes, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xc2f2ff, side: THREE.DoubleSide }));
  mesh.name = 'Pit entry and exit paint';
  group.add(mesh);
}

export function addPitDressing(scene: THREE.Group, paddock: THREE.Group, closedVenue: boolean): void {
  for (const [name, x, z] of [['tyre-stack', -6, 3.5], ['tyre-stack', -6, -5.4], ...(closedVenue ? [['tyre-barrier', -8.2, 17]] : [])] as [string, number, number][]) {
    void loadImportedModel(name).then((model) => {
      if (scene.userData.disposed) {
        disposeResources(model);
        return;
      }
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      model.position.set(x - center.x, -box.min.y, z - center.z);
      paddock.add(model);
    }).catch(() => { /* Track limits and pit service do not depend on decorative models. */ });
  }
}
