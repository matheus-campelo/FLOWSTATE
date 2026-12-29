import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { AraraAthlete } from '../character/arara-athlete';
import { PERFORMANCE_TIERS } from '../core/contracts';
import { Batch } from './arara-mesh';
import { LIGHTING_PRESETS, pixelRatio } from './race-pipeline';
import { Finish, finishGeometry, SurfaceMaps } from './surface-maps';

describe('pipeline de corrida', () => {
  it('carrega uma sonda RGBE válida com radiância além da faixa SDR', () => {
    const file = readFileSync(new URL('../../public/arara/env_rio.hdr', import.meta.url));
    const { data, width, height } = new HDRLoader()
      .setDataType(T.FloatType)
      .parse(Uint8Array.from(file).buffer);
    expect([width, height]).toEqual([512, 256]);
    expect(data).toBeInstanceOf(Float32Array);
    const pixels = data as Float32Array;
    expect(pixels.every((c) => Number.isFinite(c) && c >= 0)).toBe(true);
    expect(pixels.some((c) => c > 10)).toBe(true);
  });

  it('limita DPR e área de render em celulares e monitores grandes', () => {
    for (const [w, h] of [
      [390, 844],
      [3840, 2160],
    ] as const) {
      let previous = 2;
      for (const tier of PERFORMANCE_TIERS) {
        const ratio = pixelRatio(tier, w, h, 3);
        expect(ratio).toBeLessThanOrEqual(previous);
        expect(Math.floor(w * ratio) * Math.floor(h * ratio)).toBeLessThanOrEqual(
          LIGHTING_PRESETS[tier].maxPixels,
        );
        previous = ratio;
      }
    }
  });

  it('separa cor sRGB e dados lineares, compartilha mapas e libera texturas', () => {
    const maps = new SurfaceMaps();
    const a = maps.apply(new T.MeshStandardMaterial({ color: 0xffffff }));
    const b = maps.apply(new T.MeshStandardMaterial({ color: 0x000000 }));
    expect(a.color.r).toBeLessThan(1);
    expect(b.color.r).toBeGreaterThan(0);
    expect(a.map).toBe(b.map);
    expect(a.map?.colorSpace).toBe(T.SRGBColorSpace);
    expect(a.normalMap?.colorSpace).toBe(T.NoColorSpace);
    expect(a.aoMap?.colorSpace).toBe(T.NoColorSpace);
    expect(a.aoMap?.channel).toBe(1);
    expect(a.aoMap).toBe(b.roughnessMap);
    expect(a.aoMap).toBe(b.metalnessMap);
    const released = vi.fn();
    for (const texture of [a.map, a.normalMap, a.aoMap])
      texture!.addEventListener('dispose', released);
    maps.dispose();
    expect(released).toHaveBeenCalledTimes(3);
  });

  it('fornece UV0 e UV1 para rampas clássicas e para todos os segmentos do atleta', () => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 0, 1, -1, 1, 0, 0], 3));
    finishGeometry(g, Finish.Stone);
    expect(g.getAttribute('uv').count).toBe(3);
    expect(g.getAttribute('uv1').count).toBe(3);
    const maps = new SurfaceMaps();
    const athlete = new AraraAthlete(maps);
    let count = 0;
    athlete.root.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.castShadow) return;
      count++;
      expect(o.receiveShadow).toBe(true);
      expect(o.material).toBeInstanceOf(T.MeshStandardMaterial);
      for (const key of ['uv', 'uv1', 'normal']) {
        const attr = o.geometry.getAttribute(key);
        expect(attr.count).toBe(o.geometry.getAttribute('position').count);
        expect(attr.array.every(Number.isFinite)).toBe(true);
      }
    });
    expect(count).toBeGreaterThan(10);
    expect(athlete.shadow.material.alphaMap).toBeTruthy();
    maps.dispose();
  });

  it('restaura o nível de detalhe após a sombra sem duplicar a geometria', () => {
    const b = new Batch(false);
    for (const layer of ['solid', 'facade', 'trim'] as const) {
      b.layer(layer);
      b.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], 0xff8822);
    }
    const mesh = b.mesh(new T.MeshStandardMaterial());
    const { drawRange, index } = mesh.geometry;
    expect(index?.count).toBe(18);
    mesh.setDetail(60, false);
    expect(drawRange.count).toBe(12);
    mesh.onBeforeShadow();
    expect(drawRange.count).toBe(6);
    mesh.onAfterShadow();
    expect(drawRange.count).toBe(12);
    mesh.setDetail(60, true);
    expect(drawRange.count).toBe(6);
    mesh.setDetail(0, true);
    expect(drawRange.count).toBeGreaterThanOrEqual(18);
    expect(mesh.geometry.index).toBe(index);
  });
});
