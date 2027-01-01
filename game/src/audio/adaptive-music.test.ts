import { describe, expect, it, vi } from 'vitest';

import type {
  SynthAudioContext,
  SynthAudioNode,
  SynthAudioParam,
  SynthBiquadFilterNode,
  SynthBufferSourceNode,
  SynthGainNode,
  SynthOscillatorNode,
} from './sfx-synth';
import {
  AdaptiveMusicMixer,
  BEAT_SEC,
  MUSIC_BPM,
  ON_BEAT_TOLERANCE_SEC,
  STEM_SYNTH_PROFILES,
} from './adaptive-music';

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
    oscillators: [] as SynthOscillatorNode[],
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
      const g: SynthGainNode = {
        gain: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      state.gains.push(g);
      return g;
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
      return {
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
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

describe('AdaptiveMusicMixer (126 BPM Vertical Stems)', () => {
  it('opera com segurança em ambiente headless sem AudioContext (Node/Vitest)', async () => {
    const mixer = new AdaptiveMusicMixer({ contextFactory: () => null });
    expect(mixer.bpm).toBe(126);
    expect(mixer.beatDurationSec).toBeCloseTo(60 / 126, 6);
    expect(mixer.format).toBe('synth');

    await expect(mixer.initialize()).resolves.toBeUndefined();
    mixer.start();
    expect(mixer.isPlaying()).toBe(true);
    expect(mixer.getBeatPhase()).toBeCloseTo(0, 5);
    expect(mixer.isOnBeat()).toBe(true);

    // Avança meia batida -> fora da janela ±12%
    mixer.update(BEAT_SEC * 0.5);
    expect(mixer.getBeatPhase()).toBeCloseTo(0.5, 4);
    expect(mixer.isOnBeat()).toBe(false);

    // Avança próximo à batida seguinte (fase ~0.92 -> -8% dentro de ±12%)
    mixer.update(BEAT_SEC * 0.42);
    expect(mixer.isOnBeat()).toBe(true);

    mixer.stop();
    expect(mixer.isPlaying()).toBe(false);
    mixer.dispose();
  });

  it('mantém a batida em silêncio e só cria o contexto ao habilitar som', async () => {
    const { ctx, state } = createMockAudioContext();
    const factory = vi.fn(() => ctx);
    const mixer = new AdaptiveMusicMixer({ contextFactory: factory, muted: true });
    mixer.start();
    mixer.update(BEAT_SEC * 1.5);
    expect(factory).not.toHaveBeenCalled();
    expect(mixer.getBeatPhase()).toBeCloseTo(0.5, 6);
    mixer.setMuted(false);
    await mixer.initialize();
    expect(factory).toHaveBeenCalledOnce();
    expect(state.resumeCalls).toBe(1);
    mixer.update(BEAT_SEC * 0.5);
    expect(mixer.isOnBeat()).toBe(true);
    expect(mixer.getBeatPhase()).toBeCloseTo(0, 6);
    mixer.dispose();
  });

  it('mantém precisão de fase a 126 BPM, janela ±12% e callbacks onBeat', () => {
    const mixer = new AdaptiveMusicMixer({ contextFactory: () => null });
    const beats: Array<{ idx: number; barStart: boolean }> = [];
    const unsub = mixer.onBeat((beatIndex, isBarStart) => {
      beats.push({ idx: beatIndex, barStart: isBarStart });
    });

    mixer.start(); // dispara beat 0 imediatamente (barStart = true)
    for (let i = 0; i < 4; i += 1) {
      mixer.update(BEAT_SEC);
    }

    expect(beats).toEqual([
      { idx: 0, barStart: true },
      { idx: 1, barStart: false },
      { idx: 2, barStart: false },
      { idx: 3, barStart: false },
      { idx: 4, barStart: true },
    ]);

    // Verifica limite exato de ±12% (ON_BEAT_TOLERANCE_SEC)
    mixer.update(ON_BEAT_TOLERANCE_SEC * 0.9);
    expect(mixer.isOnBeat()).toBe(true);
    mixer.update(ON_BEAT_TOLERANCE_SEC * 0.5); // ~16.8% após a batida
    expect(mixer.isOnBeat()).toBe(false);

    unsub();
    mixer.dispose();
  });

  it('faz crossfade de stems verticais quantizado ao compasso (Parkour -> Skate) e escala ComboIntensity', async () => {
    const { ctx, state } = createMockAudioContext();
    const mixer = new AdaptiveMusicMixer({
      contextFactory: () => ctx,
      initialModality: 'parkour',
    });

    await mixer.initialize();
    expect(state.resumeCalls).toBe(1);
    expect(mixer.bpm).toBe(MUSIC_BPM);

    mixer.start();
    expect(mixer.getActiveModality()).toBe('parkour');
    expect(mixer.getStemGain('drums_bass')).toBeGreaterThan(0.5);
    expect(mixer.getStemGain('parkour')).toBeGreaterThan(0.5);
    expect(mixer.getStemGain('skate')).toBe(0);

    // Solicita troca para Skate no meio do compasso (quantizeToBar = true)
    mixer.update(BEAT_SEC * 1.1); // beat 1
    mixer.setActiveModality('skate', true);
    expect(mixer.getActiveModality()).toBe('parkour'); // aguarda fim do compasso
    expect(mixer.getPendingModality()).toBe('skate');

    // Avança até beat 3 — ainda parkour
    mixer.update(BEAT_SEC * 2.0);
    expect(mixer.getActiveModality()).toBe('parkour');

    // Cruza beat 4 (início do próximo compasso) -> troca para skate!
    mixer.update(BEAT_SEC * 1.0);
    expect(mixer.getActiveModality()).toBe('skate');
    expect(mixer.getPendingModality()).toBeNull();
    expect(mixer.getStemGain('skate')).toBeGreaterThan(0.5);
    expect(mixer.getStemGain('parkour')).toBe(0);

    // ComboIntensity 0..1 amplia energia de base e stem ativo
    const gainLow = mixer.getStemGain('skate');
    mixer.setComboIntensity(1.0);
    expect(mixer.getComboIntensity()).toBe(1);
    expect(mixer.getStemGain('skate')).toBeGreaterThan(gainLow);

    // Slots prontos para M2 (surf / snowboard) e carga .ogg
    mixer.setActiveModality('surf', false);
    expect(mixer.getActiveModality()).toBe('surf');
    expect(mixer.getStemGain('surf')).toBeGreaterThan(0.5);
    mixer.setActiveModality('snowboard', false);
    expect(mixer.getActiveModality()).toBe('snowboard');
    expect(mixer.getStemGain('snowboard')).toBeGreaterThan(0.5);

    await mixer.loadStemUrl('skate', '/audio/skate_126.ogg');
    expect(mixer.format).toBe('ogg');
    expect(mixer.getLoadedStemUrls().skate).toBe('/audio/skate_126.ogg');

    // Pausa silencia e congela fase
    const phaseAtPause = mixer.getBeatPhase();
    mixer.setPaused(true);
    mixer.update(BEAT_SEC);
    expect(mixer.getBeatPhase()).toBeCloseTo(phaseAtPause, 5);
    mixer.setPaused(false);

    expect(state.oscillators.length).toBeGreaterThan(0);
    mixer.dispose();
    expect(state.closeCalls).toBe(1);
  });

  it('produz stems procedurais distintos a 126 BPM para todas as 4 modalidades (incl. surf solar-synth e snowboard electro-guitar)', () => {
    expect(STEM_SYNTH_PROFILES.parkour.styleLabel).toBe('funk_rock');
    expect(STEM_SYNTH_PROFILES.skate.styleLabel).toBe('punk_bass');
    expect(STEM_SYNTH_PROFILES.surf.styleLabel).toBe('solar_synth');
    expect(STEM_SYNTH_PROFILES.snowboard.styleLabel).toBe('electro_guitar');

    const captureStem = (modality: 'parkour' | 'skate' | 'surf' | 'snowboard') => {
      const { ctx, state } = createMockAudioContext();
      const mixer = new AdaptiveMusicMixer({
        contextFactory: () => ctx,
        initialModality: modality,
      });
      mixer.setComboIntensity(0.8);
      mixer.start();
      for (let i = 0; i < 4; i += 1) {
        mixer.update(BEAT_SEC);
      }
      const waves = new Set(state.oscillators.map((o) => o.type));
      const freqs = state.oscillators.map((o) => o.frequency.value);
      const count = state.oscillators.length;
      mixer.dispose();
      return { waves, freqs, count };
    };

    const pk = captureStem('parkour');
    const sk = captureStem('skate');
    const sf = captureStem('surf');
    const sb = captureStem('snowboard');

    // Surf solar synth usa sine + triangle arpeggio brilhante (>= 659 Hz)
    expect(sf.waves.has('sine')).toBe(true);
    expect(sf.waves.has('triangle')).toBe(true);
    expect(Math.max(...sf.freqs)).toBeGreaterThan(650);
    expect(sf.count).toBeGreaterThan(12);

    // Snowboard electro-guitar usa sawtooth power-chords + square lead
    expect(sb.waves.has('sawtooth')).toBe(true);
    expect(sb.waves.has('square')).toBe(true);
    expect(Math.max(...sb.freqs)).toBeGreaterThan(580);
    expect(sb.count).toBeGreaterThan(15);

    // Todos os 4 stems produzem perfis musicais distintos
    expect(sf.freqs).not.toEqual(sb.freqs);
    expect(pk.freqs).not.toEqual(sk.freqs);
    expect(sf.freqs).not.toEqual(pk.freqs);

    // Crossfade quantizado ao compasso atravessa o ciclo completo de 4 zonas
    const { ctx: cycleCtx } = createMockAudioContext();
    const cycleMixer = new AdaptiveMusicMixer({
      contextFactory: () => cycleCtx,
      initialModality: 'parkour',
    });
    cycleMixer.start();
    const sequence: Array<'skate' | 'surf' | 'snowboard' | 'parkour'> = [
      'skate',
      'surf',
      'snowboard',
      'parkour',
    ];
    for (const nextMod of sequence) {
      cycleMixer.setActiveModality(nextMod, true);
      expect(cycleMixer.getPendingModality()).toBe(nextMod);
      for (let b = 0; b < 4; b += 1) {
        cycleMixer.update(BEAT_SEC);
      }
      expect(cycleMixer.getActiveModality()).toBe(nextMod);
      expect(cycleMixer.getPendingModality()).toBeNull();
    }
    cycleMixer.dispose();
  });
});
