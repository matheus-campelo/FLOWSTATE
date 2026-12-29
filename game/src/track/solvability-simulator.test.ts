import { describe, expect, it } from 'vitest';
import {
  PARKOUR_BREATHER_CHUNK,
  PARKOUR_CHUNKS,
  PARKOUR_PORTAL_CHUNK,
  PARKOUR_PROFILE,
} from '../modes/parkour';
import { canChainChunks, validateChunkSolvability } from './solvability';
import { runSolvabilitySimulation } from './solvability-simulator';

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
});
