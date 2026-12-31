/**
 * Simulação determinística da modalidade Snowboard (M2) — Zero-GC, ADR 0001.
 *
 * Funcionalidades:
 * - Edge carving contínuo (`continuous_carve`, `lateralResponseSec = 0.16 s`, dutch angle `±6.5°`).
 * - Resposta física de superfície: `snow_powder` (`0.85x` velocidade + spray de neve),
 *   `ice_patch` (`1.18x` velocidade + aderência lateral reduzida `0.45x`), `snow_groomed` (`1.0x`).
 * - Manobras aéreas: `hold` no ar = `Indy Grab` / `Method Grab`, flicks direcionais =
 *   `Backflip` (`swipe_up`), `360° Spin` / `360° Cab` (`swipe_left` / `swipe_right`).
 * - `swipe_down` no solo = `Tuck` (rajada aerodinâmica de velocidade); no ar = `Stomp`.
 * - Elos de continuidade: `Edge Carve`, `Slalom Carve` (`slalom_gate`), `Grind` magnético.
 * - `Cash-In` no pouso limpo vs `Bail` em pouso torto ou perda de trilho.
 * - Atalho escondido por zona (`snow_pine_gap_shortcut`), Overdrive raro (invulnerabilidade +
 *   pulso de velocidade/FOV + aviso antes de expirar) e entrada por transição ("FREEZE!").
 */

import { ComboChain } from '../../core/combo-chain';
import {
  DEATH_CAUSE_MESSAGES,
  FIXED_TIMESTEP_SEC as DT,
  STYLE_RANK_MULTIPLIERS,
  createInitialRunnerSnapshot,
  type DeathCause,
  type DeathCauseCode,
  type GameEventMap,
  type GestureType,
  type IEventBus,
  type MutableRunnerSnapshot,
  type ObstacleKind,
  type RunnerSnapshot,
} from '../../core/contracts';
import { DifficultyCurve } from '../../core/difficulty-curve';
import { EventBus } from '../../core/event-bus';
import { FloatingOrigin } from '../../core/floating-origin';
import { KineticQte } from '../../core/kinetic-qte';
import {
  SNOWBOARD_BITSET_CAPACITY,
  SNOWBOARD_EDGE,
  SNOWBOARD_LENGTH,
  SNOW_POWDER_SPEED_MULTIPLIER,
  snowboardCourseAt,
  type SnowHazardKind,
  type SnowSurfaceKind,
  type SnowboardCourse,
} from './snowboard-course';
import { SNOWBOARD_PROFILE } from './snowboard-profile';

export type SnowboardMotion = 'run' | 'jump' | 'tuck' | 'grind' | 'fall';
export type SnowboardAction = 'jump' | 'slide' | '';

export type SnowboardSignalEvent =
  | 'jump'
  | 'land'
  | 'trick'
  | 'tuck'
  | 'grind'
  | 'slalom'
  | 'cash_in'
  | 'bail'
  | 'shortcut'
  | 'overdrive'
  | 'boost'
  | 'stumble'
  | 'death';

export type SnowboardSignal = (e: SnowboardSignalEvent) => void;

export interface SnowboardTransitionEntry {
  readonly speedMps?: number;
  readonly shortcutBoost?: boolean;
  readonly invulnSec?: number;
  readonly secondsSinceTransition?: number;
  readonly preserveCombo?: ComboChain;
}

export class SnowboardControls {
  target = 0;
  axis = 0;
  action: SnowboardAction = '';
  gesture: GestureType | '' = '';
  holding = false;

  reset(x = 0): void {
    this.target = x;
    this.axis = 0;
    this.action = '';
    this.gesture = '';
    this.holding = false;
  }
}

type MutablePayload<K extends keyof GameEventMap> = {
  -readonly [P in keyof GameEventMap[K]]: GameEventMap[K][P];
};

export const SNOWBOARD_CROOKED_LANDING_THRESHOLD_SEC = 0.08;
export const SNOWBOARD_OVERDRIVE_DURATION_SEC = 5.0;
export const SNOWBOARD_OVERDRIVE_SPEED_BONUS_MPS = 3.0;
export const SNOWBOARD_OVERDRIVE_EXPIRY_WARNING_SEC = 1.2;

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

function getBit(bits: Uint32Array, index: number): boolean {
  const word = index >>> 5;
  if (word >= bits.length) return false;
  return (bits[word]! & (1 << (index & 31))) !== 0;
}

function setBit(bits: Uint32Array, index: number): void {
  const word = index >>> 5;
  if (word >= bits.length) return;
  bits[word]! |= 1 << (index & 31);
}

function hazardKindToObstacleKind(kind: SnowHazardKind): ObstacleKind {
  switch (kind) {
    case 'slalom_gate':
      return 'slalom_gate';
    case 'tree':
      return 'tree';
    case 'rock':
      return 'rock';
    case 'grind_rail':
      return 'grind_rail';
    case 'ramp':
      return 'ramp';
  }
}

const silentSignal: SnowboardSignal = () => {};

export class SnowboardAthlete {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  floor = 0;
  distance = 0;
  speed = SNOWBOARD_PROFILE.baseSpeedMps;
  motion: SnowboardMotion = 'run';
  time = 0;
  air = 0;
  tuckLeft = 0;
  impact = 0;
  boost = 0;
  boostLeft = 0;
  stumble = 0;
  stumbleWindowLeft = 0;
  invulnRemainingSec = 0;
  hitStopLeft = 0;
  overdriveLeft = 0;
  overdriveExpiring = false;
  overdriveCount = 0;
  originOffsetMeters = 0;

  // Estado específico de Snowboard
  activeSurfaceKind: SnowSurfaceKind = 'snow_groomed';
  surfaceSpeedMultiplier = 1.0;
  surfaceGripMultiplier = 1.0;
  powderSprayActive = false;
  dutchAngleDeg = 0;
  activeTrickId = '';
  trickTimeRemainingSec = 0;
  airGrabDurationSec = 0;
  shortcutCompleted = false;
  slalomCount = 0;
  tuckCount = 0;

  cause = '';
  deathCause: DeathCause | null = null;
  lastMove = '';
  flow = 0;
  coins = 0;
  grazeCount = 0;
  nearMissCount = 0;
  bailCount = 0;
  onBeat = false;
  beatPhase = 0;
  steppedAnimEnabled = true;
  reducedMotion = false;

  readonly eventBus: IEventBus;
  readonly floatingOrigin = new FloatingOrigin();
  readonly combo: ComboChain;
  readonly qte: KineticQte;
  readonly snapshot: MutableRunnerSnapshot = createInitialRunnerSnapshot(0, true);

  private buffered: SnowboardAction = '';
  private ttl = 0;
  private carveAccumSec = 0;
  private railLeft = 0;
  private railY = 0;
  private railX = 0;
  private railHalfW = 0.5;
  private shortcutEntered = false;
  private lastLap = 0;
  private localOriginZ = 0;
  private secondsSinceTransition = -1;
  private readonly curve = new DifficultyCurve();

  private readonly crossedBits = new Uint32Array(4);
  private readonly collectedBits = new Uint32Array(4);
  private readonly nearMissBits = new Uint32Array(4);

  // Payloads pré-alocados para EventBus zero-GC
  private readonly evJump: MutablePayload<'player:jump'> = {
    modality: 'snowboard',
    isCoyote: false,
    isBuffered: false,
  };
  private readonly evSlide: MutablePayload<'player:slide'> = {
    modality: 'snowboard',
    isFastFall: false,
  };
  private readonly evLand: MutablePayload<'player:land'> = {
    impactSpeedMps: 0,
    perfect: false,
    onBeat: false,
  };
  private readonly evNearMiss: MutablePayload<'player:near_miss'> = {
    clearanceMeters: 0,
    obstacleKind: 'tree',
    bonusPoints: 50,
  };
  private readonly evStumble: MutablePayload<'player:stumble'> = {
    grazeMeters: 0,
    remainingWindowSec: SNOWBOARD_PROFILE.softStumbleWindowSec,
    obstacleKind: 'tree',
  };
  private readonly evPickup: MutablePayload<'collectible:pickup'> = {
    kind: 'coin',
    value: 1,
    totalCoins: 0,
    laneIndex: 1,
  };
  private readonly evHitStop: MutablePayload<'hitstop:trigger'> = {
    durationSec: 0,
    reason: 'none',
  };
  private readonly evOverdriveStart: MutablePayload<'overdrive:start'> = {
    durationSec: SNOWBOARD_OVERDRIVE_DURATION_SEC,
    speedBonusMps: SNOWBOARD_OVERDRIVE_SPEED_BONUS_MPS,
  };
  private readonly evOverdriveEnd: MutablePayload<'overdrive:end'> = {
    totalDurationSec: SNOWBOARD_OVERDRIVE_DURATION_SEC,
  };
  private readonly evDeath: MutablePayload<'player:death'> = {
    cause: {
      code: 'frontal_collision',
      reasonPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.reasonPtBr,
      tipPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.tipPtBr,
      obstacleKind: null,
      chunkId: 'snowboard_lap_0',
      distanceMeters: 0,
      secondsSinceTransition: -1,
    },
  };
  private readonly deathCauseScratch: {
    code: DeathCauseCode;
    reasonPtBr: string;
    tipPtBr: string;
    obstacleKind: ObstacleKind | null;
    chunkId: string;
    distanceMeters: number;
    secondsSinceTransition: number;
  } = {
    code: 'frontal_collision',
    reasonPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.reasonPtBr,
    tipPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.tipPtBr,
    obstacleKind: null,
    chunkId: 'snowboard_lap_0',
    distanceMeters: 0,
    secondsSinceTransition: -1,
  };

  constructor(
    readonly signal: SnowboardSignal = silentSignal,
    readonly controls: SnowboardControls = new SnowboardControls(),
    eventBus: IEventBus = new EventBus(),
    combo?: ComboChain,
    qte?: KineticQte,
  ) {
    this.eventBus = eventBus;
    this.combo = combo ?? new ComboChain(eventBus);
    this.qte = qte ?? new KineticQte(eventBus);
    this.syncSnapshot();
  }

  get local(): number {
    return this.distance % SNOWBOARD_LENGTH;
  }

  get lap(): number {
    return Math.floor(this.distance / SNOWBOARD_LENGTH);
  }

  get grounded(): boolean {
    return this.motion === 'run' || this.motion === 'tuck';
  }

  isHazardCrossed(index: number): boolean {
    return (
      index >= 0 &&
      index < SNOWBOARD_BITSET_CAPACITY &&
      getBit(this.crossedBits, index)
    );
  }

  isCollectibleCollected(index: number): boolean {
    return (
      index >= 0 &&
      index < SNOWBOARD_BITSET_CAPACITY &&
      getBit(this.collectedBits, index)
    );
  }

  getSnapshot(): RunnerSnapshot {
    return this.snapshot;
  }

  reset(x = 0, bestDistanceMeters = this.snapshot.bestDistanceMeters): void {
    this.x = x;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.floor = 0;
    this.distance = 0;
    this.speed = SNOWBOARD_PROFILE.baseSpeedMps;
    this.motion = 'run';
    this.time = 0;
    this.air = 0;
    this.tuckLeft = 0;
    this.impact = 0;
    this.boost = 0;
    this.boostLeft = 0;
    this.stumble = 0;
    this.stumbleWindowLeft = 0;
    this.invulnRemainingSec = 0;
    this.hitStopLeft = 0;
    this.overdriveLeft = 0;
    this.overdriveExpiring = false;
    this.overdriveCount = 0;
    this.originOffsetMeters = 0;

    this.activeSurfaceKind = 'snow_groomed';
    this.surfaceSpeedMultiplier = 1.0;
    this.surfaceGripMultiplier = 1.0;
    this.powderSprayActive = false;
    this.dutchAngleDeg = 0;
    this.activeTrickId = '';
    this.trickTimeRemainingSec = 0;
    this.airGrabDurationSec = 0;
    this.shortcutCompleted = false;
    this.slalomCount = 0;
    this.tuckCount = 0;

    this.cause = '';
    this.deathCause = null;
    this.lastMove = '';
    this.flow = 0;
    this.coins = 0;
    this.grazeCount = 0;
    this.nearMissCount = 0;
    this.bailCount = 0;
    this.buffered = '';
    this.ttl = 0;
    this.carveAccumSec = 0;
    this.railLeft = 0;
    this.railY = 0;
    this.railX = 0;
    this.railHalfW = 0.5;
    this.shortcutEntered = false;
    this.lastLap = 0;
    this.localOriginZ = 0;
    this.secondsSinceTransition = -1;

    this.crossedBits.fill(0);
    this.collectedBits.fill(0);
    this.nearMissBits.fill(0);
    this.controls.reset(x);
    this.curve.reset();
    this.floatingOrigin.reset();
    this.combo.reset();
    this.qte.reset();
    this.snapshot.bestDistanceMeters = Math.max(
      bestDistanceMeters,
      this.snapshot.bestDistanceMeters,
    );
    this.syncSnapshot();
  }

  enterFromTransition(entry: SnowboardTransitionEntry = {}): void {
    this.cause = '';
    this.deathCause = null;
    this.distance = 0;
    this.lastLap = 0;
    this.localOriginZ = 0;
    this.crossedBits.fill(0);
    this.collectedBits.fill(0);
    this.nearMissBits.fill(0);
    this.stumble = 0;
    this.stumbleWindowLeft = 0;
    this.trickTimeRemainingSec = 0;
    this.activeTrickId = '';
    this.airGrabDurationSec = 0;

    this.invulnRemainingSec =
      entry.invulnSec !== undefined && entry.invulnSec > 0
        ? entry.invulnSec
        : SNOWBOARD_PROFILE.postTransitionInvulnSec;
    this.secondsSinceTransition = entry.secondsSinceTransition ?? 0;

    const incomingSpeed = entry.speedMps ?? SNOWBOARD_PROFILE.baseSpeedMps;
    this.speed = clamp(
      incomingSpeed,
      SNOWBOARD_PROFILE.baseSpeedMps,
      SNOWBOARD_PROFILE.maxSpeedMps,
    );

    if (entry.preserveCombo !== undefined && entry.preserveCombo !== this.combo) {
      this.combo.flowScore = entry.preserveCombo.flowScore;
      this.combo.pendingFlow = entry.preserveCombo.pendingFlow;
      this.combo.chainCount = entry.preserveCombo.chainCount;
      this.combo.maxChainCount = entry.preserveCombo.maxChainCount;
      this.combo.styleRank = entry.preserveCombo.styleRank;
      this.combo.multiplier = entry.preserveCombo.multiplier;
      this.combo.lastTrickName = entry.preserveCombo.lastTrickName;
    }

    if (entry.shortcutBoost === true) {
      this.x = 2.6;
      this.controls.target = 2.6;
      this.y = 2.3;
      this.vy = 4.0;
      this.motion = 'jump';
      this.air = 0.05;
      this.applyBoost(2.6, 1.8, 'FREEZE! Ice Rail');
    } else {
      this.x = 0;
      this.controls.target = 0;
      this.y = 0;
      this.vy = 0;
      this.motion = 'run';
      this.air = 0;
      this.boost = 0;
      this.boostLeft = 0;
    }

    this.flow = this.combo.flowScore;
    this.syncSnapshot();
  }

  activateOverdrive(durationSec = SNOWBOARD_OVERDRIVE_DURATION_SEC): void {
    this.overdriveLeft = durationSec;
    this.overdriveExpiring = false;
    this.overdriveCount += 1;
    this.invulnRemainingSec = Math.max(this.invulnRemainingSec, durationSec);
    this.applyBoost(SNOWBOARD_OVERDRIVE_SPEED_BONUS_MPS, durationSec, 'OVERDRIVE!');
    this.triggerHitStop(SNOWBOARD_PROFILE.hitStopShieldSec, 'overdrive');
    this.eventBus.emit('overdrive:start', this.evOverdriveStart);
    this.signal('overdrive');
  }

  private triggerHitStop(
    durationSec: number,
    reason: 'perfect_landing' | 'perfect_transition' | 'overdrive',
  ): void {
    if (durationSec <= 0) return;
    this.hitStopLeft = Math.max(this.hitStopLeft, durationSec);
    this.evHitStop.durationSec = durationSec;
    this.evHitStop.reason = reason;
    this.eventBus.emit('hitstop:trigger', this.evHitStop);
  }

  private applyBoost(amount: number, seconds: number, move: string): void {
    this.lastMove = move;
    if (this.boost <= amount) {
      this.boost = amount;
      this.boostLeft = seconds;
    }
    this.signal('boost');
  }

  private cashInCombo(): void {
    if (!this.combo.isOpen) return;
    const res = this.combo.cashIn();
    this.flow = this.combo.flowScore;
    if (res.bankedFlow > 0) {
      this.lastMove = `CASH-IN +${res.bankedFlow}`;
      this.applyBoost(Math.min(2.8, 1.15 + res.multiplier * 0.2), 1.4, this.lastMove);
      if (res.hitStopEligible) {
        this.triggerHitStop(SNOWBOARD_PROFILE.hitStopPerfectSec, 'perfect_landing');
      }
      this.signal('cash_in');
    }
  }

  private bailCombo(reason: 'stumble' | 'bad_landing'): void {
    this.bailCount += 1;
    this.combo.bail(reason);
    this.flow = this.combo.flowScore;
    this.trickTimeRemainingSec = 0;
    this.airGrabDurationSec = 0;
    this.activeTrickId = '';
    this.signal('bail');
  }

  private triggerStumble(obstacleKind: ObstacleKind, grazeMeters: number): boolean {
    if (this.invulnRemainingSec > 0 || this.overdriveLeft > 0) {
      return false;
    }
    this.grazeCount += 1;
    const doubleStumble = this.stumbleWindowLeft > 0;
    this.stumble = 0.5;
    this.stumbleWindowLeft = SNOWBOARD_PROFILE.softStumbleWindowSec;
    this.boost = -2;
    this.boostLeft = 1.0;

    this.evStumble.grazeMeters = grazeMeters;
    this.evStumble.remainingWindowSec = this.stumbleWindowLeft;
    this.evStumble.obstacleKind = obstacleKind;
    this.eventBus.emit('player:stumble', this.evStumble);
    this.signal('stumble');

    if (doubleStumble) {
      this.dieCause('double_stumble', obstacleKind);
      return true;
    }
    return false;
  }

  private dieCause(code: DeathCauseCode, obstacleKind: ObstacleKind | null): void {
    if (this.cause) return;
    if (this.combo.isOpen) {
      this.combo.bail('stumble');
      this.flow = this.combo.flowScore;
    }
    const msg = DEATH_CAUSE_MESSAGES[code];
    this.deathCauseScratch.code = code;
    this.deathCauseScratch.reasonPtBr = msg.reasonPtBr;
    this.deathCauseScratch.tipPtBr = msg.tipPtBr;
    this.deathCauseScratch.obstacleKind = obstacleKind;
    this.deathCauseScratch.chunkId = `snowboard_lap_${this.lap}`;
    this.deathCauseScratch.distanceMeters = this.distance;
    this.deathCauseScratch.secondsSinceTransition = this.secondsSinceTransition;
    this.deathCause = this.deathCauseScratch;
    this.cause = msg.reasonPtBr;
    this.motion = 'fall';

    this.evDeath.cause = this.deathCauseScratch;
    this.eventBus.emit('player:death', this.evDeath);
    this.signal('death');
    this.syncSnapshot();
  }

  private launchJump(course: SnowboardCourse): void {
    const isCoyote =
      !this.grounded && this.air > 0 && this.air < SNOWBOARD_PROFILE.coyoteTimeSec;
    const isBuffered =
      this.buffered === 'jump' && this.ttl < SNOWBOARD_PROFILE.inputBufferSec - DT;
    const onRamp = course.isOnRamp(this.x, this.local, this.y);

    this.motion = 'jump';
    this.vy = SNOWBOARD_PROFILE.jumpVelocityMps * (onRamp ? 1.14 : 1.0);
    this.air = 0.001;
    this.buffered = '';
    this.tuckLeft = 0;
    this.railLeft = 0;
    this.activeTrickId = onRamp ? 'alpine_pop' : 'ollie';
    this.trickTimeRemainingSec = 0;
    this.airGrabDurationSec = 0;

    const name = onRamp ? 'Alpine Kicker' : 'Snow Ollie';
    this.combo.addTrick(name, onRamp ? 80 : 45, this.onBeat);
    this.lastMove = name;
    this.flow = this.combo.flowScore;

    this.evJump.isCoyote = isCoyote;
    this.evJump.isBuffered = isBuffered;
    this.eventBus.emit('player:jump', this.evJump);
    this.signal('jump');
  }

  private executeAirTrick(gesture: GestureType): boolean {
    let id = '';
    let name = '';
    let pts = 0;
    let duration = 0.34;

    switch (gesture) {
      case 'swipe_up':
        id = 'backflip';
        name = 'Backflip';
        pts = 95;
        duration = 0.38;
        break;
      case 'swipe_left':
        id = 'spin_360';
        name = '360° Spin';
        pts = 90;
        duration = 0.36;
        break;
      case 'swipe_right':
        id = 'cab_360';
        name = '360° Cab';
        pts = 90;
        duration = 0.36;
        break;
      case 'hold_start':
        id = 'indy_grab';
        name = 'Indy Grab';
        pts = 80;
        duration = 0.28;
        this.airGrabDurationSec = 0;
        break;
      case 'tap':
      case 'double_tap':
        id = 'method_grab';
        name = 'Method Grab';
        pts = 85;
        duration = 0.3;
        break;
      default:
        return false;
    }

    this.activeTrickId = id;
    this.trickTimeRemainingSec = duration;
    this.combo.addTrick(name, pts, this.onBeat);
    this.lastMove = name;
    this.flow = this.combo.flowScore;
    this.signal('trick');
    return true;
  }

  private enterTuck(): void {
    this.motion = 'tuck';
    this.tuckLeft = SNOWBOARD_PROFILE.slideDurationSec;
    this.tuckCount += 1;
    this.combo.addLink('Tuck Boost', 45, this.onBeat);
    this.lastMove = 'Tuck Boost';
    this.flow = this.combo.flowScore;
    this.applyBoost(2.4, SNOWBOARD_PROFILE.slideDurationSec, 'Tuck Boost');
    this.evSlide.isFastFall = false;
    this.eventBus.emit('player:slide', this.evSlide);
    this.signal('tuck');
  }

  private steer(course: SnowboardCourse, simDt: number): void {
    const input = this.controls;

    if (input.gesture) {
      const g = input.gesture;
      input.gesture = '';

      if (this.motion === 'jump') {
        if (g === 'hold_end' && (this.activeTrickId === 'indy_grab' || this.activeTrickId === 'method_grab')) {
          this.trickTimeRemainingSec = Math.min(this.trickTimeRemainingSec, 0.04);
        } else if (g === 'swipe_down') {
          this.vy = Math.min(this.vy, -14);
          this.trickTimeRemainingSec = 0;
          this.evSlide.isFastFall = true;
          this.eventBus.emit('player:slide', this.evSlide);
        } else {
          this.executeAirTrick(g);
        }
      } else if (this.grounded && g === 'swipe_down') {
        this.enterTuck();
      }
    }

    if (input.action) {
      this.buffered = input.action;
      this.ttl = SNOWBOARD_PROFILE.inputBufferSec;
      input.action = '';
    } else if ((this.ttl -= simDt) <= 0) {
      this.buffered = '';
    }

    // Carving contínuo (lateralResponseSec = 0.16 s, reduzido no gelo!)
    const limit = SNOWBOARD_EDGE - 0.35;
    if (input.axis !== 0) {
      input.target = clamp(this.x + input.axis * 2.1, -limit, limit);
    }

    if (this.motion === 'grind') {
      this.railLeft -= simDt;
      const steerOffset = input.target - this.railX;
      if (Math.abs(steerOffset) > this.railHalfW + 0.85) {
        this.x += clamp(steerOffset, -1.5, 1.5) * simDt * 8;
      } else {
        this.x += (this.railX - this.x) * 0.3;
      }
      this.y = this.railY;
      this.vy = 0;

      if (Math.abs(this.x - this.railX) > this.railHalfW + 0.62) {
        this.railLeft = 0;
        this.motion = 'jump';
        this.air = 0.05;
        this.vy = -2;
        this.bailCombo('stumble');
        this.triggerStumble('grind_rail', 0.15);
        return;
      }
      if (this.buffered === 'jump') {
        this.launchJump(course);
        return;
      }
      if (this.railLeft <= 0) {
        this.railLeft = 0;
        this.motion = 'jump';
        this.air = 0.05;
        this.vy = -1.5;
      }
      return;
    }

    const carveGain = 1 / SNOWBOARD_PROFILE.lateralResponseSec;
    const grip = this.grounded ? this.surfaceGripMultiplier : 0.66;
    const wantVx = clamp((input.target - this.x) * carveGain * 2.1, -13.5, 13.5) * grip;
    const maxAccel = 1.9 * grip;
    this.vx += clamp(wantVx - this.vx, -maxAccel, maxAccel);
    this.x = clamp(this.x + this.vx * simDt, -limit, limit);
    if (input.axis !== 0) input.target = this.x;

    this.dutchAngleDeg = this.reducedMotion
      ? 0
      : clamp(
          -this.vx * 0.5,
          -SNOWBOARD_PROFILE.dutchAngleMaxDeg,
          SNOWBOARD_PROFILE.dutchAngleMaxDeg,
        );

    // Elo contínuo Edge Carve
    if (this.motion === 'run' && Math.abs(this.vx) >= 3.6) {
      this.carveAccumSec += simDt;
      if (this.carveAccumSec >= 0.5) {
        this.carveAccumSec = 0;
        this.combo.addLink('Edge Carve', 50, this.onBeat);
        this.lastMove = 'Edge Carve';
        this.flow = this.combo.flowScore;
      }
    } else {
      this.carveAccumSec = 0;
    }

    if (
      this.buffered === 'jump' &&
      (this.grounded || this.air < SNOWBOARD_PROFILE.coyoteTimeSec)
    ) {
      this.launchJump(course);
      return;
    }

    if (this.buffered === 'slide') {
      if (this.grounded) {
        this.enterTuck();
      } else if (this.motion === 'jump') {
        this.vy = Math.min(this.vy, -14);
        this.trickTimeRemainingSec = 0;
        this.evSlide.isFastFall = true;
        this.eventBus.emit('player:slide', this.evSlide);
      }
      this.buffered = '';
    }
  }

  private vertical(course: SnowboardCourse, s: number, simDt: number): void {
    const rawFloor = course.floor(this.x, s, this.y + 0.35);
    this.floor = Number.isFinite(rawFloor) ? rawFloor : 0;

    if (this.motion === 'grind') {
      return;
    }

    if (this.grounded && this.floor >= this.y - 0.18) {
      this.y = this.floor;
      this.air = 0;
      if (this.motion === 'tuck') {
        this.tuckLeft = Math.max(0, this.tuckLeft - simDt);
        if (this.tuckLeft <= 0) {
          this.motion = 'run';
        }
      }
      return;
    }

    this.air += simDt;
    this.tuckLeft = 0;
    this.motion = 'jump';

    // Hold no ar sustenta Grab (promove Indy Grab para Method Grab após 0.22 s)
    if (this.controls.holding && (this.activeTrickId === 'indy_grab' || this.activeTrickId === 'method_grab')) {
      this.airGrabDurationSec += simDt;
      if (this.airGrabDurationSec >= 0.22 && this.activeTrickId !== 'method_grab') {
        this.activeTrickId = 'method_grab';
        this.combo.addTrick('Method Grab', 95, this.onBeat);
        this.lastMove = 'Method Grab';
        this.flow = this.combo.flowScore;
      }
      this.trickTimeRemainingSec = Math.max(this.trickTimeRemainingSec - simDt, 0.14);
    } else if (this.trickTimeRemainingSec > 0) {
      this.trickTimeRemainingSec = Math.max(0, this.trickTimeRemainingSec - simDt);
      if (this.trickTimeRemainingSec === 0) {
        this.activeTrickId = '';
      }
    }

    this.vy -= SNOWBOARD_PROFILE.gravityMps2 * simDt;
    this.y += this.vy * simDt;

    if (this.y <= this.floor && this.vy <= 0) {
      const impactSpeed = -this.vy;
      this.impact = Math.min(1, impactSpeed / 14);
      this.vy = 0;
      this.air = 0;
      this.y = this.floor;

      const crooked = this.trickTimeRemainingSec > SNOWBOARD_CROOKED_LANDING_THRESHOLD_SEC;
      this.evLand.impactSpeedMps = impactSpeed;
      this.evLand.perfect = !crooked && this.combo.isOpen;
      this.evLand.onBeat = this.onBeat;
      this.eventBus.emit('player:land', this.evLand);
      this.signal('land');

      if (crooked && this.invulnRemainingSec <= 0 && this.overdriveLeft <= 0) {
        this.motion = 'run';
        this.bailCombo('bad_landing');
        this.triggerStumble('ramp', 0.15);
        return;
      }

      this.trickTimeRemainingSec = 0;
      this.airGrabDurationSec = 0;
      this.activeTrickId = '';
      this.motion = 'run';
      this.cashInCombo();
    }
  }

  private checkHiddenShortcut(course: SnowboardCourse, s: number): void {
    const sc = course.hiddenShortcut;
    if (
      !this.shortcutEntered &&
      s >= sc.startS &&
      s <= sc.endS &&
      this.x >= sc.minX &&
      this.x <= sc.maxX
    ) {
      this.shortcutEntered = true;
      this.shortcutCompleted = true;
      this.combo.addTrick('Atalho dos Pinheiros', sc.bonusFlow, this.onBeat);
      this.lastMove = 'Atalho dos Pinheiros';
      this.flow = this.combo.flowScore;
      this.applyBoost(2.6, 1.8, 'Atalho dos Pinheiros');
      this.signal('shortcut');
    }
  }

  private checkCollectibles(course: SnowboardCourse, s: number): void {
    for (let i = 0; i < course.collectibles.length; i++) {
      if (getBit(this.collectedBits, i)) continue;
      const c = course.collectibles[i]!;
      if (Math.abs(s - c.s) > 1.25) continue;
      if (Math.abs(this.x - c.x) > 1.15) continue;
      if (Math.abs(this.y + 0.85 - c.y) > 1.55) continue;

      setBit(this.collectedBits, i);
      this.coins += c.value;

      if (c.kind === 'boost_pickup') {
        this.activateOverdrive(SNOWBOARD_OVERDRIVE_DURATION_SEC);
      } else {
        const flowGain = c.kind === 'flow_orb' ? 100 : 12;
        if (this.combo.isOpen) {
          this.combo.addLink(
            c.kind === 'flow_orb' ? 'Flow Orb' : 'Linha Alpina',
            flowGain,
            this.onBeat,
          );
        } else {
          this.combo.addDirectFlow(flowGain);
        }
        this.flow = this.combo.flowScore;
      }

      this.evPickup.kind = c.kind;
      this.evPickup.value = c.value;
      this.evPickup.totalCoins = this.coins;
      this.evPickup.laneIndex = this.x < -1.8 ? 0 : this.x > 1.8 ? 2 : 1;
      this.eventBus.emit('collectible:pickup', this.evPickup);
    }
  }

  private collisions(course: SnowboardCourse, s: number): void {
    for (let i = 0; i < course.hazards.length; i++) {
      if (getBit(this.crossedBits, i)) continue;
      const h = course.hazards[i]!;
      const dz = s - h.s;
      const halfD = h.depth * 0.5;
      const obsKind = hazardKindToObstacleKind(h.kind);

      // 1. Slalom Gate (não-letal: cruzar dentro premia Slalom Carve)
      if (h.kind === 'slalom_gate') {
        if (dz < -halfD || dz > halfD) continue;
        if (this.x >= h.left && this.x <= h.right) {
          setBit(this.crossedBits, i);
          this.slalomCount += 1;
          this.combo.addLink('Slalom Carve', 60, this.onBeat);
          this.lastMove = 'Slalom Carve';
          this.flow = this.combo.flowScore;
          this.applyBoost(1.5, 1.0, 'Slalom Carve');
          this.signal('slalom');
        }
        continue;
      }

      // 2. Grind Rail (snap magnético)
      if (h.kind === 'grind_rail') {
        if (dz < -halfD || dz > halfD) continue;
        const railCenter = (h.left + h.right) * 0.5;
        const railHalfW = (h.right - h.left) * 0.5;
        if (Math.abs(this.x - railCenter) > railHalfW + 0.58) continue;

        if (this.y >= h.y - 0.35 && this.y <= h.elevationTop + 0.85 && this.vy <= 5) {
          setBit(this.crossedBits, i);
          if (
            this.trickTimeRemainingSec > 0.14 &&
            this.invulnRemainingSec <= 0 &&
            this.overdriveLeft <= 0
          ) {
            this.bailCombo('stumble');
            this.triggerStumble('grind_rail', 0.14);
            return;
          }
          this.motion = 'grind';
          this.railX = railCenter;
          this.railY = h.elevationTop;
          this.railHalfW = railHalfW;
          this.railLeft = Math.max(0.22, (halfD - dz) / Math.max(12, this.speed));
          this.trickTimeRemainingSec = 0;
          this.activeTrickId = 'grind';
          this.vy = 0;
          this.y = h.elevationTop;
          this.combo.addLink('Rail Grind', 65, this.onBeat);
          this.lastMove = 'Rail Grind';
          this.flow = this.combo.flowScore;
          this.applyBoost(2.2, 1.5, 'Rail Grind');
          this.signal('grind');
        }
        continue;
      }

      if (h.kind === 'ramp') continue;

      // 3. Tree / Rock (hitboxes player-favorable: núcleo recuado -0.14 X / -0.12 Z)
      const outerHalfD = halfD + 0.04;
      if (dz < -outerHalfD || dz > outerHalfD) continue;
      const lateralDist = Math.min(this.x - (h.left - 0.04), h.right + 0.04 - this.x);
      if (lateralDist <= 0) continue;

      const clearance = this.y - h.y;
      const clearTop = h.elevationTop;
      if (clearance > clearTop) {
        if (clearance <= clearTop + 0.35 && !getBit(this.nearMissBits, i)) {
          setBit(this.nearMissBits, i);
          this.registerNearMiss(clearance - clearTop, obsKind);
        }
        continue;
      }

      const inCoreX = this.x >= h.left + 0.14 && this.x <= h.right - 0.14;
      const inCoreZ = dz >= -(halfD - 0.12) && dz <= halfD - 0.12;
      if (inCoreX && clearance <= clearTop - 0.12 && !inCoreZ) continue;

      setBit(this.crossedBits, i);
      if (this.invulnRemainingSec > 0 || this.overdriveLeft > 0) continue;
      this.bailCombo('stumble');
      if (inCoreX && inCoreZ && clearance <= clearTop - 0.12) {
        this.dieCause(h.kind === 'rock' ? 'low_obstacle_trip' : 'frontal_collision', obsKind);
        return;
      } else {
        if (this.triggerStumble(obsKind, Math.max(0.02, Math.min(0.18, lateralDist)))) return;
      }
    }
  }

  private registerNearMiss(clearanceMeters: number, obstacleKind: ObstacleKind): void {
    this.nearMissCount += 1;
    const pts = 50;
    if (this.combo.isOpen) {
      this.combo.addLink('Raspão', pts, this.onBeat);
    } else {
      this.combo.addDirectFlow(pts);
    }
    this.flow = this.combo.flowScore;
    this.evNearMiss.clearanceMeters = Math.max(0.01, clearanceMeters);
    this.evNearMiss.obstacleKind = obstacleKind;
    this.evNearMiss.bonusPoints = pts;
    this.eventBus.emit('player:near_miss', this.evNearMiss);
  }

  private syncSnapshot(): void {
    const s = this.snapshot;
    s.distanceMeters = this.distance;
    s.originOffsetMeters = this.originOffsetMeters;
    s.laneIndex = this.x < -1.8 ? 0 : this.x > 1.8 ? 2 : 1;
    s.lateralX = this.x;
    s.y = this.y;
    s.vy = this.vy;
    s.speedMps = this.speed;
    s.modality = 'snowboard';
    s.locomotion = this.cause
      ? 'dead'
      : this.motion === 'grind'
        ? 'special'
        : this.motion === 'tuck'
          ? 'slide'
          : this.motion === 'jump' || this.motion === 'fall'
            ? 'airborne'
            : this.stumble > 0
              ? 'stumble'
              : 'grounded';
    s.isStumbled = this.stumbleWindowLeft > 0;
    s.stumbleRemainingSec = this.stumbleWindowLeft;
    s.coins = this.coins;
    if (this.distance > s.bestDistanceMeters) {
      s.bestDistanceMeters = this.distance;
    }
    s.districtIndex = this.lap;
    s.isInBreather = this.distance < 108;
    s.deathCause = this.deathCause;
    s.steppedAnimEnabled = this.steppedAnimEnabled;
    s.beatPhase = this.beatPhase;
    s.styleRank = this.combo.styleRank;
    s.comboCount = this.combo.chainCount;
    s.comboMultiplier = STYLE_RANK_MULTIPLIERS[this.combo.styleRank];
    s.activeTransitionId = null;
    s.elapsedRunSec = this.time;
    s.flowScore = this.combo.flowScore;
    s.pendingFlow = this.combo.pendingFlow;
    s.lastCashInFlow = this.combo.lastCashInFlow;
    s.lastTrickName = this.combo.lastTrickName;
    s.qteActive = this.qte.active;
    s.qtePromptGesture = this.qte.promptGesture;
    s.qteTimeRemainingSec = this.qte.timeRemainingSec;
    s.overdriveRemainingSec = this.overdriveLeft;
    s.invulnRemainingSec = Math.max(this.invulnRemainingSec, this.overdriveLeft);
    s.wallRunSide = null;
  }

  step(course: SnowboardCourse, paceMps?: number): void {
    if (this.cause) return;

    if (this.hitStopLeft > 0) {
      this.hitStopLeft = Math.max(0, this.hitStopLeft - DT);
      this.syncSnapshot();
      return;
    }

    const qteScale = this.qte.active && !this.reducedMotion ? this.qte.timeScale : 1;
    const simDt = DT * qteScale;

    this.impact = Math.max(0, this.impact - simDt * 5);
    this.stumble = Math.max(0, this.stumble - simDt);
    this.stumbleWindowLeft = Math.max(0, this.stumbleWindowLeft - simDt);
    this.invulnRemainingSec = Math.max(0, this.invulnRemainingSec - simDt);
    if (this.secondsSinceTransition >= 0) {
      this.secondsSinceTransition += simDt;
    }
    if ((this.boostLeft -= simDt) <= 0) this.boost = 0;

    if (this.overdriveLeft > 0) {
      this.overdriveLeft = Math.max(0, this.overdriveLeft - simDt);
      this.overdriveExpiring =
        this.overdriveLeft > 0 && this.overdriveLeft <= SNOWBOARD_OVERDRIVE_EXPIRY_WARNING_SEC;
      if (this.overdriveLeft === 0) {
        this.overdriveExpiring = false;
        this.eventBus.emit('overdrive:end', this.evOverdriveEnd);
      }
    }

    if (this.qte.active) this.qte.update(DT);

    // Avalia propriedade física da superfície ativa (groomed / powder / ice_patch)
    const surf = course.surfaceAt(this.x, this.local);
    this.activeSurfaceKind = surf ? surf.kind : 'snow_groomed';
    this.surfaceSpeedMultiplier = surf && this.grounded ? surf.speedMultiplier : 1.0;
    this.surfaceGripMultiplier = surf ? surf.lateralGripMultiplier : 1.0;
    this.powderSprayActive = this.grounded && this.activeSurfaceKind === 'snow_powder';

    this.steer(course, simDt);

    const pace = this.curve.update(
      this.time,
      SNOWBOARD_PROFILE.baseSpeedMps,
      SNOWBOARD_PROFILE.maxSpeedMps,
      this.distance,
    );
    const overdriveBonus = this.overdriveLeft > 0 ? SNOWBOARD_OVERDRIVE_SPEED_BONUS_MPS : 0;
    const basePace = (paceMps ?? pace.targetSpeedMps) * this.surfaceSpeedMultiplier;
    this.speed = clamp(
      basePace + this.boost + overdriveBonus,
      SNOWBOARD_PROFILE.baseSpeedMps * SNOW_POWDER_SPEED_MULTIPLIER - 2,
      SNOWBOARD_PROFILE.maxSpeedMps * 1.18 + SNOWBOARD_OVERDRIVE_SPEED_BONUS_MPS + 1,
    );

    const ds = this.speed * simDt;
    this.distance += ds;
    this.localOriginZ += ds;

    const shift = this.floatingOrigin.checkAndRebase(this.localOriginZ, this.eventBus);
    if (shift > 0) {
      this.localOriginZ -= shift;
      this.originOffsetMeters = this.floatingOrigin.getTotalOriginOffsetMeters();
    }

    if (this.lap !== this.lastLap) {
      this.lastLap = this.lap;
      this.crossedBits.fill(0);
      this.collectedBits.fill(0);
      this.nearMissBits.fill(0);
      this.shortcutEntered = false;
    }

    this.time += DT;
    this.vertical(course, this.local, simDt);
    if (!this.cause) {
      this.checkHiddenShortcut(course, this.local);
      this.checkCollectibles(course, this.local);
      this.collisions(course, this.local);
    }
    this.syncSnapshot();
  }
}

export class SnowboardRace {
  readonly player: SnowboardAthlete;
  private _seed: number;

  constructor(
    seed = 42,
    readonly signal: SnowboardSignal = silentSignal,
    eventBus: IEventBus = new EventBus(),
  ) {
    this._seed = seed;
    this.player = new SnowboardAthlete(signal, new SnowboardControls(), eventBus);
  }

  get seed(): number {
    return this._seed;
  }

  reset(seed = this._seed): void {
    this._seed = seed;
    this.player.reset(0);
  }

  step(paceMps?: number): void {
    if (this.player.cause) return;
    const course = snowboardCourseAt(this._seed, this.player.lap);
    this.player.step(course, paceMps);
  }
}
