/**
 * FLOWSTATE — Curva de dificuldade sawtooth (dente de serra) por distrito.
 *
 * Tempo em SEGUNDOS (nunca metros fixos), alinhada ao GDD:
 * - Distrito 0: ambientação segura de 6 s (5–8 s) → escala 20 s (15–20 s) → clímax 10 s (total 36 s).
 * - Distritos seguintes: respiro pós-portal de 5 s → escala 20 s → clímax 10 s (total 35 s).
 * - A cada ciclo completo (`districtIndex`), piso e teto de velocidade e densidade sobem.
 */

import type { DifficultyBand, GameEventMap, IEventBus } from './contracts';

/** Fases da curva sawtooth dentro de um ciclo de distrito. */
export type SawtoothPhase = 'intro' | 'breather' | 'ramp' | 'climax';

/** Configuração parametrizável da curva sawtooth. */
export interface SawtoothDifficultyConfig {
  /** Duração da ambientação inicial segura no distrito 0 em segundos (5–8 s). */
  readonly safeIntroSec: number;
  /** Duração do respiro seguro após o portal de próximo distrito em segundos (5 s). */
  readonly postPortalBreatherSec: number;
  /** Duração da fase de escala progressiva em segundos (15–20 s). */
  readonly rampSec: number;
  /** Duração do clímax de risco-recompensa em segundos (~10 s). */
  readonly climaxSec: number;
  /** Fração do range `[base, max]` adicionada ao piso de velocidade por distrito. */
  readonly speedFloorStepRatio: number;
  /** Fração do range `[base, max]` adicionada ao teto de velocidade por distrito. */
  readonly speedCeilingStepRatio: number;
  /** Fração inicial do teto de velocidade já disponível no distrito 0. */
  readonly initialSpeedCeilingRatio: number;
  /** Piso inicial de densidade no distrito 0 `[0, 1]`. */
  readonly initialDensityFloor: number;
  /** Teto inicial de densidade no distrito 0 `[0, 1]`. */
  readonly initialDensityCeiling: number;
  /** Incremento no piso de densidade a cada distrito. */
  readonly densityFloorStep: number;
  /** Incremento no teto de densidade a cada distrito. */
  readonly densityCeilingStep: number;
  /** Quando `true`, o avanço de distrito/portal só ocorre via `notifyPortalCrossed()`. */
  readonly portalTriggeredByTrack?: boolean;
}

/** Configuração padrão fiel ao GDD (ciclos de 35–36 s, respiro exato de 5 s). */
export const DEFAULT_SAWTOOTH_CONFIG: SawtoothDifficultyConfig = {
  safeIntroSec: 6.0,
  postPortalBreatherSec: 5.0,
  rampSec: 20.0,
  climaxSec: 10.0,
  speedFloorStepRatio: 0.14,
  speedCeilingStepRatio: 0.15,
  initialSpeedCeilingRatio: 0.55,
  initialDensityFloor: 0.25,
  initialDensityCeiling: 0.72,
  densityFloorStep: 0.08,
  densityCeilingStep: 0.09,
} as const;

/** Estado avaliado da curva sawtooth (mutável para reuso zero-GC). */
export interface SawtoothState {
  districtIndex: number;
  cycleTimeSec: number;
  phase: SawtoothPhase;
  difficultyBand: DifficultyBand;
  /** Intensidade normalizada dentro do ciclo atual no intervalo `[0, 1]`. */
  normalizedIntensity: number;
  /** Velocidade alvo em m/s. */
  targetSpeedMps: number;
  /** Piso de velocidade do distrito atual em m/s. */
  speedFloorMps: number;
  /** Teto de velocidade do distrito atual em m/s. */
  speedCeilingMps: number;
  /** Densidade alvo de obstáculos `[0, 1]` (0 em intro/respiro). */
  obstacleDensity: number;
  /** Piso de densidade do distrito atual `[0, 1]`. */
  densityFloor: number;
  /** Teto de densidade do distrito atual `[0, 1]`. */
  densityCeiling: number;
  /** `true` durante ambientação segura inicial ou respiro pós-portal. */
  isInBreather: boolean;
  /** Tempo restante de respiro/ambientação segura em segundos (s). */
  breatherRemainingSec: number;
  /** `true` somente no tick em que o portal de próximo distrito é cruzado. */
  portalTriggered: boolean;
}

type MutablePortalPayload = {
  -readonly [K in keyof GameEventMap['track:district_portal']]: GameEventMap['track:district_portal'][K];
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Cria um objeto `SawtoothState` pré-alocado para reuso frame a frame. */
export function createSawtoothState(): SawtoothState {
  return {
    districtIndex: 0,
    cycleTimeSec: 0,
    phase: 'intro',
    difficultyBand: 0,
    normalizedIntensity: 0,
    targetSpeedMps: 0,
    speedFloorMps: 0,
    speedCeilingMps: 0,
    obstacleDensity: 0,
    densityFloor: 0,
    densityCeiling: 0,
    isInBreather: true,
    breatherRemainingSec: DEFAULT_SAWTOOTH_CONFIG.safeIntroSec,
    portalTriggered: false,
  };
}

/** Avaliador determinístico zero-GC da curva sawtooth por distrito. */
export class DifficultyCurve {
  readonly config: SawtoothDifficultyConfig;
  private lastDistrictIndex = 0;
  private districtStartElapsedSec = 0;
  private lastElapsedRunSec = 0;
  private portalNotifiedThisTick = false;
  private useAnchoredCycleStart = false;
  private portalTriggeredByTrackOverride = false;

  private readonly state: SawtoothState = createSawtoothState();
  private readonly portalPayload: MutablePortalPayload = {
    districtIndex: 0,
    distanceMeters: 0,
    breatherDurationSec: DEFAULT_SAWTOOTH_CONFIG.postPortalBreatherSec,
  };

  constructor(config: SawtoothDifficultyConfig = DEFAULT_SAWTOOTH_CONFIG) {
    this.config = config;
    this.state.breatherRemainingSec = config.safeIntroSec;
    this.portalPayload.breatherDurationSec = config.postPortalBreatherSec;
  }

  private isTrackDriven(): boolean {
    return (
      this.portalTriggeredByTrackOverride ||
      this.config.portalTriggeredByTrack === true
    );
  }

  /** Ativa/desativa o avanço de distrito controlado pelo portal físico da pista. */
  setPortalTriggeredByTrack(enabled: boolean): void {
    this.portalTriggeredByTrackOverride = enabled;
  }

  /** Retorna o índice do distrito atual (`0`-based). */
  getDistrictIndex(): number {
    return this.lastDistrictIndex;
  }

  /**
   * Retorna quantos segundos faltam para o fim do ciclo atual (portal).
   * Retorna `0` quando o ciclo já atingiu o ponto de agendamento/clímax final.
   */
  getTimeToNextPortalSec(): number {
    const cycleDuration = this.getCycleDurationSec(this.state.districtIndex);
    const remaining = cycleDuration - this.state.cycleTimeSec;
    return remaining > 0 ? remaining : 0;
  }

  /**
   * Notifica que o corredor cruzou fisicamente o portal de próximo distrito.
   * Avança `districtIndex`, ancora o início do novo ciclo no tempo atual e entra
   * na fase `breather` (5 s). Idempotente dentro do mesmo tick.
   */
  notifyPortalCrossed(): void {
    if (this.portalNotifiedThisTick) {
      return;
    }
    this.portalNotifiedThisTick = true;
    this.lastDistrictIndex += 1;
    this.districtStartElapsedSec = this.lastElapsedRunSec;
    this.useAnchoredCycleStart = true;

    const cfg = this.config;
    this.state.districtIndex = this.lastDistrictIndex;
    this.state.cycleTimeSec = 0;
    this.state.phase = 'breather';
    this.state.difficultyBand = 0;
    this.state.normalizedIntensity = 0;
    this.state.obstacleDensity = 0;
    this.state.isInBreather = true;
    this.state.breatherRemainingSec = cfg.postPortalBreatherSec;
    this.state.portalTriggered = true;
  }

  /** Duração total de um ciclo de distrito (`0` inclui intro; `>=1` inclui respiro pós-portal). */
  getCycleDurationSec(districtIndex: number): number {
    const safeSec =
      districtIndex <= 0
        ? this.config.safeIntroSec
        : this.config.postPortalBreatherSec;
    return safeSec + this.config.rampSec + this.config.climaxSec;
  }

  /**
   * Avalia a curva de forma pura para um tempo decorrido em segundos (`elapsedRunSec`).
   * Escreve o resultado em `out` (ou no estado interno reutilizado) sem alocar.
   */
  evaluate(
    elapsedRunSec: number,
    baseSpeedMps: number,
    maxSpeedMps: number,
    out: SawtoothState = this.state,
  ): SawtoothState {
    const tTotal = elapsedRunSec > 0 && Number.isFinite(elapsedRunSec) ? elapsedRunSec : 0;
    const cfg = this.config;
    const isInternalState = out === this.state;

    if (isInternalState) {
      this.lastElapsedRunSec = tTotal;
      this.portalNotifiedThisTick = false;
    }

    const firstCycleSec = this.getCycleDurationSec(0);
    const nextCycleSec = this.getCycleDurationSec(1);

    let districtIndex = 0;
    let cycleTimeSec = tTotal;

    if (isInternalState && (this.isTrackDriven() || this.useAnchoredCycleStart)) {
      districtIndex = this.lastDistrictIndex;
      cycleTimeSec = Math.max(0, tTotal - this.districtStartElapsedSec);
      const currentCycleSec = this.getCycleDurationSec(districtIndex);
      if (cycleTimeSec >= currentCycleSec) {
        if (this.isTrackDriven()) {
          // Aguarda cruzamento físico do portal mantendo intensidade de clímax.
          cycleTimeSec = currentCycleSec;
        } else {
          const overflow = cycleTimeSec - currentCycleSec;
          const extraDistricts = 1 + Math.floor(overflow / nextCycleSec);
          districtIndex += extraDistricts;
          cycleTimeSec = overflow % nextCycleSec;
        }
      }
    } else if (tTotal >= firstCycleSec) {
      const afterFirst = tTotal - firstCycleSec;
      districtIndex = 1 + Math.floor(afterFirst / nextCycleSec);
      cycleTimeSec = afterFirst % nextCycleSec;
    }

    const safeSec = districtIndex === 0 ? cfg.safeIntroSec : cfg.postPortalBreatherSec;
    const rampEndSec = safeSec + cfg.rampSec;

    let phase: SawtoothPhase;
    let difficultyBand: DifficultyBand;
    let normalizedIntensity: number;
    let isInBreather: boolean;
    let breatherRemainingSec: number;

    if (cycleTimeSec < safeSec) {
      phase = districtIndex === 0 ? 'intro' : 'breather';
      difficultyBand = 0;
      normalizedIntensity = 0;
      isInBreather = true;
      breatherRemainingSec = safeSec - cycleTimeSec;
    } else if (cycleTimeSec < rampEndSec) {
      phase = 'ramp';
      const rampProgress = (cycleTimeSec - safeSec) / cfg.rampSec;
      // Escala suave com leve curva quadrática para tensão crescente legível.
      normalizedIntensity = clamp01(0.15 + rampProgress * 0.65);
      difficultyBand = rampProgress < 0.5 ? 1 : 2;
      isInBreather = false;
      breatherRemainingSec = 0;
    } else {
      phase = 'climax';
      const climaxProgress = clamp01((cycleTimeSec - rampEndSec) / cfg.climaxSec);
      normalizedIntensity = clamp01(0.8 + climaxProgress * 0.2);
      difficultyBand = 3;
      isInBreather = false;
      breatherRemainingSec = 0;
    }

    // Piso e teto de velocidade sobem a cada distrito completo (limitados a maxSpeedMps).
    const speedSpan = Math.max(0, maxSpeedMps - baseSpeedMps);
    const floorRatio = clamp01(districtIndex * cfg.speedFloorStepRatio);
    const ceilingRatio = clamp01(
      cfg.initialSpeedCeilingRatio + districtIndex * cfg.speedCeilingStepRatio,
    );
    const speedFloorMps = baseSpeedMps + speedSpan * floorRatio;
    const speedCeilingMps = Math.max(
      speedFloorMps,
      baseSpeedMps + speedSpan * ceilingRatio,
    );
    const targetSpeedMps =
      speedFloorMps + (speedCeilingMps - speedFloorMps) * normalizedIntensity;

    // Piso e teto de densidade sobem a cada distrito completo (teto 1.0).
    const densityFloor = clamp01(
      cfg.initialDensityFloor + districtIndex * cfg.densityFloorStep,
    );
    const densityCeiling = Math.max(
      densityFloor,
      clamp01(cfg.initialDensityCeiling + districtIndex * cfg.densityCeilingStep),
    );
    const obstacleDensity = isInBreather
      ? 0
      : densityFloor + (densityCeiling - densityFloor) * normalizedIntensity;

    out.districtIndex = districtIndex;
    out.cycleTimeSec = cycleTimeSec;
    out.phase = phase;
    out.difficultyBand = difficultyBand;
    out.normalizedIntensity = normalizedIntensity;
    out.targetSpeedMps = targetSpeedMps;
    out.speedFloorMps = speedFloorMps;
    out.speedCeilingMps = speedCeilingMps;
    out.obstacleDensity = obstacleDensity;
    out.densityFloor = densityFloor;
    out.densityCeiling = densityCeiling;
    out.isInBreather = isInBreather;
    out.breatherRemainingSec = breatherRemainingSec;
    out.portalTriggered = false;

    return out;
  }

  /**
   * Atualiza a curva com estado de transição de distrito e emite
   * `'track:district_portal'` uma vez a cada portal cruzado (zero-GC).
   * Quando `portalTriggeredByTrack` está ativo, apenas `notifyPortalCrossed()`
   * avança o distrito.
   */
  update(
    elapsedRunSec: number,
    baseSpeedMps: number,
    maxSpeedMps: number,
    distanceMeters: number,
    eventBus?: IEventBus,
  ): SawtoothState {
    const evaluated = this.evaluate(
      elapsedRunSec,
      baseSpeedMps,
      maxSpeedMps,
      this.state,
    );

    if (!this.isTrackDriven() && evaluated.districtIndex > this.lastDistrictIndex) {
      this.lastDistrictIndex = evaluated.districtIndex;
      this.portalNotifiedThisTick = true;
      evaluated.portalTriggered = true;

      if (eventBus !== undefined) {
        this.portalPayload.districtIndex = evaluated.districtIndex;
        this.portalPayload.distanceMeters = distanceMeters;
        this.portalPayload.breatherDurationSec = this.config.postPortalBreatherSec;
        eventBus.emit('track:district_portal', this.portalPayload);
      }
    }

    return evaluated;
  }

  /** Retorna o último estado avaliado sem alocar. */
  getState(): SawtoothState {
    return this.state;
  }

  /** Reinicia o rastreamento de distrito para uma nova corrida. */
  reset(): void {
    this.lastDistrictIndex = 0;
    this.districtStartElapsedSec = 0;
    this.lastElapsedRunSec = 0;
    this.portalNotifiedThisTick = false;
    this.useAnchoredCycleStart = false;
    this.state.districtIndex = 0;
    this.state.cycleTimeSec = 0;
    this.state.phase = 'intro';
    this.state.difficultyBand = 0;
    this.state.normalizedIntensity = 0;
    this.state.targetSpeedMps = 0;
    this.state.speedFloorMps = 0;
    this.state.speedCeilingMps = 0;
    this.state.obstacleDensity = 0;
    this.state.densityFloor = this.config.initialDensityFloor;
    this.state.densityCeiling = this.config.initialDensityCeiling;
    this.state.isInBreather = true;
    this.state.breatherRemainingSec = this.config.safeIntroSec;
    this.state.portalTriggered = false;
  }
}

/** Cria uma nova instância de `DifficultyCurve`. */
export function createDifficultyCurve(
  config: SawtoothDifficultyConfig = DEFAULT_SAWTOOTH_CONFIG,
): DifficultyCurve {
  return new DifficultyCurve(config);
}
