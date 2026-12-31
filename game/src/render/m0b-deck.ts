import { EDGE, LAUNCH_MIN } from '../modes/parkour/arara-course';
import {
  DROP_S, LANDING_MIN_S, LANDING_MAX_S, LANDING_RADIUS, LINE_END,
  RAIL_START, RAIL_END, RAIL_HEIGHT, TARGET_X,
} from '../modes/parkour/m0b-line';
import { type Batch, chalk, ink, red, sun, teal, type V } from './arara-mesh';
import { arch } from './arara-roofs';

const tide = 0x036ca9;
const mint = 0x63ffe1;

function paint(b: Batch, x0: number, x1: number, z0: number, z1: number, color: number, y = 0.028) {
  for (let z = z0; z < z1; z += 1.5) {
    const end = Math.min(z + 1.5, z1);
    b.quad([x0, y, z], [x1, y, z], [x1, y, end], [x0, y, end], color);
  }
}

function chevrons(b: Batch, z: number, count: number, color: number) {
  for (let i = 0; i < count; i++) {
    const p = z + i * 2;
    for (const k of [-1, 1]) {
      b.quad([TARGET_X, 0.068, p + 0.58], [TARGET_X + k * 1.13, 0.068, p - 0.14],
        [TARGET_X + k * 1.13, 0.068, p - 0.69], [TARGET_X, 0.068, p], color);
    }
  }
}

// A marca de pouso tem exatamente a extensão da janela física. Balizas
// laterais nas duas pontas permitem entender a profundidade em retrato.
function landing(b: Batch) {
  const left = TARGET_X - LANDING_RADIUS;
  const right = TARGET_X + LANDING_RADIUS;
  const start = LANDING_MIN_S, end = LANDING_MAX_S;
  paint(b, left, right, start, end, tide);
  paint(b, left + 0.12, right - 0.12, start + 0.17, end - 0.17, teal, 0.039);
  for (const z of [start, end]) {
    b.box(5.52, 0.44, z, 0.17, 1.25, 0.17, ink);
    b.box(5.52, 1.15, z, 0.21, 0.32, 0.21, sun);
    b.box(5.52, 1.68, z, 0.14, 0.82, 0.14, mint);
    paint(b, left, right, z, z + 0.17, chalk, 0.055);
  }
  for (const k of [-1, 1]) {
    const x = TARGET_X + k * (LANDING_RADIUS - 0.32);
    paint(b, x - 0.07, x + 0.07, start + 0.17, end - 0.17, mint, 0.048);
    for (let i = 0; i < 6; i++) {
      const z = start + 1 + i * 1.55;
      b.quad([x, 0.056, z], [x + k * 0.45, 0.056, z - 0.6],
        [x + k * 0.45, 0.056, z + 0.1], [x, 0.056, z + 0.7], chalk);
    }
  }
  // Raio que liga a ficha da primeira laje ao solado e ao skate.
  const p = (x: number, z: number): V => [TARGET_X + x, 0.065, start + z];
  b.quad(p(0.65, 9.45), p(-0.91, 4.78), p(-0.13, 4.78), p(0, 5.82), sun);
  const q = (x: number, z: number): V => [TARGET_X + x, 0.071, start + z];
  b.quad(q(-0.14, 5.8), q(0.97, 5.8), q(-0.61, 1.29), q(0.05, 4.88), sun);
  paint(b, left + 0.38, right - 0.38, end, RAIL_START, ink, 0.037);
}

export function dropRail(b: Batch) {
  const x = TARGET_X;
  // Cada segmento acompanha a curva do piso, inclusive o ponto de saída.
  for (let z = RAIL_START; z < RAIL_END; z += 2) {
    b.box(x, 0.14, z + 1, 0.74, 0.28, 2, ink);
    b.box(x, 0.33, z + 1, 0.66, 0.12, 2, 0xf76b21);
    b.box(x, RAIL_HEIGHT - 0.19, z + 1, 0.27, 0.23, 2, ink);
    b.box(x, RAIL_HEIGHT - 0.053, z + 1, 0.32, 0.15, 2, 0x648696);
    b.box(x, RAIL_HEIGHT + 0.019, z + 1, 0.12, 0.028, 2, chalk);
    b.box(x, RAIL_HEIGHT - 0.25, z + 1, 0.284, 0.055, 2, teal);
  }
  for (let z = RAIL_START; z <= RAIL_END; z += 4) {
    b.box(x, 0.9, z, 0.186, 1.32, 0.2, ink);
    b.box(x, 0.59, z, 0.21, 0.28, 0.21, sun);
    b.pole([x, 0.74, z], [x, RAIL_HEIGHT - 0.19, z + (z === RAIL_END ? -0.78 : 0.78)],
      0.083, red, 0.083, 5);
  }
  b.box(x, 1.21, RAIL_START - 0.085, 0.79, 0.79, 0.13, ink);
  b.box(x, 1.21, RAIL_START - 0.17, 0.48, 0.082, 0.026, 0x6e8daa);
}

/** O desenho da pista acende somente quando há altura para o encaixe. */
export function chargedRail(b: Batch) {
  const x = TARGET_X;
  chevrons(b, 201.4, 5, sun);
  for (const k of [-1, 1]) {
    const edge = TARGET_X + k * 1.35;
    paint(b, edge - 0.081, edge + 0.081, LANDING_MAX_S, RAIL_START, mint, 0.071);
  }
  for (let z = RAIL_START; z < RAIL_END; z += 2) {
    b.box(x, RAIL_HEIGHT - 0.04, z + 1, 0.344, 0.191, 2, sun);
    b.box(x, RAIL_HEIGHT + 0.062, z + 1, 0.131, 0.021, 2, chalk);
  }
  b.box(x, 1.21, RAIL_START - 0.2, 0.8, 0.8, 0.04, tide);
  for (const k of [-1, 1]) {
    const z = RAIL_START - 0.25;
    b.quad([x, 1.54, z], [x + k * 0.32, 1.2, z], [x + k * 0.32, 0.96, z],
      [x, 1.29, z], sun);
  }
}

/** Malhas estáticas nos lotes de cidade. Sem nova cena ou passe de render. */
export function trialStreet(b: Batch, s: number) {
  if (s === 150) {
    const y = (z: number) => (z - 165) / (DROP_S - 165) * 1.8;
    for (let z = LAUNCH_MIN; z < DROP_S; z += 1.5) {
      const end = Math.min(z + 1.5, DROP_S);
      for (const x of [0.24, 4.9]) {
        b.quad([x, y(z) + 0.058, z], [x + 0.39, y(z) + 0.058, z],
          [x + 0.39, y(end) + 0.058, end], [x, y(end) + 0.058, end], sun);
      }
    }
    b.box(2.8, 1.79, DROP_S - 0.04, 5.59, 0.19, 0.19, ink);
    b.box(2.8, 1.9, DROP_S - 0.04, 5.59, 0.058, 0.19, sun);
  }
  if (s === 180) landing(b);
  if (s >= 180 && s <= 240) {
    for (let i = 0; i < 10; i++) {
      const z = s + 3 * i;
      for (const k of [-1, 1]) {
        b.box(k * (EDGE + 0.13), 0.12, z, 0.26, 0.27, 3, i % 2 ? teal : tide);
        b.box(k * (EDGE + 0.13), 0.25, z, 0.21, 0.042, 3, chalk);
      }
    }
    for (let i = 0; i < 3; i++) {
      const z = s + 2 + 10 * i;
      const x = -2.34 + Math.sin(z * 0.14) * 1.7;
      b.stencil(x, 0.053, z, 1.94, 3.3, tide, 'floor', 'stripe');
    }
  }
  if (s === 240) {
    for (let i = 0; i < 6; i++) {
      const z = 246 + i * 4;
      for (const k of [-1, 1]) {
        const x = k * 5.76;
        b.pole([x, 0, z], [x - k * 0.62, 3.8, z], 0.093, ink);
        b.quad([x - k * 0.62, 3.79, z], [x, 3.48, z + 2.4],
          [x, 1.19, z + 1.7], [x - k * 0.22, 1.55, z], i % 2 ? teal : sun);
      }
    }
  }
  if (s === 270) arch(b, LINE_END);
}
