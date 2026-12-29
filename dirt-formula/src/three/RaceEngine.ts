import { beginStint, captureStock } from '../sim/weekendStock';
import { PIT_LIMIT_START } from '../sim/trackMath';
import { rivalWeekendPlan } from '../sim/paddockWorld';
import { minimumStops } from '../sim/stopRules';
import { driverIdentity } from '../data/driverIdentity';
import { renderPixelRatio } from './renderBudget';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CHAMPIONSHIP_AI } from '../sim/championship';
import { dryCompoundForTrack, recommendedStrategy, rivalPitCompound } from '../sim/weekend';
import { freshTyreTemperature } from '../sim/tyres';
import { applyChassisSetup, applyWeekendUpgrade } from '../sim/carSetup';
import { getVenueRules } from '../data/venueRules';
import { appendRadio, resolveStewardReport, reviseRacePlan, STRATEGY_CALLS, structuralFailure } from '../sim/raceDecisions';
import { illegalNeutralizationPass, neutralizedSpeed, startNeutralization, type RaceNeutralization } from '../sim/raceNeutralization';
import { collectRaceIncidents, isUnderLocalYellow } from '../sim/incidents';
import type { ChampionshipStanding, ChassisSetup, LiveRaceStrategy, MediaFocus, PitStrategyStop, RaceIncident, RaceRadioMessage, RadioVoiceRole, RaceStrategyCall, StewardReview, StrategyProfile, TeamSession, TeamWeekend } from '../types/game';
import { AI_RIVAL_PROFILES, COMPOUND_SPECS, computeEffectiveCarStats, getCarById, getLiveryById } from '../data/cars';
import { getTrackById } from '../data/tracks';
import { soundEngine } from '../audio/soundEngine';
import {
  aggregateDamage,
  aerodynamicWake,
  CarPhysicsState,
  CollisionEvent,
  computeAiInput,
  computePitSteerAssist,
  ControlInput,
  evaluateModeAssist,
  resolveCarCollisions,
  shiftCarGear,
  stepCarPhysics,
} from '../sim/physics';
import {
  applyPenalty,
  buildRaceSummary,
  createInitialRaceRules,
  advanceFormation,
  getSortedStandings,
  performManualRecovery,
  RaceSessionRules,
  RALLY_START_DISTANCE,
  resetHybridPracticeRun,
  stepRaceRules,
  pendingClassification,
} from '../sim/raceRules';
import {
  ActiveInputSource,
  combinePlayerInputs,
  mapGamepadSteer,
} from '../sim/controls';
import { advanceSimulation, MAX_FRAME_TIME } from '../sim/simulationClock';
import { rallyFinishFraction, RALLY_SERVICE_END_S, RALLY_SERVICE_START_S, weekendLayout } from '../sim/rallyRoute';
import { RaceTiming } from '../sim/raceTiming';
import { createRaceMap, raceMapGuidance } from '../sim/raceMap';
import { captureAiTraffic } from '../sim/aiTraffic';
import { buildSafetyCar } from './safetyCar';
import { fitWheelContact } from './terrainGrounding';
import { sampleSessionConditions, type SessionConditions } from '../sim/sessionConditions';
import {
  BARRIER_INNER_OFFSET,
  CAR_HULL_RADIUS,
  CAR_HULL_SPHERES,
  compileTrack,
  CompiledTrack,
  computeTrackForwardDelta,
  getInterpolatedTrackPoint,
  getPitPointAtP,
  isPitOpeningOnRightSide,
  projectOntoTrack,
  PIT_WALL_PIT_SIDE_LAT,
  PIT_WALL_TRACK_SIDE_LAT,
  TEAM_PIT_BAYS,
} from '../sim/trackMath';
import {
  CameraMode,
  Difficulty,
  DrivingMode,
  EquippedSetup,
  GameSettings,
  GhostFrame,
  IndicatorState,
  ModeAssistSetting,
  SessionLight,
  PaceMode,
  PitStatus,
  RaceHudSnapshot,
  RaceMapLayout,
  RaceMode,
  RacePhase,
  RaceResultSummary,
  ResolvedWeather,
  TrackSpec,
  DrivingTelemetry,
  TutorialLesson,
  TyreCompound,
  WeatherMode,
} from '../types/game';
import type { DriverAppearance } from '../data/careerRewards';
import { RADIO_PROMPTS, radioUnlocked, type RadioTopic } from '../sim/teamRadio';
import { buildDirtFormulaCar, CarMeshRig, disposeCarRig, updateCarRigAnimation } from './carBuilder';
import { createProceduralTextureSet, ProceduralTextureSet } from './proceduralTextures';
import { buildTrackScene, TrackSceneObjects } from './trackBuilder';
import { loadImportedModel } from './importedModels';
import { weekendHeadwear } from './weekendHeadwear';
import { fitDriver } from './driverFigure';
import { buildPodiumScene } from './podiumBuilder';
import { disposeResources } from './disposeResources';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  colorHex: number;
}

export interface EngineRaceLaunchConfig {
  raceId: string;
  mode: RaceMode;
  trackId: string;
  carId: string;
  driverName?: string;
  avatarSlot?: number;
  photoHeadwear?: import('../types/game').PhotoHeadwear;
  driverAppearance?: DriverAppearance;
  venueSkinColor?: string;
  championshipGrid?: ChampionshipStanding[];
  teamSession?: TeamSession;
  formationLap?: boolean;
  rallyStage?: boolean;
  weekendLayout?: 'world' | 'rally';
  seasonYear?: number;
  sponsorTrackId?: string;
  strategy?: TeamWeekend;
  serviceBudget?: number;
  chassisSetup?: ChassisSetup;
  mediaFocus?: MediaFocus;
  equipped: EquippedSetup;
  laps: number;
  difficulty: Difficulty;
  weather: WeatherMode;
  light?: SessionLight;
  startingCompound?: TyreCompound;
  modeAssist?: ModeAssistSetting;
  ghostFrames?: GhostFrame[];
  previousBestLapMs: number | null;
  tutorialLesson?: TutorialLesson;
  skipIntro?: boolean;
}

const _bufferSize = new THREE.Vector2();

export class RaceEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobileHardware = false;
  private sceneCovered = false;
  private presentationTime = 0;
  private renderAccumulator = 0;
  private resizeObserver: ResizeObserver | null = null;
  private textures: ProceduralTextureSet;
  private environmentTarget: THREE.WebGLRenderTarget;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private activeMode: 'menu_flyover' | 'garage' | 'race' | 'podium' = 'menu_flyover';
  private podium: ReturnType<typeof buildPodiumScene> | null = null;
  private confettiPose = new THREE.Object3D();
  private podiumStarted = 0;
  private settings: GameSettings;

  // Scene objects
  private compiledTrack: CompiledTrack | null = null;
  private trackScene: TrackSceneObjects | null = null;
  private carRigs: Map<string, CarMeshRig> = new Map();
  private ghostRig: CarMeshRig | null = null;
  private garageRig: CarMeshRig | null = null;
  private garageFlankRigs: CarMeshRig[] = [];
  private garageGroup: THREE.Group | null = null;
  private garageTurntableAngle = 0.56;
  private garageDragActive = false;
  private garageLastPointerX = 0;

  // Race state
  private launchConfig: EngineRaceLaunchConfig | null = null;
  private incidents: RaceIncident[] = [];
  private stewardReviews: StewardReview[] = [];
  private radioLog: RaceRadioMessage[] = [];
  private liveStops: PitStrategyStop[] = [];
  private aiStops = new Map<string, PitStrategyStop[]>();
  private aiRacePaces = new Map<string, StrategyProfile>();
  private livePlanLabel = 'Opening plan';
  private lastDamageCall = false;
  private broadcastPosition = 0;
  private playerWake = 0;
  private neutralization: RaceNeutralization | null = null;
  private safetyCar: THREE.Group | null = null;
  private formationDistance = 0;
  private formationSpeed = 0;
  private formationGrid: Array<{ x: number; y: number; z: number; yaw: number; s: number; progress: number; lateral: number }> = [];
  private broadcastLap = 0;
  private lastBroadcastMs = 0;
  private cockpitMotion: { mode: CameraMode; yaw: number; pitch: number; roll: number } | undefined;
  private radio: (RaceRadioMessage & { untilMs: number }) | null = null;
  private raceControlRadio: (RaceRadioMessage & { untilMs: number }) | null = null;
  private strategyWindowCalled = -1;
  private dryCompound: TyreCompound = 'hybrid_medium';
  private lastIncidentCommentMs = -Infinity;
  private rules: RaceSessionRules | null = null;
  private raceMap: RaceMapLayout | null = null;
  private physicsCars: CarPhysicsState[] = [];
  private racePhase: RacePhase = 'intro_cam';
  private phaseBeforePause: RacePhase = 'racing';
  private displayBlocked = false;
  private pausedForDisplay = false;
  private introCamTimer = 0;
  private playerFinishMs: number | null = null;
  private telemetry: DrivingTelemetry = { distanceKm: 0, peakSpeedKmh: 0, peakTyreTempC: 0, peakRpmRatio: 0, tyreWearUsed: 0 };
  private radioPanelOpen = false;
  setRadioPanel(open: boolean) {
    this.radioPanelOpen = open;
    if (open) soundEngine.silenceLooping();
  }
  private interviewIndex = 0;
  private interviewDueMs = 24000;
  private lastTeamNote = -1;
  private nextTeamUpdateMs = 0;
  private introTeamCount = 1;
  private aiPitCalls = new Map<string, { compound: TyreCompound; lap: number }>();
  private aiLastStopLaps = new Map<string, number>();
  private swapDirection: 'take' | 'give' = 'take';
  private teammateYieldUntilMs = 0;
  private resultsSent = false;
  private raceTiming: RaceTiming | null = null;
  private conditions: SessionConditions | null = null;
  private lastAtmosphereUpdateMs = 0;
  private playerStats: ReturnType<typeof computeEffectiveCarStats> | null = null;
  private accumulator = 0;
  private lastHudPush = 0;
  private lastHudGear = 1;
  private lastTime = 0;
  private elapsedTotal = 0;
  private frameId = 0;
  private disposed = false;

  // Camera state
  private camPos = new THREE.Vector3(0, 8, -20);
  private camLook = new THREE.Vector3(0, 0, 0);
  private cameraTrauma = 0;
  private lastCountdownLight = 0;
  private introCamOverridden = false;
  private prevPlayerSpeed = 0;
  private driverHeadPitch = 0;
  private driverHeadRoll = 0;
  private driverHeadHeave = 0;
  private driverHeadSurge = 0;
  private driverLookYaw = 0;
  private lastHandbrakeHeld = false;

  // Input state
  private keysHeld = new Set<string>();
  private touchInput: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  private framePlayerInput: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  private tiltSteer = 0;
  private tiltRawDeg = 0;
  private activeInputSource: ActiveInputSource = 'none';
  private rawSteer = 0;
  private lastCollisionLabel: string | null = null;
  private prevGamepadPause = false;
  private prevGamepadCam = false;
  private prevGamepadPit = false;
  private prevGamepadMode = false;
  private pitRequested = false;
  private lastSuggestedMode: DrivingMode | null = null;
  private lastUpcomingCue: string | null = null;
  private lastCoDriverZone: string | null = null;
  private lastSevereDamageWarned = false;
  private lastTutorialVoiceStep = -1;
  private resolvedWeather: ResolvedWeather = 'clear';
  private indicator: IndicatorState = 'off';
  private indicatorBlinkTimer = 0;
  private indicatorBlinkOn = false;
  private hornPressed = false;
  private lastHornReactionAt = 0;
  private isDebugMode = false;
  private contextLost = false;
  private debugGroup: THREE.Group | null = null;
  private debugCarMarkers: Array<{ ring: THREE.Group; spheres: THREE.Mesh[] }> = [];
  private debugHitDots: THREE.Mesh[] = [];
  private debugHitTimer = 0;

  // Pooled particles (140 dust/spray/sparks, 160 rain streaks, 120 tire marks)
  private dustPool: ParticleSlot[] = [];
  private dustInst: THREE.InstancedMesh;
  private dustCursor = 0;

  private rainInst: THREE.InstancedMesh;
  private rainOffsets: Float32Array;

  private skidInst: THREE.InstancedMesh;
  private skidCursor = 0;

  // Ghost recording for current Time Trial lap
  private currentGhostFrames: GhostFrame[] = [];
  private lastGhostSampleTime = -1;
  private ghostPlaybackFrames: GhostFrame[] = [];
  private lastRecordedBestLapMs: number | null = null;

  // Tutorial state
  private tutorialStep = 0;

  // Adaptive resolution tracking
  private autoScale = 1.0;
  private slowFrameCount = 0;
  private fastFrameCount = 0;

  // Callbacks
  public onHudUpdate: ((hud: RaceHudSnapshot) => void) | null = null;
  public onRaceFinished: ((summary: RaceResultSummary) => void) | null = null;
  public onBestTimeTrialLap: ((trackId: string, carId: string, lapMs: number, ghost: GhostFrame[]) => void) | null = null;
  public onRequestPause: (() => void) | null = null;
  public onCameraChange: ((mode: CameraMode) => void) | null = null;
  public onContextLost: (() => void) | null = null;
  public onContextRestored: (() => void) | null = null;

  constructor(container: HTMLElement, initialSettings: GameSettings) {
    this.container = container;
    this.settings = initialSettings;
    this.isMobileHardware = window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (this.isMobileHardware) this.autoScale = .85;

    const searchParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    this.isDebugMode = searchParams?.get('debug') === '1';
    if (searchParams?.get('nowebgl') === '1') {
      throw new Error('3D WebGL renderer is unavailable in this browser session (?nowebgl=1).');
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: initialSettings.graphics !== 'low',
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl &&
      (initialSettings.graphics === 'high' || (!this.isMobileHardware && initialSettings.graphics !== 'low'));
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.resizeDrawingBuffer(w, h);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, w / Math.max(1, h), 0.2, 720);

    // Mandatory studio environment map for PBR reflections
    this.environmentTarget = this.buildEnvironment();
    this.scene.environment = this.environmentTarget.texture;

    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.isMobileHardware ? 8 : 12);
    this.textures = createProceduralTextureSet(maxAniso);

    // 3-Point Warm/Cool Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x5c4033, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    this.keyLight.position.set(60, 95, 50);
    this.keyLight.castShadow = this.renderer.shadowMap.enabled;
    const shadowSize = this.isMobileHardware ? (initialSettings.graphics === 'high' ? 1024 : 512)
      : initialSettings.graphics === 'high' ? 2048 : 1024;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    const d = 55;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 220;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    this.rimLight.position.set(-55, 35, -60);
    this.scene.add(this.rimLight);

    // Pooled Dust/Spray InstancedMesh
    const dustGeo = new THREE.SphereGeometry(0.42, 7, 6);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const particleCount = this.isMobileHardware ? 62 : 140;
    this.dustInst = new THREE.InstancedMesh(dustGeo, dustMat, particleCount);
    this.dustInst.frustumCulled = false;
    for (let i = 0; i < particleCount; i++) {
      this.dustPool.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        colorHex: 0xb45309,
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.dustInst.setMatrixAt(i, _dummy.matrix);
      this.dustInst.setColorAt(i, _color.setHex(0xb45309));
    }
    this.scene.add(this.dustInst);

    // Pooled Rain Streaks
    const rainCount = this.isMobileHardware ? 72 : 160;
    this.rainOffsets = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      this.rainOffsets[i * 3] = (Math.random() - 0.5) * 44;
      this.rainOffsets[i * 3 + 1] = Math.random() * 20;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const rainGeo = new THREE.BoxGeometry(0.035, 0.95, 0.035);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.42,
    });
    this.rainInst = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
    this.rainInst.frustumCulled = false;
    this.rainInst.visible = false;
    this.scene.add(this.rainInst);

    // Pooled Tire Skid / Rut Decals
    const skidGeo = new THREE.PlaneGeometry(0.45, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const skidCount = this.isMobileHardware ? 54 : 120;
    this.skidInst = new THREE.InstancedMesh(skidGeo, skidMat, skidCount);
    this.skidInst.frustumCulled = false;
    for (let i = 0; i < skidCount; i++) {
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.skidInst.setMatrixAt(i, _dummy.matrix);
      this.skidInst.setColorAt(i, _color.setHex(0x18181b));
    }
    this.scene.add(this.skidInst);

    // The app selects the initial scene after wiring callbacks. Build that scene only once.
    this.attachEvents();
    this.presentationTime = 0;
    this.renderAccumulator = 0;
    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  private buildEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const studio = new RoomEnvironment();
    const target = pmrem.fromScene(studio, 0.04);
    studio.dispose();
    pmrem.dispose();
    return target;
  }

  private attachEvents(): void {
    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    document.addEventListener('fullscreenchange', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    canvas.addEventListener('webglcontextlost', this.handleWebGlContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleWebGlContextRestored);
    window.addEventListener('pointermove', this.handleCanvasPointerMove);
    window.addEventListener('pointerup', this.handleCanvasPointerUp);
  }

  private handleWebGlContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.frameId);
    if (this.activeMode === 'race') {
      this.setPaused(true);
    }
    soundEngine.silenceLooping();
    this.onContextLost?.();
  };

  private handleWebGlContextRestored = (): void => {
    this.contextLost = false;
    this.environmentTarget.dispose();
    this.environmentTarget = this.buildEnvironment();
    this.scene.environment = this.environmentTarget.texture;
    this.handleResize();
    this.renderScene();
    this.presentationTime = 0;
    this.renderAccumulator = 0;
    this.lastTime = performance.now();
    this.scheduleNextTick();
    this.onContextRestored?.();
  };

  private handleResize = (): void => {
    if (this.disposed || this.contextLost) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (!this.resizeDrawingBuffer(w, h)) return;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (!document.hidden && !this.displayBlocked) this.renderScene();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.handleBlur();
      cancelAnimationFrame(this.frameId);
      return;
    }
    cancelAnimationFrame(this.frameId);
    this.presentationTime = 0;
    this.renderAccumulator = 0;
    this.lastTime = performance.now();
    this.scheduleNextTick();
  };

  private handleBlur = (): void => {
    this.clearHeldInputs();
    this.setPaused(true);
  };

  public clearHeldInputs = (): void => {
    this.keysHeld.clear();
    this.touchInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    this.framePlayerInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    this.tiltSteer = 0;
    this.hornPressed = false;
    soundEngine.setHornActive(false);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.activeMode !== 'race' || this.racePhase === 'finished' || e.defaultPrevented ||
        e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const code = e.code;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.isContentEditable || target?.matches('input, textarea, select')) return;
    if (code === 'Space' && target?.matches(':focus-visible') && target.closest('button, summary, a[href]')) return;
    if (this.launchConfig?.teamSession === 'reserve_practice') {
      if (code === 'KeyC' && !e.repeat) this.cycleCamera();
      else if ((code === 'Escape' || code === 'KeyP') && !e.repeat) this.onRequestPause?.();
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    const modeKey = this.settings.modeToggleKey || 'KeyM';
    if (code === modeKey && !e.repeat) {
      if (this.racePhase !== 'paused') {
        this.toggleDrivingMode();
      }
      return;
    }
    if (code === 'KeyO' && !e.repeat && this.racePhase !== 'paused') {
      this.cyclePaceMode();
      return;
    }
    if (code === 'KeyH' && !e.repeat && this.racePhase !== 'paused') {
      this.setHornPressed(true);
      return;
    }
    if (code === 'KeyZ' && !e.repeat && this.racePhase !== 'paused') {
      this.toggleIndicator('left');
      return;
    }
    if (code === 'KeyX' && !e.repeat && this.racePhase !== 'paused') {
      this.toggleIndicator('right');
      return;
    }
    if (code === 'KeyG' && !e.repeat && this.racePhase !== 'paused') {
      this.toggleIndicator('hazard');
      return;
    }
    if ((code === 'KeyE' || code === 'BracketRight') && !e.repeat && this.racePhase === 'racing') {
      this.shiftGear(1);
      return;
    }
    if ((code === 'KeyQ' || code === 'BracketLeft') && !e.repeat && this.racePhase === 'racing') {
      this.shiftGear(-1);
      return;
    }
    if (
      code === 'KeyR' &&
      !e.repeat &&
      this.launchConfig?.mode === 'tutorial' &&
      this.launchConfig.tutorialLesson === 'hybrid_practice' &&
      this.racePhase === 'racing'
    ) {
      this.repeatPracticeRun();
      return;
    }
    if (code === 'KeyR' && !e.repeat && this.racePhase === 'racing') {
      this.triggerManualRecovery();
      return;
    }
    if (code === 'KeyC' && !e.repeat) {
      this.cycleCamera();
      return;
    }
    if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
      if (this.racePhase === 'paused') {
        this.setPaused(false);
      } else if (this.racePhase === 'racing' || this.racePhase === 'countdown' || this.racePhase === 'intro_cam' || this.racePhase === 'formation') {
        this.onRequestPause?.();
      }
      return;
    }
    this.keysHeld.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'KeyH') {
      this.setHornPressed(false);
    }
    this.keysHeld.delete(e.code);
  };

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    if (this.activeMode === 'garage') {
      this.garageDragActive = true;
      this.garageLastPointerX = e.clientX;
    }
  };

  private handleCanvasPointerMove = (e: PointerEvent): void => {
    if (this.activeMode === 'garage' && this.garageDragActive) {
      const dx = e.clientX - this.garageLastPointerX;
      this.garageLastPointerX = e.clientX;
      this.garageTurntableAngle += dx * 0.01;
    }
  };

  private handleCanvasPointerUp = (): void => {
    this.garageDragActive = false;
  };

  public applySettings(next: GameSettings): void {
    const camChanged = next.cameraMode !== this.settings.cameraMode;
    this.settings = next;
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (playerPhys) {
      playerPhys.transmission = next.transmission;
      playerPhys.drivetrain = next.drivetrain;
    }
    this.applyResolutionSetting();
    this.renderer.shadowMap.enabled = !this.isSoftwareGl &&
      (next.graphics === 'high' || (!this.isMobileHardware && next.graphics !== 'low'));
    this.keyLight.castShadow = this.renderer.shadowMap.enabled;
    const shadowSize = this.isMobileHardware ? (next.graphics === 'high' ? 1024 : 512)
      : next.graphics === 'high' ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== shadowSize) {
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.keyLight.shadow.needsUpdate = true;
    }
    if (this.trackScene) {
      this.trackScene.racingLineMesh.visible = next.assists.racingLine;
    }
    if (this.ghostRig) {
      this.ghostRig.root.visible = next.showGhost && this.launchConfig?.mode === 'time_trial';
    }
    if (this.activeMode === 'race' && camChanged) {
      this.syncVisualCars(0);
      this.updateRaceCamera(0.05);
      this.renderScene();
    }
  }

  private resizeDrawingBuffer(width: number, height: number): boolean {
    const ratio = renderPixelRatio(this.settings.graphics, this.isMobileHardware, this.isSoftwareGl,
      width, height, window.devicePixelRatio, this.autoScale);
    const size = this.renderer.getSize(_bufferSize);
    if (width === size.x && height === size.y && ratio === this.renderer.getPixelRatio()) return false;
    this.renderer.setDrawingBufferSize(width, height, ratio);
    return true;
  }

  private applyResolutionSetting(): void {
    this.resizeDrawingBuffer(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
  }

  public setTouchInput(input: Partial<ControlInput>): void {
    this.touchInput = { ...this.touchInput, ...input };
  }

  public setTiltSteer(steer: number, rawDeg = 0): void {
    this.tiltSteer = Math.max(-1, Math.min(1, steer));
    this.tiltRawDeg = rawDeg;
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['near_chase', 'far_chase', 'cockpit', 'driver', 'nose'];
    const nextIdx = (order.indexOf(this.settings.cameraMode) + 1) % order.length;
    const nextMode = order[nextIdx];
    this.setCameraMode(nextMode);
    return nextMode;
  }

  public setCameraMode(mode: CameraMode): void {
    this.settings = { ...this.settings, cameraMode: mode };
    if (this.activeMode === 'race') {
      if (this.racePhase === 'intro_cam') {
        this.introCamOverridden = true;
      }
      // Snap / update camera and render immediately so grid and pause menu switch visibly on the same frame
      this.syncVisualCars(0);
      this.updateRaceCamera(1);
      this.renderScene();
      this.pushHudSnapshot();
    }
    this.onCameraChange?.(mode);
  }

  public setDisplayBlocked(blocked: boolean): void {
    this.displayBlocked = blocked;
    if (blocked && this.activeMode === 'race' && this.racePhase !== 'paused' && this.racePhase !== 'finished') {
      this.pausedForDisplay = true;
      this.setPaused(true);
    } else if (!blocked && this.pausedForDisplay) {
      this.pausedForDisplay = false;
      if (!document.hidden && !this.contextLost) this.setPaused(false);
    }
  }

  public setPaused(paused: boolean): void {
    if (this.activeMode !== 'race' || (!paused && this.displayBlocked)) return;
    if (!paused && (document.hidden || this.contextLost)) return;
    if (paused && this.racePhase !== 'finished' && this.racePhase !== 'paused') {
      this.accumulator = 0;
      this.phaseBeforePause = this.racePhase;
      this.racePhase = 'paused';
      this.clearHeldInputs();
      soundEngine.silenceLooping();
      this.pushHudSnapshot();
    } else if (!paused && this.racePhase === 'paused') {
      this.accumulator = 0;
      this.clearHeldInputs();
      this.racePhase = this.phaseBeforePause === 'formation' ? 'formation'
        : this.phaseBeforePause === 'intro_cam' && this.introCamTimer > 0 ? 'intro_cam'
          : this.rules && this.rules.countdownLights >= 0 ? 'countdown' : 'racing';
      this.presentationTime = 0;
      this.renderAccumulator = 0;
      this.lastTime = performance.now();
      this.pushHudSnapshot();
    }
  }

  public requestPitStop(compound: TyreCompound): void {
    if (!this.rules) return;
    const player = this.rules.racers.find((r) => r.isPlayer);
    if (!player || (player.pitStatus !== 'on_track' && player.pitStatus !== 'requested')) return;
    if (this.rules.rallyStage && ((this.rules.pitStopsByRacer[player.id] ?? 0) > 0 || player.splineS > RALLY_SERVICE_END_S || !player.stageReleased)) return;
    this.pitRequested = !this.pitRequested;
    player.pitTargetCompound = compound;
    if (this.pitRequested && player.pitStatus === 'on_track') {
      player.pitStatus = 'requested';
      soundEngine.playPitCue('enter');
      soundEngine.playCoachCallout('Box this lap, keep under the pit speed limit.', 'high');
      this.rules.activeNotice = {
        text: `BOX THIS LAP — ${compound.replace('_', ' ').toUpperCase()} READY`,
        tone: 'info',
        ttl: 2.8,
      };
    } else if (!this.pitRequested && player.pitStatus === 'requested') {
      player.pitStatus = 'on_track';
    }
    this.pushHudSnapshot();
  }

  public setPitCompound(compound: TyreCompound): void {
    if (!this.rules) return;
    const player = this.rules.racers.find((r) => r.isPlayer);
    if (player && player.pitStatus !== 'servicing' && player.pitStatus !== 'released') {
      player.pitTargetCompound = compound;
    }
    this.pushHudSnapshot();
  }

  public triggerManualRecovery(): void {
    const canRecover =
      this.racePhase === 'racing' ||
      (this.racePhase === 'paused' && this.phaseBeforePause === 'racing');
    if (!this.rules || !this.compiledTrack || !canRecover) return;
    const player = this.rules.racers.find((r) => r.isPlayer);
    const phys = this.physicsCars.find((c) => c.isPlayer);
    if (!player || !phys || player.finished || player.retirement || player.pitStatus === 'servicing' ||
        (this.rules.rallyStage && !player.stageReleased)) return;
    if (Math.hypot(phys.vx, phys.vz) > 7) {
      this.rules.activeNotice = { text: 'Slow down before recovering', tone: 'warn', ttl: 3 };
      this.pushHudSnapshot();
      return;
    }
    if (!performManualRecovery(this.rules, this.compiledTrack, player, phys, this.physicsCars)) {
      this.rules.activeNotice = { text: 'Wait for a gap before rejoining', tone: 'warn', ttl: 3 };
      this.pushHudSnapshot();
      return;
    }
    this.clearHeldInputs();
    this.cameraTrauma = 0;
    this.cockpitMotion = undefined;
    this.syncVisualCars(0);
    this.updateRaceCamera(1);
    soundEngine.resetDrivingGear();
    soundEngine.playPitCue('penalty');
    if (this.racePhase === 'paused') {
      this.setPaused(false);
    } else {
      this.pushHudSnapshot();
    }
  }

  public setDrivingMode(mode: DrivingMode): void {
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (!playerPhys) return;
    playerPhys.targetDrivingMode = mode;
    playerPhys.manualOverrideCooldown = 3.2;
    playerPhys.autoModeConfirmTimer = 0;
    soundEngine.playModeSwitch(mode);
    if (this.rules) {
      const playerRacer = this.rules.racers.find((r) => r.isPlayer);
      if (playerRacer && this.racePhase !== 'racing') {
        playerRacer.drivingMode = mode;
        playerPhys.modeBlend = mode === 'rally' ? 1 : 0;
      }
      this.rules.activeNotice = {
        text: mode === 'formula' ? 'FORMULA MODE — SHARP AERO RESPONSE' : 'RALLY MODE — PROGRESSIVE DIFF & DRIFT',
        tone: 'info',
        ttl: 1.6,
      };
    }
    this.pushHudSnapshot();
  }

  public toggleDrivingMode(): void {
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (!playerPhys) return;
    const nextMode: DrivingMode = playerPhys.targetDrivingMode === 'formula' ? 'rally' : 'formula';
    this.setDrivingMode(nextMode);
  }

  public setPaceMode(mode: PaceMode): void {
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (!playerPhys) return;
    if (mode === 'overtake' && playerPhys.ersEnergy < 0.08) {
      if (this.rules) {
        this.rules.activeNotice = {
          text: 'ERS DEPLETED — REGENERATE IN ECO OR UNDER BRAKING',
          tone: 'warn',
          ttl: 1.5,
        };
      }
      this.pushHudSnapshot();
      return;
    }
    playerPhys.paceMode = mode;
    soundEngine.playPaceModeSwitch(mode);
    if (this.rules) {
      const msg =
        mode === 'overtake'
          ? 'OVERTAKE ERS — MAXIMUM DEPLOYMENT (+PACE)'
          : mode === 'eco'
            ? 'ECO MODE — SAVING TYRES & HARVESTING ERS'
            : 'BALANCED MODE — STANDARD DEPLOYMENT';
      this.rules.activeNotice = { text: msg, tone: 'info', ttl: 1.4 };
    }
    this.pushHudSnapshot();
  }

  public cyclePaceMode(): void {
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (!playerPhys) return;
    const order: PaceMode[] = ['balanced', 'overtake', 'eco'];
    const idx = order.indexOf(playerPhys.paceMode);
    let next = order[(idx + 1) % order.length];
    if (next === 'overtake' && playerPhys.ersEnergy < 0.08) {
      next = 'eco';
    }
    this.setPaceMode(next);
  }

  public setHornPressed(active: boolean): void {
    this.hornPressed = active;
    soundEngine.setHornActive(active);
    if (active && this.racePhase === 'racing') {
      const nowMs = performance.now();
      if (nowMs - this.lastHornReactionAt > 1200) {
        this.lastHornReactionAt = nowMs;
        const player = this.physicsCars.find((c) => c.isPlayer);
        if (player) {
          const fx = Math.sin(player.yaw);
          const fz = Math.cos(player.yaw);
          for (const ai of this.physicsCars) {
            if (ai.isPlayer) continue;
            const dx = ai.x - player.x;
            const dz = ai.z - player.z;
            const dist = Math.hypot(dx, dz);
            const ahead = dx * fx + dz * fz;
            if (dist < 16 && ahead > 0) {
              ai.aiTargetOffset = ai.aiTargetOffset >= 0 ? 4.4 : -4.4;
            }
          }
        }
      }
    }
  }

  public toggleIndicator(dir: 'left' | 'right' | 'hazard'): void {
    this.indicator = this.indicator === dir ? 'off' : dir;
    if (this.indicator !== 'off') {
      this.indicatorBlinkTimer = 0;
      this.indicatorBlinkOn = true;
      soundEngine.playIndicatorClick(true);
    } else {
      this.indicatorBlinkOn = false;
      soundEngine.playIndicatorClick(false);
    }
    this.pushHudSnapshot();
  }

  public shiftGear(delta: 1 | -1): void {
    if (this.settings.transmission !== 'manual' || this.launchConfig?.teamSession === 'reserve_practice' ||
        (this.racePhase !== 'racing' && this.racePhase !== 'countdown')) return;
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (!playerPhys) return;
    shiftCarGear(playerPhys, delta);
  }

  public repeatPracticeRun(): void {
    if (!this.rules || !this.compiledTrack) return;
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (!playerPhys) return;
    resetHybridPracticeRun(this.rules, this.compiledTrack, playerPhys);
    this.tutorialStep = 0;
    soundEngine.playMenuClick();
    this.syncVisualCars(0);
    this.updateRaceCamera(1);
    this.pushHudSnapshot();
  }

  public skipIntroCam(): void {
    if (this.activeMode === 'race' && this.racePhase === 'intro_cam') {
      this.introCamTimer = 0;
      this.leaveGridIntro();
      this.syncVisualCars(0);
      this.updateRaceCamera(1);
      this.renderScene();
      this.pushHudSnapshot();
    }
  }

  public skipFormationLap(): void {
    if (this.activeMode === 'race' && this.racePhase === 'formation') this.completeFormationLap();
  }

  private queueRadio(source: RaceRadioMessage['source'], text: string, driverText?: string, teammateText?: string, rivalTeam?: string): void {
    const elapsed = this.rules?.raceElapsedMs ?? 0;
    const voiceRole: RadioVoiceRole = source === 'Commentary' ? 'adviser' : source === 'Co-driver' ? 'codriver' : source === 'Teammate' ? 'teammate' : 'engineer';
    const message = { source, text, driverText, teammateText, voiceRole, rivalTeam };
    this.radioLog = appendRadio(this.radioLog, message);
    const visible = { ...message, untilMs: elapsed + (source === 'Stewards' ? 8500 : Math.min(5200, 2400 + text.length * 21)) };
    if (source === 'Stewards') this.raceControlRadio = visible;
    else this.radio = visible;
    soundEngine.playCoachCallout(text, source === 'Stewards' ? 'high' : 'normal', voiceRole);
    if (teammateText && typeof window !== 'undefined') {
      const raceId = this.launchConfig?.raceId;
      window.setTimeout(() => {
        if (this.launchConfig?.raceId === raceId && this.activeMode === 'race' && this.racePhase === 'racing') {
          soundEngine.playCoachCallout(teammateText, 'high', 'teammate');
        }
      }, 2400);
    }
  }

  public requestTeamRadio(completedRaces: number, driveMs: number, topic: RadioTopic): void {
    const prompt = RADIO_PROMPTS[topic];
    if (!prompt || !radioUnlocked(topic, completedRaces, driveMs)) return;
    if (this.activeMode !== 'race' || !this.rules || this.racePhase !== 'racing') return;
    const player = this.rules.racers.find((driver) => driver.isPlayer);
    if (!player) return;
    const next = this.liveStops[this.rules.pitStopsByRacer.player ?? 0];
    const life = Math.round((1 - player.tyreWear) * 100);
    const ranked = getSortedStandings(this.rules.racers);
    const position = ranked.indexOf(player) + 1;
    const teammate = ranked.find((driver) => driver.id === 'ai_teammate');
    const strategy = next ? 'Box window lap ' + next.lap + ' for ' + COMPOUND_SPECS[next.compound].name + '.'
      : player.tyreWear > 0.59 ? 'Consider boxing for fresh tyres.' : 'No stop scheduled. Keep monitoring grip.';
    const conditions = this.conditions?.forecast?.weather === 'rain' ? 'Rain is on the way. Keep the wet tyres in mind.' : 'Keep an eye on the next surface change.';
    const team = teammate ? teammate.name + ' is P' + (ranked.indexOf(teammate) + 1) + '.' : 'We’re focused on your car this session.';
    const damage = Object.entries(player.partDamage).filter(([, wear]) => wear >= .1);
    const parts: Record<string, string> = { frontWing: 'front wing', suspension: 'suspension', steering: 'steering' };
    const report = damage.length ? damage.map(([part, wear]) => parts[part] + ' ' + Math.round(wear * 100) + '% damage').join(', ') + '.'
      : 'No significant damage on our readings.';
    const tyreAdvice = player.tyreWear >= .62 ? 'Avoid sliding and consider stopping.' : 'Wear is still manageable; be smooth on throttle.';
    const replies: Record<RadioTopic, string> = {
      surface: this.compiledTrack ? 'In 120 metres: ' + getInterpolatedTrackPoint(this.compiledTrack, player.splineS + 120 / this.compiledTrack.totalLength).surface + '. Make your steering inputs smooth.' : 'No surface report.',
      restart: this.neutralization ? 'Neutralised. Hold position and follow the speed target.' : 'No safety car in effect. Respect local flags.',
      pitintel: [...this.radioLog].reverse().find(call => call.rivalTeam)?.text ?? 'Nothing confirmed. Stay with the agreed plan.',
      swap: teammate ? 'Checking the gap and track status.' : 'No teammate on this grid.',
      quota: this.rules.mode !== 'championship' || this.rules.rallyStage ? 'No compulsory circuit service.' :
        Math.max(0, minimumStops(this.rules.totalLaps) - (this.rules.pitStopsByRacer.player ?? 0)) + ' compulsory stops remaining.',
      best: player.bestLapMs ? 'Your best lap is ' + (player.bestLapMs / 1000).toFixed(2) + ' seconds.' : 'No timed lap yet.',
      outlook: this.neutralization ? 'Hold position.' : player.tyreWear > .65 ? 'Protect the tyres. ' + strategy : position === 1 ? 'Control the gap.' : 'Build a run on ' + ranked[position-2]?.name + '.',
      rivals: [ranked[position - 2] ? ranked[position - 2].name + ' ahead.' : 'You lead.', ranked[position] ? ranked[position].name + ' behind.' : 'No car behind.'].join(' '),
      distance: this.rules.rallyStage ? 'Stage progress: ' + Math.min(100, Math.round(player.splineS * 100 / (this.compiledTrack ? rallyFinishFraction(this.compiledTrack.spec) : 1))) + '% of the route.' : Math.max(0, this.rules.totalLaps - player.lap) + ' full laps after this one.',
      pitlimit: this.rules.rallyStage ? 'Use the marked service area.' : 'Limit ' + this.compiledTrack?.spec.pitSpeedLimitKmh + ' km/h. Stops completed: ' + (this.rules.pitStopsByRacer.player ?? 0) + '.',
      partner: teammate?.retirement ? teammate.name + ' retired: ' + teammate.retirement : team,
      position: 'P' + position + '. ' + team,
      tyres: 'Tyres at ' + life + ' percent. ' + tyreAdvice,
      damage: report + (damage.length ? 'Brake early and consider repairs in the pits.' : 'Tell us if the handling changes.'),
      balance: report + (player.partDamage.steering >= .1 ? 'Expect the car to pull under braking.' : 'Brake in a straight line and bring the throttle in progressively.'),
      strategy: strategy + ' ' + conditions,
      conditions: (this.conditions?.weather === 'rain' ? 'It’s raining at the circuit. ' : 'No rain at the circuit right now. ') + conditions,
      fuel: 'Deployment is at ' + Math.round((this.physicsCars.find((car) => car.isPlayer)?.ersEnergy ?? 0) * 100) + ' percent. ' + (player.tyreWear > .72 ? 'Protect the tyres before defending.' : 'Save the push for a clean exit.'),
      undercut: strategy + ' ' + (player.tyreWear > .55 ? 'An early stop can cut the time lost to wear.' : 'Only stop early if clean air is available.') + ' ' + team,
      traffic: team + ' ' + strategy + ' If traffic is costing time, look for a clean release rather than forcing a pass.',
    };
    let teammateText: string | undefined;
    if (topic === 'swap' && teammate && !teammate.finished && !teammate.retirement && this.compiledTrack) {
      const separation = (teammate.totalProgress - player.totalProgress) * this.compiledTrack.totalLength;
      const canSwap = !this.rules.rallyStage && !this.neutralization && player.pitStatus === 'on_track' &&
        teammate.pitStatus === 'on_track' && player.lap === teammate.lap && Math.abs(separation) < 65 &&
        Math.abs(ranked.indexOf(teammate) - ranked.indexOf(player)) === 1 &&
        !isUnderLocalYellow(this.incidents, teammate.splineS, this.rules.raceElapsedMs);
      if (canSwap) { this.teammateYieldUntilMs = this.rules.raceElapsedMs + 18000; this.swapDirection = separation > 0 ? 'take' : 'give'; }
      teammateText = canSwap ? (this.swapDirection === 'take' ? 'I will hold my line and lift on the straight. Pass when clear.' : 'Hold your line and lift on the straight. I will come through.')
        : 'No safe swap right now. I will hold position.';
    }
    this.queueRadio('Engineer', replies[topic], prompt.driverText, teammateText);
    this.pushHudSnapshot();
  }

  public changeRaceStrategy(call: RaceStrategyCall): void {
    if (!this.rules || this.racePhase !== 'racing' || !this.launchConfig?.strategy || this.rules.mode !== 'championship') return;
    const player = this.rules.racers.find((driver) => driver.isPlayer);
    const car = this.physicsCars.find((driver) => driver.isPlayer);
    if (!player || !car || player.retirement || player.pitStatus === 'servicing') return;
    const stopIndex = this.rules.pitStopsByRacer.player ?? 0;
    const decision = reviseRacePlan(call, {
      lap: player.lap, totalLaps: this.rules.totalLaps, wetness: this.conditions?.wetness ?? 0,
      rainExpected: this.conditions?.forecast?.weather === 'rain', current: player.compound,
      dry: this.dryCompound, wear: player.tyreWear, ers: car.ersEnergy, nextStop: this.liveStops[stopIndex],
      critical: Boolean(structuralFailure(player.partDamage)),
    });
    this.livePlanLabel = decision.label;
    if (decision.pace) car.paceMode = decision.pace;
    if (decision.stop) {
      const stop = decision.stop;
      this.liveStops = [
        ...this.liveStops.slice(0, stopIndex), stop,
        ...this.liveStops.slice(stopIndex + 1).filter(({ lap }) => lap > stop.lap),
      ];
      this.strategyWindowCalled = decision.stop.lap <= player.lap ? stopIndex : -1;
      this.setPitCompound(decision.stop.compound);
      if (decision.box && !this.pitRequested) this.requestPitStop(decision.stop.compound);
      if (!decision.box && decision.stop.lap > player.lap && this.pitRequested && player.pitStatus === 'requested') {
        this.requestPitStop(decision.stop.compound);
      }
    }
    this.queueRadio('Engineer', decision.reply, STRATEGY_CALLS[call].driver);
    this.pushHudSnapshot();
  }

  public reportDriver(driverId: string, reason: StewardReview['reason']): void {
    if (!this.rules || this.racePhase !== 'racing' || !['championship', 'quick_race'].includes(this.rules.mode)) return;
    const racer = this.rules.racers.find((driver) => driver.id === driverId && !driver.isPlayer);
    const filedAtMs = this.rules.raceElapsedMs;
    if (!racer) return;
    if (this.stewardReviews.filter(review => review.incidentMs === undefined).length >= 12 || this.stewardReviews.some((review) =>
      review.driverId === driverId && (review.verdict === 'pending' || filedAtMs - review.filedAtMs < 28_000))) {
      this.queueRadio('Stewards', 'No new case opened. The recent report remains on record.');
      this.pushHudSnapshot();
      return;
    }
    this.stewardReviews.push({ driverId, driverName: racer.name, reason, filedAtMs, verdict: 'pending' });
    this.queueRadio('Stewards', 'Report logged. Reviewing timing and contact telemetry.', 'Report ' + racer.name + ': ' + (reason === 'contact' ? 'avoidable contact.' : 'unsafe rejoin.'));
    this.pushHudSnapshot();
  }

  private decideStewardReviews(force = false): void {
    if (!this.rules) return;
    const rules = this.rules;
    this.stewardReviews = this.stewardReviews.map((review) => {
      if (review.verdict !== 'pending' || (!force && rules.raceElapsedMs - review.filedAtMs < 5000)) return review;
      const resolved = resolveStewardReport(review, this.incidents);
      const driver = rules.racers.find(({ id }) => id === review.driverId);
      if (driver && resolved.verdict === 'penalty') applyPenalty(rules, driver, 'stewards', 'DRC: ' + review.reason.replace('_', ' '), 5);
      this.queueRadio('Stewards', review.driverName + '. ' + resolved.explanation);
      return resolved;
    });
  }

  public finishSessionEarly(): void {
    if (!this.rules || !this.compiledTrack || !this.launchConfig) return;
    if (this.racePhase === 'finished') return;
    if (this.rules.mode !== 'free_run' && this.rules.mode !== 'time_trial') return;
    const player = this.rules.racers.find((r) => r.isPlayer);
    if (player) {
      player.finished = true;
      if (player.rawFinishTimeMs === null) {
        player.rawFinishTimeMs = this.rules.raceElapsedMs;
      }
    }
    this.racePhase = 'finished';
    this.resultsSent = true;
    soundEngine.silenceLooping();
    const summary = buildRaceSummary(
      this.launchConfig.raceId,
      this.rules,
      this.compiledTrack,
      this.lastRecordedBestLapMs
    );
    this.onRaceFinished?.({ ...summary, serviceLedger: this.rules.ledger && player ? captureStock(this.rules.ledger,player) : undefined, telemetry: { ...this.telemetry } });
  }

  private clearActiveSceneContent(): void {
    if (this.podium) {
      this.scene.remove(this.podium.group);
      disposeResources(this.podium.group);
      this.podium = null;
    }
    this.playerFinishMs = null;
    this.telemetry = { distanceKm: 0, peakSpeedKmh: 0, peakTyreTempC: 0, peakRpmRatio: 0, tyreWearUsed: 0 };
    this.aiPitCalls.clear();
    this.aiLastStopLaps.clear();
    this.teammateYieldUntilMs = 0;
    this.resultsSent = false;
    this.raceTiming = null;
    this.conditions = null;
    if (this.safetyCar) {
      this.scene.remove(this.safetyCar);
      disposeResources(this.safetyCar);
      this.safetyCar = null;
    }
    if (this.trackScene) {
      this.scene.remove(this.trackScene.group);
      this.trackScene.dispose();
      this.trackScene = null;
    }
    if (this.debugGroup) {
      disposeResources(this.debugGroup);
      this.scene.remove(this.debugGroup);
      this.debugGroup = null;
    }
    this.debugCarMarkers = [];
    this.debugHitDots = [];
    this.carRigs.forEach((rig) => {
      disposeCarRig(rig);
      this.scene.remove(rig.root);
    });
    this.carRigs.clear();
    if (this.ghostRig) {
      disposeCarRig(this.ghostRig);
      this.scene.remove(this.ghostRig.root);
      this.ghostRig = null;
    }
    if (this.garageGroup) {
      if (this.garageRig) {
        disposeCarRig(this.garageRig);
        this.garageGroup.remove(this.garageRig.root);
      }
      for (const flank of this.garageFlankRigs) {
        disposeCarRig(flank);
        this.garageGroup.remove(flank.root);
      }
      this.garageFlankRigs = [];
      disposeResources(this.garageGroup);
      this.scene.remove(this.garageGroup);
      this.garageGroup = null;
      this.garageRig = null;
    }
    this.rainInst.visible = false;
    // Pools belong to the engine, but a new venue must not inherit old dust or tyre marks.
    this.dustPool.forEach((particle) => { particle.active = false; particle.life = 0; });
    _dummy.position.set(0, -999, 0);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(0.001);
    _dummy.updateMatrix();
    for (const pool of [this.dustInst, this.skidInst]) {
      for (let i = 0; i < pool.count; i++) pool.setMatrixAt(i, _dummy.matrix);
      pool.instanceMatrix.needsUpdate = true;
    }
    this.dustCursor = 0;
    this.skidCursor = 0;
  }

  public enterPodium(summary: RaceResultSummary): void {
    const avatarSlot = this.launchConfig?.avatarSlot;
    const photoHeadwear = this.launchConfig?.photoHeadwear;
    const rows = summary.classification.slice(0, 3);
    if (!rows.length) return;
    const liveries = new Map(this.rules?.racers.map((racer) => [racer.id, racer.liveryId]));
    this.clearActiveSceneContent();
    this.activeMode = 'podium';
    this.podium = buildPodiumScene(rows, liveries);
    this.podiumStarted = this.elapsedTotal;
    this.scene.add(this.podium.group);
    const podiumScene = this.podium;
    rows.forEach((row, index) => {
      const slot = (row.isPlayer ? avatarSlot : undefined) ?? driverIdentity(row.name).portrait;
      void loadImportedModel(slot % 2 ? 'driver-casual' : 'driver-long-sleeve').then(model => {
        if (this.podium !== podiumScene) { disposeResources(model); return; }
        const figure = fitDriver(model, slot, row.position === 1);
        const paint = getLiveryById(liveries.get(row.racerId) ?? 'savanna_gold');
        figure.traverse(part => {
          if (!(part instanceof THREE.Mesh)) return;
          if (part.material.name === 'Pants') part.material.color.set(paint.secondary);
          if (part.material.name !== 'Shirt') return;
          const vertices = part.geometry.attributes.position;
          const colors = new Float32Array(vertices.count*3);
          const base = new THREE.Color(paint.primary);
          const accent = new THREE.Color(paint.accent);
          const side = new THREE.Color(paint.secondary);
          for (let v=0;v<vertices.count;v++) {
            const x=vertices.getX(v), y=vertices.getY(v);
            const stripe=Math.abs(y-1.24-x*.26)<.035 || Math.abs(y-.94)<.02;
            (stripe ? accent : Math.abs(x)>.16 ? side : base).toArray(colors,v*3);
          }
          part.geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
          part.material.color.set(0xffffff);
          part.material.vertexColors=true;
        });
        figure.add(weekendHeadwear(row.isPlayer ? photoHeadwear ?? 'bare' : 'cap', paint.primary));
        const step = podiumScene.drivers[index];
        step.userData.signature = slot;
        for (const part of step.children) part.visible = false;
        step.add(figure);
      }).catch(() => { /* The animated podium figures remain available offline. */ });
    });
    this.scene.background = new THREE.Color('#08111e');
    this.scene.fog = null;
    this.hemiLight.color.setHex(0xc8dcff);
    this.hemiLight.groundColor.setHex(0x384158);
    this.hemiLight.intensity = 1.58;
    this.keyLight.color.setHex(0xffebc6);
    this.keyLight.position.set(4, 9, 8);
    this.keyLight.target.position.set(0, 1, 0);
    this.keyLight.intensity = 2.7;
    this.rimLight.color.setHex(0x67cdfb);
    this.rimLight.intensity = 1.3;
    this.camera.near = 0.1;
    this.camera.fov = 44;
    this.updatePodium();
    soundEngine.playCoachCallout(rows[0].name + " takes the win. The team joins the celebrations on the podium.", "normal", "adviser");
    if (!this.contextLost && !this.disposed) this.renderScene();
    soundEngine.playCrowdCheer();
  }

  private updatePodium(): void {
    if (!this.podium) return;
    const time = this.settings.reducedMotion ? 0 : this.elapsedTotal - this.podiumStarted;
    const distance = Math.max(9.1, 11.3 / Math.max(0.67, this.camera.aspect));
    // Hold a wide shot for the arrival, then ease in for the trophy presentation.
    const close = this.settings.reducedMotion ? 0 :
      THREE.MathUtils.smoothstep(time, 1.4, 4.5) * (1 - THREE.MathUtils.smoothstep(time, 6.4, 9.8));
    this.camera.position.set(Math.sin(time * .39) * .88, 3.95 - close * .45, distance - close * 3.4);
    this.camera.lookAt(0, 1.8 + close * .7, 0);
    this.camera.updateProjectionMatrix();
    const lift = this.settings.reducedMotion ? 1 : THREE.MathUtils.smoothstep(time, 1, 3.2);
    this.podium.trophy.position.set(-.83 * lift, 1.45 * lift, -.28 * lift);
    const confetti = this.podium.confetti;
    confetti.visible = !this.settings.reducedMotion && time < 12;
    if (confetti.visible) {
      const flake = this.confettiPose;
      for (let i = 0; i < confetti.count; i++) {
        flake.position.set(Math.sin(i * 62.7) * 5 + .35 * Math.sin(time + i),
          7 - ((time * 1.5 + i * .127) % 7), 1.5 + Math.cos(i * 19.8));
        flake.rotation.set(time + i, time * 2 + i, time * .7 + i);
        flake.updateMatrix();
        confetti.setMatrixAt(i, flake.matrix);
      }
      confetti.instanceMatrix.needsUpdate = true;
    }
    this.podium.drivers.forEach((driver, index) => {
      const wave = Math.sin(time * 4 + index) * Math.min(1, time);
      const slot = driver.userData.signature ?? 0;
      const rhythm = Math.sin(time * (2.8 + driver.userData.cadence * 2.5)) * Math.min(1,time);
      driver.rotation.z = rhythm * (index === 0 ? .05 : .025);
      driver.position.y = driver.userData.standingY + (slot % 3 === 0 ? Math.max(0, rhythm) * .095 : 0);
      driver.rotation.x = slot % 3 === 1 ? rhythm * .085 : 0;
      driver.rotation.y = Math.sin(time * .85 + index) * Math.min(1, time) * .19;
    });
    this.podium.raisedArms.forEach((arm, index) => {
      arm.rotation.z = arm.userData.restAngle + Math.sin(time * 6 - index) * Math.min(time, 1) * 0.12;
    });
  }

  private applyTrackAtmosphere(
    track: CompiledTrack, weather: ResolvedWeather, conditions?: SessionConditions
  ): void {
    const venueLight = !conditions || (this.launchConfig?.light ?? 'venue') === 'venue';
    const defaultNight = venueLight && track.spec.lighting === 'floodlit_night';
    const darkness = defaultNight ? 1 : conditions?.darkness ?? 0;
    const sunset = venueLight && track.spec.lighting === 'desert_dusk' ? 0.8 : conditions?.sunset ?? 0;
    const rainy = weather === 'rain';
    const snowy = weather === 'snow';
    const dusty = weather === 'dust';
    const wetness = conditions?.wetness ?? (rainy ? 1 : 0);
    const overcast = rainy || snowy || (venueLight && track.spec.lighting === 'overcast_highland');
    const gold = venueLight && track.spec.lighting === 'golden_savanna';
    const fogColor = new THREE.Color(snowy ? '#b8c8d4' : dusty ? '#b88760' : overcast ? '#92a8b8' : track.spec.fogColor);
    fogColor.lerp(_color.setHex(0xc77c65), sunset * 0.55);
    fogColor.lerp(_color.setHex(0x293856), darkness * 0.84);
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(fogColor);
    else this.scene.background = fogColor.clone();
    const density = track.spec.fogDensity * (1 + (rainy ? 0.45 : dusty ? .68 : snowy ? .18 : 0.14 * wetness) + darkness * 0.15);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(fogColor);
      this.scene.fog.density = density;
    } else this.scene.fog = new THREE.FogExp2(fogColor, density);

    this.hemiLight.color.setHex(snowy ? 0xe4f0fa : dusty ? 0xf0c58d : overcast ? 0xcbd5e1 : 0x93c5fd).lerp(_color.setHex(0x5675a5), darkness);
    this.hemiLight.groundColor.setHex(snowy ? 0x8d9da7 : dusty ? 0x694735 : overcast ? 0x475569 : 0x7c4a2d).lerp(_color.setHex(0x283343), darkness);
    this.keyLight.color.setHex(snowy ? 0xddecfa : dusty ? 0xffc782 : overcast ? 0xe2e8f0 : gold ? 0xffd28a : 0xffe7b8)
      .lerp(_color.setHex(0xfb923c), sunset * 0.8).lerp(_color.setHex(0xb6ccf2), darkness);
    this.rimLight.color.setHex(0x65a4e6).lerp(_color.setHex(0xba86ec), sunset * 0.55);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1, 0.56, darkness);
    this.keyLight.intensity = THREE.MathUtils.lerp(overcast ? 1.3 : 1.95, 0.57, darkness);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.55, 0.78, darkness);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.1, 1.19, darkness);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.45, 0.24, darkness);
    this.trackScene?.setAtmosphereMood(wetness, rainy, snowy, dusty, sunset, darkness, venueLight);
  }

  public enterMenuFlyover(
    heroCarId = 'vanguard',
    heroLiveryId = 'savanna_gold',
    equipped?: EquippedSetup
  ): void {
    this.clearActiveSceneContent();
    this.activeMode = 'menu_flyover';
    soundEngine.silenceLooping();
    const track = compileTrack(getTrackById('lake_victoria'));
    this.compiledTrack = track;
    const reducedSceneDetail = this.isSoftwareGl || (this.isMobileHardware && this.settings.graphics !== 'high');
    this.trackScene = buildTrackScene(track, this.textures, this.isSoftwareGl, 'venue', undefined, undefined, reducedSceneDetail);
    this.trackScene.racingLineMesh.visible = false;
    this.scene.add(this.trackScene.group);
    this.applyTrackAtmosphere(track, 'clear');

    // Stage hero car + 3 rival team cars cleanly across the Paddock pit bays & hospitality apron
    const heroRig = buildDirtFormulaCar(heroCarId, heroLiveryId, this.textures, false, equipped, false);
    const pitHeroYaw = track.pitBoxPos.yaw - 0.18;
    heroRig.root.position.set(track.pitBoxPos.x, track.pitBoxPos.y, track.pitBoxPos.z);
    heroRig.root.rotation.y = pitHeroYaw;
    this.scene.add(heroRig.root);
    this.carRigs.set('menu_hero', heroRig);

    const bayFractions = [
      Math.max(0.14, track.pitBoxP - 0.14),
      Math.min(0.86, track.pitBoxP + 0.14),
    ];
    bayFractions.forEach((pFrac, idx) => {
      const rival = AI_RIVAL_PROFILES[idx % AI_RIVAL_PROFILES.length];
      const pt = getPitPointAtP(track, pFrac);
      const rig = buildDirtFormulaCar(rival.carId, rival.liveryId, this.textures, false, undefined, false);
      const bayYaw = Math.atan2(pt.tx, pt.tz) - 0.16;
      rig.root.position.set(pt.x + pt.rx * 0.6, pt.y, pt.z + pt.rz * 0.6);
      rig.root.rotation.y = bayYaw;
      this.scene.add(rig.root);
      this.carRigs.set(`menu_paddock_${idx}`, rig);
    });

    // Stage 4th showcase car in the adjacent pit apron bay
    const gridRival = AI_RIVAL_PROFILES[2];
    const vipPt = getPitPointAtP(track, Math.min(0.88, track.pitBoxP + 0.24));
    const vipRig = buildDirtFormulaCar(gridRival.carId, gridRival.liveryId, this.textures, false, undefined, false);
    vipRig.root.position.set(vipPt.x + vipPt.rx * 0.85, vipPt.y, vipPt.z + vipPt.rz * 0.85);
    vipRig.root.rotation.y = Math.atan2(vipPt.tx, vipPt.tz) - 0.22;
    this.scene.add(vipRig.root);
    this.carRigs.set('menu_paddock_vip', vipRig);

    this.updateMenuFlyover(0);
    this.renderScene();
  }

  public enterGarageShowroom(carId: string, liveryId: string, equipped?: EquippedSetup): void {
    if (this.activeMode !== 'garage') {
      this.clearActiveSceneContent();
      this.activeMode = 'garage';
      soundEngine.silenceLooping();

      this.scene.background = new THREE.Color('#0E141D');
      this.scene.fog = new THREE.FogExp2('#0E141D', 0.02);
      this.hemiLight.color.setHex(0xcbd5e1);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 1.05;
      this.keyLight.color.setHex(0xfff1d6);
      this.keyLight.intensity = 2.15;
      this.keyLight.position.set(8, 12, 10);
      this.keyLight.target.position.set(0, 0.5, 0);

      this.garageGroup = new THREE.Group();

      // Epoxied paddock bay floor + central turntable pad
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 36),
        new THREE.MeshStandardMaterial({
          map: this.textures.paddockFloorMap,
          roughness: 0.55,
          metalness: 0.18,
        })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.18;
      floor.receiveShadow = true;

      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(4.4, 4.7, 0.2, 36),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.45 })
      );
      pad.position.y = -0.1;
      pad.receiveShadow = true;

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(4.15, 4.38, 48),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.01;
      this.garageGroup.add(floor, pad, ring);

      // Paddock Garage structural bay pillars, overhead truss beams & pit light bars
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
      const backWallMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.78, metalness: 0.18 });
      const accentTrimMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      const lightStripMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(24, 5.2, 0.4), backWallMat);
      backWall.position.set(0, 2.4, -7.2);
      const backStripe = new THREE.Mesh(new THREE.BoxGeometry(23.6, 0.22, 0.44), accentTrimMat);
      backStripe.position.set(0, 3.6, -7.15);
      this.garageGroup.add(backWall, backStripe);

      for (const px of [-9.5, -3.4, 3.4, 9.5]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 5.4, 0.42), steelMat);
        pillar.position.set(px, 2.5, -6.9);
        const frontPillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.4, 0.32), steelMat);
        frontPillar.position.set(px, 2.5, 4.8);
        const roofBeam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 12.0), steelMat);
        roofBeam.position.set(px, 5.15, -1.0);
        this.garageGroup.add(pillar, frontPillar, roofBeam);
        frontPillar.visible = Math.abs(px) > 7;
      }

      const topCrossBeam = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.34, 0.34), steelMat);
      topCrossBeam.position.set(0, 5.15, -0.5);
      const overheadLightBar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.12, 0.42), lightStripMat);
      overheadLightBar.position.set(0, 4.95, 0);
      this.garageGroup.add(topCrossBeam, overheadLightBar);

      // Paddock tool cabinets & stacked spare tyres in adjacent bays
      const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.08 });
      for (const sx of [-4.2, 4.2]) {
        for (let t = 0; t < 3; t++) {
          const spareTyre = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.13, 8, 16), tyreMat);
          spareTyre.rotation.x = Math.PI / 2;
          spareTyre.position.set(sx, 0.02 + t * 0.24, -5.8);
          this.garageGroup.add(spareTyre);
        }
      }

      // Flanking paddock team cars in adjacent garage bays
      this.garageFlankRigs = [];
      const flankProfiles = [AI_RIVAL_PROFILES[0], AI_RIVAL_PROFILES[1]];
      flankProfiles.forEach((rival, idx) => {
        const side = idx === 0 ? -1 : 1;
        const flankRig = buildDirtFormulaCar(
          rival.carId,
          rival.liveryId,
          this.textures,
          false,
          undefined,
          false
        );
        flankRig.root.position.set(side * 6.4, -0.18, -1.9);
        flankRig.root.rotation.y = side * -0.12;
        this.garageGroup?.add(flankRig.root);
        this.garageFlankRigs.push(flankRig);
      });

      this.scene.add(this.garageGroup);
    }

    if (this.garageRig) {
      disposeCarRig(this.garageRig);
      this.garageGroup?.remove(this.garageRig.root);
    }
    this.garageRig = buildDirtFormulaCar(carId, liveryId, this.textures, false, equipped, true);
    this.garageGroup?.add(this.garageRig.root);
    this.updateGarageShowroom(0);
    this.renderScene();
  }

  public startRace(config: EngineRaceLaunchConfig): void {
    this.clearActiveSceneContent();
    this.accumulator = 0;
    this.activeMode = 'race';
    this.launchConfig = config;
    this.playerStats = applyWeekendUpgrade(applyChassisSetup(computeEffectiveCarStats(config.carId, config.equipped), config.chassisSetup), config.strategy?.upgrade);
    this.incidents = [];
    this.stewardReviews = [];
    this.radioLog = [];
    this.liveStops = config.strategy?.stops.map((stop) => ({ ...stop })) ?? [];
    this.aiStops.clear();
    this.aiRacePaces.clear();
    this.pausedForDisplay = false;
    this.formationDistance = 0;
    this.formationSpeed = 0;
    this.formationGrid = [];
    this.livePlanLabel = 'Opening plan';
    this.lastDamageCall = false;
    this.broadcastPosition = this.broadcastLap = this.lastBroadcastMs = this.playerWake = 0;
    this.neutralization = null;
    this.cockpitMotion = undefined;
    this.radioPanelOpen = false;
    this.radio = null;
    this.lastTeamNote = -1;
    this.interviewIndex = 0;
    this.interviewDueMs = 24000;
    this.nextTeamUpdateMs = 18000 + Math.random() * 12000;
    this.raceControlRadio = null;
    this.strategyWindowCalled = -1;
    this.lastIncidentCommentMs = -Infinity;
    this.pitRequested = false;
    this.introCamOverridden = false;
    this.tiltSteer = 0;
    this.prevPlayerSpeed = 0;
    this.driverHeadPitch = 0;
    this.driverHeadRoll = 0;
    this.driverHeadHeave = 0;
    this.driverHeadSurge = 0;
    this.driverLookYaw = 0;
    this.lastHandbrakeHeld = false;
    this.clearHeldInputs();
    this.tutorialStep = 0;
    this.currentGhostFrames = [];
    this.lastGhostSampleTime = -1;
    this.ghostPlaybackFrames = config.ghostFrames ?? [];
    this.lastRecordedBestLapMs = config.previousBestLapMs;

    const trackSpec = weekendLayout(getTrackById(config.trackId), config.weekendLayout, config.strategy?.rallyStageIndex);
    const compiled = compileTrack(trackSpec, undefined, !config.rallyStage);
    this.compiledTrack = compiled;
    this.dryCompound = dryCompoundForTrack(compiled);
    this.conditions = sampleSessionConditions(trackSpec, config.weather, config.light ?? 'venue', 0, config.mode !== 'time_trial');
    this.resolvedWeather = this.conditions.weather;
    this.lastAtmosphereUpdateMs = 0;
    this.indicator = 'off';
    this.indicatorBlinkTimer = 0;
    this.indicatorBlinkOn = false;
    this.hornPressed = false;
    soundEngine.silenceLooping();
    if (config.rallyStage || getCarById(config.carId).cockpit.defaultWheelType === 'rally') soundEngine.preloadCoDriver();

    this.lastSuggestedMode = null;
    this.lastUpcomingCue = null;
    this.lastCoDriverZone = null;
    this.lastCollisionLabel = null;
    this.lastSevereDamageWarned = false;
    this.lastTutorialVoiceStep = -1;

    const { rules, physicsCars } = createInitialRaceRules(
      compiled,
      config.mode,
      config.carId,
      config.equipped.liveryId,
      config.laps,
      config.difficulty,
      this.resolvedWeather,
      config.tutorialLesson,
      config.startingCompound,
      config.driverName,
      config.championshipGrid,
      config.rallyStage
    );
    const rallyCarryover = config.rallyStage ? config.strategy?.rallyCarCondition : undefined;
    const rallyDriver = rules.racers.find(driver => driver.isPlayer);
    if (rallyDriver && rallyCarryover) {
      rallyDriver.tyreWear = rallyCarryover.tyreWear;
      rallyDriver.compound = rallyCarryover.compound;
      rallyDriver.partDamage = { ...rallyCarryover.damage };
      rallyDriver.damage = aggregateDamage(rallyDriver.partDamage);
    }
    if (rallyDriver && config.strategy?.stock) {
      if (!rallyCarryover) rallyDriver.compound = config.strategy.startingCompound;
      rules.ledger = beginStint(config.strategy.stock, config.serviceBudget ?? 0, rallyDriver);
      rallyDriver.damage = aggregateDamage(rallyDriver.partDamage);
      rallyDriver.pitTargetCompound = rallyDriver.compound;
    }
    rules.rallyPowerStage = Boolean(config.strategy?.powerStage);
    const bayForTeam = new Map<string, number>();
    const numberOneId = config.strategy?.numberOneDriverRacerId ?? 'player';
    for (let index = 0; index < rules.racers.length; index++) {
      const racer = rules.racers[index];
      racer.numberOneDriver = racer.teamId === 'player_team' && racer.id === numberOneId;
      const teamKey = racer.teamId ?? racer.id;
      let bay = bayForTeam.get(teamKey);
      if (bay === undefined) {
        bay = TEAM_PIT_BAYS[Math.min(bayForTeam.size, TEAM_PIT_BAYS.length - 1)];
        bayForTeam.set(teamKey, bay);
      }
      if (!rules.rallyStage && (rules.mode === 'championship' || rules.mode === 'quick_race')) {
        racer.pitBayP = bay;
        physicsCars[index].pitBayP = bay;
      }
      const gridProjection = projectOntoTrack(compiled, physicsCars[index].x, physicsCars[index].z);
      this.formationGrid.push({ x: physicsCars[index].x, y: physicsCars[index].y, z: physicsCars[index].z,
        yaw: physicsCars[index].yaw, s: racer.splineS, progress: racer.totalProgress, lateral: gridProjection.lateralOffset });
      racer.pitServiceMultiplier = teamKey === 'player_team'
        ? config.strategy?.pitCrewPlan === 'fast' ? .78 : config.strategy?.pitCrewPlan === 'careful' ? 1.2 : 1
        : 1;
    }
    const pitTeams = [...new Map(rules.racers.map((racer) => {
      const teamId = racer.teamId ?? racer.id;
      const liveryId = racer.liveryId;
      return [teamId, { teamId, name: getLiveryById(liveryId).team, liveryId }] as const;
    })).values()].slice(0, TEAM_PIT_BAYS.length);
    const reducedSceneDetail = this.isSoftwareGl || (this.isMobileHardware && this.settings.graphics !== 'high');
    this.trackScene = buildTrackScene(compiled, this.textures, this.isSoftwareGl, config.light, config.seasonYear,
      config.venueSkinColor, reducedSceneDetail, pitTeams, config.sponsorTrackId,
      rules.rallyStage ? rallyFinishFraction(compiled.spec) : undefined, config.teamSession);
    this.trackScene.racingLineMesh.visible = this.settings.assists.racingLine;
    this.scene.add(this.trackScene.group);
    this.applyTrackAtmosphere(compiled, this.resolvedWeather, this.conditions);
    const playerPhysInit = physicsCars.find((c) => c.isPlayer);
    if (playerPhysInit) {
      playerPhysInit.transmission = this.settings.transmission;
      playerPhysInit.drivetrain = this.settings.drivetrain;
      playerPhysInit.paceMode = config.strategy?.pace ?? 'balanced';
    }
    rules.racers.forEach((racer, index) => {
      if (racer.isPlayer) return;
      const teammatePlan = racer.id === 'ai_teammate' ? config.strategy : undefined;
      const weekendRound = config.strategy?.roundIndex ?? 0;
      const identity = racer.teamId ?? racer.id;

      const profile = racer.id === 'ai_teammate'
        ? (teammatePlan?.numberOneDriverRacerId === racer.id ? 'attack' : teammatePlan?.profile ?? 'adaptive')
        : rivalWeekendPlan(identity, config.championshipGrid ?? [], weekendRound);
      const plan = recommendedStrategy(compiled.spec.id, rules.totalLaps, config.weather, profile, compiled);
      this.aiStops.set(racer.id, teammatePlan?.stops ?? plan.stops);
      this.aiRacePaces.set(racer.id, profile);
      if (racer.teamId !== 'player_team') {
        racer.pitServiceMultiplier = profile === 'attack' ? .9 : profile === 'conserve' ? 1.12 : 1;
      }
      racer.compound = teammatePlan?.startingCompound ?? plan.startingCompound;
      physicsCars[index].paceMode = teammatePlan?.pace ?? plan.pace;
      racer.pitTargetCompound = racer.compound;
      physicsCars[index].tyreTemperatureC = freshTyreTemperature(racer.compound);
    });
    this.rules = rules;
    this.physicsCars = physicsCars;
    this.raceMap = createRaceMap(compiled, rules.rallyStage);
    if (rules.racers.length > 1) {
      this.raceTiming = new RaceTiming(compiled.totalLength);
      this.raceTiming.record(rules.racers, 0);
    }

    // Build 3D car rigs (with equipped visible performance mods & live cockpit telemetry on player's car)
    for (const racer of rules.racers) {
      const rig = buildDirtFormulaCar(
        racer.carId,
        racer.liveryId,
        this.textures,
        false,
        racer.isPlayer ? config.equipped : undefined,
        racer.isPlayer,
        config.championshipGrid?.find((driver) => driver.racerId === racer.id)?.raceNumber,
        racer.isPlayer ? { ...config.driverAppearance, suit: getLiveryById(racer.liveryId).primary,
          helmet: config.driverAppearance?.helmet ?? getLiveryById(racer.liveryId).accent } : {
          suit: getLiveryById(racer.liveryId).primary,
          helmet: driverIdentity(racer.name).helmet,
        }
      );
      this.scene.add(rig.root);
      this.carRigs.set(racer.id, rig);
    }

    if (this.isDebugMode) {
      this.rebuildDebugColliders(compiled, rules.racers.length);
    }

    // Optional Ghost rig for Time Trial
    if (config.mode === 'time_trial' && this.ghostPlaybackFrames.length > 1) {
      this.ghostRig = buildDirtFormulaCar(config.carId, config.equipped.liveryId, this.textures, true);
      this.ghostRig.root.visible = this.settings.showGhost;
      this.scene.add(this.ghostRig.root);
    }

    this.rainInst.visible = this.resolvedWeather === 'rain' || this.resolvedWeather === 'snow';
    (this.rainInst.material as THREE.MeshBasicMaterial).color.setHex(this.resolvedWeather === 'snow' ? 0xeaf7ff : 0xcbd5e1);
    (this.rainInst.material as THREE.MeshBasicMaterial).opacity = this.resolvedWeather === 'snow' ? .68 : .42;
    this.racePhase = 'intro_cam';
    if (config.skipIntro || config.mode === 'tutorial' || config.mode === 'free_run') this.leaveGridIntro();
    this.introTeamCount = new Set(this.rules.racers.map(r => r.teamId ?? r.liveryId)).size;
    this.introCamTimer = this.racePhase === 'intro_cam' ? this.introTeamCount * 2.8 : 0;
    this.lastCountdownLight = 0;
    this.cameraTrauma = 0;

    // Snap initial camera behind player and position grid cars immediately
    this.syncVisualCars(0);
    const pPhys = this.physicsCars.find((c) => c.isPlayer) ?? this.physicsCars[0];
    this.camPos.set(
      pPhys.x - Math.sin(pPhys.yaw) * 8,
      pPhys.y + 3.2,
      pPhys.z - Math.cos(pPhys.yaw) * 8
    );
    this.camLook.set(pPhys.x, pPhys.y + 0.8, pPhys.z);
    if (this.racePhase !== 'intro_cam') {
      this.updateRaceCamera(1);
    }
    if (!this.displayBlocked) soundEngine.playCrowdCheer();
    this.presentationTime = 0;
    this.renderAccumulator = 0;
    this.lastTime = performance.now();
    if (this.displayBlocked) this.setDisplayBlocked(true);
    else this.pushHudSnapshot();
  }

  private scheduleNextTick(): void {
    if (this.disposed || this.contextLost) return;
    this.frameId = requestAnimationFrame(() => this.tick());
  }

  public setSceneCovered(covered: boolean): void {
    this.sceneCovered = covered;
  }

  private renderScene(): void {
    this.trackScene?.centerSky(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  private tick(): void {
    if (this.disposed || this.contextLost) return;
    if (document.hidden) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (this.displayBlocked || this.sceneCovered) {
      this.scheduleNextTick();
      return;
    }
    const wallDt = Math.min(MAX_FRAME_TIME, Math.max(0, rawDt));
    if (this.activeMode === 'race' && this.racePhase === 'paused') {
      this.pollGamepadInput();
      this.scheduleNextTick();
      return;
    }
    this.elapsedTotal += wallDt;

    // Auto graphics scaling on slow GPUs
    if (!this.isSoftwareGl && this.settings.graphics === 'auto') {
      if (rawDt > 0.029) {
        this.fastFrameCount = 0;
        this.slowFrameCount++;
        if (this.slowFrameCount > 25 && this.autoScale > 0.4) {
          this.autoScale = Math.max(0.4, this.autoScale - 0.1);
          this.applyResolutionSetting();
          this.slowFrameCount = 0;
        }
      } else {
        this.slowFrameCount = Math.max(0, this.slowFrameCount - 1);
        this.fastFrameCount = rawDt < 0.021 ? this.fastFrameCount + 1 : 0;
        if (this.fastFrameCount > 180 && this.autoScale < 1) {
          this.autoScale = Math.min(1, this.autoScale + 0.05);
          this.applyResolutionSetting();
          this.fastFrameCount = 0;
        }
      }
    }

    // Share one presentation cadence. Physics consumes the accumulated time in fixed steps.
    const interval = this.isSoftwareGl || this.settings.graphics === 'low' ||
      (this.isMobileHardware && this.activeMode !== 'race') ? 1 / 30 : 1 / 60;
    this.renderAccumulator += wallDt;
    this.presentationTime += wallDt;
    if (this.renderAccumulator + .0005 >= interval) {
      this.renderAccumulator = Math.max(0, this.renderAccumulator - interval) % interval;
      const elapsed = this.presentationTime;
      this.presentationTime = 0;
      if (this.activeMode === 'menu_flyover') this.updateMenuFlyover(elapsed);
      else if (this.activeMode === 'garage') this.updateGarageShowroom(elapsed);
      else if (this.activeMode === 'race') this.updateRaceFrame(elapsed, now);
      else if (this.activeMode === 'podium') this.updatePodium();
      this.renderScene();
    }
    this.scheduleNextTick();
  }

  private updateMenuFlyover(dt: number): void {
    if (!this.compiledTrack) return;
    // Track-side elevated front-diagonal sweep across pit lane into Paddock garages, 4 staged cars & hospitality tents
    const pt = getPitPointAtP(this.compiledTrack, this.compiledTrack.pitBoxP);
    const sway = this.elapsedTotal * 0.22;
    const backOffset = 16.5 + Math.sin(sway) * 2.6;
    const trackSideOffset = 13.5 + Math.cos(sway * 0.8) * 2.0;
    _v1.set(
      pt.x - pt.tx * backOffset - pt.rx * trackSideOffset,
      pt.y + 5.6 + Math.sin(sway * 0.6) * 0.6,
      pt.z - pt.tz * backOffset - pt.rz * trackSideOffset
    );
    if (dt === 0) {
      this.camera.position.copy(_v1);
    } else {
      this.camera.position.lerp(_v1, 1 - Math.exp(-3.2 * dt));
    }
    // Aim slightly below the pit apron so all 4 cars + pit garages sit cleanly in the upper viewport
    _v2.set(
      pt.x + pt.tx * 2.5 + pt.rx * 1.8,
      pt.y - 1.55,
      pt.z + pt.tz * 2.5 + pt.rz * 1.8
    );
    this.camera.lookAt(_v2);
  }

  private updateGarageShowroom(dt: number): void {
    if (!this.garageDragActive && !this.settings.reducedMotion) {
      this.garageTurntableAngle += dt * 0.38;
    }
    if (this.garageRig && !this.settings.reducedMotion) {
      updateCarRigAnimation(this.garageRig, {
        steerAngle: Math.sin(this.elapsedTotal * 0.9) * 0.24,
        wheelSpin: 0,
        pitch: 0,
        roll: 0,
        suspensionBounce: Math.sin(this.elapsedTotal * 1.8) * 0.014,
        grime: 0,
        rpmRatio: 0.35 + Math.sin(this.elapsedTotal * 1.4) * 0.15,
        compound: 'hybrid_medium',
        gear: 2,
        speedKmh: 84,
        drivingMode: this.garageRig.wheelType === 'rally' ? 'rally' : 'formula',
        hideDriverHead: false,
        dt,
      });
    }
    if (this.camera.near !== 0.2) {
      this.camera.near = 0.2;
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
    }
    const radius = 6.5;
    this.camera.position.set(
      Math.sin(this.garageTurntableAngle) * radius,
      2.45,
      Math.cos(this.garageTurntableAngle) * radius
    );
    // Look slightly below turntable so hero + flanking cars sit cleanly above the bottom panels
    this.camera.lookAt(0, -1.05, 0);
  }

  private pollGamepadInput(): ControlInput {
    const out: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return out;
    // Embedded browsers can expose getGamepads but block access by permissions policy.
    let pads: (Gamepad | null)[];
    try { pads = navigator.getGamepads(); } catch { return out; }
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) {
      this.prevGamepadPause = this.prevGamepadCam = this.prevGamepadPit = this.prevGamepadMode = false;
      return out;
    }

    const rawAxisX = pad.axes[0] ?? 0;
    out.steer = mapGamepadSteer(rawAxisX);
    out.throttle = pad.buttons[7]?.value ?? 0;
    out.brake = pad.buttons[6]?.value ?? 0;
    out.handbrake = Boolean(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed);

    const modePressed = Boolean(pad.buttons[2]?.pressed);
    if (modePressed && !this.prevGamepadMode && this.racePhase !== 'paused' && this.racePhase !== 'finished') {
      this.toggleDrivingMode();
    }
    this.prevGamepadMode = modePressed;

    const pausePressed = Boolean(pad.buttons[9]?.pressed);
    if (pausePressed && !this.prevGamepadPause) {
      if (this.racePhase === 'paused') {
        this.setPaused(false);
      } else if (this.racePhase === 'racing' || this.racePhase === 'countdown' || this.racePhase === 'intro_cam' || this.racePhase === 'formation') {
        this.onRequestPause?.();
      }
    }
    this.prevGamepadPause = pausePressed;

    const camPressed = Boolean(pad.buttons[3]?.pressed);
    if (camPressed && !this.prevGamepadCam && this.racePhase !== 'finished') {
      this.cycleCamera();
    }
    this.prevGamepadCam = camPressed;

    const pitPressed = Boolean(pad.buttons[4]?.pressed || pad.buttons[5]?.pressed);
    if (pitPressed && !this.prevGamepadPit && this.racePhase === 'racing') {
      const player = this.rules?.racers.find((r) => r.isPlayer);
      this.requestPitStop(player?.pitTargetCompound ?? 'hybrid_medium');
    }
    this.prevGamepadPit = pitPressed;

    return out;
  }

  private getPlayerCombinedInput(): ControlInput {
    if (this.launchConfig?.teamSession === 'reserve_practice') {
      this.activeInputSource = 'none';
      this.rawSteer = 0;
      return { throttle: 0, brake: 0, steer: 0, handbrake: false };
    }
    const gp = this.pollGamepadInput();
    const tiltEnabledInRace =
      this.settings.touch.steeringMode === 'tilt' && this.settings.tilt.enabled;
    const combined = combinePlayerInputs({
      touchInput: this.touchInput,
      tiltSteer: this.tiltSteer,
      tiltEnabledInRace,
      gamepadInput: gp,
      keysHeld: this.keysHeld,
      touchSensitivity: this.settings.touch.steeringSensitivity,
    });
    this.activeInputSource = combined.activeSource;
    this.rawSteer = combined.rawSteer;
    return combined.input;
  }

  private updateRaceFrame(dt: number, nowMs: number): void {
    if (this.resultsSent && this.racePhase === 'finished') {
      this.syncVisualCars(dt);
      this.updateRaceCamera(dt);
      this.updateStartLightsAndSpectators(dt);
      return;
    }
    if (!this.compiledTrack || !this.rules || !this.launchConfig) return;
    // Poll once per rendered frame, so edge-triggered buttons work during intros and pause.
    this.framePlayerInput = this.getPlayerCombinedInput();
    if (this.racePhase === 'paused') return;

    if (this.racePhase === 'intro_cam') {
      this.introCamTimer -= dt;
      const teamIds = [...new Set(this.rules.racers.map(r => r.teamId ?? r.liveryId))];
      const featured = teamIds[Math.max(0, Math.min(teamIds.length - 1, teamIds.length - Math.ceil(this.introCamTimer / 2.8)))];
      const featuredIndex = this.rules.racers.findIndex(r => (r.teamId ?? r.liveryId) === featured);
      const pPhys = this.physicsCars[featuredIndex] ?? this.physicsCars[0];
      if (this.introCamOverridden) {
        this.updateRaceCamera(dt);
      } else {
        const angle = this.introCamTimer * 0.65;
        this.camera.position.set(
          pPhys.x + Math.sin(pPhys.yaw + angle * .25) * 7,
          pPhys.y + 2.5,
          pPhys.z + Math.cos(pPhys.yaw + angle * .25) * 7
        );
        this.camera.lookAt(pPhys.x, pPhys.y + .6, pPhys.z);
      }
      if (this.introCamTimer <= 0) {
        this.leaveGridIntro();
        this.pushHudSnapshot();
      }
      this.syncVisualCars(dt);
      if (pPhys) {
        soundEngine.updateDrivingAudio({
          active: true,
          rpmRatio: pPhys.rpmRatio,
          load: 0,
          gear: pPhys.gear,
          manual: pPhys.transmission === 'manual',
          speedKmh: 0,
          slipAngle: 0,
          surface: pPhys.surface,
          weather: this.resolvedWeather,
          enginePitchBase: getCarById(this.launchConfig.carId).enginePitchBase,
        });
      }
      if (nowMs - this.lastHudPush > 90) {
        this.pushHudSnapshot();
        this.lastHudPush = nowMs;
      }
      return;
    }

    // Keep recording on-track laps after the player finishes. Run the same fixed
    // physics steps faster, with the clock's existing bound on steps per frame.
    // Single-player tactical radio: hold every car and the timing clock together.
    if (this.radioPanelOpen && this.racePhase === 'racing') return;
    const classify = this.playerFinishMs !== null;
    this.accumulator = advanceSimulation(this.accumulator, classify ? dt * (this.isMobileHardware ? 2 : 4) : dt, (step) => {
      if (this.activeMode === 'race') this.stepSimulation(step);
    });
    if (this.activeMode !== 'race') return;

    // Indicator blink cadence (0.42s) + automatic right blinker when boxing for pit lane
    const playerPhysForInd = this.physicsCars.find((c) => c.isPlayer);
    const activeInd: IndicatorState =
      this.indicator !== 'off'
        ? this.indicator
        : this.pitRequested || playerPhysForInd?.inPitCorridor
          ? 'right'
          : 'off';
    if (activeInd !== 'off') {
      this.indicatorBlinkTimer += dt;
      if (this.indicatorBlinkTimer >= 0.42) {
        this.indicatorBlinkTimer = 0;
        this.indicatorBlinkOn = !this.indicatorBlinkOn;
        if (this.indicator !== 'off') {
          soundEngine.playIndicatorClick(this.indicatorBlinkOn);
        }
      }
    } else {
      this.indicatorBlinkTimer = 0;
      this.indicatorBlinkOn = false;
    }

    this.syncVisualCars(dt);
    this.updateParticles(dt);
    this.updateStartLightsAndSpectators(dt);
    this.updateRaceCamera(dt);

    // Update audio engine from player state
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    if (playerPhys) {
      soundEngine.updateDrivingAudio({
        active: !this.rules?.racers.find(racer => racer.isPlayer)?.retirement &&
          (this.racePhase === 'racing' || this.racePhase === 'countdown' || this.racePhase === 'formation'),
        rpmRatio: playerPhys.rpmRatio,
        load: playerPhys.engineLoad,
        gear: playerPhys.gear,
        manual: playerPhys.transmission === 'manual',
        speedKmh: Math.abs(playerPhys.speed) * 3.6,
        slipAngle: playerPhys.slipAngle,
        surface: playerPhys.surface,
        weather: this.resolvedWeather,
        enginePitchBase: getCarById(this.launchConfig.carId).enginePitchBase,
      });
    }

    if (nowMs - this.lastHudPush > 95 || playerPhys?.gear !== this.lastHudGear) {
      this.pushHudSnapshot();
      this.lastHudPush = nowMs;
    }
  }

  private leaveGridIntro(): void {
    const config = this.launchConfig;
    this.racePhase = config && !config.teamSession && !this.rules?.rallyStage &&
      (config.formationLap ?? (config.mode === 'quick_race' || config.mode === 'championship'))
      ? 'formation' : 'countdown';
  }

  private stepFormationLap(dt: number): void {
    const track = this.compiledTrack;
    const rules = this.rules;
    if (!track || !rules) return;
    const next = advanceFormation(this.formationDistance, this.formationSpeed, track.totalLength, dt);
    if (next.distance >= track.totalLength) {
      this.completeFormationLap();
      return;
    }
    const metres = next.distance - this.formationDistance;
    this.formationDistance = next.distance;
    this.formationSpeed = next.speed;
    for (let index = 0; index < this.formationGrid.length; index++) {
      const initial = this.formationGrid[index];
      const car = this.physicsCars[index];
      const point = getInterpolatedTrackPoint(track, initial.s + next.distance / track.totalLength);
      car.x = point.x + point.rx * initial.lateral;
      car.z = point.z + point.rz * initial.lateral;
      car.y = point.y;
      car.yaw = point.yaw;
      car.speed = next.speed;
      car.vx = point.tx * next.speed;
      car.vz = point.tz * next.speed;
      car.wheelSpin += metres / .36;
      car.surface = point.surface;
      const ratios = getCarById(rules.racers[index].carId).gearThresholds;
      car.gear = next.speed < ratios[1] ? 1 : next.speed < ratios[2] ? 2 : 3;
      car.manualGear = car.gear;
      car.rpmRatio = Math.max(.24, next.speed / ratios[car.gear] * .96);
      car.engineLoad = .24;
      car.tyreTemperatureC += dt * .15 * (next.speed / 23);
    }
  }

  private completeFormationLap(): void {
    const track = this.compiledTrack;
    const rules = this.rules;
    if (!track || !rules) return;
    this.formationDistance = track.totalLength;
    this.formationSpeed = 0;
    for (let index = 0; index < this.formationGrid.length; index++) {
      const initial = this.formationGrid[index];
      const car = this.physicsCars[index];
      const racer = rules.racers[index];
      Object.assign(car, {
        x: initial.x, z: initial.z, y: initial.y, yaw: initial.yaw,
        speed: 0, vx: 0, vz: 0, angularVel: 0, steerAngle: 0,
        gear: 1, manualGear: 1, rpmRatio: .24, engineLoad: 0, gearShiftTimer: 0, shiftBlipRpm: 0,
        surface: getInterpolatedTrackPoint(track, initial.s).surface,
        lastProj: undefined, lastPitProj: undefined,
      });
      racer.splineS = racer.lastValidS = initial.s;
      racer.totalProgress = initial.progress;
    }
    this.racePhase = 'countdown';
    soundEngine.resetDrivingGear();
    this.syncVisualCars(0);
    this.updateRaceCamera(1);
    this.pushHudSnapshot();
  }

  private updateNeutralization(dt: number): void {
    const period = this.neutralization;
    const rules = this.rules;
    const track = this.compiledTrack;
    if (!period || !rules || !track) return;
    const leader = getSortedStandings(rules.racers).find(driver => !driver.finished && !driver.retirement);
    for (const driver of rules.racers) {
      if (period.passed.has(driver.id) || driver.finished || driver.retirement) continue;
      if (illegalNeutralizationPass(period, driver, rules.racers, this.physicsCars, track.totalLength)) {
        period.passed.add(driver.id);
        applyPenalty(rules, driver, 'stewards', 'Passing under safety car', 5);
      }
    }
    if (period.kind === 'physical' && leader && period.restartLap === null) {
      const pace = (this.conditions?.wetness ?? 0) > .35 ? 17 : 21;
      const previousSafetyProgress = period.carProgress;
      // Wait for the field instead of letting the pace car disappear up the road.
      period.carProgress = Math.max(leader.totalProgress + 19 / track.totalLength,
        Math.min(period.carProgress + pace * dt / track.totalLength, leader.totalProgress + 58 / track.totalLength));
      if (!this.safetyCar) {
        this.safetyCar = buildSafetyCar(root => root === this.safetyCar);
        this.scene.add(this.safetyCar);
      }
      const car = getInterpolatedTrackPoint(track, period.carProgress);
      this.safetyCar.position.set(car.x, car.y, car.z);
      this.safetyCar.rotation.y = car.yaw;
      const beacon = this.safetyCar.getObjectByName('safety-car-beacon');
      if (beacon) beacon.visible = Math.floor(rules.raceElapsedMs / 240) % 2 === 0;
      const entryGap = computeTrackForwardDelta(previousSafetyProgress % 1, track.pitEntryS);
      if (rules.raceElapsedMs >= period.untilMs && entryGap >= 0 && entryGap <= period.carProgress - previousSafetyProgress) {
        period.restartLap = leader.completedLaps;
        this.safetyCar.visible = false;
        this.queueRadio('Stewards', 'Safety car in. No passing until the line.');
      }
    }
    const clear = !leader || (period.kind === 'virtual' && rules.raceElapsedMs >= period.untilMs) ||
      (period.restartLap !== null && leader.completedLaps > period.restartLap);
    if (clear) {
      this.neutralization = null;
      if (this.safetyCar) {
        this.scene.remove(this.safetyCar);
        disposeResources(this.safetyCar, Object.values(this.textures));
        this.safetyCar = null;
      }
      this.queueRadio('Stewards', 'Green flag. Race on.');
    }
  }

  private stepSimulation(dt: number): void {
    if (!this.compiledTrack || !this.rules || !this.launchConfig || this.resultsSent) return;
    const track = this.compiledTrack;
    const rules = this.rules;
    if (this.racePhase === 'formation') {
      this.stepFormationLap(dt);
      return;
    }
    const playerInput = this.framePlayerInput;
    this.lastHandbrakeHeld = playerInput.handbrake;

    const allowMovement = rules.countdownLights < 0;
    const wetness = this.conditions?.wetness ?? 0;
    const pitStatuses: Record<string, PitStatus> = {};
    const teamKeys = [...new Set(rules.racers.map(racer => racer.teamId ?? racer.id))];
    for (const r of rules.racers) {
      pitStatuses[r.id] = r.pitStatus;
    }

    const collisionEvents: CollisionEvent[] = [];
    const simSubsteps = allowMovement ? 2 : 1;
    const simSubDt = dt / simSubsteps;
    const runningIndices = rules.racers.flatMap((racer, index) =>
      !racer.finished && !racer.retirement && (!rules.rallyStage || racer.stageReleased) ? [index] : []);
    const runningCars = runningIndices.map(index => this.physicsCars[index]);
    const runningCarIds = runningIndices.map(index => rules.racers[index].carId);
    const wakes = this.physicsCars.map((car) => allowMovement ? aerodynamicWake(car, runningCars) : 0);
    const reserveDriving = this.launchConfig.teamSession === 'reserve_practice';

    for (let sub = 0; sub < simSubsteps; sub++) {
      const traffic = allowMovement ? captureAiTraffic(track, runningCars) : undefined;
      for (let i = 0; i < this.physicsCars.length; i++) {
        const phys = this.physicsCars[i];
        const racer = rules.racers[i];
        if (!phys || !racer || racer.retirement) continue;
        if (racer.pitStatus === 'servicing') {
          phys.engineLoad = 0;
          phys.rpmRatio += (.22 - phys.rpmRatio) * (1 - Math.exp(-simSubDt * 14));
          continue;
        }
        if (rules.rallyStage && (racer.stageStartOffsetMs ?? 0) > rules.raceElapsedMs) {
          phys.vx = 0; phys.vz = 0; phys.speed = 0; phys.rpmRatio = .2; phys.engineLoad = 0;
          continue;
        }
        if (rules.rallyStage && allowMovement && !racer.stageReleased) {
          const startS = 1 - RALLY_START_DISTANCE / track.totalLength;
          const start = getInterpolatedTrackPoint(track, startS);
          phys.x = start.x; phys.y = start.y; phys.z = start.z; phys.yaw = start.yaw;
          phys.lastProj = undefined;
          phys.lastPitProj = undefined;
          racer.splineS = racer.lastValidS = startS;
          racer.totalProgress = startS - 1;
          racer.stageReleased = true;
          racer.currentLapStartMs = racer.stageStartOffsetMs ?? rules.raceElapsedMs;
          if (racer.isPlayer && (racer.stageStartOffsetMs ?? 0) > 0) {
            this.queueRadio('Engineer', 'Stage start. Your clock is running.');
          }
        }
        const carStepDt = simSubDt;

        const stats = racer.isPlayer && this.playerStats ? this.playerStats :
          applyWeekendUpgrade(getCarById(racer.carId).stats, racer.teamId === 'player_team' ? this.launchConfig.strategy?.upgrade : undefined);
        let input: ControlInput;
        if (racer.isPlayer && !racer.finished) {
          phys.transmission = reserveDriving ? 'automatic' : this.settings.transmission;
          phys.drivetrain = this.settings.drivetrain;
          input = reserveDriving && allowMovement
            ? computeAiInput(phys, runningCars, pitStatuses, track, rules.difficulty, .93, rules.weather, false, wetness,
              carStepDt, false, { ...racer, stats }, traffic)
            : { ...playerInput, reverseOnBrake: !reserveDriving };
          if (this.settings.assists.pitSteerAssist && allowMovement) {
            const assistSteer = rules.rallyStage ? null : computePitSteerAssist(phys, track, this.pitRequested, racer.pitStatus);
            if (assistSteer !== null) {
              input.steer = Math.max(-1, Math.min(1, input.steer * 0.45 + assistSteer));
            }
          }
          phys.pitLimiterActive = phys.inPitLane;
          if (!rules.rallyStage && this.pitRequested && this.settings.assists.pitSteerAssist && allowMovement) {
            const toEntry = ((track.pitEntryS - racer.splineS + 1) % 1) * track.totalLength;
            const metres = phys.inPitCorridor ? (PIT_LIMIT_START - phys.pitLaneP) * track.pitLength
              : toEntry + PIT_LIMIT_START * track.pitLength;
            const target = Math.max(0,track.spec.pitSpeedLimitKmh / 3.6 - 1);
            const safeSpeed = Math.sqrt(target * target + 2 * (wetness > .3 ? 5 : 7) * Math.max(0,metres - 6));
            if (metres >= 0 && phys.speed > safeSpeed) {
              input.throttle = 0;
              input.brake = Math.max(input.brake, Math.min(1,.55 + (phys.speed-safeSpeed)*.12));
            }
          }

        } else if (!allowMovement) {
          input = { throttle: .28, brake: 0, steer: 0, handbrake: false };
        } else {
          const aiProfile = CHAMPIONSHIP_AI.find((a) => a.id === racer.id);
          let pitCall = this.aiPitCalls.get(racer.id);
          if (racer.pitStatus === 'released' && pitCall) {
            this.aiLastStopLaps.set(racer.id, pitCall.lap);
            this.aiPitCalls.delete(racer.id);
            pitCall = undefined;
          } else if (pitCall && racer.pitStatus === 'on_track' && racer.lap > pitCall.lap) {
            this.aiPitCalls.delete(racer.id);
            pitCall = undefined; // A missed entry expires; a committed stop does not.
          }
          if (allowMovement && !rules.rallyStage && !racer.finished && !pitCall && racer.pitStatus === 'on_track' &&
              racer.splineS > track.pitEntryS - .056 && racer.splineS < track.pitEntryS) {
            const lastStopLap = this.aiLastStopLaps.get(racer.id) ?? -1;
            const scheduled = this.aiStops.get(racer.id)?.find(stop => stop.lap > lastStopLap);
            const teamBoxBusy = rules.racers.some(other => other !== racer && other.teamId === racer.teamId &&
              (this.aiPitCalls.has(other.id) || (other.pitStatus !== 'on_track' && other.pitStatus !== 'released')));
            const laneBusy = this.aiPitCalls.size >= 3;
            const required = rules.mode === 'championship' ? minimumStops(rules.totalLaps) : 0;
            const served = rules.pitStopsByRacer[racer.id] ?? 0;
            const dueLap = Math.max(1,Math.min(rules.totalLaps - (required - served),
              Math.floor(rules.totalLaps * (served + 1) / (required + 1)) + i % 3 - 1));
            const compulsory = served < required && racer.lap >= dueLap && racer.lap > lastStopLap &&
              (!teamBoxBusy || racer.lap >= rules.totalLaps - (required - served));
            const compound = rivalPitCompound({
              profile: this.aiRacePaces.get(racer.id) ?? 'adaptive', wetness, weather: rules.weather,
              driverOrder: teamKeys.indexOf(racer.teamId ?? racer.id), teams: teamKeys.length, current: racer.compound,
              dry: this.dryCompound, wear: racer.tyreWear, lap: racer.lap, totalLaps: rules.totalLaps, lastStopLap,
              teamBoxBusy: teamBoxBusy || laneBusy, damage: structuralFailure(racer.partDamage) ? 1 : racer.partDamage.frontWing,
              scheduled,
            }) ?? (compulsory ? wetness > .55 ? 'wet_tread' : this.dryCompound : null);
            if (compound) {
              pitCall = { compound, lap: racer.lap };
              this.aiPitCalls.set(racer.id, pitCall);
              racer.pitTargetCompound = compound;
              if (Math.random() < .42 && racer.id !== 'ai_teammate' && !this.neutralization &&
                  rules.raceElapsedMs >= this.nextTeamUpdateMs && !(this.radio && this.radio.untilMs > rules.raceElapsedMs)) {
                const rival = getLiveryById(racer.liveryId).team;
                const ownCar = rules.racers.find(driver => driver.isPlayer);
                const response = ownCar && ownCar.tyreWear > .6
                  ? 'Our tyres are worn too. Consider covering this stop.'
                  : 'We can stay out for clear air. Watch the gap after their stop.';
                this.queueRadio('Engineer', racer.name + ': "Box for ' + COMPOUND_SPECS[compound].short +
                  '." ' + response, undefined, undefined, rival);
                this.nextTeamUpdateMs = rules.raceElapsedMs + 27000;
              }
            }
          }
          phys.pitLimiterActive = phys.inPitLane;
          input = computeAiInput(
            phys,
            runningCars,
            pitStatuses,
            track,
            rules.difficulty,
            aiProfile?.pace ?? 0.92,
            rules.weather,
            Boolean(pitCall),
            wetness,
            carStepDt,
            !rules.rallyStage && !this.neutralization,
            { stats, compound: racer.compound, tyreWear: racer.tyreWear, partDamage: racer.partDamage },
            traffic,
          );
          if (racer.teamId === 'player_team' && !racer.isPlayer && this.launchConfig?.strategy?.numberOneDriverRacerId === 'player') {
            const leader = rules.racers.find((driver) => driver.isPlayer);
            if (leader && !leader.finished && !racer.finished && leader.totalProgress < racer.totalProgress &&
                racer.totalProgress - leader.totalProgress < .009) {
              input.throttle = Math.min(input.throttle, .34);
              input.brake = Math.max(input.brake, .04);
              phys.paceMode = 'eco';
            }
          }

          const underYellow = isUnderLocalYellow(this.incidents, racer.splineS, rules.raceElapsedMs);
          if (allowMovement && racer.pitStatus === 'on_track') {
            const profile = this.aiRacePaces.get(racer.id) ?? 'adaptive';
            phys.paceMode = underYellow || wetness > .72 || racer.tyreWear > .75 || phys.ersEnergy < .18
              ? 'eco' : profile === 'conserve' ? 'eco'
                : profile === 'attack' && racer.tyreWear < .62 && phys.ersEnergy > .18 ? 'overtake'
                  : profile === 'weather' && wetness > .35 ? 'eco'
                    : wakes[i] > .38 && input.throttle > .86 && phys.ersEnergy > .43 ? 'overtake' : 'balanced';
          }
          if (underYellow) {
            input.throttle = Math.min(input.throttle, 0.32);
            if (Math.abs(phys.speed) > 42) input.brake = Math.max(input.brake, 0.28);
          }
          if (racer.id === 'ai_teammate' && rules.raceElapsedMs < this.teammateYieldUntilMs &&
              !this.neutralization && !underYellow && racer.pitStatus === 'on_track') {
            const player = rules.racers.find(driver => driver.isPlayer);
            const gap = player ? (player.totalProgress - racer.totalProgress) * track.totalLength : 0;
            const passed = this.swapDirection === 'take' ? gap > 5 : gap < -5;
            if (!player || player.pitStatus !== 'on_track' || Math.abs(gap) > 75 || player.retirement) {
              this.teammateYieldUntilMs = 0;
            } else if (passed) {
              this.teammateYieldUntilMs = 0;
              this.queueRadio('Engineer', 'Swap complete. Both cars back to race pace.');
            } else if (this.swapDirection === 'take' && phys.lastProj && Math.abs(phys.lastProj.curvature) < .005) {
              input.throttle = Math.min(input.throttle, .18);
            }
          }
          if (racer.finished) {
            input.throttle = Math.abs(phys.speed) < 16 ? 0.18 : 0;
            input.brake = Math.abs(phys.speed) > 23 ? 0.25 : 0;
          }
        }

        if (this.neutralization && !phys.inPitCorridor && !racer.finished) {
          const speed = Math.abs(phys.speed);
          const cap = neutralizedSpeed(this.neutralization, racer, rules.racers, this.physicsCars, track.totalLength, wetness > .35);
          input.throttle = speed < cap ? Math.min(input.throttle, .55) : 0;
          if (speed > cap + 1) input.brake = Math.max(input.brake, Math.min(.7, (speed - cap) * .08));
          phys.paceMode = 'eco';
        }

        if ((rules.mode === 'championship' || rules.mode === 'quick_race') && structuralFailure(racer.partDamage)) {
          input.throttle = Math.min(input.throttle, .28);
          if (Math.abs(phys.speed) > 25) input.brake = Math.max(input.brake, .32);
        }
        const stepRes = stepCarPhysics(
          phys,
          input,
          racer.carId,
          stats,
          racer.compound,
          racer.tyreWear,
          racer.partDamage,
          rules.weather,
          this.settings.assists,
          track,
          carStepDt,
          track.spec.pitSpeedLimitKmh,
          allowMovement,
          rules.raceElapsedMs / 1000,
          wetness,
          wakes[i],
        );
        if (racer.isPlayer) this.playerWake = wakes[i];
        if (racer.isPlayer && allowMovement && !racer.finished) {
          const speed = Math.abs(phys.speed);
          this.telemetry.distanceKm += speed * carStepDt / 1000;
          this.telemetry.peakSpeedKmh = Math.max(this.telemetry.peakSpeedKmh, speed * 3.6);
          this.telemetry.peakTyreTempC = Math.max(this.telemetry.peakTyreTempC, phys.tyreTemperatureC);
          this.telemetry.peakRpmRatio = Math.max(this.telemetry.peakRpmRatio, phys.rpmRatio);
          this.telemetry.tyreWearUsed += Math.min(1 - racer.tyreWear, stepRes.wearDelta);
        }

        racer.tyreWear = Math.min(1, racer.tyreWear + stepRes.wearDelta);
        racer.partDamage = stepRes.newDamage;
        racer.damage = aggregateDamage(racer.partDamage);
        if (stepRes.barrierEvents.length > 0) {
          collisionEvents.push(...stepRes.barrierEvents);
        }

        // Spawn surface dust/spray from rear wheels & skid marks on final substep
        const spawnParticleProb = this.settings.graphics === 'low' || (this.isMobileHardware && this.autoScale < 0.9) ? 0.18 : 0.42;
        if (this.playerFinishMs === null && sub === simSubsteps - 1 && allowMovement && Math.abs(phys.speed) > 10) {
          const isLoose = phys.surface !== 'asphalt' || wetness > 0.25;
          if ((isLoose || phys.isDrifting) && Math.random() < spawnParticleProb) {
            const spray = wetness > 0.25 ? 'rain' : rules.weather;
            this.spawnSurfaceParticle(phys, spray, -1);
            this.spawnSurfaceParticle(phys, spray, 1);
          }
          if (phys.isDrifting && Math.random() < (this.isMobileHardware ? 0.12 : 0.35)) {
            this.spawnSkidMark(phys);
          }
        }
      }

      if (allowMovement) {
        // Cars on cooldown, retired cars, and staged crews cannot block cars still racing.
        const runningDamage = runningIndices.map(index => rules.racers[index].partDamage);
        const carHits = resolveCarCollisions(runningCars, runningCarIds, runningDamage, track);
        if (carHits.length > 0) {
          collisionEvents.push(...carHits);
          for (const r of rules.racers) {
            r.damage = aggregateDamage(r.partDamage);
          }
        }
      }
    }

    // Impact sparks, audio, diagnostics & camera trauma
    const playerPre = rules.racers.find(racer => racer.isPlayer);
    for (const ev of collisionEvents) {
      const sparkCount = Math.min(7, Math.max(3, Math.round(ev.severity * 7)));
      for (let s = 0; s < sparkCount; s++) {
        this.spawnSparkParticle(ev.x, ev.y, ev.z, ev.severity);
      }
      if (ev.carAId === 'player' || ev.carBId === 'player') {
        this.lastCollisionLabel = ev.label ?? ev.type;
        if (ev.severity >= 0.48 && playerPre) playerPre.cleanRace = false;
        soundEngine.playImpact(ev.severity, ev.type === 'car');
        this.cameraTrauma = Math.min(1, this.cameraTrauma + ev.severity * 0.55);
      }
    }

    if (this.isDebugMode) {
      this.updateDebugVisualization(dt, collisionEvents);
    }

    const prevPlayerPenalties = playerPre?.penaltySeconds ?? 0;
    const prevLap = playerPre?.completedLaps ?? 0;
    const prevMissedPit = playerPre?.pitMissedNotified ?? false;

    const events = stepRaceRules(
      rules,
      track,
      this.physicsCars,
      dt,
      false // Clutches hold every car stationary until lights out.
    );
    for (const racer of rules.racers) {
      if (racer.finished || racer.retirement) this.aiPitCalls.delete(racer.id);
    }
    if (allowMovement) {
      this.raceTiming?.record(rules.racers, rules.raceElapsedMs);
      if (!rules.rallyStage && (rules.mode === 'championship' || rules.mode === 'quick_race')) {
        const incident = collectRaceIncidents(this.incidents, rules.racers, this.physicsCars, collisionEvents, rules.raceElapsedMs);
        if (incident) {
          for (const evidence of this.incidents) {
            if (evidence.timeMs !== rules.raceElapsedMs || evidence.kind !== 'contact' || (evidence.severity ?? 0) < .55) continue;
            const accused = evidence.unsafeRejoinId ?? evidence.responsibleId;
            const driver = rules.racers.find(r => r.id === accused);
            if (!driver) continue;
            const reason = evidence.unsafeRejoinId ? 'unsafe_rejoin' : 'contact';
            const pending = this.stewardReviews.find(r => r.driverId === accused && r.reason === reason &&
              r.verdict === 'pending' && r.incidentMs === undefined && evidence.timeMs - r.filedAtMs <= 14000);
            if (pending) pending.incidentMs = evidence.timeMs;
            else this.stewardReviews.push({driverId:driver.id, driverName:driver.name, reason, filedAtMs:evidence.timeMs,
              incidentMs:evidence.timeMs, verdict:'pending'});
          }
        }
        if (incident && (incident.severity ?? 0) >= .7 && incident.kind !== 'spin' && !this.neutralization) {
          this.neutralization = startNeutralization(incident.severity!, rules.raceElapsedMs, getSortedStandings(rules.racers), track.totalLength);
          this.queueRadio('Stewards', this.neutralization.kind === 'physical'
            ? 'Safety car deployed. Hold position.' : 'Virtual safety car. Slow down. No passing.');
        }
        this.updateNeutralization(dt);
        if (incident && !this.neutralization && rules.raceElapsedMs - this.lastIncidentCommentMs >= 5600) {
          this.lastIncidentCommentMs = rules.raceElapsedMs;
          this.queueRadio('Stewards', 'Local yellow. ' + incident.drivers.join(' and ') +
            (incident.kind === 'contact' ? ' made contact.' : incident.kind === 'impact' ? ' hit a barrier.' : ' spun.'));
        }
      }
    }

    if (events.pitEvent === 'entered') {
      soundEngine.playPitCue('enter');
      soundEngine.playCoachCallout('Inside pit lane, hold speed under the limit.');
    } else if (events.pitEvent === 'servicing') {
      soundEngine.playPitCue('enter');
      soundEngine.playCoachCallout('Hold position, pit crew servicing car.');
    } else if (events.pitEvent === 'released') {
      soundEngine.playPitCue('release');
      soundEngine.playCoachCallout('Go go go, fresh tyres fitted!', 'high');
      this.pitRequested = false;
      this.lastSevereDamageWarned = false;
    }

    if (rules.countdownLights > 0 && rules.countdownLights !== this.lastCountdownLight) {
      this.lastCountdownLight = rules.countdownLights;
      this.pushHudSnapshot();
      soundEngine.playStartLight(false);
    }
    if (events.lightsOutJustHappened) {
      this.racePhase = 'racing';
      this.broadcastPosition = getSortedStandings(rules.racers).findIndex((racer) => racer.isPlayer) + 1;
      soundEngine.playStartLight(true);
      if (this.launchConfig.mode === 'free_run') {
        soundEngine.playCoachCallout('Free run active. Switch between Formula and Rally anytime.');
      } else if (rules.rallyStage) {
        this.queueRadio('Commentary', 'Special stage underway. Road order is set; each crew runs against the stage clock.');
      } else if (this.launchConfig.mode === 'quick_race' || this.launchConfig.mode === 'championship') {
        const start = getVenueRules(track.spec.id);
        this.queueRadio('Commentary', (start.start === 'marshal' ? 'The marshal waves us away. ' : 'The lights are out. ') + start.cue.replace(' · ', '. ') + '.');
      }
      this.pushHudSnapshot();
    }

    const player = rules.racers.find((r) => r.isPlayer);
    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    this.decideStewardReviews();
    if (player && this.racePhase === 'racing' && (rules.mode === 'quick_race' || rules.mode === 'championship')) {
      if (!rules.rallyStage && !player.finished && !player.retirement && !this.neutralization &&
          player.pitStatus === 'on_track' && rules.raceElapsedMs >= this.nextTeamUpdateMs &&
          !(this.radio && this.radio.untilMs > rules.raceElapsedMs)) {
        const ahead = getInterpolatedTrackPoint(track, player.splineS + 120 / track.totalLength);
        const notes = [
          'Next section: ' + ahead.surface + '. Finish braking before turn-in.',
          player.tyreWear > .55 ? 'Wear is climbing. Short-shift out of slow corners.' : 'Tyres look good. Keep the exits tidy.',
          this.resolvedWeather === 'rain' ? 'Wet track. Stay off the painted kerbs.' : 'Use the full road on exit where the flags are green.',
          'Energy at ' + Math.round((playerPhys?.ersEnergy ?? 0) * 100) + ' percent. Save deployment for the straight.',
        ];
        const profile = this.launchConfig.strategy?.profile;
        if (profile === 'attack') notes.push('We are on the attack plan. Build speed before the next passing zone.');
        if (profile === 'conserve') notes.push('We want a longer stint. Keep wheelspin down on exit.');
        const nextNote = (this.lastTeamNote + 1 + Math.floor(Math.random() * (notes.length - 1))) % notes.length;
        this.lastTeamNote = nextNote;
        this.queueRadio('Engineer', notes[nextNote]);
        this.nextTeamUpdateMs = rules.raceElapsedMs + 28000 + Math.random() * 23000;
      }
      if (rules.raceElapsedMs >= this.interviewDueMs && !this.neutralization && !this.pitRequested &&
          player.pitStatus === 'on_track' && !player.finished && !rules.rallyStage &&
          !(this.radio && this.radio.untilMs > rules.raceElapsedMs)) {
        const order = getSortedStandings(rules.racers);
        const rivals = order.filter(r => !r.isPlayer && !r.finished && !r.retirement && r.teamId !== player.teamId);
        if (rivals.length) {
          const index = this.interviewIndex++;
          const guest = rivals[index % rivals.length];
          const team = getLiveryById(guest.liveryId).team;
          const principal = index % 2 === 1;
          const question = ['How are the tyres?', 'Can you gain places?', 'How is the track?', 'What is the pit plan?'][index % 4];
          const answer = principal
            ? guest === order[0] ? 'We are defending the lead. No unnecessary risks.' : guest.name + ' is P' + (order.indexOf(guest)+1) + '. We need clean exits to attack.'
            : guest.name + ' has ' + Math.round(100*(1-guest.tyreWear)) + '% left. ' + (this.aiPitCalls.has(guest.id) ? 'We are boxing now.' : 'We are monitoring the wear.');
          const stops = rules.pitStopsByRacer[guest.id] ?? 0;
          const nextStop = this.aiStops.get(guest.id)?.find(stop => stop.lap > guest.lap);
          const reply = index % 4 === 2
            ? wetness > .35 ? 'The surface is wet. We need a smooth throttle on exit.' : 'Grip is good. We are watching the surface transitions.'
            : index % 4 === 3 ? stops + ' stops so far. ' + (nextStop ? 'Our next window is lap ' + nextStop.lap + '.' : 'We will react to tyre wear.') : answer;
          this.queueRadio('Commentary',question + ' / ' + reply,undefined,undefined,team + (principal ? ' principal' : ' engineer'));
        }
        this.interviewDueMs = rules.raceElapsedMs + 52000;
      }
      const failure = structuralFailure(player.partDamage);
      if (!rules.rallyStage && failure && !failure.critical && !this.lastDamageCall) {
        this.lastDamageCall = true;
        if (!this.pitRequested) this.requestPitStop(player.compound);
        this.queueRadio('Engineer', 'Structural damage. Ease off and box now to retire the car. We cannot repair this in the race.');
      }
      if (rules.raceElapsedMs - this.lastBroadcastMs > 8500 && player.completedLaps > this.broadcastLap) {
        const order = getSortedStandings(rules.racers);
        const position = order.indexOf(player) + 1;
        const previousPosition = this.broadcastPosition;
        this.broadcastPosition = position;
        this.broadcastLap = player.completedLaps;
        this.lastBroadcastMs = rules.raceElapsedMs;
        if (!player.finished && player.lap < rules.totalLaps) {
          if (previousPosition > position) this.queueRadio('Commentary', player.name + ' gains ground and is now P' + position + '.');
          else if (previousPosition < position) this.queueRadio('Commentary', player.name + ' crosses the line P' + position + '. A place lost since the last lap.');
          else if (player.bestLapMs === player.lastLapMs && player.lastLapMs !== null) this.queueRadio('Engineer', 'Personal best. Keep that rhythm through the next surface change.');
        }
      }
    }

    if (player && !prevMissedPit && player.pitMissedNotified) {
      soundEngine.playCoachCallout('Missed pit entry, stay out one more lap.', 'high');
    }

    if (player && this.launchConfig.teamSession === 'reserve_practice' && player.completedLaps >= this.rules.totalLaps) {
      this.finishSessionEarly();
      return;
    }
    if (player && this.launchConfig.teamSession === 'practice' &&
      player.completedLaps >= this.rules.totalLaps) {
      this.finishSessionEarly();
      return;
    }

    // Evaluate Mode Assist, Upcoming Surface Cue & Audio Coach Instructions for Player
    if (playerPhys && allowMovement) {
      const hasCoDriver = !!player && (rules.rallyStage || getCarById(player.carId).cockpit.defaultWheelType === 'rally');
      if (hasCoDriver && player && !player.finished && (!rules.rallyStage || player.stageReleased) && playerPhys.speed > 5) {
        const lookahead = Math.min(120, Math.max(52, Math.abs(playerPhys.speed) * 4));
        const remaining = rules.rallyStage ? ((rallyFinishFraction(track.spec) - player.splineS + 1) % 1) * track.totalLength : Infinity;
        if (remaining > lookahead + 12) {
          const entrance = getInterpolatedTrackPoint(track, player.splineS + lookahead / track.totalLength);
          const exit = getInterpolatedTrackPoint(track, player.splineS + Math.min(lookahead + 40, remaining) / track.totalLength);
          const turn = Math.atan2(exit.tx * entrance.tz - exit.tz * entrance.tx, entrance.tx * exit.tx + entrance.tz * exit.tz);
          const corner = Math.abs(turn) > .19 ? (Math.abs(turn) > .52 ? 'Tight ' : 'Easy ') + (turn > 0 ? 'left' : 'right') : null;
          const surface = entrance.surface !== playerPhys.surface ? entrance.surface : null;
          const call = corner ?? (surface ? surface[0].toUpperCase() + surface.slice(1) + ' ahead' : null);
          if (call && call !== this.lastCoDriverZone) this.queueRadio('Co-driver', call + '.');
          this.lastCoDriverZone = call;
        }
      }
      const effModeAssist = this.launchConfig.modeAssist ?? this.settings.assists.modeAssist;
      const prevAutoTarget = playerPhys.targetDrivingMode;
      const prevUpcoming = this.lastUpcomingCue;
      const assistRes = evaluateModeAssist(playerPhys, track, effModeAssist, dt);
      this.lastSuggestedMode = assistRes.suggestedMode;
      this.lastUpcomingCue = assistRes.upcomingCue;
      if (playerPhys.targetDrivingMode !== prevAutoTarget) {
        soundEngine.playModeSwitch(playerPhys.targetDrivingMode);
        rules.activeNotice = {
          text: `AUTO SWITCH: ${playerPhys.targetDrivingMode.toUpperCase()} MODE`,
          tone: 'info',
          ttl: 1.4,
        };
      }
      if (!hasCoDriver && assistRes.upcomingCue && assistRes.upcomingCue !== prevUpcoming) {
        const cue = assistRes.upcomingCue;
        if (cue.includes('GRAVEL')) {
          soundEngine.playCoachCallout('Gravel ahead, prepare Rally mode.');
        } else if (cue.includes('RED CLAY')) {
          soundEngine.playCoachCallout('Red clay ahead, prepare Rally mode.');
        } else if (cue.includes('WET MUD')) {
          soundEngine.playCoachCallout('Wet mud ahead, switch to Rally.');
        } else if (cue.includes('ASPHALT')) {
          soundEngine.playCoachCallout('Asphalt ahead, prepare Formula mode.');
        } else if (cue.includes('HAIRPIN') || cue.includes('BRAKING')) {
          soundEngine.playCoachCallout('Heavy braking zone ahead.');
        }
      }
    }

    if (player && player.damage > 0.45 && !this.lastSevereDamageWarned) {
      this.lastSevereDamageWarned = true;
      soundEngine.playCoachCallout(rules.rallyStage
        ? 'Heavy damage. Reduce speed and reach the finish if you can.'
        : 'Heavy damage. Box for repairs.', 'high');
    } else if (player && player.damage < 0.15) {
      this.lastSevereDamageWarned = false;
    }

    if (player && player.penaltySeconds > prevPlayerPenalties) {
      soundEngine.playPitCue('penalty');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
    }

    if (this.launchConfig.teamSession === 'qualifying' && rules.raceElapsedMs >= 360_000) {
      this.finishSessionEarly();
      return;
    }
    if (player && this.launchConfig.mode === 'championship' && !rules.rallyStage) {
      const stopIndex = rules.pitStopsByRacer.player ?? 0;
      const stop = this.liveStops[stopIndex];
      if (stop && player.lap >= stop.lap && this.strategyWindowCalled !== stopIndex) {
        this.strategyWindowCalled = stopIndex;
        this.setPitCompound(stop.compound);
        this.queueRadio('Engineer', 'Pit window open. We have ' + COMPOUND_SPECS[stop.compound].name + ' ready when you call box.');
      }
      if (player.completedLaps > prevLap && player.lap === rules.totalLaps && !player.finished) {
        this.queueRadio('Commentary', 'Final lap. The chequered flag is next time around.');
      }
    }

    // Time trial ghost recording & playback
    if (this.launchConfig.mode === 'time_trial' && !this.launchConfig.teamSession && player && playerPhys && allowMovement) {
      const lapElapsedSec = (rules.raceElapsedMs - player.currentLapStartMs) / 1000;
      if (player.completedLaps > prevLap && player.lastLapMs !== null && player.cleanRace) {
        if (this.lastRecordedBestLapMs === null || player.lastLapMs < this.lastRecordedBestLapMs) {
          this.lastRecordedBestLapMs = player.lastLapMs;
          this.ghostPlaybackFrames = [...this.currentGhostFrames];
          if (!this.ghostRig) {
            this.ghostRig = buildDirtFormulaCar(
              this.launchConfig.carId,
              this.launchConfig.equipped.liveryId,
              this.textures,
              true
            );
            this.scene.add(this.ghostRig.root);
          }
          this.ghostRig.root.visible = this.settings.showGhost;
          this.onBestTimeTrialLap?.(
            track.spec.id,
            player.carId,
            player.lastLapMs,
            this.currentGhostFrames
          );
        }
        this.currentGhostFrames = [];
        this.lastGhostSampleTime = -1;
      } else if (player.completedLaps > prevLap) {
        this.currentGhostFrames = [];
        this.lastGhostSampleTime = -1;
      }

      if (lapElapsedSec - this.lastGhostSampleTime >= 0.1) {
        this.lastGhostSampleTime = lapElapsedSec;
        this.currentGhostFrames.push({
          t: lapElapsedSec,
          x: playerPhys.x,
          y: playerPhys.y,
          z: playerPhys.z,
          yaw: playerPhys.yaw,
          pitch: playerPhys.pitch,
          roll: playerPhys.roll,
          steer: playerPhys.steerAngle,
        });
      }
    }

    if (allowMovement && rules.raceElapsedMs - this.lastAtmosphereUpdateMs >= 130) {
      this.lastAtmosphereUpdateMs = rules.raceElapsedMs;
      const previous = this.resolvedWeather;
      this.conditions = sampleSessionConditions(
        track.spec, this.launchConfig.weather, this.launchConfig.light ?? 'venue',
        rules.raceElapsedMs / 1000, this.launchConfig.mode !== 'time_trial'
      );
      this.resolvedWeather = this.conditions.weather;
      rules.weather = this.resolvedWeather;
      this.rainInst.visible = rules.weather === 'rain' || rules.weather === 'snow';
      (this.rainInst.material as THREE.MeshBasicMaterial).color.setHex(rules.weather === 'snow' ? 0xeaf7ff : 0xcbd5e1);
      (this.rainInst.material as THREE.MeshBasicMaterial).opacity = rules.weather === 'snow' ? .68 : .42;
      this.applyTrackAtmosphere(track, rules.weather, this.conditions);
      if (previous !== rules.weather && this.racePhase === 'racing') {
        const wet = rules.weather === 'rain';
        rules.activeNotice = {
          text: rules.weather === 'snow' ? 'SNOW FALLING · FIT SNOW STUDS' : rules.weather === 'dust' ? 'DUST IN THE AIR · SAVE SPEED THROUGH LOOSE CORNERS' : wet ? 'RAIN ARRIVING · GRIP WILL FALL' : previous === 'snow' ? 'SNOW CLEARING · GRIP RECOVERING' : 'RAIN STOPPED · TRACK STILL WET',
          tone: 'info',
          ttl: 3,
        };
        soundEngine.playCoachCallout(wet ? 'Rain arriving. Brake earlier as the track gets wet.' :
          'Rain has stopped. Keep the wet tyres until the track dries.', 'high');
      }
    }

    // Tutorial & Hybrid Practice progression checks + Voice Coach guidance
    if (this.launchConfig.mode === 'tutorial' && player && playerPhys) {
      const lesson = this.launchConfig.tutorialLesson ?? 'drifting';
      if (lesson === 'first_drive') {
        const speedKmh = Math.abs(playerPhys.speed) * 3.6;
        if (this.tutorialStep === 0 && speedKmh >= 42) this.tutorialStep = 1;
        else if (this.tutorialStep === 1 && Math.abs(playerInput.steer) > 0.15 && speedKmh > 12 && !playerPhys.offTrack) this.tutorialStep = 2;
        else if (this.tutorialStep === 2 && speedKmh < 4 && playerInput.brake > 0.2) this.tutorialStep = 3;
      } else if (lesson === 'hybrid_practice') {
        if (this.tutorialStep === 0 && playerPhys.surface !== 'asphalt') this.tutorialStep = 1;
        if (this.tutorialStep === 1 && playerPhys.targetDrivingMode === 'rally') this.tutorialStep = 2;
        if (this.tutorialStep === 2 && (rules.practice?.completedRuns ?? 0) >= 1) this.tutorialStep = 3;
      } else if (lesson === 'drifting') {
        if (this.tutorialStep === 0 && Math.abs(playerPhys.speed) * 3.6 > 55) this.tutorialStep = 1;
        if (this.tutorialStep === 1 && playerPhys.isDrifting) this.tutorialStep = 2;
        if (this.tutorialStep === 2 && player.driftScore >= 120) this.tutorialStep = 3;
      } else if (lesson === 'pitting') {
        if (this.tutorialStep === 0 && this.pitRequested) this.tutorialStep = 1;
        if (this.tutorialStep === 1 && playerPhys.inPitLane) this.tutorialStep = 2;
        if (this.tutorialStep === 2 && (rules.pitStopsByRacer[player.id] ?? 0) >= 1) this.tutorialStep = 3;
      } else if (lesson === 'rejoining') {
        if (this.tutorialStep === 0 && playerPhys.offTrack) this.tutorialStep = 1;
        if (this.tutorialStep === 1 && !playerPhys.offTrack) this.tutorialStep = 2;
        if (this.tutorialStep === 2 && !player.wrongWay && Math.abs(playerPhys.speed) * 3.6 > 60) this.tutorialStep = 3;
      }

      if (this.tutorialStep !== this.lastTutorialVoiceStep && allowMovement) {
        this.lastTutorialVoiceStep = this.tutorialStep;
        const voiceMap: Record<TutorialLesson, string[]> = {
          first_drive: [
            'Accelerate on the straight to forty two kilometers per hour.',
            'Ease off the throttle. Make a small steering correction.',
            'Straighten the car, then brake to a full stop.',
            'First drive complete. Try hybrid practice next.',
          ],
          hybrid_practice: [
            'Sector one asphalt. Hold Formula mode to the red clay sign.',
            'Entering loose ground. Switch to Rally mode now.',
            'Back onto asphalt. Switch to Formula and cross the line.',
            'Great hybrid run. Press repeat to sharpen your sector time.',
          ],
          drifting: [
            'Build speed above fifty five kilometers per hour toward the clay corner.',
            'Tap handbrake while steering to initiate a drift.',
            'Hold throttle and countersteer smoothly through the slide.',
            'Drift complete. Nice car control.',
          ],
          pitting: [
            'Tap box request to notify your pit crew.',
            'Keep right into pit lane below the speed limit.',
            'Stop inside the glowing pit box for fresh tyres.',
            'Pit service complete. Rejoin cleanly.',
          ],
          rejoining: [
            'Steer onto the outer dirt runoff to practice recovery.',
            'Rejoin the circuit smoothly facing forward.',
            'Build speed above sixty kilometers per hour down the straight.',
            'Clean rejoin completed.',
          ],
        };
        const callout = voiceMap[lesson]?.[this.tutorialStep];
        if (callout) {
          soundEngine.playCoachCallout(callout, this.tutorialStep === 3 ? 'high' : 'normal');
        }
      }
    }

    if (events.playerFinishedJustNow && this.racePhase !== 'finished') {
      this.racePhase = 'finished';
      this.playerFinishMs = rules.raceElapsedMs;
      if (player?.retirement) {
        const incident: RaceIncident = { lap: player.lap, timeMs: rules.raceElapsedMs, s: player.splineS, drivers: [player.name], driverIds: [player.id], kind: 'retirement' };
        this.incidents.push(incident);
        this.queueRadio('Engineer', 'Retire the car. ' + player.retirement + '.');
      } else soundEngine.playCrowdCheer();
      this.pushHudSnapshot();
    }

    if (this.playerFinishMs !== null) {
      const elapsed = rules.raceElapsedMs - this.playerFinishMs;
      if (elapsed >= 1400 && pendingClassification(rules, track.totalLength, this.playerFinishMs) === 0) {
        this.decideStewardReviews(true);
        this.resultsSent = true;
        soundEngine.silenceLooping();
        this.onRaceFinished?.({ ...buildRaceSummary(
          this.launchConfig.raceId, rules, track, this.lastRecordedBestLapMs, this.playerFinishMs,
        ), serviceLedger: rules.ledger && player ? captureStock(rules.ledger,player) : undefined, incidents: [...this.incidents], stewardReviews: [...this.stewardReviews], strategyLog: [...this.radioLog],
          telemetry: { ...this.telemetry }, rallyCarCondition: rules.rallyStage && player
            ? { tyreWear: player.tyreWear, compound: player.compound, damage: { ...player.partDamage } } : undefined });
      }
    }
  }

  private syncVisualCars(dt: number): void {
    if (!this.rules) return;
    const camMode = this.settings.cameraMode;
    const inFirstPerson =
      (camMode === 'cockpit' || camMode === 'driver') &&
      this.racePhase !== 'finished' &&
      !(this.racePhase === 'intro_cam' && !this.introCamOverridden);
    const pitLimit = this.compiledTrack?.spec.pitSpeedLimitKmh ?? 80;

    const lightingMood = this.compiledTrack?.spec.lighting;
    const venueLight = (this.launchConfig?.light ?? 'venue') === 'venue';
    const headlightsOn =
      (venueLight && (lightingMood === 'floodlit_night' || lightingMood === 'desert_dusk')) ||
      (this.conditions?.darkness ?? 0) > 0.25 || (this.conditions?.sunset ?? 0) > 0.62 ||
      this.resolvedWeather === 'rain';
    const playerInput = this.framePlayerInput;
    const playerPhysRef = this.physicsCars.find((c) => c.isPlayer);
    const activeInd: IndicatorState =
      this.indicator !== 'off'
        ? this.indicator
        : this.pitRequested || playerPhysRef?.inPitCorridor
          ? 'right'
          : 'off';

    for (let i = 0; i < this.physicsCars.length; i++) {
      const phys = this.physicsCars[i];
      const racer = this.rules.racers[i];
      const rig = this.carRigs.get(phys.id);
      if (!rig || !racer) continue;

      rig.rallyVisual?.setCockpitView(racer.isPlayer && inFirstPerson);
      const road = phys.lastProj ?? (this.compiledTrack && projectOntoTrack(this.compiledTrack, phys.x, phys.z));
      if (road && this.trackScene) {
        const sinYaw = Math.sin(phys.yaw);
        const cosYaw = Math.cos(phys.yaw);
        const contacts = rig.wheelMounts.map(({ position: { x, z } }) => ({
          x, z, height: this.trackScene!.contactHeightAt(
            phys.x + x * cosYaw + z * sinYaw, phys.z + z * cosYaw - x * sinYaw,
            road.sampleIndex, phys.inPitCorridor ? phys.lastPitProj?.p : undefined,
          ),
        }));
        const pose = fitWheelContact(contacts[0], contacts[1], contacts[2], contacts[3]);
        rig.root.position.set(phys.x, pose.y, phys.z);
        rig.root.rotation.set(pose.pitch, phys.yaw, pose.roll, 'YXZ');
        rig.root.updateMatrix();
        const [, riseX, , , , upY, , , , riseZ] = rig.root.matrix.elements;
        for (const [index, mount] of rig.wheelMounts.entries()) {
          const { x, z, height } = contacts[index];
          const travel = (height - pose.y - x * riseX - z * riseZ) / Math.max(.8, upY);
          mount.position.y = rig.baseWheelHeight + Math.max(-.23, Math.min(.23, travel));
        }
      } else {
        rig.root.position.set(phys.x, phys.y, phys.z);
        rig.root.rotation.set(0, phys.yaw, 0, 'YXZ');
      }

      const indLeftOn =
        racer.isPlayer && this.indicatorBlinkOn && (activeInd === 'left' || activeInd === 'hazard');
      const indRightOn =
        racer.isPlayer && this.indicatorBlinkOn && (activeInd === 'right' || activeInd === 'hazard');

      updateCarRigAnimation(rig, {
        steerAngle: phys.steerAngle,
        wheelSpin: phys.wheelSpin,
        pitch: phys.pitch,
        roll: phys.roll,
        suspensionBounce: phys.suspensionBounce,
        grime: phys.grime,
        rpmRatio: phys.rpmRatio,
        compound: racer.compound,
        partDamage: racer.partDamage,
        drivingMode: racer.isPlayer ? phys.targetDrivingMode : racer.drivingMode,
        gear: phys.gear,
        speedKmh: Math.round(Math.abs(phys.speed) * 3.6),
        pitLimiterActive: phys.pitLimiterActive,
        pitSpeedLimitKmh: pitLimit,
        handbrake: racer.isPlayer ? this.lastHandbrakeHeld : false,
        hideDriverHead: racer.isPlayer && inFirstPerson,
        braking: (racer.isPlayer ? playerInput.brake : phys.brakeDemand) > 0.15,
        headlightsOn,
        paceMode: phys.paceMode,
        indicatorLeftOn: indLeftOn,
        indicatorRightOn: indRightOn,
        dt,
      });

      // Keep directional shadow frustum tightly centered on player car & update world matrix for cockpit camera
      if (racer.isPlayer) {
        rig.root.updateMatrixWorld(true);
        this.keyLight.position.set(phys.x + 55, phys.y + 85, phys.z + 45);
        this.keyLight.target.position.set(phys.x, phys.y, phys.z);
        this.keyLight.target.updateMatrixWorld();
      }
    }

    // Update Ghost car interpolation
    if (this.ghostRig && this.ghostPlaybackFrames.length > 1 && this.rules.countdownLights < 0) {
      this.ghostRig.root.visible = this.settings.showGhost;
      const player = this.rules.racers.find((r) => r.isPlayer);
      if (player && this.settings.showGhost) {
        const lapSec = (this.rules.raceElapsedMs - player.currentLapStartMs) / 1000;
        const frames = this.ghostPlaybackFrames;
        const idx = Math.min(frames.length - 2, Math.max(0, Math.floor(lapSec / 0.1)));
        const a = frames[idx];
        const b = frames[idx + 1];
        const alpha = Math.max(0, Math.min(1, (lapSec - a.t) / Math.max(0.01, b.t - a.t)));
        this.ghostRig.root.position.set(
          a.x + (b.x - a.x) * alpha,
          a.y + (b.y - a.y) * alpha,
          a.z + (b.z - a.z) * alpha
        );
        this.ghostRig.root.rotation.y = a.yaw + (b.yaw - a.yaw) * alpha;
      }
    }

  }

  private spawnSurfaceParticle(phys: CarPhysicsState, weather: ResolvedWeather, wheelSide: -1 | 1): void {
    const slot = this.dustPool[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % this.dustPool.length;
    const fx = Math.sin(phys.yaw);
    const fz = Math.cos(phys.yaw);
    const rx = -fz;
    const rz = fx;
    slot.active = true;
    slot.x = phys.x - fx * 1.35 + rx * (wheelSide * 0.96) + (Math.random() - 0.5) * 0.22;
    slot.y = phys.y + 0.22;
    slot.z = phys.z - fz * 1.35 + rz * (wheelSide * 0.96) + (Math.random() - 0.5) * 0.22;
    slot.vx = (Math.random() - 0.5) * 1.9 - phys.vx * 0.14;
    slot.vy = 0.65 + Math.random() * 1.1;
    slot.vz = (Math.random() - 0.5) * 1.9 - phys.vz * 0.14;
    slot.life = 0;
    slot.maxLife = 0.38 + Math.random() * 0.25;
    slot.scale = phys.surface === 'asphalt' ? 0.42 : 0.66;
    slot.colorHex =
      weather === 'rain' && phys.surface === 'asphalt'
        ? 0xcbd5e1
        : phys.surface === 'dirt'
          ? 0xb45309
          : phys.surface === 'gravel'
            ? 0xa8a29e
            : phys.surface === 'mud'
              ? 0x5c3a21
              : 0xe2e8f0;
  }

  private spawnSparkParticle(x: number, y: number, z: number, severity: number): void {
    const slot = this.dustPool[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % this.dustPool.length;
    slot.active = true;
    slot.x = x + (Math.random() - 0.5) * 0.4;
    slot.y = y + Math.random() * 0.35;
    slot.z = z + (Math.random() - 0.5) * 0.4;
    const speed = 5 + severity * 9;
    slot.vx = (Math.random() - 0.5) * speed;
    slot.vy = 2.5 + Math.random() * speed * 0.6;
    slot.vz = (Math.random() - 0.5) * speed;
    slot.life = 0;
    slot.maxLife = 0.22 + Math.random() * 0.18;
    slot.scale = 0.28 + severity * 0.18;
    slot.colorHex = Math.random() > 0.35 ? 0xfacc15 : 0xf97316;
  }

  private spawnSkidMark(phys: CarPhysicsState): void {
    const idx = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % 120;
    _dummy.position.set(phys.x, phys.y + 0.065, phys.z);
    _dummy.rotation.set(0, phys.yaw, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    this.skidInst.setMatrixAt(idx, _dummy.matrix);
    _color.setHex(phys.surface === 'asphalt' ? 0x111827 : 0x5c2d16);
    this.skidInst.setColorAt(idx, _color);
    this.skidInst.instanceMatrix.needsUpdate = true;
    if (this.skidInst.instanceColor) this.skidInst.instanceColor.needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.dustInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      const s = p.scale * (0.7 + t * 1.4) * (1 - t * 0.6);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      this.dustInst.setMatrixAt(i, _dummy.matrix);
      _color.setHex(p.colorHex);
      this.dustInst.setColorAt(i, _color);
    }
    if (dirty) {
      this.dustInst.instanceMatrix.needsUpdate = true;
      if (this.dustInst.instanceColor) this.dustInst.instanceColor.needsUpdate = true;
    }

    // Update rain streaks around camera
    if (this.rainInst.visible) {
      const count = this.rainOffsets.length / 3;
      const cx = this.camera.position.x;
      const cz = this.camera.position.z;
      for (let i = 0; i < count; i++) {
        const snowing = this.resolvedWeather === 'snow';
        let ry = this.rainOffsets[i * 3 + 1] - dt * (snowing ? 4 : 28);
        if (ry < 0) ry = (snowing ? 15 : 18) + Math.random() * 4;
        this.rainOffsets[i * 3 + 1] = ry;
        _dummy.position.set(cx + this.rainOffsets[i * 3] + (snowing ? Math.sin(this.elapsedTotal * .7 + i) * 2 : 0), ry, cz + this.rainOffsets[i * 3 + 2]);
        _dummy.rotation.set(0, 0, snowing ? Math.sin(this.elapsedTotal + i) * .38 : .12);
        _dummy.scale.set(snowing ? 2.6 : 1, snowing ? .65 : 1, snowing ? 2.6 : 1);
        _dummy.updateMatrix();
        this.rainInst.setMatrixAt(i, _dummy.matrix);
      }
      this.rainInst.instanceMatrix.needsUpdate = true;
    }
  }

  private updateStartLightsAndSpectators(dt: number): void {
    if (!this.trackScene || !this.rules) return;
    const racer = this.rules.racers.find(driver => driver.isPlayer);
    this.trackScene.updateScreens(this.rules.raceElapsedMs / 1000, this.neutralization ? 'NO PASSING' : this.rules.rallyStage
      ? 'SPECIAL STAGE' : racer ? 'LAP ' + racer.lap + ' / ' + this.rules.totalLaps : 'GRID OPEN');
    const lights = this.rules.countdownLights;
    this.trackScene.startLights.forEach((pod, idx) => {
      const mat = pod.material as THREE.MeshStandardMaterial;
      if (lights > 0 && idx < lights) {
        mat.emissiveIntensity = 3.2;
      } else {
        mat.emissiveIntensity = 0;
      }
    });

    const playerPhys = this.physicsCars.find((c) => c.isPlayer);
    const player = this.rules.racers.find((r) => r.isPlayer);
    const playerServicing = Boolean(player && player.pitStatus === 'servicing');
    this.trackScene.pitReleaseLamp.material.color.setHex(playerServicing ? 0xf43f45 : 0x52ec81);
    for (const bay of this.trackScene.pitCrew) {
      const servicing = this.rules.racers.find((racer) => racer.pitStatus === 'servicing' &&
        Math.abs((racer.pitBayP ?? .5) - bay.p) < .025);
      (bay.releaseLamp.material as THREE.MeshBasicMaterial).color.setHex(servicing ? 0xf43f45 : 0x4ade80);
      for (const member of bay.members) {
        const action = servicing ? member.work ?? member.idle : member.idle;
        if (action && member.current !== action) {
          member.current?.fadeOut(.12);
          action.reset().fadeIn(.12).play();
          member.current = action;
        }
        member.mixer.update(Math.min(dt, .05));
      }
    }
    for (const { character, marshal } of this.trackScene.eventActors) {
      const cheering = marshal
        ? this.racePhase === 'countdown' || this.racePhase === 'finished'
        : this.racePhase === 'racing' || this.racePhase === 'finished';
      const action = cheering ? character.work ?? character.idle : character.idle;
      if (action && action !== character.current) {
        character.current?.fadeOut(.24);
        action.reset().fadeIn(.24).play();
        character.current = action;
      }
      character.mixer.update(dt);
    }

    // Animate pit box highlight pulse when pit stop requested or in corridor
    const boxMat = this.trackScene.pitBoxHighlight.material as THREE.MeshBasicMaterial;
    this.trackScene.pitBoxHighlight.visible = player?.pitBayP === undefined;
    if (this.pitRequested || playerPhys?.inPitCorridor) {
      boxMat.opacity = 0.35 + Math.sin(this.elapsedTotal * 7) * 0.2;
      boxMat.color.setHex(playerPhys?.inPitBox ? 0x22c55e : 0xf59e0b);
      if (player?.pitBayP !== undefined) {
        const targetBay = this.trackScene.pitCrew.find((bay) => Math.abs(bay.p - player.pitBayP!) < .025);
        this.trackScene.pitCrew.forEach((bay) => {
          const marker = bay.group.children.find((child) => child.name === 'team-pit-pad') as THREE.Mesh | undefined;
          if (marker) {
            const material = marker.material as THREE.MeshBasicMaterial;
            material.opacity = bay === targetBay ? .42 + Math.sin(this.elapsedTotal * 7) * .18 : .12;
          }
        });
      }
    } else {
      boxMat.opacity = 0.18;
      boxMat.color.setHex(0x22c55e);
    }

    if (!this.settings.reducedMotion) {
      this.trackScene.cheeringSpectators.forEach((fan, idx) => {
        if (fan.userData.flag) fan.userData.flag.rotation.z = .2 + Math.sin(this.elapsedTotal * 2.7 + idx) * .29;
        fan.position.y =
          fan.userData.baseY +
          Math.abs(Math.sin(this.elapsedTotal * 5 + idx)) * 0.18;
      });

    }
    void dt;
  }

  celebrateWin(gesture: 'signature' | 'pump' | 'salute' | 'badge' | 'double' | 'point') {
    const player = this.physicsCars.find(c => c.isPlayer);
    const rig = player && this.carRigs.get(player.id);
    const identity = driverIdentity(this.rules?.racers.find(r => r.isPlayer)?.name ?? 'Driver');
    const signature = ['pump', 'salute', 'badge','double','point'][identity.portrait % 5];
    if (rig) soundEngine.playCrowdCheer();
    if (rig) rig.root.userData.victory = { gesture: gesture === 'signature' ? signature : gesture, signature: gesture === 'signature', slot: identity.signature * 12, start: performance.now(), still: this.settings.reducedMotion };
  }

  private updateRaceCamera(dt: number): void {
    const player = this.physicsCars.find((c) => c.isPlayer) ?? this.physicsCars[0];
    if (!player) return;

    const fx = Math.sin(player.yaw);
    const fz = Math.cos(player.yaw);
    const speedRatio = Math.min(1, Math.abs(player.speed) / 68);
    const safeDt = Math.max(0.008, dt);

    // Broadcast finish trackside shot
    if (this.racePhase === 'finished') {
      if (this.camera.near !== 0.2) {
        this.camera.near = 0.2;
        this.camera.updateProjectionMatrix();
      }
      if (this.carRigs.get(player.id)?.root.userData.victory) {
        const side = 1.18 + (this.settings.reducedMotion ? 0 : Math.sin(this.elapsedTotal * .75) * .32);
        this.camera.fov = 40;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(player.x + fx * 1.7 + fz * side, player.y + 1.62, player.z + fz * 1.7 - fx * side);
        this.camera.lookAt(player.x, player.y + 1.06, player.z);
        return;
      }
      _v1.set(player.x + 9, player.y + 4.5, player.z - 12);
      this.camPos.lerp(_v1, 1 - Math.exp(-3.5 * dt));
      _v2.set(player.x, player.y + 0.7, player.z);
      this.camLook.lerp(_v2, 1 - Math.exp(-6 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    const mode = this.settings.cameraMode;
    const isInCar = mode === 'cockpit' || mode === 'driver';
    const desiredNear = isInCar ? 0.06 : 0.2;
    if (Math.abs(this.camera.near - desiredNear) > 0.01) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    let targetFov = 64 + speedRatio * (this.settings.reducedMotion ? 3 : 10);

    if (!isInCar && mode !== 'nose') this.cockpitMotion = undefined;
    if (isInCar) {
      const playerRig = this.carRigs.get(player.id);
      const carId = this.launchConfig?.carId ?? 'vanguard';
      const cockpitCfg = getCarById(carId).cockpit;
      const inCarCfg = this.settings.inCar;

      const longAccel = THREE.MathUtils.clamp((player.speed - this.prevPlayerSpeed) / safeDt, -26, 26);
      this.prevPlayerSpeed = player.speed;

      const motionScale = this.settings.reducedMotion
        ? 0
        : mode === 'driver'
          ? inCarCfg.headMotion
          : inCarCfg.headMotion * 0.22;

      const targetHeadPitch = THREE.MathUtils.clamp(longAccel * 0.0014, -0.028, 0.02);
      const targetHeadSurge = THREE.MathUtils.clamp(-longAccel * 0.0009, -0.022, 0.024);
      const targetHeadRoll = THREE.MathUtils.clamp(
        player.angularVel * speedRatio * 0.035 + player.roll * 0.4,
        -0.06,
        0.06
      );
      const targetHeadHeave = THREE.MathUtils.clamp(player.suspensionBounce * 0.35, -0.028, 0.028);

      const headAlpha = 1 - Math.exp(-10 * dt);
      this.driverHeadPitch += (targetHeadPitch - this.driverHeadPitch) * headAlpha;
      this.driverHeadSurge += (targetHeadSurge - this.driverHeadSurge) * headAlpha;
      this.driverHeadRoll += (targetHeadRoll - this.driverHeadRoll) * headAlpha;
      this.driverHeadHeave += (targetHeadHeave - this.driverHeadHeave) * headAlpha;

      const lookAheadScale =
        this.settings.reducedMotion || mode !== 'driver' ? 0 : inCarCfg.lookAhead;
      const targetLookYaw =
        THREE.MathUtils.clamp(player.steerAngle * 0.24 + player.angularVel * 0.11, -0.25, 0.25) *
        lookAheadScale;
      this.driverLookYaw += (targetLookYaw - this.driverLookYaw) * (1 - Math.exp(-7 * dt));

      const baseEye = mode === 'cockpit' ? cockpitCfg.cockpitCamLocal : cockpitCfg.driverEyeLocal;
      const basePitch =
        mode === 'cockpit' ? cockpitCfg.cockpitLookPitch : cockpitCfg.driverLookPitch;

      _v1.set(
        baseEye[0] + THREE.MathUtils.clamp(-this.driverHeadRoll * 0.22, -0.022, 0.022) * motionScale,
        baseEye[1] + inCarCfg.seatHeight + this.driverHeadHeave * motionScale,
        baseEye[2] + inCarCfg.seatDistance + this.driverHeadSurge * motionScale
      );

      if (playerRig) {
        playerRig.bodyGroup.localToWorld(_v1);
      } else {
        _v1.set(player.x, player.y + 0.96, player.z);
      }
      this.camPos.copy(_v1);

      const attitude = this.cockpitMotion?.mode === mode ? this.cockpitMotion : { mode, yaw: player.yaw, pitch: basePitch, roll: 0 };
      const gain = 1 - Math.exp(-14 * dt);
      const targetYaw = player.yaw + this.driverLookYaw * .55;
      const yawDelta = Math.atan2(Math.sin(targetYaw - attitude.yaw), Math.cos(targetYaw - attitude.yaw));
      attitude.yaw += THREE.MathUtils.clamp(yawDelta, -.28, .28) * gain;
      // Complete sharp spins without winding through 360? or looking out the side of the car.
      const lag = Math.atan2(Math.sin(targetYaw - attitude.yaw), Math.cos(targetYaw - attitude.yaw));
      if (Math.abs(lag) > .23) attitude.yaw = targetYaw - Math.sign(lag) * .23;
      const pitch = basePitch + THREE.MathUtils.clamp(player.pitch, -.23, .23) * (this.settings.reducedMotion ? .17 : .34);
      attitude.pitch = THREE.MathUtils.damp(attitude.pitch, pitch + this.driverHeadPitch * motionScale * .45, 10, dt);
      const targetRoll = this.settings.reducedMotion ? 0 : THREE.MathUtils.clamp((player.lastProj?.banking ?? 0) * -.22 + player.roll * .12, -.055, .055);
      attitude.roll = THREE.MathUtils.damp(attitude.roll, targetRoll, 9, dt);
      this.cockpitMotion = attitude;
      const camYaw = attitude.yaw, camPitch = attitude.pitch;
      const cosP = Math.cos(camPitch);
      _v2.set(
        _v1.x + Math.sin(camYaw) * cosP * 18,
        _v1.y + Math.sin(camPitch) * 18,
        _v1.z + Math.cos(camYaw) * cosP * 18
      );
      this.camLook.copy(_v2);

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);

      this.camera.rotateZ(attitude.roll);

      targetFov = inCarCfg.inCarFov + speedRatio * (this.settings.reducedMotion ? 0 : 4.5);
    } else if (mode === 'nose') {
      const attitude = this.cockpitMotion?.mode === mode ? this.cockpitMotion : { mode, yaw: player.yaw, pitch: 0, roll: 0 };
      const delta = Math.atan2(Math.sin(player.yaw - attitude.yaw), Math.cos(player.yaw - attitude.yaw));
      attitude.yaw = player.yaw - THREE.MathUtils.clamp(delta * Math.exp(-18 * dt), -.14, .14);
      this.cockpitMotion = attitude;
      _v1.set(player.x + fx * 1.45, player.y + 0.62, player.z + fz * 1.45);
      _v2.set(player.x + Math.sin(attitude.yaw) * 22, player.y + 0.5, player.z + Math.cos(attitude.yaw) * 22);
      this.camPos.copy(_v1);
      this.camLook.copy(_v2);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      targetFov = 74 + speedRatio * 8;
    } else {
      const dist = mode === 'far_chase' ? 9.8 : 6.4;
      const height = mode === 'far_chase' ? 3.5 : 2.35;
      _v1.set(player.x - fx * dist, player.y + height, player.z - fz * dist);
      // Look into the actual travel direction during a slide, without whipping the camera around.
      const anticipation = this.settings.reducedMotion ? 0 : 0.14;
      _v2.set(
        player.x + fx * 8 + THREE.MathUtils.clamp(player.vx * anticipation, -5, 5),
        player.y + 0.85,
        player.z + fz * 8 + THREE.MathUtils.clamp(player.vz * anticipation, -5, 5)
      );
      const dampPos = 1 - Math.exp(-10 * dt);
      const dampLook = 1 - Math.exp(-14 * dt);
      this.camPos.lerp(_v1, dampPos);
      this.camLook.lerp(_v2, dampLook);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }

    // Subtle trauma + loose-surface camera shake (clamped cleanly in first-person)
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.8);
    if (!isInCar && mode !== 'nose' && !this.settings.reducedMotion && this.settings.cameraShake > 0.02) {
      const surfaceShake =
        player.surface === 'asphalt'
          ? 0
          : (player.surface === 'gravel' ? 0.015 : 0.01) * speedRatio * (isInCar ? 0.6 : 1);
      const traumaFactor = isInCar ? 0.024 : 0.04;
      const totalShake =
        (this.cameraTrauma * this.cameraTrauma * traumaFactor + surfaceShake) *
        this.settings.cameraShake;
      this.camera.rotation.z += (Math.random() - 0.5) * totalShake;
      this.camera.rotation.x += (Math.random() - 0.5) * totalShake * 0.6;
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.2) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  private pushHudSnapshot(): void {
    if (!this.onHudUpdate || !this.rules || !this.compiledTrack || !this.launchConfig || !this.raceMap) return;
    const racers = this.rules.racers;
    const sorted = getSortedStandings(this.rules.racers);
    const player = this.rules.racers.find((r) => r.isPlayer) ?? this.rules.racers[0];
    const phys = this.physicsCars.find((c) => c.isPlayer) ?? this.physicsCars[0];
    this.lastHudGear = phys.gear;
    const pos = sorted.findIndex((r) => r.id === player.id) + 1;

    const lesson = this.launchConfig.tutorialLesson ?? 'drifting';
    let tutorialHint: string | null = null;
    if (this.launchConfig.mode === 'tutorial') {
      if (lesson === 'first_drive') {
        tutorialHint = [
          'Accelerate to 42 km/h.',
          'Lift off the throttle and steer gently.',
          'Straighten up and brake to a stop.',
          'First Drive complete. Try Hybrid Practice next to learn surface changes.',
        ][this.tutorialStep];
      } else if (lesson === 'hybrid_practice') {
        tutorialHint =
          this.tutorialStep === 0
            ? 'S1 Asphalt: Hold Formula mode flat out to the Red Clay sign.'
            : this.tutorialStep === 1
              ? 'Switch to Rally for grip on loose ground.'
              : this.tutorialStep === 2
                ? 'S3 Asphalt Return: Switch back to Formula on pavement & cross the line.'
                : 'Run complete. Repeat to beat your time.';
      } else if (lesson === 'drifting') {
        tutorialHint =
          this.tutorialStep === 0
            ? 'Step 1/3: Accelerate above 55 km/h toward the red-clay bend.'
            : this.tutorialStep === 1
              ? 'Step 2/3: Tap the handbrake as you turn in.'
              : this.tutorialStep === 2
                ? 'Step 3/3: Hold throttle & countersteer to score 120 drift points.'
                : 'Drift Training Complete! Keep sliding or exit to menu.';
      } else if (lesson === 'pitting') {
        tutorialHint =
          this.tutorialStep === 0
            ? 'Step 1/3: Tap BOX / PIT REQUEST to instruct your pit crew.'
            : this.tutorialStep === 1
              ? `Step 2/3: Enter the amber Pit Lane on the right below ${this.compiledTrack.spec.pitSpeedLimitKmh} km/h.`
              : this.tutorialStep === 2
                ? 'Step 3/3: Stop inside the glowing Pit Box to change tyres.'
                : 'Pit Stop Complete! Rejoin cleanly on fresh rubber.';
      } else {
        tutorialHint =
          this.tutorialStep === 0
            ? 'Step 1/3: Steer slightly off-track onto the outer dirt runoff.'
            : this.tutorialStep === 1
              ? 'Step 2/3: Smoothly steer back onto the track or press RECOVER if stuck.'
              : this.tutorialStep === 2
                ? 'Step 3/3: Build speed back above 60 km/h facing forward.'
                : 'Rejoin Training Complete!';
      }
    }

    const recommendedPitNow =
      this.launchConfig.mode !== 'time_trial' &&
      this.launchConfig.mode !== 'tutorial' &&
      (player.tyreWear > 0.60 || player.partDamage.frontWing > 0.3 ||
        ((this.conditions?.wetness ?? 0) > 0.58 && player.compound !== 'wet_tread') ||
        ((this.conditions?.wetness ?? 0) < 0.18 && this.resolvedWeather === 'clear' && player.compound === 'wet_tread'));

    const pPractice = this.rules.practice;
    const effModeAssist = this.launchConfig.modeAssist ?? this.settings.assists.modeAssist;
    const activeInd: IndicatorState =
      this.indicator !== 'off'
        ? this.indicator
        : this.pitRequested || phys.inPitCorridor
          ? 'right'
          : 'off';

    const liveStrategy: LiveRaceStrategy = { label: this.livePlanLabel, stop: this.liveStops[this.rules.pitStopsByRacer.player ?? 0],
      compound: player.pitTargetCompound, transcript: this.radioLog };
    const introTeamIndex = Math.max(0, Math.min(this.introTeamCount - 1, this.introTeamCount - Math.ceil(this.introCamTimer / 2.8)));
    const introTeamId = this.racePhase === 'intro_cam'
      ? [...new Set(this.rules.racers.map(r => r.teamId ?? r.liveryId))][introTeamIndex] : undefined;
    this.onHudUpdate({
      driverName: player.name,
      retirement: player.retirement,
      neutralization: this.neutralization ? (this.neutralization.restartLap !== null ? 'restart' : this.neutralization.kind) : undefined,
      rallyStage: this.rules.rallyStage,
      rallyServiceOpen: this.rules.rallyStage && player.stageReleased && player.splineS >= RALLY_SERVICE_START_S - .06 && player.splineS <= RALLY_SERVICE_END_S && (this.rules.pitStopsByRacer[player.id] ?? 0) === 0,
      powerStage: Boolean(this.rules.rallyPowerStage),
      stageStartDelaySeconds: this.rules.rallyStage && !player.stageReleased
        ? Math.max(0, Math.ceil(((player.stageStartOffsetMs ?? 0) - this.rules.raceElapsedMs) / 1000)) : undefined,
      wake: this.playerWake,
      liveStrategy,
      stewardReviews: this.stewardReviews,
      recentlyInvolved: [...new Set(this.incidents.filter((event) => this.rules!.raceElapsedMs - event.timeMs < 14_000 && event.driverIds?.includes(player.id)).flatMap((event) => event.driverIds ?? []))].filter((id) => id !== player.id),
      phase: this.racePhase,
      introTeamIndex, introTeamId,
      requiredStops:this.rules.mode === 'championship' && !this.rules.rallyStage ? minimumStops(this.rules.totalLaps) : 0,
      completedStops:this.rules.pitStopsByRacer[player.id] ?? 0,
      formationProgress: this.racePhase === 'formation' ? this.formationDistance / this.compiledTrack.totalLength : undefined,
      countdownLights: this.rules.countdownLights,
      startCue: getVenueRules(this.compiledTrack.spec.id).cue,
      sessionRemainingMs: this.launchConfig.teamSession === 'qualifying' ? Math.max(0, 360_000 - this.rules.raceElapsedMs) : undefined,
      raceControlRadio: this.raceControlRadio && this.raceControlRadio.untilMs > this.rules.raceElapsedMs ? this.raceControlRadio : undefined,
      radio: this.radio && this.radio.untilMs > this.rules.raceElapsedMs ? this.radio : undefined,
      localYellow: isUnderLocalYellow(this.incidents, player.splineS, this.rules.raceElapsedMs),
      position: pos,
      totalCars: this.rules.racers.length,
      standings: (this.raceTiming?.standings(sorted) ?? []).map((row) => ({
        ...row,
        pitStops: this.rules?.pitStopsByRacer[row.id] ?? 0,
      })),
      lap: this.rules.mode === 'free_run' || this.rules.mode === 'time_trial'
        ? player.lap
        : Math.min(this.rules.totalLaps, player.lap),
      totalLaps: this.rules.totalLaps,
      speedKmh: Math.round(Math.abs(phys.speed) * 3.6),
      rpmRatio: phys.rpmRatio,
      gear: phys.gear,
      surface: phys.surface,
      weather: this.resolvedWeather,
      requestedWeather: this.launchConfig.weather,
      trackWetness: this.conditions?.wetness ?? 0,
      lightLabel: this.conditions?.lightLabel ?? 'Day',
      weatherForecast: this.conditions?.forecast ?? null,
      paceMode: phys.paceMode,
      ersEnergy: phys.ersEnergy,
      indicator: activeInd,
      indicatorBlinkOn: this.indicatorBlinkOn,
      hornActive: this.hornPressed,
      transmission: this.settings.transmission,
      drivetrain: this.settings.drivetrain,
      elapsedMs: this.rules.raceElapsedMs,
      classificationRemaining: this.playerFinishMs === null ? undefined :
        pendingClassification(this.rules, this.compiledTrack.totalLength, this.playerFinishMs),
      currentLapMs: player.finished ? player.lastLapMs ?? 0 : Math.max(0, this.rules.raceElapsedMs - player.currentLapStartMs),
      lastLapMs: player.lastLapMs,
      bestLapMs: player.bestLapMs,
      penaltySeconds: Math.max(0, player.penaltySeconds - player.pitServedPenaltySeconds),
      pitServablePenaltySeconds: player.penalties.filter((penalty) => !penalty.served &&
        (penalty.reason === 'jump_start' || penalty.reason === 'stewards')).reduce((total, penalty) => total + penalty.seconds, 0),
      cutWarnings: player.cutWarnings,
      wrongWay: player.wrongWay,
      offTrack: phys.offTrack,
      stuckOrOverturned: phys.stuckTimer > 2.2,
      isDrifting: player.isDrifting,
      driftScore: Math.round(player.driftScore),
      tyreWear: player.tyreWear,
      tyreTemperatureC: Math.round(phys.tyreTemperatureC),
      compound: player.compound,
      damage: player.damage,
      partDamage: { ...player.partDamage },
      pitStatus: player.pitStatus,
      pitRequested: this.pitRequested,
      plannedStop: this.liveStops[this.rules.pitStopsByRacer.player ?? 0],
      pitTimer: Math.max(0, player.pitTimer),
      pitServiceDuration: player.pitServiceDuration,
      pitServiceCompound: player.pitServiceCompound,
      pitServiceWing: player.pitServiceWing,
      pitServicePenaltySeconds: player.pitServicePenaltySeconds,
      pitSpeedLimitKmh: this.compiledTrack.spec.pitSpeedLimitKmh,
      inPitLane: phys.inPitLane,
      inPitBox: phys.inPitBox,
      pitLaneProgress: phys.inPitCorridor ? phys.pitLaneP : 0,
      recommendedPitNow,
      activeNotice: this.rules.activeNotice
        ? { text: this.rules.activeNotice.text, tone: this.rules.activeNotice.tone }
        : null,
      raceMap: this.raceMap,
      raceMapGuide: this.racePhase === 'racing' && !player.finished && !player.retirement && !player.wrongWay
        ? raceMapGuidance(this.compiledTrack, player.splineS, phys.speed, this.rules.rallyStage, this.pitRequested,
          phys.inPitCorridor && phys.pitLaneP > .06 && player.pitStatus !== 'on_track' ? {
            p: phys.pitLaneP, boxP: phys.pitBayP ?? this.compiledTrack.pitBoxP, released: player.pitStatus === 'released',
          } : undefined)
        : undefined,
      minimapCars: this.physicsCars.map((c, index) => ({
        id: c.id,
        name: racers[index].name,
        position: sorted.indexOf(racers[index]) + 1,
        x: c.x, y:c.y,
        z: c.z,
        yaw: c.yaw,
        isPlayer: c.isPlayer,
        teammate: !c.isPlayer && !!player.teamId && player.teamId === racers[index].teamId,
        pit: c.inPitLane,
        retired: !!racers[index].retirement,
      })),
      drivingMode: phys.targetDrivingMode,
      modeBlend: phys.modeBlend,
      modeAssist: effModeAssist,
      suggestedMode: this.lastSuggestedMode,
      upcomingCue: this.lastUpcomingCue,
      practiceTelemetry: pPractice
        ? {
            active: pPractice.active,
            sectorTimesMs: [...pPractice.sectorTimesMs] as [number | null, number | null, number | null],
            bestSectorTimesMs: [...pPractice.bestSectorTimesMs] as [number | null, number | null, number | null],
            currentRunMs: Math.max(0, Math.round(this.rules.raceElapsedMs - pPractice.runStartMs)),
            completedRuns: pPractice.completedRuns,
            lastRunTotalMs: pPractice.lastRunTotalMs,
            bestRunTotalMs: pPractice.bestRunTotalMs,
            runComplete: pPractice.runComplete,
          }
        : null,
      tutorialHint,
      tutorialCompletedSteps: this.tutorialStep,
      tutorialTotalSteps: 3,
      diagnostics: this.isDebugMode
        ? {
            activeInputSource: this.activeInputSource,
            rawSteer: Number(this.rawSteer.toFixed(3)),
            normalizedSteer: Number(this.framePlayerInput.steer.toFixed(3)),
            frontWheelAngleDeg: Number(((phys.steerAngle * 180) / Math.PI).toFixed(1)),
            yawRateDegSec: Number(((phys.angularVel * 180) / Math.PI).toFixed(1)),
            tiltRawDeg: Number(this.tiltRawDeg.toFixed(1)),
            lastCollisionLabel: this.lastCollisionLabel,
          }
        : null,
    });
  }

  private rebuildDebugColliders(track: CompiledTrack, carCount: number): void {
    if (this.debugGroup) {
      this.scene.remove(this.debugGroup);
    }
    this.debugGroup = new THREE.Group();
    this.debugCarMarkers = [];
    this.debugHitDots = [];

    const makeLoopPts = (points: THREE.Vector3[], color: number, closed = false) => {
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const mat = new THREE.LineBasicMaterial({ color });
      return closed ? new THREE.LineLoop(geo, mat) : new THREE.Line(geo, mat);
    };

    const leftWallPts: THREE.Vector3[] = [];
    const rightWallPts: THREE.Vector3[] = [];
    for (let i = 0; i < track.samples.length; i += 2) {
      const s = track.samples[i];
      const lat = s.width * 0.5 + BARRIER_INNER_OFFSET;
      leftWallPts.push(new THREE.Vector3(s.x - s.rx * lat, s.y + 0.55, s.z - s.rz * lat));
      if (!isPitOpeningOnRightSide(track, s.s)) {
        rightWallPts.push(new THREE.Vector3(s.x + s.rx * lat, s.y + 0.55, s.z + s.rz * lat));
      } else {
        if (rightWallPts.length > 1) {
          this.debugGroup.add(makeLoopPts(rightWallPts.splice(0), 0x22d3ee, false));
        }
        rightWallPts.length = 0;
      }
    }
    this.debugGroup.add(makeLoopPts(leftWallPts, 0x22d3ee, true));
    if (rightWallPts.length > 1) {
      this.debugGroup.add(makeLoopPts(rightWallPts, 0x22d3ee, false));
    }

    for (const face of [PIT_WALL_TRACK_SIDE_LAT, PIT_WALL_PIT_SIDE_LAT]) {
      const points = track.pitDivider.flatMap((exists, index) => exists ? track.pitSamples.slice(index, index + 2).map(ps =>
        new THREE.Vector3(ps.x + ps.rx * face, ps.y + .55, ps.z + ps.rz * face)) : []);
      this.debugGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: 0xf59e0b })));
    }

    // Static obstacles (gantry pillars outside pit lane)
    for (const obs of track.staticObstacles) {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(obs.radius, obs.radius, 1.4, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, wireframe: true })
      );
      ring.position.set(obs.x, (track.samples[0]?.y ?? 0) + 0.7, obs.z);
      this.debugGroup.add(ring);
    }

    // 3-Sphere hull wireframes per car
    const sphereGeo = new THREE.SphereGeometry(CAR_HULL_RADIUS, 10, 8);
    for (let c = 0; c < carCount; c++) {
      const ring = new THREE.Group();
      const spheres: THREE.Mesh[] = [];
      const mat = new THREE.MeshBasicMaterial({
        color: c === carCount - 1 ? 0x22c55e : 0xfacc15,
        wireframe: true,
      });
      for (const zOff of CAR_HULL_SPHERES) {
        const m = new THREE.Mesh(sphereGeo, mat);
        m.position.set(0, 0.55, zOff);
        ring.add(m);
        spheres.push(m);
      }
      this.debugGroup.add(ring);
      this.debugCarMarkers.push({ ring, spheres });
    }

    const hitGeo = new THREE.SphereGeometry(0.45, 8, 6);
    const hitMat = new THREE.MeshBasicMaterial({ color: 0xff0055 });
    for (let h = 0; h < 6; h++) {
      const dot = new THREE.Mesh(hitGeo, hitMat);
      dot.visible = false;
      this.debugGroup.add(dot);
      this.debugHitDots.push(dot);
    }

    this.scene.add(this.debugGroup);
  }

  private updateDebugVisualization(dt: number, collisionEvents: CollisionEvent[]): void {
    if (!this.isDebugMode || !this.debugGroup) return;
    for (let i = 0; i < this.physicsCars.length; i++) {
      const phys = this.physicsCars[i];
      const marker = this.debugCarMarkers[i];
      if (!phys || !marker) continue;
      marker.ring.position.set(phys.x, phys.y, phys.z);
      marker.ring.rotation.y = phys.yaw;
    }
    if (collisionEvents.length > 0) {
      this.debugHitTimer = 0.6;
      this.debugHitDots.forEach((dot, idx) => {
        const ev = collisionEvents[idx];
        if (ev) {
          dot.position.set(ev.x, ev.y + 0.65, ev.z);
          dot.visible = true;
        } else {
          dot.visible = false;
        }
      });
    } else if (this.debugHitTimer > 0) {
      this.debugHitTimer -= dt;
      if (this.debugHitTimer <= 0) {
        this.debugHitDots.forEach((d) => {
          d.visible = false;
        });
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    document.removeEventListener('fullscreenchange', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleWebGlContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleWebGlContextRestored);
    window.removeEventListener('pointermove', this.handleCanvasPointerMove);
    window.removeEventListener('pointerup', this.handleCanvasPointerUp);
    this.clearActiveSceneContent();
    disposeResources(this.scene, Object.values(this.textures));
    this.environmentTarget.dispose();
    this.scene.clear();
    this.renderer.dispose();
  }
}
