/**
 * FLOWSTATE — Estado puro da UI, formatadores, dirty-checking e bitsets Uint32Array.
 *
 * Sem dependências de DOM, Three.js ou Capacitor (totalmente testável em Node/Vitest).
 */

import type {
  DeathCause,
  GestureType,
  PerfMetricsSnapshot,
  PerformanceTier,
  RunnerSnapshot,
} from '../core/contracts';

/** Estados principais de tela da UI. */
export type UiScreenState = 'title' | 'playing' | 'paused' | 'gameover';

/** Seleção de preset de qualidade (inclui modo automático adaptativo). */
export type QualitySelection = 'auto' | PerformanceTier;

/** Selos transitórios curtos de ação no HUD. */
export type UiEventBadgeKind =
  | 'vault'
  | 'wall_run'
  | 'near_miss'
  | 'cash_in'
  | 'bail'
  | 'on_beat'
  | 'qte'
  | 'overdrive';

/** Intervalo mínimo de render em estados ociosos (menu/pausa/resultado) = ~30 fps. */
export const IDLE_RENDER_INTERVAL_MS = 1000 / 30;

/** Ordem dos presets exibidos no painel de configurações/QA. */
export const QUALITY_SELECTION_OPTIONS: readonly QualitySelection[] = [
  'auto',
  'ultra',
  'high',
  'medium',
  'low',
  'minimal',
] as const;

/** Rótulos curtos em PT-BR para os presets de qualidade. */
export const QUALITY_SELECTION_LABELS: Readonly<Record<QualitySelection, string>> = {
  auto: 'Automática',
  ultra: 'Ultra',
  high: 'Alta',
  medium: 'Média',
  low: 'Baixa',
  minimal: 'Mínima',
} as const;

/**
 * Máquina de estados enxuta e previsível para o ciclo de telas do M0:
 * `title` -> `playing` -> `paused` -> `playing` -> `gameover` -> `playing`.
 */
export class UiStateMachine {
  private screen: UiScreenState = 'title';
  private settingsOpen = false;

  getState(): UiScreenState {
    return this.screen;
  }

  isSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  startRun(): UiScreenState {
    this.screen = 'playing';
    this.settingsOpen = false;
    return this.screen;
  }

  pause(): UiScreenState {
    if (this.screen === 'playing') {
      this.screen = 'paused';
      this.settingsOpen = true;
    }
    return this.screen;
  }

  resume(): UiScreenState {
    if (this.screen === 'paused') {
      this.screen = 'playing';
      this.settingsOpen = false;
    }
    return this.screen;
  }

  togglePause(): UiScreenState {
    if (this.screen === 'playing') {
      return this.pause();
    }
    if (this.screen === 'paused') {
      return this.resume();
    }
    return this.screen;
  }

  openTitleSettings(): void {
    if (this.screen === 'title') {
      this.settingsOpen = true;
    }
  }

  closeTitleSettings(): void {
    if (this.screen === 'title') {
      this.settingsOpen = false;
    }
  }

  enterGameOver(): UiScreenState {
    if (this.screen === 'playing' || this.screen === 'paused') {
      this.screen = 'gameover';
      this.settingsOpen = false;
    }
    return this.screen;
  }

  returnToTitle(): UiScreenState {
    this.screen = 'title';
    this.settingsOpen = false;
    return this.screen;
  }

  /** Força transição direta para QA/capturas determinísticas. */
  forceState(target: UiScreenState): UiScreenState {
    this.screen = target;
    this.settingsOpen = target === 'paused';
    return this.screen;
  }
}

// ============================================================================
// Bitset Uint32Array(4) zero-GC para >= 32 coletáveis/perigos sem wrap 32-bit
// ============================================================================

export class Bitset128 {
  readonly words = new Uint32Array(4);

  has(index: number): boolean {
    if (index < 0 || index >= 128) return false;
    const word = index >>> 5;
    return (this.words[word]! & (1 << (index & 31))) !== 0;
  }

  set(index: number): void {
    if (index < 0 || index >= 128) return;
    const word = index >>> 5;
    this.words[word]! |= 1 << (index & 31);
  }

  clear(): void {
    this.words.fill(0);
  }
}

// ============================================================================
// Formatadores puros em PT-BR
// ============================================================================

export function formatDistanceValue(distanceMeters: number): string {
  const safe = Number.isFinite(distanceMeters) && distanceMeters > 0 ? distanceMeters : 0;
  return String(Math.floor(safe));
}

export function formatDistanceMeters(distanceMeters: number): string {
  return `${formatDistanceValue(distanceMeters)} m`;
}

export function formatCoins(coins: number): string {
  const safe = Number.isFinite(coins) && coins > 0 ? Math.floor(coins) : 0;
  return String(safe);
}

export function formatDistrictLabel(districtIndex: number): string {
  const safe = Number.isFinite(districtIndex) && districtIndex >= 0 ? Math.floor(districtIndex) : 0;
  return `VOLTA ${safe + 1}`;
}

export function formatDistrictNumber(districtIndex: number): string {
  const safe = Number.isFinite(districtIndex) && districtIndex >= 0 ? Math.floor(districtIndex) : 0;
  return String(safe + 1);
}

export function formatSpeedKmh(speedMps: number): string {
  const safe = Number.isFinite(speedMps) && speedMps > 0 ? speedMps : 0;
  return `${Math.round(safe * 3.6)} km/h`;
}

export function formatQuaseRecordMessage(
  distanceMeters: number,
  previousBestMeters: number,
): string {
  const dist = Number.isFinite(distanceMeters) && distanceMeters > 0 ? Math.floor(distanceMeters) : 0;
  const best =
    Number.isFinite(previousBestMeters) && previousBestMeters > 0
      ? Math.floor(previousBestMeters)
      : 0;
  if (dist > best && dist > 0) {
    return best > 0 ? `NOVO RECORDE! (+${dist - best} m)` : 'NOVO RECORDE!';
  }
  if (best > 0) {
    if (dist === best) return 'Você igualou seu recorde!';
    const gap = best - dist;
    return `A ${gap} m do seu recorde!`;
  }
  return '';
}

export function formatQteGesturePrompt(gesture: GestureType | null): {
  readonly glyph: string;
  readonly hint: string;
} {
  switch (gesture) {
    case 'swipe_up':
      return { glyph: '↑', hint: 'DESLIZE PARA CIMA' };
    case 'swipe_down':
      return { glyph: '↓', hint: 'DESLIZE PARA BAIXO' };
    case 'swipe_left':
      return { glyph: '←', hint: 'DESLIZE À ESQUERDA' };
    case 'swipe_right':
      return { glyph: '→', hint: 'DESLIZE À DIREITA' };
    case 'hold_start':
      return { glyph: '◉', hint: 'SEGURE' };
    case 'hold_end':
      return { glyph: '◎', hint: 'SOLTE AGORA!' };
    case 'double_tap':
      return { glyph: '2×', hint: 'TOQUE DUPLO' };
    case 'tap':
    default:
      return { glyph: '●', hint: 'TOQUE!' };
  }
}

export interface FormattedDeathSummary {
  readonly reasonPtBr: string;
  readonly tipPtBr: string;
  readonly codeLabel: string;
}

export function formatDeathSummary(deathCause: DeathCause | null): FormattedDeathSummary {
  if (deathCause === null) {
    return {
      reasonPtBr: 'Corrida encerrada.',
      tipPtBr: 'Toque em REVANCHE / DE NOVO para voltar direto para a pista.',
      codeLabel: 'DESCONHECIDO',
    };
  }
  return {
    reasonPtBr: deathCause.reasonPtBr,
    tipPtBr: deathCause.tipPtBr,
    codeLabel: deathCause.code.replace(/_/g, ' ').toUpperCase(),
  };
}

export function formatBenchmarkText(metrics: PerfMetricsSnapshot): string {
  const heap = metrics.heapUsedMb >= 0 ? `${metrics.heapUsedMb.toFixed(1)} MB` : 'N/D';
  const cold = metrics.coldStartMs > 0 ? `${Math.round(metrics.coldStartMs)} ms` : 'N/D';
  const fps = Math.round(metrics.fpsAvg);
  const p95 = metrics.frameMsP95.toFixed(1);
  return (
    `FPS  ${fps}  | p95 ${p95} ms\n` +
    `DC   ${metrics.drawCalls}  | TRI ${metrics.triangles}\n` +
    `HEAP ${heap} | TIER ${metrics.currentTier.toUpperCase()}\n` +
    `COLD ${cold}`
  );
}

/** Controla economia térmica de render (~30 fps fora de gameplay ativo). */
export function shouldRenderFrameForState(
  screen: UiScreenState,
  nowMs: number,
  lastRenderMs: number,
  idleIntervalMs: number = IDLE_RENDER_INTERVAL_MS,
): boolean {
  if (screen === 'playing') {
    return true;
  }
  return nowMs - lastRenderMs >= idleIntervalMs - 0.5;
}

// ============================================================================
// Dirty-check zero-GC para evitar DOM thrashing por frame
// ============================================================================

export interface DirtyHudFields {
  distanceInt: number;
  bestInt: number;
  coinsInt: number;
  flowInt: number;
  pendingFlowInt: number;
  districtIdx: number;
  speedKmh: number;
  isStumbled: boolean;
  styleRank: string;
  comboCount: number;
  qteActive: boolean;
}

export interface DirtyHudChangeFlags {
  distanceChanged: boolean;
  bestChanged: boolean;
  coinsChanged: boolean;
  flowChanged: boolean;
  districtChanged: boolean;
  speedChanged: boolean;
  stumbleChanged: boolean;
  rankChanged: boolean;
  qteChanged: boolean;
  anyChanged: boolean;
}

/**
 * Compara o snapshot atual contra os últimos valores inteiros/strings pintados
 * no DOM, sinalizando exatamente quais nós precisam atualizar `textContent`.
 * Zero alocação por chamada.
 */
export class DirtyHudTracker {
  private readonly prev: DirtyHudFields = {
    distanceInt: -1,
    bestInt: -1,
    coinsInt: -1,
    flowInt: -1,
    pendingFlowInt: -1,
    districtIdx: -1,
    speedKmh: -1,
    isStumbled: false,
    styleRank: '',
    comboCount: -1,
    qteActive: false,
  };

  private readonly flags: DirtyHudChangeFlags = {
    distanceChanged: false,
    bestChanged: false,
    coinsChanged: false,
    flowChanged: false,
    districtChanged: false,
    speedChanged: false,
    stumbleChanged: false,
    rankChanged: false,
    qteChanged: false,
    anyChanged: false,
  };

  private initialized = false;

  evaluate(snapshot: RunnerSnapshot): DirtyHudChangeFlags {
    const dist = Math.max(0, Math.floor(snapshot.distanceMeters));
    const best = Math.max(0, Math.floor(snapshot.bestDistanceMeters));
    const coins = Math.max(0, Math.floor(snapshot.coins));
    const flow = Math.max(0, Math.floor(snapshot.flowScore));
    const pending = Math.max(0, Math.floor(snapshot.pendingFlow));
    const district = Math.max(0, Math.floor(snapshot.districtIndex));
    const speed = Math.max(0, Math.round(snapshot.speedMps * 3.6));
    const stumbled = snapshot.isStumbled;
    const rank = snapshot.styleRank;
    const combo = Math.max(0, Math.floor(snapshot.comboCount));
    const qteActive = snapshot.qteActive;

    const first = !this.initialized;
    this.initialized = true;

    const f = this.flags;
    f.distanceChanged = first || dist !== this.prev.distanceInt;
    f.bestChanged = first || best !== this.prev.bestInt;
    f.coinsChanged = first || coins !== this.prev.coinsInt;
    f.flowChanged = first || flow !== this.prev.flowInt || pending !== this.prev.pendingFlowInt;
    f.districtChanged = first || district !== this.prev.districtIdx;
    f.speedChanged = first || speed !== this.prev.speedKmh;
    f.stumbleChanged = first || stumbled !== this.prev.isStumbled;
    f.rankChanged =
      first || rank !== this.prev.styleRank || combo !== this.prev.comboCount;
    f.qteChanged = first || qteActive !== this.prev.qteActive;

    f.anyChanged =
      f.distanceChanged ||
      f.bestChanged ||
      f.coinsChanged ||
      f.flowChanged ||
      f.districtChanged ||
      f.speedChanged ||
      f.stumbleChanged ||
      f.rankChanged ||
      f.qteChanged;

    this.prev.distanceInt = dist;
    this.prev.bestInt = best;
    this.prev.coinsInt = coins;
    this.prev.flowInt = flow;
    this.prev.pendingFlowInt = pending;
    this.prev.districtIdx = district;
    this.prev.speedKmh = speed;
    this.prev.isStumbled = stumbled;
    this.prev.styleRank = rank;
    this.prev.comboCount = combo;
    this.prev.qteActive = qteActive;

    return f;
  }

  getLastValues(): Readonly<DirtyHudFields> {
    return this.prev;
  }

  reset(): void {
    this.initialized = false;
    this.prev.distanceInt = -1;
    this.prev.bestInt = -1;
    this.prev.coinsInt = -1;
    this.prev.flowInt = -1;
    this.prev.pendingFlowInt = -1;
    this.prev.districtIdx = -1;
    this.prev.speedKmh = -1;
    this.prev.isStumbled = false;
    this.prev.styleRank = '';
    this.prev.comboCount = -1;
    this.prev.qteActive = false;
  }
}
