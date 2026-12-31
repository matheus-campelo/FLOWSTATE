import { describe, expect, it } from 'vitest';
import {
  LANE_MASK,
  type ChunkDescriptor,
  type MovementProfile,
} from '../core/contracts';
import {
  PARKOUR_BREATHER_CHUNK,
  PARKOUR_CHUNKS,
  PARKOUR_PORTAL_CHUNK,
  PARKOUR_PROFILE,
} from '../modes/parkour';
import {
  SKATE_LENGTH,
  SKATE_PROFILE,
  skateCourseAt,
  type SkateCourse,
} from '../modes/skate';
import {
  SNOWBOARD_LENGTH,
  SNOWBOARD_PROFILE,
  snowboardCourseAt,
  type SnowboardCourse,
} from '../modes/snowboard';
import {
  SURF_LENGTH,
  SURF_PROFILE,
  surfCourseAt,
  type SurfCourse,
} from '../modes/surf';
import {
  canChainChunks,
  computeSolvabilityMetrics,
  validateChunkSolvability,
} from './solvability';
import {
  runContinuousCourseSimulation,
  runSolvabilitySimulation,
} from './solvability-simulator';

function buildCuratedSportChunks(
  modality: 'skate' | 'surf' | 'snowboard',
): {
  chunks: readonly ChunkDescriptor[];
  portalChunk: ChunkDescriptor;
  breatherChunk: ChunkDescriptor;
} {
  const prefix = modality.slice(0, 2);
  const surfaceKind =
    modality === 'skate'
      ? 'asphalt'
      : modality === 'surf'
        ? 'wave_face'
        : 'snow_groomed';
  const lowKind =
    modality === 'skate'
      ? 'low_barrier'
      : modality === 'surf'
        ? 'rock'
        : 'tree';
  const altKind =
    modality === 'skate'
      ? 'high_beam'
      : modality === 'surf'
        ? 'surfer'
        : 'rock';
  const specialKind =
    modality === 'skate'
      ? 'grind_rail'
      : modality === 'surf'
        ? 'wave_tube'
        : 'slalom_gate';

  const makeChunk = (
    idx: number,
    entryLaneMask: number,
    exitLaneMask: number,
    obs: ChunkDescriptor['obstacles'],
    band: ChunkDescriptor['difficultyBand'],
  ): ChunkDescriptor => ({
    id: `${prefix}_chunk_${idx}`,
    modality,
    entryLaneMask,
    exitLaneMask,
    lengthMeters: 44,
    difficultyBand: band,
    obstacles: obs,
    collectibles: [
      {
        id: `${prefix}_c_${idx}`,
        kind: 'coin',
        laneIndex: 1,
        zOffsetMeters: 10,
        yOffsetMeters: 0.9,
        value: 1,
        isBreadcrumb: true,
      },
    ],
    surfaces: [
      {
        id: `${prefix}_s_${idx}`,
        kind: surfaceKind,
        laneMask: LANE_MASK.ALL,
        zStartMeters: 0,
        lengthMeters: 44,
        elevationMeters: 0,
      },
    ],
  });

  const chunks: ChunkDescriptor[] = [
    makeChunk(
      1,
      LANE_MASK.ALL,
      LANE_MASK.ALL,
      [
        {
          id: `${prefix}_o1`,
          kind: lowKind,
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 14,
          yOffsetMeters: 0,
          widthMeters: 2,
          heightMeters: 1.0,
          lengthMeters: 1.2,
        },
        {
          id: `${prefix}_o2`,
          kind: specialKind,
          laneMask: LANE_MASK.RIGHT,
          zOffsetMeters: 28,
          yOffsetMeters: 0,
          widthMeters: 1.6,
          heightMeters: 0.9,
          lengthMeters: 8,
        },
      ],
      1,
    ),
    makeChunk(
      2,
      LANE_MASK.ALL,
      LANE_MASK.LEFT_RIGHT,
      [
        {
          id: `${prefix}_o3`,
          kind: altKind,
          laneMask: LANE_MASK.LEFT,
          zOffsetMeters: 13,
          yOffsetMeters: modality === 'skate' ? 1.15 : 0,
          widthMeters: 2,
          heightMeters: 1.2,
          lengthMeters: 1.8,
          ...(modality === 'skate' ? { slideUnderClearanceMeters: 1.15 } : {}),
        },
        {
          id: `${prefix}_o4`,
          kind: lowKind,
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 28,
          yOffsetMeters: 0,
          widthMeters: 2,
          heightMeters: 1.0,
          lengthMeters: 1.2,
        },
      ],
      2,
    ),
    makeChunk(
      3,
      LANE_MASK.LEFT_RIGHT,
      LANE_MASK.ALL,
      [
        {
          id: `${prefix}_o5`,
          kind: lowKind,
          laneMask: LANE_MASK.LEFT_CENTER,
          zOffsetMeters: 14,
          yOffsetMeters: 0,
          widthMeters: 2,
          heightMeters: 1.0,
          lengthMeters: 1.2,
        },
        {
          id: `${prefix}_o6`,
          kind: 'ramp',
          laneMask: LANE_MASK.CENTER,
          zOffsetMeters: 28,
          yOffsetMeters: 0,
          widthMeters: 2.2,
          heightMeters: 1.2,
          lengthMeters: 6.0,
        },
      ],
      2,
    ),
    makeChunk(
      4,
      LANE_MASK.ALL,
      LANE_MASK.CENTER_RIGHT,
      [
        {
          id: `${prefix}_o7`,
          kind: 'gap',
          laneMask: LANE_MASK.ALL,
          zOffsetMeters: 14,
          yOffsetMeters: -3,
          widthMeters: 2.2,
          heightMeters: 3,
          lengthMeters: 5.5,
        },
        {
          id: `${prefix}_o8`,
          kind: lowKind,
          laneMask: LANE_MASK.LEFT,
          zOffsetMeters: 31,
          yOffsetMeters: 0,
          widthMeters: 2,
          heightMeters: 1.0,
          lengthMeters: 1.2,
        },
      ],
      3,
    ),
    makeChunk(
      5,
      LANE_MASK.CENTER_RIGHT,
      LANE_MASK.ALL,
      [
        {
          id: `${prefix}_o9`,
          kind: altKind,
          laneMask: LANE_MASK.RIGHT,
          zOffsetMeters: 14,
          yOffsetMeters: modality === 'skate' ? 1.15 : 0,
          widthMeters: 2,
          heightMeters: 1.2,
          lengthMeters: 1.6,
          ...(modality === 'skate' ? { slideUnderClearanceMeters: 1.15 } : {}),
        },
        {
          id: `${prefix}_o10`,
          kind: lowKind,
          laneMask: LANE_MASK.LEFT,
          zOffsetMeters: 29,
          yOffsetMeters: 0,
          widthMeters: 2,
          heightMeters: 1.0,
          lengthMeters: 1.2,
        },
      ],
      3,
    ),
  ];

  const portalChunk: ChunkDescriptor = {
    id: `${prefix}_portal`,
    modality,
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 36,
    difficultyBand: 0,
    isDistrictPortal: true,
    obstacles: [],
    collectibles: [],
    surfaces: [
      {
        id: `${prefix}_ps`,
        kind: surfaceKind,
        laneMask: LANE_MASK.ALL,
        zStartMeters: 0,
        lengthMeters: 36,
        elevationMeters: 0,
      },
    ],
  };

  const breatherChunk: ChunkDescriptor = {
    id: `${prefix}_breather`,
    modality,
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 40,
    difficultyBand: 0,
    isSafeBreather: true,
    obstacles: [],
    collectibles: [],
    surfaces: [
      {
        id: `${prefix}_bs`,
        kind: surfaceKind,
        laneMask: LANE_MASK.ALL,
        zStartMeters: 0,
        lengthMeters: 40,
        elevationMeters: 0,
      },
    ],
  };

  return { chunks, portalChunk, breatherChunk };
}

function validateContinuousSportLap(
  course: SkateCourse | SurfCourse | SnowboardCourse,
  lengthMeters: number,
  profile: MovementProfile,
  speedMps: number,
  maxInteractiveGapMeters = 28,
): { ok: boolean; reason: string | null; maxGap: number } {
  const metrics = computeSolvabilityMetrics(profile, speedMps);
  const points: number[] = [0, lengthMeters];

  for (let i = 0; i < course.hazards.length; i += 1) {
    const h = course.hazards[i]!;
    points.push(Math.max(0, h.s - h.depth * 0.5), h.s, Math.min(lengthMeters, h.s + h.depth * 0.5));
    if (
      h.kind === 'ramp' ||
      h.kind === 'grind_rail' ||
      h.kind === 'halfpipe_wall' ||
      h.kind === 'wave_tube' ||
      h.kind === 'slalom_gate'
    ) {
      continue;
    }
    const width = h.right - h.left;
    if (width >= 10.6) {
      return {
        ok: false,
        reason: `Obstáculo ${h.kind} em s=${h.s} bloqueia toda a largura (${width.toFixed(2)} m, G_max=${metrics.maxSafeGapMeters.toFixed(2)} m).`,
        maxGap: 0,
      };
    }
  }

  if ('decks' in course) {
    for (let i = 0; i < course.decks.length; i += 1) {
      const d = course.decks[i]!;
      if (d.kind !== 'boardwalk') {
        points.push(d.from, d.to);
      }
    }
  } else {
    for (let i = 0; i < course.surfaces.length; i += 1) {
      const s = course.surfaces[i]!;
      if (s.kind !== 'wave_face' && s.kind !== 'snow_groomed') {
        points.push(s.from, s.to);
      }
    }
  }

  for (let i = 0; i < course.collectibles.length; i += 1) {
    const c = course.collectibles[i]!;
    if (c.kind !== 'coin') {
      points.push(c.s);
    }
  }

  points.sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 1; i < points.length; i += 1) {
    const gap = points[i]! - points[i - 1]!;
    if (gap > maxGap) maxGap = gap;
  }

  if (maxGap > maxInteractiveGapMeters) {
    return {
      ok: false,
      reason: `Intervalo estéril de ${maxGap.toFixed(1)} m > ${maxInteractiveGapMeters} m.`,
      maxGap,
    };
  }

  return { ok: true, reason: null, maxGap };
}

describe('Simulador de Solvabilidade 60 Hz — Parkour (10.000 combinações)', () => {
  const speeds = [
    PARKOUR_PROFILE.baseSpeedMps,
    (PARKOUR_PROFILE.baseSpeedMps + PARKOUR_PROFILE.maxSpeedMps) * 0.5,
    PARKOUR_PROFILE.maxSpeedMps,
  ];

  it('valida individualmente todos os 15 chunks + portal + breather nas 3 velocidades', () => {
    const allChunks = [
      ...PARKOUR_CHUNKS,
      PARKOUR_PORTAL_CHUNK,
      PARKOUR_BREATHER_CHUNK,
    ];
    for (const speed of speeds) {
      for (const chunk of allChunks) {
        const result = validateChunkSolvability(chunk, PARKOUR_PROFILE, speed);
        expect(
          result.solvable,
          `${chunk.id} @ ${speed} m/s falhou: ${result.reason ?? ''}`,
        ).toBe(true);
      }
    }
  });

  it('percorre 10.000 combinações de chunks em velocidades mín/média/máx com 100% de rotas vencíveis', () => {
    const report = runSolvabilitySimulation({
      profile: PARKOUR_PROFILE,
      chunks: PARKOUR_CHUNKS,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
      totalCombinations: 10_000,
      seed: 20_261_229,
    });

    expect(report.totalCombinations).toBe(10_000);
    expect(
      report.failedCombinations,
      report.firstFailure !== null
        ? `Falha #${report.firstFailure.combinationIndex} (${report.firstFailure.prevChunkId} → ${report.firstFailure.nextChunkId} @ ${report.firstFailure.speedMps} m/s): ${report.firstFailure.reason}`
        : 'Falha inesperada',
    ).toBe(0);
    expect(report.passedCombinations).toBe(10_000);
    expect(report.ticksSimulated).toBeGreaterThan(100_000);
    expect(report.speedReports).toHaveLength(3);

    for (const bucket of report.speedReports) {
      expect(bucket.combinationsPassed).toBe(bucket.combinationsTested);
      expect(bucket.maxGapEncounteredMeters).toBeLessThanOrEqual(bucket.maxSafeGapMeters);
    }
  });

  it('garante que todo chunk possui pelo menos um sucessor compatível', () => {
    const allChunks = [
      ...PARKOUR_CHUNKS,
      PARKOUR_PORTAL_CHUNK,
      PARKOUR_BREATHER_CHUNK,
    ];
    for (const prev of allChunks) {
      const compatible = allChunks.filter((next) => canChainChunks(prev, next));
      expect(
        compatible.length,
        `${prev.id} não possui sucessores compatíveis`,
      ).toBeGreaterThan(0);
    }
  });

  it('valida 10.000 voltas contínuas de AraraCourse (abismo central, zero sobreposição e densidade <= 25 m)', () => {
    const continuousReport = runContinuousCourseSimulation(PARKOUR_PROFILE, 10_000, 20_261_231);
    expect(continuousReport.totalLaps).toBe(10_000);
    expect(
      continuousReport.failedLaps,
      continuousReport.firstFailureReason ?? 'Falha inesperada',
    ).toBe(0);
    expect(continuousReport.passedLaps).toBe(10_000);
    expect(continuousReport.maxInteractiveGapMeters).toBeLessThanOrEqual(25);
  });
});

describe('Simulador de Solvabilidade 60 Hz — Todas as 4 Modalidades (10.000 combinações/voltas por esporte)', () => {
  const sports = [
    {
      name: 'skate' as const,
      profile: SKATE_PROFILE,
      length: SKATE_LENGTH,
      courseAt: skateCourseAt,
      seed: 20_261_301,
    },
    {
      name: 'surf' as const,
      profile: SURF_PROFILE,
      length: SURF_LENGTH,
      courseAt: surfCourseAt,
      seed: 20_261_302,
    },
    {
      name: 'snowboard' as const,
      profile: SNOWBOARD_PROFILE,
      length: SNOWBOARD_LENGTH,
      courseAt: snowboardCourseAt,
      seed: 20_261_303,
    },
  ] as const;

  for (const sport of sports) {
    it(`valida 10.000 combinações de chunks a 60 Hz e 10.000 voltas contínuas para ${sport.name} com 0 falhas`, () => {
      const { chunks, portalChunk, breatherChunk } = buildCuratedSportChunks(sport.name);
      const report = runSolvabilitySimulation({
        profile: sport.profile,
        chunks,
        portalChunk,
        breatherChunk,
        totalCombinations: 10_000,
        seed: sport.seed,
      });

      expect(report.totalCombinations).toBe(10_000);
      expect(
        report.failedCombinations,
        report.firstFailure?.reason ?? `Falha inesperada em ${sport.name}`,
      ).toBe(0);
      expect(report.passedCombinations).toBe(10_000);

      // 10.000 voltas contínuas nas velocidades mín/média/máx do perfil
      const speeds = [
        sport.profile.baseSpeedMps,
        (sport.profile.baseSpeedMps + sport.profile.maxSpeedMps) * 0.5,
        sport.profile.maxSpeedMps,
      ];
      const maxGapLimit = sport.name === 'skate' ? 32 : 25;
      let failedLaps = 0;
      let firstReason: string | null = null;
      for (let lap = 0; lap < 10_000; lap += 1) {
        const course = sport.courseAt(sport.seed + (lap % 97), lap);
        const speed = speeds[lap % speeds.length]!;
        const check = validateContinuousSportLap(
          course,
          sport.length,
          sport.profile,
          speed,
          maxGapLimit,
        );
        if (!check.ok) {
          failedLaps += 1;
          if (firstReason === null) firstReason = check.reason;
        }
      }
      expect(failedLaps, firstReason ?? `Falha contínua em ${sport.name}`).toBe(0);
    });
  }
});
