import { describe, it, expect } from 'vitest';
import { AraraInput } from '../../core/arara-input';
import { ComboChain } from '../../core/combo-chain';
import { DEFAULT_MOVEMENT_CONTRACT, STYLE_RANK_MULTIPLIERS } from '../../core/contracts';
import { EventBus } from '../../core/event-bus';
import { KineticQte, QTE_PRESETS } from '../../core/kinetic-qte';
import {
  ABYSS_LEFT,
  ABYSS_RIGHT,
  AraraCourse,
  LENGTH,
  courseAt,
  courses,
} from './arara-course';
import { Athlete, AraraRace, Steering, type Event } from './arara-race';

const base = courses[0]!;
const silent = () => {};

function until(r: AraraRace, at: number) {
  for (let i = 0; i < 2400 && r.player.distance < at && !r.player.cause; i++) r.step();
  expect(r.player.cause).toBe('');
  expect(r.player.distance).toBeGreaterThanOrEqual(at);
}

describe('um polegar (AraraInput)', () => {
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
    expect(c.gesture).toBe('swipe_up');
    c.action = '';
    c.gesture = '';
    input.move(6, 80, 260, 79, c);
    expect(c.action).toBe('');
    expect(c.target).toBeCloseTo(-1.86);
    input.move(6, 80, 260, 220, c);
    input.move(6, 80, 310, 245, c);
    expect(c.action).toBe('slide');
    expect(c.gesture).toBe('swipe_down');
    input.up(6);
    expect(input.down(3, 90, 150, 400, 300, -1.86)).toBe(true);
    input.key('KeyD', true, c);
    input.cancel(c, 0.5);
    expect(c).toMatchObject({ axis: 0, action: '', target: 0.5 });
    input.move(3, 270, 340, 530, c);
    expect(c.target).toBe(0.5);
  });

  it('não engole swipe diagonal lento (> 105 ms) e filtra tremor vertical (23–48 px) em curva contínua', () => {
    const input = new AraraInput();
    const c = new Steering();

    // 1. Swipe diagonal lento levando 180 ms (antigo reset de 105 ms engolia!)
    expect(input.down(1, 100, 400, 390, 0, 0)).toBe(true);
    input.move(1, 130, 382, 60, c);
    input.move(1, 160, 362, 120, c); // > 105 ms!
    input.move(1, 185, 340, 180, c);
    expect(c.action).toBe('jump');
    expect(c.gesture).toBe('swipe_up');
    input.up(1);

    // 2. Tremor vertical de 23–48 px durante arraste horizontal longo não dispara pulo/slide acidental
    const c2 = new Steering();
    expect(input.down(2, 60, 400, 390, 300, 0)).toBe(true);
    input.move(2, 140, 422, 340, c2); // dy = +22
    input.move(2, 230, 444, 390, c2); // dx = +170, dy = +44 (jitter de polegar)
    expect(c2.action).toBe('');
    input.up(2);
  });

  it('reconhece tap, hold_start, hold_end, swipe_left e swipe_right', () => {
    const input = new AraraInput();
    const c = new Steering();

    // Tap rápido
    input.down(1, 200, 400, 400, 0, 0);
    input.up(1, 80, c);
    expect(c.gesture).toBe('tap');

    // Hold start / hold end
    c.reset();
    input.down(2, 200, 400, 400, 100, 0);
    expect(input.pollHold(260, c)).toBe(true);
    expect(c.gesture).toBe('hold_start');
    expect(c.holding).toBe(true);
    input.up(2, 400, c);
    expect(c.gesture).toBe('hold_end');
    expect(c.holding).toBe(false);

    // Swipe horizontal rápido
    c.reset();
    input.down(3, 240, 400, 400, 500, 0);
    input.move(3, 150, 404, 540, c);
    expect(c.gesture).toBe('swipe_left');
    input.up(3, 550, c);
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

describe('Voo da Arara — Convergência Core, Abismo e Solvabilidade', () => {
  it('protege os seis primeiros segundos em mil sementes', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const race = new AraraRace(seed);
      for (let i = 0; i < 360; i++) race.step();
      expect(race.player.distance).toBeGreaterThan(75);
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

  it('a queda sem salto e a barreira encerram a corrida com DeathCause PT-BR distinto', () => {
    const a = new Athlete(silent),
      b = new Athlete(silent);
    a.x = a.controls.target = b.x = b.controls.target = -3;
    a.distance = 130;
    b.distance = 139;
    for (let i = 0; i < 60; i++) {
      a.step(base);
      b.step(base);
    }
    expect(a.deathCause?.code).toBe('gap_fall');
    expect(a.deathCause?.reasonPtBr).toMatch(/fenda|plataformas/i);
    expect(a.deathCause?.tipPtBr.length).toBeGreaterThan(5);
    expect(b.deathCause?.code).toBe('low_obstacle_trip');
    expect(b.cause).toMatch(/barreira/i);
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

  it('abre abismo central alargado (0.5, 2.2), cacheia isBridgeLeft e faz deflexão suave na lateral da rampa', () => {
    // Abismo central aberto entre market [-5.6, 0.5] e ramp/mural [2.2, 5.6]
    expect(ABYSS_LEFT).toBe(0.5);
    expect(ABYSS_RIGHT).toBe(2.2);
    expect(base.floor(ABYSS_LEFT, 60, 10)).toBeGreaterThan(-2);
    expect(base.floor(1.35, 60, 10)).toBe(-Infinity);
    expect(base.floor(ABYSS_RIGHT, 60, 10)).toBeGreaterThan(0);
    // Conferir o piso físico, não o sinal da borda que transpassa o centro.
    for (const course of courses) {
      expect(course.isBridgeLeft).toBe(Number.isFinite(course.floor(-3, 133, 10)));
      expect(course.isBridgeLeft).toBe(!Number.isFinite(course.floor(3, 133, 10)));
    }
    expect(courses[0]!.isBridgeLeft).toBe(false);
    expect(courses[1]!.isBridgeLeft).toBe(true);

    // Deflexão suave (sem travar vx = 0 seco) ao encostar na lateral de rampa mais alta
    const a = new Athlete(silent);
    a.distance = 171;
    a.x = -0.35;
    a.y = 0;
    a.controls.target = 3.5;
    for (let i = 0; i < 15; i++) a.step(base);
    expect(a.x).toBeLessThanOrEqual(0.02);
    expect(a.grounded).toBe(true);
  });

  it('remove auto-jump das rampas e recompensa pulo manual no topo (sem contagem dupla no combo)', () => {
    // Sem pulo manual, a rampa 178.7 NÃO rouba o salto nem dá bônus gratuito
    const passive = new Athlete(silent);
    passive.x = passive.controls.target = 2.8;
    passive.distance = 174;
    for (let i = 0; i < 35; i++) passive.step(base);
    expect(passive.boost).toBe(0);

    // Com pulo manual perto do topo (174.5..179.8), ganha lançamento + bônus Flow com exatamente +1 no chainCount
    const active = new Athlete(silent);
    active.x = active.controls.target = 2.8;
    active.distance = 176.5;
    active.controls.action = 'jump';
    active.step(base);
    expect(active.vy).toBeGreaterThan(13);
    expect(active.boost).toBe(2.5);
    expect(active.combo.chainCount).toBe(1);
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
    until(r, 106);
    a.controls.target = 1.15;
    until(r, 156);
    a.controls.target = 3.7;
    until(r, 177.2);
    a.controls.action = 'jump';
    until(r, 194);
    a.controls.target = -2;
    until(r, 235);
    a.controls.target = 2.8;
    until(r, 279.5);
    a.controls.action = 'jump';
    until(r, 362);
    a.controls.target = 0;
    until(r, 390);
    return { r, events };
  }

  it('decide no arco, repete a revanche e mantém rival ativa além de 378 m', () => {
    const { r, events } = play('wall');
    expect(r.result).toBe('Vitória');
    expect(r.margin).toBeGreaterThan(0);
    expect(r.player.tower).toBeGreaterThan(r.rival.tower);
    expect(events).toContain('overtake');
    expect(events.filter((e) => e === 'train')).toHaveLength(1);
    expect(events.filter((e) => e === 'finish')).toHaveLength(1);
    expect(play('wall').r.margin).toBe(r.margin);
    expect(play('market').r.result).toBe('Empate');
    expect(play('neutral').r.result).toBe('2º lugar');
    expect(r.rival.finish - r.player.finish).toBeCloseTo(r.margin);
    expect(r.player.lap).toBe(1);

    // Rival persistente e adaptativa além de 378 m!
    const distAt390 = r.rival.distance;
    for (let i = 0; i < 120; i++) r.step();
    expect(r.rival.distance).toBeGreaterThan(distAt390 + 15);
    expect(r.rival.cause).toBe('');
  });
});

describe('As 7 Hitboxes Player-Favorable (M0 Hitbox Alignment Table)', () => {
  it('1 & 3. hurdle: recua núcleo letal -0.14/-0.12 m e dá stumble leve na borda/ponta até 1.08 m', () => {
    const c = new AraraCourse(0, 0);
    c.hazards.length = 0;
    c.hazards.push({ kind: 'hurdle', s: 120, left: 0.4, right: 5.6, depth: 0.65, y: 0 });

    // Borda externa (+0.02 m fora do mesh): NÃO mata, dá soft stumble!
    const outer = new Athlete(silent);
    outer.distance = 119.5;
    outer.x = outer.controls.target = 0.38;
    for (let i = 0; i < 40; i++) outer.step(c);
    expect(outer.cause).toBe('');
    expect(outer.grazeCount).toBe(1);

    // Núcleo central letal (x = 2.5, y = 0): mata com low_obstacle_trip
    const core = new Athlete(silent);
    core.distance = 119.5;
    core.x = core.controls.target = 2.5;
    for (let i = 0; i < 40; i++) core.step(c);
    expect(core.deathCause?.code).toBe('low_obstacle_trip');

    // Raspão vertical (y = 0.96, dentro de [0.90, 1.04]): stumble em vez de morte em 0.5 cm!
    const tip = new Athlete(silent);
    tip.distance = 119.5;
    tip.x = tip.controls.target = 2.5;
    tip.y = 0.96;
    tip.motion = 'jump';
    tip.vy = 0;
    for (let i = 0; i < 4; i++) {
      tip.y = 0.96;
      tip.vy = 0;
      tip.step(c);
    }
    expect(tip.cause).toBe('');
    expect(tip.grazeCount).toBe(1);

    // Pé 3.5 cm acima da borda (y = 1.045 no instante da colisão > 1.04): passa limpo sem stumble!
    const clear = new Athlete(silent);
    clear.distance = 119.5;
    clear.x = clear.controls.target = 2.5;
    clear.motion = 'jump';
    for (let i = 0; i < 4; i++) {
      clear.y = 1.055;
      clear.vy = 0;
      clear.step(c);
      expect(clear.y).toBeGreaterThan(1.04);
    }
    expect(clear.cause).toBe('');
    expect(clear.grazeCount).toBe(0);
  });

  it('2. tank: geometria circular real (núcleo R - 0.14 letal, anel externo soft stumble)', () => {
    const c = new AraraCourse(0, 0);
    c.hazards.length = 0;
    // Cilindro centrado em x = 3.0, R = 2.5 (left = 0.5, right = 5.5)
    c.hazards.push({ kind: 'tank', s: 120, left: 0.5, right: 5.5, depth: 3, y: 0 });

    // Anel externo: x = 0.54 (dist = 2.46 in [2.36, 2.52]) -> soft stumble, NÃO morte!
    const ring = new Athlete(silent);
    ring.distance = 119.6;
    ring.x = ring.controls.target = 0.54;
    for (let i = 0; i < 20; i++) ring.step(c);
    expect(ring.cause).toBe('');
    expect(ring.grazeCount).toBe(1);

    // Núcleo interno: x = 3.0 (dist = 0 < 2.36) -> morte frontal
    const hit = new Athlete(silent);
    hit.distance = 119.6;
    hit.x = hit.controls.target = 3.0;
    for (let i = 0; i < 20; i++) hit.step(c);
    expect(hit.deathCause?.code).toBe('frontal_collision');
  });

  it('4. wall_run_panel: entrada contínua [58, 76] (x >= 2.85, y >= 0.35) e wall-kick mirando ponte', () => {
    const r = new AraraRace(42, false);
    r.player.controls.target = 3.1; // entra pela rampa direita > 2.85
    until(r, 70);
    expect(r.player.motion).toBe('wall');
    until(r, 78);
    r.player.controls.action = 'jump';
    until(r, 98);
    expect(r.player.x).toBeGreaterThanOrEqual(ABYSS_RIGHT);
    expect(r.player.y).toBeGreaterThanOrEqual(-0.2);
    expect(r.player.lastMove).toMatch(/Voo da Arara|CASH-IN/);
  });

  it('5. vault: Speed Vault/Kong ativo em dz in [-1.45, -0.35], chainCount=+1 e contato passivo não mata', () => {
    const active = new Athlete(silent);
    active.distance = 19.7; // dz = -1.3 em s=21
    active.controls.action = 'jump';
    active.step(base);
    expect(active.motion).toBe('vault');
    expect(active.boost).toBeGreaterThanOrEqual(2.2);
    expect(active.combo.chainCount).toBe(1);

    const passive = new Athlete(silent);
    passive.distance = 20.5;
    for (let i = 0; i < 20; i++) passive.step(base);
    expect(passive.cause).toBe(''); // claraboia nunca mata no 1º contato
    expect(passive.grazeCount).toBe(1);
  });

  it('6. pipe: Z alinhado, slide passa sob 1.25 m, salto > 2.24 m limpa, poste lateral dá stumble', () => {
    const c = new AraraCourse(0, 0);
    c.hazards.length = 0;
    c.hazards.push({ kind: 'pipe', s: 120, left: -5.6, right: -0.05, depth: 1.4, y: 0 });

    // Poste lateral em x = -0.05 dá soft stumble mesmo durante slide!
    const post = new Athlete(silent);
    post.distance = 118.5;
    post.x = post.controls.target = -0.05;
    post.controls.action = 'slide';
    for (let i = 0; i < 25; i++) post.step(c);
    expect(post.cause).toBe('');
    expect(post.grazeCount).toBe(1);

    // Salto acima de 2.24 m passa limpo por cima
    const highJump = new Athlete(silent);
    highJump.distance = 119.5;
    highJump.x = highJump.controls.target = -2.5;
    highJump.y = 2.3;
    highJump.motion = 'jump';
    highJump.vy = 2;
    for (let i = 0; i < 15; i++) highJump.step(c);
    expect(highJump.cause).toBe('');
    expect(highJump.grazeCount).toBe(0);
  });

  it('7. bounce_awning: quica para cima e entra na cadeia de combos sem punição', () => {
    const c = new AraraCourse(0, 0);
    c.hazards.length = 0;
    c.hazards.push({
      kind: 'bounce_awning',
      s: 120,
      left: 1.5,
      right: 4.5,
      depth: 2.4,
      y: 0,
    });
    const a = new Athlete(silent);
    a.distance = 118.5;
    a.x = a.controls.target = 3.0;
    a.y = 0.5;
    let peakVy = 0;
    for (let i = 0; i < 12; i++) {
      a.step(c);
      if (a.vy > peakVy) peakVy = a.vy;
    }
    expect(a.cause).toBe('');
    expect(peakVy).toBeGreaterThan(13);
    expect(a.combo.pendingFlow).toBeGreaterThan(0);
    expect(a.combo.chainCount).toBe(1); // sem contagem dupla no ComboChain
  });
});

describe('Bitsets >= 32, ComboChain, KineticQte, FloatingOrigin & Zero-GC', () => {
  it('suporta >= 32 perigos por volta usando Uint32Array(4) sem wrap de bitmask 32-bit', () => {
    const c = new AraraCourse(0, 0);
    c.roofs.length = 0;
    c.roofs.push({ from: 0, to: 360, left: -5.6, right: 5.6, startY: 0, endY: 0, kind: 'roof' });
    c.hazards.length = 0;
    // Cria 40 grind_rails sequenciais; índice 35 (35 & 31 === 3) não deve colidir com índice 3!
    for (let i = 0; i < 40; i++) {
      c.hazards.push({
        kind: 'grind_rail',
        s: 20 + i * 7,
        left: 2.0,
        right: 3.5,
        depth: 2.0,
        y: 0,
      });
    }
    const a = new Athlete(silent);
    a.x = a.controls.target = 2.75;
    for (let step = 0; step < 300; step++) a.step(c);
    expect(a.isHazardCrossed(3)).toBe(true);
    expect(a.isHazardCrossed(35)).toBe(false); // ainda não alcançou s = 265 m

    a.distance = 263.5;
    a.y = 0;
    a.vy = 0;
    a.motion = 'run';
    for (let step = 0; step < 25; step++) a.step(c);
    expect(a.isHazardCrossed(35)).toBe(true);
  });

  it('ComboChain: ranks D→S+, ON BEAT +25%, cash-in vs bail preservando flowScore bancado', () => {
    const bus = new EventBus();
    const combo = new ComboChain(bus);

    const onBeatPts = combo.addTrick('Speed Vault', 100, true);
    expect(onBeatPts).toBe(125); // +25% ON BEAT!
    expect(combo.pendingFlow).toBe(125);
    expect(combo.styleRank).toBe('D');
    expect(combo.multiplier).toBe(STYLE_RANK_MULTIPLIERS.D);

    combo.addLink('Wall-Run', 60, false); // chain=2 -> C (2x)
    expect(combo.styleRank).toBe('C');
    expect(combo.multiplier).toBe(2);

    const cash = combo.cashIn();
    expect(cash.bankedFlow).toBe((125 + 60) * 2);
    expect(combo.flowScore).toBe(370);
    expect(combo.pendingFlow).toBe(0);

    // Nova cadeia + bail deve zerar APENAS pendingFlow e preservar 370 bancados!
    combo.addTrick('Giro 360°', 100, false);
    combo.addTrick('Wall-Kick', 80, false);
    expect(combo.pendingFlow).toBe(180);
    const lost = combo.bail('stumble');
    expect(lost).toBe(180);
    expect(combo.pendingFlow).toBe(0);
    expect(combo.flowScore).toBe(370);
  });

  it('KineticQte: não-letal em erro/timeout (bonus=0) e hit concede 45 ms hit-stop + Flow + combo', () => {
    const bus = new EventBus();
    const combo = new ComboChain(bus);
    const qte = new KineticQte(bus);

    // 1. Timeout NÃO mata e entrega linha padrão (bonus = 0)
    qte.trigger(QTE_PRESETS.transition_crash);
    const resTimeout = qte.update(2.0);
    expect(resTimeout.resolved).toBe(true);
    expect(resTimeout.outcome).toBe('timeout');
    expect(resTimeout.shouldKill).toBe(false);
    expect(resTimeout.route).toBe('safe_standard');
    expect(resTimeout.bonusFlow).toBe(0);

    // 2. Gesto errado NÃO mata e entrega bonus = 0
    qte.trigger(QTE_PRESETS.transition_splash);
    const resMiss = qte.submitGesture('swipe_down', combo, false);
    expect(resMiss.outcome).toBe('missed');
    expect(resMiss.shouldKill).toBe(false);
    expect(resMiss.bonusFlow).toBe(0);

    // 3. Acerto concede 45 ms hit-stop + Flow + estende combo aberto
    qte.trigger(QTE_PRESETS.transition_freeze);
    const resHit = qte.submitGesture('hold_end', combo, true);
    expect(resHit.outcome).toBe('hit');
    expect(resHit.hitStopSec).toBeCloseTo(DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec, 5);
    expect(resHit.bonusFlow).toBeGreaterThan(0);
    expect(combo.chainCount).toBe(1);
    expect(combo.pendingFlow).toBeGreaterThan(0);
  });

  it('aplica KineticQte.timeScale como slow-mo real no step() e dispara train_pass apenas em [70, 79] fora do wall-run', () => {
    // 1. Não dispara train_pass em [47, 54], dispara em [70, 79] fora do wall-run
    const a = new Athlete(silent);
    a.x = a.controls.target = -1.98; // pista market (não entra em wall-run)
    a.distance = 47;
    for (let i = 0; i < 40; i++) a.step(base); // s ~ 47..56
    expect(a.qte.active).toBe(false);

    a.distance = 69.8;
    a.step(base); // entra em s >= 70
    expect(a.qte.active).toBe(true);
    expect(a.qte.qteId).toBe('train_pass');

    // 2. Enquanto QTE ativo, simDt = DT * timeScale reduz o avanço por frame
    const distBefore = a.distance;
    const expectedScale = a.qte.timeScale;
    a.step(base);
    const dsSlow = a.distance - distBefore;
    expect(dsSlow).toBeCloseTo((a.speed / 60) * expectedScale, 4);
    expect(dsSlow).toBeLessThan(a.speed / 60);

    // 3. Durante wall-run no mural, train_pass NÃO interfere com mural_exit
    const wallAthlete = new Athlete(silent);
    wallAthlete.controls.target = 4;
    for (let i = 0; i < 360 && wallAthlete.distance < 73; i++) wallAthlete.step(base);
    expect(wallAthlete.motion).toBe('wall');
    expect(wallAthlete.qte.qteId).not.toBe('train_pass');
  });

  it('integra FloatingOrigin (rebase 1000 m), zero-GC snapshot e reset() sem realocação', () => {
    const r = new AraraRace(7, true);
    const snapRef = r.player.getSnapshot();
    let rebases = 0;
    r.player.eventBus.on('track:floating_origin_rebase', () => {
      rebases += 1;
    });

    // Avança > 1020 m em 60 Hz (3.600 ticks) sem alocar novo snapshot
    for (let i = 0; i < 3600; i++) {
      const s = r.player.local;
      const course = courseAt(r.seed, r.player.lap);
      let target =
        s > 50 && s < 105
          ? -1.98
          : s >= 127 && s < 138
            ? 2.0 * course.highSide
            : s > 160 && s < 186
              ? 2.6
              : s > 263 && s < 296
                ? 2.8
                : 0;
      let wantJump = false;
      for (let hIdx = 0; hIdx < course.hazards.length; hIdx++) {
        const h = course.hazards[hIdx]!;
        const ahead = h.s - s;
        if (ahead > 0 && ahead < 8 && (h.kind === 'tank' || h.kind === 'hurdle' || h.kind === 'pipe')) {
          if (target >= h.left - 0.5 && target <= h.right + 0.5) {
            target = h.left > -1 ? -1.8 : 1.8;
          }
        }
        if (h.kind === 'vault' && ahead >= 0.35 && ahead <= 1.45 && r.player.x >= h.left - 0.1 && r.player.x <= h.right + 0.1) {
          wantJump = true;
        }
      }
      r.player.controls.target = target;
      if (wantJump || (s >= 177 && s <= 178.9) || (s >= 279.2 && s <= 280.9) || (s >= 130 && s <= 131.5)) {
        if (r.player.grounded) r.player.controls.action = 'jump';
      } else if (s >= 75 && s <= 76 && !r.player.slide) {
        r.player.controls.action = 'slide';
      }
      r.step();
    }

    expect(r.player.cause).toBe('');
    expect(r.player.getSnapshot()).toBe(snapRef);
    expect(r.player.originOffsetMeters).toBeGreaterThanOrEqual(1000);
    expect(rebases).toBeGreaterThanOrEqual(1);

    // Retry instantâneo zero-realocação
    const prevPlayer = r.player;
    r.reset(99, false);
    expect(r.player).toBe(prevPlayer);
    expect(r.player.getSnapshot()).toBe(snapRef);
    expect(r.player.distance).toBe(0);
    expect(r.player.originOffsetMeters).toBe(0);
    expect(r.player.combo.flowScore).toBe(0);
    expect(r.player.cause).toBe('');
  });
});

it('reproduz 10 mil voltas e ligações reais, de 12 a 24 m/s com bônus', () => {
  const seenVariants = new Set<number>();
  const seenSalts = new Set<number>();
  let total = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const a = new Athlete(silent);
    while (a.lap < 25) {
      const lap = a.lap;
      const course = courseAt(seed, lap);
      seenVariants.add(course.variant);
      seenSalts.add(course.proceduralSalt);
      const pace = [12, 14, 19, 24][(seed + lap) % 4]!;
      const start = a.time;
      while (a.lap === lap) {
        const d = a.local;
        let target = 0;
        if (d < 106) target = 0;
        else if (d < 126) target = 0;
        else if (d < 138) target = 2.0 * course.highSide; // cobre bridge 131..136
        else if (d < 160) target = 0;
        else if (d < 187) target = 2.6;
        else if (d < 263) target = 0;
        else if (d < 302) target = 2.8;
        else target = 0;

        let wantJump = false;
        // Desvio simples de barreiras/reservatórios procedurais e Speed Vault ativo em claraboias
        for (let i = 0; i < course.hazards.length; i++) {
          const h = course.hazards[i]!;
          const ahead = h.s - d;
          if (ahead > 0 && ahead < 8 && (h.kind === 'tank' || h.kind === 'hurdle' || h.kind === 'pipe')) {
            if (target >= h.left - 0.5 && target <= h.right + 0.5) {
              target = h.left > -1 ? -1.8 : 1.8;
            }
          }
          if (h.kind === 'vault' && ahead >= 0.35 && ahead <= 1.45 && a.x >= h.left - 0.1 && a.x <= h.right + 0.1) {
            wantJump = true;
          }
        }
        a.controls.target = target;

        if (wantJump || (d >= 177.2 && d <= 178.9) || (d >= 279.2 && d <= 280.9)) {
          if (a.grounded) a.controls.action = 'jump';
        }
        // Bridge em 131..136 pode trocar de lado na volta procedural: garante solo seguro ou pulo
        if (d >= 130 && d <= 131.5 && a.grounded) {
          a.controls.action = 'jump';
        }

        a.step(course, pace);
        if (a.cause || a.time - start > 35 || !Number.isFinite(a.distance)) {
          throw new Error(
            JSON.stringify({
              seed,
              lap,
              pace,
              d,
              x: a.x,
              y: a.y,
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
  expect(seenVariants.size).toBe(16);
  expect(seenSalts.size).toBeGreaterThan(32);
}, 30000);
