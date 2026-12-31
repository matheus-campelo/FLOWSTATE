// Coordenadas da corrida em metros. O render usa -s como Z e rebasa por volta.
export const LENGTH = 360;
export const EDGE = 5.6;
export const WALL_X = 5.15;
export const LAUNCH_MIN = 174.5;
export const LAUNCH_MAX = 179.8;

/** Abertura central real entre `market` [-5.6, 0.5] e `ramp/mural` [2.2, 5.6]. */
export const ABYSS_LEFT = 0.5;
export const ABYSS_RIGHT = 2.2;

/** Zona contínua de entrada e saída pintada do wall-run no mural (54..86 m). */
export const WALL_ENTRY_MIN_S = 58;
export const WALL_ENTRY_MAX_S = 76;
export const WALL_ENTRY_MIN_X = 2.85;
export const WALL_ENTRY_MIN_Y = 0.35;
export const WALL_EXIT_MIN_S = 75;
export const WALL_EXIT_MAX_S = 84;

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function center(s: number): number {
  // Derivada nula nas emendas e uma curva mais forte na praça dos reservatórios.
  return 4 * Math.sin((s * Math.PI) / 90) * (1 - Math.cos((s * Math.PI) / 180));
}

// Os retângulos são trapézios em planta quando projetados sobre a curva.
// Várias superfícies podem existir no mesmo corte (marquise sob o salto).
export interface Roof {
  from: number;
  to: number;
  left: number;
  right: number;
  startY: number;
  endY: number;
  kind: 'roof' | 'ramp' | 'market' | 'awning' | 'bridge';
}

export function height(r: Roof, s: number) {
  return r.startY + ((r.endY - r.startY) * (s - r.from)) / (r.to - r.from);
}

export type PropKind =
  | 'vault'
  | 'awning'
  | 'bounce_awning'
  | 'pipe'
  | 'tank'
  | 'hurdle'
  | 'grind_rail'
  | 'zip_cable';

export type HazardCue =
  | 'arrows_up'
  | 'arrows_down'
  | 'chevron_side'
  | 'rail_glow'
  | 'bounce_pad'
  | 'zip_line'
  | 'stripes';

export interface Hazard {
  kind: PropKind;
  s: number;
  left: number;
  right: number;
  depth: number;
  y: number;
  cue?: HazardCue;
  elevationTop?: number;
}

export interface CourseCollectible {
  kind: 'coin' | 'flow_orb';
  s: number;
  x: number;
  y: number;
  value: number;
  isBreadcrumb: boolean;
}

export interface StreetArtCue {
  s: number;
  x: number;
  y: number;
  width: number;
  length: number;
  kind:
    | 'flow_line'
    | 'wall_kick_target'
    | 'bounce_zone'
    | 'ramp_cue'
    | 'abyss_warning'
    | 'rail_entry';
}

/** Limite máximo de perigo/coletável suportado pelo bitset Uint32Array(4). */
export const COURSE_BITSET_CAPACITY = 128;

export class AraraCourse {
  readonly roofs: Roof[] = [];
  readonly hazards: Hazard[] = [];
  readonly collectibles: CourseCollectible[] = [];
  readonly streetArt: StreetArtCue[] = [];
  readonly highSide: number;
  readonly isBridgeLeft: boolean;

  constructor(
    readonly variant = 0,
    readonly proceduralSalt = 0,
  ) {
    const add = (
      from: number,
      to: number,
      left = -EDGE,
      right = EDGE,
      startY = 0,
      endY = startY,
      kind: Roof['kind'] = 'roof',
    ) => this.roofs.push({ from, to, left, right, startY, endY, kind });

    const hazard = (
      kind: PropKind,
      s: number,
      left: number,
      right: number,
      depth: number,
      y = 0,
      cue?: HazardCue,
      elevationTop?: number,
    ) => {
      const h: Hazard = { kind, s, left, right, depth, y };
      if (cue !== undefined) h.cue = cue;
      if (elevationTop !== undefined) h.elevationTop = elevationTop;
      this.hazards.push(h);
    };

    const coin = (
      s: number,
      x: number,
      y: number,
      kind: 'coin' | 'flow_orb' = 'coin',
      isBreadcrumb = true,
    ) =>
      this.collectibles.push({
        kind,
        s,
        x,
        y,
        value: kind === 'flow_orb' ? 5 : 1,
        isBreadcrumb,
      });

    const art = (
      s: number,
      x: number,
      y: number,
      width: number,
      length: number,
      kind: StreetArtCue['kind'],
    ) => this.streetArt.push({ s, x, y, width, length, kind });

    // PRNG determinístico simples para variações pós-1ª volta (lap >= 1).
    let rngState = (Math.imul(proceduralSalt + 1, 0x9e3779b9) ^ (variant * 0x85ebca6b)) >>> 0;
    const nextRand = () => {
      rngState = (Math.imul(rngState ^ (rngState >>> 15), 0x85ebca6b) + 0x27d4eb2d) >>> 0;
      return rngState / 0x100000000;
    };
    const proc = proceduralSalt > 0;

    this.highSide = variant & 1 ? -1 : 1;

    // ------------------------------------------------------------------------
    // Trecho 1: 0..53 m (abertura segura na volta 0; variado a partir da volta 1)
    // ------------------------------------------------------------------------
    add(0, 53);
    const vaultShift = proc ? (Math.floor(nextRand() * 3) - 1) * 1.9 : 0;
    const vaultS = proc ? 19 + Math.round(nextRand() * 5) : 21;
    hazard('vault', vaultS, vaultShift - 1.4, vaultShift + 1.4, 1.6, 0, 'arrows_up');
    art(vaultS - 3, vaultShift, 0.02, 2.2, 4.5, 'flow_line');
    for (let i = 0; i < 4; i++) {
      coin(vaultS - 2 + i * 1.6, vaultShift, 0.8 + Math.sin((i / 3) * Math.PI) * 1.15);
    }

    const rail1Side = proc && nextRand() > 0.5 ? 1 : -1;
    const rail1S = proc ? 35 + Math.round(nextRand() * 4) : 37;
    hazard(
      'grind_rail',
      rail1S,
      rail1Side > 0 ? 2.5 : -3.7,
      rail1Side > 0 ? 3.5 : -2.7,
      10,
      0,
      'rail_glow',
      0.85,
    );
    art(rail1S - 5, rail1Side * 3.1, 0.02, 0.9, 10, 'rail_entry');
    for (let i = 0; i < 4; i++) {
      coin(rail1S - 3 + i * 2.2, rail1Side * 3.1, 1.35);
    }

    const bounce1Side = -rail1Side;
    hazard(
      'bounce_awning',
      rail1S + 1,
      bounce1Side > 0 ? 1.8 : -3.6,
      bounce1Side > 0 ? 3.4 : -1.8,
      2.4,
      0,
      'bounce_pad',
      1.75,
    );
    art(rail1S + 1, bounce1Side * 2.6, 0.02, 1.6, 2.8, 'bounce_zone');
    coin(rail1S + 4.5, bounce1Side * 2.6, 2.6, 'flow_orb', false);

    if (proc && nextRand() > 0.45) {
      const hSide = nextRand() > 0.5 ? 1 : -1;
      hazard('hurdle', 47, hSide > 0 ? 2.2 : -4.6, hSide > 0 ? 4.6 : -2.2, 0.7, 0, 'arrows_up');
    }

    // ------------------------------------------------------------------------
    // Trecho 2: 53..106 m — Mercado [-5.6, 0.5], Abismo (0.5, 2.2), Rampa/Mural [2.2, 5.6]
    // Zero sobreposição ±0.12 m!
    // ------------------------------------------------------------------------
    add(53, 65, -EDGE, ABYSS_LEFT, 0, -1.6, 'market');
    add(53, 65, ABYSS_RIGHT, EDGE, 0, 1.35, 'ramp');
    art(59, 3.9, 0.68, 2.4, 10, 'ramp_cue');
    art(64, ABYSS_LEFT - 0.18, -1.5, 0.35, 18, 'abyss_warning');

    add(65, 92, -EDGE, ABYSS_LEFT, -1.6, -1.6, 'market');
    add(65, 92, ABYSS_RIGHT, EDGE, -3.1, -3.1, 'awning');

    const marketBounceX = proc && nextRand() > 0.5 ? -2.2 : -4.5;
    hazard(
      'bounce_awning',
      67,
      marketBounceX,
      marketBounceX + 2.1,
      2.4,
      -1.6,
      'bounce_pad',
      1.75,
    );
    coin(70, marketBounceX + 1.05, 0.9, 'flow_orb', false);

    const marketAwningS = proc ? 77 + Math.round(nextRand() * 4) : 79;
    hazard('awning', marketAwningS, -EDGE, -1.1, 1.7, -1.6, 'arrows_down', 2.24);
    coin(marketAwningS, -3.1, -1.15);

    // Marca de estêncil da zona ótima de saída do mural [75, 84].
    art(79.5, WALL_X - 0.3, 2.35, 0.6, 9, 'wall_kick_target');
    coin(67, WALL_X - 0.35, 2.45);
    coin(74, WALL_X - 0.35, 2.45);
    coin(81, 3.8, 2.55, 'flow_orb', false);

    add(92, 106, -EDGE, ABYSS_LEFT, -1.6, 0, 'market');
    add(92, 106, ABYSS_RIGHT, EDGE, -3.1, 0, 'awning');
    add(89, 106, ABYSS_RIGHT, EDGE, 0.7, 0, 'bridge');

    const zip1Side = proc && nextRand() > 0.5 ? -2.1 : -4.1;
    hazard('zip_cable', 97, zip1Side, zip1Side + 1.1, 9, 0.85, 'zip_line', 2.15);
    coin(97, zip1Side + 0.55, 2.05);

    // ------------------------------------------------------------------------
    // Trecho 3: 106..165 m — Pátio intermediário + ponte curta
    // ------------------------------------------------------------------------
    add(106, 131);
    const midSide = proc ? (nextRand() > 0.5 ? 1 : -1) : this.highSide;
    if (variant & 2 || (proc && nextRand() > 0.4)) {
      hazard('pipe', 115, ...this.sideBounds(midSide, 0.35), 1.25, 0, 'arrows_down', 2.24);
      coin(115, midSide * 2.8, 0.45);
    } else {
      hazard('vault', 115, ...this.sideBounds(midSide, 2.2), 1.6, 0, 'arrows_up');
    }
    hazard(
      'grind_rail',
      116,
      midSide > 0 ? -3.8 : 2.9,
      midSide > 0 ? -2.9 : 3.8,
      9,
      0,
      'rail_glow',
      0.85,
    );
    coin(116, midSide > 0 ? -3.35 : 3.35, 1.3);

    const bridge1Side = proc && nextRand() > 0.5 ? -this.highSide : this.highSide;
    add(131, 136, ...this.sideBounds(bridge1Side, -0.8), 0, 0, 'bridge');
    art(133.5, bridge1Side * 2.2, 0.02, 2.4, 5, 'flow_line');
    coin(133.5, bridge1Side * 2.2, 1.1);

    add(136, 165);
    const hurdle1S = proc ? 143 + Math.round(nextRand() * 5) : 145;
    const hurdle1Side = proc && nextRand() > 0.5 ? this.highSide : -this.highSide;
    hazard('hurdle', hurdle1S, ...this.sideBounds(hurdle1Side, 0.4), 0.65, 0, 'arrows_up');
    coin(hurdle1S, hurdle1Side * 2.8, 1.55);

    const bounce2Side = -hurdle1Side;
    hazard(
      'bounce_awning',
      155,
      bounce2Side > 0 ? 2.1 : -4.4,
      bounce2Side > 0 ? 4.4 : -2.1,
      2.4,
      0,
      'bounce_pad',
      1.75,
    );
    coin(157.5, bounce2Side * 3.25, 2.5, 'flow_orb', false);

    // ------------------------------------------------------------------------
    // Trecho 4: 165..185 m — Cano + Rampa manual + Ponte
    // ------------------------------------------------------------------------
    add(165, 179, -EDGE, 0);
    add(165, 179, 0, EDGE, 0, 1.8, 'ramp');
    art(176, 2.8, 1.5, 2.6, 5.5, 'ramp_cue');
    hazard('pipe', 174, -EDGE, -0.05, 1.4, 0, 'arrows_down', 2.24);
    coin(174, -2.2, 0.45);
    coin(178.7, 2.8, 2.85, 'flow_orb', false);
    add(179, 185, -EDGE, 0, 0, 0, 'bridge');

    // ------------------------------------------------------------------------
    // Trecho 5: 185..271 m — Praça dos reservatórios (antes 86 m estéreis → agora <= 18 m!)
    // ------------------------------------------------------------------------
    add(185, 271);
    const rail2Side = proc && nextRand() > 0.5 ? 1 : -1;
    hazard(
      'grind_rail',
      196,
      rail2Side > 0 ? 2.9 : -3.8,
      rail2Side > 0 ? 3.8 : -2.9,
      10,
      0,
      'rail_glow',
      0.85,
    );
    coin(196, rail2Side * 3.35, 1.3);

    if (variant & 4 || proc) {
      const h2Side = -rail2Side;
      hazard('hurdle', 202, ...this.sideBounds(h2Side, 1.1), 0.8, 0, 'arrows_up');
    }

    const tank1S = proc ? 215 + Math.round(nextRand() * 6) : 218;
    const tank1Side = proc && nextRand() > 0.5 ? -this.highSide : this.highSide;
    hazard('tank', tank1S, ...this.sideBounds(tank1Side, 0.45), 3, 0, 'stripes');
    coin(tank1S, -tank1Side * 2.2, 1.0);

    const bounce3Side = -tank1Side;
    hazard(
      'bounce_awning',
      232,
      bounce3Side > 0 ? 2.3 : -4.6,
      bounce3Side > 0 ? 4.6 : -2.3,
      2.4,
      0,
      'bounce_pad',
      1.75,
    );
    coin(234.5, bounce3Side * 3.45, 2.55, 'flow_orb', false);

    const hurdle2S = proc ? 244 + Math.round(nextRand() * 5) : 246;
    const hurdle2Side = proc && nextRand() > 0.5 ? tank1Side : -tank1Side;
    hazard('hurdle', hurdle2S, ...this.sideBounds(hurdle2Side, 0.75), 0.8, 0, 'arrows_up');

    const zip2Center = proc ? (nextRand() > 0.5 ? 2.8 : -2.8) : -2.85;
    hazard('zip_cable', 259, zip2Center - 0.55, zip2Center + 0.55, 9, 0.9, 'zip_line', 2.2);
    coin(259, zip2Center, 2.1);

    // ------------------------------------------------------------------------
    // Trecho 6: 271..360 m — Rampa de salto longo + reservatório final + chegada
    // ------------------------------------------------------------------------
    add(271, 281, -EDGE, 1);
    add(271, 281, 1, EDGE, 0, 1.6, 'ramp');
    art(278.5, 3.3, 1.35, 2.6, 5, 'ramp_cue');
    coin(281, 3.3, 2.7, 'flow_orb', false);

    add(285, 297, -EDGE, 1, 0, 0, 'bridge');
    add(290, 301, 1, EDGE);
    add(301, LENGTH);

    const rail3Side = proc && nextRand() > 0.5 ? 1 : -1;
    hazard(
      'grind_rail',
      311,
      rail3Side > 0 ? 2.8 : -3.8,
      rail3Side > 0 ? 3.8 : -2.8,
      9,
      0,
      'rail_glow',
      0.85,
    );
    hazard(
      'bounce_awning',
      311,
      rail3Side > 0 ? -4.6 : 2.4,
      rail3Side > 0 ? -2.4 : 4.6,
      2.4,
      0,
      'bounce_pad',
      1.75,
    );
    coin(311, rail3Side * 3.3, 1.35);

    const tank2S = proc ? 325 + Math.round(nextRand() * 6) : 328;
    const tank2Side = proc && nextRand() > 0.5 ? this.highSide : -this.highSide;
    hazard('tank', tank2S, ...this.sideBounds(tank2Side, 0.4), 2, 0, 'stripes');
    coin(tank2S, -tank2Side * 2.1, 1.0);

    if (variant & 8 || proc) {
      const endVaultX = proc ? (Math.floor(nextRand() * 3) - 1) * 1.8 : 0;
      hazard('vault', 345, endVaultX - 1.6, endVaultX + 1.6, 1.6, 0, 'arrows_up');
      coin(345, endVaultX, 1.75, 'flow_orb', false);
    } else {
      // Mesmo no variant 0 sem vault central, garante elemento interativo <= 25 m antes do arco!
      hazard('grind_rail', 345, 3.6, 4.5, 8, 0, 'rail_glow', 0.85);
      coin(345, 4.05, 1.35, 'flow_orb', false);
    }

    // Os dois lados avançam 0,8 m além do centro. Ambos têm left < 0.
    this.isBridgeLeft = bridge1Side < 0;
  }

  private sideBounds(side: number, start: number): [number, number] {
    return side > 0 ? [start, EDGE] : [-EDGE, -start];
  }

  /**
   * Consulta a altura do piso em `(x, s)` abaixo de `ceiling`.
   * Zero sobreposição lateral (`±0.12 m` removido): as bordas são exatas.
   */
  floor(x: number, s: number, ceiling: number): number {
    let best = -Infinity;
    for (let i = 0; i < this.roofs.length; i++) {
      const r = this.roofs[i]!;
      if (s < r.from || s >= r.to || x < r.left || x > r.right) continue;
      if (r.kind === 'ramp' && (r.left === 0 || r.left === 1) && x <= r.left) continue;
      const y = height(r, s);
      if (y <= ceiling && y > best) best = y;
    }
    return best;
  }
}

export const courses: readonly AraraCourse[] = Array.from(
  { length: 16 },
  (_, i) => new AraraCourse(i, 0),
);

const PROCEDURAL_POOL_SIZE = 64;
const proceduralCourses: readonly AraraCourse[] = Array.from(
  { length: PROCEDURAL_POOL_SIZE },
  (_, idx) => new AraraCourse(idx % 16, idx + 1),
);

export function courseAt(seed: number, lap: number): AraraCourse {
  if (lap <= 0) return courses[0]!;
  const hash = Math.imul(seed ^ Math.imul(lap, 0x9e3779b9), 0x85ebca6b);
  const idx = ((hash ^ (hash >>> 16)) >>> 0) % PROCEDURAL_POOL_SIZE;
  return proceduralCourses[idx]!;
}
