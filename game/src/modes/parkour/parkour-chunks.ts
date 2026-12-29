/**
 * Biblioteca curada de chunks da modalidade Parkour (M0).
 *
 * Contém:
 * - 15 chunks curados (`PARKOUR_CHUNKS`) variando de dificuldade 0 (intro) a 3 (clímax).
 * - `PARKOUR_PORTAL_CHUNK` (`isDistrictPortal: true`) — portal visual de próximo distrito.
 * - `PARKOUR_BREATHER_CHUNK` (`isSafeBreather: true`) — trecho seguro de respiro (~5 s).
 *
 * Regras de design e leitura acessível:
 * - ZERO dependência só de cor: barreiras usam `visualCue` (`arrows_up`, `arrows_down`,
 *   `stripes`, `chevron_side`).
 * - Moedas-guia (`isBreadcrumb: true`) formam arcos de salto, linhas de slide e
 *   diagonais de troca de faixa para ensinar os gestos sem tutorial textual.
 * - Espaçamento entre linhas ≥ 9,0 m e fendas ≤ 6,4 m, garantindo solvabilidade
 *   de 100% em todo o espectro de velocidade do `PARKOUR_PROFILE` (14–24 m/s).
 */

import {
  LANE_MASK,
  type ChunkDescriptor,
  type CollectibleDescriptor,
  type LaneIndex,
  type LaneMask,
  type ObstacleDescriptor,
  type SurfaceDescriptor,
  type SurfaceKind,
} from '../../core/contracts';

// ============================================================================
// Helpers de construção (executados apenas na carga do módulo, zero runtime GC)
// ============================================================================

function makeSurface(
  id: string,
  kind: SurfaceKind,
  zStartMeters: number,
  lengthMeters: number,
  laneMask: LaneMask = LANE_MASK.ALL,
  elevationMeters = 0,
): SurfaceDescriptor {
  return {
    id,
    kind,
    laneMask,
    zStartMeters,
    lengthMeters,
    elevationMeters,
  };
}

function makeJumpArcCoins(
  prefix: string,
  laneIndex: LaneIndex,
  centerZ: number,
  spanMeters: number,
  peakHeightMeters: number,
  count = 5,
): CollectibleDescriptor[] {
  const coins: CollectibleDescriptor[] = [];
  const half = spanMeters * 0.5;
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const zOffsetMeters = centerZ - half + t * spanMeters;
    // Parábola simples: 0 nas extremidades, peakHeightMeters no ápice.
    const parabola = 4 * t * (1 - t);
    const yOffsetMeters = 0.8 + parabola * (peakHeightMeters - 0.8);
    coins.push({
      id: `${prefix}_c${i}`,
      kind: 'coin',
      laneIndex,
      zOffsetMeters,
      yOffsetMeters,
      value: 1,
      isBreadcrumb: true,
    });
  }
  return coins;
}

function makeLineCoins(
  prefix: string,
  laneIndex: LaneIndex,
  zStart: number,
  zEnd: number,
  yOffsetMeters: number,
  count: number,
): CollectibleDescriptor[] {
  const coins: CollectibleDescriptor[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1);
    coins.push({
      id: `${prefix}_l${i}`,
      kind: 'coin',
      laneIndex,
      zOffsetMeters: zStart + t * (zEnd - zStart),
      yOffsetMeters,
      value: 1,
      isBreadcrumb: true,
    });
  }
  return coins;
}

function makeDiagonalShiftCoins(
  prefix: string,
  fromLane: LaneIndex,
  toLane: LaneIndex,
  zStart: number,
  zEnd: number,
  count = 4,
): CollectibleDescriptor[] {
  const coins: CollectibleDescriptor[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0 : i / (count - 1);
    const laneIndex = (t < 0.5 ? fromLane : toLane) as LaneIndex;
    const lateralOffsetMeters = (fromLane + (toLane - fromLane) * t - laneIndex) * 2.2;
    coins.push({
      id: `${prefix}_d${i}`,
      kind: 'coin',
      laneIndex,
      lateralOffsetMeters,
      zOffsetMeters: zStart + t * (zEnd - zStart),
      yOffsetMeters: 0.9,
      value: 1,
      isBreadcrumb: true,
    });
  }
  return coins;
}

function makeVaultBox(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
): ObstacleDescriptor {
  return {
    id,
    kind: 'vault_box',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 0,
    widthMeters: 2.0,
    heightMeters: 1.05,
    lengthMeters: 1.6,
    vaultable: true,
    visualCue: 'arrows_up',
  };
}

function makeLowBarrier(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters = 1.0,
): ObstacleDescriptor {
  return {
    id,
    kind: 'low_barrier',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 0,
    widthMeters: 2.0,
    heightMeters: 1.15,
    lengthMeters,
    vaultable: true,
    visualCue: 'arrows_up',
  };
}

function makeHighBeam(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters = 1.8,
): ObstacleDescriptor {
  return {
    id,
    kind: 'high_beam',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 1.15,
    widthMeters: 2.1,
    heightMeters: 1.2,
    lengthMeters,
    slideUnderClearanceMeters: 1.15,
    visualCue: 'arrows_down',
  };
}

function makeFullWall(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters = 3.0,
): ObstacleDescriptor {
  return {
    id,
    kind: 'full_wall',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 0,
    widthMeters: 2.0,
    heightMeters: 3.2,
    lengthMeters,
    visualCue: 'stripes',
  };
}

function makeGap(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters: number,
): ObstacleDescriptor {
  return {
    id,
    kind: 'gap',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: -4.0,
    widthMeters: 2.2,
    heightMeters: 4.0,
    lengthMeters,
    visualCue: 'stripes',
  };
}

function makeWallRunPanel(
  id: string,
  side: 'left' | 'right',
  zOffsetMeters: number,
  lengthMeters: number,
): ObstacleDescriptor {
  return {
    id,
    kind: 'wall_run_panel',
    laneMask: side === 'left' ? LANE_MASK.LEFT : LANE_MASK.RIGHT,
    zOffsetMeters,
    yOffsetMeters: 0.4,
    widthMeters: 0.35,
    heightMeters: 3.2,
    lengthMeters,
    wallRunSide: side,
    visualCue: 'chevron_side',
  };
}

function makeFlowOrb(
  id: string,
  laneIndex: LaneIndex,
  zOffsetMeters: number,
  yOffsetMeters = 1.4,
): CollectibleDescriptor {
  return {
    id,
    kind: 'flow_orb',
    laneIndex,
    zOffsetMeters,
    yOffsetMeters,
    value: 5,
    isBreadcrumb: false,
  };
}

// ============================================================================
// Chunks Especiais: Portal de Distrito & Respiro Seguro (5 s)
// ============================================================================

/** Portal visual de transição para o próximo distrito sawtooth (100% seguro). */
export const PARKOUR_PORTAL_CHUNK: ChunkDescriptor = {
  id: 'pk_portal_district',
  modality: 'parkour',
  entryLaneMask: LANE_MASK.ALL,
  exitLaneMask: LANE_MASK.ALL,
  lengthMeters: 32,
  difficultyBand: 0,
  isDistrictPortal: true,
  obstacles: [],
  collectibles: [
    ...makeLineCoins('pk_portal', 1, 6, 22, 0.9, 5),
    makeFlowOrb('pk_portal_orb', 1, 26, 1.3),
  ],
  surfaces: [
    makeSurface('pk_portal_surf_a', 'metal_roof', 0, 16),
    makeSurface('pk_portal_surf_b', 'ramp_concrete', 16, 16),
  ],
};

/** Chunk seguro de respiro pós-portal (~5 s quando encadeado pelo streamer). */
export const PARKOUR_BREATHER_CHUNK: ChunkDescriptor = {
  id: 'pk_breather_safe',
  modality: 'parkour',
  entryLaneMask: LANE_MASK.ALL,
  exitLaneMask: LANE_MASK.ALL,
  lengthMeters: 40,
  difficultyBand: 0,
  isSafeBreather: true,
  obstacles: [],
  collectibles: [
    ...makeLineCoins('pk_breather_mid', 1, 8, 32, 0.9, 7),
    makeFlowOrb('pk_breather_orb_l', 0, 20, 1.2),
    makeFlowOrb('pk_breather_orb_r', 2, 20, 1.2),
  ],
  surfaces: [makeSurface('pk_breather_surf', 'asphalt', 0, 40)],
};

// ============================================================================
// Biblioteca Curada de 15 Chunks de Parkour
// ============================================================================

export const PARKOUR_CHUNKS: readonly ChunkDescriptor[] = [
  // 1. Intro Vault — ensina swipe cima/vault sem tutorial textual.
  {
    id: 'pk_01_intro_vault',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 36,
    difficultyBand: 0,
    obstacles: [
      makeVaultBox('pk_01_v1', LANE_MASK.CENTER, 12),
      makeVaultBox('pk_01_v2', LANE_MASK.CENTER, 25),
    ],
    collectibles: [
      ...makeJumpArcCoins('pk_01_a1', 1, 12.8, 7.0, 2.3, 5),
      ...makeJumpArcCoins('pk_01_a2', 1, 25.8, 7.0, 2.3, 5),
    ],
    surfaces: [makeSurface('pk_01_roof', 'metal_roof', 0, 36)],
  },

  // 2. Intro Slide — ensina swipe baixo com viga aérea e moedas rasteiras.
  {
    id: 'pk_02_intro_slide',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 36,
    difficultyBand: 0,
    obstacles: [
      makeHighBeam('pk_02_b1', LANE_MASK.ALL, 12, 2.2),
      makeHighBeam('pk_02_b2', LANE_MASK.CENTER, 25, 2.2),
    ],
    collectibles: [
      ...makeLineCoins('pk_02_s1', 1, 9, 17, 0.45, 5),
      ...makeLineCoins('pk_02_s2', 1, 22, 30, 0.45, 5),
    ],
    surfaces: [makeSurface('pk_02_roof', 'asphalt', 0, 36)],
  },

  // 3. Intro Lane Shift — dutos de ventilação ensinando swipe lateral.
  {
    id: 'pk_03_intro_lane_shift',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 40,
    difficultyBand: 1,
    obstacles: [
      makeFullWall('pk_03_w1', LANE_MASK.CENTER, 10, 3.0),
      makeFullWall('pk_03_w2', LANE_MASK.LEFT_RIGHT, 24, 3.0),
    ],
    collectibles: [
      ...makeDiagonalShiftCoins('pk_03_d1', 1, 2, 4, 12, 4),
      ...makeDiagonalShiftCoins('pk_03_d2', 2, 1, 16, 25, 4),
      makeFlowOrb('pk_03_orb', 1, 33, 1.2),
    ],
    surfaces: [makeSurface('pk_03_roof', 'metal_roof', 0, 40)],
  },

  // 4. Rooftop Gap Pair — dois saltos limpos entre telhados.
  {
    id: 'pk_04_rooftop_gap_pair',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 42,
    difficultyBand: 1,
    obstacles: [
      makeGap('pk_04_g1', LANE_MASK.ALL, 9, 4.2),
      makeGap('pk_04_g2', LANE_MASK.ALL, 26, 5.0),
    ],
    collectibles: [
      ...makeJumpArcCoins('pk_04_a1', 1, 11.1, 7.6, 2.5, 5),
      ...makeJumpArcCoins('pk_04_a2', 1, 28.5, 8.2, 2.5, 5),
    ],
    surfaces: [
      makeSurface('pk_04_s1', 'metal_roof', 0, 9),
      makeSurface('pk_04_s2', 'metal_roof', 13.2, 12.8),
      makeSurface('pk_04_s3', 'metal_roof', 31, 11),
    ],
  },

  // 5. Dual Low Hurdles — barreiras baixas alternadas.
  {
    id: 'pk_05_dual_low_hurdles',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 42,
    difficultyBand: 1,
    obstacles: [
      makeLowBarrier('pk_05_h1', LANE_MASK.LEFT_CENTER, 10, 1.1),
      makeLowBarrier('pk_05_h2', LANE_MASK.CENTER_RIGHT, 24, 1.1),
    ],
    collectibles: [
      ...makeJumpArcCoins('pk_05_a1', 1, 10.55, 6.8, 2.35, 5),
      ...makeLineCoins('pk_05_safe', 2, 14, 21, 0.9, 3),
      ...makeJumpArcCoins('pk_05_a2', 1, 24.55, 6.8, 2.35, 5),
    ],
    surfaces: [makeSurface('pk_05_surf', 'asphalt', 0, 42)],
  },

  // 6. Wall-Run Left Gap — fenda com parede lateral marcada à esquerda.
  {
    id: 'pk_06_wallrun_left_gap',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.LEFT_CENTER,
    exitLaneMask: LANE_MASK.LEFT_CENTER,
    lengthMeters: 44,
    difficultyBand: 1,
    obstacles: [
      makeWallRunPanel('pk_06_wr', 'left', 10, 12),
      makeGap('pk_06_g1', LANE_MASK.ALL, 13, 5.5),
      makeVaultBox('pk_06_v1', LANE_MASK.CENTER, 31),
    ],
    collectibles: [
      ...makeLineCoins('pk_06_wrc', 0, 11, 21, 1.85, 5),
      makeFlowOrb('pk_06_orb', 0, 23, 1.6),
      ...makeJumpArcCoins('pk_06_va', 1, 31.8, 6.8, 2.3, 4),
    ],
    surfaces: [
      makeSurface('pk_06_s1', 'metal_roof', 0, 13),
      makeSurface('pk_06_s2', 'metal_roof', 18.5, 25.5),
    ],
  },

  // 7. Wall-Run Right Wall — bloqueio à esquerda + parede marcada à direita.
  {
    id: 'pk_07_wallrun_right_wall',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.CENTER_RIGHT,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 44,
    difficultyBand: 2,
    obstacles: [
      makeFullWall('pk_07_w1', LANE_MASK.LEFT, 9, 3.0),
      makeWallRunPanel('pk_07_wr', 'right', 19, 13),
      makeGap('pk_07_g1', LANE_MASK.ALL, 22, 6.0),
    ],
    collectibles: [
      ...makeDiagonalShiftCoins('pk_07_d1', 1, 2, 13, 20, 3),
      ...makeLineCoins('pk_07_wrc', 2, 20, 31, 1.85, 5),
      makeFlowOrb('pk_07_orb', 2, 33, 1.5),
    ],
    surfaces: [
      makeSurface('pk_07_s1', 'asphalt', 0, 22),
      makeSurface('pk_07_s2', 'metal_roof', 28, 16),
    ],
  },

  // 8. Vault to Slide — cadência vertical (salto → slide → salto).
  {
    id: 'pk_08_vault_to_slide',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 46,
    difficultyBand: 2,
    obstacles: [
      makeVaultBox('pk_08_v1', LANE_MASK.ALL, 8),
      makeHighBeam('pk_08_b1', LANE_MASK.ALL, 20, 2.0),
      makeLowBarrier('pk_08_h1', LANE_MASK.ALL, 33, 1.1),
    ],
    collectibles: [
      ...makeJumpArcCoins('pk_08_a1', 1, 8.8, 6.6, 2.3, 4),
      ...makeLineCoins('pk_08_s1', 1, 18, 24, 0.45, 4),
      ...makeJumpArcCoins('pk_08_a2', 1, 33.55, 6.6, 2.35, 4),
    ],
    surfaces: [makeSurface('pk_08_surf', 'metal_roof', 0, 46)],
  },

  // 9. Vent Corridor — funil de dutos de ventilação urbanos.
  {
    id: 'pk_09_vent_corridor',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.CENTER,
    exitLaneMask: LANE_MASK.LEFT_RIGHT,
    lengthMeters: 46,
    difficultyBand: 2,
    obstacles: [
      makeFullWall('pk_09_w1', LANE_MASK.LEFT_RIGHT, 8, 3.5),
      makeFullWall('pk_09_w2', LANE_MASK.CENTER, 22, 3.5),
      makeVaultBox('pk_09_v1', LANE_MASK.LEFT_RIGHT, 36),
    ],
    collectibles: [
      ...makeLineCoins('pk_09_c1', 1, 5, 13, 0.9, 4),
      ...makeDiagonalShiftCoins('pk_09_d1', 1, 0, 14, 23, 3),
      ...makeJumpArcCoins('pk_09_a1', 0, 36.8, 6.4, 2.3, 4),
      ...makeJumpArcCoins('pk_09_a2', 2, 36.8, 6.4, 2.3, 4),
    ],
    surfaces: [makeSurface('pk_09_surf', 'metal_roof', 0, 46)],
  },

  // 10. Split Choice — 3 rotas distintas (wall-run / slide / vault).
  {
    id: 'pk_10_split_choice',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 46,
    difficultyBand: 2,
    obstacles: [
      makeWallRunPanel('pk_10_wr', 'left', 10, 12),
      makeHighBeam('pk_10_b1', LANE_MASK.CENTER, 14, 2.4),
      makeVaultBox('pk_10_v1', LANE_MASK.RIGHT, 14),
      makeGap('pk_10_g1', LANE_MASK.ALL, 30, 5.2),
    ],
    collectibles: [
      ...makeLineCoins('pk_10_l', 0, 11, 21, 1.85, 4),
      makeFlowOrb('pk_10_orb', 0, 23, 1.7),
      ...makeLineCoins('pk_10_c', 1, 12, 18, 0.45, 3),
      ...makeJumpArcCoins('pk_10_r', 2, 14.8, 6.4, 2.3, 4),
      ...makeJumpArcCoins('pk_10_g', 1, 32.6, 8.0, 2.5, 5),
    ],
    surfaces: [
      makeSurface('pk_10_s1', 'asphalt', 0, 30),
      makeSurface('pk_10_s2', 'metal_roof', 35.2, 10.8),
    ],
  },

  // 11. Zigzag Towers — trocas rápidas adjacentes (Esquerda → Centro → Direita).
  {
    id: 'pk_11_zigzag_towers',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.LEFT,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 48,
    difficultyBand: 2,
    obstacles: [
      makeFullWall('pk_11_w1', LANE_MASK.CENTER_RIGHT, 6, 3.0),
      makeFullWall('pk_11_w2', LANE_MASK.LEFT_RIGHT, 19, 3.0),
      makeFullWall('pk_11_w3', LANE_MASK.LEFT_CENTER, 32, 3.0),
    ],
    collectibles: [
      ...makeDiagonalShiftCoins('pk_11_d1', 0, 1, 10, 19, 4),
      ...makeDiagonalShiftCoins('pk_11_d2', 1, 2, 23, 32, 4),
      makeFlowOrb('pk_11_orb', 2, 40, 1.25),
    ],
    surfaces: [makeSurface('pk_11_surf', 'metal_roof', 0, 48)],
  },

  // 12. Skyline Jump Chain — sequência aérea intensa com wall-run.
  {
    id: 'pk_12_skyline_jump_chain',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.LEFT_CENTER,
    exitLaneMask: LANE_MASK.LEFT_CENTER,
    lengthMeters: 50,
    difficultyBand: 3,
    obstacles: [
      makeGap('pk_12_g1', LANE_MASK.ALL, 7, 5.8),
      makeHighBeam('pk_12_b1', LANE_MASK.LEFT_CENTER, 22, 2.0),
      makeFullWall('pk_12_w1', LANE_MASK.RIGHT, 22, 3.0),
      makeWallRunPanel('pk_12_wr', 'left', 32, 12),
      makeGap('pk_12_g2', LANE_MASK.ALL, 35, 6.2),
    ],
    collectibles: [
      ...makeJumpArcCoins('pk_12_a1', 1, 9.9, 8.6, 2.55, 5),
      ...makeLineCoins('pk_12_s1', 1, 20, 26, 0.45, 4),
      ...makeLineCoins('pk_12_wrc', 0, 33, 43, 1.85, 5),
      makeFlowOrb('pk_12_orb', 0, 45, 1.5),
    ],
    surfaces: [
      makeSurface('pk_12_s1', 'metal_roof', 0, 7),
      makeSurface('pk_12_s2', 'metal_roof', 12.8, 22.2),
      makeSurface('pk_12_s3', 'ramp_concrete', 41.2, 8.8),
    ],
  },

  // 13. Acrobatic Gauntlet — mistura lateral + vertical em alta velocidade.
  {
    id: 'pk_13_acrobatic_gauntlet',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.LEFT_RIGHT,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 50,
    difficultyBand: 3,
    obstacles: [
      makeLowBarrier('pk_13_h1', LANE_MASK.LEFT_RIGHT, 8, 1.1),
      makeFullWall('pk_13_w1', LANE_MASK.CENTER, 8, 2.6),
      makeHighBeam('pk_13_b1', LANE_MASK.ALL, 21, 2.2),
      makeFullWall('pk_13_w2', LANE_MASK.LEFT, 34, 3.0),
      makeVaultBox('pk_13_v1', LANE_MASK.CENTER, 34),
    ],
    collectibles: [
      ...makeJumpArcCoins('pk_13_a1', 2, 8.55, 6.6, 2.35, 4),
      ...makeLineCoins('pk_13_s1', 2, 19, 25, 0.45, 4),
      ...makeJumpArcCoins('pk_13_a2', 1, 34.8, 6.8, 2.35, 4),
      makeFlowOrb('pk_13_orb', 2, 43, 1.3),
    ],
    surfaces: [makeSurface('pk_13_surf', 'asphalt', 0, 50)],
  },

  // 14. Twin Wall-Run — duas fendas seguidas com wall-run esquerda → direita.
  {
    id: 'pk_14_twin_wallrun',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.LEFT_CENTER,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 52,
    difficultyBand: 3,
    obstacles: [
      makeWallRunPanel('pk_14_wr1', 'left', 6, 12),
      makeGap('pk_14_g1', LANE_MASK.ALL, 9, 6.0),
      makeWallRunPanel('pk_14_wr2', 'right', 27, 12),
      makeGap('pk_14_g2', LANE_MASK.ALL, 30, 6.0),
    ],
    collectibles: [
      ...makeLineCoins('pk_14_c1', 0, 7, 17, 1.85, 5),
      ...makeDiagonalShiftCoins('pk_14_d1', 0, 2, 18, 27, 4),
      ...makeLineCoins('pk_14_c2', 2, 28, 38, 1.85, 5),
      makeFlowOrb('pk_14_orb', 2, 44, 1.5),
    ],
    surfaces: [
      makeSurface('pk_14_s1', 'metal_roof', 0, 9),
      makeSurface('pk_14_s2', 'metal_roof', 15, 15),
      makeSurface('pk_14_s3', 'metal_roof', 36, 16),
    ],
  },

  // 15. District Climax — sprint final antes do portal de distrito.
  {
    id: 'pk_15_district_climax',
    modality: 'parkour',
    entryLaneMask: LANE_MASK.CENTER,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 54,
    difficultyBand: 3,
    obstacles: [
      makeFullWall('pk_15_w1', LANE_MASK.LEFT_RIGHT, 6, 3.0),
      makeVaultBox('pk_15_v1', LANE_MASK.ALL, 19),
      makeHighBeam('pk_15_b1', LANE_MASK.LEFT_CENTER, 31, 2.0),
      makeFullWall('pk_15_w2', LANE_MASK.RIGHT, 31, 2.6),
      makeWallRunPanel('pk_15_wr', 'left', 40, 11),
      makeGap('pk_15_g1', LANE_MASK.ALL, 42, 6.4),
    ],
    collectibles: [
      ...makeLineCoins('pk_15_c1', 1, 3, 11, 0.9, 4),
      ...makeJumpArcCoins('pk_15_a1', 1, 19.8, 6.8, 2.35, 4),
      ...makeLineCoins('pk_15_s1', 1, 29, 35, 0.45, 4),
      ...makeJumpArcCoins('pk_15_a2', 1, 45.2, 9.0, 2.6, 5),
      makeFlowOrb('pk_15_orb', 0, 49, 1.5),
    ],
    surfaces: [
      makeSurface('pk_15_s1', 'metal_roof', 0, 42),
      makeSurface('pk_15_s2', 'ramp_concrete', 48.4, 5.6),
    ],
  },
] as const;
