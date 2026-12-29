export type SurfaceType = 'asphalt' | 'gravel' | 'dirt' | 'mud';

export type ResolvedWeather = 'clear' | 'rain' | 'snow' | 'dust';

export type WeatherMode = 'clear' | 'rain' | 'snow' | 'dust' | 'auto';
export type TrackWeatherCharacter = 'snow' | 'dust' | 'monsoon' | 'temperate';
export type SessionLight = 'venue' | 'day' | 'dusk' | 'night' | 'cycle';

export type PaceMode = 'balanced' | 'overtake' | 'eco';

export type TransmissionMode = 'automatic' | 'manual';

export type DrivetrainMode = '4wd' | '2wd';

export type IndicatorState = 'off' | 'left' | 'right' | 'hazard';

export type Difficulty = 'rookie' | 'pro' | 'legend';

export type DrivingMode = 'formula' | 'rally';

export type ModeAssistSetting = 'manual' | 'suggested' | 'automatic';

export type RaceMode = 'quick_race' | 'championship' | 'time_trial' | 'free_run' | 'tutorial';

export type TutorialLesson = 'first_drive' | 'hybrid_practice' | 'drifting' | 'pitting' | 'rejoining';

export type CameraMode = 'near_chase' | 'far_chase' | 'cockpit' | 'driver' | 'nose';

export type SteeringWheelType = 'formula' | 'rally';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';

export type TyreCompound = 'hybrid_medium' | 'gravel_knobby' | 'wet_tread' | 'snow_studded';

export type UpgradeCategory = 'tyres' | 'suspension' | 'aero' | 'powertrain';

export type SteeringMode = 'pad' | 'buttons' | 'wheel' | 'tilt';

export type GameScreen =
  | 'intro'
  | 'home'
  | 'setup'
  | 'garage'
  | 'shop'
  | 'settings'
  | 'race'
  | 'results'
  | 'rewards'
  | 'podium'
  | 'weekend';

export type RacePhase = 'intro_cam' | 'grid' | 'countdown' | 'formation' | 'racing' | 'paused' | 'finished';

export interface CarBaseStats {
  looseTopSpeed?: number;
  topSpeed: number; // m/s (~64-73 m/s)
  acceleration: number; // engine force factor
  asphaltGrip: number;
  looseGrip: number; // gravel / dirt / mud base grip
  aeroDownforce: number;
  brakingPower: number;
  driftControl: number; // yaw recovery & slide stability
  suspensionTravel: number; // bump & rut absorption
}

export interface CarCockpitConfig {
  defaultWheelType: SteeringWheelType;
  hasHalo: boolean;
  cockpitCamLocal: [number, number, number];
  cockpitLookPitch: number;
  driverEyeLocal: [number, number, number];
  driverLookPitch: number;
  wheelLocal: [number, number, number];
  wheelTiltX: number;
  dashPodLocal: [number, number, number];
  mirrorX: number;
  mirrorY: number;
  mirrorZ: number;
  shoulderLocal: [number, number, number];
  handbrakeLocal: [number, number, number];
}

export interface CarSpec {
  id: string;
  name: string;
  code: string;
  tagline: string;
  specialty: string;
  price: number;
  unlockWins: number;
  rallyModel?: 'rift-scout' | 'storm-raid';
  giftGoal?: { amount: number; metric: 'podiums' | 'circuits' };
  silhouette: 'vanguard' | 'apex_aero' | 'terra_raid';
  defaultLiveryId: string;
  massKg: number;
  enginePitchBase: number;
  gearThresholds: number[];
  stats: CarBaseStats;
  cockpit: CarCockpitConfig;
}

export interface LiverySpec {
  id: string;
  name: string;
  team: string;
  primary: string;
  secondary: string;
  accent: string;
  number: string;
  price: number;
}

export interface UpgradeSpec {
  id: string;
  name: string;
  category: UpgradeCategory;
  tier: 1 | 2 | 3;
  description: string;
  tradeoffNote: string;
  price: number;
  deltas: Partial<CarBaseStats>;
}

export interface TrackNode {
  x: number;
  y: number;
  z: number;
  width: number;
  surface: SurfaceType;
  banking: number; // radians, positive tilts inward/right
}

export interface PitNode {
  x: number;
  y: number;
  z: number;
}

export interface TrackSpec {
  stageFinishS?: number;
  id: string;
  name: string;
  location: string;
  country: string;
  description: string;
  surfaceMixLabel: string;
  weatherCharacter?: TrackWeatherCharacter;
  defaultLaps: number;
  pitSpeedLimitKmh: number;
  recommendedPitLap: number;
  unlockOrder: number;
  lighting: 'afternoon' | 'golden_savanna' | 'overcast_highland' | 'desert_dusk' | 'floodlit_night';
  skyTopColor: string;
  skyHorizonColor: string;
  fogColor: string;
  fogDensity: number;
  groundColor: string;
  waterLevel: number | null;
  nodes: TrackNode[];
  pitNodes: PitNode[];
  pitEntryS: number; // normalized [0..1] along main track where pit entry branches
  pitExitS: number; // normalized [0..1] along main track where pit exit rejoins
  pitBoxProgress: number; // normalized [0..1] along pit spline
  checkpointFractions: number[]; // ordered checkpoints around lap [0..1)
  sectorFractions: [number, number]; // S1 end, S2 end
  pitSummary?: string;
  briefingZones?: Array<{
    label: string;
    fractionS: number;
    recommendedMode: DrivingMode;
    tip: string;
  }>;
}

export interface TiltSettings {
  enabled: boolean;
  permissionState: 'unknown' | 'granted' | 'denied' | 'unsupported';
  neutralBeta: number; // calibrated resting angle in degrees
  sensitivity: number; // 0.6 .. 2.0
  deadZoneDeg: number; // 0 .. 10 degrees
  invert: boolean;
  smoothing: number; // 0 .. 0.85
}

export type TouchShifterStyle = 'buttons' | 'stick';

export interface TouchLayoutSettings {
  size: 'compact' | 'standard' | 'large';
  steeringMode: SteeringMode;
  shifterStyle: TouchShifterStyle;
  steeringSensitivity: number; // 0.6 .. 1.6
  bottomOffset: number; // px safe adjustment 0..32
}

export interface AssistSettings {
  tractionAssist: boolean;
  countersteerAssist: boolean;
  racingLine: boolean;
  pitSteerAssist: boolean;
  modeAssist: ModeAssistSetting;
}

export interface AudioSettings {
  master: number;
  engine: number;
  effects: number;
  ambience: number;
  music: number;
  coachVoice?: boolean;
  radioVoices?: Partial<Record<RadioVoiceRole, RadioVoiceProfile>>;
}

export type RadioVoiceRole = 'engineer' | 'adviser' | 'teammate' | 'codriver';
export type RadioVoiceGender = 'feminine' | 'masculine';
export type RadioVoiceStyle = 'calm' | 'relaxed' | 'competitive' | 'team_builder' | 'funny';
export interface RadioVoiceProfile {
  gender: RadioVoiceGender;
  style: RadioVoiceStyle;
}

export interface InCarCameraSettings {
  seatHeight: number; // -0.06 .. +0.08
  seatDistance: number; // -0.10 .. +0.10
  inCarFov: number; // 56 .. 82
  headMotion: number; // 0 .. 1
  lookAhead: number; // 0 .. 1
  compactHud: boolean;
}

export interface GameSettings {
  graphics: GraphicsQuality;
  cameraMode: CameraMode;
  cameraShake: number; // 0..1
  reducedMotion: boolean;
  modeToggleKey: string; // e.g. 'KeyM'
  inCar: InCarCameraSettings;
  touch: TouchLayoutSettings;
  tilt: TiltSettings;
  assists: AssistSettings;
  audio: AudioSettings;
  transmission: TransmissionMode;
  drivetrain: DrivetrainMode;
  showGhost: boolean;
}

export interface GhostFrame {
  t: number; // elapsed lap seconds
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number;
}

export interface TimeTrialRecord {
  bestLapMs: number;
  carId: string;
  ghost: GhostFrame[];
  updatedAt: number;
}

export interface EquippedSetup {
  liveryId: string;
  tyresUpgradeId: string | null;
  suspensionUpgradeId: string | null;
  aeroUpgradeId: string | null;
  powertrainUpgradeId: string | null;
  steeringWheelType?: SteeringWheelType;
}

export interface LastRaceSetup {
  trackId: string;
  carId: string;
  difficulty: Difficulty;
  weather: WeatherMode;
  light?: SessionLight;
  laps: number;
  modeAssist: ModeAssistSetting;
  startingCompound: TyreCompound;
  chassisSetup?: ChassisSetup;
}

export type PhotoHeadwear = 'bare' | 'cap' | 'helmet';
export interface SaveData {
  avatarSlot?: number;
  photoHeadwear?: PhotoHeadwear;
  careerReputation?: number;
  careerWithdrawals?: CareerWithdrawal[];
  competitiveDriveMs?: number;
  championshipCertificates?: ChampionshipCertificate[];
  driverKit?: string;
  venueSkin?: string;
  version: number;
  driverName: string;
  credits: number;
  totalWins: number;
  totalRaces: number;
  rallyProgress?: { cleanPodiums: number; podiumCircuitIds: string[] };
  medals: {
    gold: number;
    silver: number;
    bronze: number;
  };
  selectedCarId: string;
  ownedCarIds: string[];
  ownedLiveryIds: string[];
  ownedUpgradeIds: string[];
  equippedByCar: Record<string, EquippedSetup>;
  gearboxByDiscipline?: Partial<Record<'formula' | 'rally', Pick<GameSettings, 'transmission' | 'drivetrain'>>>;
  cameraByCar?: Record<string, CameraMode>;
  bestLapsByTrack: Record<string, TimeTrialRecord>;
  rewardedRaceIds: string[];
  lastRaceSetup: LastRaceSetup;
  activeChampionship: ChampionshipState | null;
  parkedChampionships?: ChampionshipState[];
  settings: GameSettings;
}

export interface PenaltyRecord {
  id: string;
  reason: 'track_cut' | 'jump_start' | 'pit_speed' | 'recovery' | 'stewards';
  label: string;
  seconds: number;
  lap: number;
  timestamp: number;
  served?: boolean;
}

export interface PartDamage {
  frontWing: number; // 0..1 (reduces aero downforce & high-speed stability)
  suspension: number; // 0..1 (reduces bump absorption & loose-surface grip)
  steering: number; // 0..1 (reduces turn authority & introduces pull)
}

export type PitStatus =
  | 'on_track'
  | 'requested'
  | 'in_lane'
  | 'queueing'
  | 'servicing'
  | 'released';

export interface RacerRaceState {
  retirement?: string;
  numberOneDriver?: boolean;
  pitServiceMultiplier?: number;
  raceNumber?: string;
  stageStartOffsetMs?: number;
  stageReleased?: boolean;
  pitBayP?: number;
  id: string;
  name: string;
  isPlayer: boolean;
  carId: string;
  liveryId: string;
  teamId?: string;
  lap: number; // 1-indexed current lap
  completedLaps: number;
  nextCheckpoint: number; // index in checkpointFractions
  lastValidCheckpoint: number;
  lastValidS: number;
  splineS: number; // [0..1)
  totalProgress: number; // completedLaps + splineS
  finished: boolean;
  rawFinishTimeMs: number | null;
  currentLapStartMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  sectorTimesMs: [number | null, number | null, number | null];
  currentSector: 0 | 1 | 2;
  cutWarnings: number;
  penalties: PenaltyRecord[];
  penaltySeconds: number;
  pitServedPenaltySeconds: number;
  wrongWay: boolean;
  offTrack: boolean;
  pitStatus: PitStatus;
  pitTimer: number;
  pitTargetCompound: TyreCompound;
  pitServiceDuration: number;
  pitServiceCompound: TyreCompound | null;
  pitServiceWing: boolean;
  pitServicePenaltySeconds: number;
  pitMissedNotified: boolean;
  compound: TyreCompound;
  tyreWear: number; // 0 (fresh) .. 1 (worn)
  damage: number; // 0 .. 1 aggregate mechanical damage
  partDamage: PartDamage;
  driftScore: number;
  isDrifting: boolean;
  driftDuration: number;
  cleanRace: boolean;
  drivingMode: DrivingMode;
  aiModeStrategy: 'early' | 'entry' | 'late';
}

export interface LiveStanding {
  retirement?: string;
  numberOneDriver?: boolean;
  raceNumber?: string;
  carId?: string;
  lastLapMs?: number | null;
  tyreWear?: number;
  pitStops?: number;
  teamId?: string;
  liveryId?: string;
  id: string;
  name: string;
  isPlayer: boolean;
  position: number;
  gapMs: number | null;
  lapsBehind: number;
  pitStatus: PitStatus;
  compound: TyreCompound;
  finished: boolean;
  penaltySeconds: number;
  bestLapMs: number | null;
}

export interface RaceMapPoint {
  y?: number;
  x: number;
  z: number;
}

export interface RaceMapLayout {
  braking?: RaceMapPoint[][];
  route: RaceMapPoint[];
  pit: RaceMapPoint[];
  surfaces: Array<{ surface: SurfaceType; points: RaceMapPoint[] }>;
  closed: boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface RaceMapCar extends RaceMapPoint {
  id: string;
  name: string;
  position: number;
  yaw: number;
  isPlayer: boolean;
  teammate: boolean;
  pit: boolean;
  retired: boolean;
}

export interface RaceMapGuide {
  label: string;
  metres?: number;
  points: RaceMapPoint[];
  pit: boolean;
}

export interface RaceHudSnapshot {
  requiredStops?: number;
  completedStops?: number;
  introTeamIndex?: number;
  introTeamId?: string;
  retirement?: string;
  neutralization?: 'virtual' | 'physical' | 'restart';
  rallyServiceOpen?: boolean;
  rallyStage?: boolean;
  powerStage?: boolean;
  stageStartDelaySeconds?: number;
  spectator?: { driverName: string; lap: number; totalLaps: number };
  driverName: string;
  wake?: number;
  liveStrategy?: LiveRaceStrategy;
  stewardReviews?: StewardReview[];
  recentlyInvolved?: string[];
  phase: RacePhase;
  countdownLights: number; // 0..5 red lights, -1 = lights out / go
  startCue?: string;
  sessionRemainingMs?: number;
  radio?: RaceRadioMessage;
  raceControlRadio?: RaceRadioMessage;
  formationProgress?: number;
  localYellow?: boolean;
  position: number;
  totalCars: number;
  standings: LiveStanding[];
  lap: number;
  totalLaps: number;
  speedKmh: number;
  rpmRatio: number;
  gear: number;
  surface: SurfaceType;
  weather: ResolvedWeather;
  trackConditionLabel?: string;
  requestedWeather: WeatherMode;
  trackWetness: number;
  lightLabel: string;
  weatherForecast: { weather: ResolvedWeather; seconds: number } | null;
  paceMode: PaceMode;
  ersEnergy: number; // 0..1
  indicator: IndicatorState;
  indicatorBlinkOn: boolean;
  hornActive: boolean;
  transmission: TransmissionMode;
  drivetrain: DrivetrainMode;
  elapsedMs: number;
  classificationRemaining?: number;
  pitServablePenaltySeconds?: number;
  currentLapMs: number;
  lastLapMs?: number | null;
  bestLapMs: number | null;
  penaltySeconds: number;
  cutWarnings: number;
  wrongWay: boolean;
  offTrack: boolean;
  stuckOrOverturned: boolean;
  isDrifting: boolean;
  driftScore: number;
  tyreWear: number;
  tyreTemperatureC?: number;
  compound: TyreCompound;
  damage: number;
  partDamage: PartDamage;
  pitStatus: PitStatus;
  pitRequested: boolean;
  plannedStop?: PitStrategyStop;
  pitTimer: number;
  pitServiceDuration: number;
  pitServiceCompound: TyreCompound | null;
  pitServiceWing: boolean;
  pitServicePenaltySeconds: number;
  pitSpeedLimitKmh: number;
  inPitLane: boolean;
  inPitBox: boolean;
  pitLaneProgress: number;
  recommendedPitNow: boolean;
  activeNotice: { text: string; tone: 'info' | 'warn' | 'penalty' | 'good' } | null;
  raceMap: RaceMapLayout;
  raceMapGuide?: RaceMapGuide;
  minimapCars: RaceMapCar[];
  drivingMode: DrivingMode;
  modeBlend: number; // 0 = Formula .. 1 = Rally
  modeAssist: ModeAssistSetting;
  suggestedMode: DrivingMode | null;
  upcomingCue: string | null;
  practiceTelemetry: {
    active: boolean;
    sectorTimesMs: [number | null, number | null, number | null];
    bestSectorTimesMs: [number | null, number | null, number | null];
    currentRunMs: number;
    completedRuns: number;
    lastRunTotalMs: number | null;
    bestRunTotalMs: number | null;
    runComplete: boolean;
  } | null;
  tutorialHint: string | null;
  tutorialCompletedSteps: number;
  tutorialTotalSteps: number;
  diagnostics?: {
    activeInputSource: 'keyboard' | 'touch' | 'tilt' | 'gamepad' | 'none';
    rawSteer: number;
    normalizedSteer: number;
    frontWheelAngleDeg: number;
    yawRateDegSec: number;
    tiltRawDeg: number;
    lastCollisionLabel: string | null;
  } | null;
}

export interface ClassificationRow {
  retirement?: string;
  racerId: string;
  name: string;
  isPlayer: boolean;
  carName: string;
  liveryId?: string;
  teamId?: string;
  position: number;
  finished: boolean;
  lapsCompleted?: number;
  classified?: boolean;
  rawTimeMs: number | null;
  penaltySeconds: number;
  classifiedTimeMs: number | null;
  bestLapMs: number | null;
  pitStops: number;
  points: number;
}

export interface DrivingTelemetry {
  distanceKm: number;
  peakSpeedKmh: number;
  peakTyreTempC: number;
  peakRpmRatio: number;
  tyreWearUsed: number;
}

export interface RallyCarCondition {
  tyreWear: number;
  compound: TyreCompound;
  damage: PartDamage;
}

export interface RaceResultSummary {
  serviceLedger?: import('../sim/weekendStock').ServiceLedger;
  raceId: string;
  mode: RaceMode;
  rallyStage?: boolean;
  powerStage?: boolean;
  trackId: string;
  trackName: string;
  carId: string;
  weather: ResolvedWeather;
  difficulty: Difficulty;
  playerPosition: number;
  classifiedTimeMs: number;
  rawTimeMs: number;
  penaltySeconds: number;
  bestLapMs: number | null;
  cleanRace: boolean;
  driftPoints: number;
  improvedBestLap: boolean;
  creditsEarned: number;
  medalEarned: 'gold' | 'silver' | 'bronze' | null;
  classification: ClassificationRow[];
  incidents?: RaceIncident[];
  stewardReviews?: StewardReview[];
  strategyLog?: RaceRadioMessage[];
  telemetry?: DrivingTelemetry;
  rallyCarCondition?: RallyCarCondition;
  penalties: PenaltyRecord[];
}

export type ChampionshipFormat = 'club' | 'world';
export interface RaceRadioMessage {
  rivalTeam?: string;
  driverText?: string;
  teammateText?: string;
  voiceRole?: RadioVoiceRole;
  source: 'Engineer' | 'Teammate' | 'Commentary' | 'Stewards' | 'Co-driver';
  text: string;
}

export interface RaceIncident {
  lap: number;
  timeMs: number;
  s: number;
  drivers: string[];
  driverIds?: string[];
  severity?: number;
  responsibleId?: string;
  unsafeRejoinId?: string;
  kind: 'contact' | 'impact' | 'spin' | 'retirement';
}

export type EnduranceDistance = 'quarter' | 'half' | 'full';
export type WorldRaceDistance = EnduranceDistance | 'sprint' | 'short' | 'standard' | 'long';

export interface ChampionshipStanding {
  lastRound?: { trackId: string; position: number | null; points: number };
  teamId?: string;
  raceNumber?: string;
  racerId: string;
  name: string;
  isPlayer: boolean;
  carId: string;
  liveryId: string;
  points: number;
  wins: number;
  finishes?: number[];
}

export interface SeasonDate {
  trackId: string;
  date: string;
}

export type ChassisSetup = 'balanced' | 'tarmac' | 'gravel';
export type TeamSession = 'practice' | 'qualifying' | 'reserve_practice';
export type MediaFocus = 'pace' | 'team' | 'conditions';

export interface PitStrategyStop {
  lap: number;
  compound: TyreCompound;
}

export type StrategyProfile = 'adaptive' | 'attack' | 'conserve' | 'weather';
export type TeamGoal = 'clean' | 'points' | 'team';
export type PitCrewPlan = 'balanced' | 'fast' | 'careful';
export interface RallyStageTime { rawTimeMs: number | null; penaltySeconds: number; finished: boolean; }
export type DriverReview = 'balance' | 'tyres' | 'traffic';

export interface TeamDebrief {
  round: number;
  goal: TeamGoal;
  achieved: boolean;
  position: number;
  points: number;
  teammatePoints: number | null;
  cleanRace: boolean;
  review?: DriverReview;
}

export interface ChampionshipCertificate {
  id: string;
  driver: string;
  carId: string;
  year: number;
  format: ChampionshipFormat;
  rounds: number;
  position: number;
  points: number;
  wins: number;
  enteredAt?: string;
  completedAt: string;
}

export interface TeamContract {
  id: string;
  teamId: string;
  teamName: string;
  carId: string;
  teammate: string;
  reserve: string;
  goal: TeamGoal;
  recommendedProfile: StrategyProfile;
}

export interface CareerWithdrawal {
  teamName: string;
  year: number;
  driverPoints: number;
  constructorPoints: number | null;
  roundsCompleted: number;
  roundsMissed: number;
  reputationLoss: number;
  reserve?: string;
  simulatedConstructorPoints?: number;
  simulatedConstructorPosition?: number;
}

export type RaceStrategyCall = 'push' | 'protect' | 'crossover' | 'extend' | 'box';
export interface LiveRaceStrategy {
  label: string;
  stop?: PitStrategyStop;
  compound: TyreCompound;
  transcript: RaceRadioMessage[];
}

export interface StewardReview {
  incidentMs?: number;
  driverId: string;
  driverName: string;
  reason: 'contact' | 'unsafe_rejoin';
  filedAtMs: number;
  verdict: 'pending' | 'penalty' | 'no_action';
  explanation?: string;
}

export type WeekendUpgrade = 'standard' | 'low_drag' | 'rough_surface';

export interface TeamWeekend {
  paintConfirmed?: boolean;
  stock?: import('../sim/weekendStock').WeekendStock;
  upgrade?: WeekendUpgrade;
  announceUpgrade?: boolean;
  rallyStageIndex?: number;
  rallyStageTrackIds?: [string, string, string];
  rallyStageTimesByRacer?: Record<string, RallyStageTime[]>;
  rallyCarCondition?: RallyCarCondition;
  rallyServiced?: boolean;
  reserveBestMs?: number | null;
  practiceRuns?: { bestMs: number | null; telemetry?: DrivingTelemetry; driver?: 'player' | 'reserve' }[];
  practiceTimesByDriver?: Record<string, number | null>;
  qualifyingTimesByDriver?: Record<string, number | null>;
  qualifyingComplete?: boolean;
  meeting?: { driverChoice: StrategyProfile; agreed: StrategyProfile };
  profile?: StrategyProfile;
  goal?: TeamGoal;
  numberOneDriverRacerId?: string;
  pitCrewPlan?: PitCrewPlan;
  powerStage?: boolean;
  liveryId?: string;
  roundIndex: number;
  mediaFocus?: MediaFocus;
  mediaPublished?: boolean;
  practiceComplete?: boolean;
  practiceBestMs: number | null;
  qualifyingBestMs: number | null;
  startingCompound: TyreCompound;
  pace: PaceMode;
  chassisSetup?: ChassisSetup;
  stops: PitStrategyStop[];
}

export interface ChampionshipState {
  workshopDamage?: PartDamage;
  contract?: TeamContract;
  enteredAt?: string;
  teamStrategy?: StrategyProfile;
  numberOneDriverRacerId?: string;
  lastDebrief?: TeamDebrief;
  active: boolean;
  roundIndex: number;
  completedRounds?: number;
  format?: ChampionshipFormat;
  distance?: WorldRaceDistance;
  seasonYear?: number;
  weekend?: TeamWeekend;
  laps?: number;
  opener?: { weather: WeatherMode; light?: SessionLight };
  trackIds: string[];
  difficulty: Difficulty;
  carId: string;
  standings: ChampionshipStanding[];
}
