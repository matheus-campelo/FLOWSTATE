import type { PerfMetricsSnapshot, PerformanceTier } from './contracts';

type Counters = Pick<PerfMetricsSnapshot, 'currentTier' | 'triangles' | 'drawCalls'>;
const MAX_BIN = 10000; // centésimos de milissegundo. A última classe é aberta.
const HISTORY = 60;

class Minute {
  frames = 0;
  activeMs = 0;
  maxMs = 0;
  p95Ms: number | null = null;
  over16_7 = 0;
  over100 = 0;
  peakCalls = 0;
  peakTriangles = 0;
  readonly tierFrames: Record<PerformanceTier, number> = {
    ultra: 0, high: 0, medium: 0, low: 0, minimal: 0,
  };

  clear() {
    this.frames = this.activeMs = this.maxMs = this.over16_7 = this.over100 = 0;
    this.p95Ms = null;
    this.peakCalls = this.peakTriangles = 0;
    const t = this.tierFrames;
    t.ultra = t.high = t.medium = t.low = t.minimal = 0;
  }

  add(ms: number, metrics: Counters, bins: Uint32Array) {
    this.frames++;
    this.activeMs += ms;
    this.maxMs = Math.max(this.maxMs, ms);
    if (ms > 16.700001) this.over16_7++;
    const bin = Math.min(MAX_BIN, Math.round(ms * 100));
    if (bin === MAX_BIN) this.over100++;
    bins[bin] = bins[bin]! + 1;
    this.peakCalls = Math.max(this.peakCalls, metrics.drawCalls);
    this.peakTriangles = Math.max(this.peakTriangles, metrics.triangles);
    this.tierFrames[metrics.currentTier]++;
  }

  measure(bins: Uint32Array) {
    let rank = Math.ceil(this.frames * 0.95);
    this.p95Ms = null;
    if (!rank) return;
    for (let i = 0; i < MAX_BIN; i++) {
      rank -= bins[i]!;
      if (rank <= 0) {
        this.p95Ms = i / 100;
        break;
      }
    }
  }

  // Só na exportação manual. Não devolver referências aos contadores da partida.
  export() {
    return {
      ...this, tierFrames: { ...this.tierFrames },
      fps: this.frames ? Math.round(this.frames * 1e5 / this.activeMs) / 100 : null,
    };
  }
}

/** Acumulador opcional. Intervalos de rAF, sem recortar engasgos pelo limite do FixedLoop. */
export class SessionPerf {
  private readonly total = new Minute();
  private readonly history = Array.from({ length: HISTORY }, () => new Minute());
  private readonly totalBins = new Uint32Array(MAX_BIN + 1);
  private readonly minuteBins = new Uint32Array(MAX_BIN + 1);
  private index = 0;
  private last = -1;
  private uninterrupted = 0;
  private longest = 0;
  private segments = 0;

  /** A primeira apresentação depois de pausa, troca de aba ou reinício não mede o menu. */
  cut() {
    this.last = -1;
    this.uninterrupted = 0;
  }

  record(now: number, counters: Counters) {
    if (!Number.isFinite(now) || now < 0 || now <= this.last) return;
    if (this.last < 0) {
      this.last = now;
      return;
    }
    const dt = now - this.last;
    this.last = now;
    if (!this.uninterrupted) this.segments++;
    this.uninterrupted += dt;
    this.longest = Math.max(this.longest, this.uninterrupted);
    this.total.add(dt, counters, this.totalBins);
    const minute = this.history[this.index % HISTORY]!;
    minute.add(dt, counters, this.minuteBins);
    if (minute.activeMs >= 60_000) {
      minute.measure(this.minuteBins);
      this.index++;
      this.history[this.index % HISTORY]!.clear();
      this.minuteBins.fill(0);
    }
  }

  report() {
    this.total.measure(this.totalBins);
    const current = this.history[this.index % HISTORY]!;
    current.measure(this.minuteBins);
    const minutes = [];
    for (let i = Math.max(0, this.index - HISTORY + 1); i <= this.index; i++) {
      const minute = this.history[i % HISTORY]!;
      if (minute.frames) minutes.push({ index: i + 1, ...minute.export() });
    }
    return {
      source: 'requestAnimationFrame',
      segments: this.segments,
      longestUninterruptedMs: this.longest,
      total: this.total.export(),
      minutes,
    };
  }
}
