import { hasScenerySpace, billboardSites } from './venueSites';
import { getPitPointAtP } from '../sim/trackMath';
import { RALLY_SERVICE_S } from '../sim/rallyRoute';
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
  const reserved = billboardSites(track, rallyFinish).map(site => ({ ...site, radius: 5 }));
  const placeModel = (asset: string, x: number, z: number, yaw: number, targetHeight: number, radius = 9) => {
    if (!hasScenerySpace(track, x, z, radius) ||
        reserved.some(other => Math.hypot(other.x - x, other.z - z) < other.radius + radius)) return;
    reserved.push({ x, z, yaw, radius });
    void loadImportedModel(asset).then((model) => {
      if (group.userData.disposed) {
        disposeResources(model);
        return;
      }
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const scale = Math.min(targetHeight / Math.max(.1, size.y), radius * 2 / Math.hypot(size.x, size.z));
      center.y = bounds.min.y;
      center.multiplyScalar(scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      model.position.set(x, ground(x, z) - .035, z).sub(center);
      model.name = asset;
      model.rotation.y = yaw;
      model.scale.setScalar(scale);
      group.add(model);
    }).catch(() => { /* The grounded streets and the existing paddock do not depend on imported props. */ });
  };

  const variant = track.spec.unlockOrder;
  const stands = ['grand_stand_awning', 'grand_stand_covered_round', 'grand_stand_round'];
  const factories = ['building_k', 'building_l', 'building_q'];
  const lights = style.pit === 'hangar' || urban ? 'light_post_modern' : 'light_post_large';
  const tower = variant % 2 ? 'banner_tower_green' : 'banner_tower_red';
  const station = (fraction: number, side: number, asset: string, height: number, radius: number) => {
    const at = getInterpolatedTrackPoint(track, fraction);
    const cross = side * (at.width / 2 + radius + 8);
    placeModel('kenney-venue-' + asset, at.x + at.rx * cross, at.z + at.rz * cross,
      at.yaw + side * Math.PI / 2, height, radius);
  };
  const finish = rallyFinish ?? 1;
  station(finish - .006, 1, 'flag_checkers_small', 3, 1.5);
  if (!['dunes', 'mesas', 'breakwater'].includes(style.skyline)) {
    station(.27 * finish, -1, 'tree_large', 8, 5);
    station(.71 * finish, 1, 'tree_small', 5, 3);
  }
  station(.67 * finish - .004, -1, 'fence_curved', 1.45, 5);
  station(.012, -1, 'rail_double', 1.1, 5);
  station(.011, 1, 'flag_green', 4, 2);
  station(finish - .012, -1, 'flag_checkers', 4, 2);
  station(.33 * finish, 1, tower, 8, 3);
  station(.67 * finish, -1, stands[variant % stands.length], 6, 10);
  station(.16 * finish, -1, lights, 9, 3);
  if (!lowDetail) {
    station(.76 * finish, 1, lights, 9, 3);
    station(.39 * finish, -1, 'radar_equipment', 3, 3);
    if (industrial) station(.82 * finish, 1, 'chimney_large', 24, 6);
  }
  if (track.pitEnabled) {
    const exit = getPitPointAtP(track, .85);
    placeModel('kenney-venue-light_colored', exit.x + exit.rx * 10, exit.z + exit.rz * 10,
      Math.atan2(exit.tx, exit.tz) + Math.PI, 3.2, 1.3);
    const garages = ['pits_garage', 'pits_office', 'pits_garage_closed'];
    garages.forEach((asset, index) => {
      const at = getPitPointAtP(track, .33 + .17 * index);
      placeModel('kenney-venue-' + asset, at.x + at.rx * 36, at.z + at.rz * 36,
        Math.atan2(at.tx, at.tz) + Math.PI / 2, index === 1 ? 10 : 5, 8);
    });
  } else {
    station(RALLY_SERVICE_S - .022, -1, 'tent_closed_long', 4, 7);
    station(RALLY_SERVICE_S + .022, -1, 'tent_long', 4, 7);
    station(RALLY_SERVICE_S, -1, 'press-tent', 3.6, 5);
    for (const delta of [-.012, .012]) station(RALLY_SERVICE_S + delta, -1, 'pylon', 1.2, .8);
  }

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
        : industrial ? 'kenney-venue-' + factories[(variant + block + index) % factories.length] : 'kenney-building-house';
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
