import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import {
  ORLA_SKATE_PALETTE,
  URBAN_PALETTE,
  createToonMaterial,
  setToonHalftoneEnabled,
  updateToonLighting,
} from './toon-material';
import { VfxPool } from './vfx-pool';

describe('VfxPool', () => {
  it('emits grind sparks, fall stars, billboard shards, and HQ onomatopoeia respecting particleBudget', () => {
    const scene = new THREE.Scene();
    const pool = new VfxPool(scene, 12);

    expect(pool.getActiveCount()).toBe(0);

    pool.emitGrindSparks(0, 0.2, 0, 8);
    pool.emitFallStars(0, 1.0, 0, 10);
    // Budget é 12 para partículas instanciadas (sparks + stars + shards).
    expect(pool.getActiveCount()).toBeLessThanOrEqual(12);
    expect(pool.getActiveCount()).toBe(12);

    // Tentativa adicional de estilhaços não pode ultrapassar o budget.
    pool.emitBillboardBurst(0, 1.5, -2, 14);
    expect(pool.getActiveCount()).toBe(12);

    // Onomatopeias HQ são pooled separadamente.
    pool.emitOnomatopoeia('CRASH!', 0, 2.0, -3);
    expect(pool.getActiveOnomatopoeiaCount()).toBe(1);
    expect(pool.getActiveCount()).toBe(13);

    // Avança tempo até expirar partículas e onomatopeia.
    for (let i = 0; i < 65; i += 1) {
      pool.update(1 / 60);
    }
    expect(pool.getActiveCount()).toBe(0);
    expect(pool.getActiveOnomatopoeiaCount()).toBe(0);

    pool.dispose();
  });

  it('supports all canonical transition onomatopoeias and billboard burst', () => {
    const scene = new THREE.Scene();
    const pool = new VfxPool(scene, 48);

    pool.emitBillboardBurst(1, 2, -4, 14);
    expect(pool.getActiveCount()).toBe(14);

    pool.emitOnomatopoeia('CRASH!', 0, 2, -3);
    pool.emitOnomatopoeia('SPLASH!', 0, 2, -3);
    pool.emitOnomatopoeia('FREEZE!', 0, 2, -3);
    expect(pool.getActiveOnomatopoeiaCount()).toBe(3);

    // Quarta onomatopeia reutiliza o slot mais antigo (máx. 3 simultâneas).
    pool.emitOnomatopoeia('DROP!', 0, 2, -3);
    expect(pool.getActiveOnomatopoeiaCount()).toBe(3);

    pool.update(0.12);
    expect(pool.getDrawCallEstimate()).toBeGreaterThanOrEqual(1);

    pool.reset();
    expect(pool.getActiveCount()).toBe(0);
    expect(pool.getActiveOnomatopoeiaCount()).toBe(0);
    expect(pool.getDrawCallEstimate()).toBe(0);

    pool.dispose();
  });

  it('drives edge action lines from speedRatio without allocating or crashing', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const pool = new VfxPool(scene, 24);
    pool.attachActionLinesTo(camera);

    expect(pool.actionLinesGroup.parent).toBe(camera);
    expect(pool.actionLinesGroup.visible).toBe(false);

    // Velocidade baixa mantém linhas ocultas.
    pool.updateActionLines(0.2, 1 / 60);
    expect(pool.actionLinesGroup.visible).toBe(false);

    // Velocidade alta ativa linhas de ação nas bordas.
    for (let i = 0; i < 15; i += 1) {
      pool.updateActionLines(1.0, 1 / 60);
    }
    expect(pool.actionLinesGroup.visible).toBe(true);

    // Reset desliga linhas imediatamente.
    pool.reset();
    expect(pool.actionLinesGroup.visible).toBe(false);

    pool.dispose();
  });
});

describe('Toon halftone helpers & palettes', () => {
  it('updates uHalftoneEnabled and lighting uniforms in-place without recompiling', () => {
    const mat = createToonMaterial({
      color: URBAN_PALETTE.accentOrange,
      halftoneEnabled: true,
      bands: 2,
    });
    expect(mat.uniforms.uHalftoneEnabled.value).toBe(1);

    const versionBefore = mat.version;
    setToonHalftoneEnabled([mat], false);
    expect(mat.uniforms.uHalftoneEnabled.value).toBe(0);
    expect(mat.version).toBe(versionBefore);

    const lightDir = new THREE.Vector3(0.4, 0.8, 0.2);
    const lightColor = new THREE.Color(ORLA_SKATE_PALETTE.sunWarm);
    const shadowColor = new THREE.Color(ORLA_SKATE_PALETTE.shadowIndigo);
    const fogColor = new THREE.Color(ORLA_SKATE_PALETTE.fogColor);
    updateToonLighting([mat], lightDir, lightColor, shadowColor, fogColor, 0.012);

    expect(mat.uniforms.uFogDensity.value).toBeCloseTo(0.012, 5);
    expect(mat.uniforms.uShadowColor.value.getHex()).toBe(ORLA_SKATE_PALETTE.shadowIndigo);
    expect(mat.version).toBe(versionBefore);

    // Regra de arte: sombra índigo/roxa, NUNCA preto puro.
    expect(ORLA_SKATE_PALETTE.shadowIndigo).not.toBe(0x000000);
    expect(ORLA_SKATE_PALETTE.outlineInk).not.toBe(0x000000);

    mat.dispose();
  });
});
