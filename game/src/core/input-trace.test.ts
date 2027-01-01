import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Steering } from '../modes/parkour/arara-race';
import { AraraInput } from './arara-input';
import { InputTrace, type TraceSample } from './input-trace';

function point(clientX: number, clientY: number, timeStamp: number, pointerId = 1) {
  return { clientX, clientY, timeStamp, pointerId };
}

/** Reproduz só o reconhecedor de um dedo. O jogador pode ter soltado o dedo entre dois passos. */
function replay(samples: TraceSample[]) {
  const input = new AraraInput();
  const c = new Steering();
  let tick = -1, started = false, complete = 0;
  for (const s of samples) {
    if (s.phase === 'down') {
      input.cancel(c, s.target);
      input.down(1, s.px, s.py, s.width, s.atMs, s.athleteX);
      started = true;
      tick = s.tick;
      c.action = s.action;
      c.gesture = s.gesture;
      continue;
    }
    if (!started) continue; // O começo de um arraste pode ter saído da janela.
    if (tick !== s.tick) {
      c.gesture = c.action = '';
      tick = s.tick;
    }
    if (s.phase === 'cancel') {
      input.cancel(c, s.athleteX);
      started = false;
      continue;
    }
    if (s.phase === 'hold') input.pollHold(s.atMs, c);
    else input.move(1, s.px, s.py, s.atMs, c);
    if (s.phase === 'up') {
      input.up(1, s.atMs, c, s.tap);
      started = false;
      complete++;
    }
    const label = 'corrida ' + s.run + ' · passo ' + s.tick + ' · ' + s.phase;
    expect(c.action, label).toBe(s.action);
    expect(c.gesture, label).toBe(s.gesture);
    expect(c.target, label).toBeCloseTo(s.target, 6);
  }
  return complete;
}

describe('Gravação voluntária de controles', () => {
  it('preserva toque contextual, gesto vertical, sustentação e correção lateral entre passos', () => {
    const trace = new InputTrace();
    const input = new AraraInput();
    const c = new Steering();
    const start = point(77, 381, 800);
    const down = () => {
      c.reset();
      input.down(1, 77, 381, 390, 800, 0.8);
      trace.record('down', start, 1, 75, 0.8, 18, c, '', 390, 844);
    };
    down();
    trace.record('move', point(1, 1, 850, 2), 1, 78, 1.4, 19, c);
    input.move(1, 160, 392, 877, c);
    trace.record('move', point(160, 392, 877), 1, 79, 1.6, 19, c);
    c.gesture = '';
    input.move(1, 170, 290, 955, c);
    input.up(1, 955, c);
    trace.record('up', point(170, 290, 955), 1, 84, 1.7, 20, c, 'tap');
    down();
    input.up(1, 853, c, 'swipe_down');
    trace.record('up', point(77, 381, 853), 1, 78, 1.5, 19, c, 'swipe_down');
    down();
    input.pollHold(1190, c);
    trace.record('hold', 1190, 1, 98, 2, 24, c);
    input.up(1, 1200, c);
    trace.record('up', point(77, 381, 1200), 1, 98, 2, 24, c, 'tap');
    const data = trace.report();
    expect(data.samples).toHaveLength(8);
    expect(data.samples.map(s => s.gesture)).toEqual([
      '', 'swipe_right', 'swipe_up', '', 'swipe_down', '', 'hold_start', 'hold_end',
    ]);
    expect(data.samples[0]?.atMs).toBe(0);
    expect(data.samples[2]?.atMs).toBe(155);
    expect(data.samples[0]).not.toHaveProperty('pointerId');
    expect(replay(data.samples)).toBe(3);
  });

  it('limita o histórico, ignora movimentos sem captura e cancela ao mudar de tela', () => {
    const trace = new InputTrace(3);
    const c = new Steering();
    const p = point(5, 60, 10);
    trace.record('down', p, 1, 0, 0, 0, c, '', 390, 844);
    trace.record('move', p, 1, 1, 0, 0, c);
    trace.record('cancel', 19, 1, 2, 0, 0, c);
    const snapshot = trace.report();
    trace.record('move', p, 1, 3, 0, 0, c);
    trace.record('up', p, 1, 3, 0, 0, c);
    trace.record('down', p, 2, 0, 0, 0, c, '', 320, 568);
    trace.record('cancel', 33, 2, 0, 0, 0, c);
    const data = trace.report();
    expect(data.discarded).toBe(2);
    expect(snapshot.samples[0]?.width).toBe(390);
    expect(data.samples.map(s => s.phase)).toEqual(['cancel', 'down', 'cancel']);
    expect(data.samples[2]).toMatchObject({ run: 2, px: 5, py: 60, width: 320, height: 568, atMs: 23 });
    expect(replay(data.samples)).toBe(0);
  });

  const path = process.env.FLOWSTATE_QA_GESTOS;
  if (path) it('reproduz as amostras exportadas pelo campo de jogo', () => {
    const report = JSON.parse(readFileSync(path, 'utf8'));
    expect(report.format).toBe('flowstate-playtest-v1');
    expect(replay(report.touchTrace.samples)).toBeGreaterThan(0);
  });
});
