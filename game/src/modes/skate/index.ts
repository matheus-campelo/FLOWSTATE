/** Barrel export da modalidade Skate (`src/modes/skate`). */

export { SKATE_PROFILE, type SportProfile } from './skate-profile';
export {
  BIG_AIR_CHARGE_THRESHOLD,
  CROOKED_LANDING_THRESHOLD_SEC,
  MANUAL_DURATION_SEC,
  OLLIE_MAX_BOOST_RATIO,
  OLLIE_MAX_CHARGE_SEC,
  REVERT_LINK_WINDOW_SEC,
  SKATE_TRICKS,
  computeOllieLaunch,
  resolveAirTrickFromGesture,
  resolveLandingLinkFromGesture,
  type OllieLaunchResult,
  type SkateTrickCategory,
  type SkateTrickId,
  type SkateTrickSpec,
} from './skate-tricks';
export {
  SKATE_ABYSS_LEFT,
  SKATE_ABYSS_RIGHT,
  SKATE_BITSET_CAPACITY,
  SKATE_EDGE,
  SKATE_LENGTH,
  SkateCourse,
  deckHeight,
  skateCourseAt,
  skateCourses,
  type SkateCollectible,
  type SkateDeck,
  type SkateDeckKind,
  type SkateHazard,
  type SkateHazardCue,
  type SkateHazardKind,
  type SkateRiskRewardZone,
} from './skate-course';
export {
  SkateAthlete,
  SkateControls,
  SkateRace,
  type SkateAction,
  type SkateMotion,
  type SkateSignal,
  type SkateSignalEvent,
  type SkateTransitionEntry,
} from './skate-race';
