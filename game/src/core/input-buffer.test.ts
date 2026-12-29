import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTROL_CONFIG,
  DEFAULT_MOVEMENT_CONTRACT,
  TouchGestureRecognizer,
  attachKeyboardHandlers,
  attachPointerHandlers,
  createInputBuffer,
  mapKeyboardCodeToGesture,
  type KeyboardEventLike,
  type PointerEventLike,
} from './index';

describe('InputBuffer & TouchGestureRecognizer', () => {
  it('keeps gestures buffered for 170 ms in dt and expires them after', () => {
    const buffer = createInputBuffer({
      bufferWindowSec: DEFAULT_MOVEMENT_CONTRACT.inputBufferSec,
    });
    expect(buffer.push('swipe_up', 0)).toBe(true);

    buffer.update(0.16);
    expect(buffer.hasPending('swipe_up')).toBe(true);

    buffer.update(0.015);
    expect(buffer.hasPending('swipe_up')).toBe(false);
    expect(buffer.consume('swipe_up')).toBeNull();
  });

  it('tracks coyote time window of 100 ms in dt', () => {
    const buffer = createInputBuffer({
      coyoteWindowSec: DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec,
    });
    buffer.grantCoyote();
    buffer.update(0.09);
    expect(buffer.hasCoyote()).toBe(true);

    buffer.update(0.02);
    expect(buffer.hasCoyote()).toBe(false);
  });

  it('reuses fixed ring buffer slots when capacity overflows (zero-GC)', () => {
    const buffer = createInputBuffer({ capacity: 4 });
    buffer.push('swipe_left', 1);
    buffer.push('swipe_right', 2);
    buffer.push('swipe_up', 3);
    buffer.push('swipe_down', 4);
    const refBefore = buffer.peek('swipe_left');

    // Sobrescreve o slot mais antigo (`swipe_left`).
    buffer.push('tap', 5);
    expect(buffer.pendingCount()).toBe(4);
    expect(buffer.hasPending('swipe_left')).toBe(false);
    expect(buffer.hasPending('tap')).toBe(true);
    // Mesmo slot pré-alocado reutilizado.
    expect(buffer.peek('tap')).toBe(refBefore);
  });

  it('ignores double_tap when doubleTapEnabled is false (M0 default)', () => {
    const buffer = createInputBuffer({
      controlConfig: DEFAULT_CONTROL_CONFIG,
    });
    expect(DEFAULT_CONTROL_CONFIG.doubleTapEnabled).toBe(false);
    expect(buffer.push('double_tap', 0)).toBe(false);

    const recognizer = new TouchGestureRecognizer(buffer);
    recognizer.pointerDown({ id: 1, x: 200, y: 720, timeSec: 0.0 });
    expect(recognizer.pointerUp({ id: 1, x: 200, y: 720, timeSec: 0.04 })).toBe('tap');
    recognizer.pointerDown({ id: 1, x: 202, y: 718, timeSec: 0.14 });
    expect(recognizer.pointerUp({ id: 1, x: 202, y: 718, timeSec: 0.18 })).toBe('tap');
    expect(buffer.hasPending('double_tap')).toBe(false);
  });

  it('emits double_tap when doubleTapEnabled is true', () => {
    const enabledConfig = {
      ...DEFAULT_CONTROL_CONFIG,
      doubleTapEnabled: true,
    };
    const buffer = createInputBuffer({ controlConfig: enabledConfig });
    const recognizer = new TouchGestureRecognizer(buffer, {
      controlConfig: enabledConfig,
    });

    recognizer.pointerDown({ id: 1, x: 195, y: 700, timeSec: 0.0 });
    expect(recognizer.pointerUp({ id: 1, x: 195, y: 700, timeSec: 0.05 })).toBe('tap');
    recognizer.pointerDown({ id: 1, x: 196, y: 701, timeSec: 0.15 });
    expect(recognizer.pointerUp({ id: 1, x: 196, y: 701, timeSec: 0.2 })).toBe('double_tap');
    expect(buffer.hasPending('double_tap')).toBe(true);
  });

  it('recognizes all 4 swipes with forgiving thumb-zone threshold in lower third', () => {
    const buffer = createInputBuffer();
    const recognizer = new TouchGestureRecognizer(buffer, {
      defaultViewportWidth: 390,
      defaultViewportHeight: 844,
    });

    // No terço inferior (y=720 -> yNorm=0.85), limiar efetivo = 28 * 0.85 = 23.8 px.
    recognizer.pointerDown({ id: 1, x: 200, y: 720, timeSec: 0 });
    expect(recognizer.pointerMove({ id: 1, x: 225, y: 720, timeSec: 0.02 })).toBe(
      'swipe_right',
    );
    recognizer.pointerUp({ id: 1, x: 230, y: 720, timeSec: 0.03 });

    recognizer.pointerDown({ id: 1, x: 200, y: 720, timeSec: 0.1 });
    expect(recognizer.pointerMove({ id: 1, x: 175, y: 720, timeSec: 0.12 })).toBe(
      'swipe_left',
    );
    recognizer.pointerUp({ id: 1, x: 170, y: 720, timeSec: 0.13 });

    recognizer.pointerDown({ id: 1, x: 200, y: 720, timeSec: 0.2 });
    expect(recognizer.pointerMove({ id: 1, x: 200, y: 695, timeSec: 0.22 })).toBe(
      'swipe_up',
    );
    recognizer.pointerUp({ id: 1, x: 200, y: 690, timeSec: 0.23 });

    recognizer.pointerDown({ id: 1, x: 200, y: 720, timeSec: 0.3 });
    expect(recognizer.pointerMove({ id: 1, x: 200, y: 745, timeSec: 0.32 })).toBe(
      'swipe_down',
    );
    recognizer.pointerUp({ id: 1, x: 200, y: 750, timeSec: 0.33 });

    expect(buffer.consume('swipe_right')).not.toBeNull();
    expect(buffer.consume('swipe_left')).not.toBeNull();
    expect(buffer.consume('swipe_up')).not.toBeNull();
    expect(buffer.consume('swipe_down')).not.toBeNull();
  });

  it('recognizes hold_start and hold_end cleanly', () => {
    const buffer = createInputBuffer();
    const recognizer = new TouchGestureRecognizer(buffer);

    recognizer.pointerDown({ id: 1, x: 180, y: 700, timeSec: 0 });
    expect(recognizer.update(0.1)).toBeNull();
    expect(recognizer.update(0.15)).toBe('hold_start');
    expect(recognizer.isHoldActive()).toBe(true);
    expect(recognizer.pointerUp({ id: 1, x: 182, y: 701, timeSec: 0.4 })).toBe(
      'hold_end',
    );
    expect(recognizer.isHoldActive()).toBe(false);
  });

  it('attaches structural pointer and keyboard adapters without DOM globals', () => {
    const buffer = createInputBuffer();
    const recognizer = new TouchGestureRecognizer(buffer);
    const pointerListeners = new Map<string, (ev: PointerEventLike) => void>();
    const pointerTarget = {
      clientWidth: 390,
      clientHeight: 844,
      addEventListener(type: string, fn: (ev: PointerEventLike) => void) {
        pointerListeners.set(type, fn);
      },
      removeEventListener(type: string) {
        pointerListeners.delete(type);
      },
    };

    const detachPtr = attachPointerHandlers(pointerTarget, recognizer);
    pointerListeners.get('pointerdown')?.({
      pointerId: 1,
      clientX: 200,
      clientY: 700,
      timeStamp: 1000,
    });
    pointerListeners.get('pointerup')?.({
      pointerId: 1,
      clientX: 200,
      clientY: 640,
      timeStamp: 1040,
    });
    expect(buffer.consume('swipe_up')).not.toBeNull();
    detachPtr();
    expect(pointerListeners.size).toBe(0);

    const keyListeners = new Map<string, (ev: KeyboardEventLike) => void>();
    const keyTarget = {
      addEventListener(type: string, fn: (ev: KeyboardEventLike) => void) {
        keyListeners.set(type, fn);
      },
      removeEventListener(type: string) {
        keyListeners.delete(type);
      },
    };
    const detachKey = attachKeyboardHandlers(keyTarget, buffer, () => 2.0);
    keyListeners.get('keydown')?.({ code: 'ArrowLeft' });
    keyListeners.get('keydown')?.({ code: 'Space' });
    keyListeners.get('keydown')?.({ code: 'KeyW', repeat: true });
    expect(buffer.consume('swipe_left')).not.toBeNull();
    expect(buffer.consume('swipe_up')).not.toBeNull();
    expect(buffer.pendingCount()).toBe(0);
    expect(mapKeyboardCodeToGesture('KeyD')).toBe('swipe_right');
    expect(mapKeyboardCodeToGesture('KeyS')).toBe('swipe_down');
    detachKey();
    expect(keyListeners.size).toBe(0);
  });
});
