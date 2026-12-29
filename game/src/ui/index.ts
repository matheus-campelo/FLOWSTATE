/** Barrel export do módulo de UI e aplicação (`src/ui`). */

export { GameHud, type HudCallbacks, type HudSyncOptions } from './hud';
export {
  GameApp,
  type DebugCameraPose,
  type FlowstateDebugApi,
  type GameAppOptions,
  type PlatformBridge,
  type PlatformHooks,
  type PlatformInitializer,
} from './game-app';
export {
  ChunkSyncBuffer,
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
  formatSpeedKmh,
  shouldRenderFrameForState,
  type CollectibleCollectedChecker,
  type DirtyHudChangeFlags,
  type DirtyHudFields,
  type FormattedDeathSummary,
  type QualitySelection,
  type UiEventBadgeKind,
  type UiScreenState,
} from './hud-state';
