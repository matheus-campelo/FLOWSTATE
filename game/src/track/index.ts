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
  type ModalityChunkSet,
} from './chunk-streamer';
export {
  BiomeTransitionController,
  DEFAULT_BIOME_TRANSITION_CONFIG,
  createBiomeTransitionController,
  resolveTransitionOnomatopoeia,
  type BiomeTransitionConfig,
  type BiomeTransitionControllerOptions,
  type TransitionPhase,
  type WarmupStepCallback,
} from './transition-controller';
export {
  runSolvabilitySimulation,
  type SimulationFailure,
  type SpeedBucketReport,
  type SolvabilitySimulationReport,
  type SolvabilitySimulatorOptions,
} from './solvability-simulator';
