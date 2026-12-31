import { describe, expect, it } from 'vitest';

import {
  AdaptiveMusicMixer,
  BEAT_SEC,
} from '../audio/adaptive-music';
import {
  DEFAULT_MOVEMENT_CONTRACT,
  FIXED_TIMESTEP_SEC as DT,
  type ModalityId,
} from '../core/contracts';
import { ZoneDirector } from '../track/zone-director';
import { courseAt } from './parkour/arara-course';
import { AraraRace } from './parkour/arara-race';
import { skateCourseAt } from './skate/skate-course';
import { SkateRace } from './skate/skate-race';
import { snowboardCourseAt } from './snowboard/snowboard-course';
import { SnowboardRace } from './snowboard/snowboard-race';
import { surfCourseAt } from './surf/surf-course';
import { SurfRace } from './surf/surf-race';

describe('Ciclo Completo E2E Headless das 4 Zonas (Parkour -> Skate -> Surf -> Snowboard -> Parkour)', () => {
  it('executa todas as 4 transições, QTE hit & timeout não-letal, Cash-In & Bail, atalho escondido, Overdrive, morte justa PT-BR e retry instantâneo', () => {
    const parkour = new AraraRace(42, false);
    const bus = parkour.player.eventBus;
    const skate = new SkateRace(42, undefined, bus);
    const surf = new SurfRace(42, undefined, bus);
    const snowboard = new SnowboardRace(42, undefined, bus);

    const director = new ZoneDirector({
      enabledModalities: ['parkour', 'skate', 'surf', 'snowboard'],
      zoneDurationSec: 60,
      prewarmLeadSec: 15,
      eventBus: bus,
      combo: parkour.player.combo,
    });

    const music = new AdaptiveMusicMixer({
      initialModality: 'parkour',
      contextFactory: () => null,
    });
    music.start();

    const transitionsFired: string[] = [];
    let prepareSignals = 0;
    let overdriveStarts = 0;
    let overdriveEnds = 0;

    bus.on('transition:prepare', () => {
      prepareSignals += 1;
    });
    bus.on('transition:start', (ev) => {
      transitionsFired.push(ev.onomatopoeia);
    });
    bus.on('overdrive:start', () => {
      overdriveStarts += 1;
    });
    bus.on('overdrive:end', () => {
      overdriveEnds += 1;
    });

    let totalDistance = 0;

    // =========================================================================
    // 1. ZONA PARKOUR: Speed Vault + Cash-In + Prewarm + QTE "CRASH!" (HIT)
    // =========================================================================
    expect(director.currentModality).toBe('parkour');

    // Executa Speed Vault em s ~ 19.7 m e aterrissa limpo para Cash-In
    parkour.player.distance = 19.6;
    parkour.player.controls.action = 'jump';
    for (let i = 0; i < 45; i += 1) {
      parkour.player.step(courseAt(parkour.seed, parkour.player.lap));
      director.update(DT, parkour.player.speed * DT, parkour.player.speed, parkour.player.combo);
      music.update(DT);
    }
    expect(parkour.player.combo.flowScore).toBeGreaterThan(0);
    expect(parkour.player.combo.pendingFlow).toBe(0);

    // Abre nova cadeia para testar carry-over na transição "CRASH!"
    parkour.player.combo.addTrick('Wall-Kick', 90, true);
    const pkOpenChain = parkour.player.combo.chainCount;
    const pkPendingBefore = parkour.player.combo.pendingFlow;
    const pkExitSpeed = parkour.player.speed;

    // Simula tempo até janela de pré-aquecimento (~15 s antes do portal)
    for (let i = 0; i < 45 * 60; i += 1) {
      director.update(DT, 18 * DT, 18, parkour.player.combo);
    }
    expect(prepareSignals).toBeGreaterThanOrEqual(1);
    expect(director.phase).toBe('prewarm');

    // Dispara transição Parkour -> Skate ("CRASH!") com acerto no timing
    expect(director.triggerTransition(pkExitSpeed, parkour.player.combo)).toBe(true);
    expect(director.qte.label).toBe('CRASH!');
    const crashOutcome = director.submitQteGesture('swipe_down', true);
    expect(crashOutcome.resolved).toBe(true);
    expect(crashOutcome.qteOutcome).toBe('hit');
    expect(crashOutcome.shouldKill).toBe(false);
    expect(crashOutcome.hitStopSec).toBeCloseTo(DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec, 5);
    expect(crashOutcome.bonusFlow).toBeGreaterThan(0);
    expect(director.currentModality).toBe('skate');
    expect(director.invulnRemainingSec).toBeCloseTo(1.2, 4);

    totalDistance += parkour.player.distance;
    director.applyCarryOverToSkate(skate.player, parkour.player.combo);
    director.attachComboChain(skate.player.combo);
    music.setActiveModality('skate', true);
    for (let b = 0; b < 4; b += 1) music.update(BEAT_SEC);
    expect(music.getActiveModality()).toBe('skate');

    expect(skate.player.speed).toBeGreaterThanOrEqual(pkExitSpeed);
    expect(skate.player.combo.chainCount).toBe(pkOpenChain + 1);
    expect(skate.player.combo.pendingFlow).toBeGreaterThan(pkPendingBefore);
    expect(skate.player.invulnRemainingSec).toBeCloseTo(1.2, 4);

    // =========================================================================
    // 2. ZONA SKATE: Grind + Cash-In + Bail (preserva flowScore) + QTE "SPLASH!" (TIMEOUT NÃO-LETAL)
    // =========================================================================
    const skateCourse0 = skateCourseAt(skate.seed, 0);
    for (let i = 0; i < 90; i += 1) {
      skate.player.step(skateCourse0);
      director.update(DT, skate.player.speed * DT, skate.player.speed, skate.player.combo);
    }
    expect(skate.player.cause).toBe('');
    expect(skate.player.combo.flowScore).toBeGreaterThan(0);
    const skateBankedFlow = skate.player.combo.flowScore;

    // Força um Bail (pouso torto após expirar invulnerabilidade pós-transição)
    skate.player.invulnRemainingSec = 0;
    skate.player.controls.action = 'jump';
    skate.player.step(skateCourse0);
    skate.player.y = 0.25;
    skate.player.vy = -8.0;
    skate.player.controls.gesture = 'swipe_left';
    skate.player.step(skateCourse0);
    for (let i = 0; i < 20 && !skate.player.grounded; i += 1) {
      skate.player.step(skateCourse0);
    }
    expect(skate.player.bailCount).toBe(1);
    expect(skate.player.combo.pendingFlow).toBe(0);
    expect(skate.player.combo.flowScore).toBe(skateBankedFlow); // Flow bancado preservado!
    expect(skate.player.getSnapshot().locomotion).not.toBe('dead');

    // Abre novo combo e dispara Skate -> Surf ("SPLASH!") testando TIMEOUT NÃO-LETAL
    skate.player.combo.addTrick('Kickflip', 75, false);
    const skChain = skate.player.combo.chainCount;
    const skSpeed = skate.player.speed;

    expect(director.triggerTransition(skSpeed, skate.player.combo)).toBe(true);
    expect(director.qte.label).toBe('SPLASH!');
    let splashOutcome = director.lastOutcome;
    for (let i = 0; i < 120 && !splashOutcome.resolved; i += 1) {
      splashOutcome = director.update(DT, skSpeed * DT, skSpeed, skate.player.combo);
    }
    expect(splashOutcome.resolved).toBe(true);
    expect(splashOutcome.qteOutcome).toBe('timeout');
    expect(splashOutcome.shouldKill).toBe(false);
    expect(splashOutcome.bonusFlow).toBe(0);
    expect(director.currentModality).toBe('surf');

    totalDistance += skate.player.distance;
    director.applyCarryOverToSurf(surf.player, skate.player.combo);
    director.attachComboChain(surf.player.combo);
    music.setActiveModality('surf', true);
    for (let b = 0; b < 4; b += 1) music.update(BEAT_SEC);
    expect(music.getActiveModality()).toBe('surf');

    expect(surf.player.getSnapshot().locomotion).not.toBe('dead');
    expect(surf.player.invulnRemainingSec).toBeCloseTo(1.2, 4);
    expect(surf.player.combo.chainCount).toBe(skChain);

    // =========================================================================
    // 3. ZONA SURF: Cutback + Tube Ride Cash-In + Atalho Escondido + Overdrive + QTE "FREEZE!" (HIT)
    // =========================================================================
    const surfCourse0 = surfCourseAt(surf.seed, 0);
    surf.player.controls.gesture = 'tap'; // Cutback
    surf.player.step(surfCourse0);
    expect(surf.player.cutbackCount).toBe(1);

    // Atalho escondido na crista (s = 208..246, x = 4.3, y >= 0.6)
    surf.player.distance = 206;
    surf.player.x = surf.player.controls.target = 4.3;
    surf.player.y = 1.4;
    for (let i = 0; i < 20 && !surf.player.shortcutCompleted; i += 1) {
      surf.player.step(surfCourse0);
    }
    expect(surf.player.shortcutCompleted).toBe(true);

    // Overdrive raro (s = 256, x = 2.6) + aviso de expiração
    surf.player.distance = 255.2;
    surf.player.x = surf.player.controls.target = 2.6;
    surf.player.y = 0.8;
    for (let i = 0; i < 15 && surf.player.overdriveLeft === 0; i += 1) {
      surf.player.step(surfCourse0);
    }
    expect(overdriveStarts).toBeGreaterThanOrEqual(1);
    expect(surf.player.overdriveLeft).toBeGreaterThan(4.5);

    // Também ativa Overdrive no ZoneDirector e valida telégrafo de expiração + FOV pulse
    director.activateOverdrive(5.0, 3.0, 5.0);
    expect(director.isOverdriveActive).toBe(true);
    expect(director.overdriveFovPulseDeg).toBe(5.0);

    let sawSurfOverdriveExpiryTelegraph = false;
    let sawDirectorOverdriveExpiryTelegraph = false;
    for (let i = 0; i < 330; i += 1) {
      surf.player.x = surf.player.controls.target = 0;
      surf.player.step(surfCourse0);
      director.update(DT, surf.player.speed * DT, surf.player.speed, surf.player.combo);
      if (surf.player.overdriveExpiring) sawSurfOverdriveExpiryTelegraph = true;
      if (director.isOverdriveExpiring) sawDirectorOverdriveExpiryTelegraph = true;
    }
    expect(sawSurfOverdriveExpiryTelegraph).toBe(true);
    expect(sawDirectorOverdriveExpiryTelegraph).toBe(true);
    expect(overdriveEnds).toBeGreaterThanOrEqual(1);

    // Dispara Surf -> Snowboard ("FREEZE!") com acerto no timing
    const sfSpeed = surf.player.speed;
    expect(director.triggerTransition(sfSpeed, surf.player.combo)).toBe(true);
    expect(director.qte.label).toBe('FREEZE!');
    const freezeOutcome = director.submitQteGesture('hold_end', true);
    expect(freezeOutcome.qteOutcome).toBe('hit');
    expect(freezeOutcome.hitStopSec).toBeCloseTo(DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec, 5);
    expect(director.currentModality).toBe('snowboard');

    totalDistance += surf.player.distance;
    director.applyCarryOverToSnowboard(snowboard.player, surf.player.combo);
    director.attachComboChain(snowboard.player.combo);
    music.setActiveModality('snowboard', true);
    for (let b = 0; b < 4; b += 1) music.update(BEAT_SEC);
    expect(music.getActiveModality()).toBe('snowboard');
    expect(snowboard.player.invulnRemainingSec).toBeCloseTo(1.2, 4);

    // =========================================================================
    // 4. ZONA SNOWBOARD: Slalom + Atalho dos Pinheiros + Cash-In + QTE "DROP!" (HIT)
    // =========================================================================
    const snowCourse0 = snowboardCourseAt(snowboard.seed, 0);
    // Atalho escondido dos pinheiros (s = 196..234, x = 4.3)
    snowboard.player.distance = 195;
    snowboard.player.x = snowboard.player.controls.target = 4.3;
    for (let i = 0; i < 20 && !snowboard.player.shortcutCompleted; i += 1) {
      snowboard.player.step(snowCourse0);
    }
    expect(snowboard.player.shortcutCompleted).toBe(true);

    // Tuck + Backflip + pouso limpo -> Cash-In
    snowboard.player.controls.action = 'jump';
    snowboard.player.step(snowCourse0);
    snowboard.player.y = 2.5;
    snowboard.player.vy = 4.0;
    snowboard.player.controls.gesture = 'swipe_up';
    snowboard.player.step(snowCourse0);
    for (let i = 0; i < 90 && !snowboard.player.grounded; i += 1) {
      snowboard.player.step(snowCourse0);
    }
    expect(snowboard.player.combo.flowScore).toBeGreaterThan(0);

    // Dispara Snowboard -> Parkour ("DROP!") com acerto no timing
    const sbSpeed = snowboard.player.speed;
    expect(director.triggerTransition(sbSpeed, snowboard.player.combo)).toBe(true);
    expect(director.qte.label).toBe('DROP!');
    const dropOutcome = director.submitQteGesture('swipe_down', true);
    expect(dropOutcome.qteOutcome).toBe('hit');
    expect(dropOutcome.hitStopSec).toBeCloseTo(DEFAULT_MOVEMENT_CONTRACT.hitStopPerfectSec, 5);
    expect(director.currentModality).toBe('parkour');

    totalDistance += snowboard.player.distance;
    director.applyCarryOverToParkour(parkour.player, snowboard.player.combo);
    director.attachComboChain(parkour.player.combo);
    music.setActiveModality('parkour', true);
    for (let b = 0; b < 4; b += 1) music.update(BEAT_SEC);
    expect(music.getActiveModality()).toBe('parkour');

    // Verifica ciclo completo das 4 zonas e onomatopeias na ordem canônica
    expect(transitionsFired).toEqual(['CRASH!', 'SPLASH!', 'FREEZE!', 'DROP!']);
    expect(director.transitionsCompleted).toBe(4);
    const allMods: readonly ModalityId[] = ['parkour', 'skate', 'surf', 'snowboard'];
    for (const m of allMods) {
      expect(director.hasVisitedModality(m)).toBe(true);
    }
    expect(totalDistance).toBeGreaterThan(400);

    // =========================================================================
    // 5. MORTE JUSTA (DeathCause PT-BR) + 1-TAP INSTANT RETRY
    // =========================================================================
    // Remove invulnerabilidade pós-DROP! e colide no núcleo da barreira em s = 145
    parkour.player.overdriveLeft = 0;
    const pkCourse0 = courseAt(parkour.seed, 0);
    const hurdle = pkCourse0.hazards.find((h) => h.kind === 'hurdle')!;
    parkour.player.distance = hurdle.s - 0.5;
    parkour.player.y = 0;
    parkour.player.vy = 0;
    parkour.player.x = parkour.player.controls.target = (hurdle.left + hurdle.right) * 0.5;

    for (let i = 0; i < 20 && !parkour.player.cause; i += 1) {
      parkour.player.step(pkCourse0);
    }
    expect(parkour.player.cause).not.toBe('');
    expect(parkour.player.deathCause).not.toBeNull();
    expect(parkour.player.deathCause!.reasonPtBr.length).toBeGreaterThan(5);
    expect(parkour.player.deathCause!.tipPtBr.length).toBeGreaterThan(5);
    expect(parkour.player.getSnapshot().locomotion).toBe('dead');

    // 1-Tap Instant Retry: limpa estado das 4 zonas sem realocação
    director.reset();
    parkour.reset(42, false);
    skate.reset(42);
    surf.reset(42);
    snowboard.reset(42);
    director.attachComboChain(parkour.player.combo);
    music.setActiveModality('parkour', false);

    const resetSnap = parkour.player.getSnapshot();
    expect(resetSnap.distanceMeters).toBe(0);
    expect(resetSnap.flowScore).toBe(0);
    expect(resetSnap.pendingFlow).toBe(0);
    expect(resetSnap.deathCause).toBeNull();
    expect(resetSnap.locomotion).toBe('grounded');
    expect(director.currentModality).toBe('parkour');
    expect(director.transitionsCompleted).toBe(0);
    expect(skate.player.getSnapshot().distanceMeters).toBe(0);
    expect(surf.player.getSnapshot().distanceMeters).toBe(0);
    expect(snowboard.player.getSnapshot().distanceMeters).toBe(0);

    music.dispose();
  });
});
