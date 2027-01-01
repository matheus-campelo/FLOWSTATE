import { describe, expect, it, vi } from 'vitest';

import { PERFORMANCE_TIERS } from '../core/contracts';
import {
  AdaptiveQualityController,
  QUALITY_PRESETS,
  getQualityPreset,
  getTargetFrameBudgetMs,
} from './quality-presets';

describe('quality-presets', () => {
  it('defines monotonically scaling presets across ultra -> minimal', () => {
    for (let i = 0; i < PERFORMANCE_TIERS.length; i += 1) {
      const tier = PERFORMANCE_TIERS[i]!;
      const preset = getQualityPreset(tier);
      expect(preset.tier).toBe(tier);
      expect(preset.renderScale).toBeGreaterThanOrEqual(0.75);
      expect(preset.renderScale).toBeLessThanOrEqual(1.0);
      expect(preset.blobShadowEnabled).toBe(true);
      expect(preset.particleBudget).toBeGreaterThan(0);

      if (i > 0) {
        const prev = QUALITY_PRESETS[PERFORMANCE_TIERS[i - 1]!];
        expect(preset.renderScale).toBeLessThanOrEqual(prev.renderScale);
        expect(preset.outlineMaxDistanceMeters).toBeLessThanOrEqual(
          prev.outlineMaxDistanceMeters,
        );
        expect(preset.particleBudget).toBeLessThanOrEqual(prev.particleBudget);
      }
    }
    expect(QUALITY_PRESETS.minimal.outlineEnabled).toBe(false);
    expect(getTargetFrameBudgetMs('high')).toBeCloseTo(16.7, 2);
    expect(getTargetFrameBudgetMs('low')).toBeCloseTo(16.7, 2);
  });

  it('aceita a representação binária de 16,7 ms na subtração de dois relógios do navegador', () => {
    const ctrl = new AdaptiveQualityController({ initialTier: 'high' });
    const elapsed = 12345.7 - 12329;
    expect(elapsed).toBeGreaterThan(16.7);
    expect(ctrl.update(elapsed, elapsed / 1000, 60)).toBe('high');
    expect(ctrl.update(16.71, 0.01671, 61)).toBe('medium');
  });

  it('debounces downgrades with cooldown and minimum samples to prevent instant cascade', () => {
    const onTierChange = vi.fn();
    const ctrl = new AdaptiveQualityController({
      initialTier: 'high',
      upgradeHysteresisSec: 45,
      downgradeCooldownSec: 2.5,
      minSamplesForDowngrade: 30,
      onTierChange,
    });

    // First 29 high-frame-time samples must NOT downgrade yet.
    for (let i = 0; i < 29; i += 1) {
      expect(ctrl.update(20.0, 0.016)).toBe('high');
    }
    expect(onTierChange).not.toHaveBeenCalled();

    // On the 30th sample, downgrade high -> medium.
    expect(ctrl.update(20.0, 0.016)).toBe('medium');
    expect(onTierChange).toHaveBeenCalledWith('high', 'medium', 'downgrade');

    // Immediate burst over 50 ms even with 40 samples must NOT cascade medium -> low.
    expect(ctrl.update(25.0, 0.016, 40)).toBe('medium');
    expect(ctrl.update(25.0, 0.016, 40)).toBe('medium');
    expect(ctrl.update(25.0, 0.016, 40)).toBe('medium');
    expect(onTierChange).toHaveBeenCalledTimes(1);

    // After 2.5 s cooldown passes, low sample count (10 < 30) still blocks downgrade.
    expect(ctrl.update(25.0, 2.6, 10)).toBe('medium');
    expect(onTierChange).toHaveBeenCalledTimes(1);

    // Once cooldown elapsed AND >=30 samples measured in medium, drop to low.
    expect(ctrl.update(25.0, 0.016, 30)).toBe('low');
    expect(ctrl.currentPreset.targetFps).toBe(60);

    // Low still targets 60 fps during gameplay.
    expect(ctrl.update(16.6, 3.0, 60)).toBe('low');

    // Above 16.7 ms after cooldown + samples -> minimal.
    expect(ctrl.update(25.0, 0.016, 30)).toBe('minimal');

    // Floor clamp at minimal.
    expect(ctrl.update(90.0, 5.0, 60)).toBe('minimal');
  });

  it('enforces 30-60s hysteresis and post-downgrade cooldown before upgrading', () => {
    const onTierChange = vi.fn();
    const ctrl = new AdaptiveQualityController({
      initialTier: 'medium',
      upgradeHysteresisSec: 40,
      postDowngradeCooldownSec: 30,
      downgradeCooldownSec: 2.5,
      minSamplesForDowngrade: 1,
      upgradeHeadroomRatio: 0.72,
      onTierChange,
    });

    // Fast frames (10 ms <= 16.7 * 0.72 = 12.024 ms) for 39 s: must NOT upgrade yet.
    expect(ctrl.update(10.0, 39)).toBe('medium');
    expect(ctrl.upgradeProgress01).toBeCloseTo(39 / 40, 2);

    // At 40 s sustained headroom: upgrades to high.
    expect(ctrl.update(10.0, 1.5)).toBe('high');
    expect(onTierChange).toHaveBeenCalledWith('medium', 'high', 'upgrade');

    // Sudden spike downgrades and starts post-downgrade cooldown.
    expect(ctrl.update(20.0, 0.5, 30)).toBe('medium');
    // During 30 s cooldown, fast frames do not accumulate upgrade progress.
    expect(ctrl.update(9.0, 29)).toBe('medium');
    expect(ctrl.upgradeProgress01).toBe(0);
    // Finish cooldown + 40 s hysteresis to recover.
    expect(ctrl.update(9.0, 2)).toBe('medium');
    expect(ctrl.update(9.0, 40)).toBe('high');
  });

  it('resets upgrade timer if frameMs hovers near limit without headroom', () => {
    const ctrl = new AdaptiveQualityController({
      initialTier: 'medium',
      upgradeHysteresisSec: 30,
      upgradeHeadroomRatio: 0.72,
    });

    expect(ctrl.update(10.0, 25)).toBe('medium');
    // 14.5 ms is safe from downgrade (<=16.7) but lacks upgrade headroom (>12.02).
    expect(ctrl.update(14.5, 1)).toBe('medium');
    expect(ctrl.upgradeProgress01).toBe(0);
  });

  it('supports manual tier lock and re-enabling auto mode', () => {
    const ctrl = new AdaptiveQualityController({
      initialTier: 'high',
      minSamplesForDowngrade: 1,
    });
    expect(ctrl.setManualTier('low', true)).toBe('low');
    expect(ctrl.isManualLocked).toBe(true);

    // Auto downgrade ignored while locked.
    expect(ctrl.update(80, 1, 60)).toBe('low');

    ctrl.setAutoEnabled(true);
    expect(ctrl.isManualLocked).toBe(false);
    expect(ctrl.update(80, 1, 60)).toBe('minimal');
  });
});
