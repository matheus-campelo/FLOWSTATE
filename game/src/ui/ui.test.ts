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
import { GameHud, type HudSyncOptions } from './hud';
import {
  ChunkSyncBuffer,
  DirtyHudTracker,
  IDLE_RENDER_INTERVAL_MS,
  STYLE_RANK_COLORS,
  UiStateMachine,
  computeRatioPercent,
  formatBenchmarkText,
  formatCoins,
  formatDeathSummary,
  formatDistanceMeters,
  formatDistanceValue,
  formatDistrictLabel,
  formatDistrictNumber,
  formatModalityLabel,
  formatOnBeatPopup,
  formatSpeedKmh,
  formatStyleRankLabel,
  formatTrickLabel,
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

// ============================================================================
// M1 HUD helpers, DirtyHudTracker M1 fields & GameHud DOM state
// ============================================================================

interface FakeClassList {
  add: (...tokens: string[]) => void;
  remove: (...tokens: string[]) => void;
  toggle: (token: string, force?: boolean) => boolean;
  contains: (token: string) => boolean;
}

class FakeElement {
  readonly tagName: string;
  readonly children: FakeElement[] = [];
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  private _className = '';
  private _textContent = '';
  type = '';
  readonly offsetWidth = 0;

  readonly classList: FakeClassList = {
    add: (...tokens: string[]) => {
      const set = new Set(this._className.split(/\s+/).filter(Boolean));
      for (const t of tokens) set.add(t);
      this._className = [...set].join(' ');
    },
    remove: (...tokens: string[]) => {
      const set = new Set(this._className.split(/\s+/).filter(Boolean));
      for (const t of tokens) set.delete(t);
      this._className = [...set].join(' ');
    },
    toggle: (token: string, force?: boolean) => {
      const has = this.classList.contains(token);
      const shouldAdd = force !== undefined ? force : !has;
      if (shouldAdd) this.classList.add(token);
      else this.classList.remove(token);
      return shouldAdd;
    },
    contains: (token: string) =>
      this._className.split(/\s+/).filter(Boolean).includes(token),
  };

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get className(): string {
    return this._className;
  }

  set className(value: string) {
    this._className = value;
  }

  get textContent(): string {
    return this._textContent;
  }

  set textContent(value: string | null) {
    this._textContent = value ?? '';
  }

  appendChild(child: FakeElement): FakeElement {
    this.children.push(child);
    return child;
  }

  append(...nodes: FakeElement[]): void {
    for (const n of nodes) this.children.push(n);
  }

  replaceChildren(...nodes: FakeElement[]): void {
    this.children.length = 0;
    for (const n of nodes) this.children.push(n);
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  addEventListener(): void {
    // No-op in headless unit tests.
  }

  remove(): void {
    // No-op.
  }

  findByRole(role: string): FakeElement | null {
    if (this.dataset.role === role) return this;
    for (const child of this.children) {
      const found = child.findByRole(role);
      if (found !== null) return found;
    }
    return null;
  }
}

function withFakeDocument<T>(run: () => T): T {
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document: unknown }).document = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
  };
  try {
    return run();
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document: unknown }).document = prevDoc;
    }
  }
}

describe('M1 HUD formatting helpers & extended DirtyHudTracker', () => {
  it('formats Style Rank, modality, trick, ON BEAT popup and clamped ratios', () => {
    expect(formatStyleRankLabel('D', 1)).toBe('D ×1');
    expect(formatStyleRankLabel('S+', 8)).toBe('S+ ×8');
    expect(formatStyleRankLabel('A', 0)).toBe('A ×1');

    // Art bible check: never pure black in rank badge palette.
    for (const entry of Object.values(STYLE_RANK_COLORS)) {
      expect(entry.bg.toLowerCase()).not.toBe('#000000');
      expect(entry.fg.toLowerCase()).not.toBe('#000000');
    }

    expect(formatModalityLabel('parkour')).toBe('PARKOUR');
    expect(formatModalityLabel('skate')).toBe('SKATE');

    expect(formatTrickLabel(null)).toBe('');
    expect(formatTrickLabel('kickflip')).toBe('KICKFLIP');
    expect(formatTrickLabel('indy_grab')).toBe('INDY GRAB');

    expect(formatOnBeatPopup(1)).toBe('ON BEAT +25%');
    expect(formatOnBeatPopup(4)).toBe('ON BEAT +25% ×4');

    expect(computeRatioPercent(-0.4)).toBe(0);
    expect(computeRatioPercent(0.556)).toBe(56);
    expect(computeRatioPercent(1.7)).toBe(100);
  });

  it('tracks M1 Skate, rhythm and comboIntensity changes without spurious dirty flags', () => {
    const tracker = new DirtyHudTracker();
    const snap = createInitialRunnerSnapshot(0, true);

    tracker.evaluate(snap);
    // Unchanged frame must remain clean.
    expect(tracker.evaluate(snap).anyChanged).toBe(false);

    snap.modality = 'skate';
    const modChange = tracker.evaluate(snap);
    expect(modChange.modalityChanged).toBe(true);
    expect(modChange.grindChanged).toBe(false);

    snap.ollieChargeRatio = 0.65;
    const ollieChange = tracker.evaluate(snap);
    expect(ollieChange.ollieChanged).toBe(true);
    expect(ollieChange.modalityChanged).toBe(false);

    snap.isGrinding = true;
    expect(tracker.evaluate(snap).grindChanged).toBe(true);

    snap.activeTrick = 'kickflip';
    expect(tracker.evaluate(snap).trickChanged).toBe(true);

    snap.comboIntensity = 0.72;
    expect(tracker.evaluate(snap).comboIntensityChanged).toBe(true);

    snap.onBeatStreak = 3;
    expect(tracker.evaluate(snap).onBeatStreakChanged).toBe(true);

    // Sub-percent jitter should not trigger DOM mutation.
    snap.comboIntensity = 0.722;
    expect(tracker.evaluate(snap).comboIntensityChanged).toBe(false);
  });
});

describe('GameHud M1 states (Style Rank, ON BEAT, Ollie, Grind, CRASH!, near-miss)', () => {
  const noop = () => undefined;
  const createHudOptions = (muted = false): HudSyncOptions => ({
    screen: 'playing',
    settingsOpen: false,
    isNewRecord: false,
    qualitySelection: 'high',
    steppedAnimEnabled: true,
    muted,
    benchmarkVisible: false,
  });

  it('updates Style Rank badge, intensity bar, modality pill and Skate contextual HUD', () => {
    withFakeDocument(() => {
      const hud = new GameHud({
        onStartRun: noop,
        onTogglePause: noop,
        onResume: noop,
        onRestart: noop,
        onReturnToTitle: noop,
        onOpenTitleSettings: noop,
        onCloseTitleSettings: noop,
        onSelectQuality: noop,
        onToggleSteppedAnim: noop,
        onToggleMute: noop,
        onToggleBenchmark: noop,
      });

      const root = hud.root as unknown as FakeElement;
      const metrics = createInitialPerfMetricsSnapshot('high');
      const snap = createInitialRunnerSnapshot(100, true);
      snap.modality = 'skate';
      snap.styleRank = 'S';
      snap.comboCount = 18;
      snap.comboMultiplier = 6;
      snap.comboIntensity = 0.8;
      snap.ollieChargeRatio = 0.55;
      snap.isGrinding = true;
      snap.activeTrick = 'kickflip';

      hud.update(snap, createHudOptions(false), 0.016, metrics);

      const rankBadge = root.findByRole('style-rank-badge')!;
      expect(rankBadge.classList.contains('fs-hidden')).toBe(false);
      expect(rankBadge.dataset.rank).toBe('S');
      expect(rankBadge.children[0]?.textContent).toBe('S ×6');
      expect(rankBadge.children[1]?.children[0]?.style.transform).toBe('scaleX(0.8)');

      const modalityPill = root.findByRole('modality-pill')!;
      expect(modalityPill.children[0]?.textContent).toBe('SKATE');
      expect(modalityPill.classList.contains('fs-mini-pill--skate')).toBe(true);

      const ollie = root.findByRole('ollie-charge')!;
      expect(ollie.classList.contains('fs-hidden')).toBe(false);
      expect(ollie.children[1]?.children[0]?.style.transform).toBe('scaleX(0.55)');

      const grind = root.findByRole('grind-badge')!;
      expect(grind.classList.contains('fs-hidden')).toBe(false);
      expect(grind.textContent).toBe('GRIND');

      const trick = root.findByRole('trick-badge')!;
      expect(trick.classList.contains('fs-hidden')).toBe(false);
      expect(trick.textContent).toBe('KICKFLIP');

      // Clearing skate state hides contextual elements cleanly.
      snap.ollieChargeRatio = 0;
      snap.isGrinding = false;
      snap.activeTrick = null;
      hud.update(snap, createHudOptions(true), 0.016, metrics);

      expect(ollie.classList.contains('fs-hidden')).toBe(true);
      expect(grind.classList.contains('fs-hidden')).toBe(true);
      expect(trick.classList.contains('fs-hidden')).toBe(true);
    });
  });

  it('shows and fades ON BEAT +25%, CRASH!/PERFEITO! transition banner and RASPÃO! near-miss stamp', () => {
    withFakeDocument(() => {
      const hud = new GameHud({
        onStartRun: noop,
        onTogglePause: noop,
        onResume: noop,
        onRestart: noop,
        onReturnToTitle: noop,
        onOpenTitleSettings: noop,
        onCloseTitleSettings: noop,
        onSelectQuality: noop,
        onToggleSteppedAnim: noop,
        onToggleMute: noop,
        onToggleBenchmark: noop,
      });

      const root = hud.root as unknown as FakeElement;
      const metrics = createInitialPerfMetricsSnapshot('high');
      const snap = createInitialRunnerSnapshot(0, true);

      hud.showOnBeatPopup(3, 0.5);
      hud.showTransitionBanner('CRASH!', { durationSec: 1.0 });
      hud.showTransitionPerfect(0.6);
      hud.showEventBadge('near_miss', 'RASPÃO!', 0.4);

      const onBeat = root.findByRole('on-beat-popup')!;
      const transition = root.findByRole('transition-banner')!;
      const eventStamp = root.findByRole('event-stamp')!;

      expect(onBeat.classList.contains('fs-hidden')).toBe(false);
      expect(onBeat.textContent).toBe('ON BEAT +25% ×3');
      expect(transition.classList.contains('fs-hidden')).toBe(false);
      expect(transition.children[0]?.textContent).toBe('CRASH!');
      expect(transition.children[1]?.classList.contains('fs-hidden')).toBe(false);
      expect(eventStamp.classList.contains('fs-hidden')).toBe(false);
      expect(eventStamp.textContent).toBe('RASPÃO!');

      // Advance time past near-miss (0.4s) & ON BEAT (0.5s), before transition ends (1.0s).
      hud.update(snap, createHudOptions(), 0.55, metrics);
      expect(eventStamp.classList.contains('fs-hidden')).toBe(true);
      expect(onBeat.classList.contains('fs-hidden')).toBe(true);
      expect(transition.classList.contains('fs-hidden')).toBe(false);

      // Advance past transition & PERFEITO! durations.
      hud.update(snap, createHudOptions(), 0.6, metrics);
      expect(transition.classList.contains('fs-hidden')).toBe(true);
      expect(transition.children[1]?.classList.contains('fs-hidden')).toBe(true);
    });
  });

  it('applies compact subtitle modifier for zone banners and expires cleanly on accelerated dtSec', () => {
    withFakeDocument(() => {
      const hud = new GameHud({
        onStartRun: noop,
        onTogglePause: noop,
        onResume: noop,
        onRestart: noop,
        onReturnToTitle: noop,
        onOpenTitleSettings: noop,
        onCloseTitleSettings: noop,
        onSelectQuality: noop,
        onToggleSteppedAnim: noop,
        onToggleMute: noop,
        onToggleBenchmark: noop,
      });

      const root = hud.root as unknown as FakeElement;
      const metrics = createInitialPerfMetricsSnapshot('high');
      const snap = createInitialRunnerSnapshot(0, true);
      const transition = root.findByRole('transition-banner')!;
      const word = transition.children[0]!;

      hud.showTransitionBanner('ORLA · SKATE', { durationSec: 1.9 });
      expect(transition.classList.contains('fs-hidden')).toBe(false);
      expect(word.textContent).toBe('ORLA · SKATE');
      expect(word.classList.contains('fs-transition-word--subtitle')).toBe(true);
      expect(word.classList.contains('fs-transition-word--drop')).toBe(false);

      // Accelerated stepSimulation(120) -> 2.0s clears banner immediately.
      hud.update(snap, createHudOptions(), 120 * FIXED_TIMESTEP_SEC, metrics);
      expect(transition.classList.contains('fs-hidden')).toBe(true);

      // Raw onomatopoeia keeps full stamp style without subtitle modifier.
      hud.showTransitionBanner('DROP!', { durationSec: 1.5 });
      expect(word.classList.contains('fs-transition-word--drop')).toBe(true);
      expect(word.classList.contains('fs-transition-word--subtitle')).toBe(false);
    });
  });
});
