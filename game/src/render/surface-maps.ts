import * as T from 'three';

// UV0 descreve o acabamento em metros. UV1 escolhe uma coluna da tabela
// ORM e interpola a oclusão local entre a base e as faces expostas.
export enum Finish {
  Plaster,
  Stone,
  Fabric,
  Metal,
  Glass,
  Enamel,
  Leaf,
  Lamp,
}
const finishes = [
  // rugosidade, metalicidade
  [0.79, 0],
  [0.67, 0],
  [0.86, 0],
  [0.32, 0.91],
  [0.17, 0],
  [0.38, 0],
  [0.52, 0],
  [0.23, 0.29],
] as const;
export const finishU = (f: Finish) => (f + 0.5) / finishes.length;

export function albedo(color: T.Color) {
  // Restringir o albedo linear, inclusive para cores de vértice saturadas.
  color.r = T.MathUtils.clamp(color.r, 0.006, 0.89);
  color.g = T.MathUtils.clamp(color.g, 0.006, 0.89);
  color.b = T.MathUtils.clamp(color.b, 0.006, 0.89);
  return color;
}

export function finishGeometry(g: T.BufferGeometry, finish: Finish) {
  if (g.hasAttribute('uv1')) return;
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  if (!g.hasAttribute('normal')) g.computeVertexNormals();
  const n = g.getAttribute('normal');
  if (!g.hasAttribute('uv')) {
    // Rampa clássica sem parametrização de fábrica.
    const plan = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      plan[i * 2] = Math.abs(n.getX(i)) > 0.7 ? p.getZ(i) : p.getX(i);
      plan[i * 2 + 1] = Math.abs(n.getY(i)) > 0.7 ? p.getZ(i) : p.getY(i);
    }
    g.setAttribute('uv', new T.BufferAttribute(plan, 2));
  }
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const dy = Math.max(1e-4, max.y - min.y);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = finishU(finish);
    uv[i * 2 + 1] = 0.25 + 0.5 * ((p.getY(i) - min.y) / dy) + 0.19 * n.getY(i);
  }
  g.setAttribute('uv1', new T.BufferAttribute(uv, 2));
}

// Trama periódica determinística, gerada uma vez em vez de carregar mapas
// separados para cada cor de pintura. Valores de dados permanecem lineares.
function microSurface() {
  const size = 128;
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(color.length);
  const height = new Float32Array(size * size);
  let seed = 4307;
  for (let i = 0; i < height.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    height[i] = seed / 4294967296 - 0.5;
  }
  const sample = (x: number, y: number) => height[(y & 127) * size + (x & 127)]!;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const j = (y * size + x) * 4;
      const dx = (sample(x - 1, y) - sample(x + 1, y)) * 0.34;
      const dy = (sample(x, y - 1) - sample(x, y + 1)) * 0.34;
      const scale = 127 / Math.hypot(dx, dy, 1);
      normal[j] = 128 + dx * scale;
      normal[j + 1] = 128 + dy * scale;
      normal[j + 2] = 128 + scale;
      normal[j + 3] = 255;
      const mottling = Math.sin(((x + y) * Math.PI) / 16) * Math.sin((y * Math.PI) / 32);
      const value = 241 + sample(x, y) * 17 + 4 * mottling;
      color[j] = color[j + 1] = color[j + 2] = value;
      color[j + 3] = 255;
    }
  const base = new T.DataTexture(color, size, size);
  base.colorSpace = T.SRGBColorSpace;
  const relief = new T.DataTexture(normal, size, size);
  for (const t of [base, relief]) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
  }
  return { base, relief };
}

function responseMap(lamps: boolean) {
  const table = new Uint8Array(finishes.length * 32 * 4);
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < finishes.length; i++) {
      const idx = (j * finishes.length + i) * 4;
      const [roughness, metalness] = finishes[i]!;
      if (lamps) {
        if (i === Finish.Lamp) table[idx] = table[idx + 1] = table[idx + 2] = 255;
      } else {
        const exposure = j / 31;
        table[idx] = 255 * (1 - 0.44 * (1 - exposure) ** 2);
        table[idx + 1] = 255 * (roughness + 0.07 * (1 - exposure));
        table[idx + 2] = 255 * metalness;
      }
      table[idx + 3] = 255;
    }
  const texture = new T.DataTexture(table, finishes.length, 32);
  texture.channel = 1;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class SurfaceMaps {
  private readonly detail = microSurface();
  private readonly orm = responseMap(false);
  private readonly lamp = responseMap(true);

  apply(mat: T.MeshStandardMaterial, strength = 0.32, lamps = false) {
    mat.map ??= this.detail.base;
    mat.map.colorSpace = T.SRGBColorSpace;
    mat.normalMap = this.detail.relief;
    mat.normalScale.setScalar(strength);
    mat.roughnessMap = mat.metalnessMap = mat.aoMap = this.orm;
    mat.roughness = mat.metalness = 1;
    if (lamps) {
      mat.emissiveMap = this.lamp;
      mat.emissive.setHex(0xffd655);
      mat.emissiveIntensity = 2.05;
    }
    albedo(mat.color);
    return mat;
  }

  dispose() {
    this.detail.base.dispose();
    this.detail.relief.dispose();
    this.orm.dispose();
    this.lamp.dispose();
  }
}

// Unicamente um decal de oclusão. A penumbra permanece no preset mínimo.
export function contactShadow() {
  const data = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const x = ((i % 64) - 31.5) / 32,
      y = (Math.floor(i / 64) - 31.5) / 32;
    data[i * 4 + 1] = 255 * Math.max(0, 1 - x * x - y * y) ** 2;
    data[i * 4 + 3] = 255;
  }
  const tex = new T.DataTexture(data, 64, 64);
  tex.magFilter = tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return new T.MeshBasicMaterial({
    color: 0x241c3c,
    alphaMap: tex,
    transparent: true,
    depthWrite: false,
  });
}
