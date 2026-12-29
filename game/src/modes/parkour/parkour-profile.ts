/**
 * Perfil físico determinístico da modalidade Parkour (zona de abertura — M0).
 *
 * Referências:
 * - `docs/01-gdd/02-modalities-spec.md` (3 faixas discretas 0.12 s, pulo seco + vault).
 * - `game/src/core/contracts.ts` (`CANONICAL_LANE_SWITCH_SEC`, `DEFAULT_MOVEMENT_CONTRACT`).
 *
 * Derivação rápida de solvabilidade:
 * - `t_air = 2 * 13.5 / 34 = 0.794 s`
 * - `H_max = 13.5^2 / 68 = 2.68 m` (salto confortável sobre barreiras de 1.0–1.2 m)
 * - `G_max(14 m/s) = 7.21 m`, `G_max(19 m/s) = 10.06 m`, `G_max(24 m/s) = 12.92 m`
 * - `S_min(14 m/s) = 5.18 m`, `S_min(19 m/s) = 6.75 m`, `S_min(24 m/s) = 8.16 m`
 */

import {
  CANONICAL_LANE_SWITCH_SEC,
  DEFAULT_MOVEMENT_CONTRACT,
  type MovementProfile,
} from '../../core/contracts';

export const PARKOUR_PROFILE: MovementProfile = {
  modality: 'parkour',
  lateralMode: 'discrete_lanes',
  laneSwitchDurationSec: CANONICAL_LANE_SWITCH_SEC.parkour,
  laneWidthMeters: 2.2,
  baseSpeedMps: 14,
  maxSpeedMps: 24,
  jumpVelocityMps: 13.5,
  gravityMps2: 34,
  fastFallGravityMultiplier: 2.8,
  coyoteTimeSec: DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec,
  inputBufferSec: DEFAULT_MOVEMENT_CONTRACT.inputBufferSec,
  slideDurationSec: 0.65,
  wallRunDurationSec: 1.6,
  fovMinDeg: DEFAULT_MOVEMENT_CONTRACT.fovMinDeg,
  fovMaxDeg: DEFAULT_MOVEMENT_CONTRACT.fovMaxDeg,
  dutchAngleMaxDeg: 0,
  playerLengthMeters: 0.8,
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
