import { FIXED_TIMESTEP_SEC } from '../../core/contracts';
import { ABYSS_LEFT, ABYSS_RIGHT, AraraCourse, EDGE, clamp } from './arara-course';
import type { Athlete } from './arara-race';

/** Trecho descartável de M0. Distâncias locais em metros, sem mudar o diretor de zonas. */
export const DROP_S = 179;
export const LANDING_MIN_S = 188;
export const LANDING_MAX_S = 199;
export const TARGET_X = 3.08;
export const LANDING_RADIUS = 1.62;
export const RAIL_START = 212;
export const RAIL_END = 244;
export const RAIL_HEIGHT = 1.74;
export const LINE_END = 278;

export type Landing = 'pending' | 'safe' | 'clean' | 'missed';

function makeCourse(): AraraCourse {
  const c = new AraraCourse();
  // Não tocar em courses[0] nem no pool procedural. Uma única passarela,
  // um único corrimão e nenhuma colisão letal no trecho sob teste.
  c.roofs.splice(c.roofs.findIndex(r => r.from === 106));
  const kept = c.hazards.filter(h => h.s < 106 && h.kind !== 'grind_rail' && h.kind !== 'zip_cable');
  c.hazards.splice(0, c.hazards.length, ...kept);
  const pickups = c.collectibles.filter(p =>
    p.s < 95 && !(p.s >= 32 && p.s < 42 && p.x < 0));
  c.collectibles.splice(0, c.collectibles.length, ...pickups);
  const murals = c.streetArt.filter(mark => mark.kind === 'wall_kick_target');
  c.streetArt.splice(0, c.streetArt.length, ...murals);

  c.roofs.push(
    // Rede contínua entre as rotas. O erro custa o impulso, nunca a tentativa.
    { from: 53, to: 65, left: ABYSS_LEFT, right: ABYSS_RIGHT, startY: -1.6, endY: -3.1, kind: 'awning' },
    { from: 65, to: 92, left: ABYSS_LEFT, right: ABYSS_RIGHT, startY: -3.1, endY: -3.1, kind: 'awning' },
    { from: 92, to: 106, left: ABYSS_LEFT, right: ABYSS_RIGHT, startY: -3.1, endY: 0, kind: 'awning' },
    { from: 106, to: 165, left: -EDGE, right: EDGE, startY: 0, endY: 0, kind: 'roof' },
    { from: 165, to: DROP_S, left: -EDGE, right: 0, startY: 0, endY: 0, kind: 'roof' },
    { from: 165, to: DROP_S, left: 0, right: EDGE, startY: 0, endY: 1.8, kind: 'ramp' },
    { from: DROP_S, to: 208, left: -EDGE, right: EDGE, startY: 0, endY: 0, kind: 'bridge' },
    { from: 208, to: 250, left: -EDGE, right: EDGE, startY: 0, endY: 0, kind: 'bridge' },
    { from: 250, to: 337, left: -EDGE, right: EDGE, startY: 0, endY: 0, kind: 'roof' },
  );
  c.hazards.push(
    { kind: 'vault', s: 115, left: 1.65, right: 4.65, depth: 1.6, y: 0, cue: 'arrows_up' },
    { kind: 'bounce_awning', s: 135, left: -4.5, right: -2, depth: 2.4, y: 0, cue: 'bounce_pad' },
    { kind: 'vault', s: 158, left: 1.7, right: 4.5, depth: 1.6, y: 0, cue: 'arrows_up' },
    { kind: 'grind_rail', s: (RAIL_START + RAIL_END) / 2, left: TARGET_X - 0.57,
      right: TARGET_X + 0.57, depth: RAIL_END - RAIL_START, y: 0, elevationTop: RAIL_HEIGHT, cue: 'rail_glow' },
  );
  const coin = (s: number, x: number, y = 0.93, orb = false) => {
    c.collectibles.push({ kind: orb ? 'flow_orb' : 'coin', x, y, s, value: orb ? 5 : 1, isBreadcrumb: !orb });
  };
  for (let i = 0; i < 4; i++) {
    coin(28 + i * 4, -0.85 - 0.5 * i);
    coin(103 + i * 4, TARGET_X, 1.25 + 0.19 * i);
    coin(127 + i * 3.6, -3.18, 1.4 + Math.sin(i * 0.82) * 1.48);
    coin(164 + i * 4, TARGET_X, 0.9 + 0.49 * i);
    coin(182 + i * 3, TARGET_X, 4.45 - i * 0.61);
    coin(258 + i * 3.2, 0, 1.22 + Math.sin(i * Math.PI / 3) * 0.89);
  }
  for (let i = 0; i < 9; i++) {
    coin(213 + i * 3.7, TARGET_X, RAIL_HEIGHT + 1, i === 8);
    coin(207 + i * 5.2, -2.27 + Math.sin(i * 0.73) * 1.6);
  }
  for (let i = 0; i < 10; i++) coin(158 + i * 4.5, -2.44 + Math.sin(i * 0.8) * 0.68);
  coin(137, -3.1, 3.34, true);
  return c;
}

/**
 * O mesmo corpo e a mesma ComboChain atravessam o drop. Esta regra existe
 * somente quando a partida isolada cria uma linha. Nada é salvo entre tentativas.
 */
export class M0bLine {
  readonly course = makeCourse();
  readonly railEnd = RAIL_END;
  readonly railHeight = RAIL_HEIGHT;
  ticks = 0;
  onBoard = false;
  finished = false;
  landing: Landing = 'pending';
  launchS = 0;
  entrySpeed = 0;
  entryBank = 0;
  entryPending = 0;
  entryLinks = 0;
  landingX = 0;
  landingS = 0;
  landingSpeed = 0;
  ollieS = 0;
  grindS = 0;
  grindMeters = 0;
  route: 'market' | 'mural' | 'net' = 'market';
  firstError = '';
  private keepChain = false;
  private loaded = false;
  private grinding = false;

  get elapsed(): number { return this.ticks * FIXED_TIMESTEP_SEC; }
  get charged(): boolean { return this.keepChain || this.loaded; }

  reset(): void {
    this.ticks = 0;
    this.onBoard = this.finished = this.keepChain = this.loaded = this.grinding = false;
    this.landing = 'pending';
    this.launchS = this.entrySpeed = this.entryBank = this.entryPending = this.entryLinks = 0;
    this.landingX = this.landingS = this.landingSpeed = 0;
    this.ollieS = this.grindS = this.grindMeters = 0;
    this.route = 'market';
    this.firstError = '';
  }

  launch(a: Athlete): number {
    this.launchS = a.distance;
    // A claraboia anterior pode acrescentar velocidade ao próprio salto.
    return 2.5 + clamp(a.boost, 0, 3) * 0.52;
  }

  beforeContact(a: Athlete): void {
    if (a.motion === 'wall') this.route = 'mural';
    if (a.local > 53 && a.local < 100 && a.y < -2.13) this.route = 'net';
    if (!this.onBoard && a.distance >= DROP_S) {
      this.onBoard = true;
      this.entrySpeed = a.speed;
      this.entryBank = a.combo.flowScore;
      this.entryPending = a.combo.pendingFlow;
      this.entryLinks = a.combo.chainCount;
    }
    // Quem vem por baixo contorna o pé do corrimão sem bater em um
    // suporte invisível. O centro e toda a linha esquerda seguem livres.
    if (this.onBoard && !this.grinding && a.distance >= RAIL_START - 4 &&
        a.distance < RAIL_END && a.y < RAIL_HEIGHT - 0.32 && a.x > TARGET_X - 1.04) {
      const edge = TARGET_X - 1.04;
      const end = edge + Math.max(0, RAIL_START - a.distance) * 0.78;
      if (!this.loaded || a.vy <= 0) {
        a.x = Math.min(a.x, end);
        a.vx = Math.min(0, a.vx);
        a.controls.target = Math.min(a.controls.target, end);
      }
    }
  }

  ollie(a: Athlete): number {
    this.ollieS = a.distance;
    this.loaded = this.keepChain && a.speed >= 16 && a.distance <= RAIL_START;
    this.keepChain = false;
    // A curva da parábola decide se o trilho pode ser alcançado. Na linha
    // baixa a altura máxima é 1,14 m. Com impulso, passa de 2,4 m.
    return this.loaded ? 12.9 + clamp(a.speed - 16, 0, 4) * 0.41 : 8.8;
  }

  canGrind(a: Athlete): boolean {
    return this.loaded && !this.grindS && a.motion === 'jump' && a.vy <= 0 &&
      a.y >= RAIL_HEIGHT - 0.33 && a.y <= RAIL_HEIGHT + 0.16;
  }

  lockRail(a: Athlete): void {
    this.loaded = false;
    this.grinding = true;
    this.grindS = a.distance;
  }

  /** -1 mantém a sequência aberta, +1 confirma o pouso, 0 segue a regra comum. */
  settle(a: Athlete): -1 | 0 | 1 {
    if (!this.firstError && a.stumble > 0) this.firstError = 'tropeço';
    if (!this.onBoard) return 0;
    if (this.grinding) {
      this.grindMeters = Math.min(a.distance, RAIL_END) - this.grindS;
      this.grinding = a.motion === 'grind';
    }
    if (this.landing === 'pending' && a.grounded) {
      this.landingX = a.x;
      this.landingS = a.distance;
      this.landingSpeed = a.speed;
      if (this.launchS && a.distance >= LANDING_MIN_S && a.distance <= LANDING_MAX_S &&
          Math.abs(a.x - TARGET_X) <= LANDING_RADIUS && this.entryPending > 0 && a.speed >= 16) {
        this.landing = 'clean';
        this.keepChain = true;
        a.combo.addLink('Pouso no skate', 95, a.onBeat);
        a.boost = Math.max(a.boost, this.entrySpeed - 14);
        a.boostLeft = Math.max(a.boostLeft, 2.05);
        a.lastMove = 'Pouso no skate';
        a.signal('boost');
      } else if (this.launchS || (a.x > 0.02 && a.distance > DROP_S + 1)) {
        this.landing = 'missed';
        if (!this.firstError) this.firstError = 'pouso';
        a.combo.bail('stumble');
        a.stumble = 0.38;
        a.boost = -1.65;
        a.boostLeft = 0.9;
        a.signal('stumble');
      } else {
        this.landing = 'safe';
      }
    }
    if (this.loaded && a.grounded) {
      this.loaded = false;
      if (!this.firstError) this.firstError = 'corrimão';
    }
    if (a.distance >= LINE_END && a.grounded) {
      this.finished = true;
      return 1;
    }
    if (this.keepChain) {
      if (a.distance < RAIL_START) return -1;
      this.keepChain = false;
      return 1;
    }
    return 0;
  }
}
