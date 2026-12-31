import { describe, expect, it } from 'vitest';

import { AraraCourse } from '../modes/parkour/arara-course';
import { Athlete } from '../modes/parkour/arara-race';
import { SurfaceMaps } from '../render/surface-maps';
import { AraraAthlete, type AthletePose } from './arara-athlete';

const silent = () => {};

describe('AraraAthlete', () => {
  it('stays within the mobile triangle budget (<= 8,000 tris including SkinnedMesh outline)', () => {
    const maps = new SurfaceMaps();
    const player = new AraraAthlete(maps, false);
    const rival = new AraraAthlete(maps, true);

    expect(player.getTriangleCount()).toBeGreaterThan(500);
    expect(player.getTriangleCount()).toBeLessThanOrEqual(8000);
    expect(player.getDrawCallCount()).toBeLessThanOrEqual(16);

    expect(rival.getTriangleCount()).toBeGreaterThan(500);
    expect(rival.getTriangleCount()).toBeLessThanOrEqual(8000);
    expect(rival.getDrawCallCount()).toBeLessThanOrEqual(16);

    player.dispose();
    rival.dispose();
    maps.dispose();
  });

  it('toggles stepped 15 fps animation while keeping root position smooth at 60 Hz', () => {
    const maps = new SurfaceMaps();
    const avatar = new AraraAthlete(maps, false);
    const athlete = new Athlete(silent);
    const course = new AraraCourse(0, 0);

    athlete.controls.target = 2.4;
    for (let i = 0; i < 20; i++) athlete.step(course);

    expect(avatar.isSteppedAnimation()).toBe(true);
    avatar.pose(athlete, athlete.local, 1, true);
    expect(avatar.root.position.x).toBeCloseTo(athlete.x, 1);

    avatar.setSteppedAnimation(false);
    expect(avatar.isSteppedAnimation()).toBe(false);
    avatar.pose(athlete, athlete.local, 1, true);
    expect(Number.isFinite(avatar.root.position.y)).toBe(true);

    avatar.setOutlineEnabled(false);
    expect(avatar.isOutlineEnabled()).toBe(false);
    expect(avatar.getDrawCallCount()).toBe(14);
    avatar.setOutlineEnabled(true);
    expect(avatar.getDrawCallCount()).toBe(15);

    avatar.setBeatPulse(0.8);

    avatar.dispose();
    maps.dispose();
  });

  it('sincroniza giro e rolamento ao comando, inclusive após vários minutos', () => {
    const maps = new SurfaceMaps();
    const avatar = new AraraAthlete(maps, false);
    avatar.setSteppedAnimation(false);
    const athlete = new Athlete(silent);
    for (const start of [0, 7.5, 602.314]) {
      for (const side of [-1, 1]) {
        for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
          athlete.time = start + phase * 0.38;
          avatar.pose(athlete, 0, 1, true, 'flip', start, side);
          expect(avatar.hips.rotation.y).toBeCloseTo(side * phase * Math.PI * 2, 5);
          athlete.time = start + phase * 0.32;
          avatar.pose(athlete, 0, 1, true, 'roll', start);
          expect(avatar.hips.rotation.x).toBeCloseTo(-phase * Math.PI * 2, 5);
        }
      }
    }
    avatar.dispose();
    maps.dispose();
  });

  it('evaluates all 11 acrobatic/parkour poses cleanly without NaNs', () => {
    const maps = new SurfaceMaps();
    const avatar = new AraraAthlete(maps, false);
    const athlete = new Athlete(silent);
    athlete.distance = 45;
    athlete.time = 2.15;
    athlete.speed = 19;

    const poses: readonly AthletePose[] = [
      'run',
      'jump',
      'slide',
      'vault',
      'wall_run',
      'wall_kick',
      'flip',
      'grind',
      'roll',
      'stumble',
      'qte_signature',
    ];

    for (const pose of poses) {
      avatar.pose(athlete, athlete.local, 1, true, pose);
      expect(Number.isFinite(avatar.hips.position.y)).toBe(true);
      expect(Number.isFinite(avatar.hips.rotation.x)).toBe(true);
      expect(Number.isFinite(avatar.root.position.z)).toBe(true);
    }

    avatar.dispose();
    maps.dispose();
  });
});
