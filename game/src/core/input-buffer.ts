/**
 * FLOWSTATE — Input Buffer zero-GC, Coyote Time (100 ms), reconhecedor touch
 * calibrado para polegar em retrato e mapeamento opcional de teclado dev.
 *
 * Regras:
 * - ZERO imports de DOM/WebGL/Three/Capacitor (interfaces estruturais mínimas).
 * - Todas as janelas temporais são expressas em segundos (`dt`), nunca frames.
 * - `double_tap` é estruturado, porém ignorado quando `controlConfig.doubleTapEnabled === false` (padrão M0).
 */

import {
  DEFAULT_CONTROL_CONFIG,
  DEFAULT_MOVEMENT_CONTRACT,
  type ControlConfig,
  type GestureType,
  type InputEvent,
} from './contracts';

const DEFAULT_RING_CAPACITY = 16;

/** Cria um slot vazio e pré-alocado de `InputEvent`. */
function createEmptyInputSlot(): InputEvent {
  return {
    gesture: 'tap',
    timestampSec: 0,
    bufferedRemainingSec: 0,
    consumed: true,
    pointerXNorm: 0.5,
    pointerYNorm: 0.5,
    active: false,
  };
}

export interface InputBufferOptions {
  /** Capacidade fixa do ring buffer (padrão `16`). */
  readonly capacity?: number;
  /** Janela do input buffer em segundos (`dt`, padrão `0.17 s`). */
  readonly bufferWindowSec?: number;
  /** Janela de coyote time em segundos (`dt`, padrão `0.10 s`). */
  readonly coyoteWindowSec?: number;
  /** Configuração de controles (padrão `DEFAULT_CONTROL_CONFIG`). */
  readonly controlConfig?: ControlConfig;
}

/** Ring buffer fixo pré-alocado de gestos + gerenciador de coyote time. */
export class InputBuffer {
  readonly capacity: number;

  private readonly slots: InputEvent[];
  private head = 0;
  private count = 0;
  private bufferWindowSec: number;
  private coyoteWindowSec: number;
  private coyoteRemainingSec = 0;
  private controlConfig: ControlConfig;

  constructor(options: InputBufferOptions = {}) {
    const cap = Math.max(4, Math.floor(options.capacity ?? DEFAULT_RING_CAPACITY));
    this.capacity = cap;
    this.slots = new Array<InputEvent>(cap);
    for (let i = 0; i < cap; i += 1) {
      this.slots[i] = createEmptyInputSlot();
    }

    this.bufferWindowSec =
      options.bufferWindowSec ?? DEFAULT_MOVEMENT_CONTRACT.inputBufferSec;
    this.coyoteWindowSec =
      options.coyoteWindowSec ?? DEFAULT_MOVEMENT_CONTRACT.coyoteTimeSec;
    this.controlConfig = options.controlConfig ?? DEFAULT_CONTROL_CONFIG;
  }

  getBufferWindowSec(): number {
    return this.bufferWindowSec;
  }

  setBufferWindowSec(windowSec: number): void {
    this.bufferWindowSec = windowSec > 0 ? windowSec : 0;
  }

  getCoyoteWindowSec(): number {
    return this.coyoteWindowSec;
  }

  setCoyoteWindowSec(windowSec: number): void {
    this.coyoteWindowSec = windowSec > 0 ? windowSec : 0;
  }

  getControlConfig(): ControlConfig {
    return this.controlConfig;
  }

  setControlConfig(config: ControlConfig): void {
    this.controlConfig = config;
  }

  /**
   * Enfileira um gesto no ring buffer pré-alocado.
   * Retorna `false` quando o gesto é ignorado (ex.: `double_tap` desabilitado no M0).
   */
  push(
    gesture: GestureType,
    timestampSec: number,
    pointerXNorm = 0.5,
    pointerYNorm = 0.5,
  ): boolean {
    if (gesture === 'double_tap' && !this.controlConfig.doubleTapEnabled) {
      return false;
    }

    let writeIdx: number;
    if (this.count < this.capacity) {
      writeIdx = (this.head + this.count) % this.capacity;
      this.count += 1;
    } else {
      // Buffer cheio: sobrescreve o slot mais antigo sem alocar.
      writeIdx = this.head;
      this.head = (this.head + 1) % this.capacity;
    }

    const slot = this.slots[writeIdx];
    if (slot === undefined) {
      return false;
    }

    slot.gesture = gesture;
    slot.timestampSec = timestampSec;
    slot.bufferedRemainingSec = this.bufferWindowSec;
    slot.consumed = false;
    slot.pointerXNorm =
      pointerXNorm < 0 ? 0 : pointerXNorm > 1 ? 1 : pointerXNorm;
    slot.pointerYNorm =
      pointerYNorm < 0 ? 0 : pointerYNorm > 1 ? 1 : pointerYNorm;
    slot.active = true;
    return true;
  }

  /** Atualiza as janelas temporais em segundos (`dt`), expirando gestos e coyote. */
  update(dtSec: number): void {
    if (dtSec <= 0 || !Number.isFinite(dtSec)) {
      return;
    }

    if (this.coyoteRemainingSec > 0) {
      this.coyoteRemainingSec -= dtSec;
      if (this.coyoteRemainingSec < 0) {
        this.coyoteRemainingSec = 0;
      }
    }

    for (let i = 0; i < this.capacity; i += 1) {
      const slot = this.slots[i];
      if (slot === undefined || !slot.active || slot.consumed) {
        continue;
      }
      slot.bufferedRemainingSec -= dtSec;
      if (slot.bufferedRemainingSec <= 0) {
        slot.bufferedRemainingSec = 0;
        slot.active = false;
        slot.consumed = true;
      }
    }
  }

  /** Consulta o gesto pendente mais antigo do tipo solicitado sem consumi-lo. */
  peek(gesture: GestureType): InputEvent | null {
    for (let i = 0; i < this.count; i += 1) {
      const idx = (this.head + i) % this.capacity;
      const slot = this.slots[idx];
      if (
        slot !== undefined &&
        slot.active &&
        !slot.consumed &&
        slot.bufferedRemainingSec > 0 &&
        slot.gesture === gesture
      ) {
        return slot;
      }
    }
    return null;
  }

  /** Retorna `true` se existir um gesto pendente válido do tipo informado. */
  hasPending(gesture: GestureType): boolean {
    return this.peek(gesture) !== null;
  }

  /** Consome o gesto pendente mais antigo do tipo solicitado. */
  consume(gesture: GestureType): InputEvent | null {
    const slot = this.peek(gesture);
    if (slot === null) {
      return null;
    }
    slot.consumed = true;
    slot.active = false;
    return slot;
  }

  /** Consome o gesto pendente mais antigo de qualquer tipo. */
  consumeNext(): InputEvent | null {
    for (let i = 0; i < this.count; i += 1) {
      const idx = (this.head + i) % this.capacity;
      const slot = this.slots[idx];
      if (
        slot !== undefined &&
        slot.active &&
        !slot.consumed &&
        slot.bufferedRemainingSec > 0
      ) {
        slot.consumed = true;
        slot.active = false;
        return slot;
      }
    }
    return null;
  }

  /** Conta quantos eventos ativos e não consumidos existem atualmente. */
  pendingCount(): number {
    let active = 0;
    for (let i = 0; i < this.capacity; i += 1) {
      const slot = this.slots[i];
      if (
        slot !== undefined &&
        slot.active &&
        !slot.consumed &&
        slot.bufferedRemainingSec > 0
      ) {
        active += 1;
      }
    }
    return active;
  }

  /** Concede janela de coyote time (em segundos; padrão `coyoteWindowSec`). */
  grantCoyote(durationSec?: number): void {
    const d = durationSec ?? this.coyoteWindowSec;
    this.coyoteRemainingSec = d > 0 ? d : 0;
  }

  /** Limpa o coyote time imediatamente (ex.: ao tocar o chão ou saltar). */
  clearCoyote(): void {
    this.coyoteRemainingSec = 0;
  }

  /** Verifica se o coyote time está ativo neste instante. */
  hasCoyote(): boolean {
    return this.coyoteRemainingSec > 0;
  }

  /** Retorna o tempo restante de coyote time em segundos (s). */
  getCoyoteRemainingSec(): number {
    return this.coyoteRemainingSec;
  }

  /** Consome o coyote time se estiver disponível. */
  consumeCoyote(): boolean {
    if (this.coyoteRemainingSec <= 0) {
      return false;
    }
    this.coyoteRemainingSec = 0;
    return true;
  }

  /** Reseta buffer e coyote time sem realocar memória. */
  clear(): void {
    for (let i = 0; i < this.capacity; i += 1) {
      const slot = this.slots[i];
      if (slot !== undefined) {
        slot.active = false;
        slot.consumed = true;
        slot.bufferedRemainingSec = 0;
        slot.timestampSec = 0;
      }
    }
    this.head = 0;
    this.count = 0;
    this.coyoteRemainingSec = 0;
  }
}

// ============================================================================
// Reconhecedor Touch Mobile (Puro, sem dependência de DOM)
// ============================================================================

/** Amostra mínima de ponteiro para reconhecimento touch puro/testável em Node. */
export interface TouchPointSample {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly timeSec: number;
  readonly viewportWidth?: number;
  readonly viewportHeight?: number;
}

/**
 * Calibração para uso one-handed em retrato:
 * gestos iniciados no terço inferior (`yNorm >= 0.62`) aceitam limiar de arraste
 * 15% menor para favorecer o arco natural do polegar.
 */
const THUMB_ZONE_START_Y_NORM = 0.62;
const THUMB_ZONE_THRESHOLD_FACTOR = 0.85;
/** Fator de tolerância para toque considerado estático antes de virar swipe. */
const HOLD_MOVE_CANCEL_FACTOR = 0.7;

export interface TouchGestureRecognizerOptions {
  readonly controlConfig?: ControlConfig;
  readonly defaultViewportWidth?: number;
  readonly defaultViewportHeight?: number;
}

/** Reconhecedor puro de 4 swipes, tap, hold e double-tap (desacoplado de DOM). */
export class TouchGestureRecognizer {
  private readonly buffer: InputBuffer;
  private controlConfig: ControlConfig;
  private viewportWidth: number;
  private viewportHeight: number;

  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private startTimeSec = 0;
  private startXNorm = 0.5;
  private startYNorm = 0.5;
  private swipeFired = false;
  private holdActive = false;
  private lastTapTimeSec = -10;
  private lastTapX = 0;
  private lastTapY = 0;

  constructor(buffer: InputBuffer, options: TouchGestureRecognizerOptions = {}) {
    this.buffer = buffer;
    this.controlConfig = options.controlConfig ?? buffer.getControlConfig();
    this.viewportWidth = options.defaultViewportWidth ?? 390;
    this.viewportHeight = options.defaultViewportHeight ?? 844;
  }

  setControlConfig(config: ControlConfig): void {
    this.controlConfig = config;
    this.buffer.setControlConfig(config);
  }

  setViewportSize(width: number, height: number): void {
    if (width > 0) {
      this.viewportWidth = width;
    }
    if (height > 0) {
      this.viewportHeight = height;
    }
  }

  private getEffectiveSwipeThresholdPx(): number {
    const base = this.controlConfig.swipeThresholdPx;
    return this.startYNorm >= THUMB_ZONE_START_Y_NORM
      ? base * THUMB_ZONE_THRESHOLD_FACTOR
      : base;
  }

  private normX(x: number, vw?: number): number {
    const w = vw !== undefined && vw > 0 ? vw : this.viewportWidth;
    const n = x / w;
    return n < 0 ? 0 : n > 1 ? 1 : n;
  }

  private normY(y: number, vh?: number): number {
    const h = vh !== undefined && vh > 0 ? vh : this.viewportHeight;
    const n = y / h;
    return n < 0 ? 0 : n > 1 ? 1 : n;
  }

  pointerDown(sample: TouchPointSample): void {
    // One-handed: mantém o primeiro dedo ativo até soltar.
    if (this.activePointerId !== null) {
      return;
    }
    this.activePointerId = sample.id;
    this.startX = sample.x;
    this.startY = sample.y;
    this.lastX = sample.x;
    this.lastY = sample.y;
    this.startTimeSec = sample.timeSec;
    this.startXNorm = this.normX(sample.x, sample.viewportWidth);
    this.startYNorm = this.normY(sample.y, sample.viewportHeight);
    this.swipeFired = false;
    this.holdActive = false;
  }

  pointerMove(sample: TouchPointSample): GestureType | null {
    if (this.activePointerId !== sample.id) {
      return null;
    }

    this.lastX = sample.x;
    this.lastY = sample.y;

    const dx = sample.x - this.startX;
    const dy = sample.y - this.startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const threshold = this.getEffectiveSwipeThresholdPx();

    // Se já virou swipe, permite apenas encerração no pointerUp (evita spam no mesmo arraste).
    if (!this.swipeFired && (absDx >= threshold || absDy >= threshold)) {
      let gesture: GestureType;
      if (absDx > absDy) {
        gesture = dx > 0 ? 'swipe_right' : 'swipe_left';
      } else {
        gesture = dy > 0 ? 'swipe_down' : 'swipe_up';
      }
      this.swipeFired = true;
      this.buffer.push(
        gesture,
        sample.timeSec,
        this.startXNorm,
        this.startYNorm,
      );
      return gesture;
    }

    return this.update(sample.timeSec);
  }

  /** Verifica se o toque parado atingiu `holdThresholdSec` para emitir `hold_start`. */
  update(nowSec: number): GestureType | null {
    if (
      this.activePointerId === null ||
      this.holdActive ||
      this.swipeFired
    ) {
      return null;
    }

    const dx = this.lastX - this.startX;
    const dy = this.lastY - this.startY;
    const dist = Math.hypot(dx, dy);
    const holdMoveLimit =
      this.getEffectiveSwipeThresholdPx() * HOLD_MOVE_CANCEL_FACTOR;

    if (
      nowSec - this.startTimeSec >= this.controlConfig.holdThresholdSec &&
      dist <= holdMoveLimit
    ) {
      this.holdActive = true;
      this.buffer.push(
        'hold_start',
        nowSec,
        this.startXNorm,
        this.startYNorm,
      );
      return 'hold_start';
    }

    return null;
  }

  pointerUp(sample: TouchPointSample): GestureType | null {
    if (this.activePointerId !== sample.id) {
      return null;
    }

    let emitted: GestureType | null = null;
    const dx = sample.x - this.startX;
    const dy = sample.y - this.startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const threshold = this.getEffectiveSwipeThresholdPx();

    if (this.holdActive) {
      this.holdActive = false;
      this.buffer.push(
        'hold_end',
        sample.timeSec,
        this.startXNorm,
        this.startYNorm,
      );
      emitted = 'hold_end';
    } else if (!this.swipeFired && (absDx >= threshold || absDy >= threshold)) {
      const gesture: GestureType =
        absDx > absDy
          ? dx > 0
            ? 'swipe_right'
            : 'swipe_left'
          : dy > 0
            ? 'swipe_down'
            : 'swipe_up';
      this.buffer.push(
        gesture,
        sample.timeSec,
        this.startXNorm,
        this.startYNorm,
      );
      emitted = gesture;
    } else if (!this.swipeFired) {
      const dtSinceLastTap = sample.timeSec - this.lastTapTimeSec;
      const distSinceLastTap = Math.hypot(
        sample.x - this.lastTapX,
        sample.y - this.lastTapY,
      );
      const isDoubleTapCandidate =
        dtSinceLastTap > 0 &&
        dtSinceLastTap <= this.controlConfig.doubleTapWindowSec &&
        distSinceLastTap <= this.controlConfig.swipeThresholdPx * 1.5;

      if (isDoubleTapCandidate && this.controlConfig.doubleTapEnabled) {
        const accepted = this.buffer.push(
          'double_tap',
          sample.timeSec,
          this.startXNorm,
          this.startYNorm,
        );
        if (accepted) {
          emitted = 'double_tap';
          this.lastTapTimeSec = -10;
        }
      } else {
        this.buffer.push('tap', sample.timeSec, this.startXNorm, this.startYNorm);
        emitted = 'tap';
        this.lastTapTimeSec = sample.timeSec;
        this.lastTapX = sample.x;
        this.lastTapY = sample.y;
      }
    }

    this.activePointerId = null;
    this.swipeFired = false;
    return emitted;
  }

  pointerCancel(sample: TouchPointSample): GestureType | null {
    if (this.activePointerId !== sample.id) {
      return null;
    }

    let emitted: GestureType | null = null;
    if (this.holdActive) {
      this.holdActive = false;
      this.buffer.push(
        'hold_end',
        sample.timeSec,
        this.startXNorm,
        this.startYNorm,
      );
      emitted = 'hold_end';
    }

    this.activePointerId = null;
    this.swipeFired = false;
    return emitted;
  }

  isHoldActive(): boolean {
    return this.holdActive;
  }

  reset(): void {
    this.activePointerId = null;
    this.swipeFired = false;
    this.holdActive = false;
    this.lastTapTimeSec = -10;
  }
}

// ============================================================================
// Adaptadores Estruturais (Zero dependência de globals DOM)
// ============================================================================

/** Formato estrutural mínimo de PointerEvent aceito por `attachPointerHandlers`. */
export interface PointerEventLike {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp?: number;
}

/** Alvo estrutural mínimo (compatível com `HTMLElement` e mocks em Node). */
export interface PointerEventTargetLike {
  readonly clientWidth?: number;
  readonly clientHeight?: number;
  addEventListener(type: string, listener: (ev: PointerEventLike) => void): void;
  removeEventListener(
    type: string,
    listener: (ev: PointerEventLike) => void,
  ): void;
}

export interface AttachPointerOptions {
  /** Relógio monotônico em segundos (ex.: `() => performance.now() / 1000`). */
  readonly getTimeSec?: () => number;
}

/**
 * Conecta `pointerdown`/`pointermove`/`pointerup`/`pointercancel` a um
 * `TouchGestureRecognizer` sem importar APIs de DOM. Retorna função de limpeza.
 */
export function attachPointerHandlers(
  target: PointerEventTargetLike,
  recognizer: TouchGestureRecognizer,
  options: AttachPointerOptions = {},
): () => void {
  const resolveTime = (ev: PointerEventLike): number => {
    if (options.getTimeSec !== undefined) {
      return options.getTimeSec();
    }
    if (ev.timeStamp !== undefined && Number.isFinite(ev.timeStamp)) {
      return ev.timeStamp * 0.001;
    }
    return 0;
  };

  const sampleScratch: {
    id: number;
    x: number;
    y: number;
    timeSec: number;
    viewportWidth: number;
    viewportHeight: number;
  } = {
    id: 0,
    x: 0,
    y: 0,
    timeSec: 0,
    viewportWidth: 0,
    viewportHeight: 0,
  };

  const toSample = (ev: PointerEventLike): TouchPointSample => {
    sampleScratch.id = ev.pointerId;
    sampleScratch.x = ev.clientX;
    sampleScratch.y = ev.clientY;
    sampleScratch.timeSec = resolveTime(ev);
    sampleScratch.viewportWidth =
      target.clientWidth !== undefined && target.clientWidth > 0
        ? target.clientWidth
        : 0;
    sampleScratch.viewportHeight =
      target.clientHeight !== undefined && target.clientHeight > 0
        ? target.clientHeight
        : 0;
    return sampleScratch;
  };

  const onDown = (ev: PointerEventLike): void => {
    recognizer.pointerDown(toSample(ev));
  };
  const onMove = (ev: PointerEventLike): void => {
    recognizer.pointerMove(toSample(ev));
  };
  const onUp = (ev: PointerEventLike): void => {
    recognizer.pointerUp(toSample(ev));
  };
  const onCancel = (ev: PointerEventLike): void => {
    recognizer.pointerCancel(toSample(ev));
  };

  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onCancel);

  return () => {
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onCancel);
  };
}

// ============================================================================
// Helper Opcional de Teclado (Dev Desktop)
// ============================================================================

/** Mapeia códigos de teclado (Arrow/WASD/Space/Shift) para o vocabulário unificado. */
export function mapKeyboardCodeToGesture(code: string): GestureType | null {
  switch (code) {
    case 'ArrowLeft':
    case 'KeyA':
      return 'swipe_left';
    case 'ArrowRight':
    case 'KeyD':
      return 'swipe_right';
    case 'ArrowUp':
    case 'KeyW':
    case 'Space':
      return 'swipe_up';
    case 'ArrowDown':
    case 'KeyS':
      return 'swipe_down';
    case 'KeyE':
      return 'tap';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'hold_start';
    case 'KeyF':
      return 'double_tap';
    default:
      return null;
  }
}

export interface KeyboardEventLike {
  readonly code: string;
  readonly repeat?: boolean;
}

export interface KeyboardEventTargetLike {
  addEventListener(type: string, listener: (ev: KeyboardEventLike) => void): void;
  removeEventListener(
    type: string,
    listener: (ev: KeyboardEventLike) => void,
  ): void;
}

/** Conecta eventos de teclado desktop ao `InputBuffer` (dev/QA). Retorna cleanup. */
export function attachKeyboardHandlers(
  target: KeyboardEventTargetLike,
  buffer: InputBuffer,
  getTimeSec: () => number,
): () => void {
  const onKeyDown = (ev: KeyboardEventLike): void => {
    if (ev.repeat === true) {
      return;
    }
    const gesture = mapKeyboardCodeToGesture(ev.code);
    if (gesture !== null) {
      buffer.push(gesture, getTimeSec(), 0.5, 0.5);
    }
  };

  const onKeyUp = (ev: KeyboardEventLike): void => {
    if (ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') {
      buffer.push('hold_end', getTimeSec(), 0.5, 0.5);
    }
  };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);

  return () => {
    target.removeEventListener('keydown', onKeyDown);
    target.removeEventListener('keyup', onKeyUp);
  };
}

/** Cria uma instância padrão de `InputBuffer`. */
export function createInputBuffer(options: InputBufferOptions = {}): InputBuffer {
  return new InputBuffer(options);
}
