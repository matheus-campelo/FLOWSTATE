import * as T from 'three';
import { DROP_S, type M0bLine } from '../modes/parkour/m0b-line';
import { chargedRail, dropRail, trialStreet } from './m0b-deck';
import { RacePipeline } from './race-pipeline';
import { SurfaceMaps, finishGeometry, Finish, contactShadow } from './surface-maps';
import { AraraAthlete, type AthletePose } from '../character/arara-athlete';
import {
  ABYSS_LEFT,
  ABYSS_RIGHT,
  center,
  courseAt,
  courses,
  LENGTH,
  clamp,
  type Hazard,
  type PropKind,
} from '../modes/parkour/arara-course';
import type { AraraRace, Athlete } from '../modes/parkour/arara-race';
import { SKATE_LENGTH, skateCourseAt } from '../modes/skate/skate-course';
import type { SkateAthlete, SkateRace } from '../modes/skate/skate-race';
import { SNOWBOARD_LENGTH, snowboardCourseAt } from '../modes/snowboard/snowboard-course';
import type { SnowboardAthlete, SnowboardRace } from '../modes/snowboard/snowboard-race';
import { SURF_LENGTH, surfCourseAt } from '../modes/surf/surf-course';
import type { SurfAthlete, SurfRace } from '../modes/surf/surf-race';
import { Batch, SceneryMesh, placeLap, SLOPE, ink, sun, red, teal, random } from './arara-mesh';
import {
  SkateScenery,
  SKATE_PALETTE,
  type SkateCollectibleData,
  type SkateHazardData,
  type SkatePlatformData,
  type SkateRampData,
  type SkateRailData,
} from './skate-scenery';
import {
  SurfScenery,
  SURF_PALETTE,
  type SurfCollectibleData,
  type SurfHazardData,
  type SurfKickerData,
  type SurfShortcutMarkerData,
  type SurfWaterChannelData,
  type SurfWaveFaceData,
  type SurfWaveTubeData,
} from './surf-scenery';
import {
  SnowboardScenery,
  SNOWBOARD_PALETTE,
  type SnowboardCollectibleData,
  type SnowboardHazardData,
  type SnowboardKickerData,
  type SnowboardRailData,
  type SnowboardShortcutMarkerData,
  type SnowboardSlopeData,
  type SnowboardSurfaceZoneData,
} from './snowboard-scenery';
import {
  arch,
  bounceCanopyGeometry,
  canopyDrop,
  coinGeometry,
  flowOrbGeometry,
  hazard,
  hazardPrototypeGeometry,
  placeRoofInstance,
  roof,
  streetArtCue,
} from './arara-roofs';
import {
  createAnimatedClotheslines,
  createCableCar,
  createFlyingMacaws,
  mural,
  pennants,
  street,
  tower,
  train,
  VIADUCT_S,
  viaduct,
  type AnimatedClotheslineHandle,
  type CableCarHandle,
  type FlyingMacawsHandle,
} from './arara-city';
import { PerfMonitor } from './perf-monitor';
import { AdaptiveQualityController } from './quality-presets';
import {
  createInitialPerfMetricsSnapshot,
  type ModalityId,
  type PerformanceTier,
} from '../core/contracts';

interface Sector {
  start: number;
  end: number;
  mesh: T.Mesh;
  mask: number;
  value: number;
  obstacle: Hazard | null;
  street: boolean;
  isBridgeSplit: boolean;
  bridgeLeftNegative: boolean;
}

export interface DebugPose {
  position: readonly [number, number, number];
  lookAt: readonly [number, number, number];
  fovDeg?: number;
}

export interface AraraSceneInfo {
  readonly graphics: ReturnType<RacePipeline['inspect']>;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly avatarTriangles: number;
  readonly avatarDrawCalls: number;
  readonly currentTier: PerformanceTier;
  readonly steppedAnimEnabled: boolean;
  readonly cameraFovDeg: number;
  readonly memory: {
    readonly geometries: number;
    readonly textures: number;
  };
}

const RIBBON_POINTS = 13;
const SPEED_LINE_COUNT = 32;
const COIN_CAPACITY = 96;
const ORB_CAPACITY = 24;
const BOUNCE_CAPACITY = 16;
const PROC_HAZARD_CAPACITY = 16;
const SKATE_SLOPE = 0.04;
const SURF_SLOPE = 0.03;
const SNOWBOARD_SLOPE = 0.08;
const SKATE_PLATFORM_CAP = 32;
const SKATE_RAIL_CAP = 24;
const SKATE_RAMP_CAP = 24;
const SKATE_HAZARD_CAP = 32;
const SKATE_COLLECTIBLE_CAP = 96;
const SURF_CHANNEL_CAP = 24;
const SURF_WAVE_FACE_CAP = 24;
const SURF_WAVE_TUBE_CAP = 28;
const SURF_KICKER_CAP = 20;
const SURF_HAZARD_CAP = 32;
const SURF_SHORTCUT_CAP = 12;
const SURF_COLLECTIBLE_CAP = 96;
const SNOW_SLOPE_CAP = 24;
const SNOW_SURFACE_CAP = 32;
const SNOW_KICKER_CAP = 20;
const SNOW_RAIL_CAP = 20;
const SNOW_HAZARD_CAP = 40;
const SNOW_SHORTCUT_CAP = 12;
const SNOW_COLLECTIBLE_CAP = 96;
// Depois que a cabeça cruza o vão, a cobertura opaca só bloquearia a câmera.
// Usar o mesmo recorte na volta inicial e nas instâncias procedurais.
function behindCamera(h: Hazard, delta: number): boolean {
  const clearance = h.kind === 'awning' || h.kind === 'pipe' ? 0.16 : 3.9;
  return delta < -0.5 * h.depth - clearance;
}

const PROC_KINDS: readonly PropKind[] = [
  'vault',
  'tank',
  'hurdle',
  'pipe',
  'awning',
  'bounce_awning',
  'grind_rail',
  'zip_cable',
];

export class AraraScene {
  private readonly renderer: T.WebGLRenderer;
  private readonly scene = new T.Scene();
  private readonly cam = new T.PerspectiveCamera(62, 1, 0.1, 158);
  private readonly pipeline: RacePipeline;
  private readonly maps = new SurfaceMaps();
  private readonly material = this.maps.apply(
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  private readonly paint: T.Texture;
  private readonly player = new AraraAthlete(this.maps);
  private readonly rival = new AraraAthlete(this.maps, true);
  private readonly sectors: Sector[] = [];
  private readonly sky: T.Texture;
  private readonly train: T.Mesh;
  private readonly people = new T.Group();
  private readonly macaws: FlyingMacawsHandle;
  private readonly cableCar: CableCarHandle;
  private readonly clotheslines: AnimatedClotheslineHandle;
  private readonly skateScenery: SkateScenery;
  private readonly surfScenery: SurfScenery;
  private readonly snowboardScenery: SnowboardScenery;

  private hemiLight: T.HemisphereLight | null = null;
  private sunLight: T.DirectionalLight | null = null;
  private readonly parkourFogColor = new T.Color(0x9ed7ef);
  private readonly skateFogColor = new T.Color(SKATE_PALETTE.fogColor);
  private readonly surfFogColor = new T.Color(SURF_PALETTE.fogColor);
  private readonly snowFogColor = new T.Color(SNOWBOARD_PALETTE.fogColor);
  private readonly skateBgColor = new T.Color(SKATE_PALETTE.skyZenith);
  private readonly surfBgColor = new T.Color(SURF_PALETTE.skyZenith);
  private readonly snowBgColor = new T.Color(SNOWBOARD_PALETTE.skyZenith);
  private readonly parkourSunColor = new T.Color(0xffe6c5);
  private readonly skateSunColor = new T.Color(SKATE_PALETTE.sunLightColor);
  private readonly surfSunColor = new T.Color(SURF_PALETTE.sunLightColor);
  private readonly snowSunColor = new T.Color(SNOWBOARD_PALETTE.sunLightColor);
  private readonly parkourHemiSky = new T.Color(0xcce6ff);
  private readonly skateHemiSky = new T.Color(SKATE_PALETTE.hemisphereSkyColor);
  private readonly surfHemiSky = new T.Color(SURF_PALETTE.hemisphereSkyColor);
  private readonly snowHemiSky = new T.Color(SNOWBOARD_PALETTE.hemisphereSkyColor);
  private readonly parkourHemiGround = new T.Color(0xffcab0);
  private readonly skateHemiGround = new T.Color(SKATE_PALETTE.hemisphereGroundColor);
  private readonly surfHemiGround = new T.Color(SURF_PALETTE.hemisphereGroundColor);
  private readonly snowHemiGround = new T.Color(SNOWBOARD_PALETTE.hemisphereGroundColor);
  private readonly currentFogColor = new T.Color(0x9ed7ef);
  private readonly currentSunColor = new T.Color(0xffe6c5);
  private readonly currentHemiSky = new T.Color(0xcce6ff);
  private readonly currentHemiGround = new T.Color(0xffcab0);
  private paletteModality: ModalityId = 'parkour';
  private activeRenderModality: ModalityId = 'parkour';

  // Buffers pré-alocados para sincronizar SkateCourse -> SkateScenery sem GC.
  private readonly skatePlatformPool: {
    fromS: number;
    toS: number;
    leftX: number;
    rightX: number;
    startY: number;
    endY: number;
    kind: 'boardwalk' | 'bridge' | 'pier';
  }[] = Array.from({ length: SKATE_PLATFORM_CAP }, () => ({
    fromS: 0,
    toS: 0,
    leftX: -5.6,
    rightX: 5.6,
    startY: 0,
    endY: 0,
    kind: 'boardwalk',
  }));
  private readonly skateRailPool: {
    s: number;
    x: number;
    y: number;
    length: number;
    height: number;
    kind: 'turquoise' | 'sun_yellow';
  }[] = Array.from({ length: SKATE_RAIL_CAP }, () => ({
    s: 0,
    x: 0,
    y: 0,
    length: 8,
    height: 0.85,
    kind: 'turquoise',
  }));
  private readonly skateRampPool: {
    s: number;
    leftX: number;
    rightX: number;
    length: number;
    startY: number;
    endY: number;
    kind: 'kicker' | 'halfpipe_wall';
  }[] = Array.from({ length: SKATE_RAMP_CAP }, () => ({
    s: 0,
    leftX: 0,
    rightX: 1,
    length: 8,
    startY: 0,
    endY: 1,
    kind: 'kicker',
  }));
  private readonly skateHazardPool: {
    s: number;
    leftX: number;
    rightX: number;
    depth: number;
    y: number;
    kind: string;
  }[] = Array.from({ length: SKATE_HAZARD_CAP }, () => ({
    s: 0,
    leftX: 0,
    rightX: 1,
    depth: 1,
    y: 0,
    kind: 'low_barrier',
  }));
  private readonly skateCollectiblePool: {
    s: number;
    x: number;
    y: number;
    kind: 'coin' | 'flow_orb';
    collected: boolean;
  }[] = Array.from({ length: SKATE_COLLECTIBLE_CAP }, () => ({
    s: 0,
    x: 0,
    y: 0,
    kind: 'coin',
    collected: false,
  }));
  private readonly skatePlatforms: SkatePlatformData[] = [];
  private readonly skateRails: SkateRailData[] = [];
  private readonly skateRamps: SkateRampData[] = [];
  private readonly skateHazards: SkateHazardData[] = [];
  private readonly skateCollectibles: SkateCollectibleData[] = [];
  private readonly skateSegmentData = {
    segmentStartS: 0,
    segmentLength: SKATE_LENGTH,
    slope: SKATE_SLOPE,
    platforms: this.skatePlatforms,
    rails: this.skateRails,
    ramps: this.skateRamps,
    hazards: this.skateHazards,
    collectibles: this.skateCollectibles,
    billboardS: 18,
    billboardY: 0,
  };
  private lastSyncedSkateSeed = -1;
  private lastSyncedSkateLap = -1;
  private lastSyncedSkateCoins = -1;

  // Buffers pré-alocados para sincronizar SurfCourse -> SurfScenery sem GC.
  private readonly surfChannelPool: {
    fromS: number;
    toS: number;
    leftX: number;
    rightX: number;
    startY: number;
    endY: number;
  }[] = Array.from({ length: SURF_CHANNEL_CAP }, () => ({
    fromS: 0,
    toS: 0,
    leftX: -5.6,
    rightX: 5.6,
    startY: 0,
    endY: 0,
  }));
  private readonly surfWaveFacePool: {
    s: number;
    x: number;
    y: number;
    length: number;
    width: number;
    height: number;
    side: 'left' | 'right';
  }[] = Array.from({ length: SURF_WAVE_FACE_CAP }, () => ({
    s: 0,
    x: 4.4,
    y: 0,
    length: 20,
    width: 4.2,
    height: 3.6,
    side: 'right',
  }));
  private readonly surfWaveTubePool: {
    s: number;
    x: number;
    y: number;
    length: number;
    radius: number;
    side: 'left' | 'right';
  }[] = Array.from({ length: SURF_WAVE_TUBE_CAP }, () => ({
    s: 0,
    x: 3.2,
    y: 0.35,
    length: 4,
    radius: 3.4,
    side: 'right',
  }));
  private readonly surfKickerPool: {
    s: number;
    leftX: number;
    rightX: number;
    length: number;
    startY: number;
    endY: number;
  }[] = Array.from({ length: SURF_KICKER_CAP }, () => ({
    s: 0,
    leftX: 0,
    rightX: 2,
    length: 8,
    startY: 0,
    endY: 1.2,
  }));
  private readonly surfHazardPool: {
    s: number;
    leftX: number;
    rightX: number;
    depth: number;
    y: number;
    kind: string;
  }[] = Array.from({ length: SURF_HAZARD_CAP }, () => ({
    s: 0,
    leftX: 0,
    rightX: 1,
    depth: 1.6,
    y: 0,
    kind: 'rock',
  }));
  private readonly surfShortcutPool: {
    s: number;
    x: number;
    y: number;
    width: number;
  }[] = Array.from({ length: SURF_SHORTCUT_CAP }, () => ({
    s: 0,
    x: 4.2,
    y: 0.6,
    width: 2.2,
  }));
  private readonly surfCollectiblePool: {
    s: number;
    x: number;
    y: number;
    kind: 'coin' | 'flow_orb' | 'boost_pickup';
    collected: boolean;
  }[] = Array.from({ length: SURF_COLLECTIBLE_CAP }, () => ({
    s: 0,
    x: 0,
    y: 0,
    kind: 'coin',
    collected: false,
  }));
  private readonly surfChannels: SurfWaterChannelData[] = [];
  private readonly surfWaveFaces: SurfWaveFaceData[] = [];
  private readonly surfWaveTubes: SurfWaveTubeData[] = [];
  private readonly surfKickers: SurfKickerData[] = [];
  private readonly surfHazards: SurfHazardData[] = [];
  private readonly surfShortcuts: SurfShortcutMarkerData[] = [];
  private readonly surfCollectibles: SurfCollectibleData[] = [];
  private readonly surfSegmentData = {
    segmentStartS: 0,
    segmentLength: SURF_LENGTH,
    slope: SURF_SLOPE,
    channels: this.surfChannels,
    waveFaces: this.surfWaveFaces,
    waveTubes: this.surfWaveTubes,
    kickers: this.surfKickers,
    hazards: this.surfHazards,
    shortcutMarkers: this.surfShortcuts,
    collectibles: this.surfCollectibles,
    pierS: 14,
    pierY: 0,
  };
  private lastSyncedSurfSeed = -1;
  private lastSyncedSurfLap = -1;
  private lastSyncedSurfCoins = -1;

  // Buffers pré-alocados para sincronizar SnowboardCourse -> SnowboardScenery sem GC.
  private readonly snowSlopePool: {
    fromS: number;
    toS: number;
    leftX: number;
    rightX: number;
    startY: number;
    endY: number;
  }[] = Array.from({ length: SNOW_SLOPE_CAP }, () => ({
    fromS: 0,
    toS: 0,
    leftX: -5.6,
    rightX: 5.6,
    startY: 0,
    endY: 0,
  }));
  private readonly snowSurfacePool: {
    fromS: number;
    toS: number;
    leftX: number;
    rightX: number;
    y: number;
    kind: 'snow_powder' | 'ice_patch';
  }[] = Array.from({ length: SNOW_SURFACE_CAP }, () => ({
    fromS: 0,
    toS: 0,
    leftX: -5.6,
    rightX: 5.6,
    y: 0,
    kind: 'snow_powder',
  }));
  private readonly snowKickerPool: {
    s: number;
    leftX: number;
    rightX: number;
    length: number;
    startY: number;
    endY: number;
  }[] = Array.from({ length: SNOW_KICKER_CAP }, () => ({
    s: 0,
    leftX: 0,
    rightX: 2,
    length: 8,
    startY: 0,
    endY: 1.4,
  }));
  private readonly snowRailPool: {
    s: number;
    x: number;
    y: number;
    length: number;
    height: number;
  }[] = Array.from({ length: SNOW_RAIL_CAP }, () => ({
    s: 0,
    x: 0,
    y: 0,
    length: 16,
    height: 0.85,
  }));
  private readonly snowHazardPool: {
    s: number;
    leftX: number;
    rightX: number;
    depth: number;
    y: number;
    kind: string;
  }[] = Array.from({ length: SNOW_HAZARD_CAP }, () => ({
    s: 0,
    leftX: 0,
    rightX: 1,
    depth: 1.6,
    y: 0,
    kind: 'tree',
  }));
  private readonly snowShortcutPool: {
    s: number;
    x: number;
    y: number;
    width: number;
  }[] = Array.from({ length: SNOW_SHORTCUT_CAP }, () => ({
    s: 0,
    x: 4.3,
    y: 0,
    width: 2.0,
  }));
  private readonly snowCollectiblePool: {
    s: number;
    x: number;
    y: number;
    kind: 'coin' | 'flow_orb' | 'boost_pickup';
    collected: boolean;
  }[] = Array.from({ length: SNOW_COLLECTIBLE_CAP }, () => ({
    s: 0,
    x: 0,
    y: 0,
    kind: 'coin',
    collected: false,
  }));
  private readonly snowSlopes: SnowboardSlopeData[] = [];
  private readonly snowSurfaces: SnowboardSurfaceZoneData[] = [];
  private readonly snowKickers: SnowboardKickerData[] = [];
  private readonly snowRails: SnowboardRailData[] = [];
  private readonly snowHazards: SnowboardHazardData[] = [];
  private readonly snowShortcuts: SnowboardShortcutMarkerData[] = [];
  private readonly snowCollectibles: SnowboardCollectibleData[] = [];
  private readonly snowSegmentData = {
    segmentStartS: 0,
    segmentLength: SNOWBOARD_LENGTH,
    slope: SNOWBOARD_SLOPE,
    slopes: this.snowSlopes,
    surfaceZones: this.snowSurfaces,
    kickers: this.snowKickers,
    rails: this.snowRails,
    hazards: this.snowHazards,
    shortcutMarkers: this.snowShortcuts,
    collectibles: this.snowCollectibles,
    freezeArchS: 10,
    freezeArchY: 0,
    dropViaductS: 344,
    dropViaductY: 0,
  };
  private lastSyncedSnowSeed = -1;
  private lastSyncedSnowLap = -1;
  private lastSyncedSnowCoins = -1;

  // Instanced collectibles (<= 2 DC) & animated bounce canopies (1 DC).
  private readonly coinMesh: T.InstancedMesh;
  private readonly orbMesh: T.InstancedMesh;
  private readonly bounceMesh: T.InstancedMesh;
  private bounceAt = -1;
  private bounceS = -Infinity;

  // Instanced procedural hazards for lap >= 1 (0 DC on lap 0, <= 8 DC on lap >= 1).
  private readonly procHazardMeshes = new Map<PropKind, T.InstancedMesh>();
  private readonly procHazardCounts = new Map<PropKind, number>();

  // Zero-GC VFX: Confetti (1 DC), Speed-lines (1 DC), Ink Ribbon Trail (1 DC).
  private readonly confetti = new T.InstancedMesh(
    new T.PlaneGeometry(0.055, 0.14),
    this.maps.apply(
      new T.MeshStandardMaterial({
        side: T.DoubleSide,
        emissive: 0xffbd50,
        emissiveIntensity: 0.26,
      }),
    ),
    56,
  );
  private readonly speedLines: T.InstancedMesh;
  private readonly speedLineMat = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    side: T.DoubleSide,
  });

  private readonly ribbonGeo = new T.BufferGeometry();
  private readonly ribbonPos = new Float32Array(RIBBON_POINTS * 4 * 3);
  private readonly ribbonCol = new Float32Array(RIBBON_POINTS * 4 * 4);
  private readonly ribbonRingX = new Float32Array(RIBBON_POINTS);
  private readonly ribbonRingY = new Float32Array(RIBBON_POINTS);
  private readonly ribbonRingZ = new Float32Array(RIBBON_POINTS);
  private readonly ribbonMat = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: T.DoubleSide,
  });
  private readonly ribbonMesh: T.Mesh;
  private ribbonCount = 0;
  private ribbonLastS = -999;

  private readonly scratch = new T.Object3D();
  private readonly scratchCamForward = new T.Vector3();
  private readonly scratchCamRight = new T.Vector3();
  private readonly scratchCamUp = new T.Vector3();
  private readonly scratchColorA = new T.Color(0x42ffde);
  private readonly scratchColorB = new T.Color(0xffdb23);
  private readonly scratchColorC = new T.Color(0xff5116);

  // Um lote de oclusão para os obstáculos próximos, inclusive sem mapa de sombra.
  private readonly contacts = new T.InstancedMesh(
    new T.PlaneGeometry().rotateX(-Math.PI / 2 - Math.atan(SLOPE)),
    contactShadow(),
    36,
  );
  private readonly monitor = new PerfMonitor();
  assetsReadyMs = 0;
  private firstFrame = false;
  private readonly stats = createInitialPerfMetricsSnapshot();
  readonly quality = new AdaptiveQualityController({
    onTierChange: () => {
      this.monitor.resetSamples();
      this.resize();
    },
  });

  debugPose: DebugPose | null = null;
  reduced = false;
  private onWall = 0;
  private onCable = 0;
  private duck = 0;
  private qteZoom = 0;
  private abyssBlend = 0;
  private camX = 0;
  private camY = 0;
  private prevTime = -1;
  private bridge?: T.Mesh;
  private railPaint?: T.Mesh;

  private transientPose: AthletePose | null = null;
  private transientPoseUntil = 0;
  private transientPoseStart = 0;
  private spinDirection = 1;
  private lastBoundBus: Athlete['eventBus'] | null = null;
  private unsubBus: (() => void)[] = [];

  private readonly cutaway = this.maps.apply(
    new T.MeshStandardMaterial({
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    }),
  );

  constructor(private readonly canvas: HTMLCanvasElement, private readonly trial?: M0bLine) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const loading = new T.LoadingManager();
    loading.onLoad = () => { this.assetsReadyMs = performance.now(); };
    this.pipeline = new RacePipeline(this.renderer, this.scene, this.cam, loading);
    for (let i = 0; i < this.scene.children.length; i++) {
      const child = this.scene.children[i];
      if (child instanceof T.HemisphereLight) this.hemiLight = child;
      else if (child instanceof T.DirectionalLight) this.sunLight = child;
    }
    const loader = new T.TextureLoader(loading);
    const texture = (name: string) => {
      const tex = loader.load(name);
      tex.colorSpace = T.SRGBColorSpace;
      return tex;
    };
    this.sky = texture('./arara/env_baia.webp');
    this.scene.background = this.sky;
    this.paint = texture('./arara/env_mural.webp');
    this.paint.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 4);
    const panel = mural(
      this.maps.apply(new T.MeshStandardMaterial({ map: this.paint, side: T.DoubleSide }), 0.15),
    );
    finishGeometry(panel.geometry, Finish.Plaster);
    this.add(54, 86, panel);
    finishGeometry(this.confetti.geometry, Finish.Enamel);

    this.macaws = createFlyingMacaws(this.material, 12);
    this.cableCar = createCableCar(this.material);
    this.clotheslines = createAnimatedClotheslines(this.material, 24, !!this.trial);
    this.skateScenery = new SkateScenery(this.maps);
    this.skateScenery.setVisible(false);
    this.surfScenery = new SurfScenery(this.maps);
    this.surfScenery.setVisible(false);
    this.snowboardScenery = new SnowboardScenery(this.maps);
    this.snowboardScenery.setVisible(false);

    const coinGeo = coinGeometry();
    this.coinMesh = new T.InstancedMesh(coinGeo, this.material, COIN_CAPACITY);
    this.coinMesh.frustumCulled = false;
    this.coinMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);

    const orbGeo = flowOrbGeometry();
    this.orbMesh = new T.InstancedMesh(orbGeo, this.material, ORB_CAPACITY);
    this.orbMesh.frustumCulled = false;
    this.orbMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);

    const bounceGeo = bounceCanopyGeometry();
    this.bounceMesh = new T.InstancedMesh(bounceGeo, this.material, BOUNCE_CAPACITY);
    this.bounceMesh.frustumCulled = false;
    this.bounceMesh.castShadow = true;
    this.bounceMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);

    for (let i = 0; i < PROC_KINDS.length; i++) {
      const kind = PROC_KINDS[i]!;
      const geo = hazardPrototypeGeometry(kind);
      const im = new T.InstancedMesh(geo, this.material, PROC_HAZARD_CAPACITY);
      im.frustumCulled = false;
      im.castShadow = true;
      im.receiveShadow = true;
      im.visible = false;
      im.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.procHazardMeshes.set(kind, im);
      this.procHazardCounts.set(kind, 0);
      this.scene.add(im);
    }

    const lineGeo = new T.PlaneGeometry(0.018, 0.95);
    this.speedLines = new T.InstancedMesh(lineGeo, this.speedLineMat, SPEED_LINE_COUNT);
    this.speedLines.frustumCulled = false;
    this.speedLines.instanceMatrix.setUsage(T.DynamicDrawUsage);

    const ribbonIndices: number[] = [];
    for (let i = 0; i < RIBBON_POINTS - 1; i++) {
      for (let edge = 0; edge < 2; edge++) {
        const a = i * 4 + edge * 2;
        ribbonIndices.push(a, a + 1, a + 4, a + 4, a + 1, a + 5);
      }
    }
    const posAttr = new T.BufferAttribute(this.ribbonPos, 3);
    posAttr.setUsage(T.DynamicDrawUsage);
    const colAttr = new T.BufferAttribute(this.ribbonCol, 4);
    colAttr.setUsage(T.DynamicDrawUsage);
    this.ribbonGeo.setAttribute('position', posAttr);
    this.ribbonGeo.setAttribute('color', colAttr);
    this.ribbonGeo.setIndex(ribbonIndices);
    this.ribbonMesh = new T.Mesh(this.ribbonGeo, this.ribbonMat);
    this.ribbonMesh.frustumCulled = false;

    this.buildScenery();
    const b = new Batch(false);
    train(b);
    this.train = b.mesh(this.material);
    this.train.castShadow = true;
    this.contacts.material.opacity = 0.54;
    this.contacts.frustumCulled = false;
    this.contacts.instanceMatrix.setUsage(T.DynamicDrawUsage);

    this.scene.add(
      this.contacts,
      this.train,
      this.player.root,
      this.rival.root,
      this.player.shadow,
      this.rival.shadow,
      this.people,
      this.confetti,
      this.macaws.mesh,
      this.cableCar.mesh,
      this.clotheslines.mesh,
      this.coinMesh,
      this.orbMesh,
      this.bounceMesh,
      this.speedLines,
      this.ribbonMesh,
      this.skateScenery.root,
      this.surfScenery.root,
      this.snowboardScenery.root,
    );

    const rng = random(87);
    for (let i = 0; i < 56; i++) {
      this.confetti.setColorAt(i, new T.Color([sun, red, teal, 0xfffaec][i % 4]));
    }
    this.confetti.frustumCulled = false;

    for (let i = 0; i < 5; i++) {
      const crowd = new Batch(false);
      const skin = i % 2 ? 0xb66842 : 0xf9b571;
      crowd.pole([0, -1, 0], [0, 0.26, 0], 0.2, [red, sun, teal][i % 3]!, 0.27);
      crowd.pole([0, 0.26, 0], [0, 0.61, 0], 0.18, skin);
      crowd.pole([0, 0.55, 0], [0, 0.78, 0], 0.215, ink, 0.13);
      for (const k of [-1, 1]) {
        crowd.pole([0, 0.12, 0], [0.3, 0.75 + rng() * 0.3, k * 0.37], 0.076, skin);
      }
      this.people.add(crowd.mesh(this.material));
    }
    this.resize();
  }

  private add(
    start: number,
    end: number,
    mesh: T.Mesh,
    mask = 0,
    value = 0,
    obstacle: Hazard | null = null,
    streetSector = false,
    isBridgeSplit = false,
    bridgeLeftNegative = false,
  ) {
    mesh.castShadow = !!obstacle || streetSector;
    this.sectors.push({
      start,
      end,
      mesh,
      mask,
      value,
      obstacle,
      street: streetSector,
      isBridgeSplit,
      bridgeLeftNegative,
    });
    this.scene.add(mesh);
  }

  private buildScenery() {
    for (let i = 0; i < LENGTH; i += 30) {
      const b = new Batch();
      street(b, i, (i / 30) % 3, !!this.trial);
      if (this.trial) trialStreet(b, i);
      if (i === 60) {
        viaduct(b);
        for (let z = 55; z < 86; z += 2) b.box(6.02, 3.5, z, 0.5, 13, 2, teal);
        b.box(-6.08, 0.66, 83, 0.2, 0.13, 10, ink);
      }
      if (i === 30) tower(b, 46, -1);
      if (i === 90) tower(b, 106, 1);
      if (i === 180 && !this.trial) tower(b, 194, 1);
      if (i === 240) tower(b, 254, -1);
      if (i % 90 === 0 && (!this.trial || i < 180)) pennants(b, i + (i === 0 ? 26 : 13));
      if (i === 330 && !this.trial) arch(b, LENGTH - 1);
      this.add(i, i + 30, b.mesh(this.material), 0, 0, null, true);
    }

    if (this.trial) {
      const power = new Batch();
      chargedRail(power);
      this.railPaint = power.mesh(this.material);
      this.railPaint.visible = false;
      this.scene.add(this.railPaint);
    }
    const base = this.trial?.course ?? courses[0]!;
    for (let k = 0; k < (this.trial ? 1 : 2); k++) {
      const course = k ? courses[k]! : base;
      for (const r of course.roofs) {
        const isSplit = r.from === 131;
        if (!isSplit && k) continue;
        const b = new Batch();
        roof(b, r);
        const mesh = b.mesh(this.material);
        if (r.kind === 'bridge' && r.from === 89) this.bridge = mesh;
        this.add(r.from, r.to, mesh, isSplit ? 1 : 0, k, null, false, isSplit, r.left + r.right < 0);
      }
    }

    // Só o mural é fixo. Sinais de entrada ficam no lote da própria
    // superfície, acompanhando a variante na volta e na emenda.
    const artBatch = new Batch();
    for (let i = 0; i < base.streetArt.length; i++) {
      const cue = base.streetArt[i]!;
      if (cue.kind === 'wall_kick_target') streetArtCue(artBatch, cue);
    }
    this.add(74, 85, artBatch.mesh(this.material));

    // Obstáculos estáticos da volta 0 (os de volta >= 1 usam protótipos instanciados).
    for (let i = 0; i < base.hazards.length; i++) {
      const h = base.hazards[i]!;
      const b = new Batch();
      if (this.trial && h.kind === 'grind_rail') dropRail(b);
      else hazard(b, h);
      const halfSpan = Math.max(3, h.depth * 0.5 + 1.5);
      this.add(h.s - halfSpan, h.s + halfSpan, b.mesh(this.material), 0, 0, h);
    }
  }

  private bindAthleteBus(a: Athlete) {
    if (this.lastBoundBus === a.eventBus) return;
    for (let i = 0; i < this.unsubBus.length; i++) {
      this.unsubBus[i]!();
    }
    this.unsubBus.length = 0;
    this.lastBoundBus = a.eventBus;

    this.unsubBus.push(
      a.eventBus.on('qte:resolve', (ev) => {
        if (ev.outcome === 'hit') {
          this.transientPoseStart = a.time;
          this.transientPose = 'qte_signature';
          this.transientPoseUntil = a.time + 0.42;
        }
      }),
      a.eventBus.on('combo:trick', (ev) => {
        if (ev.trickName.includes('Wall-Kick')) {
          this.transientPoseStart = a.time;
          this.transientPose = 'wall_kick';
          this.transientPoseUntil = a.time + 0.34;
        } else if (ev.trickName.includes('360')) {
          this.transientPoseStart = a.time;
          this.spinDirection = ev.trickName.includes('Esq') ? 1 : -1;
          this.transientPose = 'flip';
          this.transientPoseUntil = a.time + 0.38;
        } else if (ev.trickName === 'Rolamento') {
          this.transientPoseStart = a.time;
          this.transientPose = 'roll';
          this.transientPoseUntil = a.time + 0.32;
        }
      }),
      a.eventBus.on('player:vault', (ev) => {
        if (ev.obstacleKind === 'bounce_awning') {
          this.bounceS = a.distance;
          this.bounceAt = a.time;
        }
      }),
    );
  }

  private groundProp(h: Hazard, distance: number) {
    const width = h.right - h.left;
    const legs = h.kind === 'pipe' || h.kind === 'awning' || h.kind === 'bounce_awning';
    if (h.kind === 'grind_rail' || h.kind === 'zip_cable') return;
    if (this.contacts.count >= 34) return;
    const depth = h.kind === 'tank' ? width : h.depth;
    const m = this.scratch.matrix;
    const dx = center(h.s);
    const y = h.y + 0.022 - distance * SLOPE;
    const size = legs ? 1.05 : width * 1.45 + 0.48;
    const length = legs ? 0.86 : depth * 1.6 + 0.42;
    m.makeScale(size, length, length);
    m.setPosition(dx + (legs ? h.left : (h.left + h.right) * 0.5), y, -distance);
    this.contacts.setMatrixAt(this.contacts.count++, m);
    if (legs && this.contacts.count < 36) {
      m.setPosition(dx + h.right, y, -distance);
      this.contacts.setMatrixAt(this.contacts.count++, m);
    }
  }

  resize() {
    const w = this.canvas.clientWidth || 390,
      h = this.canvas.clientHeight || 844;
    this.pipeline.resize(w, h, this.quality.currentTier);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  sample(dt: number) {
    this.monitor.recordFrame(dt * 1000);
    this.quality.update(this.monitor.getFrameMsP95(), dt, this.monitor.sampleCount);
  }

  prepareDirect() {
    if (!this.quality.isManualLocked) this.pipeline.prepareDirect();
  }

  markFirstFrame() {
    if (!this.firstFrame && this.assetsReadyMs) {
      this.firstFrame = true;
      this.monitor.setColdStartMs(performance.now());
    }
  }

  setSteppedAnimation(enabled: boolean) {
    this.player.setSteppedAnimation(enabled);
    this.rival.setSteppedAnimation(enabled);
  }

  isSteppedAnimation(): boolean {
    return this.player.isSteppedAnimation();
  }

  getGraphicsInfo() {
    return this.pipeline.inspect();
  }

  getMetrics(includeHeap = true) {
    this.monitor.fillSnapshot(this.stats, includeHeap);
    return this.stats;
  }

  getSceneInfo(): AraraSceneInfo {
    this.monitor.fillSnapshot(this.stats);
    return {
      graphics: this.pipeline.inspect(),
      drawCalls: this.stats.drawCalls,
      triangles: this.stats.triangles,
      avatarTriangles: this.player.getTriangleCount(),
      avatarDrawCalls: this.player.getDrawCallCount(),
      currentTier: this.quality.currentTier,
      steppedAnimEnabled: this.player.isSteppedAnimation(),
      cameraFovDeg: Number(this.cam.fov.toFixed(2)),
      memory: {
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      },
    };
  }

  reset() {
    this.prevTime = -1;
    this.debugPose = null;
    this.onWall = this.onCable = this.duck = 0;
    this.qteZoom = 0;
    this.abyssBlend = 0;
    this.camX = 0;
    this.camY = 0;
    this.transientPose = null;
    this.transientPoseUntil = 0;
    this.ribbonCount = 0;
    this.ribbonLastS = -999;
    this.ribbonPos.fill(0);
    this.ribbonCol.fill(0);
    this.ribbonMesh.visible = false;
    this.bounceAt = -1;
    this.bounceS = -Infinity;
    this.speedLines.visible = false;
    this.paletteModality = 'parkour';
    this.activeRenderModality = 'parkour';
    this.lastSyncedSkateSeed = -1;
    this.lastSyncedSkateLap = -1;
    this.lastSyncedSkateCoins = -1;
    this.lastSyncedSurfSeed = -1;
    this.lastSyncedSurfLap = -1;
    this.lastSyncedSurfCoins = -1;
    this.lastSyncedSnowSeed = -1;
    this.lastSyncedSnowLap = -1;
    this.lastSyncedSnowCoins = -1;
    this.player.setModality('parkour');
    this.rival.setModality('parkour');
    this.skateScenery.resetCrashBillboard();
    this.skateScenery.setVisible(false);
    this.surfScenery.resetSplash();
    this.surfScenery.setVisible(false);
    this.snowboardScenery.resetPortals();
    this.snowboardScenery.setVisible(false);
    this.applyEnvironmentPalette('parkour', 10);
    this.monitor.resetSamples();
  }

  prewarmZone(modality: ModalityId, seed = 42): void {
    if (modality === 'skate') {
      this.skateScenery.prewarm();
      this.syncSkateCourse(seed, 0, null);
    } else if (modality === 'surf') {
      this.surfScenery.prewarm();
      this.syncSurfCourse(seed, 0, null);
    } else if (modality === 'snowboard') {
      this.snowboardScenery.prewarm();
      this.syncSnowboardCourse(seed, 0, null);
    }
  }

  prewarmSkate(seed = 42): void {
    this.prewarmZone('skate', seed);
  }

  triggerCrashBillboard(): void {
    this.skateScenery.triggerCrashBillboard();
  }

  resetCrashBillboard(): void {
    this.skateScenery.resetCrashBillboard();
  }

  triggerSplash(): void {
    this.surfScenery.triggerSplash();
  }

  triggerFreeze(): void {
    this.snowboardScenery.triggerFreeze();
  }

  triggerDrop(): void {
    this.snowboardScenery.triggerDrop();
  }

  resetZonePortals(): void {
    this.skateScenery.resetCrashBillboard();
    this.surfScenery.resetSplash();
    this.snowboardScenery.resetPortals();
  }

  private setParkourVisible(visible: boolean): void {
    if (!visible) {
      for (let i = 0; i < this.sectors.length; i++) {
        this.sectors[i]!.mesh.visible = false;
      }
      this.train.visible = false;
      this.people.visible = false;
      this.macaws.mesh.visible = false;
      this.cableCar.mesh.visible = false;
      this.clotheslines.mesh.visible = false;
      this.coinMesh.visible = false;
      this.orbMesh.visible = false;
      this.bounceMesh.visible = false;
      this.contacts.visible = false;
      this.rival.root.visible = false;
      this.rival.shadow.visible = false;
      for (let i = 0; i < PROC_KINDS.length; i++) {
        const im = this.procHazardMeshes.get(PROC_KINDS[i]!);
        if (im) im.visible = false;
      }
    }
  }

  private applyEnvironmentPalette(targetModality: ModalityId, dt: number): void {
    const targetFog =
      targetModality === 'skate'
        ? this.skateFogColor
        : targetModality === 'surf'
          ? this.surfFogColor
          : targetModality === 'snowboard'
            ? this.snowFogColor
            : this.parkourFogColor;
    const targetSun =
      targetModality === 'skate'
        ? this.skateSunColor
        : targetModality === 'surf'
          ? this.surfSunColor
          : targetModality === 'snowboard'
            ? this.snowSunColor
            : this.parkourSunColor;
    const targetHemiSky =
      targetModality === 'skate'
        ? this.skateHemiSky
        : targetModality === 'surf'
          ? this.surfHemiSky
          : targetModality === 'snowboard'
            ? this.snowHemiSky
            : this.parkourHemiSky;
    const targetHemiGround =
      targetModality === 'skate'
        ? this.skateHemiGround
        : targetModality === 'surf'
          ? this.surfHemiGround
          : targetModality === 'snowboard'
            ? this.snowHemiGround
            : this.parkourHemiGround;

    const alpha =
      dt <= 0 || this.paletteModality !== targetModality && dt >= 5
        ? 1
        : 1 - Math.exp(-dt * 5.0);
    this.paletteModality = targetModality;
    this.currentFogColor.lerp(targetFog, alpha);
    this.currentSunColor.lerp(targetSun, alpha);
    this.currentHemiSky.lerp(targetHemiSky, alpha);
    this.currentHemiGround.lerp(targetHemiGround, alpha);

    if (this.scene.fog instanceof T.FogExp2) {
      this.scene.fog.color.copy(this.currentFogColor);
      this.scene.fog.density = targetModality === 'parkour' ? 0.0067 : 0.0096;
    }
    if (this.sunLight) {
      this.sunLight.color.copy(this.currentSunColor);
    }
    if (this.hemiLight) {
      this.hemiLight.color.copy(this.currentHemiSky);
      this.hemiLight.groundColor.copy(this.currentHemiGround);
    }

    if (targetModality === 'skate') {
      this.scene.background = this.skateBgColor;
    } else if (targetModality === 'surf') {
      this.scene.background = this.surfBgColor;
    } else if (targetModality === 'snowboard') {
      this.scene.background = this.snowBgColor;
    } else {
      this.scene.background = this.sky;
    }
  }

  private syncSkateCourse(seed: number, lap: number, athlete: SkateAthlete | null): void {
    const coins = athlete ? athlete.coins : -1;
    if (
      this.lastSyncedSkateSeed === seed &&
      this.lastSyncedSkateLap === lap &&
      this.lastSyncedSkateCoins === coins
    ) {
      return;
    }
    this.lastSyncedSkateSeed = seed;
    this.lastSyncedSkateLap = lap;
    this.lastSyncedSkateCoins = coins;

    const course = skateCourseAt(seed, lap);

    this.skatePlatforms.length = 0;
    for (let i = 0; i < course.decks.length && this.skatePlatforms.length < SKATE_PLATFORM_CAP; i++) {
      const d = course.decks[i]!;
      if (d.kind === 'ramp' || d.kind === 'halfpipe_wall') continue;
      const slot = this.skatePlatformPool[this.skatePlatforms.length]!;
      slot.fromS = d.from;
      slot.toS = d.to;
      slot.leftX = d.left;
      slot.rightX = d.right;
      slot.startY = d.startY;
      slot.endY = d.endY;
      slot.kind = d.kind === 'pier_high' ? 'pier' : d.kind === 'bridge' ? 'bridge' : 'boardwalk';
      this.skatePlatforms.push(slot);
    }

    this.skateRails.length = 0;
    this.skateRamps.length = 0;
    this.skateHazards.length = 0;
    for (let i = 0; i < course.hazards.length; i++) {
      const h = course.hazards[i]!;
      if (h.kind === 'grind_rail') {
        if (this.skateRails.length >= SKATE_RAIL_CAP) continue;
        const slot = this.skateRailPool[this.skateRails.length]!;
        slot.s = h.s;
        slot.x = (h.left + h.right) * 0.5;
        slot.y = h.y;
        slot.length = h.depth;
        slot.height = Math.max(0.4, h.elevationTop - h.y);
        slot.kind = h.y > 0.5 ? 'sun_yellow' : 'turquoise';
        this.skateRails.push(slot);
      } else if (h.kind === 'ramp' || h.kind === 'halfpipe_wall') {
        if (this.skateRamps.length >= SKATE_RAMP_CAP) continue;
        const slot = this.skateRampPool[this.skateRamps.length]!;
        slot.s = h.s;
        slot.leftX = h.left;
        slot.rightX = h.right;
        slot.length = h.depth;
        slot.startY = h.y;
        slot.endY = h.elevationTop;
        slot.kind = h.kind === 'halfpipe_wall' ? 'halfpipe_wall' : 'kicker';
        this.skateRamps.push(slot);
      } else {
        if (this.skateHazards.length >= SKATE_HAZARD_CAP) continue;
        const slot = this.skateHazardPool[this.skateHazards.length]!;
        slot.s = h.s;
        slot.leftX = h.left;
        slot.rightX = h.right;
        slot.depth = h.depth;
        slot.y = h.y;
        slot.kind = h.kind === 'pipe' ? 'high_beam' : 'low_barrier';
        this.skateHazards.push(slot);
      }
    }

    this.skateCollectibles.length = 0;
    for (
      let i = 0;
      i < course.collectibles.length && this.skateCollectibles.length < SKATE_COLLECTIBLE_CAP;
      i++
    ) {
      const c = course.collectibles[i]!;
      const slot = this.skateCollectiblePool[this.skateCollectibles.length]!;
      slot.s = c.s;
      slot.x = c.x;
      slot.y = c.y;
      slot.kind = c.kind;
      slot.collected = athlete ? athlete.isCollectibleCollected(i) : false;
      this.skateCollectibles.push(slot);
    }

    this.skateScenery.syncSegment(this.skateSegmentData);
  }

  private syncSurfCourse(seed: number, lap: number, athlete: SurfAthlete | null): void {
    const coins = athlete ? athlete.coins : -1;
    if (
      this.lastSyncedSurfSeed === seed &&
      this.lastSyncedSurfLap === lap &&
      this.lastSyncedSurfCoins === coins
    ) {
      return;
    }
    this.lastSyncedSurfSeed = seed;
    this.lastSyncedSurfLap = lap;
    this.lastSyncedSurfCoins = coins;

    const course = surfCourseAt(seed, lap);

    this.surfChannels.length = 0;
    this.surfWaveFaces.length = 0;
    this.surfKickers.length = 0;
    const waveSideDir = course.waveSide >= 0 ? 1 : -1;

    for (let i = 0; i < course.surfaces.length; i++) {
      const surf = course.surfaces[i]!;
      if (surf.kind === 'ramp') {
        if (this.surfKickers.length < SURF_KICKER_CAP) {
          const slot = this.surfKickerPool[this.surfKickers.length]!;
          slot.s = (surf.from + surf.to) * 0.5;
          slot.leftX = surf.left;
          slot.rightX = surf.right;
          slot.length = Math.max(1, surf.to - surf.from);
          slot.startY = surf.startY;
          slot.endY = surf.endY;
          this.surfKickers.push(slot);
        }
        continue;
      }

      if (this.surfChannels.length < SURF_CHANNEL_CAP) {
        const slot = this.surfChannelPool[this.surfChannels.length]!;
        slot.fromS = surf.from;
        slot.toS = surf.to;
        slot.leftX = surf.left;
        slot.rightX = surf.right;
        slot.startY = surf.startY;
        slot.endY = surf.endY;
        this.surfChannels.push(slot);
      }

      if (surf.kind === 'wave_face' && this.surfWaveFaces.length < SURF_WAVE_FACE_CAP) {
        const slot = this.surfWaveFacePool[this.surfWaveFaces.length]!;
        slot.s = (surf.from + surf.to) * 0.5;
        slot.x = waveSideDir * 5.2;
        slot.y = surf.startY;
        slot.length = Math.max(4, surf.to - surf.from);
        slot.width = 4.0;
        slot.height = 3.6;
        slot.side = waveSideDir > 0 ? 'right' : 'left';
        this.surfWaveFaces.push(slot);
      }
    }

    this.surfWaveTubes.length = 0;
    this.surfHazards.length = 0;
    for (let i = 0; i < course.hazards.length; i++) {
      const h = course.hazards[i]!;
      if (h.kind === 'wave_tube') {
        if (this.surfWaveTubes.length >= SURF_WAVE_TUBE_CAP) continue;
        const midX = (h.left + h.right) * 0.5;
        const slot = this.surfWaveTubePool[this.surfWaveTubes.length]!;
        slot.s = h.s;
        slot.x = midX;
        slot.y = h.y;
        slot.length = Math.max(6, h.depth);
        slot.radius = Math.max(3.2, h.right - h.left);
        slot.side = midX >= 0 ? 'right' : 'left';
        this.surfWaveTubes.push(slot);
      } else if (h.kind !== 'ramp') {
        if (this.surfHazards.length >= SURF_HAZARD_CAP) continue;
        const slot = this.surfHazardPool[this.surfHazards.length]!;
        slot.s = h.s;
        slot.leftX = h.left;
        slot.rightX = h.right;
        slot.depth = h.depth;
        slot.y = h.y;
        slot.kind = h.kind;
        this.surfHazards.push(slot);
      }
    }

    this.surfShortcuts.length = 0;
    const sc = course.hiddenShortcut;
    if (this.surfShortcuts.length < SURF_SHORTCUT_CAP) {
      const slot = this.surfShortcutPool[this.surfShortcuts.length]!;
      slot.s = sc.clueS;
      slot.x = (sc.minX + sc.maxX) * 0.5;
      slot.y = sc.minY;
      slot.width = Math.max(1.8, sc.maxX - sc.minX);
      this.surfShortcuts.push(slot);
    }

    this.surfCollectibles.length = 0;
    for (
      let i = 0;
      i < course.collectibles.length && this.surfCollectibles.length < SURF_COLLECTIBLE_CAP;
      i++
    ) {
      const c = course.collectibles[i]!;
      const slot = this.surfCollectiblePool[this.surfCollectibles.length]!;
      slot.s = c.s;
      slot.x = c.x;
      slot.y = c.y;
      slot.kind = c.kind;
      slot.collected = athlete ? athlete.isCollectibleCollected(i) : false;
      this.surfCollectibles.push(slot);
    }

    this.surfScenery.syncSegment(this.surfSegmentData);
  }

  private syncSnowboardCourse(
    seed: number,
    lap: number,
    athlete: SnowboardAthlete | null,
  ): void {
    const coins = athlete ? athlete.coins : -1;
    if (
      this.lastSyncedSnowSeed === seed &&
      this.lastSyncedSnowLap === lap &&
      this.lastSyncedSnowCoins === coins
    ) {
      return;
    }
    this.lastSyncedSnowSeed = seed;
    this.lastSyncedSnowLap = lap;
    this.lastSyncedSnowCoins = coins;

    const course = snowboardCourseAt(seed, lap);

    this.snowSlopes.length = 0;
    this.snowSurfaces.length = 0;
    this.snowKickers.length = 0;

    for (let i = 0; i < course.surfaces.length; i++) {
      const surf = course.surfaces[i]!;
      if (surf.kind === 'ramp') {
        if (this.snowKickers.length < SNOW_KICKER_CAP) {
          const slot = this.snowKickerPool[this.snowKickers.length]!;
          slot.s = (surf.from + surf.to) * 0.5;
          slot.leftX = surf.left;
          slot.rightX = surf.right;
          slot.length = Math.max(1, surf.to - surf.from);
          slot.startY = surf.startY;
          slot.endY = surf.endY;
          this.snowKickers.push(slot);
        }
      } else if (surf.kind === 'snow_powder' || surf.kind === 'ice_patch') {
        if (this.snowSurfaces.length < SNOW_SURFACE_CAP) {
          const slot = this.snowSurfacePool[this.snowSurfaces.length]!;
          slot.fromS = surf.from;
          slot.toS = surf.to;
          slot.leftX = surf.left;
          slot.rightX = surf.right;
          slot.y = surf.startY;
          slot.kind = surf.kind;
          this.snowSurfaces.push(slot);
        }
      } else if (this.snowSlopes.length < SNOW_SLOPE_CAP) {
        const slot = this.snowSlopePool[this.snowSlopes.length]!;
        slot.fromS = surf.from;
        slot.toS = surf.to;
        slot.leftX = surf.left;
        slot.rightX = surf.right;
        slot.startY = surf.startY;
        slot.endY = surf.endY;
        this.snowSlopes.push(slot);
      }
    }

    this.snowRails.length = 0;
    this.snowHazards.length = 0;
    for (let i = 0; i < course.hazards.length; i++) {
      const h = course.hazards[i]!;
      if (h.kind === 'grind_rail') {
        if (this.snowRails.length >= SNOW_RAIL_CAP) continue;
        const slot = this.snowRailPool[this.snowRails.length]!;
        slot.s = h.s;
        slot.x = (h.left + h.right) * 0.5;
        slot.y = h.y;
        slot.length = h.depth;
        slot.height = Math.max(0.45, h.elevationTop - h.y);
        this.snowRails.push(slot);
      } else if (h.kind !== 'ramp') {
        if (this.snowHazards.length >= SNOW_HAZARD_CAP) continue;
        const slot = this.snowHazardPool[this.snowHazards.length]!;
        slot.s = h.s;
        slot.leftX = h.left;
        slot.rightX = h.right;
        slot.depth = h.depth;
        slot.y = h.y;
        slot.kind = h.kind;
        this.snowHazards.push(slot);
      }
    }

    this.snowShortcuts.length = 0;
    const sc = course.hiddenShortcut;
    if (this.snowShortcuts.length < SNOW_SHORTCUT_CAP) {
      const slot = this.snowShortcutPool[this.snowShortcuts.length]!;
      slot.s = sc.clueS;
      slot.x = (sc.minX + sc.maxX) * 0.5;
      slot.y = 0;
      slot.width = Math.max(1.8, sc.maxX - sc.minX);
      this.snowShortcuts.push(slot);
    }

    this.snowCollectibles.length = 0;
    for (
      let i = 0;
      i < course.collectibles.length && this.snowCollectibles.length < SNOW_COLLECTIBLE_CAP;
      i++
    ) {
      const c = course.collectibles[i]!;
      const slot = this.snowCollectiblePool[this.snowCollectibles.length]!;
      slot.s = c.s;
      slot.x = c.x;
      slot.y = c.y;
      slot.kind = c.kind;
      slot.collected = athlete ? athlete.isCollectibleCollected(i) : false;
      this.snowCollectibles.push(slot);
    }

    this.snowboardScenery.syncSegment(this.snowSegmentData);
  }

  private resolveAthletePose(a: Athlete, isPlayer: boolean): AthletePose | undefined {
    if (isPlayer && this.transientPose !== null && a.time <= this.transientPoseUntil) {
      const rolling = this.transientPose === 'roll';
      if (rolling ? a.motion === 'slide' : a.motion === 'jump') return this.transientPose;
    }
    // O rig resolve a locomoção permanente. A cena só fornece a manobra transitória.
    return undefined;
  }

  private frameCamera(race: AraraRace, dt: number, transitionQteActive = false) {
    const a = race.player,
      s = a.local;
    const motion = this.reduced ? 0 : 1;
    const portrait = clamp((1 - this.cam.aspect) * 2, 0, 1);
    const ease = this.prevTime < 0 ? 1 : 1 - Math.exp(-dt * 10);
    this.onWall += ((a.motion === 'wall' ? 1 : 0) - this.onWall) * ease;
    this.onCable += ((a.motion === 'zip' ? 1 : 0) - this.onCable) * ease;
    this.duck += ((a.motion === 'slide' && !this.trial?.onBoard ? 1 : 0) - this.duck) * ease;
    const cable = this.onCable * motion;
    const duck = this.duck * motion;
    this.qteZoom += ((a.qte.active || transitionQteActive ? 1 : 0) - this.qteZoom) * ease;
    const nearAbyss = clamp(Math.min(s - 48, 104 - s) / 6, 0, 1) *
      clamp(Math.min(a.x - ABYSS_LEFT + 2.3, ABYSS_RIGHT + 3.05 - a.x) / 1.25, 0, 1);
    this.abyssBlend += (nearAbyss - this.abyssBlend) * ease;

    const wall = this.onWall;
    const qte = this.qteZoom * motion;
    const abyss = this.abyssBlend * motion;
    const start = race.duel ? clamp(1 - a.distance / 40, 0, 1) : 0;
    // Acompanhar a curva pelo eixo do telhado. A separação na largada
    // enquadra os dois atletas, sem empurrar o jogador até a borda no mural.
    const road = center(s);
    const curve = clamp((center(s + 9) - road) / 9, -0.35, 0.35);
    const skating = this.trial ? clamp((s - DROP_S + 7) * 0.066, 0, 1) * motion : 0;
    const track = this.trial?.grindS ? clamp(Math.min(s - this.trial.grindS, 250 - s) / 6, 0, 1) : 0;
    const orbit = skating * (0.166 + 0.181 * track)
      + cable * clamp(a.x * 0.28, -0.42, 0.42) - duck * 0.19;
    const back = 4.72 + portrait * 0.54 + start * 0.42 + 0.16 * wall - qte * 0.18 +
      abyss * 0.18 - skating * 0.59;
    const lateral = a.x * 0.93 - start * 0.92 - wall * 1.18 - (curve * 0.69 + orbit) * back;
    const height = (a.y < 0 ? a.y : a.y * (0.68 + 0.32 * wall)) - cable * 0.62;
    this.camX += (lateral - this.camX) * ease;
    this.camY += (height - this.camY) * ease;

    const speedRatio = clamp((a.speed - 14) / 14, 0, 1);
    const boostAdd = (a.boost > 0 ? 2.4 : 0) + (a.overdriveLeft > 0 ? 4.5 : 0);
    const targetFov = clamp(
      60 + portrait + (speedRatio * 6.5 + boostAdd - qte) * motion,
      60,
      72,
    );
    this.cam.fov += (targetFov - this.cam.fov) * ease;

    // Limitar pelo ângulo projetado evita cortar o tênis na marquise ou
    // esconder a cabeça atrás do placar no ápice. Sem perseguição da passada.
    const pitch = 0.198 - duck * 0.105 - skating * 0.042 + wall * 0.187 + abyss * 0.047 + Math.max(0, this.camY) * 0.021;
    const yaw = orbit + curve * 0.64 + wall * 0.111 - start * 0.016 + clamp(a.vx * 0.006, -0.05, 0.05);
    const tanHalf = Math.tan(this.cam.fov * Math.PI / 360);
    const maxSide = back * this.cam.aspect * tanHalf * 0.62;
    const aim = a.x - back * Math.tan(yaw);
    const cx = clamp(this.camX, aim - maxSide, aim + maxSide);
    const forward = back * Math.cos(yaw) + (a.x - cx) * Math.sin(yaw);
    const cy = clamp(
      2.97 - 0.49 * skating - 0.97 * duck + this.camY + wall * 1.03 + abyss * 0.38 - 0.085 * a.impact * motion,
      a.y + 2.16 - 0.78 * cable - 0.85 * duck + forward * Math.tan(pitch - Math.atan(0.56 * tanHalf)),
      a.y + forward * Math.tan(pitch + Math.atan(0.64 * tanHalf)),
    );
    this.cam.position.set(road + cx, cy, back);
    const banking = this.trial?.onBoard ? clamp(a.vx * 0.0038, -0.042, 0.042) : 0;
    const roll = (wall * 0.072 - a.vx * 0.0036 - curve * 0.12 + qte * 0.017 - banking) * motion;
    this.cam.rotation.set(-pitch, -yaw, roll, 'YXZ');

    if (this.debugPose) {
      this.cam.position.fromArray(this.debugPose.position);
      this.cam.lookAt(...this.debugPose.lookAt);
      if (typeof this.debugPose.fovDeg === 'number') {
        this.cam.fov = this.debugPose.fovDeg;
      }
    }
    this.cam.position.y -= s * SLOPE;
    this.cam.position.z -= s;
    this.cam.updateProjectionMatrix();

    const bay = Math.sin((s * Math.PI) / LENGTH) ** 4 * motion;
    const v = Math.min(0.682 + 0.044 * bay, 1.54 / this.cam.aspect);
    const u = Math.min(1, this.cam.aspect * v * 0.87);
    this.sky.repeat.set(u, v);
    this.sky.offset.set(
      clamp(0.678 - u * 0.5 - 0.236 * bay + (cx * 0.002 + yaw * 0.15) * motion, 0, 1 - u),
      clamp(0.012 - bay * 0.012 - (pitch - 0.23) * 0.08, 0, 1 - v),
    );
  }

  private frameCameraSkate(skate: SkateAthlete, qteActive: boolean, dt: number): void {
    const s = skate.local;
    const motion = this.reduced ? 0 : 1;
    const portrait = clamp((1 - this.cam.aspect) * 2, 0, 1);
    const ease = this.prevTime < 0 ? 1 : 1 - Math.exp(-dt * 10);
    this.qteZoom += ((qteActive ? 1 : 0) - this.qteZoom) * ease;
    const qte = this.qteZoom * motion;

    this.camX += (skate.x * (0.82 + portrait * 0.12) - this.camX) * ease;
    this.camY += (clamp(skate.y, -2.5, 4.2) * 0.65 - this.camY) * ease;

    const speedRatio = clamp((skate.speed - 17) / 12, 0, 1);
    const boostAdd = skate.boost > 0 ? 3.5 : 0;
    const targetFov = clamp(
      60 + portrait * 2 + (speedRatio * 6.5 + boostAdd - qte * 2.5) * motion,
      60,
      72,
    );
    this.cam.fov += (targetFov - this.cam.fov) * ease;

    const back = 5.45 + portrait * 1.05 - qte * 0.65;
    this.cam.position.set(
      this.camX,
      3.15 + portrait * 0.45 + this.camY - 0.11 * skate.impact * motion,
      back,
    );
    this.cam.lookAt(
      skate.x * 0.72 + clamp(skate.vx * 0.045, -0.45, 0.45),
      0.85 + 0.48 * this.camY,
      -9.8,
    );
    const dutchRad = (skate.dutchAngleDeg * Math.PI) / 180;
    this.cam.rotateZ((dutchRad + qte * 0.025) * motion);

    if (this.debugPose) {
      this.cam.position.fromArray(this.debugPose.position);
      this.cam.lookAt(...this.debugPose.lookAt);
      if (typeof this.debugPose.fovDeg === 'number') {
        this.cam.fov = this.debugPose.fovDeg;
      }
    }
    this.cam.position.y -= s * SKATE_SLOPE;
    this.cam.position.z -= s;
    this.cam.updateProjectionMatrix();
  }

  private frameCameraSurf(
    surf: SurfAthlete,
    qteActive: boolean,
    dt: number,
    overdrivePulse = false,
  ): void {
    const s = surf.local;
    const motion = this.reduced ? 0 : 1;
    const portrait = clamp((1 - this.cam.aspect) * 2, 0, 1);
    const ease = this.prevTime < 0 ? 1 : 1 - Math.exp(-dt * 10);
    this.qteZoom += ((qteActive ? 1 : 0) - this.qteZoom) * ease;
    const qte = this.qteZoom * motion;

    const inTube = surf.motion === 'tube';
    this.camX += (surf.x * (0.82 + portrait * 0.1) - this.camX) * ease;
    this.camY += (clamp(surf.y, -2.0, 4.4) * 0.65 - this.camY) * ease;

    const speedRatio = clamp((surf.speed - 16) / 11, 0, 1);
    const boostAdd =
      (surf.boost > 0 ? 3.5 : 0) + (surf.overdriveLeft > 0 || overdrivePulse ? 4.5 : 0);
    const targetFov = clamp(
      60 + portrait * 2 + (speedRatio * 6.5 + boostAdd - qte * 2.5) * motion,
      60,
      72,
    );
    this.cam.fov += (targetFov - this.cam.fov) * ease;

    const back = (inTube ? 4.65 : 5.55) + portrait * 1.0 - qte * 0.65;
    this.cam.position.set(
      this.camX,
      (inTube ? 2.45 : 3.22) + portrait * 0.42 + this.camY - 0.1 * surf.impact * motion,
      back,
    );
    this.cam.lookAt(
      surf.x * 0.72 + clamp(surf.vx * 0.05, -0.5, 0.5),
      (inTube ? 0.95 : 0.85) + 0.48 * this.camY,
      -9.8,
    );
    const dutchRad = (surf.dutchAngleDeg * Math.PI) / 180;
    this.cam.rotateZ((dutchRad + qte * 0.025) * motion);

    if (this.debugPose) {
      this.cam.position.fromArray(this.debugPose.position);
      this.cam.lookAt(...this.debugPose.lookAt);
      if (typeof this.debugPose.fovDeg === 'number') {
        this.cam.fov = this.debugPose.fovDeg;
      }
    }
    this.cam.position.y -= s * SURF_SLOPE;
    this.cam.position.z -= s;
    this.cam.updateProjectionMatrix();
  }

  private frameCameraSnowboard(
    snow: SnowboardAthlete,
    qteActive: boolean,
    dt: number,
    overdrivePulse = false,
  ): void {
    const s = snow.local;
    const motion = this.reduced ? 0 : 1;
    const portrait = clamp((1 - this.cam.aspect) * 2, 0, 1);
    const ease = this.prevTime < 0 ? 1 : 1 - Math.exp(-dt * 10);
    this.qteZoom += ((qteActive ? 1 : 0) - this.qteZoom) * ease;
    const qte = this.qteZoom * motion;

    this.camX += (snow.x * (0.82 + portrait * 0.1) - this.camX) * ease;
    this.camY += (clamp(snow.y, -2.2, 4.6) * 0.65 - this.camY) * ease;

    const speedRatio = clamp((snow.speed - 19) / 12, 0, 1);
    const boostAdd =
      (snow.boost > 0 ? 3.5 : 0) + (snow.overdriveLeft > 0 || overdrivePulse ? 4.5 : 0);
    const targetFov = clamp(
      60 + portrait * 2 + (speedRatio * 6.5 + boostAdd - qte * 2.5) * motion,
      60,
      72,
    );
    this.cam.fov += (targetFov - this.cam.fov) * ease;

    const back = 5.45 + portrait * 1.0 - qte * 0.65;
    this.cam.position.set(
      this.camX,
      3.18 + portrait * 0.44 + this.camY - 0.11 * snow.impact * motion,
      back,
    );
    this.cam.lookAt(
      snow.x * 0.72 + clamp(snow.vx * 0.045, -0.45, 0.45),
      0.86 + 0.48 * this.camY,
      -9.8,
    );
    const dutchRad = (snow.dutchAngleDeg * Math.PI) / 180;
    this.cam.rotateZ((dutchRad + qte * 0.025) * motion);

    if (this.debugPose) {
      this.cam.position.fromArray(this.debugPose.position);
      this.cam.lookAt(...this.debugPose.lookAt);
      if (typeof this.debugPose.fovDeg === 'number') {
        this.cam.fov = this.debugPose.fovDeg;
      }
    }
    this.cam.position.y -= s * SNOWBOARD_SLOPE;
    this.cam.position.z -= s;
    this.cam.updateProjectionMatrix();
  }

  private updateCollectiblesAndProps(race: AraraRace, far: number) {
    const a = race.player;
    const s = a.local;
    const lap = a.lap;
    let coinIdx = 0;
    let orbIdx = 0;
    let bounceIdx = 0;

    for (let i = 0; i < PROC_KINDS.length; i++) {
      this.procHazardCounts.set(PROC_KINDS[i]!, 0);
    }

    for (let offset = 0; offset <= (this.trial ? 0 : 1); offset++) {
      const targetLap = lap + offset;
      const course = this.trial?.course ?? courseAt(race.seed, targetLap);
      const lapStartS = offset * LENGTH;

      // Coletáveis instanciados (<= 2 DC)
      for (let i = 0; i < course.collectibles.length; i++) {
        if (offset === 0 && a.isCollectibleCollected(i)) continue;
        const c = course.collectibles[i]!;
        const worldS = c.s + lapStartS;
        const z = worldS - s;
        if (z < -2 || z > far) continue;

        const wx = center(c.s) + c.x;
        const bob = Math.sin(a.time * 4.5 + c.s * 0.4) * 0.09;
        const wy = c.y - worldS * SLOPE + bob;
        this.scratch.position.set(wx, wy, -worldS);
        this.scratch.rotation.set(0, Math.sin(a.time * 3.8 + c.s * 0.47) * 0.98, 0);
        this.scratch.scale.setScalar(1);
        this.scratch.updateMatrix();

        if (c.kind === 'coin' && coinIdx < COIN_CAPACITY) {
          this.coinMesh.setMatrixAt(coinIdx++, this.scratch.matrix);
        } else if (c.kind === 'flow_orb' && orbIdx < ORB_CAPACITY) {
          this.orbMesh.setMatrixAt(orbIdx++, this.scratch.matrix);
        }
      }

      // Toldos elásticos animados (1 DC) + obstáculos procedurais em volta >= 1
      for (let i = 0; i < course.hazards.length; i++) {
        const h = course.hazards[i]!;
        const worldS = h.s + lapStartS;
        const z = worldS - s;
        if (behindCamera(h, z) || z > far) continue;

        if ((h.kind === 'bounce_awning' || h.kind === 'awning') && bounceIdx < BOUNCE_CAPACITY) {
          const w = h.right - h.left;
          const drop = this.reduced ? 0 : canopyDrop(h.s + targetLap * LENGTH, this.bounceS, a.time - this.bounceAt);
          const top = h.kind === 'awning' ? 2.09 : 1.69;
          placeRoofInstance(
            this.scratch.matrix, h, worldS, top - drop, w / 2.2, 1 - drop, h.depth / 2.4,
          );
          this.bounceMesh.setMatrixAt(bounceIdx++, this.scratch.matrix);
        }

        if (targetLap >= 1) {
          const im = this.procHazardMeshes.get(h.kind);
          const count = this.procHazardCounts.get(h.kind) ?? 0;
          if (im && count < PROC_HAZARD_CAPACITY) {
            const w = h.right - h.left;
            let sx = 1;
            let sz = h.depth / 9;
            switch (h.kind) {
              case 'vault': sx = w / 2.8; sz = h.depth / 1.6; break;
              case 'tank': sx = sz = w / 5; break;
              case 'hurdle': sx = w / 4.8; sz = h.depth / 0.7; break;
              case 'pipe': sx = w / 4.8; sz = h.depth / 1.35; break;
              case 'awning': sx = w / 4.4; sz = h.depth / 1.7; break;
              case 'bounce_awning': sx = w / 2.2; sz = h.depth / 2.4; break;
            }
            placeRoofInstance(this.scratch.matrix, h, worldS, 0, sx, 1, sz);
            im.setMatrixAt(count, this.scratch.matrix);
            this.procHazardCounts.set(h.kind, count + 1);
            if (z < 35) this.groundProp(h, worldS);
          }
        }
      }
    }

    this.coinMesh.count = coinIdx;
    this.coinMesh.visible = coinIdx > 0;
    if (this.coinMesh.visible) this.coinMesh.instanceMatrix.needsUpdate = true;

    this.orbMesh.count = orbIdx;
    this.orbMesh.visible = orbIdx > 0;
    if (this.orbMesh.visible) this.orbMesh.instanceMatrix.needsUpdate = true;

    this.bounceMesh.count = bounceIdx;
    this.bounceMesh.visible = bounceIdx > 0;
    if (this.bounceMesh.visible) this.bounceMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < PROC_KINDS.length; i++) {
      const kind = PROC_KINDS[i]!;
      const im = this.procHazardMeshes.get(kind)!;
      const count = this.procHazardCounts.get(kind) ?? 0;
      im.count = count;
      im.visible = count > 0;
      if (im.visible) im.instanceMatrix.needsUpdate = true;
    }
  }

  private updateRibbonAndSpeedLines(
    time: number,
    s: number,
    px: number,
    py: number,
    pz: number,
    lap: number,
    speed: number,
    boost: number,
    overdrive: number,
    multiplier: number,
  ): void {
    // 1. Speed lines (1 DC)
    const speedFactor = clamp((speed - 15) / 11, 0, 1);
    const activeIntensity = clamp(
      speedFactor * 0.55 +
        (boost > 0 ? 0.35 : 0) +
        (overdrive > 0 ? 0.45 : 0) +
        (multiplier - 1) * 0.08,
      0,
      1,
    );
    const showLines = !this.reduced && activeIntensity > 0.14;
    this.speedLines.visible = showLines;
    if (showLines) {
      const lineCount = Math.max(6, Math.round(SPEED_LINE_COUNT * activeIntensity));
      this.speedLines.count = lineCount;
      this.speedLineMat.opacity = 0.18 + activeIntensity * 0.38;
      this.cam.getWorldDirection(this.scratchCamForward);
      this.scratchCamRight.crossVectors(this.scratchCamForward, this.cam.up).normalize();
      this.scratchCamUp.crossVectors(this.scratchCamRight, this.scratchCamForward).normalize();

      for (let i = 0; i < lineCount; i++) {
        const ang = (i / lineCount) * Math.PI * 2 + Math.floor(time * 18) * 0.13;
        const radius = 1.65 + ((i * 37) % 10) * 0.12;
        const depth = 3.2 + ((time * 14 + i * 0.41) % 3.5);
        this.scratch.position
          .copy(this.cam.position)
          .addScaledVector(this.scratchCamForward, depth)
          .addScaledVector(this.scratchCamRight, Math.cos(ang) * radius)
          .addScaledVector(this.scratchCamUp, Math.sin(ang) * radius * 1.45);
        this.scratch.quaternion.copy(this.cam.quaternion);
        this.scratch.rotateZ(ang + Math.PI * 0.5);
        this.scratch.scale.set(1, 0.7 + activeIntensity * 1.3, 1);
        this.scratch.updateMatrix();
        this.speedLines.setMatrixAt(i, this.scratch.matrix);
      }
      this.speedLines.instanceMatrix.needsUpdate = true;
    }

    // Duas pinceladas saem dos tênis só enquanto há impulso. Um salto
    // de relógio ou a troca de origem nunca liga pontos de voltas distintas.
    if (this.reduced || (boost <= 0 && overdrive <= 0 && multiplier < 2)) {
      this.ribbonCount = 0;
      this.ribbonMesh.visible = false;
      return;
    }
    if ((lap > 0 && s < this.ribbonLastS) || Math.abs(s - this.ribbonLastS) > 1.9) {
      this.ribbonCount = 0;
    }
    if (!this.ribbonCount || s - this.ribbonLastS >= 0.26) {
      this.ribbonLastS = s;
      for (let i = RIBBON_POINTS - 1; i > 0; i--) {
        this.ribbonRingX[i] = this.ribbonRingX[i - 1]!;
        this.ribbonRingY[i] = this.ribbonRingY[i - 1]!;
        this.ribbonRingZ[i] = this.ribbonRingZ[i - 1]!;
      }
      this.ribbonRingX[0] = px;
      this.ribbonRingY[0] = py;
      this.ribbonRingZ[0] = pz;
      if (this.ribbonCount < RIBBON_POINTS) this.ribbonCount++;
    } else if (this.ribbonCount > 0) {
      this.ribbonRingX[0] = px;
      this.ribbonRingY[0] = py;
      this.ribbonRingZ[0] = pz;
    }

    const showRibbon = !this.reduced && this.ribbonCount >= 2;
    this.ribbonMesh.visible = showRibbon;
    if (showRibbon) {
      const tint =
        overdrive > 0
          ? this.scratchColorB
          : boost > 0 || multiplier >= 3
            ? this.scratchColorC
            : this.scratchColorA;
      const width = overdrive > 0 ? 0.098 : boost > 0 ? 0.064 : 0.043;
      for (let i = 0; i < this.ribbonCount; i++) {
        const t = 1 - i / (this.ribbonCount - 1);
        const rx = this.ribbonRingX[i]!;
        const ry = this.ribbonRingY[i]!;
        const rz = this.ribbonRingZ[i]!;
        for (let j = 0; j < 4; j++) {
          const side = j < 2 ? -1 : 1;
          const edge = (j & 1) === 0 ? -1 : 1;
          const index = i * 4 + j;
          const spread = 0.23 + (1 - t) * (side > 0 ? 0.39 : 0.24);
          const pos = index * 3;
          this.ribbonPos[pos] = rx + side * spread + edge * width * t;
          this.ribbonPos[pos + 1] = ry - 0.18 * t + edge * side * width * t * 0.68;
          this.ribbonPos[pos + 2] = rz + 0.31;
          const color = index * 4;
          const glow = edge === side ? 0.44 : 0;
          this.ribbonCol[color] = tint.r + glow;
          this.ribbonCol[color + 1] = tint.g + glow;
          this.ribbonCol[color + 2] = tint.b + glow;
          this.ribbonCol[color + 3] = t * (side === 1 ? 1 : 0.79);
        }
      }
      this.ribbonGeo.setDrawRange(0, (this.ribbonCount - 1) * 12);
      (this.ribbonGeo.getAttribute('position') as T.BufferAttribute).needsUpdate = true;
      (this.ribbonGeo.getAttribute('color') as T.BufferAttribute).needsUpdate = true;
    }
  }

  private updateVfx(race: AraraRace) {
    const a = race.player;
    const s = a.local;
    const road = center(s);
    this.updateRibbonAndSpeedLines(
      a.time,
      s,
      road + a.x,
      a.y - s * SLOPE + 0.32,
      -s + 0.12,
      a.lap,
      a.speed,
      a.boost,
      a.overdriveLeft,
      a.combo.multiplier,
    );
  }

  render(
    race: AraraRace,
    skateRace?: SkateRace,
    modality: ModalityId = 'parkour',
    transitionQteActive = false,
    surfRace?: SurfRace,
    snowboardRace?: SnowboardRace,
    overdrivePulse = false,
  ) {
    const quality = this.quality.currentPreset;

    if (modality !== this.activeRenderModality) {
      this.activeRenderModality = modality;
      this.ribbonCount = 0;
      this.ribbonLastS = -999;
      this.ribbonMesh.visible = false;
      this.prevTime = -1;
    }

    if (modality === 'skate' && skateRace) {
      const sk = skateRace.player;
      const s = sk.local;
      const lap = sk.lap;
      sk.reducedMotion = this.reduced;
      const dt = this.prevTime < 0 ? 1 / 60 : clamp(sk.time - this.prevTime, 0, 0.1);

      this.setParkourVisible(false);
      this.skateScenery.setVisible(true);
      this.surfScenery.setVisible(false);
      this.snowboardScenery.setVisible(false);
      this.player.setModality('skate');
      this.rival.setModality('parkour');
      this.syncSkateCourse(skateRace.seed, lap, sk);
      this.applyEnvironmentPalette('skate', dt);
      this.frameCameraSkate(sk, transitionQteActive || sk.qte.active, dt);
      this.prevTime = sk.time;

      const beatIntensity = Math.max(0, 1 - sk.beatPhase * 2.4);
      this.player.setBeatPulse(beatIntensity);
      this.player.setSteppedAnimation(sk.steppedAnimEnabled);
      this.player.poseSkate(sk, s, 1, SKATE_SLOPE, quality.outlineEnabled, dt);
      this.skateScenery.update(s, dt);

      const burst = sk.boost > 0 || overdrivePulse || sk.combo.multiplier >= 4;
      this.confetti.visible = burst && !this.reduced;
      if (this.confetti.visible) {
        this.confetti.count = Math.min(56, quality.particleBudget);
        for (let i = 0; i < this.confetti.count; i++) {
          const t = (sk.time * 1.8 + i * 0.618) % 1;
          this.scratch.position.set(
            sk.x + (i % 2 ? 1 : -1) * (0.38 + t * ((i % 4) + 1)),
            sk.y - s * SKATE_SLOPE + 0.1 + Math.sin(t * Math.PI) * ((i % 5) + 1) * 0.58,
            -s + t * 3.2 - 0.7,
          );
          this.scratch.rotation.set(t * 12, i, t * 8);
          this.scratch.scale.setScalar(1);
          this.scratch.updateMatrix();
          this.confetti.setMatrixAt(i, this.scratch.matrix);
        }
        this.confetti.instanceMatrix.needsUpdate = true;
      }

      this.updateRibbonAndSpeedLines(
        sk.time,
        s,
        sk.x,
        sk.y - s * SKATE_SLOPE + 0.25,
        -s + 0.12,
        lap,
        sk.speed,
        sk.boost,
        overdrivePulse ? 1 : 0,
        sk.combo.multiplier,
      );

      this.pipeline.render(0, -s * SKATE_SLOPE, -s);
      const info = this.renderer.info.render;
      this.monitor.setRenderStats(info.calls, info.triangles);
      this.monitor.setCurrentTier(quality.tier);
      return;
    }

    if (modality === 'surf' && surfRace) {
      const sf = surfRace.player;
      const s = sf.local;
      const lap = sf.lap;
      sf.reducedMotion = this.reduced;
      const dt = this.prevTime < 0 ? 1 / 60 : clamp(sf.time - this.prevTime, 0, 0.1);

      this.setParkourVisible(false);
      this.skateScenery.setVisible(false);
      this.surfScenery.setVisible(true);
      this.snowboardScenery.setVisible(false);
      this.player.setModality('surf');
      this.rival.setModality('parkour');
      this.syncSurfCourse(surfRace.seed, lap, sf);
      this.applyEnvironmentPalette('surf', dt);
      this.frameCameraSurf(sf, transitionQteActive || sf.qte.active, dt, overdrivePulse);
      this.prevTime = sf.time;

      const beatIntensity = Math.max(0, 1 - sf.beatPhase * 2.4);
      this.player.setBeatPulse(beatIntensity);
      this.player.setSteppedAnimation(sf.steppedAnimEnabled);
      this.player.poseSurf(sf, s, 1, SURF_SLOPE, quality.outlineEnabled, dt);
      this.surfScenery.update(s, dt);

      const burst =
        sf.boost > 0 ||
        sf.overdriveLeft > 0 ||
        overdrivePulse ||
        sf.sprayBurstLeft > 0 ||
        sf.combo.multiplier >= 4;
      this.confetti.visible = burst && !this.reduced;
      if (this.confetti.visible) {
        this.confetti.count = Math.min(56, quality.particleBudget);
        for (let i = 0; i < this.confetti.count; i++) {
          const t = (sf.time * 1.8 + i * 0.618) % 1;
          this.scratch.position.set(
            sf.x + (i % 2 ? 1 : -1) * (0.38 + t * ((i % 4) + 1)),
            sf.y - s * SURF_SLOPE + 0.1 + Math.sin(t * Math.PI) * ((i % 5) + 1) * 0.58,
            -s + t * 3.2 - 0.7,
          );
          this.scratch.rotation.set(t * 12, i, t * 8);
          this.scratch.scale.setScalar(1);
          this.scratch.updateMatrix();
          this.confetti.setMatrixAt(i, this.scratch.matrix);
        }
        this.confetti.instanceMatrix.needsUpdate = true;
      }

      this.updateRibbonAndSpeedLines(
        sf.time,
        s,
        sf.x,
        sf.y - s * SURF_SLOPE + 0.25,
        -s + 0.12,
        lap,
        sf.speed,
        sf.boost,
        Math.max(sf.overdriveLeft, overdrivePulse ? 1 : 0),
        sf.combo.multiplier,
      );

      this.pipeline.render(0, -s * SURF_SLOPE, -s);
      const info = this.renderer.info.render;
      this.monitor.setRenderStats(info.calls, info.triangles);
      this.monitor.setCurrentTier(quality.tier);
      return;
    }

    if (modality === 'snowboard' && snowboardRace) {
      const sb = snowboardRace.player;
      const s = sb.local;
      const lap = sb.lap;
      sb.reducedMotion = this.reduced;
      const dt = this.prevTime < 0 ? 1 / 60 : clamp(sb.time - this.prevTime, 0, 0.1);

      this.setParkourVisible(false);
      this.skateScenery.setVisible(false);
      this.surfScenery.setVisible(false);
      this.snowboardScenery.setVisible(true);
      this.player.setModality('snowboard');
      this.rival.setModality('parkour');
      this.syncSnowboardCourse(snowboardRace.seed, lap, sb);
      this.applyEnvironmentPalette('snowboard', dt);
      this.frameCameraSnowboard(sb, transitionQteActive || sb.qte.active, dt, overdrivePulse);
      this.prevTime = sb.time;

      const beatIntensity = Math.max(0, 1 - sb.beatPhase * 2.4);
      this.player.setBeatPulse(beatIntensity);
      this.player.setSteppedAnimation(sb.steppedAnimEnabled);
      this.player.poseSnowboard(sb, s, 1, SNOWBOARD_SLOPE, quality.outlineEnabled, dt);
      this.snowboardScenery.update(s, dt);

      const burst =
        sb.boost > 0 ||
        sb.overdriveLeft > 0 ||
        overdrivePulse ||
        sb.powderSprayActive ||
        sb.combo.multiplier >= 4;
      this.confetti.visible = burst && !this.reduced;
      if (this.confetti.visible) {
        this.confetti.count = Math.min(56, quality.particleBudget);
        for (let i = 0; i < this.confetti.count; i++) {
          const t = (sb.time * 1.8 + i * 0.618) % 1;
          this.scratch.position.set(
            sb.x + (i % 2 ? 1 : -1) * (0.38 + t * ((i % 4) + 1)),
            sb.y - s * SNOWBOARD_SLOPE + 0.1 + Math.sin(t * Math.PI) * ((i % 5) + 1) * 0.58,
            -s + t * 3.2 - 0.7,
          );
          this.scratch.rotation.set(t * 12, i, t * 8);
          this.scratch.scale.setScalar(1);
          this.scratch.updateMatrix();
          this.confetti.setMatrixAt(i, this.scratch.matrix);
        }
        this.confetti.instanceMatrix.needsUpdate = true;
      }

      this.updateRibbonAndSpeedLines(
        sb.time,
        s,
        sb.x,
        sb.y - s * SNOWBOARD_SLOPE + 0.25,
        -s + 0.12,
        lap,
        sb.speed,
        sb.boost,
        Math.max(sb.overdriveLeft, overdrivePulse ? 1 : 0),
        sb.combo.multiplier,
      );

      this.pipeline.render(0, -s * SNOWBOARD_SLOPE, -s);
      const info = this.renderer.info.render;
      this.monitor.setRenderStats(info.calls, info.triangles);
      this.monitor.setCurrentTier(quality.tier);
      return;
    }

    const a = race.player,
      s = a.local,
      b = race.rival,
      lap = a.lap;
    a.reducedMotion = this.reduced;
    this.bindAthleteBus(a);
    this.skateScenery.setVisible(false);
    this.surfScenery.setVisible(false);
    this.snowboardScenery.setVisible(false);
    const board = this.trial !== undefined && s >= DROP_S - 10;
    this.player.setModality(board ? 'skate' : 'parkour');
    this.rival.setModality('parkour');

    const dt = Math.max(0, a.time - this.prevTime);
    this.applyEnvironmentPalette('parkour', dt);
    this.frameCamera(race, dt, transitionQteActive);
    this.prevTime = a.time;

    const compact = quality.tier === 'low' || quality.tier === 'minimal';
    const far = compact ? 74 : quality.tier === 'ultra' ? 112 : 90;
    this.contacts.count = 0;

    for (let i = 0; i < this.sectors.length; i++) {
      const part = this.sectors[i]!;
      const offset = part.end < s - 9 ? 1 : part.start > s + far ? -1 : 0;
      const z = part.start + offset * LENGTH - s;
      const index = Math.max(0, lap + offset);
      const activeCourse = this.trial?.course ?? courseAt(race.seed, index);

      let matchesVariant = true;
      if (part.isBridgeSplit) {
        matchesVariant = part.bridgeLeftNegative === activeCourse.isBridgeLeft;
      } else if (part.obstacle && index >= 1) {
        // Em voltas >= 1 os obstáculos são renderizados via protótipos instanciados.
        matchesVariant = false;
      } else if (part.mask !== 0) {
        matchesVariant = (activeCourse.variant & part.mask) === part.value;
      }

      part.mesh.visible = z < far && part.end + offset * LENGTH > s - 9 && matchesVariant;
      if (part.obstacle && behindCamera(part.obstacle, part.obstacle.s + offset * LENGTH - s)) {
        part.mesh.visible = false;
      }
      if (part.mesh.visible) {
        placeLap(part.mesh, offset);
        if (part.obstacle && z < 35) {
          this.groundProp(part.obstacle, part.obstacle.s + offset * LENGTH);
        }
        if (part.street && part.mesh instanceof SceneryMesh) {
          part.mesh.setDetail(z, compact);
          part.mesh.castShadow = z < 26 && (quality.tier === 'ultra' || quality.tier === 'high');
        }
      }
    }

    if (this.railPaint) {
      this.railPaint.visible = !!this.trial?.charged || a.motion === 'grind';
    }
    this.updateCollectiblesAndProps(race, far);

    this.contacts.visible = this.contacts.count > 0;
    if (this.contacts.visible) this.contacts.instanceMatrix.needsUpdate = true;

    if (this.bridge) {
      const underneath =
        s > 87 &&
        s < 113 &&
        a.x > 1.38 &&
        (a.y < 0 || (s >= 106 && this.bridge.material === this.cutaway));
      this.bridge.material = underneath ? this.cutaway : this.material;
    }

    // Batida 126 BPM: pulso emissivo nos acessórios do atleta.
    const beatIntensity = Math.max(0, 1 - a.beatPhase * 2.4);
    this.player.setBeatPulse(beatIntensity);
    this.player.setSteppedAnimation(a.steppedAnimEnabled);
    this.rival.setSteppedAnimation(a.steppedAnimEnabled);

    const gap = b.distance - a.distance;
    // Rival persistente além de 378 m!
    const rivalVisible = race.duel && gap > -6 && gap < 75;
    this.rival.root.visible = this.rival.shadow.visible = rivalVisible;

    this.player.pose(
      a,
      s,
      1,
      quality.outlineEnabled,
      this.resolveAthletePose(a, true),
      this.transientPoseStart,
      this.spinDirection,
    );
    if (board) {
      this.player.poseTransfer(a, quality.outlineEnabled,
        this.transientPose === 'flip' && a.time < this.transientPoseUntil
          ? this.spinDirection * Math.min(1, (a.time - this.transientPoseStart) / 0.38) : 0);
    }
    if (rivalVisible) {
      const overlap = clamp(Math.abs(a.x - b.x) * 0.75 + Math.max(0, gap) * 0.36, 0.2, 1);
      const rivalOutline = quality.outlineEnabled && !compact && Math.abs(gap) <= 18;
      this.rival.setOutlineEnabled(rivalOutline);
      this.rival.pose(b, s + gap, overlap, rivalOutline, this.resolveAthletePose(b, false));
    }

    // Mundo vivo: trem sob o abismo, araras, bondinho e varais.
    this.train.visible = s >= 28 && s < 96;
    if (this.train.visible) {
      const elapsed = lap ? (s - 48) / a.speed : race.trainAt < 0 ? -1 : a.time - race.trainAt;
      this.train.position.set((elapsed - 1.85) * 15, -6.23 - VIADUCT_S * SLOPE, -VIADUCT_S);
    }

    this.macaws.mesh.visible = !compact || quality.tier === 'low';
    if (this.macaws.mesh.visible) {
      this.macaws.update(a.time, s);
    }
    this.cableCar.mesh.visible = s > 20 && s < 260;
    if (this.cableCar.mesh.visible) {
      this.cableCar.update(a.time, s);
    }
    this.clotheslines.mesh.visible = !compact;
    if (this.clotheslines.mesh.visible) {
      this.clotheslines.update(a.time, s);
    }

    this.people.visible = s > 25 && s < 93 && !compact;
    if (this.people.visible) {
      for (let i = 0; i < this.people.children.length; i++) {
        const z = 80 + i * 1.32,
          person = this.people.children[i]!;
        person.position.set(
          center(z) - 6.18,
          0.38 + Math.sin(a.time * 7 + i) * 0.13 - z * SLOPE,
          -z,
        );
        person.rotation.y = Math.atan2(s - z, 7);
      }
    }

    const sparks = !!this.trial && a.motion === 'grind';
    const burst = sparks || a.boost > 0 || a.overdriveLeft > 0 || (race.result !== '' && a.distance < 385);
    this.confetti.visible = burst && !this.reduced;
    if (this.confetti.visible) {
      this.confetti.count = Math.min(56, quality.particleBudget);
      for (let i = 0; i < this.confetti.count; i++) {
        const t = (a.time * 1.8 + i * 0.618) % 1;
        if (sparks) {
          this.scratch.position.set(
            center(s) + a.x + (i % 2 ? 1 : -1) * (0.06 + t * (0.12 + (i % 5) * 0.21)),
            a.y - s * SLOPE + t * (0.25 * (i % 5) - t * 1.46),
            -s + 0.16 + t * 2.33,
          );
        } else this.scratch.position.set(
          center(s) + a.x + (i % 2 ? 1 : -1) * (0.38 + t * ((i % 4) + 1)),
          a.y - s * SLOPE + 0.1 + Math.sin(t * Math.PI) * ((i % 5) + 1) * 0.58,
          -s + t * 3.2 - 0.7,
        );
        this.scratch.rotation.set(t * 12, i, t * 8);
        this.scratch.scale.setScalar(sparks ? 0.92 * (1 - t) : 1);
        this.scratch.updateMatrix();
        this.confetti.setMatrixAt(i, this.scratch.matrix);
      }
      this.confetti.instanceMatrix.needsUpdate = true;
    }

    this.updateVfx(race);

    this.pipeline.render(center(s), -s * SLOPE, -s);
    const info = this.renderer.info.render;
    this.monitor.setRenderStats(info.calls, info.triangles);
    this.monitor.setCurrentTier(quality.tier);
  }

  dispose() {
    for (let i = 0; i < this.unsubBus.length; i++) {
      this.unsubBus[i]!();
    }
    this.unsubBus.length = 0;
    this.pipeline.dispose();
    this.sky.dispose();
    this.paint.dispose();
    this.macaws.dispose();
    this.cableCar.dispose();
    this.clotheslines.dispose();
    this.skateScenery.dispose();
    this.surfScenery.dispose();
    this.snowboardScenery.dispose();
    this.player.dispose();
    this.rival.dispose();
    const materials = new Set<T.Material>([
      this.material,
      this.cutaway,
      this.speedLineMat,
      this.ribbonMat,
    ]);
    const geometries = new Set<T.BufferGeometry>([this.ribbonGeo]);
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        geometries.add(o.geometry);
        materials.add(o.material);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const mat of materials) {
      if (mat instanceof T.MeshBasicMaterial) mat.alphaMap?.dispose();
      mat.dispose();
    }
    this.maps.dispose();
    this.confetti.dispose();
    this.contacts.dispose();
    this.coinMesh.dispose();
    this.orbMesh.dispose();
    this.bounceMesh.dispose();
    this.speedLines.dispose();
    for (const im of this.procHazardMeshes.values()) im.dispose();
    this.renderer.dispose();
  }
}
