import { describe, expect, it } from 'vitest';
import {
  LANE_MASK,
  hasCommonLane,
  type ChunkDescriptor,
  type MovementProfile,
} from '../core/contracts';
import { createEventBus } from '../core/event-bus';
import { DEFAULT_PARKOUR_PROFILE } from '../core/hfsm';
import { ChunkStreamer } from './chunk-streamer';
import {
  DEFAULT_BIOME_TRANSITION_CONFIG,
  createBiomeTransitionController,
  resolveTransitionOnomatopoeia,
} from './transition-controller';

const DT = 1 / 60;

describe('BiomeTransitionController', () => {
  it('triggers first parkour->skate transition under 30s with CRASH! and sliced warmup 15s earlier', () => {
    const bus = createEventBus();
    const warmupCalls: number[] = [];
    const prepared: string[] = [];
    const started: string[] = [];
    const completed: Array<{ from: string; to: string; perfect: boolean; invulnSec: number }> = [];

    bus.on('transition:prepare', (ev) => {
      prepared.push(`${ev.fromModality}->${ev.toModality}`);
    });
    bus.on('transition:start', (ev) => {
      started.push(`${ev.fromModality}->${ev.toModality}:${ev.onomatopoeia}`);
    });
    bus.on('transition:complete', (ev) => {
      completed.push({
        from: ev.fromModality,
        to: ev.toModality,
        perfect: ev.perfect,
        invulnSec: ev.invulnSec,
      });
    });

    const ctrl = createBiomeTransitionController({
      eventBus: bus,
      onWarmupStep: (items) => {
        warmupCalls.push(items);
        expect(items).toBeGreaterThanOrEqual(1);
        expect(items).toBeLessThanOrEqual(2);
      },
    });

    expect(ctrl.config.firstTransitionSec).toBeLessThan(30);
    expect(ctrl.config.cycleIntervalSec).toBeGreaterThanOrEqual(35);
    expect(ctrl.config.cycleIntervalSec).toBeLessThanOrEqual(45);

    // Step until warmup begins (~10 s before transition at 25 s).
    let warmupStartTime = -1;
    let transitionStartTime = -1;
    let transitionCompleteTime = -1;

    for (let i = 0; i < 60 * 35; i += 1) {
      ctrl.update(DT, i * 0.3);
      if (warmupStartTime < 0 && prepared.length > 0) {
        warmupStartTime = ctrl.getElapsedSec();
      }
      if (transitionStartTime < 0 && started.length > 0) {
        transitionStartTime = ctrl.getElapsedSec();
        expect(ctrl.isSafeFromDeath()).toBe(true);
        expect(ctrl.isWarmupComplete()).toBe(true);
      }
      if (transitionCompleteTime < 0 && completed.length > 0) {
        transitionCompleteTime = ctrl.getElapsedSec();
        break;
      }
    }

    expect(prepared).toEqual(['parkour->skate']);
    expect(started).toEqual(['parkour->skate:CRASH!']);
    expect(warmupStartTime).toBeCloseTo(
      DEFAULT_BIOME_TRANSITION_CONFIG.firstTransitionSec -
        DEFAULT_BIOME_TRANSITION_CONFIG.warmupLeadSec,
      1,
    );
    expect(warmupCalls.length).toBeGreaterThan(1);

    expect(transitionStartTime).toBeLessThan(30);
    expect(transitionCompleteTime - transitionStartTime).toBeCloseTo(5.0, 1);

    expect(completed).toHaveLength(1);
    expect(completed[0]).toEqual({
      from: 'parkour',
      to: 'skate',
      perfect: false,
      invulnSec: 1.2,
    });
    expect(ctrl.getCurrentModality()).toBe('skate');
    expect(ctrl.getInvulnRemainingSec()).toBeCloseTo(1.2, 4);
    expect(ctrl.getSafeBreatherRemainingSec()).toBeGreaterThanOrEqual(5);
    expect(ctrl.getSafeBreatherRemainingSec()).toBeLessThanOrEqual(8);
  });

  it('emits transition:perfect and 45ms hit-stop when triggered inside perfect window', () => {
    const bus = createEventBus();
    let perfectBonus = 0;
    let hitStopSec = 0;
    let hitStopReason = '';

    bus.on('transition:perfect', (ev) => {
      perfectBonus = ev.bonusPoints;
    });
    bus.on('hitstop:trigger', (ev) => {
      hitStopSec = ev.durationSec;
      hitStopReason = ev.reason;
    });

    const ctrl = createBiomeTransitionController({ eventBus: bus });
    ctrl.beginTransitionNow('skate');

    // Too early: window not open yet.
    expect(ctrl.isPerfectWindowOpen()).toBe(false);
    expect(ctrl.tryTriggerPerfectTiming()).toBe(0);

    // Advance to ~50% progress (middle of 5 s transition).
    for (let i = 0; i < 60 * 2.5; i += 1) {
      ctrl.update(DT);
    }
    expect(ctrl.isPerfectWindowOpen()).toBe(true);
    const awarded = ctrl.tryTriggerPerfectTiming();
    expect(awarded).toBe(DEFAULT_BIOME_TRANSITION_CONFIG.perfectBonusPoints);
    expect(perfectBonus).toBe(awarded);
    expect(hitStopSec).toBeCloseTo(0.045, 5);
    expect(hitStopReason).toBe('perfect_transition');

    // Second attempt in same transition returns 0.
    expect(ctrl.tryTriggerPerfectTiming()).toBe(0);
    expect(ctrl.getPerfectCount()).toBe(1);
  });

  it('alternates back skate->parkour with DROP! on regular 35-45s cycle', () => {
    const bus = createEventBus();
    const starts: string[] = [];
    bus.on('transition:start', (ev) => {
      starts.push(`${ev.fromModality}->${ev.toModality}:${ev.onomatopoeia}`);
    });

    const ctrl = createBiomeTransitionController({ eventBus: bus });

    // Simulate 80 s so both transitions execute.
    for (let i = 0; i < 60 * 80; i += 1) {
      ctrl.update(DT, i * 0.35);
    }

    expect(starts).toEqual([
      'parkour->skate:CRASH!',
      'skate->parkour:DROP!',
    ]);
    expect(ctrl.getCurrentModality()).toBe('parkour');
    expect(ctrl.getCompletedCount()).toBe(2);
    expect(resolveTransitionOnomatopoeia('skate', 'surf')).toBe('SPLASH!');
    expect(resolveTransitionOnomatopoeia('surf', 'snowboard')).toBe('FREEZE!');
  });
});

describe('ChunkStreamer multi-modality transition', () => {
  const makeTestChunk = (
    id: string,
    modality: 'parkour' | 'skate',
    lengthMeters = 40,
    extra: Partial<ChunkDescriptor> = {},
  ): ChunkDescriptor => ({
    id,
    modality,
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters,
    difficultyBand: 1,
    obstacles: [],
    collectibles: [],
    surfaces: [],
    ...extra,
  });

  it('chains parkour -> transition chunk -> skate breather -> skate chunks with compatible lane masks', () => {
    const skateProfile: MovementProfile = {
      ...DEFAULT_PARKOUR_PROFILE,
      modality: 'skate',
      laneSwitchDurationSec: 0.14,
      baseSpeedMps: 16,
      maxSpeedMps: 26,
    };
    const pkBreather = makeTestChunk('pk_breather', 'parkour', 40, { isSafeBreather: true });
    const pkPortal = makeTestChunk('pk_portal', 'parkour', 35, { isDistrictPortal: true });
    const pkChunk = makeTestChunk('pk_1', 'parkour', 40);

    const skBreather = makeTestChunk('sk_breather', 'skate', 40, { isSafeBreather: true });
    const skPortal = makeTestChunk('sk_portal', 'skate', 35, { isDistrictPortal: true });
    const skChunk = makeTestChunk('sk_1', 'skate', 45);
    const trChunk = makeTestChunk('tr_pk_sk', 'skate', 80, {
      isSafeBreather: true,
      transitionToModality: 'skate',
      transitionOnomatopoeia: 'CRASH!',
    });

    const streamer = new ChunkStreamer({
      seed: 123,
      profile: DEFAULT_PARKOUR_PROFILE,
      chunks: [pkChunk],
      breatherChunk: pkBreather,
      portalChunk: pkPortal,
      lookAheadMeters: 120,
      breatherDurationSec: 5.0,
    });
    streamer.registerModalityChunks('skate', {
      chunks: [skChunk],
      breatherChunk: skBreather,
      portalChunk: skPortal,
      profile: skateProfile,
    });

    expect(streamer.getActiveModality()).toBe('parkour');
    streamer.queueTransitionChunk(trChunk, 'skate', 16);
    expect(streamer.hasPendingTransition()).toBe(true);
    expect(streamer.getPendingTransitionChunkId()).toBe('tr_pk_sk');

    // Advance far enough to recycle parkour slots and populate transition + breather + skate chunks.
    for (let z = 0; z <= 420; z += 40) {
      streamer.update(z, 16, 1);
    }

    expect(streamer.hasPendingTransition()).toBe(false);
    expect(streamer.getActiveModality()).toBe('skate');

    const ordered = streamer
      .getSlots()
      .filter((s) => s.active)
      .sort((a, b) => a.zStartMeters - b.zStartMeters);
    expect(ordered.length).toBeGreaterThan(0);
    expect(ordered.some((s) => s.descriptor.id === 'sk_1')).toBe(true);
    for (let i = 1; i < ordered.length; i += 1) {
      const prev = ordered[i - 1];
      const curr = ordered[i];
      if (prev !== undefined && curr !== undefined) {
        expect(hasCommonLane(prev.descriptor.exitLaneMask, curr.descriptor.entryLaneMask)).toBe(true);
      }
    }

    expect(streamer.setActiveModality('parkour')).toBe(true);
    expect(streamer.getActiveModality()).toBe('parkour');
  });

  it('replaceUpcomingWithTransition keeps only current chunk and places transition + optional breather + target modality immediately', () => {
    const skateProfile: MovementProfile = {
      ...DEFAULT_PARKOUR_PROFILE,
      modality: 'skate',
      laneSwitchDurationSec: 0.14,
      baseSpeedMps: 16,
      maxSpeedMps: 26,
    };
    const pkBreather = makeTestChunk('pk_breather', 'parkour', 40, { isSafeBreather: true });
    const pkPortal = makeTestChunk('pk_portal', 'parkour', 35, { isDistrictPortal: true });
    const pkChunk = makeTestChunk('pk_1', 'parkour', 40);

    const skBreather = makeTestChunk('sk_breather', 'skate', 40, { isSafeBreather: true });
    const skPortal = makeTestChunk('sk_portal', 'skate', 35, { isDistrictPortal: true });
    const skChunk = makeTestChunk('sk_1', 'skate', 40);
    const trChunk = makeTestChunk('tr_parkour_to_skate', 'parkour', 60, {
      isSafeBreather: true,
      transitionToModality: 'skate',
      transitionOnomatopoeia: 'CRASH!',
    });

    const streamer = new ChunkStreamer({
      seed: 42,
      profile: DEFAULT_PARKOUR_PROFILE,
      chunks: [pkChunk],
      breatherChunk: pkBreather,
      portalChunk: pkPortal,
      lookAheadMeters: 160,
      breatherDurationSec: 5.0,
    });
    streamer.registerModalityChunks('skate', {
      chunks: [skChunk],
      breatherChunk: skBreather,
      portalChunk: skPortal,
      profile: skateProfile,
    });

    // At z = 10, pk_breather [0, 40) is under player and pk_1 chunks sit at [40, 200).
    streamer.replaceUpcomingWithTransition(10, trChunk, 'skate', skBreather);

    expect(streamer.getActiveModality()).toBe('skate');
    expect(streamer.hasPendingTransition()).toBe(false);

    const ordered = streamer
      .getSlots()
      .filter((s) => s.active)
      .sort((a, b) => a.zStartMeters - b.zStartMeters);

    expect(ordered[0]?.descriptor.id).toBe('pk_breather');
    expect(ordered[0]?.zStartMeters).toBe(0);
    expect(ordered[0]?.zEndMeters).toBe(40);
    expect(ordered[1]?.descriptor.id).toBe('tr_parkour_to_skate');
    expect(ordered[1]?.zStartMeters).toBe(40);
    expect(ordered[1]?.zEndMeters).toBe(100);
    expect(ordered[2]?.descriptor.id).toBe('sk_breather');
    expect(ordered[2]?.zStartMeters).toBe(100);
    expect(ordered[2]?.zEndMeters).toBe(140);
    expect(ordered[3]?.descriptor.id).toBe('sk_1');
    expect(ordered[3]?.descriptor.modality).toBe('skate');

    // No future parkour chunk remains ahead of the transition chunk.
    for (let i = 2; i < ordered.length; i += 1) {
      expect(ordered[i]?.descriptor.modality).toBe('skate');
    }

    // Without optional breatherChunk, skate chunks follow transitionChunk directly.
    streamer.reset(42);
    streamer.replaceUpcomingWithTransition(10, trChunk, 'skate');
    const orderedNoBreather = streamer
      .getSlots()
      .filter((s) => s.active)
      .sort((a, b) => a.zStartMeters - b.zStartMeters);
    expect(orderedNoBreather[0]?.descriptor.id).toBe('pk_breather');
    expect(orderedNoBreather[1]?.descriptor.id).toBe('tr_parkour_to_skate');
    expect(orderedNoBreather[2]?.descriptor.id).toBe('sk_1');
  });
});
