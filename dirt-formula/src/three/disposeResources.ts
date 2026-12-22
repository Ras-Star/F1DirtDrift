import * as THREE from 'three';

type Disposable = { dispose: () => void };

/** Dispose owned GPU resources once. Texture maps are shared; only explicit owned textures are released. */
export function disposeResources(root: THREE.Object3D, owned: Iterable<Disposable> = []): void {
  const resources = new Set<Disposable>(owned);
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) resources.add(mesh.geometry);
    if (Array.isArray(mesh.material)) mesh.material.forEach((material) => resources.add(material));
    else if (mesh.material) resources.add(mesh.material);
    if (object instanceof THREE.SkinnedMesh && object.skeleton) resources.add(object.skeleton);
    if (object instanceof THREE.InstancedMesh) resources.add(object);
    const light = object as THREE.DirectionalLight;
    if (light.shadow) resources.add(light.shadow);
  });
  resources.forEach((resource) => resource.dispose());
}
