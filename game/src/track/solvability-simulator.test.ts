import { describe, expect, it } from 'vitest';
import {
  PARKOUR_BREATHER_CHUNK,
  PARKOUR_CHUNKS,
  PARKOUR_PORTAL_CHUNK,
  PARKOUR_PROFILE,
} from '../modes/parkour';
import {
  PARKOUR_TO_SKATE_TRANSITION_CHUNK,
  SKATE_BREATHER_CHUNK,
  SKATE_CHUNKS,
  SKATE_PORTAL_CHUNK,
  SKATE_PROFILE,
  SKATE_TO_PARKOUR_TRANSITION_CHUNK,
} from '../modes/skate';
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

describe('Simulador de Solvabilidade 60 Hz — Skate (10.000 combinações)', () => {
  const speeds = [
    SKATE_PROFILE.baseSpeedMps,
    (SKATE_PROFILE.baseSpeedMps + SKATE_PROFILE.maxSpeedMps) * 0.5,
    SKATE_PROFILE.maxSpeedMps,
  ];

  it('valida individualmente todos os 15 chunks + portal + breather nas 3 velocidades', () => {
    const allChunks = [
      ...SKATE_CHUNKS,
      SKATE_PORTAL_CHUNK,
      SKATE_BREATHER_CHUNK,
    ];
    for (const speed of speeds) {
      for (const chunk of allChunks) {
        const result = validateChunkSolvability(chunk, SKATE_PROFILE, speed);
        expect(
          result.solvable,
          `${chunk.id} @ ${speed} m/s falhou: ${result.reason ?? ''}`,
        ).toBe(true);
      }
    }
  });

  it('garante visualCue geométrico acessível em todos os obstáculos de Skate e transições', () => {
    const allChunks = [
      ...SKATE_CHUNKS,
      SKATE_PORTAL_CHUNK,
      SKATE_BREATHER_CHUNK,
      PARKOUR_TO_SKATE_TRANSITION_CHUNK,
      SKATE_TO_PARKOUR_TRANSITION_CHUNK,
    ];
    for (const chunk of allChunks) {
      for (const obs of chunk.obstacles) {
        expect(
          obs.visualCue !== undefined && obs.visualCue !== 'none',
          `Obstáculo ${obs.id} em ${chunk.id} sem visualCue acessível`,
        ).toBe(true);
      }
    }
  });

  it('percorre 10.000 combinações de chunks em velocidades mín/média/máx com 100% de rotas vencíveis', () => {
    const report = runSolvabilitySimulation({
      profile: SKATE_PROFILE,
      chunks: SKATE_CHUNKS,
      portalChunk: SKATE_PORTAL_CHUNK,
      breatherChunk: SKATE_BREATHER_CHUNK,
      totalCombinations: 10_000,
      seed: 20_261_230,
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

  it('garante que todo chunk de Skate possui pelo menos um sucessor compatível', () => {
    const allChunks = [
      ...SKATE_CHUNKS,
      SKATE_PORTAL_CHUNK,
      SKATE_BREATHER_CHUNK,
    ];
    for (const prev of allChunks) {
      const compatible = allChunks.filter((next) => canChainChunks(prev, next));
      expect(
        compatible.length,
        `${prev.id} não possui sucessores compatíveis`,
      ).toBeGreaterThan(0);
    }
  });

  it('valida ciclo contínuo e transições coreografadas Parkour ↔ Skate', () => {
    expect(PARKOUR_TO_SKATE_TRANSITION_CHUNK.transitionToModality).toBe('skate');
    expect(PARKOUR_TO_SKATE_TRANSITION_CHUNK.transitionOnomatopoeia).toBe('CRASH!');
    expect(PARKOUR_TO_SKATE_TRANSITION_CHUNK.isSafeBreather).toBe(true);

    expect(SKATE_TO_PARKOUR_TRANSITION_CHUNK.transitionToModality).toBe('parkour');
    expect(SKATE_TO_PARKOUR_TRANSITION_CHUNK.transitionOnomatopoeia).toBe('DROP!');
    expect(SKATE_TO_PARKOUR_TRANSITION_CHUNK.isSafeBreather).toBe(true);

    const parkourMidSpeed = (PARKOUR_PROFILE.baseSpeedMps + PARKOUR_PROFILE.maxSpeedMps) * 0.5;
    for (const speed of [PARKOUR_PROFILE.baseSpeedMps, parkourMidSpeed, PARKOUR_PROFILE.maxSpeedMps]) {
      expect(
        validateChunkSolvability(PARKOUR_TO_SKATE_TRANSITION_CHUNK, PARKOUR_PROFILE, speed).solvable,
      ).toBe(true);
    }
    for (const speed of speeds) {
      expect(
        validateChunkSolvability(PARKOUR_TO_SKATE_TRANSITION_CHUNK, SKATE_PROFILE, speed).solvable,
      ).toBe(true);
      expect(
        validateChunkSolvability(SKATE_TO_PARKOUR_TRANSITION_CHUNK, SKATE_PROFILE, speed).solvable,
      ).toBe(true);
      expect(
        validateChunkSolvability(SKATE_TO_PARKOUR_TRANSITION_CHUNK, PARKOUR_PROFILE, speed).solvable,
      ).toBe(true);
    }

    for (const pk of PARKOUR_CHUNKS) {
      expect(canChainChunks(pk, PARKOUR_TO_SKATE_TRANSITION_CHUNK)).toBe(true);
      expect(canChainChunks(SKATE_TO_PARKOUR_TRANSITION_CHUNK, pk)).toBe(true);
    }
    for (const sk of SKATE_CHUNKS) {
      expect(canChainChunks(PARKOUR_TO_SKATE_TRANSITION_CHUNK, sk)).toBe(true);
      expect(canChainChunks(sk, SKATE_TO_PARKOUR_TRANSITION_CHUNK)).toBe(true);
    }
  });
});
