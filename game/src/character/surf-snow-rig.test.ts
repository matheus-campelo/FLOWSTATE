import * as T from 'three';
import { describe, expect, it } from 'vitest';

import { SurfaceMaps } from '../render/surface-maps';
import { SurfSnowRig } from './surf-snow-rig';

describe('SurfSnowRig', () => {
  it('stays within 800-1400 tris (<= 1500) and <= 2 DC per board mode', () => {
    const maps = new SurfaceMaps();
    const rig = new SurfSnowRig(maps);

    expect(rig.getMode()).toBe('none');
    expect(rig.getTriangleCount()).toBe(0);
    expect(rig.getDrawCallCount()).toBe(0);

    // Surfboard
    rig.setMode('surf');
    const surfTris = rig.getTriangleCount();
    expect(surfTris).toBeGreaterThanOrEqual(800);
    expect(surfTris).toBeLessThanOrEqual(1400);
    expect(surfTris).toBeLessThanOrEqual(1500);
    expect(rig.getDrawCallCount()).toBeLessThanOrEqual(2);

    rig.setOutlineEnabled(false);
    expect(rig.getDrawCallCount()).toBe(1);
    rig.setOutlineEnabled(true);
    expect(rig.getDrawCallCount()).toBe(2);

    // Snowboard
    rig.setMode('snowboard');
    const snowTris = rig.getTriangleCount();
    expect(snowTris).toBeGreaterThanOrEqual(800);
    expect(snowTris).toBeLessThanOrEqual(1400);
    expect(snowTris).toBeLessThanOrEqual(1500);
    expect(rig.getDrawCallCount()).toBeLessThanOrEqual(2);

    rig.setOutlineEnabled(false);
    expect(rig.getDrawCallCount()).toBe(1);
    rig.setOutlineEnabled(true);
    expect(rig.getDrawCallCount()).toBe(2);

    rig.dispose();
    maps.dispose();
  });

  it('animates all surf and snowboard tricks without NaN transforms and disposes cleanly', () => {
    const maps = new SurfaceMaps();
    const rig = new SurfSnowRig(maps);
    const parent = new T.Group();

    rig.attachTo(parent);
    expect(parent.children).toContain(rig.root);

    const tricks: readonly { mode: 'surf' | 'snowboard'; name: string | null; inTubeOrTuck: boolean }[] = [
      { mode: 'surf', name: null, inTubeOrTuck: false },
      { mode: 'surf', name: 'Cutback', inTubeOrTuck: false },
      { mode: 'surf', name: 'Wave Aerial', inTubeOrTuck: false },
      { mode: 'surf', name: 'Tube Ride', inTubeOrTuck: true },
      { mode: 'snowboard', name: null, inTubeOrTuck: false },
      { mode: 'snowboard', name: 'Grab', inTubeOrTuck: false },
      { mode: 'snowboard', name: 'Backflip', inTubeOrTuck: false },
      { mode: 'snowboard', name: '360°', inTubeOrTuck: false },
      { mode: 'snowboard', name: 'Edge Carve', inTubeOrTuck: false },
      { mode: 'snowboard', name: 'Tuck', inTubeOrTuck: true },
    ];

    for (const entry of tricks) {
      rig.setMode(entry.mode);
      for (let step = 0; step <= 10; step++) {
        const progress = step / 10;
        const tilt = (step - 5) * 0.16;
        rig.updatePose(entry.name, progress, tilt, entry.inTubeOrTuck, 1 / 60);

        expect(Number.isFinite(rig.boardPivot.position.x)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.position.y)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.position.z)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.rotation.x)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.rotation.y)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.rotation.z)).toBe(true);
        expect(Number.isFinite(rig.sprayAnchor.position.x)).toBe(true);
        expect(Number.isFinite(rig.sprayAnchor.position.y)).toBe(true);
        expect(Number.isFinite(rig.sprayAnchor.position.z)).toBe(true);
      }
    }

    // Verifica assinatura cinética de manobras-chave.
    rig.setMode('surf');
    rig.updatePose('Wave Aerial', 0.5, 0, false, 1 / 60);
    expect(Math.abs(rig.boardPivot.rotation.y)).toBeGreaterThan(2.0);

    rig.setMode('snowboard');
    rig.updatePose('Backflip', 0.5, 0, false, 1 / 60);
    expect(rig.boardPivot.rotation.x).toBeLessThan(-2.0);

    rig.updatePose('360°', 0.5, 0.2, false, 1 / 60);
    expect(Math.abs(rig.boardPivot.rotation.y)).toBeGreaterThan(2.0);

    // Resiliência contra entradas NaN/Infinity.
    rig.updatePose('Cutback', Number.NaN, Number.POSITIVE_INFINITY, false, -1);
    expect(Number.isFinite(rig.boardPivot.rotation.x)).toBe(true);
    expect(Number.isFinite(rig.boardPivot.rotation.y)).toBe(true);
    expect(Number.isFinite(rig.boardPivot.rotation.z)).toBe(true);

    rig.setVisible(false);
    expect(rig.getDrawCallCount()).toBe(0);
    rig.setVisible(true);
    expect(rig.getDrawCallCount()).toBe(2);

    rig.setBeatPulse(0.85);
    rig.dispose();
    expect(parent.children).not.toContain(rig.root);
    maps.dispose();
  });
});
