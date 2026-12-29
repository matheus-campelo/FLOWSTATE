/**
 * FLOWSTATE — Acumulador de passo fixo (60 Hz) desacoplado do render.
 *
 * Aplica clamp anti-spiral (`maxFrameDtSec = 0.05`) e retorna sempre o mesmo
 * objeto `FixedLoopStepResult` pré-alocado para manter zero GC por frame.
 */

import { FIXED_TIMESTEP_SEC } from './contracts';

/** Clamp padrão anti-spiral em segundos (50 ms = máx. 3 passos por frame nominal). */
export const DEFAULT_MAX_FRAME_DT_SEC = 0.05;

/** Teto defensivo de sub-passos em uma única chamada de `advance`. */
export const DEFAULT_MAX_STEPS_PER_FRAME = 8;

/** Resultado reutilizável (zero-GC) do acumulador de passo fixo. */
export interface FixedLoopStepResult {
  /** Número de passos fixos (`fixedDtSec`) a executar neste frame. */
  steps: number;
  /** Fator de interpolação `[0, 1)` entre o estado anterior e o atual para o render. */
  alpha: number;
  /** Delta do frame após sanitização e clamp anti-spiral em segundos (s). */
  clampedDtSec: number;
}

export interface FixedLoopOptions {
  /** Duração de cada passo de simulação em segundos (padrão `1/60`). */
  readonly fixedDtSec?: number;
  /** Delta máximo aceito por frame antes do clamp anti-spiral em segundos (padrão `0.05`). */
  readonly maxFrameDtSec?: number;
  /** Teto defensivo de passos por frame (padrão `8`). */
  readonly maxStepsPerFrame?: number;
}

/** Controlador de acumulador de passo fixo sem alocação por frame. */
export class FixedLoop {
  readonly fixedDtSec: number;
  readonly maxFrameDtSec: number;
  readonly maxStepsPerFrame: number;

  private accumulatorSec = 0;
  private readonly result: FixedLoopStepResult = {
    steps: 0,
    alpha: 0,
    clampedDtSec: 0,
  };

  constructor(options: FixedLoopOptions = {}) {
    const fixedDt = options.fixedDtSec ?? FIXED_TIMESTEP_SEC;
    const maxFrameDt = options.maxFrameDtSec ?? DEFAULT_MAX_FRAME_DT_SEC;
    const maxSteps = options.maxStepsPerFrame ?? DEFAULT_MAX_STEPS_PER_FRAME;

    this.fixedDtSec = fixedDt > 0 ? fixedDt : FIXED_TIMESTEP_SEC;
    this.maxFrameDtSec = maxFrameDt > 0 ? maxFrameDt : DEFAULT_MAX_FRAME_DT_SEC;
    this.maxStepsPerFrame = Math.max(1, Math.floor(maxSteps));
  }

  /**
   * Avança o acumulador com o `rawFrameDtSec` vindo do `requestAnimationFrame`
   * e retorna uma referência reutilizada para `{ steps, alpha, clampedDtSec }`.
   */
  advance(rawFrameDtSec: number): FixedLoopStepResult {
    let clamped = 0;
    if (Number.isFinite(rawFrameDtSec) && rawFrameDtSec > 0) {
      clamped =
        rawFrameDtSec > this.maxFrameDtSec ? this.maxFrameDtSec : rawFrameDtSec;
    }

    this.accumulatorSec += clamped;

    let steps = 0;
    while (
      this.accumulatorSec + 1e-12 >= this.fixedDtSec &&
      steps < this.maxStepsPerFrame
    ) {
      this.accumulatorSec -= this.fixedDtSec;
      steps += 1;
    }

    if (this.accumulatorSec < 0) {
      this.accumulatorSec = 0;
    }

    // Se bateu no teto de passos, descarta o excesso para evitar spiral of death.
    if (steps >= this.maxStepsPerFrame && this.accumulatorSec >= this.fixedDtSec) {
      this.accumulatorSec = this.accumulatorSec % this.fixedDtSec;
    }

    this.result.steps = steps;
    this.result.alpha = this.accumulatorSec / this.fixedDtSec;
    this.result.clampedDtSec = clamped;
    return this.result;
  }

  /** Tempo residual acumulado em segundos (s). */
  getAccumulatorSec(): number {
    return this.accumulatorSec;
  }

  /** Limpa o acumulador e o resultado reutilizável (início/reinício de corrida). */
  reset(): void {
    this.accumulatorSec = 0;
    this.result.steps = 0;
    this.result.alpha = 0;
    this.result.clampedDtSec = 0;
  }
}

/** Cria uma instância de `FixedLoop` com parâmetros do contrato 60 Hz. */
export function createFixedLoop(options: FixedLoopOptions = {}): FixedLoop {
  return new FixedLoop(options);
}
