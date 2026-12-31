/**
 * Simulação determinística da modalidade Surf (M2) — Zero-GC, ADR 0001.
 *
 * Funcionalidades:
 * - Carving hidrodinâmico (`continuous_carve`, `lateralResponseSec = 0.18 s`, dutch angle `±7.0°`).
 * - `Cutback` (`tap`): rajada lateral de spray + Flow + impulso.
 * - `Wave Aerial` (`swipe_up` perto da crista/rampa) + flicks aéreos (`Alley-Oop`, `Air Reverse`,
 *   `Shuvit`, `Tail Grab`, `360° Aerial`).
 * - `Tube Ride / Pump` (`hold` dentro de `wave_tube`): acúmulo contínuo de Flow com fechamento
 *   do tubo telegrafado antes do fim; saída limpa banca `Cash-In`, clip no fechamento = stumble/bail.
 * - Atalho escondido por zona (`surf_reef_lip_shortcut`), Overdrive raro (invulnerabilidade +
 *   pulso de velocidade/FOV + aviso antes de expirar) e entrada por transição ("SPLASH!").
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
  SURF_BITSET_CAPACITY,
  SURF_EDGE,
  SURF_LENGTH,
  surfCourseAt,
  type SurfCourse,
  type SurfHazardKind,
} from './surf-course';
import { SURF_PROFILE } from './surf-profile';

export type SurfMotion =
  | 'carve'
  | 'jump'
  | 'duck_dive'
  | 'tube'
  | 'fall';

export type SurfAction = 'jump' | 'slide' | '';

export type SurfSignalEvent =
  | 'jump'
  | 'land'
  | 'cutback'
  | 'aerial'
  | 'tube_start'
  | 'tube_pump'
  | 'tube_exit'
  | 'cash_in'
  | 'bail'
  | 'shortcut'
  | 'overdrive'
  | 'boost'
  | 'stumble'
  | 'death';

export type SurfSignal = (e: SurfSignalEvent) => void;

export interface SurfTransitionEntry {
  readonly speedMps?: number;
  readonly shortcutBoost?: boolean;
  readonly invulnSec?: number;
  readonly secondsSinceTransition?: number;
  readonly preserveCombo?: ComboChain;
}

export class SurfControls {
  target = 0;
  axis = 0;
  action: SurfAction = '';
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

export const SURF_CROOKED_LANDING_THRESHOLD_SEC = 0.08;
export const SURF_OVERDRIVE_DURATION_SEC = 5.0;
export const SURF_OVERDRIVE_SPEED_BONUS_MPS = 3.0;
export const SURF_OVERDRIVE_EXPIRY_WARNING_SEC = 1.2;
const SURF_TUBE_PUMP_INTERVAL_SEC = 0.25;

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

function hazardKindToObstacleKind(kind: SurfHazardKind): ObstacleKind {
  switch (kind) {
    case 'rock':
      return 'rock';
    case 'buoy':
      return 'buoy';
    case 'surfer':
      return 'surfer';
    case 'wave_tube':
      return 'wave_tube';
    case 'ramp':
      return 'ramp';
  }
}

const silentSignal: SurfSignal = () => {};

export class SurfAthlete {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  floor = 0;
  distance = 0;
  speed = SURF_PROFILE.baseSpeedMps;
  motion: SurfMotion = 'carve';
  time = 0;
  air = 0;
  duckDiveLeft = 0;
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

  // Estado específico de Surf
  dutchAngleDeg = 0;
  sprayBurstLeft = 0;
  inTubeHazardIndex = -1;
  tubeTimeSec = 0;
  tubeClosingProgress = 0;
  tubeTelegraphWarning = false;
  activeTrickId = '';
  trickTimeRemainingSec = 0;
  shortcutCompleted = false;
  cutbackCount = 0;
  aerialCount = 0;
  tubeRideCount = 0;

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

  private buffered: SurfAction = '';
  private ttl = 0;
  private carveAccumSec = 0;
  private tubePumpAccumSec = 0;
  private tubeClosingAtS = 0;
  private tubeStartS = 0;
  private tubeLeftX = 0;
  private tubeRightX = 0;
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
    modality: 'surf',
    isCoyote: false,
    isBuffered: false,
  };
  private readonly evSlide: MutablePayload<'player:slide'> = {
    modality: 'surf',
    isFastFall: false,
  };
  private readonly evLand: MutablePayload<'player:land'> = {
    impactSpeedMps: 0,
    perfect: false,
    onBeat: false,
  };
  private readonly evNearMiss: MutablePayload<'player:near_miss'> = {
    clearanceMeters: 0,
    obstacleKind: 'rock',
    bonusPoints: 50,
  };
  private readonly evStumble: MutablePayload<'player:stumble'> = {
    grazeMeters: 0,
    remainingWindowSec: SURF_PROFILE.softStumbleWindowSec,
    obstacleKind: 'rock',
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
    durationSec: SURF_OVERDRIVE_DURATION_SEC,
    speedBonusMps: SURF_OVERDRIVE_SPEED_BONUS_MPS,
  };
  private readonly evOverdriveEnd: MutablePayload<'overdrive:end'> = {
    totalDurationSec: SURF_OVERDRIVE_DURATION_SEC,
  };
  private readonly evDeath: MutablePayload<'player:death'> = {
    cause: {
      code: 'wipeout',
      reasonPtBr: DEATH_CAUSE_MESSAGES.wipeout.reasonPtBr,
      tipPtBr: DEATH_CAUSE_MESSAGES.wipeout.tipPtBr,
      obstacleKind: null,
      chunkId: 'surf_lap_0',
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
    code: 'wipeout',
    reasonPtBr: DEATH_CAUSE_MESSAGES.wipeout.reasonPtBr,
    tipPtBr: DEATH_CAUSE_MESSAGES.wipeout.tipPtBr,
    obstacleKind: null,
    chunkId: 'surf_lap_0',
    distanceMeters: 0,
    secondsSinceTransition: -1,
  };

  constructor(
    readonly signal: SurfSignal = silentSignal,
    readonly controls: SurfControls = new SurfControls(),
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
    return this.distance % SURF_LENGTH;
  }

  get lap(): number {
    return Math.floor(this.distance / SURF_LENGTH);
  }

  get grounded(): boolean {
    return (
      this.motion === 'carve' ||
      this.motion === 'duck_dive' ||
      this.motion === 'tube'
    );
  }

  isHazardCrossed(index: number): boolean {
    return index >= 0 && index < SURF_BITSET_CAPACITY && getBit(this.crossedBits, index);
  }

  isCollectibleCollected(index: number): boolean {
    return index >= 0 && index < SURF_BITSET_CAPACITY && getBit(this.collectedBits, index);
  }

  getSnapshot(): RunnerSnapshot {
    return this.snapshot;
  }

  reset(x = 0, bestDistanceMeters = this.snapshot.bestDistanceMeters): void {
    this.x = x;
    this.y = 0.35;
    this.vx = 0;
    this.vy = 0;
    this.floor = 0.35;
    this.distance = 0;
    this.speed = SURF_PROFILE.baseSpeedMps;
    this.motion = 'carve';
    this.time = 0;
    this.air = 0;
    this.duckDiveLeft = 0;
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

    this.dutchAngleDeg = 0;
    this.sprayBurstLeft = 0;
    this.inTubeHazardIndex = -1;
    this.tubeTimeSec = 0;
    this.tubeClosingProgress = 0;
    this.tubeTelegraphWarning = false;
    this.activeTrickId = '';
    this.trickTimeRemainingSec = 0;
    this.shortcutCompleted = false;
    this.cutbackCount = 0;
    this.aerialCount = 0;
    this.tubeRideCount = 0;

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
    this.tubePumpAccumSec = 0;
    this.tubeClosingAtS = 0;
    this.tubeStartS = 0;
    this.tubeLeftX = 0;
    this.tubeRightX = 0;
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

  enterFromTransition(entry: SurfTransitionEntry = {}): void {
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
    this.inTubeHazardIndex = -1;
    this.tubeTelegraphWarning = false;

    this.invulnRemainingSec =
      entry.invulnSec !== undefined && entry.invulnSec > 0
        ? entry.invulnSec
        : SURF_PROFILE.postTransitionInvulnSec;
    this.secondsSinceTransition = entry.secondsSinceTransition ?? 0;

    const incomingSpeed = entry.speedMps ?? SURF_PROFILE.baseSpeedMps;
    this.speed = clamp(incomingSpeed, SURF_PROFILE.baseSpeedMps, SURF_PROFILE.maxSpeedMps);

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
      this.y = 1.9;
      this.vy = 4.0;
      this.motion = 'jump';
      this.air = 0.05;
      this.applyBoost(2.5, 1.8, 'SPLASH! Wave Crest');
    } else {
      this.x = 0;
      this.controls.target = 0;
      this.y = 0.45;
      this.vy = 0;
      this.motion = 'carve';
      this.air = 0;
      this.boost = 0;
      this.boostLeft = 0;
    }

    this.flow = this.combo.flowScore;
    this.syncSnapshot();
  }

  activateOverdrive(durationSec = SURF_OVERDRIVE_DURATION_SEC): void {
    this.overdriveLeft = durationSec;
    this.overdriveExpiring = false;
    this.overdriveCount += 1;
    this.invulnRemainingSec = Math.max(this.invulnRemainingSec, durationSec);
    this.applyBoost(SURF_OVERDRIVE_SPEED_BONUS_MPS, durationSec, 'OVERDRIVE!');
    this.triggerHitStop(SURF_PROFILE.hitStopShieldSec, 'overdrive');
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
      this.applyBoost(Math.min(2.6, 1.1 + res.multiplier * 0.2), 1.35, this.lastMove);
      if (res.hitStopEligible) {
        this.triggerHitStop(SURF_PROFILE.hitStopPerfectSec, 'perfect_landing');
      }
      this.signal('cash_in');
    }
  }

  private bailCombo(reason: 'stumble' | 'bad_landing'): void {
    this.bailCount += 1;
    this.combo.bail(reason);
    this.flow = this.combo.flowScore;
    this.trickTimeRemainingSec = 0;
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
    this.stumbleWindowLeft = SURF_PROFILE.softStumbleWindowSec;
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
    this.deathCauseScratch.chunkId = `surf_lap_${this.lap}`;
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

  private launchAerial(course: SurfCourse): void {
    const isCoyote = !this.grounded && this.air > 0 && this.air < SURF_PROFILE.coyoteTimeSec;
    const isBuffered = this.buffered === 'jump' && this.ttl < SURF_PROFILE.inputBufferSec - DT;
    const onRamp = course.isOnRamp(this.x, this.local, this.y);
    const nearLip = onRamp || this.x >= 2.0 || this.y >= 0.55;

    this.motion = 'jump';
    this.vy = SURF_PROFILE.jumpVelocityMps * (nearLip ? 1.12 : 1.0);
    this.air = 0.001;
    this.buffered = '';
    this.duckDiveLeft = 0;
    this.inTubeHazardIndex = -1;
    this.tubeTelegraphWarning = false;
    this.activeTrickId = nearLip ? 'wave_aerial' : 'lip_hop';
    this.trickTimeRemainingSec = 0;

    const name = nearLip ? 'Wave Aerial' : 'Lip Hop';
    const pts = nearLip ? 95 : 50;
    this.combo.addTrick(name, pts, this.onBeat);
    this.lastMove = name;
    this.flow = this.combo.flowScore;
    if (nearLip) {
      this.aerialCount += 1;
      this.applyBoost(2.0, 1.4, name);
      this.signal('aerial');
    }

    this.evJump.isCoyote = isCoyote;
    this.evJump.isBuffered = isBuffered;
    this.eventBus.emit('player:jump', this.evJump);
    this.signal('jump');
  }

  private executeCutback(): void {
    this.cutbackCount += 1;
    this.sprayBurstLeft = 0.45;
    this.activeTrickId = 'cutback';
    this.combo.addTrick('Cutback', 65, this.onBeat);
    this.lastMove = 'Cutback';
    this.flow = this.combo.flowScore;
    this.applyBoost(1.8, 1.1, 'Cutback');
    this.signal('cutback');
  }

  private executeAirTrick(gesture: GestureType): boolean {
    let name = '';
    let id = '';
    let pts = 0;
    let duration = 0.32;

    switch (gesture) {
      case 'swipe_left':
        id = 'alley_oop';
        name = 'Alley-Oop';
        pts = 85;
        duration = 0.34;
        break;
      case 'swipe_right':
        id = 'air_reverse';
        name = 'Air Reverse';
        pts = 85;
        duration = 0.34;
        break;
      case 'swipe_up':
        id = 'aerial_360';
        name = '360° Aerial';
        pts = 95;
        duration = 0.38;
        break;
      case 'swipe_down':
        id = 'shuvit';
        name = 'Water Shuvit';
        pts = 75;
        duration = 0.3;
        break;
      case 'tap':
      case 'double_tap':
      case 'hold_start':
        id = 'tail_grab';
        name = 'Tail Grab';
        pts = 80;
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
    return true;
  }

  private exitTubeCleanly(): void {
    if (this.motion !== 'tube') return;
    this.inTubeHazardIndex = -1;
    this.tubeTelegraphWarning = false;
    this.tubeClosingProgress = 0;
    this.motion = 'carve';
    this.combo.addLink('Tube Exit', 110, this.onBeat);
    this.lastMove = 'Tube Exit';
    this.flow = this.combo.flowScore;
    this.applyBoost(2.5, 1.6, 'Tube Exit');
    this.signal('tube_exit');
    this.cashInCombo();
  }

  private steer(course: SurfCourse, simDt: number): void {
    const input = this.controls;

    if (input.gesture) {
      const g = input.gesture;
      input.gesture = '';

      if (this.motion === 'tube') {
        if (g === 'hold_end' || g === 'swipe_up' || g === 'tap') {
          this.exitTubeCleanly();
          if (g === 'swipe_up') {
            this.launchAerial(course);
            return;
          }
        }
      } else if (this.motion === 'jump') {
        this.executeAirTrick(g);
      } else if (g === 'tap' || g === 'double_tap') {
        this.executeCutback();
      } else if (g === 'hold_end' && this.activeTrickId === 'tail_grab') {
        this.trickTimeRemainingSec = Math.min(this.trickTimeRemainingSec, 0.04);
      }
    }

    if (input.action) {
      this.buffered = input.action;
      this.ttl = SURF_PROFILE.inputBufferSec;
      input.action = '';
    } else if ((this.ttl -= simDt) <= 0) {
      this.buffered = '';
    }

    // Carving hidrodinâmico (lateralResponseSec = 0.18 s)
    const limit = SURF_EDGE - 0.35;
    if (input.axis !== 0) {
      input.target = clamp(this.x + input.axis * 2.1, -limit, limit);
    }

    const carveGain = 1 / SURF_PROFILE.lateralResponseSec;
    const airFactor = this.grounded ? 1 : 0.65;
    const wantVx = clamp((input.target - this.x) * carveGain * 2.0, -12, 12) * airFactor;
    const maxAccel = 1.65 * airFactor;
    this.vx += clamp(wantVx - this.vx, -maxAccel, maxAccel);
    this.x = clamp(this.x + this.vx * simDt, -limit, limit);
    if (input.axis !== 0) input.target = this.x;

    // Dutch angle hidrodinâmico até ±7.0°
    this.dutchAngleDeg = this.reducedMotion
      ? 0
      : clamp(
          -this.vx * 0.58,
          -SURF_PROFILE.dutchAngleMaxDeg,
          SURF_PROFILE.dutchAngleMaxDeg,
        );

    // Elo contínuo Wave Carve ao fazer curva suave na face da onda
    if (this.motion === 'carve' && Math.abs(this.vx) >= 3.2) {
      this.carveAccumSec += simDt;
      if (this.carveAccumSec >= 0.55) {
        this.carveAccumSec = 0;
        this.combo.addLink('Wave Carve', 45, this.onBeat);
        this.lastMove = 'Wave Carve';
        this.flow = this.combo.flowScore;
      }
    } else {
      this.carveAccumSec = 0;
    }

    // Gestão do Tube Ride / Pump
    if (this.motion === 'tube') {
      const s = this.local;
      const outsideX = this.x < this.tubeLeftX - 0.25 || this.x > this.tubeRightX + 0.25;
      if (!input.holding || outsideX) {
        this.exitTubeCleanly();
        return;
      }
      this.tubeTimeSec += simDt;
      this.tubePumpAccumSec += simDt;
      const span = Math.max(1, this.tubeClosingAtS - this.tubeStartS);
      this.tubeClosingProgress = clamp((s - this.tubeStartS) / span, 0, 1);
      this.tubeTelegraphWarning = this.tubeClosingAtS - s <= 10;

      if (this.tubePumpAccumSec >= SURF_TUBE_PUMP_INTERVAL_SEC) {
        this.tubePumpAccumSec -= SURF_TUBE_PUMP_INTERVAL_SEC;
        this.combo.addLink('Tube Pump', 40, this.onBeat);
        this.lastMove = 'Tube Pump';
        this.flow = this.combo.flowScore;
        this.signal('tube_pump');
      }

      // Fechamento da crista do tubo: clip no lip = stumble / bail (não-letal na 1ª vez!)
      if (s >= this.tubeClosingAtS) {
        this.inTubeHazardIndex = -1;
        this.tubeTelegraphWarning = false;
        this.motion = 'carve';
        if (this.invulnRemainingSec <= 0 && this.overdriveLeft <= 0) {
          this.bailCombo('stumble');
          this.triggerStumble('wave_tube', 0.14);
        } else {
          this.exitTubeCleanly();
        }
      }
      return;
    }

    // Consumo de jump / Wave Aerial
    if (
      this.buffered === 'jump' &&
      (this.grounded || this.air < SURF_PROFILE.coyoteTimeSec)
    ) {
      this.launchAerial(course);
      return;
    }

    // Consumo de slide -> Duck Dive
    if (this.buffered === 'slide') {
      if (this.grounded) {
        this.duckDiveLeft = SURF_PROFILE.slideDurationSec;
        this.motion = 'duck_dive';
        this.evSlide.isFastFall = false;
        this.eventBus.emit('player:slide', this.evSlide);
      } else if (this.motion === 'jump') {
        this.vy = Math.min(this.vy, -12.5);
        this.trickTimeRemainingSec = 0;
        this.evSlide.isFastFall = true;
        this.eventBus.emit('player:slide', this.evSlide);
      }
      this.buffered = '';
    }
  }

  private vertical(course: SurfCourse, s: number, simDt: number): void {
    const rawFloor = course.floor(this.x, s, this.y + 0.35);
    this.floor = Number.isFinite(rawFloor) ? rawFloor : 0;

    if (this.motion === 'tube') {
      this.y = this.floor + 0.15;
      this.vy = 0;
      this.air = 0;
      return;
    }

    if (this.grounded && this.floor >= this.y - 0.2) {
      this.y = this.floor;
      this.air = 0;
      if (this.motion === 'duck_dive') {
        this.duckDiveLeft = Math.max(0, this.duckDiveLeft - simDt);
        if (this.duckDiveLeft <= 0) {
          this.motion = 'carve';
        }
      }
      return;
    }

    // No ar
    this.air += simDt;
    this.duckDiveLeft = 0;
    this.motion = 'jump';

    if (this.trickTimeRemainingSec > 0) {
      if (this.activeTrickId === 'tail_grab' && this.controls.holding) {
        this.trickTimeRemainingSec = Math.max(this.trickTimeRemainingSec - simDt, 0.14);
      } else {
        this.trickTimeRemainingSec = Math.max(0, this.trickTimeRemainingSec - simDt);
      }
      if (this.trickTimeRemainingSec === 0) {
        this.activeTrickId = '';
      }
    }

    this.vy -= SURF_PROFILE.gravityMps2 * simDt;
    this.y += this.vy * simDt;

    if (this.y <= this.floor && this.vy <= 0) {
      const impactSpeed = -this.vy;
      this.impact = Math.min(1, impactSpeed / 13);
      this.vy = 0;
      this.air = 0;
      this.y = this.floor;

      const crooked = this.trickTimeRemainingSec > SURF_CROOKED_LANDING_THRESHOLD_SEC;
      this.evLand.impactSpeedMps = impactSpeed;
      this.evLand.perfect = !crooked && this.combo.isOpen;
      this.evLand.onBeat = this.onBeat;
      this.eventBus.emit('player:land', this.evLand);
      this.signal('land');

      if (crooked && this.invulnRemainingSec <= 0 && this.overdriveLeft <= 0) {
        this.motion = 'carve';
        this.bailCombo('bad_landing');
        this.triggerStumble('ramp', 0.15);
        return;
      }

      this.trickTimeRemainingSec = 0;
      this.activeTrickId = '';
      this.motion = 'carve';
      this.cashInCombo();
    }
  }

  private checkHiddenShortcut(course: SurfCourse, s: number): void {
    const sc = course.hiddenShortcut;
    if (
      !this.shortcutEntered &&
      s >= sc.startS &&
      s <= sc.endS &&
      this.x >= sc.minX &&
      this.x <= sc.maxX &&
      this.y >= sc.minY
    ) {
      this.shortcutEntered = true;
      this.shortcutCompleted = true;
      this.combo.addTrick('Atalho da Crista', sc.bonusFlow, this.onBeat);
      this.lastMove = 'Atalho da Crista';
      this.flow = this.combo.flowScore;
      this.applyBoost(2.6, 1.8, 'Atalho da Crista');
      this.signal('shortcut');
    }
  }

  private checkCollectibles(course: SurfCourse, s: number): void {
    for (let i = 0; i < course.collectibles.length; i++) {
      if (getBit(this.collectedBits, i)) continue;
      const c = course.collectibles[i]!;
      if (Math.abs(s - c.s) > 1.25) continue;
      if (Math.abs(this.x - c.x) > 1.15) continue;
      if (Math.abs(this.y + 0.85 - c.y) > 1.55) continue;

      setBit(this.collectedBits, i);
      this.coins += c.value;

      if (c.kind === 'boost_pickup') {
        this.activateOverdrive(SURF_OVERDRIVE_DURATION_SEC);
      } else {
        const flowGain = c.kind === 'flow_orb' ? 100 : 12;
        if (this.combo.isOpen) {
          this.combo.addLink(
            c.kind === 'flow_orb' ? 'Flow Orb' : 'Linha Onda',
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

  private collisions(course: SurfCourse, s: number): void {
    for (let i = 0; i < course.hazards.length; i++) {
      const h = course.hazards[i]!;
      const dz = s - h.s;
      const halfD = h.depth * 0.5;
      const obsKind = hazardKindToObstacleKind(h.kind);

      // 1. Wave Tube (entra em Tube Ride ao segurar hold dentro da zona do tubo)
      if (h.kind === 'wave_tube') {
        if (getBit(this.crossedBits, i)) continue;
        if (dz < -halfD || dz > halfD) continue;
        if (this.x < h.left || this.x > h.right) continue;
        if (this.controls.holding && this.motion !== 'tube') {
          setBit(this.crossedBits, i);
          this.motion = 'tube';
          this.inTubeHazardIndex = i;
          this.tubeStartS = h.s - halfD;
          this.tubeClosingAtS = h.closingLipAtS ?? h.s + halfD - 4;
          this.tubeLeftX = h.left;
          this.tubeRightX = h.right;
          this.tubeTimeSec = 0;
          this.tubePumpAccumSec = 0;
          this.tubeClosingProgress = 0;
          this.tubeTelegraphWarning = false;
          this.tubeRideCount += 1;
          this.combo.addLink('Tube Ride', 85, this.onBeat);
          this.lastMove = 'Tube Ride';
          this.flow = this.combo.flowScore;
          this.signal('tube_start');
        }
        continue;
      }

      if (h.kind === 'ramp' || getBit(this.crossedBits, i)) continue;

      // 2. Buoy (cilindro player-favorable ou Duck Dive por baixo da sinalização)
      if (h.kind === 'buoy') {
        const radius = (h.right - h.left) * 0.5;
        const cx = (h.left + h.right) * 0.5;
        const dist = Math.hypot(this.x - cx, dz);
        const clearance = this.y - h.y;
        if (clearance >= 2.1) continue;
        if (dist <= radius + 0.35 && dist > radius + 0.02 && !getBit(this.nearMissBits, i)) {
          setBit(this.nearMissBits, i);
          this.registerNearMiss(dist - radius, obsKind);
        }
        if (dist > radius + 0.02) continue;
        setBit(this.crossedBits, i);
        if (this.motion === 'duck_dive') {
          this.combo.addLink('Duck Dive', 55, this.onBeat);
          this.flow = this.combo.flowScore;
          this.applyBoost(1.4, 1.1, 'Duck Dive');
          continue;
        }
        if (this.invulnRemainingSec > 0 || this.overdriveLeft > 0) continue;
        this.bailCombo('stumble');
        if (dist >= radius - 0.14) {
          if (this.triggerStumble(obsKind, radius + 0.02 - dist)) return;
        } else {
          this.dieCause('wipeout', obsKind);
          return;
        }
        continue;
      }

      // 3. Rock / Surfer (hitbox retangular player-favorable: núcleo -0.14 X / -0.12 Z)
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
        this.dieCause(h.kind === 'rock' ? 'wipeout' : 'frontal_collision', obsKind);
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
    s.modality = 'surf';
    s.locomotion = this.cause
      ? 'dead'
      : this.motion === 'tube'
        ? 'special'
        : this.motion === 'duck_dive'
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
    s.isInBreather = this.distance < 96;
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

  step(course: SurfCourse, paceMps?: number): void {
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
    this.sprayBurstLeft = Math.max(0, this.sprayBurstLeft - simDt);

    if (this.secondsSinceTransition >= 0) {
      this.secondsSinceTransition += simDt;
    }
    if ((this.boostLeft -= simDt) <= 0) this.boost = 0;

    if (this.overdriveLeft > 0) {
      this.overdriveLeft = Math.max(0, this.overdriveLeft - simDt);
      this.overdriveExpiring =
        this.overdriveLeft > 0 && this.overdriveLeft <= SURF_OVERDRIVE_EXPIRY_WARNING_SEC;
      if (this.overdriveLeft === 0) {
        this.overdriveExpiring = false;
        this.eventBus.emit('overdrive:end', this.evOverdriveEnd);
      }
    }

    if (this.qte.active) this.qte.update(DT);

    this.steer(course, simDt);

    const pace = this.curve.update(
      this.time,
      SURF_PROFILE.baseSpeedMps,
      SURF_PROFILE.maxSpeedMps,
      this.distance,
    );
    const overdriveBonus = this.overdriveLeft > 0 ? SURF_OVERDRIVE_SPEED_BONUS_MPS : 0;
    this.speed = clamp(
      (paceMps ?? pace.targetSpeedMps) + this.boost + overdriveBonus,
      SURF_PROFILE.baseSpeedMps - 2,
      SURF_PROFILE.maxSpeedMps + SURF_OVERDRIVE_SPEED_BONUS_MPS + 1,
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

    void before;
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

export class SurfRace {
  readonly player: SurfAthlete;
  private _seed: number;

  constructor(
    seed = 42,
    readonly signal: SurfSignal = silentSignal,
    eventBus: IEventBus = new EventBus(),
  ) {
    this._seed = seed;
    this.player = new SurfAthlete(signal, new SurfControls(), eventBus);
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
    const course = surfCourseAt(this._seed, this.player.lap);
    this.player.step(course, paceMps);
  }
}
