import * as T from 'three';
import { type Batch, chalk, ink, random, red, sun, teal, SLOPE, type V } from './arara-mesh';
import { center, WALL } from '../modes/parkour/arara-course';

const paints = [0xff9659, 0xffcc58, 0x38c5cb, 0xfb7968, 0xffe2aa, 0x68b4e4, 0xf78d50, 0xffe6bf];
const flags = [teal, red, 0xffb800, 0xff4394, chalk, 0x388ef2];

function palm(b: Batch, x: number, y: number, s: number, h: number) {
  const side = x < 0 ? 1 : -1;
  const top: V = [x + side * 0.6, y + h, s];
  b.pole([x, y, s], top, 0.23, 0x895347, 0.12);
  for (let i = 0; i < 10; i++) {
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
      const color = k > 0 ? 0x93d333 : 0x268558;
      b.quad(top, pt(0.48, k * 0.35), pt(0.87, k * 0.18), pt(1, 0), color);
      for (let j = 0; j < 5; j++)
        b.quad(
          pt(0.2 + j * 0.13, 0),
          pt(0.3 + j * 0.13, 0),
          pt(0.5 + j * 0.12, k * 0.42),
          pt(0.5 + j * 0.12, k * 0.42),
          color,
        );
    }
  }
}

function garden(b: Batch, x: number, y: number, s: number) {
  b.box(x, y + 0.29, s, 0.88, 0.58, 2, 0xba6042);
  b.box(x, y + 0.54, s, 0.95, 0.17, 2.08, 0xec8651);
  for (let i = 0; i < 10; i++) {
    const z = s - 0.84 + i * 0.18;
    b.pole(
      [x, y + 0.55, z],
      [x + 0.53 * Math.sin(i * 5), y + 1.3 + 0.45 * Math.cos(i * 3), z + 0.42 * Math.cos(i)],
      0.29,
      i % 2 ? 0x57ab36 : 0x9dce37,
      0,
      4,
    );
    if (i % 3 === 0) b.box(x, y + 1.1, z, 0.22, 0.24, 0.24, 0xff3964);
  }
}

// Bairros em três planos. As casas próximas têm portas, toldos e varandas
// modeladas. As encostas ao fundo só precisam da silhueta e das janelas.
export function street(b: Batch, start: number) {
  const rng = random(start + 77);
  for (const k of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      const z = start + rng() * 30,
        x = k * (14 + rng() * 27),
        y = -12 + rng() * 15;
      const w = 3.6 + rng() * 5;
      b.layer('facade');
      b.box(x, y - 9, z, w, 18, 4.5, paints[Math.floor(rng() * paints.length)]!);
      b.box(x, y, z, w + 0.35, 0.28, 4.8, 0xfa8e57);
      b.layer('trim');
      for (let m = 0; m < 3; m++) {
        const cx = x + w * (m - 1) * 0.3,
          face = z - 2.33;
        b.quad(
          [cx - 0.465, y - 1.83, face],
          [cx + 0.465, y - 1.83, face],
          [cx + 0.465, y - 0.61, face],
          [cx - 0.465, y - 0.61, face],
          0x29518b,
        );
      }
      if (i % 4 === 0) b.box(x, y + 0.59, z, 1.25, 1.15, 1.2, 0x5785bc);
    }
    for (let i = 0; i < 4; i++) {
      const n = (start / 30) * 4 + i,
        z = start + i * 7.5 + 3.75;
      const market = k < 0 && z > 55 && z < 94;
      const scenic = (k < 0 && z > 92 && z < 118) || (k > 0 && z > 46 && z < 113) || (n % 6 < 2 && !market);
      const edge = scenic ? 9.3 : 6.4 + rng() * 1.4;
      const x = k * (edge + 3);
      const y = scenic ? -3 - rng() * 5 : market ? 5 : 1 + rng() * 7;
      const paint = paints[(n * 3 + (k + 1)) % paints.length]!;
      const trim = flags[n % flags.length]!;
      b.layer('solid');
      b.box(x, y - 9, z, 6, 18, 7.15, paint);
      b.box(x, y, z, 6.3, 0.26, 7.43, chalk);
      b.box(x, y + 0.27, z, 6.14, 0.3, 7.35, 0xf17546);
      for (let f = 0; f < 3; f++) {
        b.layer('facade');
        const fy = y - 1.6 - f * 3;
        for (let j = 0; j < 3; j++) {
          const p = z - 2.15 + j * 2.15;
          b.box(edge * k, fy, p, 0.16, 1.6, 1.37, chalk);
          const glass = (edge - 0.17) * k;
          b.quad(
            [glass, fy - 0.705, p - 0.56],
            [glass, fy + 0.705, p - 0.56],
            [glass, fy + 0.705, p + 0.56],
            [glass, fy - 0.705, p + 0.56],
            0x223958,
          );
          b.layer('trim');
          b.box((edge - 0.19) * k, fy + 0.22, p, 0.08, 0.95, 0.07, 0x55bbd1);
          b.layer('facade');
          const cx = x + (j - 1) * 1.92,
            pane = z - 3.66;
          b.quad(
            [cx - 0.55, fy - 0.765, pane],
            [cx + 0.55, fy - 0.765, pane],
            [cx + 0.55, fy + 0.765, pane],
            [cx - 0.55, fy + 0.765, pane],
            0x223958,
          );
          b.box(x + (j - 1) * 1.92, fy - 0.79, z - 3.66, 1.4, 0.13, 0.2, chalk);
        }
        if (scenic || f === 2) continue;
        b.box((edge - 0.37) * k, fy - 0.93, z, 1.15, 0.2, 6.6, chalk);
        b.layer('trim');
        b.box((edge - 0.91) * k, fy, z, 0.09, 0.11, 6.6, ink);
        for (let j = -5; j <= 5; j++)
          b.box((edge - 0.89) * k, fy - 0.5, z + j * 0.64, 0.05, 1, 0.055, ink);
        if (n % 2 === 1)
          for (let j = 0; j < 4; j++)
            b.box(
              (edge - 0.97) * k,
              fy - 0.41,
              z - 2 + j,
              0.06,
              0.76 + rng() * 0.63,
              0.72,
              flags[(n + j) % 6]!,
            );
      }
      b.layer('solid');
      if (market || (!scenic && n % 3 === 0)) {
        const high = market ? 1.4 : 3.5;
        for (let j = 0; j < 12; j++) {
          const a = z - 3 + j * 0.5,
            c = j % 2 ? chalk : trim;
          b.quad(
            [edge * k, high + 0.76, a],
            [edge * k, high + 0.76, a + 0.5],
            [(edge - 2.05) * k, high, a + 0.5],
            [(edge - 2.05) * k, high, a],
            c,
          );
          b.box((edge - 2.05) * k, high - 0.15, a + 0.25, 0.05, 0.33, 0.5, c);
        }
      }
      if (n % 3 === 1 || scenic) palm(b, k * (edge + 0.4), y, z, 4 + rng() * 4);
      b.layer('trim');
      if (!scenic && n % 2 === 0) garden(b, k * 6, market ? -1.6 : 0, z);
      b.layer('solid');
    }
  }
}

// Trilhos e pilares deixam o vazio legível por baixo da ponte do mercado.
export function viaduct(b: Batch) {
  // Penas alongadas na direção do impulso. A última termina no limite da janela.
  for(let j=0;j<5;j++) {
    const s=WALL.open + j*(WALL.close-WALL.open)/5;
    const wing: V=[5.59,1.55,s], tip: V=[5.59,3.7-j*0.26,s+0.88];
    b.quad(wing,[5.59,1.9,s+0.7],tip,[5.59,3.25-j*0.26,s+0.22],j%2===0?sun:chalk);
  }
  for (const sign of [-1,1]) {
    const x=5.56;
    b.quad([x,5.6,81],[x,4.3,81+sign*1.3],[x,3.76,81+sign*1.3],[x,5.06,81],chalk);
  }
  for(let i=0;i<3;i++){
    const z=71+i*4;
    b.box(-6.18,-1.26,z,1.1,0.65,2.5,0xce652d);
    for(let j=0;j<6;j++){
      const s=z-0.94+j*0.38;
      b.pole([-6.12,-0.91,s],[-6.12,-0.65,s],0.22,j%2?sun:0xe65428,0.14,6);
    }
  }
  b.box(0, -6.9, 79, 72, 0.9, 3.2, 0xcc7958);
  for (let k = -3; k <= 3; k++) b.box(k * 9, -12, 79, 1.5, 11, 2.4, 0xad6951);
  for (const z of [78, 80]) b.box(0, -6.38, z, 72, 0.18, 0.13, ink);
}

export function train(b: Batch) {
  for (let j = -2; j <= 2; j++) {
    const x = j * 7.4;
    b.box(x, 1.21, 0, 7.18, 2.32, 2.55, sun);
    b.box(x, 2.44, 0, 7.12, 0.22, 2.5, chalk);
    b.box(x, 0.25, 0, 7.25, 0.38, 2.57, ink);
    for (let k = -3; k <= 3; k++) b.box(x + k * 0.94, 1.52, 0, 0.79, 0.78, 2.58, 0x17365c);
  }
}

export function tower(b: Batch, s: number, k: number) {
  const x = (s===106 ? 6.95 : 7.56) * k;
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
  if(s===106) {
    b.quad([x,10.7,s],[x+2,10.32,s],[x+1.1,10.14,s],[x,9.86,s],teal);
    for(const side of [-1,1]) b.quad([x,5.42,s-2.29],[x+side*0.95,6.85,s-2.29],
      [x+side*0.44,6.85,s-2.29],[x,6.13,s-2.29],ink);
  }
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
