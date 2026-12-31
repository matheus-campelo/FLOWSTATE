import { describe, expect, it } from 'vitest';
import {
  LANE_MASK,
  hasCommonLane,
  type ChunkDescriptor,
  type ObstacleKind,
} from '../core/contracts';
import {
  PARKOUR_BREATHER_CHUNK,
  PARKOUR_CHUNKS,
  PARKOUR_PORTAL_CHUNK,
  PARKOUR_PROFILE,
} from '../modes/parkour';
import { courseAt } from '../modes/parkour/arara-course';
import { ChunkStreamer } from './chunk-streamer';
import { ObjectPool } from './object-pool';
import {
  canChainChunks,
  computeSolvabilityMetrics,
  isAssistiveObstacle,
  isHardBlocker,
  validateChunkSolvability,
  validateContinuousCourseSolvability,
} from './solvability';

describe('ObjectPool', () => {
  it('reutiliza instâncias sem crescer totalCreated em regime permanente', () => {
    let seq = 0;
    const pool = new ObjectPool<{ id: number; active: boolean }>({
      factory: () => {
        seq += 1;
        return { id: seq, active: false };
      },
      onAcquire: (item) => {
        item.active = true;
      },
      onRelease: (item) => {
        item.active = false;
      },
      initialCapacity: 4,
    });

    const a = pool.acquire();
    const b = pool.acquire();
    expect(a.active).toBe(true);
    expect(b.active).toBe(true);
    expect(pool.activeCount).toBe(2);
    expect(pool.totalCreated).toBe(2);

    pool.release(a);
    pool.release(b);
    expect(pool.activeCount).toBe(0);
    expect(pool.freeCount).toBe(2);

    const c = pool.acquire();
    const d = pool.acquire();
    expect(c.id === a.id || c.id === b.id).toBe(true);
    expect(d.id === a.id || d.id === b.id).toBe(true);
    expect(pool.totalCreated).toBe(2);

    pool.reset([c, d]);
    expect(pool.activeCount).toBe(0);
    expect(pool.freeCount).toBe(2);
  });

  it('pré-aquece de forma fatiada com warmSlice(budgetPerFrame)', () => {
    const pool = new ObjectPool<{ id: number }>({
      factory: () => ({ id: Math.random() }),
      initialCapacity: 5,
    });

    expect(pool.isWarmed).toBe(false);
    expect(pool.warmSlice(2)).toBe(2);
    expect(pool.totalCreated).toBe(2);
    expect(pool.freeCount).toBe(2);

    expect(pool.warmSlice(2)).toBe(2);
    expect(pool.totalCreated).toBe(4);
    expect(pool.isWarmed).toBe(false);

    expect(pool.warmSlice(2)).toBe(1);
    expect(pool.totalCreated).toBe(5);
    expect(pool.isWarmed).toBe(true);

    expect(pool.warmSlice(2)).toBe(0);
    expect(pool.totalCreated).toBe(5);
  });
});

describe('Solvability formulas', () => {
  it('calcula exatamente t_air, H_max, G_max e S_min conforme 02-modalities-spec.md', () => {
    const baseMetrics = computeSolvabilityMetrics(
      PARKOUR_PROFILE,
      PARKOUR_PROFILE.baseSpeedMps,
    );
    const expectedAir =
      (2 * PARKOUR_PROFILE.jumpVelocityMps) / PARKOUR_PROFILE.gravityMps2;
    const expectedHeight =
      (PARKOUR_PROFILE.jumpVelocityMps * PARKOUR_PROFILE.jumpVelocityMps) /
      (2 * PARKOUR_PROFILE.gravityMps2);
    const expectedBaseGap = Math.max(
      2.0,
      PARKOUR_PROFILE.safetyGapMargin * PARKOUR_PROFILE.baseSpeedMps * expectedAir -
        PARKOUR_PROFILE.playerLengthMeters,
    );
    const expectedBaseSpacing =
      PARKOUR_PROFILE.baseSpeedMps *
      (PARKOUR_PROFILE.reactionTimeBaseSec + PARKOUR_PROFILE.laneSwitchDurationSec);

    expect(baseMetrics.airTimeSec).toBeCloseTo(expectedAir, 6);
    expect(baseMetrics.maxJumpHeightMeters).toBeCloseTo(expectedHeight, 6);
    expect(baseMetrics.maxSafeGapMeters).toBeCloseTo(expectedBaseGap, 6);
    expect(baseMetrics.minObstacleSpacingMeters).toBeCloseTo(expectedBaseSpacing, 6);

    const maxMetrics = computeSolvabilityMetrics(
      PARKOUR_PROFILE,
      PARKOUR_PROFILE.maxSpeedMps,
    );
    const expectedMaxSpacing =
      PARKOUR_PROFILE.maxSpeedMps *
      (PARKOUR_PROFILE.reactionTimePeakSec + PARKOUR_PROFILE.laneSwitchDurationSec);
    expect(maxMetrics.minObstacleSpacingMeters).toBeCloseTo(expectedMaxSpacing, 6);
    expect(maxMetrics.maxSafeGapMeters).toBeGreaterThan(baseMetrics.maxSafeGapMeters);
  });

  it('reprova chunk que fecha as 3 faixas ou tem fenda maior que G_max', () => {
    const blockedChunk: ChunkDescriptor = {
      id: 'bad_all_blocked',
      modality: 'parkour',
      entryLaneMask: LANE_MASK.ALL,
      exitLaneMask: LANE_MASK.ALL,
      lengthMeters: 30,
      difficultyBand: 1,
      obstacles: [
        {
          id: 'w_all',
          kind: 'full_wall',
          laneMask: LANE_MASK.ALL,
          zOffsetMeters: 10,
          yOffsetMeters: 0,
          widthMeters: 6.6,
          heightMeters: 3.2,
          lengthMeters: 2,
        },
      ],
      collectibles: [],
      surfaces: [],
    };
    const blockedResult = validateChunkSolvability(
      blockedChunk,
      PARKOUR_PROFILE,
      PARKOUR_PROFILE.baseSpeedMps,
    );
    expect(blockedResult.solvable).toBe(false);

    const hugeGapChunk: ChunkDescriptor = {
      id: 'bad_huge_gap',
      modality: 'parkour',
      entryLaneMask: LANE_MASK.ALL,
      exitLaneMask: LANE_MASK.ALL,
      lengthMeters: 40,
      difficultyBand: 1,
      obstacles: [
        {
          id: 'g_huge',
          kind: 'gap',
          laneMask: LANE_MASK.ALL,
          zOffsetMeters: 10,
          yOffsetMeters: -4,
          widthMeters: 6.6,
          heightMeters: 4,
          lengthMeters: 15,
        },
      ],
      collectibles: [],
      surfaces: [],
    };
    const gapResult = validateChunkSolvability(
      hugeGapChunk,
      PARKOUR_PROFILE,
      PARKOUR_PROFILE.baseSpeedMps,
    );
    expect(gapResult.solvable).toBe(false);
  });
});

describe('PARKOUR_PROFILE e biblioteca PARKOUR_CHUNKS', () => {
  it('define 15 chunks curados + portal + breather com IDs únicos e breadcrumbs', () => {
    expect(PARKOUR_PROFILE.modality).toBe('parkour');
    expect(PARKOUR_PROFILE.lateralMode).toBe('discrete_lanes');
    expect(PARKOUR_PROFILE.laneSwitchDurationSec).toBe(0.12);

    expect(PARKOUR_CHUNKS).toHaveLength(15);
    expect(PARKOUR_PORTAL_CHUNK.isDistrictPortal).toBe(true);
    expect(PARKOUR_BREATHER_CHUNK.isSafeBreather).toBe(true);
    expect(PARKOUR_PORTAL_CHUNK.obstacles).toHaveLength(0);
    expect(PARKOUR_BREATHER_CHUNK.obstacles).toHaveLength(0);

    const ids = new Set<string>();
    for (const chunk of PARKOUR_CHUNKS) {
      expect(ids.has(chunk.id)).toBe(false);
      ids.add(chunk.id);
      expect(chunk.entryLaneMask & LANE_MASK.ALL).not.toBe(0);
      expect(chunk.exitLaneMask & LANE_MASK.ALL).not.toBe(0);
      expect(chunk.collectibles.some((c) => c.isBreadcrumb === true)).toBe(true);
    }

    // Confirma presença de todos os tipos essenciais de obstáculo Parkour e visual cues.
    const kinds = new Set<string>();
    for (const chunk of PARKOUR_CHUNKS) {
      for (const obs of chunk.obstacles) {
        kinds.add(obs.kind);
        expect(obs.visualCue).toBeDefined();
        expect(obs.visualCue).not.toBe('none');
      }
    }
    expect(kinds.has('vault_box')).toBe(true);
    expect(kinds.has('low_barrier')).toBe(true);
    expect(kinds.has('high_beam')).toBe(true);
    expect(kinds.has('full_wall')).toBe(true);
    expect(kinds.has('gap')).toBe(true);
    expect(kinds.has('wall_run_panel')).toBe(true);
  });
});

describe('ChunkStreamer', () => {
  const collectOrderedIds = (streamer: ChunkStreamer): string[] => {
    return streamer
      .getSlots()
      .filter((s) => s.active)
      .sort((a, b) => a.zStartMeters - b.zStartMeters)
      .map((s) => s.descriptor.id);
  };

  it('é determinístico para a mesma semente e encadeia apenas máscaras compatíveis', () => {
    const streamerA = new ChunkStreamer({
      seed: 42_000,
      profile: PARKOUR_PROFILE,
      chunks: PARKOUR_CHUNKS,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
    });
    const streamerB = new ChunkStreamer({
      seed: 42_000,
      profile: PARKOUR_PROFILE,
      chunks: PARKOUR_CHUNKS,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
    });

    for (let z = 0; z <= 400; z += 40) {
      streamerA.update(z, 18, 2);
      streamerB.update(z, 18, 2);
      expect(collectOrderedIds(streamerA)).toEqual(collectOrderedIds(streamerB));
    }

    const activeOrdered = streamerA
      .getSlots()
      .filter((s) => s.active)
      .sort((a, b) => a.zStartMeters - b.zStartMeters);
    for (let i = 0; i < activeOrdered.length - 1; i += 1) {
      const prev = activeOrdered[i];
      const next = activeOrdered[i + 1];
      expect(prev).toBeDefined();
      expect(next).toBeDefined();
      if (prev !== undefined && next !== undefined) {
        expect(canChainChunks(prev.descriptor, next.descriptor)).toBe(true);
        expect(hasCommonLane(prev.descriptor.exitLaneMask, next.descriptor.entryLaneMask)).toBe(true);
        expect(next.zStartMeters).toBeCloseTo(prev.zEndMeters, 5);
      }
    }
  });

  it('enfileira portal visual seguido de ≥5 s de chunks breather e suporta shiftOrigin', () => {
    const streamer = new ChunkStreamer({
      seed: 99,
      profile: PARKOUR_PROFILE,
      chunks: PARKOUR_CHUNKS,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
      lookAheadMeters: 160,
      maxActiveSlots: 16,
    });

    const speed = 20;
    streamer.requestDistrictPortal(speed);
    expect(streamer.isPortalPending()).toBe(true);

    // Avança além do horizonte inicial para forçar enfileiramento do portal + breathers.
    streamer.update(200, speed, 2);
    const ordered = streamer
      .getSlots()
      .filter((s) => s.active)
      .sort((a, b) => a.zStartMeters - b.zStartMeters);

    const portalIdx = ordered.findIndex((s) => s.descriptor.isDistrictPortal === true);
    expect(portalIdx).toBeGreaterThanOrEqual(0);

    let breatherLenMeters = 0;
    for (let i = portalIdx + 1; i < ordered.length; i += 1) {
      const slot = ordered[i];
      if (slot?.descriptor.isSafeBreather === true) {
        breatherLenMeters += slot.descriptor.lengthMeters;
      } else {
        break;
      }
    }
    expect(breatherLenMeters / speed).toBeGreaterThanOrEqual(5.0);

    // Floating Origin shift.
    const beforeStart = ordered[0]?.zStartMeters ?? 0;
    streamer.shiftOrigin(1000);
    const afterStart = ordered[0]?.zStartMeters ?? 0;
    expect(afterStart).toBeCloseTo(beforeStart - 1000, 6);
  });
});

describe('Novos ObstacleKinds e solvabilidade contínua M0', () => {
  it('classifica bounce_awning, zip_cable, halfpipe_wall, wave_tube e ice_patch sem bloquear faixas', () => {
    const metrics = computeSolvabilityMetrics(PARKOUR_PROFILE, PARKOUR_PROFILE.baseSpeedMps);
    const newKinds: readonly ObstacleKind[] = [
      'bounce_awning',
      'zip_cable',
      'halfpipe_wall',
      'wave_tube',
      'ice_patch',
    ];

    for (const kind of newKinds) {
      const obs = {
        id: `test_${kind}`,
        kind,
        laneMask: LANE_MASK.CENTER,
        zOffsetMeters: 10,
        yOffsetMeters: 0,
        widthMeters: 2,
        heightMeters: 1.5,
        lengthMeters: 4,
      };
      expect(isHardBlocker(obs, metrics)).toBe(false);
      if (kind !== 'wave_tube') {
        expect(isAssistiveObstacle(obs)).toBe(true);
      }
    }
  });

  it('valida abismo central, zero sobreposição lateral e ausência de trechos estéreis > 25 m na pista contínua', () => {
    for (let lap = 0; lap < 20; lap += 1) {
      const course = courseAt(2026, lap);
      const res = validateContinuousCourseSolvability(
        course,
        PARKOUR_PROFILE,
        PARKOUR_PROFILE.maxSpeedMps,
      );
      expect(res.solvable, `lap=${lap}: ${res.reason ?? ''}`).toBe(true);
      expect(res.hasCentralAbyss).toBe(true);
      expect(res.maxInteractiveGapMeters).toBeLessThanOrEqual(25);
    }
  });
});
