/**
 * FLOWSTATE — Cadeia Aberta de Combos + Cash-in (Zero-GC).
 *
 * Implementa o ciclo risco × recompensa no estilo skate mobile:
 * - `addTrick` / `addLink` empilham ações e multiplicador (`D → S+`, `1x..8x`) em `pendingFlow`.
 * - `ON BEAT +25%` bonifica ações sincronizadas com a batida sem punir off-beat/mudo.
 * - `cashIn()` no pouso limpo banca `pendingFlow * multiplier` em `flowScore`.
 * - `bail()` no tropeço/pouso torto zera APENAS `pendingFlow`, preservando `flowScore`.
 */

import {
  STYLE_RANK_MULTIPLIERS,
  STYLE_RANKS,
  type GameEventMap,
  type IEventBus,
  type StyleRank,
} from './contracts';

type MutablePayload<K extends keyof GameEventMap> = {
  -readonly [P in keyof GameEventMap[K]]: GameEventMap[K][P];
};

export type ComboBailReason = GameEventMap['combo:bail']['reason'];

export interface ComboCashInResult {
  readonly bankedFlow: number;
  readonly pendingFlow: number;
  readonly multiplier: number;
  readonly styleRank: StyleRank;
  readonly chainCount: number;
  readonly totalFlowScore: number;
  readonly hitStopEligible: boolean;
}

/** Limiares de ações na cadeia aberta para cada rank (`D → S+`). */
function computeChainStyleRank(chainCount: number): StyleRank {
  if (chainCount >= 16) return 'S+';
  if (chainCount >= 11) return 'S';
  if (chainCount >= 7) return 'A';
  if (chainCount >= 4) return 'B';
  if (chainCount >= 2) return 'C';
  return 'D';
}

function rankIndex(rank: StyleRank): number {
  for (let i = 0; i < STYLE_RANKS.length; i += 1) {
    if (STYLE_RANKS[i] === rank) return i;
  }
  return 0;
}

/** Multiplicador de bônus para ações executadas no tempo da batida (+25%). */
export const ON_BEAT_BONUS_MULTIPLIER = 1.25;

/** Máquina de estados zero-GC de cadeia aberta de combos. */
export class ComboChain {
  flowScore = 0;
  pendingFlow = 0;
  lastCashInFlow = 0;
  chainCount = 0;
  maxChainCount = 0;
  totalCashIns = 0;
  totalBails = 0;
  styleRank: StyleRank = 'D';
  peakStyleRank: StyleRank = 'D';
  multiplier: number = STYLE_RANK_MULTIPLIERS.D;
  lastTrickName = '';
  lastTrickOnBeat = false;
  lastActionWasLink = false;

  private readonly eventBus: IEventBus | undefined;
  private readonly cashInOut = {
    bankedFlow: 0,
    pendingFlow: 0,
    multiplier: 1,
    styleRank: 'D' as StyleRank,
    chainCount: 0,
    totalFlowScore: 0,
    hitStopEligible: false,
  };

  private readonly evTrick: MutablePayload<'combo:trick'> = {
    trickName: '',
    isLink: false,
    basePoints: 0,
    onBeat: false,
    chainCount: 0,
    pendingFlow: 0,
    styleRank: 'D',
    multiplier: 1,
  };
  private readonly evCashIn: MutablePayload<'combo:cash_in'> = {
    bankedFlow: 0,
    pendingFlow: 0,
    multiplier: 1,
    styleRank: 'D',
    chainCount: 0,
    totalFlowScore: 0,
  };
  private readonly evBail: MutablePayload<'combo:bail'> = {
    lostPendingFlow: 0,
    preservedFlowScore: 0,
    chainCount: 0,
    reason: 'stumble',
  };
  private readonly evRankChange: MutablePayload<'style:rank_change'> = {
    previousRank: 'D',
    newRank: 'D',
    multiplier: 1,
    comboCount: 0,
  };

  constructor(eventBus?: IEventBus) {
    this.eventBus = eventBus;
  }

  get isOpen(): boolean {
    return this.chainCount > 0 || this.pendingFlow > 0;
  }

  /** Registra uma manobra aérea/ativa na cadeia aberta. Retorna pontos pendentes adicionados. */
  addTrick(name: string, basePoints = 50, onBeat = false): number {
    return this.pushAction(name, basePoints, onBeat, false);
  }

  /** Registra um elo de continuidade (wall-run, bounce, grind, roll, manual, carve). */
  addLink(name: string, basePoints = 35, onBeat = false): number {
    return this.pushAction(name, basePoints, onBeat, true);
  }

  private pushAction(
    name: string,
    basePoints: number,
    onBeat: boolean,
    isLink: boolean,
  ): number {
    const safeBase = basePoints > 0 ? basePoints : 0;
    const pts = onBeat
      ? Math.round(safeBase * ON_BEAT_BONUS_MULTIPLIER)
      : Math.round(safeBase);
    const prevRank = this.styleRank;

    this.chainCount += 1;
    if (this.chainCount > this.maxChainCount) {
      this.maxChainCount = this.chainCount;
    }
    this.pendingFlow += pts;
    this.lastTrickName = name;
    this.lastTrickOnBeat = onBeat;
    this.lastActionWasLink = isLink;

    const nextRank = computeChainStyleRank(this.chainCount);
    this.styleRank = nextRank;
    this.multiplier = STYLE_RANK_MULTIPLIERS[nextRank];
    if (rankIndex(nextRank) > rankIndex(this.peakStyleRank)) {
      this.peakStyleRank = nextRank;
    }

    if (this.eventBus !== undefined) {
      this.evTrick.trickName = name;
      this.evTrick.isLink = isLink;
      this.evTrick.basePoints = pts;
      this.evTrick.onBeat = onBeat;
      this.evTrick.chainCount = this.chainCount;
      this.evTrick.pendingFlow = this.pendingFlow;
      this.evTrick.styleRank = nextRank;
      this.evTrick.multiplier = this.multiplier;
      this.eventBus.emit('combo:trick', this.evTrick);

      if (nextRank !== prevRank) {
        this.evRankChange.previousRank = prevRank;
        this.evRankChange.newRank = nextRank;
        this.evRankChange.multiplier = this.multiplier;
        this.evRankChange.comboCount = this.chainCount;
        this.eventBus.emit('style:rank_change', this.evRankChange);
      }
    }

    return pts;
  }

  /**
   * Banca a cadeia aberta no pouso limpo: `flowScore += pendingFlow * multiplier`.
   * Retorna um resumo pré-alocado (zero-GC).
   */
  cashIn(): ComboCashInResult {
    const out = this.cashInOut;
    if (this.pendingFlow <= 0 && this.chainCount === 0) {
      out.bankedFlow = 0;
      out.pendingFlow = 0;
      out.multiplier = 1;
      out.styleRank = 'D';
      out.chainCount = 0;
      out.totalFlowScore = this.flowScore;
      out.hitStopEligible = false;
      return out;
    }

    const mult = this.multiplier;
    const rank = this.styleRank;
    const count = this.chainCount;
    const pending = this.pendingFlow;
    const banked = Math.round(pending * mult);

    this.flowScore += banked;
    this.lastCashInFlow = banked;
    this.totalCashIns += 1;

    out.bankedFlow = banked;
    out.pendingFlow = pending;
    out.multiplier = mult;
    out.styleRank = rank;
    out.chainCount = count;
    out.totalFlowScore = this.flowScore;
    out.hitStopEligible = mult >= 4 || count >= 5;

    if (this.eventBus !== undefined) {
      this.evCashIn.bankedFlow = banked;
      this.evCashIn.pendingFlow = pending;
      this.evCashIn.multiplier = mult;
      this.evCashIn.styleRank = rank;
      this.evCashIn.chainCount = count;
      this.evCashIn.totalFlowScore = this.flowScore;
      this.eventBus.emit('combo:cash_in', this.evCashIn);
    }

    this.clearOpenChain();
    return out;
  }

  /**
   * Quebra APENAS o combo não bancado (`pendingFlow`), preservando `flowScore`.
   * Retorna o valor de `pendingFlow` perdido.
   */
  bail(reason: ComboBailReason = 'stumble'): number {
    const lost = this.pendingFlow;
    const count = this.chainCount;
    if (lost === 0 && count === 0) {
      return 0;
    }

    this.totalBails += 1;
    this.lastCashInFlow = 0;
    this.clearOpenChain();

    if (this.eventBus !== undefined) {
      this.evBail.lostPendingFlow = lost;
      this.evBail.preservedFlowScore = this.flowScore;
      this.evBail.chainCount = count;
      this.evBail.reason = reason;
      this.eventBus.emit('combo:bail', this.evBail);
    }

    return lost;
  }

  /** Concede Flow direto já bancado (ex.: moedas/orbs coletados fora de cadeia). */
  addDirectFlow(points: number): number {
    const safe = points > 0 ? Math.round(points) : 0;
    this.flowScore += safe;
    return this.flowScore;
  }

  private clearOpenChain(): void {
    const prevRank = this.styleRank;
    this.pendingFlow = 0;
    this.chainCount = 0;
    this.styleRank = 'D';
    this.multiplier = STYLE_RANK_MULTIPLIERS.D;
    this.lastActionWasLink = false;
    if (prevRank !== 'D' && this.eventBus !== undefined) {
      this.evRankChange.previousRank = prevRank;
      this.evRankChange.newRank = 'D';
      this.evRankChange.multiplier = STYLE_RANK_MULTIPLIERS.D;
      this.evRankChange.comboCount = 0;
      this.eventBus.emit('style:rank_change', this.evRankChange);
    }
  }

  /** Reinicia todo o estado in-place sem alocar memória. */
  reset(): void {
    this.flowScore = 0;
    this.pendingFlow = 0;
    this.lastCashInFlow = 0;
    this.chainCount = 0;
    this.maxChainCount = 0;
    this.totalCashIns = 0;
    this.totalBails = 0;
    this.styleRank = 'D';
    this.peakStyleRank = 'D';
    this.multiplier = STYLE_RANK_MULTIPLIERS.D;
    this.lastTrickName = '';
    this.lastTrickOnBeat = false;
    this.lastActionWasLink = false;

    this.cashInOut.bankedFlow = 0;
    this.cashInOut.pendingFlow = 0;
    this.cashInOut.multiplier = 1;
    this.cashInOut.styleRank = 'D';
    this.cashInOut.chainCount = 0;
    this.cashInOut.totalFlowScore = 0;
    this.cashInOut.hitStopEligible = false;
  }
}

export function createComboChain(eventBus?: IEventBus): ComboChain {
  return new ComboChain(eventBus);
}
