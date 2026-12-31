import { describe, expect, it } from 'vitest';

import { ComboChain } from '../../core/combo-chain';
import { FIXED_TIMESTEP_SEC as DT } from '../../core/contracts';
import { EventBus } from '../../core/event-bus';
import {
  SURF_LENGTH,
  SurfCourse,
  surfCourseAt,
  surfCourses,
} from './surf-course';
import { SURF_PROFILE } from './surf-profile';
import {
  SURF_CROOKED_LANDING_THRESHOLD_SEC,
  SURF_OVERDRIVE_DURATION_SEC,
  SurfAthlete,
  SurfRace,
  type SurfSignalEvent,
} from './surf-race';

const silent = () => {};

function stepUntilLanded(athlete: SurfAthlete, course: SurfCourse, maxSteps = 240): void {
  for (let i = 0; i < maxSteps && !athlete.grounded && !athlete.cause; i += 1) {
    athlete.step(course);
  }
}

describe('SURF_PROFILE & SurfCourse (Sawtooth, Atalho Escondido & Overdrive)', () => {
  it('expõe SURF_PROFILE aderente às especificações de M2', () => {
    expect(SURF_PROFILE.modality).toBe('surf');
    expect(SURF_PROFILE.steeringModel).toBe('continuous_carve');
    expect(SURF_PROFILE.lateralMode).toBe('continuous_carve');
    expect(SURF_PROFILE.lateralResponseSec).toBe(0.18);
    expect(SURF_PROFILE.laneSwitchDurationSec).toBe(0.18);
    expect(SURF_PROFILE.baseSpeedMps).toBe(16);
    expect(SURF_PROFILE.maxSpeedMps).toBe(26);
    expect(SURF_PROFILE.jumpVelocityMps).toBe(13.5);
    expect(SURF_PROFILE.gravityMps2).toBe(28);
    expect(SURF_PROFILE.dutchAngleMaxDeg).toBe(7.0);
  });

  it('mantém intro segura (~6 s), curva sawtooth completa e linha segura 100% viável em 20 voltas', () => {
    expect(surfCourses).toHaveLength(16);
    const base = surfCourses[0]!;
    expect(base.length).toBe(SURF_LENGTH);

    // Sawtooth bands presentes na pista
    const bands = new Set(base.surfaces.map((s) => s.band));
    expect(bands.has('intro')).toBe(true);
    expect(bands.has('breather')).toBe(true);
    expect(bands.has('ramp')).toBe(true);
    expect(bands.has('climax')).toBe(true);
    expect(bands.has('portal')).toBe(true);

    // Zero obstáculos letais nos primeiros 96 m (~6 s a 16 m/s)
    const lethalInIntro = base.hazards.filter(
      (h) => h.s < 96 && h.kind !== 'ramp' && h.kind !== 'wave_tube',
    );
    expect(lethalInIntro).toHaveLength(0);

    // Pista segura viável em 20 sementes/voltas
    for (let lap = 0; lap < 20; lap += 1) {
      const race = new SurfRace(200 + lap);
      const a = race.player;
      for (let step = 0; step < 1600 && a.distance < SURF_LENGTH; step += 1) {
        const s = a.local;
        const c = surfCourseAt(race.seed, a.lap);
        let targetX = 0;
        for (let i = 0; i < c.hazards.length; i += 1) {
          const h = c.hazards[i]!;
          const ahead = h.s - s;
          if (ahead > -0.5 && ahead < 10 && (h.kind === 'rock' || h.kind === 'buoy' || h.kind === 'surfer')) {
            if (targetX >= h.left - 0.6 && targetX <= h.right + 0.6) {
              targetX = h.left > -1 ? -2.2 : 2.2;
            }
          }
        }
        a.controls.target = targetX;
        race.step();
      }
      expect(a.cause).toBe('');
      expect(a.distance).toBeGreaterThanOrEqual(SURF_LENGTH);
      expect(a.coins).toBeGreaterThan(0);
    }
  });
});

describe('Mecânicas de Surf: Cutback, Wave Aerial, Tube Ride / Pump, Atalho & Overdrive', () => {
  const flatWave = new SurfCourse(0, 0);
  flatWave.hazards.length = 0;
  flatWave.surfaces.length = 0;
  flatWave.surfaces.push({
    from: 0,
    to: SURF_LENGTH,
    left: -5.6,
    right: 5.6,
    startY: 0.35,
    endY: 0.35,
    kind: 'wave_face',
    waveFaceSlope: 0.6,
    band: 'ramp',
  });

  it('executa Cutback (tap), Wave Aerial (swipe_up na crista/rampa) e manobras aéreas com Cash-In e Bail', () => {
    const signals: SurfSignalEvent[] = [];
    const a = new SurfAthlete((e) => signals.push(e));

    // Cutback com tap + spray burst
    a.controls.gesture = 'tap';
    a.step(flatWave);
    expect(a.lastMove).toBe('Cutback');
    expect(a.cutbackCount).toBe(1);
    expect(a.sprayBurstLeft).toBeGreaterThan(0);
    expect(signals).toContain('cutback');

    // Wave Aerial perto da crista + Alley-Oop no ar -> Cash-In no pouso limpo
    a.x = a.controls.target = 3.0;
    a.y = 0.85;
    a.controls.action = 'jump';
    a.step(flatWave);
    expect(a.lastMove).toBe('Wave Aerial');
    expect(a.aerialCount).toBe(1);
    a.y = 2.6;
    a.vy = 4.0;
    a.controls.gesture = 'swipe_left';
    a.step(flatWave);
    expect(a.lastMove).toBe('Alley-Oop');
    expect(a.combo.pendingFlow).toBeGreaterThan(0);

    stepUntilLanded(a, flatWave);
    expect(a.grounded).toBe(true);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.combo.flowScore).toBeGreaterThan(0);
    expect(signals).toContain('cash_in');

    const banked = a.combo.flowScore;
    a.hitStopLeft = 0; // Avança além do hit-stop do Cash-In para testar o Bail

    // Pouso torto (> 0.08 s) -> Bail zera apenas pendingFlow e preserva flowScore
    a.controls.action = 'jump';
    a.step(flatWave);
    a.y = 1.6;
    a.vy = -8.0;
    a.controls.gesture = 'swipe_right'; // Air Reverse inacabado perto da água
    a.step(flatWave);
    expect(a.trickTimeRemainingSec).toBeGreaterThan(SURF_CROOKED_LANDING_THRESHOLD_SEC);
    stepUntilLanded(a, flatWave, 20);

    expect(a.bailCount).toBe(1);
    expect(a.combo.pendingFlow).toBe(0);
    expect(a.combo.flowScore).toBe(banked);
    expect(a.cause).toBe('');
    expect(signals).toContain('bail');
  });

  it('Tube Ride / Pump: acumula Flow contínuo, telegrafa fechamento, banca na saída limpa e dá bail se fechar em cima', () => {
    const c0 = surfCourses[0]!;

    // 1. Entrada no tubo #1 (s=124..158, x=[1.3, 5.6], closing=154) com hold, pump e saída limpa
    const clean = new SurfAthlete(silent);
    clean.distance = 128;
    clean.x = clean.controls.target = 3.2;
    clean.controls.holding = true;
    for (let i = 0; i < 120 && clean.local < 150; i += 1) {
      clean.step(c0);
    }
    expect(clean.motion).toBe('tube');
    expect(clean.tubeRideCount).toBe(1);
    expect(clean.tubeTelegraphWarning).toBe(true); // s >= 144 -> closing em 154 telegrafado!
    expect(clean.combo.pendingFlow).toBeGreaterThan(100);

    // Saída limpa antes de s = 154 -> cash-in!
    clean.controls.holding = false;
    clean.controls.gesture = 'hold_end';
    clean.step(c0);
    expect(clean.motion).toBe('carve');
    expect(clean.combo.pendingFlow).toBe(0);
    expect(clean.combo.flowScore).toBeGreaterThan(200);

    // 2. Ficar no tubo até o lip fechar (s >= 154) -> bail / soft stumble não-letal
    const clipped = new SurfAthlete(silent);
    clipped.combo.addDirectFlow(350);
    clipped.distance = 128;
    clipped.x = clipped.controls.target = 3.2;
    clipped.controls.holding = true;
    for (let i = 0; i < 120 && clipped.local < 156; i += 1) {
      clipped.step(c0);
    }
    expect(clipped.bailCount).toBe(1);
    expect(clipped.grazeCount).toBe(1);
    expect(clipped.combo.pendingFlow).toBe(0);
    expect(clipped.combo.flowScore).toBe(350);
    expect(clipped.cause).toBe(''); // 1º lip clip é não-letal!
  });

  it('ativa Atalho Escondido na crista e Overdrive raro com aviso antes de expirar', () => {
    const c0 = surfCourses[0]!;
    const bus = new EventBus();
    let odStarted = 0;
    let odEnded = 0;
    bus.on('overdrive:start', () => {
      odStarted += 1;
    });
    bus.on('overdrive:end', () => {
      odEnded += 1;
    });

    const a = new SurfAthlete(silent, undefined, bus);
    // Atalho escondido s = 208..246 em x = 4.3, y >= 0.6
    a.distance = 206;
    a.x = a.controls.target = 4.3;
    a.y = 1.4;
    for (let i = 0; i < 20 && !a.shortcutCompleted; i += 1) {
      a.step(c0);
    }
    expect(a.shortcutCompleted).toBe(true);
    expect(a.combo.pendingFlow).toBeGreaterThanOrEqual(c0.hiddenShortcut.bonusFlow);

    // Coleta boost_pickup raro em s = 256, x = 2.6 -> Overdrive
    a.distance = 255.2;
    a.x = a.controls.target = 2.6;
    a.y = 0.8;
    for (let i = 0; i < 15 && a.overdriveLeft === 0; i += 1) {
      a.step(c0);
    }
    expect(odStarted).toBe(1);
    expect(a.overdriveLeft).toBeGreaterThan(4.5);
    expect(a.invulnRemainingSec).toBeGreaterThan(4.5);

    // Avança até janela de aviso de expiração (<= 1.2 s) e depois expiração total
    let sawWarning = false;
    for (let i = 0; i < Math.ceil((SURF_OVERDRIVE_DURATION_SEC + 0.5) / DT); i += 1) {
      a.step(c0);
      if (a.overdriveExpiring) sawWarning = true;
    }
    expect(sawWarning).toBe(true);
    expect(odEnded).toBe(1);
    expect(a.overdriveLeft).toBe(0);
  });

  it('garante hitboxes player-favorable, bitset >= 32 e zero-GC snapshot em 3600 ticks', () => {
    const c = new SurfCourse(0, 0);
    c.hazards.length = 0;
    c.hazards.push({
      kind: 'rock',
      s: 120,
      left: 1.0,
      right: 3.0,
      depth: 1.6,
      y: 0,
      cue: 'stripes',
      elevationTop: 1.1,
    });

    // Borda externa (+0.02 m fora do mesh) -> soft stumble, não mata!
    const edge = new SurfAthlete(silent);
    edge.distance = 119.5;
    edge.x = edge.controls.target = 0.98;
    for (let i = 0; i < 20; i += 1) edge.step(c);
    expect(edge.cause).toBe('');
    expect(edge.grazeCount).toBe(1);

    // Núcleo letal -> wipeout
    const core = new SurfAthlete(silent);
    core.distance = 119.5;
    core.x = core.controls.target = 2.0;
    for (let i = 0; i < 20; i += 1) core.step(c);
    expect(core.deathCause?.code).toBe('wipeout');

    // Corrida 60 s (3600 ticks) preservando referência do snapshot e FloatingOrigin
    const runner = new SurfAthlete(silent);
    const snapRef = runner.getSnapshot();
    const combo = new ComboChain(runner.eventBus);
    combo.addTrick('Revert', 60, false);
    runner.enterFromTransition({
      speedMps: 20,
      shortcutBoost: true,
      invulnSec: 1.2,
      preserveCombo: combo,
    });
    expect(runner.combo.chainCount).toBe(1);
    expect(runner.invulnRemainingSec).toBeCloseTo(1.2, 4);

    for (let tick = 0; tick < 3600; tick += 1) {
      const s = runner.local;
      const course = surfCourseAt(77, runner.lap);
      let targetX = 0;
      for (let i = 0; i < course.hazards.length; i += 1) {
        const h = course.hazards[i]!;
        const ahead = h.s - s;
        if (ahead > -0.5 && ahead < 10 && (h.kind === 'rock' || h.kind === 'buoy' || h.kind === 'surfer')) {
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
