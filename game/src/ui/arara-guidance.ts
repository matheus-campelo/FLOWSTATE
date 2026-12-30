import type { AraraRace } from '../modes/parkour/arara-race';
import { FIXED_TIMESTEP_SEC } from '../core/contracts';
import { PARKOUR_PROFILE } from '../modes/parkour/parkour-profile';
import { BEAM, launches, inLaunch, courseAt } from '../modes/parkour/arara-course';

export function guidance(race: AraraRace) {
  const a = race.player,
    s = a.local;
  if (s < 8) return '←  Arraste para guiar  →';
  if (s < 19.56 && Math.abs(a.x) <= 1.44) return s < 17 ? 'Prepare o vault na faixa' : '↑  Agora!';
  if (s >= 23 && s < 53) return '← Mercado seguro   •   Arrisque na arara →';
  if (a.qte === 'miss') return 'Marquise à frente';
  if (a.qte === 'open') return '↑  AGORA';
  if (a.qte === 'aim') return 'Prepare o salto na asa';
  if (a.qte === 'kick' && a.rollPrepared) return 'Rolamento preparado';
  if (a.rollingIn) return '↓  Role no pouso';
  if (a.qte === 'kick') return 'Prepare o rolamento';
  const course = courseAt(race.seed, a.lap);
  if (a.motion === 'run' && s > 59 && s < 174) {
    for (let i=0; i<course.hazards.length; i++) {
      const h = course.hazards[i]!;
      if ((h.kind !== 'awning' && h.kind !== 'pipe') ||
          s < h.s - 20 || s >= h.s || a.x <= h.left || a.x >= h.right) continue;
      const half = h.depth / 2 + BEAM.lip;
      const reach = (PARKOUR_PROFILE.slideDurationSec - 2 * FIXED_TIMESTEP_SEC) * a.speed;
      if (s < h.s + half - reach) return h.s === 174 ? 'Cano ou rampa à direita' : 'Prepare o deslize';
      if (s < h.s - half) return '↓  Deslize agora!';
    }
  }
  if (s > 110 && s < 130 && a.x * course.highSide < -0.6) return '↑  Salte ou contorne';
  for (let i=0;i<launches.length;i++) {
    const j = launches[i]!;
    if (a.x > j.left && s >= j.lip - 12 && s < j.lip)
      return inLaunch(s,j.lip,a.speed) ? '↑  Agora!' : 'Prepare o salto na faixa verde';
  }
  if ((s > 194 && s < 213) || (s > 305 && s < 324)) return 'Desvie do reservatório';
  if (s > 256 && s < 280) return s < 278 ? 'Borda ou rampa à direita' : '↑  Salte na borda';
  if (s > 288 && s < 297 && a.x < 1) return '↑  Salte de novo';
  if (a.distance > 391 && a.distance < 422) return 'Continue correndo!';
  return '';
}
