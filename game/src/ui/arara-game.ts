import { AraraInput } from '../core/arara-input';
import {
  DEFAULT_MUSIC_BPM,
  FIXED_TIMESTEP_SEC,
  type DeathCauseCode,
  type GestureType,
  type ModalityId,
  type PerformanceTier,
  type TransitionOnomatopoeia,
} from '../core/contracts';
import { FixedLoop } from '../core/fixed-loop';
import { getTransitionQtePreset, QTE_PRESETS } from '../core/kinetic-qte';
import { AraraRace, type Event } from '../modes/parkour/arara-race';
import { LENGTH, clamp, courseAt } from '../modes/parkour/arara-course';
import { LINE_END, M0bLine } from '../modes/parkour/m0b-line';
import { SKATE_LENGTH } from '../modes/skate/skate-course';
import { SkateRace, type SkateSignalEvent } from '../modes/skate/skate-race';
import { SNOWBOARD_LENGTH } from '../modes/snowboard/snowboard-course';
import {
  SnowboardRace,
  type SnowboardSignalEvent,
} from '../modes/snowboard/snowboard-race';
import { SURF_LENGTH } from '../modes/surf/surf-course';
import { SurfRace, type SurfSignalEvent } from '../modes/surf/surf-race';
import { ZoneDirector } from '../track/zone-director';
import { AraraScene, type AraraSceneInfo, type DebugPose } from '../render/arara-scene';
import { AdaptiveMusicMixer, SfxSynth } from '../audio';
import { initMobilePlatform, type PlatformBridge } from '../platform';
import {
  formatDeathSummary,
  formatQteGesturePrompt,
  formatQuaseRecordMessage,
  type QualitySelection,
} from './hud-state';
import { localStore, parkourFall, readPreferences, RunResults, savePreferences } from './run-session';
import { parkourCue, stumbleCue } from './parkour-cues';
import { view, icon } from './arara-view';
import { LocalReport } from './local-report';
import './arara.css';

type Screen = 'title' | 'playing' | 'paused' | 'gameover' | 'settings' | 'help';
type StampKind = '' | 'is-cashin' | 'is-bail' | 'is-qte' | 'is-beat' | 'is-overdrive';

// Valores discretos compartilhados. O relógio de render não formata strings a cada quadro.
const QTE_ARC = Array.from({ length: 101 }, (_, i) => (2 * Math.PI * 27 * i / 100).toFixed(2));
const BEAT = Array.from({ length: 17 }, (_, i) => String(i / 16));

export interface FlowstateDebugApi {
  startRun: (seed?: number) => void;
  freeze: (v: boolean) => void;
  stepSimulation: (n?: number) => void;
  getState: () => Screen;
  getMetrics: () => ReturnType<AraraScene['getMetrics']>;
  getGraphicsInfo: () => ReturnType<AraraScene['getGraphicsInfo']>;
  getSceneInfo: () => AraraSceneInfo;
  getColdStartMs: () => number;
  setQuality: (selection: QualitySelection) => void;
  setQualityTier: (tier: PerformanceTier) => void;
  setSteppedAnimation: (enabled: boolean) => void;
  setCameraDebugPose: (pose: DebugPose | null) => void;
  triggerGesture: (gesture: GestureType | string) => void;
  triggerQte: (qteId?: keyof typeof QTE_PRESETS | string) => boolean;
  triggerZoneTransition: (target?: ModalityId | TransitionOnomatopoeia | string) => boolean;
  forceState: (state: Screen, options?: { reason?: DeathCauseCode }) => void;
  getSnapshot: () => Record<string, unknown>;
}

declare global {
  interface Window {
    __FLOWSTATE_DEBUG__?: FlowstateDebugApi;
  }
}

function guidance(
  race: AraraRace,
  skateRace: SkateRace,
  surfRace: SurfRace,
  snowboardRace: SnowboardRace,
  modality: ModalityId,
) {
  if (modality === 'skate') {
    const sk = skateRace.player;
    const s = sk.local;
    if (sk.distance < 34) return 'Segure para carregar Ollie · Solte no salto';
    if (sk.distance < 52) return 'Corrimão à frente → Grind!';
    if (sk.distance < 74) return 'No ar: ← Kickflip · → Heelflip · ↓ Shuvit';
    if (sk.distance < 92) return '↓ no pouso = Manual · Toque = Revert';
    if ((s > 96 && s < 114) || (s > 274 && s < 290)) return 'Risco à direita → (mais Flow)';
    return '';
  }
  if (modality === 'surf') {
    const sf = surfRace.player;
    const s = sf.local;
    if (sf.motion === 'tube') return 'Segure no tubo! Solte ou ↑ antes de fechar';
    if (sf.distance < 34) return '← → Carve na onda · Toque = Cutback';
    if (s >= 40 && s <= 85) return '↑ na crista = Wave Aerial!';
    if (s >= 120 && s <= 162) return 'Segure na parede direita → Tube Ride!';
    if (s >= 198 && s <= 216) return 'Crista à direita → Atalho!';
    return '';
  }
  if (modality === 'snowboard') {
    const sb = snowboardRace.player;
    const s = sb.local;
    if (sb.distance < 36) return '← → Edge Carve · ↓ = Tuck Boost';
    if (s >= 64 && s <= 82) return '↑ no kicker = Backflip · ← → = 360°';
    if (s >= 134 && s <= 168) return 'Placa de gelo! Controle o carve';
    if (s >= 186 && s <= 212) return 'Vão entre pinheiros → Atalho!';
    return '';
  }
  return parkourCue(race.player, courseAt(race.seed, race.player.lap));
}

function rankOrder(rank: string): number {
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

export function playArara(root: HTMLElement, isolated = false) {
  const trial = isolated ? new M0bLine() : undefined;
  root.className = 'arara';
  root.innerHTML = view;
  const get = <E extends Element = HTMLElement>(q: string) => root.querySelector<E>(q)!;
  const canvas = get<HTMLCanvasElement>('canvas');
  const hud = get('.hud');
  if (trial) {
    get('.choices').hidden = get('#help').hidden = true;
    get('.cover .kicker').innerHTML = '<i></i> RIO DE JANEIRO';
    get('.location').innerHTML = icon('flag') + ' ' + LINE_END + ' m';
    get('#start').innerHTML = 'JOGAR ' + icon('race');
    canvas.setAttribute('aria-label', 'Voo da Arara');
  }
  const scene = new AraraScene(canvas, trial);
  const sfx = new SfxSynth();
  const loop = new FixedLoop({ maxFrameDtSec: 0.12 });
  const input = new AraraInput();
  const measure = new URLSearchParams(location.search).get('medir');
  const report = measure === '1' || measure === 'gestos'
    ? new LocalReport(get('.sheet'), measure === 'gestos', () => scene.getMetrics(), () => scene.assetsReadyMs) : null;

  const place = get('#place'),
    outof = get('#outof'),
    lead = get('#lead'),
    meters = get('#meters'),
    opponent = get('#opponent');
  const hint = get('#hint'),
    flash = get('#flash'),
    fill = get('#fill'),
    speed = get('#speed');

  const rankBadge = get('#rank-badge'),
    rankLetter = get('#rank-letter'),
    rankMult = get('#rank-mult'),
    zonePill = get('#zone-pill'),
    comboPill = get('#combo-pill'),
    comboTrick = get('#combo-trick'),
    comboPending = get('#combo-pending'),
    flowTotal = get('#flow-total'),
    coinsTotal = get('#coins-total');

  const qtePrompt = get<HTMLButtonElement>('#qte-prompt'),
    qteArc = get<SVGCircleElement>('#qte-arc'),
    qteGlyph = get('#qte-glyph'),
    qteLabel = get('#qte-label'),
    qteHint = get('#qte-hint');

  const audio = get<HTMLInputElement>('#audio'),
    buzz = get<HTMLInputElement>('#buzz'),
    reduced = get<HTMLInputElement>('#reduced'),
    stepped = get<HTMLInputElement>('#stepped'),
    quality = get<HTMLSelectElement>('#quality');

  let screen: Screen = 'title',
    from: Screen = 'title';
  let duel = !trial,
    warmupFrames = 2,
    frozen = false,
    disposed = false;
  const store = localStore();
  const preferences = readPreferences(store);
  const results = new RunResults(trial ? null : store);
  let steppedEnabled = preferences.stepped;
  let platform: PlatformBridge | undefined;
  let raf = 0,
    last = performance.now(),
    until = 0,
    accumulatedDistance = 0;
  function activePlayer() {
    switch (zoneDirector.currentModality) {
      case 'skate':
        return skateRace.player;
      case 'surf':
        return surfRace.player;
      case 'snowboard':
        return snowboardRace.player;
      default:
        return race.player;
    }
  }
  function activeControls() {
    switch (zoneDirector.currentModality) {
      case 'skate':
        return skateRace.player.controls;
      case 'surf':
        return surfRace.player.controls;
      case 'snowboard':
        return snowboardRace.player.controls;
      default:
        return race.player.controls;
    }
  }

  const seconds = (n: number) => n.toFixed(2).replace('.', ',') + ' s';
  const message = (msg: string, length = 1.1, kind: StampKind = '') => {
    flash.textContent = msg;
    flash.className = kind;
    until = activePlayer().time + length;
  };

  const signal = (event: Event) => {
    switch (event) {
      case 'wall':
        sfx.play('wall_run_start');
        sfx.play('wall_run_loop');
        break;
      case 'boost':
        if (trial?.charged && race.player.lastMove === 'Pouso no skate') {
          message('IMPULSO!', 0.72, 'is-qte');
        }
        sfx.play('flow_orb');
        platform?.haptics.trigger('success');
        break;
      case 'land':
        sfx.play('land');
        platform?.haptics.trigger('light');
        break;
      case 'train':
        sfx.play('train_pass');
        break;
      case 'overtake':
        message('NA FRENTE!', 1.0, 'is-qte');
        sfx.play('crowd');
        break;
      case 'finish':
        message(duel ? race.result.toUpperCase() + '! ' + seconds(Math.abs(race.margin))
          : '360 M · ' + seconds(race.player.finish), 1.8, 'is-cashin');
        sfx.play('district_portal');
        platform?.haptics.trigger('success');
        break;
      case 'stumble':
        sfx.play('stumble');
        platform?.haptics.trigger('warning');
        break;
      case 'death':
        sfx.stopAll();
        sfx.play('death');
        platform?.haptics.trigger('heavy');
        break;
      default:
        sfx.play(event);
    }
  };

  const skateSignal = (event: SkateSignalEvent) => {
    switch (event) {
      case 'jump':
        sfx.play('jump');
        break;
      case 'land':
        sfx.play('land');
        platform?.haptics.trigger('light');
        break;
      case 'grind':
        message('GRIND!', 0.9, 'is-beat');
        sfx.play('grind_loop');
        platform?.haptics.trigger('light');
        break;
      case 'manual':
        message(
          skateRace.player.manualKind === 'nose_manual' ? 'NOSE-MANUAL!' : 'MANUAL!',
          0.9,
          'is-beat',
        );
        sfx.play('trick');
        break;
      case 'revert':
        message('REVERT!', 0.85, 'is-beat');
        sfx.play('trick');
        break;
      case 'boost':
        sfx.play('flow_orb');
        platform?.haptics.trigger('success');
        break;
      case 'stumble':
        sfx.play('stumble');
        platform?.haptics.trigger('warning');
        break;
      case 'death':
        sfx.stopAll();
        sfx.play('death');
        platform?.haptics.trigger('heavy');
        break;
      default:
        break;
    }
  };

  const surfSignal = (event: SurfSignalEvent) => {
    switch (event) {
      case 'jump':
        sfx.play('jump');
        break;
      case 'land':
        sfx.play('land');
        platform?.haptics.trigger('light');
        break;
      case 'tube_start':
        message('TUBE RIDE!', 1.0, 'is-beat');
        sfx.play('flow_orb');
        platform?.haptics.trigger('light');
        break;
      case 'tube_pump':
        sfx.play('trick');
        break;
      case 'tube_exit':
        message('TUBE EXIT!', 0.9, 'is-cashin');
        sfx.play('rank_up');
        platform?.haptics.trigger('success');
        break;
      case 'boost':
        sfx.play('flow_orb');
        platform?.haptics.trigger('success');
        break;
      case 'stumble':
        sfx.play('stumble');
        platform?.haptics.trigger('warning');
        break;
      case 'death':
        sfx.stopAll();
        sfx.play('death');
        platform?.haptics.trigger('heavy');
        break;
      default:
        break;
    }
  };

  const snowboardSignal = (event: SnowboardSignalEvent) => {
    switch (event) {
      case 'jump':
        sfx.play('jump');
        break;
      case 'land':
        sfx.play('land');
        platform?.haptics.trigger('light');
        break;
      case 'tuck':
        message('TUCK!', 0.85, 'is-beat');
        sfx.play('trick');
        platform?.haptics.trigger('light');
        break;
      case 'grind':
        message('GRIND!', 0.9, 'is-beat');
        sfx.play('grind_loop');
        platform?.haptics.trigger('light');
        break;
      case 'slalom':
        message('EDGE CARVE!', 0.85, 'is-beat');
        sfx.play('trick');
        platform?.haptics.trigger('light');
        break;
      case 'boost':
        sfx.play('flow_orb');
        platform?.haptics.trigger('success');
        break;
      case 'stumble':
        sfx.play('stumble');
        platform?.haptics.trigger('warning');
        break;
      case 'death':
        sfx.stopAll();
        sfx.play('death');
        platform?.haptics.trigger('heavy');
        break;
      default:
        break;
    }
  };

  const race = new AraraRace(42, duel, signal, trial);
  race.player.steppedAnimEnabled = steppedEnabled;
  const bus = race.player.eventBus;
  const skateRace = new SkateRace(42, skateSignal, bus);
  skateRace.player.steppedAnimEnabled = steppedEnabled;
  const surfRace = new SurfRace(42, surfSignal, bus);
  surfRace.player.steppedAnimEnabled = steppedEnabled;
  const snowboardRace = new SnowboardRace(42, snowboardSignal, bus);
  snowboardRace.player.steppedAnimEnabled = steppedEnabled;
  const zoneDirector = new ZoneDirector({
    enabledModalities: ['parkour', 'skate', 'surf', 'snowboard'],
    zoneDurationSec: 60,
    prewarmLeadSec: 15,
    eventBus: bus,
    combo: race.player.combo,
  });
  const music = new AdaptiveMusicMixer({
    bpm: DEFAULT_MUSIC_BPM,
    initialModality: 'parkour',
    muted: !audio.checked,
  });
  scene.setSteppedAnimation(steppedEnabled);

  let lostThisStep = 0;
  const unsubEvents = [
    bus.on('combo:trick', (ev) => {
      report?.current?.trick(ev.trickName, accumulatedDistance + activePlayer().distance);
      if (ev.onBeat) message('NO RITMO +25%', 0.65, 'is-beat');
      sfx.play(ev.onBeat ? 'on_beat' : 'trick');
      platform?.haptics.trigger('light');
    }),
    bus.on('combo:cash_in', (ev) => {
      if (ev.bankedFlow > 0) {
        results.bank(ev.chainCount, ev.bankedFlow);
        message('+' + ev.bankedFlow + ' FLOW!', 1.05, 'is-cashin');
        sfx.play('rank_up');
        platform?.haptics.trigger('success');
      }
    }),
    bus.on('combo:bail', (ev) => {
      lostThisStep = ev.lostPendingFlow;
      message(lostThisStep ? 'COMBO −' + lostThisStep : 'TROPEÇO!', 0.85, 'is-bail');
    }),
    bus.on('player:stumble', (ev) => {
      report?.current?.stumble(ev.obstacleKind, accumulatedDistance + activePlayer().distance);
      if (!lostThisStep && zoneDirector.currentModality === 'parkour') {
        message(trial ? 'TROPEÇO!' : stumbleCue(ev.obstacleKind), 0.8, 'is-bail');
      }
    }),
    bus.on('qte:start', () => {
      sfx.play('ui_tap');
      platform?.haptics.trigger('selection');
    }),
    bus.on('qte:resolve', (ev) => {
      if (ev.outcome === 'hit') {
        message(ev.trickName.toUpperCase() + '!', 0.85, 'is-qte');
        platform?.haptics.trigger('success');
      }
    }),
    bus.on('transition:prepare', (ev) => {
      scene.prewarmZone(ev.toModality, race.seed);
    }),
    bus.on('transition:complete', (ev) => {
      sfx.stopLoop('grind_loop');
      sfx.stopLoop('wall_run_loop');
      const prevPlayer =
        ev.fromModality === 'skate'
          ? skateRace.player
          : ev.fromModality === 'surf'
            ? surfRace.player
            : ev.fromModality === 'snowboard'
              ? snowboardRace.player
              : race.player;
      accumulatedDistance += prevPlayer.distance;

      if (ev.toModality === 'skate') {
        zoneDirector.applyCarryOverToSkate(skateRace.player, prevPlayer.combo);
        skateRace.player.coins = prevPlayer.coins;
        skateRace.player.time = prevPlayer.time;
        skateRace.player.steppedAnimEnabled = steppedEnabled;
        skateRace.player.reducedMotion = reduced.checked;
        if (ev.perfect) {
          skateRace.player.hitStopLeft = zoneDirector.lastOutcome.hitStopSec;
          message(`CRASH! +${zoneDirector.lastOutcome.bonusFlow} FLOW`, 1.25, 'is-qte');
          sfx.play('district_portal');
          sfx.play('on_beat');
        } else {
          message('SKATE! ORLA URBANA', 1.0, 'is-cashin');
          sfx.play('district_portal');
        }
        scene.triggerCrashBillboard();
        music.setActiveModality('skate', true);
        zoneDirector.attachComboChain(skateRace.player.combo);
      } else if (ev.toModality === 'surf') {
        zoneDirector.applyCarryOverToSurf(surfRace.player, prevPlayer.combo);
        surfRace.player.coins = prevPlayer.coins;
        surfRace.player.time = prevPlayer.time;
        surfRace.player.steppedAnimEnabled = steppedEnabled;
        surfRace.player.reducedMotion = reduced.checked;
        if (ev.perfect) {
          surfRace.player.hitStopLeft = zoneDirector.lastOutcome.hitStopSec;
          message(`SPLASH! +${zoneDirector.lastOutcome.bonusFlow} FLOW`, 1.25, 'is-qte');
          sfx.play('district_portal');
          sfx.play('on_beat');
        } else {
          message('SURF! ARREBENTAÇÃO', 1.0, 'is-cashin');
          sfx.play('district_portal');
        }
        scene.triggerSplash();
        music.setActiveModality('surf', true);
        zoneDirector.attachComboChain(surfRace.player.combo);
      } else if (ev.toModality === 'snowboard') {
        zoneDirector.applyCarryOverToSnowboard(snowboardRace.player, prevPlayer.combo);
        snowboardRace.player.coins = prevPlayer.coins;
        snowboardRace.player.time = prevPlayer.time;
        snowboardRace.player.steppedAnimEnabled = steppedEnabled;
        snowboardRace.player.reducedMotion = reduced.checked;
        if (ev.perfect) {
          snowboardRace.player.hitStopLeft = zoneDirector.lastOutcome.hitStopSec;
          message(`FREEZE! +${zoneDirector.lastOutcome.bonusFlow} FLOW`, 1.25, 'is-qte');
          sfx.play('district_portal');
          sfx.play('on_beat');
        } else {
          message('SNOWBOARD! MONTANHA', 1.0, 'is-cashin');
          sfx.play('district_portal');
        }
        scene.triggerFreeze();
        music.setActiveModality('snowboard', true);
        zoneDirector.attachComboChain(snowboardRace.player.combo);
      } else if (ev.toModality === 'parkour') {
        zoneDirector.applyCarryOverToParkour(race.player, prevPlayer.combo);
        race.player.coins = prevPlayer.coins;
        race.player.time = prevPlayer.time;
        race.player.steppedAnimEnabled = steppedEnabled;
        race.player.reducedMotion = reduced.checked;
        race.player.overdriveLeft = Math.max(race.player.overdriveLeft, ev.invulnSec);
        if (ev.perfect) {
          race.player.hitStopLeft = zoneDirector.lastOutcome.hitStopSec;
          message(`DROP! +${zoneDirector.lastOutcome.bonusFlow} FLOW`, 1.25, 'is-qte');
          sfx.play('district_portal');
          sfx.play('on_beat');
        } else {
          message('DROP! PARKOUR TELHADOS', 1.1, 'is-qte');
          sfx.play('district_portal');
        }
        scene.resetCrashBillboard();
        scene.triggerDrop();
        music.setActiveModality('parkour', true);
        zoneDirector.attachComboChain(race.player.combo);
      }
      oldModality = '';
      oldLastMove = '';
    }),
    bus.on('overdrive:start', () => {
      message('OVERDRIVE!', 1.4, 'is-overdrive');
      sfx.play('district_portal');
      platform?.haptics.trigger('heavy');
    }),
    bus.on('player:near_miss', (ev) => {
      message(`RASPÃO +${ev.bonusPoints}`, 0.75, 'is-beat');
      sfx.play('near_miss');
    }),
    bus.on('collectible:pickup', (ev) => {
      sfx.play(ev.kind === 'flow_orb' ? 'flow_orb' : 'coin');
    }),
    bus.on('style:rank_change', (ev) => {
      if (rankOrder(ev.newRank) > rankOrder(ev.previousRank)) {
        sfx.play('rank_up');
      }
    }),
  ];

  function show(next: Screen) {
    const a = activePlayer();
    const prior = screen;
    if (next === 'settings' || next === 'help') from = screen;
    screen = next;
    if (report?.trace && prior === 'playing') recordTouch('cancel', performance.now());
    report?.show(next, debugApi.getSnapshot);
    input.cancel(activeControls(), a.x);
    race.player.clearInput();
    skateRace.player.controls.reset(skateRace.player.x);
    surfRace.player.controls.reset(surfRace.player.x);
    snowboardRace.player.controls.reset(snowboardRace.player.x);
    const playing = next === 'playing',
      paused = next === 'paused',
      over = next === 'gameover';
    get('.cover').hidden = next !== 'title';
    // Atrás da capa opaca, o navegador rasteriza também os glifos e os
    // marcadores da primeira vista. Os controles só ficam ativos na corrida.
    hud.hidden = !playing && next !== 'title';
    hud.inert = !playing;
    canvas.inert = !playing;
    get('.shade').hidden = playing || next === 'title';
    get('#prefs').hidden = next !== 'settings';
    get('#instructions').hidden = next !== 'help';
    get('#results').hidden = !paused && !over;
    get('#resume').hidden = !paused;
    get('#restart').hidden = get('#home').hidden = !paused && !over;
    get('#options').hidden = !paused;
    get('#close').hidden = over;
    get('h2').textContent = paused
      ? 'PAUSA'
      : over
        ? 'FIM DE CORRIDA'
        : next === 'settings'
          ? 'AJUSTES'
          : 'COMO JOGAR';
    const sheet = get('.sheet');
    sheet.dataset.screen = next;
    sheet.scrollTop = 0;
    get('.sheet-links').hidden = !over && !paused;
    get('#restart span').textContent = paused ? 'REINICIAR' : 'DE NOVO';
    get('#rules').textContent = duel
      ? 'Passe pelo arco de 360 m antes da rival. A corrida continua depois do duelo.'
      : 'Corra sem rival e explore os telhados para superar seu recorde.';

    if (paused || over) {
      const meters = Math.floor(accumulatedDistance + a.distance);
      const previous = results.previousBest;
      const reached = trial?.finished;
      if (reached) get('h2').textContent = 'CHEGADA';
      get('#run-distance').textContent = (trial ? Math.min(meters, LINE_END) : meters) + ' m';
      get('#comparison-label').textContent = trial ? 'Tempo' : paused ? 'Recorde' : 'Recorde anterior';
      get('#comparison').textContent = trial ? seconds(trial.elapsed) : previous ? previous + ' m' : '—';
      get('#run-flow').textContent = String(Math.floor(a.combo.flowScore));
      get('#run-combo').textContent = results.bestLinks
        ? results.bestLinks + (results.bestLinks === 1 ? ' elo' : ' elos')
        : '—';
      const grind = trial?.grindMeters ?? 0;
      get('#extra-label').textContent = grind > 0 ? 'Grind' : 'Fichas';
      get('#run-extra').textContent = grind > 0
        ? grind.toFixed(1).replace('.', ',') + ' m'
        : String(a.coins);

      const comparison = over && !trial ? formatQuaseRecordMessage(meters, previous) : '';
      get('#quase').hidden = !comparison;
      get('#quase span').textContent = comparison;
      get('#quase').dataset.better = meters > previous ? 'yes' : 'no';
      const official = !trial && race.result;
      get('#duel-result').hidden = !official;
      if (official) {
        get('#duel-result').textContent =
          race.result + ' · ' + seconds(race.player.finish) +
          (race.duel ? ' · Diferença de ' + seconds(Math.abs(race.margin)) : '');
      }
      get('#outcome').hidden = !over || !!reached;
      if (over && !reached) {
        const detail = a.deathCause && zoneDirector.currentModality === 'parkour'
          ? parkourFall(a.deathCause)
          : formatDeathSummary(a.deathCause);
        get('#summary').textContent = detail.reasonPtBr;
        get('#death-tip').textContent = detail.tipPtBr;
      }
    }
    if (playing) {
      if (zoneDirector.currentModality === 'parkour' && race.player.motion === 'wall') {
        sfx.play('wall_run_loop');
      }
      if (a.motion === 'grind') sfx.play('grind_loop');
      music.setPaused(false);
      loop.reset();
      last = performance.now();
      scheduleFrame();
      canvas.focus({ preventScroll: true });
    } else {
      if (!over) sfx.stopAll();
      music.setPaused(true);
      if (next !== prior) {
        const focus = paused ? '#resume' : over ? '#restart'
          : next === 'title' ? '#start' : '#close';
        get(focus).focus({ preventScroll: true });
      }
    }
  }

  function start(seed = Math.floor(Math.random() * 0x100000000)) {
    warmupFrames = 0;
    const startTime = report ? performance.now() : 0;
    report?.start(startTime, seed, trial ? 'm0b' : duel ? 'duel' : 'solo', quality.value,
      canvas.clientWidth, canvas.clientHeight, steppedEnabled, reduced.checked);
    prepareSound();
    sfx.stopAll();
    sfx.play('ui_tap');
    results.start();
    race.reset(seed, duel);
    skateRace.reset(seed);
    surfRace.reset(seed);
    snowboardRace.reset(seed);
    zoneDirector.reset();
    zoneDirector.attachComboChain(race.player.combo);
    accumulatedDistance = 0;
    race.player.steppedAnimEnabled = steppedEnabled;
    race.player.reducedMotion = reduced.checked;
    skateRace.player.steppedAnimEnabled = steppedEnabled;
    skateRace.player.reducedMotion = reduced.checked;
    surfRace.player.steppedAnimEnabled = steppedEnabled;
    surfRace.player.reducedMotion = reduced.checked;
    snowboardRace.player.steppedAnimEnabled = steppedEnabled;
    snowboardRace.player.reducedMotion = reduced.checked;
    music.stop();
    music.setActiveModality('parkour', false);
    music.setComboIntensity(0);
    music.setMuted(!audio.checked);
    music.start();
    until = 0;
    oldMeter = -1;
    oldSpeed = -1;
    oldLead = -999;
    oldHint = '';
    oldFlow = -1;
    oldPending = -1;
    oldCoins = -1;
    oldRank = '';
    oldMult = -1;
    oldTrick = '';
    oldModality = '';
    oldOverdrive = '';
    oldLastMove = '';
    oldQteLabel = '';
    oldBeat = oldArc = -1;
    hint.textContent = '';
    qtePrompt.hidden = true;
    comboPill.hidden = true;
    flash.textContent = '';
    flash.className = '';
    scene.reset();
    scene.setSteppedAnimation(steppedEnabled);
    show('playing');
    draw();
    if (report?.current) report.current.firstDrawCpuMs = performance.now() - startTime;
  }

  function pause() {
    if (screen === 'playing') show('paused');
  }
  function back() {
    if (screen === 'paused') show('playing');
    else if (screen === 'settings' || screen === 'help') show(from);
    else pause();
  }
  function sound(unlock = true) {
    sfx.setMuted(!audio.checked);
    music.setMuted(!audio.checked);
    get('#sound').innerHTML = icon(audio.checked ? 'sound' : 'mute');
    get('#sound').setAttribute('aria-pressed', String(audio.checked));
    if (unlock && audio.checked) {
      void sfx.unlock();
      void music.initialize();
      sfx.play('ui_tap');
    }
  }

  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const applyMotion = () => {
    reduced.checked = preferences.reduced ?? systemMotion.matches;
    root.classList.toggle('reduced', reduced.checked);
    scene.reduced =
      race.player.reducedMotion =
      skateRace.player.reducedMotion =
      surfRace.player.reducedMotion =
      snowboardRace.player.reducedMotion =
        reduced.checked;
  };
  const applySteps = () => {
    steppedEnabled = stepped.checked;
    race.player.steppedAnimEnabled = steppedEnabled;
    skateRace.player.steppedAnimEnabled = steppedEnabled;
    surfRace.player.steppedAnimEnabled = steppedEnabled;
    snowboardRace.player.steppedAnimEnabled = steppedEnabled;
    scene.setSteppedAnimation(steppedEnabled);
  };
  const applyQuality = () => {
    if (quality.value === 'auto') scene.quality.setAutoEnabled(true);
    else scene.quality.setManualTier(quality.value as PerformanceTier);
  };
  const changeSound = () => {
    preferences.audio = audio.checked;
    sound();
    savePreferences(store, preferences);
  };
  audio.checked = preferences.audio;
  buzz.checked = preferences.buzz;
  stepped.checked = preferences.stepped;
  quality.value = preferences.quality;
  applyMotion();
  applySteps();
  applyQuality();
  sound(false);
  reduced.onchange = () => {
    preferences.reduced = reduced.checked;
    applyMotion();
    savePreferences(store, preferences);
  };
  stepped.onchange = () => {
    preferences.stepped = stepped.checked;
    applySteps();
    savePreferences(store, preferences);
  };
  audio.onchange = changeSound;
  buzz.onchange = () => {
    preferences.buzz = buzz.checked;
    platform?.haptics.setEnabled(buzz.checked);
    savePreferences(store, preferences);
  };
  quality.onchange = () => {
    preferences.quality = quality.value as QualitySelection;
    applyQuality();
    savePreferences(store, preferences);
    draw();
  };
  get('#sound').onclick = () => {
    audio.checked = !audio.checked;
    changeSound();
  };
  get('#pause').onclick = pause;
  get('#resume').onclick = get('#close').onclick = back;
  get('#home').onclick = () => show('title');
  get('#gear').onclick = get('#options').onclick = () => show('settings');
  get('#help').onclick = () => show('help');
  function prepareSound() {
    if (!audio.checked) return;
    void sfx.unlock();
    void music.initialize();
  }
  get('#start').onpointerdown = prepareSound;
  get('#start').onclick = () => start();
  get('#restart').onclick = () => start(race.seed);
  qtePrompt.onclick = (event) => {
    // Teclado e tecnologia assistiva ativam o botão sem um ponteiro.
    if (screen !== 'playing' || event.detail !== 0) return;
    if (zoneDirector.phase === 'transition_qte' && zoneDirector.qte.active) {
      zoneDirector.submitQteGesture(
        zoneDirector.qte.promptGesture ?? 'swipe_down',
        activePlayer().onBeat,
      );
      draw();
      return;
    }
    if (zoneDirector.currentModality === 'parkour') {
      if (race.player.qte.active) {
        race.player.submitQteGesture(race.player.qte.promptGesture ?? 'tap');
        draw();
      }
    } else {
      const ap = activePlayer();
      if (ap.qte.active) {
        ap.qte.submitGesture(ap.qte.promptGesture ?? 'tap', ap.combo, ap.onBeat);
        draw();
      }
    }
  };
  for (const mode of ['duel', 'solo']) {
    get('#' + mode).onclick = () => {
      duel = mode === 'duel';
      get('#duel').setAttribute('aria-pressed', String(duel));
      get('#solo').setAttribute('aria-pressed', String(!duel));
    };
  }

  function recordTouch(
    phase: 'down' | 'move' | 'hold' | 'up' | 'cancel', point: PointerEvent | number,
    tap: GestureType | '' = '',
  ) {
    if (!report?.trace || !report.current) return;
    const a = activePlayer();
    report.trace.record(phase, point, report.current.number, report.current.ticks,
      a.x, accumulatedDistance + a.distance, activeControls(), tap,
      phase === 'down' ? canvas.clientWidth : 0, phase === 'down' ? canvas.clientHeight : 0);
  }

  let pressedPrompt = '';
  const beginTouch = (e: PointerEvent) => {
    if (
      screen === 'playing' &&
      input.down(
        e.pointerId,
        e.clientX,
        e.clientY,
        canvas.clientWidth,
        e.timeStamp,
        activePlayer().x,
      )
    ) {
      pressedPrompt = e.currentTarget === qtePrompt ? oldQteLabel : '';
      if (report?.trace) recordTouch('down', e);
      canvas.setPointerCapture(e.pointerId);
    }
  };
  canvas.onpointerdown = qtePrompt.onpointerdown = beginTouch;
  canvas.onpointermove = (e) => {
    input.move(e.pointerId, e.clientX, e.clientY, e.timeStamp, activeControls());
    if (report?.trace) recordTouch('move', e);
  };
  canvas.onpointerup = (e) => {
    input.move(e.pointerId, e.clientX, e.clientY, e.timeStamp, activeControls());
    const qte = zoneDirector.phase === 'transition_qte' ? zoneDirector.qte : activePlayer().qte;
    const tap = !pressedPrompt ? 'tap'
      : qte.active && qte.label === pressedPrompt ? qte.promptGesture ?? 'tap' : '';
    input.up(e.pointerId, e.timeStamp, activeControls(), tap);
    if (report?.trace) recordTouch('up', e, tap);
  };
  // Uma interrupção do sistema pode tirar a captura sem enviar pointerup.
  // Após um pointerup normal, up() já liberou o id e não cancela a manobra.
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    if (input.up(e.pointerId)) {
      if (report?.trace) recordTouch('cancel', e);
      input.cancel(activeControls(), activePlayer().x);
      race.player.clearInput();
      skateRace.player.controls.reset(skateRace.player.x);
      surfRace.player.controls.reset(surfRace.player.x);
      snowboardRace.player.controls.reset(snowboardRace.player.x);
    }
  };

  const handlers = new AbortController();
  const opts = { signal: handlers.signal };
  systemMotion.addEventListener('change', applyMotion, opts);
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.target instanceof Element && e.target.closest('#local-report')) return;
      if (e.repeat || (e.code === 'Space' && e.target instanceof HTMLButtonElement)) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        back();
        return;
      }
      if (
        (e.code === 'Space' || e.code === 'Enter') &&
        (screen === 'title' || screen === 'gameover') &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        start(screen === 'gameover' ? race.seed : undefined);
        return;
      }
      if (
        screen === 'playing' &&
        [
          'KeyA',
          'KeyD',
          'KeyW',
          'KeyS',
          'KeyE',
          'KeyF',
          'ShiftLeft',
          'ShiftRight',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'Space',
        ].includes(e.code)
      ) {
        e.preventDefault();
        input.key(e.code, true, activeControls());
      }
    },
    opts,
  );
  window.addEventListener('keyup', (e) => input.key(e.code, false, activeControls()), opts);
  window.addEventListener(
    'resize',
    () => {
      scene.resize();
      draw();
    },
    opts,
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) pause();
      else scheduleFrame();
    },
    opts,
  );
  window.addEventListener('blur', pause, opts);

  void initMobilePlatform({
    onPause: pause,
    onResume: () => {
      last = performance.now();
    },
  })
    .then((bridge) => {
      if (disposed) bridge.dispose();
      else {
        platform = bridge;
        bridge.haptics.setEnabled(buzz.checked);
      }
    })
    .catch(() => {
      /* web sem plugins nativos */
    });

  let oldMeter = -1,
    oldSpeed = -1,
    oldLead = -999,
    oldHint = '',
    oldFlow = -1,
    oldPending = -1,
    oldCoins = -1,
    oldRank = '',
    oldMult = -1,
    oldTrick = '',
    oldModality = '',
    oldOverdrive = '',
    oldLastMove = '',
    oldQteLabel = '',
    oldBeat = -1,
    oldArc = -1;

  function draw() {
    const modality = zoneDirector.currentModality;
    const ap = activePlayer();
    const totalDist = accumulatedDistance + ap.distance;
    const gap = race.player.distance - race.rival.distance;
    const compete = modality === 'parkour' && race.duel && !race.result;
    const transitionQte = zoneDirector.phase === 'transition_qte' && zoneDirector.qte.active;
    const overdriveActive =
      ('overdriveLeft' in ap && ap.overdriveLeft > 0) || zoneDirector.isOverdriveActive;
    const overdriveExpiring =
      (modality === 'surf' && surfRace.player.overdriveExpiring) ||
      (modality === 'snowboard' && snowboardRace.player.overdriveExpiring) ||
      (modality === 'parkour' &&
        race.player.overdriveLeft > 0 &&
        race.player.overdriveLeft <= 1.2) ||
      zoneDirector.isOverdriveExpiring;
    const overdriveState = overdriveExpiring ? 'expiring' : overdriveActive ? 'active' : 'none';

    scene.render(
      race,
      skateRace,
      modality,
      transitionQte,
      surfRace,
      snowboardRace,
      overdriveActive,
    );
    if (!warmupFrames) scene.markFirstFrame();

    const sport = trial?.onBoard ? 'skate' : modality;
    if (oldModality !== sport) {
      oldModality = sport;
      hud.dataset.zone = sport;
      zonePill.dataset.zone = sport;
      zonePill.textContent =
        sport === 'skate'
          ? 'SKATE'
          : modality === 'surf'
            ? 'SURF'
            : modality === 'snowboard'
              ? 'SNOWBOARD'
              : 'PARKOUR';
    }
    if (oldOverdrive !== overdriveState) {
      oldOverdrive = overdriveState;
      hud.dataset.overdrive = overdriveState;
    }

    const m = Math.floor(totalDist),
      kmh = Math.round(ap.speed * 3.6);
    if (m !== oldMeter) {
      oldMeter = m;
      if (trial) {
        meters.textContent = Math.min(m, LINE_END) + ' m / ' + LINE_END;
        fill.style.transform = 'scaleX(' + Math.min(1, m / LINE_END) + ')';
      } else if (modality === 'skate') {
        meters.textContent = m + ' m';
        fill.style.transform =
          'scaleX(' + (skateRace.player.local % SKATE_LENGTH) / SKATE_LENGTH + ')';
      } else if (modality === 'surf') {
        meters.textContent = m + ' m';
        fill.style.transform =
          'scaleX(' + (surfRace.player.local % SURF_LENGTH) / SURF_LENGTH + ')';
      } else if (modality === 'snowboard') {
        meters.textContent = m + ' m';
        fill.style.transform =
          'scaleX(' + (snowboardRace.player.local % SNOWBOARD_LENGTH) / SNOWBOARD_LENGTH + ')';
      } else {
        meters.textContent = m + ' m' + (totalDist < LENGTH ? ' / 360' : '');
        fill.style.transform = 'scaleX(' + (m % LENGTH) / LENGTH + ')';
      }
      opponent.hidden = !compete;
      if (compete) opponent.style.left = clamp((race.rival.distance / LENGTH) * 100, 0, 100) + '%';
    }
    if (kmh !== oldSpeed) {
      oldSpeed = kmh;
      speed.textContent = kmh + ' km/h';
    }
    const delta = compete ? Math.round(gap * 10) : Infinity;
    if (oldLead !== delta) {
      oldLead = delta;
      if (trial) place.innerHTML = icon('bolt');
      else place.textContent = compete ? (delta < 0 ? '2' : '1') : '∞';
      outof.hidden = !compete;
      lead.textContent = compete
        ? (delta > 0 ? '+' : '') + (delta / 10).toFixed(1).replace('.', ',') + ' m'
        : '';
    }

    // Combo HUD & Style Rank
    const snap = ap.getSnapshot();
    const beat = reduced.checked || !snap.comboCount ? 0 : Math.round(16 * clamp(1 - snap.beatPhase * 2.5, 0, 1));
    if (oldBeat !== beat) {
      oldBeat = beat;
      rankBadge.style.setProperty('--beat', BEAT[beat]!);
    }

    if (snap.styleRank !== oldRank || snap.comboMultiplier !== oldMult) {
      oldRank = snap.styleRank;
      oldMult = snap.comboMultiplier;
      rankBadge.dataset.rank = snap.styleRank;
      rankLetter.textContent = snap.styleRank;
      rankMult.textContent = '×' + snap.comboMultiplier;
    }

    const pending = Math.floor(snap.pendingFlow);
    if (pending !== oldPending || snap.lastTrickName !== oldTrick) {
      oldPending = pending;
      oldTrick = snap.lastTrickName;
      comboPill.hidden = pending <= 0 && snap.comboCount <= 0;
      if (!comboPill.hidden) {
        comboTrick.textContent = snap.lastTrickName || 'CADEIA';
        comboPending.textContent = '+' + pending;
      }
    }

    const flowInt = Math.floor(snap.flowScore);
    if (flowInt !== oldFlow) {
      oldFlow = flowInt;
      flowTotal.textContent = flowInt + ' FLOW';
    }
    if (snap.coins !== oldCoins) {
      oldCoins = snap.coins;
      coinsTotal.textContent = String(snap.coins);
    }

    // Diegetic QTE Prompt Overlay (suporta tanto QTE de transição quanto setpiece local)
    const activeQte = transitionQte ? zoneDirector.qte : ap.qte;
    const nextLabel = activeQte.active ? activeQte.label : '';
    if (nextLabel !== oldQteLabel) {
      oldQteLabel = nextLabel;
      qtePrompt.hidden = !activeQte.active;
      if (activeQte.active) {
        const prompt = formatQteGesturePrompt(activeQte.promptGesture);
        qteGlyph.textContent = prompt.glyph;
        qteLabel.textContent = activeQte.label;
        qteHint.textContent = prompt.hint;
      }
    }
    if (activeQte.active) {
      const ratio =
        activeQte.durationSec > 0 ? clamp(activeQte.timeRemainingSec / activeQte.durationSec, 0, 1) : 0;
      const arc = Math.round(100 * (1 - ratio));
      if (arc !== oldArc) {
        oldArc = arc;
        qteArc.style.strokeDashoffset = QTE_ARC[arc]!;
      }
    }

    const h = activeQte.active || trial
      ? ''
      : guidance(race, skateRace, surfRace, snowboardRace, modality);
    if (oldHint !== h) {
      oldHint = h;
      hint.textContent = h;
    }
    if (until > 0 && ap.time >= until) {
      until = 0;
      flash.textContent = '';
      flash.className = '';
    }
  }

  function steps(n: number) {
    for (let i = 0; i < n && screen === 'playing'; i++) {
      if (report?.current) report.current.ticks++;
      lostThisStep = 0;
      let ap = activePlayer();
      const wasGrinding = ap.motion === 'grind';
      const ctrl = activeControls();
      music.setComboIntensity(clamp(ap.combo.chainCount / 8, 0, 1));
      music.update(FIXED_TIMESTEP_SEC);
      ap.beatPhase = music.getBeatPhase();
      ap.onBeat = music.isOnBeat();

      let resolvedTransitionThisTick = false;
      if (zoneDirector.phase === 'transition_qte' && zoneDirector.qte.active && ctrl.gesture) {
        const g = ctrl.gesture;
        ctrl.gesture = '';
        ctrl.action = '';
        const res = zoneDirector.submitQteGesture(g, ap.onBeat);
        resolvedTransitionThisTick = res.resolved;
        ap = activePlayer();
        ap.beatPhase = music.getBeatPhase();
        ap.onBeat = music.isOnBeat();
      }

      if (zoneDirector.currentModality === 'skate') {
        skateRace.step();
      } else if (zoneDirector.currentModality === 'surf') {
        surfRace.step();
      } else if (zoneDirector.currentModality === 'snowboard') {
        snowboardRace.step();
      } else {
        const onWall = race.player.motion === 'wall';
        const boarded = trial?.onBoard;
        race.step();
        if (report?.current) {
          const a = race.player;
          if (a.distance > 53 && a.distance < 100) {
            if (a.y < -2.13) report.current.route = 'net';
            else if (a.motion === 'wall') report.current.route = 'mural';
            else if (!report.current.route && a.distance >= 70 && a.x < 0.5) report.current.route = 'market';
          }
        }
        if (trial && !boarded && trial.onBoard) {
          music.setActiveModality('skate', true);
          sfx.play('trick');
          message('SKATE!', 0.46, 'is-qte');
        }
        if (!wasGrinding && race.player.motion === 'grind') sfx.play('grind_loop');
        if (trial?.finished) {
          sfx.stopAll();
          sfx.play('district_portal');
          show('gameover');
          break;
        }
        if (onWall && race.player.motion !== 'wall') sfx.stopLoop('wall_run_loop');
      }

      ap = activePlayer();
      if (wasGrinding && ap.motion !== 'grind') sfx.stopLoop('grind_loop');
      if (
        zoneDirector.currentModality === 'snowboard' &&
        ap.lastMove === 'Edge Carve' &&
        oldLastMove !== 'Edge Carve'
      ) {
        message('EDGE CARVE!', 0.75, 'is-beat');
      }
      oldLastMove = ap.lastMove;

      if (ap.cause) {
        if (!trial) results.finish(accumulatedDistance + ap.distance);
        show('gameover');
        break;
      }

      if (!trial && !resolvedTransitionThisTick) {
        zoneDirector.update(
          FIXED_TIMESTEP_SEC,
          ap.speed * FIXED_TIMESTEP_SEC,
          ap.speed,
          ap.combo,
          ap.onBeat,
        );
      }
    }
  }

  function scheduleFrame() {
    if (!raf && !disposed && !document.hidden && (warmupFrames || (screen === 'playing' && !frozen))) {
      raf = requestAnimationFrame(animate);
    }
  }

  function animate(now: number) {
    raf = 0;
    const dt = (now - last) * 0.001;
    last = now;
    // A vista atrás da capa prepara as texturas, materiais e os passes
    // do preset real. Nunca movimenta a simulação, a música ou o relógio da corrida.
    if (warmupFrames && !document.hidden && scene.assetsReadyMs) {
      if (--warmupFrames) draw();
      else {
        scene.prepareDirect();
        scene.markFirstFrame();
      }
    }
    if (screen === 'playing' && !frozen) {
      if (input.pollHold(now, activeControls()) && report?.trace) recordTouch('hold', now);
      scene.sample(dt);
      steps(loop.advance(dt).steps);
      draw();
      report?.frame(now, scene.getMetrics(false));
    }
    scheduleFrame();
  }

  const debugApi: FlowstateDebugApi = {
    startRun: start,
    freeze: (v: boolean) => {
      if (v === frozen) return;
      report?.perf.cut();
      frozen = v;
      if (!v) {
        last = performance.now();
        scheduleFrame();
      }
    },
    stepSimulation: (n = 1) => {
      steps(Math.max(0, Math.floor(n)));
      draw();
    },
    getState: () => screen,
    getMetrics: () => scene.getMetrics(),
    getGraphicsInfo: () => scene.getGraphicsInfo(),
    getSceneInfo: () => scene.getSceneInfo(),
    getColdStartMs: () => scene.getMetrics().coldStartMs,
    setQuality: (selection: QualitySelection) => {
      quality.value = selection;
      if (selection === 'auto') scene.quality.setAutoEnabled(true);
      else scene.quality.setManualTier(selection);
      draw();
    },
    setQualityTier: (v: PerformanceTier) => {
      quality.value = v;
      scene.quality.setManualTier(v);
      draw();
    },
    setSteppedAnimation: (enabled: boolean) => {
      steppedEnabled = enabled;
      stepped.checked = enabled;
      race.player.steppedAnimEnabled = enabled;
      skateRace.player.steppedAnimEnabled = enabled;
      surfRace.player.steppedAnimEnabled = enabled;
      snowboardRace.player.steppedAnimEnabled = enabled;
      scene.setSteppedAnimation(enabled);
      draw();
    },
    setCameraDebugPose: (pose: DebugPose | null) => {
      scene.debugPose = pose;
      draw();
    },
    triggerGesture: (name: GestureType | string) => {
      const c = activeControls();
      if (name === 'swipe_up') {
        c.action = 'jump';
        c.gesture = 'swipe_up';
      } else if (name === 'swipe_down') {
        c.action = 'slide';
        c.gesture = 'swipe_down';
      } else if (name === 'swipe_left') {
        c.target = -4;
        c.gesture = 'swipe_left';
      } else if (name === 'swipe_right') {
        c.target = 4;
        c.gesture = 'swipe_right';
      } else if (name === 'tap') {
        c.gesture = 'tap';
      } else if (name === 'double_tap') {
        c.gesture = 'double_tap';
      } else if (name === 'hold_start') {
        c.holding = true;
        c.gesture = 'hold_start';
      } else if (name === 'hold_end') {
        c.holding = false;
        c.gesture = 'hold_end';
      }
    },
    triggerQte: (qteId = 'mural_exit') => {
      const preset = QTE_PRESETS[qteId as keyof typeof QTE_PRESETS] ?? QTE_PRESETS.mural_exit;
      const triggered = activePlayer().qte.trigger(preset);
      draw();
      return triggered;
    },
    triggerZoneTransition: (target = 'skate') => {
      if (trial) return false;
      const targetModality: ModalityId | null =
        target === 'parkour' || target === 'DROP!'
          ? 'parkour'
          : target === 'skate' || target === 'CRASH!'
            ? 'skate'
            : target === 'surf' || target === 'SPLASH!'
              ? 'surf'
              : target === 'snowboard' || target === 'FREEZE!'
                ? 'snowboard'
                : null;
      if (targetModality === null) {
        const valid: TransitionOnomatopoeia =
          target === 'SPLASH!' || target === 'FREEZE!' || target === 'DROP!'
            ? target
            : 'CRASH!';
        const triggered = activePlayer().qte.trigger(getTransitionQtePreset(valid));
        draw();
        return triggered;
      }
      if (zoneDirector.currentModality === targetModality) {
        return false;
      }
      // Se o alvo não for a próxima zona imediata no ciclo, avança intermediárias limpas.
      let guard = 0;
      while (zoneDirector.nextModality !== targetModality && guard < 3) {
        guard += 1;
        const cur = activePlayer();
        scene.prewarmZone(zoneDirector.nextModality, race.seed);
        if (zoneDirector.triggerTransition(cur.speed, cur.combo)) {
          zoneDirector.submitQteGesture(zoneDirector.qte.promptGesture ?? 'swipe_down', false);
        }
      }
      scene.prewarmZone(targetModality, race.seed);
      const ap = activePlayer();
      const triggered = zoneDirector.triggerTransition(ap.speed, ap.combo);
      draw();
      return triggered;
    },
    forceState: (v: Screen, options?: { reason?: DeathCauseCode }) => {
      if (v === 'gameover') {
        const ap = activePlayer();
        if (!ap.cause) {
          const reason = options?.reason ?? 'frontal_collision';
          const text =
            reason === 'gap_fall'
              ? 'Queda entre os telhados'
              : reason === 'overhead_collision'
                ? 'Deslize sob o cano'
                : reason === 'low_obstacle_trip'
                  ? 'Salte a barreira'
                  : 'Desvie do reservatório';
          if (zoneDirector.currentModality === 'parkour') {
            race.player.die(text);
          } else {
            ap.cause = text;
            ap.motion = 'fall';
          }
        }
        show('gameover');
      } else if (v === 'playing') {
        if (activePlayer().cause) start(race.seed);
        else show('playing');
      } else {
        show(v);
      }
      draw();
    },
    getSnapshot: () => {
      const ap = activePlayer();
      const snap = ap.getSnapshot();
      const transitionQte = zoneDirector.phase === 'transition_qte' && zoneDirector.qte.active;
      const activeQte = transitionQte ? zoneDirector.qte : ap.qte;
      return {
        distanceMeters: accumulatedDistance + ap.distance,
        zoneDistanceMeters: ap.distance,
        lateralX: ap.x,
        y: ap.y,
        speedMps: ap.speed,
        locomotion: ap.motion,
        score: ap.flow,
        coins: snap.coins,
        flowScore: snap.flowScore,
        pendingFlow: snap.pendingFlow,
        lastCashInFlow: snap.lastCashInFlow,
        bestBankedLinks: results.bestLinks,
        bestComboFlow: results.bestComboFlow,
        previousBest: results.previousBest,
        personalBest: results.best,
        lastTrickName: snap.lastTrickName,
        styleRank: snap.styleRank,
        comboCount: snap.comboCount,
        comboMultiplier: snap.comboMultiplier,
        modality: trial?.onBoard ? 'skate' : zoneDirector.currentModality,
        trial: trial ? {
          route: trial.route, elapsed: trial.elapsed, landing: trial.landing,
          entrySpeed: trial.entrySpeed, entryPending: trial.entryPending,
          entryBank: trial.entryBank, entryLinks: trial.entryLinks, launchS: trial.launchS,
          landingS: trial.landingS, landingX: trial.landingX, landingSpeed: trial.landingSpeed,
          charged: trial.charged, ollieS: trial.ollieS, grindS: trial.grindS,
          grindMeters: trial.grindMeters, finished: trial.finished, firstError: trial.firstError,
        } : undefined,
        zonePhase: zoneDirector.phase,
        activeTransitionId: zoneDirector.activeTransitionId ?? snap.activeTransitionId,
        invulnRemainingSec: snap.invulnRemainingSec,
        activeQte: activeQte.active
          ? {
              qteId: activeQte.qteId,
              promptGesture: activeQte.promptGesture,
              label: activeQte.label,
              timeRemainingSec: activeQte.timeRemainingSec,
            }
          : null,
        qteActive: activeQte.active,
        qtePromptGesture: activeQte.promptGesture,
        qteTimeRemainingSec: activeQte.timeRemainingSec,
        deathCause: snap.deathCause,
        steppedAnimEnabled: snap.steppedAnimEnabled,
        beatPhase: snap.beatPhase,
        overdriveRemainingSec: snap.overdriveRemainingSec,
        originOffsetMeters: snap.originOffsetMeters,
        opponent: race.rival.distance,
        result: race.result,
        margin: race.margin,
        cause: ap.cause,
      };
    },
  };
  window.__FLOWSTATE_DEBUG__ = debugApi;

  show('title');
  scheduleFrame();
  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      handlers.abort();
      for (let i = 0; i < unsubEvents.length; i++) {
        unsubEvents[i]!();
      }
      music.dispose();
      scene.dispose();
      platform?.dispose();
      sfx.dispose();
      delete window.__FLOWSTATE_DEBUG__;
      root.replaceChildren();
    },
  };
}
