import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAWTOOTH_CONFIG,
  createDifficultyCurve,
  createEventBus,
} from './index';

describe('DifficultyCurve (Sawtooth)', () => {
  it('follows intro -> ramp -> climax -> portal -> 5s breather per district', () => {
    const curve = createDifficultyCurve();
    const bus = createEventBus();
    const portals: { districtIndex: number; breatherDurationSec: number }[] = [];

    bus.on('track:district_portal', (payload) => {
      portals.push({
        districtIndex: payload.districtIndex,
        breatherDurationSec: payload.breatherDurationSec,
      });
    });

    // Distrito 0: intro segura de 6 s
    const intro = curve.evaluate(2.0, 14, 24);
    expect(intro.districtIndex).toBe(0);
    expect(intro.phase).toBe('intro');
    expect(intro.isInBreather).toBe(true);
    expect(intro.obstacleDensity).toBe(0);
    expect(intro.difficultyBand).toBe(0);

    // Escala (6..26 s)
    const ramp = curve.evaluate(16.0, 14, 24);
    expect(ramp.phase).toBe('ramp');
    expect(ramp.isInBreather).toBe(false);
    expect(ramp.obstacleDensity).toBeGreaterThan(0);

    // Clímax (26..36 s)
    const climax = curve.evaluate(32.0, 14, 24);
    expect(climax.phase).toBe('climax');
    expect(climax.difficultyBand).toBe(3);

    // Cruzando portal (36 s) -> distrito 1 com respiro de 5 s
    const postPortal = curve.update(36.1, 14, 24, 520, bus);
    expect(postPortal.districtIndex).toBe(1);
    expect(postPortal.phase).toBe('breather');
    expect(postPortal.isInBreather).toBe(true);
    expect(postPortal.portalTriggered).toBe(true);
    expect(postPortal.obstacleDensity).toBe(0);
    expect(portals).toEqual([
      { districtIndex: 1, breatherDurationSec: DEFAULT_SAWTOOTH_CONFIG.postPortalBreatherSec },
    ]);
  });

  it('raises speed and density floors/ceilings on each completed cycle', () => {
    const curve = createDifficultyCurve();
    const d0 = curve.evaluate(30, 14, 24, { ...curve.getState() });
    const d1 = curve.evaluate(66, 14, 24, { ...curve.getState() });
    const d2 = curve.evaluate(101, 14, 24, { ...curve.getState() });

    expect(d0.districtIndex).toBe(0);
    expect(d1.districtIndex).toBe(1);
    expect(d2.districtIndex).toBe(2);

    expect(d1.speedFloorMps).toBeGreaterThan(d0.speedFloorMps);
    expect(d1.speedCeilingMps).toBeGreaterThan(d0.speedCeilingMps);
    expect(d2.speedFloorMps).toBeGreaterThan(d1.speedFloorMps);

    expect(d1.densityFloor).toBeGreaterThan(d0.densityFloor);
    expect(d1.densityCeiling).toBeGreaterThan(d0.densityCeiling);
    expect(d2.densityFloor).toBeGreaterThan(d1.densityFloor);
  });

  it('reuses internal state object without allocating per evaluate call', () => {
    const curve = createDifficultyCurve();
    const a = curve.evaluate(10, 14, 24);
    const b = curve.evaluate(20, 14, 24);
    expect(b).toBe(a);
  });

  it('supports track-driven portals via portalTriggeredByTrack, getTimeToNextPortalSec, and notifyPortalCrossed', () => {
    const curve = createDifficultyCurve({
      ...DEFAULT_SAWTOOTH_CONFIG,
      portalTriggeredByTrack: true,
    });
    const bus = createEventBus();
    let portalEvents = 0;
    bus.on('track:district_portal', () => {
      portalEvents += 1;
    });

    expect(curve.getDistrictIndex()).toBe(0);
    expect(curve.getTimeToNextPortalSec()).toBeCloseTo(36, 4);

    // Antes do portal físico: contagem regressiva correta.
    const ramp = curve.update(26, 14, 24, 400, bus);
    expect(ramp.districtIndex).toBe(0);
    expect(curve.getTimeToNextPortalSec()).toBeCloseTo(10, 4);

    // Passando de 36 s sem portal físico: segura em clímax e NÃO emite evento prematuro.
    const heldClimax = curve.update(42, 14, 24, 700, bus);
    expect(heldClimax.districtIndex).toBe(0);
    expect(heldClimax.phase).toBe('climax');
    expect(heldClimax.portalTriggered).toBe(false);
    expect(curve.getTimeToNextPortalSec()).toBe(0);
    expect(portalEvents).toBe(0);

    // Cruzamento físico do portal: avança distrito, inicia breather de 5 s e é idempotente no mesmo tick.
    curve.notifyPortalCrossed();
    curve.notifyPortalCrossed();
    expect(curve.getDistrictIndex()).toBe(1);
    expect(curve.getState().phase).toBe('breather');
    expect(curve.getState().isInBreather).toBe(true);
    expect(curve.getState().breatherRemainingSec).toBeCloseTo(
      DEFAULT_SAWTOOTH_CONFIG.postPortalBreatherSec,
      4,
    );

    // No tick seguinte (44 s), continua em breather (2 s decorridos dos 5 s).
    const afterPortal = curve.update(44, 14, 24, 740, bus);
    expect(afterPortal.districtIndex).toBe(1);
    expect(afterPortal.phase).toBe('breather');
    expect(afterPortal.breatherRemainingSec).toBeCloseTo(3, 4);
    expect(curve.getTimeToNextPortalSec()).toBeCloseTo(33, 4);
  });
});
