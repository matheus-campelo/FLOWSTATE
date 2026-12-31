/**
 * Perfil físico determinístico da modalidade Surf (Arrebentação — M2).
 *
 * Referências:
 * - `docs/01-gdd/02-modalities-spec.md` (carving hidrodinâmico 0.18 s, 16–26 m/s, dutch angle 7.0°).
 * - `game/src/core/contracts.ts` (`CANONICAL_LANE_SWITCH_SEC`, `DEFAULT_MOVEMENT_CONTRACT`).
 *
 * Derivação de solvabilidade:
 * - `t_air = 2 * 13.5 / 28 = 0.9643 s`
 * - `H_max = 13.5^2 / (2 * 28) = 3.254 m` (85% = 2.766 m)
 * - `G_max(16 m/s) = 10.21 m`, `G_max(21 m/s) = 13.68 m`, `G_max(26 m/s) = 17.15 m`
 * - `S_min(16 m/s) = 6.88 m`, `S_min(21 m/s) = 8.72 m`, `S_min(26 m/s) = 10.40 m`
 */

import {
  CANONICAL_LANE_SWITCH_SEC,
  DEFAULT_MOVEMENT_CONTRACT,
} from '../../core/contracts';
import type { SportProfile } from '../skate/skate-profile';

export const SURF_PROFILE: SportProfile = {
  modality: 'surf',
  lateralMode: 'continuous_carve',
  steeringModel: 'continuous_carve',
  laneSwitchDurationSec: CANONICAL_LANE_SWITCH_SEC.surf,
  lateralResponseSec: CANONICAL_LANE_SWITCH_SEC.surf,
  laneWidthMeters: 2.2,
  baseSpeedMps: 16,
  maxSpeedMps: 26,
  jumpVelocityMps: 13.5,
  gravityMps2: 28,
  fastFallGravityMultiplier: 2.4,
  coyoteTimeSec: DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec,
  inputBufferSec: DEFAULT_MOVEMENT_CONTRACT.inputBufferSec,
  slideDurationSec: 0.7,
  wallRunDurationSec: 2.2,
  fovMinDeg: DEFAULT_MOVEMENT_CONTRACT.fovMinDeg,
  fovMaxDeg: DEFAULT_MOVEMENT_CONTRACT.fovMaxDeg,
  dutchAngleMaxDeg: 7.0,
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
