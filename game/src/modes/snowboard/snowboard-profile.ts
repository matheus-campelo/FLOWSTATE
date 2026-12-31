/**
 * Perfil físico determinístico da modalidade Snowboard (Montanha Alpina — M2).
 *
 * Referências:
 * - `docs/01-gdd/02-modalities-spec.md` (edge carve 0.16 s, 19–30 m/s, dutch angle 6.5°).
 * - `game/src/core/contracts.ts` (`CANONICAL_LANE_SWITCH_SEC`, `DEFAULT_MOVEMENT_CONTRACT`).
 *
 * Derivação de solvabilidade:
 * - `t_air = 2 * 14.5 / 33 = 0.8788 s`
 * - `H_max = 14.5^2 / (2 * 33) = 3.186 m` (85% = 2.708 m)
 * - `G_max(19 m/s) = 11.12 m`, `G_max(24.5 m/s) = 14.60 m`, `G_max(30 m/s) = 18.08 m`
 * - `S_min(19 m/s) = 7.79 m`, `S_min(24.5 m/s) = 9.68 m`, `S_min(30 m/s) = 11.40 m`
 */

import {
  CANONICAL_LANE_SWITCH_SEC,
  DEFAULT_MOVEMENT_CONTRACT,
} from '../../core/contracts';
import type { SportProfile } from '../skate/skate-profile';

export const SNOWBOARD_PROFILE: SportProfile = {
  modality: 'snowboard',
  lateralMode: 'continuous_carve',
  steeringModel: 'continuous_carve',
  laneSwitchDurationSec: CANONICAL_LANE_SWITCH_SEC.snowboard,
  lateralResponseSec: CANONICAL_LANE_SWITCH_SEC.snowboard,
  laneWidthMeters: 2.2,
  baseSpeedMps: 19,
  maxSpeedMps: 30,
  jumpVelocityMps: 14.5,
  gravityMps2: 33,
  fastFallGravityMultiplier: 2.7,
  coyoteTimeSec: DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec,
  inputBufferSec: DEFAULT_MOVEMENT_CONTRACT.inputBufferSec,
  slideDurationSec: 0.85,
  wallRunDurationSec: 1.5,
  fovMinDeg: DEFAULT_MOVEMENT_CONTRACT.fovMinDeg,
  fovMaxDeg: DEFAULT_MOVEMENT_CONTRACT.fovMaxDeg,
  dutchAngleMaxDeg: 6.5,
  playerLengthMeters: 0.9,
  reactionTimeBaseSec: DEFAULT_MOVEMENT_CONTRACT.reactionTimeBaseSec,
  reactionTimePeakSec: DEFAULT_MOVEMENT_CONTRACT.reactionTimePeakSec,
  safetyGapMargin: DEFAULT_MOVEMENT_CONTRACT.safetyGapMargin,
  softStumbleToleranceMeters: DEFAULT_MOVEMENT_CONTRACT.softStumbleToleranceMeters,
  softStumbleWindowSec: DEFAULT_MOVEMENT_CONTRACT.softStumbleWindowSec,
  hitStopPerfectSec: DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec,
  hitStopShieldSec: DEFAULT_MOVEMENT_CONTRACT.hitStopShieldSec,
  nearMissDistanceMeters: DEFAULT_MOVEMENT_CONTRACT.nearMissDistanceMeters,
  postTransitionInvulnSec: DEFAULT_MOVEMENT_CONTRACT.postTransitionInvulnSec,
} as const;
