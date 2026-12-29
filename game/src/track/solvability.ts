/**
 * Fórmulas físicas determinísticas e validação de solvabilidade de chunks.
 *
 * Referência: `docs/01-gdd/02-modalities-spec.md`:
 * - `airTimeSec = (2 * jumpVelocityMps) / gravityMps2`
 * - `maxJumpHeightMeters = (jumpVelocityMps^2) / (2 * gravityMps2)`
 * - `maxSafeGapMeters = max(2.0, safetyGapMargin * speedMps * airTimeSec - playerLengthMeters)`
 * - `minObstacleSpacingMeters = speedMps * (reactionTimeSec + laneSwitchDurationSec)`
 *   com `reactionTimeSec` interpolado linearmente entre `reactionTimeBaseSec` (0.25 s)
 *   e `reactionTimePeakSec` (0.22 s).
 */

import {
  LANE_MASK,
  hasCommonLane,
  type ChunkDescriptor,
  type LaneMask,
  type MovementProfile,
  type ObstacleDescriptor,
  type SolvabilityMetrics,
} from '../core/contracts';

/** Vão livre mínimo vertical exigido para passagem segura por slide (m). */
const MIN_SLIDE_CLEARANCE_METERS = 0.9;

/** Margem de conforto aplicada à altura de barreiras baixas saltáveis (85%). */
const JUMP_HEIGHT_SAFETY_FACTOR = 0.85;

/** Tolerância para considerar dois obstáculos parte da mesma linha transversal (m). */
const ROW_OVERLAP_EPSILON_METERS = 0.05;

export interface ChunkSolvabilityResult {
  readonly solvable: boolean;
  readonly reason: string | null;
  readonly metrics: SolvabilityMetrics;
  readonly reachableExitMask: LaneMask;
}

/**
 * Interpola linearmente o tempo de reação humano entre a velocidade base e a máxima.
 */
export function computeReactionTimeSec(
  profile: MovementProfile,
  speedMps: number,
): number {
  const span = profile.maxSpeedMps - profile.baseSpeedMps;
  if (span <= 0) {
    return profile.reactionTimeBaseSec;
  }
  const rawT = (speedMps - profile.baseSpeedMps) / span;
  const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
  return (
    profile.reactionTimeBaseSec +
    (profile.reactionTimePeakSec - profile.reactionTimeBaseSec) * t
  );
}

/**
 * Calcula as métricas físicas de solvabilidade derivadas do perfil ativo
 * para uma velocidade longitudinal `speedMps` (m/s).
 */
export function computeSolvabilityMetrics(
  profile: MovementProfile,
  speedMps: number,
): SolvabilityMetrics {
  const safeSpeed = speedMps > 0 ? speedMps : 0;
  const airTimeSec = (2 * profile.jumpVelocityMps) / profile.gravityMps2;
  const maxJumpHeightMeters =
    (profile.jumpVelocityMps * profile.jumpVelocityMps) / (2 * profile.gravityMps2);
  const rawMaxGap =
    profile.safetyGapMargin * safeSpeed * airTimeSec - profile.playerLengthMeters;
  const maxSafeGapMeters = Math.max(2.0, rawMaxGap);
  const reactionTimeSec = computeReactionTimeSec(profile, safeSpeed);
  const minObstacleSpacingMeters =
    safeSpeed * (reactionTimeSec + profile.laneSwitchDurationSec);

  return {
    airTimeSec,
    maxJumpHeightMeters,
    maxSafeGapMeters,
    minObstacleSpacingMeters,
  };
}

/**
 * Preenche `out` in-place para uso zero-GC em loops críticos.
 */
export function writeSolvabilityMetrics(
  profile: MovementProfile,
  speedMps: number,
  out: {
    airTimeSec: number;
    maxJumpHeightMeters: number;
    maxSafeGapMeters: number;
    minObstacleSpacingMeters: number;
  },
): void {
  const safeSpeed = speedMps > 0 ? speedMps : 0;
  const airTimeSec = (2 * profile.jumpVelocityMps) / profile.gravityMps2;
  const maxJumpHeightMeters =
    (profile.jumpVelocityMps * profile.jumpVelocityMps) / (2 * profile.gravityMps2);
  const rawMaxGap =
    profile.safetyGapMargin * safeSpeed * airTimeSec - profile.playerLengthMeters;
  const reactionTimeSec = computeReactionTimeSec(profile, safeSpeed);

  out.airTimeSec = airTimeSec;
  out.maxJumpHeightMeters = maxJumpHeightMeters;
  out.maxSafeGapMeters = rawMaxGap > 2.0 ? rawMaxGap : 2.0;
  out.minObstacleSpacingMeters =
    safeSpeed * (reactionTimeSec + profile.laneSwitchDurationSec);
}

/**
 * Verifica se dois chunks consecutivos compartilham ao menos uma faixa segura
 * na interface saída → entrada.
 */
export function canChainChunks(
  prev: ChunkDescriptor,
  next: ChunkDescriptor,
): boolean {
  return hasCommonLane(prev.exitLaneMask, next.entryLaneMask);
}

/**
 * Expande uma máscara de 3 faixas em até `steps` trocas de faixa adjacentes.
 */
export function expandReachableLanes(mask: LaneMask, steps: number): LaneMask {
  let reachable = mask & LANE_MASK.ALL;
  if (steps <= 0 || reachable === 0) {
    return reachable;
  }
  const cappedSteps = steps >= 2 ? 2 : steps;
  for (let i = 0; i < cappedSteps; i += 1) {
    reachable =
      (reachable | (reachable << 1) | (reachable >> 1)) & LANE_MASK.ALL;
  }
  return reachable;
}

/**
 * Retorna `true` se o obstáculo atua como elemento auxiliar (não bloqueia faixa).
 */
export function isAssistiveObstacle(obstacle: ObstacleDescriptor): boolean {
  return (
    obstacle.kind === 'wall_run_panel' ||
    obstacle.kind === 'ramp' ||
    obstacle.kind === 'grind_rail'
  );
}

/**
 * Avalia se um obstáculo bloqueia completamente a faixa (não vencível por salto/slide).
 */
export function isHardBlocker(
  obstacle: ObstacleDescriptor,
  metrics: SolvabilityMetrics,
): boolean {
  if (isAssistiveObstacle(obstacle)) {
    return false;
  }

  switch (obstacle.kind) {
    case 'full_wall':
    case 'rock':
    case 'buoy':
    case 'surfer':
    case 'tree':
      return true;
    case 'gap':
      return obstacle.lengthMeters > metrics.maxSafeGapMeters;
    case 'low_barrier':
    case 'vault_box': {
      const topMeters = obstacle.yOffsetMeters + obstacle.heightMeters;
      return topMeters > metrics.maxJumpHeightMeters * JUMP_HEIGHT_SAFETY_FACTOR;
    }
    case 'high_beam': {
      const clearance = obstacle.slideUnderClearanceMeters ?? obstacle.yOffsetMeters;
      return clearance < MIN_SLIDE_CLEARANCE_METERS;
    }
    case 'slalom_gate':
    case 'breakable_billboard':
    case 'wall_run_panel':
    case 'ramp':
    case 'grind_rail':
      return false;
  }
}

/**
 * Calcula o número máximo de trocas de faixa adjacentes possíveis em uma distância longitudinal.
 */
function computeReachableLaneSteps(
  distanceMeters: number,
  profile: MovementProfile,
  speedMps: number,
): number {
  if (speedMps <= 0) {
    return 2;
  }
  const reactionTimeSec = computeReactionTimeSec(profile, speedMps);
  const reactionDist = speedMps * reactionTimeSec;
  const switchDist = speedMps * profile.laneSwitchDurationSec;
  if (switchDist <= 0 || distanceMeters < reactionDist + switchDist) {
    return 0;
  }
  return Math.floor((distanceMeters - reactionDist) / switchDist);
}

interface ObstacleRow {
  zStart: number;
  zEnd: number;
  hardBlockedMask: LaneMask;
  anyBlockedMask: LaneMask;
}

/**
 * Valida se um chunk possui ao menos uma rota vencível na velocidade projetada,
 * respeitando máscaras de entrada/saída, `maxSafeGapMeters`, `maxJumpHeightMeters`,
 * `minObstacleSpacingMeters` e alcançabilidade lateral entre linhas de obstáculos.
 */
export function validateChunkSolvability(
  chunk: ChunkDescriptor,
  profile: MovementProfile,
  speedMps: number,
): ChunkSolvabilityResult {
  const metrics = computeSolvabilityMetrics(profile, speedMps);
  const entryMask = chunk.entryLaneMask & LANE_MASK.ALL;
  const exitMask = chunk.exitLaneMask & LANE_MASK.ALL;

  if (entryMask === LANE_MASK.NONE) {
    return {
      solvable: false,
      reason: `Chunk "${chunk.id}" possui entryLaneMask vazio.`,
      metrics,
      reachableExitMask: LANE_MASK.NONE,
    };
  }
  if (exitMask === LANE_MASK.NONE) {
    return {
      solvable: false,
      reason: `Chunk "${chunk.id}" possui exitLaneMask vazio.`,
      metrics,
      reachableExitMask: LANE_MASK.NONE,
    };
  }
  if (chunk.lengthMeters <= 0) {
    return {
      solvable: false,
      reason: `Chunk "${chunk.id}" possui lengthMeters inválido (${chunk.lengthMeters}).`,
      metrics,
      reachableExitMask: LANE_MASK.NONE,
    };
  }

  // Coleta e ordena obstáculos bloqueadores por zOffsetMeters.
  const sorted: ObstacleDescriptor[] = [];
  for (let i = 0; i < chunk.obstacles.length; i += 1) {
    const obs = chunk.obstacles[i];
    if (obs === undefined) {
      continue;
    }
    if (obs.zOffsetMeters < 0 || obs.zOffsetMeters + obs.lengthMeters > chunk.lengthMeters + 0.001) {
      return {
        solvable: false,
        reason: `Obstáculo "${obs.id}" em "${chunk.id}" ultrapassa os limites [0, ${chunk.lengthMeters}].`,
        metrics,
        reachableExitMask: LANE_MASK.NONE,
      };
    }
    if ((obs.laneMask & LANE_MASK.ALL) === LANE_MASK.NONE) {
      return {
        solvable: false,
        reason: `Obstáculo "${obs.id}" em "${chunk.id}" possui laneMask vazio.`,
        metrics,
        reachableExitMask: LANE_MASK.NONE,
      };
    }
    if (obs.kind === 'gap' && obs.lengthMeters > metrics.maxSafeGapMeters) {
      return {
        solvable: false,
        reason: `Fenda "${obs.id}" em "${chunk.id}" (${obs.lengthMeters.toFixed(2)} m) excede G_max (${metrics.maxSafeGapMeters.toFixed(2)} m) a ${speedMps.toFixed(1)} m/s.`,
        metrics,
        reachableExitMask: LANE_MASK.NONE,
      };
    }
    if (!isAssistiveObstacle(obs)) {
      if (
        (obs.kind === 'low_barrier' || obs.kind === 'vault_box') &&
        obs.yOffsetMeters + obs.heightMeters >
          metrics.maxJumpHeightMeters * JUMP_HEIGHT_SAFETY_FACTOR
      ) {
        return {
          solvable: false,
          reason: `Barreira "${obs.id}" em "${chunk.id}" excede altura máxima segura de salto (${(metrics.maxJumpHeightMeters * JUMP_HEIGHT_SAFETY_FACTOR).toFixed(2)} m).`,
          metrics,
          reachableExitMask: LANE_MASK.NONE,
        };
      }
      if (obs.kind === 'high_beam') {
        const clearance = obs.slideUnderClearanceMeters ?? obs.yOffsetMeters;
        if (clearance < MIN_SLIDE_CLEARANCE_METERS) {
          return {
            solvable: false,
            reason: `Viga aérea "${obs.id}" em "${chunk.id}" tem vão insuficiente para slide (${clearance.toFixed(2)} m).`,
            metrics,
            reachableExitMask: LANE_MASK.NONE,
          };
        }
      }
      sorted.push(obs);
    }
  }

  if (sorted.length === 0) {
    return {
      solvable: true,
      reason: null,
      metrics,
      reachableExitMask: entryMask,
    };
  }

  sorted.sort((a, b) => a.zOffsetMeters - b.zOffsetMeters);

  // Agrupa obstáculos sobrepostos em Z em linhas transversais ("gates").
  const rows: ObstacleRow[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const obs = sorted[i];
    if (obs === undefined) {
      continue;
    }
    const zStart = obs.zOffsetMeters;
    const zEnd = obs.zOffsetMeters + obs.lengthMeters;
    const mask = obs.laneMask & LANE_MASK.ALL;
    const hardMask = isHardBlocker(obs, metrics) ? mask : LANE_MASK.NONE;
    const lastRow = rows[rows.length - 1];

    if (lastRow !== undefined && zStart <= lastRow.zEnd + ROW_OVERLAP_EPSILON_METERS) {
      if (zEnd > lastRow.zEnd) {
        lastRow.zEnd = zEnd;
      }
      lastRow.hardBlockedMask = (lastRow.hardBlockedMask | hardMask) & LANE_MASK.ALL;
      lastRow.anyBlockedMask = (lastRow.anyBlockedMask | mask) & LANE_MASK.ALL;
    } else {
      rows.push({
        zStart,
        zEnd,
        hardBlockedMask: hardMask,
        anyBlockedMask: mask,
      });
    }
  }

  let reachable = entryMask;
  let prevZEnd = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row === undefined) {
      continue;
    }

    if (row.hardBlockedMask === LANE_MASK.ALL) {
      return {
        solvable: false,
        reason: `Chunk "${chunk.id}" fecha as 3 faixas com bloqueadores intransponíveis em z=${row.zStart.toFixed(1)} m.`,
        metrics,
        reachableExitMask: LANE_MASK.NONE,
      };
    }

    const gapBetween = row.zStart - prevZEnd;
    const freeMask = (~row.anyBlockedMask) & LANE_MASK.ALL;
    const passableMask = (~row.hardBlockedMask) & LANE_MASK.ALL;

    if (i === 0) {
      // Primeira linha: faixas de entrada precisam ser passáveis OU ter folga de troca.
      const stepsFromEntry = computeReachableLaneSteps(gapBetween, profile, speedMps);
      reachable = expandReachableLanes(reachable, stepsFromEntry) & passableMask;
      if (reachable === LANE_MASK.NONE) {
        return {
          solvable: false,
          reason: `Chunk "${chunk.id}" bloqueia entryLaneMask na primeira linha (z=${row.zStart.toFixed(1)} m) sem espaço de reação.`,
          metrics,
          reachableExitMask: LANE_MASK.NONE,
        };
      }
    } else {
      // Entre duas linhas consecutivas: respeitar S_min quando a faixa exige troca/ação.
      const straightFree = (reachable & freeMask) !== LANE_MASK.NONE;
      const straightPassable = (reachable & passableMask) !== LANE_MASK.NONE;
      if (gapBetween < metrics.minObstacleSpacingMeters && !straightFree) {
        return {
          solvable: false,
          reason: `Espaçamento entre obstáculos em "${chunk.id}" (${gapBetween.toFixed(2)} m) é menor que S_min (${metrics.minObstacleSpacingMeters.toFixed(2)} m) a ${speedMps.toFixed(1)} m/s.`,
          metrics,
          reachableExitMask: LANE_MASK.NONE,
        };
      }

      const laneSteps = computeReachableLaneSteps(gapBetween, profile, speedMps);
      const nextReachable = expandReachableLanes(reachable, laneSteps) & passableMask;
      if (nextReachable === LANE_MASK.NONE && !straightPassable) {
        return {
          solvable: false,
          reason: `Sem rota alcançável até a linha z=${row.zStart.toFixed(1)} m em "${chunk.id}".`,
          metrics,
          reachableExitMask: LANE_MASK.NONE,
        };
      }
      reachable = nextReachable;
    }

    prevZEnd = row.zEnd;
  }

  // Após a última linha, expande até a saída usando a distância restante do chunk.
  const tailDist = chunk.lengthMeters - prevZEnd;
  const tailSteps = computeReachableLaneSteps(tailDist, profile, speedMps);
  const reachableExit = expandReachableLanes(reachable, tailSteps);

  if (!hasCommonLane(reachableExit, exitMask)) {
    return {
      solvable: false,
      reason: `Chunk "${chunk.id}" não alcança nenhuma faixa declarada em exitLaneMask (${exitMask.toString(2)}).`,
      metrics,
      reachableExitMask: reachableExit,
    };
  }

  return {
    solvable: true,
    reason: null,
    metrics,
    reachableExitMask: reachableExit & exitMask,
  };
}
