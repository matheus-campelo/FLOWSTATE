/**
 * Pista da modalidade Skate — Ladeira & Orla Urbana (360 m, variantes 0..15 + pool procedural).
 *
 * Características:
 * - Zero imports de `three` ou `@capacitor/*` (ADR 0001).
 * - Intro segura de 0..95 m (~5.5–6 s a 17 m/s) livre de obstáculos letais.
 * - Linhas visíveis de Risco × Recompensa (linha baixa segura e viável vs linha elevada
 *   de corrimão/vão com orbs de Flow e moedas colados na borda do abismo).
 * - Halfpipe lateral (`halfpipe_wall`), rampas kicker (`ramp`), corrimões elevados
 *   (`grind_rail`) e obstáculos (`hurdle`, `pipe`) com hitboxes player-favorable.
 */

export const SKATE_LENGTH = 360;
export const SKATE_EDGE = 5.6;
export const SKATE_BITSET_CAPACITY = 128;

export const SKATE_ABYSS_LEFT = 0.4;
export const SKATE_ABYSS_RIGHT = 2.2;

export type SkateDeckKind =
  | 'boardwalk'
  | 'ladeira'
  | 'ramp'
  | 'halfpipe_wall'
  | 'pier_high'
  | 'bridge';

export interface SkateDeck {
  readonly from: number;
  readonly to: number;
  readonly left: number;
  readonly right: number;
  readonly startY: number;
  readonly endY: number;
  readonly kind: SkateDeckKind;
}

export type SkateHazardKind =
  | 'grind_rail'
  | 'halfpipe_wall'
  | 'ramp'
  | 'hurdle'
  | 'pipe';

export type SkateHazardCue =
  | 'rail_glow'
  | 'chevron_side'
  | 'arrows_up'
  | 'arrows_down';

export interface SkateHazard {
  readonly kind: SkateHazardKind;
  readonly s: number;
  readonly left: number;
  readonly right: number;
  readonly depth: number;
  readonly y: number;
  readonly cue: SkateHazardCue;
  readonly elevationTop: number;
  readonly side?: 'left' | 'right';
}

export interface SkateCollectible {
  readonly kind: 'coin' | 'flow_orb';
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly isBreadcrumb: boolean;
  readonly lineTier: 'safe' | 'risk';
}

export interface SkateRiskRewardZone {
  readonly id: string;
  readonly previewStartS: number;
  readonly startS: number;
  readonly endS: number;
  readonly safeBoundsX: readonly [number, number];
  readonly riskBoundsX: readonly [number, number];
  readonly dropEdgeX: number;
}

export function deckHeight(deck: SkateDeck, s: number): number {
  const span = deck.to - deck.from;
  if (span <= 0) return deck.startY;
  return deck.startY + ((deck.endY - deck.startY) * (s - deck.from)) / span;
}

export class SkateCourse {
  readonly length = SKATE_LENGTH;
  readonly decks: SkateDeck[] = [];
  readonly hazards: SkateHazard[] = [];
  readonly collectibles: SkateCollectible[] = [];
  readonly riskRewardZones: SkateRiskRewardZone[] = [];
  readonly highSide: number;

  constructor(
    readonly variant = 0,
    readonly proceduralSalt = 0,
  ) {
    let rngState = (Math.imul(proceduralSalt + 1, 0x9e3779b9) ^ (variant * 0x85ebca6b)) >>> 0;
    const nextRand = (): number => {
      rngState = (Math.imul(rngState ^ (rngState >>> 15), 0x85ebca6b) + 0x27d4eb2d) >>> 0;
      return rngState / 0x100000000;
    };
    const proc = proceduralSalt > 0;
    this.highSide = variant & 1 ? -1 : 1;

    const addDeck = (
      from: number,
      to: number,
      left = -SKATE_EDGE,
      right = SKATE_EDGE,
      startY = 0,
      endY = startY,
      kind: SkateDeckKind = 'boardwalk',
    ) => {
      this.decks.push({ from, to, left, right, startY, endY, kind });
    };

    const addHazard = (
      kind: SkateHazardKind,
      s: number,
      left: number,
      right: number,
      depth: number,
      y: number,
      cue: SkateHazardCue,
      elevationTop: number,
      side?: 'left' | 'right',
    ) => {
      const h: SkateHazard =
        side !== undefined
          ? { kind, s, left, right, depth, y, cue, elevationTop, side }
          : { kind, s, left, right, depth, y, cue, elevationTop };
      this.hazards.push(h);
    };

    const addCoin = (
      s: number,
      x: number,
      y: number,
      kind: 'coin' | 'flow_orb' = 'coin',
      lineTier: 'safe' | 'risk' = 'safe',
      isBreadcrumb = true,
    ) => {
      this.collectibles.push({
        kind,
        s,
        x,
        y,
        value: kind === 'flow_orb' ? 5 : 1,
        isBreadcrumb,
        lineTier,
      });
    };

    // ------------------------------------------------------------------------
    // Trecho 1 (0..100 m): Ladeira de Entrada & Ambientação Segura (5–8 s)
    // ------------------------------------------------------------------------
    addDeck(0, 112, -SKATE_EDGE, SKATE_EDGE, 0, 0, 'boardwalk');
    addDeck(0, 24, -SKATE_EDGE, SKATE_EDGE, 1.8, 0, 'ladeira');

    // Corrimão elevado de entrada: alvo do lançamento no acerto do QTE "CRASH!"
    const entryRailX = 2.7;
    addHazard(
      'grind_rail',
      15,
      entryRailX - 0.5,
      entryRailX + 0.5,
      22,
      1.85,
      'rail_glow',
      2.6,
    );
    for (let i = 0; i < 4; i++) {
      addCoin(6 + i * 5, entryRailX, 2.95, 'coin', 'risk', true);
    }
    addCoin(25, entryRailX, 3.05, 'flow_orb', 'risk', false);

    // Moedas na rampa segura padrão (destino quando QTE "CRASH!" falha)
    for (let i = 0; i < 4; i++) {
      addCoin(10 + i * 6, 0, 1.9 - i * 0.4, 'coin', 'safe', true);
    }

    // Corrimão baixo de treino (seguro)
    const introRailSide = proc && nextRand() > 0.5 ? 1 : -1;
    const introRailX = introRailSide * 2.9;
    addHazard(
      'grind_rail',
      56,
      introRailX - 0.5,
      introRailX + 0.5,
      12,
      0,
      'rail_glow',
      0.85,
    );
    for (let i = 0; i < 3; i++) {
      addCoin(51 + i * 4, introRailX, 1.35, 'coin', 'safe', true);
    }

    // Rampa kicker segura em s = 78..84 m
    const kickerShift = variant & 2 ? -2.2 : 2.2;
    addDeck(76, 84, kickerShift - 1.5, kickerShift + 1.5, 0, 1.35, 'ramp');
    addHazard(
      'ramp',
      80,
      kickerShift - 1.5,
      kickerShift + 1.5,
      8,
      0,
      'arrows_up',
      1.35,
    );
    addCoin(84, kickerShift, 2.75, 'flow_orb', 'safe', false);

    // ------------------------------------------------------------------------
    // Trecho 2 (100..190 m): Risco × Recompensa 1 — Orla Dividida & Drop Costeiro
    // Linha segura [-5.6, 0.4] vs Linha de risco [2.2, 5.6] na borda do abismo
    // ------------------------------------------------------------------------
    this.riskRewardZones.push({
      id: 'boardwalk_split_1',
      previewStartS: 96,
      startS: 112,
      endS: 172,
      safeBoundsX: [-SKATE_EDGE, SKATE_ABYSS_LEFT],
      riskBoundsX: [SKATE_ABYSS_RIGHT, SKATE_EDGE],
      dropEdgeX: SKATE_ABYSS_RIGHT,
    });

    // Linha baixa segura contínua e viável
    addDeck(112, 172, -SKATE_EDGE, SKATE_ABYSS_LEFT, 0, 0, 'boardwalk');
    const safeHurdleS = proc ? 134 + Math.round(nextRand() * 6) : 136;
    const safeHurdleShift = variant & 4 ? -1.4 : -4.0;
    addHazard(
      'hurdle',
      safeHurdleS,
      safeHurdleShift - 1.3,
      safeHurdleShift + 1.3,
      0.7,
      0,
      'arrows_up',
      1.04,
    );
    for (let i = 0; i < 6; i++) {
      addCoin(118 + i * 8, -2.5, 0.85, 'coin', 'safe', true);
    }
    addCoin(162, -2.5, 1.0, 'flow_orb', 'safe', false);

    // Linha arriscada elevada com corrimão colado na borda do abismo (x = 2.2)
    addDeck(112, 120, SKATE_ABYSS_RIGHT, SKATE_EDGE, 0, 1.2, 'ramp');
    addHazard('ramp', 116, SKATE_ABYSS_RIGHT, SKATE_EDGE, 8, 0, 'arrows_up', 1.2);
    addDeck(120, 166, SKATE_ABYSS_RIGHT, SKATE_EDGE, 1.2, 1.2, 'pier_high');
    addDeck(166, 172, SKATE_ABYSS_RIGHT, SKATE_EDGE, 1.2, 0, 'ramp');

    addHazard(
      'grind_rail',
      140,
      SKATE_ABYSS_RIGHT + 0.15,
      SKATE_ABYSS_RIGHT + 0.95,
      18,
      1.2,
      'rail_glow',
      1.95,
    );
    // Prêmios de alto Flow colados na borda do perigo!
    for (let i = 0; i < 4; i++) {
      addCoin(132 + i * 5, SKATE_ABYSS_RIGHT + 0.55, 2.45, 'coin', 'risk', false);
    }
    addCoin(138, SKATE_ABYSS_RIGHT + 0.35, 2.55, 'flow_orb', 'risk', false);
    addCoin(150, SKATE_ABYSS_RIGHT + 0.35, 2.55, 'flow_orb', 'risk', false);
    addCoin(160, SKATE_ABYSS_RIGHT + 0.55, 2.1, 'flow_orb', 'risk', false);

    // Reencontro da orla
    addDeck(172, 286, -SKATE_EDGE, SKATE_EDGE, 0, 0, 'boardwalk');

    // ------------------------------------------------------------------------
    // Trecho 3 (190..275 m): Halfpipe Bowl & Pórtico da Orla
    // ------------------------------------------------------------------------
    addDeck(198, 236, -SKATE_EDGE, -4.1, 0.3, 1.6, 'halfpipe_wall');
    addDeck(198, 236, 4.1, SKATE_EDGE, 0.3, 1.6, 'halfpipe_wall');
    addHazard('halfpipe_wall', 217, -SKATE_EDGE, -4.1, 38, 0, 'chevron_side', 2.2, 'left');
    addHazard('halfpipe_wall', 217, 4.1, SKATE_EDGE, 38, 0, 'chevron_side', 2.2, 'right');
    addCoin(210, -4.6, 2.1, 'flow_orb', 'risk', false);
    addCoin(224, 4.6, 2.1, 'flow_orb', 'risk', false);

    // Pórtico aéreo (pipe) com rota livre ao lado
    const pipeSide = proc ? (nextRand() > 0.5 ? 1 : -1) : this.highSide;
    addHazard(
      'pipe',
      214,
      pipeSide > 0 ? 0.2 : -3.8,
      pipeSide > 0 ? 3.8 : -0.2,
      1.3,
      0,
      'arrows_down',
      2.24,
    );
    addCoin(214, pipeSide > 0 ? 2.0 : -2.0, 0.45, 'coin', 'safe', true);

    const h2Side = -pipeSide;
    const h2S = proc ? 246 + Math.round(nextRand() * 6) : 248;
    addHazard(
      'hurdle',
      h2S,
      h2Side > 0 ? 0.8 : -4.0,
      h2Side > 0 ? 4.0 : -0.8,
      0.7,
      0,
      'arrows_up',
      1.04,
    );
    addHazard(
      'grind_rail',
      250,
      h2Side > 0 ? -3.4 : 2.4,
      h2Side > 0 ? -2.4 : 3.4,
      12,
      0,
      'rail_glow',
      0.85,
    );
    addCoin(250, h2Side > 0 ? -2.9 : 2.9, 1.35, 'coin', 'safe', true);

    // ------------------------------------------------------------------------
    // Trecho 4 (275..360 m): Risco × Recompensa 2 — Salto do Píer & Corrimão do Pôr-do-Sol
    // ------------------------------------------------------------------------
    this.riskRewardZones.push({
      id: 'sunset_pier_gap_2',
      previewStartS: 274,
      startS: 286,
      endS: 340,
      safeBoundsX: [-SKATE_EDGE, 0.2],
      riskBoundsX: [2.3, SKATE_EDGE],
      dropEdgeX: 2.3,
    });

    // Linha segura contínua
    addDeck(286, 340, -SKATE_EDGE, 0.2, 0, 0, 'boardwalk');
    addHazard('pipe', 312, -SKATE_EDGE, -2.2, 1.3, 0, 'arrows_down', 2.24);
    for (let i = 0; i < 4; i++) {
      addCoin(292 + i * 11, -1.1, 0.85, 'coin', 'safe', true);
    }

    // Linha de risco: rampa kicker -> vão de 5.5 m (< G_max 9.96 m) -> corrimão elevado
    addDeck(286, 294, 2.3, SKATE_EDGE, 0, 1.5, 'ramp');
    addHazard('ramp', 290, 2.3, SKATE_EDGE, 8, 0, 'arrows_up', 1.5);
    // Vão aberto em [294, 299.5] (5.5 m — solvabilidade garantida!)
    addDeck(299.5, 334, 2.3, SKATE_EDGE, 1.1, 1.1, 'pier_high');
    addDeck(334, 340, 2.3, SKATE_EDGE, 1.1, 0, 'ramp');

    addHazard('grind_rail', 316, 2.45, 3.25, 20, 1.1, 'rail_glow', 1.85);
    addCoin(297, 3.2, 2.75, 'flow_orb', 'risk', false);
    for (let i = 0; i < 4; i++) {
      addCoin(308 + i * 5, 2.85, 2.35, 'coin', 'risk', false);
    }
    addCoin(322, 2.6, 2.45, 'flow_orb', 'risk', false);

    // Esplanada final antes do fechamento da volta / portal
    addDeck(340, SKATE_LENGTH, -SKATE_EDGE, SKATE_EDGE, 0, 0, 'boardwalk');
    if (variant & 8 || proc) {
      addHazard('grind_rail', 348, -0.5, 0.5, 8, 0, 'rail_glow', 0.85);
      addCoin(348, 0, 1.4, 'flow_orb', 'safe', false);
    } else {
      addCoin(348, 0, 1.0, 'flow_orb', 'safe', false);
    }
  }

  /** Consulta altura do piso em `(x, s)` abaixo de `ceiling` sem sobreposição. */
  floor(x: number, s: number, ceiling: number): number {
    let best = -Infinity;
    for (let i = 0; i < this.decks.length; i++) {
      const d = this.decks[i]!;
      if (s < d.from || s >= d.to || x < d.left || x > d.right) continue;
      const y = deckHeight(d, s);
      if (y <= ceiling && y > best) {
        best = y;
      }
    }
    return best;
  }

  /** Indica se o ponto `(x, s)` está sobre uma rampa kicker ou subida inclinada. */
  isOnRamp(x: number, s: number, y: number): boolean {
    for (let i = 0; i < this.decks.length; i++) {
      const d = this.decks[i]!;
      if (d.kind !== 'ramp') continue;
      if (s < d.from || s >= d.to || x < d.left || x > d.right) continue;
      const floorY = deckHeight(d, s);
      if (Math.abs(y - floorY) <= 0.45 && d.endY > d.startY) {
        return true;
      }
    }
    return false;
  }
}

export const skateCourses: readonly SkateCourse[] = Array.from(
  { length: 16 },
  (_, i) => new SkateCourse(i, 0),
);

const SKATE_PROCEDURAL_POOL_SIZE = 64;
const skateProceduralCourses: readonly SkateCourse[] = Array.from(
  { length: SKATE_PROCEDURAL_POOL_SIZE },
  (_, idx) => new SkateCourse(idx % 16, idx + 1),
);

export function skateCourseAt(seed: number, lap: number): SkateCourse {
  if (lap <= 0) return skateCourses[0]!;
  const hash = Math.imul(seed ^ Math.imul(lap, 0x9e3779b9), 0x85ebca6b);
  const idx = ((hash ^ (hash >>> 16)) >>> 0) % SKATE_PROCEDURAL_POOL_SIZE;
  return skateProceduralCourses[idx]!;
}
