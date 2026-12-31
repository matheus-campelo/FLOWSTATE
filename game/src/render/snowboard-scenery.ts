import * as T from 'three';
import { Batch, chalk, ink, sun } from './arara-mesh';
import { SurfaceMaps, contactShadow } from './surface-maps';

/**
 * Paleta oficial da Zona 4 (Snowboard — Montanha Alpina) segundo a Art Bible:
 * encostas branco-azulado gelo, céu índigo em bandas, sombras violeta (nunca preto puro),
 * bandeiras de slalom vermelho neon e pinheiros verde-escuro chapados.
 */
export const SNOWBOARD_PALETTE = {
  skyZenith: 0x181c54,
  skyIndigo: 0x2a337d,
  skyViolet: 0x4b4299,
  skyHorizon: 0xa6c4ff,
  sunDisc: 0xfff3c4,
  fogColor: 0x6778bd,
  sunLightColor: 0xe6f0ff,
  hemisphereSkyColor: 0xb5d3ff,
  /** Preenchimento de sombra violeta (nunca preto puro). */
  hemisphereGroundColor: 0x4b2b7a,
  shadowTint: 0x351d62,
  snowGroomed: 0xe6f2ff,
  snowShade: 0xbdd4f7,
  snowPowder: 0xd4ecff,
  icePatch: 0x6eeaff,
  iceRim: 0xbffbff,
  slalomRed: 0xff1e4d,
  slalomPole: 0x282b5c,
  pineDark: 0x134a3c,
  pineMid: 0x1d6850,
  pineTrunk: 0x3c2b48,
  kickerOrange: 0xff5a1f,
  railCyan: 0x00e8e0,
  rockSlate: 0x3e4b78,
  mountainFar: 0x2f3574,
  mountainNear: 0x404992,
  shortcutGold: 0xffd22e,
  overdriveGold: 0xffb81c,
  freezeCyan: 0x3cf0ff,
  dropOrange: 0xff5621,
  comicWhite: 0xf7fbff,
} as const;

export interface SnowboardSlopeData {
  readonly fromS: number;
  readonly toS: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly startY: number;
  readonly endY: number;
}

export interface SnowboardSurfaceZoneData {
  readonly fromS: number;
  readonly toS: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly y: number;
  readonly kind: 'snow_powder' | 'ice_patch' | string;
}

export interface SnowboardKickerData {
  readonly s: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly length: number;
  readonly startY: number;
  readonly endY: number;
}

export interface SnowboardRailData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly height?: number;
}

export interface SnowboardHazardData {
  readonly s: number;
  readonly leftX: number;
  readonly rightX: number;
  readonly depth: number;
  readonly y: number;
  readonly kind: 'slalom_gate' | 'tree' | 'rock' | string;
}

export interface SnowboardShortcutMarkerData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
}

export interface SnowboardCollectibleData {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly kind: 'coin' | 'flow_orb' | 'overdrive_orb' | 'boost_pickup';
  readonly collected?: boolean;
}

export interface SnowboardSegmentData {
  readonly segmentStartS: number;
  readonly segmentLength: number;
  readonly slope?: number;
  readonly slopes?: readonly SnowboardSlopeData[];
  readonly surfaceZones: readonly SnowboardSurfaceZoneData[];
  readonly kickers: readonly SnowboardKickerData[];
  readonly rails: readonly SnowboardRailData[];
  readonly hazards: readonly SnowboardHazardData[];
  readonly shortcutMarkers?: readonly SnowboardShortcutMarkerData[];
  readonly collectibles: readonly SnowboardCollectibleData[];
  readonly freezeArchS?: number;
  readonly freezeArchY?: number;
  readonly dropViaductS?: number;
  readonly dropViaductY?: number;
}

const SLOPE_CAP = 24;
const POWDER_CAP = 24;
const ICE_CAP = 24;
const KICKER_CAP = 20;
const RAIL_CAP = 20;
const SLALOM_CAP = 24;
const TREE_CAP = 40;
const ROCK_CAP = 24;
const SHORTCUT_CAP = 12;
const OVERDRIVE_CAP = 12;
const COIN_CAP = 96;
const ORB_CAP = 32;
const CONTACT_CAP = 56;
const SPRAY_CAP = 48;
const FREEZE_ARCH_CAP = 6;
const FREEZE_SHARD_CAP = 24;
const DROP_BURST_CAP = 24;

const SIDE_PINE_SPACING_M = 16;
const SKY_BANDS: readonly number[] = [
  SNOWBOARD_PALETTE.skyHorizon,
  SNOWBOARD_PALETTE.skyViolet,
  SNOWBOARD_PALETTE.skyIndigo,
  SNOWBOARD_PALETTE.skyZenith,
];

function createAlpineSkyTexture(): T.DataTexture {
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
 * Cenário completo da Zona 4 (Snowboard — Montanha Alpina).
 * Pools `InstancedMesh` desacoplados, <= 42 DC, <= 60k tris, zero alocação em `syncSegment` e `update`.
 */
export class SnowboardScenery {
  readonly root = new T.Group();
  readonly skyTexture: T.DataTexture;

  private readonly ownedMaps: SurfaceMaps | null;
  private readonly maps: SurfaceMaps;
  private readonly material: T.MeshStandardMaterial;
  private readonly iceMaterial: T.MeshStandardMaterial;
  private readonly glowMaterial: T.MeshStandardMaterial;
  private readonly shadowMaterial: T.MeshBasicMaterial;
  private readonly skyMaterial: T.MeshBasicMaterial;

  private readonly skyBackdrop: T.Mesh;
  private readonly alpineHorizonMesh: T.Mesh;
  private readonly dropViaductMesh: T.Mesh;

  private readonly slopePool: T.InstancedMesh;
  private readonly powderPool: T.InstancedMesh;
  private readonly icePatchPool: T.InstancedMesh;
  private readonly kickerPool: T.InstancedMesh;
  private readonly railPool: T.InstancedMesh;
  private readonly slalomPool: T.InstancedMesh;
  private readonly treePool: T.InstancedMesh;
  private readonly rockPool: T.InstancedMesh;
  private readonly shortcutPool: T.InstancedMesh;
  private readonly overdrivePool: T.InstancedMesh;
  private readonly coinPool: T.InstancedMesh;
  private readonly orbPool: T.InstancedMesh;
  private readonly contactPool: T.InstancedMesh;
  private readonly snowSprayPool: T.InstancedMesh;
  private readonly freezeArchPool: T.InstancedMesh;
  private readonly freezeShardPool: T.InstancedMesh;
  private readonly dropBurstPool: T.InstancedMesh;

  private readonly allMeshes: T.Mesh[] = [];
  private readonly allGeometries: T.BufferGeometry[] = [];
  private readonly baseTriangles = new Map<T.Object3D, number>();

  private hazardTreeCount = 0;

  // Cache pré-alocado de coletáveis.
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

  // Nuvens cartoon de spray de neve.
  private readonly sprayPhase = new Float32Array(SPRAY_CAP);
  private readonly sprayLaneX = new Float32Array(SPRAY_CAP);

  // Portais "FREEZE!" (Surf -> Snowboard) e "DROP!" (Snowboard -> Parkour).
  private freezeAnchorS = 12;
  private freezeAnchorY = 0;
  private freezeActive = false;
  private freezeTimer = 0;
  private readonly freezePx = new Float32Array(FREEZE_SHARD_CAP);
  private readonly freezePy = new Float32Array(FREEZE_SHARD_CAP);
  private readonly freezePz = new Float32Array(FREEZE_SHARD_CAP);
  private readonly freezeVx = new Float32Array(FREEZE_SHARD_CAP);
  private readonly freezeVy = new Float32Array(FREEZE_SHARD_CAP);
  private readonly freezeVz = new Float32Array(FREEZE_SHARD_CAP);

  private dropAnchorS = 344;
  private dropAnchorY = 0;
  private dropActive = false;
  private dropTimer = 0;
  private readonly dropPx = new Float32Array(DROP_BURST_CAP);
  private readonly dropPy = new Float32Array(DROP_BURST_CAP);
  private readonly dropPz = new Float32Array(DROP_BURST_CAP);
  private readonly dropVx = new Float32Array(DROP_BURST_CAP);
  private readonly dropVy = new Float32Array(DROP_BURST_CAP);
  private readonly dropVz = new Float32Array(DROP_BURST_CAP);

  private currentSlope = 0.08;
  private animTime = 0;
  private prewarmed = false;

  private readonly scratch = new T.Object3D();

  constructor(maps?: SurfaceMaps) {
    this.ownedMaps = maps ? null : new SurfaceMaps();
    this.maps = maps ?? this.ownedMaps!;
    this.skyTexture = createAlpineSkyTexture();

    this.material = this.maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
      }),
      0.2,
      false,
    );

    // Material brilhante específico para placas de gelo (`ice_patch`).
    this.iceMaterial = this.maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        emissive: new T.Color(SNOWBOARD_PALETTE.freezeCyan),
        emissiveIntensity: 0.24,
      }),
      0.06,
      false,
    );

    this.glowMaterial = this.maps.apply(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        emissive: new T.Color(SNOWBOARD_PALETTE.freezeCyan),
        emissiveIntensity: 0.44,
      }),
      0.14,
      true,
    );

    this.shadowMaterial = contactShadow();
    this.shadowMaterial.color.setHex(SNOWBOARD_PALETTE.shadowTint);
    this.shadowMaterial.opacity = 0.5;

    this.skyMaterial = new T.MeshBasicMaterial({
      map: this.skyTexture,
      side: T.FrontSide,
      depthWrite: false,
      fog: false,
    });

    // 1. Céu índigo em bandas + cordilheira alpina chapada.
    const skyGeo = new T.PlaneGeometry(240, 96);
    this.skyBackdrop = new T.Mesh(skyGeo, this.skyMaterial);
    this.skyBackdrop.position.set(0, 19, -110);
    this.skyBackdrop.frustumCulled = false;
    this.registerMesh(this.skyBackdrop, skyGeo);

    const mountainGeo = buildBatchGeometry((b) => {
      b.ridge(
        [
          [-75, -14, 136],
          [-52, 22, 122],
          [-32, 34, 108],
          [-14, 18, 96],
          [8, 30, 106],
          [32, 36, 118],
          [56, 20, 128],
          [78, -14, 136],
        ],
        -18,
        SNOWBOARD_PALETTE.mountainFar,
        14,
      );
      b.ridge(
        [
          [-48, -12, 106],
          [-26, 15, 92],
          [-14, 6, 78],
          [-20, 18, 56],
          [-36, 9, 32],
          [-52, -12, 8],
        ],
        -18,
        SNOWBOARD_PALETTE.mountainNear,
        10,
      );
      b.ridge(
        [
          [48, -12, 106],
          [26, 14, 92],
          [14, 7, 78],
          [20, 16, 56],
          [36, 8, 32],
          [52, -12, 8],
        ],
        -18,
        SNOWBOARD_PALETTE.mountainNear,
        10,
      );
      b.pole([0, 24, 132], [0, 24, 135], 7.5, SNOWBOARD_PALETTE.sunDisc, 7.5, 12);
    });
    this.alpineHorizonMesh = new T.Mesh(mountainGeo, this.material);
    this.alpineHorizonMesh.frustumCulled = false;
    this.registerMesh(this.alpineHorizonMesh, mountainGeo);

    // 2. Pista principal de neve compactada (`snow_groomed`).
    const slopeGeo = buildBatchGeometry((b) => {
      b.box(0, -0.25, 0, 1, 0.5, 1, SNOWBOARD_PALETTE.snowGroomed);
      b.box(0, 0.006, 0, 0.72, 0.014, 1, SNOWBOARD_PALETTE.comicWhite);
      b.box(-0.48, 0.08, 0, 0.07, 0.16, 1, SNOWBOARD_PALETTE.snowShade);
      b.box(0.48, 0.08, 0, 0.07, 0.16, 1, SNOWBOARD_PALETTE.snowShade);
    });
    this.slopePool = this.createPool(slopeGeo, this.material, SLOPE_CAP, false, true);

    // 3. Bancos de neve fofa (`snow_powder`) e placas de gelo (`ice_patch`).
    const powderGeo = buildBatchGeometry((b) => {
      b.box(0, 0.05, 0, 1, 0.12, 1, SNOWBOARD_PALETTE.snowPowder);
      b.box(-0.18, 0.13, -0.1, 0.55, 0.11, 0.72, SNOWBOARD_PALETTE.comicWhite);
      b.box(0.2, 0.12, 0.15, 0.48, 0.1, 0.62, SNOWBOARD_PALETTE.snowShade);
    });
    this.powderPool = this.createPool(powderGeo, this.material, POWDER_CAP, false, true);

    const iceGeo = buildBatchGeometry((b) => {
      b.box(0, 0.025, 0, 1, 0.05, 1, SNOWBOARD_PALETTE.icePatch);
      b.box(0, 0.052, 0, 0.88, 0.016, 0.92, SNOWBOARD_PALETTE.iceRim);
      b.quad([-0.4, 0.062, -0.35], [-0.1, 0.062, -0.35], [0.35, 0.062, 0.35], [0.05, 0.062, 0.35], SNOWBOARD_PALETTE.comicWhite, 1);
    });
    this.icePatchPool = this.createPool(iceGeo, this.iceMaterial, ICE_CAP, false, true);

    // 4. Kickers alpinos e corrimãos.
    const kickerGeo = buildBatchGeometry((b) => {
      b.quad([-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], SNOWBOARD_PALETTE.comicWhite, 1);
      b.quad([-0.38, 0.05, -0.44], [0.38, 0.05, -0.44], [0.38, 0.98, 0.44], [-0.38, 0.98, 0.44], SNOWBOARD_PALETTE.kickerOrange, 1);
      b.quad([-0.14, 0.07, -0.43], [0.14, 0.07, -0.43], [0.14, 1.01, 0.43], [-0.14, 1.01, 0.43], SNOWBOARD_PALETTE.slalomRed, 1);
      b.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5], SNOWBOARD_PALETTE.snowShade, 0.72);
    });
    this.kickerPool = this.createPool(kickerGeo, this.material, KICKER_CAP, true, true);

    const railGeo = buildBatchGeometry((b) => {
      b.pole([0, 1, -0.5], [0, 1, 0.5], 0.085, SNOWBOARD_PALETTE.railCyan, 0.085, 8);
      b.box(0, 1.06, 0, 0.11, 0.04, 1, SNOWBOARD_PALETTE.comicWhite);
      for (const pz of [-0.42, 0.42]) {
        b.pole([0, 0, pz], [0, 1, pz], 0.055, ink, 0.055, 6);
        b.box(0, 0.04, pz, 0.28, 0.08, 0.22, ink);
      }
    });
    this.railPool = this.createPool(railGeo, this.glowMaterial, RAIL_CAP, true, true);

    // 5. Obstáculos distintos: Bandeiras de slalom neon (`slalom_gate`), Pinheiros (`tree`), Rochas (`rock`).
    const slalomGeo = buildBatchGeometry((b) => {
      for (const sx of [-0.46, 0.46]) {
        b.pole([sx, 0, 0], [sx, 1.85, 0], 0.05, SNOWBOARD_PALETTE.slalomPole, 0.045, 6);
      }
      b.box(0, 1.48, 0, 0.92, 0.52, 0.05, SNOWBOARD_PALETTE.slalomRed);
      b.box(0, 1.48, -0.04, 0.56, 0.2, 0.03, SNOWBOARD_PALETTE.comicWhite);
    });
    this.slalomPool = this.createPool(slalomGeo, this.glowMaterial, SLALOM_CAP, true, true);

    const treeGeo = buildBatchGeometry((b) => {
      b.pole([0, 0, 0], [0, 0.8, 0], 0.16, SNOWBOARD_PALETTE.pineTrunk, 0.13, 5);
      // 3 cones chapados de pinheiro alpino verde-escuro + topo com neve.
      b.pole([0, 0.7, 0], [0, 2.05, 0], 0.92, SNOWBOARD_PALETTE.pineDark, 0.05, 6);
      b.pole([0, 1.55, 0], [0, 2.9, 0], 0.72, SNOWBOARD_PALETTE.pineMid, 0.04, 6);
      b.pole([0, 2.35, 0], [0, 3.65, 0], 0.5, SNOWBOARD_PALETTE.pineDark, 0.02, 6);
      b.pole([0, 3.1, 0], [0, 3.72, 0], 0.26, SNOWBOARD_PALETTE.comicWhite, 0.02, 5);
    });
    this.treePool = this.createPool(treeGeo, this.material, TREE_CAP, true, true);

    const rockGeo = buildBatchGeometry((b) => {
      b.pole([0, 0, 0], [0.05, 1.05, -0.06], 0.62, SNOWBOARD_PALETTE.rockSlate, 0.28, 6);
      b.pole([-0.24, 0, 0.18], [-0.18, 0.68, 0.12], 0.36, ink, 0.14, 5);
      b.box(0.04, 0.96, -0.04, 0.44, 0.16, 0.38, SNOWBOARD_PALETTE.comicWhite);
    });
    this.rockPool = this.createPool(rockGeo, this.material, ROCK_CAP, true, true);

    // 6. Marcadores de atalho entre pinheiros (`pine-gap shortcut`).
    const shortcutGeo = buildBatchGeometry((b) => {
      for (const sx of [-0.5, 0.5]) {
        b.pole([sx, 0, 0], [sx, 2.2, 0], 0.09, SNOWBOARD_PALETTE.shortcutGold, 0.06, 6);
        b.box(sx, 1.85, 0, 0.38, 0.36, 0.08, SNOWBOARD_PALETTE.slalomRed);
      }
      b.box(0, 2.32, 0, 1.12, 0.18, 0.18, SNOWBOARD_PALETTE.shortcutGold);
      b.box(0, 2.58, 0, 0.4, 0.24, 0.24, SNOWBOARD_PALETTE.freezeCyan);
    });
    this.shortcutPool = this.createPool(shortcutGeo, this.glowMaterial, SHORTCUT_CAP, false, false);

    // 7. Coletáveis: Overdrive Orb, Coins e Flow Orbs.
    const overdriveGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.45, 0], [0, 0, 0], 0.04, SNOWBOARD_PALETTE.overdriveGold, 0.42, 6);
      b.pole([0, 0, 0], [0, 0.45, 0], 0.42, SNOWBOARD_PALETTE.slalomRed, 0.04, 6);
      b.box(0, 0, 0, 0.96, 0.1, 0.1, SNOWBOARD_PALETTE.freezeCyan);
      b.box(0, 0, 0, 0.1, 0.1, 0.96, SNOWBOARD_PALETTE.freezeCyan);
    });
    this.overdrivePool = this.createPool(overdriveGeo, this.glowMaterial, OVERDRIVE_CAP, false, false);

    const coinGeo = buildBatchGeometry((b) => {
      b.pole([0, 0, -0.055], [0, 0, 0.055], 0.34, sun, 0.34, 10);
      b.pole([0, 0, -0.07], [0, 0, 0.07], 0.18, chalk, 0.18, 8);
    });
    this.coinPool = this.createPool(coinGeo, this.glowMaterial, COIN_CAP, false, false);

    const orbGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.38, 0], [0, 0.02, 0], 0.02, SNOWBOARD_PALETTE.freezeCyan, 0.34, 6);
      b.pole([0, 0.02, 0], [0, 0.42, 0], 0.34, SNOWBOARD_PALETTE.slalomRed, 0.02, 6);
    });
    this.orbPool = this.createPool(orbGeo, this.glowMaterial, ORB_CAP, false, false);

    // 8. Sombras de contato violetas + nuvens cartoon de spray de neve.
    const contactGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5);
    this.contactPool = this.createPool(contactGeo, this.shadowMaterial, CONTACT_CAP, false, false);

    const sprayGeo = buildBatchGeometry((b) => {
      b.box(0, 0, 0, 0.32, 0.24, 0.32, SNOWBOARD_PALETTE.comicWhite);
      b.box(0.14, 0.08, -0.06, 0.22, 0.18, 0.22, SNOWBOARD_PALETTE.snowPowder);
    });
    this.snowSprayPool = this.createPool(sprayGeo, this.material, SPRAY_CAP, false, false);
    for (let i = 0; i < SPRAY_CAP; i++) {
      this.sprayPhase[i] = (i / SPRAY_CAP) * Math.PI * 2;
      this.sprayLaneX[i] = ((i % 9) - 4) * 1.25;
    }

    // 9. Arcos de calha de gelo "FREEZE!" (transição Surf -> Snowboard).
    const freezeArchGeo = buildBatchGeometry((b) => {
      const segs = 6;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI;
        const a1 = ((i + 1) / segs) * Math.PI;
        const x0 = Math.cos(a0) * 4.4;
        const y0 = Math.sin(a0) * 4.1;
        const x1 = Math.cos(a1) * 4.4;
        const y1 = Math.sin(a1) * 4.1;
        b.pole([x0, y0, 0], [x1, y1, 0], 0.34, i % 2 === 0 ? SNOWBOARD_PALETTE.freezeCyan : SNOWBOARD_PALETTE.iceRim, 0.34, 6);
      }
      b.box(0, 4.15, 0, 3.8, 0.65, 0.32, SNOWBOARD_PALETTE.slalomPole);
      b.box(0, 4.15, -0.18, 3.2, 0.38, 0.06, SNOWBOARD_PALETTE.freezeCyan);
    });
    this.freezeArchPool = this.createPool(freezeArchGeo, this.glowMaterial, FREEZE_ARCH_CAP, true, false);

    const freezeShardGeo = buildBatchGeometry((b) => {
      b.pole([0, -0.25, 0], [0, 0.3, 0], 0.2, SNOWBOARD_PALETTE.freezeCyan, 0.02, 5);
      b.box(0, 0, 0, 0.26, 0.2, 0.26, SNOWBOARD_PALETTE.comicWhite);
    });
    this.freezeShardPool = this.createPool(freezeShardGeo, this.glowMaterial, FREEZE_SHARD_CAP, false, false);
    this.freezeShardPool.visible = false;

    // 10. Portal de viaduto alpino "DROP!" (transição Snowboard -> Parkour).
    const viaductGeo = buildBatchGeometry((b) => {
      for (const sx of [-1, 1]) {
        b.box(sx * 4.1, 2.5, 0, 0.52, 5.2, 0.52, SNOWBOARD_PALETTE.slalomPole);
        b.box(sx * 4.1, 4.9, 0, 0.8, 0.36, 0.8, SNOWBOARD_PALETTE.dropOrange);
      }
      b.box(0, 4.9, 0, 8.8, 0.65, 0.65, SNOWBOARD_PALETTE.slalomPole);
      b.box(0, 3.7, 0, 6.6, 1.3, 0.22, SNOWBOARD_PALETTE.dropOrange);
      for (let i = -2; i <= 2; i++) {
        b.box(i * 1.05, 3.7 + (i % 2 === 0 ? 0.12 : -0.12), -0.14, 0.72, 0.8, 0.08, SNOWBOARD_PALETTE.comicWhite);
      }
    });
    this.dropViaductMesh = new T.Mesh(viaductGeo, this.glowMaterial);
    this.dropViaductMesh.castShadow = true;
    this.registerMesh(this.dropViaductMesh, viaductGeo);

    const dropBurstGeo = buildBatchGeometry((b) => {
      b.box(0, 0, 0, 0.42, 0.28, 0.42, SNOWBOARD_PALETTE.dropOrange);
      b.box(0, 0, -0.1, 0.26, 0.18, 0.26, SNOWBOARD_PALETTE.shortcutGold);
    });
    this.dropBurstPool = this.createPool(dropBurstGeo, this.glowMaterial, DROP_BURST_CAP, false, false);
    this.dropBurstPool.visible = false;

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
    this.updateBackdropAndSidePines(0);
    this.positionPortalFrames();
  }

  private positionPortalFrames(): void {
    let archCount = 0;
    for (let i = 0; i < 3 && archCount < FREEZE_ARCH_CAP; i++) {
      const s = this.freezeAnchorS + i * 5.5;
      this.scratch.position.set(0, this.freezeAnchorY - s * this.currentSlope, -s);
      this.scratch.rotation.set(-Math.atan(this.currentSlope), 0, 0);
      this.scratch.scale.setScalar(1);
      this.scratch.updateMatrix();
      this.freezeArchPool.setMatrixAt(archCount++, this.scratch.matrix);
    }
    this.freezeArchPool.count = archCount;
    this.freezeArchPool.visible = archCount > 0;
    if (archCount > 0) this.freezeArchPool.instanceMatrix.needsUpdate = true;

    this.dropViaductMesh.position.set(0, this.dropAnchorY - this.dropAnchorS * this.currentSlope, -this.dropAnchorS);
    this.dropViaductMesh.visible = true;
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  syncSegment(segmentData: SnowboardSegmentData): void {
    const slope = segmentData.slope ?? this.currentSlope;
    this.currentSlope = slope;

    if (typeof segmentData.freezeArchS === 'number') {
      this.freezeAnchorS = segmentData.freezeArchS;
      this.freezeAnchorY = segmentData.freezeArchY ?? 0;
    }
    if (typeof segmentData.dropViaductS === 'number') {
      this.dropAnchorS = segmentData.dropViaductS;
      this.dropAnchorY = segmentData.dropViaductY ?? 0;
    }
    this.positionPortalFrames();

    // 1. Pista principal (`snow_groomed`).
    let slopeCount = 0;
    const slopes = segmentData.slopes;
    if (slopes) {
      for (let i = 0; i < slopes.length && slopeCount < SLOPE_CAP; i++) {
        const sl = slopes[i]!;
        const len = Math.max(0.5, sl.toS - sl.fromS);
        const width = Math.max(1, sl.rightX - sl.leftX);
        const midS = (sl.fromS + sl.toS) * 0.5;
        const midX = (sl.leftX + sl.rightX) * 0.5;
        const midY = (sl.startY + sl.endY) * 0.5 - midS * slope;
        const pitch = Math.atan2(sl.endY - sl.startY - len * slope, len);

        this.scratch.position.set(midX, midY, -midS);
        this.scratch.rotation.set(pitch, 0, 0);
        this.scratch.scale.set(width, 1, len);
        this.scratch.updateMatrix();
        this.slopePool.setMatrixAt(slopeCount++, this.scratch.matrix);
      }
    } else {
      const len = Math.max(10, segmentData.segmentLength);
      const midS = segmentData.segmentStartS + len * 0.5;
      this.scratch.position.set(0, -midS * slope, -midS);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(11.6, 1, len);
      this.scratch.updateMatrix();
      this.slopePool.setMatrixAt(slopeCount++, this.scratch.matrix);
    }
    this.slopePool.count = slopeCount;
    this.slopePool.visible = slopeCount > 0;
    if (slopeCount > 0) this.slopePool.instanceMatrix.needsUpdate = true;

    // 2. Zonas de neve fofa (`snow_powder`) e placas de gelo (`ice_patch`).
    let powderCount = 0;
    let iceCount = 0;
    for (let i = 0; i < segmentData.surfaceZones.length; i++) {
      const sz = segmentData.surfaceZones[i]!;
      const len = Math.max(1, sz.toS - sz.fromS);
      const width = Math.max(0.8, sz.rightX - sz.leftX);
      const midS = (sz.fromS + sz.toS) * 0.5;
      const midX = (sz.leftX + sz.rightX) * 0.5;
      this.scratch.position.set(midX, sz.y - midS * slope, -midS);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(width, 1, len);
      this.scratch.updateMatrix();

      if (sz.kind === 'ice_patch') {
        if (iceCount < ICE_CAP) {
          this.icePatchPool.setMatrixAt(iceCount++, this.scratch.matrix);
        }
      } else if (powderCount < POWDER_CAP) {
        this.powderPool.setMatrixAt(powderCount++, this.scratch.matrix);
      }
    }
    this.powderPool.count = powderCount;
    this.powderPool.visible = powderCount > 0;
    if (powderCount > 0) this.powderPool.instanceMatrix.needsUpdate = true;

    this.icePatchPool.count = iceCount;
    this.icePatchPool.visible = iceCount > 0;
    if (iceCount > 0) this.icePatchPool.instanceMatrix.needsUpdate = true;

    // 3. Kickers alpinos e corrimãos.
    let kickCount = 0;
    let contactCount = 0;
    for (let i = 0; i < segmentData.kickers.length && kickCount < KICKER_CAP; i++) {
      const k = segmentData.kickers[i]!;
      const w = Math.max(0.8, k.rightX - k.leftX);
      const h = Math.max(0.6, k.endY - k.startY);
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

    let railCount = 0;
    for (let i = 0; i < segmentData.rails.length && railCount < RAIL_CAP; i++) {
      const r = segmentData.rails[i]!;
      const wy = r.y - r.s * slope;
      this.scratch.position.set(r.x, wy, -r.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);
      this.scratch.scale.set(1, r.height ?? 0.85, Math.max(1, r.length));
      this.scratch.updateMatrix();
      this.railPool.setMatrixAt(railCount++, this.scratch.matrix);

      if (contactCount < CONTACT_CAP) {
        this.scratch.position.set(r.x, wy + 0.02, -r.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(0.75, 1, Math.max(1, r.length));
        this.scratch.updateMatrix();
        this.contactPool.setMatrixAt(contactCount++, this.scratch.matrix);
      }
    }
    this.railPool.count = railCount;
    this.railPool.visible = railCount > 0;
    if (railCount > 0) this.railPool.instanceMatrix.needsUpdate = true;

    // 4. Obstáculos (`slalom_gate`, `tree`, `rock`).
    let slalomCount = 0;
    let treeCount = 0;
    let rockCount = 0;
    for (let i = 0; i < segmentData.hazards.length; i++) {
      const hz = segmentData.hazards[i]!;
      const w = Math.max(0.6, hz.rightX - hz.leftX);
      const d = Math.max(0.4, hz.depth);
      const midX = (hz.leftX + hz.rightX) * 0.5;
      const wy = hz.y - hz.s * slope;

      this.scratch.position.set(midX, wy, -hz.s);
      this.scratch.rotation.set(-Math.atan(slope), 0, 0);

      if (hz.kind === 'slalom_gate') {
        if (slalomCount < SLALOM_CAP) {
          this.scratch.scale.set(Math.max(1.1, w), 1, 1);
          this.scratch.updateMatrix();
          this.slalomPool.setMatrixAt(slalomCount++, this.scratch.matrix);
        }
      } else if (hz.kind === 'tree') {
        if (treeCount < TREE_CAP - 16) {
          const sScale = Math.max(0.85, Math.min(1.45, w * 0.72));
          this.scratch.scale.setScalar(sScale);
          this.scratch.updateMatrix();
          this.treePool.setMatrixAt(treeCount++, this.scratch.matrix);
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
    this.slalomPool.count = slalomCount;
    this.slalomPool.visible = slalomCount > 0;
    if (slalomCount > 0) this.slalomPool.instanceMatrix.needsUpdate = true;

    this.hazardTreeCount = treeCount;

    this.rockPool.count = rockCount;
    this.rockPool.visible = rockCount > 0;
    if (rockCount > 0) this.rockPool.instanceMatrix.needsUpdate = true;

    this.contactPool.count = contactCount;
    this.contactPool.visible = contactCount > 0;
    if (contactCount > 0) this.contactPool.instanceMatrix.needsUpdate = true;

    // 5. Marcadores de atalho entre pinheiros (`pine-gap shortcut`).
    let scCount = 0;
    if (segmentData.shortcutMarkers) {
      for (let i = 0; i < segmentData.shortcutMarkers.length && scCount < SHORTCUT_CAP; i++) {
        const sm = segmentData.shortcutMarkers[i]!;
        this.scratch.position.set(sm.x, sm.y - sm.s * slope, -sm.s);
        this.scratch.rotation.set(-Math.atan(slope), 0, 0);
        this.scratch.scale.set(sm.width ?? 2.0, 1, 1);
        this.scratch.updateMatrix();
        this.shortcutPool.setMatrixAt(scCount++, this.scratch.matrix);
      }
    }
    this.shortcutPool.count = scCount;
    this.shortcutPool.visible = scCount > 0;
    if (scCount > 0) this.shortcutPool.instanceMatrix.needsUpdate = true;

    // 6. Coletáveis.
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
    this.updateBackdropAndSidePines(segmentData.segmentStartS);
  }

  /** Dispara explosão cristalina do portal "FREEZE!" (Surf -> Snowboard). */
  triggerFreeze(): void {
    this.freezeActive = true;
    this.freezeTimer = 0;
    this.freezeShardPool.visible = true;
    this.freezeShardPool.count = FREEZE_SHARD_CAP;

    const baseY = this.freezeAnchorY - this.freezeAnchorS * this.currentSlope + 2.1;
    const baseZ = -this.freezeAnchorS;
    for (let i = 0; i < FREEZE_SHARD_CAP; i++) {
      const ang = (i / FREEZE_SHARD_CAP) * Math.PI * 2;
      this.freezePx[i] = Math.cos(ang) * 2.2;
      this.freezePy[i] = baseY + Math.sin(ang) * 1.4;
      this.freezePz[i] = baseZ;
      this.freezeVx[i] = Math.cos(ang) * (4.2 + (i % 3) * 1.3);
      this.freezeVy[i] = 3.2 + Math.sin(ang) * 2.4;
      this.freezeVz[i] = -6.5 - (i % 4) * 1.8;
    }
  }

  /** Dispara explosão energética do portal do viaduto "DROP!" (Snowboard -> Parkour). */
  triggerDrop(): void {
    this.dropActive = true;
    this.dropTimer = 0;
    this.dropBurstPool.visible = true;
    this.dropBurstPool.count = DROP_BURST_CAP;

    const baseY = this.dropAnchorY - this.dropAnchorS * this.currentSlope + 2.4;
    const baseZ = -this.dropAnchorS;
    for (let i = 0; i < DROP_BURST_CAP; i++) {
      const ang = (i / DROP_BURST_CAP) * Math.PI * 2;
      this.dropPx[i] = Math.cos(ang) * 1.8;
      this.dropPy[i] = baseY + Math.sin(ang) * 1.1;
      this.dropPz[i] = baseZ;
      this.dropVx[i] = Math.cos(ang) * (5.0 + (i % 3) * 1.6);
      this.dropVy[i] = 4.0 + (i % 5) * 1.2;
      this.dropVz[i] = -8.0 - (i % 4) * 2.0;
    }
  }

  resetPortals(): void {
    this.freezeActive = false;
    this.freezeTimer = 0;
    this.freezeShardPool.visible = false;
    this.freezeShardPool.count = 0;
    this.dropActive = false;
    this.dropTimer = 0;
    this.dropBurstPool.visible = false;
    this.dropBurstPool.count = 0;
  }

  private updateBackdropAndSidePines(scrollS: number): void {
    const safeScroll = Number.isFinite(scrollS) ? scrollS : 0;
    const baseY = -safeScroll * this.currentSlope;
    this.skyBackdrop.position.set(0, baseY + 19, -safeScroll - 110);
    this.alpineHorizonMesh.position.set(0, baseY, -safeScroll);

    // Pinheiros laterais de borda de pista compartilhando o mesmo pool sem alocar.
    const firstSlot = Math.floor((safeScroll - 12) / SIDE_PINE_SPACING_M);
    let tCount = this.hazardTreeCount;
    for (let slot = 0; slot < 8 && tCount < TREE_CAP; slot++) {
      const idx = firstSlot + slot;
      const s = idx * SIDE_PINE_SPACING_M;
      const y = -s * this.currentSlope;

      if (tCount < TREE_CAP) {
        this.scratch.position.set(-7.4 - ((idx * 19) & 3) * 0.65, y - 0.2, -s);
        this.scratch.rotation.set(0, (idx % 5) * 0.7, 0);
        this.scratch.scale.setScalar(1.05 + (idx & 1) * 0.25);
        this.scratch.updateMatrix();
        this.treePool.setMatrixAt(tCount++, this.scratch.matrix);
      }

      if (tCount < TREE_CAP) {
        this.scratch.position.set(7.6 + ((idx * 29) & 3) * 0.65, y - 0.2, -s - SIDE_PINE_SPACING_M * 0.5);
        this.scratch.rotation.set(0, (idx % 4) * 0.8, 0);
        this.scratch.scale.setScalar(1.0 + ((idx + 1) & 1) * 0.28);
        this.scratch.updateMatrix();
        this.treePool.setMatrixAt(tCount++, this.scratch.matrix);
      }
    }
    this.treePool.count = tCount;
    this.treePool.visible = tCount > 0;
    if (tCount > 0) this.treePool.instanceMatrix.needsUpdate = true;

    // Nuvens cartoon de spray de neve na encosta.
    for (let i = 0; i < SPRAY_CAP; i++) {
      const cycle = (this.animTime * 1.15 + this.sprayPhase[i]!) % 1;
      const zOffset = (i / SPRAY_CAP) * 84 - 2;
      const worldS = safeScroll + zOffset;
      const yLift = Math.sin(cycle * Math.PI) * (0.75 + (i % 3) * 0.25);
      const scale = 0.5 + Math.sin(cycle * Math.PI) * 0.7;

      this.scratch.position.set(
        this.sprayLaneX[i]! + Math.cos(this.animTime * 2.2 + i) * 0.4,
        -worldS * this.currentSlope + 0.1 + yLift,
        -worldS,
      );
      this.scratch.rotation.set(cycle * 2.0, i * 0.45, cycle * 1.6);
      this.scratch.scale.setScalar(scale);
      this.scratch.updateMatrix();
      this.snowSprayPool.setMatrixAt(i, this.scratch.matrix);
    }
    this.snowSprayPool.count = SPRAY_CAP;
    this.snowSprayPool.visible = true;
    this.snowSprayPool.instanceMatrix.needsUpdate = true;
  }

  private syncCollectibleInstances(scrollS: number): void {
    const safeScroll = Number.isFinite(scrollS) ? scrollS : 0;

    let visibleCoins = 0;
    for (let i = 0; i < this.coinCount; i++) {
      const cs = this.coinS[i]!;
      const rel = cs - safeScroll;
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
      const rel = os - safeScroll;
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

    let visibleOverdrive = 0;
    for (let i = 0; i < this.overdriveCount; i++) {
      const ds = this.overdriveS[i]!;
      const rel = ds - safeScroll;
      if (rel < -4 || rel > 105) continue;
      const bob = Math.sin(this.animTime * 6.4 + ds * 0.4) * 0.15;
      this.scratch.position.set(this.overdriveX[i]!, this.overdriveY[i]! - ds * this.currentSlope + bob, -ds);
      this.scratch.rotation.set(this.animTime * 2.2, this.animTime * 5.1, 0);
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

    this.updateBackdropAndSidePines(scrollS);
    this.syncCollectibleInstances(scrollS);

    this.glowMaterial.emissiveIntensity = 0.46 + Math.sin(this.animTime * 6.0) * 0.18;

    if (this.freezeActive) {
      this.freezeTimer += step;
      if (this.freezeTimer > 1.8) {
        this.freezeShardPool.visible = false;
        this.freezeActive = false;
      } else {
        for (let i = 0; i < FREEZE_SHARD_CAP; i++) {
          this.freezeVy[i] = this.freezeVy[i]! - 15 * step;
          this.freezePx[i] = this.freezePx[i]! + this.freezeVx[i]! * step;
          this.freezePy[i] = this.freezePy[i]! + this.freezeVy[i]! * step;
          this.freezePz[i] = this.freezePz[i]! + this.freezeVz[i]! * step;

          this.scratch.position.set(this.freezePx[i]!, this.freezePy[i]!, this.freezePz[i]!);
          this.scratch.rotation.set(this.animTime * 4 + i, this.animTime * 3.5, i * 0.4);
          this.scratch.scale.setScalar(Math.max(0.25, 1.15 - this.freezeTimer * 0.55));
          this.scratch.updateMatrix();
          this.freezeShardPool.setMatrixAt(i, this.scratch.matrix);
        }
        this.freezeShardPool.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.dropActive) {
      this.dropTimer += step;
      if (this.dropTimer > 1.8) {
        this.dropBurstPool.visible = false;
        this.dropActive = false;
      } else {
        for (let i = 0; i < DROP_BURST_CAP; i++) {
          this.dropVy[i] = this.dropVy[i]! - 17 * step;
          this.dropPx[i] = this.dropPx[i]! + this.dropVx[i]! * step;
          this.dropPy[i] = this.dropPy[i]! + this.dropVy[i]! * step;
          this.dropPz[i] = this.dropPz[i]! + this.dropVz[i]! * step;

          this.scratch.position.set(this.dropPx[i]!, this.dropPy[i]!, this.dropPz[i]!);
          this.scratch.rotation.set(this.animTime * 5 + i, this.animTime * 4, 0);
          this.scratch.scale.setScalar(Math.max(0.25, 1.15 - this.dropTimer * 0.55));
          this.scratch.updateMatrix();
          this.dropBurstPool.setMatrixAt(i, this.scratch.matrix);
        }
        this.dropBurstPool.instanceMatrix.needsUpdate = true;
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
    this.iceMaterial.dispose();
    this.glowMaterial.dispose();
    if (this.shadowMaterial.alphaMap) {
      this.shadowMaterial.alphaMap.dispose();
    }
    this.shadowMaterial.dispose();
    this.skyMaterial.dispose();
    this.ownedMaps?.dispose();
  }
}
