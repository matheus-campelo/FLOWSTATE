/** Barrel export do módulo de pista, pooling e solvabilidade (`src/track`). */

export { ObjectPool, type ObjectPoolOptions } from './object-pool';
export {
  computeReactionTimeSec,
  computeSolvabilityMetrics,
  writeSolvabilityMetrics,
  canChainChunks,
  expandReachableLanes,
  isAssistiveObstacle,
  isHardBlocker,
  validateChunkSolvability,
  type ChunkSolvabilityResult,
} from './solvability';
export {
  ChunkStreamer,
  Mulberry32,
  type ActiveChunkSlot,
  type ChunkStreamerConfig,
} from './chunk-streamer';
export {
  runSolvabilitySimulation,
  type SimulationFailure,
  type SpeedBucketReport,
  type SolvabilitySimulationReport,
  type SolvabilitySimulatorOptions,
} from './solvability-simulator';
export {
  ZoneDirector,
  createZoneDirector,
  getTransitionOnomatopoeia,
  type ZoneCyclePhase,
  type ZoneDirectorConfig,
  type ZoneTransitionOutcome,
  type ZoneTransitionRoute,
} from './zone-director';
