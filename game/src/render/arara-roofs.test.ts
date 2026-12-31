import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { SLOPE } from './arara-mesh';
import { Athlete } from '../modes/parkour/arara-race';
import { AraraCourse, EDGE, LENGTH, center, courseAt } from '../modes/parkour/arara-course';
import { bounceCanopyGeometry, canopyDrop, placeRoofInstance } from './arara-roofs';

describe('posicionamento nas voltas procedurais', () => {
  it('seleciona só a passarela que realmente sustenta os pés em 131–136 m', () => {
    const sides = new Set<boolean>();
    for (let i = 0; i <= 64; i++) {
      const course = new AraraCourse(i ? (i - 1) % 16 : 0, i);
      const bridge = course.roofs.find(r => r.from === 131)!;
      const left = course.isBridgeLeft;
      sides.add(left);
      expect(bridge.left + bridge.right < 0).toBe(left);
      expect(course.floor(left ? -EDGE : EDGE, 133, 2)).toBe(0);
      expect(course.floor(left ? EDGE : -EDGE, 133, 2)).toBe(-Infinity);
      expect(course.floor(0, 133, 2)).toBe(0);
      const marker = course.collectibles.find(c => c.s === 133.5)!;
      expect(marker.x < 0).toBe(left);
    }
    expect(sides.size).toBe(2);
  });

  it('alinha os cantos e mantém as colunas verticais na curva e no declive', () => {
    const m = new Matrix4();
    const p = new Vector3();
    for (const lap of [0, 1, 2, 8]) {
      for (const h of courseAt(42, lap).hazards) {
        const worldS = lap * LENGTH + h.s;
        placeRoofInstance(m, h, worldS, 0, h.right - h.left, 1, h.depth);
        for (const side of [-1, 1]) {
          const s = worldS + h.depth * 0.5 * side;
          p.set(0.5, 1, -0.5 * side).applyMatrix4(m);
          expect(p.x).toBeCloseTo(center(s) + h.right, 6);
          expect(p.y).toBeCloseTo(h.y + 1 - s * SLOPE, 6);
          expect(p.z).toBeCloseTo(-s, 6);
        }
      }
    }
  });
});

describe('reação dos toldos', () => {
  it('comprime e solta somente a lona tocada, também depois da emenda', () => {
    for (const lap of [0, 1, 3, 12]) {
      const course = courseAt(42, lap);
      const h = course.hazards.find(h => h.kind === 'bounce_awning')!;
      const worldS = h.s + lap * LENGTH;
      const a = new Athlete(() => {});
      a.x = a.controls.target = (h.left + h.right) / 2;
      a.distance = worldS - 1.6;
      let impact = -1;
      a.eventBus.on('player:vault', () => { impact = a.distance; });
      for (let i = 0; i < 5; i++) a.step(course);
      expect(canopyDrop(worldS, impact, 0.06)).toBeGreaterThan(0.25);
      expect(canopyDrop(worldS, impact, 0.2)).toBeLessThan(0);
      expect(canopyDrop(worldS + LENGTH, impact, 0.06)).toBe(0);
      expect(canopyDrop(worldS, impact, 0.48)).toBe(0);
    }
  });

  it('mantém um único lote com o topo físico a 1,85 m e 2,25 m', () => {
    const geo = bounceCanopyGeometry();
    geo.computeBoundingBox();
    expect(geo.boundingBox!.max.y + 1.69).toBeCloseTo(1.85);
    expect(geo.boundingBox!.max.y + 2.09).toBeCloseTo(2.25);
    expect(geo.index!.count / 3).toBeLessThan(300);
    geo.dispose();
  });
});
