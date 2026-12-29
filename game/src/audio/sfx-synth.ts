import type { ISfxPlayer, SfxId, SfxPlayOptions } from '../core/contracts';
import { MOBILE_PERF_BUDGET } from '../core/contracts';

/** Subconjunto mínimo de WebAudio usado pelo sintetizador (permite mock puro em Vitest). */
export interface SynthAudioParam {
  value: number;
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

export interface SynthAudioNode {
  connect(destination: SynthAudioNode): SynthAudioNode | void;
  disconnect(): void;
}

export interface SynthGainNode extends SynthAudioNode {
  readonly gain: SynthAudioParam;
}

export interface SynthOscillatorNode extends SynthAudioNode {
  type: OscillatorType;
  readonly frequency: SynthAudioParam;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface SynthBiquadFilterNode extends SynthAudioNode {
  type: BiquadFilterType;
  readonly frequency: SynthAudioParam;
  readonly Q: SynthAudioParam;
}

export interface SynthBufferSourceNode extends SynthAudioNode {
  buffer: AudioBuffer | null;
  loop: boolean;
  readonly playbackRate: SynthAudioParam;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface SynthStereoPannerNode extends SynthAudioNode {
  readonly pan: SynthAudioParam;
}

export interface SynthAudioContext {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: AudioContextState | string;
  readonly destination: SynthAudioNode;
  resume(): Promise<void>;
  close(): Promise<void>;
  createGain(): SynthGainNode;
  createOscillator(): SynthOscillatorNode;
  createBiquadFilter(): SynthBiquadFilterNode;
  createBufferSource(): SynthBufferSourceNode;
  createBuffer(numChannels: number, length: number, sampleRate: number): AudioBuffer;
  createStereoPanner?(): SynthStereoPannerNode;
}

export interface SfxSynthOptions {
  /** Teto de vozes simultâneas (padrão 16, limitado a `MOBILE_PERF_BUDGET.maxAudioVoices`). */
  readonly maxVoices?: number;
  /** Volume mestre inicial `[0, 1]` (padrão 0.7). */
  readonly masterVolume?: number;
  /** Inicia mutado se verdadeiro. */
  readonly muted?: boolean;
  /** Fábrica opcional de AudioContext (testes/injeção). */
  readonly contextFactory?: () => SynthAudioContext | null;
  /** Gerador aleatório opcional `[0, 1)` para determinismo em testes. */
  readonly randomFn?: () => number;
}

interface ActiveVoice {
  id: SfxId;
  endTimeSec: number;
  isLoop: boolean;
  stopFn: () => void;
}

const DEFAULT_MAX_VOICES = 16;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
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
 * Reprodutor de SFX 100% sintetizado em WebAudio (zero arquivos externos).
 * Seguro em ambiente Node/Vitest (no-op quando `AudioContext` não existe).
 */
export class SfxSynth implements ISfxPlayer {
  private readonly maxVoices: number;
  private readonly contextFactory: () => SynthAudioContext | null;
  private readonly randomFn: () => number;

  private ctx: SynthAudioContext | null = null;
  private masterGain: SynthGainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVolume: number;
  private muted: boolean;
  private disposed = false;

  private readonly voices: ActiveVoice[] = [];
  private readonly activeLoops = new Map<SfxId, ActiveVoice>();

  constructor(options: SfxSynthOptions = {}) {
    const requestedMax = options.maxVoices ?? DEFAULT_MAX_VOICES;
    this.maxVoices = Math.max(
      1,
      Math.min(MOBILE_PERF_BUDGET.maxAudioVoices, Math.floor(requestedMax)),
    );
    this.masterVolume = clamp01(options.masterVolume ?? 0.7);
    this.muted = options.muted ?? false;
    this.contextFactory = options.contextFactory ?? defaultAudioContextFactory;
    this.randomFn = options.randomFn ?? Math.random;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isSupported(): boolean {
    return this.ctx !== null || this.hasContextConstructor();
  }

  get maxSimultaneousVoices(): number {
    return this.maxVoices;
  }

  async initialize(): Promise<void> {
    if (this.disposed) {
      return;
    }
    this.ensureContext();
    await this.unlock();
  }

  /** Desbloqueia `AudioContext` em gesto de usuário (obrigatório em iOS/Android). */
  async unlock(): Promise<boolean> {
    if (this.disposed) {
      return false;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return false;
    }
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    return ctx.state === 'running' || ctx.state !== 'closed';
  }

  play(id: SfxId, options?: SfxPlayOptions): void {
    if (this.disposed || this.muted || this.masterVolume <= 0) {
      return;
    }
    const ctx = this.ensureContext();
    const master = this.masterGain;
    if (!ctx || !master) {
      return;
    }

    this.pruneExpiredVoices(ctx.currentTime);

    // Loops evitam duplicação se já estiverem tocando.
    if (this.isLoopId(id) && this.activeLoops.has(id)) {
      return;
    }

    // Garante teto de vozes simultâneas encerrando a voz mais antiga.
    while (this.voices.length >= this.maxVoices) {
      const oldest = this.voices.shift();
      if (oldest) {
        if (oldest.isLoop) {
          this.activeLoops.delete(oldest.id);
        }
        oldest.stopFn();
      }
    }

    const volume = clamp01(options?.volume ?? 1);
    const pitchJitter = 0.96 + this.randomFn() * 0.08;
    const pitch = clamp((options?.pitchMultiplier ?? 1) * pitchJitter, 0.5, 2.0);
    const pan = clamp(options?.pan ?? 0, -1, 1);

    const outNode = this.createOutputNode(ctx, master, pan);
    const now = ctx.currentTime;

    switch (id) {
      case 'train_pass':
      case 'crowd':
        this.synthStreet(ctx, outNode, now, volume, pitch, id);
        break;
      case 'jump':
        this.synthJump(ctx, outNode, now, volume, pitch);
        break;
      case 'vault':
        this.synthVault(ctx, outNode, now, volume, pitch);
        break;
      case 'slide':
        this.synthSlide(ctx, outNode, now, volume, pitch);
        break;
      case 'wall_run_start':
        this.synthWallRunStart(ctx, outNode, now, volume, pitch);
        break;
      case 'wall_run_loop':
        this.synthWallRunLoop(ctx, outNode, now, volume, pitch, id);
        break;
      case 'land':
        this.synthLand(ctx, outNode, now, volume, pitch);
        break;
      case 'coin':
        this.synthCoin(ctx, outNode, now, volume, pitch);
        break;
      case 'flow_orb':
        this.synthFlowOrb(ctx, outNode, now, volume, pitch);
        break;
      case 'near_miss':
        this.synthNearMiss(ctx, outNode, now, volume, pitch);
        break;
      case 'stumble':
        this.synthStumble(ctx, outNode, now, volume, pitch);
        break;
      case 'death':
        this.synthDeath(ctx, outNode, now, volume, pitch);
        break;
      case 'district_portal':
        this.synthPortal(ctx, outNode, now, volume, pitch);
        break;
      case 'ui_tap':
        this.synthUiTap(ctx, outNode, now, volume, pitch);
        break;
      case 'rank_up':
        this.synthRankUp(ctx, outNode, now, volume, pitch);
        break;
      case 'on_beat':
        this.synthOnBeat(ctx, outNode, now, volume, pitch);
        break;
      case 'grind_loop':
        this.synthGrindLoop(ctx, outNode, now, volume, pitch);
        break;
      case 'transition_crash':
        this.synthTransitionCrash(ctx, outNode, now, volume, pitch);
        break;
      case 'transition_drop':
        this.synthTransitionDrop(ctx, outNode, now, volume, pitch);
        break;
      case 'transition_splash':
      case 'transition_freeze':
        this.synthPortal(ctx, outNode, now, volume, pitch * 0.92);
        break;
      case 'trick':
        this.synthTrick(ctx, outNode, now, volume, pitch);
        break;
    }
  }

  stopLoop(id: SfxId): void {
    const loopVoice = this.activeLoops.get(id);
    if (!loopVoice) {
      return;
    }
    this.activeLoops.delete(id);
    const idx = this.voices.indexOf(loopVoice);
    if (idx >= 0) {
      this.voices.splice(idx, 1);
    }
    loopVoice.stopFn();
  }

  stopAll(): void {
    for (let i = 0; i < this.voices.length; i += 1) {
      this.voices[i]?.stopFn();
    }
    this.voices.length = 0;
    this.activeLoops.clear();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = muted ? 0 : this.masterVolume;
      this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
    }
    if (muted) {
      this.stopAll();
    }
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = clamp01(volume);
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
    }
  }

  getActiveVoiceCount(): number {
    if (this.ctx) {
      this.pruneExpiredVoices(this.ctx.currentTime);
    }
    return this.voices.length;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopAll();
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignora desconexão redundante.
      }
      this.masterGain = null;
    }
    if (this.ctx) {
      const closing = this.ctx;
      this.ctx = null;
      this.noiseBuffer = null;
      void closing.close().catch(() => {});
    }
  }

  private isLoopId(id: SfxId): boolean {
    return id === 'wall_run_loop' || id === 'grind_loop';
  }

  private hasContextConstructor(): boolean {
    const g = globalThis as {
      readonly AudioContext?: unknown;
      readonly webkitAudioContext?: unknown;
    };
    return typeof g.AudioContext === 'function' || typeof g.webkitAudioContext === 'function';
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
    this.masterGain = created.createGain();
    this.masterGain.gain.setValueAtTime(
      this.muted ? 0 : this.masterVolume,
      created.currentTime,
    );
    this.masterGain.connect(created.destination);
    this.noiseBuffer = this.createNoiseBuffer(created);
    return created;
  }

  private createNoiseBuffer(ctx: SynthAudioContext): AudioBuffer | null {
    const sampleRate = Math.max(8000, Math.floor(ctx.sampleRate || 22050));
    const length = Math.floor(sampleRate * 0.6);
    try {
      const buffer = ctx.createBuffer(1, length, sampleRate);
      if (typeof buffer.getChannelData === 'function') {
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) {
          data[i] = this.randomFn() * 2 - 1;
        }
      }
      return buffer;
    } catch {
      return null;
    }
  }

  private createOutputNode(
    ctx: SynthAudioContext,
    master: SynthGainNode,
    pan: number,
  ): SynthAudioNode {
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, ctx.currentTime);
      panner.connect(master);
      return panner;
    }
    return master;
  }

  private registerVoice(
    id: SfxId,
    endTimeSec: number,
    isLoop: boolean,
    stopFn: () => void,
  ): void {
    const voice: ActiveVoice = { id, endTimeSec, isLoop, stopFn };
    this.voices.push(voice);
    if (isLoop) {
      this.activeLoops.set(id, voice);
    }
  }

  private pruneExpiredVoices(nowSec: number): void {
    for (let i = this.voices.length - 1; i >= 0; i -= 1) {
      const voice = this.voices[i];
      if (!voice) {
        continue;
      }
      if (!voice.isLoop && nowSec >= voice.endTimeSec) {
        this.voices.splice(i, 1);
      }
    }
  }

  private safeStopNode(node: { stop: (when?: number) => void; disconnect: () => void }): void {
    try {
      node.stop();
    } catch {
      // Nó já encerrado.
    }
    try {
      node.disconnect();
    } catch {
      // Já desconectado.
    }
  }

  private synthStreet(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
    id: 'train_pass' | 'crowd',
  ): void {
    if (!this.noiseBuffer) return;
    const train = id === 'train_pass';
    const peak = now + (train ? 1.86 : 0.25);
    const end = peak + (train ? 1.2 : 0.67);
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = train ? 0.6 : 1.9;
    filter.frequency.setValueAtTime((train ? 80 : 510) * pitch, now);
    filter.frequency.exponentialRampToValueAtTime((train ? 290 : 1030) * pitch, peak);
    filter.frequency.exponentialRampToValueAtTime((train ? 90 : 640) * pitch, end);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume * (train ? 0.43 : 0.24), peak);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    noise.connect(filter);
    filter.connect(gain);
    const pan = train && ctx.createStereoPanner?.();
    if (pan) {
      pan.pan.setValueAtTime(-0.85, now);
      pan.pan.linearRampToValueAtTime(0.85, end);
      pan.connect(out);
    }
    gain.connect(pan || out);
    noise.start(now);
    noise.stop(end);
    const horn = train && ctx.createOscillator();
    if (horn) {
      const level = ctx.createGain();
      level.gain.setValueAtTime(0.001, now);
      level.gain.linearRampToValueAtTime(0.075 * volume, now + 0.09);
      level.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
      horn.type = 'sawtooth';
      horn.frequency.setValueAtTime(285 * pitch, now);
      horn.frequency.linearRampToValueAtTime(264 * pitch, now + 0.8);
      horn.connect(level);
      level.connect(pan || out);
      horn.start(now);
      horn.stop(now + 0.85);
    }
    this.registerVoice(id, end, false, () => {
      this.safeStopNode(noise);
      if (horn) this.safeStopNode(horn);
      filter.disconnect();
      gain.disconnect();
      if (pan) pan.disconnect();
    });
  }

  private synthJump(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.16;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(560 * pitch, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice('jump', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      gain.disconnect();
    });
  }

  private synthVault(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.2;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + duration);

    osc.frequency.setValueAtTime(300 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(760 * pitch, now + 0.1);
    osc.frequency.exponentialRampToValueAtTime(520 * pitch, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24 * volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice('vault', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      filter.disconnect();
      gain.disconnect();
    });
  }

  private synthSlide(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.24;
    if (!this.noiseBuffer) {
      this.synthToneFallback(ctx, out, 'slide', now, 180 * pitch, 95 * pitch, duration, volume * 0.6);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = false;
    src.playbackRate.setValueAtTime(pitch, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(420 * pitch, now + duration);
    filter.Q.setValueAtTime(2.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22 * volume, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);
    src.stop(now + duration + 0.01);

    this.registerVoice('slide', now + duration + 0.02, false, () => {
      this.safeStopNode(src);
      filter.disconnect();
      gain.disconnect();
    });
  }

  private synthWallRunStart(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(175 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(420 * pitch, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18 * volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, now);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice('wall_run_start', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      filter.disconnect();
      gain.disconnect();
    });
  }

  private synthWallRunLoop(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
    id: SfxId,
  ): void {
    if (!this.noiseBuffer) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220 * pitch, now);
      gain.gain.setValueAtTime(0.08 * volume, now);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      this.registerVoice(id, Number.POSITIVE_INFINITY, true, () => {
        this.safeStopNode(osc);
        gain.disconnect();
      });
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.setValueAtTime(0.85 * pitch, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(880 * pitch, now);
    filter.Q.setValueAtTime(3.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11 * volume, now + 0.05);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);

    this.registerVoice(id, Number.POSITIVE_INFINITY, true, () => {
      this.safeStopNode(src);
      filter.disconnect();
      gain.disconnect();
    });
  }

  private synthLand(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    this.synthToneFallback(ctx, out, 'land', now, 130 * pitch, 48 * pitch, 0.11, volume * 0.85);
  }

  private synthCoin(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.18;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(987.77 * pitch, now); // B5
    osc.frequency.setValueAtTime(1318.51 * pitch, now + 0.065); // E6

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24 * volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice('coin', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      gain.disconnect();
    });
  }

  private synthFlowOrb(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.26;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(659.25 * pitch, now); // E5
    osc.frequency.exponentialRampToValueAtTime(1318.51 * pitch, now + 0.18);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26 * volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice('flow_orb', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      gain.disconnect();
    });
  }

  private synthNearMiss(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.16;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(720 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(240 * pitch, now + duration);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500 * pitch, now);
    filter.Q.setValueAtTime(1.5, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2 * volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice('near_miss', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      filter.disconnect();
      gain.disconnect();
    });
  }

  private synthStumble(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.25;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(72 * pitch, now + duration);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26 * volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice('stumble', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      filter.disconnect();
      gain.disconnect();
    });
  }

  private synthDeath(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.48;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(48 * pitch, now + duration);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32 * volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);

    this.registerVoice('death', now + duration + 0.03, false, () => {
      this.safeStopNode(osc);
      filter.disconnect();
      gain.disconnect();
    });
  }

  private synthPortal(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.52;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(329.63 * pitch, now); // E4
    osc.frequency.setValueAtTime(440 * pitch, now + 0.1); // A4
    osc.frequency.setValueAtTime(659.25 * pitch, now + 0.2); // E5
    osc.frequency.exponentialRampToValueAtTime(987.77 * pitch, now + duration); // B5

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * volume, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);

    this.registerVoice('district_portal', now + duration + 0.03, false, () => {
      this.safeStopNode(osc);
      gain.disconnect();
    });
  }

  private synthUiTap(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    this.synthToneFallback(ctx, out, 'ui_tap', now, 620 * pitch, 820 * pitch, 0.06, volume * 0.55);
  }

  private synthRankUp(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.42;
    const root = ctx.createOscillator();
    const rootGain = ctx.createGain();
    root.type = 'triangle';
    root.frequency.setValueAtTime(523.25 * pitch, now); // C5
    root.frequency.setValueAtTime(659.25 * pitch, now + 0.08); // E5
    root.frequency.setValueAtTime(783.99 * pitch, now + 0.16); // G5
    root.frequency.setValueAtTime(1046.5 * pitch, now + 0.24); // C6

    rootGain.gain.setValueAtTime(0.001, now);
    rootGain.gain.linearRampToValueAtTime(0.24 * volume, now + 0.015);
    rootGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    root.connect(rootGain);
    rootGain.connect(out);
    root.start(now);
    root.stop(now + duration + 0.02);

    const fifth = ctx.createOscillator();
    const fifthGain = ctx.createGain();
    fifth.type = 'sine';
    fifth.frequency.setValueAtTime(783.99 * pitch, now + 0.08); // G5
    fifth.frequency.exponentialRampToValueAtTime(1567.98 * pitch, now + duration); // G6

    fifthGain.gain.setValueAtTime(0.001, now + 0.08);
    fifthGain.gain.linearRampToValueAtTime(0.14 * volume, now + 0.1);
    fifthGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    fifth.connect(fifthGain);
    fifthGain.connect(out);
    fifth.start(now + 0.08);
    fifth.stop(now + duration + 0.02);

    this.registerVoice('rank_up', now + duration + 0.03, false, () => {
      this.safeStopNode(root);
      this.safeStopNode(fifth);
      rootGain.disconnect();
      fifthGain.disconnect();
    });
  }

  private synthOnBeat(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.16;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880 * pitch, now); // A5
    osc.frequency.exponentialRampToValueAtTime(1318.51 * pitch, now + 0.06); // E6

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22 * volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    const sparkle = ctx.createOscillator();
    const sparkleGain = ctx.createGain();
    sparkle.type = 'triangle';
    sparkle.frequency.setValueAtTime(1760 * pitch, now); // A6

    sparkleGain.gain.setValueAtTime(0.001, now);
    sparkleGain.gain.linearRampToValueAtTime(0.1 * volume, now + 0.004);
    sparkleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    sparkle.connect(sparkleGain);
    sparkleGain.connect(out);
    sparkle.start(now);
    sparkle.stop(now + 0.11);

    this.registerVoice('on_beat', now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      this.safeStopNode(sparkle);
      gain.disconnect();
      sparkleGain.disconnect();
    });
  }

  private synthGrindLoop(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(520 * pitch, now);
    ringGain.gain.setValueAtTime(0.001, now);
    ringGain.gain.linearRampToValueAtTime(0.05 * volume, now + 0.04);
    ring.connect(ringGain);
    ringGain.connect(out);
    ring.start(now);

    if (!this.noiseBuffer) {
      this.registerVoice('grind_loop', Number.POSITIVE_INFINITY, true, () => {
        this.safeStopNode(ring);
        ringGain.disconnect();
      });
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.setValueAtTime(1.15 * pitch, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200 * pitch, now);
    filter.Q.setValueAtTime(5.5, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14 * volume, now + 0.035);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);

    this.registerVoice('grind_loop', Number.POSITIVE_INFINITY, true, () => {
      this.safeStopNode(src);
      this.safeStopNode(ring);
      filter.disconnect();
      gain.disconnect();
      ringGain.disconnect();
    });
  }

  private synthTransitionCrash(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.46;

    // Impacto sub-grave
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145 * pitch, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.28);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.36 * volume, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.36);

    // Transiente elétrico HQ (sawtooth filtrado)
    const crunch = ctx.createOscillator();
    const crunchFilter = ctx.createBiquadFilter();
    const crunchGain = ctx.createGain();
    crunch.type = 'sawtooth';
    crunch.frequency.setValueAtTime(420 * pitch, now);
    crunch.frequency.exponentialRampToValueAtTime(95 * pitch, now + 0.22);
    crunchFilter.type = 'lowpass';
    crunchFilter.frequency.setValueAtTime(2800 * pitch, now);
    crunchFilter.frequency.exponentialRampToValueAtTime(320, now + 0.24);
    crunchGain.gain.setValueAtTime(0.001, now);
    crunchGain.gain.linearRampToValueAtTime(0.22 * volume, now + 0.006);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    crunch.connect(crunchFilter);
    crunchFilter.connect(crunchGain);
    crunchGain.connect(out);
    crunch.start(now);
    crunch.stop(now + 0.28);

    // Explosão de ruído / estilhaço de placa com sweep de bandpass
    const noise = this.noiseBuffer ? ctx.createBufferSource() : null;
    const noiseFilter = noise ? ctx.createBiquadFilter() : null;
    const noiseGain = noise ? ctx.createGain() : null;
    if (noise && noiseFilter && noiseGain && this.noiseBuffer) {
      noise.buffer = this.noiseBuffer;
      noise.loop = false;
      noise.playbackRate.setValueAtTime(pitch, now);
      noiseFilter.type = 'bandpass';
      noiseFilter.Q.setValueAtTime(1.2, now);
      noiseFilter.frequency.setValueAtTime(2600 * pitch, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(360, now + duration);
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(0.32 * volume, now + 0.01);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(out);
      noise.start(now);
      noise.stop(now + duration + 0.02);
    }

    this.registerVoice('transition_crash', now + duration + 0.03, false, () => {
      this.safeStopNode(sub);
      this.safeStopNode(crunch);
      if (noise) this.safeStopNode(noise);
      subGain.disconnect();
      crunchFilter.disconnect();
      crunchGain.disconnect();
      if (noiseFilter) noiseFilter.disconnect();
      if (noiseGain) noiseGain.disconnect();
    });
  }

  private synthTransitionDrop(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.36;

    const drop = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    drop.type = 'sawtooth';
    drop.frequency.setValueAtTime(320 * pitch, now);
    drop.frequency.exponentialRampToValueAtTime(52 * pitch, now + duration);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    drop.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    drop.start(now);
    drop.stop(now + duration + 0.02);

    // Pop seco de skate batendo no piso
    const pop = ctx.createOscillator();
    const popGain = ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(920 * pitch, now);
    pop.frequency.exponentialRampToValueAtTime(220 * pitch, now + 0.065);
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.2 * volume, now + 0.005);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    pop.connect(popGain);
    popGain.connect(out);
    pop.start(now);
    pop.stop(now + 0.085);

    this.registerVoice('transition_drop', now + duration + 0.03, false, () => {
      this.safeStopNode(drop);
      this.safeStopNode(pop);
      filter.disconnect();
      gain.disconnect();
      popGain.disconnect();
    });
  }

  private synthTrick(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    now: number,
    volume: number,
    pitch: number,
  ): void {
    const duration = 0.22;

    // Pop ágil do shape + brilho ascendente
    const pop = ctx.createOscillator();
    const popGain = ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(260 * pitch, now);
    pop.frequency.exponentialRampToValueAtTime(900 * pitch, now + 0.14);
    pop.frequency.exponentialRampToValueAtTime(660 * pitch, now + duration);
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.24 * volume, now + 0.008);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    pop.connect(popGain);
    popGain.connect(out);
    pop.start(now);
    pop.stop(now + duration + 0.01);

    // Whoosh de rotação da prancha
    const noise = this.noiseBuffer ? ctx.createBufferSource() : null;
    const filter = noise ? ctx.createBiquadFilter() : null;
    const noiseGain = noise ? ctx.createGain() : null;
    if (noise && filter && noiseGain && this.noiseBuffer) {
      noise.buffer = this.noiseBuffer;
      noise.loop = false;
      noise.playbackRate.setValueAtTime(pitch, now);
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(2.6, now);
      filter.frequency.setValueAtTime(1100 * pitch, now);
      filter.frequency.exponentialRampToValueAtTime(3200 * pitch, now + 0.16);
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(0.16 * volume, now + 0.025);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.2);
    }

    this.registerVoice('trick', now + duration + 0.02, false, () => {
      this.safeStopNode(pop);
      if (noise) this.safeStopNode(noise);
      popGain.disconnect();
      if (filter) filter.disconnect();
      if (noiseGain) noiseGain.disconnect();
    });
  }

  private synthToneFallback(
    ctx: SynthAudioContext,
    out: SynthAudioNode,
    id: SfxId,
    now: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);

    this.registerVoice(id, now + duration + 0.02, false, () => {
      this.safeStopNode(osc);
      gain.disconnect();
    });
  }
}
