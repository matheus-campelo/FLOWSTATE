import * as T from 'three';
import { Finish, finishU, albedo } from './surface-maps';
import { center, LENGTH } from '../modes/parkour/arara-course';

// Geometria estática em coordenadas locais do percurso. Cada lote vira uma malha.
// A inclinação da cidade inteira é comum aos pisos, avatares, sombras e câmera.
export const SLOPE = 0.085;
export const ink = 0x232446;
export const sun = 0xffc524;
export const teal = 0x00cebf;
export const red = 0xf3432b;
export const chalk = 0xfff4d3;
export type V = [number, number, number];

export function random(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// As mesmas cores de sinalização recebem o mesmo acabamento em todos
// os setores, sem quebrar os lotes por material.
function surface(color: number) {
  switch (color) {
    case 0x223958:
    case 0x29518b:
    case 0x17365c:
    case 0x55bbd1:
      return Finish.Glass;
    case ink:
    case 0x5785bc:
      return Finish.Metal;
    case 0x93d333:
    case 0x268558:
    case 0x57ab36:
    case 0x9dce37:
      return Finish.Leaf;
    case sun:
    case red:
    case teal:
    case 0x338bb4:
    case 0xf45528:
      return Finish.Enamel;
    case 0xffdfa8:
    case 0xe7bb9a:
    case 0xf8ba61:
      return Finish.Stone;
    default:
      return Finish.Plaster;
  }
}

export class Batch {
  private params: number[] = [];

  private pos: number[] = [];
  private colors: number[] = [];
  // Um índice ordenado por custo evita duplicar as posições em cada LOD.
  private readonly solid: number[] = [];
  private readonly facade: number[] = [];
  private readonly trim: number[] = [];
  private idx = this.solid;
  layer(level: 'solid' | 'facade' | 'trim') {
    this.idx = level === 'solid' ? this.solid : level === 'facade' ? this.facade : this.trim;
  }
  private readonly color = new T.Color();
  private readonly tmpAxis = new T.Vector3();
  private readonly tmpU = new T.Vector3();
  private readonly tmpV = new T.Vector3();
  constructor(private readonly bend = true) {}
  private vertex(p: V) {
    const [x, y, s] = p;
    this.pos.push(x + (this.bend ? center(s) : 0), y - (this.bend ? s * SLOPE : 0), -s);
    this.colors.push(this.color.r, this.color.g, this.color.b);
  }
  quad(a: V, b: V, c: V, d: V, color: number, light = 1) {
    const n = this.pos.length / 3;
    albedo(this.color.setHex(color));
    // Duas massas de cor na própria alvenaria. A sombra pintada recebe
    // normalmente a luz do sol e os reflexos da sonda do bairro.
    if (light < 0.8) {
      const dark = light < 0.48;
      this.color.r *= dark ? 0.51 : 0.82;
      this.color.g *= dark ? 0.62 : 0.83;
      this.color.b = Math.min(0.89, this.color.b * 1.08 + (dark ? 0.026 : 0.006));
    }
    const u = finishU(surface(color));
    const lo = Math.min(a[1], b[1], c[1], d[1]),
      hi = Math.max(a[1], b[1], c[1], d[1]);
    const scale = hi - lo > 0.2 ? 0.35 / (hi - lo) : 0;
    const v = 0.76 * light + 0.18 - (scale ? 0.35 : 0);
    this.params.push(
      u,
      v + (a[1] - lo) * scale,
      u,
      v + (b[1] - lo) * scale,
      u,
      v + (c[1] - lo) * scale,
      u,
      v + (d[1] - lo) * scale,
    );
    this.vertex(a);
    this.vertex(b);
    this.vertex(c);
    this.vertex(d);
    this.idx.push(n, n + 1, n + 2);
    if ((c[0] !== d[0] || c[1] !== d[1] || c[2] !== d[2]) && a !== d)
      this.idx.push(n, n + 2, n + 3);
  }
  box(x: number, y: number, s: number, w: number, h: number, d: number, color: number) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      z = s - d / 2,
      f = s + d / 2;
    this.quad([l, t, z], [r, t, z], [r, t, f], [l, t, f], color);
    this.quad([l, t, z], [l, t, f], [l, b, f], [l, b, z], color, 0.82);
    this.quad([r, t, f], [r, t, z], [r, b, z], [r, b, f], color, 0.42);
    this.quad([l, b, z], [r, b, z], [r, t, z], [l, t, z], color, 0.68);
    this.quad([l, b, f], [r, b, f], [r, t, f], [l, t, f], color, 0.4);
    this.quad([l, b, f], [l, b, z], [r, b, z], [r, b, f], color, 0.27);
  }
  pole(a: V, b: V, r: number, col: number, tip = r, n = 6) {
    const axis = this.tmpAxis.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = this.tmpU.set(0, 1, 0);
    if (Math.abs(axis.y) > 0.9) u.set(1, 0, 0);
    u.cross(axis).normalize();
    const v = this.tmpV.crossVectors(axis, u);
    const point = (p: V, k: number, i: number): V => {
      const ang = (i * Math.PI * 2) / n,
        dx = k * Math.cos(ang),
        dy = k * Math.sin(ang);
      return [p[0] + dx * u.x + dy * v.x, p[1] + dx * u.y + dy * v.y, p[2] + dx * u.z + dy * v.z];
    };
    for (let i = 0; i < n; i++) {
      const p = point(b, tip, i),
        q = point(b, tip, i + 1);
      const light = Math.cos(((i + 0.5) * Math.PI * 2) / n);
      this.quad(
        point(a, r, i),
        point(a, r, i + 1),
        q,
        p,
        col,
        light < -0.4 ? 0.46 : light < 0.2 ? 0.74 : 1,
      );
      if (tip > 0) this.quad(b, p, q, b, col);
    }
  }

  /** Estêncil gráfico de arte urbana / grafite (asas, setas, faixas cinéticas). */
  stencil(
    x: number,
    y: number,
    s: number,
    w: number,
    h: number,
    color: number,
    facing: 'wallL' | 'wallR' | 'floor' | 'front',
    motif: 'chevron' | 'wing' | 'burst' | 'stripe' = 'wing',
  ) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const place = (u: number, v: number): V => {
      if (facing === 'floor') return [x + u * hw, y + 0.018, s + v * hh];
      if (facing === 'front') return [x + u * hw, y + v * hh, s - 0.03];
      const dx = facing === 'wallL' ? 0.03 : -0.03;
      return [x + dx, y + v * hh, s + u * hw];
    };

    if (motif === 'stripe') {
      this.quad(place(-1, -0.26), place(1, 0.14), place(1, 0.48), place(-1, 0.08), color);
      this.quad(place(-1, -0.62), place(0.7, -0.24), place(0.7, -0.02), place(-1, -0.4), sun);
    } else if (motif === 'chevron') {
      for (let i = -1; i <= 1; i++) {
        const o = i * 0.48;
        this.quad(
          place(o - 0.18, -0.65),
          place(o + 0.14, 0),
          place(o - 0.04, 0),
          place(o - 0.36, -0.65),
          color,
        );
        this.quad(
          place(o - 0.18, 0.65),
          place(o - 0.36, 0.65),
          place(o - 0.04, 0),
          place(o + 0.14, 0),
          color,
        );
      }
    } else if (motif === 'burst') {
      const palette = [color, sun, red, teal];
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + 0.25;
        const c = Math.cos(a) * 0.88;
        const sn = Math.sin(a) * 0.88;
        this.quad(
          place(0, 0),
          place(c - sn * 0.22, sn + c * 0.22),
          place(c * 1.12, sn * 1.12),
          place(c + sn * 0.22, sn - c * 0.22),
          palette[i % palette.length]!,
        );
      }
    } else {
      // 'wing': penas estilizadas da Arara em três cores saturadas.
      const layers = [
        { scale: 1.0, col: color, shift: 0 },
        { scale: 0.72, col: sun, shift: -0.14 },
        { scale: 0.45, col: red, shift: -0.26 },
      ];
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i]!;
        this.quad(
          place(-0.85, -0.45 + l.shift),
          place(0.9 * l.scale, 0.85 * l.scale + l.shift),
          place(0.62 * l.scale, 0.95 * l.scale + l.shift),
          place(-0.85, -0.08 + l.shift),
          l.col,
        );
      }
    }
  }

  /** Condensadora de ar-condicionado para fachadas e lajes. */
  acUnit(x: number, y: number, s: number, facingX: number) {
    this.box(x, y, s, 0.56, 0.48, 0.76, chalk);
    this.box(x + facingX * 0.29, y, s - 0.08, 0.04, 0.34, 0.34, ink);
    this.box(x + facingX * 0.29, y + 0.05, s + 0.24, 0.04, 0.22, 0.14, 0x55bbd1);
  }

  /** Caixa d'água azul típica de laje carioca. */
  waterTank(x: number, y: number, s: number) {
    this.pole([x, y, s], [x, y + 0.85, s], 0.58, 0x338bb4, 0.64, 8);
    this.pole([x, y + 0.85, s], [x, y + 0.98, s], 0.67, 0x29518b, 0.48, 8);
    this.box(x, y + 0.99, s, 0.32, 0.06, 0.32, ink);
  }

  /** Silhueta 3D em camadas para morros, encostas e Pão de Açúcar. */
  ridge(points: readonly V[], baseY: number, color: number, depth = 8) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]!;
      const b = points[i + 1]!;
      const aBack: V = [a[0], a[1] - 0.4, a[2] + depth];
      const bBack: V = [b[0], b[1] - 0.4, b[2] + depth];
      this.quad(a, b, [b[0], baseY, b[2]], [a[0], baseY, a[2]], color, 0.85);
      this.quad(aBack, bBack, b, a, color, 1);
    }
  }

  mesh(material: T.Material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.solid.concat(this.facade, this.trim));
    g.computeVertexNormals();
    const pos = g.getAttribute('position'),
      norm = g.getAttribute('normal');
    const coords = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i)),
        ny = Math.abs(norm.getY(i)),
        nz = Math.abs(norm.getZ(i));
      coords[i * 2] = (nx > ny && nx > nz ? pos.getZ(i) : pos.getX(i)) * 0.42;
      coords[i * 2 + 1] = (ny > nx && ny > nz ? pos.getZ(i) : pos.getY(i)) * 0.42;
    }
    g.setAttribute('uv', new T.BufferAttribute(coords, 2));
    g.setAttribute('uv1', new T.Float32BufferAttribute(this.params, 2));
    g.computeBoundingSphere();
    const mesh = new SceneryMesh(
      g,
      material,
      this.solid.length,
      this.solid.length + this.facade.length,
    );
    mesh.receiveShadow = true;
    return mesh;
  }
}

export class SceneryMesh extends T.Mesh<T.BufferGeometry, T.Material> {
  private active = Infinity;
  constructor(
    geometry: T.BufferGeometry,
    material: T.Material,
    private readonly solidCount: number,
    private readonly facadeCount: number,
  ) {
    super(geometry, material);
  }
  setDetail(distance: number, compact: boolean) {
    this.active =
      distance > (compact ? 58 : 91)
        ? this.solidCount
        : distance > (compact ? 22 : 50)
          ? this.facadeCount
          : Infinity;
    this.geometry.setDrawRange(0, this.active);
  }
  override onBeforeShadow() {
    this.geometry.setDrawRange(0, this.solidCount);
  }
  override onAfterShadow() {
    this.geometry.setDrawRange(0, this.active);
  }
}

export function placeLap(o: T.Object3D, lap: number) {
  o.position.set(0, -lap * LENGTH * SLOPE, -lap * LENGTH);
}
