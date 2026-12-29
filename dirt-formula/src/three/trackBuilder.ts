import { racingLine } from '../sim/racingLine';
import { createGantryTexture } from './proceduralTextures';
import { billboardSites } from './venueSites';
import * as THREE from 'three';
import { getLiveryById } from '../data/cars';
import { gradePitTerrain, groundInstance, makeRenderedGround, sampleRibbon } from './terrainGrounding';
import { addGroundedBarriers, addPitApproachPaint, addPitDressing } from './safetyBarriers';
import { addBarrierAdvertising } from './barrierAdvertising';
import { addTracksideVerge } from './tracksideVerge';
import { getVenueRules } from '../data/venueRules';
import { disposeResources } from './disposeResources';
import { addVenuePaddock, addVenueHorizon } from './venueScenery';
import { addVenueDistricts } from './venueDistricts';
import { getVenueDesign } from '../data/venueDesign';
import { TEAM_SERVICE_LATERAL } from '../sim/trackMath';
import { RALLY_SERVICE_S } from '../sim/rallyRoute';
import { getSponsorsForVenue } from '../data/sponsors';
import { TEAM_PIT_BAYS } from '../sim/trackMath';
import { loadImportedCharacter, loadImportedModel, type ImportedCharacter } from './importedModels';
import {
  CompiledTrack,
  getInterpolatedTrackPoint,
  getPitPointAtP,
  hasPitDivider,
  isPitOpeningOnRightSide,
  PIT_WALL_MID_LAT,
  PIT_LIMIT_START,
  PIT_LIMIT_END,
  projectOntoPit,
  terrainHeightAt,
  projectOntoTrack,
} from '../sim/trackMath';
import { SessionLight, SurfaceType, TeamSession } from '../types/game';
import {
  createBrakingBoardTexture,
  createPitSignTexture,
  createSponsorBillboardTexture,
  createSurfaceAdvanceSignTexture,
  ProceduralTextureSet,
} from './proceduralTextures';

let asphaltImage: Promise<HTMLImageElement> | undefined;

function getVenueAsphalt() {
  asphaltImage ??= new THREE.ImageLoader().loadAsync(import.meta.env.BASE_URL + 'textures/venue-asphalt.jpg').catch((error) => {
    asphaltImage = undefined;
    throw error;
  });
  return asphaltImage;
}

export interface TrackSceneObjects {
  group: THREE.Group;
  startLights: THREE.Mesh[];
  cheeringSpectators: THREE.Group[];
  eventActors: Array<{ character: ImportedCharacter; marshal: boolean }>;
  pitCrew: Array<{ p: number; teamId: string; group: THREE.Group; members: ImportedCharacter[]; releaseLamp: THREE.Mesh }>;
  pitReleaseLamp: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  pitBoxHighlight: THREE.Mesh;
  racingLineMesh: THREE.Mesh;
  floodlightPools: THREE.PointLight[];
  centerSky: (position: THREE.Vector3) => void;
  setAtmosphereMood: (wetness: number, raining: boolean, snowing: boolean, dusting: boolean, sunset: number, darkness: number, venueLight: boolean) => void;
  updateScreens: (seconds: number, status: string) => void;
  contactHeightAt: (x: number, z: number, roadIndex: number, pitProgress?: number) => number;
  dispose: () => void;
}

export function buildTrackScene(
  track: CompiledTrack,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  light: SessionLight = 'venue',
  seasonYear?: number,
  skinColor?: string,
  lowDetail = false,
  pitTeams: Array<{ teamId: string; name: string; liveryId: string }> = [],
  sponsorTrackId?: string,
  rallyFinishS?: number,
  teamSession?: TeamSession,
): TrackSceneObjects {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const style = getVenueDesign(track.spec.id);
  const venue = skinColor ? { ...style, trim: new THREE.Color(skinColor).getHex() } : style;
  const samples = track.samples;
  const n = samples.length;
  const reducedSceneDetail = isSoftwareGl || lowDetail;
  const isNight = light === 'night' || (light === 'venue' && track.spec.lighting === 'floodlit_night');

  const isClearOfPit = (x: number, z: number, minDist = 6.8): boolean => {
    if (projectOntoPit(track, x, z).distance <= minDist) return false;
    const road = projectOntoTrack(track, x, z);
    return road.absLateral > road.halfWidth + 3;
  };

  // 0. Procedural Gradient Sky Dome + Sun / Moon Disc + Stars / Clouds
  const sky = new THREE.Group();
  sky.name = 'Venue sky';
  group.add(sky);
  const skyGeo = new THREE.SphereGeometry(590, 28, 16);
  const skyPos = skyGeo.attributes.position;
  const skyColors = new Float32Array(skyPos.count * 3);
  const topCol = new THREE.Color(track.spec.skyTopColor);
  const horizonCol = new THREE.Color(track.spec.skyHorizonColor);
  const moodTop = new THREE.Color();
  const moodHorizon = new THREE.Color();
  const tint = new THREE.Color();
  const tmpCol = new THREE.Color();
  for (let i = 0; i < skyPos.count; i++) {
    const py = skyPos.getY(i);
    const t = Math.max(0, Math.min(1, (py + 25) / 520));
    tmpCol.copy(horizonCol).lerp(topCol, Math.pow(t, 0.72));
    skyColors[i * 3] = tmpCol.r;
    skyColors[i * 3 + 1] = tmpCol.g;
    skyColors[i * 3 + 2] = tmpCol.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));
  const skyMat = new THREE.MeshBasicMaterial({
    toneMapped: false,
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  sky.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // Sun or Moon celestial disc
  const isDuskOrSavanna =
    track.spec.lighting === 'desert_dusk' || track.spec.lighting === 'golden_savanna';
  const celestialGeo = new THREE.CircleGeometry(isNight ? 18 : 26, 24);
  const celestialMat = new THREE.MeshBasicMaterial({
    color: isNight ? 0xe2e8f0 : isDuskOrSavanna ? 0xfdba74 : 0xfef3c7,
    transparent: true,
    opacity: isNight ? 0.85 : 0.92,
    fog: false,
  });
  const celestial = new THREE.Mesh(celestialGeo, celestialMat);
  celestial.position.set(220, isDuskOrSavanna ? 135 : 230, -390);
  celestial.lookAt(0, 0, 0);
  sky.add(celestial);
  disposables.push(celestialGeo, celestialMat);

  if (isNight) {
    const starCount = reducedSceneDetail ? 100 : 240;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = ((i * 137.5) % 360) * (Math.PI / 180);
      const phi = 0.12 + ((i * 29) % 100) / 115;
      const r = 560;
      starPositions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPositions[i * 3 + 1] = Math.sin(phi) * r;
      starPositions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 2.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.78,
      fog: false,
    });
    sky.add(new THREE.Points(starGeo, starMat));
    disposables.push(starGeo, starMat);
  } else {
    const cloudGeo = new THREE.SphereGeometry(18, 10, 8);
    const cloudMat = new THREE.MeshBasicMaterial({
      color: isDuskOrSavanna ? 0xfed7aa : 0xf8fafc,
      transparent: true,
      opacity: track.spec.lighting === 'overcast_highland' ? 0.55 : 0.32,
      fog: false,
    });
    const cloudCount = reducedSceneDetail ? 7 : 14;
    for (let c = 0; c < cloudCount; c++) {
      const angle = (c / cloudCount) * Math.PI * 2;
      const dist = 420 + (c % 3) * 35;
      const puff = new THREE.Mesh(cloudGeo, cloudMat);
      puff.position.set(Math.cos(angle) * dist, 155 + (c % 4) * 24, Math.sin(angle) * dist);
      puff.scale.set(2.4 + (c % 3) * 0.6, 0.52, 1.3);
      puff.lookAt(0, 140, 0);
      sky.add(puff);
    }
    disposables.push(cloudGeo, cloudMat);
  }

  // Include the full session layout and room for the skyline, even on a scaled World circuit.
  const { minX, maxX, minZ, maxZ } = track.bounds;
  const terrainRadius = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minZ), Math.abs(maxZ)) + 240;
  const terrainSize = Math.max(1560, Math.ceil(terrainRadius / 40) * 80);
  const segs = Math.min(reducedSceneDetail ? 112 : 144, Math.round(terrainSize / 17.75));
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const groundUV = terrainGeo.attributes.uv;
  const terrainColors = new Float32Array(posAttr.count * 3);
  const groundTint = new THREE.Color(track.spec.groundColor);
  const exposedSoil = new THREE.Color(style.pad).lerp(groundTint, .30);
  const groundVertex = new THREE.Color();
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const road = projectOntoTrack(track, x, z);
    posAttr.setY(i, terrainHeightAt(track, x, z, road) - .16);
    groundUV.setXY(i, x / 12, z / 12);
    const groundCover = Math.sin(x * .037 + z * .024) * Math.cos(z * .049 - x * .018);
    const edge = Math.max(0, 1 - Math.max(0, road.absLateral - road.halfWidth) / 24);
    const soil = Math.max(edge * .62, Math.max(0, groundCover) * .52);
    groundVertex.copy(groundTint).lerp(exposedSoil, soil)
      .multiplyScalar(.93 + .12 * Math.sin(z * .027 - x * .011) + groundCover * .08).toArray(terrainColors, i * 3);
  }
  gradePitTerrain(track, posAttr, terrainSize, segs);
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    bumpMap: textures.surfaceBumpMap,
    bumpScale: 0.08,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'Venue terrain';
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);
  const groundAt = makeRenderedGround(posAttr, terrainSize, segs);
  addVenueHorizon(group, track, venue, reducedSceneDetail, groundAt);

  // Fill cut slopes beneath track and pit edges so raised ribbons meet the visible ground.
  const supports: number[] = [];
  function plantRoadEdge(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
    const ay = Math.min(a.y, groundAt(a.x, a.z) - .18);
    const by = Math.min(b.y, groundAt(b.x, b.z) - .18);
    if (ay + .3 >= a.y && by + .3 >= b.y) return;
    supports.push(a.x, a.y, a.z, a.x, ay, a.z, b.x, b.y, b.z, b.x, b.y, b.z, a.x, ay, a.z, b.x, by, b.z);
  }

  // Water plane + sailboats for Lake Victoria GP
  if (track.spec.waterLevel !== null) {
    const waterGeo = new THREE.PlaneGeometry(540, 760);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e7490,
      roughness: 0.16,
      metalness: 0.25,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(-420, track.spec.waterLevel, 0);
    group.add(waterMesh);
    disposables.push(waterGeo, waterMat);

    // Boat positions were authored for Lake Victoria, not for the rotated expansion courses.
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7, side: THREE.DoubleSide });
    disposables.push(hullMat, sailMat);
    if (track.spec.id === 'lake_victoria') [
      [-260, -140],
      [-310, 45],
      [-255, 195],
    ].forEach(([bx, bz]) => {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 6.8), hullMat);
      const sail = new THREE.Mesh(new THREE.ConeGeometry(2.2, 7.5, 3), sailMat);
      sail.position.y = 4.2;
      boat.add(hull, sail);
      boat.position.set(bx, track.spec.waterLevel! + 0.3, bz);
      boat.rotation.y = 0.4;
      group.add(boat);
    });
  }

  // 2. Graded Road Shoulder Apron (contrasts road edge against surrounding terrain)
  const shoulderVerts: number[] = [];
  const roadContactVerts: number[] = [];
  const shoulderIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % n];
    const shw0 = s0.width * 0.5 + 2.6;
    const shw1 = s1.width * 0.5 + 2.6;
    const b0 = shw0 * Math.sin(s0.banking);
    const b1 = shw1 * Math.sin(s1.banking);
    for (const sample of [s0, s1]) {
      const halfWidth = sample.width * .5;
      const bank = halfWidth * Math.sin(sample.banking);
      roadContactVerts.push(
        sample.x - sample.rx * halfWidth, sample.y + bank + .04, sample.z - sample.rz * halfWidth,
        sample.x + sample.rx * halfWidth, sample.y - bank + .04, sample.z + sample.rz * halfWidth,
      );
    }
    shoulderVerts.push(
      s0.x - s0.rx * shw0, s0.y + b0 - 0.02, s0.z - s0.rz * shw0,
      s0.x + s0.rx * shw0, s0.y - b0 - 0.02, s0.z + s0.rz * shw0,
      s1.x - s1.rx * shw1, s1.y + b1 - 0.02, s1.z - s1.rz * shw1,
      s1.x + s1.rx * shw1, s1.y - b1 - 0.02, s1.z + s1.rz * shw1
    );
    for (const side of [-1, 1]) plantRoadEdge(
      { x: s0.x + s0.rx * shw0 * side, y: s0.y - b0 * side - .02, z: s0.z + s0.rz * shw0 * side },
      { x: s1.x + s1.rx * shw1 * side, y: s1.y - b1 * side - .02, z: s1.z + s1.rz * shw1 * side },
    );
    const base = i * 4;
    shoulderIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const shoulderGeo = new THREE.BufferGeometry();
  shoulderGeo.setAttribute('position', new THREE.Float32BufferAttribute(shoulderVerts, 3));
  shoulderGeo.setIndex(shoulderIdx);
  shoulderGeo.computeVertexNormals();
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: track.spec.id === 'dune_basin' ? 0x57412b : 0x3b352c,
    roughness: 0.96,
  });
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;
  group.add(shoulderMesh);
  disposables.push(shoulderGeo, shoulderMat);

  // 3. Multi-surface Track Ribbon
  const surfaceTypes: SurfaceType[] = ['asphalt', 'dirt', 'gravel', 'mud'];
  const surfaceMaterials: Record<SurfaceType, THREE.MeshStandardMaterial> = {
    asphalt: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.asphaltMap,
      bumpMap: textures.surfaceBumpMap,
      bumpScale: 0.03,
      roughness: 0.72,
      metalness: 0.05,
    }),
    dirt: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.dirtMap,
      bumpMap: textures.surfaceBumpMap,
      bumpScale: 0.09,
      roughness: 0.92,
      metalness: 0.0,
    }),
    gravel: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gravelMap,
      bumpMap: textures.surfaceBumpMap,
      bumpScale: 0.14,
      roughness: 0.95,
      metalness: 0.0,
    }),
    mud: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.mudMap,
      bumpMap: textures.surfaceBumpMap,
      bumpScale: 0.06,
      roughness: 0.34,
      metalness: 0.08,
    }),
  };
  Object.values(surfaceMaterials).forEach((m) => disposables.push(m));
  void getVenueAsphalt().then(image => {
    if (group.userData.disposed) return;
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
    texture.anisotropy = Math.min(isSoftwareGl ? 2 : 8, textures.asphaltMap.anisotropy);
    texture.needsUpdate = true;
    surfaceMaterials.asphalt.map = texture;
    surfaceMaterials.asphalt.needsUpdate = true;
    disposables.push(texture);
  }).catch(() => { /* Keep the procedural road if the optional texture is unavailable. */ });

  for (const sType of surfaceTypes) {
    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vCount = 0;

    for (let i = 0; i < n; i++) {
      const s0 = samples[i];
      if (s0.surface !== sType) continue;
      const s1 = samples[(i + 1) % n];

      const hw0 = s0.width * 0.5;
      const hw1 = s1.width * 0.5;
      const bank0 = hw0 * Math.sin(s0.banking);
      const bank1 = hw1 * Math.sin(s1.banking);

      const yOff = 0.04;
      verts.push(
        s0.x - s0.rx * hw0, s0.y + bank0 + yOff, s0.z - s0.rz * hw0,
        s0.x + s0.rx * hw0, s0.y - bank0 + yOff, s0.z + s0.rz * hw0,
        s1.x - s1.rx * hw1, s1.y + bank1 + yOff, s1.z - s1.rz * hw1,
        s1.x + s1.rx * hw1, s1.y - bank1 + yOff, s1.z + s1.rz * hw1
      );
      const v0 = (s0.dist / 12) % 1;
      const v1 = v0 + (track.totalLength / n) / 12;
      uvs.push(0, v0, 1, v0, 0, v1, 1, v1);

      indices.push(vCount, vCount + 1, vCount + 2, vCount + 1, vCount + 3, vCount + 2);
      vCount += 4;
    }

    if (verts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, surfaceMaterials[sType]);
      mesh.receiveShadow = true;
      group.add(mesh);
      disposables.push(geo);
    }
  }

  // Standing water puddles on mud sections so wet spots read unmistakably
  const puddleGeo = new THREE.CircleGeometry(2.6, 14);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x26323d,
    roughness: 0.06,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  disposables.push(puddleGeo, puddleMat);
  for (let i = 0; i < n; i += 4) {
    const s = samples[i];
    if (s.surface !== 'mud') continue;
    const side = (i % 8 === 0 ? 1 : -1) * (s.width * 0.16);
    const puddle = new THREE.Mesh(puddleGeo, puddleMat);
    puddle.position.set(s.x + s.rx * side, s.y + 0.055, s.z + s.rz * side);
    puddle.scale.set(1.2, 1, 1.8);
    puddle.rotation.y = Math.atan2(s.tx, s.tz);
    group.add(puddle);
  }

  // 4. Racing Kerbs along curves
  const kerbVerts: number[] = [];
  const kerbUvs: number[] = [];
  const kerbIdx: number[] = [];
  let kc = 0;
  for (let i = 0; i < n; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % n];
    if (Math.abs(s0.curvature) < 0.009) continue;
    const side = s0.curvature > 0 ? 1 : -1;
    if (side > 0 && isPitOpeningOnRightSide(track, s0.s)) continue;
    const inner0 = s0.width * 0.5;
    const outer0 = inner0 + 1.15;
    const inner1 = s1.width * 0.5;
    const outer1 = inner1 + 1.15;
    const b0 = -side * inner0 * Math.sin(s0.banking) + 0.065;
    const b1 = -side * inner1 * Math.sin(s1.banking) + 0.065;

    kerbVerts.push(
      s0.x + s0.rx * side * inner0, s0.y + b0, s0.z + s0.rz * side * inner0,
      s0.x + s0.rx * side * outer0, s0.y + b0 + 0.04, s0.z + s0.rz * side * outer0,
      s1.x + s1.rx * side * inner1, s1.y + b1, s1.z + s1.rz * side * inner1,
      s1.x + s1.rx * side * outer1, s1.y + b1 + 0.04, s1.z + s1.rz * side * outer1
    );
    const v0 = i * 0.5;
    const v1 = (i + 1) * 0.5;
    kerbUvs.push(0, v0, 1, v0, 0, v1, 1, v1);
    if (side > 0) {
      kerbIdx.push(kc, kc + 1, kc + 2, kc + 1, kc + 3, kc + 2);
    } else {
      kerbIdx.push(kc, kc + 2, kc + 1, kc + 1, kc + 2, kc + 3);
    }
    kc += 4;
  }
  if (kerbVerts.length > 0) {
    const kerbGeo = new THREE.BufferGeometry();
    kerbGeo.setAttribute('position', new THREE.Float32BufferAttribute(kerbVerts, 3));
    kerbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(kerbUvs, 2));
    kerbGeo.setIndex(kerbIdx);
    kerbGeo.computeVertexNormals();
    const kerbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.kerbMap,
      roughness: 0.65,
    });
    const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
    kerbMesh.receiveShadow = true;
    group.add(kerbMesh);
    disposables.push(kerbGeo, kerbMat);
  }

  // 5. Optional Racing Line Ribbon
  const line = racingLine(track);
  const rlVerts: number[] = [];
  const rlColors: number[] = [];
  const rlIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % n];
    const a=line[i], bNext=line[(i+1)%n];
    if (rallyFinishS !== undefined && s0.s >= rallyFinishS && i !== n-1) continue;
    const hw = .48;
    rlVerts.push(
      a.x - s0.rx * hw, a.y + .14, a.z - s0.rz * hw,
      a.x + s0.rx * hw, a.y + .14, a.z + s0.rz * hw,
      bNext.x - s1.rx * hw, bNext.y + .14, bNext.z - s1.rz * hw,
      bNext.x + s1.rx * hw, bNext.y + .14, bNext.z + s1.rz * hw
    );
    const brakingZone = a.brake;
    const r = brakingZone ? 0.96 : 0.14;
    const g = brakingZone ? 0.25 : 0.78;
    const b = brakingZone ? 0.22 : 0.92;
    for (let k = 0; k < 4; k++) rlColors.push(r, g, b);
    const base = rlVerts.length / 3 - 4;
    rlIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  // Raised, dark-edged chevrons stay legible against snow, gravel and wet asphalt.
  for (let i=0; i<n; i++) {
    const p=line[i], next=line[(i+1)%n];
    if (rallyFinishS !== undefined && samples[i].s >= rallyFinishS && i !== n-1) continue;
    const road=samples[i];
    for (const edge of [true,false]) {
      const base=rlVerts.length/3;
      const width=edge ? 1.12 : .91;
      const height=edge ? .34 : .38;
      const length=Math.min(3.3,Math.hypot(next.x-p.x,next.z-p.z)*.78);
      for (const [side,t] of [[-1,0],[0,1],[1,0],[1,.38],[0,1.38],[-1,.38]]) {
        const along=length*t*.7;
        rlVerts.push(p.x+road.rx*side*width+road.tx*along,
          p.y+height-side*width*Math.sin(road.banking)+(next.y-p.y)*along/Math.max(.1,Math.hypot(next.x-p.x,next.z-p.z)),
          p.z+road.rz*side*width+road.tz*along);
        if (edge) rlColors.push(.004,.012,.026);
        else if (p.brake) rlColors.push(1,.024,.005);
        else rlColors.push(.02,1,.57);
      }
      for (const index of [0,1,4,0,4,5,1,2,3,1,3,4]) rlIdx.push(base+index);
    }
  }
  const rlGeo = new THREE.BufferGeometry();
  rlGeo.setAttribute('position', new THREE.Float32BufferAttribute(rlVerts, 3));
  rlGeo.setAttribute('color', new THREE.Float32BufferAttribute(rlColors, 3));
  rlGeo.setIndex(rlIdx);
  const rlMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: .94, side: THREE.DoubleSide, toneMapped: false,
    depthWrite: false,
  });
  const racingLineMesh = new THREE.Mesh(rlGeo, rlMat);
  group.add(racingLineMesh);
  disposables.push(rlGeo, rlMat);

  // 6. Connected Pit Lane Ribbon + Pit Wall + Pit Box + Signage + Crew
  const pSamples = track.pitSamples;
  const pitVerts: number[] = [];
  const pitUvs: number[] = [];
  const pitIdx: number[] = [];
  for (let i = 0; track.pitEnabled && i < pSamples.length - 1; i++) {
    const a = pSamples[i];
    const b = pSamples[i + 1];
    const arx = -a.tz;
    const arz = a.tx;
    const brx = -b.tz;
    const brz = b.tx;
    const pw = 3.9;
    pitVerts.push(
      a.x - arx * pw, a.y + 0.068, a.z - arz * pw,
      a.x + arx * pw, a.y + 0.068, a.z + arz * pw,
      b.x - brx * pw, b.y + 0.068, b.z - brz * pw,
      b.x + brx * pw, b.y + 0.068, b.z + brz * pw
    );
    for (const side of [-1, 1]) plantRoadEdge(
      { x: a.x + arx * pw * side, y: a.y + .068, z: a.z + arz * pw * side },
      { x: b.x + brx * pw * side, y: b.y + .068, z: b.z + brz * pw * side },
    );
    pitUvs.push(0, i * 0.42, 1, i * 0.42, 0, (i + 1) * 0.42, 1, (i + 1) * 0.42);
    const base = i * 4;
    pitIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const pitGeo = new THREE.BufferGeometry();
  pitGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitVerts, 3));
  pitGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pitUvs, 2));
  pitGeo.setIndex(pitIdx);
  pitGeo.computeVertexNormals();
  const pitMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.pitLaneMap,
    roughness: 0.72,
  });
  const pitMesh = new THREE.Mesh(pitGeo, pitMat);
  pitMesh.receiveShadow = true;
  if (track.pitEnabled) {
    group.add(pitMesh);
    addPitApproachPaint(group, track);
  }
  disposables.push(pitGeo, pitMat);
  const cutFaces = new THREE.BufferGeometry();
  cutFaces.setAttribute('position', new THREE.Float32BufferAttribute(supports, 3));
  cutFaces.computeVertexNormals();
  const cutMat = new THREE.MeshStandardMaterial({ color: track.spec.groundColor, side: THREE.DoubleSide, roughness: 1 });
  group.add(new THREE.Mesh(cutFaces, cutMat));
  disposables.push(cutFaces, cutMat);

  // No wall across the approaches, or in places where the two asphalt ribbons overlap.
  const pitWalls = new THREE.Group();
  pitWalls.name = 'Pit divider';
  const pitWallGeo = new THREE.BoxGeometry(0.5, 1, 1);
  const pitWallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.3 });
  disposables.push(pitWallGeo, pitWallMat);
  const segmentCount = track.pitDivider.filter(Boolean).length;
  const walls = new THREE.InstancedMesh(pitWallGeo, pitWallMat, segmentCount);
  const caps = new THREE.InstancedMesh(pitWallGeo, new THREE.MeshStandardMaterial(), segmentCount);
  caps.count = 0;
  const wall = new THREE.Object3D();
  let wallIndex = 0;
  for (const [index, exists] of track.pitDivider.entries()) {
    if (!exists) continue;
    const a = pSamples[index], b = pSamples[index + 1];
    const ax = a.x + a.rx * PIT_WALL_MID_LAT, az = a.z + a.rz * PIT_WALL_MID_LAT;
    const bx = b.x + b.rx * PIT_WALL_MID_LAT, bz = b.z + b.rz * PIT_WALL_MID_LAT;
    const x = (ax + bx) / 2, z = (az + bz) / 2;
    const baseline = (a.y + b.y) / 2;
    const foot = Math.min(baseline, groundAt(x, z)) - 0.13;
    const top = baseline + 0.92;
    wall.position.set(x, (top + foot) / 2, z);
    wall.rotation.y = Math.atan2(bx - ax, bz - az);
    wall.scale.set(1, top - foot, Math.hypot(bx - ax, bz - az) + 0.12);
    wall.updateMatrix();
    walls.setMatrixAt(wallIndex++, wall.matrix);
    const owner = pitTeams.reduce<{ team: typeof pitTeams[number]; delta: number } | undefined>((nearest, team, index) => {
      const delta = Math.abs(TEAM_PIT_BAYS[index] - (a.p + b.p) / 2);
      return !nearest || delta < nearest.delta ? { team, delta } : nearest;
    }, undefined);
    if (owner && owner.delta < .038) {
      wall.position.y = top + .055;
      wall.scale.set(1.18, .11, wall.scale.z);
      wall.updateMatrix();
      caps.setMatrixAt(caps.count, wall.matrix);
      caps.setColorAt(caps.count++, new THREE.Color(getLiveryById(owner.team.liveryId).primary));
    }
  }
  pitWalls.add(walls, caps);
  group.add(pitWalls);

  // Pit Signage Helper
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
  disposables.push(postMat);
  const placeSignBoard = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    w: number,
    h: number,
    tex: THREE.CanvasTexture,
    elevY = 2.1
  ) => {
    const sGroup = new THREE.Group();
    sGroup.position.set(x, y, z);
    sGroup.rotation.y = yaw;
    const boardMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.38,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: isNight ? 0.65 : 0.18,
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), boardMat);
    board.position.y = elevY;
    const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, elevY, 6), postMat);
    poleL.position.set(-w * 0.35, elevY * 0.5, 0);
    const poleR = poleL.clone();
    poleR.position.x = w * 0.35;
    sGroup.add(board, poleL, poleR);
    group.add(sGroup);
    disposables.push(boardMat, tex);
  };

  if (rallyFinishS !== undefined) {
    for (const [fraction, label] of [[RALLY_SERVICE_S - .045, 'SERVICE AHEAD'], [RALLY_SERVICE_S, 'SERVICE BAY'], [rallyFinishS - .045, 'FINISH AHEAD'], [rallyFinishS, 'STAGE FINISH']] as const) {
      const point = getInterpolatedTrackPoint(track, fraction);
      const sign = document.createElement('canvas');
      sign.width = 384; sign.height = 96;
      const context = sign.getContext('2d');
      if (!context) continue;
      context.fillStyle = '#15191b'; context.fillRect(0, 0, sign.width, sign.height);
      context.fillStyle = label === 'STAGE FINISH' ? '#ff5151' : '#ffc85a'; context.fillRect(0, 0, 14, sign.height);
      context.fillStyle = '#ffffff'; context.font = 'bold 38px Arial'; context.fillText(label, 36, 61, 315);
      const texture = new THREE.CanvasTexture(sign);
      texture.colorSpace = THREE.SRGBColorSpace;
      for (const side of label.startsWith('SERVICE') ? [-1] : [-1, 1]) {
        const x = point.x + point.rx * side * (point.width / 2 + 1.4);
        const z = point.z + point.rz * side * (point.width / 2 + 1.4);
        placeSignBoard(x, groundAt(x, z), z, point.yaw + Math.PI, 3.8, .95, texture, 1.9);
      }
    }
  }

  if (rallyFinishS !== undefined) {
    const bay = getInterpolatedTrackPoint(track, RALLY_SERVICE_S);
    const offset = -bay.width * .4;
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(bay.width * .17, 15),
      new THREE.MeshBasicMaterial({ color: 0xffc656, transparent: true, opacity: .65, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })
    );
    stripe.position.set(bay.x + bay.rx * offset, bay.y + .21, bay.z + bay.rz * offset);
    stripe.rotation.order = 'YXZ';
    stripe.rotation.set(-Math.PI / 2, bay.yaw, 0);
    group.add(stripe);
  }

  if (track.pitEnabled) {
    // Pit Entry Advance Sign (on main track right side just upstream of pit entry taper)
    const preEntryPt = getInterpolatedTrackPoint(track, track.pitEntryS - 90 / track.totalLength);
    placeSignBoard(
      preEntryPt.x + preEntryPt.rx * (preEntryPt.width * 0.5 + 2.5),
      preEntryPt.y,
      preEntryPt.z + preEntryPt.rz * (preEntryPt.width * 0.5 + 2.5),
      preEntryPt.yaw + Math.PI,
      3.2,
      2.0,
      createPitSignTexture('entry', track.spec.pitSpeedLimitKmh),
      2.35
    );

    // Pit Speed Limit Board at p = 0.16 (placed well outside +3.9m pit ribbon & garage apron)
    const limitPt = getPitPointAtP(track, PIT_LIMIT_START);
    placeSignBoard(
      limitPt.x + limitPt.rx * 6.0,
      limitPt.y,
      limitPt.z + limitPt.rz * 6.0,
      Math.atan2(limitPt.tx, limitPt.tz) + Math.PI,
      3.0,
      1.85,
      createPitSignTexture('limit', track.spec.pitSpeedLimitKmh),
      2.35
    );

    // Pit Exit Merge Board at p = 0.85 (placed cleanly outside pit lane width)
    const exitPt = getPitPointAtP(track, PIT_LIMIT_END);
    placeSignBoard(
      exitPt.x + exitPt.rx * 6.0,
      exitPt.y,
      exitPt.z + exitPt.rz * 6.0,
      Math.atan2(exitPt.tx, exitPt.tz) + Math.PI,
      3.0,
      1.85,
      createPitSignTexture('exit', track.spec.pitSpeedLimitKmh),
      2.35
    );
  }

  // Pit Box Marker, Overhead Box Sign & Garage Complex
  const pitBoxGroup = new THREE.Group();
  pitBoxGroup.position.set(track.pitBoxPos.x, track.pitBoxPos.y, track.pitBoxPos.z);
  pitBoxGroup.rotation.y = track.pitBoxPos.yaw;

  const boxPadMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const pitBoxHighlight = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 9.2), boxPadMat);
  pitBoxHighlight.rotation.x = -Math.PI / 2;
  pitBoxHighlight.position.y = 0.088;
  pitBoxGroup.add(pitBoxHighlight);
  disposables.push(boxPadMat);

  // Box stop lines (white border frame)
  const stopLine = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 0.35),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  );
  stopLine.rotation.x = -Math.PI / 2;
  stopLine.position.set(0, 0.095, 2.2);
  if (!pitTeams.length) pitBoxGroup.add(stopLine);

  const boxSignMat = new THREE.MeshStandardMaterial({
    map: createPitSignTexture('box', track.spec.pitSpeedLimitKmh),
    emissive: venue.trim,
    emissiveIntensity: 0.45,
  });
  const boxSignMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 0.14), boxSignMat);
  boxSignMesh.position.set(-5.4, 3.6, 0);
  boxSignMesh.rotation.y = Math.PI;
  if (!pitTeams.length) pitBoxGroup.add(boxSignMesh);
  disposables.push(boxSignMat, boxSignMat.map!);

  if (track.pitEnabled) {
    // Keep the hospitality row behind the team canopies instead of inside them.
    const hospitality = new THREE.Group();
    hospitality.position.x = -10;
    addVenuePaddock(hospitality, venue);
    addPitDressing(group, hospitality, getVenueRules(track.spec.id).access === 'closed');
    pitBoxGroup.add(hospitality);
  }
  const pitReleaseLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.25, 0.72),
    new THREE.MeshBasicMaterial({ color: 0x52ec81 })
  );
  pitReleaseLamp.position.set(-4.1, 2.4, 3.65);
  pitBoxGroup.add(pitReleaseLamp);

  // Each team receives its own marked box, garage stand and animated crew.
  const fallbackTeamIds = ['savanna_gold', 'cobalt_factory', 'crimson_rift', 'emerald_victoria', 'pearl_dune', 'stealth_ochre'];
  const pitCrew: TrackSceneObjects['pitCrew'] = [];
  const teamCrewRoof = new THREE.BoxGeometry(7.8, .18, 3.8);
  const teamCrewPost = new THREE.CylinderGeometry(.08, .1, 3.1, 6);
  for (let bayIndex = 0; track.pitEnabled && bayIndex < (pitTeams.length || fallbackTeamIds.length); bayIndex++) {
    const p = TEAM_PIT_BAYS[bayIndex];
    const fallbackLivery = fallbackTeamIds[bayIndex];
    const team = pitTeams[bayIndex] ?? { teamId: fallbackLivery, name: getLiveryById(fallbackLivery).team, liveryId: fallbackLivery };
    const livery = getLiveryById(team.liveryId);
    const stop = getPitPointAtP(track, p);
    const bay = new THREE.Group();
    bay.position.set(stop.x + stop.rx * 8.6, stop.y, stop.z + stop.rz * 8.6);
    bay.rotation.y = Math.atan2(stop.tx, stop.tz);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(8.8, .32, 4.1),
      new THREE.MeshStandardMaterial({ color: venue.pad, roughness: .9 }));
    apron.position.set(.3, -.11, 0);
    bay.add(apron);
    const colorMat = new THREE.MeshStandardMaterial({ color: livery.primary, roughness: .62, metalness: .08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: livery.accent, roughness: .4, metalness: .16 });
    const canopy = new THREE.Mesh(teamCrewRoof, colorMat); canopy.position.set(0, 3.25, 0); bay.add(canopy);
    for (const x of [-3.65, 3.65]) for (const z of [-1.7, 1.7]) {
      const post = new THREE.Mesh(teamCrewPost, trimMat); post.position.set(x, 1.52, z); bay.add(post);
    }
    const stationMat = new THREE.MeshBasicMaterial({ color: livery.primary, transparent: true, opacity: .12, depthWrite: false });
    const station = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 7.5), stationMat);
    station.name = 'team-pit-pad'; station.rotation.x = -Math.PI / 2; station.position.y = .075;
    // The crew waits outside the lane; the painted service box sits on the simulation stop point.
    const bayCenter = 8.6 - TEAM_SERVICE_LATERAL;
    station.position.x = bayCenter;
    bay.add(station);
    const boxLines = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(bayCenter - 1.35, .089, -3.7), new THREE.Vector3(bayCenter + 1.35, .089, -3.7),
      new THREE.Vector3(bayCenter + 1.35, .089, 3.7), new THREE.Vector3(bayCenter - 1.35, .089, 3.7),
    ]), new THREE.LineBasicMaterial({ color: livery.primary }));
    bay.add(boxLines);
    disposables.push(boxLines.geometry, boxLines.material);
    const panelCanvas = document.createElement('canvas'); panelCanvas.width = 512; panelCanvas.height = 96;
    const panelContext = panelCanvas.getContext('2d');
    if (panelContext) {
      panelContext.fillStyle = '#09121e';
      panelContext.fillRect(0, 0, 512, 96);
      panelContext.fillStyle = livery.primary;
      panelContext.fillRect(0, 0, 92, 96);
      panelContext.fillStyle = livery.accent;
      panelContext.fillRect(92, 0, 8, 96);
      panelContext.fillRect(100, 90, 412, 6);
      panelContext.fillStyle = '#ffffff';
      panelContext.font = 'italic 900 53px Arial';
      panelContext.strokeStyle = '#0009';
      panelContext.lineWidth = 5;
      const number = String(bayIndex + 1).padStart(2, '0');
      panelContext.strokeText(number, 16, 66);
      panelContext.fillText(number, 16, 66);
      panelContext.font = 'italic 900 37px Arial';
      panelContext.fillText(team.name.toUpperCase(), 116, 60, 380);
    }
    const panelTexture = new THREE.CanvasTexture(panelCanvas); panelTexture.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(7.1, 1.25), new THREE.MeshBasicMaterial({ map: panelTexture, toneMapped: false }));
    panel.position.set(3.75, 2.63, 0);
    panel.rotation.y = Math.PI / 2;
    panel.material.side = THREE.DoubleSide;
    panel.scale.x = .72;
    bay.add(panel);
    // Strip lighting and recessed shutters sit behind the waiting crew, outside the driving lane.
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(.16, 3, 3.5),
      new THREE.MeshStandardMaterial({ color: livery.secondary, roughness: .62, metalness: .35 }));
    shutter.position.set(-3.58, 1.52, 0);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(.18, .34, 3.5), trimMat);
    stripe.position.set(-3.56, 1.07, 0);
    const workLight = new THREE.Mesh(new THREE.BoxGeometry(5.9, .06, .12),
      new THREE.MeshBasicMaterial({ color: 0xdaf6ff, toneMapped: false }));
    workLight.position.set(0, 3.12, -1.6);
    bay.add(shutter, stripe, workLight);
    if (hasPitDivider(track, p)) {
      const wallBoard = new THREE.Mesh(new THREE.PlaneGeometry(4.6, .60), panel.material);
      wallBoard.position.set(stop.x + stop.rx * PIT_WALL_MID_LAT, stop.y + 1.16, stop.z + stop.rz * PIT_WALL_MID_LAT);
      wallBoard.rotation.y = Math.atan2(stop.tx, stop.tz) + Math.PI / 2;
      group.add(wallBoard);
    }
    const releaseLamp = new THREE.Mesh(new THREE.BoxGeometry(.28, .24, .38), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
    releaseLamp.position.set(3.25, 1.2, -1.65); bay.add(releaseLamp);
    const members: ImportedCharacter[] = [];
    const crewBay = { p, teamId: team.teamId, group: bay, members, releaseLamp };
    pitCrew.push(crewBay);
    group.add(bay);
    disposables.push(teamCrewRoof, teamCrewPost, colorMat, trimMat, station.geometry, stationMat, panelTexture, panel.geometry, panel.material, releaseLamp.geometry, releaseLamp.material);
    for (let crewIndex = 0; crewIndex < (reducedSceneDetail ? 2 : 4); crewIndex++) {
      const asset = (crewIndex + bayIndex) % 2 ? 'team-male-c' : 'team-female-a';
      void loadImportedCharacter(asset).then((character) => {
        if (group.userData.disposed) {
          disposeResources(character.root);
          character.mixer.stopAllAction();
          return;
        }
        character.root.scale.setScalar(.96 + .035 * ((bayIndex + crewIndex) % 4));
        character.root.position.set(crewIndex % 2 ? 1.9 : -1.9, .08, crewIndex < 2 ? 1.05 : -1.05);
        character.root.rotation.y = crewIndex < 2 ? Math.PI : 0;
        const helmetBand = new THREE.Mesh(new THREE.CylinderGeometry(.14, .145, .048, 10), colorMat);
        const headBone = character.root.getObjectByName('head');
        if (headBone) {
          helmetBand.position.set(0,.14,0);
          headBone.add(helmetBand);
          disposables.push(helmetBand.geometry);
        } else helmetBand.geometry.dispose();
        bay.add(character.root);
        members.push(character);
      }).catch(() => { /* Race simulation remains playable if an optional local character cannot load. */ });
    }
  }
  if (track.pitEnabled) {
    group.add(pitBoxGroup);

  } else {
    // The rally service bay is marked separately on the actual route.
    group.add(pitBoxGroup);
    pitBoxGroup.visible = false;
    teamCrewRoof.dispose();
    teamCrewPost.dispose();
  }

  // Prepare venue sponsor textures early so gantry & trackside signage can share them
  const venueSponsors = getSponsorsForVenue(sponsorTrackId ?? track.spec.id, seasonYear);
  const sponsorTexPool = venueSponsors.map((entry) => {
    const t = createSponsorBillboardTexture(entry);
    disposables.push(t);
    return t;
  });

  // 7. Start/Finish Gantry & Checkered Line & 5 Animated Start Lights (spans track + pit lane cleanly!)
  const startPt = samples[0];
  const startStyle = getVenueRules(track.spec.id).start;
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startPt.x, startPt.y, startPt.z);
  gantryGroup.rotation.y = Math.atan2(startPt.tx, startPt.tz);

  const gantryLeftX = startPt.width * 0.56; // local +X = -rx (track left)
  const rightPost = track.staticObstacles[1];
  const gantryRightX = -((rightPost.x - startPt.x) * startPt.rx + (rightPost.z - startPt.z) * startPt.rz);
  const gantryCenterX = (gantryLeftX + gantryRightX) * 0.5;
  const gantrySpanW = Math.abs(gantryLeftX - gantryRightX) + 1.0;

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.7 });
  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 7.6, 0.85), pillarMat);
  pillarL.position.set(gantryLeftX, 3.8, 0);
  const pillarR = pillarL.clone();
  pillarR.position.set(gantryRightX, 3.8, 0);
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(gantrySpanW, 1.35, 1.15), pillarMat);
  crossBeam.position.set(gantryCenterX, 6.9, 0);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(startPt.width * 1.04, 1.1, 1.2),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
  );
  banner.position.set(0, 6.95, 0);

  // Mount crisp Cruze Games Sponsor faces on BOTH sides of the Start/Finish Gantry
  const bridge = createGantryTexture(track.spec.name, venueSponsors[0], venue.trim);
  disposables.push(bridge);
  const gantrySponsorMat = new THREE.MeshStandardMaterial({
    map: bridge,
    roughness: 0.35,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: bridge,
    emissiveIntensity: isNight ? 0.72 : 0.22,
  });
  const gantryFaceFront = new THREE.Mesh(new THREE.PlaneGeometry(startPt.width * 0.96, 1.9), gantrySponsorMat);
  gantryFaceFront.position.set(0, 7.0, -0.64);
  gantryFaceFront.rotation.y = Math.PI;
  const gantryFaceBack = new THREE.Mesh(new THREE.PlaneGeometry(startPt.width * 0.96, 1.9), gantrySponsorMat);
  gantryFaceBack.position.set(0, 7.0, 0.64);
  gantryGroup.add(pillarL, pillarR, crossBeam, banner, gantryFaceFront, gantryFaceBack);
  disposables.push(gantrySponsorMat);
  if (startStyle !== 'gantry') {
    const postHeight = startStyle === 'tower' ? 4.9 : 3.05;
    for (const post of [pillarL, pillarR]) {
      post.scale.y = postHeight / 7.6;
      post.position.y = postHeight / 2;
    }
    crossBeam.visible = false;
    banner.visible = false;
    for (const [index, face] of [gantryFaceFront, gantryFaceBack].entries()) {
      face.scale.set(0.32, 0.58, 1);
      face.position.set(index ? gantryRightX + 0.25 : gantryLeftX - 0.25, postHeight - 0.42, face.position.z);
    }
  }

  const startStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(startPt.width * 0.96, 2.4),
    new THREE.MeshBasicMaterial({ map: textures.checkeredMap, transparent: true, opacity: 0.94, depthWrite: false })
  );
  startStrip.rotation.x = -Math.PI / 2;
  startStrip.position.y = 0.075;
  gantryGroup.add(startStrip);

  const startLights: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      emissive: 0xef4444,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), podMat);
    if (startStyle === 'tower') pod.position.set(gantryLeftX - 0.3, 1.1 + i * 0.54, -0.62);
    else if (startStyle === 'marshal') pod.position.set(gantryLeftX - 1.15 + i * 0.38, 2.2, -0.62);
    else pod.position.set(2.4 - i * 1.2, 5.75, -0.58);
    gantryGroup.add(pod);
    startLights.push(pod);
  }
  group.add(gantryGroup);

  // 8. Braking Distance Boards (150/100/50), Sharp Corner Chevrons & Rally Course Stakes
  const tex150 = createBrakingBoardTexture('150');
  const tex100 = createBrakingBoardTexture('100');
  const tex50 = createBrakingBoardTexture('50');
  disposables.push(tex150, tex100, tex50);

  let lastCornerMarkerIdx = -40;
  for (let i = 10; i < n - 10; i++) {
    const s = samples[i];
    if (Math.abs(s.curvature) > 0.0145 && i - lastCornerMarkerIdx > 24) {
      lastCornerMarkerIdx = i;
      const offsets: Array<[number, THREE.CanvasTexture]> = [
        [14, tex150],
        [9, tex100],
        [5, tex50],
      ];
      for (const [backSteps, tex] of offsets) {
        const bPt = samples[(i - backSteps + n) % n];
        let bSide = s.curvature > 0 ? -1 : 1;
        if (bSide === 1 && isPitOpeningOnRightSide(track, bPt.s)) bSide = -1;
        const bx = bPt.x + bPt.rx * bSide * (bPt.width * 0.5 + 2.5);
        const bz = bPt.z + bPt.rz * bSide * (bPt.width * 0.5 + 2.5);
        if (isClearOfPit(bx, bz, 6.8)) {
          placeSignBoard(bx, bPt.y, bz, Math.atan2(bPt.tx, bPt.tz) + Math.PI, 1.65, 1.65, tex, 1.75);
        }
      }

      let outerSide = s.curvature > 0 ? -1 : 1;
      const apexPt = samples[(i + 4) % n];
      if (outerSide === 1 && isPitOpeningOnRightSide(track, apexPt.s)) outerSide = -1;
      const ax = apexPt.x + apexPt.rx * outerSide * (apexPt.width * 0.5 + 3.2);
      const az = apexPt.z + apexPt.rz * outerSide * (apexPt.width * 0.5 + 3.2);
      if (isClearOfPit(ax, az, 6.8)) {
        placeSignBoard(ax, apexPt.y, az, Math.atan2(apexPt.tx, apexPt.tz) + Math.PI, 3.8, 1.7, textures.chevronMap, 1.95);
      }
    }
  }

  // 8b. Surface Transition Rumble Strips & Advance Surface Signs (asphalt <-> loose)
  const transStripMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.surfaceTransitionMap,
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  disposables.push(transStripMat);

  const surfaceSignLabels: Record<SurfaceType, 'GRAVEL AHEAD' | 'RED CLAY AHEAD' | 'WET MUD AHEAD' | 'ASPHALT AHEAD'> = {
    asphalt: 'ASPHALT AHEAD',
    dirt: 'RED CLAY AHEAD',
    gravel: 'GRAVEL AHEAD',
    mud: 'WET MUD AHEAD',
  };

  for (let i = 0; i < n; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % n];
    if (s0.surface !== s1.surface) {
      const stripGeo = new THREE.PlaneGeometry(s1.width * 1.02, 5.2);
      stripGeo.rotateX(-Math.PI / 2);
      const strip = new THREE.Mesh(stripGeo, transStripMat);
      strip.position.set(s1.x, s1.y + 0.068, s1.z);
      strip.rotation.y = Math.atan2(s1.tx, s1.tz);
      strip.rotation.z = -s1.banking;
      group.add(strip);
      disposables.push(stripGeo);

      const advIdx = (i - 14 + n) % n;
      const advPt = samples[advIdx];
      let signSide = isPitOpeningOnRightSide(track, advPt.s) ? -1 : 1;
      let sx = advPt.x + advPt.rx * signSide * (advPt.width * 0.5 + 2.6);
      let sz = advPt.z + advPt.rz * signSide * (advPt.width * 0.5 + 2.6);
      if (!isClearOfPit(sx, sz, 7.0)) {
        signSide = -1;
        sx = advPt.x - advPt.rx * (advPt.width * 0.5 + 2.6);
        sz = advPt.z - advPt.rz * (advPt.width * 0.5 + 2.6);
      }
      placeSignBoard(
        sx,
        advPt.y,
        sz,
        Math.atan2(advPt.tx, advPt.tz) + Math.PI,
        3.2,
        1.9,
        createSurfaceAdvanceSignTexture(surfaceSignLabels[s1.surface]),
        2.3
      );
    }
  }

  // Course Stakes / Reflective Edge Markers along loose sections & night turns (clear of pit corridor!)
  const stakeGeo = new THREE.BoxGeometry(0.16, 1.15, 0.16);
  const stakeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: isNight ? 0xf59e0b : 0x000000,
    emissiveIntensity: isNight ? 0.65 : 0,
    roughness: 0.4,
  });
  const stakeTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < n; i += 3) {
    const s = samples[i];
    if (s.surface !== 'asphalt' || Math.abs(s.curvature) > 0.008 || isNight) {
      for (const side of [-1, 1]) {
        if (side === 1 && isPitOpeningOnRightSide(track, s.s)) continue;
        const offset = s.width * 0.5 + 1.4;
        const wx = s.x + s.rx * side * offset;
        const wz = s.z + s.rz * side * offset;
        if (!isClearOfPit(wx, wz, 6.8)) continue;
        dummy.position.set(wx, s.y + 0.55, wz);
        dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stakeTransforms.push(dummy.matrix.clone());
      }
    }
  }
  if (stakeTransforms.length > 0) {
    const stakes = new THREE.InstancedMesh(stakeGeo, stakeMat, stakeTransforms.length);
    stakeTransforms.forEach((m, idx) => stakes.setMatrixAt(idx, m));
    stakes.instanceMatrix.needsUpdate = true;
    stakes.computeBoundingSphere();
    group.add(stakes);
  }
  disposables.push(stakeGeo, stakeMat);

  // 9. The rail follows the same edge as the collision boundary.
  addGroundedBarriers(group, track, startStyle === 'marshal', venue.trim);
  addBarrierAdvertising(group, track, venueSponsors, reducedSceneDetail, disposables);
  addTracksideVerge(group, track, venue, groundAt, reducedSceneDetail, rallyFinishS);

  // 10. Official Cruze Games Storefront Sponsor Billboards (facing approaching drivers + double-sided!)
  const digitalBoards: Array<{ material: THREE.MeshStandardMaterial; offset: number }> = [];
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512; screenCanvas.height = 256;
  const screenContext = screenCanvas.getContext('2d');
  screenContext?.scale(2, 2);
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  disposables.push(screenTexture);
  let screenSlot = -1;
  let screenStatus = '';
  billboardSites(track, rallyFinishS).forEach(({ x: bx, z: bz, yaw }, idx) => {
    const tex = sponsorTexPool[idx % sponsorTexPool.length];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.6 });
    const faceMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.35,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: isNight ? 0.72 : 0.2,
    });
    if (idx % 3 === 0) digitalBoards.push({ material: faceMat, offset: idx });
    const bbGroup = new THREE.Group();
    bbGroup.position.set(bx, groundAt(bx, bz), bz);
    bbGroup.rotation.y = yaw;
    bbGroup.name = 'Trackside billboard';
    const panel = new THREE.Mesh(new THREE.BoxGeometry(9.8, 4.9, 0.35), frameMat);
    panel.position.y = 4.25;
    const faceFront = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 4.5), faceMat);
    faceFront.position.set(0, 4.25, 0.19);
    const faceBack = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 4.5), faceMat);
    faceBack.position.set(0, 4.25, -0.19);
    faceBack.rotation.y = Math.PI;
    bbGroup.add(panel, faceFront, faceBack);
    for (const side of [-3.6, 3.6]) {
      const foot = groundAt(bx + side * Math.cos(yaw), bz - side * Math.sin(yaw)) - bbGroup.position.y - .15;
      const height = Math.max(.2, 4.25 - foot);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(.18, .22, height, 8), frameMat);
      leg.position.set(side, foot + height / 2, 0);
      bbGroup.add(leg);
    }
    group.add(bbGroup);
    disposables.push(frameMat, faceMat);
  });

  // Divider sponsorship is painted directly on the physical wall by addBarrierAdvertising.

  // Grounded stands have structural frames, aisles and seated fans. Spectators are batched.
  const standTierMat = new THREE.MeshStandardMaterial({ color: 0x8c9399, roughness: .94 });
  const standFrameMat = new THREE.MeshStandardMaterial({ color: 0x37414a, roughness: .58, metalness: .35 });
  const standSeatMat = new THREE.MeshStandardMaterial({ color: venue.trim, roughness: .72 });
  const crowdMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92 });
  const palette = [...pitTeams.map(team => new THREE.Color(getLiveryById(team.liveryId).primary).getHex()), 0xc13c42, 0xf59e0b, 0x3086aa, 0x277658, 0xeeeeed, 0x503967, 0x263648];
  const skinTones = [0xddaa84, 0xab7854, 0x8a593e, 0x60402f, 0xe6bd9e];
  const seats: Array<{ position: THREE.Vector3; yaw: number; color: number; skin: number; size: number }> = [];
  const standFractions = rallyFinishS !== undefined ? [0, rallyFinishS] : getVenueRules(track.spec.id).access === 'closed' && !reducedSceneDetail ? [0, .28, .63] : [0, .53];
  const addStandPart = (stand: THREE.Group, width: number, height: number, length: number,
    x: number, y: number, z: number, material: THREE.Material) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
    part.position.set(x, y, z);
    stand.add(part);
    disposables.push(part.geometry);
  };
  standFractions.forEach((fraction, index) => {
    const point = getInterpolatedTrackPoint(track, fraction);
    const offset = point.width / 2 + 14;
    const x = point.x - point.rx * offset;
    const z = point.z - point.rz * offset;
    if (!isClearOfPit(x, z, 10)) return;
    const stand = new THREE.Group();
    stand.position.set(x, groundAt(x, z) - .3, z);
    stand.rotation.y = point.yaw;
    const length = index === 0 ? 48 : 22;
    const rows = index === 0 ? 5 : 3;
    const depth = 1.6 * rows;
    for (let row = 0; row < rows; row++) {
      const height = .85 + row * .65;
      addStandPart(stand, 1.6, height + .65, length, row * 1.6, (height - .65) / 2, 0, standTierMat);
      for (const section of [-1, 1]) {
        addStandPart(stand, .55, .18, length * .455, row * 1.6 + .25, height + .12, section * length * .255, standSeatMat);
      }
      for (let along = -length / 2 + 1; along < length / 2 - 1; along += reducedSceneDetail ? 2.1 : 1.24) {
        if (Math.abs(along) < 1.35 || (Math.round(along * 7) + row * 13) % 6 === 0) continue;
        const i = seats.length;
        stand.updateMatrix();
        const position = new THREE.Vector3(row * 1.6 + .25, height + .18, along).applyMatrix4(stand.matrix);
        seats.push({ position, yaw: point.yaw - Math.PI / 2, color: index === 0 && row === rows - 1 ? [0x101425, 0xfaf2df, 0x984768][i % 3] : palette[Math.floor(i / 4) % palette.length],
          skin: skinTones[i % skinTones.length], size: .86 + (i % 7) * .04 });
      }
    }
    const frameHeight = rows * .65 + 3.6;
    addStandPart(stand, .16, .12, length, -.77, 1.68, 0, standFrameMat);
    for (const end of [-1, 1]) {
      addStandPart(stand, .18, frameHeight + 1.5, .2, depth - 1, (frameHeight - 1.5) / 2, end * length * .46, standFrameMat);
    }
    if (index === 0) {
      stand.name = 'Paddock Club and guest terrace';
      const canvas = document.createElement('canvas');
      canvas.width = 2048; canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#10182b'; ctx.fillRect(0, 0, 2048, 64);
      ctx.fillStyle = '#f7d395'; ctx.font = 'bold 42px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('VIP GUESTS                  CRUZE   /   PADDOCK CLUB                  VIP GUESTS', 1024, 48);
      const fascia = new THREE.CanvasTexture(canvas);
      fascia.colorSpace = THREE.SRGBColorSpace;
      const club = new THREE.MeshBasicMaterial({ map: fascia });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(length + 2, 1.35), club);
      panel.position.set(-1.06, frameHeight - .5, 0);
      panel.rotation.y = -Math.PI / 2;
      stand.add(panel);
      disposables.push(fascia, club, panel.geometry);
      addStandPart(stand, .08, .09, length, depth - 2.65, frameHeight - 1.85, 0, standFrameMat);
      addStandPart(stand, depth + 1.6, .24, length + 2, depth / 2 - 1.05, frameHeight, 0, standFrameMat);
      addStandPart(stand, .16, .85, length + 2, -.95, frameHeight - .38, 0, standSeatMat);
      addStandPart(stand, .12, 1.8, length, depth - 1, frameHeight - 1, 0, standFrameMat);
    }
    group.add(stand);
  });
  // One shared face texture keeps the entire seated crowd in one head draw call.
  const faces = document.createElement('canvas');
  faces.width = 128; faces.height = 64;
  const ink = faces.getContext('2d')!;
  ink.fillStyle = '#ffffff'; ink.fillRect(0, 0, 128, 64);
  ink.fillStyle = '#372827';
  for (const x of [25, 38]) { ink.beginPath(); ink.ellipse(x, 30, 2.2, 2.7, 0, 0, 2*Math.PI); ink.fill(); }
  ink.beginPath(); ink.arc(32, 37, 5, .2, Math.PI - .2); ink.stroke();
  const faceTexture = new THREE.CanvasTexture(faces); faceTexture.colorSpace = THREE.SRGBColorSpace;
  const faceMaterial = new THREE.MeshStandardMaterial({map:faceTexture});
  disposables.push(faceTexture, faceMaterial);
  for (const [geometry, lift, head] of [
    [new THREE.CapsuleGeometry(.22, .38, 2, 5), .34, false],
    [new THREE.SphereGeometry(.15, 6, 5), .83, true],
    [new THREE.CylinderGeometry(.16, .17, .1, 7), .957, false],
    [new THREE.BoxGeometry(.46, .085, .32), .52, false],
    [new THREE.BoxGeometry(.34, .23, .38), .11, false],
  ] as const) {
    const crowd = new THREE.InstancedMesh(geometry, head ? faceMaterial : crowdMaterial, seats.length);
    seats.forEach(({ position, yaw, color, skin, size }, index) => {
      dummy.position.copy(position).setY(position.y + lift * size);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(size, size, size);
      dummy.updateMatrix();
      crowd.setMatrixAt(index, dummy.matrix);
      crowd.setColorAt(index, new THREE.Color(head ? skin : color));
    });
    crowd.computeBoundingSphere();
    group.add(crowd);
    disposables.push(geometry);
  }
  disposables.push(standTierMat, standFrameMat, standSeatMat, crowdMaterial);

  const cheeringSpectators: THREE.Group[] = [];
  for (let i = 0; i < (reducedSceneDetail ? 4 : 8); i++) {
    const fan = new THREE.Group();
    const shirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.2, 0.9, 7),
      new THREE.MeshStandardMaterial({ color: palette[i % palette.length], roughness: 0.75 })
    );
    shirt.position.y = 0.65;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 8, 8),
      new THREE.MeshStandardMaterial({ color: skinTones[i % skinTones.length], map: faceTexture, roughness: 0.7 })
    );
    head.position.y = 1.28;
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.55, 0.12),
      new THREE.MeshStandardMaterial({ color: palette[(i + 2) % palette.length], roughness: 0.7 })
    );
    arm.position.set(0.26, 1.15, 0);
    fan.add(shirt, head, arm);
    if (i % 2 === 0) {
      const flag = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.80,5), standFrameMat);
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(.52,.28,.025), shirt.material);
      flag.position.set(.28,1.36,0);
      cloth.position.set(.25,.24,0);
      flag.add(pole,cloth); fan.add(flag);
      fan.userData.flag = flag;
      disposables.push(pole.geometry, cloth.geometry);
    }
    const along = -22 + i * 6.2;
    const x = startPt.x - startPt.rx * 12 + startPt.tx * along;
    const z = startPt.z - startPt.rz * 12 + startPt.tz * along;
    if (!isClearOfPit(x, z, 7)) continue;
    fan.position.set(x, groundAt(x, z) - .1, z);
    fan.userData.baseY = fan.position.y;
    group.add(fan);
    cheeringSpectators.push(fan);
  }

  // 12. Venue-Specific Scenic Landmarks
  if (track.spec.id === 'ngong_ridge') {
    const mastGeometry = new THREE.CylinderGeometry(0.35, 0.9, 22, 8);
    const bladeGeometry = new THREE.BoxGeometry(0.55, 9.4, 0.24);
    const hubGeometry = new THREE.SphereGeometry(1.1, 10, 6);
    const paint = new THREE.MeshStandardMaterial({ color: 0xe8eeeb, roughness: 0.71 });
    const bladePaint = new THREE.MeshStandardMaterial({ color: 0xcad7dd, roughness: 0.75 });
    for (const [index, fraction] of [0.39, 0.46, 0.53, 0.6, 0.66].entries()) {
      const point = getInterpolatedTrackPoint(track, fraction);
      const x = point.x + point.rx * 43;
      const z = point.z + point.rz * 43;
      const y = groundAt(x, z) - .15;
      const turbine = new THREE.Group();
      turbine.position.set(x, y, z);
      turbine.rotation.y = 0.55;
      const mast = new THREE.Mesh(mastGeometry, paint);
      mast.position.y = 11;
      const rotor = new THREE.Group();
      rotor.position.set(0, 21, 0.9);
      rotor.rotation.z = index * 0.42;
      rotor.add(new THREE.Mesh(hubGeometry, paint));
      for (let blade = 0; blade < 3; blade++) {
        const arm = new THREE.Group();
        arm.rotation.z = blade * Math.PI * 2 / 3;
        const mesh = new THREE.Mesh(bladeGeometry, bladePaint);
        mesh.position.y = 5.5;
        arm.add(mesh);
        rotor.add(arm);
      }
      turbine.add(mast, rotor);
      group.add(turbine);
    }
    disposables.push(mastGeometry, bladeGeometry, hubGeometry, paint, bladePaint);
  } else if (track.spec.id === 'maputo_harbor') {
    const geometry = new THREE.BoxGeometry(11.8, 2.7, 2.5);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.14 });
    const containers = new THREE.InstancedMesh(geometry, material, 30);
    const dummy = new THREE.Object3D();
    const containerColors = [0x27495a, 0x963d29, 0x3e6b60, 0xa67929, 0x6e7a88];
    for (let i = 0; i < containers.count; i++) {
      const row = Math.floor(i / 6);
      const point = getInterpolatedTrackPoint(track, 0.22 + row * 0.027);
      const lateral = point.width * 0.5 + 17 + Math.floor((i % 6) / 2) * 3.2;
      const x = point.x - point.rx * lateral;
      const z = point.z - point.rz * lateral;
      dummy.position.set(x, groundAt(x, z) + 1.19 + (i % 2) * 2.7, z);
      dummy.rotation.y = point.yaw + Math.PI / 2;
      dummy.updateMatrix();
      containers.setMatrixAt(i, dummy.matrix);
      containers.setColorAt(i, tint.setHex(containerColors[(i + row) % containerColors.length]));
    }
    containers.computeBoundingSphere();
    group.add(containers);
    disposables.push(geometry, material);
  }
  const floodlightPools: THREE.PointLight[] = [];
  if (isNight || light === 'cycle') {
    const towerPoleGeo = new THREE.CylinderGeometry(0.25, 0.4, 16, 8);
    const towerHeadGeo = new THREE.BoxGeometry(3.2, 1.1, 0.8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const towerIndices = reducedSceneDetail ? [0, 140, 280] : [0, 70, 140, 210, 280, 350];
    towerIndices.forEach((sIdx, idx) => {
      const s = samples[sIdx % n];
      const px = s.x - s.rx * (s.width * 0.5 + 11);
      const pz = s.z - s.rz * (s.width * 0.5 + 11);
      if (!isClearOfPit(px, pz, 8)) return;
      const py = groundAt(px, pz) - .18;
      const pole = new THREE.Mesh(towerPoleGeo, poleMat);
      pole.position.set(px, py + 8, pz);
      const head = new THREE.Mesh(towerHeadGeo, lampMat);
      head.position.set(px, py + 16, pz);
      head.lookAt(s.x, s.y, s.z);
      group.add(pole, head);

      if (idx < (reducedSceneDetail ? 2 : 4)) {
        const ptLight = new THREE.PointLight(0xffe4b5, isSoftwareGl ? 18 : 26, 105, 1.35);
        ptLight.position.set(px, py + 14.5, pz);
        group.add(ptLight);
        floodlightPools.push(ptLight);
      }
    });
    disposables.push(towerPoleGeo, towerHeadGeo, poleMat, lampMat);
  }

  if (track.spec.id === 'dune_basin' || track.spec.id === 'kalahari_flats' || track.spec.id === 'serengeti_circuit') {
    const isKalahari = track.spec.id === 'kalahari_flats';
    const isSerengeti = track.spec.id === 'serengeti_circuit';
    const mesaGeo = new THREE.DodecahedronGeometry(6.5, 0);
    const mesaMat = new THREE.MeshStandardMaterial({
      color: isKalahari ? 0xa34828 : isSerengeti ? 0x78716c : 0xb47b47,
      roughness: 0.94,
      metalness: 0.04,
    });
    const mesaCount = reducedSceneDetail ? 20 : 38;
    const mesas = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaCount);
    for (let i = 0; i < mesaCount; i++) {
      const s = samples[(i * 11) % n];
      const sideDir = i % 2 === 0 ? 1 : -1;
      const side = sideDir * (s.width * 0.5 + 24 + (i % 4) * 9);
      const rx = s.x + s.rx * side;
      const rz = s.z + s.rz * side;
      if (!isClearOfPit(rx, rz, 14)) {
        dummy.position.set(0, -999, 0);
      } else {
        const sc = 0.9 + (i % 4) * 0.45;
        dummy.position.set(rx, 0, rz);
        dummy.rotation.set(i * 0.25, i * 0.9, 0);
        dummy.scale.set(sc * 1.7, sc * 0.85, sc * 1.35);
        groundInstance(dummy, mesaGeo, groundAt(rx, rz), sc * .8);
      }
      dummy.updateMatrix();
      mesas.setMatrixAt(i, dummy.matrix);
    }
    mesas.instanceMatrix.needsUpdate = true;
    mesas.computeBoundingSphere();
    group.add(mesas);

    const palmTrunkGeo = new THREE.CylinderGeometry(0.2, 0.36, 6.2, 6);
    const palmCrownGeo = new THREE.ConeGeometry(isKalahari || isSerengeti ? 3.8 : 2.8, isKalahari || isSerengeti ? 1.1 : 1.8, 7);
    const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4c35, roughness: 0.92 });
    const palmCrownMat = new THREE.MeshStandardMaterial({
      color: isKalahari ? 0x5c6b2f : isSerengeti ? 0x4d7c2b : 0x3b7a38,
      roughness: 0.84,
    });
    const palmCount = reducedSceneDetail ? 18 : 36;
    const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmCount);
    const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, palmCount);
    for (let i = 0; i < palmCount; i++) {
      const s = samples[(i * 12 + 5) % n];
      const side = i % 2 === 0 ? -1 : 1;
      const dist = s.width * 0.5 + 16 + (i % 5) * 4.5;
      const px = s.x + s.rx * side * dist;
      const pz = s.z + s.rz * side * dist;
      if (!isClearOfPit(px, pz, 11)) {
        dummy.position.set(0, -999, 0);
        dummy.updateMatrix();
        palmTrunks.setMatrixAt(i, dummy.matrix);
        palmCrowns.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const py = groundAt(px, pz) - .18;
      const sc = 0.85 + (i % 3) * 0.16;
      dummy.position.set(px, py + 3.0 * sc, pz);
      dummy.rotation.set(0.08 * (i % 2 === 0 ? 1 : -1), i * 1.2, 0.06);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      palmTrunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 6.0 * sc, pz);
      dummy.rotation.set(0, i * 1.2, 0);
      dummy.scale.set(sc * 1.2, sc * 0.9, sc * 1.2);
      dummy.updateMatrix();
      palmCrowns.setMatrixAt(i, dummy.matrix);
    }
    palmTrunks.instanceMatrix.needsUpdate = true;
    palmCrowns.instanceMatrix.needsUpdate = true;
    palmTrunks.computeBoundingSphere();
    palmCrowns.computeBoundingSphere();
    group.add(palmTrunks, palmCrowns);
    disposables.push(mesaGeo, mesaMat, palmTrunkGeo, palmCrownGeo, palmTrunkMat, palmCrownMat);
  } else if (track.spec.id === 'rift_valley' || track.spec.id === 'kilimanjaro_pass' || track.spec.id === 'nordic_timber') {
    const isKili = track.spec.id === 'kilimanjaro_pass' || track.spec.id === 'nordic_timber';
    const isNordic = track.spec.id === 'nordic_timber';
    const rockGeo = new THREE.DodecahedronGeometry(4.2, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: isNordic ? 0x475569 : isKili ? 0x3f434a : 0x57534e,
      roughness: 0.92,
      metalness: 0.05,
    });
    const rockCount = reducedSceneDetail ? 30 : 58;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const s = samples[(i * 7) % n];
      const side = (i % 2 === 0 ? 1 : -1) * (s.width * 0.5 + 17 + (i % 5) * 6);
      const rx = s.x + s.rx * side;
      const rz = s.z + s.rz * side;
      if (!isClearOfPit(rx, rz, 12)) {
        dummy.position.set(0, -999, 0);
      } else {
        dummy.position.set(rx, 0, rz);
        dummy.rotation.set(i * 0.4, i * 1.1, i * 0.3);
        const sc = 0.75 + (i % 4) * 0.5;
        dummy.scale.set(sc * 1.4, sc * 1.1, sc * 1.2);
        groundInstance(dummy, rockGeo, groundAt(rx, rz), sc * .6);
      }
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    group.add(rocks);
    disposables.push(rockGeo, rockMat);

    if (isKili) {
      const pineTrunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 4.8, 6);
      const pineCrownGeo = new THREE.ConeGeometry(2.4, 5.4, 7);
      const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
      const pineCrownMat = new THREE.MeshStandardMaterial({ color: isNordic ? 0x163820 : 0x1e4620, roughness: 0.85 });
      const pineCount = reducedSceneDetail ? (isNordic ? 42 : 28) : isNordic ? 82 : 56;
      const pTrunks = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pineCount);
      const pCrowns = new THREE.InstancedMesh(pineCrownGeo, pineCrownMat, pineCount);
      for (let i = 0; i < pineCount; i++) {
        const s = samples[(i * 5 + 3) % n];
        const side = i % 2 === 0 ? 1 : -1;
        const dist = s.width * 0.5 + 16 + (i % 5) * 5;
        const tx = s.x + s.rx * side * dist;
        const tz = s.z + s.rz * side * dist;
        if (!isClearOfPit(tx, tz, 11)) {
          dummy.position.set(0, -999, 0);
          dummy.updateMatrix();
          pTrunks.setMatrixAt(i, dummy.matrix);
          pCrowns.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const ty = groundAt(tx, tz) - .15;
        const sc = 0.9 + (i % 4) * 0.2;
        dummy.position.set(tx, ty + 2.4 * sc, tz);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        pTrunks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, ty + 6.1 * sc, tz);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        pCrowns.setMatrixAt(i, dummy.matrix);
      }
      pTrunks.instanceMatrix.needsUpdate = true;
      pCrowns.instanceMatrix.needsUpdate = true;
      pTrunks.computeBoundingSphere();
      pCrowns.computeBoundingSphere();
      group.add(pTrunks, pCrowns);
      disposables.push(pineTrunkGeo, pineCrownGeo, pineTrunkMat, pineCrownMat);
    }
  } else if (track.spec.id === 'atlantic_coast') {
    // Skeleton Coast GP: coastal granite boulders + windswept dunes & lighthouse tower
    const boulderGeo = new THREE.DodecahedronGeometry(3.8, 0);
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x7c6f64, roughness: 0.94, metalness: 0.05 });
    const boulderCount = reducedSceneDetail ? 28 : 52;
    const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCount);
    for (let i = 0; i < boulderCount; i++) {
      const s = samples[(i * 8) % n];
      const side = (i % 2 === 0 ? 1 : -1) * (s.width * 0.5 + 16 + (i % 4) * 6);
      const rx = s.x + s.rx * side;
      const rz = s.z + s.rz * side;
      if (rx < -220 || !isClearOfPit(rx, rz, 12)) {
        dummy.position.set(0, -999, 0);
      } else {
        dummy.position.set(rx, 0, rz);
        dummy.rotation.set(i * 0.3, i * 1.1, i * 0.2);
        const sc = 0.8 + (i % 4) * 0.45;
        dummy.scale.set(sc * 1.5, sc * 0.85, sc * 1.2);
        groundInstance(dummy, boulderGeo, groundAt(rx, rz), sc * .55);
      }
      dummy.updateMatrix();
      boulders.setMatrixAt(i, dummy.matrix);
    }
    boulders.instanceMatrix.needsUpdate = true;
    boulders.computeBoundingSphere();
    group.add(boulders);
    disposables.push(boulderGeo, boulderMat);

    // Coastal Lighthouse Landmark west of the seawall
    const lhTower = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.5, 22, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 })
    );
    lhTower.position.set(-258, 10, -45);
    const lhBand = new THREE.Mesh(
      new THREE.CylinderGeometry(1.85, 2.05, 4.5, 12),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 })
    );
    lhBand.position.set(-258, 14, -45);
    const lhBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    lhBeacon.position.set(-258, 22.2, -45);
    group.add(lhTower, lhBand, lhBeacon);
  } else {
    // Lake Victoria GP: Acacia / Palm groves + shoreline boulders
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 5.2, 7);
    const canopyGeo = new THREE.ConeGeometry(3.4, 2.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2f6b32, roughness: 0.85 });
    const treeCount = reducedSceneDetail ? 34 : 68;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    for (let i = 0; i < treeCount; i++) {
      const s = samples[(i * 6) % n];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = s.width * 0.5 + 16 + (i % 6) * 5.5;
      const tx = s.x + s.rx * side * dist;
      const tz = s.z + s.rz * side * dist;
      if (tx < -220 || !isClearOfPit(tx, tz, 11)) {
        dummy.position.set(0, -999, 0);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopies.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const ty = groundAt(tx, tz) - .15;
      const sc = 0.85 + (i % 4) * 0.14;
      dummy.position.set(tx, ty + 2.5 * sc, tz);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, ty + 5.2 * sc, tz);
      dummy.scale.set(sc * 1.15, sc, sc * 1.15);
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopies.computeBoundingSphere();
    group.add(trunks, canopies);
    disposables.push(trunkGeo, canopyGeo, trunkMat, canopyMat);
  }

  // A few CC0 Kenney nature props break up repeated procedural scenery without bloating mobile scenes.
  const treeAsset = venue.skyline === 'dunes' || venue.skyline === 'islands' || venue.skyline === 'breakwater'
    ? 'kenney-tree-palm' : venue.skyline === 'summit' || venue.skyline === 'pines' ? 'kenney-tree-pine' : 'kenney-tree-oak';
  const natureAssets = Array.from({ length: reducedSceneDetail ? 6 : 15 }, (_, index) =>
    index % 3 === 1 || venue.skyline === 'mesas' ? index % 2 ? 'kenney-rock-large' : 'kenney-rock-medium' : treeAsset);

  natureAssets.forEach((assetName, index) => {
    const sample = samples[Math.floor(((index + 1) * n) / (natureAssets.length + 1)) % n];
    const side = index % 2 === 0 ? -1 : 1;
    const offset = sample.width * .5 + 15 + (index % 3) * 7;
    const x = sample.x + sample.rx * side * offset;
    const z = sample.z + sample.rz * side * offset;
    if (!isClearOfPit(x, z, 11)) return;
    void loadImportedModel(assetName).then((prop) => {
      if (group.userData.disposed) {
        disposeResources(prop);
        return;
      }
      const scale = assetName.includes('rock') ? .9 + (index % 3) * .18 : 1.6 + (index % 3) * .22;
      prop.position.set(x, groundAt(x, z), z);
      prop.rotation.y = index * 1.71;
      prop.scale.setScalar(scale);
      prop.traverse((object) => { if (object instanceof THREE.Mesh) { object.castShadow = !reducedSceneDetail; object.receiveShadow = true; } });
      group.add(prop);
    }).catch(() => { /* Procedural scenery remains the fallback if optional CC0 art is unavailable. */ });
  });

  // Small, distinct trackside destinations replace evenly repeated scenery along the route.
  const landmarks = [
    { s: .11, asset: 'kenney-timing-radar', side: 1, offset: 19, height: 3.6 },
    { s: .34, asset: venue.skyline === 'breakwater' || venue.skyline === 'dunes' ? 'kenney-industrial-tank' : 'kenney-building-house',
      side: -1, offset: 31, height: 6 },
    { s: .61, asset: venue.skyline === 'pines' || venue.skyline === 'summit' ? 'kenney-building-tower' : 'kenney-building-house',
      side: 1, offset: 42, height: 7.5 },
    { s: .67, asset: 'kenney-building-house', side: 1, offset: 46, height: 4.5 },
  ];
  for (const landmark of (reducedSceneDetail ? landmarks.slice(0, 3) : landmarks)) {
    if (rallyFinishS !== undefined && landmark.s >= rallyFinishS) continue;
    const point = getInterpolatedTrackPoint(track, landmark.s);
    const distance = point.width / 2 + landmark.offset;
    const x = point.x + point.rx * landmark.side * distance;
    const z = point.z + point.rz * landmark.side * distance;
    const road = projectOntoTrack(track, x, z);
    if (!isClearOfPit(x, z, 14) || road.absLateral < road.halfWidth + 13) continue;
    void loadImportedModel(landmark.asset).then((model) => {
      if (group.userData.disposed) {
        disposeResources(model);
        return;
      }
      const bounds = new THREE.Box3().setFromObject(model);
      const scale = landmark.height / Math.max(.1, bounds.max.y - bounds.min.y);
      model.scale.setScalar(scale);
      model.position.set(x, groundAt(x, z) - bounds.min.y * scale - .35, z);
      model.rotation.y = point.yaw + landmark.side * Math.PI / 2;
      group.add(model);
    }).catch(() => { /* Scenery remains usable while optional art is unavailable. */ });
  }

  const eventActors: TrackSceneObjects['eventActors'] = [];
  addVenueDistricts(group, track, venue, groundAt, isClearOfPit, reducedSceneDetail, rallyFinishS, teamSession);
  const actorSpots = [{ s: .007, marshal: true }, { s: rallyFinishS ?? .016, marshal: false }];
  if (!reducedSceneDetail) actorSpots.push({ s: .008, marshal: false });
  actorSpots.forEach(({ s, marshal }, index) => {
    const point = getInterpolatedTrackPoint(track, s);
    const side = index === 0 ? -1 : 1;
    const distance = point.width * .5 + 7 + index * .6;
    const x = point.x + point.rx * side * distance;
    const z = point.z + point.rz * side * distance;
    if (!isClearOfPit(x, z, 4)) return;
    void loadImportedCharacter(marshal ? 'quaternius-marshal' : 'quaternius-spectator').then((character) => {
      if (group.userData.disposed) {
        character.mixer.stopAllAction();
        disposeResources(character.root);
        return;
      }
      const bounds = new THREE.Box3().setFromObject(character.root);
      const height = Math.max(.1, bounds.max.y - bounds.min.y);
      const scale = (marshal ? 1.82 : 1.71 + index * .035) / height;
      character.root.position.set(x, groundAt(x, z) - bounds.min.y * scale, z);
      character.root.rotation.y = point.yaw + side * Math.PI / 2;
      character.root.scale.setScalar(scale);
      group.add(character.root);
      eventActors.push({ character, marshal });
    }).catch(() => { /* The existing grandstand crowd remains visible. */ });
  });

  return {
    group,
    contactHeightAt: (x, z, roadIndex, pitProgress) => {
      const road = sampleRibbon(roadContactVerts, roadIndex, x, z, true) ??
        sampleRibbon(shoulderVerts, roadIndex, x, z, true);
      const pit = pitProgress === undefined ? undefined
        : sampleRibbon(pitVerts, Math.floor(pitProgress * (pSamples.length - 1)), x, z, false);
      if (pit !== undefined) return Math.max(pit, road ?? pit);
      return road ?? groundAt(x, z);
    },
    startLights,
    cheeringSpectators,
    eventActors,
    pitCrew,
    pitReleaseLamp,
    pitBoxHighlight,
    racingLineMesh,
    floodlightPools,
    centerSky: (position) => sky.position.copy(position),
    updateScreens: (seconds, status) => {
      const slot = Math.floor(seconds / 5);
      if (slot === screenSlot && screenStatus === status) return;
      screenSlot = slot; screenStatus = status;
      if (screenContext) {
        screenContext.fillStyle = '#081426'; screenContext.fillRect(0, 0, 256, 128);
        screenContext.fillStyle = '#ffc75e'; screenContext.font = 'bold 15px sans-serif';
        screenContext.fillText('DIRT FORMULA  /  LIVE', 14, 32);
        screenContext.fillStyle = '#effbff'; screenContext.font = 'bold 29px sans-serif';
        screenContext.fillText(status, 14, 79, 228);
        screenContext.fillStyle = '#'+venue.trim.toString(16).padStart(6, '0');
        screenContext.fillRect(0, 94, 256, 34);
        screenContext.fillStyle = '#081426';
        screenContext.font = '900 16px sans-serif';
        screenContext.fillText(track.spec.name.toUpperCase(), 14, 117, 228);
        screenTexture.needsUpdate = true;
      }
      digitalBoards.forEach(({ material, offset }) => {
        const image = screenContext && slot % 3 === 0 ? screenTexture : sponsorTexPool[(slot + offset) % sponsorTexPool.length];
        material.map = image;
        material.emissiveMap = image;
      });
    },
    setAtmosphereMood: (wetness, raining, snowing, dusting, sunset, darkness, venueLight) => {
      surfaceMaterials.asphalt.roughness = THREE.MathUtils.lerp(0.72, 0.26, wetness);
      surfaceMaterials.dirt.roughness = THREE.MathUtils.lerp(0.92, 0.68, wetness);
      surfaceMaterials.gravel.roughness = THREE.MathUtils.lerp(0.95, 0.76, wetness);
      surfaceMaterials.mud.roughness = THREE.MathUtils.lerp(0.34, 0.18, wetness);
      for (const surface of surfaceTypes) {
        const material = surfaceMaterials[surface];
        const snowBias = snowing ? (surface === 'asphalt' ? .18 : .55) : 0;
        const dustBias = dusting ? (surface === 'asphalt' ? .10 : .24) : 0;
        material.color.setHex(0xffffff).lerp(tint.setHex(0xb9c2ce), wetness)
          .lerp(tint.setHex(surface === 'asphalt' ? 0xdceafa : 0xe8f1f4), snowBias)
          .lerp(tint.setHex(surface === 'asphalt' ? 0xe0bd8d : 0xd7a36b), dustBias);
      }
      pitMat.roughness = THREE.MathUtils.lerp(0.72, 0.3, wetness);
      puddleMat.opacity = THREE.MathUtils.lerp(0.58, 0.86, wetness);
      moodTop.copy(topCol);
      moodHorizon.copy(horizonCol);
      if (!venueLight && track.spec.lighting === 'floodlit_night') {
        moodTop.setHex(0x376ab4);
        moodHorizon.setHex(0xe0d4b8);
      }
      moodTop.lerp(tint.setHex(0x445184), sunset).lerp(tint.setHex(0x071326), darkness);
      moodHorizon.lerp(tint.setHex(0xf1a26f), sunset).lerp(tint.setHex(0x263b60), darkness);
      if (raining) {
        moodTop.lerp(tint.setHex(0x6d7f96), 0.58 * (1 - darkness * 0.7));
        moodHorizon.lerp(tint.setHex(0xb1bec4), 0.6 * (1 - darkness * 0.7));
      }
      if (snowing) {
        moodTop.lerp(tint.setHex(0xc8d9e7), .38);
        moodHorizon.lerp(tint.setHex(0xe5eef4), .48);
      } else if (dusting) {
        moodTop.lerp(tint.setHex(0xc79a68), .28);
        moodHorizon.lerp(tint.setHex(0xf0c58f), .38);
      }
      for (let i = 0; i < skyPos.count; i++) {
        const t = Math.max(0, Math.min(1, (skyPos.getY(i) + 25) / 520));
        tmpCol.copy(moodHorizon).lerp(moodTop, Math.pow(t, 0.72)).toArray(skyColors, i * 3);
      }
      skyGeo.attributes.color.needsUpdate = true;
      celestialMat.opacity = raining ? 0.16 : 0.86;
      celestialMat.color.setHex(0xffedb1).lerp(tint.setHex(0xffa163), sunset).lerp(tint.setHex(0xd3e5ff), darkness);
      celestial.position.y = 230 - sunset * 158 - darkness * 20;
      celestial.lookAt(0, 0, 0);
      for (const floodlight of floodlightPools) {
        floodlight.visible = darkness > 0.3;
        floodlight.intensity = (isSoftwareGl ? 18 : 26) * darkness;
      }
    },
    dispose: () => {
      group.userData.disposed = true;
      disposeResources(group, disposables);
    },
  };
}
