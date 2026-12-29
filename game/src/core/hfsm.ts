/**
 * FLOWSTATE — HFSM em 2 camadas, física determinística, colisão AABB/faixa,
 * soft stumble (3 s), vault automático, wall-run com hold, hit-stop (dt),
 * near-miss (<0.35 m), morte justa explicável em PT-BR e store de recorde local.
 *
 * Regras:
 * - ZERO imports de `three`, `@capacitor/*` ou globals de DOM.
 * - ZERO alocação por frame no caminho quente (`step`).
 * - Todas as janelas temporais em segundos (`dt`), nunca frames fixos.
 */

import {
  addIntToRingCache,
  createBlackboard,
  hasIntInRingCache,
  makeInstanceItemKey,
  resetBlackboard,
  syncSnapshot,
  type SimulationBlackboard,
} from './blackboard';
import {
  CANONICAL_LANE_SWITCH_SEC,
  DEATH_CAUSE_MESSAGES,
  DEFAULT_CONTROL_CONFIG,
  DEFAULT_MOVEMENT_CONTRACT,
  STYLE_RANK_MULTIPLIERS,
  STYLE_RANKS,
  countOpenLanes,
  createInitialRunnerSnapshot,
  hasLane,
  type ChunkDescriptor,
  type ControlConfig,
  type DeathCause,
  type DeathCauseCode,
  type GameEventMap,
  type GestureType,
  type HitStopReason,
  type IEventBus,
  type LaneIndex,
  type ModalityId,
  type MovementProfile,
  type MutableRunnerSnapshot,
  type ObstacleDescriptor,
  type ObstacleKind,
  type RunnerSnapshot,
  type StyleRank,
  type TransitionOnomatopoeia,
} from './contracts';
import {
  DifficultyCurve,
  type SawtoothDifficultyConfig,
  type SawtoothState,
} from './difficulty-curve';
import { EventBus } from './event-bus';
import { FloatingOrigin } from './floating-origin';
import { InputBuffer } from './input-buffer';

// ============================================================================
// Constantes Físicas do Corredor (M0 Parkour padrão / Fallback + M1 Skate)
// ============================================================================

const PLAYER_HALF_WIDTH_METERS = 0.35;
const PLAYER_STANDING_HEIGHT_METERS = 1.8;
const PLAYER_SLIDE_HEIGHT_METERS = 0.85;
const COLLECTIBLE_PICKUP_RADIUS_X = 0.85;
const COLLECTIBLE_PICKUP_RADIUS_Y = 1.15;
const COLLECTIBLE_PICKUP_RADIUS_Z = 0.95;
const VAULT_WINDOW_BEFORE_METERS = 2.2;
const VAULT_WINDOW_INTO_METERS = 0.65;
const VAULT_DURATION_SEC = 0.28;
const WALL_RUN_ENTRY_BEFORE_METERS = 1.2;
const WALL_RUN_EXIT_AFTER_METERS = 0.35;
const WALL_RUN_DEFAULT_RATIO_NO_HOLD = 0.5;
const STUMBLE_STAGGER_SEC = 0.24;
const GAP_FALL_DEATH_Y_METERS = -2.0;
const GAP_FALL_EXIT_DEATH_MARGIN_METERS = 0.30;
const NEAR_MISS_BASE_BONUS = 50;
const VAULT_FLOW_BONUS = 75;
const COIN_FLOW_BONUS = 10;
const FLOW_ORB_BONUS = 100;
const BILLBOARD_SMASH_BONUS = 150;
const ON_BEAT_MULTIPLIER = 1.25;
const DEFAULT_REVIVE_INVULN_SEC = 4.0;
const CARVE_ACCELERATION_MPS2 = 38.0;
const CARVE_MAX_SPEED_MPS = 14.0;
const CARVE_DAMPING_PER_SEC = 10.0;

// Constantes Skate (M1)
const SKATE_OLLIE_CHARGE_MAX_SEC = 0.65;
const SKATE_OLLIE_MAX_VELOCITY_BONUS = 0.45;
const SKATE_RAMP_LAUNCH_MULTIPLIER = 1.48;
const SKATE_GRIND_MAGNET_X_METERS = 1.15;
const SKATE_GRIND_HEIGHT_TOLERANCE_METERS = 1.05;
const SKATE_GRIND_POINTS_PER_SEC = 180;
const SKATE_TRICK_DURATION_SEC = 0.48;
const SKATE_TRICK_CLEAN_GRACE_SEC = 0.14;
const SKATE_TRICK_MIN_AIR_Y_METERS = 0.35;
const SKATE_TRICK_BASE_POINTS = 140;
const SKATE_MANUAL_DURATION_MULTIPLIER = 1.3;
const TRANSITION_PERFECT_BONUS_DEFAULT = 300;

/** Perfil Parkour fallback caso nenhum perfil externo seja injetado (sincronizado com `PARKOUR_PROFILE`). */
export const DEFAULT_PARKOUR_PROFILE: MovementProfile = {
  modality: 'parkour',
  lateralMode: 'discrete_lanes',
  laneSwitchDurationSec: CANONICAL_LANE_SWITCH_SEC.parkour,
  laneWidthMeters: 2.2,
  baseSpeedMps: 14,
  maxSpeedMps: 24,
  jumpVelocityMps: 13.5,
  gravityMps2: 34,
  fastFallGravityMultiplier: 2.8,
  coyoteTimeSec: DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec,
  inputBufferSec: DEFAULT_MOVEMENT_CONTRACT.inputBufferSec,
  slideDurationSec: 0.65,
  wallRunDurationSec: 1.6,
  fovMinDeg: DEFAULT_MOVEMENT_CONTRACT.fovMinDeg,
  fovMaxDeg: DEFAULT_MOVEMENT_CONTRACT.fovMaxDeg,
  dutchAngleMaxDeg: 0,
  playerLengthMeters: 0.8,
  reactionTimeBaseSec: DEFAULT_MOVEMENT_CONTRACT.reactionTimeBaseSec,
  reactionTimePeakSec: DEFAULT_MOVEMENT_CONTRACT.reactionTimePeakSec,
  safetyGapMargin: DEFAULT_MOVEMENT_CONTRACT.safetyGapMargin,
  softStumbleToleranceMeters:
    DEFAULT_MOVEMENT_CONTRACT.softStumbleToleranceMeters,
  softStumbleWindowSec: DEFAULT_MOVEMENT_CONTRACT.softStumbleWindowSec,
  hitStopPerfectSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  hitStopShieldSec: DEFAULT_MOVEMENT_CONTRACT.hitStopShieldSec,
  nearMissDistanceMeters: DEFAULT_MOVEMENT_CONTRACT.nearMissDistanceMeters,
  postTransitionInvulnSec: DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec,
} as const;

/** Instância posicionada de um chunk no espaço longitudinal atual (pós-rebase). */
export interface ActiveChunkEntry {
  readonly chunk: ChunkDescriptor;
  /** Coordenada Z inicial do chunk no mesmo espaço de `bb.worldZ` (m). */
  readonly zStartMeters: number;
  /** ID monotônico da instância na corrida (evita colisão ao reutilizar o mesmo `ChunkDescriptor`). */
  readonly instanceId?: number;
}

// ============================================================================
// Store de Recorde Local (Storage injetável + fallback em memória)
// ============================================================================

/** Interface mínima compatível com `localStorage` e mocks em Node. */
export interface KeyValueStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface LocalBestStore {
  getBest(): number;
  setBest(distanceMeters: number): number;
  /** Atualiza se `distanceMeters > best`; retorna `{ best, isNewRecord }`. */
  submitRun(distanceMeters: number): {
    readonly best: number;
    readonly isNewRecord: boolean;
  };
  clear(): void;
}

const DEFAULT_BEST_STORAGE_KEY = 'flowstate.bestDistanceMeters.v1';

/**
 * Cria um store de recorde local seguro para browser e Node/Vitest.
 * Se nenhum storage for injetado, tenta `globalThis.localStorage` e cai em memória.
 */
export function createLocalBestStore(
  storage?: KeyValueStorageLike | null,
  storageKey = DEFAULT_BEST_STORAGE_KEY,
): LocalBestStore {
  let backing: KeyValueStorageLike | null = null;
  if (storage !== undefined) {
    backing = storage;
  } else {
    try {
      const candidate = (
        globalThis as { localStorage?: KeyValueStorageLike }
      ).localStorage;
      if (
        candidate !== undefined &&
        typeof candidate.getItem === 'function' &&
        typeof candidate.setItem === 'function'
      ) {
        backing = candidate;
      }
    } catch {
      backing = null;
    }
  }

  let memoryValue = 0;

  const parseBest = (raw: string | null): number => {
    if (raw === null) {
      return 0;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };

  const getBest = (): number => {
    if (backing !== null) {
      try {
        memoryValue = parseBest(backing.getItem(storageKey));
      } catch {
        // Falha de quota/privacidade: mantém cache em memória.
      }
    }
    return memoryValue;
  };

  const setBest = (distanceMeters: number): number => {
    const safe =
      Number.isFinite(distanceMeters) && distanceMeters > 0
        ? distanceMeters
        : 0;
    memoryValue = safe;
    if (backing !== null) {
      try {
        backing.setItem(storageKey, String(safe));
      } catch {
        // Ignora erro de persistência sem quebrar a corrida.
      }
    }
    return memoryValue;
  };

  const submitRun = (
    distanceMeters: number,
  ): { readonly best: number; readonly isNewRecord: boolean } => {
    const current = getBest();
    const safe =
      Number.isFinite(distanceMeters) && distanceMeters > 0
        ? distanceMeters
        : 0;
    if (safe > current) {
      setBest(safe);
      return { best: safe, isNewRecord: true };
    }
    return { best: current, isNewRecord: false };
  };

  const clear = (): void => {
    memoryValue = 0;
    if (backing !== null && typeof backing.removeItem === 'function') {
      try {
        backing.removeItem(storageKey);
      } catch {
        // Ignora erro de persistência.
      }
    }
  };

  return { getBest, setBest, submitRun, clear };
}

// ============================================================================
// Tipos mutáveis de payload para emissão zero-GC no EventBus
// ============================================================================

type MutablePayload<K extends keyof GameEventMap> = {
  -readonly [P in keyof GameEventMap[K]]: GameEventMap[K][P];
};

/** Calcula o `StyleRank` a partir da contagem de combo atual. */
function computeStyleRank(comboCount: number): StyleRank {
  if (comboCount >= 26) return 'S+';
  if (comboCount >= 18) return 'S';
  if (comboCount >= 12) return 'A';
  if (comboCount >= 7) return 'B';
  if (comboCount >= 3) return 'C';
  return 'D';
}

function rankOrder(rank: StyleRank): number {
  for (let i = 0; i < STYLE_RANKS.length; i += 1) {
    if (STYLE_RANKS[i] === rank) {
      return i;
    }
  }
  return 0;
}

function laneToX(lane: LaneIndex, laneWidthMeters: number): number {
  return (lane - 1) * laneWidthMeters;
}

function xToNearestLane(x: number, laneWidthMeters: number): LaneIndex {
  const half = laneWidthMeters * 0.5;
  if (x <= -half) return 0;
  if (x >= half) return 2;
  return 1;
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function inferWallRunSide(obs: ObstacleDescriptor): 'left' | 'right' {
  if (obs.wallRunSide !== undefined) {
    return obs.wallRunSide;
  }
  if (hasLane(obs.laneMask, 0) && !hasLane(obs.laneMask, 2)) {
    return 'left';
  }
  return 'right';
}

function obstacleDeathCode(kind: ObstacleKind): DeathCauseCode {
  switch (kind) {
    case 'high_beam':
      return 'overhead_collision';
    case 'low_barrier':
    case 'vault_box':
      return 'low_obstacle_trip';
    case 'gap':
      return 'gap_fall';
    default:
      return 'frontal_collision';
  }
}

function isCollidableObstacle(kind: ObstacleKind): boolean {
  return (
    kind !== 'gap' &&
    kind !== 'wall_run_panel' &&
    kind !== 'ramp' &&
    kind !== 'grind_rail' &&
    kind !== 'breakable_billboard'
  );
}

function canVaultObstacle(obs: ObstacleDescriptor): boolean {
  if (obs.kind === 'vault_box') {
    return true;
  }
  if (obs.kind === 'low_barrier') {
    return obs.vaultable === true;
  }
  return obs.vaultable === true;
}

/** Retorna ID estático pré-alocado para cada par de transição (zero alocação). */
function resolveTransitionId(
  fromModality: ModalityId,
  toModality: ModalityId,
): string {
  if (fromModality === 'parkour' && toModality === 'skate') {
    return 'tr_parkour_skate';
  }
  if (fromModality === 'skate' && toModality === 'parkour') {
    return 'tr_skate_parkour';
  }
  if (fromModality === 'skate' && toModality === 'surf') {
    return 'tr_skate_surf';
  }
  if (fromModality === 'surf' && toModality === 'snowboard') {
    return 'tr_surf_snowboard';
  }
  if (fromModality === 'snowboard' && toModality === 'parkour') {
    return 'tr_snowboard_parkour';
  }
  return 'tr_transition';
}

// ============================================================================
// Opções da HFSM / Simulação
// ============================================================================

export interface RunnerHfsmOptions {
  readonly profile?: MovementProfile;
  readonly eventBus?: IEventBus;
  readonly inputBuffer?: InputBuffer;
  readonly floatingOrigin?: FloatingOrigin;
  readonly difficultyCurve?: DifficultyCurve;
  readonly difficultyConfig?: SawtoothDifficultyConfig;
  readonly controlConfig?: ControlConfig;
  readonly bestStore?: LocalBestStore;
  readonly steppedAnimEnabled?: boolean;
}

// ============================================================================
// RunnerHfsm (HFSM 2 Camadas + Simulação Determinística Zero-GC)
// ============================================================================

/**
 * Núcleo de simulação do corredor em 2 camadas:
 * - Camada superior: modalidade (`MovementProfile` injetado).
 * - Camada inferior: sub-máquina locomotora (`grounded`, `airborne`, `slide`, `special`, `stumble`, `dead`).
 */
export class RunnerHfsm {
  readonly eventBus: IEventBus;
  readonly inputBuffer: InputBuffer;
  readonly floatingOrigin: FloatingOrigin;
  readonly difficultyCurve: DifficultyCurve;
  readonly bestStore: LocalBestStore;
  readonly blackboard: SimulationBlackboard;

  private profile: MovementProfile;
  private readonly snapshot: MutableRunnerSnapshot;
  private onBeatWindowActive = false;
  private onBeatCheck: (() => boolean) | null = null;
  private carveInputDir: -1 | 0 | 1 = 0;
  private lastGapChunkId = '';
  private activeWallRunEndZ = 0;
  private activeWallRunObsKey = -1;
  private lastEndedWallRunObsKey = -1;
  private foundVaultObsKey = -1;
  private foundWallRunEndZ = 0;
  private foundWallRunObsKey = -1;

  // Estado M1: Skate (ollie charge, big air, grind, trick)
  private ollieCharging = false;
  private ollieChargeElapsedSec = 0;
  private bigAirActive = false;
  private grindElapsedSec = 0;
  private grindRailId = '';
  private grindTopY = 0;
  private activeGrindEndZ = 0;
  private activeGrindObsKey = -1;
  private lastEndedGrindObsKey = -1;
  private grindScoreAccumulator = 0;
  private trickRemainingSec = 0;
  private trickDurationSec = 0;

  // Estado M1: Modo de transição protegido
  private transitionActive = false;
  private transitionFromModality: ModalityId = 'parkour';
  private transitionToModality: ModalityId = 'skate';
  private transitionElapsedSec = 0;
  private transitionDurationSec = 5.0;
  private transitionPerfectTriggered = false;
  private transitionInvulnAfterSec: number =
    DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec;

  // Payloads pré-alocados (zero alocação por emissão).
  private readonly evRunStart: MutablePayload<'run:start'> = {
    seed: 1,
    modality: 'parkour',
  };
  private readonly evRunEnd: MutablePayload<'run:end'> = {
    distanceMeters: 0,
    coins: 0,
    durationSec: 0,
    deathCause: null,
  };
  private readonly evRunRevive: MutablePayload<'run:revive'> = {
    invulnSec: DEFAULT_REVIVE_INVULN_SEC,
    distanceMeters: 0,
  };
  private readonly evLaneChange: MutablePayload<'player:lane_change'> = {
    fromLane: 1,
    toLane: 1,
    modality: 'parkour',
  };
  private readonly evJump: MutablePayload<'player:jump'> = {
    modality: 'parkour',
    isCoyote: false,
    isBuffered: false,
  };
  private readonly evVault: MutablePayload<'player:vault'> = {
    obstacleKind: 'vault_box',
    onBeat: false,
    obstacleId: '',
  };
  private readonly evRhythmOnBeat: MutablePayload<'rhythm:on_beat'> = {
    gesture: 'tap',
    bonusMultiplier: ON_BEAT_MULTIPLIER,
  };
  private readonly evSlide: MutablePayload<'player:slide'> = {
    modality: 'parkour',
    isFastFall: false,
  };
  private readonly evWallRunStart: MutablePayload<'player:wall_run_start'> = {
    side: 'left',
  };
  private readonly evWallRunEnd: MutablePayload<'player:wall_run_end'> = {
    durationSec: 0,
  };
  private readonly evGrindStart: MutablePayload<'player:grind_start'> = {
    modality: 'skate',
    railId: '',
  };
  private readonly evGrindEnd: MutablePayload<'player:grind_end'> = {
    modality: 'skate',
    durationSec: 0,
  };
  private readonly evTrick: MutablePayload<'player:trick'> = {
    modality: 'skate',
    trickName: '',
    points: 0,
    clean: true,
  };
  private readonly evOllieCharge: MutablePayload<'player:ollie_charge'> = {
    chargeRatio: 0,
  };
  private readonly evLand: MutablePayload<'player:land'> = {
    impactSpeedMps: 0,
    perfect: false,
    onBeat: false,
  };
  private readonly evNearMiss: MutablePayload<'player:near_miss'> = {
    clearanceMeters: 0,
    obstacleKind: 'full_wall',
    bonusPoints: NEAR_MISS_BASE_BONUS,
  };
  private readonly evStumble: MutablePayload<'player:stumble'> = {
    grazeMeters: 0,
    remainingWindowSec: DEFAULT_MOVEMENT_CONTRACT.softStumbleWindowSec,
    obstacleKind: 'full_wall',
  };
  private readonly evDeath: MutablePayload<'player:death'> = {
    cause: {
      code: 'frontal_collision',
      reasonPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.reasonPtBr,
      tipPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.tipPtBr,
      obstacleKind: null,
      chunkId: '',
      distanceMeters: 0,
      secondsSinceTransition: -1,
    },
  };
  private readonly evPickup: MutablePayload<'collectible:pickup'> = {
    kind: 'coin',
    value: 1,
    totalCoins: 0,
    laneIndex: 1,
  };
  private readonly evRankChange: MutablePayload<'style:rank_change'> = {
    previousRank: 'D',
    newRank: 'D',
    multiplier: 1,
    comboCount: 0,
  };
  private readonly evHitStop: MutablePayload<'hitstop:trigger'> = {
    durationSec: 0,
    reason: 'none',
  };
  private readonly evPortal: MutablePayload<'track:district_portal'> = {
    districtIndex: 0,
    distanceMeters: 0,
    breatherDurationSec: 5.0,
  };
  private readonly evTransitionStart: MutablePayload<'transition:start'> = {
    transitionId: '',
    fromModality: 'parkour',
    toModality: 'skate',
    onomatopoeia: 'CRASH!',
  };
  private readonly evTransitionPerfect: MutablePayload<'transition:perfect'> = {
    fromModality: 'parkour',
    toModality: 'skate',
    bonusPoints: TRANSITION_PERFECT_BONUS_DEFAULT,
  };
  private readonly evTransitionComplete: MutablePayload<'transition:complete'> = {
    transitionId: '',
    fromModality: 'parkour',
    toModality: 'skate',
    perfect: false,
    invulnSec: DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec,
  };

  constructor(options: RunnerHfsmOptions = {}) {
    this.profile = options.profile ?? DEFAULT_PARKOUR_PROFILE;
    this.eventBus = options.eventBus ?? new EventBus();
    this.inputBuffer =
      options.inputBuffer ??
      new InputBuffer({
        bufferWindowSec: this.profile.inputBufferSec,
        coyoteWindowSec: this.profile.coyoteTimeSec,
        controlConfig: options.controlConfig ?? DEFAULT_CONTROL_CONFIG,
      });
    this.floatingOrigin = options.floatingOrigin ?? new FloatingOrigin();
    this.difficultyCurve =
      options.difficultyCurve ?? new DifficultyCurve(options.difficultyConfig);
    this.bestStore = options.bestStore ?? createLocalBestStore();

    const initialBest = this.bestStore.getBest();
    const stepped =
      options.steppedAnimEnabled ??
      (options.controlConfig ?? DEFAULT_CONTROL_CONFIG).steppedAnimation15Fps;
    this.blackboard = createBlackboard(initialBest, stepped, 1);
    this.snapshot = createInitialRunnerSnapshot(initialBest, stepped);
    this.blackboard.modality = this.profile.modality;
    this.blackboard.speedMps = this.profile.baseSpeedMps;
    this.blackboard.peakSpeedMps = this.profile.baseSpeedMps;
    syncSnapshot(this.blackboard, this.snapshot);
  }

  /** Retorna o perfil físico da modalidade atualmente injetado. */
  getProfile(): MovementProfile {
    return this.profile;
  }

  /**
   * Troca o perfil físico da modalidade em runtime preservando posição,
   * velocidade e fluxo, e limpando estados incompatíveis sem alocar.
   */
  setProfile(
    profile: MovementProfile,
    options?: { readonly markTransition?: boolean; readonly grantInvuln?: boolean },
  ): void {
    const bb = this.blackboard;
    const prevModality = this.profile.modality;

    // Limpa estados exclusivos da modalidade anterior de forma segura.
    if (prevModality !== profile.modality) {
      if (bb.wallRunSide !== null) {
        this.endWallRun();
      }
      if (bb.isGrinding) {
        this.endGrind();
      }
      this.ollieCharging = false;
      this.ollieChargeElapsedSec = 0;
      bb.ollieChargeRatio = 0;
      this.bigAirActive = false;
      this.trickRemainingSec = 0;
      this.trickDurationSec = 0;
      bb.activeTrick = null;
      bb.holdActive = false;
    }

    this.profile = profile;
    bb.modality = profile.modality;
    this.inputBuffer.setBufferWindowSec(profile.inputBufferSec);
    this.inputBuffer.setCoyoteWindowSec(profile.coyoteTimeSec);

    if (options?.markTransition === true) {
      bb.lastTransitionElapsedSec = bb.elapsedRunSec;
    }
    if (options?.grantInvuln === true) {
      bb.invulnRemainingSec = Math.max(
        bb.invulnRemainingSec,
        profile.postTransitionInvulnSec,
      );
    }

    syncSnapshot(bb, this.snapshot);
  }

  /** Camada superior da HFSM: troca o perfil físico da modalidade ativa. */
  setModalityProfile(
    profile: MovementProfile,
    options?: { readonly markTransition?: boolean; readonly grantInvuln?: boolean },
  ): void {
    this.setProfile(profile, options);
  }

  /**
   * Entra em modo de transição coreografada (~5 s), garantindo que nenhum
   * obstáculo mate o jogador durante a transição + invulnerabilidade pós-transição.
   */
  triggerTransitionMode(
    toModality: ModalityId,
    newProfile: MovementProfile,
    onomatopoeia: TransitionOnomatopoeia,
    durationSec = 5.0,
  ): void {
    const bb = this.blackboard;
    const fromModality = this.profile.modality;
    const safeDuration = durationSec > 0 ? durationSec : 5.0;

    const transitionId = resolveTransitionId(fromModality, toModality);

    this.transitionActive = true;
    this.transitionFromModality = fromModality;
    this.transitionToModality = toModality;
    this.transitionElapsedSec = 0;
    this.transitionDurationSec = safeDuration;
    this.transitionPerfectTriggered = false;
    this.transitionInvulnAfterSec = newProfile.postTransitionInvulnSec;

    bb.activeTransitionId = transitionId;
    bb.transitionProgress = 0;
    bb.lastTransitionElapsedSec = bb.elapsedRunSec;
    bb.invulnRemainingSec = Math.max(
      bb.invulnRemainingSec,
      safeDuration + newProfile.postTransitionInvulnSec,
    );

    this.setProfile(newProfile, { markTransition: true });

    this.evTransitionStart.transitionId = transitionId;
    this.evTransitionStart.fromModality = fromModality;
    this.evTransitionStart.toModality = toModality;
    this.evTransitionStart.onomatopoeia = onomatopoeia;
    this.eventBus.emit('transition:start', this.evTransitionStart);
  }

  /**
   * Registra timing perfeito durante uma transição ativa (bônus Flow + hit-stop 45 ms).
   * Passe `emitEvents = false` quando o chamador (ex.: `BiomeTransitionController`)
   * já emitiu `transition:perfect` / `hitstop:trigger` para evitar duplicação.
   */
  triggerTransitionPerfect(
    bonusPoints = TRANSITION_PERFECT_BONUS_DEFAULT,
    emitEvents = true,
  ): boolean {
    if (!this.transitionActive || this.transitionPerfectTriggered) {
      return false;
    }
    const bb = this.blackboard;
    this.transitionPerfectTriggered = true;
    this.incrementCombo();
    const onBeat = this.isOnBeatNow();
    const beatFactor = onBeat ? ON_BEAT_MULTIPLIER : 1.0;
    if (onBeat) {
      bb.onBeatStreak += 1;
    }
    const totalBonus = Math.round(bonusPoints * bb.comboMultiplier * beatFactor);
    bb.flowScore += totalBonus;
    this.updateComboIntensity();

    if (emitEvents) {
      this.evTransitionPerfect.fromModality = this.transitionFromModality;
      this.evTransitionPerfect.toModality = this.transitionToModality;
      this.evTransitionPerfect.bonusPoints = totalBonus;
      this.eventBus.emit('transition:perfect', this.evTransitionPerfect);
    }
    this.triggerHitStop(
      this.profile.hitStopPerfectSec,
      'perfect_transition',
      emitEvents,
    );
    syncSnapshot(bb, this.snapshot);
    return true;
  }

  /** Indica se a HFSM está atualmente em modo de transição protegido. */
  isTransitionModeActive(): boolean {
    return this.transitionActive;
  }

  /** Define callback opcional para consultar janela ON BEAT a cada ação (zero punição). */
  setOnBeatCheck(check: (() => boolean) | null): void {
    this.onBeatCheck = check;
  }

  /** Define se o frame atual está dentro da janela ON BEAT (opcional, sem punir). */
  setOnBeatWindow(active: boolean): void {
    this.onBeatWindowActive = active;
  }

  private isOnBeatNow(overrideOnBeat?: boolean): boolean {
    if (overrideOnBeat !== undefined) {
      return overrideOnBeat;
    }
    if (this.onBeatCheck !== null) {
      return this.onBeatCheck();
    }
    return this.onBeatWindowActive;
  }

  private emitRhythmOnBeat(gesture: GestureType, incrementStreak: boolean): void {
    if (!this.onBeatWindowActive) {
      return;
    }
    if (incrementStreak) {
      this.blackboard.onBeatStreak += 1;
    }
    this.evRhythmOnBeat.gesture = gesture;
    this.evRhythmOnBeat.bonusMultiplier = ON_BEAT_MULTIPLIER;
    this.eventBus.emit('rhythm:on_beat', this.evRhythmOnBeat);
  }

  /** Atualiza a fase da batida musical no snapshot `[0, 1)`. */
  setBeatPhase(phase: number): void {
    const wrapped = phase % 1;
    this.blackboard.beatPhase = wrapped < 0 ? wrapped + 1 : wrapped;
    this.snapshot.beatPhase = this.blackboard.beatPhase;
  }

  /** Atualiza o toggle de animação stepped ~15 fps (menu debug/presets M0). */
  setSteppedAnimEnabled(enabled: boolean): void {
    this.blackboard.steppedAnimEnabled = enabled;
    this.snapshot.steppedAnimEnabled = enabled;
  }

  /** Direção contínua lateral para modalidades `continuous_carve` (M2). */
  setCarveInput(direction: -1 | 0 | 1): void {
    this.carveInputDir = direction;
  }

  /** Retorna snapshot read-only pré-alocado (zero alocação). */
  getSnapshot(): RunnerSnapshot {
    return this.snapshot;
  }

  /** Copia o estado atual para um `MutableRunnerSnapshot` externo (zero alocação). */
  copySnapshotTo(out: MutableRunnerSnapshot): void {
    syncSnapshot(this.blackboard, out);
  }

  /** Retorna o último delta de rebase do Floating Origin consumido no step atual. */
  getLastOriginShiftMeters(): number {
    return this.blackboard.lastOriginShiftMeters;
  }

  /** Retorna o último estado avaliado da curva sawtooth sem alocar. */
  getDifficultyState(): SawtoothState {
    return this.difficultyCurve.getState();
  }

  /**
   * Consulta zero-GC se o coletável `collectibleIndex` da instância `instanceId`
   * já foi coletado nesta corrida.
   */
  isCollectibleCollected(instanceId: number, collectibleIndex: number): boolean {
    return hasIntInRingCache(
      this.blackboard.collectedKeys,
      makeInstanceItemKey(instanceId, collectibleIndex),
    );
  }

  /** Inicia (ou reinicia) uma corrida limpa sem realocar estruturas. */
  startRun(seed = 1): void {
    this.floatingOrigin.reset();
    this.difficultyCurve.reset();
    this.inputBuffer.clear();
    this.inputBuffer.setBufferWindowSec(this.profile.inputBufferSec);
    this.inputBuffer.setCoyoteWindowSec(this.profile.coyoteTimeSec);

    resetBlackboard(this.blackboard, {
      seed,
      modality: this.profile.modality,
      bestDistanceMeters: this.bestStore.getBest(),
      steppedAnimEnabled: this.blackboard.steppedAnimEnabled,
      initialSpeedMps: this.profile.baseSpeedMps,
    });
    this.blackboard.breatherRemainingSec =
      this.difficultyCurve.config.safeIntroSec;
    this.carveInputDir = 0;
    this.lastGapChunkId = '';
    this.activeWallRunEndZ = 0;
    this.activeWallRunObsKey = -1;
    this.lastEndedWallRunObsKey = -1;
    this.foundVaultObsKey = -1;
    this.foundWallRunEndZ = 0;
    this.foundWallRunObsKey = -1;
    this.resetSkateAndTransitionState();
    syncSnapshot(this.blackboard, this.snapshot);

    this.evRunStart.seed = seed;
    this.evRunStart.modality = this.profile.modality;
    this.eventBus.emit('run:start', this.evRunStart);
  }

  private resetSkateAndTransitionState(): void {
    this.ollieCharging = false;
    this.ollieChargeElapsedSec = 0;
    this.bigAirActive = false;
    this.grindElapsedSec = 0;
    this.grindRailId = '';
    this.grindTopY = 0;
    this.activeGrindEndZ = 0;
    this.activeGrindObsKey = -1;
    this.lastEndedGrindObsKey = -1;
    this.grindScoreAccumulator = 0;
    this.trickRemainingSec = 0;
    this.trickDurationSec = 0;
    this.transitionActive = false;
    this.transitionElapsedSec = 0;
    this.transitionDurationSec = 5.0;
    this.transitionPerfectTriggered = false;
  }

  /** Revive o corredor após morte com janela de invulnerabilidade limpa (padrão 4 s). */
  revive(invulnSec = DEFAULT_REVIVE_INVULN_SEC): boolean {
    const bb = this.blackboard;
    if (bb.locomotion !== 'dead') {
      return false;
    }

    bb.runActive = true;
    bb.locomotion = 'grounded';
    bb.isGrounded = true;
    bb.isOverGap = false;
    bb.y = bb.groundElevationMeters;
    bb.vy = 0;
    bb.isFastFalling = false;
    bb.slideRemainingSec = 0;
    bb.vaultActive = false;
    bb.wallRunSide = null;
    bb.isGrinding = false;
    bb.activeTrick = null;
    bb.ollieChargeRatio = 0;
    this.lastGapChunkId = '';
    this.activeWallRunEndZ = 0;
    this.activeWallRunObsKey = -1;
    this.lastEndedWallRunObsKey = -1;
    this.resetSkateAndTransitionState();
    bb.isStumbled = false;
    bb.stumbleRemainingSec = 0;
    bb.stumbleRecoverySec = 0;
    bb.invulnRemainingSec = invulnSec > 0 ? invulnSec : DEFAULT_REVIVE_INVULN_SEC;
    bb.deathCause = null;
    this.inputBuffer.clear();
    syncSnapshot(bb, this.snapshot);

    this.evRunRevive.invulnSec = bb.invulnRemainingSec;
    this.evRunRevive.distanceMeters = bb.distanceMeters;
    this.eventBus.emit('run:revive', this.evRunRevive);
    return true;
  }

  /**
   * Dispara hit-stop baseado em `dt` (`0.045 s` perfeito; `0.080 s` escudo/overdrive).
   * Passe `emitEvent = false` ao responder a `hitstop:trigger` externo para evitar duplicação.
   */
  public triggerHitStop(
    durationSec: number,
    reason: HitStopReason,
    emitEvent?: boolean,
  ): void;
  public triggerHitStop(
    reason: HitStopReason,
    durationSec?: number,
    emitEvent?: boolean,
  ): void;
  public triggerHitStop(
    arg1: number | HitStopReason,
    arg2?: HitStopReason | number,
    emitEvent = true,
  ): void {
    const bb = this.blackboard;
    let reason: HitStopReason;
    let duration: number;
    if (typeof arg1 === 'number') {
      duration = arg1;
      reason = typeof arg2 === 'string' ? arg2 : 'perfect_transition';
    } else {
      reason = arg1;
      const defaultDuration =
        reason === 'shield_break' || reason === 'overdrive'
          ? this.profile.hitStopShieldSec
          : this.profile.hitStopPerfectSec;
      duration = typeof arg2 === 'number' ? arg2 : defaultDuration;
    }
    if (duration <= 0) {
      return;
    }

    bb.hitStop.active = true;
    bb.hitStop.durationSec = duration;
    bb.hitStop.remainingSec = duration;
    bb.hitStop.reason = reason;

    if (emitEvent) {
      this.evHitStop.durationSec = duration;
      this.evHitStop.reason = reason;
      this.eventBus.emit('hitstop:trigger', this.evHitStop);
    }
  }

  /**
   * Dispara a celebração de portal de distrito (chunk marcado com
   * `isDistrictPortal: true`) com hit-stop de `0.045 s`, respiro de `5 s`
   * e janela leve de invulnerabilidade.
   */
  triggerDistrictPortal(breatherDurationSec?: number): void {
    const bb = this.blackboard;
    const breather =
      breatherDurationSec ?? this.difficultyCurve.config.postPortalBreatherSec;
    this.difficultyCurve.notifyPortalCrossed();
    bb.districtIndex = this.difficultyCurve.getDistrictIndex();
    bb.isInBreather = true;
    bb.breatherRemainingSec = breather;
    bb.invulnRemainingSec = Math.max(
      bb.invulnRemainingSec,
      Math.min(1.5, this.profile.postTransitionInvulnSec),
    );
    this.triggerHitStop('perfect_transition', this.profile.hitStopPerfectSec);

    this.evPortal.districtIndex = bb.districtIndex;
    this.evPortal.distanceMeters = bb.distanceMeters;
    this.evPortal.breatherDurationSec = breather;
    this.eventBus.emit('track:district_portal', this.evPortal);
  }

  /**
   * Avança a simulação em um passo fixo (`dtSec` em segundos).
   * Zero alocação de heap no caminho quente.
   */
  step(
    dtSec: number,
    activeChunks: readonly ActiveChunkEntry[] = EMPTY_CHUNK_LIST,
    onBeat?: boolean,
  ): void {
    const bb = this.blackboard;
    bb.lastOriginShiftMeters = 0;

    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      syncSnapshot(bb, this.snapshot);
      return;
    }

    const prevOnBeatWindow = this.onBeatWindowActive;
    if (onBeat !== undefined) {
      this.onBeatWindowActive = onBeat;
    } else if (this.onBeatCheck !== null) {
      this.onBeatWindowActive = this.onBeatCheck();
    }

    // 1. Hit-stop congela cinemática/colisão em segundos reais (dt), nunca frames.
    if (bb.hitStop.active) {
      bb.hitStop.remainingSec -= dtSec;
      if (bb.hitStop.remainingSec <= 0) {
        bb.hitStop.remainingSec = 0;
        bb.hitStop.active = false;
        bb.hitStop.reason = 'none';
      }
      if (onBeat !== undefined) {
        this.onBeatWindowActive = prevOnBeatWindow;
      }
      syncSnapshot(bb, this.snapshot);
      return;
    }

    if (bb.locomotion === 'dead' || !bb.runActive) {
      if (onBeat !== undefined) {
        this.onBeatWindowActive = prevOnBeatWindow;
      }
      syncSnapshot(bb, this.snapshot);
      return;
    }

    // 2. Relógios de corrida, janelas de input/coyote e timers de fairness.
    bb.elapsedRunSec += dtSec;
    this.inputBuffer.update(dtSec);

    if (this.transitionActive) {
      this.transitionElapsedSec += dtSec;
      const ratio = this.transitionElapsedSec / this.transitionDurationSec;
      bb.transitionProgress = ratio >= 1 ? 1 : ratio < 0 ? 0 : ratio;
      if (this.transitionElapsedSec >= this.transitionDurationSec) {
        this.completeTransitionMode();
      }
    }

    if (bb.invulnRemainingSec > 0) {
      bb.invulnRemainingSec -= dtSec;
      if (bb.invulnRemainingSec < 0) {
        bb.invulnRemainingSec = 0;
      }
    }

    if (bb.isStumbled) {
      bb.stumbleRemainingSec -= dtSec;
      if (bb.stumbleRemainingSec <= 0) {
        bb.stumbleRemainingSec = 0;
        bb.isStumbled = false;
      }
    }

    if (bb.stumbleRecoverySec > 0) {
      bb.stumbleRecoverySec -= dtSec;
      if (bb.stumbleRecoverySec <= 0) {
        bb.stumbleRecoverySec = 0;
        if (bb.locomotion === 'stumble') {
          bb.locomotion = bb.isGrounded ? 'grounded' : 'airborne';
        }
      }
    }

    // 3. Curva sawtooth de dificuldade (piso e teto sobem a cada distrito).
    const diff = this.difficultyCurve.update(
      bb.elapsedRunSec,
      this.profile.baseSpeedMps,
      this.profile.maxSpeedMps,
      bb.distanceMeters,
      this.eventBus,
    );
    bb.speedMps = diff.targetSpeedMps;
    if (bb.speedMps > bb.peakSpeedMps) {
      bb.peakSpeedMps = bb.speedMps;
    }
    bb.districtIndex = diff.districtIndex;
    bb.isInBreather = diff.isInBreather;
    bb.breatherRemainingSec = diff.breatherRemainingSec;
    if (diff.portalTriggered) {
      this.triggerHitStop('perfect_transition', this.profile.hitStopPerfectSec);
    }

    // 4. Processamento de estado de `hold` contínuo (incl. ollie charge e trick no skate).
    const holdStarted = this.inputBuffer.consume('hold_start') !== null;
    const holdEnded = this.inputBuffer.consume('hold_end') !== null;
    if (holdStarted) {
      bb.holdActive = true;
      if (this.profile.modality === 'skate') {
        if (bb.isGrounded && !bb.isGrinding && !bb.vaultActive) {
          this.ollieCharging = true;
          this.ollieChargeElapsedSec = 0;
          bb.ollieChargeRatio = 0;
          this.evOllieCharge.chargeRatio = 0;
          this.eventBus.emit('player:ollie_charge', this.evOllieCharge);
        } else if (!bb.isGrounded && !bb.isGrinding && bb.wallRunSide === null) {
          this.triggerSkateTrick(this.bigAirActive ? 'grab' : 'kickflip', 'hold_start');
        }
      }
    }
    if (this.profile.modality === 'skate' && this.ollieCharging && bb.isGrounded) {
      this.ollieChargeElapsedSec += dtSec;
      const charge = this.ollieChargeElapsedSec / SKATE_OLLIE_CHARGE_MAX_SEC;
      bb.ollieChargeRatio = charge >= 1 ? 1 : charge < 0 ? 0 : charge;
      this.evOllieCharge.chargeRatio = bb.ollieChargeRatio;
      this.eventBus.emit('player:ollie_charge', this.evOllieCharge);
    }
    if (holdEnded) {
      bb.holdActive = false;
      if (this.profile.modality === 'skate' && this.ollieCharging) {
        const chargeRatio = bb.ollieChargeRatio;
        this.ollieCharging = false;
        this.ollieChargeElapsedSec = 0;
        bb.ollieChargeRatio = 0;
        if (bb.isGrounded && !bb.isGrinding) {
          this.performSkateOllie(chargeRatio, false, false, 'hold_end');
        }
      }
    }

    // 5. Movimento lateral (discreto 3 faixas ou base continuous_carve).
    this.processLateralInput(dtSec, activeChunks);
    this.updateLateralMotion(dtSec);

    // 6. Processamento de salto/vault, slide/fast-fall e wall-run.
    this.processVerticalAndSpecialInput(activeChunks);

    // 7. Integração longitudinal + Floating Origin (1000 m).
    const prevZ = bb.worldZ;
    const dz = bb.speedMps * dtSec;
    bb.worldZ += dz;
    bb.distanceMeters += dz;
    if (bb.distanceMeters > bb.bestDistanceMeters) {
      bb.bestDistanceMeters = bb.distanceMeters;
    }

    // 8. Integração vertical e sub-máquina locomotora.
    this.updateVerticalMotion(dtSec);

    // 9. Avaliação determinística contra chunks ativos (gap, vault, wall-run, ramp, grind, colisão, near-miss, moedas).
    if (activeChunks.length > 0) {
      this.resolveChunks(prevZ, bb.worldZ, activeChunks);
    }

    // 10. Floating Origin rebase determinístico (1000 m).
    const shiftMeters = this.floatingOrigin.checkAndRebase(
      bb.worldZ,
      this.eventBus,
    );
    if (shiftMeters > 0) {
      bb.worldZ -= shiftMeters;
      bb.originOffsetMeters += shiftMeters;
      bb.lastOriginShiftMeters = shiftMeters;
      if (bb.wallRunSide !== null) {
        this.activeWallRunEndZ -= shiftMeters;
      }
      if (bb.isGrinding) {
        this.activeGrindEndZ -= shiftMeters;
      }
    }

    // Sincroniza coyote restante e intensidade de combo no blackboard.
    bb.coyoteRemainingSec = this.inputBuffer.getCoyoteRemainingSec();
    this.updateComboIntensity();

    if (onBeat !== undefined) {
      this.onBeatWindowActive = prevOnBeatWindow;
    }

    // 11. Sincroniza snapshot read-only in-place (zero GC).
    syncSnapshot(bb, this.snapshot);
  }

  private processLateralInput(
    _dtSec: number,
    activeChunks: readonly ActiveChunkEntry[],
  ): void {
    const bb = this.blackboard;
    const profile = this.profile;

    if (profile.lateralMode === 'continuous_carve') {
      return;
    }

    const leftEv = this.inputBuffer.peek('swipe_left');
    const rightEv = this.inputBuffer.peek('swipe_right');

    // Escolhe o swipe mais antigo quando ambos estão no buffer.
    let direction: -1 | 0 | 1 = 0;
    if (leftEv !== null && rightEv !== null) {
      if (leftEv.timestampSec <= rightEv.timestampSec) {
        this.inputBuffer.consume('swipe_left');
        direction = -1;
      } else {
        this.inputBuffer.consume('swipe_right');
        direction = 1;
      }
    } else if (leftEv !== null) {
      this.inputBuffer.consume('swipe_left');
      direction = -1;
    } else if (rightEv !== null) {
      this.inputBuffer.consume('swipe_right');
      direction = 1;
    }

    if (direction === 0) {
      return;
    }

    // Verifica se há painel de wall-run na direção do swipe para iniciar automaticamente.
    const desiredSide: 'left' | 'right' = direction < 0 ? 'left' : 'right';
    const panel = this.findAdjacentWallRunPanel(activeChunks, desiredSide);
    if (panel !== null && bb.wallRunSide === null) {
      this.startWallRun(desiredSide, this.foundWallRunEndZ, this.foundWallRunObsKey);
      return;
    }

    // Se já estiver em wall-run e fizer swipe para o lado oposto, salta fora da parede.
    if (bb.wallRunSide !== null && bb.wallRunSide !== desiredSide) {
      this.endWallRun();
      bb.vy = profile.jumpVelocityMps * 0.72;
      bb.isGrounded = false;
      bb.locomotion = 'airborne';
    }

    // No skate, swipe lateral no corrimão salta fora do grind.
    if (bb.isGrinding) {
      this.endGrind();
      bb.vy = profile.jumpVelocityMps * 0.55;
      bb.isGrounded = false;
      bb.locomotion = 'airborne';
    }

    // No skate, swipe lateral no ar executa manobra (kickflip/grab).
    let triggeredAirTrick = false;
    if (
      profile.modality === 'skate' &&
      !bb.isGrounded &&
      !bb.isGrinding &&
      (bb.y >= SKATE_TRICK_MIN_AIR_Y_METERS || this.bigAirActive)
    ) {
      triggeredAirTrick = this.triggerSkateTrick(
        direction < 0 ? 'kickflip' : 'grab',
        direction < 0 ? 'swipe_left' : 'swipe_right',
      );
    }

    const nextLaneNum = bb.targetLaneIndex + direction;
    if (nextLaneNum < 0 || nextLaneNum > 2) {
      return;
    }

    const fromLane = bb.laneIndex;
    const toLane = nextLaneNum as LaneIndex;
    bb.fromLaneIndex = bb.laneIndex;
    bb.targetLaneIndex = toLane;
    bb.laneIndex = toLane;
    bb.laneSwitchElapsedSec = 0;
    bb.laneSwitchActive = true;

    this.evLaneChange.fromLane = fromLane;
    this.evLaneChange.toLane = toLane;
    this.evLaneChange.modality = bb.modality;
    this.eventBus.emit('player:lane_change', this.evLaneChange);
    if (!triggeredAirTrick) {
      this.emitRhythmOnBeat(direction < 0 ? 'swipe_left' : 'swipe_right', true);
    }
  }

  private updateLateralMotion(dtSec: number): void {
    const bb = this.blackboard;
    const profile = this.profile;

    if (profile.lateralMode === 'continuous_carve') {
      const maxOffset = profile.laneWidthMeters;
      if (this.carveInputDir !== 0) {
        bb.lateralVelocityMps +=
          this.carveInputDir * CARVE_ACCELERATION_MPS2 * dtSec;
      } else {
        const damping = Math.exp(-CARVE_DAMPING_PER_SEC * dtSec);
        bb.lateralVelocityMps *= damping;
      }
      if (bb.lateralVelocityMps > CARVE_MAX_SPEED_MPS) {
        bb.lateralVelocityMps = CARVE_MAX_SPEED_MPS;
      } else if (bb.lateralVelocityMps < -CARVE_MAX_SPEED_MPS) {
        bb.lateralVelocityMps = -CARVE_MAX_SPEED_MPS;
      }
      bb.lateralX += bb.lateralVelocityMps * dtSec;
      if (bb.lateralX < -maxOffset) {
        bb.lateralX = -maxOffset;
        bb.lateralVelocityMps = 0;
      } else if (bb.lateralX > maxOffset) {
        bb.lateralX = maxOffset;
        bb.lateralVelocityMps = 0;
      }
      bb.laneIndex = xToNearestLane(bb.lateralX, profile.laneWidthMeters);
      bb.targetLaneIndex = bb.laneIndex;
      return;
    }

    if (!bb.laneSwitchActive) {
      return;
    }

    const duration =
      profile.laneSwitchDurationSec > 0 ? profile.laneSwitchDurationSec : 0.12;
    bb.laneSwitchElapsedSec += dtSec;
    const rawT = bb.laneSwitchElapsedSec / duration;
    const fromX = laneToX(bb.fromLaneIndex, profile.laneWidthMeters);
    const toX = laneToX(bb.targetLaneIndex, profile.laneWidthMeters);

    if (rawT >= 1) {
      bb.lateralX = toX;
      bb.laneSwitchActive = false;
      bb.laneSwitchElapsedSec = 0;
    } else {
      bb.lateralX = fromX + (toX - fromX) * easeOutCubic(rawT);
    }
  }

  private processVerticalAndSpecialInput(
    activeChunks: readonly ActiveChunkEntry[],
  ): void {
    const bb = this.blackboard;
    const profile = this.profile;

    // Swipe ↑: vault prioritário, wall-jump, sair do grind ou salto (chão / slide / coyote / buffer).
    const jumpSlot = this.inputBuffer.peek('swipe_up');
    if (jumpSlot !== null) {
      const vaultObs = this.findVaultCandidate(activeChunks);
      if (vaultObs !== null) {
        this.inputBuffer.consume('swipe_up');
        this.startVault(vaultObs, this.foundVaultObsKey, true);
        return;
      }

      if (bb.isGrinding) {
        const isBuffered =
          jumpSlot.bufferedRemainingSec < this.inputBuffer.getBufferWindowSec();
        this.inputBuffer.consume('swipe_up');
        this.endGrind();
        this.performSkateOllie(0.25, false, isBuffered);
        return;
      }

      if (bb.wallRunSide !== null) {
        this.inputBuffer.consume('swipe_up');
        this.endWallRun();
        bb.vy = profile.jumpVelocityMps;
        bb.isGrounded = false;
        bb.isFastFalling = false;
        bb.locomotion = 'airborne';
        this.evJump.modality = bb.modality;
        this.evJump.isCoyote = false;
        this.evJump.isBuffered = bb.elapsedRunSec - jumpSlot.timestampSec > 0.02;
        this.eventBus.emit('player:jump', this.evJump);
        this.emitRhythmOnBeat('swipe_up', true);
        return;
      }

      const canGroundJump =
        bb.isGrounded || bb.locomotion === 'slide' || bb.locomotion === 'stumble';
      const isCoyote = !canGroundJump && this.inputBuffer.hasCoyote();

      if (canGroundJump || isCoyote) {
        const isBuffered =
          jumpSlot.bufferedRemainingSec < this.inputBuffer.getBufferWindowSec();
        this.inputBuffer.consume('swipe_up');
        this.inputBuffer.clearCoyote();

        if (profile.modality === 'skate') {
          const chargeRatio = this.ollieCharging ? bb.ollieChargeRatio : 0;
          this.ollieCharging = false;
          this.ollieChargeElapsedSec = 0;
          bb.ollieChargeRatio = 0;
          this.performSkateOllie(chargeRatio, isCoyote, isBuffered, 'swipe_up');
        } else {
          bb.isGrounded = false;
          bb.isFastFalling = false;
          bb.slideRemainingSec = 0;
          bb.vy = profile.jumpVelocityMps;
          bb.locomotion = 'airborne';

          this.evJump.modality = bb.modality;
          this.evJump.isCoyote = isCoyote;
          this.evJump.isBuffered = isBuffered;
          this.eventBus.emit('player:jump', this.evJump);
          this.emitRhythmOnBeat('swipe_up', true);
        }
      }
    }

    // Swipe ↓: slide/rolamento (ou manual no skate) no chão; fast-fall/slam no ar.
    const downSlot = this.inputBuffer.peek('swipe_down');
    if (downSlot !== null) {
      if (bb.isGrinding) {
        this.inputBuffer.consume('swipe_down');
        this.endGrind();
        bb.isFastFalling = true;
        bb.vy = Math.min(bb.vy, -profile.jumpVelocityMps * 0.7);
        bb.locomotion = 'airborne';
        this.evSlide.modality = bb.modality;
        this.evSlide.isFastFall = true;
        this.eventBus.emit('player:slide', this.evSlide);
        this.emitRhythmOnBeat('swipe_down', true);
      } else if (bb.wallRunSide !== null) {
        this.inputBuffer.consume('swipe_down');
        this.endWallRun();
        bb.isFastFalling = true;
        bb.vy = Math.min(bb.vy, -profile.jumpVelocityMps * 0.8);
        bb.locomotion = 'airborne';
        this.evSlide.modality = bb.modality;
        this.evSlide.isFastFall = true;
        this.eventBus.emit('player:slide', this.evSlide);
        this.emitRhythmOnBeat('swipe_down', true);
      } else if (bb.isGrounded && !bb.vaultActive) {
        this.inputBuffer.consume('swipe_down');
        const durationMult =
          profile.modality === 'skate' ? SKATE_MANUAL_DURATION_MULTIPLIER : 1.0;
        bb.slideRemainingSec = profile.slideDurationSec * durationMult;
        bb.locomotion = 'slide';
        this.evSlide.modality = bb.modality;
        this.evSlide.isFastFall = false;
        this.eventBus.emit('player:slide', this.evSlide);
        this.emitRhythmOnBeat('swipe_down', true);
      } else if (!bb.isGrounded && !bb.vaultActive && !bb.isFastFalling) {
        this.inputBuffer.consume('swipe_down');
        bb.isFastFalling = true;
        this.evSlide.modality = bb.modality;
        this.evSlide.isFastFall = true;
        this.eventBus.emit('player:slide', this.evSlide);
        this.emitRhythmOnBeat('swipe_down', true);
      }
    }
  }

  private updateVerticalMotion(dtSec: number): void {
    const bb = this.blackboard;
    const profile = this.profile;

    // Vault em andamento: arco suave controlado.
    if (bb.vaultActive) {
      bb.vaultElapsedSec += dtSec;
      const t = bb.vaultElapsedSec / bb.vaultDurationSec;
      if (t >= 1) {
        bb.vaultActive = false;
        bb.y = bb.groundElevationMeters;
        bb.vy = 0;
        bb.isGrounded = true;
        bb.locomotion = 'grounded';
      } else {
        const arc = 4 * t * (1 - t); // parábola 0 -> 1 -> 0
        bb.y = bb.vaultStartY + (bb.vaultPeakY - bb.vaultStartY) * arc;
        bb.vy = 0;
      }
      return;
    }

    // Grind em andamento (M1 Skate): mantém jogador no corrimão e soma pontos contínuos.
    if (bb.isGrinding) {
      this.grindElapsedSec += dtSec;
      bb.y = this.grindTopY;
      bb.vy = 0;
      bb.locomotion = 'special';

      const beatBonus = this.onBeatWindowActive ? ON_BEAT_MULTIPLIER : 1.0;
      this.grindScoreAccumulator +=
        SKATE_GRIND_POINTS_PER_SEC * dtSec * bb.comboMultiplier * beatBonus;
      const wholePoints = Math.floor(this.grindScoreAccumulator);
      if (wholePoints > 0) {
        this.grindScoreAccumulator -= wholePoints;
        bb.flowScore += wholePoints;
      }

      if (bb.worldZ > this.activeGrindEndZ + 0.25) {
        this.endGrind();
        bb.isGrounded = false;
        bb.locomotion = 'airborne';
      }
      return;
    }

    // Wall-run em andamento: `hold` estende até `wallRunDurationSec`.
    if (bb.wallRunSide !== null) {
      bb.wallRunElapsedSec += dtSec;
      if (bb.holdActive && !bb.wallRunHoldExtended) {
        bb.wallRunHoldExtended = true;
        bb.wallRunMaxDurationSec = profile.wallRunDurationSec;
      }
      // Mantém corredor suspenso levemente acima do solo durante a corrida na parede.
      bb.y = Math.max(bb.y, bb.groundElevationMeters + 1.0);
      bb.vy = 0;

      if (
        bb.wallRunElapsedSec >= bb.wallRunMaxDurationSec ||
        bb.worldZ > this.activeWallRunEndZ + WALL_RUN_EXIT_AFTER_METERS
      ) {
        this.endWallRun();
        bb.isGrounded = false;
        bb.locomotion = 'airborne';
      }
      return;
    }

    // Atualiza temporizador de manobra aérea ativa (M1 Skate).
    if (this.trickRemainingSec > 0) {
      this.trickRemainingSec -= dtSec;
      if (this.trickRemainingSec <= 0) {
        this.trickRemainingSec = 0;
        this.trickDurationSec = 0;
        bb.activeTrick = null;
      }
    }

    // Slide/manual no chão.
    if (bb.locomotion === 'slide') {
      bb.slideRemainingSec -= dtSec;
      if (bb.slideRemainingSec <= 0) {
        bb.slideRemainingSec = 0;
        bb.locomotion = bb.isGrounded ? 'grounded' : 'airborne';
      }
    }

    // Gravidade quando no ar ou sobre fenda.
    if (!bb.isGrounded || bb.isOverGap) {
      const gravityMult = bb.isFastFalling
        ? profile.fastFallGravityMultiplier
        : 1;
      bb.vy -= profile.gravityMps2 * gravityMult * dtSec;
      bb.y += bb.vy * dtSec;

      if (!bb.isOverGap && bb.y <= bb.groundElevationMeters) {
        const impactSpeed = Math.abs(bb.vy);
        const wasFastFall = bb.isFastFalling;
        const unfinishedTrick =
          this.trickRemainingSec > SKATE_TRICK_CLEAN_GRACE_SEC
            ? bb.activeTrick
            : null;
        bb.y = bb.groundElevationMeters;
        bb.vy = 0;
        bb.isGrounded = true;
        bb.isFastFalling = false;
        this.bigAirActive = false;
        this.trickRemainingSec = 0;
        this.trickDurationSec = 0;
        bb.activeTrick = null;
        this.lastEndedWallRunObsKey = -1;
        this.lastEndedGrindObsKey = -1;
        this.inputBuffer.clearCoyote();

        // Pouso ainda girando no skate arrisca stumble (ou bad_landing no 2º stumble em 3 s).
        if (
          unfinishedTrick !== null &&
          bb.invulnRemainingSec <= 0 &&
          !this.transitionActive
        ) {
          this.evTrick.modality = bb.modality;
          this.evTrick.trickName = unfinishedTrick;
          this.evTrick.points = 0;
          this.evTrick.clean = false;
          this.eventBus.emit('player:trick', this.evTrick);

          if (bb.isStumbled && bb.stumbleRemainingSec > 0) {
            this.triggerDeath('bad_landing', null, this.lastGapChunkId);
            return;
          }
          this.handleSoftStumble('ramp', '', 0);
          return;
        }

        if (wasFastFall) {
          bb.slideRemainingSec = profile.slideDurationSec * 0.45;
          bb.locomotion = 'slide';
        } else if (bb.stumbleRecoverySec <= 0) {
          bb.locomotion = 'grounded';
        }

        const isPerfect = this.onBeatWindowActive && impactSpeed >= 6;
        if (isPerfect) {
          bb.onBeatStreak += 1;
        }
        this.evLand.impactSpeedMps = impactSpeed;
        this.evLand.perfect = isPerfect;
        this.evLand.onBeat = this.onBeatWindowActive;
        this.eventBus.emit('player:land', this.evLand);

        if (isPerfect) {
          this.triggerHitStop('perfect_landing', profile.hitStopPerfectSec);
        }
      }
    } else if (bb.y !== bb.groundElevationMeters) {
      bb.y = bb.groundElevationMeters;
      bb.vy = 0;
    }
  }

  private resolveChunks(
    prevZ: number,
    currZ: number,
    activeChunks: readonly ActiveChunkEntry[],
  ): void {
    const bb = this.blackboard;
    const profile = this.profile;
    const halfLen = profile.playerLengthMeters * 0.5;
    const playerHeight =
      bb.locomotion === 'slide'
        ? PLAYER_SLIDE_HEIGHT_METERS
        : PLAYER_STANDING_HEIGHT_METERS;
    const playerYMin = bb.y;
    const playerYMax = bb.y + playerHeight;
    const playerX = bb.lateralX;

    let currentlyOverGap = false;
    let gapChunkId = '';

    for (let c = 0; c < activeChunks.length; c += 1) {
      const entry = activeChunks[c];
      if (entry === undefined) {
        continue;
      }
      const chunk = entry.chunk;
      const instanceId = entry.instanceId ?? 0;
      const chunkStart = entry.zStartMeters;
      const chunkEnd = chunkStart + chunk.lengthMeters;

      // Rejeição rápida longitudinal.
      if (chunkEnd < currZ - 3.0 || chunkStart > currZ + 4.0) {
        continue;
      }

      // 0. Portal físico de próximo distrito (sincronizado com lookAheadMeters).
      if (chunk.isDistrictPortal === true) {
        const portalKey = makeInstanceItemKey(instanceId, 0);
        if (!hasIntInRingCache(bb.portalCrossedKeys, portalKey)) {
          const portalCenterZ = chunkStart + chunk.lengthMeters * 0.5;
          if (prevZ < portalCenterZ && currZ >= portalCenterZ) {
            addIntToRingCache(bb.portalCrossedKeys, portalKey);
            this.triggerDistrictPortal();
          }
        }
      }

      // 1. Obstáculos
      const obstacles = chunk.obstacles;
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        if (obs === undefined) {
          continue;
        }

        const obsKey = makeInstanceItemKey(instanceId, i);
        const obsZStart = chunkStart + obs.zOffsetMeters;
        const obsZEnd = obsZStart + obs.lengthMeters;

        // Painel de wall-run: engata automaticamente se já estiver no ar perto do painel.
        if (obs.kind === 'wall_run_panel') {
          if (
            bb.wallRunSide === null &&
            !bb.isGrounded &&
            obsKey !== this.lastEndedWallRunObsKey &&
            currZ >= obsZStart - WALL_RUN_ENTRY_BEFORE_METERS &&
            currZ <= obsZEnd
          ) {
            const side = inferWallRunSide(obs);
            const wallLane: LaneIndex = side === 'left' ? 0 : 2;
            const wallLaneX = laneToX(wallLane, profile.laneWidthMeters);
            if (
              hasLane(obs.laneMask, bb.laneIndex) &&
              Math.abs(playerX - wallLaneX) <= profile.laneWidthMeters * 1.15
            ) {
              this.startWallRun(side, obsZEnd, obsKey);
            }
          }
          continue;
        }

        // Rampa (M1 Skate): lança o jogador em big air com velocidade vertical amplificada.
        if (obs.kind === 'ramp') {
          if (
            !hasIntInRingCache(bb.vaultedKeys, obsKey) &&
            hasLane(obs.laneMask, bb.laneIndex) &&
            currZ + halfLen >= obsZStart &&
            currZ - halfLen <= obsZEnd &&
            bb.y <= obs.yOffsetMeters + obs.heightMeters + 0.45 &&
            bb.wallRunSide === null &&
            !bb.isGrinding
          ) {
            addIntToRingCache(bb.vaultedKeys, obsKey);
            bb.isGrounded = false;
            bb.isFastFalling = false;
            bb.slideRemainingSec = 0;
            this.bigAirActive = true;
            const launchVy = profile.jumpVelocityMps * SKATE_RAMP_LAUNCH_MULTIPLIER;
            bb.vy = bb.vy > launchVy ? bb.vy : launchVy;
            bb.locomotion = 'airborne';
            this.evJump.modality = bb.modality;
            this.evJump.isCoyote = false;
            this.evJump.isBuffered = false;
            this.eventBus.emit('player:jump', this.evJump);
          }
          continue;
        }

        // Corrimão (M1 Skate): encaixe magnético em grind (`locomotion = 'special'`).
        if (obs.kind === 'grind_rail') {
          if (
            !bb.isGrinding &&
            bb.wallRunSide === null &&
            obsKey !== this.lastEndedGrindObsKey &&
            currZ >= obsZStart - 0.6 &&
            currZ <= obsZEnd &&
            (bb.vy <= 2.5 || bb.isFastFalling || !bb.isGrounded)
          ) {
            const railTopY = obs.yOffsetMeters + obs.heightMeters;
            const yTol = bb.isFastFalling
              ? SKATE_GRIND_HEIGHT_TOLERANCE_METERS * 1.45
              : SKATE_GRIND_HEIGHT_TOLERANCE_METERS;
            if (Math.abs(bb.y - railTopY) <= yTol) {
              const railLane = this.findNearestMaskedLane(obs.laneMask, playerX);
              if (railLane !== null) {
                const railX = laneToX(railLane, profile.laneWidthMeters);
                if (Math.abs(playerX - railX) <= SKATE_GRIND_MAGNET_X_METERS) {
                  this.startGrind(obs.id, railLane, railX, railTopY, obsZEnd, obsKey);
                }
              }
            }
          }
          continue;
        }

        // Outdoor rompível (transição Parkour→Skate): nunca mata, concede bônus e hit-stop!
        if (obs.kind === 'breakable_billboard') {
          if (
            !hasIntInRingCache(bb.vaultedKeys, obsKey) &&
            hasLane(obs.laneMask, bb.laneIndex) &&
            currZ + halfLen >= obsZStart &&
            currZ - halfLen <= obsZEnd
          ) {
            addIntToRingCache(bb.vaultedKeys, obsKey);
            this.incrementCombo();
            const onBeat = this.onBeatWindowActive;
            if (onBeat) {
              bb.onBeatStreak += 1;
            }
            const beatBonus = onBeat ? ON_BEAT_MULTIPLIER : 1.0;
            bb.flowScore += Math.round(
              BILLBOARD_SMASH_BONUS * bb.comboMultiplier * beatBonus,
            );
            this.evVault.obstacleKind = obs.kind;
            this.evVault.onBeat = onBeat;
            this.evVault.obstacleId = obs.id;
            this.eventBus.emit('player:vault', this.evVault);
            this.emitRhythmOnBeat('tap', false);
            if (this.transitionActive || onBeat) {
              this.triggerHitStop('perfect_transition', profile.hitStopPerfectSec);
            }
          }
          continue;
        }

        // Fenda (gap)
        if (obs.kind === 'gap') {
          if (
            currZ >= obsZStart &&
            currZ <= obsZEnd &&
            hasLane(obs.laneMask, bb.laneIndex) &&
            bb.wallRunSide === null &&
            !bb.isGrinding &&
            !bb.vaultActive
          ) {
            currentlyOverGap = true;
            gapChunkId = chunk.id;
          }
          continue;
        }

        if (!isCollidableObstacle(obs.kind)) {
          continue;
        }

        // Obstáculo já superado via vault não colide novamente nesta instância.
        if (hasIntInRingCache(bb.vaultedKeys, obsKey)) {
          continue;
        }

        // Vault automático ao abordar `vault_box` na faixa.
        if (
          obs.kind === 'vault_box' &&
          hasLane(obs.laneMask, bb.laneIndex) &&
          !bb.vaultActive &&
          currZ >= obsZStart - VAULT_WINDOW_BEFORE_METERS &&
          currZ <= obsZStart + VAULT_WINDOW_INTO_METERS &&
          playerYMin < obs.yOffsetMeters + obs.heightMeters
        ) {
          this.startVault(obs, obsKey, bb.y >= 0.05 || this.onBeatWindowActive);
          continue;
        }

        // Checa sobreposição longitudinal neste passo.
        const zOverlaps =
          currZ + halfLen > obsZStart && currZ - halfLen < obsZEnd;

        // Near-miss: acabou de cruzar o obstáculo sem colidir com ele.
        if (
          !zOverlaps &&
          prevZ - halfLen < obsZEnd &&
          currZ - halfLen >= obsZEnd &&
          !hasIntInRingCache(bb.grazedKeys, obsKey) &&
          !hasIntInRingCache(bb.nearMissKeys, obsKey)
        ) {
          const clearance = this.computeMinClearance(
            playerX,
            playerYMin,
            playerYMax,
            obs,
          );
          if (
            clearance !== null &&
            clearance >= 0 &&
            clearance < profile.nearMissDistanceMeters
          ) {
            addIntToRingCache(bb.nearMissKeys, obsKey);
            this.registerNearMiss(obs.kind, clearance);
          }
          continue;
        }

        if (!zOverlaps) {
          continue;
        }

        // Já raspou nesta instância do obstáculo: não re-dispara fatal no frame seguinte.
        if (hasIntInRingCache(bb.grazedKeys, obsKey)) {
          continue;
        }

        const obsYMin =
          obs.kind === 'high_beam' && obs.slideUnderClearanceMeters !== undefined
            ? obs.slideUnderClearanceMeters
            : obs.yOffsetMeters;
        const obsYMax = obs.yOffsetMeters + obs.heightMeters;
        const yOverlap = Math.min(playerYMax, obsYMax) - Math.max(playerYMin, obsYMin);
        if (yOverlap <= 0) {
          continue;
        }

        const xOverlap = this.computeMaxLaneOverlapX(playerX, obs);
        if (xOverlap <= 0) {
          continue;
        }

        // Se invulnerável (pós-transição/revive) ou em transição coreografada, ignora colisão letal.
        if (bb.invulnRemainingSec > 0 || this.transitionActive) {
          continue;
        }

        const minPenetration = xOverlap < yOverlap ? xOverlap : yOverlap;
        if (minPenetration < profile.softStumbleToleranceMeters) {
          addIntToRingCache(bb.grazedKeys, obsKey);
          this.handleSoftStumble(obs.kind, chunk.id, minPenetration);
          if (bb.locomotion === 'dead') {
            return;
          }
        } else {
          this.triggerDeath(
            obstacleDeathCode(obs.kind),
            obs.kind,
            chunk.id,
          );
          return;
        }
      }

      // 2. Coletáveis
      const collectibles = chunk.collectibles;
      for (let i = 0; i < collectibles.length; i += 1) {
        const item = collectibles[i];
        const colKey = makeInstanceItemKey(instanceId, i);
        if (item === undefined || hasIntInRingCache(bb.collectedKeys, colKey)) {
          continue;
        }

        const itemZ = chunkStart + item.zOffsetMeters;
        if (Math.abs(currZ - itemZ) > COLLECTIBLE_PICKUP_RADIUS_Z) {
          continue;
        }

        const itemX =
          laneToX(item.laneIndex, profile.laneWidthMeters) +
          (item.lateralOffsetMeters ?? 0);
        if (Math.abs(playerX - itemX) > COLLECTIBLE_PICKUP_RADIUS_X) {
          continue;
        }

        const playerCenterY = (playerYMin + playerYMax) * 0.5;
        if (Math.abs(playerCenterY - item.yOffsetMeters) > COLLECTIBLE_PICKUP_RADIUS_Y) {
          continue;
        }

        addIntToRingCache(bb.collectedKeys, colKey);
        const beatBonus = this.onBeatWindowActive ? ON_BEAT_MULTIPLIER : 1.0;
        if (item.kind === 'coin') {
          bb.coins += item.value;
          bb.flowScore += Math.round(
            COIN_FLOW_BONUS * item.value * bb.comboMultiplier * beatBonus,
          );
        } else if (item.kind === 'flow_orb') {
          bb.flowScore += Math.round(
            FLOW_ORB_BONUS * item.value * bb.comboMultiplier * beatBonus,
          );
          this.incrementCombo();
        }

        this.evPickup.kind = item.kind;
        this.evPickup.value = item.value;
        this.evPickup.totalCoins = bb.coins;
        this.evPickup.laneIndex = bb.laneIndex;
        this.eventBus.emit('collectible:pickup', this.evPickup);
      }
    }

    // Estado de fenda (gap) + coyote time ao deixar a borda.
    const wasOverGap = bb.isOverGap;
    if (currentlyOverGap) {
      this.lastGapChunkId = gapChunkId;
      if (!wasOverGap && bb.isGrounded) {
        bb.isGrounded = false;
        bb.locomotion = 'airborne';
        this.inputBuffer.grantCoyote(profile.coyoteTimeSec);
      }
    } else if (
      wasOverGap &&
      !bb.vaultActive &&
      bb.wallRunSide === null &&
      !bb.isGrinding &&
      bb.y < bb.groundElevationMeters - GAP_FALL_EXIT_DEATH_MARGIN_METERS
    ) {
      if (this.transitionActive || bb.invulnRemainingSec > 0) {
        bb.y = bb.groundElevationMeters;
        bb.vy = 0;
        bb.isGrounded = true;
        bb.locomotion = 'grounded';
        bb.isOverGap = false;
        return;
      }
      // Saiu da fenda abaixo da borda do telhado: mata com gap_fall em vez de teleportar.
      bb.isOverGap = false;
      this.triggerDeath('gap_fall', 'gap', this.lastGapChunkId);
      return;
    }
    bb.isOverGap = currentlyOverGap;

    if (currentlyOverGap && bb.y <= GAP_FALL_DEATH_Y_METERS) {
      if (this.transitionActive || bb.invulnRemainingSec > 0) {
        bb.y = bb.groundElevationMeters;
        bb.vy = Math.max(0, profile.jumpVelocityMps * 0.7);
      } else {
        this.triggerDeath('gap_fall', 'gap', gapChunkId);
      }
    }
  }

  private computeMaxLaneOverlapX(
    playerX: number,
    obs: ObstacleDescriptor,
  ): number {
    const laneWidth = this.profile.laneWidthMeters;
    const laneCount = countOpenLanes(obs.laneMask);
    if (laneCount === 0) {
      return 0;
    }

    const perLaneHalfW =
      obs.widthMeters <= laneWidth * 1.15
        ? obs.widthMeters * 0.5
        : laneWidth * 0.45;
    const pMin = playerX - PLAYER_HALF_WIDTH_METERS;
    const pMax = playerX + PLAYER_HALF_WIDTH_METERS;

    let maxOverlap = 0;
    for (let lane = 0; lane < 3; lane += 1) {
      if (!hasLane(obs.laneMask, lane as LaneIndex)) {
        continue;
      }
      const center = laneToX(lane as LaneIndex, laneWidth);
      const oMin = center - perLaneHalfW;
      const oMax = center + perLaneHalfW;
      const overlap = Math.min(pMax, oMax) - Math.max(pMin, oMin);
      if (overlap > maxOverlap) {
        maxOverlap = overlap;
      }
    }
    return maxOverlap;
  }

  private computeMinClearance(
    playerX: number,
    playerYMin: number,
    playerYMax: number,
    obs: ObstacleDescriptor,
  ): number | null {
    const laneWidth = this.profile.laneWidthMeters;
    const perLaneHalfW =
      obs.widthMeters <= laneWidth * 1.15
        ? obs.widthMeters * 0.5
        : laneWidth * 0.45;

    const pXMin = playerX - PLAYER_HALF_WIDTH_METERS;
    const pXMax = playerX + PLAYER_HALF_WIDTH_METERS;
    const obsYMin =
      obs.kind === 'high_beam' && obs.slideUnderClearanceMeters !== undefined
        ? obs.slideUnderClearanceMeters
        : obs.yOffsetMeters;
    const obsYMax = obs.yOffsetMeters + obs.heightMeters;

    let bestClearance: number | null = null;
    for (let lane = 0; lane < 3; lane += 1) {
      if (!hasLane(obs.laneMask, lane as LaneIndex)) {
        continue;
      }
      const center = laneToX(lane as LaneIndex, laneWidth);
      const oXMin = center - perLaneHalfW;
      const oXMax = center + perLaneHalfW;

      const gapX = Math.max(0, oXMin - pXMax, pXMin - oXMax);
      const gapY = Math.max(0, obsYMin - playerYMax, playerYMin - obsYMax);
      const dist = Math.hypot(gapX, gapY);
      if (bestClearance === null || dist < bestClearance) {
        bestClearance = dist;
      }
    }

    return bestClearance;
  }

  private findVaultCandidate(
    activeChunks: readonly ActiveChunkEntry[],
  ): ObstacleDescriptor | null {
    const bb = this.blackboard;
    if (bb.vaultActive || bb.wallRunSide !== null) {
      return null;
    }

    for (let c = 0; c < activeChunks.length; c += 1) {
      const entry = activeChunks[c];
      if (entry === undefined) {
        continue;
      }
      const instanceId = entry.instanceId ?? 0;
      const chunkStart = entry.zStartMeters;
      const obstacles = entry.chunk.obstacles;
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        const obsKey = makeInstanceItemKey(instanceId, i);
        if (
          obs === undefined ||
          !canVaultObstacle(obs) ||
          !hasLane(obs.laneMask, bb.laneIndex) ||
          hasIntInRingCache(bb.vaultedKeys, obsKey)
        ) {
          continue;
        }
        const obsZStart = chunkStart + obs.zOffsetMeters;
        if (
          bb.worldZ >= obsZStart - VAULT_WINDOW_BEFORE_METERS &&
          bb.worldZ <= obsZStart + VAULT_WINDOW_INTO_METERS
        ) {
          this.foundVaultObsKey = obsKey;
          return obs;
        }
      }
    }
    return null;
  }

  private findAdjacentWallRunPanel(
    activeChunks: readonly ActiveChunkEntry[],
    side: 'left' | 'right',
  ): ObstacleDescriptor | null {
    const bb = this.blackboard;
    const wallLane: LaneIndex = side === 'left' ? 0 : 2;
    const wallLaneX = laneToX(wallLane, this.profile.laneWidthMeters);
    if (Math.abs(bb.lateralX - wallLaneX) > this.profile.laneWidthMeters * 1.15) {
      return null;
    }

    for (let c = 0; c < activeChunks.length; c += 1) {
      const entry = activeChunks[c];
      if (entry === undefined) {
        continue;
      }
      const instanceId = entry.instanceId ?? 0;
      const chunkStart = entry.zStartMeters;
      const obstacles = entry.chunk.obstacles;
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        if (obs === undefined || obs.kind !== 'wall_run_panel') {
          continue;
        }
        if (inferWallRunSide(obs) !== side) {
          continue;
        }
        const obsKey = makeInstanceItemKey(instanceId, i);
        if (obsKey === this.lastEndedWallRunObsKey) {
          continue;
        }
        const obsZStart = chunkStart + obs.zOffsetMeters;
        const obsZEnd = obsZStart + obs.lengthMeters;
        if (
          bb.worldZ >= obsZStart - WALL_RUN_ENTRY_BEFORE_METERS &&
          bb.worldZ <= obsZEnd
        ) {
          this.foundWallRunEndZ = obsZEnd;
          this.foundWallRunObsKey = obsKey;
          return obs;
        }
      }
    }
    return null;
  }

  private startVault(
    obs: ObstacleDescriptor,
    obsKey: number,
    isPerfect: boolean,
  ): void {
    const bb = this.blackboard;
    addIntToRingCache(bb.vaultedKeys, obsKey);
    bb.vaultActive = true;
    bb.vaultElapsedSec = 0;
    bb.vaultDurationSec = VAULT_DURATION_SEC;
    bb.vaultStartY = bb.y;
    bb.vaultPeakY = obs.yOffsetMeters + obs.heightMeters + 0.35;
    bb.isGrounded = false;
    bb.isFastFalling = false;
    bb.slideRemainingSec = 0;
    bb.locomotion = 'airborne';

    this.incrementCombo();
    const onBeat = this.onBeatWindowActive;
    if (onBeat) {
      bb.onBeatStreak += 1;
    }
    const beatBonus = onBeat ? ON_BEAT_MULTIPLIER : 1.0;
    bb.flowScore += Math.round(
      VAULT_FLOW_BONUS * bb.comboMultiplier * beatBonus,
    );

    this.evVault.obstacleKind = obs.kind;
    this.evVault.onBeat = onBeat;
    this.evVault.obstacleId = obs.id;
    this.eventBus.emit('player:vault', this.evVault);
    this.emitRhythmOnBeat('swipe_up', false);

    if (isPerfect) {
      this.triggerHitStop('perfect_landing', this.profile.hitStopPerfectSec);
    }
  }

  /** Retorna o ID do corrimão em grind ativo, ou string vazia se fora de grind. */
  getActiveGrindRailId(): string {
    return this.grindRailId;
  }

  /** Retorna o progresso `[0, 1]` da manobra aérea ativa (0 fora de manobra). */
  getActiveTrickProgress(): number {
    if (this.trickDurationSec <= 0 || this.trickRemainingSec <= 0) {
      return 0;
    }
    const p = 1 - this.trickRemainingSec / this.trickDurationSec;
    return p < 0 ? 0 : p > 1 ? 1 : p;
  }

  private startWallRun(
    side: 'left' | 'right',
    panelEndZ: number,
    obsKey: number,
  ): void {
    const bb = this.blackboard;
    const wallLane: LaneIndex = side === 'left' ? 0 : 2;
    bb.laneIndex = wallLane;
    bb.fromLaneIndex = wallLane;
    bb.targetLaneIndex = wallLane;
    bb.lateralX = laneToX(wallLane, this.profile.laneWidthMeters);
    bb.laneSwitchActive = false;
    bb.laneSwitchElapsedSec = 0;

    bb.wallRunSide = side;
    bb.wallRunElapsedSec = 0;
    bb.wallRunHoldExtended = bb.holdActive;
    bb.wallRunMaxDurationSec = bb.holdActive
      ? this.profile.wallRunDurationSec
      : this.profile.wallRunDurationSec * WALL_RUN_DEFAULT_RATIO_NO_HOLD;
    this.activeWallRunEndZ = panelEndZ;
    this.activeWallRunObsKey = obsKey;
    bb.isGrounded = false;
    bb.isFastFalling = false;
    bb.slideRemainingSec = 0;
    bb.vy = 0;
    bb.y = Math.max(bb.y, bb.groundElevationMeters + 1.0);
    bb.locomotion = 'special';

    this.evWallRunStart.side = side;
    this.eventBus.emit('player:wall_run_start', this.evWallRunStart);
  }

  private endWallRun(): void {
    const bb = this.blackboard;
    if (bb.wallRunSide === null) {
      return;
    }
    const durationSec = bb.wallRunElapsedSec;
    this.lastEndedWallRunObsKey = this.activeWallRunObsKey;
    this.activeWallRunEndZ = 0;
    this.activeWallRunObsKey = -1;
    bb.wallRunSide = null;
    bb.wallRunElapsedSec = 0;
    bb.wallRunMaxDurationSec = 0;
    bb.wallRunHoldExtended = false;

    this.evWallRunEnd.durationSec = durationSec;
    this.eventBus.emit('player:wall_run_end', this.evWallRunEnd);
  }

  private performSkateOllie(
    chargeRatio: number,
    isCoyote: boolean,
    isBuffered: boolean,
    gesture: GestureType = 'swipe_up',
  ): void {
    const bb = this.blackboard;
    const clamped = chargeRatio < 0 ? 0 : chargeRatio > 1 ? 1 : chargeRatio;
    bb.isGrounded = false;
    bb.isFastFalling = false;
    bb.slideRemainingSec = 0;
    bb.vy =
      this.profile.jumpVelocityMps *
      (1 + clamped * SKATE_OLLIE_MAX_VELOCITY_BONUS);
    bb.locomotion = 'airborne';

    this.evJump.modality = bb.modality;
    this.evJump.isCoyote = isCoyote;
    this.evJump.isBuffered = isBuffered;
    this.eventBus.emit('player:jump', this.evJump);
    this.emitRhythmOnBeat(gesture, true);
  }

  private startGrind(
    railId: string,
    railLane: LaneIndex,
    railX: number,
    railTopY: number,
    railEndZ: number,
    obsKey: number,
  ): void {
    const bb = this.blackboard;
    bb.laneIndex = railLane;
    bb.fromLaneIndex = railLane;
    bb.targetLaneIndex = railLane;
    bb.lateralX = railX;
    bb.laneSwitchActive = false;
    bb.laneSwitchElapsedSec = 0;

    bb.isGrinding = true;
    bb.isGrounded = false;
    bb.isFastFalling = false;
    bb.slideRemainingSec = 0;
    bb.y = railTopY;
    bb.vy = 0;
    bb.locomotion = 'special';

    // Encaixe em grind cancela qualquer giro pendente de forma limpa.
    bb.activeTrick = null;
    this.trickRemainingSec = 0;
    this.trickDurationSec = 0;
    this.bigAirActive = false;

    this.grindRailId = railId;
    this.grindTopY = railTopY;
    this.grindElapsedSec = 0;
    this.grindScoreAccumulator = 0;
    this.activeGrindEndZ = railEndZ;
    this.activeGrindObsKey = obsKey;

    this.incrementCombo();
    if (this.onBeatWindowActive) {
      bb.onBeatStreak += 1;
    }

    this.evGrindStart.modality = bb.modality;
    this.evGrindStart.railId = railId;
    this.eventBus.emit('player:grind_start', this.evGrindStart);
    this.emitRhythmOnBeat('tap', false);
  }

  private endGrind(): void {
    const bb = this.blackboard;
    if (!bb.isGrinding) {
      return;
    }
    const durationSec = this.grindElapsedSec;
    this.lastEndedGrindObsKey = this.activeGrindObsKey;
    this.activeGrindEndZ = 0;
    this.activeGrindObsKey = -1;
    this.grindRailId = '';
    this.grindTopY = 0;
    this.grindElapsedSec = 0;
    this.grindScoreAccumulator = 0;
    bb.isGrinding = false;

    this.evGrindEnd.modality = bb.modality;
    this.evGrindEnd.durationSec = durationSec;
    this.eventBus.emit('player:grind_end', this.evGrindEnd);
  }

  private triggerSkateTrick(
    trickName: 'kickflip' | 'grab',
    gesture: GestureType = 'hold_start',
  ): boolean {
    const bb = this.blackboard;
    // Evita reiniciar a mesma manobra antes de concluir a janela inicial.
    if (this.trickRemainingSec > SKATE_TRICK_DURATION_SEC * 0.5) {
      return false;
    }
    bb.activeTrick = trickName;
    this.trickDurationSec = SKATE_TRICK_DURATION_SEC;
    this.trickRemainingSec = SKATE_TRICK_DURATION_SEC;

    this.incrementCombo();
    const onBeat = this.onBeatWindowActive;
    if (onBeat) {
      bb.onBeatStreak += 1;
    }
    const beatBonus = onBeat ? ON_BEAT_MULTIPLIER : 1.0;
    const points = Math.round(
      SKATE_TRICK_BASE_POINTS * bb.comboMultiplier * beatBonus,
    );
    bb.flowScore += points;
    this.updateComboIntensity();

    this.evTrick.modality = bb.modality;
    this.evTrick.trickName = trickName;
    this.evTrick.points = points;
    this.evTrick.clean = true;
    this.eventBus.emit('player:trick', this.evTrick);
    this.emitRhythmOnBeat(gesture, false);
    return true;
  }

  private findNearestMaskedLane(mask: number, playerX: number): LaneIndex | null {
    let bestLane: LaneIndex | null = null;
    let bestDist = Infinity;
    for (let lane = 0; lane < 3; lane += 1) {
      if (!hasLane(mask, lane as LaneIndex)) {
        continue;
      }
      const dist = Math.abs(playerX - laneToX(lane as LaneIndex, this.profile.laneWidthMeters));
      if (dist < bestDist) {
        bestDist = dist;
        bestLane = lane as LaneIndex;
      }
    }
    return bestLane;
  }

  private completeTransitionMode(): void {
    const bb = this.blackboard;
    const transitionId =
      bb.activeTransitionId ??
      resolveTransitionId(this.transitionFromModality, this.transitionToModality);
    const wasPerfect = this.transitionPerfectTriggered;

    this.transitionActive = false;
    this.transitionElapsedSec = 0;
    this.transitionPerfectTriggered = false;
    bb.transitionProgress = 0;
    bb.activeTransitionId = null;
    bb.invulnRemainingSec = Math.max(
      bb.invulnRemainingSec,
      this.transitionInvulnAfterSec,
    );

    this.evTransitionComplete.transitionId = transitionId;
    this.evTransitionComplete.fromModality = this.transitionFromModality;
    this.evTransitionComplete.toModality = this.transitionToModality;
    this.evTransitionComplete.perfect = wasPerfect;
    this.evTransitionComplete.invulnSec = this.transitionInvulnAfterSec;
    this.eventBus.emit('transition:complete', this.evTransitionComplete);
  }

  private updateComboIntensity(): void {
    const raw = this.blackboard.comboCount / 26;
    this.blackboard.comboIntensity = raw < 0 ? 0 : raw > 1 ? 1 : raw;
  }

  private registerNearMiss(kind: ObstacleKind, clearanceMeters: number): void {
    const bb = this.blackboard;
    this.incrementCombo();
    const onBeat = this.onBeatWindowActive;
    if (onBeat) {
      bb.onBeatStreak += 1;
    }
    const beatBonus = onBeat ? ON_BEAT_MULTIPLIER : 1.0;
    const bonusPoints = Math.round(
      NEAR_MISS_BASE_BONUS * bb.comboMultiplier * beatBonus,
    );
    bb.flowScore += bonusPoints;
    this.updateComboIntensity();

    this.evNearMiss.clearanceMeters = clearanceMeters;
    this.evNearMiss.obstacleKind = kind;
    this.evNearMiss.bonusPoints = bonusPoints;
    this.eventBus.emit('player:near_miss', this.evNearMiss);
  }

  private incrementCombo(): void {
    const bb = this.blackboard;
    bb.comboCount += 1;
    if (bb.comboCount > bb.maxComboCount) {
      bb.maxComboCount = bb.comboCount;
    }
    const newRank = computeStyleRank(bb.comboCount);
    if (newRank !== bb.styleRank) {
      const prevRank = bb.styleRank;
      bb.styleRank = newRank;
      bb.comboMultiplier = STYLE_RANK_MULTIPLIERS[newRank];
      if (rankOrder(newRank) > rankOrder(bb.peakStyleRank)) {
        bb.peakStyleRank = newRank;
      }

      this.evRankChange.previousRank = prevRank;
      this.evRankChange.newRank = newRank;
      this.evRankChange.multiplier = bb.comboMultiplier;
      this.evRankChange.comboCount = bb.comboCount;
      this.eventBus.emit('style:rank_change', this.evRankChange);
    }
    this.updateComboIntensity();
  }

  private resetCombo(): void {
    const bb = this.blackboard;
    const prevRank = bb.styleRank;
    bb.comboCount = 0;
    bb.comboIntensity = 0;
    bb.onBeatStreak = 0;
    bb.styleRank = 'D';
    bb.comboMultiplier = STYLE_RANK_MULTIPLIERS.D;
    if (prevRank !== 'D') {
      this.evRankChange.previousRank = prevRank;
      this.evRankChange.newRank = 'D';
      this.evRankChange.multiplier = 1;
      this.evRankChange.comboCount = 0;
      this.eventBus.emit('style:rank_change', this.evRankChange);
    }
  }

  private handleSoftStumble(
    obstacleKind: ObstacleKind,
    chunkId: string,
    grazeMeters: number,
  ): void {
    const bb = this.blackboard;
    bb.stumbleCount += 1;

    // 2ª raspagem dentro da janela de 3.0 s é fatal.
    if (bb.isStumbled && bb.stumbleRemainingSec > 0) {
      this.triggerDeath('double_stumble', obstacleKind, chunkId);
      return;
    }

    // 1ª raspagem: quebra combo, dispara evento e abre janela de 3.0 s.
    this.resetCombo();
    bb.isStumbled = true;
    bb.stumbleRemainingSec = this.profile.softStumbleWindowSec;
    bb.stumbleRecoverySec = STUMBLE_STAGGER_SEC;
    bb.locomotion = 'stumble';

    this.evStumble.grazeMeters = grazeMeters;
    this.evStumble.remainingWindowSec = bb.stumbleRemainingSec;
    this.evStumble.obstacleKind = obstacleKind;
    this.eventBus.emit('player:stumble', this.evStumble);
  }

  /** Encerra a corrida com causa justa estruturada em PT-BR (`DEATH_CAUSE_MESSAGES`). */
  triggerDeath(
    code: DeathCauseCode,
    obstacleKind: ObstacleKind | null,
    chunkId: string,
  ): void {
    const bb = this.blackboard;
    if (bb.locomotion === 'dead') {
      return;
    }

    this.endWallRun();
    this.endGrind();
    this.ollieCharging = false;
    bb.ollieChargeRatio = 0;
    bb.activeTrick = null;
    this.resetCombo();
    bb.runActive = false;
    bb.locomotion = 'dead';
    bb.speedMps = 0;
    bb.vy = 0;
    bb.vaultActive = false;

    const msg = DEATH_CAUSE_MESSAGES[code];
    const secondsSinceTransition =
      bb.lastTransitionElapsedSec >= 0
        ? bb.elapsedRunSec - bb.lastTransitionElapsedSec
        : -1;

    const cause: DeathCause = {
      code,
      reasonPtBr: msg.reasonPtBr,
      tipPtBr: msg.tipPtBr,
      obstacleKind,
      chunkId,
      distanceMeters: bb.distanceMeters,
      secondsSinceTransition,
    };
    bb.deathCause = cause;

    // Atualiza recorde local.
    const { best } = this.bestStore.submitRun(bb.distanceMeters);
    bb.bestDistanceMeters = best;

    syncSnapshot(bb, this.snapshot);

    this.evDeath.cause = cause;
    this.eventBus.emit('player:death', this.evDeath);

    this.evRunEnd.distanceMeters = bb.distanceMeters;
    this.evRunEnd.coins = bb.coins;
    this.evRunEnd.durationSec = bb.elapsedRunSec;
    this.evRunEnd.deathCause = cause;
    this.eventBus.emit('run:end', this.evRunEnd);
  }
}

const EMPTY_CHUNK_LIST: readonly ActiveChunkEntry[] = [];

/** Cria uma nova instância de `RunnerHfsm`. */
export function createRunnerHfsm(options: RunnerHfsmOptions = {}): RunnerHfsm {
  return new RunnerHfsm(options);
}
