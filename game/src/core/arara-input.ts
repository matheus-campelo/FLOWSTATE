import { clamp, EDGE } from '../modes/parkour/arara-course';
import type { Steering } from '../modes/parkour/arara-race';
import { DEFAULT_CONTROL_CONFIG } from './contracts';

const HOLD_THRESHOLD_MS = DEFAULT_CONTROL_CONFIG.holdThresholdSec * 1000;
const TAP_MAX_TRAVEL_PX = 16;
const TAP_MAX_DURATION_MS = 240;
const STATIONARY_REANCHOR_MS = 220;

/**
 * Controle one-handed em retrato:
 * - Direção horizontal contínua relativa por arraste de um polegar.
 * - Detecção de swipe vertical/diagonal sem reset de âncora em 105 ms (não engole swipes lentos).
 * - Compensação anti-jitter vertical (23–48 px) durante curva horizontal contínua.
 * - Suporte completo a `swipe_up`, `swipe_down`, `swipe_left`, `swipe_right`, `tap`,
 *   `hold_start` e `hold_end`.
 */
export class AraraInput {
  private id = -1;
  private origin = 0;
  private y = 0;
  private swipeAnchorX = 0;
  private downTime = 0;
  private lastX = 0;
  private lastY = 0;
  private anchor = 0;
  private last = 0;
  private lastHorizontalAt = 0;
  private armed = true;
  private width = 1;
  private left = false;
  private right = false;
  private movedDist = 0;
  private firedVertical = false;
  private firedHorizontal = false;
  private holding = false;
  private vertDir: -1 | 0 | 1 = 0;

  down(id: number, x: number, y: number, width: number, time: number, at: number): boolean {
    if (this.id !== -1) return false;
    this.id = id;
    this.origin = x;
    this.swipeAnchorX = x;
    this.downTime = time;
    this.lastX = x;
    this.lastY = y;
    this.anchor = at;
    this.y = y;
    this.width = Math.max(1, width);
    this.last = time;
    this.lastHorizontalAt = time;
    this.armed = true;
    this.movedDist = 0;
    this.firedVertical = false;
    this.firedHorizontal = false;
    this.holding = false;
    this.vertDir = 0;
    return true;
  }

  /** Avalia transição de `hold_start` mesmo sem novos eventos `pointermove`. */
  pollHold(time: number, c: Steering): boolean {
    if (
      this.id !== -1 &&
      !this.holding &&
      !this.firedVertical &&
      this.movedDist < TAP_MAX_TRAVEL_PX &&
      time - this.downTime >= HOLD_THRESHOLD_MS
    ) {
      this.holding = true;
      c.holding = true;
      c.gesture = 'hold_start';
      return true;
    }
    return false;
  }

  move(id: number, x: number, y: number, time: number, c: Steering): void {
    if (id !== this.id) return;

    const stepDx = x - this.lastX;
    const stepDy = y - this.lastY;
    this.movedDist += Math.hypot(stepDx, stepDy);
    this.lastX = x;
    this.lastY = y;

    c.target = clamp(
      this.anchor + ((x - this.origin) * 12) / this.width,
      -EDGE + 0.35,
      EDGE - 0.35,
    );

    if (this.movedDist < TAP_MAX_TRAVEL_PX) {
      this.pollHold(time, c);
    }

    const baseLimit = clamp(this.width * 0.115, 42, 60);
    const dxFromAnchor = x - this.swipeAnchorX;
    const dy = y - this.y;

    // Disparo discreto rápido de swipe_left / swipe_right para flicks aéreos e QTEs.
    const horizLimit = clamp(this.width * 0.14, 48, 76);
    if (
      !this.firedHorizontal &&
      Math.abs(dxFromAnchor) >= horizLimit &&
      Math.abs(dy) < Math.abs(dxFromAnchor) * 0.6 &&
      time - this.lastHorizontalAt <= 140
    ) {
      c.gesture = dxFromAnchor < 0 ? 'swipe_left' : 'swipe_right';
      this.firedHorizontal = true;
      this.swipeAnchorX = x;
      this.lastHorizontalAt = time;
    } else if (time - this.lastHorizontalAt > 140 && Math.abs(dxFromAnchor) < horizLimit * 0.5) {
      this.firedHorizontal = false;
      this.swipeAnchorX = x;
      this.lastHorizontalAt = time;
    }

    if (this.armed) {
      // Se o dedo inverteu a direção vertical significativamente, reancora no ponto de inversão.
      if (stepDy !== 0 && Math.abs(stepDy) > 2) {
        const dir: -1 | 1 = stepDy < 0 ? -1 : 1;
        if (this.vertDir !== 0 && dir !== this.vertDir && Math.abs(dy) < baseLimit * 0.7) {
          this.y = y - stepDy;
        }
        this.vertDir = dir;
        this.last = time;
      } else if (Math.abs(stepDx) < 2 && time - this.last > STATIONARY_REANCHOR_MS) {
        // Só reancora se o dedo ficou realmente parado (nunca apaga swipe diagonal em movimento!).
        this.y = y;
        this.swipeAnchorX = x;
        this.last = time;
        this.vertDir = 0;
      }

      const nextDy = y - this.y;
      // Filtra tremor vertical (23–48 px) quando há grande deslocamento horizontal contínuo.
      const steerPenalty = Math.max(0, Math.abs(x - this.swipeAnchorX) - 40) * 0.18;
      const effectiveLimit = Math.min(64, baseLimit + steerPenalty);

      if (Math.abs(nextDy) >= effectiveLimit) {
        const isUp = nextDy < 0;
        c.action = isUp ? 'jump' : 'slide';
        c.gesture = isUp ? 'swipe_up' : 'swipe_down';
        this.armed = false;
        this.firedVertical = true;
        this.last = time;
        this.y = y;
        this.swipeAnchorX = x;
        this.vertDir = 0;
      }
    } else {
      // Enquanto desarmado, acompanha o dedo e só rearma após breve pausa ou mudança clara.
      if (time - this.last > 105 && Math.abs(stepDy) < 4) {
        this.armed = true;
        this.last = time;
        this.y = y;
        this.swipeAnchorX = x;
        this.vertDir = 0;
      } else {
        if (Math.abs(stepDy) > 3) this.last = time;
        this.y = y;
      }
    }
  }

  up(id: number, time?: number, c?: Steering): boolean {
    if (id !== this.id) return false;
    if (c !== undefined) {
      if (this.holding) {
        this.holding = false;
        c.holding = false;
        c.gesture = 'hold_end';
      } else if (
        !this.firedVertical &&
        !this.firedHorizontal &&
        this.movedDist < TAP_MAX_TRAVEL_PX &&
        (time === undefined || time - this.downTime <= TAP_MAX_DURATION_MS)
      ) {
        c.gesture = 'tap';
      }
    }
    this.id = -1;
    this.holding = false;
    return true;
  }

  key(code: string, pressed: boolean, c: Steering): void {
    if (code === 'KeyA' || code === 'ArrowLeft') {
      this.left = pressed;
      if (pressed) c.gesture = 'swipe_left';
    }
    if (code === 'KeyD' || code === 'ArrowRight') {
      this.right = pressed;
      if (pressed) c.gesture = 'swipe_right';
    }
    if (pressed && (code === 'Space' || code === 'ArrowUp' || code === 'KeyW')) {
      c.action = 'jump';
      c.gesture = 'swipe_up';
    }
    if (pressed && (code === 'ArrowDown' || code === 'KeyS')) {
      c.action = 'slide';
      c.gesture = 'swipe_down';
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') {
      c.holding = pressed;
      c.gesture = pressed ? 'hold_start' : 'hold_end';
    }
    if (pressed && code === 'KeyF') {
      c.gesture = 'tap';
    }
    c.axis = Number(this.right) - Number(this.left);
  }

  cancel(c: Steering, x: number): void {
    this.left = this.right = false;
    this.id = -1;
    this.holding = false;
    c.reset(x);
  }
}
