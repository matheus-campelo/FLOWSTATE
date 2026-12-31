import { describe, expect, it } from 'vitest';
import { AraraRace } from './arara-race';
import { COURSE_BITSET_CAPACITY, courseAt } from './arara-course';
import { DROP_S, LINE_END, M0bLine, RAIL_END, RAIL_HEIGHT, RAIL_START, TARGET_X } from './m0b-line';

function trialRun() {
  const line = new M0bLine();
  const race = new AraraRace(42, true, undefined, line);
  const a = race.player;
  const c = a.controls;
  function go(s: number) {
    for (let i = 0; i < 1600 && !line.finished && a.distance < s && !a.cause; i++) race.step();
    expect(a.cause).toBe('');
    expect(a.distance).toBeGreaterThanOrEqual(s);
  }
  const jump = (s: number) => {
    go(s);
    c.gesture = 'swipe_up';
    c.action = 'jump';
  };
  const aim = (s: number, x: number) => {
    go(s);
    c.target = x;
  };
  const tap = (s: number) => {
    go(s);
    c.gesture = 'tap';
  };
  const finish = () => {
    go(LINE_END);
    for (let i = 0; i < 120 && !line.finished; i++) race.step();
    expect(line.finished).toBe(true);
    expect(line.elapsed).toBeGreaterThanOrEqual(15);
    expect(line.elapsed).toBeLessThanOrEqual(25);
  };
  return { line, race, a, c, go, jump, aim, tap, finish };
}

describe('M0b isolado · uma linha da laje ao skate', () => {
  it('não altera a pista padrão, a rival, o pool ou as capacidades de coleta', () => {
    const base = courseAt(42, 0);
    const before = JSON.stringify(base);
    const { line, race } = trialRun();
    expect(JSON.stringify(base)).toBe(before);
    expect(line.course).not.toBe(base);
    expect(line.course.hazards.filter(h => h.kind === 'grind_rail')).toHaveLength(1);
    expect(line.course.collectibles.length).toBeLessThanOrEqual(COURSE_BITSET_CAPACITY);
    expect(race.duel).toBe(false);
    const normal = new AraraRace(42);
    expect(normal.trial).toBeUndefined();
    expect(normal.duel).toBe(true);
  });

  it('chega pela linha baixa sem comando e mantém acesso ao ollie comum', () => {
    const { a, line, go, finish, jump } = trialRun();
    go(DROP_S - 1);
    expect(line.onBoard).toBe(false);
    go(182);
    expect(line.onBoard).toBe(true);
    expect(line.landing).toBe('safe');
    jump(203);
    go(206);
    expect(a.y).toBeGreaterThan(0.6);
    expect(a.y).toBeLessThan(RAIL_HEIGHT);
    finish();
    expect(line.grindS).toBe(0);
    expect(a.flow).toBeGreaterThan(0);
  });

  it('leva combo, pontos e velocidade do parkour ao skate e banca com a saída do grind', () => {
    const { a, line, go, tap, jump, aim, finish } = trialRun();
    const moves: string[] = [];
    a.eventBus.on('combo:trick', e => moves.push(e.trickName));
    tap(19);
    aim(38, 3.7);
    jump(76);
    go(102);
    expect(line.route).toBe('mural');
    tap(113);
    aim(144, TARGET_X);
    tap(156);
    jump(176);
    go(178);
    const pending = a.combo.pendingFlow, bank = a.combo.flowScore, speed = a.speed;
    expect(pending).toBeGreaterThan(0);
    expect(speed).toBeGreaterThan(17);
    go(183);
    expect(line.entryBank).toBe(bank);
    expect(line.entryPending).toBe(pending);
    expect(line.entrySpeed).toBeCloseTo(speed);
    expect(a.combo.pendingFlow).toBe(pending);
    go(196);
    expect(line.landing).toBe('clean');
    expect(line.landingSpeed).toBeCloseTo(speed);
    expect(a.combo.pendingFlow).toBeGreaterThan(pending);
    expect(a.combo.chainCount).toBe(line.entryLinks + 1);
    jump(203);
    go(219);
    expect(a.motion).toBe('grind');
    expect(a.y).toBeCloseTo(RAIL_HEIGHT);
    expect(line.grindS).toBeGreaterThanOrEqual(RAIL_START);
    const amount = a.combo.pendingFlow;
    jump(231);
    go(235);
    expect(a.motion).toBe('jump');
    expect(line.grindMeters).toBeGreaterThan(12);
    expect(line.grindMeters).toBeLessThan(RAIL_END - RAIL_START);
    go(252);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.flow).toBeGreaterThan(bank + amount);
    expect(moves.slice(-5)).toEqual(['Salto Alto', 'Pouso no skate', 'Ollie', 'Grind', 'Saída do grind']);
    finish();
  });

  it('o mesmo gesto no mesmo metro alcança o trilho apenas com a velocidade extra da claraboia', () => {
    for (const fast of [false, true]) {
      const { line, aim, tap, jump, finish } = trialRun();
      aim(fast ? 143 : 161, TARGET_X);
      if (fast) tap(156);
      jump(176);
      jump(201);
      finish();
      expect(line.landing).toBe('clean');
      expect(line.ollieS).toBeCloseTo(201, 0);
      expect(line.grindS > 0).toBe(fast);
    }
  });

  it('pousar fora do desenho perde só a sequência pendente e permite uma nova manobra', () => {
    const { a, line, go, aim, tap, jump, finish } = trialRun();
    tap(19);
    aim(143, TARGET_X);
    tap(156);
    jump(176);
    aim(178, -1.4);
    go(196);
    expect(line.landing).toBe('missed');
    expect(a.flow).toBeGreaterThanOrEqual(line.entryBank);
    expect(a.combo.pendingFlow).toBe(0);
    aim(197, TARGET_X);
    jump(203);
    go(205);
    expect(a.lastMove).toBe('Ollie');
    finish();
    expect(line.grindS).toBe(0);
    expect(a.flow).toBeGreaterThan(line.entryBank);
  });

  it('deixar passar o corrimão banca sem bônus e o retry limpa a tentativa sem trocar a pista', () => {
    const { a, line, race, go, aim, jump, finish } = trialRun();
    const course = line.course;
    aim(161, TARGET_X);
    jump(176);
    go(198);
    const pending = a.combo.pendingFlow;
    const bank = a.flow;
    expect(line.charged).toBe(true);
    go(216);
    expect(line.charged).toBe(false);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.flow).toBeGreaterThanOrEqual(bank + pending);
    finish();
    const elapsed = line.elapsed;
    race.step();
    expect(line.elapsed).toBe(elapsed);
    race.reset();
    expect(line.course).toBe(course);
    expect(line.onBoard || line.finished || line.charged).toBe(false);
    expect(line.landing).toBe('pending');
    expect(line.elapsed + line.grindMeters + line.entryPending + a.flow + a.distance).toBe(0);
    finish();
    expect(line.landing).toBe('safe');
  });

  it('mantém jogáveis 1.024 tentativas com trajetórias e trocas de direção reproduzíveis', () => {
    const { line, race, a, c } = trialRun();
    let seed = 10;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 1024; i++) {
      race.reset();
      for (let t = 0; t < 1500 && !line.finished && !a.cause; t++) {
        if (t % 23 === 0) {
          c.target = 10.8 * random() - 5.4;
          const u = random();
          if (u < 0.16) c.action = 'jump';
          else if (u < 0.33) c.action = 'slide';
        }
        race.step();
      }
      expect(a.cause, 'tentativa ' + i).toBe('');
      expect(line.finished).toBe(true);
      expect(line.elapsed).toBeGreaterThanOrEqual(15);
    }
  }, 20000);
});
