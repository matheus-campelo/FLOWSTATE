/**
 * Simulação determinística da modalidade Skate (M1) — Zero-GC, ADR 0001.
 *
 * Funcionalidades:
 * - Carving contínuo (`continuous_carve`, `lateralResponseSec = 0.14 s`, dutch angle `±2.5°`).
 * - Carga de `Ollie` / `Big Air` por `hold` no solo ou em rampas.
 * - Manobras aéreas por flick em retrato (`Kickflip`, `Heelflip`, `Pop Shuvit`,
 *   `Melon Grab`, `Indy Grab`, `360 Spin`) empilhadas em `ComboChain`.
 * - Elos de continuidade: `Grind` magnético em corrimão, `Manual` / `Nose-Manual`
 *   (`swipe_down` no pouso), `Revert` (`tap` no pouso) e `Halfpipe Carve`.
 * - `Cash-In` no pouso limpo vs `Bail` em pouso torto (`trickTimeRemainingSec > 0.08 s`)
 *   ou perda de corrimão (zera apenas `pendingFlow`, preservando `flowScore`).
 * - Entrada por transição (`enterFromTransition`) preservando velocidade e `ComboChain`
 *   aberta, com invulnerabilidade pós-transição de `1.2 s`.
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
  SKATE_BITSET_CAPACITY,
  SKATE_EDGE,
  SKATE_LENGTH,
  skateCourseAt,
  type SkateCourse,
  type SkateHazardKind,
} from './skate-course';
import { SKATE_PROFILE } from './skate-profile';
import {
  CROOKED_LANDING_THRESHOLD_SEC,
  MANUAL_DURATION_SEC,
  OLLIE_MAX_CHARGE_SEC,
  REVERT_LINK_WINDOW_SEC,
  SKATE_TRICKS,
  computeOllieLaunch,
  resolveAirTrickFromGesture,
  type OllieLaunchResult,
  type SkateTrickId,
} from './skate-tricks';

export type SkateMotion =
  | 'run'
  | 'jump'
  | 'crouch'
  | 'manual'
  | 'revert'
  | 'grind'
  | 'halfpipe'
  | 'fall';

export type SkateAction = 'jump' | 'slide' | '';

export type SkateSignalEvent =
  | 'jump'
  | 'land'
  | 'trick'
  | 'grind'
  | 'manual'
  | 'revert'
  | 'cash_in'
  | 'bail'
  | 'boost'
  | 'stumble'
  | 'death';

export type SkateSignal = (e: SkateSignalEvent) => void;

export class SkateControls {
  target = 0;
  axis = 0;
  action: SkateAction = '';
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

export interface SkateTransitionEntry {
  readonly speedMps?: number;
  readonly launchOntoHighRail?: boolean;
  readonly invulnSec?: number;
  readonly secondsSinceTransition?: number;
  readonly preserveCombo?: ComboChain;
}

type MutablePayload<K extends keyof GameEventMap> = {
  -readonly [P in keyof GameEventMap[K]]: GameEventMap[K][P];
};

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

function hazardKindToObstacleKind(kind: SkateHazardKind): ObstacleKind {
  switch (kind) {
    case 'grind_rail':
      return 'grind_rail';
    case 'halfpipe_wall':
      return 'halfpipe_wall';
    case 'ramp':
      return 'ramp';
    case 'hurdle':
      return 'low_barrier';
    case 'pipe':
      return 'high_beam';
  }
}

const silentSignal: SkateSignal = () => {};

export class SkateAthlete {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  floor = 0;
  distance = 0;
  speed = SKATE_PROFILE.baseSpeedMps;
  motion: SkateMotion = 'run';
  time = 0;
  air = 0;
  crouchLeft = 0;
  impact = 0;
  boost = 0;
  boostLeft = 0;
  stumble = 0;
  stumbleWindowLeft = 0;
  invulnRemainingSec = 0;
  hitStopLeft = 0;
  originOffsetMeters = 0;

  // Estado específico de manobras de Skate (consumível por skate-rig.ts)
  ollieCharging = false;
  ollieChargeSec = 0;
  activeTrickId: SkateTrickId | '' = '';
  trickTimeRemainingSec = 0;
  trickDurationSec = 0;
  manualTimeLeft = 0;
  manualKind: 'manual' | 'nose_manual' = 'manual';
  revertTimeLeft = 0;
  dutchAngleDeg = 0;
  railLean = 0;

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

  private buffered: SkateAction = '';
  private ttl = 0;
  private pendingLandingLink: 'none' | 'manual' | 'revert' = 'none';
  private nextManualIsNose = false;
  private railLeft = 0;
  private railY = 0;
  private railX = 0;
  private railHalfW = 0.45;
  private lastLap = 0;
  private localOriginZ = 0;
  private secondsSinceTransition = -1;
  private readonly curve = new DifficultyCurve();

  private readonly crossedBits = new Uint32Array(4);
  private readonly collectedBits = new Uint32Array(4);
  private readonly nearMissBits = new Uint32Array(4);

  private readonly ollieOut: OllieLaunchResult = {
    velocityMps: SKATE_PROFILE.jumpVelocityMps,
    isBigAir: false,
    spec: SKATE_TRICKS.ollie,
  };

  // Payloads pré-alocados para EventBus zero-GC
  private readonly evJump: MutablePayload<'player:jump'> = {
    modality: 'skate',
    isCoyote: false,
    isBuffered: false,
  };
  private readonly evSlide: MutablePayload<'player:slide'> = {
    modality: 'skate',
    isFastFall: false,
  };
  private readonly evLand: MutablePayload<'player:land'> = {
    impactSpeedMps: 0,
    perfect: false,
    onBeat: false,
  };
  private readonly evNearMiss: MutablePayload<'player:near_miss'> = {
    clearanceMeters: 0,
    obstacleKind: 'low_barrier',
    bonusPoints: 50,
  };
  private readonly evStumble: MutablePayload<'player:stumble'> = {
    grazeMeters: 0,
    remainingWindowSec: SKATE_PROFILE.softStumbleWindowSec,
    obstacleKind: 'low_barrier',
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
  private readonly evDeath: MutablePayload<'player:death'> = {
    cause: {
      code: 'frontal_collision',
      reasonPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.reasonPtBr,
      tipPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.tipPtBr,
      obstacleKind: null,
      chunkId: 'skate_lap_0',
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
    chunkId: 'skate_lap_0',
    distanceMeters: 0,
    secondsSinceTransition: -1,
  };

  constructor(
    readonly signal: SkateSignal = silentSignal,
    readonly controls: SkateControls = new SkateControls(),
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
    return this.distance % SKATE_LENGTH;
  }

  get lap(): number {
    return Math.floor(this.distance / SKATE_LENGTH);
  }

  get grounded(): boolean {
    return (
      this.motion === 'run' ||
      this.motion === 'crouch' ||
      this.motion === 'manual' ||
      this.motion === 'revert'
    );
  }

  get ollieChargeRatio(): number {
    return clamp(this.ollieChargeSec / OLLIE_MAX_CHARGE_SEC, 0, 1);
  }

  isHazardCrossed(index: number): boolean {
    return index >= 0 && index < SKATE_BITSET_CAPACITY && getBit(this.crossedBits, index);
  }

  isCollectibleCollected(index: number): boolean {
    return index >= 0 && index < SKATE_BITSET_CAPACITY && getBit(this.collectedBits, index);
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
    this.speed = SKATE_PROFILE.baseSpeedMps;
    this.motion = 'run';
    this.time = 0;
    this.air = 0;
    this.crouchLeft = 0;
    this.impact = 0;
    this.boost = 0;
    this.boostLeft = 0;
    this.stumble = 0;
    this.stumbleWindowLeft = 0;
    this.invulnRemainingSec = 0;
    this.hitStopLeft = 0;
    this.originOffsetMeters = 0;

    this.ollieCharging = false;
    this.ollieChargeSec = 0;
    this.activeTrickId = '';
    this.trickTimeRemainingSec = 0;
    this.trickDurationSec = 0;
    this.manualTimeLeft = 0;
    this.manualKind = 'manual';
    this.revertTimeLeft = 0;
    this.dutchAngleDeg = 0;
    this.railLean = 0;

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
    this.pendingLandingLink = 'none';
    this.nextManualIsNose = false;
    this.railLeft = 0;
    this.railY = 0;
    this.railX = 0;
    this.railHalfW = 0.45;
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
    this.snapshot.bestDistanceMeters = Math.max(bestDistanceMeters, this.snapshot.bestDistanceMeters);
    this.syncSnapshot();
  }

  /**
   * Inicializa a entrada no Skate vinda da transição `Parkour -> Skate` ("CRASH!").
   * Preserva velocidade e `ComboChain` aberta, aplica 1.2 s de invulnerabilidade e
   * escolhe entre o corrimão elevado (QTE hit) ou a rampa segura (QTE miss/timeout).
   */
  enterFromTransition(entry: SkateTransitionEntry = {}): void {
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
    this.trickDurationSec = 0;
    this.activeTrickId = '';
    this.pendingLandingLink = 'none';
    this.ollieCharging = false;
    this.ollieChargeSec = 0;

    this.invulnRemainingSec =
      entry.invulnSec !== undefined && entry.invulnSec > 0
        ? entry.invulnSec
        : SKATE_PROFILE.postTransitionInvulnSec;
    this.secondsSinceTransition = entry.secondsSinceTransition ?? 0;

    const incomingSpeed = entry.speedMps ?? SKATE_PROFILE.baseSpeedMps;
    this.speed = clamp(
      incomingSpeed,
      SKATE_PROFILE.baseSpeedMps,
      SKATE_PROFILE.maxSpeedMps,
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

    if (entry.launchOntoHighRail === true) {
      // Lançamento direto em direção ao corrimão elevado de entrada (x = 2.7, s = 4..26)
      this.x = 2.7;
      this.controls.target = 2.7;
      this.y = 2.75;
      this.vy = 4.2;
      this.motion = 'jump';
      this.air = 0.05;
      this.applyBoost(2.6, 1.8, 'CRASH! High Rail');
    } else {
      // Rota segura padrão: rampa descendente da ladeira (x = 0, y = 1.8, bonus = 0)
      this.x = 0;
      this.controls.target = 0;
      this.y = 1.8;
      this.vy = 0;
      this.motion = 'run';
      this.air = 0;
      this.boost = 0;
      this.boostLeft = 0;
    }

    this.flow = this.combo.flowScore;
    this.syncSnapshot();
  }

  private triggerHitStop(
    durationSec: number,
    reason: 'perfect_landing' | 'perfect_transition',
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
      this.applyBoost(Math.min(2.8, 1.2 + res.multiplier * 0.2), 1.4, this.lastMove);
      if (res.hitStopEligible) {
        this.triggerHitStop(SKATE_PROFILE.hitStopPerfectSec, 'perfect_landing');
      }
      this.signal('cash_in');
    }
  }

  private bailCombo(reason: 'stumble' | 'bad_landing'): void {
    this.bailCount += 1;
    this.combo.bail(reason);
    this.flow = this.combo.flowScore;
    this.trickTimeRemainingSec = 0;
    this.trickDurationSec = 0;
    this.activeTrickId = '';
    this.pendingLandingLink = 'none';
    this.manualTimeLeft = 0;
    this.revertTimeLeft = 0;
    this.signal('bail');
  }

  private triggerStumble(obstacleKind: ObstacleKind, grazeMeters: number): boolean {
    if (this.invulnRemainingSec > 0) {
      return false;
    }
    this.grazeCount += 1;
    const doubleStumble = this.stumbleWindowLeft > 0;
    this.stumble = 0.5;
    this.stumbleWindowLeft = SKATE_PROFILE.softStumbleWindowSec;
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
    this.deathCauseScratch.chunkId = `skate_lap_${this.lap}`;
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

  private launchOllie(course: SkateCourse, forceBigAir = false): void {
    const isCoyote = !this.grounded && this.air > 0 && this.air < SKATE_PROFILE.coyoteTimeSec;
    const isBuffered = this.buffered === 'jump' && this.ttl < SKATE_PROFILE.inputBufferSec - DT;
    const onRamp = course.isOnRamp(this.x, this.local, this.y);
    const charge = forceBigAir ? 1 : this.ollieChargeRatio;
    computeOllieLaunch(SKATE_PROFILE.jumpVelocityMps, charge, onRamp, this.ollieOut);

    this.motion = 'jump';
    this.vy = this.ollieOut.velocityMps;
    this.air = 0.001;
    this.buffered = '';
    this.crouchLeft = 0;
    this.manualTimeLeft = 0;
    this.revertTimeLeft = 0;
    this.railLeft = 0;
    this.ollieCharging = false;
    this.ollieChargeSec = 0;
    this.activeTrickId = this.ollieOut.spec.id;
    this.trickTimeRemainingSec = 0;
    this.trickDurationSec = 0;

    this.combo.addTrick(
      this.ollieOut.spec.name,
      this.ollieOut.spec.basePoints,
      this.onBeat,
    );
    this.lastMove = this.ollieOut.spec.name;
    this.flow = this.combo.flowScore;

    this.evJump.isCoyote = isCoyote;
    this.evJump.isBuffered = isBuffered;
    this.eventBus.emit('player:jump', this.evJump);
    this.signal('jump');
  }

  private executeAirTrick(gesture: GestureType): boolean {
    const spec = resolveAirTrickFromGesture(gesture);
    if (spec === null) return false;

    this.activeTrickId = spec.id;
    this.trickDurationSec = spec.durationSec;
    this.trickTimeRemainingSec = spec.durationSec;
    this.combo.addTrick(spec.name, spec.basePoints, this.onBeat);
    this.lastMove = spec.name;
    this.flow = this.combo.flowScore;
    this.signal('trick');
    return true;
  }

  private enterManual(): void {
    const spec = this.nextManualIsNose ? SKATE_TRICKS.nose_manual : SKATE_TRICKS.manual;
    this.manualKind = this.nextManualIsNose ? 'nose_manual' : 'manual';
    this.nextManualIsNose = !this.nextManualIsNose;
    this.motion = 'manual';
    this.manualTimeLeft = MANUAL_DURATION_SEC;
    this.revertTimeLeft = 0;
    this.activeTrickId = spec.id;
    this.combo.addLink(spec.name, spec.basePoints, this.onBeat);
    this.lastMove = spec.name;
    this.flow = this.combo.flowScore;
    this.signal('manual');
  }

  private enterRevert(): void {
    const spec = SKATE_TRICKS.revert;
    this.motion = 'revert';
    this.revertTimeLeft = REVERT_LINK_WINDOW_SEC;
    this.manualTimeLeft = 0;
    this.activeTrickId = spec.id;
    this.combo.addLink(spec.name, spec.basePoints, this.onBeat);
    this.lastMove = spec.name;
    this.flow = this.combo.flowScore;
    this.signal('revert');
  }

  private steer(course: SkateCourse, simDt: number): void {
    const input = this.controls;
    const nearTouchdown =
      !this.grounded &&
      this.motion === 'jump' &&
      this.vy < 0 &&
      Number.isFinite(this.floor) &&
      this.y - this.floor <= 0.55;

    // 1. Processamento do gesto discreto
    if (input.gesture) {
      const g = input.gesture;
      input.gesture = '';

      if (g === 'hold_start') {
        if (this.grounded || this.motion === 'halfpipe') {
          this.ollieCharging = true;
        } else if (this.motion === 'jump') {
          this.executeAirTrick('hold_start');
        }
      } else if (g === 'hold_end') {
        if (this.ollieCharging && (this.grounded || this.motion === 'halfpipe')) {
          this.launchOllie(course);
          return;
        }
        this.ollieCharging = false;
      } else if (this.motion === 'jump') {
        if (nearTouchdown && g === 'swipe_down') {
          this.pendingLandingLink = 'manual';
        } else if (nearTouchdown && (g === 'tap' || g === 'double_tap')) {
          this.pendingLandingLink = 'revert';
        } else {
          this.executeAirTrick(g);
        }
      } else if (this.motion === 'manual' && (g === 'tap' || g === 'double_tap')) {
        this.enterRevert();
      } else if (this.grounded && (g === 'tap' || g === 'double_tap')) {
        this.enterRevert();
      } else if (this.motion === 'revert' && g === 'swipe_down') {
        this.enterManual();
      }
    }

    // 2. Carga contínua de Ollie/Big Air enquanto segura no solo ou rampa
    if (input.holding && (this.grounded || this.motion === 'halfpipe')) {
      this.ollieCharging = true;
      this.ollieChargeSec = Math.min(OLLIE_MAX_CHARGE_SEC, this.ollieChargeSec + simDt);
    }

    // 3. Buffer de ação vertical (jump / slide)
    if (input.action) {
      this.buffered = input.action;
      this.ttl = SKATE_PROFILE.inputBufferSec;
      input.action = '';
    } else if ((this.ttl -= simDt) <= 0) {
      this.buffered = '';
    }

    // 4. Física lateral de carving contínuo (lateralResponseSec = 0.14 s)
    const limit = SKATE_EDGE - 0.35;
    if (input.axis !== 0) {
      input.target = clamp(this.x + input.axis * 2.1, -limit, limit);
    }

    if (this.motion === 'grind') {
      this.railLeft -= simDt;
      const steerOffset = input.target - this.railX;
      if (Math.abs(steerOffset) > this.railHalfW + 0.85 || Math.abs(input.axis) > 0 && Math.abs(this.x - this.railX) > this.railHalfW + 0.55) {
        // Jogador puxou para fora do corrimão: derrapagem / rail miss
        this.x += clamp(steerOffset, -1.5, 1.5) * simDt * 8;
      } else {
        this.x += (this.railX - this.x) * 0.3;
      }
      this.railLean = clamp((this.railX - this.x) * 1.4, -1, 1);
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
        this.launchOllie(course);
        return;
      }
      if (this.buffered === 'slide') {
        this.railLeft = 0;
        this.motion = 'jump';
        this.air = 0.05;
        this.vy = -4;
        this.pendingLandingLink = 'manual';
        this.buffered = '';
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

    const carveGain = 1 / SKATE_PROFILE.lateralResponseSec;
    const airFactor = this.grounded || this.motion === 'halfpipe' ? 1 : 0.68;
    const wantVx = clamp((input.target - this.x) * carveGain * 2.1, -13, 13) * airFactor;
    const maxAccel = 1.9 * airFactor;
    this.vx += clamp(wantVx - this.vx, -maxAccel, maxAccel);
    this.x = clamp(this.x + this.vx * simDt, -limit, limit);
    if (input.axis !== 0) input.target = this.x;

    this.dutchAngleDeg = this.reducedMotion
      ? 0
      : clamp(
          -this.vx * 0.22,
          -SKATE_PROFILE.dutchAngleMaxDeg,
          SKATE_PROFILE.dutchAngleMaxDeg,
        );

    // 5. Saída / ação no Halfpipe Wall
    if (this.motion === 'halfpipe') {
      if (this.buffered === 'jump') {
        this.launchOllie(course, true);
        return;
      }
      if (Math.abs(this.x) < 4.0) {
        this.motion = 'jump';
        this.air = 0.02;
      }
      return;
    }

    // 6. Consumo de jump (Ollie / Coyote / Rampa)
    if (
      this.buffered === 'jump' &&
      (this.grounded || this.air < SKATE_PROFILE.coyoteTimeSec)
    ) {
      this.launchOllie(course);
      return;
    }

    // 7. Consumo de slide (Crouch sob pórtico ou Manual no pouso)
    if (this.buffered === 'slide') {
      if (this.grounded) {
        this.crouchLeft = SKATE_PROFILE.slideDurationSec;
        this.motion = 'crouch';
        this.evSlide.isFastFall = false;
        this.eventBus.emit('player:slide', this.evSlide);
      } else if (this.motion === 'jump') {
        if (nearTouchdown) {
          this.pendingLandingLink = 'manual';
        } else {
          this.vy = Math.min(this.vy, -13);
          this.evSlide.isFastFall = true;
          this.eventBus.emit('player:slide', this.evSlide);
        }
      }
      this.buffered = '';
    }
  }

  private vertical(course: SkateCourse, before: number, s: number, simDt: number): void {
    this.floor = course.floor(this.x, s, this.y + 0.25);

    if (this.motion === 'grind' || this.motion === 'halfpipe') {
      return;
    }

    if (this.grounded && this.floor >= this.y - 0.18) {
      this.y = this.floor;
      this.air = 0;

      if (this.motion === 'manual') {
        this.manualTimeLeft -= simDt;
        if (this.manualTimeLeft <= 0) {
          this.manualTimeLeft = 0;
          this.motion = 'run';
          this.activeTrickId = '';
          this.cashInCombo();
        }
      } else if (this.motion === 'revert') {
        this.revertTimeLeft -= simDt;
        if (this.revertTimeLeft <= 0) {
          this.revertTimeLeft = 0;
          this.motion = 'run';
          this.activeTrickId = '';
          this.cashInCombo();
        }
      } else if (this.motion === 'crouch') {
        this.crouchLeft = Math.max(0, this.crouchLeft - simDt);
        if (this.crouchLeft <= 0) {
          this.motion = 'run';
        }
      }
      return;
    }

    // No ar
    this.air += simDt;
    this.crouchLeft = 0;
    this.manualTimeLeft = 0;
    this.revertTimeLeft = 0;
    this.motion = 'jump';

    // Atualiza temporizador da manobra aérea
    if (this.trickTimeRemainingSec > 0) {
      if (this.activeTrickId === 'indy_grab' && this.controls.holding) {
        // Segurar Indy Grab mantém pose até soltar (`hold_end`)
        this.trickTimeRemainingSec = Math.max(this.trickTimeRemainingSec - simDt, 0.16);
      } else {
        this.trickTimeRemainingSec = Math.max(0, this.trickTimeRemainingSec - simDt);
      }
      if (this.trickTimeRemainingSec === 0) {
        this.activeTrickId = '';
      }
    }

    this.vy -= SKATE_PROFILE.gravityMps2 * simDt;
    this.y += this.vy * simDt;

    // Verificação de pouso
    if (this.y <= this.floor && this.vy <= 0) {
      const impactSpeed = -this.vy;
      this.impact = Math.min(1, impactSpeed / 14);
      this.vy = 0;
      this.air = 0;
      this.y = this.floor;

      const crooked = this.trickTimeRemainingSec > CROOKED_LANDING_THRESHOLD_SEC;
      this.evLand.impactSpeedMps = impactSpeed;
      this.evLand.perfect = !crooked && this.combo.isOpen;
      this.evLand.onBeat = this.onBeat;
      this.eventBus.emit('player:land', this.evLand);
      this.signal('land');

      if (crooked && this.invulnRemainingSec <= 0) {
        this.motion = 'run';
        this.bailCombo('bad_landing');
        this.triggerStumble('ramp', 0.15);
        return;
      }

      this.trickTimeRemainingSec = 0;
      this.trickDurationSec = 0;
      this.activeTrickId = '';

      if (this.pendingLandingLink === 'manual') {
        this.enterManual();
        this.pendingLandingLink = 'none';
      } else if (this.pendingLandingLink === 'revert') {
        this.enterRevert();
        this.pendingLandingLink = 'none';
      } else {
        this.motion = 'run';
        this.cashInCombo();
      }
      return;
    }

    // Queda em abismo costeiro
    if (this.y < -5 && before >= 0) {
      this.dieCause('gap_fall', 'gap');
    } else if (this.y < -5) {
      this.dieCause('gap_fall', 'gap');
    }
  }

  private checkCollectibles(course: SkateCourse, s: number): void {
    for (let i = 0; i < course.collectibles.length; i++) {
      if (getBit(this.collectedBits, i)) continue;
      const c = course.collectibles[i]!;
      if (Math.abs(s - c.s) > 1.15) continue;
      if (Math.abs(this.x - c.x) > 1.05) continue;
      if (Math.abs(this.y + 0.85 - c.y) > 1.45) continue;

      setBit(this.collectedBits, i);
      this.coins += c.value;
      const flowGain = c.kind === 'flow_orb' ? 100 : 12;
      if (this.combo.isOpen) {
        this.combo.addLink(c.kind === 'flow_orb' ? 'Flow Orb' : 'Linha Moeda', flowGain, this.onBeat);
      } else {
        this.combo.addDirectFlow(flowGain);
      }
      this.flow = this.combo.flowScore;

      this.evPickup.kind = c.kind;
      this.evPickup.value = c.value;
      this.evPickup.totalCoins = this.coins;
      this.evPickup.laneIndex = this.x < -1.8 ? 0 : this.x > 1.8 ? 2 : 1;
      this.eventBus.emit('collectible:pickup', this.evPickup);
    }
  }

  private collisions(course: SkateCourse, s: number): void {
    for (let i = 0; i < course.hazards.length; i++) {
      if (getBit(this.crossedBits, i)) continue;
      const h = course.hazards[i]!;
      const dz = s - h.s;
      const halfD = h.depth * 0.5;
      const obsKind = hazardKindToObstacleKind(h.kind);

      // 1. Grind Rail (snap magnético ou rail miss se manobra inacabada)
      if (h.kind === 'grind_rail') {
        if (dz < -halfD || dz > halfD) continue;
        const railCenter = (h.left + h.right) * 0.5;
        const railHalfW = (h.right - h.left) * 0.5;
        const dx = Math.abs(this.x - railCenter);
        if (dx > railHalfW + 0.58) continue;

        if (this.y >= h.y - 0.35 && this.y <= h.elevationTop + 0.85 && this.vy <= 5) {
          setBit(this.crossedBits, i);
          if (this.trickTimeRemainingSec > 0.14 && this.invulnRemainingSec <= 0) {
            this.bailCombo('stumble');
            this.triggerStumble('grind_rail', 0.14);
            return;
          }
          this.motion = 'grind';
          this.railX = railCenter;
          this.railY = h.elevationTop;
          this.railHalfW = railHalfW;
          this.railLeft = Math.max(0.22, (halfD - dz) / Math.max(10, this.speed));
          this.trickTimeRemainingSec = 0;
          this.trickDurationSec = 0;
          this.activeTrickId = 'grind';
          this.vy = 0;
          this.y = h.elevationTop;
          this.combo.addLink(SKATE_TRICKS.grind.name, SKATE_TRICKS.grind.basePoints, this.onBeat);
          this.flow = this.combo.flowScore;
          this.applyBoost(2.2, 1.5, SKATE_TRICKS.grind.name);
          this.signal('grind');
        }
        continue;
      }

      // 2. Halfpipe Wall (carve lateral elevado)
      if (h.kind === 'halfpipe_wall') {
        if (dz < -halfD || dz > halfD) continue;
        if (this.x < h.left || this.x > h.right) continue;
        setBit(this.crossedBits, i);
        this.motion = 'halfpipe';
        const depthRatio =
          h.side === 'left'
            ? clamp((h.right - this.x) / Math.max(0.1, h.right - h.left), 0, 1)
            : clamp((this.x - h.left) / Math.max(0.1, h.right - h.left), 0, 1);
        this.y = Math.max(this.y, h.y + 0.3 + depthRatio * (h.elevationTop - 0.5));
        this.vy = 0;
        this.activeTrickId = 'halfpipe_carve';
        this.combo.addLink(
          SKATE_TRICKS.halfpipe_carve.name,
          SKATE_TRICKS.halfpipe_carve.basePoints,
          this.onBeat,
        );
        this.flow = this.combo.flowScore;
        this.applyBoost(1.8, 1.3, SKATE_TRICKS.halfpipe_carve.name);
        continue;
      }

      // 3. Rampa kicker (sem auto-jump; eleva piso e bonifica ollie manual)
      if (h.kind === 'ramp') {
        continue;
      }

      // 4. Hurdle (hitbox player-favorable: núcleo recuado -0.14 X / -0.12 Z, topo 0.90 m)
      if (h.kind === 'hurdle') {
        const outerHalfD = halfD + 0.04;
        if (dz < -outerHalfD || dz > outerHalfD) continue;
        const lateralDist = Math.min(this.x - (h.left - 0.04), h.right + 0.04 - this.x);
        if (lateralDist <= 0) continue;
        const clearance = this.y - h.y;
        if (clearance > 1.04) {
          if (clearance <= 1.34 && !getBit(this.nearMissBits, i)) {
            setBit(this.nearMissBits, i);
            this.registerNearMiss(clearance - 1.04, obsKind);
          }
          continue;
        }
        const inCoreX = this.x >= h.left + 0.14 && this.x <= h.right - 0.14;
        const inCoreZ = dz >= -(halfD - 0.12) && dz <= halfD - 0.12;
        if (inCoreX && clearance <= 0.9 && !inCoreZ) continue;
        setBit(this.crossedBits, i);
        if (this.invulnRemainingSec > 0) continue;
        this.bailCombo('stumble');
        if (inCoreX && inCoreZ && clearance <= 0.9) {
          this.dieCause('low_obstacle_trip', obsKind);
          return;
        } else {
          if (this.triggerStumble(obsKind, Math.max(0.02, Math.min(0.18, lateralDist)))) return;
        }
        continue;
      }

      // 5. Pipe (pórtico aéreo: agachado/manual < 1.25 m ou salto >= 2.24 m)
      const beamHalfD = halfD - 0.08;
      if (dz < -beamHalfD || dz > beamHalfD) continue;
      if (this.x < h.left - 0.07 || this.x > h.right + 0.07) continue;
      const clearance = this.y - h.y;
      if (clearance >= 2.24) continue;

      setBit(this.crossedBits, i);

      const hitPost = Math.abs(this.x - h.left) <= 0.14 || Math.abs(this.x - h.right) <= 0.14;
      if (hitPost) {
        if (this.invulnRemainingSec <= 0) {
          this.bailCombo('stumble');
          if (this.triggerStumble(obsKind, 0.12)) return;
        }
        continue;
      }

      const lowPose =
        this.motion === 'crouch' || this.motion === 'manual' || this.motion === 'revert';
      if (lowPose && clearance < 1.25) {
        this.combo.addLink('Low Carve', 50, this.onBeat);
        this.flow = this.combo.flowScore;
        this.applyBoost(1.5, 1.3, 'Low Carve');
      } else if (this.invulnRemainingSec <= 0) {
        this.bailCombo('stumble');
        this.dieCause('overhead_collision', obsKind);
        return;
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
    s.modality = 'skate';
    s.locomotion = this.cause
      ? 'dead'
      : this.motion === 'grind' || this.motion === 'halfpipe' || this.motion === 'manual' || this.motion === 'revert'
        ? 'special'
        : this.motion === 'crouch'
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
    s.isInBreather = this.distance < 95;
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
    s.overdriveRemainingSec = 0;
    s.invulnRemainingSec = this.invulnRemainingSec;
    s.wallRunSide = null;
  }

  step(course: SkateCourse, paceMps?: number): void {
    if (this.cause) return;

    if (this.hitStopLeft > 0) {
      this.hitStopLeft = Math.max(0, this.hitStopLeft - DT);
      this.syncSnapshot();
      return;
    }

    const qteScale = this.qte.active && !this.reducedMotion ? this.qte.timeScale : 1;
    const simDt = DT * qteScale;

    const before = this.local;
    this.impact = Math.max(0, this.impact - simDt * 5);
    this.stumble = Math.max(0, this.stumble - simDt);
    this.stumbleWindowLeft = Math.max(0, this.stumbleWindowLeft - simDt);
    this.invulnRemainingSec = Math.max(0, this.invulnRemainingSec - simDt);
    if (this.secondsSinceTransition >= 0) {
      this.secondsSinceTransition += simDt;
    }

    if ((this.boostLeft -= simDt) <= 0) this.boost = 0;
    if (this.qte.active) this.qte.update(DT);

    const previousX = this.x;
    this.steer(course, simDt);

    if (
      this.x !== previousX &&
      this.motion !== 'grind' &&
      this.motion !== 'halfpipe' &&
      course.floor(this.x, before, this.y + 0.25) === -Infinity &&
      course.floor(this.x, before, Infinity) > this.y + 0.25
    ) {
      this.x = previousX;
      this.vx *= 0.25;
    }

    const pace = this.curve.update(
      this.time,
      SKATE_PROFILE.baseSpeedMps,
      SKATE_PROFILE.maxSpeedMps,
      this.distance,
    );
    this.speed = clamp(
      (paceMps ?? pace.targetSpeedMps) + this.boost,
      SKATE_PROFILE.baseSpeedMps - 2,
      SKATE_PROFILE.maxSpeedMps + 3,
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
    }

    this.time += DT;
    this.vertical(course, before, this.local, simDt);
    if (!this.cause) {
      this.checkCollectibles(course, this.local);
      this.collisions(course, this.local);
    }
    this.syncSnapshot();
  }
}

export class SkateRace {
  readonly player: SkateAthlete;
  private _seed: number;

  constructor(
    seed = 42,
    readonly signal: SkateSignal = silentSignal,
    eventBus: IEventBus = new EventBus(),
  ) {
    this._seed = seed;
    this.player = new SkateAthlete(signal, new SkateControls(), eventBus);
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
    const course = skateCourseAt(this._seed, this.player.lap);
    this.player.step(course, paceMps);
  }
}
