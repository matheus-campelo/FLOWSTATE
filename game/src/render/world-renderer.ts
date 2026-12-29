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
  createCueTexture,
  createToonMaterial,
  setMaterialsHalftone,
  URBAN_PALETTE,
  type ToonShaderMaterial,
} from './toon-material';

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
const MAX_COINS = 160;
const MAX_FLOW_ORBS = 32;
const MAX_PORTALS = 8;
const MAX_SKYLINE = 36;
const MAX_PARTICLES = 64;
const SKYLINE_WRAP_METERS = 220;

/**
 * Orquestrador Three.js WebGL2 para o FLOWSTATE (M0 greybox estilizado Hi-Fi Rush).
 * - ZERO criação/destruição de `Mesh`/`Geometry`/`Material` durante a corrida.
 * - Pools `InstancedMesh` reutilizáveis mantendo draw calls bem abaixo de 150.
 * - Sombra índigo colorida, céu ciano em bandas, skyline sem contorno e fog integrada.
 */
export class WorldRenderer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly avatar: RunnerAvatar;
  readonly cameraRig: CameraRig;
  readonly qualityController: AdaptiveQualityController;
  readonly perfMonitor: PerfMonitor;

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
  private readonly coinPool: InstancedPair;
  private readonly flowOrbPool: InstancedPair;
  private readonly portalPillarPool: InstancedPair;
  private readonly portalArchPool: InstancedPair;
  private readonly skylinePool: InstancedPair;
  private readonly particleMesh: THREE.InstancedMesh;

  private readonly particles: ParticleState[] = [];
  private particleWriteCursor = 0;

  // Referências para cleanup e updates de preset sem alocação.
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly toonMaterials: ToonShaderMaterial[] = [];
  private readonly outlineMaterials: OutlineShaderMaterial[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly skyMaterial: THREE.MeshBasicMaterial;
  private readonly coinMat: ToonShaderMaterial;
  private readonly wallRunMat: ToonShaderMaterial;
  private readonly portalMat: ToonShaderMaterial;
  private readonly flowOrbMat: ToonShaderMaterial;
  private readonly particleMat: THREE.MeshBasicMaterial;
  private readonly skyDome: THREE.Mesh;

  // Estado sincronizado (zero-GC).
  private snapshot: RunnerSnapshot = createInitialRunnerSnapshot();
  private activeChunks: readonly ActiveChunkView[] = [];
  private elapsedSec = 0;
  private scrollDistanceAccum = 0;
  private lastTrackZ = 0;
  private lastDrawCalls = 0;
  private lastTriangles = 0;
  private perfSamplingEnabled = true;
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

  // Scratch arrays para corte de fendas (gaps) nos telhados.
  private readonly gapStartBuf = new Float64Array(16);
  private readonly gapEndBuf = new Float64Array(16);
  private readonly gapOrderBuf = new Int32Array(16);

  // Último viewport conhecido para aplicar renderScale.
  private viewportWidth = 390;
  private viewportHeight = 844;
  private currentRenderScale = 0.95;

  constructor(canvas: HTMLCanvasElement, options: WorldRendererOptions = {}) {
    this.laneWidthMeters = options.laneWidthMeters ?? 2.6;
    this.trackWidthMeters = this.laneWidthMeters * 3;
    const initialTier = options.initialTier ?? 'high';
    const initialPreset = getQualityPreset(initialTier);
    this.currentRenderScale = initialPreset.renderScale;

    this.renderer = this.createWebGLRenderer(canvas);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(URBAN_PALETTE.skyMid);

    this.camera = new THREE.PerspectiveCamera(60, 9 / 16, 0.3, 240);
    this.cameraRig = new CameraRig(this.camera);

    this.perfMonitor = new PerfMonitor(120, initialTier);
    this.qualityController = new AdaptiveQualityController({
      initialTier,
      manualLocked: options.autoQuality === false,
      warmupSec: 2.0,
      ...(options.onQualityChange ? { onTierChange: options.onQualityChange } : {}),
    });

    // Céu ciano em bandas chapadas (sem shader pesado!).
    const skyTex = createCueTexture('sky_bands', 128);
    if (skyTex) {
      this.textures.push(skyTex);
    }
    const skyGeo = new THREE.SphereGeometry(190, 14, 8);
    this.geometries.push(skyGeo);
    this.skyMaterial = new THREE.MeshBasicMaterial({
      color: skyTex ? 0xffffff : URBAN_PALETTE.skyMid,
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyDome.name = 'env_sky_dome';
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Texturas pequenas ≤256px (geometria + padrão + cor, opacas em sRGB para zero canal zerado).
    const rooftopTex = this.trackTex(createCueTexture('rooftop_lanes', 256));
    const stripesTex = this.trackTex(createCueTexture('stripes', 128, '#FF2E4D'));
    const arrowsUpRedTex = this.trackTex(createCueTexture('arrows_up', 128, '#FF2E4D'));
    const arrowsUpOrangeTex = this.trackTex(createCueTexture('arrows_up', 128, '#FF6B2B'));
    const arrowsDownTex = this.trackTex(createCueTexture('arrows_down', 128, '#FF2E4D'));
    const wallRunTex = this.trackTex(createCueTexture('chevron_side', 128, '#00E5B0'));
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

    // Materiais toon compartilhados por tipo de obstáculo/superfície.
    const rooftopMat = this.trackToon({
      color: URBAN_PALETTE.concreteLight,
      bands: 2,
      map: rooftopTex,
      mapBlendMode: 'replace',
      rimStrength: 0.12,
      halftoneStrength: initialPreset.halftoneEnabled ? 0.08 : 0,
    });
    const buildingBodyMat = this.trackToon({
      color: URBAN_PALETTE.concreteMid,
      shadowColor: URBAN_PALETTE.shadowIndigo,
      bands: 2,
      rimStrength: 0.08,
      halftoneStrength: 0,
    });
    const lowBarrierMat = this.trackToon({
      color: URBAN_PALETTE.dangerRed,
      bands: 2,
      map: arrowsUpRedTex,
      mapBlendMode: 'replace',
      rimColor: 0xffd0d6,
      rimStrength: 0.5,
      halftoneStrength: initialPreset.halftoneEnabled ? 0.14 : 0,
    });
    const vaultBoxMat = this.trackToon({
      color: URBAN_PALETTE.accentOrange,
      bands: 2,
      map: arrowsUpOrangeTex,
      mapBlendMode: 'replace',
      rimColor: 0xffe4b8,
      rimStrength: 0.48,
      halftoneStrength: initialPreset.halftoneEnabled ? 0.14 : 0,
    });
    const highBeamMat = this.trackToon({
      color: URBAN_PALETTE.dangerRed,
      bands: 2,
      map: arrowsDownTex,
      mapBlendMode: 'replace',
      rimColor: 0xffffff,
      rimStrength: 0.48,
      halftoneStrength: initialPreset.halftoneEnabled ? 0.14 : 0,
    });
    const highBeamLegMat = this.trackToon({
      color: URBAN_PALETTE.rooftopDeck,
      bands: 2,
      rimStrength: 0.2,
      halftoneStrength: 0,
    });
    const fullWallMat = this.trackToon({
      color: URBAN_PALETTE.dangerRed,
      bands: 2,
      map: stripesTex,
      mapBlendMode: 'replace',
      rimColor: 0xffc6cf,
      rimStrength: 0.45,
      halftoneStrength: initialPreset.halftoneEnabled ? 0.14 : 0,
    });
    this.wallRunMat = this.trackToon({
      color: URBAN_PALETTE.wallRunTurquoise,
      bands: 2,
      map: wallRunTex,
      mapBlendMode: 'replace',
      uvScale: [4, 1],
      rimColor: 0xc8fff2,
      rimStrength: 0.38,
      emissiveColor: URBAN_PALETTE.wallRunTurquoise,
      emissiveStrength: 0.06,
      halftoneStrength: initialPreset.halftoneEnabled ? 0.08 : 0,
    });
    const rampMat = this.trackToon({
      color: URBAN_PALETTE.accentOrange,
      bands: 2,
      map: arrowsUpOrangeTex,
      mapBlendMode: 'replace',
      rimColor: 0xffeab8,
      rimStrength: 0.4,
      halftoneStrength: 0,
    });
    this.coinMat = this.trackToon({
      color: URBAN_PALETTE.coinYellow,
      bands: 2,
      map: coinTex,
      mapBlendMode: 'replace',
      rimColor: 0xffffff,
      rimStrength: 0.68,
      emissiveColor: 0xffa600,
      emissiveStrength: 0.22,
      halftoneStrength: 0,
    });
    this.flowOrbMat = this.trackToon({
      color: URBAN_PALETTE.electricCyan,
      bands: 2,
      rimColor: 0xffffff,
      rimStrength: 0.8,
      emissiveColor: URBAN_PALETTE.electricCyan,
      emissiveStrength: 0.45,
      halftoneStrength: 0,
    });
    this.portalMat = this.trackToon({
      color: URBAN_PALETTE.accentMagenta,
      bands: 2,
      map: portalTex,
      mapBlendMode: 'replace',
      rimColor: 0xffffff,
      rimStrength: 0.6,
      emissiveColor: URBAN_PALETTE.electricCyan,
      emissiveStrength: 0.22,
      halftoneStrength: 0,
    });
    const skylineMat = this.trackToon({
      color: URBAN_PALETTE.skylineMid,
      shadowColor: 0x3b4fa0,
      bands: 2,
      rimColor: 0xb6efff,
      rimStrength: 0.16,
      fogNear: 48,
      fogFar: 155,
      halftoneStrength: 0,
    });

    // Geometrias unitárias pré-alocadas com normais suavizadas para inverted hull limpo.
    const unitBox = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), true);
    const rooftopGeo = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), false);
    const buildingBodyGeo = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), false);
    const skylineGeo = this.prepGeo(new THREE.BoxGeometry(1, 1, 1), false);
    const rampGeo = this.prepGeo(createRampGeometry(), true);
    const coinGeo = this.prepGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 10), true);
    coinGeo.rotateX(Math.PI / 2);
    const flowOrbGeo = this.prepGeo(new THREE.OctahedronGeometry(0.46, 0), true);
    const pillarGeo = this.prepGeo(new THREE.BoxGeometry(0.65, 6.2, 0.65), true);
    const archGeo = this.prepGeo(new THREE.BoxGeometry(this.trackWidthMeters + 2.4, 0.95, 0.9), true);

    // Instanced pools (zero alocação em corrida).
    this.rooftopPool = this.createPool(rooftopGeo, rooftopMat, null, MAX_ROOFTOPS, 'env_rooftops');
    this.buildingBodyPool = this.createPool(
      buildingBodyGeo,
      buildingBodyMat,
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
      highBeamLegMat,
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
    this.rampPool = this.createPool(
      rampGeo,
      rampMat,
      obstacleOutlineMat,
      MAX_RAMPS,
      'prop_ramps',
    );
    this.coinPool = this.createPool(
      coinGeo,
      this.coinMat,
      coinOutlineMat,
      MAX_COINS,
      'prop_coins',
    );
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
      skylineMat,
      null,
      MAX_SKYLINE,
      'env_skyline_towers',
    );

    // Partículas cartoon planas (estrelas/faíscas em InstancedMesh único).
    const particleGeo = this.prepGeo(new THREE.OctahedronGeometry(0.16, 0), false);
    this.particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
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

    // Distribuição determinística dos blocos chunky da skyline urbana (sem outline!).
    this.skylineX = new Float32Array(MAX_SKYLINE);
    this.skylineZ = new Float32Array(MAX_SKYLINE);
    this.skylineW = new Float32Array(MAX_SKYLINE);
    this.skylineH = new Float32Array(MAX_SKYLINE);
    this.skylineD = new Float32Array(MAX_SKYLINE);
    this.initSkylineLayout();

    // Protagonista urbano estilizado.
    this.avatar = new RunnerAvatar({
      steppedAnimation: options.steppedAnimation ?? true,
    });
    this.avatar.applyQualitySettings(
      initialPreset.outlineEnabled,
      initialPreset.outlineMaxDistanceMeters,
      initialPreset.blobShadowEnabled,
      initialPreset.halftoneEnabled,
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
    const beatPulse = Math.pow(Math.max(0, 1 - this.snapshot.beatPhase * 2.4), 2);
    this.wallRunMat.uniforms.uEmissiveStrength.value = 0.04 + beatPulse * 0.14;
    this.portalMat.uniforms.uEmissiveStrength.value = 0.18 + beatPulse * 0.36;
    this.flowOrbMat.uniforms.uEmissiveStrength.value = 0.36 + beatPulse * 0.45;

    // 3. Reconstrói matrizes dos pools instanciados (ZERO alocação!).
    this.rebuildChunkInstances();
    this.updateSkylineInstances();
    this.updateParticles(dt);

    // 4. Avatar + câmera 3/4 média-alta.
    this.avatar.update(this.snapshot, dt);
    this.cameraRig.update(this.snapshot, dt);

    // Sky dome segue X/Z da câmera para parecer infinito.
    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);

    // 5. Render final.
    this.renderer.render(this.scene, this.camera);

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

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    // Teto mobile 2.0 × renderScale (1.0 -> 0.75) para nunca saturar GPUs HiDPI.
    const effectiveRatio = Math.min(2.0, dpr) * this.currentRenderScale;
    this.renderer.setPixelRatio(effectiveRatio);
    this.renderer.setSize(safeW, safeH, false);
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
        coins: this.coinPool.count,
        flowOrbs: this.flowOrbPool.count,
        portals: this.portalArchPool.count,
        skyline: this.skylinePool.count,
        particles: this.particleMesh.count,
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
    this.avatar.reset();
    this.cameraRig.reset();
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

    for (let i = 0; i < this.geometries.length; i += 1) {
      this.geometries[i]?.dispose();
    }
    for (let i = 0; i < this.toonMaterials.length; i += 1) {
      this.toonMaterials[i]?.dispose();
    }
    for (let i = 0; i < this.outlineMaterials.length; i += 1) {
      this.outlineMaterials[i]?.dispose();
    }
    for (let i = 0; i < this.textures.length; i += 1) {
      this.textures[i]?.dispose();
    }
    this.skyMaterial.dispose();
    this.particleMat.dispose();
    this.renderer.dispose();
  }

  private applyQualityPreset(tier: PerformanceTier): void {
    const preset = getQualityPreset(tier);
    this.currentRenderScale = preset.renderScale;
    this.resize(this.viewportWidth, this.viewportHeight);

    updateOutlineMaterials(
      this.outlineMaterials,
      preset.outlineEnabled,
      preset.outlineMaxDistanceMeters,
    );
    setMaterialsHalftone(this.toonMaterials, preset.halftoneEnabled, 0.14);

    // Oculta meshes de outline dos pools quando outline está desabilitado (economiza draw calls!).
    this.setPoolOutlineVisible(this.lowBarrierPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.vaultBoxPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.highBeamPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.fullWallPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.wallRunPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.rampPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.coinPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.flowOrbPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.portalPillarPool, preset.outlineEnabled);
    this.setPoolOutlineVisible(this.portalArchPool, preset.outlineEnabled);

    this.avatar.applyQualitySettings(
      preset.outlineEnabled,
      preset.outlineMaxDistanceMeters,
      preset.blobShadowEnabled,
      preset.halftoneEnabled,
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
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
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
        const x =
          this.laneIndexToX(col.laneIndex) + (col.lateralOffsetMeters ?? 0);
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
          this.pushInstance(
            this.portalArchPool,
            0,
            6.15,
            portalZ,
            1,
            pulseScale,
            pulseScale,
          );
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
      const centerX = (this.laneIndexToX(minLane as LaneIndex) + this.laneIndexToX(maxLane as LaneIndex)) * 0.5;
      const spanW = laneCount * this.laneWidthMeters - 0.16;
      const clearance = obs.slideUnderClearanceMeters ?? obs.yOffsetMeters;
      const beamY = clearance + h * 0.5;
      this.pushInstance(this.highBeamPool, centerX, beamY, z, spanW, h, l);
      const legH = clearance + h;
      this.pushInstance(this.highBeamLegPool, centerX - spanW * 0.48, legH * 0.5, z, 0.22, legH, 0.26);
      this.pushInstance(this.highBeamLegPool, centerX + spanW * 0.48, legH * 0.5, z, 0.22, legH, 0.26);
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
          this.pushInstance(
            this.lowBarrierPool,
            x,
            obs.yOffsetMeters + h * 0.5,
            z,
            laneW,
            h,
            l,
          );
          break;
        case 'vault_box':
          this.pushInstance(
            this.vaultBoxPool,
            x,
            obs.yOffsetMeters + h * 0.5,
            z,
            laneW,
            h,
            l,
          );
          break;
        case 'high_beam': {
          const clearance = obs.slideUnderClearanceMeters ?? Math.max(1.05, obs.yOffsetMeters);
          const beamY = clearance + h * 0.5;
          this.pushInstance(this.highBeamPool, x, beamY, z, laneW + 0.12, h, l);
          const legH = clearance + h;
          this.pushInstance(this.highBeamLegPool, x - laneW * 0.49, legH * 0.5, z, 0.18, legH, 0.24);
          this.pushInstance(this.highBeamLegPool, x + laneW * 0.49, legH * 0.5, z, 0.18, legH, 0.24);
          break;
        }
        case 'ramp':
          this.pushInstance(
            this.rampPool,
            x,
            obs.yOffsetMeters + h * 0.5,
            z,
            laneW,
            h,
            l,
          );
          break;
        case 'full_wall':
        default:
          this.pushInstance(
            this.fullWallPool,
            x,
            obs.yOffsetMeters + h * 0.5,
            z,
            laneW,
            h,
            l,
          );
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

  private trackToon(options: Parameters<typeof createToonMaterial>[0]): ToonShaderMaterial {
    const mat = createToonMaterial(options);
    this.toonMaterials.push(mat);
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
    -0.5, -0.5, 0.5,   0.5, -0.5, 0.5,   0.5, 0.5, -0.5,
    -0.5, -0.5, 0.5,   0.5, 0.5, -0.5,  -0.5, 0.5, -0.5,
    // Traseira vertical (-Z)
     0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5,
     0.5, -0.5, -0.5, -0.5, 0.5, -0.5,   0.5, 0.5, -0.5,
    // Lateral esquerda (-X)
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5,  -0.5, 0.5, -0.5,
    // Lateral direita (+X)
     0.5, -0.5, 0.5,   0.5, -0.5, -0.5,  0.5, 0.5, -0.5,
    // Base inferior (-Y)
    -0.5, -0.5, -0.5,  0.5, -0.5, -0.5,  0.5, -0.5, 0.5,
    -0.5, -0.5, -0.5,  0.5, -0.5, 0.5,  -0.5, -0.5, 0.5,
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}
