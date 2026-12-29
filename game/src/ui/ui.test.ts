import { describe, expect, it } from 'vitest';

import {
  DEATH_CAUSE_MESSAGES,
  DEFAULT_CONTROL_CONFIG,
  FIXED_TIMESTEP_SEC,
  createInitialPerfMetricsSnapshot,
  createInitialRunnerSnapshot,
  createLocalBestStore,
  DifficultyCurve,
  EventBus,
  FloatingOrigin,
  InputBuffer,
  RunnerHfsm,
  type DeathCause,
  type DeathCauseCode,
  type ObstacleKind,
} from '../core';
import {
  PARKOUR_BREATHER_CHUNK,
  PARKOUR_CHUNKS,
  PARKOUR_PORTAL_CHUNK,
  PARKOUR_PROFILE,
} from '../modes/parkour';
import { ChunkStreamer } from '../track';
import {
  ChunkSyncBuffer,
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
  formatSpeedKmh,
  shouldRenderFrameForState,
} from './hud-state';

describe('UI formatting helpers', () => {
  it('formats distance, coins, district and speed cleanly', () => {
    expect(formatDistanceValue(0)).toBe('0');
    expect(formatDistanceValue(-12.5)).toBe('0');
    expect(formatDistanceValue(148.9)).toBe('148');
    expect(formatDistanceMeters(148.9)).toBe('148 m');

    expect(formatCoins(0)).toBe('0');
    expect(formatCoins(-3)).toBe('0');
    expect(formatCoins(27.8)).toBe('27');

    expect(formatDistrictLabel(0)).toBe('DISTRITO 1');
    expect(formatDistrictLabel(2)).toBe('DISTRITO 3');
    expect(formatDistrictNumber(0)).toBe('1');
    expect(formatDistrictNumber(4)).toBe('5');

    expect(formatSpeedKmh(14)).toBe('50 km/h');
    expect(formatSpeedKmh(20)).toBe('72 km/h');
    expect(formatSpeedKmh(-1)).toBe('0 km/h');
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
        chunkId: 'pk_test_01',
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

    // Pause should be ignored on gameover screen.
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

describe('DirtyHudTracker', () => {
  it('only flags updates when integer/string/boolean values actually change', () => {
    const tracker = new DirtyHudTracker();
    const snap = createInitialRunnerSnapshot(100, true);

    const first = tracker.evaluate(snap);
    expect(first.anyChanged).toBe(true);
    expect(first.distanceChanged).toBe(true);
    expect(first.bestChanged).toBe(true);

    // Sub-meter fractional change should NOT trigger DOM thrashing.
    snap.distanceMeters = 0.42;
    const second = tracker.evaluate(snap);
    expect(second.anyChanged).toBe(false);
    expect(second.distanceChanged).toBe(false);

    // Crossing 1 m flags only distance.
    snap.distanceMeters = 1.05;
    const third = tracker.evaluate(snap);
    expect(third.anyChanged).toBe(true);
    expect(third.distanceChanged).toBe(true);
    expect(third.coinsChanged).toBe(false);
    expect(third.stumbleChanged).toBe(false);

    // Stumble toggle flags only stumble.
    snap.isStumbled = true;
    const fourth = tracker.evaluate(snap);
    expect(fourth.anyChanged).toBe(true);
    expect(fourth.stumbleChanged).toBe(true);
    expect(fourth.distanceChanged).toBe(false);

    // Coins + rank change.
    snap.coins = 3;
    snap.comboCount = 3;
    snap.styleRank = 'C';
    const fifth = tracker.evaluate(snap);
    expect(fifth.coinsChanged).toBe(true);
    expect(fifth.rankChanged).toBe(true);
    expect(fifth.stumbleChanged).toBe(false);

    tracker.reset();
    const afterReset = tracker.evaluate(snap);
    expect(afterReset.anyChanged).toBe(true);
  });
});

describe('Headless simulation integration (ChunkStreamer + RunnerHfsm + ChunkSyncBuffer)', () => {
  it('runs 2400 fixed-step frames (40s) with portal trigger and zero-GC buffer reuse', () => {
    const eventBus = new EventBus();
    const inputBuffer = new InputBuffer({
      bufferWindowSec: PARKOUR_PROFILE.inputBufferSec,
      coyoteWindowSec: PARKOUR_PROFILE.coyoteTimeSec,
      controlConfig: DEFAULT_CONTROL_CONFIG,
    });
    const floatingOrigin = new FloatingOrigin();
    const difficultyCurve = new DifficultyCurve();
    const bestStore = createLocalBestStore(null);

    const hfsm = new RunnerHfsm({
      profile: PARKOUR_PROFILE,
      eventBus,
      inputBuffer,
      floatingOrigin,
      difficultyCurve,
      controlConfig: DEFAULT_CONTROL_CONFIG,
      bestStore,
    });

    const streamer = new ChunkStreamer({
      seed: 1337,
      profile: PARKOUR_PROFILE,
      chunks: PARKOUR_CHUNKS,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
      maxActiveSlots: 12,
    });

    const sync = new ChunkSyncBuffer(12, PARKOUR_BREATHER_CHUNK);
    let portalEvents = 0;
    eventBus.on('track:district_portal', () => {
      portalEvents += 1;
      streamer.requestDistrictPortal(
        Math.max(PARKOUR_PROFILE.baseSpeedMps, hfsm.getSnapshot().speedMps),
      );
    });

    hfsm.startRun(1337);
    const entriesRef = sync.getEntries();
    const viewsRef = sync.getViews();

    // Keep player invulnerable during headless stress soak so we verify the full 40s sawtooth cycle.
    hfsm.blackboard.invulnRemainingSec = 60;

    const isCollectibleCollected = (instanceId: number, collectibleIndex: number): boolean =>
      hfsm.isCollectibleCollected(instanceId, collectibleIndex);

    let totalRebases = 0;
    for (let frame = 0; frame < 2400; frame += 1) {
      if (frame % 90 === 30) {
        inputBuffer.push('swipe_up', frame * FIXED_TIMESTEP_SEC, 0.5, 0.8);
      } else if (frame % 120 === 60) {
        inputBuffer.push('swipe_left', frame * FIXED_TIMESTEP_SEC, 0.5, 0.8);
      } else if (frame % 120 === 100) {
        inputBuffer.push('swipe_right', frame * FIXED_TIMESTEP_SEC, 0.5, 0.8);
      }

      if (hfsm.getSnapshot().locomotion === 'dead') {
        hfsm.revive(4.0);
      }

      sync.sync(streamer.getSlots(), undefined);
      hfsm.step(FIXED_TIMESTEP_SEC, sync.getEntries());

      const shift = hfsm.getLastOriginShiftMeters();
      if (shift > 0) {
        totalRebases += 1;
        streamer.shiftOrigin(shift);
      }

      streamer.update(
        hfsm.blackboard.worldZ,
        Math.max(PARKOUR_PROFILE.baseSpeedMps, hfsm.blackboard.speedMps),
        hfsm.getDifficultyState().difficultyBand,
      );

      sync.sync(streamer.getSlots(), isCollectibleCollected);

      // Verify zero-GC array identity is preserved across every frame.
      expect(sync.getEntries()).toBe(entriesRef);
      expect(sync.getViews()).toBe(viewsRef);
    }

    const finalSnap = hfsm.getSnapshot();
    expect(finalSnap.distanceMeters).toBeGreaterThan(500);
    expect(portalEvents).toBeGreaterThanOrEqual(1);
    expect(finalSnap.districtIndex).toBeGreaterThanOrEqual(1);
    expect(streamer.getActiveCount()).toBeGreaterThan(0);
    expect(totalRebases).toBeGreaterThanOrEqual(0);
  });

  it('triggers fair-death flow and computes new record state cleanly', () => {
    const bestStore = createLocalBestStore(null);
    bestStore.setBest(50);
    const eventBus = new EventBus();
    const hfsm = new RunnerHfsm({
      profile: PARKOUR_PROFILE,
      eventBus,
      bestStore,
    });
    const ui = new UiStateMachine();

    let runEndedPayload: { distanceMeters: number; deathCause: DeathCause | null } | null = null;
    eventBus.on('run:end', (ev) => {
      runEndedPayload = {
        distanceMeters: ev.distanceMeters,
        deathCause: ev.deathCause,
      };
      ui.enterGameOver();
    });

    const previousBest = hfsm.bestStore.getBest();
    hfsm.startRun(42);
    ui.startRun();
    hfsm.blackboard.distanceMeters = 123.4;
    hfsm.triggerDeath('overhead_collision', 'high_beam', 'pk_high_01');

    expect(ui.getState()).toBe('gameover');
    expect(runEndedPayload).not.toBeNull();
    expect(runEndedPayload!.distanceMeters).toBeCloseTo(123.4);
    expect(runEndedPayload!.distanceMeters > previousBest).toBe(true);
    expect(formatDeathSummary(runEndedPayload!.deathCause).reasonPtBr).toBe(
      DEATH_CAUSE_MESSAGES.overhead_collision.reasonPtBr,
    );
    expect(hfsm.bestStore.getBest()).toBeCloseTo(123.4);
  });

  it('propagates instanceId and isolates collected bitmasks across repeated chunk descriptors', () => {
    const sync = new ChunkSyncBuffer(4, PARKOUR_BREATHER_CHUNK);
    const slots = [
      {
        active: true,
        instanceId: 101,
        zStartMeters: 0,
        zEndMeters: PARKOUR_BREATHER_CHUNK.lengthMeters,
        descriptor: PARKOUR_BREATHER_CHUNK,
      },
      {
        active: true,
        instanceId: 102,
        zStartMeters: PARKOUR_BREATHER_CHUNK.lengthMeters,
        zEndMeters: PARKOUR_BREATHER_CHUNK.lengthMeters * 2,
        descriptor: PARKOUR_BREATHER_CHUNK,
      },
    ];

    expect(PARKOUR_BREATHER_CHUNK.collectibles.length).toBeGreaterThan(0);

    // Simulate collecting only coin index 0 on chunk instance 101.
    sync.sync(slots, (instanceId, collectibleIndex) =>
      instanceId === 101 && collectibleIndex === 0,
    );

    const entries = sync.getEntries();
    const views = sync.getViews();

    expect(entries).toHaveLength(2);
    expect(entries[0]?.instanceId).toBe(101);
    expect(entries[1]?.instanceId).toBe(102);

    // Instance 101 has bit 0 set; repeated descriptor instance 102 stays untouched.
    expect((views[0]?.collectedMask ?? 0) & 1).toBe(1);
    expect(views[1]?.collectedMask ?? 0).toBe(0);
    expect(views[0]?.collectedIds).toBeUndefined();
    expect(views[1]?.collectedIds).toBeUndefined();
  });
});
