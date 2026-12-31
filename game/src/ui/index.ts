/** Barrel export do módulo de UI e aplicação (`src/ui`). */

export { playArara, type FlowstateDebugApi } from './arara-game';
export {
  Bitset128,
  DirtyHudTracker,
  IDLE_RENDER_INTERVAL_MS,
  QUALITY_SELECTION_LABELS,
  QUALITY_SELECTION_OPTIONS,
  UiStateMachine,
  formatBenchmarkText,
  formatCoins,
  formatDeathSummary,
  formatDistanceMeters,
  formatDistanceValue,
  formatDistrictLabel,
  formatDistrictNumber,
  formatQteGesturePrompt,
  formatQuaseRecordMessage,
  formatSpeedKmh,
  shouldRenderFrameForState,
  type DirtyHudChangeFlags,
  type DirtyHudFields,
  type FormattedDeathSummary,
  type QualitySelection,
  type UiEventBadgeKind,
  type UiScreenState,
} from './hud-state';
