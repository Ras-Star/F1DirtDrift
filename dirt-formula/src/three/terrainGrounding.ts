import type { CompiledTrack } from '../sim/trackMath';
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Object3D } from 'three';

export function makeRenderedGround(
  positions: BufferAttribute | InterleavedBufferAttribute, size: number, segments: number,
) {
  const stride = segments + 1;
  return (x: number, z: number) => {
    const col = Math.max(0, Math.min(segments, (x / size + .5) * segments));
    const row = Math.max(0, Math.min(segments, (z / size + .5) * segments));
    const a = Math.min(segments - 1, Math.floor(col)), b = Math.min(segments - 1, Math.floor(row));
    const u = col - a, v = row - b, corner = a + b * stride;
    const topLeft = positions.getY(corner), topRight = positions.getY(corner + 1);
    const bottomLeft = positions.getY(corner + stride), bottomRight = positions.getY(corner + stride + 1);
    return u + v <= 1 ? topLeft + (topRight - topLeft) * u + (bottomLeft - topLeft) * v
      : bottomRight + (bottomLeft - bottomRight) * (1 - u) + (topRight - bottomRight) * (1 - v);
  };
}

export function groundInstance(instance: Object3D, geometry: BufferGeometry, ground: number, embed = .24) {
  instance.updateMatrix();
  const matrix = instance.matrix.elements;
  const positions = geometry.attributes.position;
  let bottom = Infinity;
  for (let i = 0; i < positions.count; i++) {
    const y = matrix[1] * positions.getX(i) + matrix[5] * positions.getY(i) + matrix[9] * positions.getZ(i);
    bottom = Math.min(bottom, y);
  }
  instance.position.y = ground - bottom - embed;
}

/** Match the actual rendered triangles rather than approximating the slope at the car's center. */
export function sampleRibbon(vertices: readonly number[], hint: number, x: number, z: number, closed: boolean) {
  const segments = vertices.length / 12;
  for (const delta of [0, -1, 1, -2, 2]) {
    const segment = closed ? (hint + delta + segments) % segments : hint + delta;
    if (segment < 0 || segment >= segments) continue;
    const a = segment * 12;
    const test = (first: number, second: number, third: number) => {
      const bx = vertices[second] - vertices[first];
      const bz = vertices[second + 2] - vertices[first + 2];
      const cx = vertices[third] - vertices[first];
      const cz = vertices[third + 2] - vertices[first + 2];
      const px = x - vertices[first];
      const pz = z - vertices[first + 2];
      const determinant = bx * cz - bz * cx;
      if (Math.abs(determinant) < .00001) return undefined;
      const u = (px * cz - pz * cx) / determinant;
      const v = (bx * pz - bz * px) / determinant;
      if (u < -.0001 || v < -.0001 || u + v > 1.0001) return undefined;
      return vertices[first + 1] + u * (vertices[second + 1] - vertices[first + 1]) + v * (vertices[third + 1] - vertices[first + 1]);
    };
    const height = test(a, a + 3, a + 6) ?? test(a + 3, a + 9, a + 6);
    if (height !== undefined) return height;
  }
}

type ContactPoint = { x: number; z: number; height: number };

export function fitWheelContact(frontLeft: ContactPoint, frontRight: ContactPoint, rearLeft: ContactPoint, rearRight: ContactPoint) {
  const front = (frontLeft.height + frontRight.height) / 2;
  const rear = (rearLeft.height + rearRight.height) / 2;
  const wheelbase = frontLeft.z - rearLeft.z;
  const width = (frontRight.x - frontLeft.x + rearRight.x - rearLeft.x) / 2;
  const left = (frontLeft.height + rearLeft.height) / 2;
  const right = (frontRight.height + rearRight.height) / 2;
  const clampTilt = (tilt: number) => Math.max(-.38, Math.min(.38, tilt));
  return {
    y: rear + (front - rear) * (-rearLeft.z / wheelbase),
    pitch: clampTilt(-Math.atan2(front - rear, wheelbase)),
    roll: clampTilt(Math.atan2(right - left, width)),
  };
}

/** Lower all four corners of each terrain cell touched by the paved pit ribbon.
 * Sampling only the centre leaves triangles cutting across slopes between vertices. */
export function gradePitTerrain(track: CompiledTrack, positions: BufferAttribute | InterleavedBufferAttribute,
  size: number, segments: number) {
  if (!track.pitEnabled) return;
  const cell = size / segments;
  const index = (v: number) => Math.max(0, Math.min(segments - 1, Math.floor((v + size / 2) / cell)));
  for (let i = 1; i < track.pitSamples.length; i++) {
    const a = track.pitSamples[i - 1], b = track.pitSamples[i];
    const floor = Math.min(a.y, b.y) - .18;
    for (let row = index(Math.min(a.z, b.z) - 4); row <= index(Math.max(a.z, b.z) + 4) + 1; row++) {
      for (let col = index(Math.min(a.x, b.x) - 4); col <= index(Math.max(a.x, b.x) + 4) + 1; col++) {
        const vertex = row * (segments + 1) + col;
        positions.setY(vertex, Math.min(floor, positions.getY(vertex)));
      }
    }
  }
}
