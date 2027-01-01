import { describe, expect, it } from 'vitest';
import { SessionPerf } from './session-perf';

const normal = { currentTier: 'high', drawCalls: 71, triangles: 86030 } as const;
const busy = { currentTier: 'medium', drawCalls: 110, triangles: 89225 } as const;

describe('Sessão local · contagem de apresentações', () => {
  it('usa a posição de ordem do p95, ignora pausas e inclui travadas sem o corte do simulador', () => {
    const perf = new SessionPerf();
    expect(perf.report().total.p95Ms).toBeNull();
    for (let i = 0; i <= 19; i++) perf.record(i * 16.7, normal);
    perf.cut();
    perf.record(120_000, normal);
    perf.record(120_320, busy);
    perf.record(120_320, normal);
    perf.record(NaN, normal);
    perf.record(0, normal);
    const first = perf.report();
    expect(first.segments).toBe(2);
    expect(first.longestUninterruptedMs).toBe(320);
    expect(first.total).toMatchObject({
      p95Ms: 16.7, maxMs: 320, frames: 20, over16_7: 1, over100: 1,
      tierFrames: { high: 19, medium: 1 }, peakCalls: 110, peakTriangles: 89225,
    });
    expect(first.total.activeMs).toBeCloseTo(637.3);
    perf.record(120_520, busy);
    // Se o p95 está na classe aberta, não publicar um valor truncado.
    expect(perf.report().total.p95Ms).toBeNull();
    expect(first.total.tierFrames.medium).toBe(1);
  });

  it('conserva o total de meia hora, o p95 de cada minuto e um último trecho incompleto', () => {
    const perf = new SessionPerf();
    let now = 0;
    perf.record(now, normal);
    for (let minute = 1; minute <= 30; minute++) {
      const slow = minute === 24;
      const step = slow ? 40 : 16;
      for (let ms = 0; ms < 60000; ms += step) {
        now += step;
        perf.record(now, slow ? busy : normal);
      }
    }
    perf.record(now + 20, normal);
    const data = perf.report();
    expect(data.total.p95Ms).toBe(16);
    expect(data.total.activeMs).toBe(1_800_020);
    expect(data.minutes).toHaveLength(31);
    expect(data.minutes[23]).toMatchObject({ index: 24, p95Ms: 40, fps: 25, peakCalls: 110 });
    expect(data.minutes[24]).toMatchObject({ index: 25, p95Ms: 16, fps: 62.5, peakCalls: 71 });
    expect(data.minutes[30]).toMatchObject({ index: 31, frames: 1, p95Ms: 20 });
  });

  it('recicla os minutos antigos sem descartar os totais', () => {
    const perf = new SessionPerf();
    for (let i = 0; i <= 72; i++) perf.record(i * 60000, normal);
    perf.record(72 * 60000 + 8, busy);
    const data = perf.report();
    expect(data.minutes).toHaveLength(60);
    expect(data.minutes[0]?.index).toBe(14);
    expect(data.minutes[59]?.index).toBe(73);
    expect(data.total.frames).toBe(73);
    expect(data.minutes[59]?.tierFrames.high).toBe(0);
  });
});
