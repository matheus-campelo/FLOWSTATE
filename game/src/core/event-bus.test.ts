import { describe, expect, it, vi } from 'vitest';
import { createEventBus, type GameEventMap } from './index';

describe('EventBus', () => {
  it('dispatches typed events synchronously without reallocating payloads', () => {
    const bus = createEventBus();
    const received: GameEventMap['player:lane_change'][] = [];

    bus.on('player:lane_change', (payload) => {
      received.push(payload);
    });

    const reusable = { fromLane: 1 as const, toLane: 2 as const, modality: 'parkour' as const };
    bus.emit('player:lane_change', reusable);

    expect(received).toHaveLength(1);
    expect(received[0]).toBe(reusable);
  });

  it('prevents duplicate listener registration and supports unsubscribe', () => {
    const bus = createEventBus();
    const spy = vi.fn();

    const unsub1 = bus.on('player:jump', spy);
    bus.on('player:jump', spy);
    expect(bus.listenerCount('player:jump')).toBe(1);

    bus.emit('player:jump', { modality: 'parkour', isCoyote: false, isBuffered: false });
    expect(spy).toHaveBeenCalledTimes(1);

    unsub1();
    expect(bus.listenerCount('player:jump')).toBe(0);

    bus.emit('player:jump', { modality: 'parkour', isCoyote: false, isBuffered: false });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('handles re-entrant unsubscribe safely during emit', () => {
    const bus = createEventBus();
    const calls: string[] = [];

    let unsubA: () => void = () => {};
    unsubA = bus.on('hitstop:trigger', () => {
      calls.push('A');
      unsubA();
    });
    bus.on('hitstop:trigger', () => {
      calls.push('B');
    });

    bus.emit('hitstop:trigger', { durationSec: 0.045, reason: 'perfect_landing' });
    bus.emit('hitstop:trigger', { durationSec: 0.045, reason: 'perfect_landing' });

    expect(calls).toEqual(['A', 'B', 'B']);
    expect(bus.listenerCount('hitstop:trigger')).toBe(1);
  });

  it('clears all channels cleanly', () => {
    const bus = createEventBus();
    bus.on('run:start', vi.fn());
    bus.on('player:death', vi.fn());
    expect(bus.listenerCount()).toBe(2);

    bus.clear();
    expect(bus.listenerCount()).toBe(0);
  });
});
