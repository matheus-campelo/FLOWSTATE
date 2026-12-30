import { expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { AraraInput } from '../../core/arara-input';
import { AraraRace, Athlete, Steering, type Action } from './arara-race';
import { courses } from './arara-course';

function replay(marks: number[], minimal = false) {
  const log: unknown[] = [];
  const race = new AraraRace(42, true, (event) => log.push(point(event)));
  const a = race.player;
  let step = 0, index = 0;
  function point(event: string) {
    return { step, event, time: a.time, d: a.distance, x: a.x, y: a.y, v: a.speed, flow: a.flow };
  }
  while (step < 1800 && !a.cause && (!a.finish || !race.rival.finish)) {
    const d = a.distance;
    a.controls.target = minimal ? (d < 194 ? 4 : d < 253 ? 0 : 2.8)
      : d < 98 ? 4 : d < 156 ? 1.15 : d < 194 ? 3.7 : d < 235 ? -2 : 2.8;
    if (d >= (marks[index] ?? Infinity)) {
      a.controls.action = 'jump';
      log.push(point('↑' + marks[index++]));
    }
    race.step();
    step++;
  }
  return { marks, minimal, finish: a.finish, flow: a.flow, rival: race.rival.finish,
    margin: race.margin, result: race.result, cause: a.cause, log };
}

function diagonal(ms: number, sign: number) {
  const input = new AraraInput(), c = new Steering();
  const actions: Action[] = [];
  input.down(1,100,500,390,0,0);
  for (let i = 1; i <= 10; i++) {
    input.move(1,100+i*6,500+sign*i*4,i*ms/10,c);
    if (c.action) actions.push(c.action);
    c.action = '';
  }
  return { ms, sign, target:c.target, actions };
}

function approach(x: number, wall = false, correct = false) {
  const log: string[] = [];
  const a = new Athlete(e => log.push(e));
  a.x = a.controls.target = x;
  a.distance = wall ? 52 : 142;
  let sent = false;
  while (!a.cause && a.distance < (wall ? 99 : 147)) {
    if (correct && a.distance >= 64.2 && !sent) a.controls.target = 4;
    if (a.motion === 'wall' && a.distance >= 81 && !sent) {
      a.controls.action = 'jump';
      sent = true;
    }
    a.step(courses[0]!,14);
  }
  return { x, correct, log, y:a.y, cause:a.cause, flow:a.flow };
}
const duels = [[81],[81,178],[81,280],[81,178,280],[81,174],[81,180],[81,276],[81,282]].map(m => replay(m));
const minimal = replay([81],true);
const swipes = [80,200].flatMap(ms => [-1,1].map(sign => diagonal(ms,sign)));
const barrier = [-0.32,-0.30,-0.12,-2].map(x => approach(x));
const wall = [2.95,3.05,3.15].flatMap(x => [approach(x,true),approach(x,true,true)]);
if (process.env.M0_REPORT) {
  mkdirSync(process.env.M0_REPORT,{recursive:true});
  writeFileSync(process.env.M0_REPORT+'/replays.json', JSON.stringify({duels,minimal,swipes,barrier,wall},null,2)+'\n');
}

it('recompensa as duas decolagens manuais, sem alterar a fita da rival', () => {
  const assisted = duels[0]!, both = duels[3]!;
  for (const r of duels.slice(0,4)) {
    expect(r.cause).toBe('');
    expect(r.rival).toBeGreaterThan(0);
    expect(r.rival - r.finish).toBeCloseTo(r.margin,9);
    expect(r.rival).toBe(assisted.rival);
  }
  for (const r of duels.slice(1,3)) {
    expect(r.flow).toBeGreaterThan(assisted.flow);
    expect(r.finish).toBeLessThanOrEqual(assisted.finish);
    expect(both.flow).toBeGreaterThan(r.flow);
  }
  expect(both.finish).toBeLessThan(assisted.finish);
  expect(both.result).toBe('Vitória');
  expect(minimal.finish).toBeGreaterThan(both.finish);
  expect(minimal.flow).toBeLessThan(both.flow);
  for (const off of duels.slice(4)) expect(off.flow).toBeLessThanOrEqual(assisted.flow);
});
it.each(swipes)('diagonal $ms ms, sinal $sign', ({target,sign,actions}) => {
  expect(target).toBeCloseTo(60*12/390,6);
  expect(actions).toEqual([sign === -1 ? 'jump' : 'slide']);
});
it('preserva o miolo da barreira e perdoa a lateral', () => {
  for (const b of barrier.slice(0,3)) expect(b.cause).toBe('');
  expect(barrier[2]!.log).toEqual([]);
  expect(barrier[3]!.cause).toMatch(/barreira/);
});
it('aceita a correção do mural depois dos 64 m', () => {
  for(const w of wall.filter(w=>w.correct)) {
    expect(w.log).toContain('wall');
    expect(w.y).toBeGreaterThan(0);
    expect(w.flow).toBeGreaterThan(0);
  }
});
