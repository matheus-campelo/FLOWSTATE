/**
 * Vocabulário de manobras e elos de continuidade do Skate em retrato one-handed (M1).
 *
 * Estilo mobile iPhone (True Skate / Touchgrind / THPS):
 * - Solo/Rampa: `hold` carrega `Ollie` / `Big Air` (lançamento escalado ao soltar ou swipe_up).
 * - Ar: flicks direcionais executam `Kickflip`, `Heelflip`, `Pop Shuvit`, `Melon Grab`,
 *   `Indy Grab` e `360 Spin` na `ComboChain`.
 * - Continuidade: `Grind` magnético em corrimão, `Manual` / `Nose-Manual` (`swipe_down` no pouso),
 *   `Revert` (`tap` no pouso) e `Halfpipe Carve` em parede inclinada.
 * - Pouso torto (`trickTimeRemainingSec > 0.08 s`) ou perda de trilho dispara `Bail`
 *   (zera apenas `pendingFlow`, preservando `flowScore` já bancado).
 */

import type { GestureType } from '../../core/contracts';

export type SkateTrickId =
  | 'ollie'
  | 'big_air'
  | 'kickflip'
  | 'heelflip'
  | 'pop_shuvit'
  | 'melon_grab'
  | 'indy_grab'
  | 'spin_360'
  | 'grind'
  | 'manual'
  | 'nose_manual'
  | 'revert'
  | 'halfpipe_carve';

export type SkateTrickCategory = 'launch' | 'air' | 'link';

export interface SkateTrickSpec {
  readonly id: SkateTrickId;
  readonly name: string;
  readonly category: SkateTrickCategory;
  readonly basePoints: number;
  readonly durationSec: number;
  readonly gesture: GestureType | 'auto';
}

/** Janela máxima restante de rotação/manobra tolerada para pouso limpo (s). */
export const CROOKED_LANDING_THRESHOLD_SEC = 0.08;

/** Tempo máximo de carga de `Ollie` / `Big Air` via `hold` (s). */
export const OLLIE_MAX_CHARGE_SEC = 0.45;

/** Fator mínimo de carga para promover o salto para `Big Air`. */
export const BIG_AIR_CHARGE_THRESHOLD = 0.72;

/** Escala vertical máxima adicional de um `Big Air` totalmente carregado. */
export const OLLIE_MAX_BOOST_RATIO = 0.28;

/** Duração padrão de equilíbrio em `Manual` / `Nose-Manual` (s). */
export const MANUAL_DURATION_SEC = 1.25;

/** Duração da janela de ligação após `Revert` no solo (s). */
export const REVERT_LINK_WINDOW_SEC = 0.65;

export const SKATE_TRICKS: Readonly<Record<SkateTrickId, SkateTrickSpec>> = {
  ollie: {
    id: 'ollie',
    name: 'Ollie',
    category: 'launch',
    basePoints: 45,
    durationSec: 0,
    gesture: 'swipe_up',
  },
  big_air: {
    id: 'big_air',
    name: 'Big Air',
    category: 'launch',
    basePoints: 95,
    durationSec: 0,
    gesture: 'hold_end',
  },
  kickflip: {
    id: 'kickflip',
    name: 'Kickflip',
    category: 'air',
    basePoints: 75,
    durationSec: 0.34,
    gesture: 'swipe_left',
  },
  heelflip: {
    id: 'heelflip',
    name: 'Heelflip',
    category: 'air',
    basePoints: 75,
    durationSec: 0.34,
    gesture: 'swipe_right',
  },
  pop_shuvit: {
    id: 'pop_shuvit',
    name: 'Pop Shuvit',
    category: 'air',
    basePoints: 80,
    durationSec: 0.32,
    gesture: 'swipe_down',
  },
  melon_grab: {
    id: 'melon_grab',
    name: 'Melon Grab',
    category: 'air',
    basePoints: 70,
    durationSec: 0.28,
    gesture: 'tap',
  },
  indy_grab: {
    id: 'indy_grab',
    name: 'Indy Grab',
    category: 'air',
    basePoints: 85,
    durationSec: 0.32,
    gesture: 'hold_start',
  },
  spin_360: {
    id: 'spin_360',
    name: '360 Spin',
    category: 'air',
    basePoints: 95,
    durationSec: 0.4,
    gesture: 'swipe_up',
  },
  grind: {
    id: 'grind',
    name: 'Grind',
    category: 'link',
    basePoints: 65,
    durationSec: 0,
    gesture: 'auto',
  },
  manual: {
    id: 'manual',
    name: 'Manual',
    category: 'link',
    basePoints: 50,
    durationSec: MANUAL_DURATION_SEC,
    gesture: 'swipe_down',
  },
  nose_manual: {
    id: 'nose_manual',
    name: 'Nose-Manual',
    category: 'link',
    basePoints: 60,
    durationSec: MANUAL_DURATION_SEC,
    gesture: 'swipe_down',
  },
  revert: {
    id: 'revert',
    name: 'Revert',
    category: 'link',
    basePoints: 55,
    durationSec: REVERT_LINK_WINDOW_SEC,
    gesture: 'tap',
  },
  halfpipe_carve: {
    id: 'halfpipe_carve',
    name: 'Halfpipe Carve',
    category: 'link',
    basePoints: 70,
    durationSec: 0,
    gesture: 'auto',
  },
} as const;

export interface OllieLaunchResult {
  velocityMps: number;
  isBigAir: boolean;
  spec: SkateTrickSpec;
}

/**
 * Calcula o impulso vertical escalado pela carga de `hold` e bônus de rampa,
 * escrevendo no struct pré-alocado `out` quando fornecido (zero-GC).
 */
export function computeOllieLaunch(
  baseJumpVelocityMps: number,
  chargeRatio: number,
  onRamp: boolean,
  out: OllieLaunchResult = {
    velocityMps: baseJumpVelocityMps,
    isBigAir: false,
    spec: SKATE_TRICKS.ollie,
  },
): OllieLaunchResult {
  const clamped = chargeRatio < 0 ? 0 : chargeRatio > 1 ? 1 : chargeRatio;
  const rampScale = onRamp ? 1.12 : 1.0;
  const boostScale = 1 + clamped * OLLIE_MAX_BOOST_RATIO;
  const isBigAir = clamped >= BIG_AIR_CHARGE_THRESHOLD || (onRamp && clamped >= 0.35);

  out.velocityMps = baseJumpVelocityMps * boostScale * rampScale;
  out.isBigAir = isBigAir;
  out.spec = isBigAir ? SKATE_TRICKS.big_air : SKATE_TRICKS.ollie;
  return out;
}

/** Resolve um gesto aéreo discreto em manobra de skate da `ComboChain`. */
export function resolveAirTrickFromGesture(gesture: GestureType): SkateTrickSpec | null {
  switch (gesture) {
    case 'swipe_left':
      return SKATE_TRICKS.kickflip;
    case 'swipe_right':
      return SKATE_TRICKS.heelflip;
    case 'swipe_down':
      return SKATE_TRICKS.pop_shuvit;
    case 'tap':
    case 'double_tap':
      return SKATE_TRICKS.melon_grab;
    case 'hold_start':
      return SKATE_TRICKS.indy_grab;
    case 'swipe_up':
      return SKATE_TRICKS.spin_360;
    default:
      return null;
  }
}

/** Resolve um gesto de pouso/continuidade (`Manual`, `Nose-Manual` ou `Revert`). */
export function resolveLandingLinkFromGesture(
  gesture: GestureType,
  alternateManual: boolean,
): SkateTrickSpec | null {
  if (gesture === 'swipe_down') {
    return alternateManual ? SKATE_TRICKS.nose_manual : SKATE_TRICKS.manual;
  }
  if (gesture === 'tap' || gesture === 'double_tap') {
    return SKATE_TRICKS.revert;
  }
  return null;
}
