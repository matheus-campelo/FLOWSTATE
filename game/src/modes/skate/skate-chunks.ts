/**
 * Biblioteca curada de chunks da modalidade Skate e transições Parkour ↔ Skate (M1).
 *
 * Contém:
 * - 15 chunks curados (`SKATE_CHUNKS`) variando de dificuldade 0 (intro) a 3 (clímax).
 * - `SKATE_PORTAL_CHUNK` (`isDistrictPortal: true`) — portal visual de próximo distrito.
 * - `SKATE_BREATHER_CHUNK` (`isSafeBreather: true`) — trecho seguro de respiro (~5 s).
 * - `PARKOUR_TO_SKATE_TRANSITION_CHUNK` — outdoor rompível "CRASH!" → rampa → Skate.
 * - `SKATE_TO_PARKOUR_TRANSITION_CHUNK` — drop de retorno "DROP!" → telhados → Parkour.
 *
 * Regras de design e leitura acessível:
 * - ZERO dependência só de cor: todo obstáculo declara `visualCue` geométrico
 *   (`arrows_up`, `arrows_down`, `stripes`, `rail_glow`).
 * - Moedas-guia (`isBreadcrumb: true`) formam arcos de ollie/big air, linhas de
 *   grind/crouch e diagonais de carve para ensinar as linhas sem tutorial textual.
 * - Espaçamento entre linhas bloqueadoras ≥ 10,5 m (borda entre chunks ≥ 14,0 m) e
 *   fendas ≤ 8,6 m, garantindo solvabilidade de 100% em 16–26 m/s.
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
  slopeDeg = -3,
  speedMultiplier?: number,
): SurfaceDescriptor {
  if (speedMultiplier !== undefined) {
    return {
      id,
      kind,
      laneMask,
      zStartMeters,
      lengthMeters,
      elevationMeters,
      slopeDeg,
      speedMultiplier,
    };
  }
  return {
    id,
    kind,
    laneMask,
    zStartMeters,
    lengthMeters,
    elevationMeters,
    slopeDeg,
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
    const parabola = 4 * t * (1 - t);
    const yOffsetMeters = 0.85 + parabola * (peakHeightMeters - 0.85);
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

function makeFlowOrb(
  id: string,
  laneIndex: LaneIndex,
  zOffsetMeters: number,
  yOffsetMeters = 1.6,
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

function makeRamp(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters = 6.5,
  heightMeters = 1.5,
  widthMeters = 2.1,
): ObstacleDescriptor {
  return {
    id,
    kind: 'ramp',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 0,
    widthMeters,
    heightMeters,
    lengthMeters,
    visualCue: 'arrows_up',
  };
}

function makeGrindRail(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters = 14,
  heightMeters = 0.85,
): ObstacleDescriptor {
  return {
    id,
    kind: 'grind_rail',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 0,
    widthMeters: 0.32,
    heightMeters,
    lengthMeters,
    visualCue: 'rail_glow',
  };
}

function makeLowBarrier(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters = 1.1,
): ObstacleDescriptor {
  return {
    id,
    kind: 'low_barrier',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 0,
    widthMeters: 2.0,
    heightMeters: 1.1,
    lengthMeters,
    visualCue: 'arrows_up',
  };
}

function makeHighBeam(
  id: string,
  laneMask: LaneMask,
  zOffsetMeters: number,
  lengthMeters = 2.0,
): ObstacleDescriptor {
  return {
    id,
    kind: 'high_beam',
    laneMask,
    zOffsetMeters,
    yOffsetMeters: 1.15,
    widthMeters: 2.1,
    heightMeters: 1.25,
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
    heightMeters: 3.1,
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

function makeBreakableBillboard(
  id: string,
  zOffsetMeters: number,
): ObstacleDescriptor {
  return {
    id,
    kind: 'breakable_billboard',
    laneMask: LANE_MASK.ALL,
    zOffsetMeters,
    yOffsetMeters: 0,
    widthMeters: 6.6,
    heightMeters: 3.4,
    lengthMeters: 0.8,
    visualCue: 'arrows_up',
  };
}

// ============================================================================
// Chunks Especiais: Portal, Respiro (5 s) e Transições Parkour ↔ Skate
// ============================================================================

/** Portal visual de transição para o próximo distrito sawtooth de Skate (100% seguro). */
export const SKATE_PORTAL_CHUNK: ChunkDescriptor = {
  id: 'sk_portal_district',
  modality: 'skate',
  entryLaneMask: LANE_MASK.ALL,
  exitLaneMask: LANE_MASK.ALL,
  lengthMeters: 44,
  difficultyBand: 0,
  isDistrictPortal: true,
  obstacles: [],
  collectibles: [
    ...makeLineCoins('sk_portal', 1, 8, 30, 0.9, 6),
    makeFlowOrb('sk_portal_orb', 1, 36, 1.4),
  ],
  surfaces: [
    makeSurface('sk_portal_surf_a', 'asphalt', 0, 22, LANE_MASK.ALL, 0, -4),
    makeSurface('sk_portal_surf_b', 'ramp_concrete', 22, 22, LANE_MASK.ALL, 0, -5, 1.05),
  ],
};

/** Chunk seguro de respiro pós-portal / pós-transição (~5 s a 16 m/s, zero ameaças). */
export const SKATE_BREATHER_CHUNK: ChunkDescriptor = {
  id: 'sk_breather_safe',
  modality: 'skate',
  entryLaneMask: LANE_MASK.ALL,
  exitLaneMask: LANE_MASK.ALL,
  lengthMeters: 80,
  difficultyBand: 0,
  isSafeBreather: true,
  obstacles: [],
  collectibles: [
    ...makeLineCoins('sk_breather_mid', 1, 10, 70, 0.9, 11),
    makeFlowOrb('sk_breather_orb_l', 0, 32, 1.3),
    makeFlowOrb('sk_breather_orb_r', 2, 52, 1.3),
  ],
  surfaces: [makeSurface('sk_breather_surf', 'asphalt', 0, 80, LANE_MASK.ALL, 0, -3)],
};

/**
 * Chunk coreografado de transição Parkour → Skate (~5 s, 80 m a 16 m/s).
 * Outdoor rompível "CRASH!" em toda a pista (nunca letal) seguido de rampa
 * larga de concreto para entrada embalada na ladeira do skate.
 */
export const PARKOUR_TO_SKATE_TRANSITION_CHUNK: ChunkDescriptor = {
  id: 'tr_parkour_to_skate',
  modality: 'parkour',
  entryLaneMask: LANE_MASK.ALL,
  exitLaneMask: LANE_MASK.ALL,
  lengthMeters: 80,
  difficultyBand: 0,
  isSafeBreather: true,
  transitionToModality: 'skate',
  transitionOnomatopoeia: 'CRASH!',
  obstacles: [
    makeBreakableBillboard('tr_p2s_billboard', 24),
    makeRamp('tr_p2s_ramp', LANE_MASK.ALL, 38, 12, 1.8, 6.6),
  ],
  collectibles: [
    ...makeLineCoins('tr_p2s_approach', 1, 6, 22, 0.95, 5),
    ...makeJumpArcCoins('tr_p2s_arc', 1, 52, 16, 3.6, 6),
    makeFlowOrb('tr_p2s_orb', 1, 52, 3.8),
    ...makeLineCoins('tr_p2s_exit', 1, 64, 74, 0.9, 3),
  ],
  surfaces: [
    makeSurface('tr_p2s_roof', 'metal_roof', 0, 24.8, LANE_MASK.ALL, 0, 0),
    makeSurface('tr_p2s_concrete', 'ramp_concrete', 24.8, 30.2, LANE_MASK.ALL, 0, -6, 1.06),
    makeSurface('tr_p2s_asphalt', 'asphalt', 55, 25, LANE_MASK.ALL, 0, -4, 1.04),
  ],
};

/**
 * Chunk coreografado de transição Skate → Parkour (~5 s, 84 m a 16 m/s).
 * Permite ciclo contínuo Parkour ↔ Skate antes da chegada do Surf/Snowboard (M2):
 * rampa de salto "DROP!" → desmonta correndo pelos telhados urbanos.
 */
export const SKATE_TO_PARKOUR_TRANSITION_CHUNK: ChunkDescriptor = {
  id: 'tr_skate_to_parkour',
  modality: 'skate',
  entryLaneMask: LANE_MASK.ALL,
  exitLaneMask: LANE_MASK.ALL,
  lengthMeters: 84,
  difficultyBand: 0,
  isSafeBreather: true,
  transitionToModality: 'parkour',
  transitionOnomatopoeia: 'DROP!',
  obstacles: [
    makeRamp('tr_s2p_ramp', LANE_MASK.ALL, 26, 12, 2.0, 6.6),
    makeBreakableBillboard('tr_s2p_banner', 54),
  ],
  collectibles: [
    ...makeLineCoins('tr_s2p_approach', 1, 8, 24, 0.95, 5),
    ...makeJumpArcCoins('tr_s2p_arc', 1, 41, 14, 3.4, 5),
    makeFlowOrb('tr_s2p_orb', 1, 41, 3.6),
    ...makeLineCoins('tr_s2p_exit', 1, 60, 76, 0.9, 4),
  ],
  surfaces: [
    makeSurface('tr_s2p_asphalt', 'asphalt', 0, 26, LANE_MASK.ALL, 0, -4),
    makeSurface('tr_s2p_ramp_surf', 'ramp_concrete', 26, 28, LANE_MASK.ALL, 0, -5, 1.05),
    makeSurface('tr_s2p_roof', 'metal_roof', 54, 30, LANE_MASK.ALL, 0, 0),
  ],
};

// ============================================================================
// Biblioteca Curada de 15 Chunks de Skate (Orla e Ladeira Urbana)
// ============================================================================

export const SKATE_CHUNKS: readonly ChunkDescriptor[] = [
  // 1. Intro Ollie — ensina swipe cima / charge ollie em barreira central baixa.
  {
    id: 'sk_01_intro_ollie',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 44,
    difficultyBand: 0,
    obstacles: [
      makeLowBarrier('sk_01_b1', LANE_MASK.CENTER, 12),
      makeLowBarrier('sk_01_b2', LANE_MASK.CENTER, 28),
    ],
    collectibles: [
      ...makeJumpArcCoins('sk_01_a1', 1, 12.55, 8.0, 2.7, 5),
      ...makeJumpArcCoins('sk_01_a2', 1, 28.55, 8.0, 2.7, 5),
    ],
    surfaces: [makeSurface('sk_01_surf', 'asphalt', 0, 44, LANE_MASK.ALL, 0, -3)],
  },

  // 2. Intro Grind Rail — primeiro corrimão iluminado com escape livre nas laterais.
  {
    id: 'sk_02_intro_rail',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 48,
    difficultyBand: 0,
    obstacles: [makeGrindRail('sk_02_r1', LANE_MASK.CENTER, 14, 18, 0.85)],
    collectibles: [
      ...makeLineCoins('sk_02_rc', 1, 15, 31, 1.85, 6),
      makeFlowOrb('sk_02_orb', 1, 35, 1.8),
    ],
    surfaces: [
      makeSurface('sk_02_asphalt', 'asphalt', 0, 48, LANE_MASK.ALL, 0, -3),
      makeSurface('sk_02_rail_surf', 'rail_steel', 14, 18, LANE_MASK.CENTER, 0.85, -3, 1.08),
    ],
  },

  // 3. Intro Ramp Big Air — rampas nas duas laterais e barreira baixa opcional no centro.
  {
    id: 'sk_03_intro_ramp',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 48,
    difficultyBand: 0,
    obstacles: [
      makeRamp('sk_03_rmp_l', LANE_MASK.LEFT, 10, 6.5, 1.5),
      makeLowBarrier('sk_03_b1', LANE_MASK.CENTER, 20),
      makeRamp('sk_03_rmp_r', LANE_MASK.RIGHT, 28, 6.5, 1.5),
    ],
    collectibles: [
      ...makeJumpArcCoins('sk_03_al', 0, 21, 10, 3.6, 5),
      makeFlowOrb('sk_03_orbl', 0, 21, 3.8),
      ...makeJumpArcCoins('sk_03_ar', 2, 39, 10, 3.6, 5),
    ],
    surfaces: [
      makeSurface('sk_03_asphalt', 'asphalt', 0, 48, LANE_MASK.ALL, 0, -4),
      makeSurface('sk_03_rc1', 'ramp_concrete', 10, 6.5, LANE_MASK.LEFT, 0, 12, 1.05),
      makeSurface('sk_03_rc2', 'ramp_concrete', 28, 6.5, LANE_MASK.RIGHT, 0, 12, 1.05),
    ],
  },

  // 4. Crouch Under Boardwalk — vigas aéreas baixas ensinando swipe baixo (manual/crouch).
  {
    id: 'sk_04_crouch_under_boardwalk',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 46,
    difficultyBand: 1,
    obstacles: [
      makeHighBeam('sk_04_h1', LANE_MASK.ALL, 12, 2.2),
      makeHighBeam('sk_04_h2', LANE_MASK.CENTER_RIGHT, 29, 2.2),
    ],
    collectibles: [
      ...makeLineCoins('sk_04_s1', 1, 8, 18, 0.45, 5),
      ...makeLineCoins('sk_04_s2', 1, 25, 35, 0.45, 5),
    ],
    surfaces: [makeSurface('sk_04_surf', 'asphalt', 0, 46, LANE_MASK.ALL, 0, -3)],
  },

  // 5. Rail Lane Swap — encadeia grind esquerdo → carve diagonal → grind direito.
  {
    id: 'sk_05_rail_lane_swap',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 52,
    difficultyBand: 1,
    obstacles: [
      makeGrindRail('sk_05_rl', LANE_MASK.LEFT, 8, 14, 0.85),
      makeFullWall('sk_05_w1', LANE_MASK.CENTER, 21, 3.0),
      makeGrindRail('sk_05_rr', LANE_MASK.RIGHT, 28, 14, 0.85),
    ],
    collectibles: [
      ...makeLineCoins('sk_05_cl', 0, 9, 21, 1.85, 5),
      ...makeDiagonalShiftCoins('sk_05_diag', 0, 2, 22, 29, 4),
      ...makeLineCoins('sk_05_cr', 2, 29, 41, 1.85, 5),
      makeFlowOrb('sk_05_orb', 2, 44, 1.8),
    ],
    surfaces: [
      makeSurface('sk_05_asphalt', 'asphalt', 0, 52, LANE_MASK.ALL, 0, -4),
      makeSurface('sk_05_rs1', 'rail_steel', 8, 14, LANE_MASK.LEFT, 0.85, -4, 1.08),
      makeSurface('sk_05_rs2', 'rail_steel', 28, 14, LANE_MASK.RIGHT, 0.85, -4, 1.08),
    ],
  },

  // 6. Downhill Gap Pair — duas fendas curtas precedidas por rampas de concreto.
  {
    id: 'sk_06_downhill_gap_pair',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 52,
    difficultyBand: 1,
    obstacles: [
      makeRamp('sk_06_rmp1', LANE_MASK.ALL, 7, 4.5, 1.1, 6.4),
      makeGap('sk_06_g1', LANE_MASK.ALL, 12, 5.8),
      makeRamp('sk_06_rmp2', LANE_MASK.ALL, 29.5, 4.5, 1.2, 6.4),
      makeGap('sk_06_g2', LANE_MASK.ALL, 34.5, 6.8),
    ],
    collectibles: [
      ...makeJumpArcCoins('sk_06_a1', 1, 14.9, 9.5, 3.2, 5),
      ...makeJumpArcCoins('sk_06_a2', 1, 37.9, 10.5, 3.4, 5),
    ],
    surfaces: [
      makeSurface('sk_06_s1', 'ramp_concrete', 0, 12, LANE_MASK.ALL, 0, -4, 1.05),
      makeSurface('sk_06_s2', 'asphalt', 17.8, 11.7, LANE_MASK.ALL, 0, -4),
      makeSurface('sk_06_s3', 'ramp_concrete', 29.5, 5.0, LANE_MASK.ALL, 0, 10, 1.05),
      makeSurface('sk_06_s4', 'asphalt', 41.3, 10.7, LANE_MASK.ALL, 0, -4),
    ],
  },

  // 7. Kiosk Slalom — quiosques de orla bloqueando faixas alternadas.
  {
    id: 'sk_07_kiosk_slalom',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 52,
    difficultyBand: 1,
    obstacles: [
      makeFullWall('sk_07_w1', LANE_MASK.CENTER, 9, 3.0),
      makeFullWall('sk_07_w2', LANE_MASK.LEFT_RIGHT, 24, 3.0),
      makeFullWall('sk_07_w3', LANE_MASK.LEFT, 39, 3.0),
    ],
    collectibles: [
      ...makeDiagonalShiftCoins('sk_07_d1', 1, 2, 4, 11, 4),
      ...makeDiagonalShiftCoins('sk_07_d2', 2, 1, 16, 25, 4),
      makeFlowOrb('sk_07_orb', 1, 42, 1.3),
    ],
    surfaces: [makeSurface('sk_07_surf', 'asphalt', 0, 52, LANE_MASK.ALL, 0, -3)],
  },

  // 8. Triple Line Choice — grind esquerdo / crouch central / rampa direita + gap.
  {
    id: 'sk_08_triple_line_choice',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 54,
    difficultyBand: 2,
    obstacles: [
      makeGrindRail('sk_08_rl', LANE_MASK.LEFT, 9, 14, 0.85),
      makeHighBeam('sk_08_hb', LANE_MASK.CENTER, 14, 2.4),
      makeRamp('sk_08_rmp', LANE_MASK.RIGHT, 11, 6.0, 1.4),
      makeGap('sk_08_g1', LANE_MASK.ALL, 34, 6.4),
    ],
    collectibles: [
      ...makeLineCoins('sk_08_cl', 0, 10, 22, 1.85, 5),
      makeFlowOrb('sk_08_orb', 0, 25, 1.9),
      ...makeLineCoins('sk_08_cc', 1, 11, 19, 0.45, 4),
      ...makeJumpArcCoins('sk_08_cr', 2, 22, 10, 3.4, 5),
      ...makeJumpArcCoins('sk_08_cg', 1, 37.2, 9.6, 3.0, 5),
    ],
    surfaces: [
      makeSurface('sk_08_asph1', 'asphalt', 0, 34, LANE_MASK.ALL, 0, -4),
      makeSurface('sk_08_rail', 'rail_steel', 9, 14, LANE_MASK.LEFT, 0.85, -4, 1.08),
      makeSurface('sk_08_ramp', 'ramp_concrete', 11, 6.0, LANE_MASK.RIGHT, 0, 11, 1.05),
      makeSurface('sk_08_asph2', 'asphalt', 40.4, 13.6, LANE_MASK.ALL, 0, -4),
    ],
  },

  // 9. Ollie Crouch Combo — cadência rítmica vertical (salto → crouch → salto).
  {
    id: 'sk_09_ollie_crouch_combo',
    modality: 'skate',
    entryLaneMask: LANE_MASK.ALL,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 56,
    difficultyBand: 2,
    obstacles: [
      makeLowBarrier('sk_09_b1', LANE_MASK.ALL, 9, 1.1),
      makeHighBeam('sk_09_h1', LANE_MASK.ALL, 25, 2.2),
      makeLowBarrier('sk_09_b2', LANE_MASK.ALL, 42, 1.1),
    ],
    collectibles: [
      ...makeJumpArcCoins('sk_09_a1', 1, 9.55, 7.6, 2.7, 5),
      ...makeLineCoins('sk_09_s1', 1, 21, 30, 0.45, 5),
      ...makeJumpArcCoins('sk_09_a2', 1, 42.55, 7.6, 2.7, 5),
    ],
    surfaces: [makeSurface('sk_09_surf', 'asphalt', 0, 56, LANE_MASK.ALL, 0, -5)],
  },

  // 10. Twin Rails Wall — corrimãos nas laterais contornando muro central + rampa e gap.
  {
    id: 'sk_10_twin_rails_wall',
    modality: 'skate',
    entryLaneMask: LANE_MASK.LEFT_RIGHT,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 58,
    difficultyBand: 2,
    obstacles: [
      makeGrindRail('sk_10_rl', LANE_MASK.LEFT, 7, 13, 0.85),
      makeFullWall('sk_10_w1', LANE_MASK.CENTER, 9, 3.2),
      makeGrindRail('sk_10_rr', LANE_MASK.RIGHT, 7, 13, 0.85),
      makeRamp('sk_10_rmp', LANE_MASK.RIGHT, 24, 5.5, 1.4),
      makeGap('sk_10_g1', LANE_MASK.ALL, 30, 7.2),
      makeHighBeam('sk_10_h1', LANE_MASK.LEFT, 48.5, 2.0),
    ],
    collectibles: [
      ...makeLineCoins('sk_10_cl', 0, 8, 19, 1.85, 5),
      ...makeLineCoins('sk_10_cr', 2, 8, 19, 1.85, 5),
      ...makeJumpArcCoins('sk_10_ag', 2, 33.6, 11.5, 3.4, 5),
      makeFlowOrb('sk_10_orb', 2, 46, 1.5),
    ],
    surfaces: [
      makeSurface('sk_10_asph1', 'asphalt', 0, 30, LANE_MASK.ALL, 0, -4),
      makeSurface('sk_10_rs1', 'rail_steel', 7, 13, LANE_MASK.LEFT_RIGHT, 0.85, -4, 1.08),
      makeSurface('sk_10_rc', 'ramp_concrete', 24, 5.5, LANE_MASK.RIGHT, 0, 12, 1.05),
      makeSurface('sk_10_asph2', 'asphalt', 37.2, 20.8, LANE_MASK.ALL, 0, -4),
    ],
  },

  // 11. Sunset Zigzag — carve rápido esquerda → centro → direita com rail de bônus.
  {
    id: 'sk_11_sunset_zigzag',
    modality: 'skate',
    entryLaneMask: LANE_MASK.LEFT,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 58,
    difficultyBand: 2,
    obstacles: [
      makeFullWall('sk_11_w1', LANE_MASK.CENTER_RIGHT, 7, 3.0),
      makeFullWall('sk_11_w2', LANE_MASK.LEFT_RIGHT, 22, 3.0),
      makeFullWall('sk_11_w3', LANE_MASK.LEFT_CENTER, 37, 3.0),
      makeGrindRail('sk_11_rr', LANE_MASK.RIGHT, 42, 10, 0.85),
    ],
    collectibles: [
      ...makeDiagonalShiftCoins('sk_11_d1', 0, 1, 12, 22, 4),
      ...makeDiagonalShiftCoins('sk_11_d2', 1, 2, 27, 37, 4),
      ...makeLineCoins('sk_11_cr', 2, 43, 51, 1.85, 4),
      makeFlowOrb('sk_11_orb', 2, 53, 1.7),
    ],
    surfaces: [
      makeSurface('sk_11_asph', 'asphalt', 0, 58, LANE_MASK.ALL, 0, -5),
      makeSurface('sk_11_rs', 'rail_steel', 42, 10, LANE_MASK.RIGHT, 0.85, -5, 1.08),
    ],
  },

  // 12. Pier Deck Gaps — fendas longas de píer com rampas de concreto e rail lateral.
  {
    id: 'sk_12_pier_deck_gaps',
    modality: 'skate',
    entryLaneMask: LANE_MASK.LEFT_CENTER,
    exitLaneMask: LANE_MASK.LEFT_CENTER,
    lengthMeters: 60,
    difficultyBand: 3,
    obstacles: [
      makeRamp('sk_12_rmp1', LANE_MASK.ALL, 7, 4.5, 1.3, 6.4),
      makeGap('sk_12_g1', LANE_MASK.ALL, 12, 7.6),
      makeGrindRail('sk_12_rl', LANE_MASK.LEFT, 23, 11, 0.85),
      makeFullWall('sk_12_w1', LANE_MASK.RIGHT, 25, 3.0),
      makeRamp('sk_12_rmp2', LANE_MASK.ALL, 34, 5.0, 1.5, 6.4),
      makeGap('sk_12_g2', LANE_MASK.ALL, 39.5, 8.4),
    ],
    collectibles: [
      ...makeJumpArcCoins('sk_12_a1', 1, 15.8, 11, 3.3, 5),
      ...makeLineCoins('sk_12_cl', 0, 24, 33, 1.85, 4),
      ...makeJumpArcCoins('sk_12_a2', 1, 43.7, 12, 3.7, 5),
      makeFlowOrb('sk_12_orb', 0, 52, 1.6),
    ],
    surfaces: [
      makeSurface('sk_12_s1', 'ramp_concrete', 0, 12, LANE_MASK.ALL, 0, -5, 1.05),
      makeSurface('sk_12_s2', 'asphalt', 19.6, 19.9, LANE_MASK.ALL, 0, -5),
      makeSurface('sk_12_rs', 'rail_steel', 23, 11, LANE_MASK.LEFT, 0.85, -5, 1.08),
      makeSurface('sk_12_s3', 'ramp_concrete', 47.9, 12.1, LANE_MASK.ALL, 0, -5, 1.05),
    ],
  },

  // 13. Boardwalk Gauntlet — mistura lateral + vertical + rail em alta velocidade.
  {
    id: 'sk_13_boardwalk_gauntlet',
    modality: 'skate',
    entryLaneMask: LANE_MASK.LEFT_RIGHT,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 62,
    difficultyBand: 3,
    obstacles: [
      makeLowBarrier('sk_13_b1', LANE_MASK.LEFT_RIGHT, 8, 1.1),
      makeFullWall('sk_13_w1', LANE_MASK.CENTER, 8, 3.0),
      makeHighBeam('sk_13_h1', LANE_MASK.ALL, 25, 2.2),
      makeFullWall('sk_13_w2', LANE_MASK.LEFT, 42, 3.0),
      makeLowBarrier('sk_13_b2', LANE_MASK.CENTER, 42, 1.1),
      makeGrindRail('sk_13_rr', LANE_MASK.RIGHT, 40, 14, 0.85),
    ],
    collectibles: [
      ...makeJumpArcCoins('sk_13_a1', 2, 8.55, 7.6, 2.7, 4),
      ...makeLineCoins('sk_13_s1', 2, 21, 30, 0.45, 5),
      ...makeLineCoins('sk_13_cr', 2, 41, 53, 1.85, 5),
      makeFlowOrb('sk_13_orb', 2, 55, 1.7),
    ],
    surfaces: [
      makeSurface('sk_13_asph', 'asphalt', 0, 62, LANE_MASK.ALL, 0, -6),
      makeSurface('sk_13_rs', 'rail_steel', 40, 14, LANE_MASK.RIGHT, 0.85, -6, 1.08),
    ],
  },

  // 14. Rail to Big Air — rail longo à esquerda → rampa central → gap → rail direito.
  {
    id: 'sk_14_rail_to_big_air',
    modality: 'skate',
    entryLaneMask: LANE_MASK.LEFT_CENTER,
    exitLaneMask: LANE_MASK.CENTER_RIGHT,
    lengthMeters: 62,
    difficultyBand: 3,
    obstacles: [
      makeGrindRail('sk_14_rl', LANE_MASK.LEFT, 7, 15, 0.85),
      makeFullWall('sk_14_w1', LANE_MASK.RIGHT, 10, 3.0),
      makeRamp('sk_14_rmp', LANE_MASK.ALL, 25, 5.5, 1.6, 6.4),
      makeGap('sk_14_g1', LANE_MASK.ALL, 31, 8.2),
      makeGrindRail('sk_14_rr', LANE_MASK.RIGHT, 42, 13, 0.85),
    ],
    collectibles: [
      ...makeLineCoins('sk_14_cl', 0, 8, 21, 1.85, 5),
      ...makeJumpArcCoins('sk_14_a1', 1, 35.1, 12.5, 3.8, 6),
      makeFlowOrb('sk_14_orb1', 1, 35.1, 4.0),
      ...makeLineCoins('sk_14_cr', 2, 43, 54, 1.85, 5),
    ],
    surfaces: [
      makeSurface('sk_14_s1', 'asphalt', 0, 25, LANE_MASK.ALL, 0, -5),
      makeSurface('sk_14_rs1', 'rail_steel', 7, 15, LANE_MASK.LEFT, 0.85, -5, 1.08),
      makeSurface('sk_14_rc', 'ramp_concrete', 25, 5.5, LANE_MASK.ALL, 0, 12, 1.06),
      makeSurface('sk_14_s2', 'asphalt', 39.2, 22.8, LANE_MASK.ALL, 0, -5),
      makeSurface('sk_14_rs2', 'rail_steel', 42, 13, LANE_MASK.RIGHT, 0.85, -5, 1.08),
    ],
  },

  // 15. Orla Climax — sprint final na ladeira antes do portal de distrito.
  {
    id: 'sk_15_orla_climax',
    modality: 'skate',
    entryLaneMask: LANE_MASK.CENTER,
    exitLaneMask: LANE_MASK.ALL,
    lengthMeters: 64,
    difficultyBand: 3,
    obstacles: [
      makeFullWall('sk_15_w1', LANE_MASK.LEFT_RIGHT, 7, 3.0),
      makeLowBarrier('sk_15_b1', LANE_MASK.ALL, 21, 1.1),
      makeHighBeam('sk_15_h1', LANE_MASK.LEFT_CENTER, 35, 2.2),
      makeFullWall('sk_15_w2', LANE_MASK.RIGHT, 35, 2.8),
      makeRamp('sk_15_rmp', LANE_MASK.ALL, 43, 5.0, 1.6, 6.6),
      makeGap('sk_15_g1', LANE_MASK.ALL, 48.5, 8.6),
    ],
    collectibles: [
      ...makeLineCoins('sk_15_c1', 1, 4, 14, 0.9, 4),
      ...makeJumpArcCoins('sk_15_a1', 1, 21.55, 7.6, 2.7, 4),
      ...makeLineCoins('sk_15_s1', 1, 32, 39, 0.45, 4),
      ...makeJumpArcCoins('sk_15_a2', 1, 52.8, 13, 3.8, 5),
      makeFlowOrb('sk_15_orb', 1, 52.8, 4.0),
    ],
    surfaces: [
      makeSurface('sk_15_s1', 'asphalt', 0, 43, LANE_MASK.ALL, 0, -6),
      makeSurface('sk_15_rc', 'ramp_concrete', 43, 5.5, LANE_MASK.ALL, 0, 13, 1.07),
      makeSurface('sk_15_s2', 'ramp_concrete', 57.1, 6.9, LANE_MASK.ALL, 0, -5, 1.06),
    ],
  },
] as const;
