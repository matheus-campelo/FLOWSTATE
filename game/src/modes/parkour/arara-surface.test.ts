import { describe, expect, it } from 'vitest';
import { AraraCourse, LENGTH, courseAt, courses } from './arara-course';
import { Athlete } from './arara-race';

const base = courses[0]!;
const silent = () => {};
function athlete(s: number, x: number, y = 0) {
  const a = new Athlete(silent);
  a.distance = s;
  a.x = a.controls.target = x;
  a.y = y;
  return a;
}

function reach(a: Athlete, goal: number, course = base, speed?: number) {
  for (let i = 0; i < 1200 && a.distance < goal && !a.cause; i++) a.step(course, speed);
  expect(a.distance, a.cause).toBeGreaterThanOrEqual(goal);
}

describe('Voo da Arara · manobras nos pontos de contato', () => {
  it('confere o degrau lateral no mesmo metro usado pela gravidade', () => {
    // 1,44 m depois do começo da rampa, a altura ainda é 18,5 cm. Ao fim
    // deste passo a testa está acima do limite de 19 cm e deve defletir.
    const a = athlete(166.44, -0.02);
    a.controls.target = 3;
    a.step(base, 14);
    expect(a.x).toBeLessThanOrEqual(0);
    expect(a.grounded).toBe(true);
    expect(a.floor).toBe(0);
  });

  it('aceita o toque 150 ms adiantado na claraboia uma vez e esquece um toque muito anterior', () => {
    for (const offset of [0, 0.15, 0.25]) {
      const a = athlete(19.5 - 14 * offset, 0);
      let vaults = 0;
      a.eventBus.on('player:vault', () => vaults++);
      a.controls.gesture = 'tap';
      reach(a, 25);
      expect(vaults).toBe(offset > 0.17 ? 0 : 1);
      expect(a.grazeCount).toBe(offset > 0.17 ? 1 : 0);
    }
  });

  it('não perde o impulso na sobreposição entre entrada e saída da parede', () => {
    for (const s of [75, 75.5, 76, 78, 80]) {
      const a = athlete(54, 4, 0.12);
      let entries = 0;
      let prompts = 0;
      a.eventBus.on('player:wall_run_start', () => entries++);
      a.eventBus.on('qte:start', () => prompts++);
      reach(a, s);
      expect(a.motion).toBe('wall');
      expect(a.qte.qteId).toBe('mural_exit');
      a.controls.action = 'jump';
      a.controls.gesture = 'swipe_up';
      a.step(base);
      expect(a.motion).toBe('jump');
      expect(a.qte.active).toBe(false);
      reach(a, 103);
      expect(entries).toBe(1);
      expect(prompts).toBe(1);
      expect(a.qte.hitsCount).toBe(1);
      expect(a.grazeCount).toBe(0);
      expect(a.combo.totalCashIns).toBe(1);
    }
  });

  it('tocar no aviso de saída também executa o salto premiado', () => {
    const a = athlete(54, 4, 0.12);
    reach(a, 77);
    expect(a.submitQteGesture('tap')).toBe(true);
    reach(a, 82);
    expect(a.motion).toBe('jump');
    expect(a.vy).toBeGreaterThan(0);
    reach(a, 102);
    expect(a.grazeCount).toBe(0);
  });

  it('aproveita os 150 ms de antecipação da saída sem grudar de novo no mural', () => {
    const a = athlete(54, 4, 0.12);
    reach(a, 72.9);
    a.controls.gesture = 'swipe_up';
    a.controls.action = 'jump';
    a.step(base);
    expect(a.motion).toBe('wall');
    reach(a, 77);
    expect(a.motion).toBe('jump');
    expect(a.qte.hitsCount).toBe(1);
    expect(a.controls.action).toBe('');
  });

  it('um flick de direção no aviso não consome o salto no passo seguinte', () => {
    const a = athlete(54, 4, 0.12);
    reach(a, 75.25);
    a.controls.gesture = 'swipe_left';
    a.controls.target = 2.7;
    a.step(base);
    expect(a.qte.active).toBe(true);
    expect(a.motion).toBe('wall');
    a.controls.gesture = 'swipe_up';
    a.controls.action = 'jump';
    reach(a, 79);
    expect(a.qte.hitsCount).toBe(1);
    expect(a.motion).toBe('jump');
    expect(a.grazeCount).toBe(0);
  });

  it('sustentar a direção não responde nem encerra o aviso do mural', () => {
    const a = athlete(54, 4, 0.12);
    reach(a, 75.25);
    a.controls.gesture = 'hold_start';
    a.step(base);
    expect(a.qte.active).toBe(true);
    a.controls.target = 1.6;
    a.step(base);
    expect(a.motion).toBe('wall');
    a.controls.gesture = 'swipe_up';
    a.controls.action = 'jump';
    reach(a, 79);
    expect(a.qte.hitsCount).toBe(1);
    expect(a.motion).toBe('jump');
  });

  it('limita o giro por salto e não premia oscilações sucessivas no ar', () => {
    const a = athlete(5, 0);
    a.controls.action = 'jump';
    a.step(base);
    for (let i = 0; i < 12; i++) {
      a.controls.gesture = i % 2 ? 'swipe_left' : 'swipe_right';
      a.step(base);
    }
    expect(a.combo.chainCount).toBe(1);
    expect(a.combo.pendingFlow).toBe(65);
  });

  it('na linha baixa, a instrução perto da lona concorda com o deslize seguro', () => {
    const a = athlete(69.8, -1.9, -1.6);
    reach(a, 73);
    expect(a.qte.active).toBe(true);
    expect(a.qte.promptGesture).toBe('swipe_down');
    a.controls.gesture = 'swipe_down';
    a.controls.action = 'slide';
    reach(a, 80);
    expect(a.grazeCount).toBe(0);
    expect(a.qte.hitsCount).toBe(1);
    expect(a.lastMove).toBe('Rasteira');
  });

  it('o topo do toldo de mercado dispara um único evento elástico, a passagem por baixo nenhum', () => {
    for (const top of [true, false]) {
      const a = athlete(78, -2, top ? 0.52 : -1.6);
      let bounces = 0;
      a.eventBus.on('player:vault', ev => {
        if (ev.obstacleKind === 'bounce_awning') bounces++;
      });
      if (top) {
        a.motion = 'jump';
        a.vy = -2;
      } else a.controls.action = 'slide';
      reach(a, 82);
      expect(bounces).toBe(top ? 1 : 0);
      expect(a.grazeCount).toBe(0);
    }
  });

  it.each(['grind_rail', 'zip_cable'] as const)('acompanha as duas extremidades de %s, inclusive em entrada tardia', kind => {
    const c = new AraraCourse();
    c.hazards.splice(0, c.hazards.length, {
      kind, left: -0.5, right: 0.5, s: 40, depth: 8, y: 0,
    });
    const motion = kind === 'grind_rail' ? 'grind' : 'zip';
    for (const from of [35.95, 39.2, 43.45]) {
      const a = athlete(from, 0);
      a.step(c, 14);
      expect(a.motion).toBe(motion);
      expect(a.y).toBeCloseTo(kind === 'grind_rail' ? 0.72 : 0.65, 4);
      for (let i = 0; i < 80 && a.motion === motion; i++) a.step(c, 22);
      expect(a.motion).toBe('jump');
      expect(a.distance).toBeGreaterThanOrEqual(44);
      expect(a.distance - 44).toBeLessThanOrEqual(a.speed / 60 + 1e-6);
      expect(a.vy).toBeLessThan(0);
    }
  });

  it.each(['grind_rail', 'zip_cable'] as const)('só rola ao soltar %s se a descida for intencional', kind => {
    const c = new AraraCourse();
    c.hazards.splice(0, c.hazards.length, {
      kind, left: -0.5, right: 0.5, s: 40, depth: 8, y: 0,
    });
    for (const deliberate of [true, false]) {
      const a = athlete(35.95, 0, 0.55);
      a.motion = 'jump';
      a.vy = -3;
      // Puxar uma vez antes de pousar na barra não deve armar a saída.
      a.controls.action = 'slide';
      reach(a, 38, c, 14);
      expect(a.motion).toBe(kind === 'grind_rail' ? 'grind' : 'zip');
      if (deliberate) a.controls.action = 'slide';
      reach(a, deliberate ? 40 : 49, c, 14);
      expect(a.motion).toBe(deliberate ? 'slide' : 'run');
      expect(a.combo.chainCount).toBe(deliberate ? 2 : 0);
      expect(a.combo.totalCashIns).toBe(deliberate ? 0 : 1);
      reach(a, 54, c, 14);
      expect(a.combo.totalCashIns).toBe(1);
    }
  });

  it('uma queda limpa sobre o corrimão mantém a manobra no combo até o pouso após a saída', () => {
    const a = athlete(32.2, -3.2, 0.06);
    a.motion = 'jump';
    a.vy = -6;
    a.combo.addTrick('Giro 360° Dir', 65);
    a.step(base);
    expect(a.motion).toBe('grind');
    expect(a.combo.totalCashIns).toBe(0);
    expect(a.combo.chainCount).toBe(2);
    a.controls.action = 'jump';
    reach(a, 55);
    expect(a.combo.totalCashIns).toBe(1);
    expect(a.combo.lastCashInFlow).toBeGreaterThan(250);
  });

  it('uma descida perto do chão vira rolamento e permite emendar outra manobra', () => {
    const a = athlete(5, 0, 0.65);
    a.motion = 'jump';
    a.vy = -6;
    a.combo.addTrick('Giro 360° Esq', 65);
    a.controls.action = 'slide';
    reach(a, 6);
    expect(a.motion).toBe('slide');
    expect(a.combo.chainCount).toBe(2);
    expect(a.combo.totalCashIns).toBe(0);
    reach(a, 18);
    expect(a.combo.totalCashIns).toBe(1);
    expect(a.combo.isOpen).toBe(false);
  });

  it('a mesma superfície não premia a aproximação frontal como raspão', () => {
    const c = new AraraCourse();
    c.hazards.length = 0;
    c.hazards.push({ kind: 'tank', s: 120, left: 0.5, right: 5.5, depth: 3, y: 0 });
    for (const speed of [12, 14, 19, 24]) {
      for (const phase of [0, 0.05, 0.10, 0.15]) {
        const hit = athlete(115 + phase, 3);
        for (let i = 0; i < 50; i++) hit.step(c, speed);
        expect(hit.nearMissCount).toBe(0);
        expect(hit.deathCause?.code).toBe('frontal_collision');
        const close = athlete(115 + phase, 0.3);
        reach(close, 125, c, speed);
        expect(close.nearMissCount).toBe(1);
        expect(close.grazeCount).toBe(0);
      }
    }
  });

  it('emite o quique no toldo correto da primeira volta e de uma volta procedural', () => {
    for (const lap of [0, 1, 3]) {
      const c = courseAt(42, lap);
      const h = c.hazards.find(h => h.kind === 'bounce_awning')!;
      const a = athlete(lap * LENGTH + h.s - 2, (h.left + h.right) / 2);
      const impacts: string[] = [];
      a.eventBus.on('player:vault', ev => impacts.push(ev.obstacleKind));
      reach(a, lap * LENGTH + h.s + 1, c);
      expect(impacts).toEqual(['bounce_awning']);
      expect(a.vy).toBeGreaterThan(0);
    }
  });
});
