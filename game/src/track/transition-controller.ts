/**
 * FLOWSTATE — Controlador determinístico de transição entre biomas/modalidades.
 *
 * Garantias:
 * - Zero imports de `three`, `@capacitor/*` ou APIs de DOM.
 * - Baseado exclusivamente em `dt` (segundos) e distância (`distanceMeters`).
 * - Primeira transição (`parkour → skate`) em <30 s (padrão 25 s).
 * - Ciclo regular de 35–45 s (padrão 40 s) alternando `parkour ↔ skate`.
 * - Pré-aquecimento fatiado ~15 s antes do portal (`1–2 obj/frame` via callback).
 * - Transição coreografada de ~5 s (`CRASH!` / `DROP!`), **nunca letal**.
 * - Janela de timing perfeito emite `transition:perfect`, bônus de Flow e hit-stop 45 ms.
 * - Ao completar: emite `transition:complete` e ativa 1,2 s de invulnerabilidade +
 *   5–8 s de ambientação segura (`safeBreatherRemainingSec`).
 * - Zero alocação por frame no caminho quente (`update`).
 */

import {
  DEFAULT_MOVEMENT_CONTRACT,
  type IEventBus,
  type ModalityId,
  type TransitionOnomatopoeia,
} from '../core/contracts';

/** Fases do ciclo de transição entre biomas/modalidades. */
export type TransitionPhase =
  | 'idle'
  | 'warming_up'
  | 'transitioning'
  | 'breather';

/** Mapeamento canônico de onomatopeia HQ por par de transição. */
export function resolveTransitionOnomatopoeia(
  fromModality: ModalityId,
  toModality: ModalityId,
): TransitionOnomatopoeia {
  if (fromModality === 'parkour' && toModality === 'skate') {
    return 'CRASH!';
  }
  if (fromModality === 'skate' && toModality === 'surf') {
    return 'SPLASH!';
  }
  if (fromModality === 'surf' && toModality === 'snowboard') {
    return 'FREEZE!';
  }
  return 'DROP!';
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

/** Callback de pré-aquecimento fatiado (invocado 1–2 objetos por frame). */
export type WarmupStepCallback = (
  itemsThisFrame: number,
  completedItems: number,
  totalItems: number,
  targetModality: ModalityId,
) => void;

/** Configuração do `BiomeTransitionController`. */
export interface BiomeTransitionConfig {
  /** Modalidade inicial da corrida (padrão `'parkour'`). */
  readonly initialModality: ModalityId;
  /** Sequência cíclica de modalidades (padrão M1: `['parkour', 'skate']`). */
  readonly modalityCycle: readonly ModalityId[];
  /** Instante da primeira transição em segundos (deve ser <30 s; padrão `25`). */
  readonly firstTransitionSec: number;
  /** Intervalo regular entre transições subsequentes em segundos (35–45 s; padrão `40`). */
  readonly cycleIntervalSec: number;
  /** Antecedência do pré-aquecimento fatiado em segundos (padrão `15`). */
  readonly warmupLeadSec: number;
  /** Total de itens/objetos a pré-aquecer antes da transição. */
  readonly warmupTotalItems: number;
  /** Quantidade de objetos pré-aquecidos por frame (1–2). */
  readonly warmupBudgetPerFrame: number;
  /** Duração do chunk coreografado de transição em segundos (padrão `5`). */
  readonly transitionDurationSec: number;
  /** Início normalizado `[0, 1]` da janela de timing perfeito. */
  readonly perfectWindowStart: number;
  /** Fim normalizado `[0, 1]` da janela de timing perfeito. */
  readonly perfectWindowEnd: number;
  /** Bônus de Flow concedido ao acertar timing perfeito. */
  readonly perfectBonusPoints: number;
  /** Duração de hit-stop na transição perfeita em segundos (padrão `0.045`). */
  readonly perfectHitStopSec: number;
  /** Invulnerabilidade pós-transição em segundos (padrão `1.2`). */
  readonly postTransitionInvulnSec: number;
  /** Ambientação segura pós-transição em segundos (5–8 s; padrão `6.0`). */
  readonly safeBreatherDurationSec: number;
}

/** Configuração padrão do M1 (Parkour ↔ Skate). */
export const DEFAULT_BIOME_TRANSITION_CONFIG: BiomeTransitionConfig = {
  initialModality: 'parkour',
  modalityCycle: ['parkour', 'skate'],
  firstTransitionSec: 25,
  cycleIntervalSec: 40,
  warmupLeadSec: 15,
  warmupTotalItems: 24,
  warmupBudgetPerFrame: 2,
  transitionDurationSec: 5.0,
  perfectWindowStart: 0.35,
  perfectWindowEnd: 0.72,
  perfectBonusPoints: 300,
  perfectHitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  postTransitionInvulnSec: DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec,
  safeBreatherDurationSec: 6.0,
};

/** Opções do construtor de `BiomeTransitionController`. */
export interface BiomeTransitionControllerOptions {
  readonly config?: Partial<BiomeTransitionConfig>;
  readonly eventBus?: IEventBus;
  readonly onWarmupStep?: WarmupStepCallback;
}

interface MutableTransitionPreparePayload {
  fromModality: ModalityId;
  toModality: ModalityId;
  leadTimeSec: number;
}

interface MutableTransitionStartPayload {
  transitionId: string;
  fromModality: ModalityId;
  toModality: ModalityId;
  onomatopoeia: TransitionOnomatopoeia;
}

interface MutableTransitionPerfectPayload {
  fromModality: ModalityId;
  toModality: ModalityId;
  bonusPoints: number;
}

interface MutableTransitionCompletePayload {
  transitionId: string;
  fromModality: ModalityId;
  toModality: ModalityId;
  perfect: boolean;
  invulnSec: number;
}

interface MutableHitStopPayload {
  durationSec: number;
  reason: 'perfect_transition';
}

/**
 * Orquestrador determinístico das transições entre modalidades/biomas (M1+).
 * Totalmente desacoplado de cena/Three.js e zero-GC por frame.
 */
export class BiomeTransitionController {
  readonly config: BiomeTransitionConfig;
  private readonly eventBus: IEventBus | null;
  private readonly onWarmupStep: WarmupStepCallback | null;

  private phase: TransitionPhase = 'idle';
  private elapsedSec = 0;
  private distanceMeters = 0;
  private nextTransitionAtSec = 0;
  private cycleIndex = 0;
  private currentModality: ModalityId;
  private targetModality: ModalityId;
  private activeOnomatopoeia: TransitionOnomatopoeia = 'CRASH!';
  private activeTransitionId: string | null = null;
  private transitionElapsedSec = 0;
  private transitionProgress = 0;
  private transitionPerfect = false;
  private completedCount = 0;
  private perfectCount = 0;
  private warmupCompletedItems = 0;
  private warmupEmitted = false;
  private invulnRemainingSec = 0;
  private safeBreatherRemainingSec = 0;

  // Payloads pré-alocados (zero alocação por emissão).
  private readonly evPrepare: MutableTransitionPreparePayload = {
    fromModality: 'parkour',
    toModality: 'skate',
    leadTimeSec: 15,
  };
  private readonly evStart: MutableTransitionStartPayload = {
    transitionId: '',
    fromModality: 'parkour',
    toModality: 'skate',
    onomatopoeia: 'CRASH!',
  };
  private readonly evPerfect: MutableTransitionPerfectPayload = {
    fromModality: 'parkour',
    toModality: 'skate',
    bonusPoints: 300,
  };
  private readonly evComplete: MutableTransitionCompletePayload = {
    transitionId: '',
    fromModality: 'parkour',
    toModality: 'skate',
    perfect: false,
    invulnSec: DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec,
  };
  private readonly evHitStop: MutableHitStopPayload = {
    durationSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
    reason: 'perfect_transition',
  };

  constructor(options: BiomeTransitionControllerOptions = {}) {
    const partial = options.config;
    this.config = {
      initialModality:
        partial?.initialModality ?? DEFAULT_BIOME_TRANSITION_CONFIG.initialModality,
      modalityCycle:
        partial?.modalityCycle ?? DEFAULT_BIOME_TRANSITION_CONFIG.modalityCycle,
      firstTransitionSec:
        partial?.firstTransitionSec ??
        DEFAULT_BIOME_TRANSITION_CONFIG.firstTransitionSec,
      cycleIntervalSec:
        partial?.cycleIntervalSec ??
        DEFAULT_BIOME_TRANSITION_CONFIG.cycleIntervalSec,
      warmupLeadSec:
        partial?.warmupLeadSec ?? DEFAULT_BIOME_TRANSITION_CONFIG.warmupLeadSec,
      warmupTotalItems:
        partial?.warmupTotalItems ??
        DEFAULT_BIOME_TRANSITION_CONFIG.warmupTotalItems,
      warmupBudgetPerFrame: Math.max(
        1,
        Math.min(
          2,
          partial?.warmupBudgetPerFrame ??
            DEFAULT_BIOME_TRANSITION_CONFIG.warmupBudgetPerFrame,
        ),
      ),
      transitionDurationSec:
        partial?.transitionDurationSec ??
        DEFAULT_BIOME_TRANSITION_CONFIG.transitionDurationSec,
      perfectWindowStart:
        partial?.perfectWindowStart ??
        DEFAULT_BIOME_TRANSITION_CONFIG.perfectWindowStart,
      perfectWindowEnd:
        partial?.perfectWindowEnd ??
        DEFAULT_BIOME_TRANSITION_CONFIG.perfectWindowEnd,
      perfectBonusPoints:
        partial?.perfectBonusPoints ??
        DEFAULT_BIOME_TRANSITION_CONFIG.perfectBonusPoints,
      perfectHitStopSec:
        partial?.perfectHitStopSec ??
        DEFAULT_BIOME_TRANSITION_CONFIG.perfectHitStopSec,
      postTransitionInvulnSec:
        partial?.postTransitionInvulnSec ??
        DEFAULT_BIOME_TRANSITION_CONFIG.postTransitionInvulnSec,
      safeBreatherDurationSec:
        partial?.safeBreatherDurationSec ??
        DEFAULT_BIOME_TRANSITION_CONFIG.safeBreatherDurationSec,
    };

    this.eventBus = options.eventBus ?? null;
    this.onWarmupStep = options.onWarmupStep ?? null;
    this.currentModality = this.config.initialModality;
    this.targetModality = this.computeNextModality();
    this.reset();
  }

  /** Reinicia o controlador para o início de uma corrida limpa (zero alocação). */
  reset(): void {
    this.phase = 'idle';
    this.elapsedSec = 0;
    this.distanceMeters = 0;
    this.nextTransitionAtSec = this.config.firstTransitionSec;
    this.cycleIndex = 0;
    const initialIdx = this.config.modalityCycle.indexOf(
      this.config.initialModality,
    );
    if (initialIdx >= 0) {
      this.cycleIndex = initialIdx;
    }
    this.currentModality = this.config.initialModality;
    this.targetModality = this.computeNextModality();
    this.activeOnomatopoeia = resolveTransitionOnomatopoeia(
      this.currentModality,
      this.targetModality,
    );
    this.activeTransitionId = null;
    this.transitionElapsedSec = 0;
    this.transitionProgress = 0;
    this.transitionPerfect = false;
    this.completedCount = 0;
    this.perfectCount = 0;
    this.warmupCompletedItems = 0;
    this.warmupEmitted = false;
    this.invulnRemainingSec = 0;
    this.safeBreatherRemainingSec = 0;
  }

  /**
   * Avança o controlador em `dtSec` (segundos) com a distância acumulada atual.
   * Zero alocação de heap no caminho quente.
   */
  update(dtSec: number, distanceMeters = this.distanceMeters): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return;
    }

    this.elapsedSec += dtSec;
    this.distanceMeters = distanceMeters;

    if (this.invulnRemainingSec > 0) {
      this.invulnRemainingSec -= dtSec;
      if (this.invulnRemainingSec < 0) {
        this.invulnRemainingSec = 0;
      }
    }

    if (this.phase === 'breather') {
      this.safeBreatherRemainingSec -= dtSec;
      if (this.safeBreatherRemainingSec <= 0) {
        this.safeBreatherRemainingSec = 0;
        this.phase = 'idle';
      }
      // Permite já iniciar o pré-aquecimento da próxima transição se estiver dentro da janela.
      this.checkWarmupOrStart();
      return;
    }

    if (this.phase === 'transitioning') {
      this.transitionElapsedSec += dtSec;
      const duration =
        this.config.transitionDurationSec > 0
          ? this.config.transitionDurationSec
          : 5.0;
      const progress = this.transitionElapsedSec / duration;
      this.transitionProgress = progress >= 1 ? 1 : progress < 0 ? 0 : progress;

      if (this.transitionElapsedSec >= duration) {
        this.completeTransition();
      }
      return;
    }

    if (this.phase === 'warming_up') {
      this.stepWarmupSlice();
      if (this.elapsedSec >= this.nextTransitionAtSec) {
        this.startTransition(this.targetModality);
      }
      return;
    }

    // phase === 'idle'
    this.checkWarmupOrStart();
  }

  /** Inicia imediatamente uma transição coreografada (ex.: entrada física em portal). */
  beginTransitionNow(toModality?: ModalityId): void {
    if (this.phase === 'transitioning') {
      return;
    }
    const destination = toModality ?? this.computeNextModality();
    if (!this.warmupEmitted) {
      this.enterWarmup(destination, 0);
    }
    this.startTransition(destination);
  }

  /**
   * Avalia o input do jogador dentro da janela de timing perfeito da transição.
   * Retorna o bônus concedido (`> 0`) se perfeito, ou `0` caso contrário.
   */
  tryTriggerPerfectTiming(): number {
    if (this.phase !== 'transitioning' || this.transitionPerfect) {
      return 0;
    }
    if (!this.isPerfectWindowOpen()) {
      return 0;
    }

    this.transitionPerfect = true;
    this.perfectCount += 1;

    if (this.eventBus !== null) {
      this.evPerfect.fromModality = this.currentModality;
      this.evPerfect.toModality = this.targetModality;
      this.evPerfect.bonusPoints = this.config.perfectBonusPoints;
      this.eventBus.emit('transition:perfect', this.evPerfect);

      this.evHitStop.durationSec = this.config.perfectHitStopSec;
      this.evHitStop.reason = 'perfect_transition';
      this.eventBus.emit('hitstop:trigger', this.evHitStop);
    }

    return this.config.perfectBonusPoints;
  }

  private checkWarmupOrStart(): void {
    const timeToTransition = this.nextTransitionAtSec - this.elapsedSec;
    if (timeToTransition <= 0) {
      if (!this.warmupEmitted) {
        this.enterWarmup(this.computeNextModality(), 0);
      }
      this.startTransition(this.targetModality);
      return;
    }

    if (
      !this.warmupEmitted &&
      timeToTransition <= this.config.warmupLeadSec
    ) {
      this.enterWarmup(this.computeNextModality(), timeToTransition);
    }
  }

  private enterWarmup(toModality: ModalityId, leadTimeSec: number): void {
    this.targetModality = toModality;
    this.activeOnomatopoeia = resolveTransitionOnomatopoeia(
      this.currentModality,
      toModality,
    );
    this.warmupCompletedItems = 0;
    this.warmupEmitted = true;
    if (this.phase !== 'breather') {
      this.phase = 'warming_up';
    }

    if (this.eventBus !== null) {
      this.evPrepare.fromModality = this.currentModality;
      this.evPrepare.toModality = toModality;
      this.evPrepare.leadTimeSec = leadTimeSec;
      this.eventBus.emit('transition:prepare', this.evPrepare);
    }

    this.stepWarmupSlice();
  }

  private stepWarmupSlice(): void {
    if (this.warmupCompletedItems >= this.config.warmupTotalItems) {
      return;
    }
    const remaining = this.config.warmupTotalItems - this.warmupCompletedItems;
    const count =
      remaining < this.config.warmupBudgetPerFrame
        ? remaining
        : this.config.warmupBudgetPerFrame;
    this.warmupCompletedItems += count;
    if (this.onWarmupStep !== null) {
      this.onWarmupStep(
        count,
        this.warmupCompletedItems,
        this.config.warmupTotalItems,
        this.targetModality,
      );
    }
  }

  private startTransition(toModality: ModalityId): void {
    const fromModality = this.currentModality;
    const onomatopoeia = resolveTransitionOnomatopoeia(fromModality, toModality);
    const id = resolveTransitionId(fromModality, toModality);

    this.phase = 'transitioning';
    this.targetModality = toModality;
    this.activeOnomatopoeia = onomatopoeia;
    this.activeTransitionId = id;
    this.transitionElapsedSec = 0;
    this.transitionProgress = 0;
    this.transitionPerfect = false;

    if (this.eventBus !== null) {
      this.evStart.transitionId = id;
      this.evStart.fromModality = fromModality;
      this.evStart.toModality = toModality;
      this.evStart.onomatopoeia = onomatopoeia;
      this.eventBus.emit('transition:start', this.evStart);
    }
  }

  private completeTransition(): void {
    const fromModality = this.currentModality;
    const toModality = this.targetModality;
    const id = this.activeTransitionId ?? resolveTransitionId(fromModality, toModality);
    const wasPerfect = this.transitionPerfect;

    this.currentModality = toModality;
    const nextIdx = this.config.modalityCycle.indexOf(toModality);
    if (nextIdx >= 0) {
      this.cycleIndex = nextIdx;
    }
    this.targetModality = this.computeNextModality();

    this.completedCount += 1;
    this.activeTransitionId = null;
    this.transitionElapsedSec = 0;
    this.transitionProgress = 0;
    this.transitionPerfect = false;
    this.warmupEmitted = false;
    this.warmupCompletedItems = 0;

    this.invulnRemainingSec = this.config.postTransitionInvulnSec;
    this.safeBreatherRemainingSec = this.config.safeBreatherDurationSec;
    this.phase = 'breather';
    this.nextTransitionAtSec = this.elapsedSec + this.config.cycleIntervalSec;

    if (this.eventBus !== null) {
      this.evComplete.transitionId = id;
      this.evComplete.fromModality = fromModality;
      this.evComplete.toModality = toModality;
      this.evComplete.perfect = wasPerfect;
      this.evComplete.invulnSec = this.config.postTransitionInvulnSec;
      this.eventBus.emit('transition:complete', this.evComplete);
    }
  }

  private computeNextModality(): ModalityId {
    const cycle = this.config.modalityCycle;
    if (cycle.length === 0) {
      return this.currentModality;
    }
    const nextIdx = (this.cycleIndex + 1) % cycle.length;
    return cycle[nextIdx] ?? this.currentModality;
  }

  /** Indica se a transição está ativa (nunca letal) ou em invulnerabilidade pós-transição. */
  isSafeFromDeath(): boolean {
    return this.phase === 'transitioning' || this.invulnRemainingSec > 0;
  }

  /** Indica se a janela de timing perfeito está aberta neste instante. */
  isPerfectWindowOpen(): boolean {
    return (
      this.phase === 'transitioning' &&
      !this.transitionPerfect &&
      this.transitionProgress >= this.config.perfectWindowStart &&
      this.transitionProgress <= this.config.perfectWindowEnd
    );
  }

  isWarmupComplete(): boolean {
    return this.warmupCompletedItems >= this.config.warmupTotalItems;
  }

  getPhase(): TransitionPhase {
    return this.phase;
  }

  getCurrentModality(): ModalityId {
    return this.currentModality;
  }

  getTargetModality(): ModalityId {
    return this.targetModality;
  }

  getActiveOnomatopoeia(): TransitionOnomatopoeia {
    return this.activeOnomatopoeia;
  }

  getActiveTransitionId(): string | null {
    return this.activeTransitionId;
  }

  getTransitionProgress(): number {
    return this.transitionProgress;
  }

  getInvulnRemainingSec(): number {
    return this.invulnRemainingSec;
  }

  getSafeBreatherRemainingSec(): number {
    return this.safeBreatherRemainingSec;
  }

  getWarmupCompletedItems(): number {
    return this.warmupCompletedItems;
  }

  getNextTransitionAtSec(): number {
    return this.nextTransitionAtSec;
  }

  getCompletedCount(): number {
    return this.completedCount;
  }

  getPerfectCount(): number {
    return this.perfectCount;
  }

  getElapsedSec(): number {
    return this.elapsedSec;
  }

  getDistanceMeters(): number {
    return this.distanceMeters;
  }
}

/** Cria uma nova instância de `BiomeTransitionController`. */
export function createBiomeTransitionController(
  options: BiomeTransitionControllerOptions = {},
): BiomeTransitionController {
  return new BiomeTransitionController(options);
}
