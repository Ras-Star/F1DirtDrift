import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Object3D, PlaneGeometry, Vector3 } from 'three';
import { groundInstance, makeRenderedGround } from './terrainGrounding';

test('The grounding sampler agrees with the actual two triangles; a rotated instance sits against the mesh', () => {
  const plane = new PlaneGeometry(10, 10, 1, 1);
  plane.rotateX(-Math.PI / 2);
  const pos = plane.attributes.position;
  [0, 2, 6, 12].forEach((height, index) => pos.setY(index, height));
  const ground = makeRenderedGround(pos, 10, 1);
  assert.equal(ground(-2.5, -2.5), 2);
  assert.equal(ground(2.5, 2.5), 8);
  const rock = new BoxGeometry(3, 2, 4);
  const instance = new Object3D();
  instance.rotation.z = .6;
  instance.scale.set(2, 1, .7);
  const y = ground(2.5, 2.5);
  groundInstance(instance, rock, y, .25);
  instance.updateMatrixWorld(true);
  const points = Array.from({ length: rock.attributes.position.count }, (_, index) =>
    new Vector3().fromBufferAttribute(rock.attributes.position, index).applyMatrix4(instance.matrixWorld).y);
  assert.ok(Math.abs(Math.min(...points) - (y - .25)) < 1e-8);
});

test('Optional Kenney nature props are valid compact glTF binary assets', () => {
  for (const name of ['kenney-tree-oak', 'kenney-tree-pine', 'kenney-tree-palm', 'kenney-rock-large']) {
    const bytes = readFileSync(new URL('../../public/models/' + name + '.glb', import.meta.url));
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'glTF', name + ' has a GLB header');
    assert.equal(bytes.readUInt32LE(4), 2, name + ' uses glTF 2');
    assert.equal(bytes.readUInt32LE(8), bytes.length, name + ' declares its exact payload size');
  }
});
