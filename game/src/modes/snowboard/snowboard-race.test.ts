import { describe, expect, it } from 'vitest';

import { ComboChain } from '../../core/combo-chain';
import { FIXED_TIMESTEP_SEC as DT } from '../../core/contracts';
import { EventBus } from '../../core/event-bus';
import {
  SNOWBOARD_LENGTH,
  SNOW_ICE_GRIP_MULTIPLIER,
  SNOW_ICE_SPEED_MULTIPLIER,
  SNOW_POWDER_SPEED_MULTIPLIER,
  SnowboardCourse,
  snowboardCourseAt,
  snowboardCourses,
} from './snowboard-course';
import { SNOWBOARD_PROFILE } from './snowboard-profile';
import {
  SNOWBOARD_CROOKED_LANDING_THRESHOLD_SEC,
  SNOWBOARD_OVERDRIVE_DURATION_SEC,
  SnowboardAthlete,
  SnowboardRace,
  type SnowboardSignalEvent,
} from './snowboard-race';

const silent = () => {};

function stepUntilLanded(
  athlete: SnowboardAthlete,
  course: SnowboardCourse,
  maxSteps = 240,
): void {
  for (let i = 0; i < maxSteps && !athlete.grounded && !athlete.cause; i += 1) {
    athlete.step(course);
  }
}

describe('SNOWBOARD_PROFILE & SnowboardCourse (Sawtooth, Superfícies, Atalho & Overdrive)', () => {
  it('expõe SNOWBOARD_PROFILE aderente às especificações de M2', () => {
    expect(SNOWBOARD_PROFILE.modality).toBe('snowboard');
    expect(SNOWBOARD_PROFILE.steeringModel).toBe('continuous_carve');
    expect(SNOWBOARD_PROFILE.lateralMode).toBe('continuous_carve');
    expect(SNOWBOARD_PROFILE.lateralResponseSec).toBe(0.16);
    expect(SNOWBOARD_PROFILE.laneSwitchDurationSec).toBe(0.16);
    expect(SNOWBOARD_PROFILE.baseSpeedMps).toBe(19);
    expect(SNOWBOARD_PROFILE.maxSpeedMps).toBe(30);
    expect(SNOWBOARD_PROFILE.jumpVelocityMps).toBe(14.5);
    expect(SNOWBOARD_PROFILE.gravityMps2).toBe(33);
    expect(SNOWBOARD_PROFILE.dutchAngleMaxDeg).toBe(6.5);
  });

  it('mantém intro segura (~5.7 s), curva sawtooth completa e linha segura 100% viável em 20 voltas', () => {
    expect(snowboardCourses).toHaveLength(16);
    const base = snowboardCourses[0]!;
    expect(base.length).toBe(SNOWBOARD_LENGTH);

    const bands = new Set(base.surfaces.map((s) => s.band));
    expect(bands.has('intro')).toBe(true);
    expect(bands.has('breather')).toBe(true);
    expect(bands.has('ramp')).toBe(true);
    expect(bands.has('climax')).toBe(true);
    expect(bands.has('portal')).toBe(true);

    // Zero árvores/pedras letais nos primeiros 108 m (~5.7 s a 19 m/s)
    const lethalInIntro = base.hazards.filter(
      (h) => h.s < 108 && (h.kind === 'tree' || h.kind === 'rock'),
    );
    expect(lethalInIntro).toHaveLength(0);

    // Linha segura atravessa 20 voltas sem mortes
    for (let lap = 0; lap < 20; lap += 1) {
      const race = new SnowboardRace(300 + lap);
      const a = race.player;
      for (let step = 0; step < 1500 && a.distance < SNOWBOARD_LENGTH; step += 1) {
        const s = a.local;
        const c = snowboardCourseAt(race.seed, a.lap);
        let targetX = 0;
        for (let i = 0; i < c.hazards.length; i += 1) {
          const h = c.hazards[i]!;
          const ahead = h.s - s;
          if (ahead > -0.5 && ahead < 10 && (h.kind === 'tree' || h.kind === 'rock')) {
            if (targetX >= h.left - 0.6 && targetX <= h.right + 0.6) {
              targetX = h.left > -1 ? -2.2 : 2.2;
            }
          }
        }
        a.controls.target = targetX;
        race.step();
      }
      expect(a.cause).toBe('');
      expect(a.distance).toBeGreaterThanOrEqual(SNOWBOARD_LENGTH);
      expect(a.coins).toBeGreaterThan(0);
    }
  });

  it('aplica modificadores de snow_powder (0.85x) e ice_patch (1.18x + menor aderência lateral)', () => {
    const c0 = snowboardCourses[0]!;

    // Snow powder em s = 112..134, x = -3.0 -> 0.85x velocidade e spray ativo
    const powder = new SnowboardAthlete(silent);
    powder.distance = 115;
    powder.x = powder.controls.target = -3.0;
    powder.step(c0, 20);
    expect(powder.activeSurfaceKind).toBe('snow_powder');
    expect(powder.surfaceSpeedMultiplier).toBe(SNOW_POWDER_SPEED_MULTIPLIER);
    expect(powder.powderSprayActive).toBe(true);
    expect(powder.speed).toBeCloseTo(20 * SNOW_POWDER_SPEED_MULTIPLIER, 2);

    // Ice patch em s = 136..166, x = 0.0 -> 1.18x velocidade e grip reduzido
    const ice = new SnowboardAthlete(silent);
    ice.distance = 140;
    ice.x = 0.0;
    ice.controls.target = 3.5;
    ice.step(c0, 20);
    expect(ice.activeSurfaceKind).toBe('ice_patch');
    expect(ice.surfaceSpeedMultiplier).toBe(SNOW_ICE_SPEED_MULTIPLIER);
    expect(ice.surfaceGripMultiplier).toBe(SNOW_ICE_GRIP_MULTIPLIER);
    expect(ice.speed).toBeCloseTo(20 * SNOW_ICE_SPEED_MULTIPLIER, 2);

    // Resposta lateral no gelo é menor que na neve compactada
    const groomed = new SnowboardAthlete(silent);
    groomed.distance = 30;
    groomed.x = 0.0;
    groomed.controls.target = 3.5;
    groomed.step(c0, 20);
    expect(ice.vx).toBeLessThan(groomed.vx);
  });
});

describe('Mecânicas de Snowboard: Grabs, Backflip/360°, Tuck, Slalom, Cash-In, Bail, Atalho & Overdrive', () => {
  const flatSnow = new SnowboardCourse(0, 0);
  flatSnow.hazards.length = 0;
  flatSnow.surfaces.length = 0;
  flatSnow.surfaces.push({
    from: 0,
    to: SNOWBOARD_LENGTH,
    left: -5.6,
    right: 5.6,
    startY: 0,
    endY: 0,
    kind: 'snow_groomed',
    speedMultiplier: 1,
    lateralGripMultiplier: 1,
    band: 'ramp',
  });

  it('executa Indy/Method Grab (hold no ar), Backflip, 360°, Tuck (swipe_down) com Cash-In e Bail', () => {
    const signals: SnowboardSignalEvent[] = [];
    const a = new SnowboardAthlete((e) => signals.push(e));

    // Tuck no solo -> rajada aerodinâmica
    a.controls.gesture = 'swipe_down';
    a.step(flatSnow);
    expect(a.motion).toBe('tuck');
    expect(a.tuckCount).toBe(1);
    expect(a.boost).toBeGreaterThan(2.0);
    expect(signals).toContain('tuck');

    // Salto + hold no ar (Indy Grab -> Method Grab) + Backflip + pouso limpo -> Cash-In
    a.controls.action = 'jump';
    a.step(flatSnow);
    a.y = 2.6;
    a.vy = 5.0;
    a.controls.holding = true;
    a.controls.gesture = 'hold_start';
    a.step(flatSnow);
    expect(a.lastMove).toBe('Indy Grab');
    for (let i = 0; i < 16; i += 1) {
      a.y = 2.8;
      a.vy = 2.0;
      a.step(flatSnow);
    }
    expect(a.lastMove).toBe('Method Grab');

    // Solta hold e executa Backflip + 360° Spin com tempo de completar antes do pouso
    a.controls.holding = false;
    a.controls.gesture = 'hold_end';
    a.step(flatSnow);
    a.controls.gesture = 'swipe_up';
    a.step(flatSnow);
    expect(a.lastMove).toBe('Backflip');
    for (let i = 0; i < 24; i += 1) {
      a.y = 2.6;
      a.vy = 0.5;
      a.step(flatSnow);
    }
    a.controls.gesture = 'swipe_left';
    a.step(flatSnow);
    expect(a.lastMove).toBe('360° Spin');

    stepUntilLanded(a, flatSnow);
    expect(a.grounded).toBe(true);
    expect(a.bailCount).toBe(0);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.combo.flowScore).toBeGreaterThan(400);
    expect(signals).toContain('cash_in');

    const banked = a.combo.flowScore;
    a.hitStopLeft = 0; // Avança além do hit-stop do Cash-In para testar o Bail

    // Pouso torto (> 0.08 s restantes) -> Bail preserva flowScore
    a.controls.action = 'jump';
    a.step(flatSnow);
    a.y = 0.6;
    a.vy = -8.0;
    a.controls.gesture = 'swipe_right';
    a.step(flatSnow);
    expect(a.trickTimeRemainingSec).toBeGreaterThan(
      SNOWBOARD_CROOKED_LANDING_THRESHOLD_SEC,
    );
    stepUntilLanded(a, flatSnow, 20);

    expect(a.bailCount).toBe(1);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.combo.flowScore).toBe(banked);
    expect(a.cause).toBe('');
    expect(signals).toContain('bail');
  });

  it('ativa Slalom Carve, Atalho Escondido dos Pinheiros e Overdrive raro com aviso de expiração', () => {
    const c0 = snowboardCourses[0]!;
    const bus = new EventBus();
    let odStarted = 0;
    let odEnded = 0;
    bus.on('overdrive:start', () => {
      odStarted += 1;
    });
    bus.on('overdrive:end', () => {
      odEnded += 1;
    });

    const a = new SnowboardAthlete(silent, undefined, bus);
    // Passa pelo Slalom Gate s = 48, x in [-1.6, 1.6]
    a.distance = 46;
    a.x = a.controls.target = 0;
    for (let i = 0; i < 15 && a.slalomCount === 0; i += 1) a.step(c0);
    expect(a.slalomCount).toBe(1);

    // Atalho escondido dos pinheiros em s = 196..234, x = 4.3
    a.distance = 195;
    a.x = a.controls.target = 4.3;
    for (let i = 0; i < 20 && !a.shortcutCompleted; i += 1) a.step(c0);
    expect(a.shortcutCompleted).toBe(true);
    expect(a.combo.pendingFlow).toBeGreaterThanOrEqual(c0.hiddenShortcut.bonusFlow);

    // Overdrive pickup em s = 258, x = 0
    a.distance = 257;
    a.x = a.controls.target = 0;
    a.y = 0.6;
    for (let i = 0; i < 15 && a.overdriveLeft === 0; i += 1) a.step(c0);
    expect(odStarted).toBe(1);
    expect(a.overdriveLeft).toBeGreaterThan(4.5);

    let sawWarning = false;
    for (let i = 0; i < Math.ceil((SNOWBOARD_OVERDRIVE_DURATION_SEC + 0.5) / DT); i += 1) {
      a.step(c0);
      if (a.overdriveExpiring) sawWarning = true;
    }
    expect(sawWarning).toBe(true);
    expect(odEnded).toBe(1);
  });

  it('garante hitboxes player-favorable, transição FREEZE! e zero-GC snapshot em 3600 ticks', () => {
    const c = new SnowboardCourse(0, 0);
    c.hazards.length = 0;
    c.hazards.push({
      kind: 'tree',
      s: 120,
      left: 1.0,
      right: 3.0,
      depth: 1.6,
      y: 0,
      cue: 'stripes',
      elevationTop: 3.5,
    });

    // Borda externa -> soft stumble, não mata!
    const edge = new SnowboardAthlete(silent);
    edge.distance = 119.5;
    edge.x = edge.controls.target = 0.98;
    for (let i = 0; i < 20; i += 1) edge.step(c);
    expect(edge.cause).toBe('');
    expect(edge.grazeCount).toBe(1);

    // Núcleo -> morte frontal
    const core = new SnowboardAthlete(silent);
    core.distance = 119.5;
    core.x = core.controls.target = 2.0;
    for (let i = 0; i < 20; i += 1) core.step(c);
    expect(core.deathCause?.code).toBe('frontal_collision');

    // Transição FREEZE! + 60 s (3600 ticks) zero-GC
    const runner = new SnowboardAthlete(silent);
    const snapRef = runner.getSnapshot();
    const combo = new ComboChain(runner.eventBus);
    combo.addTrick('Wave Aerial', 95, false);
    runner.enterFromTransition({
      speedMps: 23,
      shortcutBoost: true,
      invulnSec: 1.2,
      preserveCombo: combo,
    });
    expect(runner.combo.chainCount).toBe(1);
    expect(runner.invulnRemainingSec).toBeCloseTo(1.2, 4);

    for (let tick = 0; tick < 3600; tick += 1) {
      const s = runner.local;
      const course = snowboardCourseAt(99, runner.lap);
      let targetX = 0;
      for (let i = 0; i < course.hazards.length; i += 1) {
        const h = course.hazards[i]!;
        const ahead = h.s - s;
        if (ahead > -0.5 && ahead < 10 && (h.kind === 'tree' || h.kind === 'rock')) {
          if (targetX >= h.left - 0.6 && targetX <= h.right + 0.6) {
            targetX = h.left > -1 ? -2.2 : 2.2;
          }
        }
      }
      runner.controls.target = targetX;
      runner.step(course);
    }
    expect(runner.cause).toBe('');
    expect(runner.getSnapshot()).toBe(snapRef);
    expect(runner.originOffsetMeters).toBeGreaterThanOrEqual(1000);
  });
});
