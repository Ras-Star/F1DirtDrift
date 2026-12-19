import * as THREE from 'three';
import type { VenueDesign } from '../data/venueDesign';
import type { TeamSession } from '../types/game';
import { getInterpolatedTrackPoint, type CompiledTrack } from '../sim/trackMath';
import { disposeResources } from './disposeResources';
import { loadImportedModel } from './importedModels';

type GroundSampler = (x: number, z: number) => number;
type ClearanceCheck = (x: number, z: number, distance: number) => boolean;

export function addVenueDistricts(group: THREE.Group, track: CompiledTrack, style: VenueDesign, ground: GroundSampler,
  clear: ClearanceCheck, lowDetail: boolean, rallyFinish: number | undefined, session: TeamSession | undefined) {
  const urban = ['breakwater', 'islands', 'cliffs', 'ridges'].includes(style.skyline);
  const industrial = style.pit === 'containers' || style.pit === 'hangar' || style.pit === 'workshops';
  const apron: number[] = [];
  const paint: number[] = [];
  const placeModel = (asset: string, x: number, z: number, yaw: number, targetHeight: number) => {
    void loadImportedModel(asset).then((model) => {
      if (group.userData.disposed) {
        disposeResources(model);
        return;
      }
      const bounds = new THREE.Box3().setFromObject(model);
      const scale = targetHeight / Math.max(.1, bounds.max.y - bounds.min.y);
      model.position.set(x, ground(x, z) - bounds.min.y * scale - .22, z);
      model.rotation.y = yaw;
      model.scale.setScalar(scale);
      group.add(model);
    }).catch(() => { /* The grounded streets and the existing paddock do not depend on imported props. */ });
  };

  for (const [index, fraction] of (lowDetail ? [.23, .58] : [.19, .46, .72]).entries()) {
    if (rallyFinish !== undefined && fraction > rallyFinish - .04) continue;
    const point = getInterpolatedTrackPoint(track, fraction);
    const side = index % 2 === 0 ? -1 : 1;
    const coordinate = (cross: number, along: number) => ({
      x: point.x + point.rx * side * cross + point.tx * along,
      z: point.z + point.rz * side * cross + point.tz * along,
    });
    const lot = (vertices: number[], cross: number, along: number, width: number, length: number, lift: number) => {
      const offsets = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]];
      for (const [right, front] of offsets) {
        const at = coordinate(cross + width * right / 2, along + length * front / 2);
        vertices.push(at.x, ground(at.x, at.z) + lift, at.z);
      }
    };
    const street = point.width / 2 + (urban ? 29 : 37);
    const near = coordinate(street - 5, 0);
    const far = coordinate(street + 15, 0);
    if (!clear(near.x, near.z, 12) || !clear(far.x, far.z, 12)) continue;
    const spread = lowDetail ? 17 : 28;
    for (let along = -spread; along <= spread; along += 7) {
      const curb = coordinate(street, along);
      if (!clear(curb.x, curb.z, 11)) continue;
      lot(apron, street, along, 9, 7, .075);
      lot(paint, street, along, .12, 3, .11);
      if (urban || industrial) {
        lot(apron, street + 6.5, along, 4, 7, .11);
        lot(paint, street + 6.5, along, 3.8, .13, .145);
      }
    }
    for (let block = 0; block < (lowDetail ? 2 : 3); block++) {
      const along = (block - 1) * 19 + index * 3;
      const at = coordinate(street + 15 + (block % 2) * 6, along);
      if (!clear(at.x, at.z, 16)) continue;
      const asset = urban ? block % 2 ? 'kenney-venue-offices' : 'kenney-venue-hotel'
        : industrial ? 'kenney-venue-depot' : 'kenney-building-house';
      const height = urban ? 13 + block * 6 + index * 2 : industrial ? 5.5 + block * 1.25 : 4 + (block % 2);
      placeModel(asset, at.x, at.z, point.yaw + Math.PI / 2 * side, height);
    }
  }

  const eventPoint = getInterpolatedTrackPoint(track, session === 'qualifying' ? .068 : session ? .115 : .024);
  const eventOffset = eventPoint.width / 2 + 16;
  for (const side of [-1, 1]) {
    const x = eventPoint.x + eventPoint.rx * eventOffset * side;
    const z = eventPoint.z + eventPoint.rz * eventOffset * side;
    if (!clear(x, z, 12)) continue;
    const asset = session === 'qualifying' ? 'kenney-venue-tv-camera' : session ? 'kenney-venue-press-tent' : 'kenney-venue-grandstand';
    placeModel(asset, x, z, eventPoint.yaw + side * Math.PI / 2, session === 'qualifying' ? 2.9 : session ? 3.8 : 7);
    break;
  }

  for (const [vertices, color] of [[apron, 0x383c40], [paint, 0xc3bba0]] as const) {
    if (vertices.length === 0) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    const surface = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: .95, side: THREE.DoubleSide }));
    surface.receiveShadow = true;
    group.add(surface);
  }
}
