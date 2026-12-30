import { clamp, EDGE } from '../modes/parkour/arara-course';
import type { Steering } from '../modes/parkour/arara-race';

// Referência local móvel para detectar uma puxada vertical durante a curva.
export class AraraInput {
  private id = -1;
  private origin = 0;
  private y = 0;
  private anchor = 0;
  private last = 0;
  private tip = 0;
  private direction = 0;
  private armed = true;
  private width = 1;
  private left = false;
  private right = false;

  down(id: number, x: number, y: number, width: number, time: number, at: number) {
    if (this.id !== -1) return false;
    this.id = id;
    this.origin = x;
    this.anchor = at;
    this.tip = this.y = y;
    this.direction = 0;
    this.width = Math.max(1, width);
    this.last = time;
    this.armed = true;
    return true;
  }
  move(id: number, x: number, y: number, time: number, c: Steering) {
    if (id !== this.id) return;
    c.target = clamp(
      this.anchor + ((x - this.origin) * 12) / this.width,
      -EDGE + 0.35,
      EDGE - 0.35,
    );
    const limit = clamp(this.width * 0.083, 23, 48);
    const dead = limit * 0.16;
    // Extremos, nunca soma de deltas. Reversão volta a medir da ponta.
    const idle = time - this.last;
    if (!this.armed && idle >= 105) this.armed = true;
    if (idle > 300 && this.armed) this.y = this.tip;
    const delta = y - this.tip;
    if (Math.abs(delta) < dead && Math.abs(y - this.y) < limit) return;
    const direction = Math.sign(delta);
    if (direction !== this.direction) {
      this.y = this.tip;
      this.direction = direction;
      this.armed = true;
    }
    this.tip = y;
    this.last = time;
    if (!this.armed) this.y = y;
    if (Math.abs(y - this.y) >= limit && this.armed) {
      c.action = direction < 0 ? 'jump' : 'slide';
      this.armed = false;
      this.y = y;
    }
  }
  up(id: number) {
    if (this.id !== id) return false;
    this.id = -1;
    return true;
  }
  key(code: string, pressed: boolean, c: Steering) {
    if (code === 'KeyA' || code === 'ArrowLeft') this.left = pressed;
    if (code === 'KeyD' || code === 'ArrowRight') this.right = pressed;
    if (pressed && (code === 'Space' || code === 'ArrowUp' || code === 'KeyW')) c.action = 'jump';
    if (pressed && (code === 'ArrowDown' || code === 'KeyS')) c.action = 'slide';
    c.axis = Number(this.right) - Number(this.left);
  }
  cancel(c: Steering, x: number) {
    this.left = this.right = false;
    this.id = -1;
    c.reset(x);
  }
}
