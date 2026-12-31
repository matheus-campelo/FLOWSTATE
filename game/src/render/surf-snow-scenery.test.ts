import * as T from 'three';
import { describe, expect, it } from 'vitest';

import { SurfaceMaps } from '../render/surface-maps';
import { SkateScenery, SKATE_PALETTE } from './skate-scenery';
import { SurfScenery, SURF_PALETTE, type SurfSegmentData } from './surf-scenery';
import { SnowboardScenery, SNOWBOARD_PALETTE, type SnowboardSegmentData } from './snowboard-scenery';

function assertMatrixArrayFinite(mesh: T.InstancedMesh): void {
  const arr = mesh.instanceMatrix.array;
  const limit = mesh.count * 16;
  for (let i = 0; i < limit; i++) {
    expect(Number.isFinite(arr[i])).toBe(true);
  }
}

describe('SurfScenery', () => {
  it('stays within <= 42 DC and <= 60k triangles, syncs all surf features, and triggers SPLASH! cleanly', () => {
    const maps = new SurfaceMaps();
    const scenery = new SurfScenery(maps);

    expect(SURF_PALETTE.hemisphereGroundColor).not.toBe(0x000000);
    expect(scenery.skyTexture.image.height).toBe(64);
    scenery.prewarm();

    const segment: SurfSegmentData = {
      segmentStartS: 0,
      segmentLength: 360,
      pierS: 14,
      pierY: 0,
      channels: [
        { fromS: 0, toS: 180, leftX: -5.6, rightX: 5.6, startY: 0, endY: 0 },
        { fromS: 180, toS: 360, leftX: -5.6, rightX: 5.6, startY: 0, endY: -2 },
      ],
      waveFaces: [
        { s: 44, x: 3.4, y: 0, length: 24, width: 4.2, height: 3.8, side: 'right' },
        { s: 170, x: -3.4, y: 0, length: 26, width: 4.2, height: 3.8, side: 'left' },
      ],
      waveTubes: [
        { s: 112, x: 2.8, y: 0, length: 18, radius: 3.4, side: 'right' },
        { s: 248, x: -2.8, y: 0, length: 18, radius: 3.4, side: 'left' },
      ],
      kickers: [
        { s: 76, leftX: -2.0, rightX: 2.0, length: 5, startY: 0, endY: 1.6 },
      ],
      hazards: [
        { s: 58, leftX: -4.2, rightX: -2.2, depth: 1.4, y: 0, kind: 'rock' },
        { s: 94, leftX: 0.4, rightX: 1.8, depth: 1.1, y: 0, kind: 'buoy' },
        { s: 152, leftX: -1.2, rightX: 0.4, depth: 1.5, y: 0, kind: 'surfer' },
      ],
      shortcutMarkers: [{ s: 205, x: 3.9, y: 0.4, width: 2.2 }],
      collectibles: [
        { s: 32, x: 0, y: 0.9, kind: 'coin' },
        { s: 80, x: 0, y: 2.2, kind: 'flow_orb' },
        { s: 208, x: 3.9, y: 1.5, kind: 'overdrive_orb' },
      ],
    };

    scenery.syncSegment(segment);
    scenery.triggerSplash();
    for (let i = 0; i < 60; i++) {
      scenery.update(i * 0.4, 1 / 60);
    }
    // Resiliência a entradas inválidas.
    scenery.update(Number.NaN, -1);

    expect(scenery.getDrawCallCount()).toBeLessThanOrEqual(42);
    expect(scenery.getDrawCallCount()).toBeGreaterThan(0);
    expect(scenery.getTriangleCount()).toBeLessThanOrEqual(60_000);

    scenery.root.traverse((obj) => {
      if (obj instanceof T.InstancedMesh) {
        assertMatrixArrayFinite(obj);
      }
    });

    scenery.resetSplash();
    scenery.setVisible(false);
    expect(scenery.getDrawCallCount()).toBe(0);
    scenery.setVisible(true);
    expect(scenery.getDrawCallCount()).toBeGreaterThan(0);

    scenery.dispose();
    maps.dispose();
  });
});

describe('SnowboardScenery', () => {
  it('stays within <= 42 DC and <= 60k triangles, syncs all alpine features, and triggers FREEZE!/DROP!', () => {
    const maps = new SurfaceMaps();
    const scenery = new SnowboardScenery(maps);

    expect(SNOWBOARD_PALETTE.hemisphereGroundColor).not.toBe(0x000000);
    expect(scenery.skyTexture.image.height).toBe(64);
    scenery.prewarm();

    const segment: SnowboardSegmentData = {
      segmentStartS: 0,
      segmentLength: 360,
      freezeArchS: 12,
      freezeArchY: 0,
      dropViaductS: 344,
      dropViaductY: 0,
      slopes: [
        { fromS: 0, toS: 180, leftX: -5.6, rightX: 5.6, startY: 0, endY: 0 },
        { fromS: 180, toS: 360, leftX: -5.6, rightX: 5.6, startY: 0, endY: -3 },
      ],
      surfaceZones: [
        { fromS: 48, toS: 92, leftX: -5.2, rightX: -1.4, y: 0.02, kind: 'snow_powder' },
        { fromS: 110, toS: 164, leftX: 0.8, rightX: 4.8, y: 0.02, kind: 'ice_patch' },
      ],
      kickers: [
        { s: 84, leftX: -2.0, rightX: 2.0, length: 5.5, startY: 0, endY: 1.8 },
      ],
      rails: [
        { s: 190, x: -2.8, y: 0, length: 14, height: 0.9 },
      ],
      hazards: [
        { s: 64, leftX: 1.2, rightX: 3.4, depth: 0.6, y: 0, kind: 'slalom_gate' },
        { s: 132, leftX: -4.2, rightX: -2.4, depth: 1.4, y: 0, kind: 'tree' },
        { s: 230, leftX: 0.4, rightX: 2.2, depth: 1.4, y: 0, kind: 'rock' },
      ],
      shortcutMarkers: [{ s: 262, x: -4.1, y: 0, width: 2.0 }],
      collectibles: [
        { s: 38, x: 0, y: 0.9, kind: 'coin' },
        { s: 88, x: 0, y: 2.4, kind: 'flow_orb' },
        { s: 265, x: -4.1, y: 1.3, kind: 'overdrive_orb' },
      ],
    };

    scenery.syncSegment(segment);
    scenery.triggerFreeze();
    for (let i = 0; i < 30; i++) {
      scenery.update(i * 0.4, 1 / 60);
    }
    scenery.triggerDrop();
    for (let i = 30; i < 60; i++) {
      scenery.update(i * 0.4, 1 / 60);
    }

    expect(scenery.getDrawCallCount()).toBeLessThanOrEqual(42);
    expect(scenery.getDrawCallCount()).toBeGreaterThan(0);
    expect(scenery.getTriangleCount()).toBeLessThanOrEqual(60_000);

    scenery.root.traverse((obj) => {
      if (obj instanceof T.InstancedMesh) {
        assertMatrixArrayFinite(obj);
      }
    });

    scenery.resetPortals();
    scenery.setVisible(false);
    expect(scenery.getDrawCallCount()).toBe(0);
    scenery.setVisible(true);
    expect(scenery.getDrawCallCount()).toBeGreaterThan(0);

    scenery.dispose();
    maps.dispose();
  });
});

describe('SkateScenery sky palette polish', () => {
  it('uses rich twilight violet-magenta -> coral -> sunset gold palette with high contrast', () => {
    const maps = new SurfaceMaps();
    const scenery = new SkateScenery(maps);

    expect(SKATE_PALETTE.skyZenith).toBe(0x2d1854);
    expect(SKATE_PALETTE.skyMagenta).toBe(0x62267a);
    expect(SKATE_PALETTE.skyPink).toBe(0x9e3a82);
    expect(SKATE_PALETTE.skyCoral).toBe(0xf67258);
    expect(SKATE_PALETTE.skyHorizon).toBe(0xffc845);
    expect(scenery.skyTexture.image.height).toBe(64);

    scenery.update(10, 1 / 60);
    expect(scenery.getDrawCallCount()).toBeLessThanOrEqual(42);

    scenery.dispose();
    maps.dispose();
  });
});
