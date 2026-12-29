import { describe, expect, it } from 'vitest';

import { createInitialRunnerSnapshot } from '../core/contracts';
import { RunnerAvatar } from './runner-avatar';

describe('RunnerAvatar', () => {
  it('stays within the mobile triangle budget (≤8,000 tris including outline)', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: true });
    const tris = avatar.getTriangleCount();
    const draws = avatar.getDrawCallEstimate();

    expect(tris).toBeGreaterThan(500);
    expect(tris).toBeLessThanOrEqual(8000);
    expect(draws).toBeLessThanOrEqual(90);

    avatar.dispose();
  });

  it('keeps root position smooth while toggling stepped 15 fps animation', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: true });
    const snap = createInitialRunnerSnapshot();
    snap.speedMps = 16;
    snap.lateralX = 2.4;
    snap.y = 1.2;
    snap.beatPhase = 0.05;

    avatar.update(snap, 1 / 60);
    expect(avatar.root.position.x).toBeCloseTo(2.4, 4);
    expect(avatar.shadowBlob.scale.x).toBeLessThan(1);

    avatar.setSteppedAnimation(false);
    expect(avatar.isSteppedAnimation).toBe(false);

    snap.locomotion = 'special';
    snap.wallRunSide = 'right';
    avatar.update(snap, 1 / 60);

    snap.locomotion = 'dead';
    avatar.update(snap, 1 / 60);

    avatar.reset();
    expect(avatar.root.position.x).toBe(0);
    avatar.dispose();
  });

  it('includes sculpted hair dome, waist seal, and connected sphere joints without blocky hair cap', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: true });
    const names = new Set<string>();
    avatar.root.traverse((obj) => {
      if (obj.name) {
        names.add(obj.name);
      }
    });

    expect(names.has('char_hair_cap')).toBe(false);
    expect(names.has('char_hair_dome')).toBe(true);
    expect(names.has('char_hair_nape')).toBe(true);
    expect(names.has('char_waist_core')).toBe(true);
    expect(names.has('char_jacket_hem')).toBe(true);
    expect(names.has('char_neck')).toBe(true);
    expect(names.has('char_shoulder_ball_l')).toBe(true);
    expect(names.has('char_shoulder_ball_r')).toBe(true);
    expect(names.has('char_elbow_ball_l')).toBe(true);
    expect(names.has('char_elbow_ball_r')).toBe(true);
    expect(names.has('char_knee_ball_l')).toBe(true);
    expect(names.has('char_knee_ball_r')).toBe(true);

    const leftShoulder = avatar.root.getObjectByName('char_shoulder_l');
    const rightShoulder = avatar.root.getObjectByName('char_shoulder_r');
    expect(leftShoulder?.position.x).toBeCloseTo(-0.235, 3);
    expect(rightShoulder?.position.x).toBeCloseTo(0.235, 3);

    avatar.dispose();
  });
});
