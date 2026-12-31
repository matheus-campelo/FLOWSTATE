import { describe, expect, it } from 'vitest';

import { ComboChain } from '../../core/combo-chain';
import {
  DEFAULT_MOVEMENT_CONTRACT,
  FIXED_TIMESTEP_SEC as DT,
} from '../../core/contracts';
import { EventBus } from '../../core/event-bus';
import { ZoneDirector } from '../../track/zone-director';
import { AraraRace } from '../parkour/arara-race';
import { courseAt } from '../parkour/arara-course';
import {
  SKATE_ABYSS_LEFT,
  SKATE_ABYSS_RIGHT,
  SKATE_LENGTH,
  SkateCourse,
  skateCourseAt,
  skateCourses,
} from './skate-course';
import { SKATE_PROFILE } from './skate-profile';
import {
  SkateAthlete,
  SkateRace,
  type SkateSignalEvent,
} from './skate-race';
import {
  CROOKED_LANDING_THRESHOLD_SEC,
  OLLIE_MAX_CHARGE_SEC,
} from './skate-tricks';

const silent = () => {};

function stepUntilLanded(athlete: SkateAthlete, course: SkateCourse, maxSteps = 240): void {
  for (let i = 0; i < maxSteps && !athlete.grounded && !athlete.cause; i += 1) {
    athlete.step(course);
  }
}

describe('SKATE_PROFILE & SkateCourse', () => {
  it('expõe SKATE_PROFILE aderente ao contrato de movimento e SportProfile', () => {
    expect(SKATE_PROFILE.modality).toBe('skate');
    expect(SKATE_PROFILE.steeringModel).toBe('continuous_carve');
    expect(SKATE_PROFILE.lateralMode).toBe('continuous_carve');
    expect(SKATE_PROFILE.lateralResponseSec).toBe(0.14);
    expect(SKATE_PROFILE.laneSwitchDurationSec).toBe(0.14);
    expect(SKATE_PROFILE.baseSpeedMps).toBe(17);
    expect(SKATE_PROFILE.maxSpeedMps).toBe(27);
    expect(SKATE_PROFILE.jumpVelocityMps).toBe(14.2);
    expect(SKATE_PROFILE.gravityMps2).toBe(32);
    expect(SKATE_PROFILE.dutchAngleMaxDeg).toBe(2.5);
  });

  it('mantém linha baixa segura 100% viável em 16 variantes e 64 pistas procedurais', () => {
    expect(skateCourses).toHaveLength(16);
    expect(skateCourses[0]!.length).toBe(SKATE_LENGTH);
    expect(skateCourses[0]!.riskRewardZones.length).toBeGreaterThanOrEqual(2);

    // Verifica que a linha baixa segura atravessa toda a volta sem mortes em todas as variantes
    for (let lap = 0; lap < 20; lap += 1) {
      const race = new SkateRace(100 + lap);
      const a = race.player;
      for (let step = 0; step < 1500 && a.distance < SKATE_LENGTH; step += 1) {
        const s = a.local;
        const c = skateCourseAt(race.seed, a.lap);
        // Linha segura: centro-esquerda dentro das zonas divididas e desvio simples de hurdles/pipes
        let targetX = s >= 100 && s <= 178 ? -2.4 : s >= 274 && s <= 345 ? -1.1 : 0;
        for (let i = 0; i < c.hazards.length; i += 1) {
          const h = c.hazards[i]!;
          const ahead = h.s - s;
          if (ahead > 0 && ahead < 8) {
            if (h.kind === 'hurdle' && targetX >= h.left - 0.5 && targetX <= h.right + 0.5) {
              targetX = h.left > -2.5 ? -4.2 : -0.5;
            }
            if (h.kind === 'pipe' && targetX >= h.left - 0.4 && targetX <= h.right + 0.4) {
              if (a.grounded) a.controls.action = 'slide';
            }
          }
        }
        a.controls.target = targetX;
        race.step();
      }
      expect(a.cause).toBe('');
      expect(a.distance).toBeGreaterThanOrEqual(SKATE_LENGTH);
      expect(a.coins).toBeGreaterThan(0);
    }

    // Linha de risco entrega mais Flow orbs perto da borda do abismo
    const base = skateCourses[0]!;
    const riskOrbs = base.collectibles.filter(
      (c) => c.lineTier === 'risk' && c.kind === 'flow_orb',
    );
    const safeOrbs = base.collectibles.filter(
      (c) => c.lineTier === 'safe' && c.kind === 'flow_orb',
    );
    expect(riskOrbs.length).toBeGreaterThan(safeOrbs.length);
    expect(SKATE_ABYSS_LEFT).toBeLessThan(SKATE_ABYSS_RIGHT);
  });
});

describe('Manobras iPhone-Style, Ollie Charge, Elos, Cash-In & Bail', () => {
  const flatCourse = new SkateCourse(0, 0);
  flatCourse.hazards.length = 0;
  flatCourse.decks.length = 0;
  flatCourse.decks.push({
    from: 0,
    to: SKATE_LENGTH,
    left: -5.6,
    right: 5.6,
    startY: 0,
    endY: 0,
    kind: 'boardwalk',
  });

  it('carrega Ollie / Big Air com hold no solo e rampa para maior impulso vertical', () => {
    const quick = new SkateAthlete(silent);
    quick.controls.action = 'jump';
    quick.step(flatCourse);
    expect(quick.vy).toBeCloseTo(
      SKATE_PROFILE.jumpVelocityMps - SKATE_PROFILE.gravityMps2 * DT,
      2,
    );
    expect(quick.lastMove).toBe('Ollie');

    const charged = new SkateAthlete(silent);
    charged.controls.holding = true;
    charged.controls.gesture = 'hold_start';
    const chargeTicks = Math.ceil(OLLIE_MAX_CHARGE_SEC / DT) + 2;
    for (let i = 0; i < chargeTicks; i += 1) {
      charged.step(flatCourse);
    }
    expect(charged.ollieChargeRatio).toBe(1);
    charged.controls.holding = false;
    charged.controls.gesture = 'hold_end';
    charged.step(flatCourse);
    expect(charged.vy).toBeGreaterThan(quick.vy * 1.2);
    expect(charged.lastMove).toBe('Big Air');
  });

  it('executa todas as manobras aéreas (Kickflip, Heelflip, Pop Shuvit, Melon Grab, Indy Grab, 360 Spin)', () => {
    const gestures = [
      { g: 'swipe_left' as const, name: 'Kickflip' },
      { g: 'swipe_right' as const, name: 'Heelflip' },
      { g: 'swipe_down' as const, name: 'Pop Shuvit' },
      { g: 'tap' as const, name: 'Melon Grab' },
      { g: 'hold_start' as const, name: 'Indy Grab' },
      { g: 'swipe_up' as const, name: '360 Spin' },
    ];

    for (const item of gestures) {
      const a = new SkateAthlete(silent);
      a.controls.action = 'jump';
      a.step(flatCourse); // sobe do solo
      a.y = 2.0;
      a.vy = 4.0;
      if (item.g === 'hold_start') {
        a.controls.holding = true;
      }
      a.controls.gesture = item.g;
      a.step(flatCourse);
      expect(a.lastMove).toBe(item.name);
      expect(a.combo.chainCount).toBe(2);
      expect(a.combo.pendingFlow).toBeGreaterThan(0);
    }
  });

  it('banca Cash-In no pouso limpo e faz Bail (zerando apenas pendingFlow) em pouso torto (> 0.08 s)', () => {
    const signals: SkateSignalEvent[] = [];
    const a = new SkateAthlete((e) => signals.push(e));

    // 1. Pouso limpo -> Cash-In
    a.controls.action = 'jump';
    a.step(flatCourse); // Ollie
    a.y = 2.2;
    a.vy = 5.0;
    a.controls.gesture = 'swipe_left'; // Kickflip (0.34 s)
    a.step(flatCourse);
    expect(a.trickTimeRemainingSec).toBeGreaterThan(CROOKED_LANDING_THRESHOLD_SEC);

    stepUntilLanded(a, flatCourse);
    expect(a.grounded).toBe(true);
    expect(a.bailCount).toBe(0);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.combo.flowScore).toBeGreaterThan(0);
    expect(signals).toContain('cash_in');

    const bankedBeforeBail = a.combo.flowScore;

    // 2. Pouso torto (manobra inacabada > 0.08 s ao tocar o solo) -> Bail!
    a.controls.action = 'jump';
    a.step(flatCourse);
    a.y = 0.28;
    a.vy = -8.0;
    a.controls.gesture = 'swipe_right'; // Heelflip com 0.34 s faltando perto do chão
    a.step(flatCourse);
    stepUntilLanded(a, flatCourse, 20);

    expect(a.bailCount).toBe(1);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.combo.flowScore).toBe(bankedBeforeBail); // Preserva Flow bancado!
    expect(a.cause).toBe(''); // 1º bail é soft stumble não-letal
    expect(signals).toContain('bail');
  });

  it('conecta elos de continuidade: Grind magnético, rail miss bail, Manual / Nose-Manual e Revert', () => {
    const railCourse = new SkateCourse(0, 0);
    railCourse.decks.length = 0;
    railCourse.decks.push({
      from: 0,
      to: SKATE_LENGTH,
      left: -5.6,
      right: 5.6,
      startY: 0,
      endY: 0,
      kind: 'boardwalk',
    });
    railCourse.hazards.length = 0;
    railCourse.hazards.push({
      kind: 'grind_rail',
      s: 40,
      left: 1.5,
      right: 2.5,
      depth: 20,
      y: 0,
      cue: 'rail_glow',
      elevationTop: 0.9,
    });

    // 1. Grind magnético + Ollie -> Kickflip -> Manual na aterrissagem -> Cash-In
    const a = new SkateAthlete(silent);
    a.distance = 31;
    a.x = a.controls.target = 2.0;
    a.y = 1.05;
    a.vy = -1.0;
    a.motion = 'jump';
    a.step(railCourse);
    expect(a.motion).toBe('grind');
    expect(a.combo.chainCount).toBe(1);

    // Ollie do corrimão + Kickflip + Manual no pouso
    a.controls.action = 'jump';
    a.step(railCourse);
    expect(a.motion).toBe('jump');
    a.y = 2.5;
    a.vy = 2.0;
    a.controls.gesture = 'swipe_left';
    a.step(railCourse); // Kickflip
    for (let i = 0; i < 30 && a.trickTimeRemainingSec > CROOKED_LANDING_THRESHOLD_SEC; i += 1) {
      a.step(railCourse);
    }
    a.y = 0.3;
    a.vy = -4.0;
    a.controls.gesture = 'swipe_down'; // Manual no pouso!
    a.step(railCourse);
    stepUntilLanded(a, railCourse, 15);
    expect(a.motion).toBe('manual');
    expect(a.combo.pendingFlow).toBeGreaterThan(0); // Cadeia aberta durante Manual!
    expect(a.combo.chainCount).toBeGreaterThanOrEqual(4);

    // Revert durante Manual mantém cadeia viva e finaliza com Cash-In
    a.controls.gesture = 'tap';
    a.step(railCourse);
    expect(a.motion).toBe('revert');
    expect(a.combo.chainCount).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < 50; i += 1) {
      a.step(railCourse);
    }
    expect(a.motion).toBe('run');
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.combo.flowScore).toBeGreaterThan(500);

    // 2. Rail miss (puxar lateralmente para fora do corrimão) -> Bail preservando flowScore
    const b = new SkateAthlete(silent);
    b.combo.addDirectFlow(400);
    b.distance = 31;
    b.x = b.controls.target = 2.0;
    b.y = 1.05;
    b.vy = -1.0;
    b.motion = 'jump';
    b.step(railCourse);
    expect(b.motion).toBe('grind');
    b.controls.target = -4.0;
    for (let i = 0; i < 15 && b.bailCount === 0; i += 1) {
      b.step(railCourse);
    }
    expect(b.bailCount).toBe(1);
    expect(b.combo.pendingFlow).toBe(0);
    expect(b.combo.flowScore).toBe(400);
  });

  it('executa Halfpipe Carve + Big Air em rampa e mantém snapshot zero-GC em 60 s', () => {
    const c0 = skateCourses[0]!;
    const a = new SkateAthlete(silent);
    const snapRef = a.getSnapshot();

    // Halfpipe wall carve em s = 217, x = 4.6
    a.distance = 212;
    a.x = a.controls.target = 4.6;
    a.step(c0);
    expect(a.motion).toBe('halfpipe');
    expect(a.lastMove).toBe('Halfpipe Carve');
    a.controls.action = 'jump';
    a.step(c0);
    expect(a.vy).toBeGreaterThan(SKATE_PROFILE.jumpVelocityMps * 1.15);

    // Reset + corrida contínua de 3600 ticks (60 s) preservando mesma referência de snapshot
    a.reset(0);
    expect(a.getSnapshot()).toBe(snapRef);
    for (let tick = 0; tick < 3600; tick += 1) {
      const s = a.local;
      const c = skateCourseAt(42, a.lap);
      let targetX = s >= 100 && s <= 178 ? -2.4 : s >= 274 && s <= 345 ? -1.1 : 0;
      for (let i = 0; i < c.hazards.length; i += 1) {
        const h = c.hazards[i]!;
        const ahead = h.s - s;
        if (ahead > 0 && ahead < 8) {
          if (h.kind === 'hurdle' && targetX >= h.left - 0.5 && targetX <= h.right + 0.5) {
            const center = (h.left + h.right) * 0.5;
            targetX = center < -2.4 ? -0.3 : -4.4;
          }
          if (h.kind === 'pipe' && targetX >= h.left - 0.4 && targetX <= h.right + 0.4) {
            if (a.grounded) a.controls.action = 'slide';
          }
        }
      }
      a.controls.target = targetX;
      a.step(c);
    }
    expect(a.cause).toBe('');
    expect(a.getSnapshot()).toBe(snapRef);
    expect(a.originOffsetMeters).toBeGreaterThanOrEqual(1000);
  });
});

describe('ZoneDirector & Transição Parkour -> Skate ("CRASH!" QTE)', () => {
  it('sinaliza pré-aquecimento ~15 s antes do portal e opera com reset() zero-GC', () => {
    const bus = new EventBus();
    let prepareCount = 0;
    bus.on('transition:prepare', () => {
      prepareCount += 1;
    });

    const director = new ZoneDirector({
      enabledModalities: ['parkour', 'skate'],
      zoneDurationSec: 60,
      prewarmLeadSec: 15,
      eventBus: bus,
    });

    expect(director.currentModality).toBe('parkour');
    expect(director.nextModality).toBe('skate');
    expect(director.shouldPrewarmNextZone(44.9)).toBe(false);
    expect(director.shouldPrewarmNextZone(45.0)).toBe(true);

    // Avança 46 s em steps de 1/60 s até disparar transition:prepare
    for (let i = 0; i < 46 * 60; i += 1) {
      director.update(DT, 18 * DT, 18);
    }
    expect(prepareCount).toBe(1);
    expect(director.phase).toBe('prewarm');

    // Reset in-place limpa contadores e retorna à zona inicial
    director.reset();
    expect(director.currentModality).toBe('parkour');
    expect(director.phase).toBe('running');
    expect(director.zoneElapsedSec).toBe(0);
    expect(director.transitionsCompleted).toBe(0);
    expect(director.shouldPrewarmNextZone(10)).toBe(false);
  });

  it('CRASH! QTE hit: 45 ms hit-stop, Flow burst, carry-over de velocidade/combo e lançamento no corrimão alto', () => {
    const bus = new EventBus();
    const parkour = new AraraRace(42, false);
    // Roda alguns passos de Parkour e constrói um combo aberto na entrada do portal
    for (let i = 0; i < 60; i += 1) {
      parkour.player.step(courseAt(42, 0));
    }
    parkour.player.combo.addTrick('Speed Vault', 85, true);
    parkour.player.combo.addLink('Wall-Run', 60, false);
    const carriedChain = parkour.player.combo.chainCount;
    const carriedPending = parkour.player.combo.pendingFlow;
    const exitSpeed = parkour.player.speed;

    const director = new ZoneDirector({
      eventBus: bus,
      combo: parkour.player.combo,
      zoneDurationSec: 60,
    });

    expect(director.triggerTransition(exitSpeed, parkour.player.combo)).toBe(true);
    expect(director.phase).toBe('transition_qte');
    expect(director.qte.active).toBe(true);
    expect(director.qte.label).toBe('CRASH!');

    const outcome = director.submitQteGesture('swipe_down', true);
    expect(outcome.resolved).toBe(true);
    expect(outcome.qteOutcome).toBe('hit');
    expect(outcome.shouldKill).toBe(false);
    expect(outcome.onomatopoeia).toBe('CRASH!');
    expect(outcome.hitStopSec).toBeCloseTo(DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec, 5);
    expect(outcome.bonusFlow).toBeGreaterThan(0);
    expect(outcome.route).toBe('high_grind_rail');
    expect(outcome.launchOntoHighRail).toBe(true);
    expect(director.currentModality).toBe('skate');
    expect(director.invulnRemainingSec).toBeCloseTo(1.2, 4);
    expect(director.safeIntroRemainingSec).toBeGreaterThanOrEqual(5);
    expect(director.safeIntroRemainingSec).toBeLessThanOrEqual(8);

    // Sistemas que colidem: velocidade & combo aberto atravessam para o Skate!
    const skate = new SkateAthlete(silent, undefined, bus);
    director.applyCarryOverToSkate(skate, parkour.player.combo);
    expect(skate.speed).toBeGreaterThanOrEqual(exitSpeed);
    expect(skate.combo.chainCount).toBe(carriedChain + 1); // Estendeu combo!
    expect(skate.combo.pendingFlow).toBeGreaterThan(carriedPending);
    expect(skate.invulnRemainingSec).toBeCloseTo(1.2, 4);

    // Engata no corrimão elevado de entrada nos primeiros passos
    const c0 = skateCourses[0]!;
    for (let i = 0; i < 40 && skate.motion !== 'grind'; i += 1) {
      skate.step(c0);
    }
    expect(skate.motion).toBe('grind');
    expect(skate.cause).toBe('');
  });

  it('CRASH! QTE miss/timeout: estritamente não-letal, rota para rampa segura e invulnerabilidade 1.2 s', () => {
    const bus = new EventBus();
    const combo = new ComboChain(bus);
    combo.addTrick('Wall-Kick', 80, false);

    const director = new ZoneDirector({
      eventBus: bus,
      combo,
      zoneDurationSec: 60,
    });

    director.triggerTransition(20, combo);
    expect(director.qte.active).toBe(true);

    // Simula expiração (timeout) sem nenhum input
    let resolved = director.lastOutcome;
    for (let i = 0; i < 120 && !resolved.resolved; i += 1) {
      resolved = director.update(DT, 20 * DT, 20, combo);
    }

    expect(resolved.resolved).toBe(true);
    expect(resolved.qteOutcome).toBe('timeout');
    expect(resolved.shouldKill).toBe(false);
    expect(resolved.bonusFlow).toBe(0);
    expect(resolved.route).toBe('safe_skate_ramp');
    expect(resolved.launchOntoHighRail).toBe(false);
    expect(director.currentModality).toBe('skate');

    const skate = new SkateAthlete(silent, undefined, bus);
    director.applyCarryOverToSkate(skate, combo);
    expect(skate.getSnapshot().locomotion).not.toBe('dead');
    expect(skate.cause).toBe('');
    expect(skate.speed).toBeGreaterThanOrEqual(20);
    expect(skate.combo.chainCount).toBe(1);
    expect(skate.invulnRemainingSec).toBeCloseTo(1.2, 4);

    // Roda 6 segundos na intro segura do Skate sem morrer
    const c0 = skateCourses[0]!;
    for (let i = 0; i < 360; i += 1) {
      skate.step(c0);
    }
    expect(skate.cause).toBe('');
  });

  it('suporta extensibilidade limpa do ciclo de 4 zonas (M2 surf/snowboard)', () => {
    const director = new ZoneDirector({
      enabledModalities: ['parkour', 'skate', 'surf', 'snowboard'],
    });
    const order: string[] = [];

    for (let i = 0; i < 4; i += 1) {
      director.triggerTransition(18);
      order.push(director.qte.label);
      const gesture = director.qte.promptGesture ?? 'swipe_up';
      director.submitQteGesture(gesture);
    }

    expect(order).toEqual(['CRASH!', 'SPLASH!', 'FREEZE!', 'DROP!']);
    expect(director.currentModality).toBe('parkour');
    expect(director.transitionsCompleted).toBe(4);
  });
});
