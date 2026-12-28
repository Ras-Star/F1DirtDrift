import { driverIdentity } from '../data/driverIdentity';
import * as THREE from 'three';
import { getLiveryById } from '../data/cars';
import type { ClassificationRow } from '../types/game';

const COLORS = [0xf5b740, 0xd4e6ff, 0xd3875d];
const LEVELS = [1.65, 1.08, 0.68];
const LANES = [0, -3.0, 3.0];

export function buildPodiumScene(rows: ClassificationRow[], liveries: Map<string, string>) {
  const group = new THREE.Group();
  const trophy = new THREE.Group();
  group.add(trophy);
  const drivers: THREE.Group[] = [];
  const raisedArms: THREE.Group[] = [];
  const dark = new THREE.MeshStandardMaterial({ color: 0x131c2a, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x192b43, roughness: 0.23, metalness: 0.55 });
  const gold = new THREE.MeshStandardMaterial({ color: COLORS[0], roughness: 0.25, metalness: 0.65 });

  function place(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  place(group, new THREE.BoxGeometry(28, 0.24, 21), dark, 0, -0.13, 0).receiveShadow = true;
  place(group, new THREE.BoxGeometry(15, 7, 0.35), glass, 0, 3.4, -3.4);
  const tile = new THREE.BoxGeometry(0.63, 0.62, 0.03);
  const brightTile = new THREE.MeshBasicMaterial({ color: 0x29425d });
  const checkers = new THREE.InstancedMesh(tile, brightTile, 50);
  const tileMatrix = new THREE.Matrix4();
  let tileIndex = 0;
  for (let column = 0; column < 20; column++) {
    for (let row = column % 2; row < 5; row += 2) {
      tileMatrix.makeTranslation((column - 9.5) * 0.66, 0.9 + row * 0.65, -3.2);
      checkers.setMatrixAt(tileIndex++, tileMatrix);
    }
  }
  group.add(checkers);
  const poleGlow = new THREE.MeshBasicMaterial({ color: 0x80cee9 });
  for (const side of [-1, 1]) {
    place(group, new THREE.BoxGeometry(0.10, 6.2, 0.1), poleGlow, 6.7 * side, 3, -3.05);
  }

  for (const row of rows) {
    const index = row.position - 1;
    const x = LANES[index];
    const y = LEVELS[index];
    const medal = new THREE.MeshStandardMaterial({ color: COLORS[index], roughness: 0.34, metalness: 0.35 });
    place(group, new THREE.BoxGeometry(2.75, y, 2.9), dark, x, y / 2, 0);
    place(group, new THREE.BoxGeometry(2.83, 0.12, 2.97), medal, x, y - 0.02, 0);
    place(group, new THREE.BoxGeometry(2.2, 0.075, 0.05), medal, x, y * 0.42, 1.46);
    const livery = getLiveryById(liveries.get(row.racerId) ?? 'savanna_gold');
    const suit = new THREE.MeshStandardMaterial({ color: livery.primary, roughness: 0.7 });
    const cuffs = new THREE.MeshStandardMaterial({ color: livery.secondary, roughness: 0.75 });
    const helmet = new THREE.MeshStandardMaterial({ color: row.isPlayer ? livery.accent : driverIdentity(row.name).helmet, roughness: 0.28 });
    const driver = new THREE.Group();
    driver.position.set(x + (row.position === 1 ? -0.38 : 0), y + 0.04, 0.1);
    driver.userData.signature = driverIdentity(row.name).portrait;
    driver.userData.cadence = driverIdentity(row.name).signature;
    driver.userData.standingY = driver.position.y;
    group.add(driver);
    drivers.push(driver);
    place(driver, new THREE.CapsuleGeometry(0.25, 0.43, 4, 9), suit, 0, 1.03, 0);
    place(driver, new THREE.SphereGeometry(0.215, 14, 10), helmet, 0, 1.66, 0);
    place(driver, new THREE.SphereGeometry(0.157, 12, 8), glass, 0, 1.68, 0.095).scale.set(1, 0.47, 0.78);
    for (const side of [-1, 1]) {
      place(driver, new THREE.CapsuleGeometry(0.09, 0.54, 4, 8), suit, side * 0.115, 0.41, 0);
      place(driver, new THREE.BoxGeometry(0.18, 0.13, 0.32), cuffs, side * 0.12, 0.07, 0.07);
      const arm = new THREE.Group();
      arm.position.set(side * 0.29, 1.24, 0);
      arm.rotation.z = side * (row.position === 1 || side === 1 ? 2.5 : 0.26);
      place(arm, new THREE.CapsuleGeometry(0.075, 0.39, 4, 8), suit, 0, -0.26, 0);
      place(arm, new THREE.SphereGeometry(0.083, 8, 6), cuffs, 0, -0.52, 0.035);
      driver.add(arm);
      arm.userData.restAngle = arm.rotation.z;
      raisedArms.push(arm);
    }
    if (row.position === 1) {
      // The engineer shares the winning step, behind the trophy, not a fourth place.
      const engineer = new THREE.Group();
      engineer.name = 'Winning race engineer';
      engineer.position.set(x + .64, y + .05, -.45);
      group.add(engineer);
      const skin = new THREE.MeshStandardMaterial({color: 0xb77754});
      place(engineer, new THREE.CapsuleGeometry(.225, .36, 4, 9), suit, 0, 1.04, 0);
      place(engineer, new THREE.SphereGeometry(.18, 14, 12), skin, 0, 1.59, 0);
      place(engineer, new THREE.CylinderGeometry(.185,.19,.105,16), cuffs, 0, 1.72, 0);
      place(engineer, new THREE.BoxGeometry(.29,.028,.19), cuffs, 0, 1.68, .15);
      for (const side of [-1,1]) {
        place(engineer, new THREE.CapsuleGeometry(.09,.62,4,8), dark, side*.115,.42,0);
        place(engineer, new THREE.BoxGeometry(.18,.12,.31), dark, side*.115,.065,.055);
        place(engineer, new THREE.SphereGeometry(.018,6,6), dark, side*.065,1.6,.165);
        place(engineer, new THREE.BoxGeometry(.07,.17,.145), dark, side*.18,1.57,0);
        const arm = new THREE.Group();
        engineer.add(arm);
        arm.position.set(side*.26,1.25,0);
        arm.rotation.z = arm.userData.restAngle = side > 0 ? 2.65 : -.25;
        place(arm,new THREE.CapsuleGeometry(.074,.38,4,8),suit,0,-.25,0);
        place(arm,new THREE.SphereGeometry(.08,8,6),skin,0,-.51,0);
        raisedArms.push(arm);
      }
      place(trophy, new THREE.CylinderGeometry(0.24, 0.3, 0.12, 16), gold, x + 0.65, y + 0.12, 0.45);
      place(trophy, new THREE.CylinderGeometry(0.08, 0.1, 0.62, 12), gold, x + 0.65, y + 0.46, 0.45);
      place(trophy, new THREE.CylinderGeometry(0.34, 0.12, 0.42, 20), gold, x + 0.65, y + 0.91, 0.45);
      place(trophy, new THREE.CircleGeometry(0.30, 20), dark, x + 0.65, y + 1.125, 0.45).rotation.x = -Math.PI / 2;
      for (const side of [-1, 1]) {
        place(trophy, new THREE.TorusGeometry(0.135, 0.035, 6, 14), gold, x + 0.65 + side * 0.32, y + 0.96, 0.45);
      }
    }
  }
  const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(.07, .13),
    new THREE.MeshBasicMaterial({side: THREE.DoubleSide}), 110);
  confetti.frustumCulled = false;
  for (let i = 0; i < confetti.count; i++) confetti.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length]));
  group.add(confetti);
  return { group, raisedArms, drivers, confetti, trophy };
}
