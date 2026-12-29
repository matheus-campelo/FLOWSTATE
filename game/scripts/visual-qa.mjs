/* global Buffer, URL, WebSocket, fetch, setTimeout, clearTimeout */
/**
 * FLOWSTATE — Script de QA Visual e Benchmark Headless Mobile (390×844).
 *
 * Zero dependências externas (usa Node 22 nativo: http, fs, child_process, fetch, WebSocket).
 * Executa contra `game/dist/` já compilado:
 *   node game/scripts/visual-qa.mjs
 *   node game/scripts/visual-qa.mjs --timing  (mede a largada sem capturas)
 *   Acrescente --native-gl para usar o backend local do navegador.
 *
 * Artefatos salvos em `game/qa-artifacts/`:
 *   - 01-title-mobile.png
 *   - 02-gameplay-run.png
 *   - 03-gameplay-jump.png
 *   - 04-gameplay-action.png
 *   - 05-thumbnail-48px.png
 *   - 06-closeup-avatar.png
 *   - 07-gameover-poster.png
 *   - m0-report.json
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GAME_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(GAME_DIR, 'dist');
const ARTIFACTS_DIR = path.join(GAME_DIR, 'qa-artifacts');

const VIEWPORT_WIDTH = 390;
const VIEWPORT_HEIGHT = 844;
const MAX_DRAW_CALLS = 150;
const MAX_TRIANGLES = 600_000;
const nativeGL = process.argv.includes('--native-gl');
const onlyM1 = process.argv.includes('--only-m1');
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

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }

      const decodedPath = decodeURIComponent(reqUrl.pathname);
      const safeRelPath = path
        .normalize(decodedPath)
        .replace(/^(\.\.(\/|\\|$))+/, '');
      let filePath = path.join(rootDir, safeRelPath);

      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }

      if (!fs.existsSync(filePath)) {
        if (!path.extname(filePath)) {
          filePath = path.join(rootDir, 'index.html');
        } else {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind static server port'));
        return;
      }
      resolve({ server, port: addr.port });
    });
  });
}

function launchChrome(userDataDir) {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new',
      ...(nativeGL ? [] : [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ]),
      `--window-size=${VIEWPORT_WIDTH},${VIEWPORT_HEIGHT}`,
      '--remote-debugging-port=0',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu-sandbox',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--disable-extensions',
      '--mute-audio',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ];

    const proc = spawn(CHROME_BIN, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    let stderrBuf = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill('SIGKILL');
        reject(
          new Error(
            `Timed out waiting for Chrome DevTools endpoint.\nStderr:\n${stderrBuf}`,
          ),
        );
      }
    }, 15_000);

    proc.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    proc.on('exit', (code, signal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(
          new Error(
            `Chrome exited early (code=${code}, signal=${signal}).\nStderr:\n${stderrBuf}`,
          ),
        );
      }
    });

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrBuf += text;
      const match = /DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+)/.exec(
        stderrBuf,
      );
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({
          proc,
          browserWsUrl: match[1],
          debugPort: Number(match[2]),
        });
      }
    });
  });
}

async function getPageWebSocketUrl(debugPort) {
  const endpoint = `http://127.0.0.1:${debugPort}/json/list`;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const res = await fetch(endpoint);
    if (res.ok) {
      const targets = await res.json();
      const page = Array.isArray(targets)
        ? targets.find(
            (t) =>
              t &&
              t.type === 'page' &&
              typeof t.webSocketDebuggerUrl === 'string',
          )
        : null;
      if (page) {
        return page.webSocketDebuggerUrl;
      }
    }
    await sleep(150);
  }
  throw new Error('Could not locate Chrome page target WebSocket URL.');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = (err) => {
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      };
      const cleanup = () => {
        this.ws.removeEventListener('open', onOpen);
        this.ws.removeEventListener('error', onError);
      };
      this.ws.addEventListener('open', onOpen);
      this.ws.addEventListener('error', onError);
    });

    this.ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (typeof msg.id === 'number') {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(
              new Error(
                `CDP error on ${entry.method}: ${JSON.stringify(msg.error)}`,
              ),
            );
          } else {
            entry.resolve(msg.result ?? {});
          }
        }
        return;
      }

      if (typeof msg.method === 'string') {
        const handlers = this.listeners.get(msg.method);
        if (handlers) {
          for (const handler of handlers) {
            handler(msg.params ?? {});
          }
        }
      }
    });
  }

  on(method, handler) {
    let handlers = this.listeners.get(method);
    if (!handlers) {
      handlers = [];
      this.listeners.set(method, handlers);
    }
    handlers.push(handler);
  }

  send(method, params = {}, timeoutMs = 20_000) {
    const id = this.nextId;
    this.nextId += 1;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs}ms: ${method}`));
      }, timeoutMs);

      this.pending.set(id, { method, resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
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
      this.ws.close();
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

async function triggerGesture(cdp, gesture, fallbackKey) {
  const gestureJson = JSON.stringify(gesture);
  const keyJson = JSON.stringify(fallbackKey);
  await cdp.evaluate(`
    (() => {
      const dbg = window.__FLOWSTATE_DEBUG__;
      if (dbg && typeof dbg.triggerGesture === 'function') {
        dbg.triggerGesture(${gestureJson});
        return 'debug.triggerGesture';
      }
      if (dbg && typeof dbg.gesture === 'function') {
        dbg.gesture(${gestureJson});
        return 'debug.gesture';
      }
      if (dbg && typeof dbg.sendGesture === 'function') {
        dbg.sendGesture(${gestureJson});
        return 'debug.sendGesture';
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ${keyJson}, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: ${keyJson}, bubbles: true }));
      return 'keyboard-fallback';
    })()
  `);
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
              modality: rawSnapshot.modality ?? null,
              styleRank: rawSnapshot.styleRank ?? null,
              isGrinding: rawSnapshot.isGrinding ?? false,
              ollieChargeRatio: rawSnapshot.ollieChargeRatio ?? 0,
              activeTrick: rawSnapshot.activeTrick ?? null,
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
    `, true, 180_000);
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

  let server = null;
  let chromeProc = null;
  let cdp = null;

  try {
    const startedServer = await startStaticServer(DIST_DIR);
    server = startedServer.server;
    const targetUrl = `http://127.0.0.1:${startedServer.port}/?bench=1`;

    const launched = await launchChrome(userDataDir);
    chromeProc = launched.proc;

    const pageWsUrl = await getPageWebSocketUrl(launched.debugPort);
    cdp = new CdpClient(pageWsUrl);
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
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_WIDTH,
      height: VIEWPORT_HEIGHT,
      deviceScaleFactor: 1,
      mobile: true,
    });

    let titleMetrics = { coldStartMs: null };
    let finalMetrics = { present: false, drawCalls: null, triangles: null, fpsAvg: null, frameMsP95: null, heapUsedMb: -1, currentTier: null, coldStartMs: null, snapshot: null };
    const checkpoints = [];
    const graphics = [];

    if (!onlyM1) {
      await cdp.send('Page.navigate', { url: targetUrl });

      const ready = await waitForAppReady(cdp, 15_000);
      if (!ready) {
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

      // Fixa tier 'high' (com outlines inverted hull ativos) para capturas-régua e medição real.
      await cdp.evaluate(`
        (() => {
          const dbg = window.__FLOWSTATE_DEBUG__;
          if (dbg && typeof dbg.setQualityTier === 'function') {
            dbg.setQualityTier('high');
            return 'setQualityTier';
          }
          if (dbg && typeof dbg.setQuality === 'function') {
            dbg.setQuality('high');
            return 'setQuality';
          }
          return 'unavailable';
        })()
      `);
      await waitForRafFrames(cdp, 3);

    // 1. Title screen screenshot + cold start metrics
    const titlePngB64 = await capturePngBase64(cdp);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, '01-title-mobile.png'),
      titlePngB64,
    );
    titleMetrics = await readDebugMetrics(cdp);

    // 2. Deterministic run (seed 42)
    await cdp.evaluate(`
      (() => {
        const dbg = window.__FLOWSTATE_DEBUG__;
        if (dbg && typeof dbg.startRun === 'function') {
          dbg.startRun(42);
          return true;
        }
        return false;
      })()
    `);
    await sleep(1500);
    await waitForRafFrames(cdp, 3);
    const runPngB64 = await capturePngBase64(cdp);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, '02-gameplay-run.png'),
      runPngB64,
    );

    // 3. Jump action
    await triggerGesture(cdp, 'swipe_up', 'ArrowUp');
    await sleep(220);
    await waitForRafFrames(cdp, 2);
    const jumpPngB64 = await capturePngBase64(cdp);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, '03-gameplay-jump.png'),
      jumpPngB64,
    );

    // 4. Lane shift + slide/fast-fall action
    await triggerGesture(cdp, 'swipe_right', 'ArrowRight');
    await sleep(160);
    await triggerGesture(cdp, 'swipe_down', 'ArrowDown');
    await sleep(160);
    await waitForRafFrames(cdp, 2);
    const actionPngB64 = await capturePngBase64(cdp);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, '04-gameplay-action.png'),
      actionPngB64,
    );

    // 5. Metrics + 48x48 thumbnail derived from full gameplay frame
    finalMetrics = await readDebugMetrics(cdp);
    const thumbDataUrl = await generateThumbnail48px(cdp, runPngB64);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, '05-thumbnail-48px.png'),
      thumbDataUrl,
    );

    // 6. Close-up do avatar (costas 3/4 de perto: fone, cabelo, tênis e contorno)
    await cdp.evaluate(`
      (() => {
        const dbg = window.__FLOWSTATE_DEBUG__;
        if (!dbg) return false;
        if (typeof dbg.startRun === 'function') {
          dbg.startRun(42);
        }
        if (typeof dbg.stepSimulation === 'function') {
          dbg.stepSimulation(8);
        }
        const snap = typeof dbg.getSnapshot === 'function' ? dbg.getSnapshot() : null;
        const x = snap && typeof snap.lateralX === 'number' ? snap.lateralX : 0;
        const y = snap && typeof snap.y === 'number' ? snap.y : 0;
        if (typeof dbg.setCameraDebugPose === 'function') {
          dbg.setCameraDebugPose({
            position: [x + 1.9, y + 1.55, 3.05],
            lookAt: [x, y + 1.08, 0],
            fovDeg: 46,
          });
          return true;
        }
        return false;
      })()
    `);
    await waitForRafFrames(cdp, 2);
    const closeupPngB64 = await capturePngBase64(cdp);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, '06-closeup-avatar.png'),
      closeupPngB64,
    );

    // 7. Restaura câmera padrão e captura pôster HQ de morte justa
    await cdp.evaluate(`
      (() => {
        const dbg = window.__FLOWSTATE_DEBUG__;
        if (!dbg) return false;
        if (typeof dbg.setCameraDebugPose === 'function') {
          dbg.setCameraDebugPose(null);
        }
        if (typeof dbg.forceState === 'function') {
          dbg.forceState('gameover', { reason: 'frontal_collision' });
          return true;
        }
        return false;
      })()
    `);
    await waitForRafFrames(cdp, 2);
    const gameoverPngB64 = await capturePngBase64(cdp);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, '07-gameover-poster.png'),
      gameoverPngB64,
    );

    // Um único dedo dirige, sustenta a parede e salta. Avançar somente a
    // simulação elimina a variação de FPS do SwiftShader entre as máquinas.
    const run = (code) => cdp.evaluate(
      '(() => { const d = window.__FLOWSTATE_DEBUG__; ' + code + ' })()',
    );
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
    });
    const step = (ticks) => run('d.stepSimulation(' + ticks + '); return d.getSnapshot()');
    const capture = async (pathName) => {
      await waitForRafFrames(cdp, 2);
      const { drawCalls, triangles, snapshot } = await readDebugMetrics(cdp);
      if (!(drawCalls > 0 && drawCalls <= MAX_DRAW_CALLS &&
          triangles > 0 && triangles <= MAX_TRIANGLES)) {
        throw new Error('Render fora do orçamento em ' + pathName);
      }
      checkpoints.push({pathName, drawCalls, triangles, snapshot});
      writePngFromBase64(path.join(ARTIFACTS_DIR, pathName), await capturePngBase64(cdp));
    };
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await run("d.freeze(true); document.getElementById('restart').click()");
    await step(18);
    await capture('08-duelo.png');
    await step(159);
    await touch('touchStart', 130, 620);
    await touch('touchMove', 260, 620);
    await step(60);
    await capture('09-bifurcacao.png');
    const wall = await step(105);
    if (wall.locomotion !== 'wall') throw new Error('Falhou a entrada no mural por toque');
    await capture('10-mural.png');
    await touch('touchMove', 260, 525);
    await touch('touchEnd');
    const jump = await step(38);
    if (jump.locomotion !== 'jump' || jump.y < 1) throw new Error('Falhou o salto no mural');
    await capture('11-voo.png');
    const land = await step(55);
    if (!land.score) throw new Error('Pouso sem Flow');
    await run("document.getElementById('pause').click()");
    const paused = await step(60);
    if (paused.distanceMeters !== land.distanceMeters || paused.opponent !== land.opponent)
      throw new Error('O duelo avançou na pausa');
    await run("document.getElementById('resume').click()");
    await step(336);
    await touch('touchStart', 330, 570);
    await touch('touchMove', 104, 570);
    await touch('touchEnd');
    await step(135);
    await touch('touchStart', 55, 570);
    await touch('touchMove', 330, 570);
    await touch('touchEnd');
    await step(384);
    await capture('12-arco.png');
    const finished = await step(69);
    if (finished.result !== 'Vitória' || finished.distanceMeters <= 360)
      throw new Error('A corrida não continuou após a vitória');
    await capture('13-resultado.png');
    await run("document.getElementById('pause').click(); document.getElementById('home').click(); document.getElementById('solo').click(); document.getElementById('start').click()");
    await step(155);
    await touch('touchStart', 235, 570);
    await touch('touchMove', 140, 570);
    await touch('touchEnd');
    await step(166);
    await touch('touchStart', 180, 520);
    await touch('touchMove', 180, 620);
    await touch('touchEnd');
    const solo = await step(16);
    if (solo.locomotion !== 'slide' || solo.opponent !== 0 || !solo.score)
      throw new Error('Falhou o deslize pelo mercado no modo livre');
    await capture('14-mercado.png');
    await run("d.startRun(42); d.triggerGesture('swipe_right')");
    await step(322);
    const recovery = await step(80);
    if (recovery.y >= -2 || recovery.cause) throw new Error('Falha na marquise de recuperação');
    await capture('15-marquise.png');

    // Mesma simulação, inclusive ao destruir e recriar os alvos de HDR.
    await run('d.startRun(42)');
    const frozen = await step(18);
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
    }

    // =======================================================================
    // M1 (?mode=m1&bench=1): Parkour Urbano -> Transição "CRASH!" -> Orla Skate
    // =======================================================================
    const m1ConsoleErrors = [];
    const m1Exceptions = [];
    const m1LogErrors = [];
    const requestedAraraAssets = [];
    let capturingM1 = true;
    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (capturingM1 && params.type === 'error') {
        const text = Array.isArray(params.args)
          ? params.args.map(formatRemoteObjectArg).join(' ')
          : 'console.error';
        m1ConsoleErrors.push(text);
      }
    });
    cdp.on('Runtime.exceptionThrown', (params) => {
      if (capturingM1) {
        const details = params.exceptionDetails || {};
        m1Exceptions.push(
          details.exception?.description ||
            details.text ||
            'Uncaught runtime exception',
        );
      }
    });
    cdp.on('Log.entryAdded', (params) => {
      if (capturingM1 && params.entry && params.entry.level === 'error') {
        m1LogErrors.push(
          `${params.entry.source || 'log'}: ${params.entry.text || 'unknown error'}`,
        );
      }
    });
    cdp.on('Network.requestWillBeSent', (params) => {
      if (!capturingM1) return;
      const reqUrl = params.request?.url;
      if (typeof reqUrl === 'string' && reqUrl.includes('/arara/')) {
        if (!requestedAraraAssets.includes(reqUrl)) {
          requestedAraraAssets.push(reqUrl);
        }
      }
    });

    const m1Url = `http://127.0.0.1:${startedServer.port}/?mode=m1&bench=1`;
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cdp.send('Page.navigate', { url: m1Url });
    const m1Ready = await waitForAppReady(cdp, 15_000);
    if (!m1Ready) {
      throw new Error(
        'Timed out waiting for M1 (?mode=m1) canvas and window.__FLOWSTATE_DEBUG__.',
      );
    }

    const m1ColdStartMs = await cdp.evaluate(`
      (() => {
        const d = window.__FLOWSTATE_DEBUG__;
        if (d && typeof d.getColdStartMs === 'function') {
          const v = d.getColdStartMs();
          if (typeof v === 'number' && v > 0) return v;
        }
        const m = d && typeof d.getMetrics === 'function' ? d.getMetrics() : null;
        return typeof m?.coldStartMs === 'number' && m.coldStartMs > 0 ? m.coldStartMs : null;
      })()
    `);

    const m1Scenes = [];
    const assertAndCaptureM1 = async (fileName) => {
      await waitForRafFrames(cdp, 3);
      const metrics = await readDebugMetrics(cdp);
      const sceneInfo = await cdp.evaluate(
        'window.__FLOWSTATE_DEBUG__?.getSceneInfo?.() ?? null',
      );
      const dc = metrics.drawCalls;
      const tris = metrics.triangles;
      const withinBudget =
        typeof dc === 'number' && dc > 0 && dc <= MAX_DRAW_CALLS;
      const activeInstances = sceneInfo?.activeInstances ?? null;
      const entry = {
        fileName,
        drawCalls: dc,
        triangles: tris,
        drawCallsWithinBudget: withinBudget,
        modality: metrics.snapshot?.modality ?? null,
        styleRank: metrics.snapshot?.styleRank ?? null,
        avatarTriangles: sceneInfo?.avatarTriangles ?? null,
        avatarDrawCalls: sceneInfo?.avatarDrawCalls ?? null,
        activeInstances,
        snapshot: metrics.snapshot,
      };
      m1Scenes.push(entry);
      const b64 = await capturePngBase64(cdp);
      writePngFromBase64(path.join(ARTIFACTS_DIR, fileName), b64);
      return { b64, entry };
    };

    // Garante tier 'high' (halftone inline + outlines inverted hull).
    await cdp.evaluate(`
      (() => {
        const d = window.__FLOWSTATE_DEBUG__;
        if (d && typeof d.setQualityTier === 'function') d.setQualityTier('high');
        if (d && typeof d.startRun === 'function') d.startRun(42);
        if (d && typeof d.stepSimulation === 'function') d.stepSimulation(45);
        return true;
      })()
    `);
    await assertAndCaptureM1('env_m1-urbano.png');

    // Cena 2: Transição "CRASH!" Parkour -> Skate (aproximando do breakable_billboard, blend 0.5).
    await cdp.evaluate(`
      (() => {
        const d = window.__FLOWSTATE_DEBUG__;
        if (d && typeof d.triggerTransitionToSkate === 'function') {
          d.triggerTransitionToSkate();
        }
        if (d && typeof d.setBiomeBlend === 'function') {
          d.setBiomeBlend(0.5);
        }
        return true;
      })()
    `);
    await assertAndCaptureM1('env_m1-transicao-crash.png');

    // Cena 3: Chunk REAL de Skate na Orla pôr do sol (rampas + grind rail visíveis, zero banner/VFX preso).
    await cdp.evaluate(`
      (() => {
        const d = window.__FLOWSTATE_DEBUG__;
        if (d && typeof d.skipToSkateChunk === 'function') {
          d.skipToSkateChunk();
        } else if (d && typeof d.stepSimulation === 'function') {
          d.stepSimulation(310);
        }
        if (d && typeof d.setBiomeBlend === 'function') d.setBiomeBlend(1.0);
        return true;
      })()
    `);
    const skateScene = await assertAndCaptureM1('env_m1-orla-skate.png');
    const m1SkateB64 = skateScene.b64;
    const skateInstances = skateScene.entry.activeInstances;
    const skateGeometryPresent =
      Boolean(skateInstances) &&
      ((skateInstances.ramps ?? 0) > 0 || (skateInstances.grindRails ?? 0) > 0);

    // Thumbnail 48x48 da cena Skate na Orla.
    const m1ThumbDataUrl = await generateThumbnail48px(cdp, m1SkateB64);
    writePngFromBase64(
      path.join(ARTIFACTS_DIR, 'ui_m1-thumb-48.png'),
      m1ThumbDataUrl,
    );

    // Cena 4: Close-up lateral-3/4 do avatar em trecho SKATE_BREATHER_CHUNK (100% livre de obstáculos):
    // corpo inteiro + skate + 4 rodas apoiadas no asfalto + pés na lixa + fones over-ear.
    await cdp.evaluate(`
      (() => {
        const d = window.__FLOWSTATE_DEBUG__;
        if (!d) return false;
        if (typeof d.skipToSkateChunk === 'function') {
          d.skipToSkateChunk({ breatherOnly: true });
        }
        if (typeof d.setBiomeBlend === 'function') d.setBiomeBlend(1.0);
        const snap = typeof d.getSnapshot === 'function' ? d.getSnapshot() : null;
        const x = snap && typeof snap.lateralX === 'number' ? snap.lateralX : 0;
        const y = snap && typeof snap.y === 'number' ? snap.y : 0;
        if (typeof d.setCameraDebugPose === 'function') {
          d.setCameraDebugPose({
            position: [x + 2.3, y + 1.12, 3.15],
            lookAt: [x, y + 1.08, 0],
            fovDeg: 50,
          });
        }
        return true;
      })()
    `);
    await assertAndCaptureM1('char_m1-skate-closeup.png');
    const closeupPath = path.join(ARTIFACTS_DIR, 'char_m1-skate-closeup.png');
    const closeupBytes = fs.statSync(closeupPath).size;
    const closeupNotObstructed = closeupBytes > 40_000;
    capturingM1 = false;

    const m1ZeroErrors =
      m1ConsoleErrors.length === 0 &&
      m1Exceptions.length === 0 &&
      m1LogErrors.length === 0;
    const m1AllDrawCallsOk = m1Scenes.every((s) => s.drawCallsWithinBudget);
    const m1Report = {
      timestamp: new Date().toISOString(),
      url: m1Url,
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      budgets: { maxDrawCalls: MAX_DRAW_CALLS, maxTriangles: MAX_TRIANGLES },
      coldStartMs: m1ColdStartMs,
      requestedAraraAssets,
      closeupBytes,
      scenes: m1Scenes,
      consoleErrors: m1ConsoleErrors,
      exceptions: m1Exceptions,
      logErrors: m1LogErrors,
      artifacts: [
        'env_m1-urbano.png',
        'env_m1-transicao-crash.png',
        'env_m1-orla-skate.png',
        'char_m1-skate-closeup.png',
        'ui_m1-thumb-48.png',
      ],
      checks: {
        zeroRuntimeErrors: m1ZeroErrors,
        drawCallsWithinBudget: m1AllDrawCallsOk,
        skateGeometryPresent,
        closeupNotObstructed,
        noAraraAssetFetch: requestedAraraAssets.length === 0,
      },
      passed:
        m1ZeroErrors &&
        m1AllDrawCallsOk &&
        skateGeometryPresent &&
        closeupNotObstructed,
    };
    const m1ReportPath = path.join(ARTIFACTS_DIR, 'm1-report.json');
    fs.writeFileSync(m1ReportPath, `${JSON.stringify(m1Report, null, 2)}\n`, 'utf8');

    if (onlyM1) {
      console.log('=== FLOWSTATE M1 Visual QA Report (--only-m1, 390×844) ===');
      console.log(
        `Cold start: ${m1ColdStartMs ?? 'N/A'} ms | araraRequests=${requestedAraraAssets.length}`,
      );
      for (const s of m1Scenes) {
        console.log(
          `${s.fileName}: DC=${s.drawCalls}/${MAX_DRAW_CALLS} (avatar=${s.avatarDrawCalls ?? 'N/A'}), TRI=${s.triangles}, ramps=${s.activeInstances?.ramps ?? 0}, rails=${s.activeInstances?.grindRails ?? 0}`,
        );
      }
      console.log(
        `Checks: errors=${m1ConsoleErrors.length + m1Exceptions.length + m1LogErrors.length}, drawCallsOk=${m1AllDrawCallsOk}, skateGeometryPresent=${skateGeometryPresent}, closeupNotObstructed=${closeupNotObstructed} (${closeupBytes} B)`,
      );
      console.log(`M1 Report: ${m1ReportPath}`);
      if (!m1Report.passed) {
        console.error('M1 Visual QA checks failed:', m1Report);
        process.exitCode = 1;
      } else {
        console.log('RESULT: PASS');
      }
      return;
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
        fpsAvg: finalMetrics.fpsAvg,
        frameMsP95: finalMetrics.frameMsP95,
        heapUsedMb: finalMetrics.heapUsedMb,
        currentTier: finalMetrics.currentTier,
      },
      snapshot: finalMetrics.snapshot,
      checkpoints,
      graphics,
      m1: m1Report.checks,
      consoleErrors,
      exceptions,
      logErrors,
      artifacts: [
        '01-title-mobile.png',
        '02-gameplay-run.png',
        '03-gameplay-jump.png',
        '04-gameplay-action.png',
        '05-thumbnail-48px.png',
        '06-closeup-avatar.png',
        '07-gameover-poster.png',
        ...checkpoints.map((p) => p.pathName),
        ...m1Report.artifacts,
        'm0-report.json',
        'm1-report.json',
      ],
      checks: {
        zeroRuntimeErrors,
        metricsAvailable,
        drawCallsWithinBudget,
        trianglesWithinBudget,
        m1ZeroRuntimeErrors: m1ZeroErrors,
        m1DrawCallsWithinBudget: m1AllDrawCallsOk,
      },
      passed:
        zeroRuntimeErrors &&
        metricsAvailable &&
        drawCallsWithinBudget &&
        trianglesWithinBudget &&
        m1Report.passed,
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
    console.log(`FPS avg:    ${finalMetrics.fpsAvg ?? 'N/A'}`);
    console.log(`Frame p95:  ${finalMetrics.frameMsP95 ?? 'N/A'} ms`);
    console.log(`Heap used:  ${finalMetrics.heapUsedMb ?? 'N/A'} MB`);
    console.log(
      `Errors:     console=${consoleErrors.length}, exceptions=${exceptions.length}, log=${logErrors.length}`,
    );
    console.log(
      `M1 checks:  errors=${m1ConsoleErrors.length + m1Exceptions.length + m1LogErrors.length}, drawCallsOk=${m1AllDrawCallsOk}`,
    );
    console.log(`Report:     ${reportPath}`);
    console.log(`M1 Report:  ${m1ReportPath}`);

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
      if (!m1Report.passed) {
        console.error('M1 Visual QA checks failed:', m1Report);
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
      chromeProc.kill('SIGTERM');
      await sleep(300);
      if (chromeProc.exitCode === null) {
        chromeProc.kill('SIGKILL');
      }
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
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
