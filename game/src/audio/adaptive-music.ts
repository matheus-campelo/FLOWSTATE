/**
 * FLOWSTATE — Mixer de Música Adaptativa a 126 BPM (`IAudioStemSource`, M1/M2).
 *
 * Recursos:
 * - Tempo fixo de 126 BPM (`BEAT_SEC = 60 / 126`, `BAR_SEC = 4 * BEAT_SEC`).
 * - Stems verticais sintetizados em WebAudio (com fallback seguro no-op em Node/Vitest):
 *   `drums_bass` (base), `parkour` (funk-rock), `skate` (punk-bass), além de slots
 *   prontos para M2 (`surf` solar-synth e `snowboard` electro-guitar) e suporte `.ogg`.
 * - Crossfade de modalidade quantizado ao compasso (`quantizeToBar = true` por padrão).
 * - Camada dinâmica de `ComboIntensity` (`0..1`).
 * - Relógio de batida com `getBeatPhase()` `[0, 1)`, `isOnBeat()` (`±12%` por padrão)
 *   e callbacks `onBeat` para `ON BEAT +25%` e pulso diegético no personagem/cena.
 */

import {
  DEFAULT_MUSIC_BPM,
  MODALITY_IDS,
  type AudioAssetFormat,
  type AudioBeatCallback,
  type AudioStemId,
  type IAudioStemSource,
  type ModalityId,
} from '../core/contracts';
import type {
  SynthAudioContext,
  SynthGainNode,
  SynthOscillatorNode,
} from './sfx-synth';

export const MUSIC_BPM = DEFAULT_MUSIC_BPM;
export const BEAT_SEC = 60 / MUSIC_BPM;
export const BAR_BEATS = 4;
export const BAR_SEC = BEAT_SEC * BAR_BEATS;

/** Janela padrão ON BEAT: ±12% da duração da batida (~57.1 ms a 126 BPM). */
export const ON_BEAT_TOLERANCE_RATIO = 0.12;
export const ON_BEAT_TOLERANCE_SEC = BEAT_SEC * ON_BEAT_TOLERANCE_RATIO;

const ALL_STEMS: readonly AudioStemId[] = [
  'drums_bass',
  'parkour',
  'skate',
  'surf',
  'snowboard',
] as const;

const BASS_ROOTS_HZ = [82.41, 82.41, 98.0, 110.0, 82.41, 123.47, 110.0, 98.0] as const;
const PARKOUR_CHORD_HZ = [329.63, 392.0, 440.0, 493.88] as const;
const SKATE_RIFF_HZ = [164.81, 164.81, 246.94, 220.0] as const;
const SURF_PAD_HZ = [329.63, 415.3, 493.88, 392.0] as const;
const SURF_SOLAR_ARP_HZ = [659.25, 830.61, 987.77, 783.99] as const;
const SNOW_POWER_HZ = [146.83, 146.83, 196.0, 220.0] as const;
const SNOW_LEAD_HZ = [587.33, 659.25, 783.99, 880.0] as const;

export interface StemSynthProfile {
  readonly modality: ModalityId;
  readonly styleLabel: string;
  readonly primaryWave: OscillatorType;
  readonly accentWave: OscillatorType;
  readonly notesHz: readonly number[];
}

export const STEM_SYNTH_PROFILES: Readonly<Record<ModalityId, StemSynthProfile>> = {
  parkour: {
    modality: 'parkour',
    styleLabel: 'funk_rock',
    primaryWave: 'triangle',
    accentWave: 'square',
    notesHz: PARKOUR_CHORD_HZ,
  },
  skate: {
    modality: 'skate',
    styleLabel: 'punk_bass',
    primaryWave: 'sawtooth',
    accentWave: 'triangle',
    notesHz: SKATE_RIFF_HZ,
  },
  surf: {
    modality: 'surf',
    styleLabel: 'solar_synth',
    primaryWave: 'sine',
    accentWave: 'triangle',
    notesHz: SURF_SOLAR_ARP_HZ,
  },
  snowboard: {
    modality: 'snowboard',
    styleLabel: 'electro_guitar',
    primaryWave: 'sawtooth',
    accentWave: 'square',
    notesHz: SNOW_LEAD_HZ,
  },
} as const;

export interface AdaptiveMusicOptions {
  readonly bpm?: number;
  readonly initialModality?: ModalityId;
  readonly masterVolume?: number;
  readonly muted?: boolean;
  readonly contextFactory?: () => SynthAudioContext | null;
}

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

export class AdaptiveMusicMixer implements IAudioStemSource {
  readonly bpm: number;
  readonly beatDurationSec: number;
  readonly barDurationSec: number;

  private _format: AudioAssetFormat = 'synth';
  private readonly contextFactory: () => SynthAudioContext | null;

  private ctx: SynthAudioContext | null = null;
  private masterGain: SynthGainNode | null = null;
  private readonly stemBuses: Record<AudioStemId, SynthGainNode | null> = {
    drums_bass: null,
    parkour: null,
    skate: null,
    surf: null,
    snowboard: null,
  };
  private readonly stemGains: Record<AudioStemId, number> = {
    drums_bass: 0.85,
    parkour: 0.75,
    skate: 0,
    surf: 0,
    snowboard: 0,
  };
  private readonly stemUrls: Partial<Record<AudioStemId, string>> = {};
  private readonly activeOscillators: SynthOscillatorNode[] = [];
  private readonly beatListeners: AudioBeatCallback[] = [];

  private activeModality: ModalityId;
  private pendingModality: ModalityId | null = null;
  private comboIntensity = 0;
  private masterVolume: number;
  private muted: boolean;
  private playing = false;
  private paused = false;
  private disposed = false;

  // Relógio de transporte (suporta simulação `update(dt)` e `ctx.currentTime`)
  private transportTimeSec = 0;
  private manualClockDriven = false;
  private ctxStartTimeSec = 0;
  private ctxPausedAtSec = 0;
  private ctxPausedAccumSec = 0;
  private lastBeatIndex = -1;

  constructor(options: AdaptiveMusicOptions = {}) {
    this.bpm =
      options.bpm !== undefined && options.bpm > 0 ? options.bpm : MUSIC_BPM;
    this.beatDurationSec = 60 / this.bpm;
    this.barDurationSec = this.beatDurationSec * BAR_BEATS;
    this.activeModality = options.initialModality ?? 'parkour';
    this.masterVolume = clamp01(options.masterVolume ?? 0.65);
    this.muted = options.muted ?? false;
    this.contextFactory = options.contextFactory ?? defaultAudioContextFactory;
    this.applyStemGainTargets(false);
  }

  get format(): AudioAssetFormat {
    return this._format;
  }

  async initialize(): Promise<void> {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Permanece em modo seguro se o navegador bloquear autoplay antes do gesto.
      }
    }
  }

  async loadStemUrl(stem: AudioStemId, url: string): Promise<void> {
    if (this.disposed || !url) return;
    this.stemUrls[stem] = url;
    this._format = 'ogg';
  }

  start(): void {
    if (this.disposed) return;
    const ctx = this.muted ? this.ctx : this.ensureContext();
    this.playing = true;
    this.paused = false;
    this.transportTimeSec = 0;
    this.manualClockDriven = false;
    this.lastBeatIndex = -1;
    this.ctxPausedAccumSec = 0;
    this.ctxPausedAtSec = 0;
    this.ctxStartTimeSec = ctx ? ctx.currentTime : 0;

    this.applyStemGainTargets(true);
    this.processBeatProgress(0);
  }

  stop(): void {
    this.playing = false;
    this.paused = false;
    this.transportTimeSec = 0;
    this.manualClockDriven = false;
    this.pendingModality = null;
    this.lastBeatIndex = -1;
    this.stopScheduledOscillators();
  }

  setPaused(paused: boolean): void {
    if (!this.playing || this.paused === paused) return;
    this.paused = paused;
    if (this.ctx) {
      if (paused) {
        this.ctxPausedAtSec = this.ctx.currentTime;
      } else {
        this.ctxPausedAccumSec += Math.max(0, this.ctx.currentTime - this.ctxPausedAtSec);
      }
    }
    if (this.masterGain && this.ctx) {
      const target = paused || this.muted ? 0 : this.masterVolume;
      this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
    }
  }

  setActiveModality(modality: ModalityId, quantizeToBar = true): void {
    if (modality === this.activeModality && this.pendingModality === null) {
      return;
    }
    if (!this.playing || !quantizeToBar) {
      this.activeModality = modality;
      this.pendingModality = null;
      this.applyStemGainTargets(true);
      return;
    }
    this.pendingModality = modality;
  }

  setComboIntensity(intensity: number): void {
    this.comboIntensity = clamp01(intensity);
    this.applyStemGainTargets(true);
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = clamp01(volume);
    if (this.masterGain && this.ctx && !this.muted && !this.paused) {
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = muted || this.paused ? 0 : this.masterVolume;
      this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
    }
  }

  getActiveModality(): ModalityId {
    return this.activeModality;
  }

  getPendingModality(): ModalityId | null {
    return this.pendingModality;
  }

  getComboIntensity(): number {
    return this.comboIntensity;
  }

  getBeatIndex(): number {
    return Math.max(0, this.lastBeatIndex);
  }

  getStemGain(stem: AudioStemId): number {
    return this.stemGains[stem];
  }

  getStemProfile(modality: ModalityId = this.activeModality): StemSynthProfile {
    return STEM_SYNTH_PROFILES[modality];
  }

  getLoadedStemUrls(): Readonly<Partial<Record<AudioStemId, string>>> {
    return this.stemUrls;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  isPaused(): boolean {
    return this.paused;
  }

  /**
   * Avança deterministicamente o relógio musical em `dtSec` segundos (ex.: 60 Hz).
   * Dispara batidas, crossfades quantizados por compasso e notas WebAudio.
   */
  update(dtSec: number): void {
    if (!this.playing || this.paused || !Number.isFinite(dtSec) || dtSec <= 0) {
      return;
    }
    this.manualClockDriven = true;
    this.transportTimeSec += dtSec;
    this.processBeatProgress(this.transportTimeSec);
  }

  getBeatPhase(): number {
    const t = this.getEffectiveTimeSec();
    const raw = (t / this.beatDurationSec) % 1;
    return raw < 0 ? raw + 1 : raw;
  }

  isOnBeat(toleranceSec?: number): boolean {
    if (!this.playing || this.paused) {
      return false;
    }
    const tol =
      toleranceSec !== undefined && toleranceSec >= 0
        ? toleranceSec
        : this.beatDurationSec * ON_BEAT_TOLERANCE_RATIO;
    const phase = this.getBeatPhase();
    const nearestBeatDistRatio = phase <= 0.5 ? phase : 1 - phase;
    const distSec = nearestBeatDistRatio * this.beatDurationSec;
    return distSec <= tol + 1e-9;
  }

  onBeat(callback: AudioBeatCallback): () => void {
    if (!this.beatListeners.includes(callback)) {
      this.beatListeners.push(callback);
    }
    return () => {
      const idx = this.beatListeners.indexOf(callback);
      if (idx >= 0) {
        this.beatListeners.splice(idx, 1);
      }
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.beatListeners.length = 0;

    for (let i = 0; i < ALL_STEMS.length; i += 1) {
      const stem = ALL_STEMS[i]!;
      const bus = this.stemBuses[stem];
      if (bus) {
        try {
          bus.disconnect();
        } catch {
          // Ignora desconexão redundante.
        }
        this.stemBuses[stem] = null;
      }
    }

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
      void closing.close().catch(() => {});
    }
  }

  private getEffectiveTimeSec(): number {
    if (!this.playing) return 0;
    if (!this.manualClockDriven && this.ctx !== null) {
      const rawCtxElapsed = this.paused
        ? this.ctxPausedAtSec - this.ctxStartTimeSec - this.ctxPausedAccumSec
        : this.ctx.currentTime - this.ctxStartTimeSec - this.ctxPausedAccumSec;
      const clamped = rawCtxElapsed > 0 ? rawCtxElapsed : 0;
      if (!this.paused && clamped > this.transportTimeSec) {
        this.transportTimeSec = clamped;
        this.processBeatProgress(clamped);
      }
      return this.transportTimeSec;
    }
    return this.transportTimeSec;
  }

  private processBeatProgress(elapsedSec: number): void {
    const currentBeat = Math.floor(elapsedSec / this.beatDurationSec + 1e-9);
    while (this.lastBeatIndex < currentBeat) {
      this.lastBeatIndex += 1;
      const beatIdx = this.lastBeatIndex;
      const isBarStart = beatIdx % BAR_BEATS === 0;
      const beatTimeSec = beatIdx * this.beatDurationSec;

      if (isBarStart && this.pendingModality !== null) {
        this.activeModality = this.pendingModality;
        this.pendingModality = null;
        this.applyStemGainTargets(true);
      }

      this.scheduleBeatAudio(beatIdx);

      for (let i = 0; i < this.beatListeners.length; i += 1) {
        this.beatListeners[i]?.(beatIdx, isBarStart, beatTimeSec);
      }
    }
  }

  private applyStemGainTargets(applyToAudioNodes: boolean): void {
    const intensityBoost = 0.72 + this.comboIntensity * 0.28;
    this.stemGains.drums_bass = 0.7 + this.comboIntensity * 0.25;

    for (let i = 0; i < MODALITY_IDS.length; i += 1) {
      const m = MODALITY_IDS[i]!;
      this.stemGains[m] = m === this.activeModality ? intensityBoost : 0;
    }

    if (!applyToAudioNodes || !this.ctx) return;

    const now = this.ctx.currentTime;
    const fadeEnd = now + Math.min(0.18, this.beatDurationSec * 0.38);
    for (let i = 0; i < ALL_STEMS.length; i += 1) {
      const stem = ALL_STEMS[i]!;
      const bus = this.stemBuses[stem];
      if (!bus) continue;
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(this.stemGains[stem], fadeEnd);
    }
  }

  private ensureContext(): SynthAudioContext | null {
    if (this.ctx) return this.ctx;
    const created = this.contextFactory();
    if (!created) return null;

    this.ctx = created;
    this.masterGain = created.createGain();
    this.masterGain.gain.setValueAtTime(
      this.muted || this.paused ? 0 : this.masterVolume,
      created.currentTime,
    );
    this.masterGain.connect(created.destination);

    for (let i = 0; i < ALL_STEMS.length; i += 1) {
      const stem = ALL_STEMS[i]!;
      const bus = created.createGain();
      bus.gain.setValueAtTime(this.stemGains[stem], created.currentTime);
      bus.connect(this.masterGain);
      this.stemBuses[stem] = bus;
    }

    return created;
  }

  private scheduleBeatAudio(beatIdx: number): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || this.paused || this.masterVolume <= 0) return;

    this.pruneStoppedOscillators();

    const now = ctx.currentTime;
    const stepInBar = beatIdx % BAR_BEATS;
    const drumsBus = this.stemBuses.drums_bass;

    if (drumsBus) {
      // Kick no tempo 1 e 3 (ou todos os tempos em ComboIntensity >= 0.65)
      if (stepInBar === 0 || stepInBar === 2 || this.comboIntensity >= 0.65) {
        this.spawnTone(ctx, drumsBus, 'sine', 128, 46, now, 0.14, 0.38);
      }
      // Linha de baixo base
      const bassHz = BASS_ROOTS_HZ[beatIdx % BASS_ROOTS_HZ.length]!;
      this.spawnTone(ctx, drumsBus, 'triangle', bassHz, bassHz * 0.98, now, 0.22, 0.26);

      // Camada extra de ComboIntensity (pulso agudo de energia)
      if (this.comboIntensity > 0.2) {
        this.spawnTone(
          ctx,
          drumsBus,
          'square',
          bassHz * 4,
          bassHz * 4,
          now + this.beatDurationSec * 0.5,
          0.08,
          0.08 * this.comboIntensity,
        );
      }
    }

    // Stem específico da modalidade ativa (funk-rock / punk-bass / solar-synth / electro-guitar)
    const modBus = this.stemBuses[this.activeModality];
    if (modBus) {
      switch (this.activeModality) {
        case 'parkour': {
          const hz = PARKOUR_CHORD_HZ[stepInBar]!;
          this.spawnTone(ctx, modBus, 'triangle', hz, hz, now, 0.18, 0.22);
          if (this.comboIntensity >= 0.4) {
            this.spawnTone(
              ctx,
              modBus,
              'square',
              hz * 2,
              hz * 2,
              now + this.beatDurationSec * 0.5,
              0.08,
              0.07 * this.comboIntensity,
            );
          }
          break;
        }
        case 'skate': {
          const hz = SKATE_RIFF_HZ[stepInBar]!;
          this.spawnTone(ctx, modBus, 'sawtooth', hz, hz * 1.01, now, 0.2, 0.2);
          if (stepInBar === 1 || stepInBar === 3) {
            this.spawnTone(
              ctx,
              modBus,
              'triangle',
              hz * 2,
              hz * 2,
              now + this.beatDurationSec * 0.5,
              0.11,
              0.12 + 0.06 * this.comboIntensity,
            );
          }
          break;
        }
        case 'surf': {
          // Solar synth: warm sine pad + off-beat shimmering solar arpeggio
          const padHz = SURF_PAD_HZ[stepInBar]!;
          const arpHz = SURF_SOLAR_ARP_HZ[stepInBar]!;
          this.spawnTone(ctx, modBus, 'sine', padHz, padHz * 1.005, now, 0.34, 0.19);
          this.spawnTone(
            ctx,
            modBus,
            'triangle',
            arpHz,
            arpHz * 1.01,
            now + this.beatDurationSec * 0.5,
            0.16,
            0.13 + 0.08 * this.comboIntensity,
          );
          if (this.comboIntensity >= 0.4) {
            this.spawnTone(
              ctx,
              modBus,
              'sine',
              arpHz * 1.5,
              arpHz * 1.5,
              now + this.beatDurationSec * 0.75,
              0.1,
              0.08 * this.comboIntensity,
            );
          }
          break;
        }
        case 'snowboard': {
          // Electro-guitar: driven sawtooth power-chord root + 5th + square lead shred
          const powerHz = SNOW_POWER_HZ[stepInBar]!;
          const leadHz = SNOW_LEAD_HZ[stepInBar]!;
          this.spawnTone(ctx, modBus, 'sawtooth', powerHz, powerHz * 0.995, now, 0.22, 0.2);
          this.spawnTone(ctx, modBus, 'sawtooth', powerHz * 1.5, powerHz * 1.5, now, 0.2, 0.13);
          this.spawnTone(
            ctx,
            modBus,
            'square',
            leadHz,
            leadHz,
            now + this.beatDurationSec * 0.5,
            0.14,
            0.11 + 0.08 * this.comboIntensity,
          );
          break;
        }
      }
    }
  }

  private spawnTone(
    ctx: SynthAudioContext,
    dest: SynthGainNode,
    type: OscillatorType,
    startHz: number,
    endHz: number,
    whenSec: number,
    durationSec: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startHz, whenSec);
    if (endHz !== startHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), whenSec + durationSec);
    }

    env.gain.setValueAtTime(0.001, whenSec);
    env.gain.linearRampToValueAtTime(peakGain, whenSec + 0.012);
    env.gain.exponentialRampToValueAtTime(0.001, whenSec + durationSec);

    osc.connect(env);
    env.connect(dest);
    osc.start(whenSec);
    osc.stop(whenSec + durationSec + 0.01);
    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // Ignora desconexão redundante.
      }
    };
    this.activeOscillators.push(osc);
  }

  private pruneStoppedOscillators(): void {
    if (this.activeOscillators.length > 32) {
      this.activeOscillators.splice(0, this.activeOscillators.length - 16);
    }
  }

  private stopScheduledOscillators(): void {
    for (let i = 0; i < this.activeOscillators.length; i += 1) {
      const osc = this.activeOscillators[i];
      if (!osc) continue;
      try {
        osc.stop();
      } catch {
        // Já encerrado.
      }
      try {
        osc.disconnect();
      } catch {
        // Já desconectado.
      }
    }
    this.activeOscillators.length = 0;
  }
}

export function createAdaptiveMusicMixer(
  options: AdaptiveMusicOptions = {},
): AdaptiveMusicMixer {
  return new AdaptiveMusicMixer(options);
}
