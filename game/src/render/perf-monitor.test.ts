import { describe, expect, it } from 'vitest';

import { createInitialPerfMetricsSnapshot } from '../core/contracts';
import { PerfMonitor } from './perf-monitor';

describe('PerfMonitor', () => {
  it('computes accurate avg, fps, and p95 in a pre-allocated ring buffer', () => {
    const monitor = new PerfMonitor(20, 'high');
    // 19 frames at 10 ms + 1 spike at 40 ms -> p95 is index 18 (10 ms), avg is 11.5 ms.
    for (let i = 0; i < 19; i += 1) {
      monitor.recordFrame(10);
    }
    monitor.recordFrame(40);

    expect(monitor.sampleCount).toBe(20);
    expect(monitor.getFrameMsAvg()).toBeCloseTo(11.5, 3);
    expect(monitor.getFpsAvg()).toBeCloseTo(1000 / 11.5, 2);
    expect(monitor.getFrameMsP95()).toBe(10);

    // Add one more spike so top 2 frames are 40 ms and 35 ms -> p95 climbs to 35 ms.
    monitor.recordFrame(35);
    expect(monitor.sampleCount).toBe(20);
    expect(monitor.getFrameMsP95()).toBe(35);
  });

  it('fills MutablePerfMetricsSnapshot in-place without replacing reference', () => {
    const monitor = new PerfMonitor(16, 'medium');
    monitor.recordFrame(16);
    monitor.recordFrame(16);
    monitor.setRenderStats(42, 12345);
    monitor.setColdStartMs(1820);
    monitor.setCurrentTier('low');

    const snapshot = createInitialPerfMetricsSnapshot('high');
    const returned = monitor.fillSnapshot(snapshot);
    expect(returned).toBe(snapshot);
    expect(snapshot.drawCalls).toBe(42);
    expect(snapshot.triangles).toBe(12345);
    expect(snapshot.coldStartMs).toBe(1820);
    expect(snapshot.currentTier).toBe('low');
    expect(snapshot.frameMsAvg).toBeCloseTo(16, 3);
    expect(snapshot.fpsAvg).toBeCloseTo(62.5, 2);
    // In Node without Chromium performance.memory, returns -1.
    expect(typeof snapshot.heapUsedMb).toBe('number');
  });

  it('ignores non-positive/NaN frame samples and resets cleanly', () => {
    const monitor = new PerfMonitor(10);
    monitor.recordFrame(0);
    monitor.recordFrame(-5);
    monitor.recordFrame(Number.NaN);
    expect(monitor.sampleCount).toBe(0);

    monitor.recordFrame(12);
    monitor.setRenderStats(15, 2000);
    monitor.reset();
    expect(monitor.sampleCount).toBe(0);
    const snap = createInitialPerfMetricsSnapshot();
    monitor.fillSnapshot(snap);
    expect(snap.drawCalls).toBe(0);
    expect(snap.triangles).toBe(0);
  });

  it('resets only frame samples via resetSamples() while preserving render stats', () => {
    const monitor = new PerfMonitor(16, 'high');
    for (let i = 0; i < 10; i += 1) {
      monitor.recordFrame(33.3);
    }
    monitor.setRenderStats(48, 3600);
    monitor.setColdStartMs(820);
    monitor.setCurrentTier('medium');

    monitor.resetSamples();
    expect(monitor.sampleCount).toBe(0);
    expect(monitor.getFrameMsP95()).toBeCloseTo(16.67, 2);

    const snap = createInitialPerfMetricsSnapshot();
    monitor.fillSnapshot(snap);
    expect(snap.drawCalls).toBe(48);
    expect(snap.triangles).toBe(3600);
    expect(snap.coldStartMs).toBe(820);
    expect(snap.currentTier).toBe('medium');
  });
});
