/** Barrel export da modalidade Snowboard (`src/modes/snowboard`). */

export { SNOWBOARD_PROFILE } from './snowboard-profile';
export {
  SNOWBOARD_BITSET_CAPACITY,
  SNOWBOARD_EDGE,
  SNOWBOARD_LENGTH,
  SNOW_ICE_GRIP_MULTIPLIER,
  SNOW_ICE_SPEED_MULTIPLIER,
  SNOW_POWDER_SPEED_MULTIPLIER,
  SnowboardCourse,
  snowSurfaceHeight,
  snowboardCourseAt,
  snowboardCourses,
  type SnowCollectible,
  type SnowHazard,
  type SnowHazardCue,
  type SnowHazardKind,
  type SnowHiddenShortcut,
  type SnowSawtoothBand,
  type SnowSurface,
  type SnowSurfaceKind,
} from './snowboard-course';
export {
  SNOWBOARD_CROOKED_LANDING_THRESHOLD_SEC,
  SNOWBOARD_OVERDRIVE_DURATION_SEC,
  SNOWBOARD_OVERDRIVE_EXPIRY_WARNING_SEC,
  SNOWBOARD_OVERDRIVE_SPEED_BONUS_MPS,
  SnowboardAthlete,
  SnowboardControls,
  SnowboardRace,
  type SnowboardAction,
  type SnowboardMotion,
  type SnowboardSignal,
  type SnowboardSignalEvent,
  type SnowboardTransitionEntry,
} from './snowboard-race';
