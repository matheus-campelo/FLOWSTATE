import { Mesh, SkinnedMesh, Vector3 } from 'three';
import { afterAll, describe, expect, it } from 'vitest';

import { AraraCourse, courseAt } from '../modes/parkour/arara-course';
import { Athlete } from '../modes/parkour/arara-race';
import { SLOPE } from '../render/arara-mesh';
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

const maps = new SurfaceMaps();
const v = new Vector3();

function silhouette(rig: AraraAthlete, skylight = false) {
  // Medir os vértices pintados no plano inclinado da laje, sem o contorno
  // expandido pelo shader. Esta travessia é exclusiva do teste.
  let low = Infinity, high = -Infinity;
  rig.hips.traverse(node => {
    if (!(node instanceof Mesh) || node instanceof SkinnedMesh) return;
    const vertices = node.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      v.fromBufferAttribute(vertices, i).applyMatrix4(node.matrixWorld);
      if (skylight && Math.abs(v.z + 21) > 0.8) continue;
      const h = v.y - v.z * SLOPE;
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
  });
  return { low, high };
}

function point(rig: AraraAthlete, name: string, y: number, z: number) {
  rig.root.getObjectByName(name)!.localToWorld(v.set(0, y, z));
  return rig.root.worldToLocal(v);
}

afterAll(() => maps.dispose());

describe.each([false, true])('Contatos do atleta · rival %s', rival => {
  const rig = new AraraAthlete(maps, rival);
  afterAll(() => rig.dispose());

  it('mantém o desenho no orçamento inclusive com contorno', () => {
    rig.setOutlineEnabled(true);
    expect(rig.getTriangleCount()).toBeLessThanOrEqual(8000);
    expect(rig.getDrawCallCount()).toBeLessThanOrEqual(15);
  });

  it.each(['run', 'slide', 'roll', 'stumble'] as const)('preserva o piso em %s', pose => {
    const a = new Athlete(() => {});
    a.motion = pose === 'slide' || pose === 'roll' ? 'slide' : 'run';
    a.speed = 16;
    let low = Infinity, high = -Infinity;
    for (const stepped of [false, true]) {
      rig.setSteppedAnimation(stepped);
      for (const vx of [-11, 0, 11]) {
        a.vx = vx;
        for (let i = 0; i <= (pose === 'roll' ? 20 : 38); i++) {
          const t = i / 60;
          a.time = 10 + t;
          a.distance = 76.5 + t * a.speed;
          a.slide = Math.max(0.01, 0.62 - t);
          rig.pose(a, a.local, 1, true, pose, 10);
          rig.root.updateMatrixWorld(true);
          const height = silhouette(rig);
          low = Math.min(low, height.low);
          high = Math.max(high, height.high);
        }
      }
    }
    expect(low).toBeGreaterThan(-0.018);
    expect(low).toBeLessThan(0.06);
    if (pose === 'slide') expect(high).toBeLessThan(1.22);
  });

  it('apoia as duas solas no trilho e as duas mãos no cabo', () => {
    const a = new Athlete(() => {});
    for (const motion of ['grind', 'zip'] as const) {
      a.motion = motion;
      for (let i = 0; i < 24; i++) {
        a.distance = (motion === 'grind' ? 33 : 93) + i * 0.25;
        a.time = a.distance / 15;
        rig.pose(a, a.local, 1);
        rig.root.updateMatrixWorld(true);
        for (const side of ['left', 'right']) {
          const p = motion === 'grind'
            ? point(rig, 'ankle-' + side, -0.143, -0.05)
            : point(rig, 'forearm-' + side, -0.314, 0);
          const surface = motion === 'grind' ? 0.10 : 1.58 - 0.65;
          expect(Math.abs(p.x)).toBeLessThan(0.02);
          expect(Math.abs(p.y - p.z * SLOPE - surface)).toBeLessThan(0.036);
        }
      }
    }
  });

  it('planta a mão de dentro no vidro, pelos dois lados, sem enterrar a perna', () => {
    for (const x of [-1.2, 1.2]) {
      const a = new Athlete(() => {});
      a.distance = 19.5;
      a.controls.target = a.x = x;
      a.controls.gesture = 'tap';
      let hits = 0;
      for (let i = 0; i < 10; i++) {
        a.step(courseAt(42, 0), 14);
        expect(a.motion).toBe('vault');
        rig.pose(a, a.local, 1, true, 'vault');
        rig.root.updateMatrixWorld(true);
        expect(silhouette(rig, true).low).toBeGreaterThan(0.91);
        if (Math.abs(a.distance - 21) > 0.4) continue;
        const hand = point(rig, x < 0 ? 'forearm-right' : 'forearm-left', -0.314, 0);
        expect(Math.abs(x + hand.x)).toBeLessThan(1.4);
        expect(Math.abs(hand.z - a.distance + 21)).toBeLessThan(0.4);
        expect(Math.abs(a.y + hand.y - hand.z * SLOPE - 1.026)).toBeLessThan(0.02);
        hits++;
      }
      expect(hits).toBeGreaterThan(1);
    }
  });
});
