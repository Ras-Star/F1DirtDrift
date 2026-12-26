import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Object3D, PlaneGeometry, Vector3 } from 'three';
import { TRACKS } from '../data/tracks';
import { compileTrack } from '../sim/trackMath';
import { weekendLayout } from '../sim/rallyRoute';
import { gradePitTerrain, fitWheelContact, groundInstance, makeRenderedGround, sampleRibbon } from './terrainGrounding';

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

test('Wheel contact follows the road triangles, pitches uphill and rolls toward the high side', () => {
  const road = [-2, 0, 0, 2, 1, 0, -2, 1, 4, 2, 2, 4];
  assert.equal(sampleRibbon(road, 0, 0, 2, false), 1);
  assert.equal(sampleRibbon(road, 0, 3, 2, false), undefined);
  const contacts = [[-1, 3], [1, 3], [-1, 1], [1, 1]].map(([x, z]) => ({ x, z, height: sampleRibbon(road, 0, x, z, false)! }));
  const pose = fitWheelContact(...contacts as [typeof contacts[number], typeof contacts[number], typeof contacts[number], typeof contacts[number]]);
  assert.ok(pose.pitch < 0, 'The nose rises as the front wheels climb');
  assert.ok(pose.roll > 0, 'The right tyres rise on the high side');
  assert.ok(Math.abs(pose.y - .5) < 1e-8);
});

test('Pit pavement stays above terrain on both detail levels across the calendar', () => {
  for (const mode of [undefined, 'world'] as const) for (const venue of TRACKS) {
    const track = compileTrack(weekendLayout(venue, mode));
    const radius = Math.max(...track.samples.map(p => Math.max(Math.abs(p.x), Math.abs(p.z)))) + 240;
    const size = Math.max(1560, Math.ceil(radius / 40) * 80);
    for (const budget of [112, 144]) {
      const segments = Math.min(budget, Math.round(size / 17.75));
      const plane = new PlaneGeometry(size, size, segments, segments);
      plane.rotateX(-Math.PI / 2);
      const pos = plane.attributes.position;
      // Stress the full ribbon with a hillside higher than any pit.
      for (let i = 0; i < pos.count; i++) pos.setY(i, 1000);
      gradePitTerrain(track, pos, size, segments);
      const ground = makeRenderedGround(pos, size, segments);
      for (const p of track.pitSamples) for (const offset of [-3.85, -1.7, 0, 2.55, 3.85]) {
        assert.ok(ground(p.x + offset * p.rx, p.z + offset * p.rz) < p.y, venue.id);
      }
      plane.dispose();
    }
  }
});
