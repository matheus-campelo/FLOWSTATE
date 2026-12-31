/**
 * FLOWSTATE — Contratos centrais agnósticos de engine (Fase 0).
 *
 * Regras de arquitetura:
 * - ZERO imports de `three`, `@capacitor/*` ou APIs de DOM/WebGL.
 * - Compatível com `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`
 *   e `verbatimModuleSyntax`.
 * - Estruturas pensadas para zero alocação por frame (hot paths pré-alocáveis).
 */

// ============================================================================
// 1. Constantes de Contrato (Performance, Simulação e Ritmo)
// ============================================================================

/** Passo fixo de simulação em segundos (60 Hz). */
export const FIXED_TIMESTEP_SEC = 1 / 60;

/** Limiar longitudinal para rebasing de Floating Origin em metros (m). */
export const FLOATING_ORIGIN_THRESHOLD_METERS = 1000;

/** Tempo musical padrão da trilha adaptativa em batidas por minuto (BPM). */
export const DEFAULT_MUSIC_BPM = 126;

/** Orçamento-contrato mobile de referência (Galaxy A54 / iPhone 12). */
export const MOBILE_PERF_BUDGET = {
  /** FPS alvo nominal. */
  targetFps: 60,
  /** Teto de p95 de tempo de frame em milissegundos (ms). */
  maxFrameMsP95: 16.7,
  /** Orçamento sustentado para estabilidade térmica em milissegundos (ms). */
  sustainedFrameMs: 11.0,
  /** Teto de draw calls (contorno incluído). */
  maxDrawCalls: 150,
  /** Teto absoluto de triângulos visíveis. */
  maxTrianglesCeiling: 600_000,
  /** Alvo térmico de triângulos visíveis. */
  targetTrianglesThermal: 100_000,
  /** Limite máximo de tempo de abertura até jogável em milissegundos (ms). */
  maxColdStartMs: 5000,
  /** Número máximo de vozes simultâneas de SFX. */
  maxAudioVoices: 24,
} as const;

// ============================================================================
// 2. Identificadores e Uniões Fundamentais
// ============================================================================

/** As 4 modalidades esportivas do FLOWSTATE. */
export type ModalityId = 'parkour' | 'skate' | 'surf' | 'snowboard';

/** Ordem canônica do ciclo completo de modalidades. */
export const MODALITY_IDS: readonly ModalityId[] = [
  'parkour',
  'skate',
  'surf',
  'snowboard',
] as const;

/** Estados da sub-máquina locomotora (camada inferior da HFSM). */
export type LocomotionId =
  | 'grounded'
  | 'airborne'
  | 'slide'
  | 'special'
  | 'stumble'
  | 'dead';

/** Modo de deslocamento no eixo lateral X. */
export type LateralControlMode = 'discrete_lanes' | 'continuous_carve';

/** Vocabulário unificado de gestos touch/teclado. */
export type GestureType =
  | 'swipe_left'
  | 'swipe_right'
  | 'swipe_up'
  | 'swipe_down'
  | 'tap'
  | 'hold_start'
  | 'hold_end'
  | 'double_tap';

/** Tiers de qualidade adaptativa (Ultra → Minimal). */
export type PerformanceTier = 'ultra' | 'high' | 'medium' | 'low' | 'minimal';

/** Ordem decrescente dos tiers de qualidade adaptativa. */
export const PERFORMANCE_TIERS: readonly PerformanceTier[] = [
  'ultra',
  'high',
  'medium',
  'low',
  'minimal',
] as const;

/** Classificação de estilo durante a corrida (D → S+). */
export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S' | 'S+';

/** Ordem crescente dos ranks de estilo. */
export const STYLE_RANKS: readonly StyleRank[] = [
  'D',
  'C',
  'B',
  'A',
  'S',
  'S+',
] as const;

/** Multiplicador de pontuação por rank de estilo (1x a 8x). */
export const STYLE_RANK_MULTIPLIERS: Readonly<Record<StyleRank, number>> = {
  D: 1,
  C: 2,
  B: 3,
  A: 4,
  S: 6,
  'S+': 8,
} as const;

/** Índice discreto de faixa (0 = esquerda, 1 = centro, 2 = direita). */
export type LaneIndex = 0 | 1 | 2;

/** Onomatopeias HQ de transição entre modalidades. */
export type TransitionOnomatopoeia = 'CRASH!' | 'SPLASH!' | 'FREEZE!' | 'DROP!';

/** Faixa de dificuldade de um chunk na curva sawtooth (0 = respiro, 3 = clímax). */
export type DifficultyBand = 0 | 1 | 2 | 3;

// ============================================================================
// 3. Bitmask de 3 Faixas (LaneMask)
// ============================================================================

/**
 * Bitmask de 3 faixas:
 * - `0b001` (1): faixa esquerda (índice 0)
 * - `0b010` (2): faixa central (índice 1)
 * - `0b100` (4): faixa direita (índice 2)
 * - `0b111` (7): todas as faixas
 */
export type LaneMask = number;

/** Constantes canônicas de bitmask para 3 faixas. */
export const LANE_MASK = {
  NONE: 0b000,
  LEFT: 0b001,
  CENTER: 0b010,
  RIGHT: 0b100,
  LEFT_CENTER: 0b011,
  CENTER_RIGHT: 0b110,
  LEFT_RIGHT: 0b101,
  ALL: 0b111,
} as const;

/** Converte um índice de faixa (0, 1 ou 2) em sua máscara de bit correspondente. */
export function laneIndexToMask(laneIndex: LaneIndex): LaneMask {
  return 1 << laneIndex;
}

/** Retorna `true` se a faixa informada estiver ativa na máscara. */
export function hasLane(mask: LaneMask, laneIndex: LaneIndex): boolean {
  return (mask & (1 << laneIndex)) !== 0;
}

/** Retorna `true` se duas máscaras possuírem ao menos uma faixa em comum. */
export function hasCommonLane(a: LaneMask, b: LaneMask): boolean {
  return (a & b & LANE_MASK.ALL) !== 0;
}

/** Retorna a interseção de duas máscaras de 3 faixas. */
export function intersectLaneMasks(a: LaneMask, b: LaneMask): LaneMask {
  return (a & b) & LANE_MASK.ALL;
}

/** Retorna a união de duas máscaras de 3 faixas. */
export function unionLaneMasks(a: LaneMask, b: LaneMask): LaneMask {
  return (a | b) & LANE_MASK.ALL;
}

/** Conta quantas faixas (0 a 3) estão ativas na máscara. */
export function countOpenLanes(mask: LaneMask): number {
  const m = mask & LANE_MASK.ALL;
  return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
}

// ============================================================================
// 4. Obstáculos, Superfícies, Coletáveis e Morte Justa
// ============================================================================

/** Tipos de obstáculos suportados em Parkour (M0), Skate (M1), Surf e Snowboard (M2). */
export type ObstacleKind =
  | 'low_barrier'
  | 'high_beam'
  | 'full_wall'
  | 'vault_box'
  | 'wall_run_panel'
  | 'gap'
  | 'ramp'
  | 'grind_rail'
  | 'rock'
  | 'buoy'
  | 'surfer'
  | 'tree'
  | 'slalom_gate'
  | 'breakable_billboard'
  | 'bounce_awning'
  | 'zip_cable'
  | 'halfpipe_wall'
  | 'wave_tube'
  | 'ice_patch';

/** Tipos de superfície com resposta física/sonora específica por bioma. */
export type SurfaceKind =
  | 'asphalt'
  | 'metal_roof'
  | 'ramp_concrete'
  | 'rail_steel'
  | 'wave_face'
  | 'wave_tube'
  | 'snow_groomed'
  | 'snow_powder'
  | 'ice_sheet';

/** Tipos de itens coletáveis na pista. */
export type CollectibleKind =
  | 'coin'
  | 'flow_orb'
  | 'shield_pickup'
  | 'magnet_pickup'
  | 'boost_pickup';

/** Sinalização geométrica auxiliar para leitura acessível (nunca depender só de cor). */
export type ObstacleVisualCue =
  | 'none'
  | 'stripes'
  | 'arrows_up'
  | 'arrows_down'
  | 'chevron_side'
  | 'rail_glow';

/** Código estruturado da causa de morte (telemetria, QA e explicação justa). */
export type DeathCauseCode =
  | 'frontal_collision'
  | 'overhead_collision'
  | 'low_obstacle_trip'
  | 'double_stumble'
  | 'gap_fall'
  | 'out_of_bounds'
  | 'bad_landing'
  | 'wipeout';

/** Registro completo e explicável de morte justa exibido ao jogador. */
export interface DeathCause {
  /** Código estruturado da causa de morte. */
  readonly code: DeathCauseCode;
  /** Explicação curta e legível em PT-BR para a tela de resultado. */
  readonly reasonPtBr: string;
  /** Dica acionável curta em PT-BR para correção imediata na próxima tentativa. */
  readonly tipPtBr: string;
  /** Tipo de obstáculo envolvido, ou `null` quando a morte não foi por obstáculo direto. */
  readonly obstacleKind: ObstacleKind | null;
  /** Identificador do chunk em que ocorreu a morte (vazio se fora de chunk). */
  readonly chunkId: string;
  /** Distância acumulada da corrida no instante da morte em metros (m). */
  readonly distanceMeters: number;
  /** Segundos (s) desde a última transição de modalidade, ou `-1` se não houve transição recente. */
  readonly secondsSinceTransition: number;
}

/** Mensagens canônicas de morte justa em PT-BR indexadas por `DeathCauseCode`. */
export const DEATH_CAUSE_MESSAGES: Readonly<
  Record<DeathCauseCode, { readonly reasonPtBr: string; readonly tipPtBr: string }>
> = {
  frontal_collision: {
    reasonPtBr: 'Impacto frontal com obstáculo bloqueando a faixa.',
    tipPtBr: 'Deslize para a esquerda ou direita para trocar de faixa antes do impacto.',
  },
  overhead_collision: {
    reasonPtBr: 'Colisão com viga aérea na altura da cabeça.',
    tipPtBr: 'Faça swipe para baixo para passar deslizando por baixo.',
  },
  low_obstacle_trip: {
    reasonPtBr: 'Tropeço em barreira baixa na pista.',
    tipPtBr: 'Faça swipe para cima para saltar ou executar vault automático.',
  },
  double_stumble: {
    reasonPtBr: 'Duas raspagens seguidas em menos de 3 segundos.',
    tipPtBr: 'Após um tropeço leve, centralize a faixa até recuperar o equilíbrio.',
  },
  gap_fall: {
    reasonPtBr: 'Queda na fenda entre plataformas.',
    tipPtBr: 'Salte na borda (com coyote time) ou use a parede lateral para wall-run.',
  },
  out_of_bounds: {
    reasonPtBr: 'Saída dos limites laterais da pista.',
    tipPtBr: 'Mantenha o carving dentro da área navegável da zona.',
  },
  bad_landing: {
    reasonPtBr: 'Pouso desequilibrado após manobra aérea.',
    tipPtBr: 'Solte o comando de manobra antes de tocar o solo para aterrissar limpo.',
  },
  wipeout: {
    reasonPtBr: 'Engolido pela quebra da onda fora da linha segura.',
    tipPtBr: 'Suba na face da onda ou saia do tubo antes do fechamento.',
  },
} as const;

// ============================================================================
// 5. Perfil de Movimento, Solvabilidade e Controles
// ============================================================================

/**
 * Perfil físico determinístico injetado pela camada superior da HFSM.
 * Todas as janelas temporais são expressas em segundos (`dt`), nunca em frames fixos.
 */
export interface MovementProfile {
  /** Modalidade esportiva dona deste perfil. */
  readonly modality: ModalityId;
  /** Modelo lateral: faixas discretas (Parkour/Skate) ou carving contínuo (Surf/Snowboard). */
  readonly lateralMode: LateralControlMode;
  /** Tempo de resposta lateral / troca de faixa em segundos (s): parkour 0.12, skate 0.14, surf 0.18, snowboard 0.16. */
  readonly laneSwitchDurationSec: number;
  /** Largura de cada faixa em metros (m). */
  readonly laneWidthMeters: number;
  /** Velocidade base longitudinal em metros por segundo (m/s). */
  readonly baseSpeedMps: number;
  /** Velocidade máxima longitudinal em metros por segundo (m/s). */
  readonly maxSpeedMps: number;
  /** Velocidade vertical inicial do salto em metros por segundo (m/s). */
  readonly jumpVelocityMps: number;
  /** Magnitude da aceleração gravitacional em metros por segundo ao quadrado (m/s²). */
  readonly gravityMps2: number;
  /** Multiplicador de gravidade durante fast-fall / stomp (adimensional). */
  readonly fastFallGravityMultiplier: number;
  /** Janela de coyote time ao deixar bordas/rampas em segundos (s) — padrão 0.10 s. */
  readonly coyoteTimeSec: number;
  /** Janela de input buffer para gestos antecipados em segundos (s) — padrão 0.17 s. */
  readonly inputBufferSec: number;
  /** Duração padrão do slide/agachamento em segundos (s). */
  readonly slideDurationSec: number;
  /** Duração máxima do wall-run sustentado em segundos (s). */
  readonly wallRunDurationSec: number;
  /** Campo de visão mínimo da câmera em graus (°) — padrão 60°. */
  readonly fovMinDeg: number;
  /** Campo de visão máximo da câmera em graus (°) — padrão 72°. */
  readonly fovMaxDeg: number;
  /** Inclinação lateral máxima (Dutch angle) da câmera em graus (°) — 0° em parkour/skate, 4–8° em surf/snow. */
  readonly dutchAngleMaxDeg: number;
  /** Comprimento longitudinal efetivo do corpo do jogador em metros (m), usado como `L_p` na solvabilidade. */
  readonly playerLengthMeters: number;
  /** Tempo de reação humano base em segundos (s) — padrão 0.25 s. */
  readonly reactionTimeBaseSec: number;
  /** Tempo de reação humano em velocidade de pico em segundos (s) — padrão 0.22 s. */
  readonly reactionTimePeakSec: number;
  /** Margem de segurança aplicada ao vão máximo saltável (adimensional) — padrão 0.72. */
  readonly safetyGapMargin: number;
  /** Profundidade máxima de raspagem lateral que dispara soft stumble em metros (m) — padrão 0.18 m. */
  readonly softStumbleToleranceMeters: number;
  /** Janela de vulnerabilidade após soft stumble em segundos (s) — padrão 3.0 s. */
  readonly softStumbleWindowSec: number;
  /** Duração de hit-stop em pouso/transição perfeita em segundos (s) — padrão 0.045 s. */
  readonly hitStopPerfectSec: number;
  /** Duração de hit-stop em quebra de escudo/overdrive em segundos (s) — padrão 0.080 s. */
  readonly hitStopShieldSec: number;
  /** Distância máxima para pontuar near-miss em metros (m) — padrão 0.35 m. */
  readonly nearMissDistanceMeters: number;
  /** Duração da invulnerabilidade/assistência pós-transição em segundos (s) — padrão 1.2 s. */
  readonly postTransitionInvulnSec: number;
}

/** Tempos canônicos de troca/carving lateral por modalidade em segundos (s). */
export const CANONICAL_LANE_SWITCH_SEC: Readonly<Record<ModalityId, number>> = {
  parkour: 0.12,
  skate: 0.14,
  surf: 0.18,
  snowboard: 0.16,
} as const;

/** Valores-contrato compartilhados de tolerância e câmera do GDD. */
export const DEFAULT_MOVEMENT_CONTRACT = {
  coyoteTimeSec: 0.1,
  inputBufferSec: 0.17,
  fovMinDeg: 60,
  fovMaxDeg: 72,
  reactionTimeBaseSec: 0.25,
  reactionTimePeakSec: 0.22,
  safetyGapMargin: 0.72,
  softStumbleToleranceMeters: 0.18,
  softStumbleWindowSec: 3.0,
  hitStopPerfectSec: 0.045,
  hitStopShieldSec: 0.08,
  nearMissDistanceMeters: 0.35,
  postTransitionInvulnSec: 1.2,
} as const;

/**
 * Métricas físicas derivadas de um `MovementProfile` em uma velocidade `v` (m/s):
 * - `airTimeSec`: `2 * v_y / g`
 * - `maxJumpHeightMeters`: `v_y^2 / (2 * g)`
 * - `maxSafeGapMeters`: `max(2.0, safetyGapMargin * v * airTimeSec - playerLengthMeters)`
 * - `minObstacleSpacingMeters`: `v * (reactionTimeSec + laneSwitchDurationSec)`
 */
export interface SolvabilityMetrics {
  /** Tempo total de voo de um salto padrão em segundos (s). */
  readonly airTimeSec: number;
  /** Altura máxima atingida no ápice do salto em metros (m). */
  readonly maxJumpHeightMeters: number;
  /** Comprimento máximo seguro de fenda/buraco na velocidade avaliada em metros (m). */
  readonly maxSafeGapMeters: number;
  /** Espaçamento longitudinal mínimo seguro entre obstáculos na velocidade avaliada em metros (m). */
  readonly minObstacleSpacingMeters: number;
}

/** Configuração de controles e flags de feel/visual. */
export interface ControlConfig {
  /** Habilita gesto `double_tap` (estruturado na base, porém `false` no M0; entra no M1/M3). */
  readonly doubleTapEnabled: boolean;
  /** Ativa animação stepped do personagem a ~15 fps sobre simulação 60 Hz (assinatura Hi-Fi Rush). */
  readonly steppedAnimation15Fps: boolean;
  /** Distância mínima de arraste para disparo de swipe em pixels CSS (px). */
  readonly swipeThresholdPx: number;
  /** Tempo mínimo de toque contínuo para disparar `hold_start` em segundos (s). */
  readonly holdThresholdSec: number;
  /** Intervalo máximo entre dois toques para reconhecer `double_tap` em segundos (s). */
  readonly doubleTapWindowSec: number;
  /** Habilita resposta háptica nos gestos e eventos de impacto. */
  readonly hapticsEnabled: boolean;
}

/** Configuração padrão de controles para o M0. */
export const DEFAULT_CONTROL_CONFIG: ControlConfig = {
  doubleTapEnabled: false,
  steppedAnimation15Fps: true,
  swipeThresholdPx: 28,
  holdThresholdSec: 0.14,
  doubleTapWindowSec: 0.28,
  hapticsEnabled: true,
} as const;

// ============================================================================
// 6. Descritores de Pista e Chunks
// ============================================================================

/** Descritor imutável de um obstáculo dentro de um chunk. */
export interface ObstacleDescriptor {
  readonly id: string;
  readonly kind: ObstacleKind;
  /** Bitmask das faixas ocupadas por este obstáculo (`LANE_MASK`). */
  readonly laneMask: LaneMask;
  /** Posição longitudinal relativa ao início do chunk em metros (m). */
  readonly zOffsetMeters: number;
  /** Altura da base do obstáculo relativa ao piso do chunk em metros (m). */
  readonly yOffsetMeters: number;
  /** Largura transversal em metros (m). */
  readonly widthMeters: number;
  /** Altura vertical do volume de colisão em metros (m). */
  readonly heightMeters: number;
  /** Comprimento longitudinal ao longo da pista em metros (m). */
  readonly lengthMeters: number;
  /** Permite vault automático ao abordar pela frente/topo. */
  readonly vaultable?: boolean;
  /** Vão livre inferior para passagem por slide em metros (m). */
  readonly slideUnderClearanceMeters?: number;
  /** Lado da pista em que a parede de wall-run está posicionada. */
  readonly wallRunSide?: 'left' | 'right';
  /** Sinalização geométrica adicional de acessibilidade. */
  readonly visualCue?: ObstacleVisualCue;
}

/** Descritor imutável de um coletável (moeda-guia, Flow, power-up) em um chunk. */
export interface CollectibleDescriptor {
  readonly id: string;
  readonly kind: CollectibleKind;
  /** Faixa principal (0 = esquerda, 1 = centro, 2 = direita). */
  readonly laneIndex: LaneIndex;
  /** Deslocamento lateral fino em metros (m) para arcos de carving contínuo. */
  readonly lateralOffsetMeters?: number;
  /** Posição longitudinal relativa ao início do chunk em metros (m). */
  readonly zOffsetMeters: number;
  /** Altura em metros (m) acima da superfície base. */
  readonly yOffsetMeters: number;
  /** Valor base concedido ao coletar. */
  readonly value: number;
  /** Marca moedas-guia (breadcrumb) que ensinam linha segura e arco de salto. */
  readonly isBreadcrumb?: boolean;
}

/** Descritor imutável de um trecho de superfície em um chunk. */
export interface SurfaceDescriptor {
  readonly id: string;
  readonly kind: SurfaceKind;
  /** Bitmask das faixas cobertas por esta superfície. */
  readonly laneMask: LaneMask;
  /** Posição longitudinal inicial relativa ao chunk em metros (m). */
  readonly zStartMeters: number;
  /** Comprimento longitudinal da superfície em metros (m). */
  readonly lengthMeters: number;
  /** Elevação vertical da superfície em metros (m). */
  readonly elevationMeters: number;
  /** Inclinação longitudinal em graus (°): positivo = subida, negativo = descida. */
  readonly slopeDeg?: number;
  /** Multiplicador de velocidade longitudinal da superfície (ex.: <1 powder, >1 gelo). */
  readonly speedMultiplier?: number;
  /** Multiplicador de aderência lateral da superfície (ex.: <1 gelo). */
  readonly lateralGripMultiplier?: number;
}

/** Descritor completo de um chunk curado e validado para o streamer determinístico. */
export interface ChunkDescriptor {
  readonly id: string;
  readonly modality: ModalityId;
  /** Bitmask das faixas seguras na entrada do chunk. */
  readonly entryLaneMask: LaneMask;
  /** Bitmask das faixas seguras na saída do chunk. */
  readonly exitLaneMask: LaneMask;
  /** Comprimento total do chunk em metros (m). */
  readonly lengthMeters: number;
  /** Faixa de dificuldade na curva sawtooth (0 = respiro, 1 = baixa, 2 = média, 3 = clímax). */
  readonly difficultyBand: DifficultyBand;
  readonly obstacles: readonly ObstacleDescriptor[];
  readonly collectibles: readonly CollectibleDescriptor[];
  readonly surfaces: readonly SurfaceDescriptor[];
  /** Indica chunk com portal visual de próximo distrito (fim do ciclo de 35–40 s). */
  readonly isDistrictPortal?: boolean;
  /** Indica trecho de respiro seguro (5 s sem obstáculos letais). */
  readonly isSafeBreather?: boolean;
  /** Modalidade de destino caso este chunk coreografe uma transição (M1–M2). */
  readonly transitionToModality?: ModalityId;
  /** Onomatopeia HQ exibida na transição coreografada. */
  readonly transitionOnomatopoeia?: TransitionOnomatopoeia;
}

// ============================================================================
// 7. Snapshots Pré-Alocados (Zero-GC), Input e Hit-Stop
// ============================================================================

/**
 * Snapshot read-only pré-alocado do estado do corredor para consumo por Render,
 * Áudio e UI/HUD sem alocar objetos por frame.
 */
export interface RunnerSnapshot {
  /** Distância total percorrida na corrida em metros (m). */
  readonly distanceMeters: number;
  /** Deslocamento acumulado de Floating Origin já subtraído do espaço de mundo em metros (m). */
  readonly originOffsetMeters: number;
  /** Faixa lógica atual (0 = esquerda, 1 = centro, 2 = direita). */
  readonly laneIndex: LaneIndex;
  /** Posição lateral atual no espaço da pista em metros (m), com 0 no centro. */
  readonly lateralX: number;
  /** Altura vertical atual dos pés do personagem em metros (m). */
  readonly y: number;
  /** Velocidade vertical atual em metros por segundo (m/s). */
  readonly vy: number;
  /** Velocidade longitudinal atual em metros por segundo (m/s). */
  readonly speedMps: number;
  /** Modalidade ativa na camada superior da HFSM. */
  readonly modality: ModalityId;
  /** Estado locomotor ativo na sub-máquina da HFSM. */
  readonly locomotion: LocomotionId;
  /** `true` enquanto o corredor está na janela de soft stumble (2ª raspagem = morte). */
  readonly isStumbled: boolean;
  /** Tempo restante da janela de soft stumble em segundos (s). */
  readonly stumbleRemainingSec: number;
  /** Total de moedas coletadas na corrida atual. */
  readonly coins: number;
  /** Melhor distância registrada localmente em metros (m). */
  readonly bestDistanceMeters: number;
  /** Índice inteiro (0-based) do distrito/ciclo sawtooth atual. */
  readonly districtIndex: number;
  /** `true` durante o intervalo seguro de respiro pós-portal/transição. */
  readonly isInBreather: boolean;
  /** Causa da morte explicável em PT-BR quando `locomotion === 'dead'`, ou `null`. */
  readonly deathCause: DeathCause | null;
  /** Estado atual do toggle de animação stepped ~15 fps. */
  readonly steppedAnimEnabled: boolean;
  /** Fase normalizada dentro da batida musical atual no intervalo `[0, 1)`. */
  readonly beatPhase: number;
  /** Rank de estilo atual (`D` a `S+`). */
  readonly styleRank: StyleRank;
  /** Contagem contínua de ações/manobras no combo atual. */
  readonly comboCount: number;
  /** Multiplicador ativo derivado do `styleRank` (1 a 8). */
  readonly comboMultiplier: number;
  /** Identificador da transição coreografada em andamento, ou `null` fora de transição. */
  readonly activeTransitionId: string | null;
  /** Tempo decorrido da corrida em segundos (s). */
  readonly elapsedRunSec: number;
  /** Pontuação acumulada de Flow/manobras na corrida. */
  readonly flowScore: number;
  /** Flow pendente na cadeia aberta de combo antes do cash-in no pouso. */
  readonly pendingFlow: number;
  /** Último valor de Flow bancado em um cash-in limpo. */
  readonly lastCashInFlow: number;
  /** Nome da última manobra/elo executado na cadeia atual. */
  readonly lastTrickName: string;
  /** `true` enquanto um QTE cinético não-letal está ativo. */
  readonly qteActive: boolean;
  /** Gesto esperado pelo QTE ativo, ou `null` quando inativo. */
  readonly qtePromptGesture: GestureType | null;
  /** Tempo restante para responder ao QTE ativo em segundos (s). */
  readonly qteTimeRemainingSec: number;
  /** Tempo restante de Overdrive em segundos (s). */
  readonly overdriveRemainingSec: number;
  /** Tempo restante de invulnerabilidade (pós-transição/revive) em segundos (s). */
  readonly invulnRemainingSec: number;
  /** Lado da parede durante wall-run ativo, ou `null` quando fora de wall-run. */
  readonly wallRunSide: 'left' | 'right' | null;
}

/** Versão mutável usada apenas pela simulação para atualizar o snapshot in-place (zero-GC). */
export type MutableRunnerSnapshot = {
  -readonly [K in keyof RunnerSnapshot]: RunnerSnapshot[K];
};

/** Cria uma instância pré-alocada de `MutableRunnerSnapshot` com valores iniciais seguros. */
export function createInitialRunnerSnapshot(
  bestDistanceMeters = 0,
  steppedAnimEnabled = DEFAULT_CONTROL_CONFIG.steppedAnimation15Fps,
): MutableRunnerSnapshot {
  return {
    distanceMeters: 0,
    originOffsetMeters: 0,
    laneIndex: 1,
    lateralX: 0,
    y: 0,
    vy: 0,
    speedMps: 0,
    modality: 'parkour',
    locomotion: 'grounded',
    isStumbled: false,
    stumbleRemainingSec: 0,
    coins: 0,
    bestDistanceMeters,
    districtIndex: 0,
    isInBreather: false,
    deathCause: null,
    steppedAnimEnabled,
    beatPhase: 0,
    styleRank: 'D',
    comboCount: 0,
    comboMultiplier: STYLE_RANK_MULTIPLIERS.D,
    activeTransitionId: null,
    elapsedRunSec: 0,
    flowScore: 0,
    pendingFlow: 0,
    lastCashInFlow: 0,
    lastTrickName: '',
    qteActive: false,
    qtePromptGesture: null,
    qteTimeRemainingSec: 0,
    overdriveRemainingSec: 0,
    invulnRemainingSec: 0,
    wallRunSide: null,
  };
}

/** Slot pré-alocável de evento de entrada para o ring buffer (zero string dinâmica). */
export interface InputEvent {
  /** Gesto classificado a partir de touch ou teclado. */
  gesture: GestureType;
  /** Instante monotônico de captura em segundos (s). */
  timestampSec: number;
  /** Tempo restante no input buffer em segundos (s). */
  bufferedRemainingSec: number;
  /** Marca se o gesto já foi consumido pela simulação. */
  consumed: boolean;
  /** Coordenada X normalizada na viewport `[0, 1]` (`0.5` para teclado). */
  pointerXNorm: number;
  /** Coordenada Y normalizada na viewport `[0, 1]` (`0.5` para teclado). */
  pointerYNorm: number;
  /** `true` quando o slot do ring buffer contém um evento ativo. */
  active: boolean;
}

/** Motivo de disparo do congelamento de impacto (hit-stop). */
export type HitStopReason =
  | 'none'
  | 'perfect_landing'
  | 'perfect_transition'
  | 'shield_break'
  | 'overdrive';

/** Estado pré-alocável do hit-stop baseado em `dt` (nunca frames fixos). */
export interface HitStopState {
  /** `true` enquanto a simulação está em hit-stop. */
  active: boolean;
  /** Tempo restante do hit-stop em segundos (s). */
  remainingSec: number;
  /** Duração total configurada para o hit-stop atual em segundos (s). */
  durationSec: number;
  /** Motivo do hit-stop ativo. */
  reason: HitStopReason;
}

// ============================================================================
// 8. Qualidade Adaptativa, Telemetria de Performance e Integridade
// ============================================================================

/** Parâmetros gráficos aplicados por um tier de qualidade adaptativa. */
export interface QualityPresetConfig {
  readonly tier: PerformanceTier;
  /** Escala de resolução interna (`0.75` a `1.0`). */
  readonly renderScale: number;
  /** Habilita contorno inverted hull em personagem e obstáculos críticos. */
  readonly outlineEnabled: boolean;
  /** Distância máxima de renderização do contorno em metros (m). */
  readonly outlineMaxDistanceMeters: number;
  /** Habilita sombra blob/decal sob o personagem. */
  readonly blobShadowEnabled: boolean;
  /** Limite máximo de partículas simultâneas em pool. */
  readonly particleBudget: number;
  /** Taxa de quadros alvo em corrida (30 ou 60 FPS). */
  readonly targetFps: 30 | 60;
  /** Habilita halftone/hatching procedural inline no toon shader. */
  readonly halftoneEnabled: boolean;
}

/** Snapshot de métricas técnicas coletadas em ring buffer sem alocação por frame. */
export interface PerfMetricsSnapshot {
  /** Média de quadros por segundo (FPS). */
  readonly fpsAvg: number;
  /** Tempo médio de frame em milissegundos (ms). */
  readonly frameMsAvg: number;
  /** Percentil 95 do tempo de frame em milissegundos (ms). */
  readonly frameMsP95: number;
  /** Quantidade de draw calls no último frame. */
  readonly drawCalls: number;
  /** Quantidade de triângulos submetidos no último frame. */
  readonly triangles: number;
  /** Uso estimado de heap JS em megabytes (MB), ou `-1` quando indisponível no runtime. */
  readonly heapUsedMb: number;
  /** Tier de qualidade adaptativa ativo no momento. */
  readonly currentTier: PerformanceTier;
  /** Tempo de cold start até o primeiro frame jogável em milissegundos (ms). */
  readonly coldStartMs: number;
}

/** Versão mutável usada internamente pelo monitor de performance (zero-GC). */
export type MutablePerfMetricsSnapshot = {
  -readonly [K in keyof PerfMetricsSnapshot]: PerfMetricsSnapshot[K];
};

/** Cria uma instância pré-alocada de `MutablePerfMetricsSnapshot`. */
export function createInitialPerfMetricsSnapshot(
  initialTier: PerformanceTier = 'high',
): MutablePerfMetricsSnapshot {
  return {
    fpsAvg: 60,
    frameMsAvg: 16.67,
    frameMsP95: 16.67,
    drawCalls: 0,
    triangles: 0,
    heapUsedMb: -1,
    currentTier: initialTier,
    coldStartMs: 0,
  };
}

/** Resumo determinístico da corrida para sanity check físico e integridade de placar. */
export interface RunDigest {
  /** Identificador único da corrida. */
  readonly runId: string;
  /** Semente determinística usada pelo gerador de chunks. */
  readonly seed: number;
  /** Duração total da corrida em segundos (s). */
  readonly durationSec: number;
  /** Distância total percorrida em metros (m). */
  readonly distanceMeters: number;
  /** Pontuação final de Flow registrada. */
  readonly score: number;
  /** Total de moedas coletadas na corrida. */
  readonly coinsCollected: number;
  /** Total de transições de modalidade concluídas. */
  readonly transitionsCompleted: number;
  /** Total de transições concluídas na janela de timing perfeito. */
  readonly perfectTransitions: number;
  /** Sequência de modalidades percorridas na corrida. */
  readonly visitedModalities: readonly ModalityId[];
  /** Maior contagem de combo atingida na corrida. */
  readonly maxComboCount: number;
  /** Maior rank de estilo atingido na corrida. */
  readonly peakStyleRank: StyleRank;
  /** Velocidade de pico atingida em metros por segundo (m/s). */
  readonly peakSpeedMps: number;
  /** Velocidade média efetiva (`distanceMeters / durationSec`) em m/s para sanity check. */
  readonly avgSpeedMps: number;
  /** Quantidade de soft stumbles ocorridos. */
  readonly stumbleCount: number;
  /** Código da causa da morte que encerrou a corrida, ou `null` se abortada/concluída. */
  readonly deathCauseCode: DeathCauseCode | null;
  /** Versão semântica do cliente gerador do digest. */
  readonly clientVersion: string;
  /** Hash determinístico de integridade dos campos acima. */
  readonly digestHash: string;
}

// ============================================================================
// 9. Mapa de Eventos Tipado para EventBus Zero-GC
// ============================================================================

/**
 * Mapa completo de eventos de gameplay, ritmo, transições e performance.
 * Payloads são planos para permitir reuso de instâncias pré-alocadas pelos emissores.
 */
export interface GameEventMap {
  'run:start': {
    readonly seed: number;
    readonly modality: ModalityId;
  };
  'run:end': {
    readonly distanceMeters: number;
    readonly coins: number;
    readonly durationSec: number;
    readonly deathCause: DeathCause | null;
  };
  'run:revive': {
    readonly invulnSec: number;
    readonly distanceMeters: number;
  };
  'player:lane_change': {
    readonly fromLane: LaneIndex;
    readonly toLane: LaneIndex;
    readonly modality: ModalityId;
  };
  'player:jump': {
    readonly modality: ModalityId;
    readonly isCoyote: boolean;
    readonly isBuffered: boolean;
  };
  'player:vault': {
    readonly obstacleKind: ObstacleKind;
    readonly onBeat: boolean;
  };
  'player:slide': {
    readonly modality: ModalityId;
    readonly isFastFall: boolean;
  };
  'player:wall_run_start': {
    readonly side: 'left' | 'right';
  };
  'player:wall_run_end': {
    readonly durationSec: number;
  };
  'player:land': {
    readonly impactSpeedMps: number;
    readonly perfect: boolean;
    readonly onBeat: boolean;
  };
  'player:near_miss': {
    readonly clearanceMeters: number;
    readonly obstacleKind: ObstacleKind;
    readonly bonusPoints: number;
  };
  'player:stumble': {
    readonly grazeMeters: number;
    readonly remainingWindowSec: number;
    readonly obstacleKind: ObstacleKind;
  };
  'player:death': {
    readonly cause: DeathCause;
  };
  'collectible:pickup': {
    readonly kind: CollectibleKind;
    readonly value: number;
    readonly totalCoins: number;
    readonly laneIndex: LaneIndex;
  };
  'style:rank_change': {
    readonly previousRank: StyleRank;
    readonly newRank: StyleRank;
    readonly multiplier: number;
    readonly comboCount: number;
  };
  'rhythm:beat': {
    readonly beatIndex: number;
    readonly bpm: number;
    readonly isBarStart: boolean;
  };
  'rhythm:on_beat': {
    readonly gesture: GestureType;
    readonly bonusMultiplier: number;
  };
  'track:floating_origin_rebase': {
    readonly shiftMeters: number;
    readonly totalOriginOffsetMeters: number;
  };
  'track:district_portal': {
    readonly districtIndex: number;
    readonly distanceMeters: number;
    readonly breatherDurationSec: number;
  };
  'transition:prepare': {
    readonly fromModality: ModalityId;
    readonly toModality: ModalityId;
    readonly leadTimeSec: number;
  };
  'transition:start': {
    readonly transitionId: string;
    readonly fromModality: ModalityId;
    readonly toModality: ModalityId;
    readonly onomatopoeia: TransitionOnomatopoeia;
  };
  'transition:complete': {
    readonly transitionId: string;
    readonly fromModality: ModalityId;
    readonly toModality: ModalityId;
    readonly perfect: boolean;
    readonly invulnSec: number;
  };
  'hitstop:trigger': {
    readonly durationSec: number;
    readonly reason: HitStopReason;
  };
  'perf:quality_change': {
    readonly previousTier: PerformanceTier;
    readonly newTier: PerformanceTier;
    readonly reason: 'downgrade' | 'upgrade' | 'manual';
  };
  'combo:trick': {
    readonly trickName: string;
    readonly isLink: boolean;
    readonly basePoints: number;
    readonly onBeat: boolean;
    readonly chainCount: number;
    readonly pendingFlow: number;
    readonly styleRank: StyleRank;
    readonly multiplier: number;
  };
  'combo:cash_in': {
    readonly bankedFlow: number;
    readonly pendingFlow: number;
    readonly multiplier: number;
    readonly styleRank: StyleRank;
    readonly chainCount: number;
    readonly totalFlowScore: number;
  };
  'combo:bail': {
    readonly lostPendingFlow: number;
    readonly preservedFlowScore: number;
    readonly chainCount: number;
    readonly reason: 'stumble' | 'bad_landing' | 'timeout';
  };
  'qte:start': {
    readonly qteId: string;
    readonly kind: 'setpiece' | 'transition' | 'shortcut';
    readonly promptGesture: GestureType;
    readonly label: string;
    readonly durationSec: number;
    readonly timeScale: number;
  };
  'qte:resolve': {
    readonly qteId: string;
    readonly outcome: 'hit' | 'missed' | 'timeout';
    readonly promptGesture: GestureType;
    readonly bonusFlow: number;
    readonly hitStopSec: number;
    readonly trickName: string;
  };
  'overdrive:start': {
    readonly durationSec: number;
    readonly speedBonusMps: number;
  };
  'overdrive:end': {
    readonly totalDurationSec: number;
  };
}

/** União dos nomes de eventos suportados pelo EventBus. */
export type GameEventName = keyof GameEventMap;

/** Assinatura de listener tipado para o EventBus. */
export type GameEventListener<K extends GameEventName> = (
  payload: GameEventMap[K],
) => void;

/** Contrato mínimo de um EventBus síncrono zero-GC. */
export interface IEventBus {
  on<K extends GameEventName>(event: K, listener: GameEventListener<K>): () => void;
  off<K extends GameEventName>(event: K, listener: GameEventListener<K>): void;
  emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void;
  clear(): void;
}

// ============================================================================
// 10. Interfaces Wrappers Agnósticas (M1–M3)
// ============================================================================

/** Posicionamentos opt-in de anúncios premiados (Rewarded). */
export type RewardedPlacement =
  | 'revive_shield'
  | 'double_run_coins'
  | 'epic_test_drive'
  | 'mission_reroll'
  | 'daily_chest';

/** Posicionamentos de intersticial (bloqueado D0–D2 e zerado pós-IAP). */
export type InterstitialPlacement = 'post_run';

/** Resultado padronizado da exibição de um anúncio. */
export interface AdShowResult {
  readonly status:
    | 'completed'
    | 'dismissed'
    | 'unavailable'
    | 'blocked_by_policy'
    | 'failed';
  readonly rewardGranted: boolean;
  readonly errorCode?: string;
}

/** Wrapper agnóstico de provedor de anúncios (AdMob / AppLovin MAX / Mock). */
export interface IAdsProvider {
  initialize(): Promise<void>;
  preloadRewarded(placement: RewardedPlacement): Promise<boolean>;
  isRewardedReady(placement: RewardedPlacement): boolean;
  showRewarded(placement: RewardedPlacement): Promise<AdShowResult>;
  preloadInterstitial(placement: InterstitialPlacement): Promise<boolean>;
  isInterstitialReady(placement: InterstitialPlacement): boolean;
  showInterstitial(placement: InterstitialPlacement): Promise<AdShowResult>;
}

/** Categorias de produtos IAP justos (zero pay-to-win). */
export type IapProductCategory =
  | 'remove_ads'
  | 'season_pass'
  | 'cosmetic'
  | 'starter_pack';

/** Metadados de produto retornados pela loja nativa ou catálogo mock. */
export interface IapProduct {
  readonly sku: string;
  readonly category: IapProductCategory;
  readonly title: string;
  readonly localizedPrice: string;
  /** Preço em micros da moeda local (ex.: 4990000 para US$ 4,99). */
  readonly priceMicros: number;
  readonly currencyCode: string;
}

/** Resultado padronizado de uma tentativa de compra IAP. */
export interface IapPurchaseResult {
  readonly status: 'purchased' | 'cancelled' | 'pending' | 'already_owned' | 'failed';
  readonly sku: string;
  readonly transactionId?: string;
  readonly receiptToken?: string;
  readonly errorCode?: string;
}

/** Wrapper agnóstico de compras no app (RevenueCat / Capacitor IAP / Mock). */
export interface IIapProvider {
  initialize(): Promise<void>;
  fetchProducts(skus: readonly string[]): Promise<readonly IapProduct[]>;
  purchase(sku: string): Promise<IapPurchaseResult>;
  restorePurchases(): Promise<readonly string[]>;
  /** Retorna `true` se o jogador já realizou qualquer IAP (desativa intersticiais). */
  hasAnyPurchase(): boolean;
}

/** Valores primitivos aceitos em propriedades de analytics. */
export type AnalyticsPropertyValue = string | number | boolean;

/** Mapa de propriedades de um evento de telemetria. */
export type AnalyticsEventProperties = Readonly<Record<string, AnalyticsPropertyValue>>;

/** Eventos essenciais registrados em `docs/04-production/telemetry-plan.md`. */
export type AnalyticsEventName =
  | 'run_start'
  | 'modality_transition'
  | 'run_end'
  | 'tutorial_step'
  | 'death_by_obstacle'
  | 'post_transition_death'
  | 'ad_rewarded_complete'
  | 'ad_interstitial_shown'
  | 'iap_purchase'
  | 'mission_complete'
  | 'event_join'
  | 'perf_tier_changed';

/** Estado de consentimento de privacidade (LGPD/GDPR e ATT iOS). */
export interface PrivacyConsentState {
  readonly analyticsAllowed: boolean;
  readonly personalizedAdsAllowed: boolean;
  readonly attStatus: 'not_determined' | 'restricted' | 'denied' | 'authorized';
}

/** Wrapper agnóstico de telemetria e crash reporting (Firebase / GameAnalytics / Mock). */
export interface IAnalyticsProvider {
  initialize(consent: PrivacyConsentState): Promise<void>;
  updateConsent(consent: PrivacyConsentState): Promise<void>;
  track(event: AnalyticsEventName, properties?: AnalyticsEventProperties): void;
  setUserProperty(key: string, value: AnalyticsPropertyValue): void;
  recordError(name: string, message: string, fatal?: boolean): void;
  flush(): Promise<void>;
}

/** Valores primitivos aceitos em configuração remota de tuning. */
export type RemoteConfigValue = string | number | boolean;

/** Snapshot versionado de parâmetros remotos em cache local. */
export interface RemoteConfigSnapshot {
  readonly version: string;
  /** Timestamp UNIX da última atualização bem-sucedida em milissegundos (ms). */
  readonly fetchedAtMs: number;
  readonly values: Readonly<Record<string, RemoteConfigValue>>;
}

/** Wrapper agnóstico de Remote Config / A/B (Firebase Remote Config / Local JSON). */
export interface IRemoteConfigProvider {
  initialize(defaults: Readonly<Record<string, RemoteConfigValue>>): Promise<void>;
  fetchAndActivate(): Promise<boolean>;
  getNumber(key: string, fallback: number): number;
  getBoolean(key: string, fallback: boolean): boolean;
  getString(key: string, fallback: string): string;
  getSnapshot(): RemoteConfigSnapshot;
}

/** Item de delta na fila local offline-first (outbox). */
export interface SyncDeltaItem {
  readonly id: string;
  readonly kind: 'coins_delta' | 'mission_progress' | 'run_digest' | 'cosmetic_unlock';
  /** Timestamp UNIX de criação local em milissegundos (ms). */
  readonly createdAtMs: number;
  readonly payloadJson: string;
}

/** Resposta de sincronização em lote do outbox. */
export interface SyncOutboxResult {
  readonly acceptedIds: readonly string[];
  readonly rejectedIds: readonly string[];
  /** Timestamp UNIX autoritativo do servidor em milissegundos (ms). */
  readonly serverTimeMs: number;
}

/** Entrada de ranking assíncrono (Daily Triathlon / Ligas). */
export interface LeaderboardEntry {
  readonly rank: number;
  readonly playerId: string;
  readonly displayName: string;
  readonly score: number;
  /** Distância registrada em metros (m). */
  readonly distanceMeters: number;
}

/** Resposta da validação server-side de um `RunDigest`. */
export interface RunDigestValidationResult {
  readonly valid: boolean;
  readonly reason?: string;
  readonly leaderboardRank?: number;
}

/** Wrapper agnóstico de backend (sync offline-first, placares e recibos). */
export interface IBackendProvider {
  isOnline(): boolean;
  submitRunDigest(digest: RunDigest): Promise<RunDigestValidationResult>;
  syncOutbox(items: readonly SyncDeltaItem[]): Promise<SyncOutboxResult>;
  fetchDailyTriathlonSeed(
    isoDate: string,
  ): Promise<{ readonly seed: number; readonly leagueId: string }>;
  fetchLeaderboard(
    leagueId: string,
    limit: number,
  ): Promise<readonly LeaderboardEntry[]>;
  verifyIapReceipt(sku: string, receiptToken: string): Promise<boolean>;
}

/** Estilos padronizados de feedback háptico mobile. */
export type HapticImpactStyle =
  | 'light'
  | 'medium'
  | 'heavy'
  | 'selection'
  | 'success'
  | 'warning'
  | 'error';

/** Wrapper agnóstico de haptics (Capacitor Haptics / Web fallback). */
export interface IHapticsProvider {
  isSupported(): boolean;
  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  trigger(style: HapticImpactStyle): void;
}

/** Camadas verticais de música adaptativa a 126 BPM. */
export type AudioStemId = 'drums_bass' | ModalityId;

/** Origem dos stems de áudio (WebAudio sintetizado no M0–M2 ou `.ogg` plugável). */
export type AudioAssetFormat = 'synth' | 'ogg';

/** Callback invocado a cada batida musical para pulso visual e janela ON BEAT. */
export type AudioBeatCallback = (
  beatIndex: number,
  isBarStart: boolean,
  beatTimeSec: number,
) => void;

/** Wrapper agnóstico para fonte de música vertical a 126 BPM (sintetizada ou `.ogg`). */
export interface IAudioStemSource {
  /** Tempo musical ativo em BPM (padrão 126). */
  readonly bpm: number;
  /** Formato atual de produção sonora. */
  readonly format: AudioAssetFormat;
  initialize(): Promise<void>;
  /** Carrega um arquivo de stem externo (`.ogg`) substituindo o sintetizador quando disponível. */
  loadStemUrl?(stem: AudioStemId, url: string): Promise<void>;
  start(): void;
  stop(): void;
  setPaused(paused: boolean): void;
  /** Seleciona o stem da modalidade ativa, opcionalmente quantizado ao próximo compasso. */
  setActiveModality(modality: ModalityId, quantizeToBar?: boolean): void;
  /** Ajusta a intensidade musical conforme o combo/Style Rank no intervalo `[0, 1]`. */
  setComboIntensity(intensity: number): void;
  /** Volume mestre no intervalo `[0, 1]`. */
  setMasterVolume(volume: number): void;
  /** Fase atual dentro da batida no intervalo `[0, 1)`. */
  getBeatPhase(): number;
  /** Retorna `true` se o instante atual estiver dentro da tolerância ON BEAT em segundos (s). */
  isOnBeat(toleranceSec?: number): boolean;
  /** Registra callback de batida e retorna função de cancelamento. */
  onBeat(callback: AudioBeatCallback): () => void;
  dispose(): void;
}

/** Identificadores canônicos de efeitos sonoros (SFX). */
export type SfxId =
  | 'train_pass'
  | 'crowd'
  | 'jump'
  | 'vault'
  | 'slide'
  | 'wall_run_start'
  | 'wall_run_loop'
  | 'land'
  | 'coin'
  | 'flow_orb'
  | 'near_miss'
  | 'stumble'
  | 'death'
  | 'district_portal'
  | 'transition_crash'
  | 'transition_splash'
  | 'transition_freeze'
  | 'transition_drop'
  | 'grind_loop'
  | 'trick'
  | 'ui_tap'
  | 'rank_up'
  | 'on_beat';

/** Opções de reprodução de SFX com variação de pitch e panorama. */
export interface SfxPlayOptions {
  /** Volume relativo no intervalo `[0, 1]`. */
  readonly volume?: number;
  /** Multiplicador de pitch (ex.: `0.95` a `1.08`). */
  readonly pitchMultiplier?: number;
  /** Posição estéreo normalizada no intervalo `[-1, 1]`. */
  readonly pan?: number;
}

/** Wrapper agnóstico de reprodutor de SFX com teto de vozes simultâneas. */
export interface ISfxPlayer {
  initialize(): Promise<void>;
  play(id: SfxId, options?: SfxPlayOptions): void;
  stopLoop(id: SfxId): void;
  stopAll(): void;
  setMuted(muted: boolean): void;
  /** Volume mestre no intervalo `[0, 1]`. */
  setMasterVolume(volume: number): void;
  /** Quantidade de vozes de SFX atualmente ativas (teto mobile: 16–24). */
  getActiveVoiceCount(): number;
  dispose(): void;
}
