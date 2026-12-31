import * as T from 'three';
import { describe, expect, it } from 'vitest';

import { SurfaceMaps } from '../render/surface-maps';
import { SkateScenery, SKATE_PALETTE, type SkateSegmentData } from '../render/skate-scenery';
import { SkateRig } from './skate-rig';

describe('SkateRig', () => {
  it('stays within the stylized triangle (800-1500) and draw call (<= 3) budgets', () => {
    const maps = new SurfaceMaps();
    const rig = new SkateRig(maps);

    const tris = rig.getTriangleCount();
    expect(tris).toBeGreaterThanOrEqual(800);
    expect(tris).toBeLessThanOrEqual(1500);

    expect(rig.getDrawCallCount()).toBeLessThanOrEqual(3);
    rig.setOutlineEnabled(false);
    expect(rig.getDrawCallCount()).toBe(1);
    rig.setOutlineEnabled(true);
    expect(rig.getDrawCallCount()).toBe(2);

    rig.dispose();
    maps.dispose();
  });

  it('attaches/detaches cleanly, toggles visibility, and avoids NaN across all trick poses', () => {
    const maps = new SurfaceMaps();
    const rig = new SkateRig(maps);
    const parent = new T.Group();

    rig.attachTo(parent);
    expect(parent.children).toContain(rig.root);

    rig.setVisible(false);
    expect(rig.root.visible).toBe(false);
    rig.setVisible(true);
    expect(rig.root.visible).toBe(true);

    const tricks: readonly (string | null)[] = [
      null,
      'Ollie',
      'Kickflip',
      'Heelflip',
      'Pop Shuvit',
      '360 Spin',
      'Melon Grab',
      'Revert',
      'Manual',
      'Nose-Manual',
      'Grind',
    ];

    for (const trick of tricks) {
      for (let step = 0; step <= 10; step++) {
        const progress = step / 10;
        const isGrind = trick === 'Grind';
        const manualAngle = trick === 'Manual' ? 0.34 : trick === 'Nose-Manual' ? -0.34 : 0;
        rig.updateTrickPose(trick, progress, isGrind, manualAngle, 1 / 60);

        expect(Number.isFinite(rig.boardPivot.position.x)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.position.y)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.position.z)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.rotation.x)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.rotation.y)).toBe(true);
        expect(Number.isFinite(rig.boardPivot.rotation.z)).toBe(true);
        expect(Number.isFinite(rig.sparksAnchor.position.x)).toBe(true);
        expect(Number.isFinite(rig.sparksAnchor.position.y)).toBe(true);
        expect(Number.isFinite(rig.sparksAnchor.position.z)).toBe(true);
      }
    }

    // Verifica direções distintas entre manobras-chave.
    rig.updateTrickPose('Kickflip', 0.5, false, 0, 1 / 60);
    const kickflipRz = rig.boardPivot.rotation.z;
    rig.updateTrickPose('Heelflip', 0.5, false, 0, 1 / 60);
    const heelflipRz = rig.boardPivot.rotation.z;
    expect(kickflipRz).toBeGreaterThan(1.0);
    expect(heelflipRz).toBeLessThan(-1.0);

    rig.updateTrickPose('Pop Shuvit', 0.5, false, 0, 1 / 60);
    expect(Math.abs(rig.boardPivot.rotation.y)).toBeGreaterThan(1.0);

    rig.updateTrickPose('360 Spin', 0.5, false, 0, 1 / 60);
    expect(Math.abs(rig.boardPivot.rotation.y)).toBeGreaterThan(2.5);

    for (let i = 0; i < 30; i++) {
      rig.updateTrickPose('Grind', 0.5, true, 0, 1 / 60);
    }
    expect(Math.abs(rig.boardPivot.rotation.y - Math.PI * 0.5)).toBeLessThan(0.1);

    for (let i = 0; i < 30; i++) {
      rig.updateTrickPose('Manual', 0.5, false, 0.35, 1 / 60);
    }
    const manualPitch = rig.boardPivot.rotation.x;
    for (let i = 0; i < 30; i++) {
      rig.updateTrickPose('Nose-Manual', 0.5, false, -0.35, 1 / 60);
    }
    const noseManualPitch = rig.boardPivot.rotation.x;
    expect(manualPitch).toBeGreaterThan(0.2);
    expect(noseManualPitch).toBeLessThan(-0.2);

    rig.setBeatPulse(0.9);
    rig.dispose();
    expect(parent.children).not.toContain(rig.root);
    maps.dispose();
  });
});

describe('SkateScenery', () => {
  it('stays within <= 42 DC and <= 60k triangles, syncs decoupled segments, and shatters CRASH! billboard', () => {
    const maps = new SurfaceMaps();
    const scenery = new SkateScenery(maps);

    expect(SKATE_PALETTE.hemisphereGroundColor).not.toBe(0x000000);
    scenery.prewarm();

    const sampleSegment: SkateSegmentData = {
      segmentStartS: 0,
      segmentLength: 180,
      billboardS: 16,
      billboardY: 0,
      platforms: [
        { fromS: 0, toS: 90, leftX: -5.5, rightX: 5.5, startY: 0, endY: 0, kind: 'boardwalk' },
        { fromS: 90, toS: 180, leftX: -5.5, rightX: 5.5, startY: 0, endY: -2, kind: 'pier' },
      ],
      rails: [
        { s: 32, x: -3.0, y: 0, length: 12, kind: 'turquoise' },
        { s: 74, x: 3.1, y: 0, length: 14, kind: 'sun_yellow' },
      ],
      ramps: [
        { s: 52, leftX: -2.2, rightX: 2.2, length: 5, startY: 0, endY: 1.5, kind: 'kicker' },
        { s: 112, leftX: 4.0, rightX: 5.5, length: 18, startY: 0, endY: 2.4, kind: 'halfpipe_wall' },
      ],
      hazards: [
        { s: 64, leftX: -4.2, rightX: -1.4, depth: 0.9, y: 0, kind: 'low_barrier' },
      ],
      collectibles: [
        { s: 28, x: -3.0, y: 1.1, kind: 'coin' },
        { s: 54, x: 0, y: 2.4, kind: 'flow_orb' },
      ],
    };

    scenery.syncSegment(sampleSegment);
    scenery.update(20, 1 / 60);

    expect(scenery.getDrawCallCount()).toBeLessThanOrEqual(42);
    expect(scenery.getTriangleCount()).toBeLessThanOrEqual(60_000);

    scenery.triggerCrashBillboard();
    for (let i = 0; i < 30; i++) {
      scenery.update(20 + i * 0.3, 1 / 60);
    }
    expect(scenery.getDrawCallCount()).toBeLessThanOrEqual(42);

    scenery.setVisible(false);
    expect(scenery.getDrawCallCount()).toBe(0);
    scenery.setVisible(true);
    expect(scenery.getDrawCallCount()).toBeGreaterThan(0);

    scenery.dispose();
    maps.dispose();
  });
});
