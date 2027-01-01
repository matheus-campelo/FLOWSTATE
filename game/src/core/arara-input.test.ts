import { describe, expect, it } from 'vitest';
import { AraraRace, Steering } from '../modes/parkour/arara-race';
import { AraraInput } from './arara-input';

// Replays sintéticos da issue #4. Pontos relativos em px CSS, referência de 390 px.
// Cada amostra é consumida para detectar inclusive um segundo comando no mesmo toque.
type Point = readonly [number, number];
const widths = [320, 360, 390, 430, 768];
const durations = [80, 200];
const sideways: Record<string, readonly Point[]> = {
  arco: [[38, 9], [77, 25], [118, 43], [158, 56], [182, 61]],
  diagonalRasa: [[165, 74]],
  curvaEmS: [[48, 18], [97, 39], [148, 54], [112, 46], [56, 14], [4, -7]],
  inversao: [[70, 18], [144, 39], [76, 58], [12, 72], [-46, 65]],
  oscilacao: [[38, 9], [96, 20], [128, 16], [184, 32], [129, 26], [55, 8]],
};
const deliberate: Record<string, readonly Point[]> = {
  reto: [[1, 23], [2, 42], [0, 61]],
  diagonal: [[28, 20], [57, 38], [85, 60]],
  unicoEvento: [[100, 61]],
  viraNoFim: [[80, 28], [140, 48], [143, 76], [147, 109]],
  voltaNoFim: [[90, -28], [135, -52], [130, -20], [124, 14]],
};

function replay(path: readonly Point[], width: number, duration: number, sx: number, sy: number) {
  const input = new AraraInput();
  const c = new Steering();
  const actions: string[] = [];
  const gestures: string[] = [];
  const consume = () => {
    if (c.action) actions.push(c.action);
    if (c.gesture) gestures.push(c.gesture);
    c.action = c.gesture = '';
  };
  input.down(7, width / 2, 490, width, 0, 0);
  for (let i = 0; i < path.length; i++) {
    const [x, y] = path[i]!;
    input.move(7, width / 2 + (sx * x * width) / 390, 490 + (sy * y * width) / 390,
      (duration * (i + 1)) / path.length, c);
    consume();
  }
  input.up(7, duration, c);
  consume();
  return { actions, gestures, target: c.target };
}

describe('issue #4 · intenção do polegar em retrato', () => {
  for (const [name, path] of Object.entries({ ...sideways, ...deliberate })) {
    it(name, () => {
      const failures: string[] = [];
      for (const w of widths) {
        for (const ms of durations) {
          for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
              const { actions, gestures, target } = replay(path, w, ms, sx, sy);
              const wanted = name in sideways ? '' : sy > 0 ? 'slide' : 'jump';
              if (actions.join(',') !== wanted || (wanted && !gestures.includes(sy > 0 ? 'swipe_down' : 'swipe_up'))) {
                failures.push(`${w}px/${ms}ms (${sx},${sy}) = ${actions.join(',') || 'sem ação'}`);
              }
              if (name === 'diagonal' || name === 'arco') expect(target * sx).toBeGreaterThan(2);
            }
          }
        }
      }
      expect(failures, `${name}: ${failures.length}/40 divergências`).toEqual([]);
    });
  }

  it('ignora tremor em X e atenua as correções curtas sem perder o alcance da bifurcação', () => {
    expect(replay([[3, 0]], 390, 80, 1, 1).target).toBe(0);
    expect(replay([[20, 0]], 390, 80, 1, 1).target).toBeCloseTo(0.38, 1);
    expect(replay([[97.5, 0]], 390, 80, 1, 1).target).toBeCloseTo(3);
    expect(replay([[180, 0]], 390, 80, 1, 1).target).toBeCloseTo(5.25);
  });

  it('aceita a puxada contrária em sequência, sem repetir ao continuar nem ao soltar', () => {
    const path: Point[] = [[1, -58], [1, -91], [2, -84], [2, -88], [0, -30], [0, 14]];
    expect(replay(path, 390, 200, 1, 1).actions).toEqual(['jump', 'slide']);
    expect(replay(path, 390, 200, 1, -1).actions).toEqual(['slide', 'jump']);
    const many = Array.from({ length: 120 }, (_, i): Point => [0, i * 1.4]);
    expect(replay(many, 390, 590, 1, 1).actions).toEqual(['slide']);
  });

  it('não troca o gesto de saída por hold_end se o dedo sobe e solta no mesmo frame', () => {
    const input = new AraraInput();
    const c = new Steering();
    input.down(1, 100, 590, 390, 0, 0);
    input.pollHold(200, c);
    c.gesture = '';
    input.move(1, 110, 525, 240, c);
    input.up(1, 245, c);
    expect(c).toMatchObject({ action: 'jump', gesture: 'swipe_up', holding: false });
  });

  it('o atalho do aviso só confirma o gesto esperado quando o toque é curto e imóvel', () => {
    const input = new AraraInput();
    const c = new Steering();
    input.down(1, 120, 520, 390, 0, 0);
    input.move(1, 124, 523, 35, c);
    input.up(1, 43, c, 'swipe_down');
    expect(c.gesture).toBe('swipe_down');
    c.reset(0);
    input.down(2, 120, 520, 390, 70, 0);
    input.move(2, 224, 525, 120, c);
    input.up(2, 130, c, 'swipe_up');
    expect(c.gesture).toBe('swipe_right');
    expect(c.target).toBeGreaterThan(2);
    expect(c.action).toBe('');
    c.reset(0);
    input.down(3, 120, 520, 390, 155, 0);
    input.move(3, 136, 460, 190, c);
    input.up(3, 208, c, 'swipe_down');
    expect(c).toMatchObject({ gesture: 'swipe_up', action: 'jump' });
    c.reset(0);
    input.down(4, 120, 520, 390, 255, 0);
    input.up(4, 290, c, '');
    expect(c.gesture).toBe('');
  });

  it('corrige sem atraso ao inverter junto à borda e não recua ao saltar', () => {
    const input = new AraraInput();
    const c = new Steering();
    input.down(1, 100, 550, 390, 0, 4);
    input.move(1, 235, 563, 80, c);
    expect(c.target).toBeCloseTo(5.25);
    input.move(1, 215, 558, 105, c);
    expect(c.target).toBeLessThan(4.7);
    const x = c.target;
    input.move(1, 215, 490, 190, c);
    expect(c.target).toBe(x);
    expect(c.action).toBe('jump');
  });

  it('não acumula tremor parado, inclusive em uma sequência de alta frequência', () => {
    const jitter: Point[] = Array.from({ length: 26 }, (_, i) => [i % 2, 2 - i % 4]);
    expect(replay(jitter, 390, 80, 1, 1).gestures).toEqual(['tap']);
    expect(replay(jitter, 390, 200, 1, 1).gestures).toEqual(['hold_start', 'hold_end']);
  });

  it('cancela gesto pendente sem tap, hold ou reação ao dedo antigo', () => {
    const input = new AraraInput();
    const c = new Steering();
    input.down(1, 20, 415, 320, 0, 2);
    input.move(1, 60, 350, 40, c);
    input.cancel(c, 1.1);
    expect(input.up(1, 80, c)).toBe(false);
    expect(input.pollHold(220, c)).toBe(false);
    expect(input.down(2, 210, 400, 320, 230, 1.1)).toBe(true);
    input.move(1, 0, 320, 240, c);
    expect(c).toMatchObject({ action: '', gesture: '', holding: false, target: 1.1 });
  });
});

describe('issue #4 · replays na física a 60 Hz', () => {
  for (const w of widths) {
    it(`dirige no mercado e no mural e salta das duas rampas em ${w} px`, () => {
      const input = new AraraInput();
      const race = new AraraRace(42, false);
      const a = race.player;
      const c = a.controls;
      function until(at: number) {
        for (let i = 0; i < 1800 && !a.cause && a.distance < at; i++) race.step();
        expect(a.cause).toBe('');
        expect(a.distance).toBeGreaterThanOrEqual(at);
      }
      function stroke(x: number, y: number) {
        const t = a.time * 1000;
        const start = w / 2;
        input.down(2, start, 520, w, t, a.x);
        input.move(2, start + (x * w) / 390, 520 + (y * w) / 390, t + 80, c);
        input.up(2, t + 80, c);
      }

      until(38);
      stroke(-62, -23);
      until(76);
      stroke(0, 64);
      until(79);
      expect(a.motion).toBe('slide');
      expect(a.lastMove).toBe('Rasteira');

      race.reset();
      until(39);
      const t = a.time * 1000;
      input.down(3, 0.2 * w, 505, w, t, a.x);
      for (let i = 1; i <= 12; i++) {
        input.move(3, 0.2 * w + (i * w) / 36, 505 + (i * w) / 90, t + i * 1000 / 60, c);
        expect(c.action).toBe('');
        race.step();
      }
      until(78);
      expect(a.motion).toBe('wall');
      input.move(3, 0.52 * w, 475, a.time * 1000, c);
      input.up(3, a.time * 1000, c);
      expect(c.action).toBe('jump');
      until(85);
      expect(a.motion).toBe('jump');
      until(107);
      expect(a.x).toBeCloseTo(3.4, 1);
      stroke(-75, -25);
      until(156);
      stroke(55, 12);
      until(177);
      stroke(1, -65);
      until(178);
      expect(a.motion).toBe('jump');
      expect(a.boost).toBe(2.5);
      until(196);
      stroke(-160, -61);
      until(224);
      stroke(170, 69);
      until(278.5);
      stroke(-2, -70);
      until(280);
      expect(a.motion).toBe('jump');
      expect(a.boost).toBe(2.5);
      until(361);
    });
  }
});
