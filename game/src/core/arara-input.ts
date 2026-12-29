import { clamp, EDGE } from '../modes/parkour/arara-course';
import type { Steering } from '../modes/parkour/arara-race';

// Referência local móvel para detectar uma puxada vertical durante a curva.
export class AraraInput {
  private id = -1;
  private origin = 0;
  private y = 0;
  private anchor = 0;
  private last = 0;
  private armed = true;
  private width = 1;
  private left = false;
  private right = false;

  down(id: number, x: number, y: number, width: number, time: number, at: number) {
    if (this.id !== -1) return false;
    this.id = id;
    this.origin = x;
    this.anchor = at;
    this.y = y;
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
    const dy = y - this.y,
      limit = clamp(this.width * 0.083, 23, 48);
    if (time - this.last > 105) {
      this.armed = true;
      this.last = time;
      if (Math.abs(dy) < limit) this.y = y;
    }
    if (Math.abs(dy) >= limit && this.armed) {
      c.action = dy < 0 ? 'jump' : 'slide';
      this.armed = false;
      this.last = time;
      this.y = y;
    } else if (!this.armed) {
      if (Math.abs(dy) > 3) this.last = time;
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
