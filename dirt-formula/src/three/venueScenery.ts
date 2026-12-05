import * as THREE from 'three';
import type { VenueDesign } from '../data/venueDesign';
import { groundInstance } from './terrainGrounding';
import { type CompiledTrack } from '../sim/trackMath';

export function addVenuePaddock(paddock: THREE.Group, venue: VenueDesign): void {
  const wall = new THREE.MeshStandardMaterial({ color: venue.wall, roughness: 0.76 });
  const trim = new THREE.MeshStandardMaterial({ color: venue.trim, roughness: 0.5, metalness: 0.18 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x202b36, roughness: 0.65 });
  const light = new THREE.MeshBasicMaterial({ color: 0xddeffc });
  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    paddock.add(mesh);
    return mesh;
  }
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(23, 43), new THREE.MeshStandardMaterial({ color: venue.pad, roughness: 0.93 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(-16, 0.035, 0);
  apron.receiveShadow = true;
  paddock.add(apron);

  for (const z of [-13, 0, 13]) {
    if (venue.pit === 'canopies' || venue.pit === 'lodge') {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4), trim);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(6.2, venue.pit === 'canopies' ? 2.6 : 3.7, 8);
      roof.position.set(-10, 4.8, z);
      paddock.add(roof);
      for (const x of [-6.1, -13.9]) for (const offset of [-4.6, 4.6]) {
        box(0.27, 3.75, 0.27, x, 1.88, z + offset, dark);
      }
      if (venue.pit === 'lodge') {
        box(7, 3.7, 10.2, -10.3, 1.86, z, wall);
        box(0.14, 1.5, 4.8, -6.74, 2.28, z, dark);
        box(0.17, 0.15, 4.65, -6.63, 2.7, z, light);
      }
    } else if (venue.pit === 'containers') {
      box(5, 3.1, 11.5, -8.9, 1.55, z, wall);
      box(4.8, 2.25, 10.1, -9.6, 4.23, z, trim);
      for (let rib = -4; rib <= 4; rib++) {
        box(0.15, 2.8, 0.12, -6.35, 1.55, z + rib * 1.1, dark);
      }
      box(0.2, 0.19, 10.9, -6.28, 2.96, z, light);
    } else {
      const hangar = venue.pit === 'hangar';
      box(8.8, 4.2, 12.3, -10.2, 2.1, z, wall);
      const roof = box(hangar ? 9.4 : 9.6, 0.55, 12.5, -10.05, hangar ? 4.45 : 4.8, z, trim);
      roof.rotation.z = hangar ? 0 : -0.19;
      box(0.16, 2.7, hangar ? 8.4 : 6.4, -5.74, 1.38, z, dark);
      box(0.19, 0.22, 8.7, -5.63, 3.2, z, light);
    }
    box(1.3, 0.75, 1.65, -5.35, 0.42, z + 3.9, trim);
    box(0.8, 0.18, 1.55, -5.22, 0.88, z + 3.9, dark);
  }
}

const FORMS: Record<VenueDesign['skyline'], { geometry: () => THREE.BufferGeometry; count: number; w: number; h: number; d: number }> = {
  islands:    { geometry: () => new THREE.SphereGeometry(1, 10, 6), count: 14, w: 53, h: 12, d: 38 },
  scarps:     { geometry: () => new THREE.CylinderGeometry(0.78, 1, 1, 7), count: 18, w: 41, h: 46, d: 34 },
  dunes:      { geometry: () => new THREE.SphereGeometry(1, 12, 7), count: 24, w: 54, h: 24, d: 27 },
  mesas:      { geometry: () => new THREE.CylinderGeometry(0.68, 1, 1, 5), count: 13, w: 38, h: 26, d: 34 },
  summit:     { geometry: () => new THREE.ConeGeometry(1, 1, 6), count: 17, w: 44, h: 75, d: 38 },
  cliffs:     { geometry: () => new THREE.DodecahedronGeometry(1), count: 19, w: 27, h: 28, d: 21 },
  pines:      { geometry: () => new THREE.ConeGeometry(1, 1, 5), count: 90, w: 5, h: 19, d: 5 },
  kopjes:     { geometry: () => new THREE.IcosahedronGeometry(1, 0), count: 26, w: 24, h: 15, d: 19 },
  ridges:     { geometry: () => new THREE.SphereGeometry(1, 9, 6), count: 20, w: 39, h: 31, d: 28 },
  breakwater: { geometry: () => new THREE.BoxGeometry(1, 1, 1), count: 27, w: 12, h: 12, d: 32 },
};

export function addVenueHorizon(group: THREE.Group, track: CompiledTrack, venue: VenueDesign, lowDetail: boolean, groundAt: (x: number, z: number) => number): void {
  const form = FORMS[venue.skyline];
  const { phase, elevationScale, depthScale } = venue.horizonProfile ?? { phase: .07, elevationScale: 1, depthScale: 1 };
  const bounds = new THREE.Box3();
  const pose = new THREE.Object3D();
  track.samples.forEach((sample) => bounds.expandByPoint(pose.position.set(sample.x, sample.y, sample.z)));
  const center = bounds.getCenter(new THREE.Vector3());
  const halfSize = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const count = lowDetail ? Math.ceil(form.count * 0.65) : form.count;
  const landmarks = new THREE.InstancedMesh(form.geometry(), material, count);
  const color = new THREE.Color();
  const cargoColor = new THREE.Color();
  for (let index = 0; index < count; index++) {
    const angle = index / count * Math.PI * 2 + phase;
    const variation = 0.72 + 0.47 * (Math.sin(index * 47.1 + 3) * 0.5 + 0.5);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const distance = Math.min((halfSize.x + 45) / Math.max(0.001, Math.abs(cos)), (halfSize.z + 45) / Math.max(0.001, Math.abs(sin)));
    const x = center.x + cos * (distance + form.w * 0.85);
    const z = center.z + sin * (distance + form.d * depthScale * .85);
    pose.position.set(x, 0, z);
    pose.rotation.y = angle;
    pose.scale.set(form.w * variation, form.h * variation * elevationScale, form.d * depthScale);
    groundInstance(pose, landmarks.geometry, groundAt(x, z), 1.6);
    pose.updateMatrix();
    landmarks.setMatrixAt(index, pose.matrix);
    color.setHex(venue.horizon).multiplyScalar(0.78 + variation * 0.22);
    if (venue.skyline === 'breakwater') color.lerp(cargoColor.setHex(index % 2 ? 0x315a68 : 0x8a4d36), 0.35);
    landmarks.setColorAt(index, color);
  }
  group.add(landmarks);
}
