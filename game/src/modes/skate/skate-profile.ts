/**
 * Perfil físico determinístico da modalidade Skate (Ladeira & Orla Urbana — M1).
 *
 * Referências:
 * - `docs/01-gdd/02-modalities-spec.md` (carve contínuo 0.14 s, 17–27 m/s, ollie & big air).
 * - `game/src/core/contracts.ts` (`CANONICAL_LANE_SWITCH_SEC`, `DEFAULT_MOVEMENT_CONTRACT`).
 *
 * Derivação de solvabilidade:
 * - `t_air = 2 * 14.2 / 32 = 0.8875 s`
 * - `H_max = 14.2^2 / (2 * 32) = 3.151 m`
 * - `G_max(17 m/s) = 9.96 m`, `G_max(22 m/s) = 13.16 m`, `G_max(27 m/s) = 16.35 m`
 * - `S_min(17 m/s) = 6.63 m`, `S_min(22 m/s) = 8.36 m`, `S_min(27 m/s) = 9.72 m`
 */

import {
  CANONICAL_LANE_SWITCH_SEC,
  DEFAULT_MOVEMENT_CONTRACT,
  type LateralControlMode,
  type MovementProfile,
} from '../../core/contracts';

/** Perfil estendido com aliases semânticos de esporte (`steeringModel`, `lateralResponseSec`). */
export interface SportProfile extends MovementProfile {
  readonly steeringModel: LateralControlMode;
  readonly lateralResponseSec: number;
}

export const SKATE_PROFILE: SportProfile = {
  modality: 'skate',
  lateralMode: 'continuous_carve',
  steeringModel: 'continuous_carve',
  laneSwitchDurationSec: CANONICAL_LANE_SWITCH_SEC.skate,
  lateralResponseSec: CANONICAL_LANE_SWITCH_SEC.skate,
  laneWidthMeters: 2.2,
  baseSpeedMps: 17,
  maxSpeedMps: 27,
  jumpVelocityMps: 14.2,
  gravityMps2: 32,
  fastFallGravityMultiplier: 2.6,
  coyoteTimeSec: DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec,
  inputBufferSec: DEFAULT_MOVEMENT_CONTRACT.inputBufferSec,
  slideDurationSec: 0.75,
  wallRunDurationSec: 1.4,
  fovMinDeg: DEFAULT_MOVEMENT_CONTRACT.fovMinDeg,
  fovMaxDeg: DEFAULT_MOVEMENT_CONTRACT.fovMaxDeg,
  dutchAngleMaxDeg: 2.5,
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
