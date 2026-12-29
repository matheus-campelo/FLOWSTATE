import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_MUSIC_BPM, MOBILE_PERF_BUDGET } from '../core/contracts';
import { RhythmEngine } from './rhythm-engine';
import type {
  SynthAudioContext,
  SynthAudioNode,
  SynthAudioParam,
  SynthBiquadFilterNode,
  SynthBufferSourceNode,
  SynthGainNode,
  SynthOscillatorNode,
} from './sfx-synth';

function makeParam(initial = 0): SynthAudioParam {
  const param: SynthAudioParam = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
  };
  return param;
}

function createMockAudioContext() {
  const state = {
    currentTime: 0,
    audioState: 'suspended' as AudioContextState,
    gains: [] as SynthGainNode[],
    filters: [] as SynthBiquadFilterNode[],
    oscillators: [] as SynthOscillatorNode[],
    sources: [] as SynthBufferSourceNode[],
    resumeCalls: 0,
    closeCalls: 0,
  };

  const destination: SynthAudioNode = {
    connect: vi.fn(),
    disconnect: vi.fn(),
  };

  const ctx: SynthAudioContext = {
    get currentTime() {
      return state.currentTime;
    },
    sampleRate: 22050,
    get state() {
      return state.audioState;
    },
    destination,
    async resume() {
      state.resumeCalls += 1;
      state.audioState = 'running';
    },
    async close() {
      state.closeCalls += 1;
      state.audioState = 'closed';
    },
    createGain(): SynthGainNode {
      const gain: SynthGainNode = {
        gain: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      state.gains.push(gain);
      return gain;
    },
    createOscillator(): SynthOscillatorNode {
      const osc: SynthOscillatorNode = {
        type: 'sine',
        frequency: makeParam(440),
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      state.oscillators.push(osc);
      return osc;
    },
    createBiquadFilter(): SynthBiquadFilterNode {
      const filter: SynthBiquadFilterNode = {
        type: 'lowpass',
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      state.filters.push(filter);
      return filter;
    },
    createBufferSource(): SynthBufferSourceNode {
      const src: SynthBufferSourceNode = {
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      state.sources.push(src);
      return src;
    },
    createBuffer(numChannels: number, length: number, sampleRate: number): AudioBuffer {
      const channel = new Float32Array(length);
      return {
        length,
        sampleRate,
        numberOfChannels: numChannels,
        duration: length / sampleRate,
        getChannelData: () => channel,
      } as unknown as AudioBuffer;
    },
  };

  return { ctx, state };
}

describe('RhythmEngine', () => {
  it('defaults to 126 BPM, format synth, and safely no-ops without AudioContext', async () => {
    const engine = new RhythmEngine({ contextFactory: () => null });
    expect(engine.bpm).toBe(DEFAULT_MUSIC_BPM);
    expect(engine.format).toBe('synth');
    expect(engine.beatDurationSec).toBeCloseTo(60 / 126, 6);
    expect(engine.maxSimultaneousVoices).toBeLessThanOrEqual(MOBILE_PERF_BUDGET.maxAudioVoices);

    await expect(engine.initialize()).resolves.toBeUndefined();
    expect(engine.isOnBeat(0.12)).toBe(false);

    engine.start();
    engine.update(0.1);
    expect(engine.getBeatPhase()).toBeCloseTo(0.1 / (60 / 126), 5);
    expect(engine.isOnBeat(0.12)).toBe(true);
    engine.dispose();
  });

  it('tracks beatPhase and fires onBeat at 126 BPM with bar boundaries every 4 beats', () => {
    const beatPeriod = 60 / 126;
    const engine = new RhythmEngine({ contextFactory: () => null });
    const events: Array<{ beatIndex: number; isBarStart: boolean; beatTimeSec: number }> = [];

    const unsub = engine.onBeat((beatIndex, isBarStart, beatTimeSec) => {
      events.push({ beatIndex, isBarStart, beatTimeSec });
    });

    engine.start();
    engine.update(beatPeriod * 0.5);
    expect(engine.getBeatPhase()).toBeCloseTo(0.5, 4);
    expect(events).toHaveLength(0);

    // Finish beat 1
    engine.update(beatPeriod * 0.5);
    expect(events).toHaveLength(1);
    expect(events[0]?.beatIndex).toBe(1);
    expect(events[0]?.isBarStart).toBe(false);

    // Advance beats 2, 3, and 4 (bar start)
    engine.update(beatPeriod);
    engine.update(beatPeriod);
    engine.update(beatPeriod);

    expect(events).toHaveLength(4);
    expect(events[1]).toMatchObject({ beatIndex: 2, isBarStart: false });
    expect(events[2]).toMatchObject({ beatIndex: 3, isBarStart: false });
    expect(events[3]).toMatchObject({ beatIndex: 4, isBarStart: true });
    expect(events[3]?.beatTimeSec).toBeCloseTo(4 * beatPeriod, 6);

    unsub();
    engine.update(beatPeriod);
    expect(events).toHaveLength(4);
    engine.dispose();
  });

  it('evaluates isOnBeat accurately and returns false when stopped, paused, or muted', () => {
    const beatPeriod = 60 / 126;
    const engine = new RhythmEngine({ contextFactory: () => null, onBeatToleranceSec: 0.12 });

    // Stopped -> false
    expect(engine.isOnBeat(0.12)).toBe(false);

    engine.start();
    // Right at beat 0 -> true
    expect(engine.isOnBeat(0.12)).toBe(true);

    // 0.09s after beat -> true
    engine.update(0.09);
    expect(engine.isOnBeat(0.12)).toBe(true);

    // Halfway between beats (~0.238s) -> false
    engine.update(beatPeriod * 0.5 - 0.09);
    expect(engine.isOnBeat(0.12)).toBe(false);

    // 0.08s before next beat -> true
    engine.update(beatPeriod * 0.5 - 0.08);
    expect(engine.isOnBeat(0.12)).toBe(true);

    // Paused -> false
    engine.setPaused(true);
    expect(engine.isOnBeat(0.12)).toBe(false);
    engine.setPaused(false);
    expect(engine.isOnBeat(0.12)).toBe(true);

    // Muted -> false
    engine.setMuted(true);
    expect(engine.isOnBeat(0.12)).toBe(false);
    engine.setMuted(false);
    expect(engine.isOnBeat(0.12)).toBe(true);

    // Stopped -> false
    engine.stop();
    expect(engine.isOnBeat(0.12)).toBe(false);
    expect(engine.getBeatPhase()).toBe(0);

    // Disposed -> false
    engine.dispose();
    expect(engine.isOnBeat(0.12)).toBe(false);
  });

  it('quantizes modality crossfade to bar boundary when quantizeToBar is true', async () => {
    const { ctx, state } = createMockAudioContext();
    const beatPeriod = 60 / 126;
    const engine = new RhythmEngine({ contextFactory: () => ctx });

    await engine.initialize();
    expect(state.resumeCalls).toBe(1);
    expect(engine.activeModality).toBe('parkour');

    engine.start();
    engine.setActiveModality('skate', true);
    expect(engine.activeModality).toBe('parkour');
    expect(engine.pendingModality).toBe('skate');

    // Beats 1, 2, 3 must stay on parkour
    for (let i = 0; i < 3; i += 1) {
      state.currentTime += beatPeriod;
      engine.update(beatPeriod);
      expect(engine.activeModality).toBe('parkour');
      expect(engine.pendingModality).toBe('skate');
    }

    // Beat 4 (bar boundary) commits the crossfade to skate
    // gains order in ensureContext: [0]=master, [1]=drumsBass, [2]=parkour, [3]=skate
    const parkourGain = state.gains[2];
    const skateGain = state.gains[3];
    state.currentTime += beatPeriod;
    engine.update(beatPeriod);

    expect(engine.activeModality).toBe('skate');
    expect(engine.pendingModality).toBeNull();
    expect(parkourGain?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      0,
      expect.any(Number),
    );
    expect(skateGain?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(0.76, 2),
      expect.any(Number),
    );

    // Immediate non-quantized switch back to parkour
    engine.setActiveModality('parkour', false);
    expect(engine.activeModality).toBe('parkour');
    expect(engine.pendingModality).toBeNull();

    engine.dispose();
    expect(state.closeCalls).toBe(1);
  });

  it('modulates combo filter, enforces voice cap, handles pause/stop/dispose, and stores stem URLs', async () => {
    const { ctx, state } = createMockAudioContext();
    const beatPeriod = 60 / 126;
    const engine = new RhythmEngine({ contextFactory: () => ctx });

    await engine.initialize();
    const comboFilter = state.filters[0];
    expect(comboFilter).toBeDefined();
    const initialCutoff = comboFilter?.frequency.value ?? 0;

    engine.setComboIntensity(1.5); // clamped to 1
    expect(engine.comboIntensity).toBe(1);
    expect(comboFilter?.frequency.linearRampToValueAtTime).toHaveBeenCalled();
    expect(comboFilter?.frequency.value ?? 0).toBeGreaterThan(initialCutoff);

    engine.setComboIntensity(-0.2); // clamped to 0
    expect(engine.comboIntensity).toBe(0);

    await engine.loadStemUrl('skate', 'https://example.com/skate.ogg');
    expect(engine.getLoadedStemUrl('skate')).toBe('https://example.com/skate.ogg');
    expect(engine.format).toBe('synth');

    engine.start();
    engine.setComboIntensity(1);
    for (let i = 0; i < 6; i += 1) {
      state.currentTime += beatPeriod;
      engine.update(beatPeriod);
      expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(engine.maxSimultaneousVoices);
    }

    // Pause halts clock progression and silences active voices
    const beatBeforePause = engine.beatIndex;
    engine.setPaused(true);
    expect(engine.getActiveVoiceCount()).toBe(0);
    engine.update(beatPeriod * 2);
    expect(engine.beatIndex).toBe(beatBeforePause);

    // Master volume and mute update cleanly
    engine.setMasterVolume(0.35);
    const masterGain = state.gains[0];
    expect(masterGain?.gain.setValueAtTime).toHaveBeenCalledWith(0.35, state.currentTime);

    engine.setMuted(true);
    expect(masterGain?.gain.setValueAtTime).toHaveBeenCalledWith(0, state.currentTime);

    engine.stop();
    expect(engine.isRunning).toBe(false);
    expect(engine.beatIndex).toBe(0);
    expect(engine.getActiveVoiceCount()).toBe(0);

    engine.dispose();
    expect(state.closeCalls).toBe(1);
  });
});
