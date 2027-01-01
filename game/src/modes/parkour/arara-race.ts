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
import { KineticQte, QTE_PRESETS } from '../../core/kinetic-qte';
import {
  ABYSS_LEFT,
  ABYSS_RIGHT,
  COURSE_BITSET_CAPACITY,
  EDGE,
  LAUNCH_MAX,
  LAUNCH_MIN,
  LENGTH,
  WALL_ENTRY_MAX_S,
  WALL_ENTRY_MIN_S,
  WALL_ENTRY_MIN_X,
  WALL_ENTRY_MIN_Y,
  WALL_EXIT_MAX_S,
  WALL_EXIT_MIN_S,
  WALL_X,
  clamp,
  courseAt,
  type AraraCourse,
  type PropKind,
} from './arara-course';
import { PARKOUR_PROFILE as profile } from './parkour-profile';
import type { M0bLine } from './m0b-line';

const VAULT_REACH = 1.65;
const VAULT_MIN = 0.2;
const TAP_AHEAD_SEC = (Math.ceil(profile.inputBufferSec / DT) - 1) * DT;

export type Motion = 'run' | 'jump' | 'slide' | 'wall' | 'vault' | 'grind' | 'zip' | 'fall';
export type Action = 'jump' | 'slide' | '';
export type Event =
  | 'jump'
  | 'land'
  | 'vault'
  | 'slide'
  | 'wall'
  | 'boost'
  | 'stumble'
  | 'death'
  | 'train'
  | 'overtake'
  | 'finish';

export type Signal = (e: Event) => void;

export class Steering {
  target = 0;
  axis = 0;
  action: Action = '';
  gesture: GestureType | '' = '';
  holding = false;

  reset(x = 0) {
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

function propToObstacleKind(kind: PropKind): ObstacleKind {
  switch (kind) {
    case 'vault':
      return 'vault_box';
    case 'hurdle':
      return 'low_barrier';
    case 'pipe':
    case 'awning':
      return 'high_beam';
    case 'tank':
      return 'full_wall';
    case 'bounce_awning':
      return 'bounce_awning';
    case 'grind_rail':
      return 'grind_rail';
    case 'zip_cable':
      return 'zip_cable';
  }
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

const OVERDRIVE_DURATION_SEC = 5.0;
const OVERDRIVE_SPEED_BONUS_MPS = 3.0;
const OVERDRIVE_ORB_THRESHOLD = 6;

export class Athlete {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  floor = 0;
  distance = 0;
  speed = 14;
  motion: Motion = 'run';
  time = 0;
  air = 0;
  slide = 0;
  impact = 0;
  boost = 0;
  boostLeft = 0;
  stumble = 0;
  stumbleWindowLeft = 0;
  wallTime = 0;
  cause = '';
  deathCause: DeathCause | null = null;
  lastMove = '';
  flow = 0;
  coins = 0;
  finish = 0;
  tower = 0;
  originOffsetMeters = 0;
  hitStopLeft = 0;
  overdriveLeft = 0;
  overdriveCharge = 0;
  grazeCount = 0;
  nearMissCount = 0;
  onBeat = false;
  beatPhase = 0;
  steppedAnimEnabled = true;
  reducedMotion = false;

  readonly eventBus: IEventBus;
  readonly floatingOrigin = new FloatingOrigin();
  readonly combo: ComboChain;
  readonly qte: KineticQte;
  readonly snapshot: MutableRunnerSnapshot = createInitialRunnerSnapshot(0, true);

  private buffered: Action = '';
  private tapLeft = 0;
  private rollOnLanding = false;
  private bankOnGround = false;
  private leftMural = false;
  private spun = false;
  private readonly tankClearance = new Float32Array(COURSE_BITSET_CAPACITY).fill(Infinity);
  private ttl = 0;
  private bonus = 0;
  private vault = 0;
  // Referência de contato da animação. Permanece estável mesmo em movimento lateral.
  vaultCenterS = 0;
  vaultSide: -1 | 1 = 1;
  private railEndS = 0;
  private railY = 0;
  private railX = 0;
  private activeRailKind: 'grind' | 'zip' = 'grind';
  private qteFlags = 0;
  private lastLap = 0;
  private localOriginZ = 0;
  private readonly curve = new DifficultyCurve();

  // Bitsets pré-alocados (128 bits cada) — zero overflow >= 32 elementos, zero-GC.
  private readonly crossedBits = new Uint32Array(4);
  private readonly collectedBits = new Uint32Array(4);
  private readonly nearMissBits = new Uint32Array(4);

  // Payloads pré-alocados para EventBus zero-GC.
  private readonly evJump: MutablePayload<'player:jump'> = {
    modality: 'parkour',
    isCoyote: false,
    isBuffered: false,
  };
  private readonly evVault: MutablePayload<'player:vault'> = {
    obstacleKind: 'vault_box',
    onBeat: false,
  };
  private readonly evSlide: MutablePayload<'player:slide'> = {
    modality: 'parkour',
    isFastFall: false,
  };
  private readonly evWallStart: MutablePayload<'player:wall_run_start'> = { side: 'right' };
  private readonly evWallEnd: MutablePayload<'player:wall_run_end'> = { durationSec: 0 };
  private readonly evLand: MutablePayload<'player:land'> = {
    impactSpeedMps: 0,
    perfect: false,
    onBeat: false,
  };
  private readonly evNearMiss: MutablePayload<'player:near_miss'> = {
    clearanceMeters: 0,
    obstacleKind: 'full_wall',
    bonusPoints: 50,
  };
  private readonly evStumble: MutablePayload<'player:stumble'> = {
    grazeMeters: 0,
    remainingWindowSec: profile.softStumbleWindowSec,
    obstacleKind: 'full_wall',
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
    durationSec: OVERDRIVE_DURATION_SEC,
    speedBonusMps: OVERDRIVE_SPEED_BONUS_MPS,
  };
  private readonly evOverdriveEnd: MutablePayload<'overdrive:end'> = {
    totalDurationSec: OVERDRIVE_DURATION_SEC,
  };
  private readonly evDeath: MutablePayload<'player:death'> = {
    cause: {
      code: 'frontal_collision',
      reasonPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.reasonPtBr,
      tipPtBr: DEATH_CAUSE_MESSAGES.frontal_collision.tipPtBr,
      obstacleKind: null,
      chunkId: 'arara_lap_0',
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
    chunkId: 'arara_lap_0',
    distanceMeters: 0,
    secondsSinceTransition: -1,
  };

  constructor(
    readonly signal: Signal,
    readonly controls = new Steering(),
    eventBus: IEventBus = new EventBus(),
    readonly trial?: M0bLine,
  ) {
    this.eventBus = eventBus;
    this.combo = new ComboChain(eventBus);
    this.qte = new KineticQte(eventBus);
    this.syncSnapshot();
  }

  get local(): number {
    return this.distance % LENGTH;
  }

  get lap(): number {
    return Math.floor(this.distance / LENGTH);
  }

  get grounded(): boolean {
    return this.motion === 'run' || this.motion === 'slide';
  }

  /** Consulta o bitset Uint32Array(4) para saber se o perigo `i` já foi processado nesta volta. */
  isHazardCrossed(index: number): boolean {
    return index >= 0 && index < COURSE_BITSET_CAPACITY && getBit(this.crossedBits, index);
  }

  /** Consulta o bitset Uint32Array(4) para saber se o coletável `i` já foi pego nesta volta. */
  isCollectibleCollected(index: number): boolean {
    return index >= 0 && index < COURSE_BITSET_CAPACITY && getBit(this.collectedBits, index);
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
    this.speed = profile.baseSpeedMps;
    this.motion = 'run';
    this.time = 0;
    this.air = 0;
    this.slide = 0;
    this.impact = 0;
    this.boost = 0;
    this.boostLeft = 0;
    this.stumble = 0;
    this.stumbleWindowLeft = 0;
    this.wallTime = 0;
    this.cause = '';
    this.deathCause = null;
    this.lastMove = '';
    this.flow = 0;
    this.coins = 0;
    this.finish = 0;
    this.tower = 0;
    this.originOffsetMeters = 0;
    this.hitStopLeft = 0;
    this.overdriveLeft = 0;
    this.overdriveCharge = 0;
    this.grazeCount = 0;
    this.nearMissCount = 0;
    this.buffered = '';
    this.tapLeft = 0;
    this.rollOnLanding = this.bankOnGround = this.leftMural = this.spun = false;
    this.tankClearance.fill(Infinity);
    this.ttl = 0;
    this.bonus = 0;
    this.vault = this.vaultCenterS = 0;
    this.vaultSide = 1;
    this.railEndS = 0;
    this.railY = 0;
    this.railX = 0;
    this.activeRailKind = 'grind';
    this.qteFlags = 0;
    this.lastLap = 0;
    this.localOriginZ = 0;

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

  private triggerHitStop(durationSec: number, reason: 'perfect_landing' | 'perfect_transition' | 'overdrive'): void {
    if (durationSec <= 0) return;
    this.hitStopLeft = Math.max(this.hitStopLeft, durationSec);
    this.evHitStop.durationSec = durationSec;
    this.evHitStop.reason = reason;
    this.eventBus.emit('hitstop:trigger', this.evHitStop);
  }

  private applyBoost(amount: number, seconds: number, move: string) {
    this.lastMove = move;
    if (this.boost <= amount) {
      this.boost = amount;
      this.boostLeft = seconds;
    }
    this.signal('boost');
  }

  private reward(amount: number, seconds: number, move: string, trickPts = 0) {
    const pts = trickPts > 0 ? trickPts : Math.round(amount * seconds * 100);
    this.combo.addLink(move, pts, this.onBeat);
    this.flow = this.combo.flowScore;
    this.applyBoost(amount, seconds, move);
  }

  private cashInCombo(): void {
    if (!this.combo.isOpen) return;
    const res = this.combo.cashIn();
    this.flow = this.combo.flowScore;
    if (res.bankedFlow > 0) {
      this.lastMove = `CASH-IN +${res.bankedFlow}`;
      if (res.hitStopEligible) {
        this.triggerHitStop(profile.hitStopPerfectSec, 'perfect_landing');
      }
    }
  }

  private miss(obstacleKind: ObstacleKind = 'full_wall', grazeMeters = 0.12): boolean {
    this.combo.bail('stumble');
    this.flow = this.combo.flowScore;

    this.grazeCount += 1;
    const doubleStumble = this.stumbleWindowLeft > 0 && this.overdriveLeft <= 0;
    this.stumble = 0.5;
    this.stumbleWindowLeft = profile.softStumbleWindowSec;
    this.boost = -2;
    this.boostLeft = 1;
    this.bonus = 0;

    this.evStumble.grazeMeters = grazeMeters;
    this.evStumble.remainingWindowSec = this.stumbleWindowLeft;
    this.evStumble.obstacleKind = obstacleKind;
    this.eventBus.emit('player:stumble', this.evStumble);
    this.signal('stumble');

    if (doubleStumble && !this.trial) {
      this.dieCause('double_stumble', obstacleKind, 'Duas raspagens seguidas');
      return true;
    }
    return false;
  }

  die(reason: string): void {
    const code: DeathCauseCode = reason.includes('Queda')
      ? 'gap_fall'
      : reason.includes('cano')
        ? 'overhead_collision'
        : reason.includes('barreira')
          ? 'low_obstacle_trip'
          : 'frontal_collision';
    this.dieCause(code, null, reason);
  }

  private dieCause(
    code: DeathCauseCode,
    obstacleKind: ObstacleKind | null,
    legacyReason?: string,
  ): void {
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
    this.deathCauseScratch.chunkId = `arara_lap_${this.lap}`;
    this.deathCauseScratch.distanceMeters = this.distance;
    this.deathCauseScratch.secondsSinceTransition = -1;
    this.deathCause = this.deathCauseScratch;
    this.cause = legacyReason ?? msg.reasonPtBr;
    this.motion = 'fall';

    this.evDeath.cause = this.deathCauseScratch;
    this.eventBus.emit('player:death', this.evDeath);
    this.signal('death');
    this.syncSnapshot();
  }

  private jump(power: number, bonus = 0, trickName?: string, trickPts = 45) {
    const isCoyote = !this.grounded && this.air > 0 && this.air < profile.coyoteTimeSec;
    const isBuffered = this.buffered === 'jump' && this.ttl < profile.inputBufferSec - DT;
    this.motion = 'jump';
    this.vy = power;
    this.air = 1;
    this.bonus = bonus;
    this.buffered = '';
    this.rollOnLanding = this.spun = false;
    this.slide = 0;
    this.railEndS = 0;

    if (trickName !== undefined) {
      this.combo.addTrick(trickName, trickPts, this.onBeat);
      this.lastMove = trickName;
      this.flow = this.combo.flowScore;
    }

    this.evJump.isCoyote = isCoyote;
    this.evJump.isBuffered = isBuffered;
    this.eventBus.emit('player:jump', this.evJump);
    this.signal('jump');
  }

  clearInput() {
    this.controls.reset(this.x);
    this.buffered = '';
    this.tapLeft = 0;
    this.ttl = 0;
  }

  /** Submete um gesto discreto diretamente ao QTE ativo (sem matar em erro). */
  submitQteGesture(gesture: GestureType): boolean {
    if (!this.qte.active) return false;
    const prompt = this.qte.promptGesture;
    const res = this.qte.submitGesture(gesture, this.combo, this.onBeat);
    if (!res.resolved) return false;
    if (res.outcome === 'hit') {
      // O botão e o gesto usam a mesma física, inclusive durante o hit-stop.
      if (this.qte.kind === 'setpiece') {
        if (prompt === 'swipe_up') this.controls.action = 'jump';
        if (prompt === 'swipe_down') this.controls.action = 'slide';
      }
      this.flow = this.combo.flowScore;
      this.lastMove = res.trickName;
      if (res.bonusSpeedMps > this.boost) {
        this.boost = res.bonusSpeedMps;
        this.boostLeft = 1.8;
      }
      if (res.hitStopSec > 0) {
        this.triggerHitStop(res.hitStopSec, 'perfect_transition');
      }
      return true;
    }
    return false;
  }

  private steer(course: AraraCourse, simDt: number) {
    const input = this.controls;
    this.tapLeft = Math.max(0, this.tapLeft - DT);
    if (input.gesture) {
      // Corrigir a rota e puxar para cima no mesmo toque deve valer
      // mesmo se houver um passo de simulação entre os dois movimentos.
      const steering = input.gesture === 'swipe_left' || input.gesture === 'swipe_right';
      if (this.qte.active && !steering && input.gesture !== 'hold_start' && input.gesture !== 'hold_end') {
        this.submitQteGesture(input.gesture);
      } else if (input.gesture === 'tap') {
        this.tapLeft = profile.inputBufferSec;
      }
      // Manobras aéreas estilo skate por flick direcional no ar!
      if (
        !this.spun &&
        this.motion === 'jump' &&
        (input.gesture === 'swipe_left' || input.gesture === 'swipe_right')
      ) {
        this.spun = true;
        const flipName = input.gesture === 'swipe_left' ? 'Giro 360° Esq' : 'Giro 360° Dir';
        this.combo.addTrick(flipName, 65, this.onBeat);
        this.lastMove = flipName;
      }
      input.gesture = '';
    }

    if (input.action) {
      this.buffered = input.action;
      this.ttl = profile.inputBufferSec;
      input.action = '';
    } else if ((this.ttl -= DT) <= 0) {
      this.buffered = '';
    }

    // Cancelamento fluido do vault ou saída de rail/zip.
    if (this.motion === 'vault' && (this.buffered === 'jump' || this.buffered === 'slide')) {
      if (this.buffered === 'jump') {
        this.vault = 0;
        this.jump(profile.jumpVelocityMps * 1.04, 0, 'Vault Boost', 55);
        return;
      } else {
        this.vault = 0;
        this.motion = 'slide';
        this.slide = profile.slideDurationSec;
        this.vy = -6;
        this.buffered = '';
        this.combo.addLink('Dive Slide', 45, this.onBeat);
        this.lastMove = 'Dive Slide';
        this.signal('slide');
      }
    }

    if (this.motion === 'grind' || this.motion === 'zip') {
      this.x += (this.railX - this.x) * 0.35;
      this.y = this.railY;
      this.vy = 0;
      if (this.buffered === 'jump') {
        const name = this.trial ? 'Saída do grind'
          : this.activeRailKind === 'zip' ? 'Salto Tirolesa' : 'Saída de Corrimão';
        this.jump(profile.jumpVelocityMps * 1.05, 0, name, 60);
        this.applyBoost(2.0, 1.5, name);
        return;
      }
      if (this.buffered !== 'slide') return;
      this.buffered = '';
      this.dropFromRail();
      this.dive();
      return;
    }

    if (this.motion === 'wall') {
      this.wallTime += simDt;
      const inExitWindow = this.local >= WALL_EXIT_MIN_S && this.local <= WALL_EXIT_MAX_S;
      const maxWallSec = Math.max(profile.wallRunDurationSec, 2.05);
      // O polegar pode antecipar o bico. Consome a puxada na primeira
      // oportunidade válida, sem apagar a direção durante uma diagonal.
      const toExit = WALL_EXIT_MIN_S - this.local;
      const earlyJump = this.buffered === 'jump' && toExit > 0 && toExit <= this.speed * this.ttl;
      const leave = this.buffered !== '' ||
        (!inExitWindow && (input.axis < 0 || input.target < 2.4)) ||
        this.local >= WALL_EXIT_MAX_S || this.wallTime >= maxWallSec;
      if (!earlyJump && leave) {
        const launched = this.buffered === 'jump';
        this.leftMural = true;
        // Wall-kick diagonal calibrado para aterrissar no meio da ponte [2.2, 5.6] (x_alvo ~ 3.4).
        const targetBridgeX = 3.4;
        this.vx = launched ? clamp((targetBridgeX - this.x) * 2.1, -4.6, -1.6) : -1;
        input.target = launched ? targetBridgeX : Math.min(input.target, 4.25);
        this.evWallEnd.durationSec = this.wallTime;
        this.eventBus.emit('player:wall_run_end', this.evWallEnd);
        const bonusFlag = launched ? (inExitWindow ? 1 : 0) : -1;
        if (launched && inExitWindow && this.qte.active && this.qte.qteId === 'mural_exit') {
          this.submitQteGesture('swipe_up');
          input.action = '';
        }
        this.jump(
          launched ? profile.jumpVelocityMps : -7,
          bonusFlag,
          launched ? 'Wall-Kick' : undefined,
        );
      } else {
        this.x += (WALL_X - this.x) * 0.34;
        this.y += (2.35 - this.y) * 0.15;
        return;
      }
    }

    const limit = EDGE - 0.35;
    if (input.axis) input.target = clamp(this.x + input.axis * 2, -limit, limit);
    const power = this.grounded ? 1 : 0.62;
    const want = clamp((input.target - this.x) * 15, -11, 11) * power;
    this.vx += clamp(want - this.vx, -1.55 * power, 1.55 * power);
    this.x = clamp(this.x + this.vx * simDt, -limit, limit);
    if (input.axis) input.target = this.x;

    if (this.tapLeft > 0 && this.grounded && this.tryManualSpeedVault(course, this.local)) return;

    // Pulo manual com coyote time + detecção de salto manual no topo de rampa!
    if (this.buffered === 'jump' && (this.grounded || this.air < profile.coyoteTimeSec)) {
      const s = this.local;
      if (this.trial?.onBoard) {
        this.jump(this.trial.ollie(this), 0, 'Ollie', 45);
        return;
      }
      if (this.x > 0.02 && s >= LAUNCH_MIN && s <= LAUNCH_MAX) {
        const speedGain = this.trial?.launch(this) ?? 2.5;
        this.jump(13.6, 2, 'Salto Alto', 90);
        this.applyBoost(speedGain, 1.8, 'Salto alto');
        return;
      }
      if (this.x >= 1.02 && s >= 276.5 && s <= 281.8) {
        this.jump(14.5, 3, 'Salto Longo', 110);
        this.applyBoost(2.5, 1.8, 'Salto longo');
        return;
      }
      // O toque e o salto usam a mesma janela de confirmação na claraboia.
      if (this.tryManualSpeedVault(course, s)) {
        return;
      }
      this.jump(profile.jumpVelocityMps);
    }

    if (this.buffered === 'slide') {
      if (this.grounded) {
        this.slide = profile.slideDurationSec;
        this.motion = 'slide';
        this.evSlide.isFastFall = false;
        this.eventBus.emit('player:slide', this.evSlide);
        this.signal('slide');
      } else if (this.motion === 'jump') {
        this.dive();
      }
      this.buffered = '';
    }
  }

  /** Limite de antecipação em passos inteiros até a mão alcançar a claraboia. */
  canBufferVault(ahead: number): boolean {
    return ahead >= VAULT_MIN && ahead <= VAULT_REACH + this.speed * TAP_AHEAD_SEC;
  }

  private tryManualSpeedVault(course: AraraCourse, s: number): boolean {
    for (let i = 0; i < course.hazards.length; i++) {
      const h = course.hazards[i]!;
      if (h.kind !== 'vault' || getBit(this.crossedBits, i)) continue;
      const dz = s - h.s;
      if (dz >= -VAULT_REACH && dz <= -VAULT_MIN && this.x >= h.left - 0.12 && this.x <= h.right + 0.12) {
        setBit(this.crossedBits, i);
        this.vault = 0.36;
        this.vaultCenterS = h.s;
        this.vaultSide = this.x > (h.left + h.right) * 0.5 ? -1 : 1;
        this.motion = 'vault';
        this.air = 1;
        this.tapLeft = 0;
        this.buffered = '';
        this.evVault.obstacleKind = 'vault_box';
        this.evVault.onBeat = this.onBeat;
        this.eventBus.emit('player:vault', this.evVault);
        this.combo.addTrick('Speed Vault', 85, this.onBeat);
        this.flow = this.combo.flowScore;
        this.applyBoost(2.2, 1.6, 'Speed Vault');
        this.signal('vault');
        return true;
      }
    }
    return false;
  }

  private checkSetpieceQtes(s: number) {
    // 1. Passagem do trem exatamente sobre o viaduto (s in [70, 79]) fora do wall-run
    if ((this.qteFlags & 1) === 0 && s >= 70 && s <= 79 && this.x <= ABYSS_LEFT && !this.leftMural) {
      this.qteFlags |= 1;
      const lowLine = this.grounded && this.x < -1.1;
      this.qte.trigger(lowLine ? QTE_PRESETS.train_duck : QTE_PRESETS.train_pass);
    }
    // 2. Saída ótima do mural (s in [75, 83])
    if ((this.qteFlags & 2) === 0 && this.motion === 'wall' && s >= WALL_EXIT_MIN_S && s <= 82) {
      this.qteFlags |= 2;
      this.qte.trigger(QTE_PRESETS.mural_exit);
    }
    // 3. Salto sobre o abismo central (s in [56, 72], perto da borda do abismo)
    if (
      (this.qteFlags & 4) === 0 &&
      this.grounded &&
      s >= 56 &&
      s <= 72 &&
      this.x >= ABYSS_LEFT - 0.35 &&
      this.x <= ABYSS_LEFT + 0.05
    ) {
      this.qteFlags |= 4;
      this.qte.trigger(QTE_PRESETS.abyss_leap);
    }
    // 4. Atalho / tirolesa (s in [253, 258])
    if ((this.qteFlags & 8) === 0 && s >= 253 && s <= 258) {
      this.qteFlags |= 8;
      this.qte.trigger(QTE_PRESETS.shortcut_overtake);
    }
  }

  private vertical(course: AraraCourse, before: number, s: number, simDt: number) {
    this.floor = course.floor(this.x, s, this.y + 0.19);

    // Entrada contínua tolerante no wall-run: s in [58, 76], x >= 2.85, y >= 0.35.
    if (
      !this.leftMural &&
      this.motion !== 'wall' &&
      this.motion !== 'fall' &&
      s >= WALL_ENTRY_MIN_S &&
      s <= WALL_ENTRY_MAX_S &&
      before < WALL_ENTRY_MAX_S &&
      this.x >= WALL_ENTRY_MIN_X &&
      this.y >= WALL_ENTRY_MIN_Y &&
      this.vy >= -5
    ) {
      this.motion = 'wall';
      this.rollOnLanding = false;
      this.wallTime = 0;
      this.vx = this.vy = 0;
      this.slide = 0;
      this.combo.addLink('Wall-Run', 60, this.onBeat);
      this.lastMove = 'Wall-Run';
      this.evWallStart.side = 'right';
      this.eventBus.emit('player:wall_run_start', this.evWallStart);
      this.signal('wall');
    }
    if (this.motion === 'wall' || this.motion === 'grind' || this.motion === 'zip') return;

    // Sem auto-jump nas rampas (178.7 / 280.8): jogador precisa saltar manualmente no topo!
    if (this.motion === 'vault') {
      this.vault -= simDt;
      const arcY = 1.15 * Math.sin((Math.PI * Math.max(0, this.vault)) / 0.36);
      const baseFloor = Number.isFinite(this.floor) ? this.floor : 0;
      this.y = baseFloor + arcY;
      if (this.vault <= 0) {
        this.motion = this.y > baseFloor + 0.05 ? 'jump' : 'run';
        if (this.motion === 'run') {
          this.bankOnGround = true;
        }
      }
      return;
    }

    if (this.grounded && this.floor >= this.y - 0.16) {
      this.y = this.floor;
      this.air = 0;
      this.slide = Math.max(0, this.slide - simDt);
      if (this.slide === 0 && this.motion === 'slide') {
        this.motion = 'run';
        this.bankOnGround = true;
      }
      return;
    }

    this.air += simDt;
    this.slide = 0;
    this.motion = 'jump';
    this.vy -= profile.gravityMps2 * simDt;
    this.y += this.vy * simDt;

    if (this.y <= this.floor && this.vy <= 0) {
      const impactSpeed = -this.vy;
      this.impact = Math.min(1, impactSpeed / 13);
      this.vy = this.air = 0;
      this.y = this.floor;
      this.motion = 'run';

      this.evLand.impactSpeedMps = impactSpeed;
      this.evLand.perfect = this.bonus > 0;
      this.evLand.onBeat = this.onBeat;
      this.eventBus.emit('player:land', this.evLand);
      this.signal('land');

      if (this.bonus === 1 && this.x >= ABYSS_RIGHT - 0.07 && s >= 89 && this.y >= 0) {
        this.reward(2.5, 1.8, 'Voo da Arara', 120);
      } else if (this.bonus === 2 && this.x > 0) {
        this.applyBoost(2.5, 1.8, 'Salto alto');
      } else if (this.bonus === 3 && this.x >= 1 && s >= 290) {
        this.applyBoost(2.5, 1.8, 'Salto longo');
      }

      if (this.bonus === -1 || (s > 65 && s < 106 && this.y < -2)) {
        this.miss('full_wall', 0.15);
      } else if (this.rollOnLanding) {
        this.slide = profile.slideDurationSec;
        this.motion = 'slide';
        this.reward(1.8, 1.1, 'Rolamento', 55);
        this.signal('slide');
      } else {
        this.bankOnGround = true;
      }
      this.rollOnLanding = this.spun = false;
      this.bonus = 0;
    }

    if (this.y < -5) {
      this.dieCause('gap_fall', 'gap', 'Queda entre os telhados');
    }
  }

  private checkCollectibles(course: AraraCourse, s: number) {
    for (let i = 0; i < course.collectibles.length; i++) {
      if (getBit(this.collectedBits, i)) continue;
      const c = course.collectibles[i]!;
      if (Math.abs(s - c.s) > 1.05) continue;
      if (Math.abs(this.x - c.x) > 0.95) continue;
      if (Math.abs(this.y + 0.85 - c.y) > 1.25) continue;

      setBit(this.collectedBits, i);
      this.coins += c.value;
      const flowGain = c.kind === 'flow_orb' ? 100 : 10;
      this.combo.addDirectFlow(flowGain);
      this.flow = this.combo.flowScore;

      if (c.kind === 'flow_orb') {
        this.overdriveCharge += 1;
        if (this.overdriveCharge >= OVERDRIVE_ORB_THRESHOLD && this.overdriveLeft <= 0) {
          this.overdriveCharge = 0;
          this.overdriveLeft = OVERDRIVE_DURATION_SEC;
          this.eventBus.emit('overdrive:start', this.evOverdriveStart);
          this.triggerHitStop(profile.hitStopShieldSec, 'overdrive');
        }
      }

      this.evPickup.kind = c.kind;
      this.evPickup.value = c.value;
      this.evPickup.totalCoins = this.coins;
      this.evPickup.laneIndex = this.x < -1.8 ? 0 : this.x > 1.8 ? 2 : 1;
      this.eventBus.emit('collectible:pickup', this.evPickup);
    }
  }

  private bounce(y: number): void {
    this.y = y;
    this.evVault.obstacleKind = 'bounce_awning';
    this.evVault.onBeat = this.onBeat;
    this.eventBus.emit('player:vault', this.evVault);
    this.jump(14.5, 0, 'Toldo Elástico', 80);
    this.applyBoost(2.0, 1.6, 'Toldo Elástico');
    this.signal('vault');
  }

  private dive(): void {
    this.rollOnLanding = !this.trial?.onBoard && this.vy <= 0 && this.y - this.floor <= 1.45;
    this.vy = -14;
    this.evSlide.isFastFall = true;
    this.eventBus.emit('player:slide', this.evSlide);
  }

  private dropFromRail(): void {
    this.railEndS = 0;
    this.motion = 'jump';
    this.air = 0.05;
    this.vy = -2;
  }

  private collisions(course: AraraCourse, s: number) {
    for (let i = 0; i < course.hazards.length; i++) {
      if (getBit(this.crossedBits, i)) continue;
      const h = course.hazards[i]!;
      const dz = s - h.s;
      const obsKind = propToObstacleKind(h.kind);

      // 1. Grind Rail & Zip Cable (interativos não-letais)
      if (h.kind === 'grind_rail' || h.kind === 'zip_cable') {
        const halfD = h.depth * 0.5;
        if (dz < -halfD || dz > halfD) continue;
        if (this.x < h.left - 0.48 || this.x > h.right + 0.48) continue;
        if (this.trial && !this.trial.canGrind(this)) continue;
        const targetY = this.trial?.railHeight ?? h.y + (h.kind === 'zip_cable' ? 0.65 : 0.72);
        const clearance = this.y - h.y;
        if (this.trial || (clearance >= -0.25 && clearance <= 1.75 && this.vy <= 4)) {
          this.trial?.lockRail(this);
          this.y = targetY;
          this.rollOnLanding = false;
          setBit(this.crossedBits, i);
          this.activeRailKind = h.kind === 'zip_cable' ? 'zip' : 'grind';
          this.motion = this.activeRailKind;
          this.railEndS = this.distance + halfD - dz;
          this.railY = targetY;
          this.railX = (h.left + h.right) * 0.5;
          this.vy = 0;
          const label = this.trial ? 'Grind' : this.activeRailKind === 'zip' ? 'Tirolesa' : 'Corrimão';
          this.reward(2.0, 1.5, label, 65);
          this.signal('slide');
        }
        continue;
      }

      // 2. Bounce Awning (toldo elástico interativo não-letal)
      if (h.kind === 'bounce_awning') {
        const halfD = h.depth * 0.5 + 0.12;
        if (dz < -halfD || dz > halfD) continue;
        if (this.x < h.left - 0.15 || this.x > h.right + 0.15) continue;
        const clearance = this.y - h.y;
        if (clearance >= -0.15 && clearance <= 2.35 && this.vy <= 6) {
          setBit(this.crossedBits, i);
          this.bounce(h.y + 1.85);
        }
        continue;
      }

      // 3. Claraboia. O Speed Vault ativo já foi resolvido em steer().
      if (h.kind === 'vault') {
        const halfD = h.depth * 0.5;
        if (dz < -1.45 || dz > halfD) continue;
        if (this.x < h.left - 0.05 || this.x > h.right + 0.05) continue;
        const clearance = this.y - h.y;
        if (clearance >= 0.78) {
          setBit(this.crossedBits, i);
          continue;
        }
        // Contato passivo sem confirmação na claraboia: soft stumble (NUNCA morte instantânea!)
        if (dz >= -halfD + 0.1 && this.x >= h.left + 0.1 && this.x <= h.right - 0.1) {
          setBit(this.crossedBits, i);
          if (this.overdriveLeft <= 0) {
            if (this.miss('vault_box', 0.12)) return;
          }
        }
        continue;
      }

      // 4. Tank (geometria circular real: core R - 0.14 lethal, anel externo [R - 0.14, R + 0.02] stumble)
      if (h.kind === 'tank') {
        const radius = (h.right - h.left) * 0.5;
        const cx = (h.left + h.right) * 0.5;
        if (dz < -radius - 0.35) continue;
        // Todo choque frontal atravessa a casca antes do núcleo. Só classificar
        // a passagem ao sair do raio evita prêmios e imunidade por um frame.
        if (dz > radius + 0.35) {
          setBit(this.crossedBits, i);
          const gap = this.tankClearance[i]!;
          if (gap <= 0.02) {
            if (this.miss(obsKind, 0.02 - gap)) return;
          } else if (gap <= 0.35) this.registerNearMiss(gap, obsKind);
          continue;
        }
        if (this.y - h.y >= 3.2) continue;
        const gap = Math.hypot(this.x - cx, dz) - radius;
        if (this.overdriveLeft > 0 && gap <= 0.02) {
          setBit(this.crossedBits, i);
        } else if (gap < -0.14) {
          this.dieCause('frontal_collision', obsKind, 'Desvie do reservatório');
          return;
        } else if (gap < this.tankClearance[i]!) this.tankClearance[i] = gap;
        continue;
      }

      // 5. Hurdle (núcleo letal recuado -0.14 X, -0.12 Z, topo 0.90 m; casca externa/ponta até 1.04 m = stumble, > 1.04 m limpo!)
      if (h.kind === 'hurdle') {
        const outerHalfD = h.depth * 0.5 + 0.04;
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
        const inCoreZ = dz >= -(h.depth * 0.5 - 0.12) && dz <= h.depth * 0.5 - 0.12;
        // Se alinhado no núcleo X e baixo, aguarda entrar no núcleo Z visual antes de punir
        if (inCoreX && clearance <= 0.9 && !inCoreZ) {
          continue;
        }
        setBit(this.crossedBits, i);
        if (this.overdriveLeft > 0) continue;
        if (inCoreX && inCoreZ && clearance <= 0.9) {
          this.dieCause('low_obstacle_trip', obsKind, 'Salte a barreira');
          return;
        } else {
          if (this.miss(obsKind, Math.max(0.02, Math.min(0.18, lateralDist)))) return;
        }
        continue;
      }

      // 6. Pipe & Awning (Z alinhado ao visual, vão inferior 1.25 m, topo 2.24 m, postes sólidos 0.14 m)
      const beamHalfD = h.depth * 0.5 - 0.08;
      if (dz < -beamHalfD || dz > beamHalfD) continue;
      if (this.x < h.left - 0.07 || this.x > h.right + 0.07) continue;
      const clearance = this.y - h.y;
      if (clearance >= 2.24) continue;

      setBit(this.crossedBits, i);

      // Postes laterais sólidos (0.14 m nas extremidades) dão soft stumble mesmo deslizando!
      const hitLeftPost = Math.abs(this.x - h.left) <= 0.14;
      const hitRightPost = Math.abs(this.x - h.right) <= 0.14;
      if (hitLeftPost || hitRightPost) {
        if (this.overdriveLeft <= 0) {
          if (this.miss(obsKind, 0.12)) return;
        }
        continue;
      }

      // Toldo de mercado (awning): topo elástico quica, slide embaixo acelera!
      if (h.kind === 'awning' && clearance >= 1.65) {
        this.bounce(h.y + 2.25);
        continue;
      }

      if (this.motion === 'slide' && clearance < 1.25) {
        this.reward(1.5, 1.5, 'Rasteira', 55);
      } else if (this.overdriveLeft > 0) {
        continue;
      } else if (h.kind === 'awning') {
        if (this.miss(obsKind, 0.14)) return;
      } else {
        this.dieCause('overhead_collision', obsKind, 'Deslize sob o cano');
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
    s.modality = 'parkour';
    s.locomotion = this.cause
      ? 'dead'
      : this.motion === 'wall' || this.motion === 'vault' || this.motion === 'grind' || this.motion === 'zip'
        ? 'special'
        : this.motion === 'slide'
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
    s.isInBreather = false;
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
    s.invulnRemainingSec = this.overdriveLeft;
    s.wallRunSide = this.motion === 'wall' ? 'right' : null;
  }

  step(course: AraraCourse, paceMps?: number) {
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

    if ((this.boostLeft -= simDt) <= 0) this.boost = 0;

    if (this.overdriveLeft > 0) {
      this.overdriveLeft -= simDt;
      if (this.overdriveLeft <= 0) {
        this.overdriveLeft = 0;
        this.eventBus.emit('overdrive:end', this.evOverdriveEnd);
      }
    }

    const previousX = this.x;
    this.steer(course, simDt);
    if (this.qte.active) this.qte.update(DT);

    const pace = this.curve.update(
      this.time,
      profile.baseSpeedMps,
      profile.maxSpeedMps,
      this.distance,
    );
    const overdriveBonus = this.overdriveLeft > 0 ? OVERDRIVE_SPEED_BONUS_MPS : 0;
    this.speed = Math.min(
      profile.maxSpeedMps + overdriveBonus,
      (paceMps ?? pace.targetSpeedMps) + this.boost + overdriveBonus,
    );
    const ds = this.speed * simDt;
    this.distance += ds;
    this.localOriginZ += ds;

    const shift = this.floatingOrigin.checkAndRebase(this.localOriginZ, this.eventBus);
    if (shift > 0) {
      this.localOriginZ -= shift;
      this.originOffsetMeters = this.floatingOrigin.getTotalOriginOffsetMeters();
    }

    if (!this.tower && this.distance >= 106) {
      this.tower = this.time + (106 - before) / this.speed;
    }
    if (this.lap !== this.lastLap) {
      if (!this.finish) this.finish = this.time + (LENGTH - before) / this.speed;
      this.lastLap = this.lap;
      this.crossedBits.fill(0);
      this.collectedBits.fill(0);
      this.nearMissBits.fill(0);
      this.qteFlags = 0;
      this.leftMural = false;
      this.tankClearance.fill(Infinity);
    }

    this.time += DT;
    if (!this.trial?.onBoard) this.checkSetpieceQtes(this.local);
    // Consultar o mesmo corte da rampa em que a gravidade vai pousar.
    // A testa de uma rampa avança até alguns centímetros por passo.
    if (
      this.x !== previousX &&
      this.motion !== 'wall' &&
      course.floor(this.x, this.local, this.y + 0.19) === -Infinity &&
      course.floor(this.x, this.local, Infinity) > this.y + 0.19
    ) {
      this.x = previousX;
      this.vx *= 0.25;
    }

    // A aceleração da própria manobra e o tempo dilatado invalidam
    // uma contagem regressiva calculada com a velocidade da entrada.
    if ((this.motion === 'grind' || this.motion === 'zip') && this.distance >= this.railEndS) {
      this.dropFromRail();
    }
    this.trial?.beforeContact(this);
    this.vertical(course, before, this.local, simDt);
    if (!this.cause) {
      this.checkCollectibles(course, this.local);
      this.collisions(course, this.local);
    }
    // Pousar na superfície de um elo ainda faz parte da mesma linha.
    const settle = this.trial?.settle(this) ?? 0;
    if ((settle === 1 || (!settle && this.bankOnGround)) && this.grounded && !this.cause) {
      this.cashInCombo();
    }
    this.bankOnGround = false;
    this.syncSnapshot();
  }
}

const silent = () => {};

// Captura local de comandos da volta 0 para o duelo inicial determinístico.
function recordRival() {
  const athlete = new Athlete(silent);
  const xs = new Float32Array(1800);
  const moves: Action[] = [];
  let n = 0;
  athlete.x = -1.98;
  while (!athlete.finish && !athlete.cause && n < xs.length) {
    const d = athlete.distance;
    const c = athlete.controls;
    c.target = d < 106 ? -1.98 : d < 156 ? 1.15 : d < 194 ? 3.7 : d < 235 ? -2 : 2.8;
    // Pula manualmente no topo das rampas 178 e 280 e desliza no toldo em 75!
    if (d >= 75 && d < 76 && !athlete.slide) {
      c.action = 'slide';
    } else if (d >= 177.2 && d <= 179 && athlete.grounded) {
      c.action = 'jump';
    } else if (d >= 279.5 && d <= 281 && athlete.grounded) {
      c.action = 'jump';
    } else {
      c.action = '';
    }
    xs[n] = c.target;
    moves.push(c.action);
    athlete.step(courseAt(0, 0));
    n++;
  }
  return { xs, moves, finish: athlete.finish };
}

const tape = recordRival();

export class AraraRace {
  readonly player: Athlete;
  readonly rival = new Athlete(silent);
  trainAt = -1;
  result = '';
  margin = 0;
  private tick = 0;
  private behind = false;
  private _seed: number;
  private _duel: boolean;

  constructor(
    seed = 42,
    duel = true,
    readonly signal: Signal = silent,
    readonly trial?: M0bLine,
  ) {
    this._seed = seed;
    this._duel = duel && !trial;
    this.player = new Athlete(signal, undefined, undefined, trial);
    this.rival.x = -1.98;
  }

  get seed(): number {
    return this._seed;
  }

  get duel(): boolean {
    return this._duel;
  }

  /** Reinicia a corrida inteira in-place (zero realocação para retry instantâneo < 1 s). */
  reset(seed = this._seed, duel = this._duel): void {
    this._seed = seed;
    this._duel = duel && !this.trial;
    this.trial?.reset();
    this.trainAt = -1;
    this.result = '';
    this.margin = 0;
    this.tick = 0;
    this.behind = false;
    this.player.reset(0);
    this.rival.reset(-1.98);
  }

  /** IA adaptativa contínua da rival além de 378 m (sem desaparecer da pista). */
  private steerAdaptiveRival(course: AraraCourse): void {
    const b = this.rival;
    const d = b.local;
    const c = b.controls;

    let desiredX = 0;
    let action: Action = '';

    // Rampa/ponte do abismo e saltos de rampa nas voltas seguintes
    if (d >= 50 && d < 88) {
      desiredX = -1.98;
      if (d >= 75 && d < 77 && !b.slide) action = 'slide';
    } else if (d >= 165 && d < 185) {
      desiredX = 2.6;
      if (d >= 177 && d < 179.2 && b.grounded) action = 'jump';
    } else if (d >= 270 && d < 292) {
      desiredX = 2.8;
      if (d >= 279 && d < 281.5 && b.grounded) action = 'jump';
    } else {
      // Desvia proativamente do próximo obstáculo à frente sem alocar
      for (let i = 0; i < course.hazards.length; i++) {
        const h = course.hazards[i]!;
        const ahead = h.s - d;
        if (ahead < -0.5 || ahead > 14) continue;
        if (h.kind === 'hurdle' || h.kind === 'tank' || h.kind === 'pipe' || h.kind === 'awning') {
          if (desiredX >= h.left - 0.6 && desiredX <= h.right + 0.6) {
            desiredX = h.left > -1 ? -2.2 : 2.2;
          }
          if (ahead < 4 && ahead > 0 && h.kind === 'pipe' && !b.slide) {
            action = 'slide';
          } else if (ahead < 3.5 && ahead > 0 && h.kind === 'hurdle' && b.grounded) {
            action = 'jump';
          }
        }
      }
    }

    c.target = desiredX;
    c.action = action;

    // Pace adaptativo suave para manter disputa próxima ao jogador além de 360 m
    const gap = this.player.distance - b.distance;
    const adaptivePace = clamp(
      this.player.speed + clamp(gap * 0.14, -1.2, 1.4),
      profile.baseSpeedMps,
      profile.maxSpeedMps,
    );
    b.step(course, adaptivePace);
  }

  step() {
    const a = this.player;
    const b = this.rival;
    if (a.cause || this.trial?.finished) return;
    if (this.trial) this.trial.ticks++;
    a.step(this.trial?.course ?? courseAt(this._seed, a.lap), this.trial ? 14 : undefined);
    if (this._duel) {
      if (this.tick < tape.xs.length && b.distance < LENGTH + 18) {
        b.controls.target = tape.xs[this.tick] ?? 2.8;
        b.controls.action = tape.moves[this.tick] ?? '';
        b.step(courseAt(this._seed, b.lap));
      } else {
        this.steerAdaptiveRival(courseAt(this._seed, b.lap));
      }
    }
    this.tick++;
    if (this.trainAt < 0 && Math.max(a.distance, b.distance) >= 48) {
      this.trainAt = a.time;
      this.signal('train');
    }
    if (!this.result && this._duel) {
      if (b.distance > a.distance + 0.35) this.behind = true;
      if (this.behind && a.distance > b.distance + 0.35) {
        this.behind = false;
        this.signal('overtake');
      }
    }
    if (a.finish && !this.result) {
      // A fita já conhece a chegada mesmo quando a rival ainda está atrás.
      this.margin = this._duel ? tape.finish - a.finish : 0;
      this.result = !this._duel
        ? 'Percurso completo'
        : Math.abs(this.margin) < 1e-6
          ? 'Empate'
          : this.margin > 0
            ? 'Vitória'
            : '2º lugar';
      this.signal('finish');
    }
  }
}
