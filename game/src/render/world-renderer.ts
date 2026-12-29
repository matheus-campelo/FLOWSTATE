import { RacePipeline } from './race-pipeline';
import { SurfaceMaps, finishGeometry, Finish } from './surface-maps';
import * as THREE from 'three';

import {
  createInitialRunnerSnapshot,
  hasLane,
  LANE_MASK,
  type ChunkDescriptor,
  type LaneIndex,
  type MutablePerfMetricsSnapshot,
  type ObstacleDescriptor,
  type PerfMetricsSnapshot,
  type PerformanceTier,
  type RunnerSnapshot,
  type TransitionOnomatopoeia,
} from '../core/contracts';
import { RunnerAvatar } from '../character/runner-avatar';
import { CameraRig } from './camera-rig';
import {
  computeSmoothedNormals,
  createOutlineMaterial,
  updateOutlineMaterials,
  type OutlineShaderMaterial,
} from './outline-pass';
import { PerfMonitor } from './perf-monitor';
import {
  AdaptiveQualityController,
  getQualityPreset,
  type QualityChangeReason,
} from './quality-presets';
import {
  attachInlineHalftone,
  createCueTexture,
  createSharedHalftoneUniforms,
  ORLA_SKATE_PALETTE,
  type SharedHalftoneUniforms,
  URBAN_PALETTE,
} from './toon-material';
import { VfxPool } from './vfx-pool';

/**
 * Visão de chunk ativo enviada por `main.ts` para o renderizador.
 * `startZ` está no mesmo espaço longitudinal de `snapshot.distanceMeters - snapshot.originOffsetMeters`
 * (crescente para frente).
 */
export interface ActiveChunkView {
  readonly descriptor: ChunkDescriptor;
  readonly startZ: number;
  /** Conjunto opcional de IDs de coletáveis já recolhidos neste chunk. */
  readonly collectedIds?: ReadonlySet<string>;
  /** Bitmask opcional (bit i = collectible[i] coletado) para leitura zero-GC. */
  readonly collectedMask?: number;
}

export interface WorldRendererOptions {
  /** Largura de cada faixa em metros (padrão `2.6` m; alinhar com `PARKOUR_PROFILE.laneWidthMeters`). */
  readonly laneWidthMeters?: number;
  /** Tier inicial de qualidade adaptativa (padrão `'high'`). */
  readonly initialTier?: PerformanceTier;
  /** Ativa animação stepped ~15 fps no avatar (padrão `true`). */
  readonly steppedAnimation?: boolean;
  /** Ativa ajuste adaptativo automático de qualidade (padrão `true`). */
  readonly autoQuality?: boolean;
  /** Callback opcional ao trocar de tier de qualidade. */
  readonly onQualityChange?: (
    previousTier: PerformanceTier,
    newTier: PerformanceTier,
    reason: QualityChangeReason,
  ) => void;
}

export interface DebugSceneInfo {
  readonly graphics: ReturnType<RacePipeline['inspect']>;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly avatarTriangles: number;
  readonly avatarDrawCalls: number;
  readonly activeInstances: {
    readonly rooftops: number;
    readonly lowBarriers: number;
    readonly vaultBoxes: number;
    readonly highBeams: number;
    readonly fullWalls: number;
    readonly wallRunPanels: number;
    readonly ramps: number;
    readonly grindRails: number;
    readonly breakableBillboards: number;
    readonly coins: number;
    readonly flowOrbs: number;
    readonly portals: number;
    readonly skyline: number;
    readonly particles: number;
  };
  readonly currentTier: PerformanceTier;
  readonly steppedAnimEnabled: boolean;
  readonly cameraFovDeg: number;
}

interface InstancedPair {
  readonly mesh: THREE.InstancedMesh;
  readonly outline: THREE.InstancedMesh | null;
  readonly capacity: number;
  count: number;
}

interface ParticleState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
  rotZ: number;
  spin: number;
}

const MAX_ROOFTOPS = 72;
const MAX_LOW_BARRIERS = 48;
const MAX_VAULT_BOXES = 48;
const MAX_HIGH_BEAMS = 36;
const MAX_FULL_WALLS = 48;
const MAX_WALL_RUN_PANELS = 24;
const MAX_RAMPS = 24;
const MAX_GRIND_RAILS = 24;
const MAX_BREAKABLE_BILLBOARDS = 8;
const MAX_COINS = 160;
const MAX_FLOW_ORBS = 32;
const MAX_PORTALS = 8;
const MAX_SKYLINE = 36;
const MAX_PARTICLES = 64;
const SKYLINE_WRAP_METERS = 220;

const SKY_BAND_VERTEX_SHADER = /* glsl */ `
varying vec3 vLocalDir;
void main() {
  vLocalDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_BAND_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uBand0;
uniform vec3 uBand1;
uniform vec3 uBand2;
uniform vec3 uBand3;
uniform vec3 uBand4;
varying vec3 vLocalDir;
void main() {
  float h = clamp(vLocalDir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = uBand4;
  if (h > 0.78) {
    col = uBand0;
  } else if (h > 0.64) {
    col = uBand1;
  } else if (h > 0.54) {
    col = uBand2;
  } else if (h > 0.46) {
    col = uBand3;
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

interface SkyBandUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uBand0: THREE.IUniform<THREE.Color>;
  uBand1: THREE.IUniform<THREE.Color>;
  uBand2: THREE.IUniform<THREE.Color>;
  uBand3: THREE.IUniform<THREE.Color>;
  uBand4: THREE.IUniform<THREE.Color>;
}

/**
 * Orquestrador Three.js WebGL2 para o FLOWSTATE (M0/M1 estilizado Hi-Fi Rush).
 * - ZERO criação/destruição de `Mesh`/`Geometry`/`Material` durante a corrida.
 * - Pools `InstancedMesh` reutilizáveis mantendo draw calls bem abaixo de 150.
 * - Interpolação contínua de bioma (Parkour Urbano ↔ Orla Skate pôr do sol) zero-GC.
 * - Halftone/hatching procedural inline (zero pós-processamento fullscreen).
 */
export class WorldRenderer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly avatar: RunnerAvatar;
  readonly cameraRig: CameraRig;
  readonly qualityController: AdaptiveQualityController;
  readonly perfMonitor: PerfMonitor;
  readonly vfxPool: VfxPool;

  private readonly laneWidthMeters: number;
  private readonly trackWidthMeters: number;

  // Pools pré-alocados.
  private readonly rooftopPool: InstancedPair;
  private readonly buildingBodyPool: InstancedPair;
  private readonly lowBarrierPool: InstancedPair;
  private readonly vaultBoxPool: InstancedPair;
  private readonly highBeamPool: InstancedPair;
  private readonly highBeamLegPool: InstancedPair;
  private readonly fullWallPool: InstancedPair;
  private readonly wallRunPool: InstancedPair;
  private readonly rampPool: InstancedPair;
  private readonly grindRailPool: InstancedPair;
  private readonly grindRailGlowPool: InstancedPair;
  private readonly breakableBillboardPool: InstancedPair;
  private readonly coinPool: InstancedPair;
  private readonly flowOrbPool: InstancedPair;
  private readonly portalPillarPool: InstancedPair;
  private readonly portalArchPool: InstancedPair;
  private readonly skylinePool: InstancedPair;
  private readonly particleMesh: THREE.InstancedMesh;

  private readonly particles: ParticleState[] = [];
  private particleWriteCursor = 0;

  // Referências para cleanup e updates de preset/bioma sem alocação.
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly surfaces: THREE.MeshStandardMaterial[] = [];
  private readonly outlineMaterials: OutlineShaderMaterial[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly halftoneUniforms: SharedHalftoneUniforms;
  private readonly skyUniforms: SkyBandUniforms;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly rooftopMat: THREE.MeshStandardMaterial;
  private readonly buildingBodyMat: THREE.MeshStandardMaterial;
  private readonly highBeamLegMat: THREE.MeshStandardMaterial;
  private readonly skylineMat: THREE.MeshStandardMaterial;
  private readonly rooftopTex: THREE.CanvasTexture | null;
  private readonly skateLanesTex: THREE.CanvasTexture | null;
  private readonly coinMat: THREE.MeshStandardMaterial;
  private readonly wallRunMat: THREE.MeshStandardMaterial;
  private readonly grindRailGlowMat: THREE.MeshStandardMaterial;
  private readonly billboardMat: THREE.MeshStandardMaterial;
  private readonly portalMat: THREE.MeshStandardMaterial;
  private readonly flowOrbMat: THREE.MeshStandardMaterial;
  private readonly particleMat: THREE.MeshStandardMaterial;
  private readonly skyDome: THREE.Mesh;
  private sunLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;

  // Estado sincronizado (zero-GC).
  private snapshot: RunnerSnapshot = createInitialRunnerSnapshot();
  private activeChunks: readonly ActiveChunkView[] = [];
  private readonly brokenBillboardIds = new Set<string>();
  private elapsedSec = 0;
  private scrollDistanceAccum = 0;
  private lastTrackZ = 0;
  private lastDrawCalls = 0;
  private lastTriangles = 0;
  private perfSamplingEnabled = true;
  private biomeBlend01 = 0;
  private grindSparkAccumSec = 0;
  private disposed = false;

  // Dados fixos da skyline urbana (sem alocação em update).
  private readonly skylineX: Float32Array;
  private readonly skylineZ: Float32Array;
  private readonly skylineW: Float32Array;
  private readonly skylineH: Float32Array;
  private readonly skylineD: Float32Array;

  // Scratch math pré-alocados (ZERO alocação por frame!).
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpColor = new THREE.Color();

  // Paletas pré-alocadas para interpolação in-place Urbano (0) ↔ Orla Skate (1).
  private readonly colUrbanSkyTop = new THREE.Color(URBAN_PALETTE.skyTop);
  private readonly colOrlaSkyTop = new THREE.Color(ORLA_SKATE_PALETTE.skyTop);
  private readonly colUrbanSkyMid = new THREE.Color(URBAN_PALETTE.skyMid);
  private readonly colOrlaSkyMid = new THREE.Color(ORLA_SKATE_PALETTE.skyMid);
  private readonly colUrbanSkyLow = new THREE.Color(URBAN_PALETTE.skyLow);
  private readonly colOrlaSkyLow = new THREE.Color(ORLA_SKATE_PALETTE.skyLow);
  private readonly colUrbanFog = new THREE.Color(URBAN_PALETTE.fogColor);
  private readonly colOrlaFog = new THREE.Color(ORLA_SKATE_PALETTE.fogColor);
  private readonly colUrbanUpper = new THREE.Color(0x21b8ff);
  private readonly colOrlaUpper = new THREE.Color(0xc43496);
  private readonly colUrbanSun = new THREE.Color(0xffe6c5);
  private readonly colOrlaSun = new THREE.Color(0xffb885);
  private readonly colUrbanHemiSky = new THREE.Color(0xcce6ff);
  private readonly colOrlaHemiSky = new THREE.Color(0xff99cc);
  private readonly colUrbanHemiGround = new THREE.Color(0xffcab0);
  private readonly colOrlaHemiGround = new THREE.Color(0x6e3a82);
  private readonly colUrbanShadow = new THREE.Color(URBAN_PALETTE.shadowIndigo);
  private readonly colOrlaShadow = new THREE.Color(ORLA_SKATE_PALETTE.shadowIndigo);
  private readonly colUrbanOutline = new THREE.Color(URBAN_PALETTE.outlineInk);
  private readonly colOrlaOutline = new THREE.Color(ORLA_SKATE_PALETTE.outlineInk);
  private readonly colUrbanBody = new THREE.Color(URBAN_PALETTE.concreteMid);
  private readonly colOrlaBody = new THREE.Color(ORLA_SKATE_PALETTE.concreteMid);
  private readonly colUrbanDeck = new THREE.Color(URBAN_PALETTE.rooftopDeck);
  private readonly colOrlaDeck = new THREE.Color(ORLA_SKATE_PALETTE.rooftopDeck);
  private readonly colUrbanSkyline = new THREE.Color(URBAN_PALETTE.skylineMid);
  private readonly colOrlaSkyline = new THREE.Color(ORLA_SKATE_PALETTE.skylineMid);
  private readonly colWhiteTint = new THREE.Color(0xf5f4f2);
  private readonly colWarmRoadTint = new THREE.Color(0xffe7d4);

  // Scratch arrays para corte de fendas (gaps) nos telhados.
  private readonly gapStartBuf = new Float64Array(16);
  private readonly gapEndBuf = new Float64Array(16);
  private readonly gapOrderBuf = new Int32Array(16);

  // Último viewport conhecido para aplicar renderScale.
  private viewportWidth = 390;
  private viewportHeight = 844;
  private readonly pipeline: RacePipeline;
  private readonly maps = new SurfaceMaps();

  constructor(canvas: HTMLCanvasElement, options: WorldRendererOptions = {}) {
    this.laneWidthMeters = options.laneWidthMeters ?? 2.6;
    this.trackWidthMeters = this.laneWidthMeters * 3;
    const initialTier = options.initialTier ?? 'high';
    const initialPreset = getQualityPreset(initialTier);

    this.renderer = this.createWebGLRenderer(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(URBAN_PALETTE.skyMid);

    this.camera = new THREE.PerspectiveCamera(60, 9 / 16, 0.3, 240);
    this.cameraRig = new CameraRig(this.camera);
    this.pipeline = new RacePipeline(this.renderer, this.scene, this.camera, undefined, {
      loadDefaultEnvironment: false,
    });

    this.perfMonitor = new PerfMonitor(120, initialTier);
    this.qualityController = new AdaptiveQualityController({
      initialTier,
      manualLocked: options.autoQuality === false,
      warmupSec: 2.0,
      ...(options.onQualityChange ? { onTierChange: options.onQualityChange } : {}),
    });

    // Captura referências das luzes criadas pelo RacePipeline para interpolação de bioma zero-GC.
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.DirectionalLight && !this.sunLight) {
        this.sunLight = obj;
      } else if (obj instanceof THREE.HemisphereLight && !this.hemiLight) {
        this.hemiLight = obj;
      }
    });

    // Halftone/hatching procedural inline compartilhado (troca sem recompilar shader).
    this.halftoneUniforms = createSharedHalftoneUniforms(initialPreset.halftoneEnabled);

    // Céu em bandas chapadas procedurais (interpola Urbano ciano ↔ Orla pôr do sol zero-GC).
    this.skyUniforms = {
      uBand0: { value: this.colUrbanSkyTop.clone() },
      uBand1: { value: this.colUrbanUpper.clone() },
      uBand2: { value: this.colUrbanSkyMid.clone() },
      uBand3: { value: this.colUrbanSkyLow.clone() },
      uBand4: { value: this.colUrbanFog.clone() },
    };
    const skyGeo = new THREE.SphereGeometry(190, 14, 8);
    this.geometries.push(skyGeo);
    this.skyMaterial = new THREE.ShaderMaterial({
      name: 'env_sky_bands_shader',
      uniforms: this.skyUniforms,
      vertexShader: SKY_BAND_VERTEX_SHADER,
      fragmentShader: SKY_BAND_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyDome.name = 'env_sky_dome';
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Texturas pequenas ≤256px (geometria + padrão + cor, opacas em sRGB para zero canal zerado).
    this.rooftopTex = this.trackTex(createCueTexture('rooftop_lanes', 256));
    this.skateLanesTex = this.trackTex(createCueTexture('skate_lanes', 256));
    const stripesTex = this.trackTex(createCueTexture('stripes', 128, '#FF2E4D'));
    const arrowsUpRedTex = this.trackTex(createCueTexture('arrows_up', 128, '#FF2E4D'));
    const arrowsUpOrangeTex = this.trackTex(createCueTexture('arrows_up', 128, '#FF6B2B'));
    const arrowsDownTex = this.trackTex(createCueTexture('arrows_down', 128, '#FF2E4D'));
    const wallRunTex = this.trackTex(createCueTexture('chevron_side', 128, '#00E5B0'));
    const rampBoostTex = this.trackTex(createCueTexture('ramp_boost', 128));
    const billboardHqTex = this.trackTex(createCueTexture('billboard_hq', 256));
    const portalTex = this.trackTex(createCueTexture('portal_stripe', 128));
    const coinTex = this.trackTex(createCueTexture('coin_face', 128));

    // Materiais de contorno compartilhados.
    const obstacleOutlineMat = this.trackOutline(
      createOutlineMaterial({
        thickness: 0.036,
        color: URBAN_PALETTE.outlineInk,
        maxDistanceMeters: initialPreset.outlineMaxDistanceMeters,
        enabled: initialPreset.outlineEnabled,
      }),
    );
    const coinOutlineMat = this.trackOutline(
      createOutlineMaterial({
        thickness: 0.025,
        color: URBAN_PALETTE.outlineInk,
        maxDistanceMeters: Math.min(48, initialPreset.outlineMaxDistanceMeters),
        enabled: initialPreset.outlineEnabled,
      }),
    );

    // Materiais PBR + halftone inline compartilhados por tipo de obstáculo/superfície.
    this.rooftopMat = this.surface({
      color: URBAN_PALETTE.concreteLight,
      map: this.rooftopTex,
    });
    this.buildingBodyMat = this.surface({
      color: URBAN_PALETTE.concreteMid,
    });
    const lowBarrierMat = this.surface({
      color: URBAN_PALETTE.dangerRed,
      map: arrowsUpRedTex,
    });
    const vaultBoxMat = this.surface({
      color: URBAN_PALETTE.accentOrange,
      map: arrowsUpOrangeTex,
    });
    const highBeamMat = this.surface({
      color: URBAN_PALETTE.dangerRed,
      map: arrowsDownTex,
    });
    this.highBeamLegMat = this.surface({
      color: URBAN_PALETTE.rooftopDeck,
    });
    const fullWallMat = this.surface({
      color: URBAN_PALETTE.dangerRed,
      map: stripesTex,
    });
    wallRunTex?.repeat.set(4, 1);
    this.wallRunMat = this.surface({
      color: URBAN_PALETTE.wallRunTurquoise,
      map: wallRunTex,
      emissive: URBAN_PALETTE.wallRunTurquoise,
      emissiveIntensity: 0.06,
    });
    const rampMat = this.surface({
      color: ORLA_SKATE_PALETTE.wallRunTurquoise,
      map: rampBoostTex ?? arrowsUpOrangeTex,
      emissive: ORLA_SKATE_PALETTE.coinYellow,
      emissiveIntensity: 0.08,
    });
    const grindRailSteelMat = this.surface({
      color: 0xd9e6f2,
    });
    this.grindRailGlowMat = this.surface({
      color: ORLA_SKATE_PALETTE.electricCyan,
      emissive: ORLA_SKATE_PALETTE.electricCyan,
      emissiveIntensity: 0.85,
    });
    this.billboardMat = this.surface({
      color: 0xf5f4f2,
      map: billboardHqTex ?? portalTex,
      emissive: ORLA_SKATE_PALETTE.accentMagenta,
      emissiveIntensity: 0.08,
    });
    this.coinMat = this.surface({
      color: URBAN_PALETTE.coinYellow,
      map: coinTex,
      emissive: 0xffa600,
      emissiveIntensity: 0.22,
    });
    this.flowOrbMat = this.surface({
      color: URBAN_PALETTE.electricCyan,
      emissive: URBAN_PALETTE.electricCyan,
      emissiveIntensity: 0.45,
    });
    this.portalMat = this.surface({
      color: URBAN_PALETTE.accentMagenta,
      map: portalTex,
      emissive: URBAN_PALETTE.electricCyan,
      emissiveIntensity: 0.22,
    });
    this.skylineMat = this.surface({
      color: URBAN_PALETTE.skylineMid,
    });

    // Geometrias unitárias pré-alocadas com normais suavizadas para inverted hull limpo.
    const unitBox = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), true);
    const rooftopGeo = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), false);
    const buildingBodyGeo = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), false);
    const skylineGeo = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), false);
    const rampGeo = this.prepGeo(createRampGeometry(), true);
    const grindRailGeo = this.prepGeo(createGrindRailGeometry(), true);
    const grindRailGlowGeo = this.prepGeo(createGrindRailGlowGeometry(), false);
    const billboardGeo = this.prepGeo(createBreakableBillboardGeometry(), true);
    const coinGeo = this.prepGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 10), true);
    coinGeo.rotateX(Math.PI / 2);
    const flowOrbGeo = this.prepGeo(new THREE.OctahedronGeometry(0.46, 0), true);
    const pillarGeo = this.prepGeo(new THREE.BoxGeometry(0.65, 6.2, 0.65), true);
    const archGeo = this.prepGeo(
      new THREE.BoxGeometry(this.trackWidthMeters + 2.4, 0.95, 0.9),
      true,
    );

    // Instanced pools (zero alocação em corrida).
    this.rooftopPool = this.createPool(
      rooftopGeo,
      this.rooftopMat,
      null,
      MAX_ROOFTOPS,
      'env_rooftops',
    );
    this.buildingBodyPool = this.createPool(
      buildingBodyGeo,
      this.buildingBodyMat,
      null,
      MAX_ROOFTOPS,
      'env_rooftop_bodies',
    );
    this.lowBarrierPool = this.createPool(
      unitBox,
      lowBarrierMat,
      obstacleOutlineMat,
      MAX_LOW_BARRIERS,
      'prop_low_barriers',
    );
    this.vaultBoxPool = this.createPool(
      unitBox,
      vaultBoxMat,
      obstacleOutlineMat,
      MAX_VAULT_BOXES,
      'prop_vault_boxes',
    );
    this.highBeamPool = this.createPool(
      unitBox,
      highBeamMat,
      obstacleOutlineMat,
      MAX_HIGH_BEAMS,
      'prop_high_beams',
    );
    this.highBeamLegPool = this.createPool(
      unitBox,
      this.highBeamLegMat,
      null,
      MAX_HIGH_BEAMS * 2,
      'prop_high_beam_legs',
    );
    this.fullWallPool = this.createPool(
      unitBox,
      fullWallMat,
      obstacleOutlineMat,
      MAX_FULL_WALLS,
      'prop_full_walls',
    );
    this.wallRunPool = this.createPool(
      unitBox,
      this.wallRunMat,
      obstacleOutlineMat,
      MAX_WALL_RUN_PANELS,
      'prop_wall_run_panels',
    );
    this.rampPool = this.createPool(rampGeo, rampMat, obstacleOutlineMat, MAX_RAMPS, 'prop_ramps');
    this.grindRailPool = this.createPool(
      grindRailGeo,
      grindRailSteelMat,
      obstacleOutlineMat,
      MAX_GRIND_RAILS,
      'prop_grind_rails',
    );
    this.grindRailGlowPool = this.createPool(
      grindRailGlowGeo,
      this.grindRailGlowMat,
      null,
      MAX_GRIND_RAILS,
      'prop_grind_rail_glows',
    );
    this.breakableBillboardPool = this.createPool(
      billboardGeo,
      this.billboardMat,
      obstacleOutlineMat,
      MAX_BREAKABLE_BILLBOARDS,
      'prop_breakable_billboards',
    );
    this.coinPool = this.createPool(coinGeo, this.coinMat, coinOutlineMat, MAX_COINS, 'prop_coins');
    this.flowOrbPool = this.createPool(
      flowOrbGeo,
      this.flowOrbMat,
      coinOutlineMat,
      MAX_FLOW_ORBS,
      'prop_flow_orbs',
    );
    this.portalPillarPool = this.createPool(
      pillarGeo,
      this.portalMat,
      obstacleOutlineMat,
      MAX_PORTALS * 2,
      'env_portal_pillars',
    );
    this.portalArchPool = this.createPool(
      archGeo,
      this.portalMat,
      obstacleOutlineMat,
      MAX_PORTALS,
      'env_portal_arches',
    );
    this.skylinePool = this.createPool(
      skylineGeo,
      this.skylineMat,
      null,
      MAX_SKYLINE,
      'env_skyline_towers',
    );

    // Partículas cartoon planas (estrelas/faíscas em InstancedMesh único).
    const particleGeo = this.prepGeo(new THREE.OctahedronGeometry(0.16, 0), false);
    finishGeometry(particleGeo, Finish.Enamel);
    this.particleMat = this.maps.apply(
      new THREE.MeshStandardMaterial({
        color: 0xffd35a,
        emissive: 0xff9d20,
        emissiveIntensity: 1.3,
      }),
    );
    this.particleMesh = new THREE.InstancedMesh(particleGeo, this.particleMat, MAX_PARTICLES);
    this.particleMesh.name = 'fx_comic_particles';
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.4,
        scale: 1,
        rotZ: 0,
        spin: 0,
      });
    }

    // Pool VFX M1 (faíscas de grind, linhas de ação, estrelas, outdoor burst e onomatopeias HQ).
    this.vfxPool = new VfxPool(this.scene, initialPreset.particleBudget);
    this.vfxPool.attachActionLinesTo(this.camera);
    this.scene.add(this.camera);

    // Distribuição determinística dos blocos chunky da skyline urbana (sem outline!).
    this.skylineX = new Float32Array(MAX_SKYLINE);
    this.skylineZ = new Float32Array(MAX_SKYLINE);
    this.skylineW = new Float32Array(MAX_SKYLINE);
    this.skylineH = new Float32Array(MAX_SKYLINE);
    this.skylineD = new Float32Array(MAX_SKYLINE);
    this.initSkylineLayout();

    // Protagonista urbano estilizado.
    this.avatar = new RunnerAvatar(
      {
        steppedAnimation: options.steppedAnimation ?? true,
      },
      this.maps,
    );
    this.avatar.applyQualitySettings(
      initialPreset.outlineEnabled,
      initialPreset.outlineMaxDistanceMeters,
      initialPreset.blobShadowEnabled,
    );
    this.scene.add(this.avatar.root);

    // Garante chão visível mesmo antes do primeiro syncActiveChunks.
    this.populateDefaultRooftopPreview();

    const width = canvas.clientWidth || canvas.width || 390;
    const height = canvas.clientHeight || canvas.height || 844;
    this.resize(width, height);
  }

  /** Sincroniza estado do jogador sem alocar. */
  syncSnapshot(snapshot: RunnerSnapshot): void {
    this.snapshot = snapshot;
    const trackZ = snapshot.distanceMeters - snapshot.originOffsetMeters;
    const dz = trackZ - this.lastTrackZ;
    if (dz >= 0 && dz < 100) {
      this.scrollDistanceAccum += dz;
    }
    this.lastTrackZ = trackZ;
  }

  /** Atualiza lista de chunks ativos visíveis (referência somente-leitura). */
  syncActiveChunks(chunks: readonly ActiveChunkView[]): void {
    this.activeChunks = chunks;
  }

  /** Consome rebasing de Floating Origin sem pop visual na skyline/partículas. */
  shiftOrigin(deltaMeters: number): void {
    if (!Number.isFinite(deltaMeters) || deltaMeters === 0) {
      return;
    }
    this.lastTrackZ -= deltaMeters;
    // Partículas estão no espaço relativo ao jogador (z=0), então já acompanham suavemente.
  }

  /** Dispara explosão rápida de partículas gráficas em pool (moeda/pouso/stumble/portal). */
  spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number = URBAN_PALETTE.coinYellow,
    count = 6,
  ): void {
    const budget = this.qualityController.currentPreset.particleBudget;
    const toSpawn = Math.min(count, budget);
    this.tmpColor.setHex(colorHex);

    for (let i = 0; i < toSpawn; i += 1) {
      const idx = this.particleWriteCursor;
      this.particleWriteCursor = (this.particleWriteCursor + 1) % MAX_PARTICLES;
      const p = this.particles[idx];
      if (!p) {
        continue;
      }
      const angle = (i / Math.max(1, toSpawn)) * Math.PI * 2 + (this.elapsedSec % 1);
      const speed = 2.6 + (i % 3) * 1.1;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.4 + (i % 2) * 1.9;
      p.vz = Math.sin(angle) * speed * 0.6;
      p.age = 0;
      p.life = 0.34 + (i % 3) * 0.08;
      p.scale = 0.8 + (i % 2) * 0.45;
      p.rotZ = angle;
      p.spin = (i % 2 === 0 ? 1 : -1) * 9.5;
      this.particleMesh.setColorAt(idx, this.tmpColor);
    }

    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Dispara punch sutil de câmera (stumble/impacto/portal). */
  triggerCameraPunch(intensity = 0.55, fovKickDeg = 2.5): void {
    this.cameraRig.triggerPunch(intensity, fovKickDeg);
  }

  /**
   * Interpola continuamente a paleta do mundo in-place (ZERO alocação de `THREE.Color`):
   * `0` = Urbano (Parkour), `1` = Orla Pôr do Sol (Skate).
   */
  setBiomeBlend(factor01: number): void {
    const t = factor01 < 0 ? 0 : factor01 > 1 ? 1 : factor01;
    this.biomeBlend01 = t;

    // 1. Céu em bandas chapadas procedurais.
    this.skyUniforms.uBand0.value.copy(this.colUrbanSkyTop).lerp(this.colOrlaSkyTop, t);
    this.skyUniforms.uBand1.value.copy(this.colUrbanUpper).lerp(this.colOrlaUpper, t);
    this.skyUniforms.uBand2.value.copy(this.colUrbanSkyMid).lerp(this.colOrlaSkyMid, t);
    this.skyUniforms.uBand3.value.copy(this.colUrbanSkyLow).lerp(this.colOrlaSkyLow, t);
    this.skyUniforms.uBand4.value.copy(this.colUrbanFog).lerp(this.colOrlaFog, t);

    // 2. Background & névoa exponencial colorida.
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.colUrbanSkyMid).lerp(this.colOrlaSkyMid, t);
    }
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.colUrbanFog).lerp(this.colOrlaFog, t);
    }

    // 3. Luz direcional e hemisférica (sem alocar, sem tocar em race-pipeline.ts).
    if (this.sunLight) {
      this.sunLight.color.copy(this.colUrbanSun).lerp(this.colOrlaSun, t);
    }
    if (this.hemiLight) {
      this.hemiLight.color.copy(this.colUrbanHemiSky).lerp(this.colOrlaHemiSky, t);
      this.hemiLight.groundColor.copy(this.colUrbanHemiGround).lerp(this.colOrlaHemiGround, t);
    }

    // 4. Sombra índigo/roxa do halftone inline e contorno inverted hull.
    this.halftoneUniforms.uHalftoneShadowColor.value
      .copy(this.colUrbanShadow)
      .lerp(this.colOrlaShadow, t);

    this.tmpColor.copy(this.colUrbanOutline).lerp(this.colOrlaOutline, t);
    for (let i = 0; i < this.outlineMaterials.length; i += 1) {
      const mat = this.outlineMaterials[i];
      if (mat) {
        mat.uniforms.uOutlineColor.value.copy(this.tmpColor);
        if (this.scene.fog) {
          mat.uniforms.uFogColor.value.copy(this.scene.fog.color);
        }
      }
    }

    // 5. Cores de cenário (edifícios, deck, skyline e textura de pista).
    this.buildingBodyMat.color.copy(this.colUrbanBody).lerp(this.colOrlaBody, t);
    this.highBeamLegMat.color.copy(this.colUrbanDeck).lerp(this.colOrlaDeck, t);
    this.skylineMat.color.copy(this.colUrbanSkyline).lerp(this.colOrlaSkyline, t);
    this.rooftopMat.color.copy(this.colWhiteTint).lerp(this.colWarmRoadTint, t);

    const targetMap = t >= 0.5 ? this.skateLanesTex : this.rooftopTex;
    if (targetMap && this.rooftopMat.map !== targetMap) {
      this.rooftopMat.map = targetMap;
      this.rooftopMat.needsUpdate = true;
    }
  }

  /** Define tema visual por modalidade, com fator opcional de transição suave `[0, 1]`. */
  setModalityTheme(modality: 'parkour' | 'skate', blend01?: number): void {
    const target = blend01 !== undefined ? blend01 : modality === 'skate' ? 1 : 0;
    this.setBiomeBlend(target);
  }

  /** Exposição dedicada para o progresso visual da transição Parkour → Skate (`[0, 1]`). */
  setTransitionBlend(blend01: number): void {
    this.setBiomeBlend(blend01);
  }

  /** Retorna o fator atual de mistura de bioma (`0` = Urbano, `1` = Orla Skate). */
  getBiomeBlend(): number {
    return this.biomeBlend01;
  }

  /** Marca um outdoor quebrável pelo ID para ocultá-lo no próximo frame. */
  markBillboardBroken(obstacleId: string): void {
    this.brokenBillboardIds.add(obstacleId);
  }

  /** Limpa o registro de outdoors rompidos (reinício de corrida). */
  resetBrokenBillboards(): void {
    this.brokenBillboardIds.clear();
  }

  /** Executa explosão HQ de outdoor rompido + onomatopeia + punch de câmera. */
  breakBillboard(
    x: number,
    y: number,
    z: number,
    text: TransitionOnomatopoeia = 'CRASH!',
    obstacleId?: string,
  ): void {
    if (obstacleId) {
      this.brokenBillboardIds.add(obstacleId);
    }
    this.vfxPool.emitBillboardBurst(x, y, z, 14);
    this.vfxPool.emitOnomatopoeia(text, x, y + 0.9, z + 0.4);
    this.triggerCameraPunch(0.75, 4.2);
  }

  /** Atualiza animação, pools instanciados, câmera e renderiza o frame atual. */
  update(dtSec: number, elapsedSec?: number): void {
    if (this.disposed) {
      return;
    }
    const frameStartMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const dt = dtSec > 0 && dtSec < 0.25 ? dtSec : 1 / 60;
    this.elapsedSec = elapsedSec ?? this.elapsedSec + dt;

    // 1. Atualiza controlador adaptativo de qualidade apenas durante amostragem ativa (gameplay).
    if (this.perfSamplingEnabled) {
      const prevTier = this.qualityController.currentTier;
      const nextTier = this.qualityController.update(
        this.perfMonitor.getFrameMsP95(),
        dt,
        this.perfMonitor.sampleCount,
      );
      if (nextTier !== prevTier) {
        this.applyQualityPreset(nextTier);
      }
    }

    // 2. Pulso sutil sincronizado com `beatPhase` nos elementos rítmicos da pista.
    const comboBoost = Math.max(0, Math.min(1, this.snapshot.comboIntensity));
    const beatPulse = Math.pow(Math.max(0, 1 - this.snapshot.beatPhase * 2.4), 2);
    this.wallRunMat.emissiveIntensity = 0.04 + beatPulse * (0.14 + comboBoost * 0.12);
    this.portalMat.emissiveIntensity = 0.18 + beatPulse * (0.36 + comboBoost * 0.2);
    this.flowOrbMat.emissiveIntensity = 0.83 + beatPulse * 0.85;
    this.grindRailGlowMat.emissiveIntensity = 0.65 + beatPulse * (0.95 + comboBoost * 0.45);
    this.billboardMat.emissiveIntensity = 0.05 + beatPulse * 0.16;

    // Faíscas contínuas enquanto em grind no skate (throttled ~25 Hz).
    if (this.snapshot.isGrinding) {
      this.grindSparkAccumSec += dt;
      if (this.grindSparkAccumSec >= 0.04) {
        this.grindSparkAccumSec %= 0.04;
        this.vfxPool.emitGrindSparks(this.snapshot.lateralX, this.snapshot.y + 0.06, 0.2, 3);
      }
    } else {
      this.grindSparkAccumSec = 0;
    }

    // 3. Reconstrói matrizes dos pools instanciados (ZERO alocação!).
    this.rebuildChunkInstances();
    this.updateSkylineInstances();
    this.updateParticles(dt);

    // Linhas de ação de velocidade e VFX pooled.
    const speedRatio = Math.max(0, Math.min(1.15, (this.snapshot.speedMps - 8) / 18));
    this.vfxPool.updateActionLines(speedRatio, dt);
    this.vfxPool.update(dt);

    // 4. Avatar + câmera 3/4 média-alta.
    this.avatar.update(this.snapshot, dt);
    this.cameraRig.update(this.snapshot, dt);

    // Sky dome segue X/Z da câmera para parecer infinito.
    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);

    // 5. Render final.
    this.pipeline.render(0, 0, 0);

    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
    this.perfMonitor.setRenderStats(this.lastDrawCalls, this.lastTriangles);
    this.perfMonitor.setCurrentTier(this.qualityController.currentTier);

    if (this.perfSamplingEnabled && typeof performance !== 'undefined') {
      const renderMs = performance.now() - frameStartMs;
      if (renderMs > 0) {
        this.perfMonitor.recordFrame(dt * 1000);
      }
    }
  }

  /**
   * Liga/desliga gravação de amostras de frame no `PerfMonitor` e auto-downgrade.
   * Desative em telas com cap térmico de 30 fps (título/pausa/game over) para não
   * envenenar o orçamento de 60 fps do gameplay.
   */
  setPerfSamplingEnabled(enabled: boolean): void {
    if (this.perfSamplingEnabled === enabled) {
      return;
    }
    this.perfSamplingEnabled = enabled;
    if (enabled) {
      this.perfMonitor.resetSamples();
    }
  }

  /** Redimensiona viewport aplicando `renderScale` do preset de qualidade ativo. */
  resize(width: number, height: number): void {
    if (this.disposed) {
      return;
    }
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    this.viewportWidth = safeW;
    this.viewportHeight = safeH;

    this.pipeline.resize(safeW, safeH, this.qualityController.currentTier);
    this.cameraRig.setAspect(safeW / safeH);
  }

  /** Força manualmente um tier de qualidade (`ultra` -> `minimal`). */
  setQualityTier(tier: PerformanceTier): void {
    const applied = this.qualityController.setManualTier(tier, true);
    this.applyQualityPreset(applied);
  }

  /** Ativa/desativa animação stepped ~15 fps no avatar mantendo física/câmera em 60 fps. */
  setSteppedAnimation(enabled: boolean): void {
    this.avatar.setSteppedAnimation(enabled);
  }

  /** Preenche snapshot de métricas de performance sem alocar. */
  getPerfMetrics(out: MutablePerfMetricsSnapshot): PerfMetricsSnapshot {
    return this.perfMonitor.fillSnapshot(out);
  }

  /** Retorna informações estruturais para QA visual e telemetria de cena-régua. */
  getDebugSceneInfo(): DebugSceneInfo {
    return {
      graphics: this.pipeline.inspect(),
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      avatarTriangles: this.avatar.getTriangleCount(),
      avatarDrawCalls: this.avatar.getDrawCallEstimate(),
      activeInstances: {
        rooftops: this.rooftopPool.count,
        lowBarriers: this.lowBarrierPool.count,
        vaultBoxes: this.vaultBoxPool.count,
        highBeams: this.highBeamPool.count,
        fullWalls: this.fullWallPool.count,
        wallRunPanels: this.wallRunPool.count,
        ramps: this.rampPool.count,
        grindRails: this.grindRailPool.count,
        breakableBillboards: this.breakableBillboardPool.count,
        coins: this.coinPool.count,
        flowOrbs: this.flowOrbPool.count,
        portals: this.portalArchPool.count,
        skyline: this.skylinePool.count,
        particles: this.particleMesh.count + this.vfxPool.getActiveCount(),
      },
      currentTier: this.qualityController.currentTier,
      steppedAnimEnabled: this.avatar.isSteppedAnimation,
      cameraFovDeg: this.camera.fov,
    };
  }

  /** Reseta estado transitório visual para reinício instantâneo de corrida. */
  reset(): void {
    this.scrollDistanceAccum = 0;
    this.lastTrackZ = this.snapshot.distanceMeters - this.snapshot.originOffsetMeters;
    this.grindSparkAccumSec = 0;
    this.brokenBillboardIds.clear();
    this.setBiomeBlend(0);
    this.avatar.reset();
    this.cameraRig.reset();
    this.vfxPool.reset();
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.particles[i];
      if (p) {
        p.active = false;
      }
    }
    this.particleMesh.count = 0;
  }

  /** Libera completamente GPU resources. */
  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.avatar.dispose();
    this.vfxPool.dispose();

    for (let i = 0; i < this.geometries.length; i += 1) {
      this.geometries[i]?.dispose();
    }
    for (let i = 0; i < this.surfaces.length; i += 1) {
      this.surfaces[i]?.dispose();
    }
    for (let i = 0; i < this.outlineMaterials.length; i += 1) {
      this.outlineMaterials[i]?.dispose();
    }
    for (let i = 0; i < this.textures.length; i += 1) {
      this.textures[i]?.dispose();
    }
    this.skyMaterial.dispose();
    this.particleMat.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.maps.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
  }

  private applyQualityPreset(tier: PerformanceTier): void {
    const preset = getQualityPreset(tier);
    this.resize(this.viewportWidth, this.viewportHeight);

    updateOutlineMaterials(
      this.outlineMaterials,
      preset.outlineEnabled,
      preset.outlineMaxDistanceMeters,
    );

    // Halftone/hatching procedural inline alternado via uniform (ZERO recompilação de shader!).
    this.halftoneUniforms.uHalftoneEnabled.value = preset.halftoneEnabled ? 1 : 0;
    this.vfxPool.setParticleBudget(preset.particleBudget);

    // Oculta meshes de outline dos pools quando outline está desabilitado (economiza draw calls!).
    this.setPoolOutlineVisible(this.lowBarrierPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.vaultBoxPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.highBeamPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.fullWallPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.wallRunPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.rampPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.grindRailPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.breakableBillboardPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.coinPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.flowOrbPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.portalPillarPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.portalArchPool, preset.outlineEnabled);

    this.avatar.applyQualitySettings(
      preset.outlineEnabled,
      preset.outlineMaxDistanceMeters,
      preset.blobShadowEnabled,
    );
    this.perfMonitor.resetSamples();
    this.perfMonitor.setCurrentTier(tier);
  }

  private setPoolOutlineVisible(pair: InstancedPair, visible: boolean): void {
    if (pair.outline) {
      pair.outline.visible = visible;
    }
  }

  private createWebGLRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
    const baseParams: THREE.WebGLRendererParameters = {
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      depth: true,
      stencil: false,
    };
    try {
      return new THREE.WebGLRenderer(baseParams);
    } catch {
      return new THREE.WebGLRenderer({
        ...baseParams,
        antialias: false,
        powerPreference: 'default',
      });
    }
  }

  private createPool(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    outlineMaterial: OutlineShaderMaterial | null,
    capacity: number,
    name: string,
  ): InstancedPair {
    const facade = name.includes('skyline') || name.includes('building');
    const ground = name === 'env_rooftops';
    finishGeometry(
      geometry,
      ground
        ? Finish.Stone
        : facade
          ? Finish.Plaster
          : material === this.coinMat
            ? Finish.Metal
            : Finish.Enamel,
    );
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    const noShadowCast =
      ground ||
      facade ||
      name === 'prop_grind_rail_glows' ||
      name === 'prop_coins' ||
      name === 'prop_flow_orbs' ||
      name === 'prop_high_beam_legs';
    mesh.castShadow = !noShadowCast;
    mesh.receiveShadow = !facade;
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.scene.add(mesh);

    let outline: THREE.InstancedMesh | null = null;
    if (outlineMaterial) {
      outline = new THREE.InstancedMesh(geometry, outlineMaterial, capacity);
      outline.name = `${name}_outline`;
      outline.frustumCulled = false;
      outline.renderOrder = -1;
      outline.count = 0;
      this.scene.add(outline);
    }

    return { mesh, outline, capacity, count: 0 };
  }

  private resetPoolCount(pair: InstancedPair): void {
    pair.count = 0;
  }

  private pushInstance(
    pair: InstancedPair,
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void {
    const idx = pair.count;
    if (idx >= pair.capacity) {
      return;
    }
    this.tmpPos.set(px, py, pz);
    this.tmpEuler.set(rx, ry, rz);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.set(sx, sy, sz);
    this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    pair.mesh.setMatrixAt(idx, this.tmpMatrix);
    if (pair.outline) {
      pair.outline.setMatrixAt(idx, this.tmpMatrix);
    }
    pair.count = idx + 1;
  }

  private commitPool(pair: InstancedPair): void {
    pair.mesh.count = pair.count;
    pair.mesh.instanceMatrix.needsUpdate = true;
    if (pair.outline) {
      pair.outline.count = pair.count;
      pair.outline.instanceMatrix.needsUpdate = true;
    }
  }

  private populateDefaultRooftopPreview(): void {
    this.resetPoolCount(this.rooftopPool);
    this.resetPoolCount(this.buildingBodyPool);
    this.pushRooftopSegment(-45, 55, 0);
    this.commitPool(this.rooftopPool);
    this.commitPool(this.buildingBodyPool);
  }

  private rebuildChunkInstances(): void {
    this.resetPoolCount(this.rooftopPool);
    this.resetPoolCount(this.buildingBodyPool);
    this.resetPoolCount(this.lowBarrierPool);
    this.resetPoolCount(this.vaultBoxPool);
    this.resetPoolCount(this.highBeamPool);
    this.resetPoolCount(this.highBeamLegPool);
    this.resetPoolCount(this.fullWallPool);
    this.resetPoolCount(this.wallRunPool);
    this.resetPoolCount(this.rampPool);
    this.resetPoolCount(this.grindRailPool);
    this.resetPoolCount(this.grindRailGlowPool);
    this.resetPoolCount(this.breakableBillboardPool);
    this.resetPoolCount(this.coinPool);
    this.resetPoolCount(this.flowOrbPool);
    this.resetPoolCount(this.portalPillarPool);
    this.resetPoolCount(this.portalArchPool);

    const chunks = this.activeChunks;
    if (chunks.length === 0) {
      // Fallback visual enquanto nenhum chunk foi sincronizado.
      this.pushRooftopSegment(-40, 60, 0);
      this.commitAllTrackPools();
      return;
    }

    const playerTrackZ = this.snapshot.distanceMeters - this.snapshot.originOffsetMeters;
    const coinSpin = this.elapsedSec * 3.1;
    const orbBob = Math.sin(this.elapsedSec * 4.5) * 0.14;

    for (let c = 0; c < chunks.length; c += 1) {
      const view = chunks[c];
      if (!view) {
        continue;
      }
      const desc = view.descriptor;
      const chunkStartThreeZ = -(view.startZ - playerTrackZ);
      const chunkEndThreeZ = chunkStartThreeZ - desc.lengthMeters;

      // Culling longitudinal rápido: ignora chunks muito atrás ou além da névoa.
      if (chunkStartThreeZ < -150 || chunkEndThreeZ > 22) {
        continue;
      }

      // 1. Lajes de telhado com corte automático para fendas (`gap`).
      this.emitChunkRooftopSlabs(desc, view.startZ, playerTrackZ);

      // 2. Obstáculos.
      const obstacles = desc.obstacles;
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        if (!obs || obs.kind === 'gap') {
          continue;
        }
        this.emitObstacle(obs, view.startZ, playerTrackZ);
      }

      // 3. Coletáveis (moedas-guia e orbs de Flow).
      const collectibles = desc.collectibles;
      const mask = view.collectedMask ?? 0;
      const collectedIds = view.collectedIds;
      for (let i = 0; i < collectibles.length; i += 1) {
        const col = collectibles[i];
        if (!col) {
          continue;
        }
        if (i < 31 && (mask & (1 << i)) !== 0) {
          continue;
        }
        if (collectedIds && collectedIds.has(col.id)) {
          continue;
        }
        const localZ = -(view.startZ + col.zOffsetMeters - playerTrackZ);
        if (localZ > 12 || localZ < -140) {
          continue;
        }
        const x = this.laneIndexToX(col.laneIndex) + (col.lateralOffsetMeters ?? 0);
        const y = col.yOffsetMeters;
        if (col.kind === 'flow_orb') {
          this.pushInstance(
            this.flowOrbPool,
            x,
            y + orbBob,
            localZ,
            1.0,
            1.0,
            1.0,
            0,
            coinSpin * 1.3,
            Math.PI * 0.15,
          );
        } else {
          this.pushInstance(
            this.coinPool,
            x,
            y + Math.sin(coinSpin + i * 0.55) * 0.08,
            localZ,
            1.0,
            1.0,
            1.0,
            0,
            coinSpin + i * 0.25,
            0,
          );
        }
      }

      // 4. Portal visual de "próximo distrito" (fim de ciclo sawtooth).
      if (desc.isDistrictPortal) {
        const portalZ = -(view.startZ + desc.lengthMeters * 0.5 - playerTrackZ);
        if (portalZ < 14 && portalZ > -145) {
          const halfSpan = this.trackWidthMeters * 0.5 + 0.72;
          const pulseScale = 1 + Math.pow(Math.max(0, 1 - this.snapshot.beatPhase * 2.5), 2) * 0.06;
          this.pushInstance(
            this.portalPillarPool,
            -halfSpan,
            3.1,
            portalZ,
            pulseScale,
            1,
            pulseScale,
          );
          this.pushInstance(
            this.portalPillarPool,
            halfSpan,
            3.1,
            portalZ,
            pulseScale,
            1,
            pulseScale,
          );
          this.pushInstance(this.portalArchPool, 0, 6.15, portalZ, 1, pulseScale, pulseScale);
        }
      }
    }

    this.commitAllTrackPools();
  }

  private emitChunkRooftopSlabs(
    desc: ChunkDescriptor,
    chunkStartTrackZ: number,
    playerTrackZ: number,
  ): void {
    const obstacles = desc.obstacles;
    let gapCount = 0;

    for (let i = 0; i < obstacles.length; i += 1) {
      const obs = obstacles[i];
      if (!obs || obs.kind !== 'gap' || gapCount >= 16) {
        continue;
      }
      // Gap cobre todas as faixas -> corta a laje em [zOffset, zOffset + length] alinhado à física.
      const start = Math.max(0, obs.zOffsetMeters);
      const end = Math.min(desc.lengthMeters, obs.zOffsetMeters + obs.lengthMeters);
      if (end > start + 0.1) {
        this.gapStartBuf[gapCount] = start;
        this.gapEndBuf[gapCount] = end;
        this.gapOrderBuf[gapCount] = gapCount;
        gapCount += 1;
      }
    }

    if (gapCount === 0) {
      const zStart = -(chunkStartTrackZ - playerTrackZ);
      const zEnd = -(chunkStartTrackZ + desc.lengthMeters - playerTrackZ);
      this.pushRooftopSegment(zEnd, zStart, 0);
      return;
    }

    // Ordenação simples insertion sort zero-GC dos gaps por zStart.
    for (let i = 1; i < gapCount; i += 1) {
      const curIdx = this.gapOrderBuf[i] ?? i;
      const curVal = this.gapStartBuf[curIdx] ?? 0;
      let j = i - 1;
      while (j >= 0) {
        const prevIdx = this.gapOrderBuf[j] ?? j;
        if ((this.gapStartBuf[prevIdx] ?? 0) > curVal) {
          this.gapOrderBuf[j + 1] = prevIdx;
          j -= 1;
        } else {
          break;
        }
      }
      this.gapOrderBuf[j + 1] = curIdx;
    }

    let cursor = 0;
    for (let i = 0; i < gapCount; i += 1) {
      const idx = this.gapOrderBuf[i] ?? i;
      const gStart = this.gapStartBuf[idx] ?? 0;
      const gEnd = this.gapEndBuf[idx] ?? 0;
      if (gStart > cursor + 0.2) {
        const zStart = -(chunkStartTrackZ + cursor - playerTrackZ);
        const zEnd = -(chunkStartTrackZ + gStart - playerTrackZ);
        this.pushRooftopSegment(zEnd, zStart, 0);
      }
      if (gEnd > cursor) {
        cursor = gEnd;
      }
    }
    if (cursor < desc.lengthMeters - 0.2) {
      const zStart = -(chunkStartTrackZ + cursor - playerTrackZ);
      const zEnd = -(chunkStartTrackZ + desc.lengthMeters - playerTrackZ);
      this.pushRooftopSegment(zEnd, zStart, 0);
    }
  }

  private pushRooftopSegment(nearFarMinZ: number, nearMaxZ: number, elevationY: number): void {
    const length = Math.max(0.2, nearMaxZ - nearFarMinZ);
    const centerZ = (nearFarMinZ + nearMaxZ) * 0.5;
    const deckThickness = 0.72;
    this.pushInstance(
      this.rooftopPool,
      0,
      elevationY - deckThickness * 0.5,
      centerZ,
      this.trackWidthMeters,
      deckThickness,
      length,
    );
    // Corpo do edifício jogável abaixo da laje para profundidade cartoon.
    const bodyHeight = 22;
    this.pushInstance(
      this.buildingBodyPool,
      0,
      elevationY - deckThickness - bodyHeight * 0.5,
      centerZ,
      this.trackWidthMeters - 0.28,
      bodyHeight,
      Math.max(0.2, length - 0.2),
    );
  }

  private emitObstacle(
    obs: ObstacleDescriptor,
    chunkStartTrackZ: number,
    playerTrackZ: number,
  ): void {
    const mask = obs.laneMask & LANE_MASK.ALL;
    const w = Math.max(0.35, obs.widthMeters);
    const h = Math.max(0.25, obs.heightMeters);
    const l = Math.max(0.25, obs.lengthMeters);

    // Física (hfsm.ts) define obs.zOffsetMeters como INÍCIO [zOffset, zOffset + length].
    const centerTrackZ = chunkStartTrackZ + obs.zOffsetMeters + l * 0.5;
    const z = -(centerTrackZ - playerTrackZ);
    const zFront = z + l * 0.5;
    const zBack = z - l * 0.5;
    if (zBack > 14 || zFront < -145) {
      return;
    }

    if (obs.kind === 'wall_run_panel') {
      const sideSign = obs.wallRunSide === 'left' ? -1 : 1;
      const wallX = sideSign * (this.trackWidthMeters * 0.5 + 0.35);
      const wallY = obs.yOffsetMeters + h * 0.5;
      // Rotaciona parede direita em PI para que a face +U (chevrons para frente) encare a pista.
      const rotY = sideSign > 0 ? Math.PI : 0;
      this.pushInstance(this.wallRunPool, wallX, wallY, z, 0.42, h, l, 0, rotY, 0);
      return;
    }

    // Calcula se as faixas ocupadas são contíguas para evitar caixas duplicadas.
    let minLane = 2;
    let maxLane = 0;
    let laneCount = 0;
    for (let lane = 0; lane < 3; lane += 1) {
      if (hasLane(mask, lane as LaneIndex)) {
        if (lane < minLane) minLane = lane;
        if (lane > maxLane) maxLane = lane;
        laneCount += 1;
      }
    }
    if (laneCount === 0) {
      return;
    }

    const isContiguous = maxLane - minLane + 1 === laneCount;
    if (isContiguous && laneCount > 1 && obs.kind === 'high_beam') {
      // Viga aérea única cruzando as faixas contíguas com 2 pilares laterais.
      const centerX =
        (this.laneIndexToX(minLane as LaneIndex) + this.laneIndexToX(maxLane as LaneIndex)) * 0.5;
      const spanW = laneCount * this.laneWidthMeters - 0.16;
      const clearance = obs.slideUnderClearanceMeters ?? obs.yOffsetMeters;
      const beamY = clearance + h * 0.5;
      this.pushInstance(this.highBeamPool, centerX, beamY, z, spanW, h, l);
      const legH = clearance + h;
      this.pushInstance(
        this.highBeamLegPool,
        centerX - spanW * 0.48,
        legH * 0.5,
        z,
        0.22,
        legH,
        0.26,
      );
      this.pushInstance(
        this.highBeamLegPool,
        centerX + spanW * 0.48,
        legH * 0.5,
        z,
        0.22,
        legH,
        0.26,
      );
      return;
    }

    for (let lane = 0; lane < 3; lane += 1) {
      if (!hasLane(mask, lane as LaneIndex)) {
        continue;
      }
      const x = this.laneIndexToX(lane as LaneIndex);
      const laneW = Math.min(this.laneWidthMeters - 0.22, Math.max(w, this.laneWidthMeters * 0.78));

      switch (obs.kind) {
        case 'low_barrier':
          this.pushInstance(this.lowBarrierPool, x, obs.yOffsetMeters + h * 0.5, z, laneW, h, l);
          break;
        case 'vault_box':
          this.pushInstance(this.vaultBoxPool, x, obs.yOffsetMeters + h * 0.5, z, laneW, h, l);
          break;
        case 'high_beam': {
          const clearance = obs.slideUnderClearanceMeters ?? Math.max(1.05, obs.yOffsetMeters);
          const beamY = clearance + h * 0.5;
          this.pushInstance(this.highBeamPool, x, beamY, z, laneW + 0.12, h, l);
          const legH = clearance + h;
          this.pushInstance(
            this.highBeamLegPool,
            x - laneW * 0.49,
            legH * 0.5,
            z,
            0.18,
            legH,
            0.24,
          );
          this.pushInstance(
            this.highBeamLegPool,
            x + laneW * 0.49,
            legH * 0.5,
            z,
            0.18,
            legH,
            0.24,
          );
          break;
        }
        case 'ramp':
          this.pushInstance(this.rampPool, x, obs.yOffsetMeters + h * 0.5, z, laneW, h, l);
          break;
        case 'grind_rail': {
          const railW = Math.max(0.22, Math.min(0.45, w));
          this.pushInstance(this.grindRailPool, x, obs.yOffsetMeters + h * 0.5, z, railW, h, l);
          this.pushInstance(
            this.grindRailGlowPool,
            x,
            obs.yOffsetMeters + h * 0.5,
            z,
            railW * 0.72,
            h,
            l,
          );
          break;
        }
        case 'breakable_billboard': {
          if (this.brokenBillboardIds.has(obs.id)) {
            break;
          }
          // Se o outdoor cobre todas as faixas contíguas, emite uma única placa gigante na primeira faixa.
          if (lane !== minLane && isContiguous && laneCount > 1) {
            break;
          }
          const spanW =
            isContiguous && laneCount > 1 ? laneCount * this.laneWidthMeters - 0.12 : laneW + 0.16;
          const centerX =
            isContiguous && laneCount > 1
              ? (this.laneIndexToX(minLane as LaneIndex) +
                  this.laneIndexToX(maxLane as LaneIndex)) *
                0.5
              : x;
          this.pushInstance(
            this.breakableBillboardPool,
            centerX,
            obs.yOffsetMeters + h * 0.5,
            z,
            spanW,
            h,
            Math.max(0.32, l),
          );
          break;
        }
        case 'full_wall':
        default:
          this.pushInstance(this.fullWallPool, x, obs.yOffsetMeters + h * 0.5, z, laneW, h, l);
          break;
      }
    }
  }

  private commitAllTrackPools(): void {
    this.commitPool(this.rooftopPool);
    this.commitPool(this.buildingBodyPool);
    this.commitPool(this.lowBarrierPool);
    this.commitPool(this.vaultBoxPool);
    this.commitPool(this.highBeamPool);
    this.commitPool(this.highBeamLegPool);
    this.commitPool(this.fullWallPool);
    this.commitPool(this.wallRunPool);
    this.commitPool(this.rampPool);
    this.commitPool(this.grindRailPool);
    this.commitPool(this.grindRailGlowPool);
    this.commitPool(this.breakableBillboardPool);
    this.commitPool(this.coinPool);
    this.commitPool(this.flowOrbPool);
    this.commitPool(this.portalPillarPool);
    this.commitPool(this.portalArchPool);
  }

  private initSkylineLayout(): void {
    for (let i = 0; i < MAX_SKYLINE; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = i % 3;
      const lateral = 18 + tier * 11 + ((i * 7) % 13);
      this.skylineX[i] = side * lateral;
      this.skylineZ[i] = -((i / MAX_SKYLINE) * SKYLINE_WRAP_METERS);
      this.skylineW[i] = 6.5 + (i % 4) * 3.1;
      this.skylineH[i] = 22 + ((i * 13) % 34) + tier * 8;
      this.skylineD[i] = 7.5 + (i % 3) * 3.4;
    }
  }

  private updateSkylineInstances(): void {
    this.resetPoolCount(this.skylinePool);
    // Parallax suave (0.35× da velocidade do jogador) para sensação de profundidade urbana.
    const parallaxOffset = (this.scrollDistanceAccum * 0.35) % SKYLINE_WRAP_METERS;
    for (let i = 0; i < MAX_SKYLINE; i += 1) {
      const baseZ = this.skylineZ[i] ?? -100;
      let z = baseZ + parallaxOffset;
      while (z > 24) {
        z -= SKYLINE_WRAP_METERS;
      }
      const w = this.skylineW[i] ?? 8;
      const h = this.skylineH[i] ?? 30;
      const d = this.skylineD[i] ?? 8;
      const x = this.skylineX[i] ?? 24;
      this.pushInstance(this.skylinePool, x, h * 0.5 - 18, z, w, h, d);
    }
    this.commitPool(this.skylinePool);
  }

  private updateParticles(dt: number): void {
    let activeCount = 0;
    const gravity = -12.5;
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.particles[i];
      if (!p || !p.active) {
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      p.vy += gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rotZ += p.spin * dt;
      const lifeT = 1 - p.age / p.life;
      const s = p.scale * lifeT;
      this.tmpPos.set(p.x, p.y, p.z);
      this.tmpEuler.set(0, p.rotZ * 0.5, p.rotZ);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(s, s, s);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.particleMesh.setMatrixAt(activeCount, this.tmpMatrix);
      activeCount += 1;
    }
    this.particleMesh.count = activeCount;
    if (activeCount > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private laneIndexToX(lane: LaneIndex): number {
    return (lane - 1) * this.laneWidthMeters;
  }

  private surface(options: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const mat = this.maps.apply(
      new THREE.MeshStandardMaterial(options.map ? { ...options, color: 0xf5f4f2 } : options),
      0.25,
    );
    attachInlineHalftone(mat, this.halftoneUniforms);
    this.surfaces.push(mat);
    return mat;
  }

  private trackOutline(mat: OutlineShaderMaterial): OutlineShaderMaterial {
    this.outlineMaterials.push(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture | null>(tex: T): T {
    if (tex) {
      this.textures.push(tex);
    }
    return tex;
  }

  private prepGeo<T extends THREE.BufferGeometry>(geo: T, smooth: boolean): T {
    if (smooth) {
      computeSmoothedNormals(geo);
    }
    this.geometries.push(geo);
    return geo;
  }
}

/** Constrói geometria de rampa (wedge inclinada) centrada em `(0, 0, 0)` de dimensões `1×1×1`. */
function createRampGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  // Frente baixa em +Z (de onde o jogador vem), topo alto em -Z (para onde o jogador vai).
  const vertices = new Float32Array([
    // Face inclinada superior
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, -0.5, -0.5, -0.5, 0.5, 0.5, 0.5, -0.5, -0.5, 0.5,
    -0.5,
    // Traseira vertical (-Z)
    0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5,
    -0.5,
    // Lateral esquerda (-X)
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5,
    // Lateral direita (+X)
    0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5,
    // Base inferior (-Y)
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5,
    0.5,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
    1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Merge simples e zero-dependência de `BufferGeometry`s não-indexadas para pools únicos. */
function mergeSimpleGeometries(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  let totalVerts = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const pos = normalized[i]?.getAttribute('position');
    if (pos) totalVerts += pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const geo = normalized[i];
    if (!geo) continue;
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    for (let v = 0; v < pos.count; v += 1) {
      const dst3 = (offset + v) * 3;
      const dst2 = (offset + v) * 2;
      positions[dst3] = pos.getX(v);
      positions[dst3 + 1] = pos.getY(v);
      positions[dst3 + 2] = pos.getZ(v);
      if (norm) {
        normals[dst3] = norm.getX(v);
        normals[dst3 + 1] = norm.getY(v);
        normals[dst3 + 2] = norm.getZ(v);
      }
      if (uv) {
        uvs[dst2] = uv.getX(v);
        uvs[dst2 + 1] = uv.getY(v);
      }
    }
    offset += pos.count;
    if (geo !== parts[i]) {
      geo.dispose();
    }
    parts[i]?.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

/** Corrimão metálico elevado (barra superior arredondada + 2 postes + sapatas) normalizado `1×1×1`. */
function createGrindRailGeometry(): THREE.BufferGeometry {
  const bar = new THREE.CylinderGeometry(0.28, 0.28, 1.0, 8);
  bar.rotateX(Math.PI / 2);
  bar.translate(0, 0.36, 0);

  const postFront = new THREE.BoxGeometry(0.22, 0.86, 0.04);
  postFront.translate(0, -0.07, 0.36);

  const postBack = new THREE.BoxGeometry(0.22, 0.86, 0.04);
  postBack.translate(0, -0.07, -0.36);

  const footFront = new THREE.BoxGeometry(0.68, 0.08, 0.09);
  footFront.translate(0, -0.46, 0.36);

  const footBack = new THREE.BoxGeometry(0.68, 0.08, 0.09);
  footBack.translate(0, -0.46, -0.36);

  return mergeSimpleGeometries([bar, postFront, postBack, footFront, footBack]);
}

/** Faixa emissiva ciano `rail_glow` posicionada no topo do corrimão (`1×1×1`). */
function createGrindRailGlowGeometry(): THREE.BufferGeometry {
  const strip = new THREE.BoxGeometry(0.32, 0.08, 0.99);
  strip.translate(0, 0.49, 0);
  return strip;
}

/** Outdoor colorido estilo HQ (painel principal + moldura chunky + 2 hastes de apoio) `1×1×1`. */
function createBreakableBillboardGeometry(): THREE.BufferGeometry {
  const panel = new THREE.BoxGeometry(0.96, 0.78, 0.28);
  panel.translate(0, 0.1, 0);

  const topFrame = new THREE.BoxGeometry(1.0, 0.08, 0.44);
  topFrame.translate(0, 0.48, 0);

  const bottomFrame = new THREE.BoxGeometry(1.0, 0.08, 0.44);
  bottomFrame.translate(0, -0.28, 0);

  const postL = new THREE.BoxGeometry(0.08, 0.56, 0.32);
  postL.translate(-0.34, -0.22, 0);

  const postR = new THREE.BoxGeometry(0.08, 0.56, 0.32);
  postR.translate(0.34, -0.22, 0);

  return mergeSimpleGeometries([panel, topFrame, bottomFrame, postL, postR]);
}
