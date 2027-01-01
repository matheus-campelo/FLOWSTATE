/* global URL */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export async function checkReport({ cdp, dir, targetUrl, capture, ready, wait, trial }) {
  fs.mkdirSync(dir, { recursive: true });
  const run = code => cdp.evaluate(
    '(() => { const d=window.__FLOWSTATE_DEBUG__, q=s=>document.querySelector(s); ' + code + ' })()',
  );
  const touch = (type, x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
  });
  const load = async flag => {
    const url = new URL(targetUrl);
    url.searchParams.set('medir', flag);
    await run('delete window.__FLOWSTATE_DEBUG__');
    await cdp.send('Page.navigate', { url: url.href });
    assert(await ready(), 'Sem aplicação ' + flag);
    await run("d.setQualityTier('medium'); d.startRun(42)");
    await wait(10);
  };
  const show = async () => {
    await run("if(d.getState()==='playing')q('#pause').click(); q('#local-report summary').click()");
    await wait(3);
    return run("return JSON.parse(q('#local-report textarea').value)");
  };
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  assert(await run("return !q('#local-report')"), 'O painel só deve existir com medição solicitada');
  await load('1');
  await touch('touchStart', 199, 500);
  await touch('touchEnd');
  const timed = await show();
  assert.equal(timed.touchTrace, null);
  assert(timed.perf.total.frames >= 5);
  assert(timed.perf.total.peakCalls > 0);
  assert(timed.perf.total.peakTriangles > 0);
  assert.equal(timed.perf.segments, 1);
  assert(timed.attempts[0].firstMotionCpuMs >= timed.attempts[0].firstDrawCpuMs);
  await wait(6);
  await run("q('#resume').click()");
  await wait(8);
  const resumed = await show();
  assert.equal(resumed.perf.segments, 2);
  assert(resumed.perf.total.frames > timed.perf.total.frames);
  assert.equal(resumed.attempts.length, 1);
  assert.equal(resumed.attempts[0].result.screen, 'paused');
  await load('gestos');
  await run('d.freeze(true)');
  // Primeiro um arco lateral raso e depois uma puxada local para cima sem levantar.
  await touch('touchStart', 215, 480);
  await touch('touchMove', 103, 520);
  await run('d.stepSimulation(3)');
  await touch('touchMove', 97, 422);
  await touch('touchEnd');
  await run('d.stepSimulation(6)');
  const paused = await show();
  assert.equal(paused.touchTrace.samples[0].phase, 'down');
  assert.equal(paused.touchTrace.samples[0].width, 390);
  assert.equal(paused.touchTrace.samples[1].action, '');
  assert.equal(paused.touchTrace.samples.at(-1).action, 'jump');
  assert.equal(paused.touchTrace.samples.at(-1).phase, 'up');
  await capture(path.join(dir, 'pausa.png'));
  await run(`Object.defineProperty(navigator,'clipboard',{value:undefined});
    q('#local-report button').click();`);
  await wait(2);
  assert(await run(`const t=q('#local-report textarea');
    return document.activeElement===t && t.selectionStart===0 && t.selectionEnd===t.value.length`));
  await run(`q('#restart').click(); d.stepSimulation(70)`);
  await touch('touchStart', 188, 521);
  await touch('touchEnd');
  await run('d.stepSimulation(1800)');
  assert.equal(await run('return d.getState()'), 'gameover');
  const over = await show();
  assert.equal(over.attemptsStarted, 2);
  assert.equal(over.attempts[1].kind, trial ? 'm0b' : 'duel');
  assert.equal(over.attempts[1].seed, 42);
  assert.equal(over.attempts[1].firstMotionCpuMs, null);
  assert.equal(over.attempts[1].result.screen, 'gameover');
  assert(over.attempts[1].ticks > 500);
  assert(over.attempts.every(a => a.firstDrawCpuMs > 0));
  assert.equal(over.attempts[1].route, 'market');
  assert.equal(over.touchTrace.samples.at(-1).gesture, 'tap');
  assert.equal(over.perf.total.frames, paused.perf.total.frames);
  assert(!JSON.stringify(over).includes('pointerId'));
  if (trial) assert(over.attempts[1].result.trial.finished);
  await capture(path.join(dir, 'resultado.png'));
  // O download é o próprio arquivo submetido ao replay em Vitest.
  const dest = fs.mkdtempSync(path.join(dir, 'download-'));
  const file = path.join(dest, 'flowstate-sessao.json');
  try {
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dest });
    await run("q('#local-report button:last-child').click()");
    for (let i = 0; i < 100 && !fs.existsSync(file); i++) await wait(2);
    assert(fs.existsSync(file), 'O download não terminou');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), over);
    fs.copyFileSync(file, path.join(dir, 'sessao.json'));
  } finally {
    fs.rmSync(file, { force: true });
    if (!fs.readdirSync(dest).length) fs.rmdirSync(dest);
  }
  console.log('Medição local', over.touchTrace.samples.length, 'amostras de toque e',
    over.attemptsStarted, 'partidas. Exportação e seleção manual conferidas.');
}
