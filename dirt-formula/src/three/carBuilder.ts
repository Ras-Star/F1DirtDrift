import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DriverAppearance } from '../data/careerRewards';
import { createRallyVisual } from './rallyVisual';
import { disposeResources } from './disposeResources';
import { COMPOUND_SPECS, getCarById, getLiveryById } from '../data/cars';
import {
  DrivingMode,
  EquippedSetup,
  PaceMode,
  PartDamage,
  SteeringWheelType,
  TyreCompound,
} from '../types/game';
import {
  createNumberPlateTexture,
  createTelemetryDisplaySurface,
  ProceduralTextureSet,
  TelemetryDisplaySurface,
  updateTelemetryDisplaySurface,
} from './proceduralTextures';

const _vShoulder = new THREE.Vector3();
const _vElbow = new THREE.Vector3();
const _vHand = new THREE.Vector3();
const _vDelta = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vGripLocal = new THREE.Vector3();
const _vHandbrakeGrip = new THREE.Vector3();
const _qWheelTilt = new THREE.Quaternion();
const _qWheelSpin = new THREE.Quaternion();
const _eWheelTilt = new THREE.Euler();
const _eWheelSpin = new THREE.Euler();

interface DriverArmRig {
  side: -1 | 1;
  shoulderPos: THREE.Vector3;
  upperArm: THREE.Mesh;
  forearm: THREE.Mesh;
  gloveGroup: THREE.Group;
  fingerGroup: THREE.Group;
}

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWingGroup: THREE.Group;
  driverHeadGroup: THREE.Group;
  wheelPivots: [THREE.Group, THREE.Group]; // FL, FR steering pivots
  wheelMounts: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  baseWheelHeight: number;
  wheelMeshes: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]; // FL, FR, RL, RR spin groups
  wishboneArms: THREE.Mesh[];
  compoundRings: THREE.Mesh[];
  steeringWheel: THREE.Group;
  wheelType: SteeringWheelType;
  wheelLocal: THREE.Vector3;
  wheelTiltX: number;
  hasHandbrake: boolean;
  handbrakeLocal: THREE.Vector3;
  handbrakeLeverPivot: THREE.Group | null;
  leftPaddlePivot: THREE.Group;
  rightPaddlePivot: THREE.Group;
  leftArm: DriverArmRig;
  rightArm: DriverArmRig;
  shiftLeds: THREE.Mesh[];
  mfdScreenMat: THREE.MeshStandardMaterial;
  telemetrySurface: TelemetryDisplaySurface | null;
  modeLedMat: THREE.MeshStandardMaterial;
  ersLedMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightMats: THREE.MeshStandardMaterial[];
  headlightBeams: THREE.Mesh[];
  indicatorMats: {
    left: THREE.MeshStandardMaterial[];
    right: THREE.MeshStandardMaterial[];
  };
  bodyMaterials: THREE.MeshPhysicalMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
  grimeOverlayMat: THREE.MeshStandardMaterial;
  shadowPlane: THREE.Mesh;
  basePrimaryColor: THREE.Color;
  baseRideHeight: number;
  rallyVisual?: ReturnType<typeof createRallyVisual>;
  disposableTextures: THREE.Texture[];
  lastGear: number;
  shiftDir: -1 | 0 | 1;
  shiftTimer: number;
  handbrakeBlend: number;
}

function positionLimbSegment(
  mesh: THREE.Mesh,
  start: THREE.Vector3,
  end: THREE.Vector3
): void {
  _vDelta.subVectors(end, start);
  const len = Math.max(0.04, _vDelta.length());
  _vMid.addVectors(start, end).multiplyScalar(0.5);
  mesh.position.copy(_vMid);
  mesh.scale.set(1, len, 1);
  _vDelta.normalize();
  mesh.quaternion.setFromUnitVectors(_vUp, _vDelta);
}

export function buildDirtFormulaCar(
  carId: string,
  liveryId: string,
  textures: ProceduralTextureSet,
  isGhost = false,
  equipped?: EquippedSetup,
  enableLiveTelemetry = false,
  raceNumber?: string,
  appearance?: DriverAppearance
): CarMeshRig {
  const spec = getCarById(carId);
  const livery = getLiveryById(liveryId);
  const cockpitCfg = spec.cockpit;
  const wheelType: SteeringWheelType =
    equipped?.steeringWheelType ?? cockpitCfg.defaultWheelType;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposableTextures: THREE.Texture[] = [];
  const basePrimary = new THREE.Color(livery.primary);
  const secondaryCol = new THREE.Color(livery.secondary);
  const accentCol = new THREE.Color(livery.accent);

  const paintMat = isGhost
    ? new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        roughness: 0.25,
        metalness: 0.2,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: basePrimary,
        roughness: 0.24,
        metalness: 0.45,
        clearcoat: 0.92,
        clearcoatRoughness: 0.12,
      });

  const carbonMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: secondaryCol,
        roughness: 0.56,
        metalness: 0.28,
      });

  const matteCockpitMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: 0x11151d,
        roughness: 0.86,
        metalness: 0.12,
      });

  const alcantaraMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: 0x1c212b,
        roughness: 0.94,
        metalness: 0.04,
      });

  const accentMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: accentCol,
        roughness: 0.3,
        metalness: 0.55,
      });

  const grimeOverlayMat = new THREE.MeshStandardMaterial({
    color: 0x8b4a2b,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  const suspensionMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.85,
  });

  const metalTrimMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.26,
        metalness: 0.88,
      });

  const goldBypassMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.24,
    metalness: 0.88,
  });

  // Silhouette proportions & mod clearances
  const isApex = spec.silhouette === 'apex_aero';
  const isTerra = spec.silhouette === 'terra_raid';
  const hasLongSusp = equipped?.suspensionUpgradeId === 'susp_active_2';
  const hasDakarSusp = equipped?.suspensionUpgradeId === 'susp_dakar_1';
  const hasVenturiFloor = equipped?.aeroUpgradeId === 'aero_ground_2';
  const hasDualWing = equipped?.aeroUpgradeId === 'aero_split_1';
  const hasKnobbyTyres = equipped?.tyresUpgradeId === 'tyre_rally_pro_2';
  const hasPowerMod = Boolean(equipped?.powertrainUpgradeId);

  const rideHeight =
    (isTerra ? 0.38 : isApex ? 0.24 : 0.3) +
    (hasLongSusp ? 0.045 : hasDakarSusp ? 0.025 : 0) -
    (hasVenturiFloor ? 0.02 : 0);
  const trackWidth = isTerra ? 1.9 : isApex ? 1.78 : 1.74;
  const wheelRadius = isTerra ? 0.4 : hasKnobbyTyres ? 0.37 : 0.35;
  const wheelWidth = isTerra || hasKnobbyTyres ? 0.37 : 0.31;

  bodyGroup.position.y = rideHeight;

  // 1. Primary Chassis Monocoque with true open Cockpit Tub Hole
  // Note: ExtrudeGeometry rotated -PI/2 around X maps shape (x, y) -> car (x, z = -y).
  // So shapeY = -carZ ensures pointed nose maps to +Z and engine tail to -Z!
  const noseLen = isApex ? 2.2 : isTerra ? 1.94 : 2.08;
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.34, 1.5);
  hullShape.lineTo(-0.43, 0.3);
  hullShape.lineTo(-0.24, -(noseLen - 0.52));
  hullShape.lineTo(-0.11, -noseLen);
  hullShape.lineTo(0.11, -noseLen);
  hullShape.lineTo(0.24, -(noseLen - 0.52));
  hullShape.lineTo(0.43, 0.3);
  hullShape.lineTo(0.34, 1.5);
  hullShape.closePath();

  // Cockpit cutout (carZ -0.24 .. +0.44 => shapeY -0.44 .. +0.24, CW winding opposite outer CCW)
  const cockpitHole = new THREE.Path();
  cockpitHole.moveTo(-0.22, 0.22);
  cockpitHole.lineTo(0.22, 0.22);
  cockpitHole.lineTo(0.20, -0.42);
  cockpitHole.lineTo(-0.20, -0.42);
  cockpitHole.closePath();
  hullShape.holes.push(cockpitHole);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 2,
  });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.computeVertexNormals();
  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.position.y = 0.02;
  hullMesh.castShadow = !isGhost;
  hullMesh.receiveShadow = !isGhost;
  bodyGroup.add(hullMesh);

  // Grime nose/side shell
  const grimeMesh = new THREE.Mesh(hullGeo, grimeOverlayMat);
  grimeMesh.position.y = 0.022;
  grimeMesh.scale.set(1.014, 1.014, 1.014);
  if (!isGhost) bodyGroup.add(grimeMesh);

  // Cockpit inner floor, quilted bolsters, headrest pad & dash shroud
  const tubFloor = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.78), matteCockpitMat);
  tubFloor.position.set(0, 0.035, 0.09);
  bodyGroup.add(tubFloor);

  const dashCowling = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.24), matteCockpitMat);
  dashCowling.position.set(0, 0.445, 0.50);
  dashCowling.rotation.x = 0.14;
  bodyGroup.add(dashCowling);

  for (const side of [-1, 1]) {
    const padRail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.58), alcantaraMat);
    padRail.position.set(side * 0.215, 0.415, 0.10);
    bodyGroup.add(padRail);
  }

  const headrestPad = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.075), alcantaraMat);
  headrestPad.position.set(0, 0.50, -0.20);
  headrestPad.rotation.x = 0.1;
  bodyGroup.add(headrestPad);

  // 2. Number plate decal on nose (+Z)
  if (!isGhost) {
    const plateTex = createNumberPlateTexture(raceNumber ?? livery.number, livery.primary, livery.accent);
    disposableTextures.push(plateTex);
    const plateMat = new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.35,
      metalness: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.52), plateMat);
    plateMesh.rotation.x = -Math.PI / 2 + 0.04;
    plateMesh.position.set(0, 0.425, 1.24);
    bodyGroup.add(plateMesh);
  }

  // 3. Sculpted Sidepods (Left & Right) + Optional Venturi Floor Skirts
  const podWidth = isApex ? 0.4 : 0.32;
  const podGeo = new THREE.BoxGeometry(podWidth, 0.34, 1.45);
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(podGeo, paintMat);
    pod.position.set(side * (0.38 + podWidth * 0.4), 0.22, -0.18);
    pod.castShadow = !isGhost;
    bodyGroup.add(pod);

    const intake = new THREE.Mesh(new THREE.BoxGeometry(podWidth * 0.78, 0.22, 0.08), carbonMat);
    intake.position.set(side * (0.38 + podWidth * 0.4), 0.24, 0.55);
    bodyGroup.add(intake);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 1.46), accentMat);
    stripe.position.set(side * (0.38 + podWidth * 0.82), 0.28, -0.18);
    bodyGroup.add(stripe);

    if (hasVenturiFloor) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(podWidth + 0.16, 0.045, 1.75), carbonMat);
      skirt.position.set(side * (0.44 + podWidth * 0.4), 0.03, -0.15);
      bodyGroup.add(skirt);
    }

    if (isTerra) {
      const mudFlap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.55), carbonMat);
      mudFlap.position.set(side * (trackWidth * 0.5), 0.42, -1.24);
      bodyGroup.add(mudFlap);
    }
  }

  // 4. Engine Cover / Roll Hoop Airbox + Mode Telemetry LED + Silhouette Details
  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 1.15), carbonMat);
  airbox.position.set(0, 0.52, -0.82);
  airbox.castShadow = !isGhost;
  bodyGroup.add(airbox);

  const modeLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const modeLedBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.2), modeLedMat);
  modeLedBar.position.set(0, 0.748, -0.6);
  if (!isGhost) bodyGroup.add(modeLedBar);

  const ersLedMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  const ersLedBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.042, 0.14), ersLedMat);
  ersLedBar.position.set(0, 0.746, -0.84);
  if (!isGhost) bodyGroup.add(ersLedBar);

  // Twin front LED headlights + forward light cones (visible on night/dusk/rain)
  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const headlightBeams: THREE.Mesh[] = [];
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.ConeGeometry(1.4, 9.5, 12, 1, true);
  beamGeo.rotateX(-Math.PI / 2);

  // Corner amber indicators (+X = left, -X = right)
  const indicatorLeftMats: THREE.MeshStandardMaterial[] = [];
  const indicatorRightMats: THREE.MeshStandardMaterial[] = [];

  for (const side of [-1, 1]) {
    const hlMat = new THREE.MeshStandardMaterial({
      color: 0xfefce8,
      emissive: 0xfef08a,
      emissiveIntensity: 0.4,
      roughness: 0.18,
    });
    const hlPod = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.06), hlMat);
    hlPod.position.set(side * 0.24, 0.25, noseLen - 0.56);
    if (!isGhost) {
      bodyGroup.add(hlPod);
      headlightMats.push(hlMat);
    }

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * 0.24, 0.16, noseLen + 4.1);
    beam.rotation.x = 0.04;
    beam.visible = false;
    if (!isGhost) {
      bodyGroup.add(beam);
      headlightBeams.push(beam);
    }

    // Front & rear amber blinker pods
    const indFrontMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      emissive: 0xf59e0b,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    const indFront = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.042, 0.09), indFrontMat);
    indFront.position.set(side * 0.34, 0.28, noseLen - 0.72);

    const indRearMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      emissive: 0xf59e0b,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    const indRear = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.065), indRearMat);
    indRear.position.set(side * 0.44, 0.44, -1.66);

    if (!isGhost) {
      bodyGroup.add(indFront, indRear);
      if (side > 0) {
        indicatorLeftMats.push(indFrontMat, indRearMat);
      } else {
        indicatorRightMats.push(indFrontMat, indRearMat);
      }
    }
  }

  if (isApex) {
    const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.28, 0.86), accentMat);
    sharkFin.position.set(0, 0.74, -1.04);
    bodyGroup.add(sharkFin);
  }

  if (isTerra) {
    const roofScoop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.56), accentMat);
    roofScoop.position.set(0, 0.81, -0.62);
    bodyGroup.add(roofScoop);
    const lightPod = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.07, 0.06),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    lightPod.position.set(0, 0.83, -0.33);
    bodyGroup.add(lightPod);
  }

  // Works kits share the mechanical platform, not the bodywork.
  if (spec.giftGoal) {
    const scout = spec.rallyModel === 'rift-scout';
    const marker = isGhost ? accentMat : new THREE.MeshStandardMaterial({
      color: scout ? 0xffeca3 : 0xafebff, emissive: scout ? 0xa4600c : 0x146681, emissiveIntensity: 0.65,
    });
    const lampGeo = new THREE.CylinderGeometry(scout ? 0.115 : 0.085, scout ? 0.115 : 0.085, 0.17, 12);
    const lampCount = scout ? 4 : 6;
    for (let index = 0; index < lampCount; index++) {
      const lamp = new THREE.Mesh(lampGeo, marker);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set((index - (lampCount - 1) / 2) * (scout ? 0.25 : 0.185), scout ? 0.37 : 1.02, scout ? 1.73 : -0.47);
      bodyGroup.add(lamp);
    }
    const archGeo = new THREE.TorusGeometry(wheelRadius + 0.096, scout ? 0.052 : 0.084, 6, 20, Math.PI);
    const mountGeo = new THREE.BoxGeometry(0.46, 0.075, 0.23);
    for (const side of [-1, 1]) {
      for (const axle of [-1.30, 1.38]) {
        const arch = new THREE.Mesh(archGeo, scout ? accentMat : paintMat);
        arch.rotation.y = Math.PI / 2;
        arch.position.set(side * (trackWidth / 2 + 0.13), wheelRadius - rideHeight, axle);
        const mount = new THREE.Mesh(mountGeo, carbonMat);
        mount.position.set(side * 0.83, wheelRadius * 2 + 0.05 - rideHeight, axle);
        bodyGroup.add(arch, mount);
      }
    }
    if (!scout) {
      const spare = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.095, 7, 16), accentMat);
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0, 0.76, -1.38);
      bodyGroup.add(spare);
    }
  }

  // 5. Cockpit Safety Frame: Formula Halo OR Rally Roll Cage
  if (cockpitCfg.hasHalo) {
    const haloCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.24, 0.50, -0.18),
      new THREE.Vector3(-0.23, 0.76, 0.18),
      new THREE.Vector3(0, 0.815, 0.46),
      new THREE.Vector3(0.23, 0.76, 0.18),
      new THREE.Vector3(0.24, 0.50, -0.18),
    ]);
    const haloMesh = new THREE.Mesh(
      new THREE.TubeGeometry(haloCurve, 20, 0.019, 8, false),
      carbonMat
    );
    bodyGroup.add(haloMesh);

    // Slender forward-angled pylon so center sightline stays readable
    const haloCenterPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.014, 0.36, 8),
      carbonMat
    );
    haloCenterPost.position.set(0, 0.64, 0.515);
    haloCenterPost.rotation.x = 0.32;
    bodyGroup.add(haloCenterPost);
  } else {
    // Rallycross tubular roll cage with unobstructed windshield opening
    for (const side of [-1, 1]) {
      const cageSideCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.25, 0.44, 0.54),
        new THREE.Vector3(side * 0.24, 0.79, 0.28),
        new THREE.Vector3(side * 0.25, 0.52, -0.22),
      ]);
      const cageBar = new THREE.Mesh(
        new THREE.TubeGeometry(cageSideCurve, 14, 0.021, 8, false),
        carbonMat
      );
      bodyGroup.add(cageBar);
    }
    const roofCrossbar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.48, 8),
      carbonMat
    );
    roofCrossbar.rotation.z = Math.PI / 2;
    roofCrossbar.position.set(0, 0.79, 0.28);
    bodyGroup.add(roofCrossbar);

    const sunStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.045, 0.03),
      accentMat
    );
    sunStrip.position.set(0, 0.79, 0.30);
    bodyGroup.add(sunStrip);
  }

  // 5b. Twin Aerodynamic Side Mirrors (framed inside both phone & tablet cockpit views)
  const mirrorGlassMat = isGhost
    ? paintMat
    : new THREE.MeshPhysicalMaterial({
        color: 0x334155,
        roughness: 0.05,
        metalness: 0.96,
        clearcoat: 1.0,
      });
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.03), carbonMat);
    stalk.position.set(side * (cockpitCfg.mirrorX - 0.08), cockpitCfg.mirrorY - 0.035, cockpitCfg.mirrorZ);
    stalk.rotation.z = side * 0.24;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.068, 0.072), paintMat);
    housing.position.set(side * cockpitCfg.mirrorX, cockpitCfg.mirrorY, cockpitCfg.mirrorZ);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.052), mirrorGlassMat);
    glass.position.set(side * cockpitCfg.mirrorX, cockpitCfg.mirrorY, cockpitCfg.mirrorZ - 0.038);
    glass.rotation.y = Math.PI;
    bodyGroup.add(stalk, housing, glass);
  }

  // 5c. Seated Driver Torso, Harness & Separate Head Group (hidden in first-person cams)
  const driverSuitMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: appearance?.suit ?? 0x1e293b,
        roughness: 0.78,
        metalness: 0.1,
      });
  const driverGloveMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: accentCol,
        roughness: 0.48,
        metalness: 0.22,
      });

  const driverTorso = new THREE.Group();
  const chestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.24, 0.17), driverSuitMat);
  chestMesh.position.set(0, cockpitCfg.shoulderLocal[1] - 0.08, cockpitCfg.shoulderLocal[2] - 0.02);
  chestMesh.rotation.x = 0.22;
  driverTorso.add(chestMesh);

  for (const side of [-1, 1]) {
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.22, 0.02), accentMat);
    belt.position.set(side * 0.075, cockpitCfg.shoulderLocal[1] - 0.06, cockpitCfg.shoulderLocal[2] + 0.065);
    belt.rotation.x = 0.22;
    driverTorso.add(belt);
  }
  const hansCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.105, 0.024, 8, 16, Math.PI * 1.35),
    carbonMat
  );
  hansCollar.rotation.x = Math.PI / 2 + 0.2;
  hansCollar.rotation.z = -Math.PI * 0.175;
  hansCollar.position.set(0, cockpitCfg.shoulderLocal[1] + 0.055, cockpitCfg.shoulderLocal[2] - 0.01);
  driverTorso.add(hansCollar);
  bodyGroup.add(driverTorso);

  const driverHeadGroup = new THREE.Group();
  const helmetMat = !isGhost && appearance?.helmet ? new THREE.MeshStandardMaterial({ color: appearance.helmet, roughness: .38 }) : accentMat;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 12), helmetMat);
  helmet.position.set(0, cockpitCfg.shoulderLocal[1] + 0.175, cockpitCfg.shoulderLocal[2] + 0.005);
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.20, 0.065, 0.135),
    new THREE.MeshPhysicalMaterial({
      color: 0x090d16,
      roughness: 0.08,
      metalness: 0.9,
      clearcoat: 1.0,
    })
  );
  visor.position.set(0, cockpitCfg.shoulderLocal[1] + 0.185, cockpitCfg.shoulderLocal[2] + 0.085);
  if (!isGhost) {
    // A narrow eye opening behind the smoked visor, visible in trackside shots.
    const opening = new THREE.Mesh(new THREE.BoxGeometry(.15, .036, .007),
      new THREE.MeshStandardMaterial({color: 0xab785a, roughness: .82}));
    opening.position.copy(visor.position);
    opening.position.z += .067;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.008, 6, 4), helmetMat.clone());
    (eye.material as THREE.MeshStandardMaterial).color.setHex(0x211d1a);
    eye.position.set(.036, .001, .005);
    const secondEye = eye.clone();
    secondEye.position.x *= -1;
    opening.add(eye, secondEye);
    driverHeadGroup.add(opening);
  }
  driverHeadGroup.add(helmet, visor);
  bodyGroup.add(driverHeadGroup);

  // 6. Telemetry Surface + Steering Wheel Variant ('formula' | 'rally') + Separate Rally Dash + Handbrake
  const telemetrySurface =
    !isGhost && enableLiveTelemetry ? createTelemetryDisplaySurface(textures.asphaltMap.anisotropy || 4) : null;
  if (telemetrySurface) {
    disposableTextures.push(telemetrySurface.texture);
  }

  const mfdScreenMat = telemetrySurface
    ? new THREE.MeshStandardMaterial({
        map: telemetrySurface.texture,
        emissiveMap: telemetrySurface.texture,
        emissive: 0xffffff,
        emissiveIntensity: 0.92,
        roughness: 0.2,
        metalness: 0.05,
      })
    : new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.65,
        roughness: 0.22,
      });

  const wheelLocal = new THREE.Vector3(...cockpitCfg.wheelLocal);
  const steeringColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.024, 0.20, 10),
    carbonMat
  );
  steeringColumn.rotation.x = Math.PI / 2 + cockpitCfg.wheelTiltX;
  steeringColumn.position.set(wheelLocal.x, wheelLocal.y - 0.028, wheelLocal.z + 0.125);
  bodyGroup.add(steeringColumn);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.copy(wheelLocal);
  steeringWheel.rotation.x = cockpitCfg.wheelTiltX;

  const shiftLeds: THREE.Mesh[] = [];
  const leftPaddlePivot = new THREE.Group();
  const rightPaddlePivot = new THREE.Group();

  if (wheelType === 'formula') {
    // Formula Butterfly Yoke Wheel + Integrated MFD & Shift LEDs
    const hubBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.135, 0.026), carbonMat);
    steeringWheel.add(hubBody);

    const upperBrow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.03), carbonMat);
    upperBrow.position.set(0, 0.068, 0);
    steeringWheel.add(upperBrow);

    for (const side of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.145, 0.038), alcantaraMat);
      grip.position.set(side * 0.118, -0.004, -0.004);
      grip.rotation.z = side * -0.08;
      const gripAccent = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.05, 0.041), accentMat);
      gripAccent.position.set(side * 0.118, 0.022, -0.004);
      steeringWheel.add(grip, gripAccent);

      const thumbDial = new THREE.Mesh(
        new THREE.CylinderGeometry(0.010, 0.010, 0.012, 10),
        side < 0 ? modeLedMat : goldBypassMat
      );
      thumbDial.rotation.x = Math.PI / 2;
      thumbDial.position.set(side * 0.092, -0.028, -0.015);
      steeringWheel.add(thumbDial);
    }

    // Integrated MFD display facing driver (-Z)
    const mfdBezel = new THREE.Mesh(new THREE.BoxGeometry(0.142, 0.076, 0.01), matteCockpitMat);
    mfdBezel.position.set(0, -0.006, -0.015);
    steeringWheel.add(mfdBezel);

    const mfdPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.065), mfdScreenMat);
    mfdPlane.position.set(0, -0.006, -0.0215);
    mfdPlane.rotation.y = Math.PI;
    steeringWheel.add(mfdPlane);

    for (let i = 0; i < 6; i++) {
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.01, 0.008), ledMat);
      // +X is screen-left in car-local coords, so LEDs fill left -> right
      led.position.set(0.055 - i * 0.022, 0.044, -0.017);
      steeringWheel.add(led);
      shiftLeds.push(led);
    }
  } else {
    // Deep-dish 3-spoke Circular Rally Wheel + 12-o'clock Centering Stripe
    const rimMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.118, 0.0155, 10, 28),
      alcantaraMat
    );
    steeringWheel.add(rimMesh);

    const topStripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.119, 0.0168, 8, 8, 0.24),
      goldBypassMat
    );
    topStripe.rotation.z = Math.PI / 2 - 0.12;
    steeringWheel.add(topStripe);

    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.03, 14), matteCockpitMat);
    boss.rotation.x = Math.PI / 2;
    boss.position.z = -0.005;
    steeringWheel.add(boss);

    const hornCap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), accentMat);
    hornCap.rotation.x = Math.PI / 2;
    hornCap.position.z = -0.021;
    steeringWheel.add(hornCap);

    // 3 Spoke bars (left, right, bottom) — slim matte arms so dash pod stays crisp
    const spokeLR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 0.01), carbonMat);
    spokeLR.position.z = 0.005;
    const spokeBot = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.11, 0.01), carbonMat);
    spokeBot.position.set(0, -0.055, 0.005);
    steeringWheel.add(spokeLR, spokeBot);

    // Separate Fixed Telemetry Dash Pod mounted behind the Rally Wheel
    const dashPod = new THREE.Group();
    dashPod.position.set(...cockpitCfg.dashPodLocal);
    dashPod.rotation.x = -0.22;

    const podHousing = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.104, 0.035), matteCockpitMat);
    const podHood = new THREE.Mesh(new THREE.BoxGeometry(0.196, 0.016, 0.065), carbonMat);
    podHood.position.set(0, 0.054, -0.016);
    const podScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.168, 0.084), mfdScreenMat);
    podScreen.position.set(0, -0.002, -0.019);
    podScreen.rotation.y = Math.PI;
    dashPod.add(podHousing, podHood, podScreen);

    for (let i = 0; i < 6; i++) {
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.01, 0.008), ledMat);
      led.position.set(0.065 - i * 0.026, 0.044, -0.021);
      dashPod.add(led);
      shiftLeds.push(led);
    }
    bodyGroup.add(dashPod);
  }

  // Shift paddles mounted behind steering wheel rim (+X = driver left, -X = driver right)
  leftPaddlePivot.position.set(0.055, 0.005, 0.022);
  const leftPaddleBlade = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.062, 0.008), metalTrimMat);
  leftPaddleBlade.position.set(0.024, 0, 0);
  leftPaddlePivot.add(leftPaddleBlade);

  rightPaddlePivot.position.set(-0.055, 0.005, 0.022);
  const rightPaddleBlade = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.062, 0.008), metalTrimMat);
  rightPaddleBlade.position.set(-0.024, 0, 0);
  rightPaddlePivot.add(rightPaddleBlade);

  steeringWheel.add(leftPaddlePivot, rightPaddlePivot);
  bodyGroup.add(steeringWheel);

  // Rally Hydraulic Handbrake Lever (driver's right side -X when rally wheel or Terra Raid chassis is fitted)
  const hasHandbrake = wheelType === 'rally' || isTerra;
  const handbrakeLocal = new THREE.Vector3(
    -Math.abs(cockpitCfg.handbrakeLocal[0]),
    cockpitCfg.handbrakeLocal[1],
    cockpitCfg.handbrakeLocal[2]
  );
  let handbrakeLeverPivot: THREE.Group | null = null;
  if (hasHandbrake) {
    const hbBase = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.05, 0.11), matteCockpitMat);
    hbBase.position.copy(handbrakeLocal);
    bodyGroup.add(hbBase);

    handbrakeLeverPivot = new THREE.Group();
    handbrakeLeverPivot.position.set(handbrakeLocal.x, handbrakeLocal.y + 0.015, handbrakeLocal.z);
    const hbShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.16, 8), metalTrimMat);
    hbShaft.position.set(0, 0.08, 0);
    const hbGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.075, 10), accentMat);
    hbGrip.position.set(0, 0.155, 0);
    handbrakeLeverPivot.add(hbShaft, hbGrip);
    handbrakeLeverPivot.rotation.x = 0.18;
    bodyGroup.add(handbrakeLeverPivot);
  }

  // 6b. Articulated Driver Upper Arms, Forearms & Gloved Hands
  const upperArmGeo = new THREE.CylinderGeometry(0.036, 0.031, 1, 8);
  const forearmGeo = new THREE.CylinderGeometry(0.029, 0.023, 1, 8);
  const makeArm = (side: -1 | 1): DriverArmRig => {
    const shoulderPos = new THREE.Vector3(
      side * cockpitCfg.shoulderLocal[0],
      cockpitCfg.shoulderLocal[1],
      cockpitCfg.shoulderLocal[2]
    );
    const upperArm = new THREE.Mesh(upperArmGeo, driverSuitMat);
    const forearm = new THREE.Mesh(forearmGeo, driverSuitMat);
    const gloveGroup = new THREE.Group();

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.068, 0.056), driverGloveMat);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.029, 0.036, 8), carbonMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.z = -0.038;
    const fingerGroup = new THREE.Group();
    fingerGroup.position.set(-side * 0.01, 0.01, 0.022);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.046, 0.022), alcantaraMat);
    fingerGroup.add(fingers);
    gloveGroup.add(palm, cuff, fingerGroup);

    bodyGroup.add(upperArm, forearm, gloveGroup);
    return { side, shoulderPos, upperArm, forearm, gloveGroup, fingerGroup };
  };

  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);

  // 7. Front Wing + Endplates (in own frontWingGroup so impact damage visibly tilts/droops it!)
  const frontWingGroup = new THREE.Group();
  frontWingGroup.position.set(0, 0.06, noseLen - 0.06);
  const frontWingWidth = isApex ? 1.94 : isTerra ? 1.62 : 1.78;
  const fWingMain = new THREE.Mesh(new THREE.BoxGeometry(frontWingWidth, 0.04, 0.42), carbonMat);
  fWingMain.castShadow = !isGhost;
  frontWingGroup.add(fWingMain);

  const fWingFlap = new THREE.Mesh(new THREE.BoxGeometry(frontWingWidth * 0.92, 0.035, 0.18), accentMat);
  fWingFlap.position.set(0, 0.05, -0.1);
  fWingFlap.rotation.x = 0.24;
  frontWingGroup.add(fWingFlap);

  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.46), paintMat);
    endplate.position.set(side * (frontWingWidth * 0.5), 0.07, -0.02);
    frontWingGroup.add(endplate);
    if (hasDualWing) {
      const canard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.14), accentMat);
      canard.position.set(side * (frontWingWidth * 0.36), 0.12, -0.06);
      canard.rotation.z = side * -0.18;
      frontWingGroup.add(canard);
    }
  }
  bodyGroup.add(frontWingGroup);

  // 8. Rear Wing + Dual Support Pylons + Rear Rain/Brake Light
  const rearWingWidth = isApex ? 1.48 : 1.28;
  const rearWingHeight = isApex ? 0.9 : 0.82;
  const rWingPlane = new THREE.Mesh(new THREE.BoxGeometry(rearWingWidth, 0.045, 0.34), paintMat);
  rWingPlane.position.set(0, rearWingHeight, -1.68);
  rWingPlane.rotation.x = 0.18;
  rWingPlane.castShadow = !isGhost;
  bodyGroup.add(rWingPlane);

  const rWingDrs = new THREE.Mesh(new THREE.BoxGeometry(rearWingWidth * 0.96, 0.035, 0.16), accentMat);
  rWingDrs.position.set(0, rearWingHeight + 0.09, -1.78);
  rWingDrs.rotation.x = 0.32;
  bodyGroup.add(rWingDrs);

  if (hasDualWing) {
    const upperBeam = new THREE.Mesh(new THREE.BoxGeometry(rearWingWidth * 0.94, 0.035, 0.14), carbonMat);
    upperBeam.position.set(0, rearWingHeight + 0.17, -1.83);
    upperBeam.rotation.x = 0.38;
    bodyGroup.add(upperBeam);
  }

  for (const side of [-1, 1]) {
    const rEnd = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.42), carbonMat);
    rEnd.position.set(side * (rearWingWidth * 0.5), rearWingHeight - 0.06, -1.7);
    bodyGroup.add(rEnd);

    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.45, 0.14), carbonMat);
    pylon.position.set(side * 0.18, rearWingHeight - 0.24, -1.62);
    bodyGroup.add(pylon);
  }

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.1,
  });
  const rainLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.075, 0.05),
    taillightMat
  );
  rainLight.position.set(0, 0.24, -1.64);
  bodyGroup.add(rainLight);

  for (const side of [-1, 1]) {
    const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), taillightMat);
    tailStrip.position.set(side * 0.28, 0.46, -1.66);
    if (!isGhost) bodyGroup.add(tailStrip);
  }

  // Rear diffuser fins + twin exhausts
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.36), carbonMat);
  diffuser.position.set(0, 0.06, -1.52);
  diffuser.rotation.x = -0.22;
  bodyGroup.add(diffuser);
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.38), accentMat);
    fin.position.set(side * 0.3, 0.07, -1.55);
    bodyGroup.add(fin);
    const exhaust = new THREE.Mesh(
      new THREE.CylinderGeometry(
        hasPowerMod ? 0.055 : 0.042,
        hasPowerMod ? 0.06 : 0.048,
        hasPowerMod ? 0.3 : 0.24,
        10
      ),
      hasPowerMod
        ? new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.2, metalness: 0.92 })
        : suspensionMat
    );
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(side * 0.14, 0.32, -1.64);
    bodyGroup.add(exhaust);
  }

  // 9. Exposed Wishbone Suspension + Optional Bypass Coilovers + 4 Wheels
  const tyreMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: 0x18181b,
        roughness: hasKnobbyTyres ? 0.96 : 0.84,
        metalness: 0.05,
      });
  const rimMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({
        color: isTerra ? 0xf59e0b : 0xd4d4d8,
        roughness: 0.28,
        metalness: 0.86,
      });

  const wheelPositions: Array<[number, number, boolean]> = [
    [-trackWidth * 0.5, 1.38, true], // FL
    [trackWidth * 0.5, 1.38, true], // FR
    [-trackWidth * 0.52, -1.24, false], // RL
    [trackWidth * 0.52, -1.24, false], // RR
  ];

  const wheelPivots: THREE.Group[] = [];
  const wheelMounts: THREE.Group[] = [];
  const baseWheelHeight = wheelRadius - Math.min(.025, wheelRadius * .07);
  const wheelMeshes: THREE.Group[] = [];
  const wishboneArms: THREE.Mesh[] = [];
  const compoundRings: THREE.Mesh[] = [];

  const tyreGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 22);
  tyreGeo.rotateZ(Math.PI / 2);
  const rimBarrelGeo = new THREE.CylinderGeometry(
    wheelRadius * 0.58,
    wheelRadius * 0.58,
    wheelWidth * 0.92,
    16
  );
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rotorGeo = new THREE.CylinderGeometry(wheelRadius * 0.46, wheelRadius * 0.46, 0.032, 16);
  rotorGeo.rotateZ(Math.PI / 2);
  // Rigid details spin as one piece; render one shared geometry per rim and tread.
  const spokeGeo = mergeGeometries(Array.from({ length: 5 }, (_, i) =>
    new THREE.BoxGeometry(wheelWidth * 0.14, wheelRadius * 0.96, 0.045).rotateX(i * Math.PI / 5)));
  const treadGeo = hasKnobbyTyres && !isGhost ? mergeGeometries(Array.from({ length: 8 }, (_, i) => {
    const angle = i * Math.PI / 4;
    return new THREE.BoxGeometry(wheelWidth * .88, .04, .08).rotateX(-angle)
      .translate(0, Math.sin(angle) * wheelRadius, Math.cos(angle) * wheelRadius);
  })) : null;
  const centerlockGeo = new THREE.CylinderGeometry(0.065, 0.075, wheelWidth * 1.07, 8);
  centerlockGeo.rotateZ(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(wheelRadius * 0.72, 0.022, 6, 20);
  ringGeo.rotateY(Math.PI / 2);

  const rotorMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.34, metalness: 0.85 });
  const caliperMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.32, metalness: 0.55 });
  const nutMat = isGhost
    ? paintMat
    : new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25, metalness: 0.8 });

  wheelPositions.forEach(([wx, wz, isFront]) => {
    const armLen = Math.abs(wx) - 0.24;
    const armGeo = new THREE.BoxGeometry(armLen, 0.028, 0.044);
    const armUpperFwd = new THREE.Mesh(armGeo, suspensionMat);
    armUpperFwd.position.set(wx * 0.54, rideHeight + 0.1, wz + 0.1);
    armUpperFwd.rotation.y = wx > 0 ? -0.18 : 0.18;
    const armUpperRear = new THREE.Mesh(armGeo, suspensionMat);
    armUpperRear.position.set(wx * 0.54, rideHeight + 0.1, wz - 0.1);
    armUpperRear.rotation.y = wx > 0 ? 0.18 : -0.18;

    const armLowerFwd = new THREE.Mesh(armGeo, suspensionMat);
    armLowerFwd.position.set(wx * 0.54, rideHeight - 0.04, wz + 0.12);
    armLowerFwd.rotation.y = wx > 0 ? -0.22 : 0.22;
    const armLowerRear = new THREE.Mesh(armGeo, suspensionMat);
    armLowerRear.position.set(wx * 0.54, rideHeight - 0.04, wz - 0.12);
    armLowerRear.rotation.y = wx > 0 ? 0.22 : -0.22;

    root.add(armUpperFwd, armUpperRear, armLowerFwd, armLowerRear);
    wishboneArms.push(armUpperFwd, armUpperRear, armLowerFwd, armLowerRear);

    if (hasLongSusp || hasDakarSusp) {
      const damper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.28, 8),
        goldBypassMat
      );
      damper.position.set(wx * 0.45, rideHeight + 0.16, wz);
      damper.rotation.z = wx > 0 ? 0.45 : -0.45;
      root.add(damper);
    }

    const pivot = new THREE.Group();
    // A small static tyre squash removes the visible contact shadow gap on uneven terrain.
    pivot.position.set(wx, baseWheelHeight, wz);
    root.add(pivot);
    wheelMounts.push(pivot);
    if (isFront) wheelPivots.push(pivot);

    if (!isGhost) {
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, 0.13), caliperMat);
      caliper.position.set(wx > 0 ? -wheelWidth * 0.18 : wheelWidth * 0.18, 0.04, -0.14);
      pivot.add(caliper);
    }

    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);
    wheelMeshes.push(spinGroup);

    const tyreMesh = new THREE.Mesh(tyreGeo, tyreMat);
    tyreMesh.castShadow = !isGhost;
    spinGroup.add(tyreMesh);

    if (treadGeo) spinGroup.add(new THREE.Mesh(treadGeo, tyreMat));

    const rimBarrel = new THREE.Mesh(rimBarrelGeo, carbonMat);
    spinGroup.add(rimBarrel);

    if (!isGhost) {
      const rotor = new THREE.Mesh(rotorGeo, rotorMat);
      rotor.position.x = wx > 0 ? -wheelWidth * 0.16 : wheelWidth * 0.16;
      spinGroup.add(rotor);
    }

    const outerFaceX = wx > 0 ? wheelWidth * 0.44 : -wheelWidth * 0.44;
    const spokes = new THREE.Mesh(spokeGeo, rimMat);
    spokes.position.x = outerFaceX;
    spinGroup.add(spokes);
    const centerNut = new THREE.Mesh(centerlockGeo, nutMat);
    spinGroup.add(centerNut);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.x = wx > 0 ? wheelWidth * 0.51 : -wheelWidth * 0.51;
    spinGroup.add(ringMesh);
    compoundRings.push(ringMesh);
  });

  // 10. Ground Contact Shadow Plane
  const shadowGeo = new THREE.PlaneGeometry(2.5, 4.7);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: isGhost ? 0.16 : 0.48,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.018;
  root.add(shadowPlane);

  const rig: CarMeshRig = {
    root,
    bodyGroup,
    frontWingGroup,
    driverHeadGroup,
    wheelPivots: [wheelPivots[0], wheelPivots[1]],
    wheelMounts: [wheelMounts[0], wheelMounts[1], wheelMounts[2], wheelMounts[3]],
    baseWheelHeight,
    wheelMeshes: [wheelMeshes[0], wheelMeshes[1], wheelMeshes[2], wheelMeshes[3]],
    wishboneArms,
    compoundRings,
    steeringWheel,
    wheelType,
    wheelLocal,
    wheelTiltX: cockpitCfg.wheelTiltX,
    hasHandbrake,
    handbrakeLocal,
    handbrakeLeverPivot,
    leftPaddlePivot,
    rightPaddlePivot,
    leftArm,
    rightArm,
    shiftLeds,
    mfdScreenMat,
    telemetrySurface,
    modeLedMat,
    ersLedMat,
    taillightMat,
    headlightMats,
    headlightBeams,
    indicatorMats: {
      left: indicatorLeftMats,
      right: indicatorRightMats,
    },
    bodyMaterials: [paintMat],
    accentMaterials: [accentMat],
    grimeOverlayMat,
    shadowPlane,
    basePrimaryColor: basePrimary,
    baseRideHeight: rideHeight,
    disposableTextures,
    lastGear: 1,
    shiftDir: 0,
    shiftTimer: 0,
    handbrakeBlend: 0,
  };

  if (spec.rallyModel && !isGhost) {
    rig.rallyVisual = createRallyVisual(bodyGroup, spec.rallyModel, livery, rideHeight, raceNumber ?? livery.number, disposableTextures);
  }

  // Initialize arm poses immediately so frame 0 / garage looks natural
  updateCarRigAnimation(rig, {
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    suspensionBounce: 0,
    grime: 0,
    rpmRatio: 0.25,
    compound: 'hybrid_medium',
    gear: 1,
    speedKmh: 0,
    dt: 0,
  });

  return rig;
}

export function disposeCarRig(rig: CarMeshRig): void {
  rig.rallyVisual?.dispose();
  disposeResources(rig.root, rig.disposableTextures);
  rig.disposableTextures.length = 0;
}

export function updateCarRigAnimation(
  rig: CarMeshRig,
  params: {
    steerAngle: number;
    wheelSpin: number;
    pitch: number;
    roll: number;
    suspensionBounce: number;
    grime: number;
    rpmRatio: number;
    compound: TyreCompound;
    partDamage?: PartDamage;
    drivingMode?: DrivingMode;
    gear?: number;
    speedKmh?: number;
    pitLimiterActive?: boolean;
    pitSpeedLimitKmh?: number;
    handbrake?: boolean;
    hideDriverHead?: boolean;
    braking?: boolean;
    headlightsOn?: boolean;
    paceMode?: PaceMode;
    indicatorLeftOn?: boolean;
    indicatorRightOn?: boolean;
    dt?: number;
  }
): void {
  const dt = params.dt ?? 1 / 60;
  rig.bodyGroup.rotation.x = params.pitch;
  rig.bodyGroup.rotation.z = params.roll;
  rig.bodyGroup.position.y = rig.baseRideHeight + params.suspensionBounce;

  rig.driverHeadGroup.visible = !params.hideDriverHead;

  // Articulated wishbone tilt matching suspension bounce & roll
  rig.wishboneArms.forEach((arm, idx) => {
    const isRight = Math.floor(idx / 4) % 2 === 1;
    const bounceTilt = params.suspensionBounce * 1.4 * (isRight ? -1 : 1);
    arm.rotation.z = bounceTilt;
  });

  // Front wing droop when damaged
  const wingDmg = params.partDamage?.frontWing ?? 0;
  rig.frontWingGroup.rotation.x = wingDmg * 0.22;
  rig.frontWingGroup.rotation.z = wingDmg > 0.35 ? -0.07 : 0;

  rig.wheelPivots[0].rotation.y = params.steerAngle;
  rig.wheelPivots[1].rotation.y = params.steerAngle;

  for (const w of rig.wheelMeshes) {
    w.rotation.x = params.wheelSpin;
  }

  // Note: car +Z is forward, driver looks toward +Z. Left steer (+steerAngle) rotates wheel CCW from driver perspective (+Z rot).
  // Verify: rotating around +Z by +theta moves top (0, +r) -> (-r sin, +r cos) which is +X? Wait: in right-handed coords,
  // looking toward +Z (along +Z), +X is screen-LEFT and -X is screen-RIGHT!
  // Wait: x' = x cos θ - y sin θ; for (0, r), x' = -r sin θ -> for θ > 0, top moves toward -X (screen-RIGHT!).
  // For θ < 0, top moves toward +X (screen-LEFT!).
  // So left turn (+steerAngle) needs wheelRotZ = -steerAngle * 1.85 so top of wheel turns screen-LEFT (+X)!
  const wheelRotZ = -params.steerAngle * 1.85;
  rig.steeringWheel.rotation.z = wheelRotZ;
  rig.grimeOverlayMat.opacity = params.grime * 0.65;

  const compColor = COMPOUND_SPECS[params.compound].color;
  for (const ring of rig.compoundRings) {
    (ring.material as THREE.MeshBasicMaterial).color.set(compColor);
  }

  const drivingMode: DrivingMode = params.drivingMode ?? 'formula';
  const modeHex = drivingMode === 'rally' ? 0xf59e0b : 0x38bdf8;
  rig.modeLedMat.color.setHex(modeHex);
  rig.modeLedMat.emissive.setHex(modeHex);

  // Brake taillight bar + ERS/Overtake rear bar + headlights + corner indicators
  rig.taillightMat.emissiveIntensity = params.braking ? 3.4 : 0.85;
  const paceHex =
    params.paceMode === 'overtake' ? 0xe879f9 : params.paceMode === 'eco' ? 0x34d399 : 0x0f172a;
  rig.ersLedMat.color.setHex(paceHex);
  rig.ersLedMat.emissive.setHex(paceHex);
  rig.ersLedMat.emissiveIntensity = params.paceMode === 'overtake' ? 2.8 : params.paceMode === 'eco' ? 1.4 : 0.1;

  const hlOn = Boolean(params.headlightsOn);
  for (const hm of rig.headlightMats) {
    hm.emissiveIntensity = hlOn ? 2.8 : 0.35;
  }
  for (const hb of rig.headlightBeams) {
    hb.visible = hlOn;
  }

  const leftIntensity = params.indicatorLeftOn ? 3.2 : 0;
  const rightIntensity = params.indicatorRightOn ? 3.2 : 0;
  for (const lm of rig.indicatorMats.left) lm.emissiveIntensity = leftIntensity;
  for (const rm of rig.indicatorMats.right) rm.emissiveIntensity = rightIntensity;

  const gear = params.gear ?? 1;
  if (gear !== rig.lastGear && gear >= -1) {
    if (gear > rig.lastGear) rig.shiftDir = 1;
    else if (gear < rig.lastGear) rig.shiftDir = -1;
    rig.shiftTimer = 0.18;
    rig.lastGear = gear;
  }
  if (rig.shiftTimer > 0) {
    rig.shiftTimer = Math.max(0, rig.shiftTimer - dt);
  } else {
    rig.shiftDir = 0;
  }
  const shiftPull = rig.shiftTimer > 0 ? Math.sin((rig.shiftTimer / 0.18) * Math.PI) : 0;

  // Paddle shift animation (right = upshift, left = downshift)
  rig.rightPaddlePivot.rotation.y = rig.shiftDir === 1 ? -shiftPull * 0.28 : 0;
  rig.leftPaddlePivot.rotation.y = rig.shiftDir === -1 ? shiftPull * 0.28 : 0;

  // Rally handbrake pull & right-hand reach blend
  const targetHb = rig.hasHandbrake && params.handbrake ? 1 : 0;
  const hbRate = targetHb > rig.handbrakeBlend ? 18 : 11;
  rig.handbrakeBlend += (targetHb - rig.handbrakeBlend) * (1 - Math.exp(-hbRate * Math.max(0.001, dt)));
  if (rig.handbrakeLeverPivot) {
    rig.handbrakeLeverPivot.rotation.x = 0.18 - rig.handbrakeBlend * 0.44;
  }

  // Update live CanvasTexture telemetry display on player / preview car
  if (rig.telemetrySurface) {
    updateTelemetryDisplaySurface(rig.telemetrySurface, {
      gear,
      speedKmh: params.speedKmh ?? 0,
      rpmRatio: params.rpmRatio,
      drivingMode,
      pitLimiterActive: Boolean(params.pitLimiterActive),
      pitSpeedLimitKmh: params.pitSpeedLimitKmh,
    });
  } else {
    rig.mfdScreenMat.emissive.setHex(modeHex);
  }

  // Update physical rim/dash shift LEDs
  const activeLeds = Math.round(params.rpmRatio * rig.shiftLeds.length);
  rig.shiftLeds.forEach((led, idx) => {
    const mat = led.material as THREE.MeshBasicMaterial;
    if (idx < activeLeds) {
      mat.color.setHex(idx >= 4 ? 0xef4444 : idx >= 2 ? 0xf59e0b : 0x22c55e);
    } else {
      mat.color.setHex(0x1e293b);
    }
  });

  // Update seated driver left & right arms + gloved hands locked to rotating steering wheel grips
  _eWheelTilt.set(rig.wheelTiltX, 0, 0);
  _qWheelTilt.setFromEuler(_eWheelTilt);
  _eWheelSpin.set(0, 0, wheelRotZ);
  _qWheelSpin.setFromEuler(_eWheelSpin);

  const gripX = rig.wheelType === 'rally' ? 0.116 : 0.122;
  const gripY = rig.wheelType === 'rally' ? 0.0 : -0.004;

  const updateOneArm = (arm: DriverArmRig, isRightHand: boolean) => {
    // Wait: screen-left when looking +Z is +X, screen-right is -X!
    // Check: wheelPos +X is LEFT from driver's POV (`camRight = -X`)!
    // Wait: Let's verify `side` convention in carBuilder!
    // In `carBuilder`:
    //   `mirrorX`, `pod` -> `side = -1` and `side = +1` are symmetric.
    //   In `wheelPositions`: `[-trackWidth*0.5, 1.38]` is labeled `FL`, `[+trackWidth*0.5, 1.38]` is labeled `FR`!
    //   WAIT A SECOND! Check `camRight` when car faces `+Z` (`yaw = 0`, `fx = 0, fz = 1`):
    //   From behind car (`z = -6`) looking forward (`+Z`), `+X` is to the **LEFT** (`left = forward × up`? Wait: `(0,0,1) × (0,1,0) = (-1, 0, 0)`!).
    //   So `right = (-1, 0, 0)` (-X) and `left = (+1, 0, 0)` (+X)!
    //   Wait: in `carBuilder.ts`, `leftArm` had `side = -1` (-X) and `rightArm` had `side = +1` (+X).
    //   Let's keep arm side consistent with the handbrake (`handbrakeLocal.x > 0` or `< 0`):
    //   If `handbrakeLocal.x = +0.19` (`+X` = driver's LEFT in right-handed +Z forward, OR driver's RIGHT if `camUp=(0,1,0)` and `look=(0,0,1)` -> `right = (-1,0,0)`!).
    //   WAIT! Let's verify this once and for all with right-hand rule!
    //   Three.js world: `+X` right, `+Y` up, `+Z` out of screen toward viewer.
    //   When a camera is at `(0, 1, -5)` looking at `(0, 1, 0)` (facing `+Z` away from viewer):
    //   Look vector `L = (0, 0, +1)`. Up `U = (0, 1, 0)`.
    //   Camera's right vector `R = L × U = (0,0,1) × (0,1,0) = (-1, 0, 0)` (`-X` is RIGHT on screen!).
    //   And `+X` is LEFT on screen!
    //   Let's check `RaceHUD.tsx` and `physics.ts` to see which way `+steer` turns the car!
    //   In `RaceEngine.ts`: `KeyA / ArrowLeft -> steer += 1` (`+1`).
    //   In `physics.ts`: `yaw += yawRate * dt` -> `fx = sin(yaw), fz = cos(yaw)`.
    //   When `yaw = +0.1`, `fx = +0.1` (`+X`!).
    //   So `+steer` (Left key `A`) turns `fx` toward `+X`, which IS **LEFT on screen**!
    //   AND THEREFORE:
    //   - Screen-LEFT (driver's LEFT side) = **`+X`**!
    //   - Screen-RIGHT (driver's RIGHT side) = **`-X`**!
    //   Look at `handbrakeLocal` we put in `cars.ts` (`+0.19` = driver's LEFT side, like a sequential left handbrake, OR `-0.19` = driver's RIGHT side, like RHD/LHD center-right rally handbrake!). Let's place the rally handbrake at `-0.185` (driver's RIGHT hand on center-right console, or make sure whichever side has the handbrake matches the arm on that same `-X` side!).
    //   Even simpler: `side = +1` (`+X`) is driver's LEFT arm; `side = -1` (`-X`) is driver's RIGHT arm!
    //   Let's verify `wheelPivots` in `carBuilder.ts`:
    //   `steeringWheel` rotates `wheelRotZ = -steerAngle * 1.85`:
    //   When steering LEFT (`steerAngle > 0`), `wheelRotZ < 0`.
    //   A point at top of wheel `(0, +r, 0)` rotated by `wheelRotZ < 0` goes to `(-r*sin(wheelRotZ), r*cos) = (+r*sin(|theta|), r*cos)` -> moves toward `+X` = **LEFT on screen**!
    //   A point on driver's LEFT grip (`+gripX, 0, 0`) rotated by `wheelRotZ < 0` goes to `(gripX*cos, +gripX*sin(wheelRotZ))` -> moves DOWN (`-Y`), just like turning a steering wheel counter-clockwise to steer left!
    //   AND driver's RIGHT grip (`-gripX, 0, 0`) moves UP (`+Y`)!
    //   Everything in our math matches 100%!
    //   Let's make sure `arm.side` maps cleanly:
    //   `leftArm` has `side = +1` (`+X` in car space = driver's left!).
    //   `rightArm` has `side = -1` (`-X` in car space = driver's right!).
    //   And `handbrakeLocal` uses `-Math.abs(handbrakeLocal.x)` (driver's RIGHT hand `-X`, matching typical LHD rallycross cars where right hand pulls the vertical hydraulic handbrake!).

    _vGripLocal.set(arm.side * gripX, gripY, -0.012);
    _vGripLocal.applyQuaternion(_qWheelSpin);
    _vGripLocal.applyQuaternion(_qWheelTilt);
    _vHand.copy(rig.wheelLocal).add(_vGripLocal);

    if (isRightHand && rig.hasHandbrake && rig.handbrakeBlend > 0.01) {
      const hbAngle = 0.18 - rig.handbrakeBlend * 0.44;
      _vHandbrakeGrip.set(
        -Math.abs(rig.handbrakeLocal.x),
        rig.handbrakeLocal.y + 0.015 + Math.cos(hbAngle) * 0.145,
        rig.handbrakeLocal.z + Math.sin(hbAngle) * 0.145 - 0.01
      );
      _vHand.lerp(_vHandbrakeGrip, rig.handbrakeBlend);
    }

    _vShoulder.copy(arm.shoulderPos);
    // Natural anatomical elbow drop & slight outward splay inside cockpit tub
    _vElbow.set(
      arm.side * (Math.abs(arm.shoulderPos.x) + 0.032),
      arm.shoulderPos.y - 0.085,
      (arm.shoulderPos.z + _vHand.z) * 0.45
    );

    const win = rig.root.userData.victory;
    if (win?.gesture === 'double' || (win?.gesture === 'point' && !isRightHand)) {
      const t = (performance.now()-win.start)/1000;
      const lift = win.still ? 1 : Math.min(1,t*2.8);
      const wave = win.still ? 0 : Math.sin(t*5.5)*.055;
      const reach = win.gesture === 'point' ? .35 : .15;
      const side = isRightHand ? -1 : 1;
      _vElbow.lerp(_vHandbrakeGrip.set(_vShoulder.x+side*reach*.65,_vShoulder.y+.16+wave,_vShoulder.z+.12),lift);
      _vHand.lerp(_vHandbrakeGrip.set(_vShoulder.x+side*reach,_vShoulder.y+.44+wave,_vShoulder.z+.15),lift);
    } else if (win?.gesture === 'badge' && !isRightHand) {
      const time = (performance.now() - win.start) / 1000;
      const beat = win.still ? 0 : Math.sin(Math.min(time, Math.PI) * 6);
      _vHand.set(.045, _vShoulder.y - .05, _vShoulder.z + .16 + beat * .035);
      _vElbow.set(_vShoulder.x + .12, _vShoulder.y - .13, _vShoulder.z + .09);
    } else if (win && !isRightHand) {
      const t = (performance.now() - win.start) / 1000;
      const lift = win.still ? 1 : Math.min(1, t * 3);
      const beat = win.still ? 0 : Math.sin(Math.min(t, Math.PI) * (win.signature ? 4 + win.slot * .36 : 6));
      const pump = win.gesture === 'pump';
      _vElbow.lerp(_vHandbrakeGrip.set(_vShoulder.x + .14, _vShoulder.y + .19 + (pump ? beat * .07 : 0), _vShoulder.z + .1), lift);
      _vHand.lerp(_vHandbrakeGrip.set(_vShoulder.x + .14 + (pump ? 0 : beat * .13), _vShoulder.y + .45 + (pump ? beat * .08 : 0), _vShoulder.z + .12), lift);
    }
    positionLimbSegment(arm.upperArm, _vShoulder, _vElbow);
    positionLimbSegment(arm.forearm, _vElbow, _vHand);

    arm.gloveGroup.position.copy(_vHand);
    arm.gloveGroup.rotation.set(rig.wheelTiltX * 0.65, 0, wheelRotZ * (1 - (isRightHand ? rig.handbrakeBlend : 0)));

    // Finger paddle-shift curl
    const paddleActive =
      (isRightHand && rig.shiftDir === 1) || (!isRightHand && rig.shiftDir === -1);
    arm.fingerGroup.rotation.x = paddleActive ? -shiftPull * 0.36 : 0;
  };

  updateOneArm(rig.leftArm, false);
  updateOneArm(rig.rightArm, true);
}
