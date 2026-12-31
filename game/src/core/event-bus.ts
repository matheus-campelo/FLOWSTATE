/**
 * FLOWSTATE — EventBus síncrono zero-GC sobre `GameEventMap`.
 *
 * Pré-aloca um slot/array por evento conhecido no construtor.
 * O caminho quente (`emit`) itera por índice sem alocar objetos, arrays ou closures.
 * Remoções durante um `emit` são marcadas in-place e compactadas ao final do ciclo.
 */

import {
  type GameEventListener,
  type GameEventMap,
  type GameEventName,
  type IEventBus,
} from './contracts';

type AnyGameListener = (payload: never) => void;

interface EventChannel {
  readonly listeners: (AnyGameListener | null)[];
  count: number;
  emittingDepth: number;
  needsCompact: boolean;
}

/**
 * Registro exaustivo de eventos para garantir em tempo de compilação
 * que nenhum evento de `GameEventMap` fique sem canal pré-alocado.
 */
const ALL_EVENT_KEYS_RECORD: Readonly<Record<GameEventName, true>> = {
  'run:start': true,
  'run:end': true,
  'run:revive': true,
  'player:lane_change': true,
  'player:jump': true,
  'player:vault': true,
  'player:slide': true,
  'player:wall_run_start': true,
  'player:wall_run_end': true,
  'player:land': true,
  'player:near_miss': true,
  'player:stumble': true,
  'player:death': true,
  'collectible:pickup': true,
  'style:rank_change': true,
  'rhythm:beat': true,
  'rhythm:on_beat': true,
  'track:floating_origin_rebase': true,
  'track:district_portal': true,
  'transition:prepare': true,
  'transition:start': true,
  'transition:complete': true,
  'hitstop:trigger': true,
  'perf:quality_change': true,
  'combo:trick': true,
  'combo:cash_in': true,
  'combo:bail': true,
  'qte:start': true,
  'qte:resolve': true,
  'overdrive:start': true,
  'overdrive:end': true,
};

const ALL_EVENT_NAMES: readonly GameEventName[] = Object.keys(
  ALL_EVENT_KEYS_RECORD,
) as GameEventName[];

function createChannel(initialCapacity: number): EventChannel {
  const listeners = new Array<AnyGameListener | null>(initialCapacity);
  for (let i = 0; i < initialCapacity; i += 1) {
    listeners[i] = null;
  }
  return {
    listeners,
    count: 0,
    emittingDepth: 0,
    needsCompact: false,
  };
}

function compactChannel(channel: EventChannel): void {
  const list = channel.listeners;
  let writeIdx = 0;
  const currentCount = channel.count;
  for (let readIdx = 0; readIdx < currentCount; readIdx += 1) {
    const fn = list[readIdx] ?? null;
    if (fn !== null) {
      if (writeIdx !== readIdx) {
        list[writeIdx] = fn;
      }
      writeIdx += 1;
    }
  }
  for (let i = writeIdx; i < currentCount; i += 1) {
    list[i] = null;
  }
  channel.count = writeIdx;
  channel.needsCompact = false;
}

/** Implementação tipada e pré-alocada de `IEventBus` para hot paths 60 Hz. */
export class EventBus implements IEventBus {
  private readonly channels: Record<GameEventName, EventChannel>;

  constructor(initialCapacityPerEvent = 8) {
    const cap = Math.max(1, initialCapacityPerEvent);
    const channels = {} as Record<GameEventName, EventChannel>;
    for (let i = 0; i < ALL_EVENT_NAMES.length; i += 1) {
      const key = ALL_EVENT_NAMES[i];
      if (key !== undefined) {
        channels[key] = createChannel(cap);
      }
    }
    this.channels = channels;
  }

  on<K extends GameEventName>(
    event: K,
    listener: GameEventListener<K>,
  ): () => void {
    const channel = this.channels[event];
    const fn = listener as unknown as AnyGameListener;

    for (let i = 0; i < channel.count; i += 1) {
      if (channel.listeners[i] === fn) {
        return () => {
          this.off(event, listener);
        };
      }
    }

    if (channel.count >= channel.listeners.length) {
      channel.listeners.push(fn);
    } else {
      channel.listeners[channel.count] = fn;
    }
    channel.count += 1;

    return () => {
      this.off(event, listener);
    };
  }

  off<K extends GameEventName>(event: K, listener: GameEventListener<K>): void {
    const channel = this.channels[event];
    const fn = listener as unknown as AnyGameListener;

    for (let i = 0; i < channel.count; i += 1) {
      if (channel.listeners[i] === fn) {
        channel.listeners[i] = null;
        if (channel.emittingDepth > 0) {
          channel.needsCompact = true;
        } else {
          compactChannel(channel);
        }
        return;
      }
    }
  }

  /**
   * Emite um evento de forma síncrona e sem alocações.
   * Reutilize o objeto `payload` no emissor para garantir zero GC por frame.
   */
  emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void {
    const channel = this.channels[event];
    const snapshotCount = channel.count;
    if (snapshotCount === 0) {
      return;
    }

    channel.emittingDepth += 1;
    const list = channel.listeners;
    const typedPayload = payload as never;
    try {
      for (let i = 0; i < snapshotCount; i += 1) {
        const fn = list[i];
        if (fn !== null && fn !== undefined) {
          fn(typedPayload);
        }
      }
    } finally {
      channel.emittingDepth -= 1;
      if (channel.emittingDepth === 0 && channel.needsCompact) {
        compactChannel(channel);
      }
    }
  }

  clear(): void {
    for (let i = 0; i < ALL_EVENT_NAMES.length; i += 1) {
      const key = ALL_EVENT_NAMES[i];
      if (key === undefined) {
        continue;
      }
      const channel = this.channels[key];
      const list = channel.listeners;
      for (let j = 0; j < channel.count; j += 1) {
        list[j] = null;
      }
      if (channel.emittingDepth > 0) {
        channel.needsCompact = true;
      } else {
        channel.count = 0;
        channel.needsCompact = false;
      }
    }
  }

  /** Retorna a quantidade de listeners ativos para um evento (ou total geral). */
  listenerCount(event?: GameEventName): number {
    if (event !== undefined) {
      const channel = this.channels[event];
      let active = 0;
      for (let i = 0; i < channel.count; i += 1) {
        if (channel.listeners[i] !== null) {
          active += 1;
        }
      }
      return active;
    }

    let total = 0;
    for (let i = 0; i < ALL_EVENT_NAMES.length; i += 1) {
      const key = ALL_EVENT_NAMES[i];
      if (key !== undefined) {
        total += this.listenerCount(key);
      }
    }
    return total;
  }
}

/** Cria uma nova instância pré-alocada de `EventBus`. */
export function createEventBus(initialCapacityPerEvent = 8): EventBus {
  return new EventBus(initialCapacityPerEvent);
}
