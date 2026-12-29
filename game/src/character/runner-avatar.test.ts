import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { createInitialRunnerSnapshot } from '../core/contracts';
import { RunnerAvatar } from './runner-avatar';

describe('RunnerAvatar', () => {
  it('stays within the mobile triangle budget and drastically reduced draw calls (≤35)', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: true });
    const tris = avatar.getTriangleCount();
    const skateTris = avatar.getSkateboardTriangleCount();
    const draws = avatar.getDrawCallEstimate();

    let shadowCasters = 0;
    avatar.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.castShadow) {
        shadowCasters += 1;
      }
    });

    expect(tris).toBeGreaterThan(500);
    expect(tris).toBeLessThanOrEqual(8000);
    expect(skateTris).toBeGreaterThanOrEqual(800);
    expect(skateTris).toBeLessThanOrEqual(1500);
    expect(draws).toBeLessThanOrEqual(35);
    expect(shadowCasters).toBeLessThanOrEqual(3);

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

  it('merges static avatar sub-parts per articulated pivot while preserving silhouettes and skate parts', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: true });
    const names = new Set<string>();
    avatar.root.traverse((obj) => {
      if (obj.name) {
        names.add(obj.name);
      }
    });

    expect(names.has('char_hair_cap')).toBe(false);
    expect(names.has('char_pelvis_mesh')).toBe(true);
    expect(names.has('char_torso_mesh')).toBe(true);
    expect(names.has('char_torso_mesh_outline')).toBe(true);
    expect(names.has('char_head_mesh')).toBe(true);
    expect(names.has('char_head_mesh_outline')).toBe(true);
    expect(names.has('char_hp_glow')).toBe(true);
    expect(names.has('char_hair_mesh')).toBe(true);
    expect(names.has('char_hair_mesh_outline')).toBe(true);
    expect(names.has('char_arm_ul')).toBe(true);
    expect(names.has('char_arm_ll')).toBe(true);
    expect(names.has('char_arm_ur')).toBe(true);
    expect(names.has('char_arm_lr')).toBe(true);
    expect(names.has('char_thigh_l')).toBe(true);
    expect(names.has('char_leg_l')).toBe(true);
    expect(names.has('char_thigh_r')).toBe(true);
    expect(names.has('char_leg_r')).toBe(true);
    expect(names.has('veh_skateboard')).toBe(true);
    expect(names.has('veh_skate_deck')).toBe(true);
    expect(names.has('veh_skate_deck_outline')).toBe(true);
    expect(names.has('veh_skate_trucks')).toBe(true);
    expect(names.has('veh_skate_wheels')).toBe(true);

    const leftShoulder = avatar.root.getObjectByName('char_shoulder_l');
    const rightShoulder = avatar.root.getObjectByName('char_shoulder_r');
    expect(leftShoulder?.position.x).toBeCloseTo(-0.235, 3);
    expect(rightShoulder?.position.x).toBeCloseTo(0.235, 3);

    avatar.dispose();
  });

  it('decouples skateboard from bodyPivot rotation and keeps wheels grounded at y >= -0.005 for ollieCharge 0 and 1', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: false });
    const bodyPivot = avatar.root.getObjectByName('char_runner_body_pivot');
    const skateObj = avatar.root.getObjectByName('veh_skateboard');
    const leftLeg = avatar.root.getObjectByName('char_leg_l');
    const rightLeg = avatar.root.getObjectByName('char_leg_r');

    expect(skateObj?.parent).toBe(avatar.root);
    expect(skateObj?.parent).not.toBe(bodyPivot);

    const snap = createInitialRunnerSnapshot();
    snap.steppedAnimEnabled = false;
    snap.speedMps = 20;
    snap.modality = 'skate';
    snap.locomotion = 'grounded';
    snap.y = 0;

    const skateBox = new THREE.Box3();
    const legBox = new THREE.Box3();

    // Base stance (ollieCharge = 0).
    snap.ollieChargeRatio = 0;
    avatar.update(snap, 1 / 60);
    avatar.root.updateMatrixWorld(true);
    expect(bodyPivot?.rotation.y ?? 0).toBeGreaterThan(1.0);
    expect(skateObj?.rotation.y ?? NaN).toBeCloseTo(0, 4);
    expect(skateObj?.rotation.x ?? NaN).toBeCloseTo(0, 4);

    // Bounding box apenas das malhas base do skate (sem outline expandido).
    skateBox.makeEmpty();
    skateObj?.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.name.endsWith('_outline')) {
        skateBox.expandByObject(obj);
      }
    });
    expect(skateBox.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(skateBox.min.y).toBeLessThanOrEqual(0.005);

    const baseBodyY = bodyPivot?.position.y ?? 0;

    // Carga máxima de ollie (ollieCharge = 1.0): corpo agacha, rodas seguem firmes em y = 0!
    snap.ollieChargeRatio = 1.0;
    avatar.update(snap, 1 / 60);
    avatar.root.updateMatrixWorld(true);
    expect(bodyPivot?.position.y ?? 0).toBeLessThan(baseBodyY - 0.1);
    expect(skateObj?.rotation.y ?? NaN).toBeCloseTo(0, 4);
    expect(skateObj?.rotation.x ?? NaN).toBeCloseTo(0, 4);

    skateBox.makeEmpty();
    skateObj?.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.name.endsWith('_outline')) {
        skateBox.expandByObject(obj);
      }
    });
    expect(skateBox.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(skateBox.min.y).toBeLessThanOrEqual(0.005);

    // Verifica que ambos os tênis repousam logo acima da lixa (~0.117 m) em ollieCharge = 1.0.
    if (leftLeg && rightLeg) {
      legBox.setFromObject(leftLeg);
      expect(legBox.min.y).toBeGreaterThanOrEqual(0.115);
      expect(legBox.min.y).toBeLessThanOrEqual(0.145);
      legBox.setFromObject(rightLeg);
      expect(legBox.min.y).toBeGreaterThanOrEqual(0.115);
      expect(legBox.min.y).toBeLessThanOrEqual(0.145);
    }

    avatar.dispose();
  });

  it('shows skateboard only when modality is skate and executes skate poses without NaN', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: false });
    const skateObj = avatar.root.getObjectByName('veh_skateboard');
    const bodyPivot = avatar.root.getObjectByName('char_runner_body_pivot');
    const snap = createInitialRunnerSnapshot();
    snap.steppedAnimEnabled = false;
    snap.speedMps = 20;

    // Parkour -> skate escondido.
    snap.modality = 'parkour';
    avatar.update(snap, 1 / 60);
    expect(avatar.isSkateboardVisible()).toBe(false);
    expect(skateObj?.visible).toBe(false);

    // Skate base -> visível e reto (-Z) sob stance lateral.
    snap.modality = 'skate';
    avatar.update(snap, 1 / 60);
    expect(avatar.isSkateboardVisible()).toBe(true);
    expect(skateObj?.visible).toBe(true);
    const neutralY = bodyPivot?.position.y ?? 0;

    // Carga de ollie -> corpo agacha, prancha permanece plana no chão.
    snap.ollieChargeRatio = 0.85;
    avatar.update(snap, 1 / 60);
    expect(bodyPivot?.position.y ?? 0).toBeLessThan(neutralY);
    expect(skateObj?.rotation.x ?? NaN).toBeCloseTo(0, 4);

    // Grind -> prancha gira perpendicularmente.
    snap.ollieChargeRatio = 0;
    snap.isGrinding = true;
    avatar.update(snap, 1 / 60);
    expect(Math.abs(skateObj?.rotation.y ?? 0)).toBeGreaterThan(1.0);

    // Manobra aérea (kickflip) -> gira sobre o eixo Z.
    snap.isGrinding = false;
    snap.locomotion = 'airborne';
    snap.y = 1.6;
    snap.vy = 4.0;
    snap.activeTrick = 'kickflip';
    avatar.update(snap, 1 / 60);
    expect(Number.isFinite(skateObj?.rotation.z ?? NaN)).toBe(true);
    expect(Math.abs(skateObj?.rotation.z ?? 0)).toBeGreaterThan(0);

    // Volta para parkour -> skate oculto novamente.
    snap.modality = 'parkour';
    snap.activeTrick = null;
    snap.locomotion = 'grounded';
    avatar.update(snap, 1 / 60);
    expect(avatar.isSkateboardVisible()).toBe(false);

    avatar.reset();
    expect(avatar.isSkateboardVisible()).toBe(false);
    avatar.dispose();
  });

  it('pulses over-ear headphone emissive intensity with beatPhase and comboIntensity', () => {
    const avatar = new RunnerAvatar({ steppedAnimation: true });
    const snap = createInitialRunnerSnapshot();
    snap.speedMps = 18;

    // Fora da batida, combo 0.
    snap.beatPhase = 0.85;
    snap.comboIntensity = 0;
    avatar.update(snap, 1 / 60);
    const offBeatLow = avatar.getHeadphoneGlowIntensity();

    // Na batida, combo 0.
    snap.beatPhase = 0.02;
    snap.comboIntensity = 0;
    avatar.update(snap, 1 / 60);
    const onBeatLow = avatar.getHeadphoneGlowIntensity();

    // Na batida, combo máximo.
    snap.beatPhase = 0.02;
    snap.comboIntensity = 1.0;
    avatar.update(snap, 1 / 60);
    const onBeatHigh = avatar.getHeadphoneGlowIntensity();

    expect(onBeatLow).toBeGreaterThan(offBeatLow);
    expect(onBeatHigh).toBeGreaterThan(onBeatLow);

    avatar.dispose();
  });
});
