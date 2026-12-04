import * as THREE from 'three';
import { getLiveryById } from '../data/cars';
import { createNumberPlateTexture } from './proceduralTextures';
import { loadImportedModel } from './importedModels';
import { disposeResources } from './disposeResources';

export function createRallyVisual(
  body: THREE.Group, carId: string, livery: ReturnType<typeof getLiveryById>, rideHeight: number,
  number: string, ownedTextures: THREE.Texture[]
) {
  const cockpit = body.children.slice();
  const exterior = new THREE.Group();
  exterior.position.y = -rideHeight;
  body.add(exterior);
  const fallback = new THREE.Group();
  exterior.add(fallback);
  const paint = new THREE.MeshStandardMaterial({ color: livery.primary, roughness: .36, metalness: .18 });
  const trim = new THREE.MeshStandardMaterial({ color: livery.secondary, roughness: .65 });
  const glass = new THREE.MeshStandardMaterial({ color: '#23384a', roughness: .28, metalness: .3 });
  function block(w: number, h: number, d: number, y: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(0, y, z);
    fallback.add(mesh);
  }
  block(1.76, .52, 3.9, .54, .04, paint);
  block(1.52, .61, 2.05, 1.07, -.39, glass);
  block(1.57, .15, 2.17, 1.40, -.42, paint);
  block(1.76, .12, .35, 1.38, -1.49, trim);
  block(1.78, .16, .12, .46, 2.02, trim);

  const numberMap = createNumberPlateTexture(number, livery.primary, livery.accent);
  ownedTextures.push(numberMap);
  const plateMaterial = new THREE.MeshBasicMaterial({ map: numberMap, transparent: true });
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(.47, .4), plateMaterial);
    plate.rotation.y = side * Math.PI / 2;
    plate.position.set(side * .965, .76, .02);
    exterior.add(plate);
  }

  let disposed = false;
  const assetName = carId === 'rift_scout' ? 'rift-scout' : 'storm-raid';
  void loadImportedModel(assetName).then((model) => {
    if (disposed) {
      disposeResources(model);
      return;
    }
    let bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (size.x > size.z) model.rotation.y = Math.PI / 2;
    model.updateMatrixWorld(true);
    const lamps = model.children.flatMap((child) => child.children).find((object) => /head.lamp/i.test(object.name));
    if (lamps && new THREE.Box3().setFromObject(lamps).getCenter(new THREE.Vector3()).z < 0) model.rotation.y += Math.PI;
    bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    bounds.getSize(size);
    const scale = 4.16 / size.z;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    model.traverse((object) => {
      if (/(^wheel_(FL|FR|RL|RR)$|^Wheels, brake discs)/i.test(object.name)) object.visible = false;
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue;
        if (/^(paint|body paint)/i.test(material.name)) {
          material.map = null;
          material.color.set(livery.primary);
        } else if (/livery_blue|stripes and accents/i.test(material.name)) {
          material.map = null;
          material.color.set(livery.accent);
        }
      }
    });
    exterior.remove(fallback);
    disposeResources(fallback);
    exterior.add(model);
    exterior.userData.importedRally = assetName;
  }).catch((error: unknown) => {
    if (!disposed) console.warn('Using the local rally shell for ' + carId, error);
  });

  let cockpitVisible: boolean | undefined;
  function setCockpitView(inCar: boolean) {
    if (cockpitVisible === inCar) return;
    cockpitVisible = inCar;
    exterior.visible = !inCar;
    for (const part of cockpit) part.visible = inCar;
  }
  setCockpitView(false);
  return { setCockpitView, dispose: () => { disposed = true; } };
}
