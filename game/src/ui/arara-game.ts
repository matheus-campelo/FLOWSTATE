import { AraraInput } from '../core/arara-input';
import { FixedLoop } from '../core/fixed-loop';
import type { PerformanceTier } from '../core/contracts';
import { AraraRace, type Event } from '../modes/parkour/arara-race';
import { LENGTH, launches, launchStart, clamp, courseAt } from '../modes/parkour/arara-course';
import { AraraScene, type DebugPose } from '../render/arara-scene';
import { SfxSynth } from '../audio';
import { initMobilePlatform, type PlatformBridge } from '../platform';
import { view, icon } from './arara-view';
import './arara.css';

type Screen = 'title' | 'playing' | 'paused' | 'gameover' | 'settings' | 'help';

function guidance(race: AraraRace) {
  const a = race.player,
    s = a.local;
  if (s < 8) return '←  Arraste para guiar  →';
  if (s < 19.56 && Math.abs(a.x) <= 1.44) return '↑  Na faixa da claraboia';
  if (s >= 23 && s < 53) return '← Mercado seguro   •   Arrisque na arara →';
  if (a.qte === 'miss') return 'Marquise à frente';
  if (a.qte === 'open') return '↑  AGORA';
  if (a.qte === 'aim') return 'Prepare o salto na asa';
  if (a.qte === 'kick' && a.rollPrepared) return 'Rolamento preparado';
  if (a.rollingIn) return '↓  Role no pouso';
  if (a.qte === 'kick') return 'Prepare o rolamento';
  if (s > 59 && s < 78 && a.x < -1.1) return '↓  Deslize sob o toldo';
  const course = courseAt(race.seed, a.lap);
  if (course.variant & 2 && s > 98 && s < 114 && a.x * course.highSide > 0) return '↓  Deslize';
  if (s > 110 && s < 130 && a.x * course.highSide < -0.6) return '↑  Salte ou contorne';
  for (let i=0;i<launches.length;i++) {
    const j = launches[i]!;
    if (a.x > j.left && s >= j.lip - 12 && s < j.lip)
      return s >= launchStart(j.lip,a.speed) ? '↑  Agora!' : '↑  Salte na faixa verde';
  }
  if (s > 152 && s < 172) return '↓  Deslize ou suba à direita';
  if ((s > 194 && s < 213) || (s > 305 && s < 324)) return 'Desvie do reservatório';
  if (s > 256 && s < 280) return '↑  Salte na borda ou use a rampa';
  if (s > 288 && s < 297 && a.x < 1) return '↑  Salte de novo';
  if (a.distance > 391 && a.distance < 422) return 'Continue correndo!';
  return '';
}

export function playArara(root: HTMLElement) {
  root.className = 'arara';
  root.innerHTML = view;
  const get = <E extends HTMLElement = HTMLElement>(q: string) => root.querySelector<E>(q)!;
  const canvas = get<HTMLCanvasElement>('canvas');
  const scene = new AraraScene(canvas);
  const sfx = new SfxSynth();
  const loop = new FixedLoop({ maxFrameDtSec: 0.12 });
  const input = new AraraInput();
  const place = get('#place'),
    outof = get('#outof'),
    lead = get('#lead'),
    meters = get('#meters'),
    opponent = get('#opponent');
  const hint = get('#hint'),
    flash = get('#flash'),
    fill = get('#fill'),
    speed = get('#speed'),
    bank = get('#bank'), risk = get('#risk');
  const audio = get<HTMLInputElement>('#audio'),
    buzz = get<HTMLInputElement>('#buzz');
  const reduced = get<HTMLInputElement>('#reduced');
  const quality = get<HTMLSelectElement>('#quality');
  let screen: Screen = 'title',
    from: Screen = 'title';
  let duel = true,
    frozen = false,
    disposed = false;
  let platform: PlatformBridge | undefined;
  let race = new AraraRace();
  let raf = 0,
    last = performance.now(),
    until = 0;
  let record = 0;
  try {
    record = Number(localStorage.getItem('arara.best')) || 0;
  } catch {
    /* armazenamento indisponível */
  }
  const seconds = (n: number) => n.toFixed(2).replace('.', ',') + ' s';
  const message = (msg: string, length = 1.1) => {
    flash.textContent = msg;
    until = race.player.time + length;
  };
  const signal = (event: Event) => {
    switch (event) {
      case 'cue':
        break;
      case 'break':
        message('Sequência perdida',0.75);
        break;
      case 'kick':
        platform?.haptics.trigger('medium');
        break;
      case 'wall':
        sfx.play('wall_run_start');
        sfx.play('wall_run_loop');
        break;
      case 'boost':
        message('+' + race.player.lastBank + ' FLOW GARANTIDO');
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
        message('NA FRENTE!');
        sfx.play('crowd');
        break;
      case 'finish':
        message(
          race.result.toUpperCase() +
            '  •  ' +
            (duel ? seconds(Math.abs(race.margin)) + ' de diferença' : seconds(race.player.finish)),
          2.5,
        );
        sfx.play('district_portal');
        platform?.haptics.trigger('success');
        break;
      case 'stumble':
        message(race.player.qte === 'recovered' ? 'MARQUISE • RETOME' : 'TROPEÇO', 0.75);
        sfx.play('stumble');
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
  function show(next: Screen) {
    const a = race.player;
    if (next === 'settings' || next === 'help') from = screen;
    screen = next;
    input.cancel(a.controls, a.x);
    a.clearInput();
    const playing = next === 'playing',
      paused = next === 'paused',
      over = next === 'gameover';
    get('.cover').hidden = next !== 'title';
    get('.hud').hidden = !playing;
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
    get('#restart').textContent = race.duel ? 'REVANCHE' : 'CORRER DE NOVO';
    get('#rules').textContent = duel
      ? 'Chegue antes da rival no arco de 360 m. Depois, continue correndo para bater seu recorde.'
      : 'Corra sem rival. Cruze o arco e siga pelos telhados para bater seu recorde.';
    if (paused || over) {
      record = Math.max(record, Math.floor(a.distance));
      try {
        localStorage.setItem('arara.best', String(record));
      } catch {
        /* somente na sessão */
      }
      const result = race.result
        ? race.result +
          ' · ' +
          seconds(a.finish) +
          (race.duel ? ' · ' + seconds(Math.abs(race.margin)) + ' de diferença' : '')
        : '';
      get('#summary').textContent = [a.cause, result].filter(Boolean).join(' • ');
      get('#numbers').innerHTML =
        '<b>' +
        Math.floor(a.distance) +
        ' m</b><b>' +
        a.flow +
        ' Flow</b><b>Melhor combo ' + a.best + '</b><b>Recorde ' +
        record +
        ' m</b>';
    }
    if (playing) {
      if (a.motion === 'wall') sfx.play('wall_run_loop');
      loop.reset();
      last = performance.now();
      canvas.focus({ preventScroll: true });
    } else if (!over) sfx.stopAll();
  }
  function start(seed = Math.floor(Math.random() * 0x100000000)) {
    void sfx.unlock();
    sfx.stopAll();
    sfx.play('ui_tap');
    race = new AraraRace(seed, duel, signal);
    until = 0;
    oldMeter = oldBank = oldRisk = -1;
    oldLead = -999;
    flash.textContent = '';
    scene.reset();
    show('playing');
    draw();
  }
  function pause() {
    if (screen === 'playing') show('paused');
  }
  function back() {
    if (screen === 'paused') show('playing');
    else if (screen === 'settings' || screen === 'help') show(from);
    else pause();
  }
  function sound() {
    sfx.setMuted(!audio.checked);
    get('#sound').innerHTML = icon(audio.checked ? 'sound' : 'mute');
    get('#sound').setAttribute('aria-pressed', String(audio.checked));
    if (audio.checked) {
      void sfx.unlock();
      sfx.play('ui_tap');
    }
  }
  reduced.checked = scene.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  reduced.onchange = () => {
    scene.reduced = reduced.checked;
  };
  audio.onchange = sound;
  buzz.onchange = () => platform?.haptics.setEnabled(buzz.checked);
  quality.onchange = () => {
    if (quality.value === 'auto') scene.quality.setAutoEnabled(true);
    else scene.quality.setManualTier(quality.value as PerformanceTier);
  };
  get('#sound').onclick = () => {
    audio.checked = !audio.checked;
    sound();
  };
  get('#pause').onclick = pause;
  get('#resume').onclick = get('#close').onclick = back;
  get('#home').onclick = () => show('title');
  get('#gear').onclick = get('#options').onclick = () => show('settings');
  get('#help').onclick = () => show('help');
  get('#start').onclick = () => start();
  get('#restart').onclick = () => start(race.seed);
  for (const mode of ['duel', 'solo']) {
    get('#' + mode).onclick = () => {
      duel = mode === 'duel';
      get('#duel').setAttribute('aria-pressed', String(duel));
      get('#solo').setAttribute('aria-pressed', String(!duel));
    };
  }

  canvas.onpointerdown = (e) => {
    if (
      screen === 'playing' &&
      input.down(e.pointerId, e.clientX, e.clientY, canvas.clientWidth, e.timeStamp, race.player.x)
    )
      canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) =>
    input.move(e.pointerId, e.clientX, e.clientY, e.timeStamp, race.player.controls);
  canvas.onpointerup = (e) => {
    input.move(e.pointerId, e.clientX, e.clientY, e.timeStamp, race.player.controls);
    input.up(e.pointerId);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    if (input.up(e.pointerId)) race.player.clearInput();
  };
  const handlers = new AbortController();
  const opts = { signal: handlers.signal };
  // Um toque iniciado na pista não pode virar clique em um botão que
  // apareceu sob o dedo depois do blur. O jogo usa Pointer Events.
  canvas.addEventListener('touchstart', (event) => {
    if (event.cancelable) event.preventDefault();
  }, { ...opts, passive: false });
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat) return;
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
        start();
        return;
      }
      if (
        screen === 'playing' &&
        [
          'KeyA',
          'KeyD',
          'KeyW',
          'KeyS',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'Space',
        ].includes(e.code)
      ) {
        e.preventDefault();
        input.key(e.code, true, race.player.controls);
      }
    },
    opts,
  );
  window.addEventListener('keyup', (e) => input.key(e.code, false, race.player.controls), opts);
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

  let oldBank = -1, oldRisk = -1;
  let oldMeter = -1,
    oldSpeed = -1,
    oldLead = -999,
    oldHint = '';
  function draw() {
    const a = race.player,
      d = a.distance,
      gap = d - race.rival.distance;
    const compete = race.duel && !race.result;
    scene.render(race);
    const m = Math.floor(d),
      kmh = Math.round(a.speed * 3.6);
    if (m !== oldMeter) {
      oldMeter = m;
      meters.textContent = m + ' m' + (d < LENGTH ? ' / 360' : '');
      fill.style.transform = 'scaleX(' + (m % LENGTH) / LENGTH + ')';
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
      place.textContent = compete ? (delta < 0 ? '2' : '1') : '∞';
      outof.hidden = !compete;
      lead.textContent = compete
        ? (delta > 0 ? '+' : '') + (delta / 10).toFixed(1).replace('.', ',') + ' m'
        : '';
    }
    if (a.flow !== oldBank) {
      bank.textContent = a.flow + ' FLOW';
      oldBank = a.flow;
    }
    if (a.pending !== oldRisk) {
      oldRisk = a.pending;
      risk.textContent = a.pending ? a.lastMove + ' ×' + a.multiplier + '   •   ' + a.pending + ' em risco' : '';
    }
    const h = guidance(race);
    if (oldHint !== h) {
      oldHint = h;
      hint.textContent = h;
      hint.classList.toggle('wing',a.qte === 'open');
      hint.classList.toggle('choice',a.local >= 23 && a.local < 53);
    }
    if (a.time >= until && flash.textContent) flash.textContent = '';
  }
  function steps(n: number) {
    for (let i = 0; i < n && screen === 'playing'; i++) {
      const onWall = race.player.motion === 'wall';
      race.step();
      if (onWall && race.player.motion !== 'wall') sfx.stopLoop('wall_run_loop');
      if (race.player.cause) show('gameover');
    }
  }
  function animate(now: number) {
    const dt = (now - last) * 0.001;
    last = now;
    if (screen === 'playing' && !frozen) {
      scene.sample(dt);
      steps(loop.advance(dt).steps);
      draw();
    }
    raf = requestAnimationFrame(animate);
  }
  if (new URLSearchParams(location.search).has('bench'))
    Object.assign(window, {
      __FLOWSTATE_DEBUG__: {
        startRun: start,
        getMetrics: () => scene.getMetrics(),
        getGraphicsInfo: () => scene.getGraphicsInfo(),
        getState: () => screen,
        getSnapshot: () => {
          const a = race.player;
          return {
            distanceMeters: a.distance,
            lateralX: a.x,
            y: a.y,
            speedMps: a.speed,
            locomotion: a.motion,
            score: a.flow, risk: a.pending, multiplier:a.multiplier, best:a.best, move:a.lastMove,
            target:a.controls.target, qte:a.qte, roll:a.roll, time:a.time, seed:race.seed, duel:race.duel,
            tower:a.tower, rivalTower:race.rival.tower, finish:a.finish,
            opponent: race.rival.distance,
            result: race.result,
            margin: race.margin,
            cause: a.cause,
          };
        },
        freeze: (v: boolean) => {
          frozen = v;
        },
        triggerGesture: (name: string) => {
          const c = race.player.controls;
          if (name === 'swipe_up' || name === 'swipe_down')
            c.action = name === 'swipe_up' ? 'jump' : 'slide';
          else c.target = name === 'swipe_right' ? 4 : -4;
        },
        setQualityTier: (v: PerformanceTier) => scene.quality.setManualTier(v),
        stepSimulation: (n = 1, render = true) => {
          steps(n);
          if (render) draw();
        },
        setCameraDebugPose: (pose: DebugPose | null) => {
          scene.debugPose = pose;
          draw();
        },

      },
    });
  show('title');
  raf = requestAnimationFrame(animate);
  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      handlers.abort();
      scene.dispose();
      platform?.dispose();
      sfx.dispose();
      delete window.__FLOWSTATE_DEBUG__;
      root.replaceChildren();
    },
  };
}
