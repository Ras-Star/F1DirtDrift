import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const models = new Map<string, Promise<THREE.Group>>();
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

export function loadImportedModel(name: string): Promise<THREE.Group> {
  let source = models.get(name);
  if (!source) {
    source = loader.loadAsync(import.meta.env.BASE_URL + 'models/' + name + '.glb')
      .then((asset) => asset.scene as THREE.Group)
      .catch((error) => { models.delete(name); throw error; });
    models.set(name, source);
  }
  return source.then((template) => {
    const model = cloneSkeleton(template) as THREE.Group;
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry = object.geometry.clone();
      object.material = Array.isArray(object.material) ? object.material.map((material) => material.clone()) : object.material.clone();
    });
    return model;
  });
}

export interface ImportedCharacter {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  idle: THREE.AnimationAction | null;
  work: THREE.AnimationAction | null;
  current: THREE.AnimationAction | null;
}

const characterAssets = new Map<string, Promise<{ template: THREE.Group; clips: THREE.AnimationClip[] }>>();

export async function loadImportedCharacter(name: string): Promise<ImportedCharacter> {
  let asset = characterAssets.get(name);
  if (!asset) {
    asset = loader.loadAsync(import.meta.env.BASE_URL + 'models/' + name + '.glb')
      .then(({ scene, animations }) => ({ template: scene, clips: animations }))
      .catch((error) => { characterAssets.delete(name); throw error; });
    characterAssets.set(name, asset);
  }
  const { template, clips } = await asset;
  const root = cloneSkeleton(template) as THREE.Group;
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry = object.geometry.clone();
    object.material = Array.isArray(object.material) ? object.material.map((material) => material.clone()) : object.material.clone();
  });
  const mixer = new THREE.AnimationMixer(root);
  const idleClip = clips.find((clip) => /idle|stand/i.test(clip.name));
  const workClip = clips.find((clip) => /interact-right|interact-left|holding-both|\|wave$|clapping/i.test(clip.name));
  const idle = idleClip ? mixer.clipAction(idleClip).play() : null;
  const work = workClip ? mixer.clipAction(workClip) : null;
  if (work) work.setLoop(THREE.LoopRepeat, Infinity);
  return { root, mixer, idle, work, current: idle };
}
