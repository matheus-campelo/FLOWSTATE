/* global Buffer, URL, WebSocket, fetch, setTimeout, clearTimeout */
/**
 * FLOWSTATE — Script de QA Visual e Benchmark Headless Mobile (390×844).
 *
 * Zero dependências externas (usa Node 22 nativo: http, fs, child_process, fetch, WebSocket).
 * Executa contra `game/dist/` já compilado:
 *   node game/scripts/visual-qa.mjs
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
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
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

  async evaluate(expression, awaitPromise = true) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
    });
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
              laneIndex: rawSnapshot.laneIndex ?? 1,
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
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_WIDTH,
      height: VIEWPORT_HEIGHT,
      deviceScaleFactor: 1,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: targetUrl });

    const ready = await waitForAppReady(cdp, 15_000);
    if (!ready) {
      throw new Error(
        'Timed out waiting for <canvas> and window.__FLOWSTATE_DEBUG__.',
      );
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
    const titleMetrics = await readDebugMetrics(cdp);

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
    const finalMetrics = await readDebugMetrics(cdp);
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
    console.log(`FPS avg:    ${finalMetrics.fpsAvg ?? 'N/A'}`);
    console.log(`Frame p95:  ${finalMetrics.frameMsP95 ?? 'N/A'} ms`);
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
