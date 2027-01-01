import { describe, expect, it } from 'vitest';
import { courseAt } from '../modes/parkour/arara-course';
import { Athlete } from '../modes/parkour/arara-race';
import { parkourCue } from './parkour-cues';

describe('Indicações da pista', () => {
  it('oferece a claraboia logo na largada e destaca o momento do toque', () => {
    const a = new Athlete(() => {});
    const course = courseAt(42, 0);
    expect(parkourCue(a, course)).toContain('claraboia');
    a.distance = 16;
    expect(parkourCue(a, course)).toContain('claraboia');
    a.distance = 18;
    expect(parkourCue(a, course)).toBe('TOQUE!');
    a.x = 4;
    expect(parkourCue(a, course)).not.toBe('TOQUE!');
    a.motion = 'jump';
    expect(parkourCue(a, course)).not.toContain('claraboia');
  });

  it.each([14, 16, 20, 24])('aceita um toque em cada passo que pede TOQUE! a %s m/s', speed => {
    const course = courseAt(42, 0);
    let offers = 0;
    for (let tick = 0; tick < Math.ceil(22 * 60 / speed); tick++) {
      const a = new Athlete(() => {});
      for (let i = 0; i < tick; i++) a.step(course, speed);
      if (parkourCue(a, course) !== 'TOQUE!') continue;
      offers++;
      const at = a.distance;
      let vaults = 0;
      a.eventBus.on('player:vault', () => vaults++);
      a.controls.gesture = 'tap';
      for (let i = 0; i < 32; i++) a.step(course, speed);
      expect(vaults, 'toque a ' + at + ' m').toBe(1);
      expect(a.grazeCount).toBe(0);
    }
    expect(offers).toBeGreaterThanOrEqual(10);
  });

  it('indica as duas saídas do corrimão e da tirolesa', () => {
    const a = new Athlete(() => {});
    for (const motion of ['zip', 'grind'] as const) {
      a.motion = motion;
      expect(parkourCue(a, courseAt(42, 0))).toMatch(/↑.*Salte.*↓.*Role/);
    }
  });

  it('aponta sempre para o lado em que há ponte e só pede desvio se houver tanque à frente', () => {
    const a = new Athlete(() => {});
    const sides = new Set<string>();
    const tracks = new Set([courseAt(42, 0)]);
    for (let seed = 0; seed < 2048 && tracks.size < 65; seed++) tracks.add(courseAt(seed, 1));
    expect(tracks.size).toBe(65);
    for (const course of tracks) {
      a.distance = 121;
      a.x = course.floor(-3, 133, 2) === -Infinity ? -3 : 3;
      const clue = parkourCue(a, course);
      expect(clue).toContain(a.x < 0 ? 'direita' : 'esquerda');
      sides.add(clue);
      a.x *= -1;
      expect(parkourCue(a, course)).not.toContain('Ponte');
      for (const h of course.hazards) {
        if (h.kind !== 'tank') continue;
        a.distance = h.s - 11;
        a.x = (h.left + h.right) / 2;
        expect(parkourCue(a, course)).toContain('tanque');
        a.x *= -1;
        expect(parkourCue(a, course)).not.toContain('tanque');
      }
    }
    expect(sides.size).toBe(2);
  });
});
