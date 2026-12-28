import * as THREE from 'three';

export function weekendHeadwear(kind, color) {
  const kit = new THREE.Group();
  if (kind === 'bare') return kit;
  const fabric = new THREE.MeshStandardMaterial({color, roughness:kind === 'helmet' ? .33 : .87});
  function part(geometry, material, x,y,z, sx,sy,sz) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z); mesh.scale.set(sx,sy,sz); kit.add(mesh);
  }
  if (kind === 'cap') {
    part(new THREE.SphereGeometry(1,20,10,0,Math.PI*2,0,Math.PI*.55),fabric,0,1.71,0,.13,.085,.14);
    part(new THREE.SphereGeometry(1,18,6),fabric,0,1.707,.11,.126,.013,.108);
  } else {
    part(new THREE.SphereGeometry(1,24,16),fabric,0,1.625,0,.155,.165,.165);
    const glass = new THREE.MeshStandardMaterial({color:0x192f41,metalness:.55,roughness:.19});
    part(new THREE.SphereGeometry(1,20,10),glass,0,1.642,.097,.141,.052,.09);
  }
  return kit;
}
