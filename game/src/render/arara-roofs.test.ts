import { describe, expect, it } from 'vitest';
import { Athlete } from '../modes/parkour/arara-race';
import { LENGTH, courseAt } from '../modes/parkour/arara-course';
import { bounceCanopyGeometry, canopyDrop } from './arara-roofs';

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
