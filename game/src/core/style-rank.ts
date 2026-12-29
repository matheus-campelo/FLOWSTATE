/**
 * FLOWSTATE — Sistema de Style Rank (D → S+), combo e bônus ON BEAT opcional.
 *
 * Regras:
 * - Progressão `D → C → B → A → S → S+` usando `STYLE_RANK_MULTIPLIERS` (1× a 8×).
 * - Pontuação de `near_miss`, `vault`, `trick`, `grind`, `transition_perfect`,
 *   `coin`, `flow_orb`, `breakable_billboard`, `landing_perfect` e `wall_run`.
 * - Bônus **ON BEAT +25%** estritamente opcional: quando `onBeat === true`,
 *   multiplica pontos e ganho de barra por `1.25` e incrementa `onBeatStreak`;
 *   nunca pune quando `false` ou sem fone.
 * - Decay temporal baseado exclusivamente em `dt` (nunca frames fixos).
 * - Zero alocação por frame no caminho quente (`update`, `registerAction`, `addGrindTime`).
 */

import {
  STYLE_RANKS,
  STYLE_RANK_MULTIPLIERS,
  type IEventBus,
  type MutableRunnerSnapshot,
  type StyleRank,
} from './contracts';

/** Ações pontuáveis pelo sistema de estilo. */
export type StyleActionKind =
  | 'near_miss'
  | 'vault'
  | 'trick'
  | 'grind'
  | 'transition_perfect'
  | 'coin'
  | 'flow_orb'
  | 'breakable_billboard'
  | 'landing_perfect'
  | 'wall_run';

interface StyleActionTuning {
  readonly basePoints: number;
  readonly meterGain: number;
  readonly comboGain: number;
  readonly countsForBeatStreak: boolean;
}

/** Tabela estática de pontuação e ganho de barra por ação (zero-GC). */
const ACTION_TUNING: Readonly<Record<StyleActionKind, StyleActionTuning>> = {
  near_miss: {
    basePoints: 50,
    meterGain: 16,
    comboGain: 1,
    countsForBeatStreak: true,
  },
  vault: {
    basePoints: 75,
    meterGain: 20,
    comboGain: 1,
    countsForBeatStreak: true,
  },
  trick: {
    basePoints: 140,
    meterGain: 26,
    comboGain: 1,
    countsForBeatStreak: true,
  },
  grind: {
    basePoints: 100,
    meterGain: 22,
    comboGain: 1,
    countsForBeatStreak: true,
  },
  transition_perfect: {
    basePoints: 250,
    meterGain: 45,
    comboGain: 2,
    countsForBeatStreak: true,
  },
  coin: {
    basePoints: 10,
    meterGain: 2,
    comboGain: 0,
    countsForBeatStreak: false,
  },
  flow_orb: {
    basePoints: 100,
    meterGain: 18,
    comboGain: 1,
    countsForBeatStreak: false,
  },
  breakable_billboard: {
    basePoints: 150,
    meterGain: 28,
    comboGain: 1,
    countsForBeatStreak: true,
  },
  landing_perfect: {
    basePoints: 80,
    meterGain: 18,
    comboGain: 1,
    countsForBeatStreak: true,
  },
  wall_run: {
    basePoints: 60,
    meterGain: 14,
    comboGain: 1,
    countsForBeatStreak: true,
  },
};

/** Multiplicador aditivo opcional para ações realizadas ON BEAT (+25%). */
export const ON_BEAT_BONUS_MULTIPLIER = 1.25;

/** Configuração tunável do `StyleRankSystem`. */
export interface StyleRankConfig {
  /** Limiar de barra para cada rank (índices alinhados com `STYLE_RANKS`). */
  readonly rankThresholds: readonly [number, number, number, number, number, number];
  /** Capacidade máxima da barra de estilo. */
  readonly maxStyleMeter: number;
  /** Período de graça após a última ação antes de iniciar o decay em segundos (s). */
  readonly decayGraceSec: number;
  /** Taxa base de decay por segundo para ranks iniciais (D–B). */
  readonly baseDecayPerSec: number;
  /** Taxa adicional de decay por índice de rank acima de D (mantém S/S+ dinâmico). */
  readonly rankDecaySlopePerSec: number;
  /** Pontos base por segundo durante grind contínuo. */
  readonly grindPointsPerSec: number;
  /** Ganho de barra de estilo por segundo durante grind contínuo. */
  readonly grindMeterPerSec: number;
  /** Multiplicador de bônus ON BEAT (padrão `1.25` = +25%). */
  readonly onBeatMultiplier: number;
}

/** Configuração padrão calibrada para ritmo 126 BPM. */
export const DEFAULT_STYLE_RANK_CONFIG: StyleRankConfig = {
  rankThresholds: [0, 30, 70, 120, 180, 260],
  maxStyleMeter: 320,
  decayGraceSec: 2.2,
  baseDecayPerSec: 12,
  rankDecaySlopePerSec: 4,
  grindPointsPerSec: 180,
  grindMeterPerSec: 18,
  onBeatMultiplier: ON_BEAT_BONUS_MULTIPLIER,
};

/** Opções para registro de ação no `StyleRankSystem`. */
export interface StyleActionOptions {
  /** Quando `true`, aplica bônus ON BEAT (+25%) e incrementa `onBeatStreak`. */
  readonly onBeat?: boolean;
  /** Sobrescreve os pontos base da ação (opcional). */
  readonly basePointsOverride?: number;
  /** Multiplicador de escala (ex.: valor da moeda ou tamanho da sequência). */
  readonly scale?: number;
}

/** Opções do construtor de `StyleRankSystem`. */
export interface StyleRankSystemOptions {
  readonly config?: StyleRankConfig;
  readonly eventBus?: IEventBus;
}

/** Estado imutável exportado sem alocar por frame quando reutilizado via `copyToSnapshot`. */
export interface StyleRankStateView {
  readonly rank: StyleRank;
  readonly peakRank: StyleRank;
  readonly multiplier: number;
  readonly comboCount: number;
  readonly maxComboCount: number;
  readonly score: number;
  readonly styleMeter: number;
  readonly comboIntensity: number;
  readonly onBeatStreak: number;
  readonly decayGraceRemainingSec: number;
}

interface MutableRankChangePayload {
  previousRank: StyleRank;
  newRank: StyleRank;
  multiplier: number;
  comboCount: number;
}

function rankIndexOf(rank: StyleRank): number {
  for (let i = 0; i < STYLE_RANKS.length; i += 1) {
    if (STYLE_RANKS[i] === rank) {
      return i;
    }
  }
  return 0;
}

/**
 * Controlador determinístico de rank de estilo (`D → S+`), combo e
 * bônus musical ON BEAT (+25% opcional, zero punição).
 */
export class StyleRankSystem {
  readonly config: StyleRankConfig;
  private readonly eventBus: IEventBus | null;

  private score = 0;
  private styleMeter = 0;
  private comboCount = 0;
  private maxComboCount = 0;
  private rank: StyleRank = 'D';
  private rankIdx = 0;
  private peakRank: StyleRank = 'D';
  private peakRankIdx = 0;
  private multiplier = STYLE_RANK_MULTIPLIERS.D;
  private comboIntensity = 0;
  private onBeatStreak = 0;
  private decayGraceRemainingSec = 0;
  private lastAwardedPoints = 0;
  private grindPointAccumulator = 0;

  // Payload pré-alocado para emissão zero-GC no EventBus.
  private readonly evRankChange: MutableRankChangePayload = {
    previousRank: 'D',
    newRank: 'D',
    multiplier: STYLE_RANK_MULTIPLIERS.D,
    comboCount: 0,
  };

  constructor(options: StyleRankSystemOptions = {}) {
    this.config = options.config ?? DEFAULT_STYLE_RANK_CONFIG;
    this.eventBus = options.eventBus ?? null;
  }

  /** Reinicia o sistema de estilo para o início de uma nova corrida (zero alocação). */
  reset(): void {
    this.score = 0;
    this.styleMeter = 0;
    this.comboCount = 0;
    this.maxComboCount = 0;
    this.rank = 'D';
    this.rankIdx = 0;
    this.peakRank = 'D';
    this.peakRankIdx = 0;
    this.multiplier = STYLE_RANK_MULTIPLIERS.D;
    this.comboIntensity = 0;
    this.onBeatStreak = 0;
    this.decayGraceRemainingSec = 0;
    this.lastAwardedPoints = 0;
    this.grindPointAccumulator = 0;
  }

  /**
   * Quebra o combo atual (ex.: stumble ou morte), voltando ao rank `D`
   * sem apagar a pontuação acumulada (`score`).
   */
  breakCombo(): void {
    const prevRank = this.rank;
    this.styleMeter = 0;
    this.comboCount = 0;
    this.onBeatStreak = 0;
    this.decayGraceRemainingSec = 0;
    this.comboIntensity = 0;
    this.grindPointAccumulator = 0;
    this.rank = 'D';
    this.rankIdx = 0;
    this.multiplier = STYLE_RANK_MULTIPLIERS.D;

    if (prevRank !== 'D' && this.eventBus !== null) {
      this.evRankChange.previousRank = prevRank;
      this.evRankChange.newRank = 'D';
      this.evRankChange.multiplier = STYLE_RANK_MULTIPLIERS.D;
      this.evRankChange.comboCount = 0;
      this.eventBus.emit('style:rank_change', this.evRankChange);
    }
  }

  /**
   * Registra uma ação de estilo e retorna os pontos efetivamente somados.
   * Zero alocação de memória.
   */
  registerAction(kind: StyleActionKind, options?: StyleActionOptions): number {
    const tuning = ACTION_TUNING[kind];
    const scale = options?.scale !== undefined && options.scale > 0 ? options.scale : 1;
    const onBeat = options?.onBeat === true;

    let beatFactor = 1.0;
    if (onBeat) {
      beatFactor = this.config.onBeatMultiplier;
      this.onBeatStreak += 1;
    } else if (tuning.countsForBeatStreak) {
      // Nunca pune pontos/combo/rank — apenas encerra a contagem consecutiva ON BEAT.
      this.onBeatStreak = 0;
    }

    if (tuning.comboGain > 0) {
      this.comboCount += tuning.comboGain;
      if (this.comboCount > this.maxComboCount) {
        this.maxComboCount = this.comboCount;
      }
    }

    // Avança a barra de estilo antes do cálculo de rank para refletir imediatamente a subida.
    const nextMeter = this.styleMeter + tuning.meterGain * scale * beatFactor;
    this.styleMeter =
      nextMeter > this.config.maxStyleMeter ? this.config.maxStyleMeter : nextMeter;
    this.decayGraceRemainingSec = this.config.decayGraceSec;

    this.recomputeRankAndIntensity();

    const basePoints =
      options?.basePointsOverride !== undefined
        ? options.basePointsOverride
        : tuning.basePoints;
    const awarded = Math.round(basePoints * scale * this.multiplier * beatFactor);
    this.score += awarded;
    this.lastAwardedPoints = awarded;
    return awarded;
  }

  /**
   * Acumula pontuação e barra contínua durante grind em corrimão.
   * Retorna os pontos inteiros creditados neste passo (zero alocação).
   */
  addGrindTime(dtSec: number, onBeat = false): number {
    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return 0;
    }

    const beatFactor = onBeat ? this.config.onBeatMultiplier : 1.0;
    const nextMeter = this.styleMeter + this.config.grindMeterPerSec * dtSec * beatFactor;
    this.styleMeter =
      nextMeter > this.config.maxStyleMeter ? this.config.maxStyleMeter : nextMeter;
    this.decayGraceRemainingSec = this.config.decayGraceSec;

    this.recomputeRankAndIntensity();

    this.grindPointAccumulator +=
      this.config.grindPointsPerSec * dtSec * this.multiplier * beatFactor;
    const wholePoints = Math.floor(this.grindPointAccumulator);
    if (wholePoints > 0) {
      this.grindPointAccumulator -= wholePoints;
      this.score += wholePoints;
      this.lastAwardedPoints = wholePoints;
    }
    return wholePoints;
  }

  /**
   * Avança o decay temporal da barra de estilo baseado exclusivamente em `dtSec`.
   * Zero alocação por frame.
   */
  update(dtSec: number): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return;
    }
    if (this.styleMeter <= 0 && this.comboCount === 0) {
      this.comboIntensity = 0;
      this.decayGraceRemainingSec = 0;
      return;
    }

    if (this.decayGraceRemainingSec > 0) {
      this.decayGraceRemainingSec -= dtSec;
      if (this.decayGraceRemainingSec >= 0) {
        return;
      }
      // Consome excedente do grace period no decay imediato.
      const overflowSec = -this.decayGraceRemainingSec;
      this.decayGraceRemainingSec = 0;
      this.applyDecay(overflowSec);
      return;
    }

    this.applyDecay(dtSec);
  }

  private applyDecay(decayDtSec: number): void {
    if (decayDtSec <= 0) {
      return;
    }
    const rate =
      this.config.baseDecayPerSec + this.rankIdx * this.config.rankDecaySlopePerSec;
    this.styleMeter -= rate * decayDtSec;
    if (this.styleMeter <= 0) {
      this.styleMeter = 0;
      this.comboCount = 0;
      this.onBeatStreak = 0;
    }
    this.recomputeRankAndIntensity();
  }

  private recomputeRankAndIntensity(): void {
    const thresholds = this.config.rankThresholds;
    let nextIdx = 0;
    for (let i = thresholds.length - 1; i >= 0; i -= 1) {
      const th = thresholds[i];
      if (th !== undefined && this.styleMeter >= th) {
        nextIdx = i;
        break;
      }
    }

    const sPlusThreshold = thresholds[5] > 0 ? thresholds[5] : 1;
    const rawIntensity = this.styleMeter / sPlusThreshold;
    this.comboIntensity = rawIntensity < 0 ? 0 : rawIntensity > 1 ? 1 : rawIntensity;

    const nextRank = STYLE_RANKS[nextIdx] ?? 'D';
    if (nextRank !== this.rank) {
      const prevRank = this.rank;
      this.rank = nextRank;
      this.rankIdx = nextIdx;
      this.multiplier = STYLE_RANK_MULTIPLIERS[nextRank];
      if (nextIdx > this.peakRankIdx) {
        this.peakRankIdx = nextIdx;
        this.peakRank = nextRank;
      }

      if (this.eventBus !== null) {
        this.evRankChange.previousRank = prevRank;
        this.evRankChange.newRank = nextRank;
        this.evRankChange.multiplier = this.multiplier;
        this.evRankChange.comboCount = this.comboCount;
        this.eventBus.emit('style:rank_change', this.evRankChange);
      }
    }
  }

  /** Sincroniza os campos de estilo e combo diretamente no snapshot mutável (zero-GC). */
  copyToSnapshot(out: MutableRunnerSnapshot): void {
    out.styleRank = this.rank;
    out.comboCount = this.comboCount;
    out.comboMultiplier = this.multiplier;
    out.flowScore = this.score;
    out.comboIntensity = this.comboIntensity;
    out.onBeatStreak = this.onBeatStreak;
  }

  /** Sincroniza `rankIdx` caso o caller use helpers de comparação. */
  getRankIndex(): number {
    return rankIndexOf(this.rank);
  }

  getRank(): StyleRank {
    return this.rank;
  }

  getPeakRank(): StyleRank {
    return this.peakRank;
  }

  getMultiplier(): number {
    return this.multiplier;
  }

  getComboCount(): number {
    return this.comboCount;
  }

  getMaxComboCount(): number {
    return this.maxComboCount;
  }

  getScore(): number {
    return this.score;
  }

  getStyleMeter(): number {
    return this.styleMeter;
  }

  getComboIntensity(): number {
    return this.comboIntensity;
  }

  getOnBeatStreak(): number {
    return this.onBeatStreak;
  }

  getDecayGraceRemainingSec(): number {
    return this.decayGraceRemainingSec;
  }

  getLastAwardedPoints(): number {
    return this.lastAwardedPoints;
  }
}

/** Cria uma nova instância de `StyleRankSystem`. */
export function createStyleRankSystem(
  options: StyleRankSystemOptions = {},
): StyleRankSystem {
  return new StyleRankSystem(options);
}
