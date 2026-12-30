/* global Buffer, URL, setTimeout, clearTimeout */
/**
 * FLOWSTATE — Script de QA Visual e Benchmark Headless Mobile (390×844).
 *
 * Zero dependências externas (usa Node 22 nativo: fs, child_process, CDP via pipes).
 * Executa contra `game/dist/` já compilado:
 *   node game/scripts/visual-qa.mjs
 *   node game/scripts/visual-qa.mjs --timing  (mede a largada sem capturas)
 *   Acrescente --native-gl para usar o backend local do navegador.
 *
 * Artefatos salvos em `game/qa-artifacts/`:
 *   - capturas de toques e câmeras de referência, m0-report.json, render-timing.json
 *   - M0_REPORT separa pastas. --baseline e --stage-a com os bundles anteriores.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';

import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GAME_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(GAME_DIR, 'dist');
const ARTIFACTS_DIR = path.resolve(GAME_DIR, process.env.M0_REPORT || 'qa-artifacts');

const VIEWPORT_WIDTH = 390;
const VIEWPORT_HEIGHT = 844;
const MAX_DRAW_CALLS = 150;
const MAX_TRIANGLES = 600_000;
const nativeGL = process.argv.includes('--native-gl');
const CHROME_BIN = process.env.CHROME_PATH || '/usr/bin/google-chrome';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.ktx2': 'image/ktx2',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Chrome DevTools por pipes. Serve só o dist local, sem depender de portas TCP.
function launchChrome(userDataDir) {
  return spawn(CHROME_BIN, [
    '--headless=new', '--remote-debugging-pipe', '--no-first-run',
    '--disable-background-networking', '--disable-extensions', '--mute-audio',
    '--disable-dev-shm-usage', '--no-sandbox', '--disable-gpu-sandbox',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    ...(nativeGL ? [] : ['--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']),
    '--user-data-dir=' + userDataDir, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
}

class CdpClient {
  constructor(proc) {
    this.proc = proc;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    let buffer = '';
    this.proc.stdio[4].setEncoding('utf8').on('data', (chunk) => {
      const messages = (buffer + chunk).split('\0');
      buffer = messages.pop();
      for (const line of messages) this.receive(JSON.parse(line));
    });
    const { targetInfos } = await this.send('Target.getTargets');
    const page = targetInfos.find(t => t.type === 'page');
    const attached = await this.send('Target.attachToTarget', { targetId: page.targetId, flatten:true });
    this.sessionId = attached.sessionId;
    this.on('Fetch.requestPaused', ({requestId,request}) => {
      const url = new URL(request.url);
      const asset = path.resolve(DIST_DIR, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      const valid = url.origin === 'http://localhost' && asset.startsWith(DIST_DIR + path.sep)
        && fs.existsSync(asset) && fs.statSync(asset).isFile();
      void this.send('Fetch.fulfillRequest', {
        requestId, responseCode: valid ? 200 : url.pathname === '/favicon.ico' ? 204 : 404,
        responseHeaders: [{name:'Content-Type', value:MIME_TYPES[path.extname(asset)] || 'application/octet-stream'}],
        body: valid ? fs.readFileSync(asset).toString('base64') : '',
      });
    });
    await this.send('Fetch.enable', { patterns:[{ urlPattern:'http*' }] });
  }

  receive(msg) {
    const entry = this.pending.get(msg.id);
    if (entry) {
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) entry.reject(new Error(entry.method + ' ' + JSON.stringify(msg.error)));
      else entry.resolve(msg.result ?? {});
    } else {
      for (const handler of this.listeners.get(msg.method) || []) handler(msg.params ?? {});
    }
  }

  on(method, handler) {
    let handlers = this.listeners.get(method);
    if (!handlers) {
      handlers = [];
      this.listeners.set(method, handlers);
    }
    handlers.push(handler);
  }

  send(method, params = {}, timeoutMs = 45_000) {
    const id = this.nextId;
    this.nextId += 1;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs}ms: ${method}`));
      }, timeoutMs);

      this.pending.set(id, { method, resolve, reject, timer });
      this.proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId:this.sessionId }) + '\0');
    });
  }

  async evaluate(expression, awaitPromise = true, timeoutMs = 20_000) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
    }, timeoutMs);
    if (result.exceptionDetails) {
      const desc =
        result.exceptionDetails.exception?.description ||
        result.exceptionDetails.text ||
        'Unknown evaluation exception';
      throw new Error(`Page evaluation failed: ${desc}`);
    }
    return result.result?.value;
  }

  close() {
    try {
      this.proc.stdio[3].end('{"id":0,"method":"Browser.close"}\0');
    } catch {
      // Ignore close error.
    }
  }
}

async function capturePngBase64(cdp) {
  const res = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  if (typeof res.data !== 'string' || res.data.length === 0) {
    throw new Error('Page.captureScreenshot returned empty data.');
  }
  return res.data;
}

function writePngFromBase64(filePath, base64Data) {
  const clean = base64Data.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(filePath, Buffer.from(clean, 'base64'));
}

async function generateThumbnail48px(cdp, sourcePngBase64) {
  const safeBase64 = JSON.stringify(`data:image/png;base64,${sourcePngBase64}`);
  const dataUrl = await cdp.evaluate(`
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not get 2d context for thumbnail'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.floor((img.width - side) / 2));
        const sy = Math.max(
          0,
          Math.min(img.height - side, Math.floor((img.height - side) * 0.68)),
        );
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Failed to decode source frame for thumbnail'));
      img.src = ${safeBase64};
    })
  `);
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
    throw new Error('Thumbnail generation failed to return PNG data URL.');
  }
  return dataUrl;
}

function formatRemoteObjectArg(arg) {
  if (!arg) return '';
  if (typeof arg.value === 'string') return arg.value;
  if (arg.value !== undefined) return JSON.stringify(arg.value);
  return arg.description || arg.type || '';
}

async function readDebugMetrics(cdp) {
  return await cdp.evaluate(`
    (() => {
      const dbg = window.__FLOWSTATE_DEBUG__;
      if (!dbg) {
        return { present: false };
      }
      const rawPerf =
        typeof dbg.getMetrics === 'function'
          ? dbg.getMetrics()
          : typeof dbg.getPerfMetrics === 'function'
            ? dbg.getPerfMetrics()
            : typeof dbg.getPerf === 'function'
              ? dbg.getPerf()
              : dbg.metrics || dbg.perf || {};

      const rawSnapshot =
        typeof dbg.getSnapshot === 'function'
          ? dbg.getSnapshot()
          : dbg.snapshot || null;

      const rendererInfo = dbg.rendererInfo || rawPerf.rendererInfo || null;
      const memory = performance && performance.memory ? performance.memory : null;
      const heapFallbackMb = memory && typeof memory.usedJSHeapSize === 'number'
        ? Number((memory.usedJSHeapSize / (1024 * 1024)).toFixed(2))
        : -1;

      const drawCalls =
        typeof rawPerf.drawCalls === 'number'
          ? rawPerf.drawCalls
          : typeof rendererInfo?.render?.calls === 'number'
            ? rendererInfo.render.calls
            : typeof dbg.drawCalls === 'number'
              ? dbg.drawCalls
              : null;

      const triangles =
        typeof rawPerf.triangles === 'number'
          ? rawPerf.triangles
          : typeof rendererInfo?.render?.triangles === 'number'
            ? rendererInfo.render.triangles
            : typeof dbg.triangles === 'number'
              ? dbg.triangles
              : null;

      const fpsAvg =
        typeof rawPerf.fpsAvg === 'number'
          ? rawPerf.fpsAvg
          : typeof rawPerf.fps === 'number'
            ? rawPerf.fps
            : null;

      const frameMsP95 =
        typeof rawPerf.frameMsP95 === 'number'
          ? rawPerf.frameMsP95
          : typeof rawPerf.p95FrameMs === 'number'
            ? rawPerf.p95FrameMs
            : null;

      const heapUsedMb =
        typeof rawPerf.heapUsedMb === 'number' && rawPerf.heapUsedMb >= 0
          ? rawPerf.heapUsedMb
          : heapFallbackMb;

      const coldStartMs =
        typeof rawPerf.coldStartMs === 'number' && rawPerf.coldStartMs > 0
          ? rawPerf.coldStartMs
          : typeof dbg.coldStartMs === 'number'
            ? dbg.coldStartMs
            : null;

      return {
        present: true,
        coldStartMs,
        drawCalls,
        triangles,
        fpsAvg,
        frameMsP95,
        heapUsedMb,
        currentTier: rawPerf.currentTier ?? dbg.currentTier ?? null,
        snapshot: rawSnapshot
          ? {
              distanceMeters: rawSnapshot.distanceMeters ?? 0,
              lateralX: rawSnapshot.lateralX ?? null,
              laneIndex: rawSnapshot.laneIndex ?? null,
              y: rawSnapshot.y ?? 0,
              speedMps: rawSnapshot.speedMps ?? 0,
              locomotion: rawSnapshot.locomotion ?? null,
              coins: rawSnapshot.coins ?? 0,
            }
          : null,
      };
    })()
  `);
}

async function waitForRafFrames(cdp, count = 4) {
  await cdp.evaluate(`
    new Promise((resolve) => {
      let remaining = ${Math.max(1, count)};
      const tick = () => {
        remaining -= 1;
        if (remaining <= 0) {
          resolve(true);
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })
  `);
}

async function waitForAppReady(cdp, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ready = await cdp.evaluate(`
      Boolean(
        window.__FLOWSTATE_DEBUG__ &&
        document.querySelector('canvas')
      )
    `);
    if (ready) {
      await waitForRafFrames(cdp, 6);
      return true;
    }
    await sleep(200);
  }
  return false;
}

// Um passo de simulação por quadro para comparar exatamente a mesma cena.
// A medida é o intervalo entre callbacks do navegador, sem captura de tela.
async function timeStart(cdp) {
  const tiers = [];
  for (const tier of ['high', 'medium', 'low', 'minimal']) {
    const measurement = await cdp.evaluate(`
      (async () => {
        const d = window.__FLOWSTATE_DEBUG__;
        d.freeze(true);
        d.setQualityTier('${tier}');
        d.startRun(42);
        const intervals = [];
        let last, drawCalls = 0, triangles = 0;
        for (let i = 0; i < 39; i++) {
          const now = await new Promise(requestAnimationFrame);
          if (i >= 9) intervals.push(now - last);
          last = now;
          d.stepSimulation(1);
          const m = d.getMetrics();
          drawCalls = Math.max(drawCalls, m.drawCalls);
          triangles = Math.max(triangles, m.triangles);
        }
        intervals.sort((a,b) => a - b);
        const p95 = intervals[Math.ceil(intervals.length * 0.95) - 1];
        return {
          frames: intervals.length,
          fps: 1000 * intervals.length / intervals.reduce((a,b) => a+b, 0),
          frameMsP95: p95, withinFrameBudget: p95 <= 16.7,
          distance: d.getSnapshot().distanceMeters, drawCalls, triangles,
          graphics: d.getGraphicsInfo()
        };
      })()
    `, true, 360_000);
    if (Math.abs(measurement.distance - 9.1) > 0.001 || !(measurement.drawCalls > 0) ||
        measurement.drawCalls > MAX_DRAW_CALLS || measurement.triangles > MAX_TRIANGLES)
      throw new Error('Amostra inválida ou acima do orçamento de desenho em ' + tier);
    console.log(tier, measurement.fps.toFixed(2), 'fps, p95', measurement.frameMsP95.toFixed(1), 'ms');
    tiers.push({tier, ...measurement});
  }
  const report = {
    timestamp: new Date().toISOString(),
    backend: nativeGL ? 'browser default' : 'SwiftShader',
    viewport: {width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT, dpr: 1},
    tiers,
  };
  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'render-timing.json'), JSON.stringify(report, null, 2) + '\n');
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(
      `Build not found at ${path.join(DIST_DIR, 'index.html')}. Run "npm --prefix game run build" first.`,
    );
  }

  if (!fs.existsSync(CHROME_BIN)) {
    throw new Error(
      `Google Chrome binary not found at ${CHROME_BIN}. Set CHROME_PATH if installed elsewhere.`,
    );
  }

  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

  const consoleErrors = [];
  const exceptions = [];
  const logErrors = [];
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowstate-qa-'));

  let chromeProc = null;
  let cdp = null;

  try {
    const targetUrl = 'http://localhost/?bench=1';
    chromeProc = launchChrome(userDataDir);
    cdp = new CdpClient(chromeProc);
    await cdp.connect();

    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const text = Array.isArray(params.args)
          ? params.args.map(formatRemoteObjectArg).join(' ')
          : 'console.error';
        consoleErrors.push(text);
      }
    });

    cdp.on('Runtime.exceptionThrown', (params) => {
      const details = params.exceptionDetails || {};
      const text =
        details.exception?.description ||
        details.text ||
        'Uncaught runtime exception';
      exceptions.push(text);
    });

    cdp.on('Log.entryAdded', (params) => {
      const entry = params.entry;
      if (entry && entry.level === 'error') {
        logErrors.push(
          `${entry.source || 'log'}: ${entry.text || 'unknown error'}`,
        );
      }
    });

    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_WIDTH,
      height: VIEWPORT_HEIGHT,
      deviceScaleFactor: 1,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: targetUrl });

    const ready = await waitForAppReady(cdp, 45_000);
    if (!ready) {
      console.error(consoleErrors,exceptions,logErrors);
      throw new Error(
        'Timed out waiting for <canvas> and window.__FLOWSTATE_DEBUG__.',
      );
    }

    if (process.argv.includes('--timing')) {
      await timeStart(cdp);
      const errors = [...consoleErrors, ...exceptions, ...logErrors];
      if (errors.length) throw new Error(errors.join('\n'));
      return;
    }

    const baseline = process.argv.includes('--baseline');
    const final = !baseline && !process.argv.includes('--stage-a');
    const run = (code) => cdp.evaluate(
      '(() => { const d = window.__FLOWSTATE_DEBUG__; ' + code + ' })()',
    );
    const touch = (type,x,y) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{x,y,id:1}],
    });
    const drag = async (dx,dy=0) => {
      const x = dx > 0 ? 45 : 345;
      await touch('touchStart',x,565);
      await touch('touchMove',x + dx,565 + dy);
      await touch('touchEnd');
    };
    const step = n => run('d.stepSimulation(' + n + '); return d.getSnapshot()');
    const at = async meters => {
      const a = await run(`
        const goal = ${meters};
        let budget = 2000, a = d.getSnapshot();
        while (a.distanceMeters < goal && !a.cause && budget > 0 && d.getState() === 'playing') {
          const n = Math.max(1, Math.floor((goal-a.distanceMeters)*60/24));
          d.stepSimulation(n,false);
          budget -= n;
          a = d.getSnapshot();
        }
        d.stepSimulation(0);
        return a;`);
      if (a.cause || Math.abs(a.distanceMeters - meters) > 0.401)
        throw new Error('Não chegou a ' + meters + 'm ' + JSON.stringify(a));
      return a;
    };
    const checkpoints = [];
    const capture = async (pathName) => {
      await waitForRafFrames(cdp, 2);
      const { drawCalls, triangles } = await readDebugMetrics(cdp);
      const snapshot = await run('return d.getSnapshot()');
      if (!(drawCalls > 0 && drawCalls <= MAX_DRAW_CALLS &&
          triangles > 0 && triangles <= MAX_TRIANGLES))
        throw new Error('Render fora do orçamento em ' + pathName + ' ' + drawCalls + ' / ' + triangles);
      if(final) {
        const hud=await run("return [document.getElementById('bank').textContent,document.getElementById('risk').textContent]");
        const pending=snapshot.risk ? snapshot.move+' ×'+snapshot.multiplier+'   •   '+snapshot.risk+' em risco' : '';
        check(hud[0]===snapshot.score+' FLOW' && hud[1]===pending,'HUD divergente em '+pathName);
      }
      checkpoints.push({pathName, drawCalls, triangles, snapshot});
      console.log(pathName, snapshot.distanceMeters.toFixed(2),snapshot.locomotion,snapshot.score);
      writePngFromBase64(path.join(ARTIFACTS_DIR, pathName), await capturePngBase64(cdp));
    };
    const check = (ok,what) => { if(!ok) throw new Error(what); };
    await cdp.send('Emulation.setTouchEmulationEnabled', {enabled:true});
    await run("d.freeze(true); d.setQualityTier('high')");
    const titleMetrics = await readDebugMetrics(cdp);
    const save = async file => writePngFromBase64(path.join(ARTIFACTS_DIR,file), await capturePngBase64(cdp));
    await save('01-title-mobile.png');
    await run("d.startRun(42)");
    await at(4);
    await capture('08-duelo.png');
    const thumb = await generateThumbnail48px(cdp,await capturePngBase64(cdp));
    writePngFromBase64(path.join(ARTIFACTS_DIR,'05-thumbnail-48px.png'), thumb);
    const fixed = async (name,position,lookAt,fovDeg=63) => {
      await run('d.setCameraDebugPose('+JSON.stringify({position,lookAt,fovDeg})+')');
      await capture(name);
      await run('d.setCameraDebugPose(null)');
    };
    await fixed('06-closeup-avatar.png',[1.9,1.55,3.05],[0,1.08,0],46);
    await at(18);
    if(final) await drag(0,-68);
    if(final) { await at(20.3); await fixed('close-vault.png',[3.90,1.44,0.41],[0.21,1.36,0],58); }
    await at(21);
    await capture('02-vault.png');

    await at(37);
    await capture('09-bifurcacao.png');
    await fixed('fixed-escolha.png',[1.45,4.1,6.4],[2,0.5,-9.6]);
    await touch('touchStart',130,620);
    await touch('touchMove',260,620);
    await at(55);
    await capture('09-rotas.png');
    await at(72);
    await capture('10-mural.png');
    if(final) await fixed('close-parede.png',[3.45,2.34,2.4],[6.35,2.87,0],50);
    await fixed('fixed-mural.png',[4.5,6.4,7.5],[4.9,0.4,-9.6],75);
    const wall = await at(81);
    check(wall.locomotion === 'wall','Entrada no mural por toque');
    await capture('10-asa.png');
    if(final) check(wall.qte === 'open' && wall.risk === 300,'Janela ausente');
    await touch('touchMove',260,525);
    await touch('touchEnd');
    const jump = await at(86);
    check(jump.locomotion === 'jump' && jump.y>1, 'Falhou o salto');
    await capture('11-voo.png');
    await at(91);
    if(final) await drag(0,65);
    await at(96);
    await capture('11-reencontro.png');
    await fixed('fixed-torre.png',[0.6,4.9,9.6],[0.7,1.25,-9.6],72);
    const land = await at(98);
    check(land.score === (final ? 1200 : 450),'Pouso sem Flow ' + JSON.stringify(land));
    if(final) {
      await capture('11-rolamento.png');
      await at(101);
      await fixed('close-rolamento.png',[4.05,1.32,2.8],[0.45,0.73,0],55);
    }
    const prePause=await run('return d.getSnapshot()');
    await run("document.getElementById('pause').click()");
    const paused = await step(60);
    check(paused.distanceMeters===prePause.distanceMeters && paused.opponent===prePause.opponent &&
      paused.score===land.score,'O duelo avançou na pausa');
    await run("document.getElementById('resume').click()");
    await drag(-58);
    await at(156);
    await drag(84);
    await at(176);
    await capture('16-rampa.png');
    await at(178);
    await drag(0,-66);
    await at(194);
    await drag(-187);
    await at(235);
    await drag(156);
    await at(278);
    await capture('17-rampa.png');
    await at(280);
    await drag(0,-66);
    await at(351);
    await capture('12-arco.png');
    const finished = await at(366);
    check(finished.result === (baseline ? '2º lugar':'Vitória'),JSON.stringify(finished));
    await capture('13-resultado.png');
    await run("document.getElementById('pause').click(); document.getElementById('home').click(); document.getElementById('solo').click(); d.startRun(42)");
    await at(18);
    if(final) await drag(0,-70);
    await at(36);
    await drag(-85);
    await at(69);
    await capture('14-toldo.png');
    await at(75);
    await drag(0,74);
    await at(78.5);
    await capture('14-mercado.png');
    const solo = await at(82);
    check(solo.opponent===0 && solo.score>0, 'Falhou mercado livre');
    await run('d.startRun(42)');
    await drag(130);
    const recovery = await at(92);
    check(recovery.y < -2 && !recovery.cause,'Falha na marquise de recuperação');
    await capture('15-marquise.png');
    await at(112);
    await drag(-234);
    await step(180);
    check(await run("return d.getState()==='gameover'"),'Faltou queda real');
    await save('07-gameover-poster.png');
    await run("document.getElementById('restart').click()");
    check((await step(0)).distanceMeters===0,'Revanche não reiniciou');
    const finalMetrics = await readDebugMetrics(cdp);
    // Mesma simulação, inclusive ao destruir e recriar os alvos de HDR.
    const graphics = [];
    await run('d.startRun(42)');
    const frozen = await at(4);
    for (const [tier, shadowSize] of [
      ['high', 1024], ['medium', 768], ['low', 512], ['minimal', 0], ['high', 1024],
    ]) {
      await run("d.setQualityTier('" + tier + "')");
      const snapshot = await step(0);
      if (JSON.stringify(snapshot) !== JSON.stringify(frozen))
        throw new Error('Trocar a qualidade alterou a simulação em ' + tier);
      const info = await run('return d.getGraphicsInfo()');
      const { drawCalls, triangles } = await readDebugMetrics(cdp);
      if (!info.environmentReady || info.shadowSize !== shadowSize ||
          info.bloom !== (tier === 'high') || info.pixelRatio > 2 ||
          !(drawCalls > 0 && drawCalls <= MAX_DRAW_CALLS &&
            triangles > 0 && triangles <= MAX_TRIANGLES))
        throw new Error('Falha no pipeline de ' + tier + ' ' + JSON.stringify(info));
      graphics.push({ tier, ...info, drawCalls, triangles });
    }
    if (graphics.at(-1).textures > graphics[0].textures)
      throw new Error('Texturas acumuladas ao alternar a qualidade');


    const integration = { gestures: [] };
    if (final) {
      // Eventos nativos com timestamps explícitos. A simulação congelada só
      // consome o gesto depois do último evento, inclusive pointerup.
      for (const duration of [80,200]) for (const sign of [-1,1]) {
        await run('d.startRun(42)');
        const start = Date.now()/1000 - 0.25;
        for (let i=0; i<=10; i++) await cdp.send('Input.dispatchTouchEvent', {
          type:i ? 'touchMove' : 'touchStart', timestamp:start+i*duration/10000,
          touchPoints:[{id:1,x:100+i*6,y:500+sign*i*4}],
        });
        await touch('touchEnd');
        const a = await step(1);
        integration.gestures.push({duration,sign,action:a.locomotion,x:a.target});
        check(Math.abs(a.target - 720/390)<0.001 && a.locomotion===(sign===-1?'jump':'slide'),
          'Diagonal não chegou ao jogo '+JSON.stringify(integration));
      }
      await run("d.startRun(42); document.querySelector('canvas').addEventListener('pointerdown',e=>window.lastId=e.pointerId,{once:true})");
      await touch('touchStart',100,500);
      await run("document.querySelector('canvas').dispatchEvent(new PointerEvent('pointerup',{pointerId:window.lastId,clientX:160,clientY:460}))");
      await touch('touchEnd');
      check((await step(1)).locomotion==='jump','Perdeu gesto no pointerup');
      await run('d.startRun(42)');
      await touch('touchStart',100,500);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:100,y:500,id:1},{x:280,y:600,id:2}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:100,y:500,id:1},{x:205,y:510,id:2}]});
      const single = await step(1);
      check(single.locomotion==='run' && single.target===0,'Segundo dedo assumiu o controle');
      // O ACK do CDP pode anteceder os pointercancel na fila do renderer.
      // Observe a entrega de cada contato antes de avançar o relógio físico.
      const cancelTouches = async (count) => {
        await run(`window.cancelDone = new Promise(resolve => {
          const ids = new Set();
          const onCancel = event => {
            ids.add(event.pointerId);
            if (ids.size === ${count}) {
              window.removeEventListener('pointercancel',onCancel);
              resolve(ids.size);
            }
          };
          window.addEventListener('pointercancel',onCancel);
        });`);
        await touch('touchCancel');
        return run('return window.cancelDone');
      };
      integration.cancelled = [await cancelTouches(2)];
      await touch('touchStart',100,500);
      await touch('touchMove',160,450);
      integration.cancelled.push(await cancelTouches(1));
      const cancelled = await step(1);
      check(cancelled.locomotion==='run' && cancelled.target===0,
        'Swipe cancelado foi consumido '+JSON.stringify(cancelled));
      // Retorno ao app exige retomada expressa. Segundos na tela de pausa
      // não pertencem à janela, ao boost ou ao cronômetro da rival.
      await run(`const click=id=>document.getElementById(id).click();
        click('pause'); click('home'); click('duel');
        if(document.getElementById('audio').checked) click('sound');
        click('gear'); if(!document.getElementById('reduced').checked) click('reduced');
        click('close'); d.startRun(42)`);
      check(await run("return document.getElementById('reduced').checked && !document.getElementById('audio').checked"),
        'Preferências não alteradas');
      await at(18); await drag(0,-68); await at(36); await drag(130);
      const open = await at(81);
      await capture('18-reduzido.png');
      await touch('touchStart',115,600);
      await run("window.dispatchEvent(new Event('blur'))");
      await touch('touchEnd');
      const stopped = await step(180);
      check(await run("return d.getState()==='paused'") && open.qte==='open' && stopped.qte==='open' &&
        open.time===stopped.time && open.opponent===stopped.opponent && open.risk===stopped.risk &&
        open.score===stopped.score,'Pausa alterou a disputa '+JSON.stringify({open,stopped,state:await run('return d.getState()')}));
      await run("document.getElementById('resume').click()");
      await drag(0,-70);
      const kicked=await at(86);
      check(kicked.qte==='kick' && kicked.risk===840,'Gesto após retomada');
      await at(91); await drag(0,65);
      const landed=await at(100);
      check(landed.score===1200 && !landed.risk,'Crédito após retomada');
      integration.resume={open,stopped,kicked,landed};
      await cdp.send('Page.navigate', {url:'http://localhost/'});
      const until = Date.now()+45000;
      let button;
      do {
        await sleep(100);
        button=await run(`const b=document.getElementById('start');
          if(d || !b || !b.offsetWidth) return null;
          const r=b.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]`);
      } while (!button && Date.now()<until);
      check(button,'Rota padrão não iniciou');
      await touch('touchStart',...button);
      await touch('touchEnd');
      do {
        await sleep(100);
        integration.publicMeters=await run("return parseInt(document.getElementById('meters').textContent,10)||0");
      } while (integration.publicMeters<1 && Date.now()<until);
      check(integration.publicMeters>0,'Toque em Correr não iniciou a corrida');
      await save('19-padrao.png');
    }

    const drawCalls = finalMetrics.drawCalls;
    const triangles = finalMetrics.triangles;
    const coldStartMs = finalMetrics.coldStartMs ?? titleMetrics.coldStartMs;
    const zeroRuntimeErrors =
      consoleErrors.length === 0 &&
      exceptions.length === 0 &&
      logErrors.length === 0;
    const metricsAvailable =
      finalMetrics.present === true &&
      typeof drawCalls === 'number' &&
      typeof triangles === 'number';
    const drawCallsWithinBudget =
      typeof drawCalls === 'number' && drawCalls <= MAX_DRAW_CALLS;
    const trianglesWithinBudget =
      typeof triangles === 'number' && triangles <= MAX_TRIANGLES;

    const report = {
      seed:42, backend:nativeGL ? 'browser default':'SwiftShader',
      timestamp: new Date().toISOString(),
      url: targetUrl,
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      budgets: {
        maxDrawCalls: MAX_DRAW_CALLS,
        maxTriangles: MAX_TRIANGLES,
      },
      coldStartMs,
      metrics: {
        drawCalls,
        triangles,
        fpsAvg: null,
        frameMsP95: null,
        heapUsedMb: finalMetrics.heapUsedMb,
        currentTier: finalMetrics.currentTier,
      },
      snapshot: finalMetrics.snapshot,
      checkpoints,
      graphics,
      integration,
      consoleErrors,
      exceptions,
      logErrors,
      artifacts: [
        '01-title-mobile.png',
        '05-thumbnail-48px.png',
        '07-gameover-poster.png',
        ...(final ? ['19-padrao.png'] : []),
        ...checkpoints.map((p) => p.pathName),
        'm0-report.json',
      ],
      checks: {
        zeroRuntimeErrors,
        metricsAvailable,
        drawCallsWithinBudget,
        trianglesWithinBudget,
      },
      passed:
        zeroRuntimeErrors &&
        metricsAvailable &&
        drawCallsWithinBudget &&
        trianglesWithinBudget,
    };

    const reportPath = path.join(ARTIFACTS_DIR, 'm0-report.json');
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    console.log('=== FLOWSTATE Visual QA Report (390×844) ===');
    console.log(`Cold start: ${coldStartMs ?? 'N/A'} ms`);
    console.log(
      `Draw calls: ${drawCalls ?? 'N/A'} (budget <= ${MAX_DRAW_CALLS})`,
    );
    console.log(
      `Triangles:  ${triangles ?? 'N/A'} (budget <= ${MAX_TRIANGLES})`,
    );
    console.log('Tempo de quadro medido separadamente com --timing.');
    console.log(`Heap used:  ${finalMetrics.heapUsedMb ?? 'N/A'} MB`);
    console.log(
      `Errors:     console=${consoleErrors.length}, exceptions=${exceptions.length}, log=${logErrors.length}`,
    );
    console.log(`Report:     ${reportPath}`);

    if (!report.passed) {
      if (!zeroRuntimeErrors) {
        console.error('Runtime errors detected:', {
          consoleErrors,
          exceptions,
          logErrors,
        });
      }
      if (!metricsAvailable) {
        console.error('Missing required renderer.info metrics on __FLOWSTATE_DEBUG__.');
      }
      if (!drawCallsWithinBudget) {
        console.error(
          `Draw calls budget exceeded: ${drawCalls} > ${MAX_DRAW_CALLS}`,
        );
      }
      if (!trianglesWithinBudget) {
        console.error(
          `Triangles budget exceeded: ${triangles} > ${MAX_TRIANGLES}`,
        );
      }
      process.exitCode = 1;
    } else {
      console.log('RESULT: PASS');
    }
  } finally {
    if (cdp) {
      cdp.close();
    }
    if (chromeProc && chromeProc.exitCode === null) {
      chromeProc.stdio[4].destroy();
      if (!cdp) chromeProc.kill('SIGTERM');
      await sleep(300);
      if (chromeProc.exitCode === null) {
        chromeProc.kill('SIGKILL');
      }
    }

    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup of temp profile.
    }
  }
}

main().catch((err) => {
  console.error('Visual QA failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
