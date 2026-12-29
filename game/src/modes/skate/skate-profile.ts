/**
 * Perfil físico determinístico da modalidade Skate (ladeira e orla urbana — M1).
 *
 * Referências:
 * - `docs/01-gdd/02-modalities-spec.md` (3 faixas discretas 0.14 s, ollie elástico,
 *   big air em rampa e grind magnético em corrimões).
 * - `docs/01-gdd/modalities/skate.md` (spec completa da modalidade).
 * - `game/src/core/contracts.ts` (`CANONICAL_LANE_SWITCH_SEC`, `DEFAULT_MOVEMENT_CONTRACT`).
 *
 * Derivação rápida de solvabilidade (`L_p = 1.0 m`, `v_y = 14.5 m/s`, `g = 30 m/s²`):
 * - `t_air = 2 * 14.5 / 30 = 0.967 s`
 * - `H_max = 14.5^2 / 60 = 3.50 m` (ollie elástico; altura segura 85% = `2.98 m`)
 * - `G_max(16 m/s) = 10.14 m`, `G_max(21 m/s) = 13.62 m`, `G_max(26 m/s) = 17.10 m`
 * - `S_min(16 m/s) = 6.24 m`, `S_min(21 m/s) = 7.88 m`, `S_min(26 m/s) = 9.36 m`
 */

import {
  CANONICAL_LANE_SWITCH_SEC,
  DEFAULT_MOVEMENT_CONTRACT,
  type MovementProfile,
} from '../../core/contracts';

/** Bônus vertical máximo ao carregar o ollie segurando toque (m/s). */
export const SKATE_OLLIE_CHARGE_MAX_BONUS_MPS = 4.5;

/** Tempo de carga para atingir 100% do bônus de ollie (s). */
export const SKATE_OLLIE_CHARGE_DURATION_SEC = 0.45;

/** Multiplicador de impulso vertical aplicado ao decolar de uma rampa (big air). */
export const SKATE_RAMP_LAUNCH_MULTIPLIER = 1.35;

/** Janela lateral de encaixe magnético ao abordar um corrimão de grind (m). */
export const SKATE_GRIND_MAGNET_WIDTH_METERS = 0.75;

/** Bônus longitudinal leve enquanto o corredor mantém grind em corrimão (m/s). */
export const SKATE_GRIND_SPEED_BONUS_MPS = 1.8;

export const SKATE_PROFILE: MovementProfile = {
  modality: 'skate',
  lateralMode: 'discrete_lanes',
  laneSwitchDurationSec: CANONICAL_LANE_SWITCH_SEC.skate,
  laneWidthMeters: 2.2,
  baseSpeedMps: 16,
  maxSpeedMps: 26,
  jumpVelocityMps: 14.5,
  gravityMps2: 30,
  fastFallGravityMultiplier: 2.6,
  coyoteTimeSec: DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec,
  inputBufferSec: DEFAULT_MOVEMENT_CONTRACT.inputBufferSec,
  slideDurationSec: 0.7,
  wallRunDurationSec: 0,
  fovMinDeg: DEFAULT_MOVEMENT_CONTRACT.fovMinDeg,
  fovMaxDeg: DEFAULT_MOVEMENT_CONTRACT.fovMaxDeg,
  dutchAngleMaxDeg: 0,
  playerLengthMeters: 1.0,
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
