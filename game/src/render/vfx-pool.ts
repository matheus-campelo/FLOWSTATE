import * as THREE from 'three';

import type { TransitionOnomatopoeia } from '../core/contracts';
import { ORLA_SKATE_PALETTE, URBAN_PALETTE } from './toon-material';

interface PoolParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  age: number;
  life: number;
  baseScaleX: number;
  baseScaleY: number;
  baseScaleZ: number;
  colorIndex: number;
}

interface OnomatopoeiaSlot {
  readonly sprite: THREE.Sprite;
  readonly material: THREE.SpriteMaterial;
  active: boolean;
  age: number;
  life: number;
  baseScaleX: number;
  baseScaleY: number;
  baseY: number;
  currentText: string;
}

interface OnomatopoeiaStyle {
  readonly fill: string;
  readonly accent: string;
  readonly burst: string;
  readonly ink: string;
}

const MAX_GRIND_SPARKS = 48;
const MAX_FALL_STARS = 18;
const MAX_BILLBOARD_SHARDS = 32;
const ACTION_LINE_COUNT = 16;
const MAX_ONOMATOPOEIA = 3;

const ONOMATOPOEIA_STYLES: Readonly<Record<TransitionOnomatopoeia, OnomatopoeiaStyle>> = {
  'CRASH!': {
    fill: '#FFE033',
    accent: '#FF3DA5',
    burst: '#FF6E40',
    ink: '#231447',
  },
  'SPLASH!': {
    fill: '#FFFFFF',
    accent: '#00E5CC',
    burst: '#00B8FF',
    ink: '#1E2C5E',
  },
  'FREEZE!': {
    fill: '#E8FAFF',
    accent: '#59C7FF',
    burst: '#8B5CFF',
    ink: '#1E1640',
  },
  'DROP!': {
    fill: '#FFE14D',
    accent: '#FF2E4D',
    burst: '#FF6B2B',
    ink: '#231447',
  },
};

const DEFAULT_ONO_STYLE: OnomatopoeiaStyle = {
  fill: '#FFE033',
  accent: '#00E5CC',
  burst: '#FF3DA5',
  ink: '#231447',
};

const SPARK_COLORS = [
  ORLA_SKATE_PALETTE.coinYellow,
  ORLA_SKATE_PALETTE.electricCyan,
  0xfff5c2,
] as const;

const STAR_COLORS = [
  URBAN_PALETTE.coinYellow,
  URBAN_PALETTE.accentMagenta,
  URBAN_PALETTE.electricCyan,
] as const;

const SHARD_COLORS = [
  ORLA_SKATE_PALETTE.accentMagenta,
  ORLA_SKATE_PALETTE.coinYellow,
  ORLA_SKATE_PALETTE.wallRunTurquoise,
  ORLA_SKATE_PALETTE.accentOrange,
  ORLA_SKATE_PALETTE.shadowIndigo,
] as const;

export interface VfxPoolOptions {
  /** Limite máximo de partículas simultâneas vindo de `QualityPresetConfig.particleBudget`. */
  readonly particleBudget?: number;
}

/**
 * Pool zero-GC de VFX gráficos estilo Hi-Fi Rush:
 * - Faíscas amarelo/ciano de grind (`InstancedMesh`)
 * - Linhas de ação nas bordas da câmera (`InstancedMesh`)
 * - Estrelas giratórias de queda/stumble (`InstancedMesh`)
 * - Estilhaços coloridos de outdoor rompido (`InstancedMesh`)
 * - Onomatopeias HQ em `Sprite` pool com textura Canvas 2D pré-cacheadas
 *
 * ZERO alocação nos métodos quentes (`emit*`, `updateActionLines`, `update`, `reset`).
 */
export class VfxPool {
  readonly actionLinesGroup: THREE.Group;

  private readonly scene: THREE.Scene;
  private particleBudget: number;
  private disposed = false;

  // Instanced pools.
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly sparks: PoolParticle[] = [];
  private sparkCursor = 0;
  private activeSparkCount = 0;

  private readonly starMesh: THREE.InstancedMesh;
  private readonly starGeo: THREE.BufferGeometry;
  private readonly starMat: THREE.MeshBasicMaterial;
  private readonly stars: PoolParticle[] = [];
  private starCursor = 0;
  private activeStarCount = 0;

  private readonly shardMesh: THREE.InstancedMesh;
  private readonly shardGeo: THREE.BufferGeometry;
  private readonly shardMat: THREE.MeshBasicMaterial;
  private readonly shards: PoolParticle[] = [];
  private shardCursor = 0;
  private activeShardCount = 0;

  // Speed/action lines pool around screen edges.
  private readonly actionLinesMesh: THREE.InstancedMesh;
  private readonly actionLineGeo: THREE.BufferGeometry;
  private readonly actionLineMat: THREE.MeshBasicMaterial;
  private readonly actionAngles: Float32Array;
  private readonly actionRadii: Float32Array;
  private readonly actionPhaseOffsets: Float32Array;
  private actionLineTime = 0;
  private actionLineStrength = 0;

  // Onomatopoeia comic billboard pool.
  private readonly onomatopoeiaSlots: OnomatopoeiaSlot[] = [];
  private readonly onomatopoeiaTextures = new Map<string, THREE.CanvasTexture>();
  private onoCursor = 0;
  private activeOnoCount = 0;
  private rngSeed = 0x51a7e123;

  // Reusable scratch math/color (zero allocation per frame!).
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpColors: THREE.Color[] = [];
  private readonly sparkPalette: THREE.Color[];
  private readonly starPalette: THREE.Color[];
  private readonly shardPalette: THREE.Color[];

  constructor(scene: THREE.Scene, particleBudgetOrOptions: number | VfxPoolOptions = 48) {
    this.scene = scene;
    const rawBudget =
      typeof particleBudgetOrOptions === 'number'
        ? particleBudgetOrOptions
        : (particleBudgetOrOptions.particleBudget ?? 48);
    this.particleBudget = Math.max(0, Math.floor(rawBudget));

    this.sparkPalette = SPARK_COLORS.map((hex) => new THREE.Color(hex));
    this.starPalette = STAR_COLORS.map((hex) => new THREE.Color(hex));
    this.shardPalette = SHARD_COLORS.map((hex) => new THREE.Color(hex));
    for (let i = 0; i < 4; i += 1) {
      this.tmpColors.push(new THREE.Color());
    }

    // 1. Faíscas de grind (losangos alongados amarelo/ciano, sem shading pesado).
    this.sparkGeo = new THREE.OctahedronGeometry(0.08, 0);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_GRIND_SPARKS);
    this.sparkMesh.name = 'fx_grind_sparks';
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;
    this.scene.add(this.sparkMesh);
    for (let i = 0; i < MAX_GRIND_SPARKS; i += 1) {
      this.sparks.push(createEmptyParticle());
      const c = this.sparkPalette[i % this.sparkPalette.length];
      if (c) {
        this.sparkMesh.setColorAt(i, c);
      }
    }

    // 2. Estrelas cômicas giratórias de queda/stumble.
    this.starGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.starMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
    });
    this.starMesh = new THREE.InstancedMesh(this.starGeo, this.starMat, MAX_FALL_STARS);
    this.starMesh.name = 'fx_fall_stars';
    this.starMesh.frustumCulled = false;
    this.starMesh.count = 0;
    this.scene.add(this.starMesh);
    for (let i = 0; i < MAX_FALL_STARS; i += 1) {
      this.stars.push(createEmptyParticle());
      const c = this.starPalette[i % this.starPalette.length];
      if (c) {
        this.starMesh.setColorAt(i, c);
      }
    }

    // 3. Pedaços coloridos de outdoor HQ rompido na transição.
    this.shardGeo = new THREE.BoxGeometry(0.42, 0.28, 0.05);
    this.shardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
    });
    this.shardMesh = new THREE.InstancedMesh(this.shardGeo, this.shardMat, MAX_BILLBOARD_SHARDS);
    this.shardMesh.name = 'fx_billboard_shards';
    this.shardMesh.frustumCulled = false;
    this.shardMesh.count = 0;
    this.scene.add(this.shardMesh);
    for (let i = 0; i < MAX_BILLBOARD_SHARDS; i += 1) {
      this.shards.push(createEmptyParticle());
      const c = this.shardPalette[i % this.shardPalette.length];
      if (c) {
        this.shardMesh.setColorAt(i, c);
      }
    }

    // 4. Linhas de ação estilizadas nas bordas da tela (anexável à câmera).
    this.actionLinesGroup = new THREE.Group();
    this.actionLinesGroup.name = 'fx_action_lines_group';
    this.actionLinesGroup.visible = false;
    this.actionLineGeo = new THREE.PlaneGeometry(0.032, 0.34);
    this.actionLineMat = new THREE.MeshBasicMaterial({
      color: 0xfff8db,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.actionLinesMesh = new THREE.InstancedMesh(
      this.actionLineGeo,
      this.actionLineMat,
      ACTION_LINE_COUNT,
    );
    this.actionLinesMesh.name = 'fx_action_lines';
    this.actionLinesMesh.frustumCulled = false;
    this.actionLinesMesh.renderOrder = 998;
    this.actionLinesMesh.count = ACTION_LINE_COUNT;
    this.actionLinesGroup.add(this.actionLinesMesh);
    this.scene.add(this.actionLinesGroup);

    this.actionAngles = new Float32Array(ACTION_LINE_COUNT);
    this.actionRadii = new Float32Array(ACTION_LINE_COUNT);
    this.actionPhaseOffsets = new Float32Array(ACTION_LINE_COUNT);
    for (let i = 0; i < ACTION_LINE_COUNT; i += 1) {
      const a = (i / ACTION_LINE_COUNT) * Math.PI * 2;
      this.actionAngles[i] = a;
      this.actionRadii[i] = 0.72 + (i % 3) * 0.08;
      this.actionPhaseOffsets[i] = i * 0.37;
    }

    // 5. Pool de sprites HQ para onomatopeias de transição.
    const preloadTexts: readonly TransitionOnomatopoeia[] = [
      'CRASH!',
      'SPLASH!',
      'FREEZE!',
      'DROP!',
    ];
    for (let i = 0; i < preloadTexts.length; i += 1) {
      const text = preloadTexts[i];
      if (text) {
        this.getOrCreateOnomatopoeiaTexture(text);
      }
    }

    for (let i = 0; i < MAX_ONOMATOPOEIA; i += 1) {
      const material = new THREE.SpriteMaterial({
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.name = `fx_onomatopoeia_${i}`;
      sprite.visible = false;
      sprite.renderOrder = 999;
      this.scene.add(sprite);
      this.onomatopoeiaSlots.push({
        sprite,
        material,
        active: false,
        age: 0,
        life: 0.85,
        baseScaleX: 3.6,
        baseScaleY: 1.8,
        baseY: 0,
        currentText: '',
      });
    }
  }

  /** Anexa o grupo de linhas de ação à câmera (ou outro nó) para moldurar as bordas. */
  attachActionLinesTo(parent: THREE.Object3D): void {
    if (this.actionLinesGroup.parent === parent) {
      return;
    }
    parent.add(this.actionLinesGroup);
    this.actionLinesGroup.position.set(0, 0, -1.6);
    this.actionLinesGroup.rotation.set(0, 0, 0);
  }

  /** Atualiza orçamento máximo de partículas simultâneas (ex.: troca de QualityPreset). */
  setParticleBudget(budget: number): void {
    this.particleBudget = Math.max(0, Math.floor(budget));
  }

  /** Dispara faíscas amarelo/ciano de grind respeitando `particleBudget`. */
  emitGrindSparks(x: number, y: number, z: number, count = 6): void {
    if (this.disposed || this.particleBudget <= 0) {
      return;
    }
    const allowed = this.remainingBudget(count);
    for (let i = 0; i < allowed; i += 1) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_GRIND_SPARKS;
      const p = this.sparks[idx];
      if (!p) {
        continue;
      }
      if (!p.active) {
        this.activeSparkCount += 1;
      }
      const spreadX = (this.nextRand() - 0.5) * 4.4;
      const spreadY = 1.6 + this.nextRand() * 3.4;
      const backZ = 2.8 + this.nextRand() * 3.6;

      p.active = true;
      p.x = x + (this.nextRand() - 0.5) * 0.25;
      p.y = y + 0.05;
      p.z = z + (this.nextRand() - 0.5) * 0.2;
      p.vx = spreadX;
      p.vy = spreadY;
      p.vz = backZ;
      p.rx = this.nextRand() * Math.PI;
      p.ry = this.nextRand() * Math.PI;
      p.rz = this.nextRand() * Math.PI;
      p.spinX = (this.nextRand() - 0.5) * 14;
      p.spinY = (this.nextRand() - 0.5) * 14;
      p.spinZ = (this.nextRand() - 0.5) * 16;
      p.age = 0;
      p.life = 0.24 + this.nextRand() * 0.2;
      p.baseScaleX = 0.45 + this.nextRand() * 0.35;
      p.baseScaleY = 0.45 + this.nextRand() * 0.35;
      p.baseScaleZ = 1.45 + this.nextRand() * 1.1;
      p.colorIndex = idx % this.sparkPalette.length;

      const c = this.sparkPalette[p.colorIndex];
      if (c) {
        this.sparkMesh.setColorAt(idx, c);
      }
    }
    if (this.sparkMesh.instanceColor) {
      this.sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Dispara estrelas giratórias cômicas em queda ou stumble. */
  emitFallStars(x: number, y: number, z: number, count = 6): void {
    if (this.disposed || this.particleBudget <= 0) {
      return;
    }
    const allowed = this.remainingBudget(count);
    for (let i = 0; i < allowed; i += 1) {
      const idx = this.starCursor;
      this.starCursor = (this.starCursor + 1) % MAX_FALL_STARS;
      const p = this.stars[idx];
      if (!p) {
        continue;
      }
      if (!p.active) {
        this.activeStarCount += 1;
      }
      const angle = (i / Math.max(1, allowed)) * Math.PI * 2 + this.nextRand() * 0.4;
      const speed = 2.0 + this.nextRand() * 1.8;

      p.active = true;
      p.x = x + Math.cos(angle) * 0.25;
      p.y = y + 1.05;
      p.z = z + Math.sin(angle) * 0.25;
      p.vx = Math.cos(angle) * speed;
      p.vy = 2.4 + this.nextRand() * 1.6;
      p.vz = Math.sin(angle) * speed * 0.8;
      p.rx = 0;
      p.ry = angle;
      p.rz = 0;
      p.spinX = 4.5;
      p.spinY = 8.5;
      p.spinZ = (i % 2 === 0 ? 1 : -1) * 10.5;
      p.age = 0;
      p.life = 0.62 + this.nextRand() * 0.28;
      p.baseScaleX = 1.25;
      p.baseScaleY = 0.42;
      p.baseScaleZ = 1.25;
      p.colorIndex = idx % this.starPalette.length;

      const c = this.starPalette[p.colorIndex];
      if (c) {
        this.starMesh.setColorAt(idx, c);
      }
    }
    if (this.starMesh.instanceColor) {
      this.starMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Explode placas coloridas do outdoor HQ rompido durante a transição `"CRASH!"`. */
  emitBillboardBurst(x: number, y: number, z: number, count = 14): void {
    if (this.disposed || this.particleBudget <= 0) {
      return;
    }
    const allowed = this.remainingBudget(count);
    for (let i = 0; i < allowed; i += 1) {
      const idx = this.shardCursor;
      this.shardCursor = (this.shardCursor + 1) % MAX_BILLBOARD_SHARDS;
      const p = this.shards[idx];
      if (!p) {
        continue;
      }
      if (!p.active) {
        this.activeShardCount += 1;
      }
      const angle = (this.nextRand() - 0.5) * Math.PI * 1.3;
      const speed = 4.2 + this.nextRand() * 5.8;

      p.active = true;
      p.x = x + (this.nextRand() - 0.5) * 1.8;
      p.y = y + (this.nextRand() - 0.5) * 1.4;
      p.z = z + (this.nextRand() - 0.5) * 0.4;
      p.vx = Math.sin(angle) * speed;
      p.vy = 2.8 + this.nextRand() * 5.2;
      p.vz = -(3.5 + this.nextRand() * 6.5);
      p.rx = this.nextRand() * Math.PI;
      p.ry = this.nextRand() * Math.PI;
      p.rz = this.nextRand() * Math.PI;
      p.spinX = (this.nextRand() - 0.5) * 16;
      p.spinY = (this.nextRand() - 0.5) * 16;
      p.spinZ = (this.nextRand() - 0.5) * 18;
      p.age = 0;
      p.life = 0.65 + this.nextRand() * 0.45;
      p.baseScaleX = 0.65 + this.nextRand() * 1.15;
      p.baseScaleY = 0.55 + this.nextRand() * 1.05;
      p.baseScaleZ = 0.8 + this.nextRand() * 0.6;
      p.colorIndex = idx % this.shardPalette.length;

      const c = this.shardPalette[p.colorIndex];
      if (c) {
        this.shardMesh.setColorAt(idx, c);
      }
    }
    if (this.shardMesh.instanceColor) {
      this.shardMesh.instanceColor.needsUpdate = true;
    }
  }

  /**
   * Emite placa/billboard HQ de onomatopeia (`"CRASH!"`, `"SPLASH!"`, `"FREEZE!"`, `"DROP!"`)
   * com pop-in elástico e fade-out em `dt`. Zero alocação após pré-cache da textura.
   */
  emitOnomatopoeia(
    text: TransitionOnomatopoeia | (string & {}),
    x: number,
    y: number,
    z: number,
  ): void {
    if (this.disposed) {
      return;
    }
    const idx = this.onoCursor;
    this.onoCursor = (this.onoCursor + 1) % MAX_ONOMATOPOEIA;
    const slot = this.onomatopoeiaSlots[idx];
    if (!slot) {
      return;
    }
    if (!slot.active) {
      this.activeOnoCount += 1;
    }

    if (slot.currentText !== text) {
      const tex = this.getOrCreateOnomatopoeiaTexture(text);
      if (tex) {
        slot.material.map = tex;
        slot.material.needsUpdate = true;
      }
      slot.currentText = text;
    }

    slot.active = true;
    slot.age = 0;
    slot.life = 0.86;
    slot.baseScaleX = 3.8;
    slot.baseScaleY = 1.9;
    slot.baseY = y;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.set(0.01, 0.01, 1);
    slot.material.rotation = (this.nextRand() - 0.5) * 0.24;
    slot.material.opacity = 1;
    slot.sprite.visible = true;
  }

  /** Atualiza intensidade e ritmo das linhas de ação de velocidade nas bordas. */
  updateActionLines(speedRatio: number, dt: number): void {
    if (this.disposed) {
      return;
    }
    const safeDt = dt > 0 && dt < 0.25 ? dt : 0;
    const clampedSpeed = speedRatio < 0 ? 0 : speedRatio > 1.2 ? 1.2 : speedRatio;
    const targetStrength = clampedSpeed > 0.42 ? Math.min(1, (clampedSpeed - 0.42) / 0.58) : 0;
    const lerpT = safeDt > 0 ? 1 - Math.exp(-10 * safeDt) : 1;
    this.actionLineStrength += (targetStrength - this.actionLineStrength) * lerpT;

    if (this.actionLineStrength <= 0.01) {
      this.actionLinesGroup.visible = false;
      this.actionLineMat.opacity = 0;
      return;
    }

    this.actionLinesGroup.visible = true;
    this.actionLineTime += safeDt * (9 + clampedSpeed * 14);
    this.actionLineMat.opacity = Math.min(0.68, this.actionLineStrength * 0.68);

    for (let i = 0; i < ACTION_LINE_COUNT; i += 1) {
      const angle = this.actionAngles[i] ?? 0;
      const baseRadius = this.actionRadii[i] ?? 0.78;
      const phase = this.actionPhaseOffsets[i] ?? 0;
      const pulse = Math.sin(this.actionLineTime + phase) * 0.5 + 0.5;
      const radius = baseRadius + (1 - pulse) * 0.24 - this.actionLineStrength * 0.08;
      const sx = 0.55 + this.actionLineStrength * 0.85;
      const sy = 0.65 + pulse * 0.95 * this.actionLineStrength;

      this.tmpPos.set(Math.cos(angle) * radius * 0.68, Math.sin(angle) * radius * 1.12, 0);
      this.tmpEuler.set(0, 0, angle - Math.PI * 0.5);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sx, sy, 1);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.actionLinesMesh.setMatrixAt(i, this.tmpMatrix);
    }
    this.actionLinesMesh.instanceMatrix.needsUpdate = true;
  }

  /** Avança todos os pools ativos em `dt` segundos (zero alocação por frame). */
  update(dt: number): void {
    if (this.disposed) {
      return;
    }
    const safeDt = dt > 0 && dt < 0.25 ? dt : 0;
    if (safeDt === 0) {
      return;
    }

    this.activeSparkCount = this.stepParticlePool(
      this.sparks,
      this.sparkMesh,
      MAX_GRIND_SPARKS,
      safeDt,
      -13.5,
      true,
    );
    this.activeStarCount = this.stepParticlePool(
      this.stars,
      this.starMesh,
      MAX_FALL_STARS,
      safeDt,
      -7.5,
      false,
    );
    this.activeShardCount = this.stepParticlePool(
      this.shards,
      this.shardMesh,
      MAX_BILLBOARD_SHARDS,
      safeDt,
      -18.0,
      false,
    );

    let onoActive = 0;
    for (let i = 0; i < MAX_ONOMATOPOEIA; i += 1) {
      const slot = this.onomatopoeiaSlots[i];
      if (!slot || !slot.active) {
        continue;
      }
      slot.age += safeDt;
      if (slot.age >= slot.life) {
        slot.active = false;
        slot.sprite.visible = false;
        slot.material.opacity = 0;
        continue;
      }

      const u = slot.age / slot.life;
      let scaleFactor: number;
      let alpha: number;
      if (u < 0.16) {
        // Pop-in rápido com overshoot elástico estilo HQ!
        const t = u / 0.16;
        scaleFactor = t * t * (1.35 - 0.15 * t) * 1.15;
        alpha = Math.min(1, t * 2.2);
      } else if (u < 0.28) {
        const t = (u - 0.16) / 0.12;
        scaleFactor = 1.38 - t * 0.38;
        alpha = 1;
      } else if (u < 0.72) {
        scaleFactor = 1.0 + Math.sin(u * 26) * 0.04;
        alpha = 1;
      } else {
        const t = (u - 0.72) / 0.28;
        scaleFactor = 1.0 + t * 0.22;
        alpha = 1 - t * t;
      }

      slot.sprite.position.y = slot.baseY + u * 0.65;
      slot.sprite.scale.set(slot.baseScaleX * scaleFactor, slot.baseScaleY * scaleFactor, 1);
      slot.material.opacity = Math.max(0, alpha);
      onoActive += 1;
    }
    this.activeOnoCount = onoActive;
  }

  /** Total de instâncias VFX ativas em todos os pools. */
  getActiveCount(): number {
    return (
      this.activeSparkCount + this.activeStarCount + this.activeShardCount + this.activeOnoCount
    );
  }

  /** Quantidade de placas onomatopeicas HQ atualmente visíveis. */
  getActiveOnomatopoeiaCount(): number {
    return this.activeOnoCount;
  }

  /** Estimativa de draw calls emitidos pelo `VfxPool`. */
  getDrawCallEstimate(): number {
    let calls = 0;
    if (this.sparkMesh.count > 0) calls += 1;
    if (this.starMesh.count > 0) calls += 1;
    if (this.shardMesh.count > 0) calls += 1;
    if (this.actionLinesGroup.visible) calls += 1;
    calls += this.activeOnoCount;
    return calls;
  }

  /** Limpa instantaneamente todas as partículas, linhas de ação e onomatopeias ativas. */
  reset(): void {
    for (let i = 0; i < MAX_GRIND_SPARKS; i += 1) {
      const p = this.sparks[i];
      if (p) p.active = false;
    }
    for (let i = 0; i < MAX_FALL_STARS; i += 1) {
      const p = this.stars[i];
      if (p) p.active = false;
    }
    for (let i = 0; i < MAX_BILLBOARD_SHARDS; i += 1) {
      const p = this.shards[i];
      if (p) p.active = false;
    }
    for (let i = 0; i < MAX_ONOMATOPOEIA; i += 1) {
      const slot = this.onomatopoeiaSlots[i];
      if (slot) {
        slot.active = false;
        slot.sprite.visible = false;
        slot.material.opacity = 0;
      }
    }

    this.activeSparkCount = 0;
    this.activeStarCount = 0;
    this.activeShardCount = 0;
    this.activeOnoCount = 0;
    this.sparkMesh.count = 0;
    this.starMesh.count = 0;
    this.shardMesh.count = 0;
    this.actionLineStrength = 0;
    this.actionLinesGroup.visible = false;
    this.actionLineMat.opacity = 0;
  }

  /** Libera geometrias, materiais e texturas cacheadas. */
  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.reset();

    this.sparkMesh.removeFromParent();
    this.starMesh.removeFromParent();
    this.shardMesh.removeFromParent();
    this.actionLinesGroup.removeFromParent();

    this.sparkMesh.dispose();
    this.starMesh.dispose();
    this.shardMesh.dispose();
    this.actionLinesMesh.dispose();

    this.sparkGeo.dispose();
    this.starGeo.dispose();
    this.shardGeo.dispose();
    this.actionLineGeo.dispose();

    this.sparkMat.dispose();
    this.starMat.dispose();
    this.shardMat.dispose();
    this.actionLineMat.dispose();

    for (let i = 0; i < MAX_ONOMATOPOEIA; i += 1) {
      const slot = this.onomatopoeiaSlots[i];
      if (slot) {
        slot.sprite.removeFromParent();
        slot.material.dispose();
      }
    }
    for (const tex of this.onomatopoeiaTextures.values()) {
      tex.dispose();
    }
    this.onomatopoeiaTextures.clear();
  }

  private remainingBudget(requested: number): number {
    const used = this.activeSparkCount + this.activeStarCount + this.activeShardCount;
    const room = this.particleBudget - used;
    if (room <= 0) {
      return 0;
    }
    return requested < room ? requested : room;
  }

  private stepParticlePool(
    pool: PoolParticle[],
    mesh: THREE.InstancedMesh,
    capacity: number,
    dt: number,
    gravity: number,
    stretchWithSpeed: boolean,
  ): number {
    let writeIdx = 0;
    for (let i = 0; i < capacity; i += 1) {
      const p = pool[i];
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
      p.rx += p.spinX * dt;
      p.ry += p.spinY * dt;
      p.rz += p.spinZ * dt;

      const lifeT = 1 - p.age / p.life;
      const sx = p.baseScaleX * lifeT;
      const sy = p.baseScaleY * lifeT;
      const sz = p.baseScaleZ * (stretchWithSpeed ? 0.55 + lifeT * 0.9 : lifeT);

      this.tmpPos.set(p.x, p.y, p.z);
      this.tmpEuler.set(p.rx, p.ry, p.rz);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sx, sy, sz);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      mesh.setMatrixAt(writeIdx, this.tmpMatrix);

      const palette =
        mesh === this.sparkMesh
          ? this.sparkPalette
          : mesh === this.starMesh
            ? this.starPalette
            : this.shardPalette;
      const col = palette[p.colorIndex];
      if (col) {
        mesh.setColorAt(writeIdx, col);
      }

      writeIdx += 1;
    }

    mesh.count = writeIdx;
    if (writeIdx > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
    return writeIdx;
  }

  private getOrCreateOnomatopoeiaTexture(text: string): THREE.CanvasTexture | null {
    const cached = this.onomatopoeiaTextures.get(text);
    if (cached) {
      return cached;
    }
    if (typeof document === 'undefined') {
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }

    const style =
      (ONOMATOPOEIA_STYLES as Readonly<Record<string, OnomatopoeiaStyle>>)[text] ??
      DEFAULT_ONO_STYLE;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Starburst HQ atrás do texto.
    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.5;
    const spikes = 12;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i += 1) {
      const angle = (i / (spikes * 2)) * Math.PI * 2;
      const rx = i % 2 === 0 ? 116 : 74;
      const ry = i % 2 === 0 ? 58 : 34;
      const px = cx + Math.cos(angle) * rx;
      const py = cy + Math.sin(angle) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = style.burst;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = style.ink;
    ctx.stroke();

    // Segunda camada de brilho interno.
    ctx.beginPath();
    ctx.ellipse(cx, cy, 88, 36, -0.05, 0, Math.PI * 2);
    ctx.fillStyle = style.accent;
    ctx.fill();

    // Texto comic bold inclinado com sombra índigo dura (nunca preto puro).
    ctx.save();
    ctx.translate(cx, cy + 4);
    ctx.rotate(-0.06);
    ctx.font = '900 italic 48px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = style.ink;
    ctx.fillText(text, 5, 5);

    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = style.ink;
    ctx.strokeText(text, 0, 0);

    ctx.fillStyle = style.fill;
    ctx.fillText(text, 0, 0);
    ctx.restore();

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;

    this.onomatopoeiaTextures.set(text, texture);
    return texture;
  }

  private nextRand(): number {
    // LCG determinístico zero-GC.
    this.rngSeed = (Math.imul(this.rngSeed, 1664525) + 1013904223) >>> 0;
    return this.rngSeed / 4294967296;
  }
}

function createEmptyParticle(): PoolParticle {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    spinX: 0,
    spinY: 0,
    spinZ: 0,
    age: 0,
    life: 0.4,
    baseScaleX: 1,
    baseScaleY: 1,
    baseScaleZ: 1,
    colorIndex: 0,
  };
}
