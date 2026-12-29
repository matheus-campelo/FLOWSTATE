/**
 * FLOWSTATE — Controlador DOM do HUD / FTUE / Pausa-QA / Pôster de Resultado (M0 + M1).
 *
 * Princípios:
 * - Zero alocação e zero DOM thrashing por frame (dirty check via `DirtyHudTracker`).
 * - Linguagem HQ / Quadrinhos Hi-Fi Rush (styles.css).
 * - Sem joystick virtual; botões grandes no terço inferior (alcance do polegar).
 * - Elementos M1 compactos: Style Rank (`D`..`S+` + barra de intensidade), `ON BEAT +25%`,
 *   banner `"CRASH!"`/`"DROP!"` (+ `"PERFEITO!"`), near-miss `"RASPÃO!"` e HUD contextual de Skate
 *   (Ollie Charge, `GRIND`, manobra ativa).
 */

import type { PerfMetricsSnapshot, RunnerSnapshot } from '../core/contracts';
import {
  DirtyHudTracker,
  QUALITY_SELECTION_LABELS,
  QUALITY_SELECTION_OPTIONS,
  computeRatioPercent,
  formatBenchmarkText,
  formatCoins,
  formatDeathSummary,
  formatDistanceMeters,
  formatDistanceValue,
  formatDistrictLabel,
  formatDistrictNumber,
  formatModalityLabel,
  formatOnBeatPopup,
  formatSpeedKmh,
  formatStyleRankLabel,
  formatTrickLabel,
  type QualitySelection,
  type UiEventBadgeKind,
  type UiScreenState,
} from './hud-state';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface HudCallbacks {
  readonly onStartRun: () => void;
  readonly onTogglePause: () => void;
  readonly onResume: () => void;
  readonly onRestart: () => void;
  readonly onReturnToTitle: () => void;
  readonly onOpenTitleSettings: () => void;
  readonly onCloseTitleSettings: () => void;
  readonly onSelectQuality: (selection: QualitySelection) => void;
  readonly onToggleSteppedAnim: () => void;
  readonly onToggleMute: () => void;
  readonly onToggleBenchmark: () => void;
}

export interface HudSyncOptions {
  readonly screen: UiScreenState;
  readonly settingsOpen: boolean;
  readonly isNewRecord: boolean;
  readonly qualitySelection: QualitySelection;
  readonly steppedAnimEnabled: boolean;
  readonly muted: boolean;
  readonly benchmarkVisible: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined && className.length > 0) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function createSvgIcon(paths: readonly string[], viewBox = '0 0 24 24'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < paths.length; i += 1) {
    const d = paths[i];
    if (d === undefined) continue;
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

function stopPointerPropagation(node: HTMLElement): void {
  node.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
  });
  node.addEventListener('pointerup', (ev) => {
    ev.stopPropagation();
  });
}

function setHidden(node: HTMLElement, hidden: boolean): void {
  if (hidden) {
    node.classList.add('fs-hidden');
  } else {
    node.classList.remove('fs-hidden');
  }
}

const ICON_PAUSE = ['M9 6v12', 'M15 6v12'] as const;
const ICON_GEAR = [
  'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
] as const;
const ICON_SOUND_ON = [
  'M11 5 6 9H3v6h3l5 4V5Z',
  'M15.5 8.5a5 5 0 0 1 0 7',
  'M18.8 5.2a9 9 0 0 1 0 13.6',
] as const;
const ICON_SOUND_OFF = [
  'M11 5 6 9H3v6h3l5 4V5Z',
  'M16 9l5 6',
  'M21 9l-5 6',
] as const;
const ICON_CLOSE = ['M6 6l12 12', 'M18 6 6 18'] as const;
const ICON_SWIPE_LR = ['M8 12H16', 'M8 12l3-3', 'M8 12l3 3', 'M16 12l-3-3', 'M16 12l-3 3'] as const;
const ICON_SWIPE_UP = ['M12 18V6', 'M12 6l-4 4', 'M12 6l4 4'] as const;
const ICON_SWIPE_DOWN = ['M12 6v12', 'M12 18l-4-4', 'M12 18l4-4'] as const;
const ICON_HOLD = ['M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0', 'M12 4v2', 'M12 18v2'] as const;

export class GameHud {
  readonly root: HTMLDivElement;

  private readonly dirty = new DirtyHudTracker();
  private readonly callbacks: HudCallbacks;

  // Telas principais
  private readonly titleScreen: HTMLDivElement;
  private readonly hudScreen: HTMLDivElement;
  private readonly settingsBackdrop: HTMLDivElement;
  private readonly gameOverScreen: HTMLDivElement;
  private readonly benchOverlay: HTMLDivElement;

  // Nós dinâmicos — Title
  private readonly titleBestValue: HTMLSpanElement;
  private readonly titleMuteBtn: HTMLButtonElement;

  // Nós dinâmicos — HUD em corrida
  private readonly hudDistValue: HTMLSpanElement;
  private readonly hudBestValue: HTMLSpanElement;
  private readonly hudDistrictValue: HTMLSpanElement;
  private readonly hudModalityPill: HTMLDivElement;
  private readonly hudModalityValue: HTMLSpanElement;
  private readonly hudSpeedValue: HTMLSpanElement;
  private readonly hudCoinValue: HTMLSpanElement;
  private readonly hudRankPill: HTMLDivElement;
  private readonly hudRankValue: HTMLSpanElement;
  private readonly hudRankMeterFill: HTMLDivElement;
  private readonly hudMuteBtn: HTMLButtonElement;
  private readonly hudStumbleBanner: HTMLDivElement;
  private readonly hudEventStamp: HTMLDivElement;
  private readonly hudOnBeatPop: HTMLDivElement;
  private readonly hudTransitionBanner: HTMLDivElement;
  private readonly hudTransitionWord: HTMLDivElement;
  private readonly hudTransitionPerfect: HTMLDivElement;

  // Nós dinâmicos — HUD contextual Skate (terço inferior compacto)
  private readonly hudSkateBar: HTMLDivElement;
  private readonly hudOllieWrap: HTMLDivElement;
  private readonly hudOllieFill: HTMLDivElement;
  private readonly hudGrindBadge: HTMLDivElement;
  private readonly hudTrickBadge: HTMLDivElement;

  // Nós dinâmicos — Settings / Pause
  private readonly settingsTitle: HTMLHeadingElement;
  private readonly settingsPrimaryBtn: HTMLButtonElement;
  private readonly settingsRestartBtn: HTMLButtonElement;
  private readonly settingsHomeBtn: HTMLButtonElement;
  private readonly presetButtons = new Map<QualitySelection, HTMLButtonElement>();
  private readonly steppedPill: HTMLSpanElement;
  private readonly mutePill: HTMLSpanElement;
  private readonly benchPill: HTMLSpanElement;

  // Nós dinâmicos — Game Over poster
  private readonly goNewRecordBadge: HTMLDivElement;
  private readonly goDistValue: HTMLSpanElement;
  private readonly goBestValue: HTMLDivElement;
  private readonly goCoinsValue: HTMLDivElement;
  private readonly goDistrictValue: HTMLDivElement;
  private readonly goDeathReason: HTMLParagraphElement;
  private readonly goDeathTip: HTMLParagraphElement;

  // Controle de selos de evento, popups e throttle do overlay de benchmark
  private eventRemainingSec = 0;
  private onBeatRemainingSec = 0;
  private transitionRemainingSec = 0;
  private transitionPerfectRemainingSec = 0;
  private activeEventKind: UiEventBadgeKind | null = null;
  private lastBenchText = '';
  private benchAccumSec = 0;
  private lastMutedState: boolean | null = null;
  private lastQualitySelection: QualitySelection | null = null;
  private lastSteppedState: boolean | null = null;
  private lastBenchVisible: boolean | null = null;
  private lastScreen: UiScreenState | null = null;
  private lastSettingsOpen: boolean | null = null;
  private lastRankAttr = '';

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.root = el('div', 'fs-ui-layer');

    // =======================================================================
    // 1. Tela Inicial / FTUE (<5s, avatar vivo atrás, 1 toque inicia)
    // =======================================================================
    this.titleScreen = el('div', 'fs-title-screen');
    this.titleScreen.dataset.screen = 'title';
    this.titleScreen.addEventListener('pointerdown', () => {
      this.callbacks.onStartRun();
    });

    const titleTop = el('div', 'fs-title-topbar');
    const titleBest = el('div', 'fs-sticker fs-title-best');
    titleBest.appendChild(el('span', 'fs-title-best-label', 'BEST'));
    this.titleBestValue = el('span', 'fs-title-best-value', '0 m');
    titleBest.appendChild(this.titleBestValue);

    const titleActions = el('div', 'fs-title-actions');
    this.titleMuteBtn = this.createMuteButton('Alternar áudio');
    const titleGearBtn = el('button', 'fs-btn fs-icon-btn fs-icon-btn--cyan');
    titleGearBtn.type = 'button';
    titleGearBtn.setAttribute('aria-label', 'Configurações e debug');
    titleGearBtn.appendChild(createSvgIcon(ICON_GEAR));
    stopPointerPropagation(titleGearBtn);
    titleGearBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onOpenTitleSettings();
    });
    titleActions.append(this.titleMuteBtn, titleGearBtn);
    titleTop.append(titleBest, titleActions);

    const titleHero = el('div', 'fs-title-hero');
    const logoWrap = el('div', 'fs-logo-wrap');
    logoWrap.append(
      el('h1', 'fs-logo', 'FLOWSTATE'),
      el('span', 'fs-logo-tag', 'PARKOUR · SKATE'),
    );
    titleHero.appendChild(logoWrap);

    const titleBottom = el('div', 'fs-title-bottom');
    const cta = el('div', 'fs-cta-play');
    cta.appendChild(el('span', '', 'TOQUE PARA CORRER'));

    const gestureRow = el('div', 'fs-gesture-row');
    gestureRow.append(
      this.createGestureChip(ICON_SWIPE_LR, 'FAIXA'),
      this.createGestureChip(ICON_SWIPE_UP, 'SALTO'),
      this.createGestureChip(ICON_SWIPE_DOWN, 'SLIDE'),
      this.createGestureChip(ICON_HOLD, 'OLLIE / PAREDE'),
    );
    titleBottom.append(cta, gestureRow);

    this.titleScreen.append(titleTop, titleHero, titleBottom);

    // =======================================================================
    // 2. HUD Retrato Compacto (visão 3×3 sempre desobstruída)
    // =======================================================================
    this.hudScreen = el('div', 'fs-hud fs-hidden');
    this.hudScreen.dataset.screen = 'playing';

    const hudTop = el('div', 'fs-hud-top');
    const hudLeft = el('div', 'fs-hud-left');

    const distBadge = el('div', 'fs-sticker fs-dist-badge');
    this.hudDistValue = el('span', 'fs-dist-value', '0');
    distBadge.append(this.hudDistValue, el('span', 'fs-dist-unit', 'M'));

    const subRow = el('div', 'fs-hud-subrow');
    const bestPill = el('div', 'fs-mini-pill fs-mini-pill--best');
    this.hudBestValue = el('span', '', 'BEST 0 m');
    bestPill.appendChild(this.hudBestValue);

    const districtPill = el('div', 'fs-mini-pill fs-mini-pill--district');
    this.hudDistrictValue = el('span', '', 'DISTRITO 1');
    districtPill.appendChild(this.hudDistrictValue);

    this.hudModalityPill = el('div', 'fs-mini-pill fs-mini-pill--parkour');
    this.hudModalityPill.dataset.role = 'modality-pill';
    this.hudModalityValue = el('span', '', 'PARKOUR');
    this.hudModalityPill.appendChild(this.hudModalityValue);

    const speedPill = el('div', 'fs-mini-pill fs-mini-pill--speed');
    this.hudSpeedValue = el('span', '', '0 km/h');
    speedPill.appendChild(this.hudSpeedValue);

    subRow.append(bestPill, districtPill, this.hudModalityPill, speedPill);
    hudLeft.append(distBadge, subRow);

    const hudRightStats = el('div', 'fs-hud-right-stats');
    const coinPill = el('div', 'fs-sticker fs-coin-pill');
    const coinDot = el('span', 'fs-coin-dot');
    this.hudCoinValue = el('span', '', '0');
    coinPill.append(coinDot, this.hudCoinValue);

    // Selo HQ de Style Rank (`D`..`S+` + multiplicador `1×..8×` + barra sutil de intensidade)
    this.hudRankPill = el('div', 'fs-rank-pill');
    this.hudRankPill.dataset.role = 'style-rank-badge';
    this.hudRankPill.dataset.rank = 'D';
    this.hudRankValue = el('span', 'fs-rank-text', 'D ×1');
    const rankMeter = el('div', 'fs-rank-meter');
    this.hudRankMeterFill = el('div', 'fs-rank-meter-fill');
    this.hudRankMeterFill.style.transform = 'scaleX(0)';
    rankMeter.appendChild(this.hudRankMeterFill);
    this.hudRankPill.append(this.hudRankValue, rankMeter);
    this.lastRankAttr = 'D';

    hudRightStats.append(coinPill, this.hudRankPill);

    const hudButtons = el('div', 'fs-hud-buttons');
    const pauseBtn = el('button', 'fs-btn fs-icon-btn fs-icon-btn--yellow');
    pauseBtn.type = 'button';
    pauseBtn.setAttribute('aria-label', 'Pausar');
    pauseBtn.appendChild(createSvgIcon(ICON_PAUSE));
    stopPointerPropagation(pauseBtn);
    pauseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onTogglePause();
    });
    this.hudMuteBtn = this.createMuteButton('Alternar áudio');
    hudButtons.append(pauseBtn, this.hudMuteBtn);

    hudTop.append(hudLeft, hudRightStats, hudButtons);

    // Área central-alta de alertas transitórios (nunca bloqueia o avatar no centro)
    const hudAlerts = el('div', 'fs-hud-alerts');
    this.hudStumbleBanner = el('div', 'fs-stumble-banner fs-hidden', 'TROPEÇOU! CUIDADO!');

    this.hudTransitionBanner = el('div', 'fs-transition-banner fs-hidden');
    this.hudTransitionBanner.dataset.role = 'transition-banner';
    this.hudTransitionWord = el('div', 'fs-transition-word', 'CRASH!');
    this.hudTransitionPerfect = el('div', 'fs-transition-perfect fs-hidden', 'PERFEITO!');
    this.hudTransitionBanner.append(this.hudTransitionWord, this.hudTransitionPerfect);

    this.hudOnBeatPop = el('div', 'fs-onbeat-pop fs-hidden', 'ON BEAT +25%');
    this.hudOnBeatPop.dataset.role = 'on-beat-popup';

    this.hudEventStamp = el('div', 'fs-event-stamp fs-hidden', '');
    this.hudEventStamp.dataset.role = 'event-stamp';

    hudAlerts.append(
      this.hudStumbleBanner,
      this.hudTransitionBanner,
      this.hudOnBeatPop,
      this.hudEventStamp,
    );

    // HUD contextual compacto de Skate (terço inferior — visível apenas quando ativo)
    this.hudSkateBar = el('div', 'fs-skate-hud');
    this.hudSkateBar.dataset.role = 'skate-hud';

    this.hudOllieWrap = el('div', 'fs-ollie-wrap fs-hidden');
    this.hudOllieWrap.dataset.role = 'ollie-charge';
    this.hudOllieWrap.appendChild(el('span', 'fs-ollie-label', 'OLLIE'));
    const ollieTrack = el('div', 'fs-ollie-track');
    this.hudOllieFill = el('div', 'fs-ollie-fill');
    this.hudOllieFill.style.transform = 'scaleX(0)';
    ollieTrack.appendChild(this.hudOllieFill);
    this.hudOllieWrap.appendChild(ollieTrack);

    this.hudGrindBadge = el('div', 'fs-grind-badge fs-hidden', 'GRIND');
    this.hudGrindBadge.dataset.role = 'grind-badge';

    this.hudTrickBadge = el('div', 'fs-trick-badge fs-hidden', '');
    this.hudTrickBadge.dataset.role = 'trick-badge';

    this.hudSkateBar.append(this.hudOllieWrap, this.hudGrindBadge, this.hudTrickBadge);

    this.hudScreen.append(hudTop, hudAlerts, this.hudSkateBar);

    // =======================================================================
    // 3. Painel de Pausa & Configurações / Debug QA
    // =======================================================================
    this.settingsBackdrop = el('div', 'fs-backdrop fs-hidden');
    this.settingsBackdrop.dataset.screen = 'settings';
    stopPointerPropagation(this.settingsBackdrop);

    const card = el('div', 'fs-card');
    const cardHeader = el('div', 'fs-card-header');
    this.settingsTitle = el('h2', 'fs-card-title', 'PAUSADO');
    const closeBtn = el('button', 'fs-btn fs-icon-btn fs-icon-btn--yellow');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar');
    closeBtn.appendChild(createSvgIcon(ICON_CLOSE));
    closeBtn.addEventListener('click', () => {
      if (this.lastScreen === 'title') {
        this.callbacks.onCloseTitleSettings();
      } else {
        this.callbacks.onResume();
      }
    });
    cardHeader.append(this.settingsTitle, closeBtn);

    const presetSection = el('div');
    presetSection.appendChild(el('div', 'fs-section-label', 'Qualidade Gráfica'));
    const presetGrid = el('div', 'fs-preset-grid');
    for (let i = 0; i < QUALITY_SELECTION_OPTIONS.length; i += 1) {
      const option = QUALITY_SELECTION_OPTIONS[i];
      if (option === undefined) continue;
      const btn = el('button', 'fs-btn fs-preset-btn', QUALITY_SELECTION_LABELS[option]);
      btn.type = 'button';
      btn.dataset.quality = option;
      btn.addEventListener('click', () => {
        this.callbacks.onSelectQuality(option);
      });
      this.presetButtons.set(option, btn);
      presetGrid.appendChild(btn);
    }
    presetSection.appendChild(presetGrid);

    const toggleSection = el('div');
    toggleSection.appendChild(el('div', 'fs-section-label', 'Estilo & Diagnóstico'));
    const toggleList = el('div', 'fs-toggle-list');

    const steppedRow = el('button', 'fs-toggle-row');
    steppedRow.type = 'button';
    this.steppedPill = el('span', 'fs-toggle-pill fs-toggle-pill--on', 'ON');
    steppedRow.append(el('span', '', 'Animação Stepped (~15 fps)'), this.steppedPill);
    steppedRow.addEventListener('click', () => this.callbacks.onToggleSteppedAnim());

    const muteRow = el('button', 'fs-toggle-row');
    muteRow.type = 'button';
    this.mutePill = el('span', 'fs-toggle-pill fs-toggle-pill--on', 'ON');
    muteRow.append(el('span', '', 'Áudio & Música (SFX + Beat)'), this.mutePill);
    muteRow.addEventListener('click', () => this.callbacks.onToggleMute());

    const benchRow = el('button', 'fs-toggle-row');
    benchRow.type = 'button';
    this.benchPill = el('span', 'fs-toggle-pill', 'OFF');
    benchRow.append(el('span', '', 'Overlay de Benchmark'), this.benchPill);
    benchRow.addEventListener('click', () => this.callbacks.onToggleBenchmark());

    toggleList.append(steppedRow, muteRow, benchRow);
    toggleSection.appendChild(toggleList);

    const actions = el('div', 'fs-card-actions');
    this.settingsPrimaryBtn = el('button', 'fs-btn fs-btn--primary', 'CONTINUAR');
    this.settingsPrimaryBtn.type = 'button';
    this.settingsPrimaryBtn.addEventListener('click', () => {
      if (this.lastScreen === 'title') {
        this.callbacks.onCloseTitleSettings();
      } else {
        this.callbacks.onResume();
      }
    });

    this.settingsRestartBtn = el('button', 'fs-btn fs-btn--secondary', 'REINICIAR');
    this.settingsRestartBtn.type = 'button';
    this.settingsRestartBtn.addEventListener('click', () => {
      this.callbacks.onRestart();
    });

    this.settingsHomeBtn = el('button', 'fs-btn fs-btn--secondary', 'VOLTAR AO INÍCIO');
    this.settingsHomeBtn.type = 'button';
    this.settingsHomeBtn.addEventListener('click', () => {
      this.callbacks.onReturnToTitle();
    });
    actions.append(this.settingsPrimaryBtn, this.settingsRestartBtn, this.settingsHomeBtn);

    card.append(cardHeader, presetSection, toggleSection, actions);
    this.settingsBackdrop.appendChild(card);

    // =======================================================================
    // 4. Tela de Resultado (Pôster HQ, morte justa, botão gigante DE NOVO)
    // =======================================================================
    this.gameOverScreen = el('div', 'fs-gameover fs-hidden');
    this.gameOverScreen.dataset.screen = 'gameover';
    stopPointerPropagation(this.gameOverScreen);

    const poster = el('div', 'fs-poster');
    this.goNewRecordBadge = el('div', 'fs-new-record-badge fs-hidden', 'NOVO RECORDE!');
    const kicker = el('div', 'fs-poster-kicker', 'FIM DE CORRIDA');

    const hero = el('div', 'fs-poster-hero');
    this.goDistValue = el('span', 'fs-poster-dist', '0');
    hero.append(this.goDistValue, el('span', 'fs-poster-unit', 'M'));

    const stats = el('div', 'fs-poster-stats');
    const statBest = el('div', 'fs-stat-chip fs-stat-chip--best');
    statBest.appendChild(el('div', 'fs-stat-label', 'BEST'));
    this.goBestValue = el('div', 'fs-stat-val', '0 m');
    statBest.appendChild(this.goBestValue);

    const statCoins = el('div', 'fs-stat-chip fs-stat-chip--coins');
    statCoins.appendChild(el('div', 'fs-stat-label', 'MOEDAS'));
    this.goCoinsValue = el('div', 'fs-stat-val', '0');
    statCoins.appendChild(this.goCoinsValue);

    const statDistrict = el('div', 'fs-stat-chip fs-stat-chip--district');
    statDistrict.appendChild(el('div', 'fs-stat-label', 'DISTRITO'));
    this.goDistrictValue = el('div', 'fs-stat-val', '1');
    statDistrict.appendChild(this.goDistrictValue);

    stats.append(statBest, statCoins, statDistrict);

    const deathBox = el('div', 'fs-death-box');
    deathBox.appendChild(el('div', 'fs-death-title', 'POR QUE PAROU?'));
    this.goDeathReason = el('p', 'fs-death-reason', '');
    this.goDeathTip = el('p', 'fs-death-tip', '');
    deathBox.append(this.goDeathReason, this.goDeathTip);

    poster.append(this.goNewRecordBadge, kicker, hero, stats, deathBox);

    const goActions = el('div', 'fs-gameover-actions');
    const retryBtn = el('button', 'fs-btn fs-btn-retry', 'DE NOVO');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', () => {
      this.callbacks.onRestart();
    });
    const menuBtn = el('button', 'fs-btn fs-btn--secondary', 'INÍCIO');
    menuBtn.type = 'button';
    menuBtn.addEventListener('click', () => {
      this.callbacks.onReturnToTitle();
    });
    goActions.append(retryBtn, menuBtn);

    this.gameOverScreen.append(poster, goActions);

    // =======================================================================
    // 5. Overlay Técnico de Benchmark
    // =======================================================================
    this.benchOverlay = el('div', 'fs-bench fs-hidden', '');
    this.benchOverlay.dataset.role = 'benchmark-overlay';

    this.root.append(
      this.titleScreen,
      this.hudScreen,
      this.settingsBackdrop,
      this.gameOverScreen,
      this.benchOverlay,
    );
  }

  private createMuteButton(label: string): HTMLButtonElement {
    const btn = el('button', 'fs-btn fs-icon-btn fs-icon-btn--yellow');
    btn.type = 'button';
    btn.setAttribute('aria-label', label);
    btn.appendChild(createSvgIcon(ICON_SOUND_ON));
    stopPointerPropagation(btn);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onToggleMute();
    });
    return btn;
  }

  private createGestureChip(paths: readonly string[], label: string): HTMLDivElement {
    const chip = el('div', 'fs-gesture-chip');
    chip.append(createSvgIcon(paths), el('span', '', label));
    return chip;
  }

  /** Re-dispara animação CSS de pop sem alocar nós no DOM. */
  private retriggerCssAnimation(node: HTMLElement): void {
    node.style.animation = 'none';
    void node.offsetWidth;
    node.style.animation = '';
  }

  /** Exibe um selo HQ curto (`VAULT!`, `WALL-RUN!`, `RASPÃO!`, `KICKFLIP`, `DISTRITO N!`). */
  showEventBadge(kind: UiEventBadgeKind, label: string, durationSec = 0.85): void {
    this.eventRemainingSec = durationSec;
    if (this.activeEventKind !== kind) {
      this.hudEventStamp.className = `fs-event-stamp fs-event-stamp--${kind}`;
      this.activeEventKind = kind;
    } else {
      this.hudEventStamp.classList.remove('fs-hidden');
      this.retriggerCssAnimation(this.hudEventStamp);
    }
    if (this.hudEventStamp.textContent !== label) {
      this.hudEventStamp.textContent = label;
    }
    setHidden(this.hudEventStamp, false);
  }

  /** Exibe brevemente o pop-up `ON BEAT +25%` com fade automático. */
  showOnBeatPopup(streak = 1, durationSec = 0.65): void {
    const label = formatOnBeatPopup(streak);
    if (this.hudOnBeatPop.textContent !== label) {
      this.hudOnBeatPop.textContent = label;
    }
    this.onBeatRemainingSec = durationSec;
    setHidden(this.hudOnBeatPop, false);
    this.retriggerCssAnimation(this.hudOnBeatPop);
  }

  /** Exibe o banner HQ de transição (`"CRASH!"` / `"DROP!"`) com selo opcional `"PERFEITO!"`. */
  showTransitionBanner(
    onomatopoeia: string,
    options?: { readonly perfect?: boolean; readonly durationSec?: number },
  ): void {
    if (this.hudTransitionWord.textContent !== onomatopoeia) {
      this.hudTransitionWord.textContent = onomatopoeia;
    }
    const isDrop = onomatopoeia === 'DROP!';
    const isCrash = onomatopoeia === 'CRASH!';
    const isSubtitle = !isDrop && !isCrash;
    this.hudTransitionWord.classList.toggle('fs-transition-word--drop', isDrop);
    this.hudTransitionWord.classList.toggle('fs-transition-word--subtitle', isSubtitle);
    this.transitionRemainingSec = options?.durationSec ?? 1.8;
    if (options?.perfect === true) {
      this.transitionPerfectRemainingSec = this.transitionRemainingSec;
      setHidden(this.hudTransitionPerfect, false);
    } else if (this.transitionPerfectRemainingSec <= 0) {
      setHidden(this.hudTransitionPerfect, true);
    }
    setHidden(this.hudTransitionBanner, false);
    this.retriggerCssAnimation(this.hudTransitionBanner);
  }

  /** Acende o selo `"PERFEITO!"` no banner de transição (ex.: evento `transition:perfect`). */
  showTransitionPerfect(durationSec = 1.4): void {
    this.transitionPerfectRemainingSec = durationSec;
    if (this.transitionRemainingSec < durationSec) {
      this.transitionRemainingSec = durationSec;
    }
    setHidden(this.hudTransitionBanner, false);
    setHidden(this.hudTransitionPerfect, false);
    this.retriggerCssAnimation(this.hudTransitionPerfect);
  }

  /** Limpa avisos transitórios ao reiniciar ou voltar ao início. */
  clearEventBadges(): void {
    this.eventRemainingSec = 0;
    this.onBeatRemainingSec = 0;
    this.transitionRemainingSec = 0;
    this.transitionPerfectRemainingSec = 0;
    this.activeEventKind = null;
    setHidden(this.hudEventStamp, true);
    setHidden(this.hudStumbleBanner, true);
    setHidden(this.hudOnBeatPop, true);
    setHidden(this.hudTransitionBanner, true);
    setHidden(this.hudTransitionPerfect, true);
    setHidden(this.hudOllieWrap, true);
    setHidden(this.hudGrindBadge, true);
    setHidden(this.hudTrickBadge, true);
    this.dirty.reset();
  }

  /** Atualiza o estado visual completo (telas, controles e textos via dirty check). */
  update(
    snapshot: RunnerSnapshot,
    options: HudSyncOptions,
    dtSec: number,
    benchMetrics: PerfMetricsSnapshot,
  ): void {
    // 1. Transições de tela
    if (
      this.lastScreen !== options.screen ||
      this.lastSettingsOpen !== options.settingsOpen
    ) {
      this.lastScreen = options.screen;
      this.lastSettingsOpen = options.settingsOpen;
      this.root.dataset.screen = options.screen;

      setHidden(this.titleScreen, options.screen !== 'title' || options.settingsOpen);
      setHidden(
        this.hudScreen,
        options.screen !== 'playing' && options.screen !== 'paused',
      );
      setHidden(this.settingsBackdrop, !options.settingsOpen);
      setHidden(this.gameOverScreen, options.screen !== 'gameover');

      const inTitleSettings = options.screen === 'title' && options.settingsOpen;
      this.settingsTitle.textContent = inTitleSettings ? 'AJUSTES & QA' : 'PAUSADO';
      this.settingsPrimaryBtn.textContent = inTitleSettings ? 'VOLTAR' : 'CONTINUAR';
      setHidden(this.settingsRestartBtn, inTitleSettings);
      setHidden(this.settingsHomeBtn, inTitleSettings);

      if (options.screen === 'gameover') {
        this.populateGameOver(snapshot, options.isNewRecord);
      }
      if (options.screen === 'title') {
        this.titleBestValue.textContent = formatDistanceMeters(snapshot.bestDistanceMeters);
      }
    }

    // 2. Controles de configurações/QA (dirty check)
    if (this.lastQualitySelection !== options.qualitySelection) {
      this.lastQualitySelection = options.qualitySelection;
      this.presetButtons.forEach((btn, key) => {
        if (key === options.qualitySelection) {
          btn.classList.add('fs-preset-btn--active');
        } else {
          btn.classList.remove('fs-preset-btn--active');
        }
      });
    }

    if (this.lastSteppedState !== options.steppedAnimEnabled) {
      this.lastSteppedState = options.steppedAnimEnabled;
      this.steppedPill.textContent = options.steppedAnimEnabled ? 'ON' : 'OFF';
      this.steppedPill.classList.toggle('fs-toggle-pill--on', options.steppedAnimEnabled);
    }

    if (this.lastMutedState !== options.muted) {
      this.lastMutedState = options.muted;
      this.updateMuteButtonIcon(this.titleMuteBtn, options.muted);
      this.updateMuteButtonIcon(this.hudMuteBtn, options.muted);
      this.mutePill.textContent = options.muted ? 'OFF' : 'ON';
      this.mutePill.classList.toggle('fs-toggle-pill--on', !options.muted);
    }

    if (this.lastBenchVisible !== options.benchmarkVisible) {
      this.lastBenchVisible = options.benchmarkVisible;
      this.root.dataset.bench = options.benchmarkVisible ? '1' : '0';
      setHidden(this.benchOverlay, !options.benchmarkVisible);
      this.benchPill.textContent = options.benchmarkVisible ? 'ON' : 'OFF';
      this.benchPill.classList.toggle('fs-toggle-pill--on', options.benchmarkVisible);
      if (options.benchmarkVisible) {
        this.benchAccumSec = 1;
      }
    }

    // 3. Atualização dirty-checked do HUD de corrida (zero DOM thrashing por frame)
    const changes = this.dirty.evaluate(snapshot);
    if (changes.anyChanged) {
      if (changes.distanceChanged) {
        this.hudDistValue.textContent = formatDistanceValue(snapshot.distanceMeters);
      }
      if (changes.bestChanged) {
        const bestText = formatDistanceMeters(snapshot.bestDistanceMeters);
        this.hudBestValue.textContent = `BEST ${bestText}`;
        this.titleBestValue.textContent = bestText;
      }
      if (changes.coinsChanged) {
        this.hudCoinValue.textContent = formatCoins(snapshot.coins);
      }
      if (changes.districtChanged) {
        this.hudDistrictValue.textContent = formatDistrictLabel(snapshot.districtIndex);
      }
      if (changes.modalityChanged) {
        this.hudModalityValue.textContent = formatModalityLabel(snapshot.modality);
        const isSkate = snapshot.modality === 'skate';
        this.hudModalityPill.classList.toggle('fs-mini-pill--skate', isSkate);
        this.hudModalityPill.classList.toggle('fs-mini-pill--parkour', !isSkate);
      }
      if (changes.speedChanged) {
        this.hudSpeedValue.textContent = formatSpeedKmh(snapshot.speedMps);
      }
      if (changes.stumbleChanged) {
        setHidden(this.hudStumbleBanner, !snapshot.isStumbled);
      }
      if (changes.rankChanged) {
        this.hudRankValue.textContent = formatStyleRankLabel(
          snapshot.styleRank,
          snapshot.comboMultiplier,
        );
        if (this.lastRankAttr !== snapshot.styleRank) {
          this.lastRankAttr = snapshot.styleRank;
          this.hudRankPill.dataset.rank = snapshot.styleRank;
        }
        const showRank =
          snapshot.comboCount > 0 ||
          snapshot.comboIntensity > 0 ||
          snapshot.modality === 'skate';
        setHidden(this.hudRankPill, !showRank);
      }
      if (changes.comboIntensityChanged) {
        const intensityPct = computeRatioPercent(snapshot.comboIntensity);
        this.hudRankMeterFill.style.transform = `scaleX(${intensityPct / 100})`;
      }
      if (changes.ollieChanged) {
        const olliePct = computeRatioPercent(snapshot.ollieChargeRatio);
        if (olliePct > 0) {
          this.hudOllieFill.style.transform = `scaleX(${olliePct / 100})`;
          setHidden(this.hudOllieWrap, false);
        } else {
          this.hudOllieFill.style.transform = 'scaleX(0)';
          setHidden(this.hudOllieWrap, true);
        }
      }
      if (changes.grindChanged) {
        setHidden(this.hudGrindBadge, !snapshot.isGrinding);
      }
      if (changes.trickChanged) {
        const label = formatTrickLabel(snapshot.activeTrick);
        if (label.length > 0) {
          if (this.hudTrickBadge.textContent !== label) {
            this.hudTrickBadge.textContent = label;
          }
          setHidden(this.hudTrickBadge, false);
        } else {
          setHidden(this.hudTrickBadge, true);
        }
      }
    }

    // 4. Countdown dos selos e popups transitórios
    if (options.screen === 'playing' && dtSec > 0) {
      if (this.eventRemainingSec > 0) {
        this.eventRemainingSec -= dtSec;
        if (this.eventRemainingSec <= 0) {
          this.eventRemainingSec = 0;
          setHidden(this.hudEventStamp, true);
        }
      }
      if (this.onBeatRemainingSec > 0) {
        this.onBeatRemainingSec -= dtSec;
        if (this.onBeatRemainingSec <= 0) {
          this.onBeatRemainingSec = 0;
          setHidden(this.hudOnBeatPop, true);
        }
      }
      if (this.transitionRemainingSec > 0) {
        this.transitionRemainingSec -= dtSec;
        if (this.transitionRemainingSec <= 0) {
          this.transitionRemainingSec = 0;
          setHidden(this.hudTransitionBanner, true);
        }
      }
      if (this.transitionPerfectRemainingSec > 0) {
        this.transitionPerfectRemainingSec -= dtSec;
        if (this.transitionPerfectRemainingSec <= 0) {
          this.transitionPerfectRemainingSec = 0;
          setHidden(this.hudTransitionPerfect, true);
        }
      }
    }

    // 5. Overlay de benchmark (~4 Hz para evitar DOM thrashing)
    if (options.benchmarkVisible) {
      this.benchAccumSec += dtSec;
      if (this.benchAccumSec >= 0.25) {
        this.benchAccumSec = 0;
        const text = formatBenchmarkText(benchMetrics);
        if (text !== this.lastBenchText) {
          this.lastBenchText = text;
          this.benchOverlay.textContent = text;
        }
      }
    }
  }

  private populateGameOver(snapshot: RunnerSnapshot, isNewRecord: boolean): void {
    this.goDistValue.textContent = formatDistanceValue(snapshot.distanceMeters);
    this.goBestValue.textContent = formatDistanceMeters(snapshot.bestDistanceMeters);
    this.goCoinsValue.textContent = formatCoins(snapshot.coins);
    this.goDistrictValue.textContent = formatDistrictNumber(snapshot.districtIndex);
    setHidden(this.goNewRecordBadge, !isNewRecord);

    const summary = formatDeathSummary(snapshot.deathCause);
    this.goDeathReason.textContent = summary.reasonPtBr;
    this.goDeathTip.textContent = summary.tipPtBr;
  }

  private updateMuteButtonIcon(btn: HTMLButtonElement, muted: boolean): void {
    btn.classList.toggle('fs-icon-btn--muted', muted);
    btn.classList.toggle('fs-icon-btn--yellow', !muted);
    const svg = createSvgIcon(muted ? ICON_SOUND_OFF : ICON_SOUND_ON);
    btn.replaceChildren(svg);
  }

  dispose(): void {
    this.root.remove();
  }
}
