import * as T from 'three';
import { Batch, chalk, ink, random, red, sun, teal, type V } from './arara-mesh';
import {
  ABYSS_LEFT,
  ABYSS_RIGHT,
  EDGE,
  height,
  type Hazard,
  type Roof,
  type StreetArtCue,
} from '../modes/parkour/arara-course';

const terracotta = 0xd6704e;
const coral = 0xff5e4d;

function arrow(b: Batch, x: number, y: number, s: number, w: number, up: boolean) {
  const sign = up ? 1 : -1;
  for (const side of [-1, 1]) {
    b.quad(
      [x, y + sign * 0.26, s],
      [x + (side * w) / 2, y - sign * 0.06, s],
      [x + (side * w) / 2, y - sign * 0.27, s],
      [x, y + 0.04, s],
      chalk,
    );
  }
}

export function roof(b: Batch, r: Roof) {
  const rng = random(1345 + r.from);
  const l = r.left,
    h = r.right;
  const tint =
    r.kind === 'market'
      ? 0xe7bb9a
      : r.kind === 'awning'
        ? 0xf59242
        : r.kind === 'ramp'
          ? 0xf8ba61
          : 0xffdfa8;
  const point = (x: number, s: number, offset = 0): V => [x, height(r, s) + offset, s];
  const paint = (x0: number, x1: number, a: number, z: number, c: number, o = 0.012) =>
    b.quad(point(x0, a, o), point(x1, a, o), point(x1, z, o), point(x0, z, o), c);

  for (let a = r.from; a < r.to; a += 2) {
    const z = Math.min(a + 2, r.to);
    const net = r.kind === 'awning' && r.from === 65;
    if (net) {
      // A rede de resgate deixa passar a vista para o viaduto e o trem lá embaixo.
      paint(l, l + 0.25, a, z, teal);
      paint(h - 0.25, h, a, z, teal);
      for (let x = l + 0.15; x < h - 0.04; x += 0.42) paint(x, x + 0.04, a, z, ink);
      for (let t = a; t < z; t += 0.46) paint(l, h, t, t + 0.05, sun);
    } else {
      paint(l, h, a, z, tint, 0);
    }

    for (const side of [l, h]) {
      b.quad(
        point(side, a),
        point(side, z),
        point(side, z, -0.42),
        point(side, a, -0.42),
        terracotta,
        0.7,
      );
      if (!net && r.kind !== 'bridge' && r.kind !== 'market') {
        b.quad(
          point(side, a, -0.42),
          point(side, z, -0.42),
          point(side, z, -10),
          point(side, a, -10),
          0xdd946a,
          0.42,
        );
      }
      if (Math.abs(side) === EDGE) {
        const k = side < 0 ? 1 : -1;
        paint(side, side + k * 0.22, a, z, 0xfff5d3);
        paint(side + k * 0.22, side + k * 0.26, a, z, 0xc18c72);
        paint(side + k * 0.36, side + k * 0.43, a, z, teal);
      }
      // Borda de atenção zebrada ao longo do abismo central (ABYSS_LEFT = 0.9, ABYSS_RIGHT = 2.1).
      if (side === ABYSS_LEFT || side === ABYSS_RIGHT) {
        const inward = side === ABYSS_LEFT ? -1 : 1;
        const stripeCol = (Math.floor(a / 2) & 1) === 0 ? sun : ink;
        paint(
          Math.min(side, side + inward * 0.26),
          Math.max(side, side + inward * 0.26),
          a,
          z,
          stripeCol,
          0.016,
        );
      }
    }

    if (net) continue;
    if (r.kind === 'awning') {
      for (let x = l; x < h; x += 1.1) paint(x, Math.min(h, x + 0.53), a, z, chalk);
    } else {
      // Juntas irregulares, cacos de cerâmica e pintura gasta.
      if (a % 6 < 2) paint(l, h, a, a + 0.024, 0xe3b88b);
      for (let n = 0; n < 6; n++) {
        const x = l + (h - l - 0.25) * rng(),
          s = a + (z - a - 0.08) * rng();
        paint(x, x + rng() * 0.23, s, s + 0.05 * rng(), n % 2 ? 0xf0c58c : 0xffefcc, 0.008);
      }
      if (r.kind === 'ramp') {
        const x = (l + h) / 2;
        for (const sign of [-1, 1]) {
          b.quad(
            point(x, z - 0.1, 0.03),
            point(x + sign * 1.36, z - 0.95, 0.03),
            point(x + sign * 1.36, z - 1.4, 0.03),
            point(x, z - 0.55, 0.03),
            teal,
          );
        }
      }
    }
  }

  const first = r.from;
  if (first > 0) {
    const deep = r.kind === 'bridge' ? -0.4 : -9;
    b.quad(
      point(l, first),
      point(h, first),
      point(h, first, deep),
      point(l, first, deep),
      0xb57560,
      0.6,
    );
    b.quad(
      point(l, first, 0.02),
      point(h, first, 0.02),
      point(h, first, -0.19),
      point(l, first, -0.19),
      chalk,
    );
  }
  if ([131, 179, 281, 297].includes(r.to) && r.kind !== 'ramp') {
    paint(l, h, r.to - 0.92, r.to, red);
    for (let x = l; x < h - 0.65; x += 1.1) {
      b.quad(
        point(x, r.to - 0.92, 0.02),
        point(x + 0.34, r.to - 0.92, 0.02),
        point(x + 0.68, r.to, 0.02),
        point(x + 0.34, r.to, 0.02),
        chalk,
      );
    }
  }
}

export function hazard(b: Batch, h: Hazard) {
  const { s, left: l, right: r, depth: d, y } = h,
    x = (l + r) / 2,
    w = r - l;

  if (h.kind === 'vault') {
    b.box(x, y + 0.37, s, w, 0.74, d, ink);
    b.box(x, y + 0.44, s, w + 0.04, 0.53, d + 0.02, 0x338bb4);
    b.box(x, y + 0.82, s, w + 0.08, 0.16, d + 0.08, teal);
    for (let i = 0; i < 4; i++) {
      b.box(l + 0.35 + i * 0.7, y + 0.93, s, 0.63, 0.09, d - 0.1, 0x89ebe2);
    }
    arrow(b, x, y + 0.41, s - d / 2 - 0.02, 1.15, true);
  } else if (h.kind === 'tank') {
    const radius = w / 2;
    b.pole([x, 0, s], [x, 3.4, s], radius, 0xf45528, radius, 14);
    for (const k of [0.12, 1.7, 3.32]) {
      b.pole([x, k - 0.09, s], [x, k + 0.09, s], radius + 0.04, ink, radius + 0.04, 14);
    }
    b.pole([x, 3.4, s], [x, 3.88, s], radius, red, 0.42, 14);
    // Placa alinhada para dentro do raio visual do tanque (sem sobressair 0.11 m).
    b.box(x, 1.55, s - radius + 0.11, w * 0.72, 1.04, 0.18, ink);
    const dir = x > 0 ? -1 : 1;
    for (let j = -1; j <= 1; j++) {
      for (const k of [-1, 1]) {
        const cx = x + j * 0.82,
          z = s - radius + 0.01;
        b.quad(
          [cx + dir * 0.32, 1.55, z],
          [cx - dir * 0.05, 1.55 + k * 0.4, z],
          [cx - dir * 0.39, 1.55 + k * 0.4, z],
          [cx - dir * 0.02, 1.55, z],
          sun,
        );
      }
    }
  } else if (h.kind === 'hurdle') {
    b.box(x, y + 0.51, s, w, 1.02, d, red);
    b.box(x, y + 0.96, s, w + 0.04, 0.17, d + 0.05, ink);
    for (let j = x - 1.4; j <= x + 1.4; j += 1.35) {
      arrow(b, j, y + 0.53, s - d / 2 - 0.02, 1, true);
    }
  } else if (h.kind === 'pipe') {
    // Cano industrial suspenso com postes laterais sólidos em [l, r] e faixas de perigo.
    for (const xx of [l, r]) {
      b.box(xx, y + 1.05, s, 0.16, 2.1, 0.24, ink);
      b.box(xx, y + 0.45, s, 0.18, 0.32, 0.26, sun);
    }
    b.pole([l - 0.08, y + 1.74, s], [r + 0.08, y + 1.74, s], 0.46, red, 0.46, 10);
    for (const ringX of [l + 0.25, x, r - 0.25]) {
      b.pole([ringX - 0.09, y + 1.74, s], [ringX + 0.09, y + 1.74, s], 0.51, ink, 0.51, 10);
    }
    b.box(x, y + 1.29, s, w, 0.14, d * 0.85, ink);
    for (let a = l + 0.7; a < r - 0.35; a += 1.4) {
      arrow(b, a, y + 1.75, s - 0.49, 1.0, false);
    }
  } else if (h.kind === 'bounce_awning') {
    // Barraca / toldo elástico brasileiro: postes firmes + lona listrada (opcional para instância móvel).
    for (const xx of [l + 0.08, r - 0.08]) {
      b.pole([xx, y, s - d * 0.35], [xx, y + 1.68, s - d * 0.35], 0.065, ink);
      b.pole([xx, y, s + d * 0.35], [xx, y + 1.68, s + d * 0.35], 0.065, ink);
    }
    b.box(x, y + 0.04, s, w, 0.08, d * 0.9, teal);
    // A lona tem animação própria. Mostra a direção do impulso já na frente.
    b.box(x, y + 1.28, s - d * 0.36, w * 0.94, 0.59, 0.1, ink);
    arrow(b, x, y + 1.26, s - d * 0.36 - 0.06, Math.min(1.2, w * 0.62), true);
    for (const side of [-1, 1]) {
      const xx = x + side * w * 0.42;
      b.box(xx, y + 1.28, s - d * 0.36 - 0.07, 0.09, 0.46, 0.06, sun);
    }
  } else if (h.kind === 'awning') {
    // Toldo de mercado colorido com postes finos laterais (slide por baixo / quique por cima).
    for (const xx of [l, r]) {
      b.box(xx, y + 1.02, s, 0.12, 2.04, 0.18, ink);
    }
    b.box(x, y + 1.56, s, w, 0.46, d, ink);
    b.box(x, y + 1.32, s, w, 0.08, d + 0.03, coral);
    for (let a = l + 0.7; a < r - 0.35; a += 1.4) {
      arrow(b, a, y + 1.56, s - d / 2 - 0.02, 1.05, false);
    }
  } else if (h.kind === 'grind_rail') {
    const railY = y + 0.72;
    const z0 = s - d * 0.5;
    const z1 = s + d * 0.5;
    b.pole([x, railY, z0], [x, railY, z1], 0.095, teal, 0.095, 8);
    b.box(x, railY + 0.08, s, 0.12, 0.04, d, chalk);
    const posts = Math.max(2, Math.round(d / 3.2));
    for (let i = 0; i <= posts; i++) {
      const pz = z0 + (i / posts) * d;
      b.pole([x, y, pz], [x, railY, pz], 0.06, ink);
      b.box(x, y + 0.04, pz, 0.28, 0.08, 0.28, ink);
    }
  } else if (h.kind === 'zip_cable') {
    const cableY = y + 1.58;
    const z0 = s - d * 0.5;
    const z1 = s + d * 0.5;
    b.pole([x, cableY, z0], [x, cableY, z1], 0.055, sun, 0.055, 6);
    for (const pz of [z0, z1]) {
      b.pole([l, y - 0.2, pz], [x, cableY + 0.35, pz], 0.08, ink);
      b.pole([r, y - 0.2, pz], [x, cableY + 0.35, pz], 0.08, ink);
      b.box(x, cableY + 0.22, pz, 0.38, 0.26, 0.26, red);
    }
  }
}

export function streetArtCue(b: Batch, cue: StreetArtCue) {
  const { s, x, y, width, length, kind } = cue;
  if (kind === 'wall_kick_target') {
    // Alvo luminoso de saída do mural (s = 75..84) com bico/asas de arara rente à parede.
    const wallFaceX = x + 0.46;
    b.stencil(wallFaceX, y + 0.15, s, length * 0.85, 2.3, teal, 'wallR', 'wing');
    b.stencil(wallFaceX - 0.01, y + 0.35, s, length * 0.65, 1.5, sun, 'wallR', 'chevron');
    b.stencil(wallFaceX - 0.01, y + 1.25, s, length * 0.5, 0.55, sun, 'wallR', 'stripe');
  } else if (kind === 'flow_line') {
    b.stencil(x, y, s, width, length, teal, 'floor', 'stripe');
  } else if (kind === 'bounce_zone') {
    b.stencil(x, y, s, width, length, sun, 'floor', 'burst');
  } else if (kind === 'ramp_cue') {
    b.stencil(x, y, s, width, length, teal, 'floor', 'chevron');
  } else if (kind === 'rail_entry') {
    b.stencil(x, y, s, width, length * 0.55, teal, 'floor', 'stripe');
  } else if (kind === 'abyss_warning') {
    b.stencil(x, y + 0.04, s, width, length, sun, 'floor', 'stripe');
  }
}

/** Deslocamento da lona relativo ao centro. Relógio e distância absolutos
 * evitam trocar de toldo na emenda e avançar a animação enquanto o jogo pausa. */
export function canopyDrop(centerS: number, impactS: number, ageSec: number): number {
  if (ageSec < 0 || ageSec >= 0.48 || Math.abs(centerS - impactS) > 1.5) return 0;
  return Math.sin(ageSec * 22) * Math.exp(-ageSec * 7.5) * 0.52;
}

export function bounceCanopyGeometry(): T.BufferGeometry {
  const b = new Batch(false);
  const stripes = 7;
  const w = 2.2 / stripes;
  for (let i = 0; i < stripes; i++) {
    const l = -1.1 + w * i, r = l + w;
    const col = i % 2 ? chalk : i === 0 || i === 6 ? sun : teal;
    // Lona dobrada com saia recortada e costura escura.
    b.quad([l, 0, -1.2], [r, 0, -1.2], [r, 0.16, 0.4], [l, 0.16, 0.4], col);
    b.quad([l, 0.16, 0.4], [r, 0.16, 0.4], [r, 0, 1.2], [l, 0, 1.2], col, 0.8);
    b.quad([l, 0, -1.2], [l + 0.025, -0.19, -1.23], [r - 0.025, -0.19, -1.23], [r, 0, -1.2], col, 0.74);
    b.box((l + r) / 2, -0.19, -1.23, w - 0.035, 0.035, 0.028, ink);
  }
  b.box(0, -0.015, 0, 2.25, 0.075, 2.38, ink);
  const dummy = new T.MeshBasicMaterial();
  const m = b.mesh(dummy);
  dummy.dispose();
  return m.geometry;
}

export function coinGeometry(): T.BufferGeometry {
  const b = new Batch(false);
  b.pole([0, 0, -0.055], [0, 0, 0.055], 0.34, sun, 0.34, 10);
  b.pole([0, 0, -0.07], [0, 0, 0.07], 0.18, chalk, 0.18, 8);
  const dummy = new T.MeshBasicMaterial();
  const m = b.mesh(dummy);
  dummy.dispose();
  return m.geometry;
}

export function flowOrbGeometry(): T.BufferGeometry {
  const b = new Batch(false);
  b.pole([0, -0.42, 0], [0, 0.02, 0], 0.02, teal, 0.34, 6);
  b.pole([0, 0.02, 0], [0, 0.44, 0], 0.34, sun, 0.02, 6);
  const dummy = new T.MeshBasicMaterial();
  const m = b.mesh(dummy);
  dummy.dispose();
  return m.geometry;
}

export function hazardPrototypeGeometry(kind: Hazard['kind']): T.BufferGeometry {
  const b = new Batch(false);
  if (kind === 'vault') {
    hazard(b, { kind: 'vault', s: 0, left: -1.4, right: 1.4, depth: 1.6, y: 0 });
  } else if (kind === 'tank') {
    hazard(b, { kind: 'tank', s: 0, left: -2.5, right: 2.5, depth: 3, y: 0 });
  } else if (kind === 'hurdle') {
    hazard(b, { kind: 'hurdle', s: 0, left: -2.4, right: 2.4, depth: 0.7, y: 0 });
  } else if (kind === 'pipe') {
    hazard(b, { kind: 'pipe', s: 0, left: -2.4, right: 2.4, depth: 1.35, y: 0 });
  } else if (kind === 'awning') {
    hazard(b, { kind: 'awning', s: 0, left: -2.2, right: 2.2, depth: 1.7, y: 0 });
  } else if (kind === 'bounce_awning') {
    hazard(b, { kind: 'bounce_awning', s: 0, left: -1.1, right: 1.1, depth: 2.4, y: 0 });
  } else if (kind === 'grind_rail') {
    hazard(b, { kind: 'grind_rail', s: 0, left: -0.45, right: 0.45, depth: 9, y: 0 });
  } else {
    hazard(b, { kind: 'zip_cable', s: 0, left: -0.55, right: 0.55, depth: 9, y: 0 });
  }
  const dummy = new T.MeshBasicMaterial();
  const m = b.mesh(dummy);
  dummy.dispose();
  return m.geometry;
}

export function arch(b: Batch, s: number) {
  for (const k of [-1, 1]) {
    b.box(k * 5.93, 3.5, s, 0.65, 7, 0.7, ink);
    b.box(k * 5.93, 2, s - 0.1, 0.74, 4, 0.75, teal);
    for (let i = 0; i < 4; i++) b.box(k * 5.93, 4.2 + i * 0.48, s - 0.4, 0.59, 0.23, 0.15, sun);
  }
  b.box(0, 6.45, s, 12.5, 1.3, 0.7, ink);
  b.box(0, 5.79, s, 12.5, 0.1, 0.76, teal);
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 2; j++) {
      const color = (i + j) % 2 ? chalk : ink;
      b.box((i - 11.5) * 0.46, 0.023, s + j * 0.46, 0.46, 0.04, 0.46, color);
      b.box((i - 11.5) * 0.46, 6.2 + j * 0.46, s - 0.36, 0.46, 0.46, 0.06, color);
    }
  }
}
