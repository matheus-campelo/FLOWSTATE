import { describe, expect, it } from 'vitest';
import {
  FLOATING_ORIGIN_THRESHOLD_METERS,
  createEventBus,
  createFloatingOrigin,
} from './index';

describe('FloatingOrigin', () => {
  it('rebases deterministically every 1000 m and emits track:floating_origin_rebase', () => {
    const bus = createEventBus();
    const origin = createFloatingOrigin();
    const events: { shiftMeters: number; totalOriginOffsetMeters: number }[] = [];

    bus.on('track:floating_origin_rebase', (payload) => {
      events.push({
        shiftMeters: payload.shiftMeters,
        totalOriginOffsetMeters: payload.totalOriginOffsetMeters,
      });
    });

    expect(origin.checkAndRebase(999.9, bus)).toBe(0);
    expect(events).toHaveLength(0);

    expect(origin.checkAndRebase(FLOATING_ORIGIN_THRESHOLD_METERS, bus)).toBe(1000);
    expect(origin.getTotalOriginOffsetMeters()).toBe(1000);
    expect(events[0]).toEqual({ shiftMeters: 1000, totalOriginOffsetMeters: 1000 });

    // Salto grande rebaseia em múltiplos exatos.
    expect(origin.checkAndRebase(2500, bus)).toBe(2000);
    expect(origin.getTotalOriginOffsetMeters()).toBe(3000);
    expect(events[1]).toEqual({ shiftMeters: 2000, totalOriginOffsetMeters: 3000 });

    origin.reset();
    expect(origin.getTotalOriginOffsetMeters()).toBe(0);
  });
});
