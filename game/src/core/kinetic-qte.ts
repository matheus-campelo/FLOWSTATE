/**
 * FLOWSTATE — Máquina de estados de QTE Cinético Não-Letal (Zero-GC).
 *
 * Regras de ouro:
 * - Acionar, errar ou expirar um QTE NUNCA mata o jogador (`shouldKill` é sempre `false`).
 * - Falha/timeout roteia para a linha padrão segura (`bonus = 0`).
 * - Acerto no timing concede flag de hit-stop de 45 ms, manobra assinatura,
 *   explosão de Flow/velocidade e estende a cadeia aberta de combos.
 */

import type { ComboChain } from './combo-chain';
import {
  DEFAULT_MOVEMENT_CONTRACT,
  type GameEventMap,
  type GestureType,
  type IEventBus,
  type TransitionOnomatopoeia,
} from './contracts';

type MutablePayload<K extends keyof GameEventMap> = {
  -readonly [P in keyof GameEventMap[K]]: GameEventMap[K][P];
};

export type QteContextKind = 'setpiece' | 'transition' | 'shortcut';
export type QteOutcome = 'none' | 'hit' | 'missed' | 'timeout';
export type QteRoute = 'shortcut_boost' | 'safe_standard';

export interface QteTriggerConfig {
  readonly qteId: string;
  readonly kind: QteContextKind;
  readonly promptGesture: GestureType;
  readonly label: string;
  readonly trickName: string;
  readonly durationSec?: number;
  readonly timeScale?: number;
  readonly bonusFlow?: number;
  readonly bonusSpeedMps?: number;
  readonly hitStopSec?: number;
}

export interface QteResolution {
  readonly resolved: boolean;
  readonly qteId: string;
  readonly outcome: QteOutcome;
  readonly route: QteRoute;
  readonly shouldKill: false;
  readonly bonusFlow: number;
  readonly bonusSpeedMps: number;
  readonly hitStopSec: number;
  readonly trickName: string;
  readonly label: string;
}

/** Presets reutilizáveis (zero alocação em corrida) para setpieces M0 e transições M1–M2. */
export const QTE_PRESETS: Readonly<{
  readonly train_pass: QteTriggerConfig;
  readonly train_duck: QteTriggerConfig;
  readonly mural_exit: QteTriggerConfig;
  readonly abyss_leap: QteTriggerConfig;
  readonly shortcut_overtake: QteTriggerConfig;
  readonly transition_crash: QteTriggerConfig;
  readonly transition_splash: QteTriggerConfig;
  readonly transition_freeze: QteTriggerConfig;
  readonly transition_drop: QteTriggerConfig;
}> = {
  train_duck: {
    qteId: 'train_pass',
    kind: 'setpiece',
    promptGesture: 'swipe_down',
    label: 'POR BAIXO!',
    trickName: 'Rasteira Expressa',
    durationSec: 0.7,
    timeScale: 0.65,
    bonusFlow: 220,
    bonusSpeedMps: 2.6,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  train_pass: {
    qteId: 'train_pass',
    kind: 'setpiece',
    promptGesture: 'swipe_up',
    label: 'SOBRE O TREM!',
    trickName: 'Voo sobre o Trem',
    durationSec: 0.7,
    timeScale: 0.65,
    bonusFlow: 220,
    bonusSpeedMps: 2.6,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  mural_exit: {
    qteId: 'mural_exit',
    kind: 'setpiece',
    promptGesture: 'swipe_up',
    label: 'WALL-KICK!',
    trickName: 'Voo da Arara',
    durationSec: 0.65,
    timeScale: 0.65,
    bonusFlow: 260,
    bonusSpeedMps: 2.8,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  abyss_leap: {
    qteId: 'abyss_leap',
    kind: 'setpiece',
    promptGesture: 'swipe_up',
    label: 'SALTO DO ABISMO!',
    trickName: 'Salto do Abismo',
    durationSec: 0.65,
    timeScale: 0.62,
    bonusFlow: 240,
    bonusSpeedMps: 2.6,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  shortcut_overtake: {
    qteId: 'shortcut_overtake',
    kind: 'shortcut',
    promptGesture: 'tap',
    label: 'ATALHO!',
    trickName: 'Corte de Rua',
    durationSec: 0.6,
    timeScale: 0.7,
    bonusFlow: 180,
    bonusSpeedMps: 2.4,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  transition_crash: {
    qteId: 'transition_crash',
    kind: 'transition',
    promptGesture: 'swipe_down',
    label: 'CRASH!',
    trickName: 'Impacto Skate',
    durationSec: 0.75,
    timeScale: 0.58,
    bonusFlow: 320,
    bonusSpeedMps: 3.0,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  transition_splash: {
    qteId: 'transition_splash',
    kind: 'transition',
    promptGesture: 'swipe_up',
    label: 'SPLASH!',
    trickName: 'Drop na Onda',
    durationSec: 0.75,
    timeScale: 0.58,
    bonusFlow: 320,
    bonusSpeedMps: 3.0,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  transition_freeze: {
    qteId: 'transition_freeze',
    kind: 'transition',
    promptGesture: 'hold_end',
    label: 'FREEZE!',
    trickName: 'Corte Glacial',
    durationSec: 0.75,
    timeScale: 0.58,
    bonusFlow: 340,
    bonusSpeedMps: 3.0,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
  transition_drop: {
    qteId: 'transition_drop',
    kind: 'transition',
    promptGesture: 'swipe_down',
    label: 'DROP!',
    trickName: 'Pouso Urbano',
    durationSec: 0.75,
    timeScale: 0.58,
    bonusFlow: 320,
    bonusSpeedMps: 3.0,
    hitStopSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  },
} as const;

export function getTransitionQtePreset(
  onomatopoeia: TransitionOnomatopoeia,
): QteTriggerConfig {
  switch (onomatopoeia) {
    case 'CRASH!':
      return QTE_PRESETS.transition_crash;
    case 'SPLASH!':
      return QTE_PRESETS.transition_splash;
    case 'FREEZE!':
      return QTE_PRESETS.transition_freeze;
    case 'DROP!':
      return QTE_PRESETS.transition_drop;
  }
}

/** Máquina de estados zero-GC de QTE cinético não-letal. */
export class KineticQte {
  active = false;
  qteId = '';
  kind: QteContextKind = 'setpiece';
  promptGesture: GestureType | null = null;
  label = '';
  trickName = '';
  durationSec = 0;
  timeRemainingSec = 0;
  timeScale = 1;
  bonusFlow = 0;
  bonusSpeedMps = 0;
  hitStopSec = 0;
  lastOutcome: QteOutcome = 'none';
  hitsCount = 0;
  missesCount = 0;
  pendingHitStopSec = 0;

  private readonly eventBus: IEventBus | undefined;
  private readonly resolution = {
    resolved: false,
    qteId: '',
    outcome: 'none' as QteOutcome,
    route: 'safe_standard' as QteRoute,
    shouldKill: false as const,
    bonusFlow: 0,
    bonusSpeedMps: 0,
    hitStopSec: 0,
    trickName: '',
    label: '',
  };

  private readonly evStart: MutablePayload<'qte:start'> = {
    qteId: '',
    kind: 'setpiece',
    promptGesture: 'swipe_up',
    label: '',
    durationSec: 0,
    timeScale: 1,
  };
  private readonly evResolve: MutablePayload<'qte:resolve'> = {
    qteId: '',
    outcome: 'timeout',
    promptGesture: 'swipe_up',
    bonusFlow: 0,
    hitStopSec: 0,
    trickName: '',
  };

  constructor(eventBus?: IEventBus) {
    this.eventBus = eventBus;
  }

  /** Inicia um QTE cinético. Ignora se já houver outro ativo. */
  trigger(config: QteTriggerConfig): boolean {
    if (this.active) {
      return false;
    }

    const duration =
      config.durationSec !== undefined && config.durationSec > 0
        ? config.durationSec
        : 0.65;
    const scale =
      config.timeScale !== undefined && config.timeScale > 0 && config.timeScale <= 1
        ? config.timeScale
        : 0.65;

    this.active = true;
    this.qteId = config.qteId;
    this.kind = config.kind;
    this.promptGesture = config.promptGesture;
    this.label = config.label;
    this.trickName = config.trickName;
    this.durationSec = duration;
    this.timeRemainingSec = duration;
    this.timeScale = scale;
    this.bonusFlow = config.bonusFlow ?? 220;
    this.bonusSpeedMps = config.bonusSpeedMps ?? 2.6;
    this.hitStopSec =
      config.hitStopSec ?? DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec;
    this.lastOutcome = 'none';
    this.pendingHitStopSec = 0;

    if (this.eventBus !== undefined) {
      this.evStart.qteId = this.qteId;
      this.evStart.kind = this.kind;
      this.evStart.promptGesture = config.promptGesture;
      this.evStart.label = this.label;
      this.evStart.durationSec = this.durationSec;
      this.evStart.timeScale = this.timeScale;
      this.eventBus.emit('qte:start', this.evStart);
    }

    return true;
  }

  /**
   * Avança o relógio do QTE em segundos reais (`dtSec`).
   * Quando expira, resolve como `'timeout'` de forma NÃO-LETAL (`bonus = 0`).
   */
  update(dtSec: number): QteResolution {
    if (!this.active || dtSec <= 0) {
      this.resolution.resolved = false;
      this.resolution.outcome = 'none';
      return this.resolution;
    }

    this.timeRemainingSec -= dtSec;
    if (this.timeRemainingSec <= 0) {
      this.timeRemainingSec = 0;
      return this.finish('timeout', undefined, false);
    }

    this.resolution.resolved = false;
    this.resolution.outcome = 'none';
    return this.resolution;
  }

  /**
   * Submete um gesto discreto para o QTE ativo.
   * Gesto correto = `'hit'` (45 ms hit-stop + Flow + estende combo).
   * Gesto incorreto = `'missed'` NÃO-LETAL (linha padrão segura, `bonus = 0`).
   */
  submitGesture(
    gesture: GestureType,
    combo?: ComboChain,
    onBeat = false,
  ): QteResolution {
    if (!this.active || this.promptGesture === null) {
      this.resolution.resolved = false;
      this.resolution.outcome = 'none';
      return this.resolution;
    }

    const matched =
      gesture === this.promptGesture ||
      (this.promptGesture === 'tap' && gesture === 'double_tap') ||
      (this.promptGesture === 'swipe_up' && gesture === 'tap' && this.kind === 'setpiece');

    return this.finish(matched ? 'hit' : 'missed', combo, onBeat);
  }

  /** Consome o timer pendente de hit-stop após um acerto de QTE. */
  consumeHitStopSec(): number {
    const val = this.pendingHitStopSec;
    this.pendingHitStopSec = 0;
    return val;
  }

  private finish(
    outcome: 'hit' | 'missed' | 'timeout',
    combo: ComboChain | undefined,
    onBeat: boolean,
  ): QteResolution {
    const prompt = this.promptGesture ?? 'swipe_up';
    const isHit = outcome === 'hit';
    const bonusFlow = isHit ? this.bonusFlow : 0;
    const bonusSpeed = isHit ? this.bonusSpeedMps : 0;
    const hitStop = isHit ? this.hitStopSec : 0;
    const trick = isHit ? this.trickName : '';

    this.active = false;
    this.timeRemainingSec = 0;
    this.timeScale = 1;
    this.lastOutcome = outcome;

    if (isHit) {
      this.hitsCount += 1;
      this.pendingHitStopSec = hitStop;
      if (combo !== undefined) {
        combo.addTrick(this.trickName, bonusFlow, onBeat);
      }
    } else {
      this.missesCount += 1;
      this.pendingHitStopSec = 0;
    }

    const out = this.resolution;
    out.resolved = true;
    out.qteId = this.qteId;
    out.outcome = outcome;
    out.route = isHit ? 'shortcut_boost' : 'safe_standard';
    out.bonusFlow = bonusFlow;
    out.bonusSpeedMps = bonusSpeed;
    out.hitStopSec = hitStop;
    out.trickName = trick;
    out.label = this.label;

    if (this.eventBus !== undefined) {
      this.evResolve.qteId = this.qteId;
      this.evResolve.outcome = outcome;
      this.evResolve.promptGesture = prompt;
      this.evResolve.bonusFlow = bonusFlow;
      this.evResolve.hitStopSec = hitStop;
      this.evResolve.trickName = trick;
      this.eventBus.emit('qte:resolve', this.evResolve);
    }

    this.promptGesture = null;
    return out;
  }

  /** Reinicia o QTE in-place sem alocar memória. */
  reset(): void {
    this.active = false;
    this.qteId = '';
    this.kind = 'setpiece';
    this.promptGesture = null;
    this.label = '';
    this.trickName = '';
    this.durationSec = 0;
    this.timeRemainingSec = 0;
    this.timeScale = 1;
    this.bonusFlow = 0;
    this.bonusSpeedMps = 0;
    this.hitStopSec = 0;
    this.lastOutcome = 'none';
    this.hitsCount = 0;
    this.missesCount = 0;
    this.pendingHitStopSec = 0;

    this.resolution.resolved = false;
    this.resolution.qteId = '';
    this.resolution.outcome = 'none';
    this.resolution.route = 'safe_standard';
    this.resolution.bonusFlow = 0;
    this.resolution.bonusSpeedMps = 0;
    this.resolution.hitStopSec = 0;
    this.resolution.trickName = '';
    this.resolution.label = '';
  }
}

export function createKineticQte(eventBus?: IEventBus): KineticQte {
  return new KineticQte(eventBus);
}
