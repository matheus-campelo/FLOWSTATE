import * as T from 'three';
import { Batch, chalk, ink, random, red, sun, teal, SLOPE, type V } from './arara-mesh';
import { center } from '../modes/parkour/arara-course';

const paints = [
  0xff772c, 0xffb511, 0x00bdb8, 0xff5748, 0xffd795, 0x319def, 0xfa7431, 0xffedbd, 0xff4773,
  0x28c890,
];
const flags = [teal, red, 0xffb800, 0xff4394, chalk, 0x388ef2];
const ridgeColors = [0x4c87b8, 0x3b6e9c, 0x2d5882];

function palm(b: Batch, x: number, y: number, s: number, h: number) {
  const side = x < 0 ? 1 : -1;
  const top: V = [x + side * 0.6, y + h, s];
  b.pole([x, y, s], top, 0.23, 0x895347, 0.12);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a);
    const r = 2.35 + 0.4 * Math.cos(i * 8);
    const pt = (t: number, w: number): V => [
      top[0] + dx * r * t + dz * w,
      top[1] + ((i % 3) + 0.85) * t - 3 * t * t,
      top[2] + dz * r * t - dx * w,
    ];
    for (const k of [-1, 1]) {
      const color = k > 0 ? 0x92cf20 : 0x00713d;
      b.quad(top, pt(0.48, k * 0.5), pt(0.87, k * 0.25), pt(1, 0), color);
      for (let j = 0; j < 4; j++)
        b.quad(
          pt(0.2 + j * 0.15, 0),
          pt(0.32 + j * 0.15, 0),
          pt(0.52 + j * 0.13, k * 0.6),
          pt(0.52 + j * 0.13, k * 0.6),
          color,
        );
    }
  }
}

// Folhas dobradas em torno de uma nervura. O verde frio na face inferior
// separa cada silhueta da fachada, sem um material extra para o contorno.
function foliage(b: Batch, x: number, y: number, s: number, size: number, flowers = false) {
  const root: V = [x, y, s];
  for (let j = 0; j < 11; j++) {
    const a = j * 2.4 + s;
    const dx = Math.cos(a) * size, dz = Math.sin(a) * size;
    const tip: V = [x + dx, y + (0.35 + (j % 5) * 0.26) * size, s + dz];
    const mid: V = [x + dx * 0.43, tip[1] * 0.68 + y * 0.32 + 0.19 * size, s + dz * 0.43];
    for (let k = -1; k <= 1; k += 2) {
      const side: V = [x + 0.57 * dx + k * 0.24 * dz, mid[1] - 0.16 * size,
        s + 0.57 * dz - k * 0.24 * dx];
      const green = k > 0 ? (j % 3 ? 0x90d700 : 0x32b444) : (j % 3 ? 0x008454 : 0x06484a);
      b.quad(root, side, tip, mid, green);
    }
    if (flowers && j % 3 === 1) {
      for (let k = 0; k < 4; k++) {
        const vx = Math.cos(k * 1.57) * size * 0.25;
        const vy = Math.sin(k * 1.57) * size * 0.25;
        const p: V = [tip[0] + vx, tip[1] + vy, tip[2] - 0.05 * size];
        b.quad(tip, [p[0] + vy * 0.52, p[1] - vx * 0.52, p[2]], p,
          [p[0] - vy * 0.51, p[1] + vx * 0.51, p[2]], k % 2 ? 0xff448e : 0xe70061);
      }
    }
  }
}

function vines(b: Batch, x: number, y: number, s: number, k: number) {
  for (let i = 0; i < 5; i++) {
    const z = s - 1.58 + 0.71 * i;
    foliage(b, x, y, z, 0.61, i % 2 === 0);
    for (let j = 0; j < 5 + (i % 3) * 2; j++) {
      const p = z + Math.sin(j * 2 + i) * 0.1;
      const h = y + 0.11 - j * 0.23;
      const u = x - k * (0.32 + Math.sin(j * 1.4) * 0.088);
      const tip: V = [u, h - 0.43, p + 0.12];
      b.quad([u, h, p], [u, h - 0.12, p + 0.24], tip, [u - k * 0.09, h - 0.21, p - 0.12],
        j % 3 === 0 ? 0x015746 : j % 2 === 0 ? 0x14a24d : 0x8acd26);
    }
  }
}

function garden(b: Batch, x: number, y: number, s: number) {
  const side = x < 0 ? -1 : 1;
  b.box(x + side * 0.2, y - 0.15, s, 1.35, 0.36, 2.38, 0x924238);
  b.box(x, y + 0.29, s, 0.88, 0.58, 2, 0xc75732);
  b.box(x, y + 0.43, s, 0.93, 0.08, 2.02, 0x682b37);
  b.box(x, y + 0.54, s, 0.95, 0.17, 2.08, 0xff8d45);
  b.box(x, y + 0.65, s, 0.87, 0.06, 1.92, 0x3b303d);
  foliage(b, x, y + 0.65, s + 0.44, 0.89);
  foliage(b, x, y + 0.65, s - 0.33, 0.71, true);
}

function pergola(b: Batch, x: number, y: number, s: number, width: number, depth: number) {
  const hw = width * 0.45;
  const hd = depth * 0.45;
  for (const kx of [-1, 1]) {
    for (const kz of [-1, 1]) {
      b.pole([x + kx * hw, y, s + kz * hd], [x + kx * hw, y + 2.1, s + kz * hd], 0.08, 0x895347);
    }
  }
  for (let i = -2; i <= 2; i++) {
    b.box(x, y + 2.14, s + i * (hd * 0.45), width * 0.96, 0.1, 0.12, 0xba6042);
  }
  b.box(x, y + 2.24, s, width * 0.82, 0.16, depth * 0.72, 0x57ab36);
}

export function streetArtMural(
  b: Batch,
  x: number,
  y: number,
  s: number,
  facing: 'wallL' | 'wallR' | 'front',
  motif: 'chevron' | 'wing' | 'burst' | 'stripe' = 'wing',
  color = teal,
) {
  b.stencil(x, y, s, 3.6, 2.4, color, facing, motif);
}

/** Silhueta 3D em camadas do Pão de Açúcar, Morro da Urca e cabos do bondinho. */
export function sugarloafParallax(b: Batch, s: number) {
  b.layer('facade');
  b.ridge(
    [
      [32, -8, s + 44],
      [40, 5, s + 42],
      [47, 16, s + 40],
      [52, 20, s + 39],
      [57, 15, s + 40],
      [63, 7, s + 41],
      [71, 10, s + 42],
      [80, -7, s + 44],
    ],
    -16,
    ridgeColors[2]!,
    12,
  );
  b.ridge(
    [
      [-72, -8, s + 34],
      [-56, 8, s + 32],
      [-42, 13, s + 30],
      [-30, 3, s + 31],
      [-22, -8, s + 34],
    ],
    -16,
    ridgeColors[0]!,
    10,
  );
  b.pole([51, 19, s + 39], [69, 9, s + 41], 0.06, ink, 0.06, 4);
}

// Bairros em três planos: fachadas assimétricas vibrantes, lajes equipadas,
// estêncis de arte urbana e encostas 3D em camadas com paralaxe real.
export function street(b: Batch, start: number, variant = 0, trial = false) {
  const rng = random(start + 77 + variant * 131);
  const sectorIdx = Math.floor(start / 30);

  // As peças de tecido instanciadas oscilam em torno desta amarra.
  for (let i = 0; i < 24; i++) {
    const z = 10 + i * 14.5;
    if (z < start || z >= start + 30 || !hasBanner(i, trial)) continue;
    const x = (i % 2 ? 1 : -1) * 5.93;
    const y = 2.8 + (i % 3) * 1.4;
    const post = x + Math.sign(x) * 0.035;
    b.pole([post, -1.9, z + 0.55], [post, y + 0.12, z + 0.55], 0.048, ink, 0.035, 5);
    b.pole([x, y, z + 0.56], [x, y, z - 0.45], 0.037, ink, 0.028, 5);
    b.box(post, y - 0.98, z + 0.55, 0.116, 0.21, 0.116, sun);
  }
  // Encostas 3D ao fundo nos setores abertos para a baía e colinas (fora do passe de sombra).
  b.layer('facade');
  for (const k of [-1, 1]) {
    const baseSlope = -12 + ((sectorIdx + variant) % 3) * 1.6;
    const h1 = 5 + rng() * 7;
    const h2 = 8 + rng() * 8;
    b.ridge(
      [
        [k * 31, baseSlope, start + 2],
        [k * 41, baseSlope + h1, start + 11],
        [k * 49, baseSlope + h2, start + 20],
        [k * 43, baseSlope + 3, start + 29],
      ],
      -18,
      ridgeColors[(sectorIdx + (k > 0 ? 1 : 0)) % ridgeColors.length]!,
      9,
    );
  }
  if (sectorIdx === 4 || (sectorIdx === 7 && !trial)) {
    sugarloafParallax(b, start + 10);
  }

  for (const k of [-1, 1]) {
    // Plano médio/fundo: casario escalonado na encosta da favela.
    for (let i = 0; i < 16; i++) {
      const z = start + rng() * 30;
      const x = k * (14.5 + rng() * 26);
      const y = -11 + rng() * 16;
      const w = 3.2 + rng() * 5.2;
      const d = 3.8 + rng() * 2.4;
      const color = paints[(Math.floor(rng() * paints.length) + variant) % paints.length]!;
      b.layer('facade');
      b.box(x, y - 9, z, w, 18, d, color);
      b.box(x, y, z, w + 0.35, 0.28, d + 0.3, i % 3 === 0 ? 0xf17546 : 0xfa8e57);
      b.layer('trim');
      for (let m = 0; m < 3; m++) {
        const cx = x + w * (m - 1) * 0.29;
        const face = z - d * 0.5 - 0.08;
        b.quad(
          [cx - 0.44, y - 1.83, face],
          [cx + 0.44, y - 1.83, face],
          [cx + 0.44, y - 0.61, face],
          [cx - 0.44, y - 0.61, face],
          0x29518b,
        );
      }
      if (i % 4 === 0) b.waterTank(x + k * 0.4, y + 0.14, z);
      else if (i % 5 === 0) b.box(x, y + 0.59, z, 1.25, 1.15, 1.2, 0x5785bc);
    }

    // Plano próximo: edifícios assimétricos com recuos, toldos, varais, lajes e murais.
    for (let i = 0; i < 4; i++) {
      const n = sectorIdx * 4 + i + variant * 7;
      const z = start + i * 7.5 + 3.75;
      const market = k < 0 && z > 55 && z < 94;
      const lookout = (k > 0 && z > 44 && z < 109) || (k < 0 && z > 39 && z < 52);
      const boardwalk = trial && z >= 166 && z < 260;
      const scenic = boardwalk || lookout || (n % 6 < 2 && !market && z > 26);
      const width = scenic ? 5.8 : 5.4 + ((n + variant) % 3) * 0.75 + rng() * 0.6;
      const depth = 6.2 + ((n * 3 + variant) % 3) * 0.55;
      const edge = scenic ? 9.3 : 6.25 + ((n + variant) % 4) * 0.42 + rng() * 0.5;
      const x = k * (edge + width * 0.5);
      const y = scenic
        ? -3 - rng() * 5
        : market
          ? 5
          : 1.85 + ((n * 3 + variant + k + 1) % 5) * 1.57 + rng() * 1.7;
      const paint = paints[(n * 3 + (k + 1) + variant) % paints.length]!;
      const trim = flags[(n + variant) % flags.length]!;

      b.layer('solid');
      b.box(x, y - 9, z, width, 18, depth, paint);
      b.box(x, y, z, width + 0.3, 0.26, depth + 0.3, chalk);
      b.box(x, y + 0.27, z, width + 0.14, 0.3, depth + 0.2, n % 2 ? 0xf17546 : 0xd6704e);

      // Recuo superior assimétrico ou terraço com pérgola/caixa d'água.
      if (!scenic && n % 2 === 0) {
        const penthouseW = width * 0.58;
        const penthouseD = depth * 0.56;
        const px = x + k * 0.8;
        b.box(px, y + 1.25, z, penthouseW, 1.8, penthouseD, paints[(n + 4) % paints.length]!);
        b.box(px, y + 2.2, z, penthouseW + 0.2, 0.2, penthouseD + 0.2, chalk);
      }

      for (let f = 0; f < 3; f++) {
        b.layer('facade');
        const fy = y - 1.6 - f * 3;
        for (let j = 0; j < 3; j++) {
          const p = z - depth * 0.3 + j * (depth * 0.3);
          b.box(edge * k, fy, p, 0.16, 1.6, 1.32, chalk);
          const glass = (edge - 0.17) * k;
          b.quad(
            [glass, fy - 0.705, p - 0.54],
            [glass, fy + 0.705, p - 0.54],
            [glass, fy + 0.705, p + 0.54],
            [glass, fy - 0.705, p + 0.54],
            0x223958,
          );
          b.layer('trim');
          b.box((edge - 0.19) * k, fy + 0.22, p, 0.08, 0.95, 0.07, 0x55bbd1);
          b.layer('facade');
          const cx = x + (j - 1) * (width * 0.31);
          const pane = z - depth * 0.5 - 0.08;
          b.quad(
            [cx - 0.54, fy - 0.765, pane],
            [cx + 0.54, fy - 0.765, pane],
            [cx + 0.54, fy + 0.765, pane],
            [cx - 0.54, fy + 0.765, pane],
            0x223958,
          );
          b.box(cx, fy - 0.79, pane, 1.36, 0.13, 0.2, chalk);
        }
        if (scenic || f === 2) continue;
        b.box((edge - 0.37) * k, fy - 0.93, z, 1.15, 0.2, depth * 0.9, chalk);
        b.layer('trim');
        b.box((edge - 0.91) * k, fy, z, 0.09, 0.11, depth * 0.9, ink);
        for (let j = -4; j <= 4; j++)
          b.box((edge - 0.89) * k, fy - 0.5, z + j * (depth * 0.1), 0.05, 1, 0.055, ink);
        if ((n + f) % 2 === 1)
          for (let j = 0; j < 4; j++)
            b.box(
              (edge - 0.97) * k,
              fy - 0.41,
              z - 1.8 + j * 1.1,
              0.06,
              0.72 + rng() * 0.62,
              0.7,
              flags[(n + j + variant) % 6]!,
            );
      }

      b.layer('trim');
      // Arte de rua / condensadores de AC nas fachadas voltadas para a pista.
      if (!scenic && n % 3 === 2) {
        streetArtMural(
          b,
          edge * k,
          y - 3.2,
          z,
          k < 0 ? 'wallL' : 'wallR',
          n % 2 ? 'wing' : 'chevron',
          trim,
        );
      }
      if (!scenic && n % 2 === 0) {
        b.acUnit((edge - 0.28) * k, y - 1.1, z + 1.6, -k);
      }

      b.layer('solid');
      if (market || (!scenic && (n % 3 === 0 || z < 30))) {
        const high = market ? 1.4 : 3.5;
        for (let j = 0; j < 10; j++) {
          const a = z - 2.75 + j * 0.55;
          const c = j % 2 ? chalk : trim;
          b.quad(
            [edge * k, high + 0.76, a],
            [edge * k, high + 0.76, a + 0.55],
            [(edge - 2.05) * k, high, a + 0.55],
            [(edge - 2.05) * k, high, a],
            c,
          );
          b.box((edge - 2.05) * k, high - 0.15, a + 0.275, 0.05, 0.33, 0.55, c);
        }
      }
      if (n % 3 === 1 || scenic) palm(b, k * (edge + 0.4), y, z, 4.4 + rng() * 4.7);
      b.layer('trim');
      if (!scenic && n % 2 === 0) {
        garden(b, k * 6.05, market ? -1.6 : 0, z);
        vines(b, k * (edge - 0.07), y + 0.49, z + k * 0.8, k);
      } else if (scenic) {
        foliage(b, k * (edge + 1), y + 0.41, z - 1.6, 1.47, true);
      }
      if (!scenic && n % 4 === 1) pergola(b, x - k * 0.6, y + 0.42, z, width * 0.6, depth * 0.6);
      if (!scenic && n % 4 === 3) b.waterTank(x + k * 0.6, y + 0.42, z - 1.1);
      b.layer('solid');
    }
  }
}

// Trilhos e pilares deixam o vazio legível por baixo da ponte do mercado.
export const VIADUCT_S = 84;

export function viaduct(b: Batch) {
  // Os planos abaixo do vão dão profundidade real ao trilho. A rede fica
  // suspensa sobre ele e o embarque do trem permanece legível através dela.
  const s = VIADUCT_S;
  b.layer('solid');
  b.box(0, -6.9, s, 72, 0.9, 3.2, 0xee7440);
  for (const z of [s - 1.38, s + 1.38]) {
    b.box(0, -6.38, z, 72, 0.18, 0.13, ink);
    b.box(0, -6.57, z, 72, 0.14, 0.11, chalk);
  }
  for (let k = -3; k <= 3; k++) {
    const x = k * 9 - 3;
    b.box(x, -13, s, 1.5, 12, 2.4, 0xb45443);
    b.box(x, -8.83, s, 1.63, 0.34, 2.52, chalk);
    b.box(x, -7.64, s, 2.94, 0.64, 2.72, 0xff9955);
    for (const side of [-1, 1]) {
      b.quad([x, -7.15, s - 1.3], [x + side * 4.5, -7.15, s - 1.3],
        [x + side * 2.13, -8.28, s - 1.3], [x, -10.65, s - 1.3], 0xd97d55);
    }
  }
  b.layer('facade');
  for (let i = 0; i < 13; i++) {
    const z = 57 + i * 3.8;
    const h = -15 - (i % 4) * 1.21;
    b.box(0, h - 2, z, 15, 4, 3.91, i % 3 ? 0x277b9d : 0x3e60a6);
    b.box(0.05, h + 0.42, z, 2.4, 0.85, 3.78, 0xca6939);
    b.box(0.05, h + 0.91, z, 2.59, 0.17, 3.94, 0xff9855);
    b.box(0.58, h + 1.18, z - 0.72, 0.77, 0.47, 0.7, 0x3178a1);
    if (i % 2) palm(b, -0.2, h, z, 5.3);
    else foliage(b, 1.66, h, z, 1.85);
  }
  b.layer('solid');
}

export function train(b: Batch) {
  for (let j = -2; j <= 2; j++) {
    const x = j * 7.4;
    b.box(x, 1.21, 0, 7.18, 2.32, 2.55, 0xffad00);
    b.box(x, 2.43, 0, 7.12, 0.22, 2.55, 0xffd42a);
    b.box(x, 2.6, 0, 3.96, 0.16, 1.29, 0xffefbc);
    for (let i = -2; i <= 2; i++) b.box(x + i * 0.59, 2.694, 0, 0.21, 0.034, 0.99, ink);
    b.box(x, 0.25, 0, 7.25, 0.38, 2.57, ink);
    b.box(x, 0.71, 0, 7.19, 0.23, 2.58, 0xff5506);
    for (let k = -3; k <= 3; k++) {
      b.box(x + k * 0.94, 1.58, 0, 0.81, 0.95, 2.6, 0x17365c);
      b.box(x + k * 0.94, 1.93, 0, 0.72, 0.11, 2.61, 0x32b8c5);
    }
  }
}

export function tower(b: Batch, s: number, k: number) {
  const x = 7.56 * k;
  b.box(x, -4.56, s, 4.8, 9, 5, 0xee905c);
  for (const a of [-1, 1])
    for (const m of [-1, 1]) {
      b.pole([x + a * 1.7, 0, s + m * 1.7], [x + a * 1.14, 4.4, s + m * 1.14], 0.125, ink);
      b.pole([x + a * 1.54, 0.26, s + m * 1.54], [x - a * 1.15, 3.86, s + m * 1.15], 0.058, ink);
    }
  b.pole([x, 4, s], [x, 8.4, s], 2.2, red, 2.2, 16);
  b.pole([x, 5.1, s], [x, 7.3, s], 2.23, chalk, 2.23, 16);
  for (const y of [4, 5.1, 7.4, 8.32]) b.pole([x, y, s], [x, y + 0.11, s], 2.31, ink, 2.31, 16);
  b.pole([x, 8.45, s], [x, 9.55, s], 2.48, 0xd74127, 0.22, 16);
  b.pole([x, 9.54, s], [x, 10.7, s], 0.055, ink);
  b.quad([x, 10.69, s], [x + 1.7, 10.48, s], [x + 1.42, 10.09, s], [x, 10.22, s], sun);
  b.pole([x, 3.9, s], [x, 4, s], 2.84, ink, 2.84, 16);
  b.pole([x, 4.72, s], [x, 4.8, s], 2.73, ink, 2.73, 16);
  b.layer('facade');
  for (let j = 0; j < 12; j++) {
    const a = j * Math.PI / 6;
    const px = x + Math.cos(a) * 2.72, pz = s + Math.sin(a) * 2.72;
    b.pole([px, 4, pz], [px, 4.76, pz], 0.04, ink, 0.04, 4);
  }
  for (const j of [-1, 1]) b.box(x + j * 0.33, 4.24, s - 2.83, 0.082, 8.48, 0.08, ink);
  for (let j = 0; j < 17; j++) b.box(x, 0.18 + j * 0.51, s - 2.83, 0.67, 0.054, 0.063, ink);
  foliage(b, x + 0.6, 0, s - 2.04, 1.24);
  foliage(b, x - 0.84, 0, s - 2.28, 1.04, true);
  b.layer('solid');
}

export function pennants(b: Batch, s: number) {
  for (const k of [-1, 1]) b.pole([k * 5.9, 0, s], [k * 5.9, 7, s], 0.065, ink);
  const at = (x: number): V => [x, 5.55 + x * x * 0.04, s];
  for (let i = -10; i < 10; i++) {
    const x = i * 0.59,
      a = at(x),
      z = at(x + 0.59),
      tip = at(x + 0.29);
    tip[1] -= 0.84;
    b.pole(a, z, 0.027, ink, 0.027, 3);
    b.quad(a, z, tip, tip, flags[(i + 10) % 6]!);
  }
}

export function mural(material: T.MeshStandardMaterial) {
  const vertices: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= 32; i++) {
    const s = 54 + i;
    for (let j = 0; j <= 1; j++) {
      vertices.push(center(s) + 5.66, -SLOPE * s - 0.6 + j * 10.6, -s);
      uv.push(i / 32, j);
    }
    const n = i * 2;
    if (i < 32) index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

export interface FlyingMacawsHandle {
  readonly mesh: T.InstancedMesh;
  update(timeSec: number, playerS: number): void;
  dispose(): void;
}

/** Revoada instanciada de araras (1 draw call, zero alocação por quadro). */
export function createFlyingMacaws(material: T.Material, count = 12): FlyingMacawsHandle {
  const b = new Batch(false);
  // Cauda longa, máscara branca e penas primárias em leque.
  b.pole([0, -0.02, -0.21], [0, 0.02, 0.22], 0.067, sun, 0.11, 6);
  b.pole([0, 0.03, 0.13], [0, 0.069, 0.31], 0.106, 0x0054b6, 0.07, 6);
  b.pole([0, 0.04, 0.27], [0, -0.005, 0.39], 0.072, ink, 0.006, 5);
  b.quad([-0.084, 0.03, -0.12], [-0.044, -0.13, -0.79], [0.04, -0.1, -0.74],
    [0.071, 0.05, -0.11], 0x0859bc);
  for (const k of [-1, 1]) {
    b.quad([k * 0.098, 0.06, 0.17], [k * 0.102, 0.109, 0.265],
      [k * 0.095, 0.058, 0.31], [k * 0.095, 0.004, 0.23], chalk);
    b.quad([k * 0.056, 0.03, -0.17], [k * 0.66, 0.209, -0.16],
      [k * 0.51, 0.21, 0.19], [k * 0.058, 0.04, 0.17], 0x0081de);
    for (let j = 0; j < 5; j++) {
      const tip: V = [k * (0.74 + j * 0.071), 0.22 + j * 0.04, -0.38 + j * 0.092];
      b.quad([k * 0.22, 0.089, -0.16 + j * 0.063], tip, tip,
        [k * 0.5, 0.205, -0.136 + j * 0.092], j > 2 ? 0x0066c5 : 0x154192);
    }
    b.quad([k * 0.04, 0, -0.052], [k * 0.47, 0.16, -0.145],
      [k * 0.56, 0.18, 0.079], [k * 0.07, 0.021, 0.143], sun);
  }
  const proto = b.mesh(material);
  const geo = proto.geometry;
  const position = geo.getAttribute('position') as T.BufferAttribute;
  position.setUsage(T.DynamicDrawUsage);
  const base = new Float32Array(position.array);

  const mesh = new T.InstancedMesh(geo, material, count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);

  const phases = new Float32Array(count);
  const baseOffsetsX = new Float32Array(count);
  const baseOffsetsY = new Float32Array(count);
  const baseOffsetsZ = new Float32Array(count);
  const rng = random(903);
  for (let i = 0; i < count; i++) {
    phases[i] = rng() * Math.PI * 2;
    baseOffsetsX[i] = (rng() - 0.5) * 18;
    baseOffsetsY[i] = 4.5 + rng() * 9;
    baseOffsetsZ[i] = 14 + rng() * 48;
  }

  const scratch = new T.Object3D();

  return {
    mesh,
    update(timeSec: number, playerS: number) {
      // Um único leque compartilhado. A dobra ocorre na raiz, sem alterar
      // a envergadura nem aumentar o número de chamadas de desenho.
      const fold = Math.sin(timeSec * 12.8) * 0.46;
      const cos = Math.cos(fold), sin = Math.sin(fold);
      for (let i = 0; i < position.count; i++) {
        const vx = base[3 * i]!, vy = base[3 * i + 1]!;
        if (Math.abs(vx) < 0.15) continue;
        const r = Math.abs(vx) - 0.095;
        position.setXY(i, Math.sign(vx) * (0.095 + r * cos - vy * sin), r * sin + vy * cos);
      }
      position.needsUpdate = true;
      const road = center(playerS + 28);
      for (let i = 0; i < count; i++) {
        const ph = phases[i]!;
        const t = timeSec * 1.6 + ph;
        const x = road + baseOffsetsX[i]! + Math.sin(t * 0.7) * 5.2;
        const y = baseOffsetsY[i]! - (playerS + baseOffsetsZ[i]!) * SLOPE + Math.sin(t * 2.8) * 0.7;
        const z = -(playerS + baseOffsetsZ[i]!) + Math.cos(t * 0.55) * 6;
        if (i === 0) {
          const sweep = timeSec * 0.79;
          scratch.position.set(
            center(playerS + 12) - 8.6 * Math.cos(sweep),
            5.64 - (playerS + 12) * SLOPE + Math.sin(sweep * 2) * 0.68,
            -playerS - 12.5 - Math.cos(sweep * 2) * 3.9,
          );
        } else scratch.position.set(x, y, z);
        scratch.rotation.set(Math.sin(t * 6) * 0.18, Math.cos(t * 0.7) * 0.35, Math.sin(t * 0.7) * 0.24);
        scratch.scale.setScalar(i === 0 ? 0.79 : 1.0 + (i % 3) * 0.18);
        scratch.updateMatrix();
        mesh.setMatrixAt(i, scratch.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
    },
  };
}

export interface CableCarHandle {
  readonly mesh: T.Mesh;
  update(timeSec: number, playerS: number): void;
  dispose(): void;
}

/** Bondinho animado cruzando a vista da baía (1 draw call, zero alocação por quadro). */
export function createCableCar(material: T.Material): CableCarHandle {
  const b = new Batch(false);
  b.box(0, 0, 0, 2.3, 1.35, 1.4, red);
  b.box(0, 0.74, 0, 2.15, 0.18, 1.28, chalk);
  b.box(0, 0.14, 0, 2.34, 0.52, 1.44, 0x223958);
  b.pole([0, 0.82, 0], [0, 1.85, 0], 0.072, ink);
  b.box(0, 1.85, 0, 0.61, 0.15, 0.31, ink);
  for (const q of [-1, 1]) {
    b.box(q * 0.46, 0.14, 0, 0.095, 0.53, 1.48, chalk);
    b.pole([-88, 1.85 + 88 * 6 / 26, q * 0.25],
      [88, 1.85 - 88 * 6 / 26, q * 0.25], 0.046, ink, 0.046, 4);
  }
  const mesh = b.mesh(material);
  mesh.castShadow = false;

  return {
    mesh,
    update(timeSec: number, playerS: number) {
      const cycle = (Math.sin(timeSec * 0.28) + 1) * 0.5;
      const x = 18 + cycle * 26;
      const y = 18 - cycle * 6 - (playerS + 75) * SLOPE;
      const z = -(playerS + 78);
      mesh.position.set(x, y, z);
    },
    dispose() {
      mesh.geometry.dispose();
    },
  };
}

function hasBanner(i: number, trial: boolean) {
  const s = 10 + i * 14.5;
  return !(i % 2 && s >= 50 && s <= 111) && !(trial && s > 165 && s < 285);
}

export interface AnimatedClotheslineHandle {
  readonly mesh: T.InstancedMesh;
  update(timeSec: number, playerS: number): void;
  dispose(): void;
}

/** Varais e flâmulas balançando ao vento (1 draw call, zero alocação por quadro). */
export function createAnimatedClotheslines(
  material: T.Material,
  count = 24,
  trial = false,
): AnimatedClotheslineHandle {
  const b = new Batch(false);
  b.box(0, -0.385, 0, 0.024, 0.77, 0.66, chalk);
  for (const k of [-1, 1]) {
    b.quad([k * 0.016, -0.28, -0.33], [k * 0.016, -0.13, 0.33],
      [k * 0.016, -0.22, 0.33], [k * 0.016, -0.4, -0.33], 0x273655);
    b.box(k * 0.019, -0.642, 0, 0.014, 0.065, 0.66, ink);
  }
  const proto = b.mesh(material);
  const geo = proto.geometry;

  const mesh = new T.InstancedMesh(geo, material, count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);

  const color = new T.Color();
  for (let i = 0; i < count; i++) {
    mesh.setColorAt(i, color.setHex(flags[i % flags.length]!));
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const side = new Int8Array(count);
  const spanS = new Float32Array(count);
  const heightY = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    side[i] = i % 2 === 0 ? -1 : 1;
    spanS[i] = 10 + i * 14.5;
    heightY[i] = 2.8 + (i % 3) * 1.4;
  }

  const scratch = new T.Object3D();

  return {
    mesh,
    update(timeSec: number, playerS: number) {
      const lapBase = Math.floor(playerS / 360) * 360;
      let visible = 0;
      for (let i = 0; i < count; i++) {
        if (!hasBanner(i, trial)) continue;
        let s = lapBase + spanS[i]!;
        if (s < playerS - 12) s += 360;
        if (s > playerS + 72) continue;
        const x = center(s) + side[i]! * 5.93;
        const y = heightY[i]! - s * SLOPE;
        scratch.position.set(x, y, -s);
        scratch.rotation.set(0, 0, Math.sin(timeSec * 4.2 + i * 0.9) * 0.24);
        scratch.scale.set(1, 0.85 + (i % 3) * 0.18, 1);
        scratch.updateMatrix();
        mesh.setMatrixAt(visible++, scratch.matrix);
      }
      mesh.count = visible;
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
    },
  };
}

