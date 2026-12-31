/**
 * Pista da modalidade Snowboard — Montanha Alpina (360 m, variantes 0..15 + pool procedural).
 *
 * Características (M2, Zero-GC, ADR 0001):
 * - Zero imports de `three` ou `@capacitor/*`.
 * - Superfícies alpinas reais:
 *   - `snow_groomed` (`1.0x` velocidade, `1.0x` aderência lateral)
 *   - `snow_powder` (`0.85x` velocidade + spray de neve)
 *   - `ice_patch` (`1.18x` velocidade + aderência lateral reduzida `0.45x`)
 *   - `ramp` kickers alpinos
 * - Curva sawtooth explícita (`intro` 0..108 m ~5.7 s a 19 m/s → `breather` → `ramp` → `climax` → `portal`).
 * - 1 atalho escondido por zona (`pine_gap_shortcut`) marcado por pista visual de moedas/orbs.
 * - Overdrive raro (`boost_pickup`) no clímax alpino.
 * - Hitboxes player-favorable em `tree`, `rock` e `slalom_gate`.
 */

export const SNOWBOARD_LENGTH = 360;
export const SNOWBOARD_EDGE = 5.6;
export const SNOWBOARD_BITSET_CAPACITY = 128;

export const SNOW_POWDER_SPEED_MULTIPLIER = 0.85;
export const SNOW_ICE_SPEED_MULTIPLIER = 1.18;
export const SNOW_ICE_GRIP_MULTIPLIER = 0.45;

export type SnowSurfaceKind = 'snow_groomed' | 'snow_powder' | 'ice_patch' | 'ramp';
export type SnowSawtoothBand = 'intro' | 'breather' | 'ramp' | 'climax' | 'portal';

export interface SnowSurface {
  readonly from: number;
  readonly to: number;
  readonly left: number;
  readonly right: number;
  readonly startY: number;
  readonly endY: number;
  readonly kind: SnowSurfaceKind;
  readonly speedMultiplier: number;
  readonly lateralGripMultiplier: number;
  readonly band: SnowSawtoothBand;
}

export type SnowHazardKind = 'slalom_gate' | 'tree' | 'rock' | 'grind_rail' | 'ramp';
export type SnowHazardCue = 'chevron_side' | 'stripes' | 'rail_glow' | 'arrows_up';

export interface SnowHazard {
  readonly kind: SnowHazardKind;
  readonly s: number;
  readonly left: number;
  readonly right: number;
  readonly depth: number;
  readonly y: number;
  readonly cue: SnowHazardCue;
  readonly elevationTop: number;
}

export interface SnowCollectible {
  readonly kind: 'coin' | 'flow_orb' | 'boost_pickup';
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly isBreadcrumb: boolean;
  readonly lineTier: 'safe' | 'risk' | 'shortcut';
}

export interface SnowHiddenShortcut {
  readonly id: string;
  readonly clueS: number;
  readonly startS: number;
  readonly endS: number;
  readonly minX: number;
  readonly maxX: number;
  readonly bonusFlow: number;
}

export function snowSurfaceHeight(surface: SnowSurface, s: number): number {
  const span = surface.to - surface.from;
  if (span <= 0) return surface.startY;
  return surface.startY + ((surface.endY - surface.startY) * (s - surface.from)) / span;
}

export class SnowboardCourse {
  readonly length = SNOWBOARD_LENGTH;
  readonly surfaces: SnowSurface[] = [];
  readonly hazards: SnowHazard[] = [];
  readonly collectibles: SnowCollectible[] = [];
  readonly hiddenShortcut: SnowHiddenShortcut;
  readonly ridgeSide: number;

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
    this.ridgeSide = variant & 1 ? -1 : 1;

    const addSurface = (
      from: number,
      to: number,
      left = -SNOWBOARD_EDGE,
      right = SNOWBOARD_EDGE,
      startY = 0,
      endY = startY,
      kind: SnowSurfaceKind = 'snow_groomed',
      band: SnowSawtoothBand = 'ramp',
    ) => {
      const speedMultiplier =
        kind === 'snow_powder'
          ? SNOW_POWDER_SPEED_MULTIPLIER
          : kind === 'ice_patch'
            ? SNOW_ICE_SPEED_MULTIPLIER
            : 1.0;
      const lateralGripMultiplier =
        kind === 'ice_patch'
          ? SNOW_ICE_GRIP_MULTIPLIER
          : kind === 'snow_powder'
            ? 0.92
            : 1.0;
      this.surfaces.push({
        from,
        to,
        left,
        right,
        startY,
        endY,
        kind,
        speedMultiplier,
        lateralGripMultiplier,
        band,
      });
    };

    const addHazard = (
      kind: SnowHazardKind,
      s: number,
      left: number,
      right: number,
      depth: number,
      y: number,
      cue: SnowHazardCue,
      elevationTop: number,
    ) => {
      this.hazards.push({ kind, s, left, right, depth, y, cue, elevationTop });
    };

    const addCollectible = (
      s: number,
      x: number,
      y: number,
      kind: SnowCollectible['kind'] = 'coin',
      lineTier: SnowCollectible['lineTier'] = 'safe',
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
    // Trecho 1 (0..108 m): Intro Segura (~5.7 s a 19 m/s) — zero árvores/pedras letais
    // ------------------------------------------------------------------------
    addSurface(0, 108, -SNOWBOARD_EDGE, SNOWBOARD_EDGE, 0, 0, 'snow_groomed', 'intro');

    // Corrimão elevado de entrada (alvo do acerto do QTE "FREEZE!")
    const entryRailX = 2.6;
    addHazard('grind_rail', 16, entryRailX - 0.5, entryRailX + 0.5, 22, 1.4, 'rail_glow', 2.15);
    for (let i = 0; i < 4; i++) {
      addCollectible(8 + i * 5, entryRailX, 2.55, 'coin', 'risk', true);
    }
    addCollectible(27, entryRailX, 2.7, 'flow_orb', 'risk', false);

    // Rota segura padrão da introdução
    for (let i = 0; i < 4; i++) {
      addCollectible(12 + i * 6, 0, 0.9, 'coin', 'safe', true);
    }

    // Slalom gate inicial + Kicker alpino seguro em s = 68..76 m
    addHazard('slalom_gate', 48, -1.6, 1.6, 2.0, 0, 'chevron_side', 2.4);
    addCollectible(48, 0, 0.95, 'coin', 'safe', true);

    const kickerX = variant & 2 ? -2.1 : 2.1;
    addSurface(68, 76, kickerX - 1.5, kickerX + 1.5, 0, 1.45, 'ramp', 'intro');
    addHazard('ramp', 72, kickerX - 1.5, kickerX + 1.5, 8, 0, 'arrows_up', 1.45);
    addCollectible(76, kickerX, 2.75, 'flow_orb', 'safe', false);
    addHazard('slalom_gate', 94, -2.8, 0.4, 2.0, 0, 'chevron_side', 2.4);

    // ------------------------------------------------------------------------
    // Trecho 2 (108..184 m): Respiro → Escala — Powder, Gelo & Slalom Alpino
    // ------------------------------------------------------------------------
    addSurface(108, 134, -SNOWBOARD_EDGE, SNOWBOARD_EDGE, 0, 0, 'snow_groomed', 'breather');
    addSurface(112, 134, -SNOWBOARD_EDGE, -1.2, 0.02, 0.02, 'snow_powder', 'breather');

    const tree1Side = proc ? (nextRand() > 0.5 ? 1 : -1) : this.ridgeSide;
    const tree1S = proc ? 120 + Math.round(nextRand() * 6) : 122;
    addHazard(
      'tree',
      tree1S,
      tree1Side > 0 ? 1.4 : -4.4,
      tree1Side > 0 ? 4.4 : -1.4,
      1.6,
      0,
      'stripes',
      3.5,
    );
    addCollectible(tree1S, -tree1Side * 2.1, 0.9, 'coin', 'safe', true);

    // Placa de gelo (1.18x velocidade, aderência reduzida) em 136..166 m
    addSurface(134, 184, -SNOWBOARD_EDGE, SNOWBOARD_EDGE, 0, 0, 'snow_groomed', 'ramp');
    addSurface(136, 166, -1.8, 2.4, 0.01, 0.01, 'ice_patch', 'ramp');
    addHazard('slalom_gate', 148, -1.4, 1.8, 2.0, 0, 'chevron_side', 2.4);
    addCollectible(148, 0.2, 0.95, 'flow_orb', 'risk', false);

    const rock1S = proc ? 168 + Math.round(nextRand() * 6) : 170;
    const rock1Side = -tree1Side;
    addHazard(
      'rock',
      rock1S,
      rock1Side > 0 ? 1.2 : -4.2,
      rock1Side > 0 ? 4.2 : -1.2,
      1.6,
      0,
      'stripes',
      1.15,
    );
    addCollectible(rock1S, -rock1Side * 2.0, 0.9, 'coin', 'safe', true);

    // ------------------------------------------------------------------------
    // Trecho 3 (184..252 m): Escala + Atalho Escondido no Vão dos Pinheiros
    // ------------------------------------------------------------------------
    addSurface(184, 252, -SNOWBOARD_EDGE, SNOWBOARD_EDGE, 0, 0, 'snow_groomed', 'ramp');
    addSurface(188, 212, -5.2, -2.0, 0.02, 0.02, 'snow_powder', 'ramp');

    // ATALHO ESCONDIDO POR ZONA: Pine-Gap Shortcut [196..234] em x [3.6, 5.2]
    // Pista visual: moedas/orb fora da linha principal em s = 188..195 guiando até o vão
    this.hiddenShortcut = {
      id: 'snow_pine_gap_shortcut',
      clueS: 190,
      startS: 196,
      endS: 234,
      minX: 3.5,
      maxX: 5.25,
      bonusFlow: 280,
    };
    addCollectible(190, 3.65, 0.95, 'coin', 'shortcut', false);
    addCollectible(194, 4.25, 1.05, 'coin', 'shortcut', false);
    // Pinheiros flanqueando o vão estreito x = [3.5, 5.25]
    addHazard('tree', 198, 1.4, 3.25, 1.4, 0, 'stripes', 3.5);
    addSurface(202, 210, 3.6, 5.2, 0, 1.35, 'ramp', 'ramp');
    addHazard('ramp', 206, 3.6, 5.2, 8, 0, 'arrows_up', 1.35);
    addHazard('grind_rail', 222, 3.8, 4.8, 18, 1.15, 'rail_glow', 1.9);
    addCollectible(214, 4.3, 2.55, 'flow_orb', 'shortcut', false);
    addCollectible(226, 4.3, 2.35, 'flow_orb', 'shortcut', false);

    // Rota principal segura e ampla em x <= 0.8
    addHazard('slalom_gate', 208, -3.2, -0.4, 2.0, 0, 'chevron_side', 2.4);
    const tree2S = proc ? 228 + Math.round(nextRand() * 6) : 230;
    addHazard('tree', tree2S, -4.6, -1.8, 1.6, 0, 'stripes', 3.5);
    addCollectible(tree2S, 0.2, 0.9, 'coin', 'safe', true);

    // ------------------------------------------------------------------------
    // Trecho 4 (252..334 m): Clímax Alpino — Overdrive Raro + Gelo + Kickers + Trilho
    // ------------------------------------------------------------------------
    addHazard('slalom_gate', 248, -1.6, 1.6, 2.0, 0, 'chevron_side', 2.4);
    addSurface(252, 334, -SNOWBOARD_EDGE, SNOWBOARD_EDGE, 0, 0, 'snow_groomed', 'climax');
    addSurface(254, 286, -2.5, 2.5, 0.01, 0.01, 'ice_patch', 'climax');

    // Pickup raro de Overdrive no topo da linha rápida!
    addCollectible(258, 0, 1.35, 'boost_pickup', 'risk', false);

    addHazard('grind_rail', 274, -3.5, -2.5, 16, 0, 'rail_glow', 0.9);
    addCollectible(274, -3.0, 1.45, 'flow_orb', 'risk', false);

    const rock2S = proc ? 284 + Math.round(nextRand() * 6) : 286;
    addHazard('rock', rock2S, 1.4, 4.4, 1.6, 0, 'stripes', 1.15);
    addCollectible(rock2S, -0.5, 0.9, 'coin', 'safe', true);

    addSurface(298, 306, -1.6, 1.6, 0, 1.5, 'ramp', 'climax');
    addHazard('ramp', 302, -1.6, 1.6, 8, 0, 'arrows_up', 1.5);
    addCollectible(307, 0, 2.85, 'flow_orb', 'safe', false);

    const tree3S = proc ? 318 + Math.round(nextRand() * 5) : 320;
    const tree3Side = variant & 4 ? 1 : -1;
    addHazard(
      'tree',
      tree3S,
      tree3Side > 0 ? 1.1 : -4.1,
      tree3Side > 0 ? 4.1 : -1.1,
      1.6,
      0,
      'stripes',
      3.5,
    );
    addCollectible(tree3S, -tree3Side * 2.0, 0.95, 'coin', 'safe', true);

    // ------------------------------------------------------------------------
    // Trecho 5 (334..360 m): Viaduto Alpino ("DROP!" → Parkour)
    // ------------------------------------------------------------------------
    addSurface(334, 352, -SNOWBOARD_EDGE, SNOWBOARD_EDGE, 0, 0, 'snow_groomed', 'portal');
    addHazard('slalom_gate', 336, -1.6, 1.6, 2.0, 0, 'chevron_side', 2.4);
    addSurface(352, SNOWBOARD_LENGTH, -2.8, 2.8, 0, 1.35, 'ramp', 'portal');
    addHazard('ramp', 356, -2.8, 2.8, 8, 0, 'arrows_up', 1.35);
    addCollectible(344, 0, 0.95, 'coin', 'safe', true);
    addCollectible(356, 0, 2.65, 'flow_orb', 'safe', false);
  }

  /** Consulta altura do piso alpino em `(x, s)` abaixo de `ceiling`. */
  floor(x: number, s: number, ceiling: number): number {
    let best = -Infinity;
    for (let i = 0; i < this.surfaces.length; i++) {
      const surf = this.surfaces[i]!;
      if (s < surf.from || s >= surf.to || x < surf.left || x > surf.right) continue;
      const y = snowSurfaceHeight(surf, s);
      if (y <= ceiling && y > best) {
        best = y;
      }
    }
    return best;
  }

  /** Retorna a superfície mais específica ativa sob `(x, s)` (ice_patch/snow_powder/ramp). */
  surfaceAt(x: number, s: number): SnowSurface | null {
    let base: SnowSurface | null = null;
    for (let i = 0; i < this.surfaces.length; i++) {
      const surf = this.surfaces[i]!;
      if (s < surf.from || s >= surf.to || x < surf.left || x > surf.right) continue;
      if (surf.kind !== 'snow_groomed') {
        return surf;
      }
      base = surf;
    }
    return base;
  }

  isOnRamp(x: number, s: number, y: number): boolean {
    for (let i = 0; i < this.surfaces.length; i++) {
      const surf = this.surfaces[i]!;
      if (surf.kind !== 'ramp') continue;
      if (s < surf.from || s >= surf.to || x < surf.left || x > surf.right) continue;
      const floorY = snowSurfaceHeight(surf, s);
      if (Math.abs(y - floorY) <= 0.5 && surf.endY > surf.startY) {
        return true;
      }
    }
    return false;
  }
}

export const snowboardCourses: readonly SnowboardCourse[] = Array.from(
  { length: 16 },
  (_, i) => new SnowboardCourse(i, 0),
);

const SNOWBOARD_PROCEDURAL_POOL_SIZE = 64;
const snowboardProceduralCourses: readonly SnowboardCourse[] = Array.from(
  { length: SNOWBOARD_PROCEDURAL_POOL_SIZE },
  (_, idx) => new SnowboardCourse(idx % 16, idx + 1),
);

export function snowboardCourseAt(seed: number, lap: number): SnowboardCourse {
  if (lap <= 0) return snowboardCourses[0]!;
  const hash = Math.imul(seed ^ Math.imul(lap, 0x9e3779b9), 0x85ebca6b);
  const idx = ((hash ^ (hash >>> 16)) >>> 0) % SNOWBOARD_PROCEDURAL_POOL_SIZE;
  return snowboardProceduralCourses[idx]!;
}
