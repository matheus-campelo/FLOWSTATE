/**
 * Pista da modalidade Surf — Arrebentação (360 m, variantes 0..15 + pool procedural).
 *
 * Características (M2, Zero-GC, ADR 0001):
 * - Zero imports de `three` ou `@capacitor/*`.
 * - Curva sawtooth explícita por zona:
 *   - 0..96 m (~6.0 s a 16 m/s): intro segura com carving na parede da onda e kicker inicial.
 *   - 96..252 m: escala progressiva com `wave_face`, `wave_tube` (fechamento telegrafado),
 *     kickers (`ramp`), obstáculos (`rock`, `buoy`, `surfer`) e 1 atalho escondido na crista.
 *   - 252..332 m: clímax de alta velocidade com tubo longo, slalom e Overdrive raro.
 *   - 332..360 m: aproximação do portal gelado ("FREEZE!").
 * - Hitboxes player-favorable (núcleo recuado -0.14 m X / -0.12 m Z; casca externa = stumble).
 */

export const SURF_LENGTH = 360;
export const SURF_EDGE = 5.6;
export const SURF_BITSET_CAPACITY = 128;

export type SurfSurfaceKind = 'wave_face' | 'wave_tube' | 'ramp' | 'reef_channel';

export type SurfSawtoothBand = 'intro' | 'breather' | 'ramp' | 'climax' | 'portal';

export interface SurfSurface {
  readonly from: number;
  readonly to: number;
  readonly left: number;
  readonly right: number;
  readonly startY: number;
  readonly endY: number;
  readonly kind: SurfSurfaceKind;
  readonly waveFaceSlope: number;
  readonly closingLipAtS?: number;
  readonly band: SurfSawtoothBand;
}

export type SurfHazardKind = 'rock' | 'buoy' | 'surfer' | 'wave_tube' | 'ramp';

export type SurfHazardCue =
  | 'stripes'
  | 'arrows_up'
  | 'arrows_down'
  | 'chevron_side'
  | 'rail_glow';

export interface SurfHazard {
  readonly kind: SurfHazardKind;
  readonly s: number;
  readonly left: number;
  readonly right: number;
  readonly depth: number;
  readonly y: number;
  readonly cue: SurfHazardCue;
  readonly elevationTop: number;
  readonly closingLipAtS?: number;
  readonly telegraphLeadMeters?: number;
}

export interface SurfCollectible {
  readonly kind: 'coin' | 'flow_orb' | 'boost_pickup';
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly isBreadcrumb: boolean;
  readonly lineTier: 'safe' | 'risk' | 'shortcut';
}

export interface SurfHiddenShortcut {
  readonly id: string;
  readonly clueS: number;
  readonly startS: number;
  readonly endS: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly bonusFlow: number;
}

export function surfSurfaceHeight(surface: SurfSurface, s: number, x: number): number {
  const span = surface.to - surface.from;
  const base =
    span <= 0
      ? surface.startY
      : surface.startY + ((surface.endY - surface.startY) * (s - surface.from)) / span;
  if (surface.waveFaceSlope === 0) return base;
  // Parede da onda sobe suavemente em direção à crista (x positivo)
  const normX = (x + SURF_EDGE) / (2 * SURF_EDGE);
  const clampedNorm = normX < 0 ? 0 : normX > 1 ? 1 : normX;
  return base + clampedNorm * surface.waveFaceSlope;
}

export class SurfCourse {
  readonly length = SURF_LENGTH;
  readonly surfaces: SurfSurface[] = [];
  readonly hazards: SurfHazard[] = [];
  readonly collectibles: SurfCollectible[] = [];
  readonly hiddenShortcut: SurfHiddenShortcut;
  readonly waveSide: number;

  constructor(
    readonly variant = 0,
    readonly proceduralSalt = 0,
  ) {
    let rngState =
      (Math.imul(proceduralSalt + 1, 0x9e3779b9) ^ (variant * 0x85ebca6b)) >>> 0;
    const nextRand = (): number => {
      rngState =
        (Math.imul(rngState ^ (rngState >>> 15), 0x85ebca6b) + 0x27d4eb2d) >>> 0;
      return rngState / 0x100000000;
    };
    const proc = proceduralSalt > 0;
    this.waveSide = variant & 1 ? -1 : 1;

    const addSurface = (
      from: number,
      to: number,
      left = -SURF_EDGE,
      right = SURF_EDGE,
      startY = 0,
      endY = startY,
      kind: SurfSurfaceKind = 'wave_face',
      waveFaceSlope = 0.65,
      band: SurfSawtoothBand = 'ramp',
      closingLipAtS?: number,
    ) => {
      const entry: SurfSurface =
        closingLipAtS !== undefined
          ? {
              from,
              to,
              left,
              right,
              startY,
              endY,
              kind,
              waveFaceSlope,
              closingLipAtS,
              band,
            }
          : {
              from,
              to,
              left,
              right,
              startY,
              endY,
              kind,
              waveFaceSlope,
              band,
            };
      this.surfaces.push(entry);
    };

    const addHazard = (
      kind: SurfHazardKind,
      s: number,
      left: number,
      right: number,
      depth: number,
      y: number,
      cue: SurfHazardCue,
      elevationTop: number,
      closingLipAtS?: number,
      telegraphLeadMeters?: number,
    ) => {
      const h: SurfHazard = {
        kind,
        s,
        left,
        right,
        depth,
        y,
        cue,
        elevationTop,
        ...(closingLipAtS !== undefined ? { closingLipAtS } : {}),
        ...(telegraphLeadMeters !== undefined ? { telegraphLeadMeters } : {}),
      };
      this.hazards.push(h);
    };

    const addCollectible = (
      s: number,
      x: number,
      y: number,
      kind: SurfCollectible['kind'] = 'coin',
      lineTier: SurfCollectible['lineTier'] = 'safe',
      isBreadcrumb = true,
    ) => {
      this.collectibles.push({
        kind,
        s,
        x,
        y,
        value: kind === 'flow_orb' ? 5 : kind === 'boost_pickup' ? 10 : 1,
        isBreadcrumb,
        lineTier,
      });
    };

    // ------------------------------------------------------------------------
    // Trecho 1 (0..96 m): Intro Segura (~6.0 s a 16 m/s) — zero obstáculos letais
    // ------------------------------------------------------------------------
    addSurface(0, 96, -SURF_EDGE, SURF_EDGE, 0, 0, 'wave_face', 0.65, 'intro');

    // Linha de entrada (QTE "SPLASH!" hit → salto alto na crista; miss → canal seguro)
    for (let i = 0; i < 4; i++) {
      addCollectible(10 + i * 6, 0, 0.9, 'coin', 'safe', true);
    }
    addCollectible(22, 2.8, 2.2, 'flow_orb', 'risk', false);

    // Kicker de lip seguro para ensinar Wave Aerial em s = 44..52 m
    const introRampX = variant & 2 ? -2.2 : 2.2;
    addSurface(44, 52, introRampX - 1.5, introRampX + 1.5, 0.3, 1.35, 'ramp', 0, 'intro');
    addHazard('ramp', 48, introRampX - 1.5, introRampX + 1.5, 8, 0.3, 'arrows_up', 1.35);
    addCollectible(52, introRampX, 2.45, 'flow_orb', 'safe', false);

    // Ondulação de respiro/carve s = 68..86 m + kicker suave na crista em s = 74..82 m
    addSurface(74, 82, -2.2, 1.8, 0.1, 1.1, 'ramp', 0, 'intro');
    addHazard('ramp', 78, -2.2, 1.8, 8, 0.1, 'arrows_up', 1.1);
    for (let i = 0; i < 4; i++) {
      addCollectible(68 + i * 5, (i % 2 === 0 ? -1 : 1) * 1.6, 0.85, 'coin', 'safe', true);
    }
    addCollectible(94, 0, 1.1, 'flow_orb', 'safe', false);

    // ------------------------------------------------------------------------
    // Trecho 2 (96..170 m): Respiro → Escala — Tubo #1 & Boias / Pedras
    // ------------------------------------------------------------------------
    addSurface(96, 124, -SURF_EDGE, SURF_EDGE, 0, 0, 'wave_face', 0.75, 'breather');

    const rock1Side = proc ? (nextRand() > 0.5 ? 1 : -1) : this.waveSide;
    const rock1S = proc ? 104 + Math.round(nextRand() * 6) : 106;
    addHazard(
      'rock',
      rock1S,
      rock1Side > 0 ? 1.2 : -4.2,
      rock1Side > 0 ? 4.2 : -1.2,
      1.6,
      0,
      'stripes',
      1.1,
    );
    addCollectible(rock1S, -rock1Side * 2.2, 0.9, 'coin', 'safe', true);

    // Tubo #1 (126..158 m) na parede direita [1.4, 5.2] com fechamento telegrafado em 154 m
    addSurface(124, 162, -SURF_EDGE, 1.3, 0, 0, 'reef_channel', 0.25, 'ramp');
    addSurface(124, 162, 1.3, SURF_EDGE, 0.35, 0.35, 'wave_tube', 0.5, 'ramp', 154);
    addHazard('wave_tube', 141, 1.3, SURF_EDGE, 34, 0.35, 'rail_glow', 2.4, 154, 10);
    for (let i = 0; i < 4; i++) {
      addCollectible(130 + i * 6, 3.2, 1.25, 'coin', 'risk', true);
    }
    addCollectible(152, 3.2, 1.4, 'flow_orb', 'risk', false);

    // Boia no canal seguro com espaço amplo à esquerda
    addHazard('buoy', 144, -3.5, -1.5, 1.6, 0, 'arrows_down', 2.1);
    addCollectible(144, -2.5, 0.45, 'coin', 'safe', true);

    // ------------------------------------------------------------------------
    // Trecho 3 (162..252 m): Escala + Atalho Escondido na Crista (Reef Lip)
    // ------------------------------------------------------------------------
    addSurface(162, 252, -SURF_EDGE, SURF_EDGE, 0, 0, 'wave_face', 0.85, 'ramp');

    const surfer1S = proc ? 174 + Math.round(nextRand() * 6) : 176;
    const surfer1Side = -rock1Side;
    addHazard(
      'surfer',
      surfer1S,
      surfer1Side > 0 ? 0.8 : -3.8,
      surfer1Side > 0 ? 3.8 : -0.8,
      1.8,
      0,
      'chevron_side',
      1.6,
    );
    addCollectible(surfer1S, -surfer1Side * 2.1, 0.9, 'coin', 'safe', true);

    // Rampa de lip no centro-esquerdo
    addSurface(190, 198, -3.8, -1.2, 0.2, 1.35, 'ramp', 0, 'ramp');
    addHazard('ramp', 194, -3.8, -1.2, 8, 0.2, 'arrows_up', 1.35);
    addCollectible(198, -2.5, 2.55, 'flow_orb', 'safe', false);

    // ATALHO ESCONDIDO POR ZONA: Reef-Lip Crest Shortcut [208..246] em x [3.5, 5.2]
    // Pista visual: arco de moedas/orb fora da linha principal em s = 201..207, x = 3.8..4.4
    this.hiddenShortcut = {
      id: 'surf_reef_lip_shortcut',
      clueS: 202,
      startS: 208,
      endS: 246,
      minX: 3.4,
      maxX: 5.3,
      minY: 0.6,
      bonusFlow: 260,
    };
    addCollectible(202, 3.65, 1.45, 'coin', 'shortcut', false);
    addCollectible(206, 4.15, 1.95, 'coin', 'shortcut', false);
    addSurface(208, 216, 3.4, SURF_EDGE, 0.4, 1.45, 'ramp', 0, 'ramp');
    addHazard('ramp', 212, 3.4, SURF_EDGE, 8, 0.4, 'arrows_up', 1.45);
    addCollectible(222, 4.3, 2.65, 'flow_orb', 'shortcut', false);
    addCollectible(234, 4.3, 2.1, 'flow_orb', 'shortcut', false);

    // Linha principal paralela ao atalho (100% segura e viável)
    const rock2S = proc ? 220 + Math.round(nextRand() * 6) : 222;
    addHazard('rock', rock2S, -4.6, -1.8, 1.6, 0, 'stripes', 1.1);
    addCollectible(222, 0.4, 0.9, 'coin', 'safe', true);
    addHazard('buoy', 240, -1.2, 1.0, 1.6, 0, 'arrows_down', 2.1);

    // ------------------------------------------------------------------------
    // Trecho 4 (252..332 m): Clímax — Overdrive Raro + Tubo #2 + Slalom de Alta Velocidade
    // ------------------------------------------------------------------------
    addSurface(252, 266, -SURF_EDGE, SURF_EDGE, 0, 0, 'wave_face', 0.9, 'climax');

    // Pickup raro de Overdrive em linha de risco elevada!
    addCollectible(256, 2.6, 1.5, 'boost_pickup', 'risk', false);

    // Tubo #2 (266..300 m) à esquerda [-5.4, -1.3], fechamento telegrafado em 296 m
    addSurface(266, 300, -SURF_EDGE, -1.3, 0.4, 0.4, 'wave_tube', 0.4, 'climax', 296);
    addSurface(266, 300, -1.3, SURF_EDGE, 0, 0, 'reef_channel', 0.25, 'climax');
    addHazard('wave_tube', 283, -SURF_EDGE, -1.3, 34, 0.4, 'rail_glow', 2.4, 296, 10);
    for (let i = 0; i < 4; i++) {
      addCollectible(272 + i * 6, -3.3, 1.25, 'coin', 'risk', true);
    }

    const surfer2S = proc ? 284 + Math.round(nextRand() * 6) : 286;
    addHazard('surfer', surfer2S, 1.2, 4.2, 1.8, 0, 'chevron_side', 1.6);
    addCollectible(surfer2S, 0, 0.9, 'coin', 'safe', true);

    addSurface(300, 332, -SURF_EDGE, SURF_EDGE, 0, 0, 'wave_face', 0.85, 'climax');
    const rock3S = proc ? 312 + Math.round(nextRand() * 6) : 314;
    const rock3Side = variant & 4 ? 1 : -1;
    addHazard(
      'rock',
      rock3S,
      rock3Side > 0 ? 0.9 : -4.1,
      rock3Side > 0 ? 4.1 : -0.9,
      1.6,
      0,
      'stripes',
      1.1,
    );
    addCollectible(rock3S, -rock3Side * 2.1, 1.0, 'flow_orb', 'safe', false);

    // ------------------------------------------------------------------------
    // Trecho 5 (332..360 m): Portal de Transição ("FREEZE!" → Snowboard)
    // ------------------------------------------------------------------------
    addSurface(332, 352, -SURF_EDGE, SURF_EDGE, 0, 0, 'wave_face', 0.6, 'portal');
    addSurface(334, 340, 1.8, 4.4, 0, 1.0, 'ramp', 0, 'portal');
    addHazard('ramp', 337, 1.8, 4.4, 6, 0, 'arrows_up', 1.0);
    addSurface(352, SURF_LENGTH, -2.8, 2.8, 0, 1.2, 'ramp', 0, 'portal');
    addHazard('ramp', 356, -2.8, 2.8, 8, 0, 'arrows_up', 1.2);
    addCollectible(344, 0, 0.95, 'coin', 'safe', true);
    addCollectible(356, 0, 2.35, 'flow_orb', 'safe', false);
  }

  /** Consulta altura do piso/onda em `(x, s)` abaixo de `ceiling`. */
  floor(x: number, s: number, ceiling: number): number {
    let best = -Infinity;
    for (let i = 0; i < this.surfaces.length; i++) {
      const surf = this.surfaces[i]!;
      if (s < surf.from || s >= surf.to || x < surf.left || x > surf.right) continue;
      const y = surfSurfaceHeight(surf, s, x);
      if (y <= ceiling && y > best) {
        best = y;
      }
    }
    return best;
  }

  /** Retorna a superfície principal ativa sob `(x, s)`. */
  activeSurfaceAt(x: number, s: number): SurfSurface | null {
    for (let i = 0; i < this.surfaces.length; i++) {
      const surf = this.surfaces[i]!;
      if (s >= surf.from && s < surf.to && x >= surf.left && x <= surf.right) {
        if (surf.kind === 'ramp') return surf;
      }
    }
    for (let i = 0; i < this.surfaces.length; i++) {
      const surf = this.surfaces[i]!;
      if (s >= surf.from && s < surf.to && x >= surf.left && x <= surf.right) {
        return surf;
      }
    }
    return null;
  }

  /** Indica se o ponto `(x, s)` está sobre uma rampa kicker da onda. */
  isOnRamp(x: number, s: number, y: number): boolean {
    for (let i = 0; i < this.surfaces.length; i++) {
      const surf = this.surfaces[i]!;
      if (surf.kind !== 'ramp') continue;
      if (s < surf.from || s >= surf.to || x < surf.left || x > surf.right) continue;
      const floorY = surfSurfaceHeight(surf, s, x);
      if (Math.abs(y - floorY) <= 0.5 && surf.endY > surf.startY) {
        return true;
      }
    }
    return false;
  }
}

export const surfCourses: readonly SurfCourse[] = Array.from(
  { length: 16 },
  (_, i) => new SurfCourse(i, 0),
);

const SURF_PROCEDURAL_POOL_SIZE = 64;
const surfProceduralCourses: readonly SurfCourse[] = Array.from(
  { length: SURF_PROCEDURAL_POOL_SIZE },
  (_, idx) => new SurfCourse(idx % 16, idx + 1),
);

export function surfCourseAt(seed: number, lap: number): SurfCourse {
  if (lap <= 0) return surfCourses[0]!;
  const hash = Math.imul(seed ^ Math.imul(lap, 0x9e3779b9), 0x85ebca6b);
  const idx = ((hash ^ (hash >>> 16)) >>> 0) % SURF_PROCEDURAL_POOL_SIZE;
  return surfProceduralCourses[idx]!;
}
