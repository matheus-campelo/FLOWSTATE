import * as T from 'three';
import { Batch, chalk, ink, sun, teal } from './arara-mesh';
import { SurfaceMaps, contactShadow } from './surface-maps';

/**
 * Paleta oficial da Zona 2 (Skate — Ladeira & Orla Urbana) segundo a Art Bible:
 * pôr do sol rosa/laranja em bandas, amarelo sol, magenta, turquesa,
 * sombras roxas (nunca preto puro) e silhuetas de palmeiras.
 */
export const SKATE_PALETTE = {
  skyZenith: 0x2d1854,
  skyMagenta: 0x62267a,
  skyPink: 0x9e3a82,
  skyCoral: 0xf67258,
  skyHorizon: 0xffc845,
  sunDisc: 0xffe468,
  fogColor: 0xd96b78,
  sunLightColor: 0xffce84,
  hemisphereSkyColor: 0xff9b78,
  /** Preenchimento de sombra roxo (nunca preto puro). */
  hemisphereGroundColor: 0x5c2a7e,
  shadowTint: 0x3b1957,
  boardwalkDeck: 0xf4bc72,
  boardwalkPlank: 0xe29156,
  boardwalkCurb: 0xb95f56,
  boardwalkTrim: 0xfff0cc,
  turquoiseRail: 0x00ead8,
  sunYellowRail: 0xffd62e,
  halfpipeWall: 0xc9357e,
  halfpipeCoping: 0x00ead8,
  kickerRamp: 0xf9a43f,
  kickerStripe: 0xff3b7d,
  palmSilhouette: 0x281544,
  hillsideFar: 0x572268,
  hillsideNear: 0x3a1850,
  oceanDeep: 0x1e5c8e,
  oceanSurface: 0x00b8c9,
  oceanFoam: 0xffc299,
  crashBillboardBg: 0xff3f6c,
  crashBillboardBorder: 0xffdc2e,
  crashBillboardText: 0xfff6d6,
} as const;

export interface SkatePlatformData {
  readonly fromS: number;
  readonly toS: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly startY: number;
  readonly endY: number;
  readonly kind?: 'boardwalk' | 'bridge' | 'pier';
}

export interface SkateRailData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly height?: number;
  readonly kind?: 'turquoise' | 'sun_yellow';
}

export interface SkateRampData {
  readonly s: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly length: number;
  readonly startY: number;
  readonly endY: number;
  readonly kind?: 'kicker' | 'halfpipe_wall';
}

export interface SkateHazardData {
  readonly s: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly depth: number;
  readonly y: number;
  readonly kind: string;
}

export interface SkateCollectibleData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly kind: 'coin' | 'flow_orb';
  readonly collected?: boolean;
}

export interface SkateSegmentData {
  readonly segmentStartS: number;
  readonly segmentLength: number;
  readonly slope?: number;
  readonly platforms: readonly SkatePlatformData[];
  readonly rails: readonly SkateRailData[];
  readonly ramps: readonly SkateRampData[];
  readonly hazards: readonly SkateHazardData[];
  readonly collectibles: readonly SkateCollectibleData[];
  readonly billboardS?: number;
  readonly billboardY?: number;
}

const BOARDWALK_CAP = 32;
const FLOW_LINE_CAP = 64;
const PALM_CAP = 32;
const RAIL_TURQUOISE_CAP = 24;
const RAIL_YELLOW_CAP = 24;
const HALFPIPE_CAP = 16;
const KICKER_CAP = 24;
const HAZARD_CAP = 32;
const COIN_CAP = 96;
const ORB_CAP = 32;
const CONTACT_CAP = 48;
const SHARD_CAP = 16;

const PALM_SPACING_M = 14;
const SKY_BANDS: readonly number[] = [
  SKATE_PALETTE.skyHorizon,
  SKATE_PALETTE.skyCoral,
  SKATE_PALETTE.skyPink,
  SKATE_PALETTE.skyMagenta,
  SKATE_PALETTE.skyZenith,
];

function createBandedSunsetTexture(): T.DataTexture {
  const width = 4;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  const cA = new T.Color();
  const cB = new T.Color();
  const cOut = new T.Color();
  const steppedBands = 9;

  for (let y = 0; y < height; y++) {
    // Quantiza em 9 degraus suaves para preservar bandas estilo Hi-Fi Rush sem faixa vermelha dura.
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
 * Cenário completo da Zona 2 (Skate — Orla & Ladeira ao Pôr do Sol).
 * Totalmente baseado em pools `InstancedMesh`, desacoplado de `skate-course.ts`,
 * dentro do orçamento estrito `<= 42 DC` e `<= 60k` triângulos, com zero alocação em `update()` e `syncSegment()`.
 */
export class SkateScenery {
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
  private readonly hillsideMesh: T.Mesh;
  private readonly billboardFrame: T.Mesh;

  private readonly boardwalkPool: T.InstancedMesh;
  private readonly flowLinePool: T.InstancedMesh;
  private readonly palmPool: T.InstancedMesh;
  private readonly turquoiseRailPool: T.InstancedMesh;
  private readonly yellowRailPool: T.InstancedMesh;
  private readonly halfpipePool: T.InstancedMesh;
  private readonly kickerPool: T.InstancedMesh;
  private readonly hazardPool: T.InstancedMesh;
  private readonly coinPool: T.InstancedMesh;
  private readonly orbPool: T.InstancedMesh;
  private readonly contactPool: T.InstancedMesh;
  private readonly shardPool: T.InstancedMesh;

  private readonly allMeshes: T.Mesh[] = [];
  private readonly allGeometries: T.BufferGeometry[] = [];
  private readonly baseTriangles = new Map<T.Object3D, number>();

  // Estado pre-alocado para coletáveis animados em update().
  private coinCount = 0;
  private readonly coinX = new Float32Array(COIN_CAP);
  private readonly coinY = new Float32Array(COIN_CAP);
  private readonly coinS = new Float32Array(COIN_CAP);

  private orbCount = 0;
  private readonly orbX = new Float32Array(ORB_CAP);
  private readonly orbY = new Float32Array(ORB_CAP);
  private readonly orbS = new Float32Array(ORB_CAP);

  // Estado do outdoor quebrável "CRASH!" no portal Parkour -> Skate.
  private billboardAnchorS = 18;
  private billboardAnchorY = 0;
  private billboardBroken = false;
  private billboardTimer = 0;
  private readonly shardPx = new Float32Array(SHARD_CAP);
  private readonly shardPy = new Float32Array(SHARD_CAP);
  private readonly shardPz = new Float32Array(SHARD_CAP);
  private readonly shardVx = new Float32Array(SHARD_CAP);
  private readonly shardVy = new Float32Array(SHARD_CAP);
  private readonly shardVz = new Float32Array(SHARD_CAP);
  private readonly shardRx = new Float32Array(SHARD_CAP);
  private readonly shardRy = new Float32Array(SHARD_CAP);
  private readonly shardRz = new Float32Array(SHARD_CAP);

  private currentSlope = 0.04;
  private animTime = 0;
  private prewarmed = false;

  private readonly scratch = new T.Object3D();

  constructor(maps?: SurfaceMaps) {
    this.ownedMaps = maps ? null : new SurfaceMaps();
    this.maps = maps ?? this.ownedMaps!;
    this.skyTexture = createBandedSunsetTexture();

    this.material = this.maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
      }),
      0.24,
      false,
    );

    this.glowMaterial = this.maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        emissive: new T.Color(SKATE_PALETTE.sunDisc),
        emissiveIntensity: 0.45,
      }),
      0.14,
      true,
    );

    this.shadowMaterial = contactShadow();
    this.shadowMaterial.color.setHex(SKATE_PALETTE.shadowTint);
    this.shadowMaterial.opacity = 0.52;

    this.skyMaterial = new T.MeshBasicMaterial({
      map: this.skyTexture,
      side: T.FrontSide,
      depthWrite: false,
      fog: false,
    });

    // 1. Céu em bandas + disco solar estilizado + horizonte oceânico + encosta costeira.
    const skyGeo = new T.PlaneGeometry(240, 90);
    this.skyBackdrop = new T.Mesh(skyGeo, this.skyMaterial);
    this.skyBackdrop.position.set(0, 18, -110);
    this.skyBackdrop.frustumCulled = false;
    this.registerMesh(this.skyBackdrop, skyGeo);

    const oceanGeo = buildBatchGeometry((b) => {
      // Faixa oceânica à direita/horizonte e brilho dourado do pôr do sol.
      b.quad([10, -11.5, -20], [130, -11.5, -20], [130, -11.5, 160], [10, -11.5, 160], SKATE_PALETTE.oceanDeep, 0.9);
      b.quad([7.8, -11.44, -20], [15, -11.44, -20], [15, -11.44, 160], [7.8, -11.44, 160], SKATE_PALETTE.oceanSurface, 1);
      b.quad([7.4, -11.4, -20], [8.2, -11.4, -20], [8.2, -11.4, 160], [7.4, -11.4, 160], SKATE_PALETTE.oceanFoam, 1);
    });
    this.oceanMesh = new T.Mesh(oceanGeo, this.material);
    this.oceanMesh.frustumCulled = false;
    this.registerMesh(this.oceanMesh, oceanGeo);

    const hillGeo = buildBatchGeometry((b) => {
      // Encosta costeira à esquerda (lado da ladeira) + sol baixo no fundo.
      b.ridge(
        [
          [-46, -12, 130],
          [-34, 6, 110],
          [-24, 14, 90],
          [-18, 9, 65],
          [-26, 16, 40],
          [-38, 7, 15],
          [-50, -12, -10],
        ],
        -16,
        SKATE_PALETTE.hillsideFar,
        12,
      );
      b.ridge(
        [
          [-30, -12, 120],
          [-20, 3, 95],
          [-15, 7, 70],
          [-14, 4, 45],
          [-18, 8, 20],
          [-28, -12, -5],
        ],
        -16,
        SKATE_PALETTE.hillsideNear,
        8,
      );
      b.pole([24, 13, 128], [24, 13, 131], 9.5, SKATE_PALETTE.sunDisc, 9.5, 16);
    });
    this.hillsideMesh = new T.Mesh(hillGeo, this.glowMaterial);
    this.hillsideMesh.frustumCulled = false;
    this.registerMesh(this.hillsideMesh, hillGeo);

    // 2. Pools de pista, corrimãos, quarter-pipes, rampas e palmeiras.
    const boardwalkGeo = buildBatchGeometry((b) => {
      b.box(0, -0.25, 0, 1, 0.5, 1, SKATE_PALETTE.boardwalkDeck);
      b.box(0, -0.02, 0, 0.96, 0.05, 0.92, SKATE_PALETTE.boardwalkPlank);
      // Guias laterais do calçadão
      b.box(-0.5, 0.08, 0, 0.06, 0.16, 1, SKATE_PALETTE.boardwalkCurb);
      b.box(0.5, 0.08, 0, 0.06, 0.16, 1, SKATE_PALETTE.boardwalkCurb);
      // Pilares de pier sob a orla
      b.box(-0.42, -3.4, 0, 0.06, 6.2, 0.08, SKATE_PALETTE.boardwalkCurb);
      b.box(0.42, -3.4, 0, 0.06, 6.2, 0.08, SKATE_PALETTE.boardwalkCurb);
    });
    this.boardwalkPool = this.createPool(boardwalkGeo, this.material, BOARDWALK_CAP, true, true);

    const flowGeo = buildBatchGeometry((b) => {
      b.box(0, 0.015, 0, 0.42, 0.03, 1, SKATE_PALETTE.turquoiseRail);
      b.box(-0.28, 0.015, 0, 0.09, 0.03, 1, SKATE_PALETTE.sunYellowRail);
      b.box(0.28, 0.015, 0, 0.09, 0.03, 1, SKATE_PALETTE.sunYellowRail);
    });
    this.flowLinePool = this.createPool(flowGeo, this.glowMaterial, FLOW_LINE_CAP, false, false);

    const palmGeo = buildBatchGeometry((b) => {
      // Tronco inclinado + copa gráfica em silhueta roxa escura
      b.pole([0, 0, 0], [0.45, 3.6, 0], 0.24, SKATE_PALETTE.palmSilhouette, 0.14, 6);
      b.pole([0.45, 3.6, 0], [0.75, 6.4, 0], 0.14, SKATE_PALETTE.palmSilhouette, 0.09, 6);
      const topX = 0.75;
      const topY = 6.4;
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        b.quad(
          [topX, topY, 0],
          [topX + dx * 1.4 - dz * 0.28, topY + 0.7, dz * 1.4 + dx * 0.28],
          [topX + dx * 2.9, topY - 0.85, dz * 2.9],
          [topX + dx * 1.4 + dz * 0.28, topY + 0.7, dz * 1.4 - dx * 0.28],
          SKATE_PALETTE.palmSilhouette,
          1,
        );
      }
    });
    this.palmPool = this.createPool(palmGeo, this.material, PALM_CAP, false, false);

    const turquoiseRailGeo = buildBatchGeometry((b) => {
      b.pole([0, 1, -0.5], [0, 1, 0.5], 0.085, SKATE_PALETTE.turquoiseRail, 0.085, 8);
      b.box(0, 1.06, 0, 0.11, 0.04, 1, chalk);
      for (const pz of [-0.42, 0.42]) {
        b.pole([0, 0, pz], [0, 1, pz], 0.055, ink, 0.055, 6);
        b.box(0, 0.04, pz, 0.26, 0.08, 0.22, ink);
      }
    });
    this.turquoiseRailPool = this.createPool(turquoiseRailGeo, this.glowMaterial, RAIL_TURQUOISE_CAP, true, true);

    const yellowRailGeo = buildBatchGeometry((b) => {
      b.pole([0, 1, -0.5], [0, 1, 0.5], 0.085, SKATE_PALETTE.sunYellowRail, 0.085, 8);
      b.box(0, 1.06, 0, 0.11, 0.04, 1, chalk);
      for (const pz of [-0.42, 0.42]) {
        b.pole([0, 0, pz], [0, 1, pz], 0.055, ink, 0.055, 6);
        b.box(0, 0.04, pz, 0.26, 0.08, 0.22, ink);
      }
    });
    this.yellowRailPool = this.createPool(yellowRailGeo, this.glowMaterial, RAIL_YELLOW_CAP, true, true);

    const halfpipeGeo = buildBatchGeometry((b) => {
      // Quarter-pipe estilizado: base curva em 4 degraus + coping turquesa brilhante + faixa magenta.
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const x0 = -0.5 + t0 * 1.0;
        const x1 = -0.5 + t1 * 1.0;
        const y0 = t0 * t0 * 1.0;
        const y1 = t1 * t1 * 1.0;
        b.quad([x0, y0, -0.5], [x1, y1, -0.5], [x1, y1, 0.5], [x0, y0, 0.5], SKATE_PALETTE.halfpipeWall, 0.95);
        b.quad([x0, 0, -0.5], [x1, 0, -0.5], [x1, y1, -0.5], [x0, y0, -0.5], ink, 0.72);
      }
      b.box(0.5, 1.0, 0, 0.12, 0.12, 1.02, SKATE_PALETTE.halfpipeCoping);
      b.box(0.52, 0.5, 0, 0.08, 1.0, 1.0, ink);
    });
    this.halfpipePool = this.createPool(halfpipeGeo, this.material, HALFPIPE_CAP, true, true);

    const kickerGeo = buildBatchGeometry((b) => {
      // Rampa inclinada unitária [y: 0 -> 1, z: -0.5 -> +0.5] com listras de impulso.
      b.quad([-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], SKATE_PALETTE.kickerRamp, 1);
      b.quad([-0.38, 0.04, -0.45], [0.38, 0.04, -0.45], [0.38, 0.98, 0.45], [-0.38, 0.98, 0.45], SKATE_PALETTE.kickerStripe, 1);
      b.quad([-0.14, 0.06, -0.44], [0.14, 0.06, -0.44], [0.14, 1.0, 0.44], [-0.14, 1.0, 0.44], teal, 1);
      b.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], ink, 0.65);
      b.quad([-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0.5], [-0.5, 0, -0.5], SKATE_PALETTE.boardwalkCurb, 0.8);
      b.quad([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, 0.5], [0.5, 1, 0.5], SKATE_PALETTE.boardwalkCurb, 0.5);
    });
    this.kickerPool = this.createPool(kickerGeo, this.material, KICKER_CAP, true, true);

    const hazardGeo = buildBatchGeometry((b) => {
      // Barreira urbana de skate com faixas de alerta magenta/amarelo.
      b.box(0, 0.5, 0, 1, 1, 1, SKATE_PALETTE.crashBillboardBg);
      b.box(0, 0.88, 0, 1.04, 0.18, 1.04, ink);
      b.box(0, 0.5, -0.51, 0.82, 0.28, 0.04, SKATE_PALETTE.sunYellowRail);
    });
    this.hazardPool = this.createPool(hazardGeo, this.material, HAZARD_CAP, true, true);

    const coinGeo = buildBatchGeometry((b) => {
      b.pole([0, 0, -0.055], [0, 0, 0.055], 0.34, sun, 0.34, 10);
      b.pole([0, 0, -0.07], [0, 0, 0.07], 0.18, chalk, 0.18, 8);
    });
    this.coinPool = this.createPool(coinGeo, this.glowMaterial, COIN_CAP, false, false);

    const orbGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.4, 0], [0, 0.02, 0], 0.02, SKATE_PALETTE.turquoiseRail, 0.34, 6);
      b.pole([0, 0.02, 0], [0, 0.44, 0], 0.34, SKATE_PALETTE.crashBillboardBg, 0.02, 6);
    });
    this.orbPool = this.createPool(orbGeo, this.glowMaterial, ORB_CAP, false, false);

    const contactGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5);
    this.contactPool = this.createPool(contactGeo, this.shadowMaterial, CONTACT_CAP, false, false);

    // 3. Portal quebrável "CRASH!" (Parkour -> Skate).
    const billboardGeo = buildBatchGeometry((b) => {
      for (const kx of [-1, 1]) {
        b.box(kx * 3.4, 2.2, 0, 0.35, 4.4, 0.35, ink);
      }
      b.box(0, 4.25, 0, 7.2, 0.42, 0.42, SKATE_PALETTE.crashBillboardBorder);
      b.box(0, 2.55, 0, 6.2, 2.1, 0.16, SKATE_PALETTE.crashBillboardBg);
      b.box(0, 2.55, -0.1, 5.7, 1.65, 0.05, SKATE_PALETTE.crashBillboardBorder);
      // Blocos gráficos estilizando o impacto "CRASH!" no centro do painel.
      for (let i = -2; i <= 2; i++) {
        b.box(i * 1.0, 2.55 + (i % 2 === 0 ? 0.12 : -0.12), -0.14, 0.72, 0.95, 0.06, SKATE_PALETTE.crashBillboardText);
      }
    });
    this.billboardFrame = new T.Mesh(billboardGeo, this.glowMaterial);
    this.billboardFrame.castShadow = true;
    this.registerMesh(this.billboardFrame, billboardGeo);

    const shardGeo = buildBatchGeometry((b) => {
      b.box(0, 0, 0, 0.75, 0.42, 0.12, SKATE_PALETTE.crashBillboardBg);
      b.box(0, 0, -0.07, 0.58, 0.24, 0.04, SKATE_PALETTE.crashBillboardBorder);
    });
    this.shardPool = this.createPool(shardGeo, this.glowMaterial, SHARD_CAP, false, false);
    this.shardPool.visible = false;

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

  /** Pré-aquece matrizes e palmeiras/cenário para evitar hitch na transição Parkour -> Skate. */
  prewarm(): void {
    if (this.prewarmed) return;
    this.prewarmed = true;
    this.updateBackdropAndPalms(0);
    this.billboardFrame.position.set(0, this.billboardAnchorY - this.billboardAnchorS * this.currentSlope, -this.billboardAnchorS);
    this.billboardFrame.visible = true;
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  /**
   * Sincroniza geometria instanciada a partir de arrays planos (sem acoplamento com `skate-course.ts`
   * e sem alocações por frame).
   */
  syncSegment(segmentData: SkateSegmentData): void {
    const slope = segmentData.slope ?? this.currentSlope;
    this.currentSlope = slope;

    if (typeof segmentData.billboardS === 'number') {
      this.billboardAnchorS = segmentData.billboardS;
      this.billboardAnchorY = segmentData.billboardY ?? 0;
      if (!this.billboardBroken) {
        this.billboardFrame.position.set(
          0,
          this.billboardAnchorY - this.billboardAnchorS * slope,
          -this.billboardAnchorS,
        );
        this.billboardFrame.visible = true;
      }
    }

    // 1. Plataformas de calçadão + faixas de fluxo turquesa/ouro.
    let bwCount = 0;
    let flowCount = 0;
    const platforms = segmentData.platforms;
    for (let i = 0; i < platforms.length && bwCount < BOARDWALK_CAP; i++) {
      const p = platforms[i]!;
      const len = Math.max(0.5, p.toS - p.fromS);
      const width = Math.max(1, p.rightX - p.leftX);
      const midS = (p.fromS + p.toS) * 0.5;
      const midX = (p.leftX + p.rightX) * 0.5;
      const midY = (p.startY + p.endY) * 0.5 - midS * slope;
      const pitch = Math.atan2(p.endY - p.startY - len * slope, len);

      this.scratch.position.set(midX, midY, -midS);
      this.scratch.rotation.set(pitch, 0, 0);
      this.scratch.scale.set(width, 1, len);
      this.scratch.updateMatrix();
      this.boardwalkPool.setMatrixAt(bwCount++, this.scratch.matrix);

      if (flowCount < FLOW_LINE_CAP) {
        this.scratch.position.set(midX, midY + 0.015, -midS);
        this.scratch.rotation.set(pitch, 0, 0);
        this.scratch.scale.set(Math.min(2.6, width * 0.42), 1, len);
        this.scratch.updateMatrix();
        this.flowLinePool.setMatrixAt(flowCount++, this.scratch.matrix);
      }
    }
    this.boardwalkPool.count = bwCount;
    this.boardwalkPool.visible = bwCount > 0;
    if (bwCount > 0) this.boardwalkPool.instanceMatrix.needsUpdate = true;

    this.flowLinePool.count = flowCount;
    this.flowLinePool.visible = flowCount > 0;
    if (flowCount > 0) this.flowLinePool.instanceMatrix.needsUpdate = true;

    // 2. Corrimãos turquesa e amarelo-sol.
    let turqCount = 0;
    let yellCount = 0;
    let contactCount = 0;
    const rails = segmentData.rails;
    for (let i = 0; i < rails.length; i++) {
      const r = rails[i]!;
      const railH = r.height ?? 0.78;
      const wy = r.y - r.s * slope;
      this.scratch.position.set(r.x, wy, -r.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(1, railH, Math.max(1, r.length));
      this.scratch.updateMatrix();

      if (r.kind === 'sun_yellow') {
        if (yellCount < RAIL_YELLOW_CAP) {
          this.yellowRailPool.setMatrixAt(yellCount++, this.scratch.matrix);
        }
      } else if (turqCount < RAIL_TURQUOISE_CAP) {
        this.turquoiseRailPool.setMatrixAt(turqCount++, this.scratch.matrix);
      }

      if (contactCount < CONTACT_CAP) {
        this.scratch.position.set(r.x, wy + 0.02, -r.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(0.75, 1, Math.max(1, r.length));
        this.scratch.updateMatrix();
        this.contactPool.setMatrixAt(contactCount++, this.scratch.matrix);
      }
    }
    this.turquoiseRailPool.count = turqCount;
    this.turquoiseRailPool.visible = turqCount > 0;
    if (turqCount > 0) this.turquoiseRailPool.instanceMatrix.needsUpdate = true;

    this.yellowRailPool.count = yellCount;
    this.yellowRailPool.visible = yellCount > 0;
    if (yellCount > 0) this.yellowRailPool.instanceMatrix.needsUpdate = true;

    // 3. Quarter-pipes (halfpipe_wall) e rampas kicker.
    let hpCount = 0;
    let kickerCount = 0;
    const ramps = segmentData.ramps;
    for (let i = 0; i < ramps.length; i++) {
      const ramp = ramps[i]!;
      const len = Math.max(1, ramp.length);
      const w = Math.max(0.8, ramp.rightX - ramp.leftX);
      const h = Math.max(0.6, ramp.endY - ramp.startY);
      const midX = (ramp.leftX + ramp.rightX) * 0.5;
      const wy = ramp.startY - ramp.s * slope;

      if (ramp.kind === 'halfpipe_wall') {
        if (hpCount < HALFPIPE_CAP) {
          const mirrorX = midX < 0 ? -1 : 1;
          this.scratch.position.set(midX, wy, -ramp.s);
          this.scratch.rotation.set(-Math.atan(slope), 0, 0);
          this.scratch.scale.set(w * mirrorX, h, len);
          this.scratch.updateMatrix();
          this.halfpipePool.setMatrixAt(hpCount++, this.scratch.matrix);
        }
      } else if (kickerCount < KICKER_CAP) {
        this.scratch.position.set(midX, wy, -ramp.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(w, h, len);
        this.scratch.updateMatrix();
        this.kickerPool.setMatrixAt(kickerCount++, this.scratch.matrix);
      }
    }
    this.halfpipePool.count = hpCount;
    this.halfpipePool.visible = hpCount > 0;
    if (hpCount > 0) this.halfpipePool.instanceMatrix.needsUpdate = true;

    this.kickerPool.count = kickerCount;
    this.kickerPool.visible = kickerCount > 0;
    if (kickerCount > 0) this.kickerPool.instanceMatrix.needsUpdate = true;

    // 4. Obstáculos de pista + sombras de contato.
    let hazCount = 0;
    const hazards = segmentData.hazards;
    for (let i = 0; i < hazards.length && hazCount < HAZARD_CAP; i++) {
      const hz = hazards[i]!;
      const w = Math.max(0.5, hz.rightX - hz.leftX);
      const d = Math.max(0.4, hz.depth);
      const midX = (hz.leftX + hz.rightX) * 0.5;
      const wy = hz.y - hz.s * slope;
      const h = hz.kind === 'high_beam' || hz.kind === 'pipe' ? 1.8 : 1.05;

      this.scratch.position.set(midX, wy, -hz.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(w, h, d);
      this.scratch.updateMatrix();
      this.hazardPool.setMatrixAt(hazCount++, this.scratch.matrix);

      if (contactCount < CONTACT_CAP) {
        this.scratch.position.set(midX, wy + 0.02, -hz.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(w * 1.25, 1, d * 1.35);
        this.scratch.updateMatrix();
        this.contactPool.setMatrixAt(contactCount++, this.scratch.matrix);
      }
    }
    this.hazardPool.count = hazCount;
    this.hazardPool.visible = hazCount > 0;
    if (hazCount > 0) this.hazardPool.instanceMatrix.needsUpdate = true;

    this.contactPool.count = contactCount;
    this.contactPool.visible = contactCount > 0;
    if (contactCount > 0) this.contactPool.instanceMatrix.needsUpdate = true;

    // 5. Cache zero-GC dos coletáveis para animação contínua no update().
    let nextCoins = 0;
    let nextOrbs = 0;
    const collectibles = segmentData.collectibles;
    for (let i = 0; i < collectibles.length; i++) {
      const c = collectibles[i]!;
      if (c.collected) continue;
      if (c.kind === 'flow_orb') {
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
    this.syncCollectibleInstances(0);
  }

  /** Estilhaça o outdoor "CRASH!" na transição Parkour -> Skate. */
  triggerCrashBillboard(): void {
    this.billboardBroken = true;
    this.billboardTimer = 0;
    this.billboardFrame.visible = false;
    this.shardPool.visible = true;
    this.shardPool.count = SHARD_CAP;

    const baseY = this.billboardAnchorY - this.billboardAnchorS * this.currentSlope + 2.5;
    const baseZ = -this.billboardAnchorS;
    for (let i = 0; i < SHARD_CAP; i++) {
      const col = (i % 4) - 1.5;
      const row = Math.floor(i / 4) - 1.5;
      this.shardPx[i] = col * 1.4;
      this.shardPy[i] = baseY + row * 0.5;
      this.shardPz[i] = baseZ;
      this.shardVx[i] = col * 4.5 + ((i % 2 === 0 ? 1 : -1) * 1.8);
      this.shardVy[i] = 4.2 + row * 2.1 + (i % 3) * 1.1;
      this.shardVz[i] = -7.5 - (i % 4) * 2.2;
      this.shardRx[i] = 0;
      this.shardRy[i] = 0;
      this.shardRz[i] = 0;
    }
  }

  resetCrashBillboard(): void {
    this.billboardBroken = false;
    this.billboardTimer = 0;
    this.billboardFrame.visible = true;
    this.shardPool.visible = false;
    this.shardPool.count = 0;
  }

  private updateBackdropAndPalms(scrollS: number): void {
    const baseY = -scrollS * this.currentSlope;
    this.skyBackdrop.position.set(0, baseY + 18, -scrollS - 110);
    this.oceanMesh.position.set(0, baseY, -scrollS);
    this.hillsideMesh.position.set(0, baseY, -scrollS);

    // Palmeiras em silhueta nos dois lados do calçadão (1 DC via InstancedMesh).
    const firstPalmSlot = Math.floor((scrollS - 12) / PALM_SPACING_M);
    let pCount = 0;
    for (let slot = 0; slot < PALM_CAP / 2; slot++) {
      const idx = firstPalmSlot + slot;
      const s = idx * PALM_SPACING_M;
      const y = -s * this.currentSlope;

      if (pCount < PALM_CAP) {
        const leftJitter = ((idx * 37) & 3) * 0.45;
        this.scratch.position.set(-7.6 - leftJitter, y - 0.3, -s);
        this.scratch.rotation.set(0, (idx % 5) * 0.6, 0.06);
        this.scratch.scale.setScalar(0.92 + (idx & 1) * 0.14);
        this.scratch.updateMatrix();
        this.palmPool.setMatrixAt(pCount++, this.scratch.matrix);
      }

      if (pCount < PALM_CAP) {
        const rightJitter = ((idx * 53) & 3) * 0.5;
        this.scratch.position.set(7.8 + rightJitter, y - 0.5, -s - PALM_SPACING_M * 0.5);
        this.scratch.rotation.set(0, Math.PI + (idx % 4) * 0.5, -0.05);
        this.scratch.scale.setScalar(0.88 + ((idx + 1) & 1) * 0.16);
        this.scratch.updateMatrix();
        this.palmPool.setMatrixAt(pCount++, this.scratch.matrix);
      }
    }
    this.palmPool.count = pCount;
    this.palmPool.visible = pCount > 0;
    if (pCount > 0) this.palmPool.instanceMatrix.needsUpdate = true;
  }

  private syncCollectibleInstances(scrollS: number): void {
    let visibleCoins = 0;
    for (let i = 0; i < this.coinCount; i++) {
      const cs = this.coinS[i]!;
      const rel = cs - scrollS;
      if (rel < -4 || rel > 105) continue;
      const bob = Math.sin(this.animTime * 4.4 + cs * 0.35) * 0.09;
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
      const rel = os - scrollS;
      if (rel < -4 || rel > 105) continue;
      const bob = Math.sin(this.animTime * 5.2 + os * 0.5) * 0.12;
      this.scratch.position.set(this.orbX[i]!, this.orbY[i]! - os * this.currentSlope + bob, -os);
      this.scratch.rotation.set(0, this.animTime * 4.2, 0);
      this.scratch.scale.setScalar(1 + Math.sin(this.animTime * 6) * 0.08);
      this.scratch.updateMatrix();
      this.orbPool.setMatrixAt(visibleOrbs++, this.scratch.matrix);
    }
    this.orbPool.count = visibleOrbs;
    this.orbPool.visible = visibleOrbs > 0;
    if (visibleOrbs > 0) this.orbPool.instanceMatrix.needsUpdate = true;
  }

  /**
   * Atualiza paralaxe costeira, pulso luminoso, coletáveis e estilhaços do outdoor "CRASH!"
   * com zero alocações no heap.
   */
  update(scrollS: number, dt: number): void {
    const step = dt > 0 ? dt : 0;
    this.animTime += step;

    this.updateBackdropAndPalms(scrollS);
    this.syncCollectibleInstances(scrollS);

    // Pulso rítmico nos corrimãos e coletáveis da orla.
    this.glowMaterial.emissiveIntensity = 0.55 + Math.sin(this.animTime * 6.5) * 0.22;

    if (this.billboardBroken) {
      this.billboardTimer += step;
      if (this.billboardTimer > 2.2) {
        this.shardPool.visible = false;
      } else {
        for (let i = 0; i < SHARD_CAP; i++) {
          this.shardVy[i] = this.shardVy[i]! - 18 * step;
          this.shardPx[i] = this.shardPx[i]! + this.shardVx[i]! * step;
          this.shardPy[i] = this.shardPy[i]! + this.shardVy[i]! * step;
          this.shardPz[i] = this.shardPz[i]! + this.shardVz[i]! * step;
          this.shardRx[i] = this.shardRx[i]! + (3.2 + (i % 3)) * step;
          this.shardRy[i] = this.shardRy[i]! + (4.5 - (i % 2) * 2) * step;
          this.shardRz[i] = this.shardRz[i]! + (2.8 + (i % 4)) * step;

          this.scratch.position.set(this.shardPx[i]!, this.shardPy[i]!, this.shardPz[i]!);
          this.scratch.rotation.set(this.shardRx[i]!, this.shardRy[i]!, this.shardRz[i]!);
          this.scratch.scale.setScalar(1);
          this.scratch.updateMatrix();
          this.shardPool.setMatrixAt(i, this.scratch.matrix);
        }
        this.shardPool.instanceMatrix.needsUpdate = true;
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
