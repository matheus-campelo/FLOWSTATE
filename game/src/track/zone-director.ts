/**
 * FLOWSTATE — ZoneDirector (M1/M2, Zero-GC, ADR 0001).
 *
 * Gerencia o ciclo multi-zona (`parkour -> skate -> surf -> snowboard -> parkour`,
 * com `parkour <-> skate` ativo no M1 e extensibilidade limpa para M2):
 * - Pré-aquecimento (`shouldPrewarmNextZone`) ~15 s antes do portal (ciclo ~60 s ou
 *   `zoneLengthMeters` / gatilho manual de debug).
 * - Preserva sistemas que colidem: velocidade (`carriedSpeedMps`) e `ComboChain`
 *   aberta (`chainCount`, `multiplier`, `pendingFlow`, `flowScore`) atravessam a transição.
 * - QTE não-letal na transição (`"CRASH!"` para `Parkour -> Skate`):
 *   - Erro/timeout: rota segura na rampa (`bonus = 0`, `locomotion !== 'dead'`).
 *   - Acerto: `45 ms` hit-stop, explosão de Flow, estende combo e lança no corrimão alto.
 * - Garante `1.2 s` de invulnerabilidade pós-transição + `5–8 s` de ambientação segura.
 */

import type { ComboChain } from '../core/combo-chain';
import {
  DEFAULT_MOVEMENT_CONTRACT,
  MODALITY_IDS,
  type GameEventMap,
  type GestureType,
  type IEventBus,
  type ModalityId,
  type TransitionOnomatopoeia,
} from '../core/contracts';
import { EventBus } from '../core/event-bus';
import {
  KineticQte,
  getTransitionQtePreset,
  type QteOutcome,
} from '../core/kinetic-qte';
import type { Athlete } from '../modes/parkour/arara-race';
import type { SkateAthlete } from '../modes/skate/skate-race';
import type { SnowboardAthlete } from '../modes/snowboard/snowboard-race';
import type { SurfAthlete } from '../modes/surf/surf-race';

export type ZoneCyclePhase =
  | 'running'
  | 'prewarm'
  | 'transition_qte'
  | 'post_transition_intro';

export type ZoneTransitionRoute =
  | 'high_grind_rail'
  | 'safe_skate_ramp'
  | 'shortcut_boost'
  | 'safe_standard';

export interface ZoneDirectorConfig {
  /** Modalidades habilitadas em ordem cíclica (M2: 4 zonas `parkour -> skate -> surf -> snowboard`). */
  readonly enabledModalities?: readonly ModalityId[];
  /** Duração nominal de cada zona em segundos (padrão ~60 s). */
  readonly zoneDurationSec?: number;
  /** Antecedência do sinal de pré-aquecimento em segundos (padrão ~15 s). */
  readonly prewarmLeadSec?: number;
  /** Comprimento opcional da zona em metros (`> 0` ativa gatilho também por distância). */
  readonly zoneLengthMeters?: number;
  /** Invulnerabilidade pós-transição em segundos (padrão 1.2 s). */
  readonly postTransitionInvulnSec?: number;
  /** Ambientação segura pós-transição em segundos (5–8 s, padrão 6.0 s). */
  readonly safeIntroSec?: number;
  readonly eventBus?: IEventBus;
  readonly combo?: ComboChain;
  readonly qte?: KineticQte;
}

export interface ZoneTransitionOutcome {
  readonly resolved: boolean;
  readonly transitionId: string;
  readonly fromModality: ModalityId;
  readonly toModality: ModalityId;
  readonly onomatopoeia: TransitionOnomatopoeia;
  readonly qteOutcome: QteOutcome;
  readonly route: ZoneTransitionRoute;
  readonly launchOntoHighRail: boolean;
  readonly shortcutBoost: boolean;
  readonly shouldKill: false;
  readonly hitStopSec: number;
  readonly bonusFlow: number;
  readonly carriedSpeedMps: number;
  readonly invulnSec: number;
  readonly safeIntroSec: number;
}

type MutablePayload<K extends keyof GameEventMap> = {
  -readonly [P in keyof GameEventMap[K]]: GameEventMap[K][P];
};

const DEFAULT_MODALITIES: readonly ModalityId[] = [
  'parkour',
  'skate',
  'surf',
  'snowboard',
];
const DEFAULT_ZONE_DURATION_SEC = 60;
const DEFAULT_PREWARM_LEAD_SEC = 15;
const DEFAULT_SAFE_INTRO_SEC = 6.0;
const DEFAULT_OVERDRIVE_DURATION_SEC = 5.0;
const DEFAULT_OVERDRIVE_SPEED_BONUS_MPS = 3.0;
const DEFAULT_OVERDRIVE_FOV_PULSE_DEG = 5.0;
const OVERDRIVE_EXPIRY_WARNING_SEC = 1.2;

const TRANSITION_IDS: Readonly<Record<ModalityId, Readonly<Record<ModalityId, string>>>> = {
  parkour: {
    parkour: 'tx_parkour_parkour',
    skate: 'tx_parkour_skate',
    surf: 'tx_parkour_surf',
    snowboard: 'tx_parkour_snowboard',
  },
  skate: {
    parkour: 'tx_skate_parkour',
    skate: 'tx_skate_skate',
    surf: 'tx_skate_surf',
    snowboard: 'tx_skate_snowboard',
  },
  surf: {
    parkour: 'tx_surf_parkour',
    skate: 'tx_surf_skate',
    surf: 'tx_surf_surf',
    snowboard: 'tx_surf_snowboard',
  },
  snowboard: {
    parkour: 'tx_snowboard_parkour',
    skate: 'tx_snowboard_skate',
    surf: 'tx_snowboard_surf',
    snowboard: 'tx_snowboard_snowboard',
  },
};

export function getTransitionOnomatopoeia(
  fromModality: ModalityId,
  toModality: ModalityId,
): TransitionOnomatopoeia {
  if (fromModality === 'parkour' && toModality === 'skate') return 'CRASH!';
  if (fromModality === 'skate' && toModality === 'surf') return 'SPLASH!';
  if (fromModality === 'surf' && toModality === 'snowboard') return 'FREEZE!';
  if (fromModality === 'snowboard' && toModality === 'parkour') return 'DROP!';
  if (toModality === 'skate') return 'CRASH!';
  if (toModality === 'surf') return 'SPLASH!';
  if (toModality === 'snowboard') return 'FREEZE!';
  return 'DROP!';
}

export class ZoneDirector {
  readonly zoneDurationSec: number;
  readonly prewarmLeadSec: number;
  readonly zoneLengthMeters: number;
  readonly postTransitionInvulnSec: number;
  readonly safeIntroSec: number;
  readonly eventBus: IEventBus;
  readonly qte: KineticQte;

  private combo: ComboChain | undefined;
  private readonly enabledModalities: ModalityId[] = [];
  private modalityIndex = 0;

  private _phase: ZoneCyclePhase = 'running';
  private _zoneElapsedSec = 0;
  private _zoneDistanceMeters = 0;
  private _prewarmEmitted = false;
  private _transitionsCompleted = 0;
  private _perfectTransitions = 0;
  private _invulnRemainingSec = 0;
  private _safeIntroRemainingSec = 0;
  private _carriedSpeedMps = 0;
  private _activeTransitionId: string | null = null;
  private _pendingFrom: ModalityId = 'parkour';
  private _pendingTo: ModalityId = 'skate';
  private _pendingOnomatopoeia: TransitionOnomatopoeia = 'CRASH!';
  private _visitedMask = 1; // bit 0 = parkour
  private _overdriveRemainingSec = 0;
  private _overdriveDurationSec = DEFAULT_OVERDRIVE_DURATION_SEC;
  private _overdriveSpeedBonusMps = DEFAULT_OVERDRIVE_SPEED_BONUS_MPS;
  private _overdriveFovPulseDeg = DEFAULT_OVERDRIVE_FOV_PULSE_DEG;

  private readonly evPrepare: MutablePayload<'transition:prepare'> = {
    fromModality: 'parkour',
    toModality: 'skate',
    leadTimeSec: DEFAULT_PREWARM_LEAD_SEC,
  };
  private readonly evStart: MutablePayload<'transition:start'> = {
    transitionId: 'tx_parkour_skate',
    fromModality: 'parkour',
    toModality: 'skate',
    onomatopoeia: 'CRASH!',
  };
  private readonly evComplete: MutablePayload<'transition:complete'> = {
    transitionId: 'tx_parkour_skate',
    fromModality: 'parkour',
    toModality: 'skate',
    perfect: false,
    invulnSec: DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec,
  };
  private readonly evOverdriveStart: MutablePayload<'overdrive:start'> = {
    durationSec: DEFAULT_OVERDRIVE_DURATION_SEC,
    speedBonusMps: DEFAULT_OVERDRIVE_SPEED_BONUS_MPS,
  };
  private readonly evOverdriveEnd: MutablePayload<'overdrive:end'> = {
    totalDurationSec: DEFAULT_OVERDRIVE_DURATION_SEC,
  };

  private readonly outcome = {
    resolved: false,
    transitionId: '',
    fromModality: 'parkour' as ModalityId,
    toModality: 'skate' as ModalityId,
    onomatopoeia: 'CRASH!' as TransitionOnomatopoeia,
    qteOutcome: 'none' as QteOutcome,
    route: 'safe_standard' as ZoneTransitionRoute,
    launchOntoHighRail: false,
    shortcutBoost: false,
    shouldKill: false as const,
    hitStopSec: 0,
    bonusFlow: 0,
    carriedSpeedMps: 0,
    invulnSec: DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec as number,
    safeIntroSec: DEFAULT_SAFE_INTRO_SEC as number,
  };

  constructor(config: ZoneDirectorConfig = {}) {
    this.zoneDurationSec =
      config.zoneDurationSec !== undefined && config.zoneDurationSec > 0
        ? config.zoneDurationSec
        : DEFAULT_ZONE_DURATION_SEC;
    this.prewarmLeadSec =
      config.prewarmLeadSec !== undefined && config.prewarmLeadSec >= 0
        ? config.prewarmLeadSec
        : DEFAULT_PREWARM_LEAD_SEC;
    this.zoneLengthMeters =
      config.zoneLengthMeters !== undefined && config.zoneLengthMeters > 0
        ? config.zoneLengthMeters
        : 0;
    this.postTransitionInvulnSec =
      config.postTransitionInvulnSec !== undefined && config.postTransitionInvulnSec > 0
        ? config.postTransitionInvulnSec
        : DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec;
    this.safeIntroSec =
      config.safeIntroSec !== undefined && config.safeIntroSec >= 5 && config.safeIntroSec <= 8
        ? config.safeIntroSec
        : DEFAULT_SAFE_INTRO_SEC;

    this.eventBus = config.eventBus ?? new EventBus();
    this.combo = config.combo;
    this.qte = config.qte ?? new KineticQte(this.eventBus);

    this.setEnabledModalities(config.enabledModalities ?? DEFAULT_MODALITIES);
    this.reset();
  }

  get currentModality(): ModalityId {
    return this.enabledModalities[this.modalityIndex] ?? 'parkour';
  }

  get nextModality(): ModalityId {
    const len = this.enabledModalities.length;
    if (len <= 1) return this.currentModality;
    return this.enabledModalities[(this.modalityIndex + 1) % len] ?? 'skate';
  }

  get phase(): ZoneCyclePhase {
    return this._phase;
  }

  get zoneElapsedSec(): number {
    return this._zoneElapsedSec;
  }

  get zoneDistanceMeters(): number {
    return this._zoneDistanceMeters;
  }

  get transitionsCompleted(): number {
    return this._transitionsCompleted;
  }

  get perfectTransitions(): number {
    return this._perfectTransitions;
  }

  get invulnRemainingSec(): number {
    return this._invulnRemainingSec;
  }

  get safeIntroRemainingSec(): number {
    return this._safeIntroRemainingSec;
  }

  get isInSafeIntro(): boolean {
    return this._safeIntroRemainingSec > 0;
  }

  get isInvulnerable(): boolean {
    return this._invulnRemainingSec > 0 || this._overdriveRemainingSec > 0;
  }

  get overdriveRemainingSec(): number {
    return this._overdriveRemainingSec;
  }

  get isOverdriveActive(): boolean {
    return this._overdriveRemainingSec > 0;
  }

  get isOverdriveExpiring(): boolean {
    return (
      this._overdriveRemainingSec > 0 &&
      this._overdriveRemainingSec <= OVERDRIVE_EXPIRY_WARNING_SEC
    );
  }

  get overdriveSpeedBonusMps(): number {
    return this._overdriveRemainingSec > 0 ? this._overdriveSpeedBonusMps : 0;
  }

  get overdriveFovPulseDeg(): number {
    return this._overdriveRemainingSec > 0 ? this._overdriveFovPulseDeg : 0;
  }

  get carriedSpeedMps(): number {
    return this._carriedSpeedMps;
  }

  get activeTransitionId(): string | null {
    return this._activeTransitionId;
  }

  get lastOutcome(): ZoneTransitionOutcome {
    return this.outcome;
  }

  /** Configura a lista cíclica de modalidades ativas (ex.: M2 habilita as 4 zonas). */
  setEnabledModalities(modalities: readonly ModalityId[]): void {
    this.enabledModalities.length = 0;
    if (modalities.length === 0) {
      this.enabledModalities.push('parkour', 'skate');
    } else {
      for (let i = 0; i < modalities.length; i += 1) {
        const m = modalities[i];
        if (m !== undefined) {
          this.enabledModalities.push(m);
        }
      }
    }
    this.modalityIndex = 0;
  }

  /** Atualiza a referência da `ComboChain` compartilhada para carry-over. */
  attachComboChain(combo: ComboChain): void {
    this.combo = combo;
  }

  /** Verifica se a modalidade informada já foi visitada na corrida atual. */
  hasVisitedModality(modality: ModalityId): boolean {
    for (let i = 0; i < MODALITY_IDS.length; i += 1) {
      if (MODALITY_IDS[i] === modality) {
        return (this._visitedMask & (1 << i)) !== 0;
      }
    }
    return false;
  }

  /**
   * Sinal determinístico de pré-aquecimento da próxima zona (~15 s antes do portal).
   * Pode ser consultado diretamente por render/streaming com `distanceInZoneSec`.
   */
  shouldPrewarmNextZone(distanceInZoneSec: number, speedMps = 0): boolean {
    if (this._phase === 'transition_qte') return true;
    const prewarmThresholdSec = Math.max(0, this.zoneDurationSec - this.prewarmLeadSec);
    if (distanceInZoneSec >= prewarmThresholdSec) {
      return true;
    }
    if (this.zoneLengthMeters > 0 && speedMps > 0) {
      const remainingMeters = this.zoneLengthMeters - this._zoneDistanceMeters;
      if (remainingMeters <= speedMps * this.prewarmLeadSec) {
        return true;
      }
    }
    return false;
  }

  /**
   * Dispara imediatamente o QTE não-letal da transição para a próxima zona
   * (usado ao cruzar o portal ou via gatilho de debug).
   */
  triggerTransition(currentSpeedMps = 17, combo?: ComboChain): boolean {
    if (this._phase === 'transition_qte' || this.enabledModalities.length <= 1) {
      return false;
    }
    if (combo !== undefined) {
      this.combo = combo;
    }

    const from = this.currentModality;
    const to = this.nextModality;
    const onomatopoeia = getTransitionOnomatopoeia(from, to);
    const txId = TRANSITION_IDS[from][to];

    this._pendingFrom = from;
    this._pendingTo = to;
    this._pendingOnomatopoeia = onomatopoeia;
    this._activeTransitionId = txId;
    this._carriedSpeedMps = currentSpeedMps > 0 ? currentSpeedMps : 17;
    this._phase = 'transition_qte';

    this.evStart.transitionId = txId;
    this.evStart.fromModality = from;
    this.evStart.toModality = to;
    this.evStart.onomatopoeia = onomatopoeia;
    this.eventBus.emit('transition:start', this.evStart);

    const preset = getTransitionQtePreset(onomatopoeia);
    this.qte.trigger(preset);
    this.outcome.resolved = false;
    return true;
  }

  /** Submete gesto do jogador para o QTE de transição ativo (nunca mata em erro). */
  submitQteGesture(gesture: GestureType, onBeat = false): ZoneTransitionOutcome {
    if (this._phase !== 'transition_qte' || !this.qte.active) {
      this.outcome.resolved = false;
      this.outcome.qteOutcome = 'none';
      return this.outcome;
    }

    const res = this.qte.submitGesture(gesture, this.combo, onBeat);
    if (!res.resolved) {
      this.outcome.resolved = false;
      this.outcome.qteOutcome = 'none';
      return this.outcome;
    }

    return this.finalizeTransition(
      res.outcome === 'hit' ? 'hit' : 'missed',
      res.hitStopSec,
      res.bonusFlow,
      res.bonusSpeedMps,
    );
  }

  /**
   * Avança o relógio da zona e gerencia pré-aquecimento, portal, timeout do QTE
   * (não-letal) e contadores pós-transição sem alocar memória.
   */
  update(
    dtSec: number,
    distanceDeltaMeters: number,
    currentSpeedMps: number,
    combo?: ComboChain,
    onBeat = false,
  ): ZoneTransitionOutcome {
    if (combo !== undefined) {
      this.combo = combo;
    }
    this.outcome.resolved = false;

    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return this.outcome;
    }

    this._carriedSpeedMps =
      currentSpeedMps > 0 ? currentSpeedMps : this._carriedSpeedMps;

    if (this._invulnRemainingSec > 0) {
      this._invulnRemainingSec = Math.max(0, this._invulnRemainingSec - dtSec);
    }
    this.updateOverdrive(dtSec);
    if (this._safeIntroRemainingSec > 0) {
      this._safeIntroRemainingSec = Math.max(0, this._safeIntroRemainingSec - dtSec);
      if (this._safeIntroRemainingSec === 0 && this._phase === 'post_transition_intro') {
        this._phase = 'running';
      }
    }

    if (this._phase === 'transition_qte') {
      const qteRes = this.qte.update(dtSec);
      if (qteRes.resolved) {
        return this.finalizeTransition(
          'timeout',
          0,
          0,
          0,
        );
      }
      void onBeat;
      return this.outcome;
    }

    this._zoneElapsedSec += dtSec;
    if (distanceDeltaMeters > 0) {
      this._zoneDistanceMeters += distanceDeltaMeters;
    }

    // Pré-aquecimento ~15 s antes do portal
    if (!this._prewarmEmitted && this.shouldPrewarmNextZone(this._zoneElapsedSec, currentSpeedMps)) {
      this._prewarmEmitted = true;
      if (this._phase === 'running') {
        this._phase = 'prewarm';
      }
      this.evPrepare.fromModality = this.currentModality;
      this.evPrepare.toModality = this.nextModality;
      this.evPrepare.leadTimeSec = Math.max(0, this.zoneDurationSec - this._zoneElapsedSec);
      this.eventBus.emit('transition:prepare', this.evPrepare);
    }

    // Gatilho do portal por tempo de zona ou comprimento configurado
    const reachedTime = this._zoneElapsedSec >= this.zoneDurationSec;
    const reachedLength =
      this.zoneLengthMeters > 0 && this._zoneDistanceMeters >= this.zoneLengthMeters;

    if (reachedTime || reachedLength) {
      this.triggerTransition(currentSpeedMps, this.combo);
    }

    return this.outcome;
  }

  /** Dispara um pico de poder Overdrive raro (invulnerabilidade + velocidade + FOV + telégrafo de expiração). */
  activateOverdrive(
    durationSec = DEFAULT_OVERDRIVE_DURATION_SEC,
    speedBonusMps = DEFAULT_OVERDRIVE_SPEED_BONUS_MPS,
    fovPulseDeg = DEFAULT_OVERDRIVE_FOV_PULSE_DEG,
  ): boolean {
    if (durationSec <= 0) return false;
    this._overdriveDurationSec = durationSec;
    this._overdriveRemainingSec = durationSec;
    this._overdriveSpeedBonusMps = speedBonusMps;
    this._overdriveFovPulseDeg = fovPulseDeg;
    this.evOverdriveStart.durationSec = durationSec;
    this.evOverdriveStart.speedBonusMps = speedBonusMps;
    this.eventBus.emit('overdrive:start', this.evOverdriveStart);
    return true;
  }

  /** Atualiza o temporizador de Overdrive sem alocar memória. */
  updateOverdrive(dtSec: number): void {
    if (this._overdriveRemainingSec <= 0 || dtSec <= 0) return;
    this._overdriveRemainingSec = Math.max(0, this._overdriveRemainingSec - dtSec);
    if (this._overdriveRemainingSec === 0) {
      this.evOverdriveEnd.totalDurationSec = this._overdriveDurationSec;
      this.eventBus.emit('overdrive:end', this.evOverdriveEnd);
    }
  }

  /** Aplica o estado pós-transição diretamente no `SkateAthlete` (carry-over). */
  applyCarryOverToSkate(athlete: SkateAthlete, combo?: ComboChain): void {
    const out = this.outcome;
    athlete.enterFromTransition({
      speedMps: out.carriedSpeedMps > 0 ? out.carriedSpeedMps : this._carriedSpeedMps,
      launchOntoHighRail: out.launchOntoHighRail,
      invulnSec:
        this._invulnRemainingSec > 0
          ? this._invulnRemainingSec
          : this.postTransitionInvulnSec,
      secondsSinceTransition: 0,
      ...(combo !== undefined
        ? { preserveCombo: combo }
        : this.combo !== undefined
          ? { preserveCombo: this.combo }
          : {}),
    });
  }

  /** Aplica o estado pós-transição diretamente no `SurfAthlete` ("SPLASH!" carry-over). */
  applyCarryOverToSurf(athlete: SurfAthlete, combo?: ComboChain): void {
    const out = this.outcome;
    athlete.enterFromTransition({
      speedMps: out.carriedSpeedMps > 0 ? out.carriedSpeedMps : this._carriedSpeedMps,
      shortcutBoost: out.shortcutBoost,
      invulnSec:
        this._invulnRemainingSec > 0
          ? this._invulnRemainingSec
          : this.postTransitionInvulnSec,
      secondsSinceTransition: 0,
      ...(combo !== undefined
        ? { preserveCombo: combo }
        : this.combo !== undefined
          ? { preserveCombo: this.combo }
          : {}),
    });
  }

  /** Aplica o estado pós-transição diretamente no `SnowboardAthlete` ("FREEZE!" carry-over). */
  applyCarryOverToSnowboard(athlete: SnowboardAthlete, combo?: ComboChain): void {
    const out = this.outcome;
    athlete.enterFromTransition({
      speedMps: out.carriedSpeedMps > 0 ? out.carriedSpeedMps : this._carriedSpeedMps,
      shortcutBoost: out.shortcutBoost,
      invulnSec:
        this._invulnRemainingSec > 0
          ? this._invulnRemainingSec
          : this.postTransitionInvulnSec,
      secondsSinceTransition: 0,
      ...(combo !== undefined
        ? { preserveCombo: combo }
        : this.combo !== undefined
          ? { preserveCombo: this.combo }
          : {}),
    });
  }

  /** Aplica o estado pós-transição diretamente no `Athlete` de Parkour ("DROP!" carry-over). */
  applyCarryOverToParkour(athlete: Athlete, combo?: ComboChain): void {
    const out = this.outcome;
    const carryCombo = combo ?? this.combo;
    const incomingSpeed = out.carriedSpeedMps > 0 ? out.carriedSpeedMps : this._carriedSpeedMps;
    const invuln =
      this._invulnRemainingSec > 0
        ? this._invulnRemainingSec
        : this.postTransitionInvulnSec;
    const prevCoins = athlete.coins;
    const prevTime = athlete.time;

    athlete.reset(0);
    athlete.coins = prevCoins;
    athlete.time = prevTime;
    athlete.speed = incomingSpeed > 0 ? Math.min(24, Math.max(14, incomingSpeed)) : 14;
    athlete.overdriveLeft = Math.max(athlete.overdriveLeft, invuln);

    if (carryCombo !== undefined && carryCombo !== athlete.combo) {
      athlete.combo.flowScore = carryCombo.flowScore;
      athlete.combo.pendingFlow = carryCombo.pendingFlow;
      athlete.combo.chainCount = carryCombo.chainCount;
      athlete.combo.maxChainCount = carryCombo.maxChainCount;
      athlete.combo.styleRank = carryCombo.styleRank;
      athlete.combo.multiplier = carryCombo.multiplier;
      athlete.combo.lastTrickName = carryCombo.lastTrickName;
    }
    athlete.flow = athlete.combo.flowScore;
    if (out.shortcutBoost) {
      athlete.y = 2.0;
      athlete.vy = 2.5;
      athlete.boost = 2.4;
      athlete.boostLeft = 1.6;
      athlete.lastMove = 'DROP! Rooftop Boost';
    }
  }

  private finalizeTransition(
    qteOutcome: 'hit' | 'missed' | 'timeout',
    hitStopSec: number,
    bonusFlow: number,
    bonusSpeedMps: number,
  ): ZoneTransitionOutcome {
    const isHit = qteOutcome === 'hit';
    const from = this._pendingFrom;
    const to = this._pendingTo;
    const txId = this._activeTransitionId ?? TRANSITION_IDS[from][to];

    // Avança para a próxima zona preservando velocidade e ComboChain aberta!
    const len = this.enabledModalities.length;
    if (len > 1) {
      this.modalityIndex = (this.modalityIndex + 1) % len;
    }
    for (let i = 0; i < MODALITY_IDS.length; i += 1) {
      if (MODALITY_IDS[i] === to) {
        this._visitedMask |= 1 << i;
        break;
      }
    }

    this._transitionsCompleted += 1;
    if (isHit) {
      this._perfectTransitions += 1;
      this._carriedSpeedMps += bonusSpeedMps;
    }

    this._zoneElapsedSec = 0;
    this._zoneDistanceMeters = 0;
    this._prewarmEmitted = false;
    this._activeTransitionId = null;
    this._invulnRemainingSec = this.postTransitionInvulnSec;
    this._safeIntroRemainingSec = this.safeIntroSec;
    this._phase = 'post_transition_intro';

    const route: ZoneTransitionRoute =
      to === 'skate'
        ? isHit
          ? 'high_grind_rail'
          : 'safe_skate_ramp'
        : isHit
          ? 'shortcut_boost'
          : 'safe_standard';

    const out = this.outcome;
    out.resolved = true;
    out.transitionId = txId;
    out.fromModality = from;
    out.toModality = to;
    out.onomatopoeia = this._pendingOnomatopoeia;
    out.qteOutcome = qteOutcome;
    out.route = route;
    out.launchOntoHighRail = to === 'skate' && isHit;
    out.shortcutBoost = isHit;
    out.hitStopSec = isHit ? hitStopSec : 0;
    out.bonusFlow = isHit ? bonusFlow : 0;
    out.carriedSpeedMps = this._carriedSpeedMps;
    out.invulnSec = this._invulnRemainingSec;
    out.safeIntroSec = this._safeIntroRemainingSec;

    this.evComplete.transitionId = txId;
    this.evComplete.fromModality = from;
    this.evComplete.toModality = to;
    this.evComplete.perfect = isHit;
    this.evComplete.invulnSec = this._invulnRemainingSec;
    this.eventBus.emit('transition:complete', this.evComplete);

    return out;
  }

  /** Reinicia o estado da máquina de zonas in-place (zero alocação). */
  reset(): void {
    this.modalityIndex = 0;
    this._phase = 'running';
    this._zoneElapsedSec = 0;
    this._zoneDistanceMeters = 0;
    this._prewarmEmitted = false;
    this._transitionsCompleted = 0;
    this._perfectTransitions = 0;
    this._invulnRemainingSec = 0;
    this._safeIntroRemainingSec = 0;
    this._carriedSpeedMps = 0;
    this._activeTransitionId = null;
    this._pendingFrom = this.currentModality;
    this._pendingTo = this.nextModality;
    this._pendingOnomatopoeia = getTransitionOnomatopoeia(this._pendingFrom, this._pendingTo);
    this._visitedMask = 1;
    this._overdriveRemainingSec = 0;
    this._overdriveDurationSec = DEFAULT_OVERDRIVE_DURATION_SEC;
    this._overdriveSpeedBonusMps = DEFAULT_OVERDRIVE_SPEED_BONUS_MPS;
    this._overdriveFovPulseDeg = DEFAULT_OVERDRIVE_FOV_PULSE_DEG;
    this.qte.reset();

    this.outcome.resolved = false;
    this.outcome.transitionId = '';
    this.outcome.fromModality = this._pendingFrom;
    this.outcome.toModality = this._pendingTo;
    this.outcome.onomatopoeia = this._pendingOnomatopoeia;
    this.outcome.qteOutcome = 'none';
    this.outcome.route = 'safe_standard';
    this.outcome.launchOntoHighRail = false;
    this.outcome.shortcutBoost = false;
    this.outcome.hitStopSec = 0;
    this.outcome.bonusFlow = 0;
    this.outcome.carriedSpeedMps = 0;
    this.outcome.invulnSec = this.postTransitionInvulnSec;
    this.outcome.safeIntroSec = this.safeIntroSec;
  }
}

export function createZoneDirector(config: ZoneDirectorConfig = {}): ZoneDirector {
  return new ZoneDirector(config);
}
