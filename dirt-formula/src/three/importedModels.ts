import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const models = new Map<string, Promise<THREE.Group>>();
const loader = new GLTFLoader();

export function loadImportedModel(name: string): Promise<THREE.Group> {
  let source = models.get(name);
  if (!source) {
    source = loader.loadAsync(import.meta.env.BASE_URL + 'models/' + name + '.glb')
      .then((asset) => asset.scene)
      .catch((error) => { models.delete(name); throw error; });
    models.set(name, source);
  }
  return source.then((template) => {
    const model = template.clone(true);
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry = object.geometry.clone();
      object.material = Array.isArray(object.material) ? object.material.map((material) => material.clone()) : object.material.clone();
    });
    return model;
  });
}
