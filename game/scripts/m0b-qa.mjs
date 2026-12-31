/* Teste do trecho isolado com o mesmo caminho de ponteiro usado pelo canvas.
 * O depurador só controla o relógio e lê o estado. Nenhum teleporte ou QTE forçado. */
import fs from 'node:fs';
import path from 'node:path';

export async function checkTrial({ cdp, dir, capture, width, height }) {
  const run = code => cdp.evaluate(
    '(() => { const d = window.__FLOWSTATE_DEBUG__; ' + code + ' })()',
  );
  const assert = (ok, label, state) => {
    if (!ok) throw new Error(label + ' ' + JSON.stringify(state));
  };
  fs.mkdirSync(dir, { recursive: true });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
  });
  const move = async (dx, dy) => {
    const x = width * (dx < 0 ? 0.78 : 0.22);
    const y = height * 0.56;
    await touch('touchStart', x, y);
    if (dx || dy) await touch('touchMove', x + dx * width, y + dy * width);
    await touch('touchEnd');
  };
  const up = () => move(0, -0.22);
  const tap = () => move(0, 0);
  const go = async meters => {
    const state = await run(`
      for(let i = 0; i < 100 && d.getState() === 'playing'; i++) {
        const a = d.getSnapshot();
        const left = ${meters} - a.distanceMeters;
        if(left <= 0) break;
        d.stepSimulation(Math.max(1, Math.floor(left * 60 / 22)));
      }
      return d.getSnapshot();
    `);
    assert(state.trial && (state.distanceMeters >= meters || state.trial.finished), 'Trecho interrompido', state);
    return state;
  };
  const checks = [];
  const shot = async name => {
    const state = await run('return d.getSnapshot()');
    const scene = await run('return d.getSceneInfo()');
    assert(scene.drawCalls > 0 && scene.drawCalls <= 150 && scene.triangles > 0 &&
      scene.triangles <= 100000, 'Orçamento de ' + name, scene);
    await capture(path.join(dir, name + '.png'));
    checks.push({ name, state, scene });
    return state;
  };
  const retry = async () => {
    await run("document.getElementById('restart').click()");
    const state = await go(0);
    assert(!state.trial.finished && !state.trial.grindS && !state.score && !state.distanceMeters &&
      state.modality === 'parkour', 'O retry trouxe estado de outra partida', state);
  };

  await run("d.freeze(true); d.setQualityTier('high')");
  await cdp.evaluate('document.fonts.ready.then(() => true)');
  await capture(path.join(dir, '01-inicio.png'));
  await run("document.getElementById('start').click()");
  const enter = async () => {
    await go(19);
    await tap();
  };
  await enter();
  await go(38);
  await move(0.255, 0);
  await go(76);
  await shot('02-mural');
  await up();
  await go(113.5);
  await tap();
  await go(156.5);
  await tap();
  await go(169);
  await shot('03-aproximacao');
  await go(176);
  await up();
  await go(178.4);
  const leap = await shot('04-salto');
  assert(leap.pendingFlow > 0 && leap.locomotion === 'jump', 'Sem impulso no salto', leap);
  await go(182);
  const flight = await shot('05-passagem');
  assert(flight.modality === 'skate' && flight.trial.entryPending === leap.pendingFlow &&
    flight.trial.entrySpeed === leap.speedMps, 'Descontinuidade no drop', flight);
  await go(195);
  const catchBoard = await shot('06-pouso');
  assert(catchBoard.trial.landing === 'clean' && catchBoard.pendingFlow > leap.pendingFlow,
    'O pouso não manteve a sequência', catchBoard);
  await go(203);
  await up();
  await go(209);
  await shot('07-ollie');
  await go(219);
  const rail = await shot('08-grind');
  assert(rail.locomotion === 'grind' && rail.trial.grindMeters > 0, 'Sem grind', rail);
  await run("document.getElementById('pause').click(); d.stepSimulation(30)");
  const paused = await run('return d.getSnapshot()');
  assert(paused.distanceMeters === rail.distanceMeters, 'Avançou em pausa', paused);
  await run("document.getElementById('resume').click()");
  await go(233);
  await up();
  await go(239);
  await shot('09-saida');
  await go(256);
  const settled = await shot('10-chegada');
  assert(!settled.pendingFlow && settled.score > rail.score && settled.lastCashInFlow > 0,
    'A sequência não foi confirmada', settled);
  await go(320);
  const finish = await shot('11-resultado');
  const memory = await run('return d.getSceneInfo().memory');

  await retry();
  await enter();
  await go(202);
  await shot('12-segura');
  await go(320);
  const safe = await shot('13-resultado-segura');
  assert(safe.trial.landing === 'safe' && !safe.trial.grindS, 'Linha baixa incorreta', safe);
  await retry();
  await enter();
  await go(161);
  await move(0.255, 0);
  await go(176);
  await up();
  await go(178.3);
  await move(-0.34, 0);
  await go(195);
  const missed = await shot('14-recuperacao');
  assert(missed.trial.landing === 'missed' && !missed.cause, 'Erro sem recuperação', missed);
  await go(203);
  await up();
  await go(320);
  const recovery = await shot('15-resultado-recuperacao');
  assert(recovery.score > missed.score && !recovery.trial.grindS, 'Sem manobra após o erro', recovery);

  assert(!finish.trial.firstError && !safe.trial.firstError && recovery.trial.firstError === 'pouso',
    'Erro inesperado antes da passagem', [finish.trial, safe.trial, recovery.trial]);
  const after = await run('return d.getSceneInfo().memory');
  assert(memory.textures === after.textures && memory.geometries === after.geometries,
    'Memória mudou após retries', { memory, after });
  for (const result of [finish, safe, recovery]) {
    assert(result.trial.finished && !result.cause && result.trial.elapsed >= 15 &&
      result.trial.elapsed <= 25, 'Tempo ou chegada incorreta', result);
    console.log(result.trial.landing, result.trial.elapsed.toFixed(2) + ' s',
      result.trial.grindMeters.toFixed(2) + ' m de grind', result.score + ' Flow');
  }
  fs.writeFileSync(path.join(dir, 'm0b-report.json'),
    JSON.stringify({ viewport: { width, height }, memory, after, checks }, null, 2) + '\n');
}
