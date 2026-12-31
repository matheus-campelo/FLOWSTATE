import * as T from 'three';
import { Batch, chalk, ink, sun } from './arara-mesh';
import { SurfaceMaps, contactShadow } from './surface-maps';

/**
 * Paleta oficial da Zona 3 (Surf — Arrebentação) segundo a Art Bible:
 * turquesa/ciano elétrico chapado, crista de espuma gráfica branca,
 * acentos em coral quente e sol, e sombra costeira turquesa/índigo (nunca preto puro).
 */
export const SURF_PALETTE = {
  skyZenith: 0x0b6fa4,
  skyUpperCyan: 0x16a8cf,
  skyMidAqua: 0x52e0e8,
  skyHorizon: 0xffd78a,
  sunDisc: 0xfff08a,
  fogColor: 0x5fd9e0,
  sunLightColor: 0xffe6a6,
  hemisphereSkyColor: 0x9bf4ff,
  /** Preenchimento de sombra costeiro turquesa/índigo (nunca preto puro). */
  hemisphereGroundColor: 0x135a7a,
  shadowTint: 0x124c6b,
  waterDeep: 0x006f9e,
  waterMid: 0x00a8c8,
  waterElectric: 0x00e0db,
  waterCyan: 0x45f7f0,
  waveTubeInner: 0x058ea6,
  foamWhite: 0xf6feff,
  foamAqua: 0xb9fbff,
  coralAccent: 0xff5a45,
  sunGold: 0xffcc2e,
  pierWood: 0xd9874c,
  pierTrim: 0xffe8b8,
  buoyRed: 0xff4636,
  buoyYellow: 0xffd52b,
  rockDark: 0x24345c,
  surferSuit: 0x1f2856,
  shortcutGlow: 0x00ffe1,
  overdriveGold: 0xffc824,
  islandFar: 0x1d759c,
  islandNear: 0x15577c,
} as const;

export interface SurfWaterChannelData {
  readonly fromS: number;
  readonly toS: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly startY: number;
  readonly endY: number;
  readonly bankAngle?: number;
}

export interface SurfWaveFaceData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly width?: number;
  readonly height?: number;
  readonly side?: 'left' | 'right';
}

export interface SurfWaveTubeData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly radius?: number;
  readonly side?: 'left' | 'right';
}

export interface SurfKickerData {
  readonly s: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly length: number;
  readonly startY: number;
  readonly endY: number;
}

export interface SurfHazardData {
  readonly s: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly depth: number;
  readonly y: number;
  readonly kind: 'rock' | 'buoy' | 'surfer' | string;
}

export interface SurfShortcutMarkerData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
}

export interface SurfCollectibleData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly kind: 'coin' | 'flow_orb' | 'overdrive_orb' | 'boost_pickup';
  readonly collected?: boolean;
}

export interface SurfSegmentData {
  readonly segmentStartS: number;
  readonly segmentLength: number;
  readonly slope?: number;
  readonly channels?: readonly SurfWaterChannelData[];
  readonly waveFaces: readonly SurfWaveFaceData[];
  readonly waveTubes: readonly SurfWaveTubeData[];
  readonly kickers: readonly SurfKickerData[];
  readonly hazards: readonly SurfHazardData[];
  readonly shortcutMarkers?: readonly SurfShortcutMarkerData[];
  readonly collectibles: readonly SurfCollectibleData[];
  readonly pierS?: number;
  readonly pierY?: number;
}

const CHANNEL_CAP = 24;
const WAVE_FACE_CAP = 24;
const WAVE_TUBE_CAP = 28;
const KICKER_CAP = 20;
const ROCK_CAP = 24;
const BUOY_CAP = 24;
const SURFER_CAP = 16;
const SHORTCUT_CAP = 12;
const OVERDRIVE_CAP = 12;
const COIN_CAP = 96;
const ORB_CAP = 32;
const CONTACT_CAP = 48;
const DROPLET_CAP = 48;
const SPLASH_BURST_CAP = 24;

const SKY_BANDS: readonly number[] = [
  SURF_PALETTE.skyHorizon,
  SURF_PALETTE.skyMidAqua,
  SURF_PALETTE.skyUpperCyan,
  SURF_PALETTE.skyZenith,
];

function createCoastalSkyTexture(): T.DataTexture {
  const width = 4;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  const cA = new T.Color();
  const cB = new T.Color();
  const cOut = new T.Color();
  const steppedBands = 8;

  for (let y = 0; y < height; y++) {
    const tRaw = y / (height - 1);
    const t = Math.floor(tRaw * steppedBands) / (steppedBands - 1);
    const clampedT = t > 1 ? 1 : t;
    const bandFloat = clampedT * (SKY_BANDS.length - 1);
    const idxA = Math.min(SKY_BANDS.length - 1, Math.floor(bandFloat));
    const idxB = Math.min(SKY_BANDS.length - 1, idxA + 1);
    const frac = bandFloat - idxA;
    cA.setHex(SKY_BANDS[idxA]!);
    cB.setHex(SKY_BANDS[idxB]!);
    cOut.copy(cA).lerp(cB, frac);

    const r = Math.round(cOut.r * 255);
    const g = Math.round(cOut.g * 255);
    const b = Math.round(cOut.b * 255);
    for (let x = 0; x < width; x++) {
      const ptr = (y * width + x) * 4;
      data[ptr] = r;
      data[ptr + 1] = g;
      data[ptr + 2] = b;
      data[ptr + 3] = 255;
    }
  }

  const tex = new T.DataTexture(data, width, height);
  tex.colorSpace = T.SRGBColorSpace;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildBatchGeometry(buildFn: (b: Batch) => void): T.BufferGeometry {
  const b = new Batch(false);
  buildFn(b);
  const dummy = new T.MeshBasicMaterial();
  const mesh = b.mesh(dummy);
  dummy.dispose();
  return mesh.geometry;
}

function countGeoTriangles(geo: T.BufferGeometry): number {
  return geo.index ? Math.round(geo.index.count / 3) : Math.round(geo.getAttribute('position').count / 3);
}

/**
 * Cenário completo da Zona 3 (Surf — Arrebentação).
 * Pools `InstancedMesh` desacoplados, <= 42 DC, <= 60k tris, zero alocação em `syncSegment` e `update`.
 */
export class SurfScenery {
  readonly root = new T.Group();
  readonly skyTexture: T.DataTexture;

  private readonly ownedMaps: SurfaceMaps | null;
  private readonly maps: SurfaceMaps;
  private readonly material: T.MeshStandardMaterial;
  private readonly glowMaterial: T.MeshStandardMaterial;
  private readonly shadowMaterial: T.MeshBasicMaterial;
  private readonly skyMaterial: T.MeshBasicMaterial;

  private readonly skyBackdrop: T.Mesh;
  private readonly oceanMesh: T.Mesh;
  private readonly pierFrame: T.Mesh;

  private readonly channelPool: T.InstancedMesh;
  private readonly waveFacePool: T.InstancedMesh;
  private readonly waveTubePool: T.InstancedMesh;
  private readonly kickerPool: T.InstancedMesh;
  private readonly rockPool: T.InstancedMesh;
  private readonly buoyPool: T.InstancedMesh;
  private readonly surferPool: T.InstancedMesh;
  private readonly shortcutPool: T.InstancedMesh;
  private readonly overdrivePool: T.InstancedMesh;
  private readonly coinPool: T.InstancedMesh;
  private readonly orbPool: T.InstancedMesh;
  private readonly contactPool: T.InstancedMesh;
  private readonly dropletPool: T.InstancedMesh;
  private readonly splashBurstPool: T.InstancedMesh;

  private readonly allMeshes: T.Mesh[] = [];
  private readonly allGeometries: T.BufferGeometry[] = [];
  private readonly baseTriangles = new Map<T.Object3D, number>();

  // Cache pré-alocado de coletáveis para rotação/bobbing contínuos.
  private coinCount = 0;
  private readonly coinX = new Float32Array(COIN_CAP);
  private readonly coinY = new Float32Array(COIN_CAP);
  private readonly coinS = new Float32Array(COIN_CAP);

  private orbCount = 0;
  private readonly orbX = new Float32Array(ORB_CAP);
  private readonly orbY = new Float32Array(ORB_CAP);
  private readonly orbS = new Float32Array(ORB_CAP);

  private overdriveCount = 0;
  private readonly overdriveX = new Float32Array(OVERDRIVE_CAP);
  private readonly overdriveY = new Float32Array(OVERDRIVE_CAP);
  private readonly overdriveS = new Float32Array(OVERDRIVE_CAP);

  // Partículas gráficas de gotas/spray em pool circular.
  private readonly dropPhase = new Float32Array(DROPLET_CAP);
  private readonly dropLaneX = new Float32Array(DROPLET_CAP);

  // Estado da transição "SPLASH!" no portal do píer.
  private pierAnchorS = 14;
  private pierAnchorY = 0;
  private splashActive = false;
  private splashTimer = 0;
  private readonly splashPx = new Float32Array(SPLASH_BURST_CAP);
  private readonly splashPy = new Float32Array(SPLASH_BURST_CAP);
  private readonly splashPz = new Float32Array(SPLASH_BURST_CAP);
  private readonly splashVx = new Float32Array(SPLASH_BURST_CAP);
  private readonly splashVy = new Float32Array(SPLASH_BURST_CAP);
  private readonly splashVz = new Float32Array(SPLASH_BURST_CAP);

  private currentSlope = 0.03;
  private animTime = 0;
  private prewarmed = false;

  private readonly scratch = new T.Object3D();

  constructor(maps?: SurfaceMaps) {
    this.ownedMaps = maps ? null : new SurfaceMaps();
    this.maps = maps ?? this.ownedMaps!;
    this.skyTexture = createCoastalSkyTexture();

    this.material = this.maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
      }),
      0.22,
      false,
    );

    this.glowMaterial = this.maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        emissive: new T.Color(SURF_PALETTE.waterCyan),
        emissiveIntensity: 0.42,
      }),
      0.14,
      true,
    );

    this.shadowMaterial = contactShadow();
    this.shadowMaterial.color.setHex(SURF_PALETTE.shadowTint);
    this.shadowMaterial.opacity = 0.48;

    this.skyMaterial = new T.MeshBasicMaterial({
      map: this.skyTexture,
      side: T.FrontSide,
      depthWrite: false,
      fog: false,
    });

    // 1. Céu costeiro em bandas + oceano elétrico + ilhas distantes + sol.
    const skyGeo = new T.PlaneGeometry(240, 96);
    this.skyBackdrop = new T.Mesh(skyGeo, this.skyMaterial);
    this.skyBackdrop.position.set(0, 19, -110);
    this.skyBackdrop.frustumCulled = false;
    this.registerMesh(this.skyBackdrop, skyGeo);

    const oceanGeo = buildBatchGeometry((b) => {
      b.quad([-140, -1.6, -20], [140, -1.6, -20], [140, -1.6, 165], [-140, -1.6, 165], SURF_PALETTE.waterDeep, 0.92);
      b.quad([-14, -1.48, -20], [14, -1.48, -20], [14, -1.48, 165], [-14, -1.48, 165], SURF_PALETTE.waterMid, 1);
      // Faixas de espuma no horizonte e silhuetas de ilhotas tropicais.
      b.quad([-42, -1.42, 85], [48, -1.42, 85], [48, -1.42, 88], [-42, -1.42, 88], SURF_PALETTE.foamAqua, 1);
      b.ridge(
        [
          [-55, -2, 125],
          [-38, 7, 112],
          [-26, 11, 98],
          [-16, 4, 86],
          [-28, -2, 74],
        ],
        -3,
        SURF_PALETTE.islandFar,
        10,
      );
      b.ridge(
        [
          [22, -2, 116],
          [32, 8, 102],
          [44, 5, 88],
          [56, -2, 76],
        ],
        -3,
        SURF_PALETTE.islandNear,
        8,
      );
      b.pole([-22, 17, 128], [-22, 17, 131], 8.5, SURF_PALETTE.sunDisc, 8.5, 14);
    });
    this.oceanMesh = new T.Mesh(oceanGeo, this.material);
    this.oceanMesh.frustumCulled = false;
    this.registerMesh(this.oceanMesh, oceanGeo);

    // 2. Canal de água principal + faixas elétricas de correnteza.
    const channelGeo = buildBatchGeometry((b) => {
      b.box(0, -0.24, 0, 1, 0.48, 1, SURF_PALETTE.waterMid);
      b.box(0, 0.01, 0, 0.54, 0.03, 1, SURF_PALETTE.waterElectric);
      b.box(-0.36, 0.015, 0, 0.14, 0.03, 1, SURF_PALETTE.waterCyan);
      b.box(0.36, 0.015, 0, 0.14, 0.03, 1, SURF_PALETTE.foamAqua);
    });
    this.channelPool = this.createPool(channelGeo, this.material, CHANNEL_CAP, false, true);

    // 3. Parede de onda esculpida (`wave_face`) com crista de espuma branca estilizada.
    const waveFaceGeo = buildBatchGeometry((b) => {
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const x0 = -0.5 + t0 * 0.92;
        const x1 = -0.5 + t1 * 0.92;
        const y0 = Math.pow(t0, 1.55) * 0.92;
        const y1 = Math.pow(t1, 1.55) * 0.92;
        const color = i < 2 ? SURF_PALETTE.waterElectric : SURF_PALETTE.waterCyan;
        b.quad([x0, y0, -0.5], [x1, y1, -0.5], [x1, y1, 0.5], [x0, y0, 0.5], color, 0.95);
      }
      // Lábio curvado + crista espumosa branca.
      b.quad([0.42, 0.92, -0.5], [0.22, 1.04, -0.5], [0.22, 1.04, 0.5], [0.42, 0.92, 0.5], SURF_PALETTE.foamWhite, 1);
      b.box(0.18, 1.03, 0, 0.22, 0.14, 1.02, SURF_PALETTE.foamWhite);
      b.box(0.47, 0.48, 0, 0.12, 0.96, 1.0, SURF_PALETTE.waterDeep);
    });
    this.waveFacePool = this.createPool(waveFaceGeo, this.material, WAVE_FACE_CAP, true, true);

    // 4. Costelas de tubo oco (`wave_tube`) formando arco completo com espuma no lábio.
    const waveTubeGeo = buildBatchGeometry((b) => {
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        const a0 = -0.2 + (i / segs) * (Math.PI * 0.92);
        const a1 = -0.2 + ((i + 1) / segs) * (Math.PI * 0.92);
        const x0 = Math.cos(a0) * 0.52;
        const y0 = 0.52 + Math.sin(a0) * 0.52;
        const x1 = Math.cos(a1) * 0.52;
        const y1 = 0.52 + Math.sin(a1) * 0.52;
        const col = i >= segs - 2 ? SURF_PALETTE.foamAqua : SURF_PALETTE.waveTubeInner;
        b.quad([x0, y0, -0.5], [x1, y1, -0.5], [x1, y1, 0.5], [x0, y0, 0.5], col, 0.96);
        b.quad([x0 * 1.12, y0 * 1.08, -0.48], [x1 * 1.12, y1 * 1.08, -0.48], [x1 * 1.12, y1 * 1.08, 0.48], [x0 * 1.12, y0 * 1.08, 0.48], SURF_PALETTE.waterElectric, 0.85);
      }
      b.box(-0.46, 0.72, 0, 0.16, 0.18, 1.02, SURF_PALETTE.foamWhite);
    });
    this.waveTubePool = this.createPool(waveTubeGeo, this.glowMaterial, WAVE_TUBE_CAP, true, true);

    // 5. Kickers de lábio de onda (`lip kicker`).
    const kickerGeo = buildBatchGeometry((b) => {
      b.quad([-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], SURF_PALETTE.waterCyan, 1);
      b.quad([-0.36, 0.05, -0.44], [0.36, 0.05, -0.44], [0.36, 0.98, 0.44], [-0.36, 0.98, 0.44], SURF_PALETTE.coralAccent, 1);
      b.quad([-0.14, 0.07, -0.43], [0.14, 0.07, -0.43], [0.14, 1.01, 0.43], [-0.14, 1.01, 0.43], SURF_PALETTE.foamWhite, 1);
      b.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], SURF_PALETTE.waterDeep, 0.7);
    });
    this.kickerPool = this.createPool(kickerGeo, this.material, KICKER_CAP, true, true);

    // 6. Obstáculos distintos por silhueta: Rochas (`rock`), Boias (`buoy`) e Surfistas (`surfer`).
    const rockGeo = buildBatchGeometry((b) => {
      b.pole([0, 0, 0], [0.06, 0.92, -0.05], 0.56, SURF_PALETTE.rockDark, 0.24, 6);
      b.pole([-0.24, 0, 0.14], [-0.18, 0.62, 0.08], 0.34, ink, 0.14, 5);
      b.box(0, 0.06, 0, 1.18, 0.1, 1.14, SURF_PALETTE.foamWhite);
    });
    this.rockPool = this.createPool(rockGeo, this.material, ROCK_CAP, true, true);

    const buoyGeo = buildBatchGeometry((b) => {
      b.pole([0, 0.05, 0], [0, 0.78, 0], 0.44, SURF_PALETTE.buoyRed, 0.34, 8);
      b.pole([0, 0.78, 0], [0, 1.24, 0], 0.14, SURF_PALETTE.buoyYellow, 0.09, 6);
      b.box(0, 1.32, 0, 0.24, 0.16, 0.24, SURF_PALETTE.coralAccent);
      b.box(0, 0.05, 0, 0.96, 0.08, 0.96, SURF_PALETTE.foamWhite);
    });
    this.buoyPool = this.createPool(buoyGeo, this.glowMaterial, BUOY_CAP, true, true);

    const surferGeo = buildBatchGeometry((b) => {
      // Prancha + silhueta de surfista em carving.
      b.box(0, 0.08, 0, 0.56, 0.09, 1.35, SURF_PALETTE.sunGold);
      b.box(0, 0.12, -0.58, 0.32, 0.09, 0.26, SURF_PALETTE.coralAccent);
      b.pole([-0.14, 0.14, 0.16], [-0.12, 0.72, 0.06], 0.11, SURF_PALETTE.surferSuit, 0.1, 6);
      b.pole([0.14, 0.14, -0.14], [0.1, 0.72, -0.06], 0.11, SURF_PALETTE.surferSuit, 0.1, 6);
      b.box(0, 0.98, 0, 0.38, 0.52, 0.26, SURF_PALETTE.coralAccent);
      b.box(0, 1.18, 0, 0.78, 0.14, 0.14, SURF_PALETTE.surferSuit);
      b.pole([0, 1.3, 0], [0, 1.56, 0], 0.14, chalk, 0.14, 6);
    });
    this.surferPool = this.createPool(surferGeo, this.material, SURFER_CAP, true, true);

    // 7. Arco indicador de atalho secreto (`shortcut buoy arc`).
    const shortcutGeo = buildBatchGeometry((b) => {
      for (const sx of [-1, 1]) {
        b.pole([sx * 0.5, 0, 0], [sx * 0.45, 1.35, 0], 0.14, SURF_PALETTE.shortcutGlow, 0.09, 6);
        b.box(sx * 0.5, 0.1, 0, 0.4, 0.14, 0.4, SURF_PALETTE.foamWhite);
      }
      b.box(0, 1.48, 0, 1.08, 0.2, 0.2, SURF_PALETTE.coralAccent);
      b.box(0, 1.72, 0, 0.45, 0.24, 0.24, sun);
    });
    this.shortcutPool = this.createPool(shortcutGeo, this.glowMaterial, SHORTCUT_CAP, false, false);

    // 8. Coletáveis: Overdrive Orb, Coins e Flow Orbs.
    const overdriveGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.45, 0], [0, 0, 0], 0.04, SURF_PALETTE.overdriveGold, 0.42, 6);
      b.pole([0, 0, 0], [0, 0.45, 0], 0.42, SURF_PALETTE.coralAccent, 0.04, 6);
      b.box(0, 0, 0, 0.96, 0.1, 0.1, SURF_PALETTE.shortcutGlow);
      b.box(0, 0, 0, 0.1, 0.1, 0.96, SURF_PALETTE.shortcutGlow);
    });
    this.overdrivePool = this.createPool(overdriveGeo, this.glowMaterial, OVERDRIVE_CAP, false, false);

    const coinGeo = buildBatchGeometry((b) => {
      b.pole([0, 0, -0.055], [0, 0, 0.055], 0.34, sun, 0.34, 10);
      b.pole([0, 0, -0.07], [0, 0, 0.07], 0.18, chalk, 0.18, 8);
    });
    this.coinPool = this.createPool(coinGeo, this.glowMaterial, COIN_CAP, false, false);

    const orbGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.38, 0], [0, 0.02, 0], 0.02, SURF_PALETTE.waterCyan, 0.34, 6);
      b.pole([0, 0.02, 0], [0, 0.42, 0], 0.34, SURF_PALETTE.coralAccent, 0.02, 6);
    });
    this.orbPool = this.createPool(orbGeo, this.glowMaterial, ORB_CAP, false, false);

    // 9. Sombras de contato + spray cartoon de gotículas.
    const contactGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5);
    this.contactPool = this.createPool(contactGeo, this.shadowMaterial, CONTACT_CAP, false, false);

    const dropletGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.14, 0], [0, 0.18, 0], 0.14, SURF_PALETTE.foamWhite, 0.02, 5);
      b.box(0, -0.08, 0, 0.18, 0.1, 0.18, SURF_PALETTE.foamAqua);
    });
    this.dropletPool = this.createPool(dropletGeo, this.glowMaterial, DROPLET_CAP, false, false);
    for (let i = 0; i < DROPLET_CAP; i++) {
      this.dropPhase[i] = (i / DROPLET_CAP) * Math.PI * 2;
      this.dropLaneX[i] = ((i % 7) - 3) * 1.45;
    }

    // 10. Portal do píer "SPLASH!" (transição Skate -> Surf).
    const pierGeo = buildBatchGeometry((b) => {
      for (const sx of [-1, 1]) {
        b.box(sx * 3.7, 1.9, 0, 0.42, 4.4, 0.42, SURF_PALETTE.pierWood);
        b.box(sx * 3.7, 3.9, 0, 0.65, 0.25, 0.65, SURF_PALETTE.coralAccent);
      }
      b.box(0, 3.95, 0, 7.8, 0.52, 0.52, SURF_PALETTE.pierTrim);
      b.box(0, 2.95, 0, 6.2, 1.25, 0.18, SURF_PALETTE.coralAccent);
      // Letras gráficas estilizando "SPLASH!" no pórtico do píer.
      for (let i = -2; i <= 2; i++) {
        b.box(i * 1.0, 2.95 + (i % 2 === 0 ? 0.12 : -0.12), -0.12, 0.68, 0.78, 0.08, SURF_PALETTE.foamWhite);
      }
    });
    this.pierFrame = new T.Mesh(pierGeo, this.glowMaterial);
    this.pierFrame.castShadow = true;
    this.registerMesh(this.pierFrame, pierGeo);

    const splashBurstGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.25, 0], [0, 0.28, 0], 0.22, SURF_PALETTE.foamWhite, 0.03, 5);
      b.box(0, -0.12, 0, 0.34, 0.16, 0.34, SURF_PALETTE.waterCyan);
    });
    this.splashBurstPool = this.createPool(splashBurstGeo, this.glowMaterial, SPLASH_BURST_CAP, false, false);
    this.splashBurstPool.visible = false;

    this.prewarm();
  }

  private registerMesh(mesh: T.Mesh, geo: T.BufferGeometry): void {
    this.root.add(mesh);
    this.allMeshes.push(mesh);
    this.allGeometries.push(geo);
    this.baseTriangles.set(mesh, countGeoTriangles(geo));
  }

  private createPool(
    geo: T.BufferGeometry,
    mat: T.Material,
    capacity: number,
    castShadow: boolean,
    receiveShadow: boolean,
  ): T.InstancedMesh {
    const im = new T.InstancedMesh(geo, mat, capacity);
    im.frustumCulled = false;
    im.castShadow = castShadow;
    im.receiveShadow = receiveShadow;
    im.count = 0;
    im.visible = false;
    im.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.registerMesh(im, geo);
    return im;
  }

  prewarm(): void {
    if (this.prewarmed) return;
    this.prewarmed = true;
    this.updateBackdropAndDroplets(0);
    this.pierFrame.position.set(0, this.pierAnchorY - this.pierAnchorS * this.currentSlope, -this.pierAnchorS);
    this.pierFrame.visible = true;
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  syncSegment(segmentData: SurfSegmentData): void {
    const slope = segmentData.slope ?? this.currentSlope;
    this.currentSlope = slope;

    if (typeof segmentData.pierS === 'number') {
      this.pierAnchorS = segmentData.pierS;
      this.pierAnchorY = segmentData.pierY ?? 0;
      this.pierFrame.position.set(0, this.pierAnchorY - this.pierAnchorS * slope, -this.pierAnchorS);
      this.pierFrame.visible = true;
    }

    // 1. Canais de água.
    let chCount = 0;
    const channels = segmentData.channels;
    if (channels) {
      for (let i = 0; i < channels.length && chCount < CHANNEL_CAP; i++) {
        const ch = channels[i]!;
        const len = Math.max(0.5, ch.toS - ch.fromS);
        const width = Math.max(1, ch.rightX - ch.leftX);
        const midS = (ch.fromS + ch.toS) * 0.5;
        const midX = (ch.leftX + ch.rightX) * 0.5;
        const midY = (ch.startY + ch.endY) * 0.5 - midS * slope;
        const pitch = Math.atan2(ch.endY - ch.startY - len * slope, len);

        this.scratch.position.set(midX, midY, -midS);
        this.scratch.rotation.set(pitch, 0, ch.bankAngle ?? 0);
        this.scratch.scale.set(width, 1, len);
        this.scratch.updateMatrix();
        this.channelPool.setMatrixAt(chCount++, this.scratch.matrix);
      }
    } else {
      // Canal padrão contínuo cobrindo o segmento caso channels não seja especificado.
      const len = Math.max(10, segmentData.segmentLength);
      const midS = segmentData.segmentStartS + len * 0.5;
      this.scratch.position.set(0, -midS * slope, -midS);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(11.6, 1, len);
      this.scratch.updateMatrix();
      this.channelPool.setMatrixAt(chCount++, this.scratch.matrix);
    }
    this.channelPool.count = chCount;
    this.channelPool.visible = chCount > 0;
    if (chCount > 0) this.channelPool.instanceMatrix.needsUpdate = true;

    // 2. Paredes de onda (`wave_face`).
    let wfCount = 0;
    for (let i = 0; i < segmentData.waveFaces.length && wfCount < WAVE_FACE_CAP; i++) {
      const wf = segmentData.waveFaces[i]!;
      const mirrorX = wf.side === 'left' ? -1 : 1;
      const w = wf.width ?? 4.2;
      const h = wf.height ?? 3.6;
      const len = Math.max(2, wf.length);
      this.scratch.position.set(wf.x, wf.y - wf.s * slope, -wf.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(w * mirrorX, h, len);
      this.scratch.updateMatrix();
      this.waveFacePool.setMatrixAt(wfCount++, this.scratch.matrix);
    }
    this.waveFacePool.count = wfCount;
    this.waveFacePool.visible = wfCount > 0;
    if (wfCount > 0) this.waveFacePool.instanceMatrix.needsUpdate = true;

    // 3. Costelas de tubo oco (`wave_tube`).
    let wtCount = 0;
    for (let i = 0; i < segmentData.waveTubes.length && wtCount < WAVE_TUBE_CAP; i++) {
      const wt = segmentData.waveTubes[i]!;
      const mirrorX = wt.side === 'left' ? -1 : 1;
      const r = wt.radius ?? 3.4;
      const len = Math.max(1.5, wt.length);
      this.scratch.position.set(wt.x, wt.y - wt.s * slope, -wt.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(r * mirrorX, r, len);
      this.scratch.updateMatrix();
      this.waveTubePool.setMatrixAt(wtCount++, this.scratch.matrix);
    }
    this.waveTubePool.count = wtCount;
    this.waveTubePool.visible = wtCount > 0;
    if (wtCount > 0) this.waveTubePool.instanceMatrix.needsUpdate = true;

    // 4. Kickers de lábio de onda.
    let kickCount = 0;
    let contactCount = 0;
    for (let i = 0; i < segmentData.kickers.length && kickCount < KICKER_CAP; i++) {
      const k = segmentData.kickers[i]!;
      const w = Math.max(0.8, k.rightX - k.leftX);
      const h = Math.max(0.5, k.endY - k.startY);
      const len = Math.max(1, k.length);
      const midX = (k.leftX + k.rightX) * 0.5;
      const wy = k.startY - k.s * slope;
      this.scratch.position.set(midX, wy, -k.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(w, h, len);
      this.scratch.updateMatrix();
      this.kickerPool.setMatrixAt(kickCount++, this.scratch.matrix);

      if (contactCount < CONTACT_CAP) {
        this.scratch.position.set(midX, wy + 0.02, -k.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(w * 1.15, 1, len * 1.1);
        this.scratch.updateMatrix();
        this.contactPool.setMatrixAt(contactCount++, this.scratch.matrix);
      }
    }
    this.kickerPool.count = kickCount;
    this.kickerPool.visible = kickCount > 0;
    if (kickCount > 0) this.kickerPool.instanceMatrix.needsUpdate = true;

    // 5. Obstáculos (`rock`, `buoy`, `surfer`).
    let rockCount = 0;
    let buoyCount = 0;
    let surferCount = 0;
    for (let i = 0; i < segmentData.hazards.length; i++) {
      const hz = segmentData.hazards[i]!;
      const w = Math.max(0.6, hz.rightX - hz.leftX);
      const d = Math.max(0.5, hz.depth);
      const midX = (hz.leftX + hz.rightX) * 0.5;
      const wy = hz.y - hz.s * slope;

      this.scratch.position.set(midX, wy, -hz.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);

      if (hz.kind === 'buoy') {
        if (buoyCount < BUOY_CAP) {
          this.scratch.scale.set(w * 0.85, Math.max(1.1, w * 0.9), d * 0.85);
          this.scratch.updateMatrix();
          this.buoyPool.setMatrixAt(buoyCount++, this.scratch.matrix);
        }
      } else if (hz.kind === 'surfer') {
        if (surferCount < SURFER_CAP) {
          this.scratch.rotation.set(-Math.atan(slope), midX < 0 ? 0.24 : -0.24, midX < 0 ? -0.14 : 0.14);
          this.scratch.scale.set(Math.max(0.95, w * 0.85), 1.05, Math.max(1, d * 0.9));
          this.scratch.updateMatrix();
          this.surferPool.setMatrixAt(surferCount++, this.scratch.matrix);
        }
      } else if (rockCount < ROCK_CAP) {
        this.scratch.scale.set(w, Math.max(0.9, w * 0.8), d);
        this.scratch.updateMatrix();
        this.rockPool.setMatrixAt(rockCount++, this.scratch.matrix);
      }

      if (contactCount < CONTACT_CAP) {
        this.scratch.position.set(midX, wy + 0.02, -hz.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(w * 1.25, 1, d * 1.25);
        this.scratch.updateMatrix();
        this.contactPool.setMatrixAt(contactCount++, this.scratch.matrix);
      }
    }
    this.rockPool.count = rockCount;
    this.rockPool.visible = rockCount > 0;
    if (rockCount > 0) this.rockPool.instanceMatrix.needsUpdate = true;

    this.buoyPool.count = buoyCount;
    this.buoyPool.visible = buoyCount > 0;
    if (buoyCount > 0) this.buoyPool.instanceMatrix.needsUpdate = true;

    this.surferPool.count = surferCount;
    this.surferPool.visible = surferCount > 0;
    if (surferCount > 0) this.surferPool.instanceMatrix.needsUpdate = true;

    this.contactPool.count = contactCount;
    this.contactPool.visible = contactCount > 0;
    if (contactCount > 0) this.contactPool.instanceMatrix.needsUpdate = true;

    // 6. Arcos indicadores de atalho secreto (`buoy arc`).
    let scCount = 0;
    if (segmentData.shortcutMarkers) {
      for (let i = 0; i < segmentData.shortcutMarkers.length && scCount < SHORTCUT_CAP; i++) {
        const sm = segmentData.shortcutMarkers[i]!;
        this.scratch.position.set(sm.x, sm.y - sm.s * slope, -sm.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(sm.width ?? 2.2, 1.1, 1);
        this.scratch.updateMatrix();
        this.shortcutPool.setMatrixAt(scCount++, this.scratch.matrix);
      }
    }
    this.shortcutPool.count = scCount;
    this.shortcutPool.visible = scCount > 0;
    if (scCount > 0) this.shortcutPool.instanceMatrix.needsUpdate = true;

    // 7. Coletáveis (Moedas, Flow Orbs, Overdrive Orbs).
    let nextCoins = 0;
    let nextOrbs = 0;
    let nextOverdrive = 0;
    for (let i = 0; i < segmentData.collectibles.length; i++) {
      const c = segmentData.collectibles[i]!;
      if (c.collected) continue;
      if (c.kind === 'overdrive_orb' || c.kind === 'boost_pickup') {
        if (nextOverdrive < OVERDRIVE_CAP) {
          this.overdriveX[nextOverdrive] = c.x;
          this.overdriveY[nextOverdrive] = c.y;
          this.overdriveS[nextOverdrive] = c.s;
          nextOverdrive++;
        }
      } else if (c.kind === 'flow_orb') {
        if (nextOrbs < ORB_CAP) {
          this.orbX[nextOrbs] = c.x;
          this.orbY[nextOrbs] = c.y;
          this.orbS[nextOrbs] = c.s;
          nextOrbs++;
        }
      } else if (nextCoins < COIN_CAP) {
        this.coinX[nextCoins] = c.x;
        this.coinY[nextCoins] = c.y;
        this.coinS[nextCoins] = c.s;
        nextCoins++;
      }
    }
    this.coinCount = nextCoins;
    this.orbCount = nextOrbs;
    this.overdriveCount = nextOverdrive;
    this.syncCollectibleInstances(0);
  }

  /** Dispara explosão de gotas cartoon no portal do píer "SPLASH!" (Skate -> Surf). */
  triggerSplash(): void {
    this.splashActive = true;
    this.splashTimer = 0;
    this.splashBurstPool.visible = true;
    this.splashBurstPool.count = SPLASH_BURST_CAP;

    const baseY = this.pierAnchorY - this.pierAnchorS * this.currentSlope + 0.6;
    const baseZ = -this.pierAnchorS;
    for (let i = 0; i < SPLASH_BURST_CAP; i++) {
      const ang = (i / SPLASH_BURST_CAP) * Math.PI * 2;
      const spread = 1.4 + (i % 3) * 0.85;
      this.splashPx[i] = Math.cos(ang) * 1.1;
      this.splashPy[i] = baseY + (i % 4) * 0.35;
      this.splashPz[i] = baseZ;
      this.splashVx[i] = Math.cos(ang) * spread * 3.8;
      this.splashVy[i] = 5.4 + (i % 5) * 1.4;
      this.splashVz[i] = Math.sin(ang) * spread * 2.2 - 5.5;
    }
  }

  resetSplash(): void {
    this.splashActive = false;
    this.splashTimer = 0;
    this.splashBurstPool.visible = false;
    this.splashBurstPool.count = 0;
  }

  private updateBackdropAndDroplets(scrollS: number): void {
    const safeScroll = Number.isFinite(scrollS) ? scrollS : 0;
    const baseY = -safeScroll * this.currentSlope;
    this.skyBackdrop.position.set(0, baseY + 19, -safeScroll - 110);
    this.oceanMesh.position.set(0, baseY, -safeScroll);

    // Spray contínuo de gotículas cartoon ao longo da arrebentação.
    for (let i = 0; i < DROPLET_CAP; i++) {
      const cycle = (this.animTime * 1.35 + this.dropPhase[i]!) % 1;
      const zOffset = (i / DROPLET_CAP) * 78 - 2;
      const worldS = safeScroll + zOffset;
      const xBase = this.dropLaneX[i]!;
      const yArc = Math.sin(cycle * Math.PI) * (0.9 + (i % 3) * 0.35);
      const scale = 0.55 + Math.sin(cycle * Math.PI) * 0.65;

      this.scratch.position.set(
        xBase + Math.sin(this.animTime * 2.6 + i) * 0.35,
        -worldS * this.currentSlope + 0.15 + yArc,
        -worldS,
      );
      this.scratch.rotation.set(cycle * 2.4, i * 0.5, (i % 2 === 0 ? 1 : -1) * cycle * 1.8);
      this.scratch.scale.setScalar(scale);
      this.scratch.updateMatrix();
      this.dropletPool.setMatrixAt(i, this.scratch.matrix);
    }
    this.dropletPool.count = DROPLET_CAP;
    this.dropletPool.visible = true;
    this.dropletPool.instanceMatrix.needsUpdate = true;
  }

  private syncCollectibleInstances(scrollS: number): void {
    const safeScroll = Number.isFinite(scrollS) ? scrollS : 0;

    let visibleCoins = 0;
    for (let i = 0; i < this.coinCount; i++) {
      const cs = this.coinS[i]!;
      const rel = cs - safeScroll;
      if (rel < -4 || rel > 105) continue;
      const bob = Math.sin(this.animTime * 4.6 + cs * 0.35) * 0.1;
      this.scratch.position.set(this.coinX[i]!, this.coinY[i]! - cs * this.currentSlope + bob, -cs);
      this.scratch.rotation.set(0, this.animTime * 3.1 + cs * 0.25, 0);
      this.scratch.scale.setScalar(1);
      this.scratch.updateMatrix();
      this.coinPool.setMatrixAt(visibleCoins++, this.scratch.matrix);
    }
    this.coinPool.count = visibleCoins;
    this.coinPool.visible = visibleCoins > 0;
    if (visibleCoins > 0) this.coinPool.instanceMatrix.needsUpdate = true;

    let visibleOrbs = 0;
    for (let i = 0; i < this.orbCount; i++) {
      const os = this.orbS[i]!;
      const rel = os - safeScroll;
      if (rel < -4 || rel > 105) continue;
      const bob = Math.sin(this.animTime * 5.2 + os * 0.5) * 0.13;
      this.scratch.position.set(this.orbX[i]!, this.orbY[i]! - os * this.currentSlope + bob, -os);
      this.scratch.rotation.set(0, this.animTime * 4.4, 0);
      this.scratch.scale.setScalar(1 + Math.sin(this.animTime * 6) * 0.08);
      this.scratch.updateMatrix();
      this.orbPool.setMatrixAt(visibleOrbs++, this.scratch.matrix);
    }
    this.orbPool.count = visibleOrbs;
    this.orbPool.visible = visibleOrbs > 0;
    if (visibleOrbs > 0) this.orbPool.instanceMatrix.needsUpdate = true;

    let visibleOverdrive = 0;
    for (let i = 0; i < this.overdriveCount; i++) {
      const ds = this.overdriveS[i]!;
      const rel = ds - safeScroll;
      if (rel < -4 || rel > 105) continue;
      const bob = Math.sin(this.animTime * 6.4 + ds * 0.4) * 0.16;
      this.scratch.position.set(this.overdriveX[i]!, this.overdriveY[i]! - ds * this.currentSlope + bob, -ds);
      this.scratch.rotation.set(this.animTime * 2.1, this.animTime * 5.0, 0);
      this.scratch.scale.setScalar(1.05 + Math.sin(this.animTime * 8) * 0.12);
      this.scratch.updateMatrix();
      this.overdrivePool.setMatrixAt(visibleOverdrive++, this.scratch.matrix);
    }
    this.overdrivePool.count = visibleOverdrive;
    this.overdrivePool.visible = visibleOverdrive > 0;
    if (visibleOverdrive > 0) this.overdrivePool.instanceMatrix.needsUpdate = true;
  }

  update(scrollS: number, dt: number): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.animTime += step;

    this.updateBackdropAndDroplets(scrollS);
    this.syncCollectibleInstances(scrollS);

    this.glowMaterial.emissiveIntensity = 0.48 + Math.sin(this.animTime * 6.2) * 0.2;

    if (this.splashActive) {
      this.splashTimer += step;
      if (this.splashTimer > 1.8) {
        this.splashBurstPool.visible = false;
        this.splashActive = false;
      } else {
        for (let i = 0; i < SPLASH_BURST_CAP; i++) {
          this.splashVy[i] = this.splashVy[i]! - 17 * step;
          this.splashPx[i] = this.splashPx[i]! + this.splashVx[i]! * step;
          this.splashPy[i] = this.splashPy[i]! + this.splashVy[i]! * step;
          this.splashPz[i] = this.splashPz[i]! + this.splashVz[i]! * step;

          this.scratch.position.set(this.splashPx[i]!, this.splashPy[i]!, this.splashPz[i]!);
          this.scratch.rotation.set(this.animTime * 5 + i, this.animTime * 3.5, 0);
          this.scratch.scale.setScalar(Math.max(0.25, 1.15 - this.splashTimer * 0.55));
          this.scratch.updateMatrix();
          this.splashBurstPool.setMatrixAt(i, this.scratch.matrix);
        }
        this.splashBurstPool.instanceMatrix.needsUpdate = true;
      }
    }
  }

  getDrawCallCount(): number {
    if (!this.root.visible) return 0;
    let dc = 0;
    for (let i = 0; i < this.allMeshes.length; i++) {
      const m = this.allMeshes[i]!;
      if (!m.visible) continue;
      if (m instanceof T.InstancedMesh && m.count === 0) continue;
      dc++;
    }
    return dc;
  }

  getTriangleCount(): number {
    if (!this.root.visible) return 0;
    let total = 0;
    for (let i = 0; i < this.allMeshes.length; i++) {
      const m = this.allMeshes[i]!;
      if (!m.visible) continue;
      const base = this.baseTriangles.get(m) ?? 0;
      if (m instanceof T.InstancedMesh) {
        total += base * m.count;
      } else {
        total += base;
      }
    }
    return total;
  }

  dispose(): void {
    this.root.parent?.remove(this.root);
    for (let i = 0; i < this.allGeometries.length; i++) {
      this.allGeometries[i]!.dispose();
    }
    this.skyTexture.dispose();
    this.material.dispose();
    this.glowMaterial.dispose();
    if (this.shadowMaterial.alphaMap) {
      this.shadowMaterial.alphaMap.dispose();
    }
    this.shadowMaterial.dispose();
    this.skyMaterial.dispose();
    this.ownedMaps?.dispose();
  }
}
