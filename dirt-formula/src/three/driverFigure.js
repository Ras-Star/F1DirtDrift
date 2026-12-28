import * as THREE from 'three';

// Both licensed figures face +Z. Bake their source transforms before posing so
// the shoulder pivots and the floor are identical in portrait and world views.
export function fitDriver(model, slot, celebration = false) {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const height = bounds.max.y - bounds.min.y;
  const center = bounds.getCenter(new THREE.Vector3());
  const rig = new THREE.Group();
  const v = new THREE.Vector3();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    geometry.applyMatrix4(mesh.matrixWorld);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      v.x = (v.x - center.x) / height;
      v.y = (v.y - bounds.min.y) / height;
      v.z = (v.z - center.z) / height;
      const side = Math.sign(v.x);
      const armMaterial = mesh.material.name === 'Shirt' || mesh.material.name === 'Skin';
      const activeArm = armMaterial && (celebration || (slot % 3 !== 0 && side === (slot % 2 ? -1 : 1)));
      if (activeArm && v.y > .32 && v.y < .85 && Math.abs(v.x) > .083) {
        const weight = THREE.MathUtils.smoothstep(Math.abs(v.x), .083, .112) * (1 - THREE.MathUtils.smoothstep(v.y, .73, .85));
        const angle = side * weight * (celebration ? 2.48 : slot % 3 === 1 ? .36 : .55);
        const dx = v.x - side * .083, dy = v.y - .755;
        v.x = side * .083 + dx * Math.cos(angle) - dy * Math.sin(angle);
        v.y = .755 + dx * Math.sin(angle) + dy * Math.cos(angle);
      }
      pos.setXYZ(i,v.x * 1.76,v.y * 1.76,v.z * 1.76);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    const mat = mesh.material;
    if (mat.name === 'Skin') mat.color.set(['#aa694c','#d89b78','#784632','#e0ab90'][Math.floor(slot / 2) % 4]);
    if (mat.name === 'Hair' || mat.name === 'HairBase') mat.color.set(['#251c1b','#563628','#281e17','#6f4832'][Math.floor(slot / 3) % 4]);
    if (mat.name === 'Shirt') mat.color.setHSL((slot * .193) % 1,.68,.37);
    rig.add(new THREE.Mesh(geometry, mat));
  });
  return rig;
}
