/**
 * FLOWSTATE — Orquestrador completo do app (M0 Parkour jogável).
 *
 * Integra ponta a ponta:
 * - Simulação fixa 60 Hz (`FixedLoop` + `RunnerHfsm` + `DifficultyCurve` + `FloatingOrigin`)
 * - Streaming determinístico (`ChunkStreamer` + `PARKOUR_CHUNKS`) via `ChunkSyncBuffer` (zero-GC)
 * - Controles touch retrato & teclado (`InputBuffer` + `TouchGestureRecognizer`)
 * - Renderização Three.js cel-shading (`WorldRenderer` + `AdaptiveQualityController` + `PerfMonitor`)
 * - Áudio sintetizado (`SfxSynth`) + Haptics/lifecycle Capacitor (`PlatformBridge` não-bloqueante)
 * - UI HQ (`GameHud`) com economia térmica (~30 fps fora de corrida)
 * - API tipada `window.__FLOWSTATE_DEBUG__` para `visual-qa.mjs`
 */

import { SfxSynth } from '../audio';
import {
  DEFAULT_CONTROL_CONFIG,
  DEFAULT_SAWTOOTH_CONFIG,
  FIXED_TIMESTEP_SEC,
  TouchGestureRecognizer,
  InputBuffer,
  EventBus,
  FixedLoop,
  FloatingOrigin,
  DifficultyCurve,
  RunnerHfsm,
  attachKeyboardHandlers,
  attachPointerHandlers,
  createInitialPerfMetricsSnapshot,
  createLocalBestStore,
  type DeathCauseCode,
  type GestureType,
  type IHapticsProvider,
  type MutablePerfMetricsSnapshot,
  type PerfMetricsSnapshot,
  type PerformanceTier,
  type RunnerSnapshot,
} from '../core';
import {
  PARKOUR_BREATHER_CHUNK,
  PARKOUR_CHUNKS,
  PARKOUR_PORTAL_CHUNK,
  PARKOUR_PROFILE,
} from '../modes/parkour';
import {
  URBAN_PALETTE,
  WorldRenderer,
  type DebugSceneInfo,
} from '../render';
import { ChunkStreamer } from '../track';
import { GameHud, type HudSyncOptions } from './hud';
import {
  ChunkSyncBuffer,
  UiStateMachine,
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
  private readonly hfsm: RunnerHfsm;
  private readonly chunkStreamer: ChunkStreamer;
  private readonly chunkSync: ChunkSyncBuffer;
  private readonly worldRenderer: WorldRenderer;
  private readonly sfx: SfxSynth;
  private readonly hud: GameHud;
  private readonly uiState: UiStateMachine;

  private readonly perfMetricsScratch: MutablePerfMetricsSnapshot =
    createInitialPerfMetricsSnapshot('high');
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

    // 2. Streaming determinístico de chunks + buffer zero-GC
    this.chunkStreamer = new ChunkStreamer({
      seed: this.currentSeed,
      profile: PARKOUR_PROFILE,
      chunks: PARKOUR_CHUNKS,
      portalChunk: PARKOUR_PORTAL_CHUNK,
      breatherChunk: PARKOUR_BREATHER_CHUNK,
      maxActiveSlots: MAX_ACTIVE_CHUNKS,
      lookAheadMeters: STREAM_LOOK_AHEAD_METERS,
    });
    this.chunkSync = new ChunkSyncBuffer(MAX_ACTIVE_CHUNKS, PARKOUR_BREATHER_CHUNK);
    this.syncChunks(false);

    // 3. Renderizador Three.js cel-shading alinhado com laneWidthMeters do perfil Parkour
    this.worldRenderer = new WorldRenderer(this.canvas, {
      laneWidthMeters: PARKOUR_PROFILE.laneWidthMeters,
      initialTier: 'high',
      steppedAnimation: this.steppedAnimEnabled,
      autoQuality: true,
    });
    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());

    // 4. Áudio WebAudio sintetizado
    this.sfx = new SfxSynth({ muted: this.muted });

    // 5. Máquina de estados e HUD HQ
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

    // 6. Eventos, input e resize
    this.bindSimulationEvents();
    this.bindInputHandlers();
    this.bindResizeHandler();
    this.exposeDebugApi();

    // 7. Sincroniza UI inicial e renderiza primeiro frame jogável medindo coldStartMs
    // Garante que a tela título a 30 fps nunca alimente o PerfMonitor / auto-downgrade.
    this.syncPerfSamplingState();
    this.syncHud(0);
    this.renderOnce(0);
    this.recordFirstPlayableFrame();

    // 8. Plataforma mobile (Capacitor) iniciada de forma não-bloqueante para cold start rápido
    if (options.platformInit !== undefined) {
      void this.initPlatformAsync(options.platformInit);
    }

    // 9. Inicia loop principal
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

  private bindSimulationEvents(): void {
    const bus = this.eventBus;

    this.unsubscribers.push(
      bus.on('player:jump', () => {
        this.sfx.play('jump');
        this.triggerHaptic('light');
      }),
      bus.on('player:vault', () => {
        this.sfx.play('vault');
        this.triggerHaptic('medium');
        this.hud.showEventBadge('vault', 'VAULT!', 0.72);
        const s = this.hfsm.getSnapshot();
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 0.6, 0, URBAN_PALETTE.accentOrange, 8);
      }),
      bus.on('player:slide', () => {
        this.sfx.play('slide');
      }),
      bus.on('player:wall_run_start', () => {
        this.sfx.play('wall_run_start');
        this.sfx.play('wall_run_loop');
        this.triggerHaptic('light');
        this.hud.showEventBadge('wall_run', 'WALL-RUN!', 0.9);
      }),
      bus.on('player:wall_run_end', () => {
        this.sfx.stopLoop('wall_run_loop');
      }),
      bus.on('player:land', (ev) => {
        this.sfxLandOptionsScratch.volume = Math.min(1, ev.impactSpeedMps / 16);
        this.sfx.play('land', this.sfxLandOptionsScratch);
        if (ev.perfect) {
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
        const s = this.hfsm.getSnapshot();
        const color =
          ev.kind === 'flow_orb' ? URBAN_PALETTE.electricCyan : URBAN_PALETTE.coinYellow;
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 0.85, 0, color, 5);
      }),
      bus.on('player:near_miss', () => {
        this.sfx.play('near_miss');
        this.triggerHaptic('selection');
        this.hud.showEventBadge('near_miss', 'QUASE!', 0.72);
      }),
      bus.on('player:stumble', () => {
        this.sfx.play('stumble');
        this.triggerHaptic('warning');
        this.worldRenderer.triggerCameraPunch(0.65, 2.2);
        const s = this.hfsm.getSnapshot();
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 0.9, 0, URBAN_PALETTE.dangerRed, 9);
      }),
      bus.on('player:death', () => {
        this.sfx.stopLoop('wall_run_loop');
        this.sfx.play('death');
        this.triggerHaptic('error');
        this.worldRenderer.triggerCameraPunch(0.95, 4.0);
        const s = this.hfsm.getSnapshot();
        this.worldRenderer.spawnBurst(s.lateralX, s.y + 1.0, 0, URBAN_PALETTE.coinYellow, 14);
      }),
      bus.on('run:end', (ev) => {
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
    this.lastRunWasNewRecord = false;
    this.lastComboRankOrder = 0;
    this.beatAccumSec = 0;
    this.portalScheduledForCycle = false;

    this.fixedLoop.reset();
    this.gestureRecognizer.reset();
    this.sfx.stopAll();
    this.hud.clearEventBadges();

    this.runStartBestMeters = this.hfsm.bestStore.getBest();
    this.chunkStreamer.reset(seed);
    this.hfsm.startRun(seed);
    this.syncChunks(false);

    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
    this.worldRenderer.reset();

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
    this.hud.clearEventBadges();
    this.debugCameraPose = null;
    this.portalScheduledForCycle = false;
    this.fixedLoop.reset();
    this.gestureRecognizer.reset();
    this.chunkStreamer.reset(this.currentSeed);
    this.hfsm.startRun(this.currentSeed);
    // Pausa corrida imediatamente para avatar ficar vivo no ponto inicial atrás do FTUE.
    this.hfsm.blackboard.runActive = false;
    this.hfsm.blackboard.speedMps = 0;
    this.hfsm.step(0);
    this.syncChunks(false);
    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
    this.worldRenderer.reset();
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
      this.hfsm.setBeatPhase((this.beatAccumSec * 126) / 60);
    }

    this.renderOnce(renderDtSec);
    this.syncHud(renderDtSec);
  };

  private stepSimulationFixed(dtSec: number): void {
    // Pulso rítmico base de 126 BPM para elementos emissivos e fone do avatar.
    this.beatAccumSec += dtSec;
    this.hfsm.setBeatPhase((this.beatAccumSec * 126) / 60);

    // Sincroniza slots atuais antes do step de física/colisão.
    this.syncChunks(false);
    this.hfsm.step(dtSec, this.chunkSync.getEntries());

    // Rebasing sincronizado de Floating Origin (1000 m).
    const shiftMeters = this.hfsm.getLastOriginShiftMeters();
    if (shiftMeters > 0) {
      this.chunkStreamer.shiftOrigin(shiftMeters);
      this.worldRenderer.shiftOrigin(shiftMeters);
    }

    // Atualiza streaming à frente conforme velocidade e banda sawtooth.
    const diffState = this.hfsm.getDifficultyState();
    const bb = this.hfsm.blackboard;
    const streamSpeedMps = Math.max(PARKOUR_PROFILE.baseSpeedMps, bb.speedMps);

    // Pré-agenda o portal visual compensando lookAheadMeters para que o respiro e o banner
    // coincidam exatamente com o momento em que o corredor cruza o portal na pista.
    if (
      bb.runActive &&
      !this.portalScheduledForCycle &&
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

    // Sincroniza máscaras de coletáveis já recolhidos para o renderizador.
    this.syncChunks(true);
    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
    this.worldRenderer.syncActiveChunks(this.chunkSync.getViews());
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
    this.worldRenderer.syncSnapshot(this.hfsm.getSnapshot());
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

    this.hud.update(this.hfsm.getSnapshot(), opts, dtSec, metrics);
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
      getSnapshot: () => this.hfsm.getSnapshot(),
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
        this.elapsedVisualSec += count * FIXED_TIMESTEP_SEC;
        this.renderOnce(FIXED_TIMESTEP_SEC);
        this.syncHud(FIXED_TIMESTEP_SEC);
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
    };
    window.__FLOWSTATE_DEBUG__ = api;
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
