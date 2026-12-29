import type {
  AudioAssetFormat,
  AudioBeatCallback,
  AudioStemId,
  IAudioStemSource,
  ModalityId,
} from '../core/contracts';
import { DEFAULT_MUSIC_BPM, MOBILE_PERF_BUDGET } from '../core/contracts';
import type {
  SynthAudioContext,
  SynthAudioNode,
  SynthBiquadFilterNode,
  SynthGainNode,
} from './sfx-synth';

export interface RhythmEngineOptions {
  /** Tempo musical em BPM (padrão 126). */
  readonly bpm?: number;
  /** Volume mestre inicial `[0, 1]` (padrão 0.55). */
  readonly masterVolume?: number;
  /** Inicia mutado se verdadeiro. */
  readonly muted?: boolean;
  /** Tolerância padrão da janela ON BEAT em segundos (padrão 0.12). */
  readonly onBeatToleranceSec?: number;
  /** Fábrica opcional de AudioContext (testes/injeção). */
  readonly contextFactory?: () => SynthAudioContext | null;
}

interface RhythmVoiceSlot {
  active: boolean;
  endTimeSec: number;
  primary: { stop: (when?: number) => void; disconnect: () => void } | null;
  secondary: SynthAudioNode | null;
  gain: SynthAudioNode | null;
}

interface DecodableAudioContext extends SynthAudioContext {
  decodeAudioData(audioData: ArrayBuffer): Promise<AudioBuffer>;
}

const BEATS_PER_BAR = 4;
const BEAT_EPSILON_SEC = 1e-9;
const MAX_BEATS_PER_UPDATE = 16;
const DEFAULT_MASTER_VOLUME = 0.55;
const DEFAULT_ON_BEAT_TOLERANCE_SEC = 0.12;
const CROSSFADE_SEC = 0.08;
const DRUMS_BASS_GAIN = 0.72;
const STEM_ACTIVE_GAIN = 0.76;
const MAX_RHYTHM_VOICES = Math.min(8, MOBILE_PERF_BUDGET.maxAudioVoices);

const COMBO_CUTOFF_MIN_HZ = 950;
const COMBO_CUTOFF_RANGE_HZ = 5550;
const COMBO_Q_MIN = 0.9;
const COMBO_Q_RANGE = 1.4;

// Progressão em Mi menor (E2..E4) pré-alocada para zero GC por batida.
const BASS_FREQS_HZ: readonly number[] = [
  82.41, 82.41, 98.0, 110.0, 82.41, 82.41, 123.47, 110.0,
];
const PARKOUR_CHORD_FREQS_HZ: readonly number[] = [
  329.63, 392.0, 440.0, 392.0, 329.63, 493.88, 440.0, 392.0,
];
const SKATE_ROOT_FREQS_HZ: readonly number[] = [
  164.81, 164.81, 196.0, 220.0, 164.81, 164.81, 246.94, 220.0,
];
const SURF_FREQS_HZ: readonly number[] = [
  261.63, 329.63, 392.0, 329.63,
];
const SNOWBOARD_FREQS_HZ: readonly number[] = [
  220.0, 261.63, 329.63, 293.66,
];

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function defaultAudioContextFactory(): SynthAudioContext | null {
  const g = globalThis as {
    readonly AudioContext?: new () => AudioContext;
    readonly webkitAudioContext?: new () => AudioContext;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  try {
    return new Ctor() as unknown as SynthAudioContext;
  } catch {
    return null;
  }
}

/**
 * Motor de trilha vertical adaptativa em WebAudio (126 BPM por padrão).
 *
 * - Camada contínua `drums_bass` (kick, snare, hi-hat, baixo).
 * - Stems verticais por modalidade (`parkour` funk-rock, `skate` punk-synth,
 *   plus `surf` e `snowboard` preparados) com crossfade suave quantizado no compasso.
 * - `update(dtSec)`, `getBeatPhase()` e `isOnBeat()` são 100% zero-alocação por frame.
 * - Seguro em ambiente Node/Vitest (no-op sonoro quando `AudioContext` não existe).
 */
export class RhythmEngine implements IAudioStemSource {
  readonly bpm: number;
  readonly format: AudioAssetFormat = 'synth';

  private readonly beatPeriodSec: number;
  private readonly onBeatToleranceSec: number;
  private readonly contextFactory: () => SynthAudioContext | null;

  private ctx: SynthAudioContext | null = null;
  private masterGain: SynthGainNode | null = null;
  private drumsBassGain: SynthGainNode | null = null;
  private comboFilter: SynthBiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private stemGains: Record<ModalityId, SynthGainNode | null> = {
    parkour: null,
    skate: null,
    surf: null,
    snowboard: null,
  };

  private masterVolume: number;
  private muted: boolean;
  private running = false;
  private paused = false;
  private disposed = false;

  private activeModalityVal: ModalityId = 'parkour';
  private pendingModalityVal: ModalityId | null = null;
  private comboIntensityVal = 0;

  private beatAccumSec = 0;
  private beatIndexVal = 0;

  private readonly beatListeners: AudioBeatCallback[] = [];
  private readonly stemUrls = new Map<AudioStemId, string>();
  private readonly decodedStems = new Map<AudioStemId, AudioBuffer>();
  private readonly voicePool: RhythmVoiceSlot[] = [];

  constructor(options: RhythmEngineOptions = {}) {
    const rawBpm = options.bpm ?? DEFAULT_MUSIC_BPM;
    this.bpm = Number.isFinite(rawBpm) && rawBpm > 0 ? rawBpm : DEFAULT_MUSIC_BPM;
    this.beatPeriodSec = 60 / this.bpm;
    this.masterVolume = clamp01(options.masterVolume ?? DEFAULT_MASTER_VOLUME);
    this.muted = options.muted ?? false;
    const rawTol = options.onBeatToleranceSec ?? DEFAULT_ON_BEAT_TOLERANCE_SEC;
    this.onBeatToleranceSec = Number.isFinite(rawTol) && rawTol >= 0
      ? rawTol
      : DEFAULT_ON_BEAT_TOLERANCE_SEC;
    this.contextFactory = options.contextFactory ?? defaultAudioContextFactory;

    for (let i = 0; i < MAX_RHYTHM_VOICES; i += 1) {
      this.voicePool.push({
        active: false,
        endTimeSec: 0,
        primary: null,
        secondary: null,
        gain: null,
      });
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get activeModality(): ModalityId {
    return this.activeModalityVal;
  }

  get pendingModality(): ModalityId | null {
    return this.pendingModalityVal;
  }

  get comboIntensity(): number {
    return this.comboIntensityVal;
  }

  get beatIndex(): number {
    return this.beatIndexVal;
  }

  get beatDurationSec(): number {
    return this.beatPeriodSec;
  }

  get maxSimultaneousVoices(): number {
    return MAX_RHYTHM_VOICES;
  }

  getActiveVoiceCount(): number {
    if (this.ctx) {
      this.pruneVoicePool(this.ctx.currentTime);
    }
    let count = 0;
    for (let i = 0; i < this.voicePool.length; i += 1) {
      if (this.voicePool[i]?.active) {
        count += 1;
      }
    }
    return count;
  }

  getLoadedStemUrl(stem: AudioStemId): string | undefined {
    return this.stemUrls.get(stem);
  }

  async initialize(): Promise<void> {
    if (this.disposed) {
      return;
    }
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Autoplay pode bloquear até gesto do usuário.
      }
    }
  }

  /**
   * Stub plugável para carregamento futuro de stems `.ogg`.
   * Armazena a URL e tenta `decodeAudioData` se o contexto real suportar.
   * Mantém `format === 'synth'` enquanto a síntese procedural estiver ativa.
   */
  async loadStemUrl(stem: AudioStemId, url: string): Promise<void> {
    if (this.disposed) {
      return;
    }
    this.stemUrls.set(stem, url);
    const ctx = this.ctx;
    if (!ctx || typeof globalThis.fetch !== 'function') {
      return;
    }
    const decodable = ctx as Partial<DecodableAudioContext>;
    if (typeof decodable.decodeAudioData !== 'function') {
      return;
    }
    try {
      const response = await globalThis.fetch(url);
      if (!response.ok) {
        return;
      }
      const data = await response.arrayBuffer();
      const buffer = await decodable.decodeAudioData(data);
      if (!this.disposed) {
        this.decodedStems.set(stem, buffer);
      }
    } catch {
      // Fallback silencioso para síntese procedural quando offline/indisponível.
    }
  }

  start(): void {
    if (this.disposed) {
      return;
    }
    this.running = true;
    this.paused = false;
    this.beatAccumSec = 0;
    this.beatIndexVal = 0;
    this.ensureContext();
    this.applyStemGains(false);
    this.applyComboFilter(false);
    this.scheduleBeatSynth(0);
  }

  stop(): void {
    this.running = false;
    this.paused = false;
    this.beatAccumSec = 0;
    this.beatIndexVal = 0;
    this.pendingModalityVal = null;
    this.stopAllVoices();
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) {
      return;
    }
    this.paused = paused;
    if (paused) {
      this.stopAllVoices();
    }
  }

  setActiveModality(modality: ModalityId, quantizeToBar = true): void {
    if (this.disposed) {
      return;
    }
    if (quantizeToBar && this.running) {
      if (modality === this.activeModalityVal) {
        this.pendingModalityVal = null;
        return;
      }
      this.pendingModalityVal = modality;
      return;
    }

    this.pendingModalityVal = null;
    this.activeModalityVal = modality;
    this.applyStemGains(this.running);
  }

  setComboIntensity(intensity: number): void {
    if (this.disposed || !Number.isFinite(intensity)) {
      return;
    }
    const clamped = clamp01(intensity);
    if (clamped === this.comboIntensityVal) {
      return;
    }
    this.comboIntensityVal = clamped;
    this.applyComboFilter(true);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = muted ? 0 : this.masterVolume;
      this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
    }
    if (muted) {
      this.stopAllVoices();
    }
  }

  setMasterVolume(volume: number): void {
    if (!Number.isFinite(volume)) {
      return;
    }
    this.masterVolume = clamp01(volume);
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
    }
  }

  /**
   * Avança o relógio rítmico determinístico (zero alocação por frame).
   * Deve ser chamado pelo loop principal ou por testes unitários.
   */
  update(dtSec: number): void {
    if (this.disposed || !this.running || this.paused) {
      return;
    }
    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return;
    }

    this.beatAccumSec += dtSec;
    let steps = 0;
    while (
      this.beatAccumSec + BEAT_EPSILON_SEC >= this.beatPeriodSec &&
      steps < MAX_BEATS_PER_UPDATE
    ) {
      this.beatAccumSec -= this.beatPeriodSec;
      if (this.beatAccumSec < 0) {
        this.beatAccumSec = 0;
      }
      this.beatIndexVal += 1;
      steps += 1;

      const isBarStart = this.beatIndexVal % BEATS_PER_BAR === 0;
      if (isBarStart && this.pendingModalityVal !== null) {
        this.activeModalityVal = this.pendingModalityVal;
        this.pendingModalityVal = null;
        this.applyStemGains(true);
      }

      const beatTimeSec = this.beatIndexVal * this.beatPeriodSec;
      this.emitBeat(this.beatIndexVal, isBarStart, beatTimeSec);
      this.scheduleBeatSynth(this.beatIndexVal);
    }

    // Evita deriva descontrolada após pausa longa da aba (sem alocar).
    if (this.beatAccumSec >= this.beatPeriodSec) {
      this.beatAccumSec %= this.beatPeriodSec;
    }
  }

  getBeatPhase(): number {
    if (this.beatPeriodSec <= 0) {
      return 0;
    }
    const phase = this.beatAccumSec / this.beatPeriodSec;
    if (phase <= 0) {
      return 0;
    }
    return phase >= 1 ? 0.999999 : phase;
  }

  /**
   * Retorna `true` se o instante atual estiver dentro de `±toleranceSec` da batida mais próxima.
   * Retorna `false` graciosamente quando parado, pausado, mutado ou descartado.
   */
  isOnBeat(toleranceSec?: number): boolean {
    if (this.disposed || !this.running || this.paused || this.muted) {
      return false;
    }
    const tol = toleranceSec ?? this.onBeatToleranceSec;
    if (!Number.isFinite(tol) || tol < 0) {
      return false;
    }
    const distFromPrev = this.beatAccumSec;
    const distToNext = this.beatPeriodSec - this.beatAccumSec;
    const nearest = distFromPrev < distToNext ? distFromPrev : distToNext;
    return nearest <= tol;
  }

  onBeat(callback: AudioBeatCallback): () => void {
    this.beatListeners.push(callback);
    let active = true;
    return () => {
      if (!active) {
        return;
      }
      active = false;
      const idx = this.beatListeners.indexOf(callback);
      if (idx >= 0) {
        this.beatListeners.splice(idx, 1);
      }
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stop();
    this.beatListeners.length = 0;
    this.stemUrls.clear();
    this.decodedStems.clear();

    this.safeDisconnect(this.stemGains.parkour);
    this.safeDisconnect(this.stemGains.skate);
    this.safeDisconnect(this.stemGains.surf);
    this.safeDisconnect(this.stemGains.snowboard);
    this.stemGains.parkour = null;
    this.stemGains.skate = null;
    this.stemGains.surf = null;
    this.stemGains.snowboard = null;

    this.safeDisconnect(this.comboFilter);
    this.safeDisconnect(this.drumsBassGain);
    this.safeDisconnect(this.masterGain);
    this.comboFilter = null;
    this.drumsBassGain = null;
    this.masterGain = null;
    this.noiseBuffer = null;

    if (this.ctx) {
      const closing = this.ctx;
      this.ctx = null;
      void closing.close().catch(() => {});
    }
  }

  private emitBeat(beatIndex: number, isBarStart: boolean, beatTimeSec: number): void {
    for (let i = 0; i < this.beatListeners.length; i += 1) {
      const cb = this.beatListeners[i];
      if (cb) {
        cb(beatIndex, isBarStart, beatTimeSec);
      }
    }
  }

  private ensureContext(): SynthAudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    const created = this.contextFactory();
    if (!created) {
      return null;
    }
    this.ctx = created;
    const now = created.currentTime;

    const master = created.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, now);
    master.connect(created.destination);
    this.masterGain = master;

    const drums = created.createGain();
    drums.gain.setValueAtTime(DRUMS_BASS_GAIN, now);
    drums.connect(master);
    this.drumsBassGain = drums;

    const filter = created.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(
      COMBO_CUTOFF_MIN_HZ + this.comboIntensityVal * COMBO_CUTOFF_RANGE_HZ,
      now,
    );
    filter.Q.setValueAtTime(
      COMBO_Q_MIN + this.comboIntensityVal * COMBO_Q_RANGE,
      now,
    );
    filter.connect(master);
    this.comboFilter = filter;

    const modalities: readonly ModalityId[] = ['parkour', 'skate', 'surf', 'snowboard'];
    for (let i = 0; i < modalities.length; i += 1) {
      const mod = modalities[i];
      if (!mod) {
        continue;
      }
      const g = created.createGain();
      g.gain.setValueAtTime(mod === this.activeModalityVal ? STEM_ACTIVE_GAIN : 0, now);
      g.connect(filter);
      this.stemGains[mod] = g;
    }

    this.noiseBuffer = this.createNoiseBuffer(created);
    return created;
  }

  private createNoiseBuffer(ctx: SynthAudioContext): AudioBuffer | null {
    const sampleRate = Math.max(8000, Math.floor(ctx.sampleRate || 22050));
    const length = Math.floor(sampleRate * 0.25);
    try {
      const buffer = ctx.createBuffer(1, length, sampleRate);
      if (typeof buffer.getChannelData === 'function') {
        const data = buffer.getChannelData(0);
        // Ruído pseudo-aleatório determinístico (sem dependência de Math.random).
        let seed = 0x12345678;
        for (let i = 0; i < data.length; i += 1) {
          seed = (seed * 1664525 + 1013904223) | 0;
          data[i] = ((seed >>> 0) / 0xffffffff) * 2 - 1;
        }
      }
      return buffer;
    } catch {
      return null;
    }
  }

  private applyStemGains(smooth: boolean): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const modalities: readonly ModalityId[] = ['parkour', 'skate', 'surf', 'snowboard'];
    for (let i = 0; i < modalities.length; i += 1) {
      const mod = modalities[i];
      if (!mod) {
        continue;
      }
      const node = this.stemGains[mod];
      if (!node) {
        continue;
      }
      const target = mod === this.activeModalityVal ? STEM_ACTIVE_GAIN : 0;
      if (smooth) {
        node.gain.setValueAtTime(node.gain.value, now);
        node.gain.linearRampToValueAtTime(target, now + CROSSFADE_SEC);
      } else {
        node.gain.setValueAtTime(target, now);
      }
    }
  }

  private applyComboFilter(smooth: boolean): void {
    const ctx = this.ctx;
    const filter = this.comboFilter;
    if (!ctx || !filter) {
      return;
    }
    const now = ctx.currentTime;
    const targetFreq = COMBO_CUTOFF_MIN_HZ + this.comboIntensityVal * COMBO_CUTOFF_RANGE_HZ;
    const targetQ = COMBO_Q_MIN + this.comboIntensityVal * COMBO_Q_RANGE;
    if (smooth) {
      filter.frequency.setValueAtTime(filter.frequency.value, now);
      filter.frequency.linearRampToValueAtTime(targetFreq, now + 0.06);
      filter.Q.setValueAtTime(filter.Q.value, now);
      filter.Q.linearRampToValueAtTime(targetQ, now + 0.06);
    } else {
      filter.frequency.setValueAtTime(targetFreq, now);
      filter.Q.setValueAtTime(targetQ, now);
    }
  }

  private scheduleBeatSynth(beatIndex: number): void {
    if (this.muted || this.masterVolume <= 0 || this.paused) {
      return;
    }
    const ctx = this.ctx;
    const drumsBus = this.drumsBassGain;
    if (!ctx || !drumsBus) {
      return;
    }

    const now = ctx.currentTime;
    this.pruneVoicePool(now);

    const beatInBar = beatIndex % BEATS_PER_BAR;
    const isDownbeat = beatInBar === 0;
    const intensity = this.comboIntensityVal;

    // 1. Camada contínua drums_bass: kick + snare (2 e 4) + hi-hat contratempo + baixo
    this.synthKick(ctx, drumsBus, now, isDownbeat ? 0.36 : 0.28);

    if (beatInBar === 1 || beatInBar === 3) {
      this.synthSnare(ctx, drumsBus, now, 0.2 + intensity * 0.06);
    }

    const bassFreq = BASS_FREQS_HZ[beatIndex % BASS_FREQS_HZ.length] ?? 82.41;
    this.synthBass(ctx, drumsBus, now, bassFreq, 0.18 + intensity * 0.06);

    if (this.noiseBuffer) {
      this.synthHiHat(ctx, drumsBus, now + this.beatPeriodSec * 0.5, 0.065 + intensity * 0.065);
    }

    // 2. Stem vertical da modalidade ativa
    const stemBus = this.stemGains[this.activeModalityVal];
    if (!stemBus) {
      return;
    }

    switch (this.activeModalityVal) {
      case 'parkour': {
        // Funk-rock: stab percussivo sincopado
        const freq = PARKOUR_CHORD_FREQS_HZ[beatIndex % PARKOUR_CHORD_FREQS_HZ.length] ?? 329.63;
        const offset = beatInBar === 1 || beatInBar === 3 ? this.beatPeriodSec * 0.25 : 0;
        this.synthParkourStab(ctx, stemBus, now + offset, freq, 0.15 + intensity * 0.08);
        if (intensity >= 0.5) {
          this.synthParkourStab(ctx, stemBus, now + this.beatPeriodSec * 0.5, freq * 1.5, 0.09);
        }
        break;
      }
      case 'skate': {
        // Punk-synth: power chord energético com sawtooth filtrado
        const freq = SKATE_ROOT_FREQS_HZ[beatIndex % SKATE_ROOT_FREQS_HZ.length] ?? 164.81;
        this.synthSkateChord(ctx, stemBus, now, freq, 0.17 + intensity * 0.09);
        if (intensity >= 0.5) {
          this.synthSkateChord(ctx, stemBus, now + this.beatPeriodSec * 0.5, freq * 1.5, 0.11);
        }
        break;
      }
      case 'surf': {
        if (beatInBar === 0 || beatInBar === 2) {
          const freq = SURF_FREQS_HZ[beatIndex % SURF_FREQS_HZ.length] ?? 261.63;
          this.synthSoftStem(ctx, stemBus, now, freq, 'triangle', 0.36, 0.14 + intensity * 0.06);
        }
        break;
      }
      case 'snowboard': {
        const freq = SNOWBOARD_FREQS_HZ[beatIndex % SNOWBOARD_FREQS_HZ.length] ?? 220.0;
        this.synthSoftStem(ctx, stemBus, now, freq, 'sawtooth', 0.18, 0.14 + intensity * 0.08);
        break;
      }
    }
  }

  private synthKick(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
  ): void {
    const duration = 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.acquireVoiceSlot(now, now + duration + 0.02, osc, null, gain);
  }

  private synthSnare(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
  ): void {
    const duration = 0.11;
    if (!this.noiseBuffer) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + duration);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + duration + 0.01);
      this.acquireVoiceSlot(now, now + duration + 0.02, osc, null, gain);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = false;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);
    src.stop(now + duration + 0.01);

    this.acquireVoiceSlot(now, now + duration + 0.02, src, filter, gain);
  }

  private synthHiHat(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    startTime: number,
    volume: number,
  ): void {
    if (!this.noiseBuffer) {
      return;
    }
    const duration = 0.055;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = false;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(5200, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);

    this.acquireVoiceSlot(startTime, startTime + duration + 0.02, src, filter, gain);
  }

  private synthBass(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    freqHz: number,
    volume: number,
  ): void {
    const duration = 0.24;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqHz, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420 + this.comboIntensityVal * 480, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.acquireVoiceSlot(now, now + duration + 0.02, osc, filter, gain);
  }

  private synthParkourStab(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    startTime: number,
    freqHz: number,
    volume: number,
  ): void {
    const duration = 0.14;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freqHz, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100 + this.comboIntensityVal * 1600, startTime);
    filter.Q.setValueAtTime(1.6, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);

    this.acquireVoiceSlot(startTime, startTime + duration + 0.02, osc, filter, gain);
  }

  private synthSkateChord(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    startTime: number,
    freqHz: number,
    volume: number,
  ): void {
    const duration = 0.2;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freqHz, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400 + this.comboIntensityVal * 2600, startTime);
    filter.Q.setValueAtTime(1.8, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);

    this.acquireVoiceSlot(startTime, startTime + duration + 0.02, osc, filter, gain);
  }

  private synthSoftStem(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    startTime: number,
    freqHz: number,
    type: OscillatorType,
    duration: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqHz, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);

    this.acquireVoiceSlot(startTime, startTime + duration + 0.02, osc, null, gain);
  }

  private acquireVoiceSlot(
    nowSec: number,
    endTimeSec: number,
    primary: { stop: (when?: number) => void; disconnect: () => void },
    secondary: SynthAudioNode | null,
    gain: SynthAudioNode | null,
  ): void {
    let target: RhythmVoiceSlot | undefined;
    let oldest: RhythmVoiceSlot | undefined;

    for (let i = 0; i < this.voicePool.length; i += 1) {
      const slot = this.voicePool[i];
      if (!slot) {
        continue;
      }
      if (slot.active && nowSec >= slot.endTimeSec) {
        this.releaseSlot(slot);
      }
      if (!slot.active && !target) {
        target = slot;
        break;
      }
      if (!oldest || slot.endTimeSec < oldest.endTimeSec) {
        oldest = slot;
      }
    }

    if (!target) {
      target = oldest;
      if (target) {
        this.releaseSlot(target);
      }
    }
    if (!target) {
      return;
    }

    target.active = true;
    target.endTimeSec = endTimeSec;
    target.primary = primary;
    target.secondary = secondary;
    target.gain = gain;
  }

  private pruneVoicePool(nowSec: number): void {
    for (let i = 0; i < this.voicePool.length; i += 1) {
      const slot = this.voicePool[i];
      if (slot && slot.active && nowSec >= slot.endTimeSec) {
        this.releaseSlot(slot);
      }
    }
  }

  private stopAllVoices(): void {
    for (let i = 0; i < this.voicePool.length; i += 1) {
      const slot = this.voicePool[i];
      if (slot && slot.active) {
        this.releaseSlot(slot);
      }
    }
  }

  private releaseSlot(slot: RhythmVoiceSlot): void {
    slot.active = false;
    slot.endTimeSec = 0;
    if (slot.primary) {
      try {
        slot.primary.stop();
      } catch {
        // Nó já encerrado.
      }
      try {
        slot.primary.disconnect();
      } catch {
        // Já desconectado.
      }
      slot.primary = null;
    }
    this.safeDisconnect(slot.secondary);
    this.safeDisconnect(slot.gain);
    slot.secondary = null;
    slot.gain = null;
  }

  private safeDisconnect(node: SynthAudioNode | null): void {
    if (!node) {
      return;
    }
    try {
      node.disconnect();
    } catch {
      // Já desconectado.
    }
  }
}
