import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_FRAME_DT_SEC,
  FIXED_TIMESTEP_SEC,
  createFixedLoop,
} from './index';

describe('FixedLoop', () => {
  it('accumulates 60 Hz fixed steps and reuses the same result object', () => {
    const loop = createFixedLoop();
    const r1 = loop.advance(FIXED_TIMESTEP_SEC * 0.5);
    expect(r1.steps).toBe(0);
    expect(r1.alpha).toBeCloseTo(0.5, 4);

    const r2 = loop.advance(FIXED_TIMESTEP_SEC * 0.5);
    expect(r2).toBe(r1); // Zero-GC: mesma referência retornada
    expect(r2.steps).toBe(1);
    expect(r2.alpha).toBeCloseTo(0, 4);
  });

  it('clamps huge frame deltas anti-spiral to maxFrameDtSec (0.05 s)', () => {
    const loop = createFixedLoop();
    const r = loop.advance(1.5);
    expect(r.clampedDtSec).toBe(DEFAULT_MAX_FRAME_DT_SEC);
    // 0.05 / (1/60) = 3.0 exatamente
    expect(r.steps).toBe(3);
  });

  it('ignores negative, NaN, and infinite deltas safely', () => {
    const loop = createFixedLoop();
    expect(loop.advance(-0.2).steps).toBe(0);
    expect(loop.advance(Number.NaN).steps).toBe(0);
    expect(loop.advance(Number.POSITIVE_INFINITY).steps).toBe(0);
    expect(loop.getAccumulatorSec()).toBe(0);
  });

  it('resets accumulator cleanly', () => {
    const loop = createFixedLoop();
    loop.advance(0.01);
    expect(loop.getAccumulatorSec()).toBeGreaterThan(0);

    loop.reset();
    expect(loop.getAccumulatorSec()).toBe(0);
  });
});
