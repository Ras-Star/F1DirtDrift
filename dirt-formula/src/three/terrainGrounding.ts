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
