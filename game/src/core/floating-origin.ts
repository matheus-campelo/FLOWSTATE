/**
 * FLOWSTATE — Floating Origin determinístico (rebasing a cada 1000 m).
 *
 * Mantém as coordenadas locais de mundo próximas de zero para evitar perda de
 * precisão float32 em WebGL mobile durante corridas longas.
 */

import {
  FLOATING_ORIGIN_THRESHOLD_METERS,
  type GameEventMap,
  type IEventBus,
} from './contracts';

type MutableRebasePayload = {
  -readonly [K in keyof GameEventMap['track:floating_origin_rebase']]: GameEventMap['track:floating_origin_rebase'][K];
};

/** Controlador de rebasing longitudinal zero-GC. */
export class FloatingOrigin {
  readonly thresholdMeters: number;
  private totalOriginOffsetMeters = 0;

  // Payload pré-alocado para emissão zero-GC no EventBus.
  private readonly rebasePayload: MutableRebasePayload = {
    shiftMeters: 0,
    totalOriginOffsetMeters: 0,
  };

  constructor(thresholdMeters = FLOATING_ORIGIN_THRESHOLD_METERS) {
    this.thresholdMeters =
      thresholdMeters > 0 ? thresholdMeters : FLOATING_ORIGIN_THRESHOLD_METERS;
  }

  /**
   * Avalia a coordenada longitudinal local (`localZ`). Caso atinja ou supere
   * `thresholdMeters`, calcula o deslocamento múltiplo do limiar, acumula o
   * offset total, emite `'track:floating_origin_rebase'` (se `eventBus` fornecido)
   * e retorna o delta consumido em metros (m).
   */
  checkAndRebase(localZ: number, eventBus?: IEventBus): number {
    if (localZ < this.thresholdMeters) {
      return 0;
    }

    const multiples = Math.floor(localZ / this.thresholdMeters);
    const shiftMeters = multiples * this.thresholdMeters;
    this.totalOriginOffsetMeters += shiftMeters;

    if (eventBus !== undefined) {
      this.rebasePayload.shiftMeters = shiftMeters;
      this.rebasePayload.totalOriginOffsetMeters = this.totalOriginOffsetMeters;
      eventBus.emit('track:floating_origin_rebase', this.rebasePayload);
    }

    return shiftMeters;
  }

  /** Offset total já subtraído do espaço local desde o início da corrida (m). */
  getTotalOriginOffsetMeters(): number {
    return this.totalOriginOffsetMeters;
  }

  /** Reinicia o deslocamento acumulado para uma nova corrida. */
  reset(): void {
    this.totalOriginOffsetMeters = 0;
    this.rebasePayload.shiftMeters = 0;
    this.rebasePayload.totalOriginOffsetMeters = 0;
  }
}

/** Cria uma nova instância de `FloatingOrigin`. */
export function createFloatingOrigin(
  thresholdMeters = FLOATING_ORIGIN_THRESHOLD_METERS,
): FloatingOrigin {
  return new FloatingOrigin(thresholdMeters);
}
