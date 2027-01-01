import type { PerformanceTier, QualityPresetConfig } from '../core/contracts';
import { PERFORMANCE_TIERS } from '../core/contracts';

/**
 * Presets de qualidade adaptativa para mobile (Ultra -> Minimal).
 * Ajustam escala de resolução, distância de contorno e partículas sem
 * comprometer leitura de pista nem jogabilidade.
 */
export const QUALITY_PRESETS: Readonly<Record<PerformanceTier, QualityPresetConfig>> = {
  ultra: {
    tier: 'ultra',
    renderScale: 1.0,
    outlineEnabled: true,
    outlineMaxDistanceMeters: 90,
    blobShadowEnabled: true,
    particleBudget: 64,
    targetFps: 60,
    halftoneEnabled: true,
  },
  high: {
    tier: 'high',
    renderScale: 1.0,
    outlineEnabled: true,
    outlineMaxDistanceMeters: 70,
    blobShadowEnabled: true,
    particleBudget: 48,
    targetFps: 60,
    halftoneEnabled: true,
  },
  medium: {
    tier: 'medium',
    renderScale: 0.88,
    outlineEnabled: true,
    outlineMaxDistanceMeters: 48,
    blobShadowEnabled: true,
    particleBudget: 32,
    targetFps: 60,
    halftoneEnabled: false,
  },
  low: {
    tier: 'low',
    renderScale: 0.8,
    outlineEnabled: true,
    outlineMaxDistanceMeters: 28,
    blobShadowEnabled: true,
    particleBudget: 16,
    targetFps: 60,
    halftoneEnabled: false,
  },
  minimal: {
    tier: 'minimal',
    renderScale: 0.75,
    outlineEnabled: false,
    outlineMaxDistanceMeters: 0,
    blobShadowEnabled: true,
    particleBudget: 8,
    targetFps: 60,
    halftoneEnabled: false,
  },
} as const;

export type QualityChangeReason = 'downgrade' | 'upgrade' | 'manual';

export type QualityChangeCallback = (
  previousTier: PerformanceTier,
  newTier: PerformanceTier,
  reason: QualityChangeReason,
) => void;

export interface AdaptiveQualityOptions {
  /** Tier inicial (padrão `'high'`). */
  readonly initialTier?: PerformanceTier;
  /** Tempo de estabilidade (s) antes de tentar subir tier (histerese 30–60 s; padrão 45 s). */
  readonly upgradeHysteresisSec?: number;
  /** Folga relativa sobre o orçamento alvo para permitir subida (ex.: 0.72 = ≤72% do budget). */
  readonly upgradeHeadroomRatio?: number;
  /** Tempo mínimo de estabilidade (s) após downgrade antes de tentar subir novamente (padrão 45 s). */
  readonly postDowngradeCooldownSec?: number;
  /** Tempo mínimo (s) entre downgrades sucessivos para evitar cascata instantânea (padrão 2.5 s). */
  readonly downgradeCooldownSec?: number;
  /** Mínimo de amostras medidas no tier atual antes de permitir downgrade (padrão 30 frames). */
  readonly minSamplesForDowngrade?: number;
  /** Tempo de aquecimento inicial ignorado (s) para não penalizar cold start (padrão 0 s). */
  readonly warmupSec?: number;
  /** Se verdadeiro, inicia em modo manual sem auto-ajuste. */
  readonly manualLocked?: boolean;
  /** Callback síncrono chamado apenas quando o tier realmente muda. */
  readonly onTierChange?: QualityChangeCallback;
}

/** Retorna o preset imutável correspondente ao tier informado. */
export function getQualityPreset(tier: PerformanceTier): QualityPresetConfig {
  return QUALITY_PRESETS[tier];
}

/** Retorna o orçamento de tempo por frame em ms para o FPS alvo do preset. */
export function getTargetFrameBudgetMs(tier: PerformanceTier): number {
  const preset = QUALITY_PRESETS[tier];
  // 16.7 ms para 60 fps (contrato mobile-performance.md), 33.4 ms para 30 fps.
  return preset.targetFps === 60 ? 16.7 : 33.4;
}

/**
 * Controlador de qualidade adaptativa sem dependências de Three.js/DOM.
 * - Downgrade com debounce (cooldown mínimo entre quedas + mínimo de amostras no tier atual).
 * - Histerese longa (30–60 s) antes de subir tier para evitar oscilação térmica.
 */
export class AdaptiveQualityController {
  private tierIndex: number;
  private readonly upgradeHysteresisSec: number;
  private readonly upgradeHeadroomRatio: number;
  private readonly postDowngradeCooldownSec: number;
  private readonly downgradeCooldownSec: number;
  private readonly minSamplesForDowngrade: number;
  private readonly warmupSec: number;
  private manualLocked: boolean;
  private readonly onTierChange: QualityChangeCallback | undefined;

  private elapsedSec = 0;
  private underBudgetAccumSec = 0;
  private cooldownRemainingSec = 0;
  private downgradeCooldownRemainingSec = 0;
  private callsInCurrentTier = 0;

  constructor(options: AdaptiveQualityOptions = {}) {
    const initialTier = options.initialTier ?? 'high';
    const foundIndex = PERFORMANCE_TIERS.indexOf(initialTier);
    this.tierIndex = foundIndex >= 0 ? foundIndex : 1;
    this.upgradeHysteresisSec = options.upgradeHysteresisSec ?? 45;
    this.upgradeHeadroomRatio = options.upgradeHeadroomRatio ?? 0.72;
    this.postDowngradeCooldownSec = options.postDowngradeCooldownSec ?? 45;
    this.downgradeCooldownSec = options.downgradeCooldownSec ?? 2.5;
    this.minSamplesForDowngrade = Math.max(1, Math.floor(options.minSamplesForDowngrade ?? 30));
    this.warmupSec = options.warmupSec ?? 0;
    this.manualLocked = options.manualLocked ?? false;
    this.onTierChange = options.onTierChange;
  }

  get currentTier(): PerformanceTier {
    return PERFORMANCE_TIERS[this.tierIndex] ?? 'medium';
  }

  get currentPreset(): QualityPresetConfig {
    return QUALITY_PRESETS[this.currentTier];
  }

  get isManualLocked(): boolean {
    return this.manualLocked;
  }

  get upgradeProgress01(): number {
    if (this.upgradeHysteresisSec <= 0) {
      return 1;
    }
    const ratio = this.underBudgetAccumSec / this.upgradeHysteresisSec;
    return ratio < 0 ? 0 : ratio > 1 ? 1 : ratio;
  }

  /** Define o tier manualmente e opcionalmente trava o auto-ajuste. */
  setManualTier(tier: PerformanceTier, lockAuto = true): PerformanceTier {
    const targetIndex = PERFORMANCE_TIERS.indexOf(tier);
    if (targetIndex < 0) {
      return this.currentTier;
    }
    this.manualLocked = lockAuto;
    this.underBudgetAccumSec = 0;
    this.cooldownRemainingSec = 0;
    this.downgradeCooldownRemainingSec = 0;
    this.callsInCurrentTier = 0;

    if (targetIndex !== this.tierIndex) {
      const previous = this.currentTier;
      this.tierIndex = targetIndex;
      const next = this.currentTier;
      this.onTierChange?.(previous, next, 'manual');
    }
    return this.currentTier;
  }

  /** Habilita ou desabilita o bloqueio manual do controlador adaptativo. */
  setAutoEnabled(enabled: boolean): void {
    this.manualLocked = !enabled;
    if (enabled) {
      this.underBudgetAccumSec = 0;
      this.downgradeCooldownRemainingSec = 0;
      this.callsInCurrentTier = 0;
    }
  }

  /**
   * Atualiza o controlador com `frameMsP95` atual, `dtSec` decorrido e contagem
   * opcional de amostras medidas no tier atual (`sampleCount`).
   * Zero alocações por chamada.
   */
  update(frameMsP95: number, dtSec: number, sampleCount?: number): PerformanceTier {
    if (dtSec > 0) {
      this.elapsedSec += dtSec;
    }
    if (this.cooldownRemainingSec > 0 && dtSec > 0) {
      this.cooldownRemainingSec -= dtSec;
      if (this.cooldownRemainingSec < 0) {
        this.cooldownRemainingSec = 0;
      }
    }
    if (this.downgradeCooldownRemainingSec > 0 && dtSec > 0) {
      this.downgradeCooldownRemainingSec -= dtSec;
      if (this.downgradeCooldownRemainingSec < 0) {
        this.downgradeCooldownRemainingSec = 0;
      }
    }

    if (this.manualLocked || this.elapsedSec < this.warmupSec || !(frameMsP95 > 0)) {
      return this.currentTier;
    }

    this.callsInCurrentTier += 1;
    const measuredSamples = sampleCount !== undefined ? sampleCount : this.callsInCurrentTier;

    const activeTier = this.currentTier;
    const budgetMs = getTargetFrameBudgetMs(activeTier);
    const maxIndex = PERFORMANCE_TIERS.length - 1;

    // 1. Downgrade com debounce (exige cooldown entre quedas + amostras mínimas no tier atual).
    // Subtrair timestamps pode produzir 16.700000000000728 ms em uma tela de 60 Hz.
    if (frameMsP95 > budgetMs + 1e-6) {
      this.underBudgetAccumSec = 0;
      if (
        this.tierIndex < maxIndex &&
        this.downgradeCooldownRemainingSec <= 0 &&
        measuredSamples >= this.minSamplesForDowngrade
      ) {
        const previous = activeTier;
        this.tierIndex += 1;
        this.cooldownRemainingSec = this.postDowngradeCooldownSec;
        this.downgradeCooldownRemainingSec = this.downgradeCooldownSec;
        this.callsInCurrentTier = 0;
        const next = this.currentTier;
        this.onTierChange?.(previous, next, 'downgrade');
      }
      return this.currentTier;
    }

    // 2. Histerese para subir de tier apenas se houver folga real sustentada.
    if (this.tierIndex === 0 || this.cooldownRemainingSec > 0) {
      this.underBudgetAccumSec = 0;
      return this.currentTier;
    }

    const candidateTier = PERFORMANCE_TIERS[this.tierIndex - 1] ?? activeTier;
    const candidateBudgetMs = getTargetFrameBudgetMs(candidateTier);
    const upgradeCeilingMs = candidateBudgetMs * this.upgradeHeadroomRatio;

    if (frameMsP95 <= upgradeCeilingMs) {
      if (dtSec > 0) {
        this.underBudgetAccumSec += dtSec;
      }
      if (this.underBudgetAccumSec >= this.upgradeHysteresisSec) {
        const previous = activeTier;
        this.tierIndex -= 1;
        this.underBudgetAccumSec = 0;
        this.callsInCurrentTier = 0;
        const next = this.currentTier;
        this.onTierChange?.(previous, next, 'upgrade');
      }
    } else {
      // Decai suavemente em vez de acumular em zona limite.
      this.underBudgetAccumSec = 0;
    }

    return this.currentTier;
  }

  /** Reinicia temporizadores sem alterar o tier manualmente escolhido. */
  resetTimers(): void {
    this.elapsedSec = 0;
    this.underBudgetAccumSec = 0;
    this.cooldownRemainingSec = 0;
    this.downgradeCooldownRemainingSec = 0;
    this.callsInCurrentTier = 0;
  }
}
