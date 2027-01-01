import { clamp, EDGE } from '../modes/parkour/arara-course';
import type { Steering } from '../modes/parkour/arara-race';
import { DEFAULT_CONTROL_CONFIG } from './contracts';

const HOLD_THRESHOLD_MS = DEFAULT_CONTROL_CONFIG.holdThresholdSec * 1000;
const TAP_MAX_TRAVEL_PX = 16;
const TAP_MAX_DURATION_MS = 240;
const REARM_MS = 120;
const VERTICAL_SLOPE = 0.55;
const LATERAL_LIMIT = EDGE - 0.35;

// Abaixo de 1% da largura, o dedo pode tremer sem tirar o atleta da linha.
// A curva se une ao ganho original com a mesma inclinação a partir de 17,5%.
function lateralOffset(dx: number, width: number): number {
  const travel = Math.abs(dx) / width;
  if (travel <= 0.01) return 0;
  const fine = Math.max(0, 1 - (travel - 0.01) / 0.165);
  return Math.sign(dx) * 12 * (travel - (0.01 + 0.6 * (travel - 0.01)) * fine * fine);
}

/**
 * Um polegar controla X continuamente. Cada puxada vertical mede seu próprio
 * trecho do gesto, sem reutilizar a origem do flick nem a do arraste lateral.
 */
export class AraraInput {
  private id = -1;
  private origin = 0;
  private originY = 0;
  private downTime = 0;
  private lastX = 0;
  private lastY = 0;
  private anchor = 0;
  private width = 1;
  private left = false;
  private right = false;
  private movedDist = 0;
  private firedVertical = false;
  private firedHorizontal = false;
  private holding = false;
  private travelX = 0;
  private pullUp = 0;
  private pullDown = 0;
  private scoreUp = 0;
  private scoreDown = 0;
  private lastPullAt = 0;
  private lockedDirection = 0;

  down(id: number, x: number, y: number, width: number, time: number, at: number): boolean {
    if (this.id !== -1) return false;
    this.id = id;
    this.origin = this.travelX = this.lastX = x;
    this.originY = this.lastY = y;
    this.downTime = this.lastPullAt = time;
    this.anchor = at;
    this.width = Math.max(1, width);
    this.movedDist = 0;
    this.firedVertical = this.firedHorizontal = this.holding = false;
    this.lockedDirection = 0;
    this.clearPulls();
    return true;
  }

  private clearPulls(): void {
    this.pullUp = this.pullDown = this.scoreUp = this.scoreDown = 0;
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

    const dx = x - this.origin;
    const dy = y - this.originY;
    const stepY = y - this.lastY;
    const stepX = x - this.lastX;
    this.movedDist = Math.max(this.movedDist, Math.hypot(dx, dy));
    this.lastX = x;
    this.lastY = y;

    if (stepX !== 0) {
      const offset = lateralOffset(dx, this.width);
      const target = this.anchor + offset;
      c.target = clamp(target, -LATERAL_LIMIT, LATERAL_LIMIT);
      // Se encostou na borda, a correção contrária já vale no próximo pixel.
      this.anchor += c.target - target;
    }
    if (this.movedDist < TAP_MAX_TRAVEL_PX) this.pollHold(time, c);

    // Acompanha o percurso em X com folga para ruído subpixel. Contar a ida
    // e a volta evita que um zigue-zague se passe por um swipe vertical.
    const xFiltered = clamp(this.travelX, x - 2, x + 2);
    const sideways = Math.abs(xFiltered - this.travelX);
    this.travelX = xFiltered;
    const cost = VERTICAL_SLOPE * sideways;

    // Duas projeções independentes. Um trecho dominado por X descarta a
    // deriva em Y. Virar o dedo para cima/baixo começa uma puxada local,
    // mesmo depois de atravessar a tela e sem reinício periódico por tempo.
    this.scoreUp = Math.max(0, this.scoreUp - stepY - cost);
    this.scoreDown = Math.max(0, this.scoreDown + stepY - cost);
    this.pullUp = this.scoreUp > 0 ? this.pullUp - stepY : 0;
    this.pullDown = this.scoreDown > 0 ? this.pullDown + stepY : 0;

    if (Math.abs(stepY) > cost) {
      this.lastPullAt = time;
    } else if (this.lockedDirection && time - this.lastPullAt >= REARM_MS) {
      this.lockedDirection = 0;
      this.clearPulls();
    }

    const limit = clamp(this.width * 0.105, 34, 52);
    const up = this.lockedDirection !== -1 && this.pullUp >= limit && this.scoreUp >= limit * 0.1;
    const down = this.lockedDirection !== 1 && this.pullDown >= limit && this.scoreDown >= limit * 0.1;
    if (up || down) {
      c.action = up ? 'jump' : 'slide';
      c.gesture = up ? 'swipe_up' : 'swipe_down';
      this.lockedDirection = up ? -1 : 1;
      this.firedVertical = true;
      this.clearPulls();
    } else if (
      !this.firedHorizontal && !this.firedVertical &&
      Math.abs(dx) >= clamp(this.width * 0.14, 48, 76) &&
      Math.abs(dy) < Math.abs(dx) * 0.4 &&
      time - this.downTime <= 140
    ) {
      c.gesture = dx < 0 ? 'swipe_left' : 'swipe_right';
      this.firedHorizontal = true;
    }
  }

  /** Uma confirmação contextual só substitui um toque curto, nunca um arraste. */
  up(id: number, time?: number, c?: Steering, tap: Steering['gesture'] = 'tap'): boolean {
    if (id !== this.id) return false;
    if (c !== undefined) {
      if (this.holding) {
        this.holding = false;
        c.holding = false;
        if (!this.firedVertical && !this.firedHorizontal) c.gesture = 'hold_end';
      } else if (
        !this.firedVertical &&
        !this.firedHorizontal &&
        this.movedDist < TAP_MAX_TRAVEL_PX &&
        (time === undefined || time - this.downTime <= TAP_MAX_DURATION_MS)
      ) {
        if (tap) c.gesture = tap;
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
