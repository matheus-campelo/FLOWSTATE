import { describe, expect, it } from 'vitest';
import { createEventBus } from './event-bus';
import { createInitialRunnerSnapshot, STYLE_RANK_MULTIPLIERS } from './contracts';
import {
  DEFAULT_STYLE_RANK_CONFIG,
  ON_BEAT_BONUS_MULTIPLIER,
  StyleRankSystem,
  createStyleRankSystem,
} from './style-rank';

describe('StyleRankSystem', () => {
  it('progresses from D through C, B, A, S to S+ with matching multipliers (1x..8x)', () => {
    const bus = createEventBus();
    const transitions: string[] = [];
    bus.on('style:rank_change', (ev) => {
      transitions.push(`${ev.previousRank}->${ev.newRank}:${ev.multiplier}x`);
    });

    const sys = createStyleRankSystem({ eventBus: bus });
    expect(sys.getRank()).toBe('D');
    expect(sys.getMultiplier()).toBe(STYLE_RANK_MULTIPLIERS.D);
    expect(sys.getComboIntensity()).toBe(0);

    // Push past C (30), B (70), A (120), S (180), S+ (260).
    for (let i = 0; i < 12; i += 1) {
      sys.registerAction('trick'); // +26 meter each -> 312 total
    }

    expect(sys.getRank()).toBe('S+');
    expect(sys.getMultiplier()).toBe(8);
    expect(sys.getPeakRank()).toBe('S+');
    expect(sys.getComboIntensity()).toBe(1);
    expect(transitions).toEqual([
      'D->C:2x',
      'C->B:3x',
      'B->A:4x',
      'A->S:6x',
      'S->S+:8x',
    ]);
  });

  it('applies optional +25% ON BEAT bonus without punishing off-beat play', () => {
    const offBeatSys = new StyleRankSystem();
    const onBeatSys = new StyleRankSystem();

    const offPoints = offBeatSys.registerAction('vault', { onBeat: false });
    const onPoints = onBeatSys.registerAction('vault', { onBeat: true });

    expect(offPoints).toBe(75);
    expect(onPoints).toBe(Math.round(75 * ON_BEAT_BONUS_MULTIPLIER));
    expect(onBeatSys.getOnBeatStreak()).toBe(1);
    expect(offBeatSys.getOnBeatStreak()).toBe(0);

    // Continuing off-beat never reduces score, rank, or comboCount.
    const prevScore = onBeatSys.getScore();
    const prevCombo = onBeatSys.getComboCount();
    const gain = onBeatSys.registerAction('near_miss', { onBeat: false });
    expect(gain).toBeGreaterThan(0);
    expect(onBeatSys.getScore()).toBe(prevScore + gain);
    expect(onBeatSys.getComboCount()).toBe(prevCombo + 1);
    expect(onBeatSys.getOnBeatStreak()).toBe(0);
  });

  it('does not break onBeatStreak on passive coins', () => {
    const sys = createStyleRankSystem();
    sys.registerAction('vault', { onBeat: true });
    expect(sys.getOnBeatStreak()).toBe(1);
    sys.registerAction('coin', { onBeat: false });
    expect(sys.getOnBeatStreak()).toBe(1);
  });

  it('decays style meter over dt after grace period and returns to D', () => {
    const sys = createStyleRankSystem();
    sys.registerAction('transition_perfect'); // +45 meter -> rank C
    expect(sys.getRank()).toBe('C');

    // During grace period (2.2 s), meter stays constant.
    sys.update(DEFAULT_STYLE_RANK_CONFIG.decayGraceSec * 0.5);
    expect(sys.getStyleMeter()).toBe(45);
    expect(sys.getRank()).toBe('C');

    // After grace period expires, decay proceeds strictly by dt.
    sys.update(DEFAULT_STYLE_RANK_CONFIG.decayGraceSec);
    expect(sys.getStyleMeter()).toBeLessThan(45);

    // Long idle drains completely back to D and resets combo.
    sys.update(10.0);
    expect(sys.getStyleMeter()).toBe(0);
    expect(sys.getRank()).toBe('D');
    expect(sys.getComboCount()).toBe(0);
    expect(sys.getComboIntensity()).toBe(0);
  });

  it('accumulates continuous grind points and syncs snapshot in-place', () => {
    const sys = createStyleRankSystem();
    const snap = createInitialRunnerSnapshot();

    const awarded = sys.addGrindTime(0.5, true);
    expect(awarded).toBeGreaterThan(0);
    expect(sys.getScore()).toBe(awarded);

    sys.copyToSnapshot(snap);
    expect(snap.styleRank).toBe(sys.getRank());
    expect(snap.comboMultiplier).toBe(sys.getMultiplier());
    expect(snap.flowScore).toBe(sys.getScore());
    expect(snap.comboIntensity).toBeCloseTo(sys.getComboIntensity(), 6);
    expect(snap.onBeatStreak).toBe(sys.getOnBeatStreak());
  });

  it('breakCombo resets rank to D while preserving total score', () => {
    const bus = createEventBus();
    const events: string[] = [];
    bus.on('style:rank_change', (e) => events.push(`${e.previousRank}->${e.newRank}`));

    const sys = createStyleRankSystem({ eventBus: bus });
    sys.registerAction('transition_perfect');
    const savedScore = sys.getScore();
    expect(sys.getRank()).toBe('C');

    sys.breakCombo();
    expect(sys.getRank()).toBe('D');
    expect(sys.getComboCount()).toBe(0);
    expect(sys.getScore()).toBe(savedScore);
    expect(events[events.length - 1]).toBe('C->D');
  });
});
