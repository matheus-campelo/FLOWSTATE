// Coordenadas da corrida em metros. O render usa -s como Z e rebasa por volta.
export const LENGTH = 360;
export const EDGE = 5.6;
export const WALL_X = 5.15;
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// Metros no referencial da pista, inclusive tampas, aros e postes.
export const BODY = 0.25;
export const HURDLE = { cap: 0.02, lip: 0.025, top: 1.045 };
export const BEAM = { bottom: 1.21, top: 2.235, post: 0.07, halfDepth: 0.11, lip: 0.025 };
export const SKYLIGHT = { rim: 0.04, reach: 0.6, top: 0.975 };
export const TANK = { hoop: 0.04, top: 3.88 };
export const WALL = { start: 64, end: 69, minX: 3.05, open: 79, close: 83.5 };
export const launches = [
  { lip: 178.7, left: 0, land: 185, power: 12.3, name: 'Salto alto' },
  { lip: 280.8, left: 1, land: 292, power: 14.5, name: 'Salto longo' },
] as const;
export function launchStart(lip: number, speed: number) {
  return lip - clamp(speed * 0.12, 1.5, 2.4);
}
// A borda pintada usa Float32. Na segunda rampa, meia unidade da
// última casa representa cerca de 15 micrômetros.
export function inLaunch(s: number, lip: number, speed: number) {
  return s >= launchStart(lip, speed) - 0.00002 && s < lip;
}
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

export type PropKind = 'vault' | 'awning' | 'pipe' | 'tank' | 'hurdle';
export interface Hazard {
  kind: PropKind;
  s: number;
  left: number;
  right: number;
  depth: number;
  y: number;
}

export class AraraCourse {
  readonly roofs: Roof[] = [];
  readonly hazards: Hazard[] = [];
  readonly highSide: number;
  constructor(readonly variant = 0) {
    const add = (
      from: number,
      to: number,
      left = -EDGE,
      right = EDGE,
      startY = 0,
      endY = startY,
      kind: Roof['kind'] = 'roof',
    ) => this.roofs.push({ from, to, left, right, startY, endY, kind });
    const hazard = (kind: PropKind, s: number, left: number, right: number, depth: number, y = 0) =>
      this.hazards.push({ kind, s, left, right, depth: kind === 'tank' ? right-left : depth, y });
    this.highSide = variant & 1 ? -1 : 1;
    add(0, 53);
    hazard('vault', 21, -1.4, 1.4, 1.6);
    add(53, 65, -EDGE, 1.45, 0, -1.6, 'market');
    add(53, 65, 1.45, EDGE, 0, 1.35, 'ramp');
    add(65, 92, -EDGE, 0.65, -1.6, -1.6, 'market');
    add(65, 92, 0.65, EDGE, -3.1, -3.1, 'awning');
    hazard('awning', 79, -EDGE, -1.1, 1.7, -1.6);
    add(92, 106, -EDGE, 0.65, -1.6, 0, 'market');
    add(92, 106, 0.65, EDGE, -3.1, 0, 'awning');
    add(89, 106, 2.15, EDGE, 0.7, 0, 'bridge');
    add(106, 131);
    add(131, 136, ...this.sideBounds(this.highSide, -0.8), 0, 0, 'bridge');
    add(136, 165);
    hazard('hurdle', 145, ...this.sideBounds(-this.highSide, 0.4), 0.65);
    add(165, 179, -EDGE, 0);
    add(165, 179, 0, EDGE, 0, 1.8, 'ramp');
    hazard('pipe', 174, -EDGE, 0, 1.4);
    add(179, 185, -EDGE, 0, 0, 0, 'bridge');
    add(185, 271);
    hazard('tank', 218, ...this.sideBounds(this.highSide, 0.45), 3);
    hazard('hurdle', 246, ...this.sideBounds(-this.highSide, 0.75), 0.8);
    // Três apoios à esquerda, salto pela rampa à direita.
    add(271, 281, -EDGE, 1);
    add(271, 281, 1, EDGE, 0, 1.6, 'ramp');
    add(285, 297, -EDGE, 1, 0, 0, 'bridge');
    add(292, 301, 1, EDGE);
    add(301, LENGTH);
    hazard('tank', 328, ...this.sideBounds(-this.highSide, 0.4), 2);
    if (variant & 2) hazard('pipe', 115, ...this.sideBounds(this.highSide, 0.25), 1.25);
    if (variant & 4) hazard('hurdle', 202, ...this.sideBounds(-this.highSide, 1.1), 0.8);
    if (variant & 8) hazard('vault', 345, -1.6, 1.6, 1.6);
  }

  private sideBounds(side: number, start: number): [number, number] {
    return side > 0 ? [start, EDGE] : [-EDGE, -start];
  }

  // Nunca prender os pés no piso superior ao passar por baixo de uma ponte.
  floor(x: number, s: number, ceiling: number) {
    let best = -Infinity;
    for (let i = 0; i < this.roofs.length; i++) {
      const r = this.roofs[i]!;
      if (s < r.from || s >= r.to || x < r.left || x > r.right) continue;
      const y = height(r, s);
      if (y <= ceiling && y > best) best = y;
    }
    return best;
  }
}

export const courses = Array.from({ length: 16 }, (_, i) => new AraraCourse(i));
export function courseAt(seed: number, lap: number) {
  if (!lap) return courses[0]!;
  const hash = Math.imul(seed ^ Math.imul(lap, 0x9e3779b9), 0x85ebca6b);
  return courses[1 + (((hash ^ (hash >>> 16)) >>> 0) % 15)]!;
}
