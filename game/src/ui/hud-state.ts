/**
 * FLOWSTATE — Estado puro da UI, formatadores, dirty-checking e sync zero-GC de chunks.
 *
 * Sem dependências de DOM, Three.js ou Capacitor (totalmente testável em Node/Vitest).
 */

import type {
  DeathCause,
  ModalityId,
  PerfMetricsSnapshot,
  PerformanceTier,
  RunnerSnapshot,
  StyleRank,
} from '../core/contracts';
import type { ActiveChunkEntry } from '../core/hfsm';
import type { ActiveChunkView } from '../render/world-renderer';
import type { ActiveChunkSlot } from '../track/chunk-streamer';

/** Callback zero-GC para consultar se o coletável `(instanceId, index)` já foi coletado. */
export type CollectibleCollectedChecker = (
  instanceId: number,
  collectibleIndex: number,
) => boolean;

/** Estados principais de tela da UI. */
export type UiScreenState = 'title' | 'playing' | 'paused' | 'gameover';

/** Seleção de preset de qualidade (inclui modo automático adaptativo). */
export type QualitySelection = 'auto' | PerformanceTier;

/** Selos transitórios curtos de ação no HUD. */
export type UiEventBadgeKind =
  | 'vault'
  | 'wall_run'
  | 'near_miss'
  | 'district'
  | 'grind'
  | 'trick'
  | 'transition'
  | 'perfect'
  | 'on_beat';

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
  auto: 'AUTO',
  ultra: 'ULTRA',
  high: 'ALTA',
  medium: 'MÉDIA',
  low: 'BAIXA',
  minimal: 'MÍNIMA',
} as const;

/** Paleta HQ Hi-Fi Rush para o selo de Style Rank (nunca preto puro). */
export const STYLE_RANK_COLORS: Readonly<
  Record<StyleRank, { readonly bg: string; readonly fg: string }>
> = {
  D: { bg: '#59518a', fg: '#faf8f2' },
  C: { bg: '#29c7ff', fg: '#171130' },
  B: { bg: '#00e5b0', fg: '#171130' },
  A: { bg: '#ffd426', fg: '#171130' },
  S: { bg: '#ff6b2b', fg: '#faf8f2' },
  'S+': { bg: '#ff3da5', fg: '#faf8f2' },
} as const;

/**
 * Máquina de estados enxuta e previsível para o ciclo de telas do M0/M1:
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
  return `DISTRITO ${safe + 1}`;
}

export function formatDistrictNumber(districtIndex: number): string {
  const safe = Number.isFinite(districtIndex) && districtIndex >= 0 ? Math.floor(districtIndex) : 0;
  return String(safe + 1);
}

export function formatSpeedKmh(speedMps: number): string {
  const safe = Number.isFinite(speedMps) && speedMps > 0 ? speedMps : 0;
  return `${Math.round(safe * 3.6)} km/h`;
}

export function formatModalityLabel(modality: ModalityId): string {
  switch (modality) {
    case 'skate':
      return 'SKATE';
    case 'surf':
      return 'SURF';
    case 'snowboard':
      return 'SNOW';
    case 'parkour':
    default:
      return 'PARKOUR';
  }
}

export function formatStyleRankLabel(rank: StyleRank, multiplier: number): string {
  const safeMult = Number.isFinite(multiplier) && multiplier >= 1 ? Math.round(multiplier) : 1;
  return `${rank} ×${safeMult}`;
}

export function formatTrickLabel(trickName: string | null): string {
  if (trickName === null || trickName.length === 0) {
    return '';
  }
  return trickName.replace(/_/g, ' ').toUpperCase();
}

export function formatOnBeatPopup(streak: number): string {
  const safeStreak = Number.isFinite(streak) && streak > 1 ? Math.floor(streak) : 1;
  return safeStreak > 1 ? `ON BEAT +25% ×${safeStreak}` : 'ON BEAT +25%';
}

export function computeRatioPercent(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) {
    return 0;
  }
  if (ratio >= 1) {
    return 100;
  }
  return Math.round(ratio * 100);
}

export interface FormattedDeathSummary {
  readonly reasonPtBr: string;
  readonly tipPtBr: string;
  readonly codeLabel: string;
}

export function formatDeathSummary(deathCause: DeathCause | null): FormattedDeathSummary {
  if (deathCause === null) {
    return {
      reasonPtBr: 'Corrida encerrada inesperadamente.',
      tipPtBr: 'Toque em DE NOVO para voltar direto para a pista.',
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
  const heap =
    metrics.heapUsedMb >= 0 ? `${metrics.heapUsedMb.toFixed(1)} MB` : 'N/D';
  const cold =
    metrics.coldStartMs > 0 ? `${Math.round(metrics.coldStartMs)} ms` : 'N/D';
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
  districtIdx: number;
  speedKmh: number;
  isStumbled: boolean;
  styleRank: string;
  comboCount: number;
  comboMultiplier: number;
  comboIntensityPct: number;
  modality: ModalityId;
  ollieChargePct: number;
  isGrinding: boolean;
  activeTrick: string | null;
  onBeatStreak: number;
}

export interface DirtyHudChangeFlags {
  distanceChanged: boolean;
  bestChanged: boolean;
  coinsChanged: boolean;
  districtChanged: boolean;
  speedChanged: boolean;
  stumbleChanged: boolean;
  rankChanged: boolean;
  comboIntensityChanged: boolean;
  modalityChanged: boolean;
  ollieChanged: boolean;
  grindChanged: boolean;
  trickChanged: boolean;
  onBeatStreakChanged: boolean;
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
    districtIdx: -1,
    speedKmh: -1,
    isStumbled: false,
    styleRank: '',
    comboCount: -1,
    comboMultiplier: -1,
    comboIntensityPct: -1,
    modality: 'parkour',
    ollieChargePct: -1,
    isGrinding: false,
    activeTrick: null,
    onBeatStreak: -1,
  };

  private readonly flags: DirtyHudChangeFlags = {
    distanceChanged: false,
    bestChanged: false,
    coinsChanged: false,
    districtChanged: false,
    speedChanged: false,
    stumbleChanged: false,
    rankChanged: false,
    comboIntensityChanged: false,
    modalityChanged: false,
    ollieChanged: false,
    grindChanged: false,
    trickChanged: false,
    onBeatStreakChanged: false,
    anyChanged: false,
  };

  private initialized = false;

  evaluate(snapshot: RunnerSnapshot): DirtyHudChangeFlags {
    const dist = Math.max(0, Math.floor(snapshot.distanceMeters));
    const best = Math.max(0, Math.floor(snapshot.bestDistanceMeters));
    const coins = Math.max(0, Math.floor(snapshot.coins));
    const district = Math.max(0, Math.floor(snapshot.districtIndex));
    const speed = Math.max(0, Math.round(snapshot.speedMps * 3.6));
    const stumbled = snapshot.isStumbled;
    const rank = snapshot.styleRank;
    const combo = Math.max(0, Math.floor(snapshot.comboCount));
    const mult = Math.max(1, Math.round(snapshot.comboMultiplier));
    const intensityPct = computeRatioPercent(snapshot.comboIntensity);
    const modality = snapshot.modality;
    const olliePct = computeRatioPercent(snapshot.ollieChargeRatio);
    const grinding = snapshot.isGrinding;
    const trick = snapshot.activeTrick;
    const beatStreak = Math.max(0, Math.floor(snapshot.onBeatStreak));

    const first = !this.initialized;
    this.initialized = true;

    const f = this.flags;
    f.distanceChanged = first || dist !== this.prev.distanceInt;
    f.bestChanged = first || best !== this.prev.bestInt;
    f.coinsChanged = first || coins !== this.prev.coinsInt;
    f.districtChanged = first || district !== this.prev.districtIdx;
    f.speedChanged = first || speed !== this.prev.speedKmh;
    f.stumbleChanged = first || stumbled !== this.prev.isStumbled;
    f.rankChanged =
      first ||
      rank !== this.prev.styleRank ||
      combo !== this.prev.comboCount ||
      mult !== this.prev.comboMultiplier;
    f.comboIntensityChanged = first || intensityPct !== this.prev.comboIntensityPct;
    f.modalityChanged = first || modality !== this.prev.modality;
    f.ollieChanged = first || olliePct !== this.prev.ollieChargePct;
    f.grindChanged = first || grinding !== this.prev.isGrinding;
    f.trickChanged = first || trick !== this.prev.activeTrick;
    f.onBeatStreakChanged = first || beatStreak !== this.prev.onBeatStreak;

    f.anyChanged =
      f.distanceChanged ||
      f.bestChanged ||
      f.coinsChanged ||
      f.districtChanged ||
      f.speedChanged ||
      f.stumbleChanged ||
      f.rankChanged ||
      f.comboIntensityChanged ||
      f.modalityChanged ||
      f.ollieChanged ||
      f.grindChanged ||
      f.trickChanged ||
      f.onBeatStreakChanged;

    this.prev.distanceInt = dist;
    this.prev.bestInt = best;
    this.prev.coinsInt = coins;
    this.prev.districtIdx = district;
    this.prev.speedKmh = speed;
    this.prev.isStumbled = stumbled;
    this.prev.styleRank = rank;
    this.prev.comboCount = combo;
    this.prev.comboMultiplier = mult;
    this.prev.comboIntensityPct = intensityPct;
    this.prev.modality = modality;
    this.prev.ollieChargePct = olliePct;
    this.prev.isGrinding = grinding;
    this.prev.activeTrick = trick;
    this.prev.onBeatStreak = beatStreak;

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
    this.prev.districtIdx = -1;
    this.prev.speedKmh = -1;
    this.prev.isStumbled = false;
    this.prev.styleRank = '';
    this.prev.comboCount = -1;
    this.prev.comboMultiplier = -1;
    this.prev.comboIntensityPct = -1;
    this.prev.modality = 'parkour';
    this.prev.ollieChargePct = -1;
    this.prev.isGrinding = false;
    this.prev.activeTrick = null;
    this.prev.onBeatStreak = -1;
  }
}

// ============================================================================
// Buffer pré-alocado para sincronizar ChunkStreamer -> HFSM & WorldRenderer
// ============================================================================

interface MutableActiveChunkEntry {
  chunk: ActiveChunkEntry['chunk'];
  zStartMeters: number;
  instanceId: number;
}

interface MutableActiveChunkView {
  descriptor: ActiveChunkView['descriptor'];
  startZ: number;
  collectedMask: number;
}

/**
 * Converte `readonly ActiveChunkSlot[]` em arrays reutilizáveis de
 * `ActiveChunkEntry` (HFSM) e `ActiveChunkView` (WorldRenderer) com zero GC
 * (nenhum `.map()`, nenhum `new Set()`, nenhum objeto criado por frame).
 */
export class ChunkSyncBuffer {
  private readonly entryPool: MutableActiveChunkEntry[] = [];
  private readonly viewPool: MutableActiveChunkView[] = [];
  private readonly activeEntries: MutableActiveChunkEntry[] = [];
  private readonly activeViews: MutableActiveChunkView[] = [];
  private readonly capacity: number;

  constructor(maxSlots: number, placeholderChunk: ActiveChunkEntry['chunk']) {
    this.capacity = Math.max(1, maxSlots);
    for (let i = 0; i < this.capacity; i += 1) {
      this.entryPool.push({
        chunk: placeholderChunk,
        zStartMeters: 0,
        instanceId: 0,
      });
      this.viewPool.push({
        descriptor: placeholderChunk,
        startZ: 0,
        collectedMask: 0,
      });
    }
  }

  /**
   * Atualiza os buffers in-place a partir dos slots ativos do streamer e
   * opcionalmente calcula `collectedMask` usando o checker por instância da HFSM.
   */
  sync(
    slots: readonly ActiveChunkSlot[],
    isCollectibleCollected?: CollectibleCollectedChecker,
  ): number {
    let count = 0;
    const limit = Math.min(slots.length, this.capacity);

    for (let i = 0; i < limit; i += 1) {
      const slot = slots[i];
      if (slot === undefined || !slot.active) {
        continue;
      }

      const entry = this.entryPool[count];
      const view = this.viewPool[count];
      if (entry === undefined || view === undefined) {
        break;
      }

      entry.chunk = slot.descriptor;
      entry.zStartMeters = slot.zStartMeters;
      entry.instanceId = slot.instanceId;

      view.descriptor = slot.descriptor;
      view.startZ = slot.zStartMeters;

      let mask = 0;
      if (isCollectibleCollected !== undefined) {
        const collectibles = slot.descriptor.collectibles;
        const maxBits = Math.min(31, collectibles.length);
        for (let c = 0; c < maxBits; c += 1) {
          if (isCollectibleCollected(slot.instanceId, c)) {
            mask |= 1 << c;
          }
        }
      }
      view.collectedMask = mask;

      this.activeEntries[count] = entry;
      this.activeViews[count] = view;
      count += 1;
    }

    this.activeEntries.length = count;
    this.activeViews.length = count;
    return count;
  }

  getEntries(): readonly ActiveChunkEntry[] {
    return this.activeEntries;
  }

  getViews(): readonly ActiveChunkView[] {
    return this.activeViews;
  }
}
