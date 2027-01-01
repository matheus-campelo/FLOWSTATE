import type { ObstacleKind } from '../core/contracts';
import type { AraraCourse } from '../modes/parkour/arara-course';
import type { Athlete } from '../modes/parkour/arara-race';

/** Escolhe apenas uma indicação e consulta o mesmo piso da simulação. */
export function parkourCue(a: Athlete, course: AraraCourse): string {
  const s = a.local;
  if (a.motion === 'wall') return s >= 75 ? '↑  Salte no bico da arara' : 'Prepare o salto';
  if (a.motion === 'grind' || a.motion === 'zip') return '↑  Salte   ·   ↓  Role';
  if (a.motion === 'vault') return '↑  Salte para continuar';
  if (a.motion === 'jump') {
    if (a.distance < 33 && a.vy > 0) return '←  Gire no ar  →';
    return '';
  }
  if (!a.grounded) return '';
  if (a.distance > 24 && a.distance < 53) return '←  Mercado   ·   Mural  →';
  if (s > 55 && s < 70 && a.x < -1.1) return '↓  Passe por baixo do toldo';
  if (s > 115 && s < 131 && course.floor(a.x, 133, 2) === -Infinity) {
    return course.floor(3, 133, 2) === -Infinity ? '←  Ponte à esquerda' : 'Ponte à direita  →';
  }
  if (s > 158 && s < 179 && a.x > 0.02) return '↑  Salte no topo da rampa';
  if (s > 259 && s < 281) return a.x > 1 ? '↑  Salte no topo da rampa' : '↑  Salte na borda';
  if (s > 285 && s < 297 && a.x < 1) return '↑  Salte de novo';

  for (let i = 0; i < course.hazards.length; i++) {
    const h = course.hazards[i]!;
    const ahead = h.s - s;
    if (ahead <= 0 || ahead > 23 || a.x < h.left - 0.12 || a.x > h.right + 0.12) continue;
    if (a.isHazardCrossed(i)) continue;
    if (h.kind === 'vault') {
      if (ahead < h.depth * 0.5 - 0.1) continue;
      return a.canBufferVault(ahead) ? 'TOQUE!' : 'Toque ao chegar à claraboia';
    }
    if (h.kind === 'tank') return h.left > 0 ? '←  Contorne o tanque' : 'Contorne o tanque  →';
    if (h.kind === 'pipe' && ahead < 17) return '↓  Deslize sob a barra';
    if (h.kind === 'hurdle' && ahead < 16) return '↑  Pule a barreira';
  }
  return '';
}

export function stumbleCue(kind: ObstacleKind | null): string {
  switch (kind) {
    case 'vault_box': return 'FALTOU O APOIO!';
    case 'low_barrier': return 'SALTE MAIS CEDO';
    case 'high_beam': return 'PASSE POR BAIXO';
    case 'gap': return 'PISOU NA BORDA';
    default: return 'TROPEÇO!';
  }
}
