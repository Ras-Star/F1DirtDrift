import * as THREE from 'three';
import { disposeResources } from './disposeResources';
import { loadImportedModel } from './importedModels';

export function buildSafetyCar(isActive: (root: THREE.Group) => boolean): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Road-going safety car';
  const fallback = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xc91f30, metalness: .45, roughness: .32 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x152231, metalness: .35, roughness: .24 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.94, .54, 4.35), red);
  body.position.y = .61;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.53, .47, 1.94), glass);
  cabin.position.set(0, 1.08, -.32);
  fallback.add(body, cabin);
  const tyreGeometry = new THREE.CylinderGeometry(.34, .34, .24, 12);
  const tyreMaterial = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: .86 });
  for (const x of [-.89, .89]) for (const z of [-1.39, 1.39]) {
    const tyre = new THREE.Mesh(tyreGeometry, tyreMaterial);
    tyre.position.set(x, .34, z);
    tyre.rotation.z = Math.PI / 2;
    fallback.add(tyre);
  }
  root.add(fallback);

  const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.13, .13, .27),
    new THREE.MeshBasicMaterial({ color: 0xff970a, toneMapped: false }));
  beacon.name = 'safety-car-beacon';
  beacon.position.set(0, 1.38, -.45);
  root.add(beacon);

  void loadImportedModel('kenney-safety-sedan').then((model) => {
    if (!isActive(root)) {
      disposeResources(model);
      return;
    }
    model.scale.set(1.45, 1.25, 1.72);
    root.add(model);
    beacon.position.y = 1.43;
    fallback.removeFromParent();
    disposeResources(fallback);
  }).catch(() => { /* The road-car fallback keeps the safety phase usable offline. */ });
  return root;
}
