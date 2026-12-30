import { describe, it, expect } from 'vitest';
import { AraraInput } from '../../core/arara-input';
import { Athlete, AraraRace, Steering, type Event } from './arara-race';
import { courseAt, courses, LENGTH } from './arara-course';

const base = courses[0]!;
const silent = () => {};
function until(r: AraraRace, at: number) {
  for (let i = 0; i < 1800 && r.player.distance < at && !r.player.cause; i++) r.step();
  expect(r.player.cause).toBe('');
  expect(r.player.distance).toBeGreaterThanOrEqual(at);
}

describe('um polegar', () => {
  it('movimenta e salta em qualquer ponto da tela, inverte e rearma o mesmo dedo', () => {
    const input = new AraraInput(),
      c = new Steering();
    expect(input.down(6, 150, 400, 400, 0, 0.24)).toBe(true);
    expect(input.down(3, 170, 600, 400, 0, 0)).toBe(false);
    input.move(3, 90, 10, 10, c);
    expect(c.action).toBe('');
    input.move(6, 250, 339, 30, c);
    expect(c.target).toBeCloseTo(3.24);
    expect(c.action).toBe('jump');
    c.action = '';
    input.move(6, 80, 260, 79, c);
    expect(c.action).toBe('');
    expect(c.target).toBeCloseTo(-1.86);
    input.move(6, 80, 260, 220, c);
    input.move(6, 80, 310, 245, c);
    expect(c.action).toBe('slide');
    input.up(6);
    expect(input.down(3, 90, 150, 400, 300, -1.86)).toBe(true);
    input.key('KeyD', true, c);
    input.cancel(c, 0.5);
    expect(c).toMatchObject({ axis: 0, action: '', target: 0.5 });
    input.move(3, 270, 340, 530, c);
    expect(c.target).toBe(0.5);
  });
  it('limita a aceleração e a correção no ar, sem voltar a uma faixa', () => {
    const a = new Athlete(silent),
      b = new Athlete(silent);
    b.controls.action = 'jump';
    a.step(base);
    b.step(base);
    a.controls.target = b.controls.target = 2.71;
    a.step(base);
    b.step(base);
    expect(b.vx).toBeGreaterThan(0);
    expect(b.vx).toBeLessThan(a.vx);
    for (let i = 0; i < 80; i++) a.step(base);
    expect(a.x).toBeCloseTo(2.71, 4);
  });
});

describe('Voo da Arara', () => {
  it('protege os seis primeiros segundos em mil sementes', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const race = new AraraRace(seed);
      for (let i = 0; i < 360; i++) race.step();
      expect(race.player.distance).toBeCloseTo(84);
      expect(race.player.cause).toBe('');
    }
  });
  it('aceita salto até 100 ms depois da borda e antecipa a próxima ação por 170 ms', () => {
    const a = new Athlete(silent);
    a.distance = 130.95;
    a.controls.target = a.x = -3;
    for (let i = 0; i < 4; i++) a.step(base);
    expect(a.vy).toBeLessThan(0);
    a.controls.action = 'jump';
    a.step(base);
    expect(a.vy).toBeGreaterThan(12);
    const b = new Athlete(silent);
    b.controls.action = 'jump';
    for (let i = 0; i < 42; i++) b.step(base);
    b.controls.action = 'jump';
    for (let i = 0; i < 9; i++) b.step(base);
    expect(b.vy).toBeGreaterThan(9);
  });
  it('a queda sem salto e a barreira encerram a corrida com causas diferentes', () => {
    const a = new Athlete(silent),
      b = new Athlete(silent);
    a.x = a.controls.target = b.x = b.controls.target = -3;
    a.distance = 130;
    b.distance = 139;
    for (let i = 0; i < 60; i++) {
      a.step(base);
      b.step(base);
    }
    expect(a.cause).toMatch(/Queda/);
    expect(b.cause).toMatch(/barreira/);
  });
  it('deixa a linha baixa passar sob a ponte sem ser sugada para o teto', () => {
    expect(base.floor(3.3, 91, 1)).toBeCloseTo(0.618, 2);
    expect(base.floor(3.3, 91, -2)).toBe(-3.1);
    const r = new AraraRace();
    r.player.controls.target = 4;
    until(r, 73);
    expect(r.player.motion).toBe('wall');
    until(r, 90);
    expect(r.player.y).toBeLessThan(-1);
    until(r, 92);
    expect(r.player.boost).toBe(-2);
    until(r, 110);
    expect(r.player.y).toBeCloseTo(0);
  });
  it('não atravessa a lateral da rampa', () => {
    const a = new Athlete(silent);
    a.distance = 59;
    a.y = -0.8;
    a.controls.target = 5;
    for (let i = 0; i < 20; i++) a.step(base);
    expect(a.x).toBeLessThan(1.58);
    expect(a.grounded).toBe(true);
  });
  it('permite atravessar o cano por baixo e fazer dois saltos curtos', () => {
    const r = new AraraRace(2, false),
      a = r.player;
    until(r, 152);
    a.controls.target = -2;
    until(r, 170);
    a.controls.action = 'slide';
    until(r, 176);
    expect(a.boost).toBe(1.5);
    until(r, 225);
    a.controls.target = 0;
    until(r, 278);
    a.controls.action = 'jump';
    until(r, 294);
    a.controls.action = 'jump';
    until(r, 364);
    expect(r.result).toBe('Percurso completo');
    expect(r.rival.distance).toBe(0);
  });
  function play(route: 'wall' | 'market' | 'neutral') {
    const events: Event[] = [];
    const r = new AraraRace(42, true, (e) => events.push(e)),
      a = r.player;
    a.controls.target = route === 'wall' ? 4 : route === 'market' ? -1.98 : 0;
    until(r, 75);
    if (route === 'market') a.controls.action = 'slide';
    until(r, 81);
    expect(r.rival.motion).toBe('slide');
    if (route === 'wall') a.controls.action = 'jump';
    until(r, 98);
    a.controls.target = 1.15;
    until(r, 156);
    a.controls.target = 3.7;
    until(r, 194);
    a.controls.target = -2;
    until(r, 235);
    a.controls.target = 2.8;
    until(r, 390);
    return { r, events };
  }
  it('decide no arco, repete a revanche e continua sem travar a pista', () => {
    const { r, events } = play('wall');
    expect(r.result).toBe('Vitória');
    expect(r.margin).toBeCloseTo(0.126332, 6);
    expect(r.player.tower).toBeGreaterThan(r.rival.tower);
    expect(events).toContain('overtake');
    expect(events.filter((e) => e === 'train')).toHaveLength(1);
    expect(events.filter((e) => e === 'finish')).toHaveLength(1);
    expect(play('wall').r.margin).toBe(r.margin);
    expect(play('market').r.result).toBe('Empate');
    expect(play('neutral').r.result).toBe('2º lugar');
    expect(r.rival.finish - r.player.finish).toBeCloseTo(r.margin);
    expect(r.player.lap).toBe(1);
  });
});

it('reproduz 10 mil voltas e ligações reais, de 12 a 24 m/s com bônus', () => {
  const seen = new Set<number>();
  let total = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const a = new Athlete(silent);
    // Uma trajetória fisicamente executável por ligação. Nunca redefinir
    // corpo, estado aéreo ou velocidade lateral ao mudar a origem local.
    while (a.lap < 25) {
      const lap = a.lap;
      const course = courseAt(seed, lap);
      seen.add(course.variant);
      const pace = [12, 14, 19, 24][(seed + lap) % 4]!;
      const start = a.time;
      while (a.lap === lap) {
        const d = a.local;
        a.controls.target =
          d < 100
            ? 0
            : d < 121
              ? -0.4 * course.highSide
              : d < 151
                ? 0
                : d < 187
                  ? 1.8
                  : d < 253
                    ? 0
                    : d < 302
                      ? 2.5
                      : 0;
        a.step(course, pace);
        if (a.cause || a.time - start > 35 || !Number.isFinite(a.distance)) {
          throw new Error(
            JSON.stringify({
              step: Math.round(a.time * 60), action: a.controls.action, variant: course.variant,
              seed,
              lap,
              pace,
              d,
              x: a.x,
              target: a.controls.target,
              cause: a.cause,
            }),
          );
        }
      }
      total++;
    }
    expect(a.distance).toBeGreaterThanOrEqual(25 * LENGTH);
  }
  expect(total).toBe(10000);
  expect(seen.size).toBe(16);
}, 90000);
