import { describe, expect, it, vi } from 'vitest';

import {
  SfxSynth,
  type SynthAudioContext,
  type SynthAudioNode,
  type SynthAudioParam,
  type SynthBiquadFilterNode,
  type SynthBufferSourceNode,
  type SynthGainNode,
  type SynthOscillatorNode,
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
      return {
        gain: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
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
      return {
        type: 'lowpass',
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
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

describe('SfxSynth', () => {
  it('encerra a buzina, os trilhos e a torcida na pausa', async () => {
    const { ctx, state } = createMockAudioContext();
    const synth = new SfxSynth({ contextFactory: () => ctx });
    await synth.initialize();
    synth.play('train_pass');
    synth.play('crowd');
    expect(state.sources).toHaveLength(2);
    expect(state.oscillators).toHaveLength(1);
    synth.stopAll();
    expect(synth.getActiveVoiceCount()).toBe(0);
    for (const node of [...state.oscillators, ...state.sources]) {
      expect(node.disconnect).toHaveBeenCalled();
    }
    synth.dispose();
  });

  it('safely no-ops when AudioContext is unavailable (Node/Vitest)', async () => {
    const synth = new SfxSynth({ contextFactory: () => null });
    await expect(synth.initialize()).resolves.toBeUndefined();
    expect(await synth.unlock()).toBe(false);
    expect(() => synth.play('jump')).not.toThrow();
    expect(() => synth.stopLoop('wall_run_loop')).not.toThrow();
    expect(synth.getActiveVoiceCount()).toBe(0);
    synth.dispose();
  });

  it('unlocks context and enforces voice cap ≤ maxVoices', async () => {
    const { ctx, state } = createMockAudioContext();
    const synth = new SfxSynth({
      maxVoices: 4,
      contextFactory: () => ctx,
      randomFn: () => 0.5,
    });

    await synth.initialize();
    expect(state.resumeCalls).toBe(1);
    expect(state.audioState).toBe('running');

    for (let i = 0; i < 8; i += 1) {
      synth.play('coin');
    }
    expect(synth.getActiveVoiceCount()).toBeLessThanOrEqual(4);

    // Advance time past coin duration -> voices auto-pruned.
    state.currentTime += 1.0;
    expect(synth.getActiveVoiceCount()).toBe(0);
    synth.dispose();
    expect(state.closeCalls).toBe(1);
  });

  it('supports loops, mute toggle, pitch variation, and all M0 SFX ids', async () => {
    const { ctx, state } = createMockAudioContext();
    let seed = 0.1;
    const synth = new SfxSynth({
      maxVoices: 16,
      contextFactory: () => ctx,
      randomFn: () => {
        seed = (seed + 0.37) % 1;
        return seed;
      },
    });

    await synth.initialize();

    synth.play('jump');
    synth.play('vault');
    synth.play('slide');
    synth.play('wall_run_start');
    synth.play('wall_run_loop');
    synth.play('wall_run_loop'); // Deduplicated loop.
    synth.play('coin');
    synth.play('near_miss');
    synth.play('stumble');
    synth.play('death');
    synth.play('district_portal');
    synth.play('ui_tap');

    expect(synth.getActiveVoiceCount()).toBeGreaterThanOrEqual(1);
    expect(state.sources.filter((s) => s.loop).length).toBe(1);

    synth.stopLoop('wall_run_loop');
    const firstJump = state.oscillators[0];
    expect(firstJump?.start).toHaveBeenCalled();

    // Mute silences new plays and stops active voices.
    synth.setMuted(true);
    expect(synth.isMuted).toBe(true);
    expect(synth.getActiveVoiceCount()).toBe(0);
    const oscCountBeforeMute = state.oscillators.length;
    synth.play('jump');
    expect(state.oscillators.length).toBe(oscCountBeforeMute);

    synth.setMuted(false);
    synth.play('jump');
    expect(state.oscillators.length).toBe(oscCountBeforeMute + 1);
    synth.dispose();
  });

  it('synthesizes all Skate/M1 SFX, manages grind_loop cleanly, and respects voice cap', async () => {
    const { ctx, state } = createMockAudioContext();
    const synth = new SfxSynth({
      maxVoices: 10,
      contextFactory: () => ctx,
      randomFn: () => 0.5,
    });

    await synth.initialize();

    const m1Ids = [
      'transition_crash',
      'transition_drop',
      'grind_loop',
      'trick',
      'near_miss',
      'rank_up',
      'on_beat',
      'jump',
      'vault',
      'land',
      'stumble',
      'death',
      'coin',
      'flow_orb',
      'district_portal',
    ] as const;

    for (const id of m1Ids) {
      synth.play(id);
      expect(synth.getActiveVoiceCount()).toBeLessThanOrEqual(10);
    }

    // Start a fresh grind_loop, verify deduplication, then verify clean stopLoop teardown
    synth.stopAll();
    const sourcesBeforeLoop = state.sources.length;
    synth.play('grind_loop');
    expect(state.sources.length).toBe(sourcesBeforeLoop + 1);
    synth.play('grind_loop');
    expect(state.sources.length).toBe(sourcesBeforeLoop + 1);

    const grindLoopSrc = state.sources[state.sources.length - 1];
    expect(grindLoopSrc?.loop).toBe(true);
    synth.stopLoop('grind_loop');
    expect(grindLoopSrc?.stop).toHaveBeenCalled();
    expect(grindLoopSrc?.disconnect).toHaveBeenCalled();

    synth.dispose();
  });
});
