/**
 * FLOWSTATE — Orquestrador completo do app (M0 Parkour + M1 Skate & Transição Parkour↔Skate).
 *
 * Integra ponta a ponta:
 * - Simulação fixa 60 Hz (`FixedLoop` + `RunnerHfsm` + `DifficultyCurve` + `FloatingOrigin` + `StyleRankSystem`)
 * - Transições de bioma/modalidade (`BiomeTransitionController` Parkour ↔ Skate)
 * - Streaming determinístico multi-modalidade (`ChunkStreamer` + `PARKOUR_CHUNKS` / `SKATE_CHUNKS`) via `ChunkSyncBuffer` (zero-GC)
 * - Controles touch retrato & teclado (`InputBuffer` + `TouchGestureRecognizer`)
 * - Renderização Three.js cel-shading (`WorldRenderer` + halftone inline + `ORLA_SKATE_PALETTE` + `VfxPool`)
 * - Áudio sintetizado (`SfxSynth`) + trilha vertical 126 BPM (`RhythmEngine`) + Haptics/lifecycle Capacitor
 * - UI HQ (`GameHud`) com economia térmica (~30 fps fora de corrida)
 * - API tipada `window.__FLOWSTATE_DEBUG__` para `visual-qa.mjs`
 */

import { RhythmEngine, SfxSynth } from '../audio';
import {
  DEFAULT_CONTROL_CONFIG,
  DEFAULT_MUSIC_BPM,
  DEFAULT_SAWTOOTH_CONFIG,
  DifficultyCurve,
  EventBus,
  FIXED_TIMESTEP_SEC,
  FixedLoop,
  FloatingOrigin,
  InputBuffer,
  RunnerHfsm,
  StyleRankSystem,
  TouchGestureRecognizer,
  attachKeyboardHandlers,
  attachPointerHandlers,
  createInitialPerfMetricsSnapshot,
  createInitialRunnerSnapshot,
  createLocalBestStore,
  type DeathCauseCode,
  type GestureType,
  type IHapticsProvider,
  type ModalityId,
  type MutablePerfMetricsSnapshot,
  type MutableRunnerSnapshot,
  type PerfMetricsSnapshot,
  type PerformanceTier,
  type RunnerSnapshot,
  type StyleActionOptions,
  type TransitionOnomatopoeia,
} from '../core';
import {
  PARKOUR_BREATHER_CHUNK,
  PARKOUR_CHUNKS,
  PARKOUR_PORTAL_CHUNK,
  PARKOUR_PROFILE,
  PARKOUR_TO_SKATE_TRANSITION_CHUNK,
  SKATE_BREATHER_CHUNK,
  SKATE_CHUNKS,
  SKATE_PORTAL_CHUNK,
  SKATE_PROFILE,
  SKATE_TO_PARKOUR_TRANSITION_CHUNK,
} from '../modes';
import {
  URBAN_PALETTE,
  WorldRenderer,
  type DebugSceneInfo,
} from '../render';
import {
  BiomeTransitionController,
  ChunkStreamer,
  resolveTransitionOnomatopoeia,
} from '../track';
import { GameHud, type HudSyncOptions } from './hud';
import {
  ChunkSyncBuffer,
  UiStateMachine,
  formatTrickLabel,
  shouldRenderFrameForState,
  type QualitySelection,
  type UiScreenState,
} from './hud-state';

/** Espelha exatamente o contrato de `src/platform/index.ts`. */
export interface PlatformHooks {
  onPause?: () => void;
  onResume?: () => void;
}

export interface PlatformBridge {
  readonly isNative: boolean;
  readonly haptics: IHapticsProvider;
  dispose: () => void;
}

export type PlatformInitializer = (hooks?: PlatformHooks) => Promise<PlatformBridge>;

export interface DebugCameraPose {
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly fovDeg?: number;
}

export interface FlowstateDebugApi {
  getMetrics: () => PerfMetricsSnapshot;
  getSnapshot: () => RunnerSnapshot;
  getSceneInfo: () => DebugSceneInfo;
  getState: () => UiScreenState;
  startRun: (seed?: number) => void;
  triggerGesture: (gesture: GestureType) => void;
  setQuality: (selection: QualitySelection) => void;
  setQualityTier: (tier: PerformanceTier) => void;
  setSteppedAnimation: (enabled: boolean) => void;
  setBenchmarkVisible: (visible: boolean) => void;
  setCameraDebugPose: (pose: DebugCameraPose | null) => void;
  forceState: (state: UiScreenState, options?: { reason?: DeathCauseCode }) => void;
  stepSimulation: (steps?: number) => void;
  getColdStartMs: () => number;
  triggerPortal: () => void;
  triggerTransitionToSkate: () => void;
  skipToSkateChunk: (options?: { readonly breatherOnly?: boolean }) => void;
  setBiomeBlend: (blend01: number) => void;
}

declare global {
  interface Window {
    __FLOWSTATE_DEBUG__?: FlowstateDebugApi;
  }
}

export interface GameAppOptions {
  readonly container: HTMLElement;
  readonly platformInit?: PlatformInitializer;
  readonly initialSeed?: number;
}

const MAX_ACTIVE_CHUNKS = 12;
const STREAM_LOOK_AHEAD_METERS = 160;
const DEFAULT_SEED = 20261229;
const FIRST_TRANSITION_SEC = 25;
const TRANSITION_CYCLE_SEC = 40;
const TRANSITION_DURATION_SEC = 5.0;
const PERFECT_TRANSITION_GESTURES: readonly GestureType[] = [
  'tap',
  'swipe_up',
  'swipe_down',
  'swipe_left',
  'swipe_right',
];

function shouldAutoEnableBenchmark(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('bench') === '1';
  } catch {
    return false;
  }
}

function profileForModality(modality: ModalityId) {
  return modality === 'skate' ? SKATE_PROFILE : PARKOUR_PROFILE;
}

function transitionChunkFor(toModality: ModalityId) {
  return toModality === 'skate'
    ? PARKOUR_TO_SKATE_TRANSITION_CHUNK
    : SKATE_TO_PARKOUR_TRANSITION_CHUNK;
}

function transitionSubtitleFor(toModality: ModalityId): string {
  return toModality === 'skate' ? 'ORLA · SKATE' : 'PARQUE · PARKOUR';
}

function chunkHasBreakableBillboard(chunk: {
  readonly obstacles: readonly { readonly kind: string }[];
}): boolean {
  const obstacles = chunk.obstacles;
  for (let i = 0; i < obstacles.length; i += 1) {
    if (obstacles[i]?.kind === 'breakable_billboard') {
      return true;
    }
  }
  return false;
}

export class GameApp {
  private readonly container: HTMLElement;
  private readonly shell: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;

  private readonly eventBus: EventBus;
  private readonly fixedLoop: FixedLoop;
  private readonly inputBuffer: InputBuffer;
  private readonly gestureRecognizer: TouchGestureRecognizer;
  private readonly floatingOrigin: FloatingOrigin;
  private readonly difficultyCurve: DifficultyCurve;
  private readonly styleRank: StyleRankSystem;
  private readonly transitionController: BiomeTransitionController;
  private readonly hfsm: RunnerHfsm;
  private readonly chunkStreamer: ChunkStreamer;
  private readonly chunkSync: ChunkSyncBuffer;
  private readonly worldRenderer: WorldRenderer;
  private readonly sfx: SfxSynth;
  private readonly rhythm: RhythmEngine;
  private readonly hud: GameHud;
  private readonly uiState: UiStateMachine;

  private readonly perfMetricsScratch: MutablePerfMetricsSnapshot =
    createInitialPerfMetricsSnapshot('high');
  private readonly hudSnapshot: MutableRunnerSnapshot = createInitialRunnerSnapshot(
    0,
    DEFAULT_CONTROL_CONFIG.steppedAnimation15Fps,
  );
  private readonly hudSyncScratch: {
    -readonly [K in keyof HudSyncOptions]: HudSyncOptions[K];
  } = {
    screen: 'title',
    settingsOpen: false,
    isNewRecord: false,
    qualitySelection: 'auto',
    steppedAnimEnabled: DEFAULT_CONTROL_CONFIG.steppedAnimation15Fps,
    muted: false,
    benchmarkVisible: false,
  };
  private readonly sfxLandOptionsScratch: { volume: number } = { volume: 0.7 };
  private readonly sfxCoinOptionsScratch: { pan: number } = { pan: 0 };
  private readonly styleActionScratch: { onBeat: boolean } = { onBeat: false };
  private readonly isCollectibleCollectedBound = (
    instanceId: number,
    collectibleIndex: number,
  ): boolean => this.hfsm.isCollectibleCollected(instanceId, collectibleIndex);

  private platformBridge: PlatformBridge | null = null;
  private readonly unsubscribers: (() => void)[] = [];

  private rafId: number | null = null;
  private lastRafMs = 0;
  private lastRenderMs = -1000;
  private elapsedVisualSec = 0;
  private coldStartMs = 0;
  private firstFrameRecorded = false;
  private disposed = false;

  private currentSeed: number;
  private runStartBestMeters = 0;
  private lastRunWasNewRecord = false;
  private qualitySelection: QualitySelection = 'auto';
  private steppedAnimEnabled = DEFAULT_CONTROL_CONFIG.steppedAnimation15Fps;
  private muted = false;
  private benchmarkVisible: boolean;
  private debugCameraPose: DebugCameraPose | null = null;
  private beatAccumSec = 0;
  private lastComboRankOrder = 0;
  private portalScheduledForCycle = false;
  private manualBiomeBlend: number | null = null;
  private lastWarmupItems = 0;
  private handlingTransitionStart = false;
  private handlingHitStop = false;
  private handlingTransitionPerfect = false;
  private perfectFeedbackShownForTransition = false;
  private pendingTransitionModality: ModalityId | null = null;
  private pendingTransitionOnomatopoeia: TransitionOnomatopoeia = 'CRASH!';
  private lastTransitionToModality: ModalityId = 'skate';
  private crossedTransitionChunkInstanceId = -1;

  constructor(options: GameAppOptions) {
    this.container = options.container;
    this.currentSeed = options.initialSeed ?? DEFAULT_SEED;
    this.benchmarkVisible = shouldAutoEnableBenchmark();

    this.shell = document.createElement('div');
    this.shell.className = 'fs-shell';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fs-canvas';
    this.shell.appendChild(this.canvas);
    this.container.replaceChildren(this.shell);

    // 1. Núcleo de simulação determinístico (60 Hz)
    this.eventBus = new EventBus();
    this.fixedLoop = new FixedLoop({ fixedDtSec: FIXED_TIMESTEP_SEC });
    this.inputBuffer = new InputBuffer({
      bufferWindowSec: PARKOUR_PROFILE.inputBufferSec,
      coyoteWindowSec: PARKOUR_PROFILE.coyoteTimeSec,
      controlConfig: DEFAULT_CONTROL_CONFIG,
    });
    this.gestureRecognizer = new TouchGestureRecognizer(this.inputBuffer, {
      controlConfig: DEFAULT_CONTROL_CONFIG,
      defaultViewportWidth: this.shell.clientWidth || 390,
      defaultViewportHeight: this.shell.clientHeight || 844,
    });
    this.floatingOrigin = new FloatingOrigin();
    this.difficultyCurve = new DifficultyCurve({
      ...DEFAULT_SAWTOOTH_CONFIG,
      portalTriggeredByTrack: true,
    });
    // Sem passar `eventBus` para evitar emissão duplicada de `style:rank_change` com a HFSM.
    this.styleRank = new StyleRankSystem();
    this.hfsm = new RunnerHfsm({
      profile: PARKOUR_PROFILE,
      eventBus: this.eventBus,
      inputBuffer: this.inputBuffer,
      floatingOrigin: this.floatingOrigin,
      difficultyCurve: this.difficultyCurve,
      controlConfig: DEFAULT_CONTROL_CONFIG,
      bestStore: createLocalBestStore(),
      steppedAnimEnabled: this.steppedAnimEnabled,
    });

    // 2. Streaming determinístico multi-modalidade (Parkour + Skate) + buffer zero-GC
    this.chunkStreamer = new ChunkStreamer({
      seed: this.currentSeed,
      profile: PARKOUR_PROFILE,
      chunks: PARKOUR_CHUNKS,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
      maxActiveSlots: MAX_ACTIVE_CHUNKS,
      lookAheadMeters: STREAM_LOOK_AHEAD_METERS,
    });
    this.chunkStreamer.registerModalityChunks('parkour', {
      chunks: PARKOUR_CHUNKS,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      profile: PARKOUR_PROFILE,
    });
    this.chunkStreamer.registerModalityChunks('skate', {
      chunks: SKATE_CHUNKS,
      breatherChunk: SKATE_BREATHER_CHUNK,
      portalChunk: SKATE_PORTAL_CHUNK,
      profile: SKATE_PROFILE,
    });
    this.chunkSync = new ChunkSyncBuffer(MAX_ACTIVE_CHUNKS, PARKOUR_BREATHER_CHUNK);
    this.syncChunks(false);

    // 3. Controlador de transição entre biomas (1ª transição ~25 s, ciclo 40 s)
    this.transitionController = new BiomeTransitionController({
      config: {
        initialModality: 'parkour',
        modalityCycle: ['parkour', 'skate'],
        firstTransitionSec: FIRST_TRANSITION_SEC,
        cycleIntervalSec: TRANSITION_CYCLE_SEC,
        transitionDurationSec: TRANSITION_DURATION_SEC,
      },
      eventBus: this.eventBus,
      onWarmupStep: (itemsThisFrame, completedItems) => {
        // Warmup fatiado (1–2 obj/frame) sem alocar nem travar frame.
        this.lastWarmupItems = completedItems + itemsThisFrame * 0;
      },
    });

    // 4. Renderizador Three.js cel-shading alinhado com laneWidthMeters canônico (2,2 m)
    this.worldRenderer = new WorldRenderer(this.canvas, {
      laneWidthMeters: PARKOUR_PROFILE.laneWidthMeters,
      initialTier: 'high',
      steppedAnimation: this.steppedAnimEnabled,
      autoQuality: true,
    });
    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());

    // 5. Áudio WebAudio sintetizado (SFX + trilha vertical 126 BPM)
    this.sfx = new SfxSynth({ muted: this.muted });
    this.rhythm = new RhythmEngine({
      bpm: DEFAULT_MUSIC_BPM,
      masterVolume: 0.55,
      muted: this.muted,
      onBeatToleranceSec: 0.12,
    });
    this.hfsm.setOnBeatCheck(() => this.rhythm.isOnBeat());

    // 6. Máquina de estados e HUD HQ
    this.uiState = new UiStateMachine();
    this.hud = new GameHud({
      onStartRun: () => this.handleStartRun(),
      onTogglePause: () => this.handleTogglePause(),
      onResume: () => this.handleResume(),
      onRestart: () => this.handleRestart(),
      onReturnToTitle: () => this.handleReturnToTitle(),
      onOpenTitleSettings: () => this.handleOpenTitleSettings(),
      onCloseTitleSettings: () => this.handleCloseTitleSettings(),
      onSelectQuality: (sel) => this.handleSelectQuality(sel),
      onToggleSteppedAnim: () => this.handleToggleSteppedAnim(),
      onToggleMute: () => this.handleToggleMute(),
      onToggleBenchmark: () => this.handleToggleBenchmark(),
    });
    this.shell.appendChild(this.hud.root);

    // 7. Eventos, input e resize
    this.bindSimulationEvents();
    this.bindInputHandlers();
    this.bindResizeHandler();
    this.exposeDebugApi();

    // 8. Sincroniza UI inicial e renderiza primeiro frame jogável medindo coldStartMs
    // Garante que a tela título a 30 fps nunca alimente o PerfMonitor / auto-downgrade.
    this.syncPerfSamplingState();
    this.syncHud(0);
    this.renderOnce(0);
    this.recordFirstPlayableFrame();

    // 9. Plataforma mobile (Capacitor) iniciada de forma não-bloqueante para cold start rápido
    if (options.platformInit !== undefined) {
      void this.initPlatformAsync(options.platformInit);
    }

    // 10. Inicia loop principal
    this.lastRafMs = this.nowMs();
    this.lastRenderMs = this.lastRafMs;
    this.rafId = window.requestAnimationFrame(this.onRafFrame);
  }

  private async initPlatformAsync(platformInit: PlatformInitializer): Promise<void> {
    try {
      const bridge = await platformInit({
        onPause: () => {
          if (!this.disposed && this.uiState.getState() === 'playing') {
            this.handlePause();
          }
        },
        onResume: () => {
          if (!this.disposed) {
            this.lastRafMs = this.nowMs();
          }
        },
      });
      if (this.disposed) {
        bridge.dispose();
        return;
      }
      this.platformBridge = bridge;
    } catch {
      // Fallback web limpo caso plataforma nativa falhe.
    }
  }

  private styleActionOptions(onBeat: boolean): StyleActionOptions {
    this.styleActionScratch.onBeat = onBeat;
    return this.styleActionScratch;
  }

  private copySnapshotWithStyle(src: RunnerSnapshot): RunnerSnapshot {
    const out = this.hudSnapshot;
    const hfsmFlowScore = src.flowScore;
    out.distanceMeters = src.distanceMeters;
    out.originOffsetMeters = src.originOffsetMeters;
    out.laneIndex = src.laneIndex;
    out.lateralX = src.lateralX;
    out.y = src.y;
    out.vy = src.vy;
    out.speedMps = src.speedMps;
    out.modality = src.modality;
    out.locomotion = src.locomotion;
    out.isStumbled = src.isStumbled;
    out.stumbleRemainingSec = src.stumbleRemainingSec;
    out.coins = src.coins;
    out.bestDistanceMeters = src.bestDistanceMeters;
    out.districtIndex = src.districtIndex;
    out.isInBreather = src.isInBreather;
    out.deathCause = src.deathCause;
    out.steppedAnimEnabled = src.steppedAnimEnabled;
    out.beatPhase = src.beatPhase;
    out.styleRank = src.styleRank;
    out.comboCount = src.comboCount;
    out.comboMultiplier = src.comboMultiplier;
    out.activeTransitionId = src.activeTransitionId;
    out.elapsedRunSec = src.elapsedRunSec;
    out.flowScore = src.flowScore;
    out.invulnRemainingSec = src.invulnRemainingSec;
    out.wallRunSide = src.wallRunSide;
    out.ollieChargeRatio = src.ollieChargeRatio;
    out.isGrinding = src.isGrinding;
    out.activeTrick = src.activeTrick;
    out.comboIntensity = src.comboIntensity;
    out.onBeatStreak = src.onBeatStreak;
    out.transitionProgress = src.transitionProgress;

    this.styleRank.copyToSnapshot(out);
    if (hfsmFlowScore > out.flowScore) {
      out.flowScore = hfsmFlowScore;
    }
    return out;
  }

  private checkPerfectTransitionInput(): void {
    if (
      this.transitionController.getPhase() !== 'transitioning' ||
      !this.transitionController.isPerfectWindowOpen()
    ) {
      return;
    }
    let hasGesture = false;
    for (let i = 0; i < PERFECT_TRANSITION_GESTURES.length; i += 1) {
      const gesture = PERFECT_TRANSITION_GESTURES[i];
      if (gesture !== undefined && this.inputBuffer.hasPending(gesture)) {
        hasGesture = true;
        break;
      }
    }
    if (!hasGesture) {
      return;
    }
    this.triggerPerfectTransition();
  }

  private triggerPerfectTransition(): void {
    if (this.handlingTransitionPerfect) {
      return;
    }
    this.handlingTransitionPerfect = true;
    try {
      const bonus = this.transitionController.tryTriggerPerfectTiming();
      if (bonus > 0) {
        this.hfsm.triggerTransitionPerfect(bonus, false);
      }
    } finally {
      this.handlingTransitionPerfect = false;
    }
  }

  private checkTransitionChunkCrossing(): void {
    const bb = this.hfsm.blackboard;
    if (!bb.runActive) {
      return;
    }
    const entries = this.chunkSync.getEntries();
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (entry === undefined) continue;
      const toModality = entry.chunk.transitionToModality;
      if (toModality === undefined) continue;
      const zStart = entry.zStartMeters;
      const zEnd = zStart + entry.chunk.lengthMeters;
      if (bb.worldZ < zStart || bb.worldZ >= zEnd) continue;
      const instId = entry.instanceId ?? -1;
      if (instId >= 0 && instId === this.crossedTransitionChunkInstanceId) continue;

      this.crossedTransitionChunkInstanceId = instId;
      const fromModality: ModalityId = toModality === 'skate' ? 'parkour' : 'skate';
      const onomatopoeia =
        this.pendingTransitionModality === toModality
          ? this.pendingTransitionOnomatopoeia
          : (entry.chunk.transitionOnomatopoeia ??
            resolveTransitionOnomatopoeia(fromModality, toModality));
      this.applyModalityTransitionEffects(
        fromModality,
        toModality,
        onomatopoeia,
        chunkHasBreakableBillboard(entry.chunk),
      );
      break;
    }
  }

  private applyModalityTransitionEffects(
    _fromModality: ModalityId,
    toModality: ModalityId,
    onomatopoeia: TransitionOnomatopoeia,
    hasBreakableBillboard = chunkHasBreakableBillboard(transitionChunkFor(toModality)),
  ): void {
    const s = this.hfsm.getSnapshot();
    this.pendingTransitionModality = null;
    this.lastTransitionToModality = toModality;
    this.rhythm.setActiveModality(toModality, true);

    if (!this.hfsm.isTransitionModeActive()) {
      const prevGuard = this.handlingTransitionStart;
      this.handlingTransitionStart = true;
      try {
        this.hfsm.triggerTransitionMode(
          toModality,
          profileForModality(toModality),
          onomatopoeia,
          TRANSITION_DURATION_SEC,
        );
      } finally {
        this.handlingTransitionStart = prevGuard;
      }
    }

    this.sfx.stopLoop('wall_run_loop');
    this.sfx.stopLoop('grind_loop');
    this.sfx.play(toModality === 'skate' ? 'transition_crash' : 'transition_drop');
    this.triggerHaptic('heavy');

    // Onomatopeia 3D ("CRASH!"/"DROP!") fica no starburst da pista; HUD mostra subtítulo limpo.
    this.hud.showTransitionBanner(transitionSubtitleFor(toModality), {
      durationSec: 1.9,
    });
    // Quando o chunk possui `breakable_billboard`, starburst 3D + estilhaços estouram apenas no impacto (`player:vault`).
    if (!hasBreakableBillboard) {
      this.worldRenderer.vfxPool.emitOnomatopoeia(
        onomatopoeia,
        s.lateralX,
        s.y + 1.9,
        -4.0,
      );
      this.worldRenderer.vfxPool.emitBillboardBurst(
        s.lateralX,
        s.y + 1.1,
        -3.0,
        12,
      );
      this.worldRenderer.triggerCameraPunch(0.75, 4.0);
    }
  }

  private executeTransitionStart(
    fromModality: ModalityId,
    toModality: ModalityId,
    onomatopoeia: TransitionOnomatopoeia,
  ): void {
    const s = this.hfsm.getSnapshot();
    const speed = Math.max(profileForModality(fromModality).baseSpeedMps, s.speedMps);
    const trChunk = transitionChunkFor(toModality);

    this.perfectFeedbackShownForTransition = false;
    this.pendingTransitionModality = toModality;
    this.pendingTransitionOnomatopoeia = onomatopoeia;

    if (!this.chunkStreamer.hasPendingTransition()) {
      this.chunkStreamer.queueTransitionChunk(trChunk, toModality, speed);
    }

    // Só troca o MovementProfile quando o jogador cruzar fisicamente o chunk de transição,
    // evitando perfil de Skate em plena pista de Parkour.
    const entries = this.chunkSync.getEntries();
    let insideTransitionChunk = false;
    let insideHasBillboard = false;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (entry === undefined) continue;
      if (
        entry.chunk.transitionToModality === toModality &&
        this.hfsm.blackboard.worldZ >= entry.zStartMeters &&
        this.hfsm.blackboard.worldZ < entry.zStartMeters + entry.chunk.lengthMeters
      ) {
        insideTransitionChunk = true;
        insideHasBillboard = chunkHasBreakableBillboard(entry.chunk);
        this.crossedTransitionChunkInstanceId = entry.instanceId ?? -1;
        break;
      }
    }

    if (insideTransitionChunk) {
      this.applyModalityTransitionEffects(
        fromModality,
        toModality,
        onomatopoeia,
        insideHasBillboard,
      );
    }
  }

  private bindSimulationEvents(): void {
    const bus = this.eventBus;

    this.unsubscribers.push(
      bus.on('player:jump', () => {
        this.sfx.play('jump');
        this.triggerHaptic('light');
      }),
      bus.on('player:vault', (ev) => {
        const s = this.hfsm.getSnapshot();
        if (ev.obstacleKind === 'breakable_billboard') {
          this.styleRank.registerAction(
            'breakable_billboard',
            this.styleActionOptions(ev.onBeat),
          );
          this.sfx.play('transition_crash');
          this.triggerHaptic('heavy');
          const impactOnomatopoeia: TransitionOnomatopoeia =
            this.lastTransitionToModality === 'parkour' ? 'DROP!' : 'CRASH!';
          this.worldRenderer.breakBillboard(
            s.lateralX,
            s.y + 1.0,
            -2.0,
            impactOnomatopoeia,
            ev.obstacleId,
          );
          // O starburst 3D "CRASH!" já sai em breakBillboard; HUD exibe subtítulo curto da zona.
          this.hud.showTransitionBanner(
            transitionSubtitleFor(this.lastTransitionToModality),
            { durationSec: 1.4 },
          );
          return;
        }
        this.styleRank.registerAction('vault', this.styleActionOptions(ev.onBeat));
        this.sfx.play('vault');
        this.triggerHaptic('medium');
        this.hud.showEventBadge('vault', 'VAULT!', 0.72);
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 0.6, 0, URBAN_PALETTE.accentOrange, 8);
      }),
      bus.on('player:slide', () => {
        this.sfx.play('slide');
      }),
      bus.on('player:wall_run_start', () => {
        this.styleRank.registerAction('wall_run', this.styleActionOptions(this.rhythm.isOnBeat()));
        this.sfx.play('wall_run_start');
        this.sfx.play('wall_run_loop');
        this.triggerHaptic('light');
        this.hud.showEventBadge('wall_run', 'WALL-RUN!', 0.9);
      }),
      bus.on('player:wall_run_end', () => {
        this.sfx.stopLoop('wall_run_loop');
      }),
      bus.on('player:grind_start', () => {
        this.styleRank.registerAction('grind', this.styleActionOptions(this.rhythm.isOnBeat()));
        this.sfx.play('grind_loop');
        this.triggerHaptic('light');
        this.hud.showEventBadge('grind', 'GRIND!', 0.65);
      }),
      bus.on('player:grind_end', () => {
        this.sfx.stopLoop('grind_loop');
      }),
      bus.on('player:trick', (ev) => {
        this.styleRank.registerAction('trick', this.styleActionOptions(this.rhythm.isOnBeat()));
        this.sfx.play('trick');
        this.triggerHaptic('medium');
        const label = formatTrickLabel(ev.trickName) || 'TRICK!';
        this.hud.showEventBadge('trick', label, 0.85);
        const s = this.hfsm.getSnapshot();
        this.worldRenderer.spawnBurst(
          s.lateralX,
          s.y + 0.9,
          0,
          URBAN_PALETTE.accentMagenta,
          8,
        );
      }),
      bus.on('player:land', (ev) => {
        this.sfxLandOptionsScratch.volume = Math.min(1, ev.impactSpeedMps / 16);
        this.sfx.play('land', this.sfxLandOptionsScratch);
        if (ev.perfect) {
          this.styleRank.registerAction(
            'landing_perfect',
            this.styleActionOptions(ev.onBeat),
          );
          const s = this.hfsm.getSnapshot();
          this.worldRenderer.spawnBurst(s.lateralX, 0.1, 0, URBAN_PALETTE.electricCyan, 6);
        }
      }),
      bus.on('collectible:pickup', (ev) => {
        this.sfxCoinOptionsScratch.pan = (ev.laneIndex - 1) * 0.35;
        this.sfx.play(
          ev.kind === 'flow_orb' ? 'flow_orb' : 'coin',
          this.sfxCoinOptionsScratch,
        );
        this.styleRank.registerAction(
          ev.kind === 'flow_orb' ? 'flow_orb' : 'coin',
          this.styleActionOptions(false),
        );
        const s = this.hfsm.getSnapshot();
        const color =
          ev.kind === 'flow_orb' ? URBAN_PALETTE.electricCyan : URBAN_PALETTE.coinYellow;
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 0.85, 0, color, 5);
      }),
      bus.on('player:near_miss', () => {
        this.styleRank.registerAction('near_miss', this.styleActionOptions(this.rhythm.isOnBeat()));
        this.sfx.play('near_miss');
        this.triggerHaptic('selection');
        this.hud.showEventBadge('near_miss', 'RASPÃO!', 0.72);
      }),
      bus.on('player:stumble', () => {
        this.styleRank.breakCombo();
        this.sfx.stopLoop('grind_loop');
        this.sfx.play('stumble');
        this.triggerHaptic('warning');
        this.worldRenderer.triggerCameraPunch(0.65, 2.2);
        const s = this.hfsm.getSnapshot();
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 0.9, 0, URBAN_PALETTE.dangerRed, 9);
        this.worldRenderer.vfxPool.emitFallStars(s.lateralX, s.y + 1.5, 0);
      }),
      bus.on('player:death', () => {
        this.styleRank.breakCombo();
        this.sfx.stopLoop('wall_run_loop');
        this.sfx.stopLoop('grind_loop');
        this.sfx.play('death');
        this.triggerHaptic('error');
        this.worldRenderer.triggerCameraPunch(0.95, 4.0);
        const s = this.hfsm.getSnapshot();
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 1.0, 0, URBAN_PALETTE.coinYellow, 14);
        this.worldRenderer.vfxPool.emitFallStars(s.lateralX, s.y + 1.5, 0);
      }),
      bus.on('run:end', (ev) => {
        this.rhythm.setPaused(true);
        this.lastRunWasNewRecord =
          ev.distanceMeters > this.runStartBestMeters && ev.distanceMeters >= 1;
        this.uiState.enterGameOver();
        this.syncPerfSamplingState();
        this.syncHud(0);
      }),
      bus.on('track:district_portal', (ev) => {
        this.portalScheduledForCycle = false;
        this.difficultyCurve.notifyPortalCrossed();
        this.sfx.play('district_portal');
        this.triggerHaptic('success');
        this.hud.showEventBadge('district', `DISTRITO ${ev.districtIndex + 1}!`, 1.15);
        this.worldRenderer.triggerCameraPunch(0.5, 2.8);
        const s = this.hfsm.getSnapshot();
        this.worldRenderer.spawnBurst(
          s.lateralX,
          s.y + 1.2,
          0,
          URBAN_PALETTE.accentMagenta,
          12,
        );
      }),
      bus.on('style:rank_change', (ev) => {
        const order = rankToOrder(ev.newRank);
        if (order > this.lastComboRankOrder) {
          this.sfx.play('rank_up');
        }
        this.lastComboRankOrder = order;
      }),
      bus.on('transition:start', (ev) => {
        if (this.handlingTransitionStart) {
          return;
        }
        this.handlingTransitionStart = true;
        try {
          this.executeTransitionStart(
            ev.fromModality,
            ev.toModality,
            ev.onomatopoeia,
          );
        } finally {
          this.handlingTransitionStart = false;
        }
      }),
      bus.on('transition:perfect', () => {
        if (this.perfectFeedbackShownForTransition) {
          return;
        }
        this.perfectFeedbackShownForTransition = true;
        this.styleRank.registerAction(
          'transition_perfect',
          this.styleActionOptions(this.rhythm.isOnBeat()),
        );
        this.sfx.play('rank_up');
        this.triggerHaptic('success');
        this.hud.showTransitionPerfect(1.4);
      }),
      bus.on('transition:complete', (ev) => {
        this.pendingTransitionModality = null;
        this.perfectFeedbackShownForTransition = false;
        this.chunkStreamer.setActiveModality(ev.toModality);
        if (this.manualBiomeBlend === null) {
          this.worldRenderer.setTransitionBlend(ev.toModality === 'skate' ? 1 : 0);
        }
      }),
      bus.on('hitstop:trigger', (ev) => {
        // Evita loop infinito quando o próprio RunnerHfsm emite `hitstop:trigger`
        // (bb.hitStop.active já é true antes da emissão interna).
        if (this.handlingHitStop || this.hfsm.blackboard.hitStop.active) {
          return;
        }
        this.handlingHitStop = true;
        try {
          this.hfsm.triggerHitStop(ev.reason, ev.durationSec, false);
        } finally {
          this.handlingHitStop = false;
        }
      }),
      bus.on('rhythm:on_beat', () => {
        this.sfx.play('on_beat');
        this.hud.showOnBeatPopup(this.hfsm.blackboard.onBeatStreak, 0.65);
      }),
    );
  }

  private bindInputHandlers(): void {
    const getTimeSec = (): number => this.nowMs() * 0.001;

    const detachPointer = attachPointerHandlers(this.canvas, this.gestureRecognizer, {
      getTimeSec,
    });
    this.unsubscribers.push(detachPointer);

    const detachKeyboard = attachKeyboardHandlers(window, this.inputBuffer, getTimeSec);
    this.unsubscribers.push(detachKeyboard);

    const onKeyPause = (ev: KeyboardEvent): void => {
      if (ev.repeat) return;
      if (ev.code === 'Escape' || ev.code === 'KeyP') {
        const state = this.uiState.getState();
        if (state === 'playing' || state === 'paused') {
          ev.preventDefault();
          this.handleTogglePause();
        } else if (state === 'title' && this.uiState.isSettingsOpen()) {
          ev.preventDefault();
          this.handleCloseTitleSettings();
        }
      } else if (ev.code === 'Enter' || ev.code === 'Space') {
        const state = this.uiState.getState();
        if (state === 'title' && !this.uiState.isSettingsOpen()) {
          ev.preventDefault();
          this.handleStartRun();
        } else if (state === 'gameover') {
          ev.preventDefault();
          this.handleRestart();
        }
      }
    };
    window.addEventListener('keydown', onKeyPause);
    this.unsubscribers.push(() => window.removeEventListener('keydown', onKeyPause));
  }

  private bindResizeHandler(): void {
    const onResize = (): void => {
      const w = this.shell.clientWidth || window.innerWidth || 390;
      const h = this.shell.clientHeight || window.innerHeight || 844;
      this.gestureRecognizer.setViewportSize(w, h);
      this.worldRenderer.resize(w, h);
      this.renderOnce(0);
    };
    window.addEventListener('resize', onResize);
    this.unsubscribers.push(() => window.removeEventListener('resize', onResize));
  }

  // =========================================================================
  // Fluxos de UI / Ações do jogador
  // =========================================================================

  private unlockAudio(): void {
    void this.sfx.unlock();
    void this.rhythm.initialize();
  }

  private handleStartRun(seed?: number): void {
    this.unlockAudio();
    this.sfx.play('ui_tap');
    this.startNewRun(seed ?? this.nextRunSeed());
  }

  private handleRestart(): void {
    this.unlockAudio();
    this.sfx.play('ui_tap');
    this.startNewRun(this.nextRunSeed());
  }

  private startNewRun(seed: number): void {
    this.currentSeed = seed;
    this.debugCameraPose = null;
    this.manualBiomeBlend = null;
    this.lastRunWasNewRecord = false;
    this.lastComboRankOrder = 0;
    this.beatAccumSec = 0;
    this.portalScheduledForCycle = false;
    this.handlingTransitionStart = false;
    this.handlingHitStop = false;
    this.handlingTransitionPerfect = false;
    this.perfectFeedbackShownForTransition = false;
    this.pendingTransitionModality = null;
    this.pendingTransitionOnomatopoeia = 'CRASH!';
    this.lastTransitionToModality = 'skate';
    this.crossedTransitionChunkInstanceId = -1;
    this.lastWarmupItems = 0;

    this.fixedLoop.reset();
    this.gestureRecognizer.reset();
    this.styleRank.reset();
    this.transitionController.reset();
    this.sfx.stopAll();
    this.hud.clearEventBadges();

    this.runStartBestMeters = this.hfsm.bestStore.getBest();
    this.chunkStreamer.setActiveModality('parkour');
    this.chunkStreamer.reset(seed);
    this.hfsm.setProfile(PARKOUR_PROFILE);
    this.hfsm.startRun(seed);
    this.syncChunks(false);

    this.rhythm.setActiveModality('parkour', false);
    this.rhythm.setComboIntensity(0);
    this.rhythm.setPaused(false);
    this.rhythm.start();

    this.worldRenderer.reset();
    this.worldRenderer.setTransitionBlend(0);
    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());

    this.uiState.startRun();
    this.syncPerfSamplingState();
    this.lastRafMs = this.nowMs();
    this.syncHud(0);
    this.renderOnce(0);
  }

  private handlePause(): void {
    if (this.uiState.getState() !== 'playing') {
      return;
    }
    this.sfx.stopLoop('wall_run_loop');
    this.sfx.stopLoop('grind_loop');
    this.rhythm.setPaused(true);
    this.uiState.pause();
    this.syncPerfSamplingState();
    this.syncHud(0);
  }

  private handleResume(): void {
    if (this.uiState.getState() !== 'paused') {
      return;
    }
    this.sfx.play('ui_tap');
    this.fixedLoop.reset();
    this.gestureRecognizer.reset();
    this.inputBuffer.clear();
    this.rhythm.setPaused(false);
    this.lastRafMs = this.nowMs();
    this.uiState.resume();
    this.syncPerfSamplingState();
    this.syncHud(0);
  }

  private handleTogglePause(): void {
    const screen = this.uiState.getState();
    if (screen === 'playing') {
      this.sfx.play('ui_tap');
      this.handlePause();
    } else if (screen === 'paused') {
      this.handleResume();
    }
  }

  private handleReturnToTitle(): void {
    this.sfx.play('ui_tap');
    this.sfx.stopAll();
    this.rhythm.stop();
    this.hud.clearEventBadges();
    this.debugCameraPose = null;
    this.manualBiomeBlend = null;
    this.portalScheduledForCycle = false;
    this.handlingTransitionStart = false;
    this.handlingHitStop = false;
    this.handlingTransitionPerfect = false;
    this.perfectFeedbackShownForTransition = false;
    this.pendingTransitionModality = null;
    this.pendingTransitionOnomatopoeia = 'CRASH!';
    this.lastTransitionToModality = 'skate';
    this.crossedTransitionChunkInstanceId = -1;
    this.fixedLoop.reset();
    this.gestureRecognizer.reset();
    this.styleRank.reset();
    this.transitionController.reset();
    this.chunkStreamer.setActiveModality('parkour');
    this.chunkStreamer.reset(this.currentSeed);
    this.hfsm.setProfile(PARKOUR_PROFILE);
    this.hfsm.startRun(this.currentSeed);
    // Pausa corrida imediatamente para avatar ficar vivo no ponto inicial atrás do FTUE.
    this.hfsm.blackboard.runActive = false;
    this.hfsm.blackboard.speedMps = 0;
    this.hfsm.step(0);
    this.syncChunks(false);
    this.worldRenderer.reset();
    this.worldRenderer.setTransitionBlend(0);
    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
    this.uiState.returnToTitle();
    this.syncPerfSamplingState();
    this.syncHud(0);
    this.renderOnce(0);
  }

  private handleOpenTitleSettings(): void {
    this.unlockAudio();
    this.sfx.play('ui_tap');
    this.uiState.openTitleSettings();
    this.syncHud(0);
  }

  private handleCloseTitleSettings(): void {
    this.sfx.play('ui_tap');
    this.uiState.closeTitleSettings();
    this.syncHud(0);
  }

  private handleSelectQuality(selection: QualitySelection): void {
    this.sfx.play('ui_tap');
    this.qualitySelection = selection;
    if (selection === 'auto') {
      this.worldRenderer.qualityController.setAutoEnabled(true);
    } else {
      this.worldRenderer.setQualityTier(selection);
    }
    this.syncHud(0);
  }

  private handleToggleSteppedAnim(): void {
    this.sfx.play('ui_tap');
    this.steppedAnimEnabled = !this.steppedAnimEnabled;
    this.hfsm.setSteppedAnimEnabled(this.steppedAnimEnabled);
    this.worldRenderer.setSteppedAnimation(this.steppedAnimEnabled);
    this.syncHud(0);
  }

  private handleToggleMute(): void {
    this.unlockAudio();
    this.muted = !this.muted;
    this.sfx.setMuted(this.muted);
    this.rhythm.setMuted(this.muted);
    if (!this.muted) {
      this.sfx.play('ui_tap');
    }
    this.syncHud(0);
  }

  private handleToggleBenchmark(): void {
    this.sfx.play('ui_tap');
    this.benchmarkVisible = !this.benchmarkVisible;
    this.syncHud(0);
  }

  private triggerHaptic(
    style: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error',
  ): void {
    this.platformBridge?.haptics.trigger(style);
  }

  private nextRunSeed(): number {
    return (this.currentSeed + 7919) >>> 0;
  }

  // =========================================================================
  // Loop principal (60 Hz simulação / 30 fps idle térmico)
  // =========================================================================

  private readonly onRafFrame = (nowMs: number): void => {
    if (this.disposed) {
      return;
    }
    this.rafId = window.requestAnimationFrame(this.onRafFrame);

    const rawDtSec = Math.max(0, (nowMs - this.lastRafMs) * 0.001);
    this.lastRafMs = nowMs;
    const screen = this.uiState.getState();

    // Economia térmica: menu/pausa/resultado limitados a ~30 fps.
    if (!shouldRenderFrameForState(screen, nowMs, this.lastRenderMs)) {
      return;
    }

    const renderDtSec = Math.min(0.1, Math.max(0.001, (nowMs - this.lastRenderMs) * 0.001));
    this.lastRenderMs = nowMs;

    if (screen === 'playing') {
      // Atualiza reconhecimento de hold longo mesmo com dedo parado.
      this.gestureRecognizer.update(nowMs * 0.001);

      const stepResult = this.fixedLoop.advance(rawDtSec);
      for (let i = 0; i < stepResult.steps; i += 1) {
        this.stepSimulationFixed(this.fixedLoop.fixedDtSec);
      }
      this.elapsedVisualSec += renderDtSec;
    } else if (screen === 'title') {
      // Avatar vivo sutilmente no modo FTUE (sem avançar corrida).
      this.elapsedVisualSec += renderDtSec;
      this.beatAccumSec += renderDtSec;
      this.hfsm.setBeatPhase((this.beatAccumSec * DEFAULT_MUSIC_BPM) / 60);
    }

    this.renderOnce(renderDtSec);
    this.syncHud(renderDtSec);
  };

  private stepSimulationFixed(dtSec: number): void {
    // 1. Relógio rítmico vertical a 126 BPM.
    this.rhythm.update(dtSec);
    this.hfsm.setBeatPhase(this.rhythm.getBeatPhase());

    // 2. Sincroniza slots atuais e verifica janela de transição perfeita antes da HFSM consumir input.
    this.syncChunks(false);
    this.checkPerfectTransitionInput();
    this.hfsm.step(dtSec, this.chunkSync.getEntries());

    // 3. Rebasing sincronizado de Floating Origin (1000 m).
    const shiftMeters = this.hfsm.getLastOriginShiftMeters();
    if (shiftMeters > 0) {
      this.chunkStreamer.shiftOrigin(shiftMeters);
      this.worldRenderer.shiftOrigin(shiftMeters);
    }

    // 4. Sistema de Style Rank + combo intensity para música/VFX (zero alocação).
    const bb = this.hfsm.blackboard;
    if (bb.isGrinding) {
      this.styleRank.addGrindTime(dtSec, this.rhythm.isOnBeat());
    }
    this.styleRank.update(dtSec);
    this.rhythm.setComboIntensity(this.styleRank.getComboIntensity());

    // 5. Controlador de transição entre biomas (Parkour ↔ Skate) e blend visual.
    if (bb.runActive) {
      this.transitionController.update(dtSec, bb.distanceMeters);
      this.checkTransitionChunkCrossing();
    }
    this.syncBiomeBlendVisual();

    // 6. Streaming à frente conforme velocidade, modalidade e banda sawtooth.
    const diffState = this.hfsm.getDifficultyState();
    const activeProfile = profileForModality(this.chunkStreamer.getActiveModality());
    const streamSpeedMps = Math.max(activeProfile.baseSpeedMps, bb.speedMps);

    // Pré-agenda o chunk coreografado de transição compensando lookAheadMeters.
    if (
      bb.runActive &&
      this.transitionController.getPhase() === 'warming_up' &&
      !this.chunkStreamer.hasPendingTransition()
    ) {
      const remainingSec =
        this.transitionController.getNextTransitionAtSec() -
        this.transitionController.getElapsedSec();
      if (remainingSec <= STREAM_LOOK_AHEAD_METERS / streamSpeedMps) {
        const nextMod = this.transitionController.getTargetModality();
        this.chunkStreamer.queueTransitionChunk(
          transitionChunkFor(nextMod),
          nextMod,
          streamSpeedMps,
        );
      }
    }

    // Pré-agenda o portal visual compensando lookAheadMeters.
    if (
      bb.runActive &&
      !this.portalScheduledForCycle &&
      !this.transitionController.isSafeFromDeath() &&
      this.difficultyCurve.getTimeToNextPortalSec() <=
        STREAM_LOOK_AHEAD_METERS / streamSpeedMps
    ) {
      this.portalScheduledForCycle = true;
      this.chunkStreamer.requestDistrictPortal(streamSpeedMps);
    }

    this.chunkStreamer.update(
      bb.worldZ,
      streamSpeedMps,
      diffState.difficultyBand,
    );

    // 7. Sincroniza máscaras de coletáveis já recolhidos para o renderizador.
    this.syncChunks(true);
    this.worldRenderer.syncSnapshot(this.copySnapshotWithStyle(this.hfsm.getSnapshot()));
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
  }

  private syncBiomeBlendVisual(): void {
    if (this.manualBiomeBlend !== null) {
      this.worldRenderer.setTransitionBlend(this.manualBiomeBlend);
      return;
    }

    const phase = this.transitionController.getPhase();
    if (phase === 'transitioning') {
      const progress = this.transitionController.getTransitionProgress();
      const target = this.transitionController.getTargetModality();
      const blend = target === 'skate' ? progress : 1 - progress;
      this.worldRenderer.setTransitionBlend(blend);
    } else {
      const target = this.transitionController.getCurrentModality() === 'skate' ? 1 : 0;
      if (Math.abs(this.worldRenderer.getBiomeBlend() - target) > 0.001) {
        this.worldRenderer.setTransitionBlend(target);
      }
    }
  }

  private syncChunks(includeCollectedMask: boolean): void {
    this.chunkSync.sync(
      this.chunkStreamer.getSlots(),
      includeCollectedMask ? this.isCollectibleCollectedBound : undefined,
    );
  }

  private syncPerfSamplingState(): void {
    this.worldRenderer.setPerfSamplingEnabled(this.uiState.getState() === 'playing');
  }

  private renderOnce(dtSec: number): void {
    this.worldRenderer.syncSnapshot(this.copySnapshotWithStyle(this.hfsm.getSnapshot()));
    this.worldRenderer.update(dtSec, this.elapsedVisualSec);
    if (this.debugCameraPose !== null) {
      this.applyDebugCameraPoseAndRender(this.debugCameraPose);
    }
  }

  private applyDebugCameraPoseAndRender(pose: DebugCameraPose): void {
    const cam = this.worldRenderer.camera;
    cam.position.set(pose.position[0], pose.position[1], pose.position[2]);
    cam.lookAt(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]);
    if (pose.fovDeg !== undefined && pose.fovDeg > 10 && pose.fovDeg < 130) {
      cam.fov = pose.fovDeg;
      cam.updateProjectionMatrix();
    }
    this.worldRenderer.renderer.render(this.worldRenderer.scene, cam);
  }

  private syncHud(dtSec: number): void {
    const metrics = this.worldRenderer.getPerfMetrics(this.perfMetricsScratch);
    const opts = this.hudSyncScratch;
    opts.screen = this.uiState.getState();
    opts.settingsOpen = this.uiState.isSettingsOpen();
    opts.isNewRecord = this.lastRunWasNewRecord;
    opts.qualitySelection = this.qualitySelection;
    opts.steppedAnimEnabled = this.steppedAnimEnabled;
    opts.muted = this.muted;
    opts.benchmarkVisible = this.benchmarkVisible;

    this.hud.update(this.copySnapshotWithStyle(this.hfsm.getSnapshot()), opts, dtSec, metrics);
  }

  private recordFirstPlayableFrame(): void {
    if (this.firstFrameRecorded) {
      return;
    }
    this.firstFrameRecorded = true;
    this.coldStartMs = Math.max(0, Math.round(this.nowMs()));
    this.worldRenderer.perfMonitor.setColdStartMs(this.coldStartMs);
  }

  private nowMs(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  // =========================================================================
  // API Tipada de Debug / QA Visual (`window.__FLOWSTATE_DEBUG__`)
  // =========================================================================

  private exposeDebugApi(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const api: FlowstateDebugApi = {
      getMetrics: () => this.worldRenderer.getPerfMetrics(this.perfMetricsScratch),
      getSnapshot: () => this.copySnapshotWithStyle(this.hfsm.getSnapshot()),
      getSceneInfo: () => this.worldRenderer.getDebugSceneInfo(),
      getState: () => this.uiState.getState(),
      startRun: (seed?: number) => {
        this.startNewRun(seed ?? this.currentSeed);
      },
      triggerGesture: (gesture: GestureType) => {
        this.inputBuffer.push(gesture, this.nowMs() * 0.001, 0.5, 0.5);
      },
      setQuality: (selection: QualitySelection) => {
        this.handleSelectQuality(selection);
      },
      setQualityTier: (tier: PerformanceTier) => {
        this.qualitySelection = tier;
        this.worldRenderer.setQualityTier(tier);
        this.syncHud(0);
        this.renderOnce(0);
      },
      setSteppedAnimation: (enabled: boolean) => {
        this.steppedAnimEnabled = enabled;
        this.hfsm.setSteppedAnimEnabled(enabled);
        this.worldRenderer.setSteppedAnimation(enabled);
        this.syncHud(0);
      },
      setBenchmarkVisible: (visible: boolean) => {
        this.benchmarkVisible = visible;
        this.syncHud(0);
      },
      setCameraDebugPose: (pose: DebugCameraPose | null) => {
        this.debugCameraPose = pose;
        if (pose === null) {
          this.worldRenderer.cameraRig.reset();
          this.renderOnce(0);
        } else {
          this.applyDebugCameraPoseAndRender(pose);
        }
      },
      forceState: (state: UiScreenState, options?: { reason?: DeathCauseCode }) => {
        if (state === 'gameover') {
          if (this.hfsm.getSnapshot().locomotion !== 'dead') {
            const reason = options?.reason ?? 'frontal_collision';
            const obstacleKind =
              reason === 'gap_fall'
                ? 'gap'
                : reason === 'overhead_collision'
                  ? 'high_beam'
                  : reason === 'low_obstacle_trip'
                    ? 'low_barrier'
                    : 'full_wall';
            this.hfsm.triggerDeath(reason, obstacleKind, 'qa_debug_chunk');
          }
          this.uiState.forceState('gameover');
        } else if (state === 'playing') {
          if (!this.hfsm.blackboard.runActive) {
            this.startNewRun(this.currentSeed);
          }
          this.uiState.forceState('playing');
        } else if (state === 'title') {
          this.handleReturnToTitle();
          return;
        } else {
          this.uiState.forceState(state);
        }
        this.syncPerfSamplingState();
        this.syncHud(0);
        this.renderOnce(0);
      },
      stepSimulation: (steps = 1) => {
        const count = Math.max(1, Math.min(600, Math.floor(steps)));
        for (let i = 0; i < count; i += 1) {
          this.stepSimulationFixed(FIXED_TIMESTEP_SEC);
        }
        const totalDtSec = count * FIXED_TIMESTEP_SEC;
        this.elapsedVisualSec += totalDtSec;
        this.renderOnce(FIXED_TIMESTEP_SEC);
        this.syncHud(totalDtSec);
      },
      getColdStartMs: () => this.coldStartMs,
      triggerPortal: () => {
        const speed = Math.max(PARKOUR_PROFILE.baseSpeedMps, this.hfsm.getSnapshot().speedMps);
        this.portalScheduledForCycle = true;
        this.chunkStreamer.requestDistrictPortal(speed);
        this.hfsm.triggerDistrictPortal();
        this.syncChunks(true);
        this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
        this.syncHud(0);
        this.renderOnce(0);
      },
      triggerTransitionToSkate: () => {
        if (!this.hfsm.blackboard.runActive) {
          this.startNewRun(this.currentSeed);
        }
        this.manualBiomeBlend = 0.5;
        this.debugCameraPose = null;
        this.hud.clearEventBadges();
        this.worldRenderer.vfxPool.reset();

        const currentZ = this.hfsm.blackboard.worldZ;
        const speed = Math.max(SKATE_PROFILE.baseSpeedMps, this.hfsm.blackboard.speedMps);
        const onomatopoeia = resolveTransitionOnomatopoeia('parkour', 'skate');

        // Substitui chunks futuros imediatamente por `tr_parkour_to_skate` -> `SKATE_BREATHER_CHUNK` -> `SKATE_CHUNKS`.
        this.chunkStreamer.replaceUpcomingWithTransition(
          currentZ,
          PARKOUR_TO_SKATE_TRANSITION_CHUNK,
          'skate',
          SKATE_BREATHER_CHUNK,
        );
        this.hfsm.blackboard.invulnRemainingSec = Math.max(
          this.hfsm.blackboard.invulnRemainingSec,
          6.0,
        );
        this.chunkStreamer.update(
          currentZ,
          speed,
          this.hfsm.getDifficultyState().difficultyBand,
        );
        this.syncChunks(true);

        // Localiza início do chunk de transição para avançar até a entrada do outdoor "CRASH!" (zOffset 24 m).
        let trStartZ = -1;
        const entries = this.chunkSync.getEntries();
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i];
          if (entry !== undefined && entry.chunk.id === PARKOUR_TO_SKATE_TRANSITION_CHUNK.id) {
            trStartZ = entry.zStartMeters;
            break;
          }
        }
        if (trStartZ >= 0) {
          const approachZ = trStartZ + 14;
          let guard = 0;
          while (this.hfsm.blackboard.worldZ < approachZ && guard < 360) {
            this.stepSimulationFixed(FIXED_TIMESTEP_SEC);
            guard += 1;
          }
        }

        this.transitionController.beginTransitionNow('skate');
        this.lastTransitionToModality = 'skate';
        this.manualBiomeBlend = 0.5;
        this.worldRenderer.setTransitionBlend(0.5);
        this.syncChunks(true);

        const snap = this.copySnapshotWithStyle(this.hfsm.getSnapshot());
        const billboardDistAhead =
          trStartZ >= 0
            ? Math.max(3, trStartZ + 24 - this.hfsm.blackboard.worldZ)
            : 8;
        this.worldRenderer.vfxPool.reset();
        this.worldRenderer.vfxPool.emitOnomatopoeia(
          onomatopoeia,
          snap.lateralX,
          snap.y + 1.9,
          -billboardDistAhead,
        );
        this.hud.showTransitionBanner(transitionSubtitleFor('skate'), {
          durationSec: 2.0,
        });
        this.worldRenderer.syncSnapshot(snap);
        this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
        this.syncHud(0);
        this.renderOnce(0);
      },
      skipToSkateChunk: (options?: { readonly breatherOnly?: boolean }) => {
        if (!this.hfsm.blackboard.runActive) {
          this.startNewRun(this.currentSeed);
        }
        this.debugCameraPose = null;
        this.manualBiomeBlend = 1.0;
        this.hud.clearEventBadges();
        this.worldRenderer.vfxPool.reset();

        const currentZ = this.hfsm.blackboard.worldZ;
        const speed = Math.max(SKATE_PROFILE.baseSpeedMps, this.hfsm.blackboard.speedMps);
        const breatherOnly = options?.breatherOnly === true;
        // `sk_08_triple_line_choice` contém grind_rail (esquerda) e ramp (direita) juntos em cena;
        // `SKATE_BREATHER_CHUNK` é 100% livre de obstáculos para close-up limpo do rig.
        const showcaseChunk = breatherOnly
          ? SKATE_BREATHER_CHUNK
          : (SKATE_CHUNKS[7] ?? SKATE_BREATHER_CHUNK);
        this.chunkStreamer.replaceUpcomingWithTransition(
          currentZ,
          showcaseChunk,
          'skate',
        );
        this.chunkStreamer.setActiveModality('skate');
        this.hfsm.setProfile(SKATE_PROFILE);
        this.hfsm.blackboard.invulnRemainingSec = Math.max(
          this.hfsm.blackboard.invulnRemainingSec,
          6.0,
        );
        this.rhythm.setActiveModality('skate', false);
        this.chunkStreamer.update(
          currentZ,
          speed,
          this.hfsm.getDifficultyState().difficultyBand,
        );
        this.syncChunks(true);

        let targetZ = -1;
        const entries = this.chunkSync.getEntries();
        const entryOffsetMeters = breatherOnly ? 12 : 1.5;
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i];
          if (entry !== undefined && entry.chunk.id === showcaseChunk.id) {
            targetZ = entry.zStartMeters + entryOffsetMeters;
            break;
          }
        }
        if (targetZ > currentZ) {
          let guard = 0;
          while (this.hfsm.blackboard.worldZ < targetZ && guard < 360) {
            this.stepSimulationFixed(FIXED_TIMESTEP_SEC);
            guard += 1;
          }
        }

        if (breatherOnly) {
          const bb = this.hfsm.blackboard;
          bb.y = 0;
          bb.vy = 0;
          bb.isGrounded = true;
          bb.locomotion = 'grounded';
          bb.ollieChargeRatio = 0;
          bb.isGrinding = false;
          bb.activeTrick = null;
          bb.lateralX = 0;
          bb.laneIndex = 1;
          bb.targetLaneIndex = 1;
        }

        // Garante zero banner/VFX residual ("CRASH!"/"RASPÃO!") e blend 100% Orla pôr do sol.
        this.worldRenderer.vfxPool.reset();
        this.hud.clearEventBadges();
        this.manualBiomeBlend = 1.0;
        this.worldRenderer.setTransitionBlend(1.0);
        this.syncChunks(true);
        const snap = this.copySnapshotWithStyle(this.hfsm.getSnapshot());
        this.worldRenderer.syncSnapshot(snap);
        this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
        this.syncHud(0);
        this.renderOnce(0);
      },
      setBiomeBlend: (blend01: number) => {
        const clamped = blend01 < 0 ? 0 : blend01 > 1 ? 1 : blend01;
        this.manualBiomeBlend = clamped;
        this.worldRenderer.setTransitionBlend(clamped);
        this.syncHud(0);
        this.renderOnce(0);
      },
    };
    window.__FLOWSTATE_DEBUG__ = api;
  }

  /** Número de itens pré-aquecidos na última janela de transição (telemetria). */
  getLastWarmupItems(): number {
    return this.lastWarmupItems;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (let i = 0; i < this.unsubscribers.length; i += 1) {
      this.unsubscribers[i]?.();
    }
    this.unsubscribers.length = 0;
    this.platformBridge?.dispose();
    this.platformBridge = null;
    this.rhythm.dispose();
    this.sfx.dispose();
    this.worldRenderer.dispose();
    this.hud.dispose();
    if (typeof window !== 'undefined') {
      delete window.__FLOWSTATE_DEBUG__;
    }
  }
}

function rankToOrder(rank: string): number {
  switch (rank) {
    case 'C':
      return 1;
    case 'B':
      return 2;
    case 'A':
      return 3;
    case 'S':
      return 4;
    case 'S+':
      return 5;
    default:
      return 0;
  }
}
