/**
 * FLOWSTATE — Exports públicos do módulo `core` (100% agnóstico de engine).
 */

export * from './contracts';

export { EventBus, createEventBus } from './event-bus';

export {
  FixedLoop,
  DEFAULT_MAX_FRAME_DT_SEC,
  DEFAULT_MAX_STEPS_PER_FRAME,
  createFixedLoop,
  type FixedLoopOptions,
  type FixedLoopStepResult,
} from './fixed-loop';

export {
  createIdRingCache,
  clearIdRingCache,
  hasIdInRingCache,
  addIdToRingCache,
  makeInstanceItemKey,
  createIntRingCache,
  clearIntRingCache,
  hasIntInRingCache,
  addIntToRingCache,
  createBlackboard,
  resetBlackboard,
  syncSnapshot,
  type IdRingCache,
  type IntRingCache,
  type SimulationBlackboard,
} from './blackboard';

export {
  InputBuffer,
  TouchGestureRecognizer,
  attachPointerHandlers,
  attachKeyboardHandlers,
  mapKeyboardCodeToGesture,
  createInputBuffer,
  type InputBufferOptions,
  type TouchPointSample,
  type TouchGestureRecognizerOptions,
  type PointerEventLike,
  type PointerEventTargetLike,
  type AttachPointerOptions,
  type KeyboardEventLike,
  type KeyboardEventTargetLike,
} from './input-buffer';

export {
  FloatingOrigin,
  createFloatingOrigin,
} from './floating-origin';

export {
  DifficultyCurve,
  DEFAULT_SAWTOOTH_CONFIG,
  createSawtoothState,
  createDifficultyCurve,
  type SawtoothPhase,
  type SawtoothDifficultyConfig,
  type SawtoothState,
} from './difficulty-curve';

export {
  StyleRankSystem,
  DEFAULT_STYLE_RANK_CONFIG,
  ON_BEAT_BONUS_MULTIPLIER,
  createStyleRankSystem,
  type StyleActionKind,
  type StyleActionOptions,
  type StyleRankConfig,
  type StyleRankStateView,
  type StyleRankSystemOptions,
} from './style-rank';

export {
  RunnerHfsm,
  DEFAULT_PARKOUR_PROFILE,
  createRunnerHfsm,
  createLocalBestStore,
  type ActiveChunkEntry,
  type KeyValueStorageLike,
  type LocalBestStore,
  type RunnerHfsmOptions,
} from './hfsm';
