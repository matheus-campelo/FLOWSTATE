import { describe, expect, it } from 'vitest';

import {
  DEATH_CAUSE_MESSAGES,
  createInitialPerfMetricsSnapshot,
  createInitialRunnerSnapshot,
  type DeathCause,
  type DeathCauseCode,
  type ObstacleKind,
} from '../core/contracts';
import { QTE_PRESETS } from '../core/kinetic-qte';
import { courseAt } from '../modes/parkour/arara-course';
import { AraraRace } from '../modes/parkour/arara-race';
import {
  Bitset128,
  DirtyHudTracker,
  IDLE_RENDER_INTERVAL_MS,
  UiStateMachine,
  formatBenchmarkText,
  formatCoins,
  formatDeathSummary,
  formatDistanceMeters,
  formatDistanceValue,
  formatDistrictLabel,
  formatDistrictNumber,
  formatQteGesturePrompt,
  formatQuaseRecordMessage,
  formatSpeedKmh,
  shouldRenderFrameForState,
} from './hud-state';

describe('UI formatting helpers', () => {
  it('formats distance, coins, lap/district, speed, QTE prompt and Quase PB comparison cleanly', () => {
    expect(formatDistanceValue(0)).toBe('0');
    expect(formatDistanceValue(-12.5)).toBe('0');
    expect(formatDistanceValue(148.9)).toBe('148');
    expect(formatDistanceMeters(148.9)).toBe('148 m');

    expect(formatCoins(0)).toBe('0');
    expect(formatCoins(-3)).toBe('0');
    expect(formatCoins(27.8)).toBe('27');

    expect(formatDistrictLabel(0)).toBe('VOLTA 1');
    expect(formatDistrictLabel(2)).toBe('VOLTA 3');
    expect(formatDistrictNumber(0)).toBe('1');
    expect(formatDistrictNumber(4)).toBe('5');

    expect(formatSpeedKmh(14)).toBe('50 km/h');
    expect(formatSpeedKmh(20)).toBe('72 km/h');
    expect(formatSpeedKmh(-1)).toBe('0 km/h');

    expect(formatQuaseRecordMessage(245, 260)).toBe('A 15 m do seu recorde!');
    expect(formatQuaseRecordMessage(290, 260)).toBe('NOVO RECORDE! (+30 m)');
    expect(formatQuaseRecordMessage(120, 0)).toBe('NOVO RECORDE!');
    expect(formatQuaseRecordMessage(0, 0)).toBe('');

    expect(formatQteGesturePrompt('swipe_up')).toEqual({
      glyph: '↑',
      hint: 'DESLIZE PARA CIMA',
    });
    expect(formatQteGesturePrompt('hold_end')).toEqual({
      glyph: '◎',
      hint: 'SOLTE AGORA!',
    });
    expect(formatQteGesturePrompt('tap')).toEqual({
      glyph: '●',
      hint: 'TOQUE!',
    });
  });

  it('formats fair-death summaries using PT-BR DeathCause fields', () => {
    const codes: readonly DeathCauseCode[] = [
      'frontal_collision',
      'overhead_collision',
      'low_obstacle_trip',
      'double_stumble',
      'gap_fall',
    ];
    for (const code of codes) {
      const msg = DEATH_CAUSE_MESSAGES[code];
      const obstacleKind: ObstacleKind =
        code === 'gap_fall'
          ? 'gap'
          : code === 'overhead_collision'
            ? 'high_beam'
            : code === 'low_obstacle_trip'
              ? 'low_barrier'
              : 'full_wall';
      const cause: DeathCause = {
        code,
        reasonPtBr: msg.reasonPtBr,
        tipPtBr: msg.tipPtBr,
        obstacleKind,
        chunkId: 'arara_lap_0',
        distanceMeters: 215,
        secondsSinceTransition: -1,
      };
      const formatted = formatDeathSummary(cause);
      expect(formatted.reasonPtBr).toBe(msg.reasonPtBr);
      expect(formatted.tipPtBr).toBe(msg.tipPtBr);
      expect(formatted.codeLabel).toBe(code.replace(/_/g, ' ').toUpperCase());
    }

    const fallback = formatDeathSummary(null);
    expect(fallback.reasonPtBr.length).toBeGreaterThan(0);
    expect(fallback.tipPtBr.length).toBeGreaterThan(0);
  });

  it('formats benchmark overlay text with N/D fallbacks', () => {
    const metrics = createInitialPerfMetricsSnapshot('medium');
    metrics.fpsAvg = 59.6;
    metrics.frameMsP95 = 15.42;
    metrics.drawCalls = 42;
    metrics.triangles = 18500;
    metrics.heapUsedMb = -1;
    metrics.coldStartMs = 0;

    const text = formatBenchmarkText(metrics);
    expect(text).toContain('FPS  60');
    expect(text).toContain('p95 15.4 ms');
    expect(text).toContain('DC   42');
    expect(text).toContain('TRI 18500');
    expect(text).toContain('HEAP N/D');
    expect(text).toContain('TIER MEDIUM');
    expect(text).toContain('COLD N/D');

    metrics.heapUsedMb = 24.34;
    metrics.coldStartMs = 842.7;
    const withValues = formatBenchmarkText(metrics);
    expect(withValues).toContain('HEAP 24.3 MB');
    expect(withValues).toContain('COLD 843 ms');
  });
});

describe('UiStateMachine & idle 30 fps render budget', () => {
  it('transitions cleanly through title -> playing -> paused -> playing -> gameover -> playing', () => {
    const sm = new UiStateMachine();
    expect(sm.getState()).toBe('title');
    expect(sm.isSettingsOpen()).toBe(false);

    sm.openTitleSettings();
    expect(sm.getState()).toBe('title');
    expect(sm.isSettingsOpen()).toBe(true);
    sm.closeTitleSettings();
    expect(sm.isSettingsOpen()).toBe(false);

    sm.startRun();
    expect(sm.getState()).toBe('playing');
    expect(sm.isSettingsOpen()).toBe(false);

    sm.togglePause();
    expect(sm.getState()).toBe('paused');
    expect(sm.isSettingsOpen()).toBe(true);

    sm.togglePause();
    expect(sm.getState()).toBe('playing');
    expect(sm.isSettingsOpen()).toBe(false);

    sm.enterGameOver();
    expect(sm.getState()).toBe('gameover');
    expect(sm.isSettingsOpen()).toBe(false);

    sm.togglePause();
    expect(sm.getState()).toBe('gameover');

    sm.startRun();
    expect(sm.getState()).toBe('playing');

    sm.returnToTitle();
    expect(sm.getState()).toBe('title');
  });

  it('throttles rendering to ~30 fps when idle and keeps full rate when playing', () => {
    expect(shouldRenderFrameForState('playing', 100, 99)).toBe(true);
    expect(shouldRenderFrameForState('title', 116, 100)).toBe(false);
    expect(
      shouldRenderFrameForState('title', 100 + IDLE_RENDER_INTERVAL_MS, 100),
    ).toBe(true);
    expect(shouldRenderFrameForState('paused', 120, 100)).toBe(false);
    expect(
      shouldRenderFrameForState('gameover', 100 + IDLE_RENDER_INTERVAL_MS, 100),
    ).toBe(true);
  });
});

describe('DirtyHudTracker & Bitset128', () => {
  it('only flags updates when integer/string/boolean values actually change', () => {
    const tracker = new DirtyHudTracker();
    const snap = createInitialRunnerSnapshot(100, true);

    const first = tracker.evaluate(snap);
    expect(first.anyChanged).toBe(true);
    expect(first.distanceChanged).toBe(true);
    expect(first.bestChanged).toBe(true);

    snap.distanceMeters = 0.42;
    const second = tracker.evaluate(snap);
    expect(second.anyChanged).toBe(false);
    expect(second.distanceChanged).toBe(false);

    snap.distanceMeters = 1.05;
    const third = tracker.evaluate(snap);
    expect(third.anyChanged).toBe(true);
    expect(third.distanceChanged).toBe(true);
    expect(third.coinsChanged).toBe(false);
    expect(third.stumbleChanged).toBe(false);

    snap.isStumbled = true;
    const fourth = tracker.evaluate(snap);
    expect(fourth.anyChanged).toBe(true);
    expect(fourth.stumbleChanged).toBe(true);
    expect(fourth.distanceChanged).toBe(false);

    snap.coins = 3;
    snap.comboCount = 3;
    snap.styleRank = 'C';
    snap.pendingFlow = 150;
    snap.qteActive = true;
    const fifth = tracker.evaluate(snap);
    expect(fifth.coinsChanged).toBe(true);
    expect(fifth.rankChanged).toBe(true);
    expect(fifth.flowChanged).toBe(true);
    expect(fifth.qteChanged).toBe(true);
    expect(fifth.stumbleChanged).toBe(false);

    tracker.reset();
    const afterReset = tracker.evaluate(snap);
    expect(afterReset.anyChanged).toBe(true);
  });

  it('supports >= 32 items without 32-bit bitmask wrap via Uint32Array(4)', () => {
    const bits = new Bitset128();
    bits.set(3);
    bits.set(35);
    bits.set(97);
    expect(bits.has(3)).toBe(true);
    expect(bits.has(35)).toBe(true);
    expect(bits.has(97)).toBe(true);
    expect(bits.has(34)).toBe(false);
    expect(bits.has(67)).toBe(false);

    bits.clear();
    expect(bits.has(3)).toBe(false);
    expect(bits.has(35)).toBe(false);
    expect(bits.has(97)).toBe(false);
  });
});

describe('Unified AraraRace HUD & QTE integration', () => {
  it('propagates combo cash-in, QTE prompt state, DeathCause PT-BR and zero-alloc reset into RunnerSnapshot', () => {
    const race = new AraraRace(42, true);
    const ui = new UiStateMachine();
    const tracker = new DirtyHudTracker();
    const snapRef = race.player.getSnapshot();

    ui.startRun();
    race.player.qte.trigger(QTE_PRESETS.mural_exit);
    race.step();

    expect(race.player.getSnapshot()).toBe(snapRef);
    expect(snapRef.qteActive).toBe(true);
    expect(snapRef.qtePromptGesture).toBe('swipe_up');
    expect(tracker.evaluate(snapRef).qteChanged).toBe(true);

    // Resolve QTE with hit -> extends open combo chain!
    expect(race.player.submitQteGesture('swipe_up')).toBe(true);
    race.step();
    expect(snapRef.qteActive).toBe(false);
    expect(snapRef.pendingFlow).toBeGreaterThan(0);

    // Steer through the first lap safely up to > 150 m and verify zero-alloc snapshot identity
    for (let i = 0; i < 700 && !race.player.cause; i++) {
      const s = race.player.local;
      const course = courseAt(race.seed, race.player.lap);
      let target = s > 50 && s < 105 ? -1.98 : s > 160 && s < 186 ? 2.6 : 0;
      for (let hIdx = 0; hIdx < course.hazards.length; hIdx++) {
        const h = course.hazards[hIdx]!;
        const ahead = h.s - s;
        if (ahead > 0 && ahead < 8 && (h.kind === 'tank' || h.kind === 'hurdle' || h.kind === 'pipe')) {
          if (target >= h.left - 0.5 && target <= h.right + 0.5) {
            target = h.left > -1 ? -1.8 : 1.8;
          }
        }
      }
      race.player.controls.target = target;
      if ((s >= 177 && s <= 178.9) || (s >= 130 && s <= 131.5)) {
        if (race.player.grounded) race.player.controls.action = 'jump';
      } else if (s >= 75 && s <= 76 && !race.player.slide) {
        race.player.controls.action = 'slide';
      }
      race.step();
    }

    expect(race.player.distance).toBeGreaterThan(150);
    expect(race.player.getSnapshot()).toBe(snapRef);

    // Trigger fair death and check Quase + PT-BR summary
    const prevBest = 250;
    race.player.die('Desvie do reservatório');
    ui.enterGameOver();
    expect(ui.getState()).toBe('gameover');
    expect(formatDeathSummary(snapRef.deathCause).reasonPtBr).toBe(
      DEATH_CAUSE_MESSAGES.frontal_collision.reasonPtBr,
    );
    expect(formatQuaseRecordMessage(snapRef.distanceMeters, prevBest)).toMatch(/do seu recorde/);

    // Instant in-place retry
    race.reset(42, true);
    ui.startRun();
    expect(race.player.getSnapshot()).toBe(snapRef);
    expect(snapRef.distanceMeters).toBe(0);
    expect(snapRef.flowScore).toBe(0);
    expect(snapRef.deathCause).toBeNull();
  });
});
