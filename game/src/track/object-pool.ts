/**
 * Pool genérico zero-GC com pré-aquecimento fatiado (`warmSlice`).
 *
 * Projetado para eliminar allocate/destroy em corrida e evitar frame spikes
 * ao pré-aquecer prefabs/objetos de uma nova zona (1–2 objetos por frame, <1 ms).
 */

export interface ObjectPoolOptions<T> {
  /** Fábrica que cria uma nova instância quando o pool está vazio ou em pré-aquecimento. */
  readonly factory: () => T;
  /** Callback executado ao devolver um objeto ao pool (e opcionalmente no reset). */
  readonly onRelease?: (item: T) => void;
  /** Callback executado ao adquirir um objeto do pool (opcional). */
  readonly onAcquire?: (item: T) => void;
  /** Quantidade máxima alvo de instâncias pré-aquecidas por `warmSlice`. */
  readonly initialCapacity?: number;
  /** Limite máximo rígido de instâncias armazenadas na lista livre (0 = ilimitado). */
  readonly maxFreeSize?: number;
}

export class ObjectPool<T> {
  private readonly factory: () => T;
  private readonly onRelease: ((item: T) => void) | undefined;
  private readonly onAcquire: ((item: T) => void) | undefined;
  private readonly maxFreeSize: number;
  private readonly targetWarmCapacity: number;

  private readonly freeList: T[] = [];
  private _activeCount = 0;
  private _totalCreated = 0;

  constructor(options: ObjectPoolOptions<T>) {
    this.factory = options.factory;
    this.onRelease = options.onRelease;
    this.onAcquire = options.onAcquire;
    this.targetWarmCapacity = Math.max(0, Math.floor(options.initialCapacity ?? 0));
    this.maxFreeSize = Math.max(0, Math.floor(options.maxFreeSize ?? 0));
  }

  /** Quantidade de objetos atualmente em uso fora do pool. */
  get activeCount(): number {
    return this._activeCount;
  }

  /** Quantidade de objetos prontos na lista livre. */
  get freeCount(): number {
    return this.freeList.length;
  }

  /** Total acumulado de instâncias criadas pela fábrica. */
  get totalCreated(): number {
    return this._totalCreated;
  }

  /**
   * Indica se o pool já atingiu a capacidade alvo de pré-aquecimento.
   */
  get isWarmed(): boolean {
    return this._totalCreated >= this.targetWarmCapacity;
  }

  /**
   * Pré-aquece o pool de forma fatiada, criando no máximo `budgetPerFrame`
   * objetos por chamada até atingir `initialCapacity` (ou `targetCapacity` informado).
   *
   * Retorna quantos objetos foram criados nesta fatia.
   */
  warmSlice(budgetPerFrame = 2, targetCapacity?: number): number {
    const budget = Math.max(0, Math.floor(budgetPerFrame));
    if (budget === 0) {
      return 0;
    }

    const goal =
      targetCapacity !== undefined
        ? Math.max(0, Math.floor(targetCapacity))
        : this.targetWarmCapacity;

    let createdThisSlice = 0;
    while (createdThisSlice < budget && this._totalCreated < goal) {
      if (this.maxFreeSize > 0 && this.freeList.length >= this.maxFreeSize) {
        break;
      }
      const item = this.factory();
      this._totalCreated += 1;
      if (this.onRelease !== undefined) {
        this.onRelease(item);
      }
      this.freeList.push(item);
      createdThisSlice += 1;
    }

    return createdThisSlice;
  }

  /**
   * Adquire um objeto do pool. Reutiliza da lista livre sempre que possível
   * (zero alocação em regime permanente).
   */
  acquire(): T {
    const pooled = this.freeList.pop();
    let item: T;
    if (pooled !== undefined) {
      item = pooled;
    } else {
      item = this.factory();
      this._totalCreated += 1;
    }

    this._activeCount += 1;
    if (this.onAcquire !== undefined) {
      this.onAcquire(item);
    }
    return item;
  }

  /**
   * Devolve um objeto ao pool para reutilização futura.
   */
  release(item: T): void {
    if (this._activeCount > 0) {
      this._activeCount -= 1;
    }
    if (this.onRelease !== undefined) {
      this.onRelease(item);
    }
    if (this.maxFreeSize === 0 || this.freeList.length < this.maxFreeSize) {
      this.freeList.push(item);
    }
  }

  /**
   * Zera contadores de ativos e devolve instâncias fornecidas pelo chamador
   * para uso seguro em reinício de corrida.
   */
  reset(activeItems?: readonly T[]): void {
    if (activeItems !== undefined) {
      for (let i = 0; i < activeItems.length; i += 1) {
        const item = activeItems[i];
        if (item !== undefined) {
          this.release(item);
        }
      }
    }
    this._activeCount = 0;
  }
}
