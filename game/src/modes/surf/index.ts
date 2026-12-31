/** Barrel export da modalidade Surf (`src/modes/surf`). */

export { SURF_PROFILE } from './surf-profile';
export {
  SURF_BITSET_CAPACITY,
  SURF_EDGE,
  SURF_LENGTH,
  SurfCourse,
  surfCourseAt,
  surfCourses,
  surfSurfaceHeight,
  type SurfCollectible,
  type SurfHazard,
  type SurfHazardCue,
  type SurfHazardKind,
  type SurfHiddenShortcut,
  type SurfSawtoothBand,
  type SurfSurface,
  type SurfSurfaceKind,
} from './surf-course';
export {
  SURF_CROOKED_LANDING_THRESHOLD_SEC,
  SURF_OVERDRIVE_DURATION_SEC,
  SURF_OVERDRIVE_EXPIRY_WARNING_SEC,
  SURF_OVERDRIVE_SPEED_BONUS_MPS,
  SurfAthlete,
  SurfControls,
  SurfRace,
  type SurfAction,
  type SurfMotion,
  type SurfSignal,
  type SurfSignalEvent,
  type SurfTransitionEntry,
} from './surf-race';
