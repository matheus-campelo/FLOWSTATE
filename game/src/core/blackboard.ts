/**
 * FLOWSTATE — Blackboard mutável pré-alocado da simulação core.
 *
 * Centraliza todo o estado interno da HFSM/simulação sem acoplamento a cena
 * e copia para `MutableRunnerSnapshot` in-place (zero alocação por frame).
 */

import {
  DEFAULT_CONTROL_CONFIG,
  STYLE_RANK_MULTIPLIERS,
  type DeathCause,
  type HitStopState,
  type LaneIndex,
  type LocomotionId,
  type ModalityId,
  type MutableRunnerSnapshot,
  type StyleRank,
  type SurfaceKind,
} from './contracts';

/** Buffer circular fixo pré-alocado de IDs para deduplicação sem `Set`/GC. */
export interface IdRingCache {
  readonly ids: string[];
  readonly capacity: number;
  writeIndex: number;
  count: number;
}

/** Cria um cache circular fixo pré-alocado de strings. */
export function createIdRingCache(capacity: number): IdRingCache {
  const cap = Math.max(8, capacity);
  const ids = new Array<string>(cap);
  for (let i = 0; i < cap; i += 1) {
    ids[i] = '';
  }
  return {
    ids,
    capacity: cap,
    writeIndex: 0,
    count: 0,
  };
}

/** Limpa o cache circular sem realocar o array subjacente. */
export function clearIdRingCache(cache: IdRingCache): void {
  for (let i = 0; i < cache.capacity; i += 1) {
    cache.ids[i] = '';
  }
  cache.writeIndex = 0;
  cache.count = 0;
}

/** Verifica se um ID já foi registrado recentemente no cache. */
export function hasIdInRingCache(cache: IdRingCache, id: string): boolean {
  const limit = cache.count;
  const ids = cache.ids;
  for (let i = 0; i < limit; i += 1) {
    if (ids[i] === id) {
      return true;
    }
  }
  return false;
}

/** Registra um ID no cache circular sobrescrevendo o mais antigo se cheio. */
export function addIdToRingCache(cache: IdRingCache, id: string): void {
  cache.ids[cache.writeIndex] = id;
  cache.writeIndex = (cache.writeIndex + 1) % cache.capacity;
  if (cache.count < cache.capacity) {
    cache.count += 1;
  }
}

/** Buffer circular fixo pré-alocado de chaves numéricas (`Int32Array`, zero-GC). */
export interface IntRingCache {
  readonly keys: Int32Array;
  readonly capacity: number;
  writeIndex: number;
  count: number;
}

/** Compõe chave numérica única `(instanceId << 8) | (index & 0xff)` para deduplicação por instância. */
export function makeInstanceItemKey(instanceId: number, index: number): number {
  return ((instanceId | 0) << 8) | (index & 0xff);
}

/** Cria um cache circular fixo pré-alocado de inteiros 32-bit. */
export function createIntRingCache(capacity: number): IntRingCache {
  const cap = Math.max(8, capacity);
  const keys = new Int32Array(cap);
  keys.fill(-1);
  return {
    keys,
    capacity: cap,
    writeIndex: 0,
    count: 0,
  };
}

/** Limpa o cache circular numérico sem realocar o `Int32Array`. */
export function clearIntRingCache(cache: IntRingCache): void {
  cache.keys.fill(-1);
  cache.writeIndex = 0;
  cache.count = 0;
}

/** Verifica se uma chave numérica já foi registrada recentemente no cache. */
export function hasIntInRingCache(cache: IntRingCache, key: number): boolean {
  const limit = cache.count;
  const keys = cache.keys;
  for (let i = 0; i < limit; i += 1) {
    if (keys[i] === key) {
      return true;
    }
  }
  return false;
}

/** Registra uma chave numérica no cache circular sobrescrevendo a mais antiga se cheio. */
export function addIntToRingCache(cache: IntRingCache, key: number): void {
  cache.keys[cache.writeIndex] = key;
  cache.writeIndex = (cache.writeIndex + 1) % cache.capacity;
  if (cache.count < cache.capacity) {
    cache.count += 1;
  }
}

/** Estado interno completo e mutável da simulação do corredor. */
export interface SimulationBlackboard {
  // Identidade da corrida
  seed: number;
  runActive: boolean;

  // Cinemática longitudinal e Floating Origin
  distanceMeters: number;
  worldZ: number;
  originOffsetMeters: number;
  lastOriginShiftMeters: number;
  speedMps: number;
  peakSpeedMps: number;

  // Cinemática lateral (faixas discretas e base para continuous_carve)
  laneIndex: LaneIndex;
  fromLaneIndex: LaneIndex;
  targetLaneIndex: LaneIndex;
  laneSwitchActive: boolean;
  laneSwitchElapsedSec: number;
  lateralX: number;
  lateralVelocityMps: number;

  // Cinemática vertical
  y: number;
  vy: number;
  groundElevationMeters: number;
  isGrounded: boolean;
  surfaceKind: SurfaceKind;
  isOverGap: boolean;
  isFastFalling: boolean;

  // HFSM
  modality: ModalityId;
  locomotion: LocomotionId;

  // Slide, Vault e Wall-run
  slideRemainingSec: number;
  vaultActive: boolean;
  vaultElapsedSec: number;
  vaultDurationSec: number;
  vaultStartY: number;
  vaultPeakY: number;
  wallRunSide: 'left' | 'right' | null;
  wallRunElapsedSec: number;
  wallRunMaxDurationSec: number;
  wallRunHoldExtended: boolean;
  holdActive: boolean;

  // Janelas de tolerância e fairness (em segundos / dt)
  coyoteRemainingSec: number;
  isStumbled: boolean;
  stumbleRemainingSec: number;
  stumbleRecoverySec: number;
  stumbleCount: number;
  invulnRemainingSec: number;

  // Hit-stop em dt
  readonly hitStop: HitStopState;

  // Progressão, estilo e ritmo
  coins: number;
  bestDistanceMeters: number;
  districtIndex: number;
  isInBreather: boolean;
  breatherRemainingSec: number;
  elapsedRunSec: number;
  lastTransitionElapsedSec: number;
  flowScore: number;
  styleRank: StyleRank;
  peakStyleRank: StyleRank;
  comboCount: number;
  maxComboCount: number;
  comboMultiplier: number;
  beatPhase: number;
  activeTransitionId: string | null;
  steppedAnimEnabled: boolean;

  // M1: Skate, ritmo e transição
  ollieChargeRatio: number;
  isGrinding: boolean;
  activeTrick: string | null;
  comboIntensity: number;
  onBeatStreak: number;
  transitionProgress: number;

  // Morte justa
  deathCause: DeathCause | null;

  // Caches circulares de deduplicação (zero-GC)
  readonly collectedIds: IdRingCache;
  readonly grazedIds: IdRingCache;
  readonly nearMissIds: IdRingCache;
  readonly vaultedIds: IdRingCache;
  readonly collectedKeys: IntRingCache;
  readonly grazedKeys: IntRingCache;
  readonly nearMissKeys: IntRingCache;
  readonly vaultedKeys: IntRingCache;
  readonly portalCrossedKeys: IntRingCache;
}

/** Cria um `SimulationBlackboard` pré-alocado com valores iniciais seguros. */
export function createBlackboard(
  bestDistanceMeters = 0,
  steppedAnimEnabled = DEFAULT_CONTROL_CONFIG.steppedAnimation15Fps,
  seed = 1,
): SimulationBlackboard {
  return {
    seed,
    runActive: false,

    distanceMeters: 0,
    worldZ: 0,
    originOffsetMeters: 0,
    lastOriginShiftMeters: 0,
    speedMps: 0,
    peakSpeedMps: 0,

    laneIndex: 1,
    fromLaneIndex: 1,
    targetLaneIndex: 1,
    laneSwitchActive: false,
    laneSwitchElapsedSec: 0,
    lateralX: 0,
    lateralVelocityMps: 0,

    y: 0,
    vy: 0,
    groundElevationMeters: 0,
    isGrounded: true,
    surfaceKind: 'asphalt',
    isOverGap: false,
    isFastFalling: false,

    modality: 'parkour',
    locomotion: 'grounded',

    slideRemainingSec: 0,
    vaultActive: false,
    vaultElapsedSec: 0,
    vaultDurationSec: 0.28,
    vaultStartY: 0,
    vaultPeakY: 1.25,
    wallRunSide: null,
    wallRunElapsedSec: 0,
    wallRunMaxDurationSec: 0,
    wallRunHoldExtended: false,
    holdActive: false,

    coyoteRemainingSec: 0,
    isStumbled: false,
    stumbleRemainingSec: 0,
    stumbleRecoverySec: 0,
    stumbleCount: 0,
    invulnRemainingSec: 0,

    hitStop: {
      active: false,
      remainingSec: 0,
      durationSec: 0,
      reason: 'none',
    },

    coins: 0,
    bestDistanceMeters,
    districtIndex: 0,
    isInBreather: true,
    breatherRemainingSec: 0,
    elapsedRunSec: 0,
    lastTransitionElapsedSec: -1,
    flowScore: 0,
    styleRank: 'D',
    peakStyleRank: 'D',
    comboCount: 0,
    maxComboCount: 0,
    comboMultiplier: STYLE_RANK_MULTIPLIERS.D,
    beatPhase: 0,
    activeTransitionId: null,
    steppedAnimEnabled,

    ollieChargeRatio: 0,
    isGrinding: false,
    activeTrick: null,
    comboIntensity: 0,
    onBeatStreak: 0,
    transitionProgress: 0,

    deathCause: null,

    collectedIds: createIdRingCache(128),
    grazedIds: createIdRingCache(64),
    nearMissIds: createIdRingCache(64),
    vaultedIds: createIdRingCache(64),
    collectedKeys: createIntRingCache(256),
    grazedKeys: createIntRingCache(64),
    nearMissKeys: createIntRingCache(64),
    vaultedKeys: createIntRingCache(64),
    portalCrossedKeys: createIntRingCache(32),
  };
}

/** Reinicia todos os campos do blackboard in-place (zero alocação). */
export function resetBlackboard(
  bb: SimulationBlackboard,
  options?: {
    readonly seed?: number;
    readonly modality?: ModalityId;
    readonly bestDistanceMeters?: number;
    readonly steppedAnimEnabled?: boolean;
    readonly initialSpeedMps?: number;
  },
): void {
  if (options?.seed !== undefined) {
    bb.seed = options.seed;
  }
  if (options?.bestDistanceMeters !== undefined) {
    bb.bestDistanceMeters = options.bestDistanceMeters;
  }
  if (options?.steppedAnimEnabled !== undefined) {
    bb.steppedAnimEnabled = options.steppedAnimEnabled;
  }

  bb.runActive = true;
  bb.distanceMeters = 0;
  bb.worldZ = 0;
  bb.originOffsetMeters = 0;
  bb.lastOriginShiftMeters = 0;
  bb.speedMps = options?.initialSpeedMps ?? 0;
  bb.peakSpeedMps = bb.speedMps;

  bb.laneIndex = 1;
  bb.fromLaneIndex = 1;
  bb.targetLaneIndex = 1;
  bb.laneSwitchActive = false;
  bb.laneSwitchElapsedSec = 0;
  bb.lateralX = 0;
  bb.lateralVelocityMps = 0;

  bb.y = 0;
  bb.vy = 0;
  bb.groundElevationMeters = 0;
  bb.isGrounded = true;
  bb.surfaceKind = 'asphalt';
  bb.isOverGap = false;
  bb.isFastFalling = false;

  bb.modality = options?.modality ?? 'parkour';
  bb.locomotion = 'grounded';

  bb.slideRemainingSec = 0;
  bb.vaultActive = false;
  bb.vaultElapsedSec = 0;
  bb.vaultDurationSec = 0.28;
  bb.vaultStartY = 0;
  bb.vaultPeakY = 1.25;
  bb.wallRunSide = null;
  bb.wallRunElapsedSec = 0;
  bb.wallRunMaxDurationSec = 0;
  bb.wallRunHoldExtended = false;
  bb.holdActive = false;

  bb.coyoteRemainingSec = 0;
  bb.isStumbled = false;
  bb.stumbleRemainingSec = 0;
  bb.stumbleRecoverySec = 0;
  bb.stumbleCount = 0;
  bb.invulnRemainingSec = 0;

  bb.hitStop.active = false;
  bb.hitStop.remainingSec = 0;
  bb.hitStop.durationSec = 0;
  bb.hitStop.reason = 'none';

  bb.coins = 0;
  bb.districtIndex = 0;
  bb.isInBreather = true;
  bb.breatherRemainingSec = 0;
  bb.elapsedRunSec = 0;
  bb.lastTransitionElapsedSec = -1;
  bb.flowScore = 0;
  bb.styleRank = 'D';
  bb.peakStyleRank = 'D';
  bb.comboCount = 0;
  bb.maxComboCount = 0;
  bb.comboMultiplier = STYLE_RANK_MULTIPLIERS.D;
  bb.beatPhase = 0;
  bb.activeTransitionId = null;

  bb.ollieChargeRatio = 0;
  bb.isGrinding = false;
  bb.activeTrick = null;
  bb.comboIntensity = 0;
  bb.onBeatStreak = 0;
  bb.transitionProgress = 0;

  bb.deathCause = null;

  clearIdRingCache(bb.collectedIds);
  clearIdRingCache(bb.grazedIds);
  clearIdRingCache(bb.nearMissIds);
  clearIdRingCache(bb.vaultedIds);
  clearIntRingCache(bb.collectedKeys);
  clearIntRingCache(bb.grazedKeys);
  clearIntRingCache(bb.nearMissKeys);
  clearIntRingCache(bb.vaultedKeys);
  clearIntRingCache(bb.portalCrossedKeys);
}

/**
 * Sincroniza o estado interno do blackboard para o snapshot read-only consumido
 * por render, áudio e HUD — 100% in-place, zero alocação.
 */
export function syncSnapshot(
  bb: SimulationBlackboard,
  out: MutableRunnerSnapshot,
): void {
  out.distanceMeters = bb.distanceMeters;
  out.originOffsetMeters = bb.originOffsetMeters;
  out.laneIndex = bb.laneIndex;
  out.lateralX = bb.lateralX;
  out.y = bb.y;
  out.vy = bb.vy;
  out.speedMps = bb.speedMps;
  out.modality = bb.modality;
  out.locomotion = bb.locomotion;
  out.isStumbled = bb.isStumbled;
  out.stumbleRemainingSec = bb.stumbleRemainingSec;
  out.coins = bb.coins;
  out.bestDistanceMeters = bb.bestDistanceMeters;
  out.districtIndex = bb.districtIndex;
  out.isInBreather = bb.isInBreather;
  out.deathCause = bb.deathCause;
  out.steppedAnimEnabled = bb.steppedAnimEnabled;
  out.beatPhase = bb.beatPhase;
  out.styleRank = bb.styleRank;
  out.comboCount = bb.comboCount;
  out.comboMultiplier = bb.comboMultiplier;
  out.activeTransitionId = bb.activeTransitionId;
  out.elapsedRunSec = bb.elapsedRunSec;
  out.flowScore = bb.flowScore;
  out.invulnRemainingSec = bb.invulnRemainingSec;
  out.wallRunSide = bb.wallRunSide;
  out.ollieChargeRatio = bb.ollieChargeRatio;
  out.isGrinding = bb.isGrinding;
  out.activeTrick = bb.activeTrick;
  out.comboIntensity = bb.comboIntensity;
  out.onBeatStreak = bb.onBeatStreak;
  out.transitionProgress = bb.transitionProgress;
}
