/**
 * Streamer determinístico de chunks com pool pré-alocado de slots (zero-GC).
 *
 * Garantias:
 * - PRNG determinístico Mulberry32 por semente (`seed`).
 * - Encadeia apenas chunks cuja interseção `exitLaneMask ∩ entryLaneMask` é não-nula
 *   e que passam em `validateChunkSolvability` na velocidade projetada.
 * - Suporta `requestDistrictPortal()` (enfileira portal visual + ≥5 s de chunks breather)
 *   e `shiftOrigin(deltaMeters)` para Floating Origin a cada 1000 m.
 * - Nenhum array ou slot é alocado por frame durante `update()`.
 */

import {
  LANE_MASK,
  hasCommonLane,
  type ChunkDescriptor,
  type DifficultyBand,
  type LaneMask,
  type MovementProfile,
} from '../core/contracts';
import {
  isAssistiveObstacle,
  isHardBlocker,
  writeSolvabilityMetrics,
} from './solvability';

/** Slot mutável pré-alocado representando um chunk ativo no espaço de mundo. */
export interface ActiveChunkSlot {
  active: boolean;
  /** Identificador sequencial monotônico da instância na corrida. */
  instanceId: number;
  /** Posição longitudinal inicial (relativa à origem flutuante atual) em metros (m). */
  zStartMeters: number;
  /** Posição longitudinal final (`zStartMeters + descriptor.lengthMeters`) em metros (m). */
  zEndMeters: number;
  /** Referência imutável ao descritor curado do chunk. */
  descriptor: ChunkDescriptor;
}

export interface ChunkStreamerConfig {
  readonly seed: number;
  readonly profile: MovementProfile;
  readonly chunks: readonly ChunkDescriptor[];
  readonly portalChunk: ChunkDescriptor;
  readonly breatherChunk: ChunkDescriptor;
  /** Máximo de slots simultâneos pré-alocados no buffer circular. */
  readonly maxActiveSlots?: number;
  /** Distância mínima mantida à frente do jogador em metros (m). */
  readonly lookAheadMeters?: number;
  /** Distância atrás do jogador antes de reciclar um chunk em metros (m). */
  readonly recycleBehindMeters?: number;
  /** Duração mínima do intervalo seguro de respiro pós-portal em segundos (s). */
  readonly breatherDurationSec?: number;
}

/** PRNG determinístico Mulberry32 retornando `[0, 1)`. */
export class Mulberry32 {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  reset(seed: number): void {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) {
      return 0;
    }
    return Math.floor(this.next() * maxExclusive);
  }
}

const DEFAULT_MAX_ACTIVE_SLOTS = 12;
const DEFAULT_LOOK_AHEAD_METERS = 160;
const DEFAULT_RECYCLE_BEHIND_METERS = 25;
const DEFAULT_BREATHER_DURATION_SEC = 5.0;

/** Limite de candidatos avaliados inline sem alocação (array pré-alocado). */
const MAX_CANDIDATES_BUFFER = 64;

interface MutableSolvabilityMetrics {
  airTimeSec: number;
  maxJumpHeightMeters: number;
  maxSafeGapMeters: number;
  minObstacleSpacingMeters: number;
}

/**
 * Verificação rápida zero-GC se um chunk respeita solvabilidade na velocidade informada.
 * Usada no hot path de streaming; a validação detalhada completa está em `validateChunkSolvability`.
 */
function isChunkPlayableAtSpeed(
  chunk: ChunkDescriptor,
  profile: MovementProfile,
  speedMps: number,
  prevExitMask: LaneMask,
  metrics: MutableSolvabilityMetrics,
): boolean {
  if (!hasCommonLane(prevExitMask, chunk.entryLaneMask)) {
    return false;
  }
  writeSolvabilityMetrics(profile, speedMps, metrics);
  const obstacles = chunk.obstacles;
  let prevZEnd = -metrics.minObstacleSpacingMeters;
  let seenNonAssistive = false;

  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (obs === undefined || isAssistiveObstacle(obs)) {
      continue;
    }
    if (obs.kind === 'gap' && obs.lengthMeters > metrics.maxSafeGapMeters) {
      return false;
    }
    if (isHardBlocker(obs, metrics) && (obs.laneMask & LANE_MASK.ALL) === LANE_MASK.ALL) {
      return false;
    }
    if (obs.zOffsetMeters > prevZEnd + 0.05) {
      const gap = obs.zOffsetMeters - prevZEnd;
      if (seenNonAssistive && gap < metrics.minObstacleSpacingMeters) {
        return false;
      }
      const end = obs.zOffsetMeters + obs.lengthMeters;
      if (end > prevZEnd) {
        prevZEnd = end;
      }
    } else {
      const end = obs.zOffsetMeters + obs.lengthMeters;
      if (end > prevZEnd) {
        prevZEnd = end;
      }
    }
    seenNonAssistive = true;
  }
  return true;
}

export class ChunkStreamer {
  private readonly profile: MovementProfile;
  private readonly library: readonly ChunkDescriptor[];
  private readonly portalChunk: ChunkDescriptor;
  private readonly breatherChunk: ChunkDescriptor;
  private readonly maxActiveSlots: number;
  private readonly lookAheadMeters: number;
  private readonly recycleBehindMeters: number;
  private readonly breatherDurationSec: number;

  private readonly rng: Mulberry32;
  private readonly slots: ActiveChunkSlot[] = [];
  private readonly candidateIndices: Int32Array;
  private readonly fallbackIndices: Int32Array;
  private readonly scratchMetrics: MutableSolvabilityMetrics = {
    airTimeSec: 0,
    maxJumpHeightMeters: 0,
    maxSafeGapMeters: 0,
    minObstacleSpacingMeters: 0,
  };

  private nextInstanceId = 1;
  private tailZ = 0;
  private lastChunk: ChunkDescriptor;
  private lastDifficultyBand: DifficultyBand = 0;
  private portalPending = false;
  private breathersRemaining = 0;

  constructor(config: ChunkStreamerConfig) {
    this.profile = config.profile;
    this.library = config.chunks;
    this.portalChunk = config.portalChunk;
    this.breatherChunk = config.breatherChunk;
    this.maxActiveSlots = config.maxActiveSlots ?? DEFAULT_MAX_ACTIVE_SLOTS;
    this.lookAheadMeters = config.lookAheadMeters ?? DEFAULT_LOOK_AHEAD_METERS;
    this.recycleBehindMeters = config.recycleBehindMeters ?? DEFAULT_RECYCLE_BEHIND_METERS;
    this.breatherDurationSec = config.breatherDurationSec ?? DEFAULT_BREATHER_DURATION_SEC;

    this.rng = new Mulberry32(config.seed);
    this.lastChunk = config.breatherChunk;

    const bufferSize = Math.max(MAX_CANDIDATES_BUFFER, config.chunks.length);
    this.candidateIndices = new Int32Array(bufferSize);
    this.fallbackIndices = new Int32Array(bufferSize);

    for (let i = 0; i < this.maxActiveSlots; i += 1) {
      this.slots.push({
        active: false,
        instanceId: 0,
        zStartMeters: 0,
        zEndMeters: 0,
        descriptor: config.breatherChunk,
      });
    }

    this.reset(config.seed);
  }

  /** Reinicia o streamer deterministicamente para uma nova corrida. */
  reset(seed: number): void {
    this.rng.reset(seed);
    this.nextInstanceId = 1;
    this.tailZ = 0;
    this.portalPending = false;
    this.breathersRemaining = 0;
    this.lastChunk = this.breatherChunk;
    this.lastDifficultyBand = 0;

    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined) {
        slot.active = false;
        slot.instanceId = 0;
        slot.zStartMeters = 0;
        slot.zEndMeters = 0;
        slot.descriptor = this.breatherChunk;
      }
    }

    // Primeiro chunk sempre é um respiro seguro sob os pés do jogador na largada.
    this.enqueueDescriptor(this.breatherChunk);
    this.fillAhead(0, this.profile.baseSpeedMps, 1);
  }

  /**
   * Solicita inserção de um portal visual de próximo distrito seguido por
   * pelo menos `breatherDurationSec` (padrão 5 s) de chunks de respiro seguros.
   */
  requestDistrictPortal(projectedSpeedMps = this.profile.baseSpeedMps): void {
    this.portalPending = true;
    const speed = projectedSpeedMps > 1 ? projectedSpeedMps : this.profile.baseSpeedMps;
    const breatherLength = Math.max(1, this.breatherChunk.lengthMeters);
    const minNeeded = Math.ceil((speed * this.breatherDurationSec) / breatherLength);
    this.breathersRemaining = Math.max(1, minNeeded);
  }

  /**
   * Atualiza o buffer de chunks à frente do jogador e recicla os que já passaram.
   * Zero alocação por frame.
   */
  update(
    playerWorldZ: number,
    projectedSpeedMps: number,
    targetDifficultyBand: DifficultyBand,
  ): void {
    const recycleThreshold = playerWorldZ - this.recycleBehindMeters;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && slot.active && slot.zEndMeters < recycleThreshold) {
        slot.active = false;
      }
    }

    this.fillAhead(playerWorldZ, projectedSpeedMps, targetDifficultyBand);
  }

  /**
   * Desloca todos os slots ativos e `tailZ` para Floating Origin.
   * Zero alocação por chamada.
   */
  shiftOrigin(deltaMeters: number): void {
    if (deltaMeters === 0) {
      return;
    }
    this.tailZ -= deltaMeters;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && slot.active) {
        slot.zStartMeters -= deltaMeters;
        slot.zEndMeters -= deltaMeters;
      }
    }
  }

  /**
   * Retorna o array interno pré-alocado de slots (somente leitura pelo chamador).
   * Verifique `slot.active` antes de consumir cada elemento.
   */
  getSlots(): readonly ActiveChunkSlot[] {
    return this.slots;
  }

  /** Retorna a quantidade atual de chunks ativos. */
  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && slot.active) {
        count += 1;
      }
    }
    return count;
  }

  /** Indica se há um portal pendente para inserção no próximo slot. */
  isPortalPending(): boolean {
    return this.portalPending;
  }

  /** Indica se ainda restam chunks breather enfileirados após o portal. */
  getPendingBreatherCount(): number {
    return this.breathersRemaining;
  }

  /** Preenche slots ativos até atingir `playerWorldZ + lookAheadMeters`. */
  private fillAhead(
    playerWorldZ: number,
    projectedSpeedMps: number,
    targetDifficultyBand: DifficultyBand,
  ): void {
    const horizonZ = playerWorldZ + this.lookAheadMeters;
    while (this.tailZ < horizonZ) {
      const slot = this.findFreeSlot();
      if (slot === undefined) {
        break;
      }
      const nextChunk = this.pickNextChunk(projectedSpeedMps, targetDifficultyBand);
      this.assignSlot(slot, nextChunk);
    }
  }

  private enqueueDescriptor(descriptor: ChunkDescriptor): void {
    const slot = this.findFreeSlot();
    if (slot === undefined) {
      return;
    }
    this.assignSlot(slot, descriptor);
  }

  private assignSlot(slot: ActiveChunkSlot, descriptor: ChunkDescriptor): void {
    slot.active = true;
    slot.instanceId = this.nextInstanceId;
    this.nextInstanceId += 1;
    slot.zStartMeters = this.tailZ;
    slot.zEndMeters = this.tailZ + descriptor.lengthMeters;
    slot.descriptor = descriptor;

    this.tailZ = slot.zEndMeters;
    this.lastChunk = descriptor;
    this.lastDifficultyBand = descriptor.difficultyBand;
  }

  private findFreeSlot(): ActiveChunkSlot | undefined {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined && !slot.active) {
        return slot;
      }
    }
    return undefined;
  }

  private pickNextChunk(
    projectedSpeedMps: number,
    targetDifficultyBand: DifficultyBand,
  ): ChunkDescriptor {
    if (this.portalPending) {
      this.portalPending = false;
      return this.portalChunk;
    }
    if (this.breathersRemaining > 0) {
      this.breathersRemaining -= 1;
      return this.breatherChunk;
    }

    const prevExitMask = this.lastChunk.exitLaneMask;
    let preferredCount = 0;
    let fallbackCount = 0;

    for (let i = 0; i < this.library.length; i += 1) {
      const candidate = this.library[i];
      if (candidate === undefined) {
        continue;
      }
      if (!isChunkPlayableAtSpeed(candidate, this.profile, projectedSpeedMps, prevExitMask, this.scratchMetrics)) {
        continue;
      }
      // Evita repetir imediatamente o mesmo chunk quando há alternativas.
      if (candidate.id === this.lastChunk.id && this.library.length > 1) {
        continue;
      }

      this.fallbackIndices[fallbackCount] = i;
      fallbackCount += 1;

      if (Math.abs(candidate.difficultyBand - targetDifficultyBand) <= 1) {
        this.candidateIndices[preferredCount] = i;
        preferredCount += 1;
      }
    }

    if (preferredCount > 0) {
      const picked = this.candidateIndices[this.rng.nextInt(preferredCount)];
      if (picked !== undefined) {
        const chunk = this.library[picked];
        if (chunk !== undefined) {
          return chunk;
        }
      }
    }

    if (fallbackCount > 0) {
      const picked = this.fallbackIndices[this.rng.nextInt(fallbackCount)];
      if (picked !== undefined) {
        const chunk = this.library[picked];
        if (chunk !== undefined) {
          return chunk;
        }
      }
    }

    // Último recurso garantidamente seguro e compatível com qualquer máscara.
    return this.breatherChunk;
  }

  /** Retorna o `difficultyBand` do último chunk enfileirado. */
  getLastDifficultyBand(): DifficultyBand {
    return this.lastDifficultyBand;
  }
}
