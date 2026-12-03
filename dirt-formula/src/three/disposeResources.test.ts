import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { disposeResources } from './disposeResources';

test('Scene cleanup releases shared geometry once and leaves borrowed texture maps intact', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const borrowed = new THREE.Texture();
  const owned = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map: borrowed });
  const released = { geometry: 0, material: 0, owned: 0, borrowed: 0, instances: 0 };
  geometry.addEventListener('dispose', () => released.geometry++);
  material.addEventListener('dispose', () => released.material++);
  owned.addEventListener('dispose', () => released.owned++);
  borrowed.addEventListener('dispose', () => released.borrowed++);
  const instances = new THREE.InstancedMesh(geometry, material, 4);
  instances.addEventListener('dispose', () => released.instances++);
  root.add(new THREE.Mesh(geometry, material), instances);

  disposeResources(root, [geometry, material, owned]);

  assert.deepEqual(released, { geometry: 1, material: 1, owned: 1, borrowed: 0, instances: 1 });
});
