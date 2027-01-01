import type {
  MutablePerfMetricsSnapshot,
  PerformanceTier,
} from '../core/contracts';

interface PerformanceWithMemory extends Performance {
  readonly memory?: {
    readonly usedJSHeapSize: number;
  };
}

const DEFAULT_RING_CAPACITY = 120;
const BYTES_PER_MB = 1024 * 1024;

/**
 * Monitor de performance zero-GC com ring buffer pré-alocado.
 * Calcula `fpsAvg`, `frameMsAvg` e `frameMsP95` sem alocar arrays por frame.
 */
export class PerfMonitor {
  private readonly capacity: number;
  private readonly samples: Float64Array;
  private readonly sortedScratch: Float64Array;

  private writeIndex = 0;
  private count = 0;
  private sumMs = 0;
  private dirty = true;

  private cachedFpsAvg = 60;
  private cachedFrameMsAvg = 16.67;
  private cachedFrameMsP95 = 16.67;

  private drawCalls = 0;
  private triangles = 0;
  private currentTier: PerformanceTier = 'high';
  private coldStartMs = 0;

  constructor(capacity = DEFAULT_RING_CAPACITY, initialTier: PerformanceTier = 'high') {
    this.capacity = Math.max(8, Math.floor(capacity));
    this.samples = new Float64Array(this.capacity);
    this.sortedScratch = new Float64Array(this.capacity);
    this.currentTier = initialTier;
  }

  get sampleCount(): number {
    return this.count;
  }

  get bufferCapacity(): number {
    return this.capacity;
  }

  /** Registra a duração (ms) do frame atual no ring buffer (zero alocação). */
  recordFrame(frameMs: number): void {
    if (!Number.isFinite(frameMs) || frameMs <= 0) {
      return;
    }

    if (this.count === this.capacity) {
      this.sumMs -= this.samples[this.writeIndex] ?? 0;
    } else {
      this.count += 1;
    }

    this.samples[this.writeIndex] = frameMs;
    this.sumMs += frameMs;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    this.dirty = true;
  }

  /** Atualiza contagens de draw calls e triângulos do último render pass. */
  setRenderStats(drawCalls: number, triangles: number): void {
    this.drawCalls = drawCalls >= 0 ? Math.round(drawCalls) : 0;
    this.triangles = triangles >= 0 ? Math.round(triangles) : 0;
  }

  /** Registra o tier de qualidade adaptativa ativo. */
  setCurrentTier(tier: PerformanceTier): void {
    this.currentTier = tier;
  }

  /** Registra o tempo de abertura até o primeiro frame jogável (ms). */
  setColdStartMs(ms: number): void {
    this.coldStartMs = ms >= 0 && Number.isFinite(ms) ? ms : 0;
  }

  /** Retorna o p95 atual em ms sem alocar. */
  getFrameMsP95(): number {
    if (this.dirty) {
      this.recomputeStats();
    }
    return this.cachedFrameMsP95;
  }

  /** Retorna o tempo médio de frame em ms sem alocar. */
  getFrameMsAvg(): number {
    if (this.dirty) {
      this.recomputeStats();
    }
    return this.cachedFrameMsAvg;
  }

  /** Retorna o FPS médio sem alocar. */
  getFpsAvg(): number {
    if (this.dirty) {
      this.recomputeStats();
    }
    return this.cachedFpsAvg;
  }

  /** Preenche um `MutablePerfMetricsSnapshot` in-place (zero alocação). */
  fillSnapshot(out: MutablePerfMetricsSnapshot, includeHeap = true): MutablePerfMetricsSnapshot {
    if (this.dirty) {
      this.recomputeStats();
    }

    out.fpsAvg = this.cachedFpsAvg;
    out.frameMsAvg = this.cachedFrameMsAvg;
    out.frameMsP95 = this.cachedFrameMsP95;
    out.drawCalls = this.drawCalls;
    out.triangles = this.triangles;
    out.heapUsedMb = includeHeap ? readHeapUsedMb() : -1;
    out.currentTier = this.currentTier;
    out.coldStartMs = this.coldStartMs;
    return out;
  }

  /** Limpa apenas a janela de amostras de frame (mantendo drawCalls, tris e coldStartMs). */
  resetSamples(): void {
    this.samples.fill(0);
    this.sortedScratch.fill(0);
    this.writeIndex = 0;
    this.count = 0;
    this.sumMs = 0;
    this.dirty = true;
    this.cachedFpsAvg = 60;
    this.cachedFrameMsAvg = 16.67;
    this.cachedFrameMsP95 = 16.67;
  }

  /** Limpa o ring buffer e reinicia contadores transitórios. */
  reset(): void {
    this.resetSamples();
    this.drawCalls = 0;
    this.triangles = 0;
  }

  private recomputeStats(): void {
    const n = this.count;
    this.dirty = false;
    if (n === 0) {
      return;
    }

    const avg = this.sumMs / n;
    this.cachedFrameMsAvg = avg;
    this.cachedFpsAvg = avg > 0 ? 1000 / avg : 0;

    // Copia ativa para o scratch buffer e ordena via insertion sort (rápido e zero-GC para n <= ~240).
    for (let i = 0; i < n; i += 1) {
      this.sortedScratch[i] = this.samples[i] ?? 0;
    }
    for (let i = 1; i < n; i += 1) {
      const key = this.sortedScratch[i] ?? 0;
      let j = i - 1;
      while (j >= 0 && (this.sortedScratch[j] ?? 0) > key) {
        this.sortedScratch[j + 1] = this.sortedScratch[j] ?? 0;
        j -= 1;
      }
      this.sortedScratch[j + 1] = key;
    }

    const p95Index = Math.min(n - 1, Math.max(0, Math.ceil(n * 0.95) - 1));
    this.cachedFrameMsP95 = this.sortedScratch[p95Index] ?? avg;
  }
}

function readHeapUsedMb(): number {
  const perf = (globalThis as { readonly performance?: PerformanceWithMemory }).performance;
  const usedBytes = perf?.memory?.usedJSHeapSize;
  if (typeof usedBytes !== 'number' || !Number.isFinite(usedBytes) || usedBytes < 0) {
    return -1;
  }
  return usedBytes / BYTES_PER_MB;
}
