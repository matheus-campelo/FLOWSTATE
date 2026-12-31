/**
 * Simulador autônomo determinístico a 60 Hz para validação de solvabilidade em CI.
 *
 * Percorre `totalCombinations` (padrão 10.000) combinações de chunks distribuídas
 * em 3 velocidades (mínima, média e máxima), avançando a simulação em passos fixos
 * de `FIXED_TIMESTEP_SEC` (1/60 s) e validando:
 * 1. Compatibilidade de máscara saída → entrada (`canChainChunks`).
 * 2. Solvabilidade individual (`validateChunkSolvability`: fendas ≤ G_max,
 *    barreiras ≤ H_max*0.85, vigas com vão para slide, S_min entre linhas, nunca
 *    fecha as 3 faixas).
 * 3. Transição contínua na fronteira entre chunks consecutivos em 60 Hz
 *    (espaçamento entre último obstáculo de `prev` e primeiro de `next` ≥ S_min
 *    ou rota reta totalmente livre, com alcance lateral válido).
 */

import {
  FIXED_TIMESTEP_SEC,
  LANE_MASK,
  hasCommonLane,
  type ChunkDescriptor,
  type LaneMask,
  type MovementProfile,
  type ObstacleDescriptor,
  type SolvabilityMetrics,
} from '../core/contracts';
import { Mulberry32 } from './chunk-streamer';
import {
  canChainChunks,
  expandReachableLanes,
  isAssistiveObstacle,
  isHardBlocker,
  validateChunkSolvability,
  validateContinuousCourseSolvability,
  writeSolvabilityMetrics,
} from './solvability';
import { courseAt } from '../modes/parkour/arara-course';

export interface SimulationFailure {
  readonly combinationIndex: number;
  readonly speedMps: number;
  readonly prevChunkId: string;
  readonly nextChunkId: string;
  readonly reason: string;
}

export interface SpeedBucketReport {
  readonly speedMps: number;
  readonly label: 'min' | 'mid' | 'max';
  readonly combinationsTested: number;
  readonly combinationsPassed: number;
  readonly maxGapEncounteredMeters: number;
  readonly minSpacingEncounteredMeters: number;
  readonly maxSafeGapMeters: number;
  readonly minObstacleSpacingMeters: number;
}

export interface SolvabilitySimulationReport {
  readonly totalCombinations: number;
  readonly passedCombinations: number;
  readonly failedCombinations: number;
  readonly ticksSimulated: number;
  readonly elapsedMs: number;
  readonly speedReports: readonly SpeedBucketReport[];
  readonly firstFailure: SimulationFailure | null;
}

export interface SolvabilitySimulatorOptions {
  readonly profile: MovementProfile;
  readonly chunks: readonly ChunkDescriptor[];
  readonly portalChunk?: ChunkDescriptor;
  readonly breatherChunk?: ChunkDescriptor;
  /** Total de combinações (transições de chunk) a percorrer. Padrão: 10.000. */
  readonly totalCombinations?: number;
  /** Semente determinística do PRNG. Padrão: 20261229. */
  readonly seed?: number;
}

function getLastBlockingObstacleEnd(chunk: ChunkDescriptor): number {
  let maxEnd = -1;
  for (let i = 0; i < chunk.obstacles.length; i += 1) {
    const obs = chunk.obstacles[i];
    if (obs === undefined || isAssistiveObstacle(obs)) {
      continue;
    }
    const end = obs.zOffsetMeters + obs.lengthMeters;
    if (end > maxEnd) {
      maxEnd = end;
    }
  }
  return maxEnd;
}

function getFirstBlockingObstacleInfo(
  chunk: ChunkDescriptor,
  metrics: SolvabilityMetrics,
): { zStart: number; hardMask: LaneMask; anyMask: LaneMask } | null {
  let minZ = Number.POSITIVE_INFINITY;
  for (let i = 0; i < chunk.obstacles.length; i += 1) {
    const obs = chunk.obstacles[i];
    if (obs === undefined || isAssistiveObstacle(obs)) {
      continue;
    }
    if (obs.zOffsetMeters < minZ) {
      minZ = obs.zOffsetMeters;
    }
  }
  if (!Number.isFinite(minZ)) {
    return null;
  }

  let hardMask: LaneMask = LANE_MASK.NONE;
  let anyMask: LaneMask = LANE_MASK.NONE;
  for (let i = 0; i < chunk.obstacles.length; i += 1) {
    const obs = chunk.obstacles[i];
    if (obs === undefined || isAssistiveObstacle(obs)) {
      continue;
    }
    if (obs.zOffsetMeters <= minZ + 0.05) {
      const m = obs.laneMask & LANE_MASK.ALL;
      anyMask = (anyMask | m) & LANE_MASK.ALL;
      if (isHardBlocker(obs, metrics)) {
        hardMask = (hardMask | m) & LANE_MASK.ALL;
      }
    }
  }
  return { zStart: minZ, hardMask, anyMask };
}

function getLastBlockingObstacleMask(
  chunk: ChunkDescriptor,
  lastEnd: number,
): LaneMask {
  let anyMask: LaneMask = LANE_MASK.NONE;
  for (let i = 0; i < chunk.obstacles.length; i += 1) {
    const obs = chunk.obstacles[i];
    if (obs === undefined || isAssistiveObstacle(obs)) {
      continue;
    }
    if (obs.zOffsetMeters + obs.lengthMeters >= lastEnd - 0.05) {
      anyMask = (anyMask | (obs.laneMask & LANE_MASK.ALL)) & LANE_MASK.ALL;
    }
  }
  return anyMask;
}

/**
 * Executa simulação simplificada em passos fixos de 60 Hz sobre um par `prev → next`,
 * verificando se um agente com reação finita atravessa a fronteira e o chunk `next`
 * sem perder todas as rotas válidas.
 */
function simulatePairAt60Hz(
  prev: ChunkDescriptor,
  next: ChunkDescriptor,
  profile: MovementProfile,
  speedMps: number,
  metrics: {
    airTimeSec: number;
    maxJumpHeightMeters: number;
    maxSafeGapMeters: number;
    minObstacleSpacingMeters: number;
  },
): {
  ok: boolean;
  reason: string | null;
  ticks: number;
  maxGap: number;
  minSpacing: number;
} {
  let maxGap = 0;
  let minSpacing = Number.POSITIVE_INFINITY;

  // Avanço discreto a 60 Hz apenas sobre a janela crítica da transição + chunk seguinte.
  const dz = speedMps * FIXED_TIMESTEP_SEC;
  const totalLen = next.lengthMeters;
  let z = 0;
  let ticks = 0;
  let reachable: LaneMask = prev.exitLaneMask & next.entryLaneMask & LANE_MASK.ALL;

  // Pré-calcula bordas de obstáculo para não alocar dentro do loop 60 Hz.
  const obsList: readonly ObstacleDescriptor[] = next.obstacles;
  let nextObsIdx = 0;

  // Verifica espaçamento na fronteira entre chunks consecutivos.
  const prevLastEnd = getLastBlockingObstacleEnd(prev);
  const nextFirst = getFirstBlockingObstacleInfo(next, metrics);
  if (prevLastEnd >= 0 && nextFirst !== null) {
    const borderSpacing = prev.lengthMeters - prevLastEnd + nextFirst.zStart;
    if (borderSpacing < minSpacing) {
      minSpacing = borderSpacing;
    }
    const prevLastMask = getLastBlockingObstacleMask(prev, prevLastEnd);
    const straightFree = ((~prevLastMask) & (~nextFirst.anyMask) & LANE_MASK.ALL) !== 0;
    if (borderSpacing < metrics.minObstacleSpacingMeters && !straightFree) {
      return {
        ok: false,
        reason: `Fronteira "${prev.id}" → "${next.id}" tem espaçamento ${borderSpacing.toFixed(2)} m < S_min (${metrics.minObstacleSpacingMeters.toFixed(2)} m).`,
        ticks: 1,
        maxGap,
        minSpacing,
      };
    }
  }

  // Rastreia métricas internas e executa ticks 60 Hz com alcançabilidade lateral contínua.
  let lastBlockingEnd = -1;
  let lastLaneExpansionZ = 0;
  const switchDist = speedMps * profile.laneSwitchDurationSec;

  while (z < totalLen) {
    z += dz;
    ticks += 1;

    if (z - lastLaneExpansionZ >= switchDist) {
      reachable = expandReachableLanes(reachable, 1);
      lastLaneExpansionZ = z;
    }

    // Checa todos os obstáculos cujos limites cruzam a posição atual `z`.
    for (let i = 0; i < obsList.length; i += 1) {
      const obs = obsList[i];
      if (obs === undefined || isAssistiveObstacle(obs)) {
        continue;
      }
      if (obs.kind === 'gap' && obs.lengthMeters > maxGap) {
        maxGap = obs.lengthMeters;
        if (obs.lengthMeters > metrics.maxSafeGapMeters) {
          return {
            ok: false,
            reason: `Fenda "${obs.id}" (${obs.lengthMeters.toFixed(2)} m) > G_max (${metrics.maxSafeGapMeters.toFixed(2)} m).`,
            ticks,
            maxGap,
            minSpacing,
          };
        }
      }

      if (i >= nextObsIdx && z >= obs.zOffsetMeters && z <= obs.zOffsetMeters + obs.lengthMeters) {
        if (isHardBlocker(obs, metrics)) {
          const passable = (~obs.laneMask) & LANE_MASK.ALL;
          reachable = reachable & passable;
          if (reachable === LANE_MASK.NONE) {
            return {
              ok: false,
              reason: `Nenhuma rota restante em z=${z.toFixed(2)} m de "${next.id}" (obstáculo "${obs.id}").`,
              ticks,
              maxGap,
              minSpacing,
            };
          }
        }
      }

      // Espaçamento mínimo entre obstáculos consecutivos registrados.
      if (obs.zOffsetMeters > lastBlockingEnd + 0.05 && lastBlockingEnd >= 0 && i === nextObsIdx) {
        const spacing = obs.zOffsetMeters - lastBlockingEnd;
        if (spacing < minSpacing) {
          minSpacing = spacing;
        }
      }
      if (z > obs.zOffsetMeters + obs.lengthMeters && i === nextObsIdx) {
        const end = obs.zOffsetMeters + obs.lengthMeters;
        if (end > lastBlockingEnd) {
          lastBlockingEnd = end;
        }
        nextObsIdx += 1;
      }
    }
  }

  if (!hasCommonLane(reachable, next.exitLaneMask)) {
    return {
      ok: false,
      reason: `Agente 60 Hz não alcança exitLaneMask de "${next.id}".`,
      ticks,
      maxGap,
      minSpacing,
    };
  }

  return {
    ok: true,
    reason: null,
    ticks,
    maxGap,
    minSpacing,
  };
}

/**
 * Executa o simulador autônomo de solvabilidade a 60 Hz percorrendo
 * `totalCombinations` combinações nas velocidades mínima, média e máxima.
 */
export function runSolvabilitySimulation(
  options: SolvabilitySimulatorOptions,
): SolvabilitySimulationReport {
  const startTime = Date.now();
  const totalCombinations = options.totalCombinations ?? 10_000;
  const seed = options.seed ?? 20_261_229;
  const { profile } = options;

  const pool: ChunkDescriptor[] = [...options.chunks];
  if (options.portalChunk !== undefined) {
    pool.push(options.portalChunk);
  }
  if (options.breatherChunk !== undefined) {
    pool.push(options.breatherChunk);
  }

  const minSpeed = profile.baseSpeedMps;
  const maxSpeed = profile.maxSpeedMps;
  const midSpeed = (minSpeed + maxSpeed) * 0.5;
  const speeds: readonly { readonly speedMps: number; readonly label: 'min' | 'mid' | 'max' }[] = [
    { speedMps: minSpeed, label: 'min' },
    { speedMps: midSpeed, label: 'mid' },
    { speedMps: maxSpeed, label: 'max' },
  ];

  // Pré-computa validade individual e lista de sucessores compatíveis por chunk e velocidade.
  const metricsScratch = {
    airTimeSec: 0,
    maxJumpHeightMeters: 0,
    maxSafeGapMeters: 0,
    minObstacleSpacingMeters: 0,
  };

  let totalPassed = 0;
  let totalFailed = 0;
  let totalTicks = 0;
  let firstFailure: SimulationFailure | null = null;
  const speedReports: SpeedBucketReport[] = [];
  const rng = new Mulberry32(seed);

  const basePerBucket = Math.floor(totalCombinations / speeds.length);
  const remainder = totalCombinations % speeds.length;
  let combinationCursor = 0;

  for (let sIdx = 0; sIdx < speeds.length; sIdx += 1) {
    const bucket = speeds[sIdx];
    if (bucket === undefined) {
      continue;
    }
    const bucketCount = basePerBucket + (sIdx < remainder ? 1 : 0);
    writeSolvabilityMetrics(profile, bucket.speedMps, metricsScratch);

    // 1. Valida todos os chunks individualmente nessa velocidade.
    for (let cIdx = 0; cIdx < pool.length; cIdx += 1) {
      const chunk = pool[cIdx];
      if (chunk === undefined) {
        continue;
      }
      const result = validateChunkSolvability(chunk, profile, bucket.speedMps);
      if (!result.solvable && firstFailure === null) {
        firstFailure = {
          combinationIndex: combinationCursor,
          speedMps: bucket.speedMps,
          prevChunkId: chunk.id,
          nextChunkId: chunk.id,
          reason: result.reason ?? 'Chunk inválido individualmente.',
        };
      }
    }

    // 2. Mapeia transições compatíveis (interseção não-nula de máscaras).
    const compatibleByIndex: number[][] = [];
    for (let i = 0; i < pool.length; i += 1) {
      const prev = pool[i];
      const nextList: number[] = [];
      if (prev !== undefined) {
        for (let j = 0; j < pool.length; j += 1) {
          const next = pool[j];
          if (next !== undefined && canChainChunks(prev, next)) {
            nextList.push(j);
          }
        }
      }
      compatibleByIndex.push(nextList);
    }

    // 3. Percorre combinações encadeadas deterministicamente a 60 Hz.
    let currentIdx = 0;
    let bucketPassed = 0;
    let bucketMaxGap = 0;
    let bucketMinSpacing = Number.POSITIVE_INFINITY;

    for (let k = 0; k < bucketCount; k += 1) {
      const prev = pool[currentIdx];
      const choices = compatibleByIndex[currentIdx];
      if (prev === undefined || choices === undefined || choices.length === 0) {
        totalFailed += 1;
        if (firstFailure === null) {
          firstFailure = {
            combinationIndex: combinationCursor,
            speedMps: bucket.speedMps,
            prevChunkId: prev?.id ?? 'unknown',
            nextChunkId: 'none',
            reason: `Chunk "${prev?.id ?? 'unknown'}" não possui sucessores compatíveis.`,
          };
        }
        combinationCursor += 1;
        continue;
      }

      const nextIdx = choices[rng.nextInt(choices.length)];
      const next = nextIdx !== undefined ? pool[nextIdx] : undefined;
      if (next === undefined || nextIdx === undefined) {
        totalFailed += 1;
        combinationCursor += 1;
        continue;
      }

      const simResult = simulatePairAt60Hz(
        prev,
        next,
        profile,
        bucket.speedMps,
        metricsScratch,
      );
      totalTicks += simResult.ticks;

      if (simResult.maxGap > bucketMaxGap) {
        bucketMaxGap = simResult.maxGap;
      }
      if (simResult.minSpacing < bucketMinSpacing) {
        bucketMinSpacing = simResult.minSpacing;
      }

      if (simResult.ok) {
        bucketPassed += 1;
        totalPassed += 1;
      } else {
        totalFailed += 1;
        if (firstFailure === null) {
          firstFailure = {
            combinationIndex: combinationCursor,
            speedMps: bucket.speedMps,
            prevChunkId: prev.id,
            nextChunkId: next.id,
            reason: simResult.reason ?? 'Falha desconhecida no simulador.',
          };
        }
      }

      currentIdx = nextIdx;
      combinationCursor += 1;
    }

    speedReports.push({
      speedMps: bucket.speedMps,
      label: bucket.label,
      combinationsTested: bucketCount,
      combinationsPassed: bucketPassed,
      maxGapEncounteredMeters: bucketMaxGap,
      minSpacingEncounteredMeters: Number.isFinite(bucketMinSpacing) ? bucketMinSpacing : 0,
      maxSafeGapMeters: metricsScratch.maxSafeGapMeters,
      minObstacleSpacingMeters: metricsScratch.minObstacleSpacingMeters,
    });
  }

  return {
    totalCombinations,
    passedCombinations: totalPassed,
    failedCombinations: totalFailed,
    ticksSimulated: totalTicks,
    elapsedMs: Date.now() - startTime,
    speedReports,
    firstFailure,
  };
}

export interface ContinuousSimulationReport {
  readonly totalLaps: number;
  readonly passedLaps: number;
  readonly failedLaps: number;
  readonly maxInteractiveGapMeters: number;
  readonly firstFailureReason: string | null;
}

/**
 * Valida 10.000 voltas procedurais contínuas de `courseAt(seed, lap)`
 * nas velocidades mín/média/máx do perfil sem alocar objetos por tick.
 */
export function runContinuousCourseSimulation(
  profile: MovementProfile,
  totalLaps = 10_000,
  seed = 20_261_231,
): ContinuousSimulationReport {
  const speeds = [
    profile.baseSpeedMps,
    (profile.baseSpeedMps + profile.maxSpeedMps) * 0.5,
    profile.maxSpeedMps,
  ];
  let passed = 0;
  let failed = 0;
  let maxGap = 0;
  let firstFailureReason: string | null = null;

  for (let lap = 0; lap < totalLaps; lap += 1) {
    const course = courseAt(seed + (lap % 97), lap);
    const speed = speeds[lap % speeds.length]!;
    const res = validateContinuousCourseSolvability(course, profile, speed, 25);
    if (res.maxInteractiveGapMeters > maxGap) {
      maxGap = res.maxInteractiveGapMeters;
    }
    if (res.solvable) {
      passed += 1;
    } else {
      failed += 1;
      if (firstFailureReason === null) {
        firstFailureReason = `Lap ${lap} (variant=${course.variant}, salt=${course.proceduralSalt}) @ ${speed} m/s: ${res.reason ?? 'unknown'}`;
      }
    }
  }

  return {
    totalLaps,
    passedLaps: passed,
    failedLaps: failed,
    maxInteractiveGapMeters: maxGap,
    firstFailureReason,
  };
}
