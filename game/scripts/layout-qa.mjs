/* Telas em retrato, tablet e paisagem. O navegador despacha os toques.
 * O relógio fica parado entre comandos para tirar o tempo do computador da prova. */
import fs from 'node:fs';
import path from 'node:path';

const sizes = [[320, 568], [360, 800], [390, 844], [430, 932], [768, 1024], [568, 320], [844, 390], [1280, 720]];

export async function checkLayouts({ cdp, dir, capture, settle, ready }) {
  fs.mkdirSync(dir, { recursive: true });
  const run = code => cdp.evaluate(
    '(() => { const d = window.__FLOWSTATE_DEBUG__, q = s => document.querySelector(s); ' + code + ' })()',
  );
  const assert = (ok, note, data = '') => {
    if (!ok) throw new Error(note + ' ' + JSON.stringify(data));
  };
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
  });
  const tap = async selector => {
    const point = await run(`const el=q('${selector}'), r=el.getBoundingClientRect();
      const x=r.left+r.width/2, y=r.top+r.height/2;
      return {x, y, visible: r.width > 0 && r.height > 0 && el.contains(document.elementFromPoint(x,y))}`);
    assert(point.visible, 'Toque bloqueado em ' + selector, point);
    await touch('touchStart', point.x, point.y);
    await touch('touchEnd');
    await settle();
  };
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await run('d.freeze(true)');
  await tap('#sound');
  await tap('#gear');
  await tap('#buzz');
  await tap('#stepped');
  await tap('#reduced');
  await run("q('#quality').value='medium'; q('#quality').dispatchEvent(new Event('change'))");
  const settings = () => run(`return [q('#audio').checked, q('#buzz').checked, q('#stepped').checked,
    q('#reduced').checked, q('#quality').value, q('#sound').getAttribute('aria-pressed')]`);
  const changed = await settings();
  assert(!changed[0] && !changed[1] && !changed[2] && changed[4] === 'medium' && changed[5] === 'false',
    'Ajustes não aplicados', changed);
  await run('delete window.__FLOWSTATE_DEBUG__');
  await cdp.send('Page.reload', { ignoreCache: true });
  assert(await ready(), 'Falha ao reabrir o jogo');
  assert(JSON.stringify(await settings()) === JSON.stringify(changed), 'Ajustes perdidos na recarga');
  await run("d.freeze(true); d.setQualityTier('high'); d.setSteppedAnimation(true)");
  await cdp.evaluate('document.fonts.ready.then(() => true)');
  const problems = [];
  const rows = [];
  for (const [width, height] of sizes) {
    const size = width + 'x' + height;
    if (process.env.FLOWSTATE_QA_SIZE && process.env.FLOWSTATE_QA_SIZE !== size) continue;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await settle();
    const watch = async (label, selectors, noScroll = false) => {
      await settle();
      const file = size + '-' + label;
      const notes = await run(`const selectors = ${JSON.stringify(selectors.split(' '))}, notes = [], rects = [];
        for (const selector of selectors) {
          const el=q(selector), r=el.getBoundingClientRect();
          if (!r.width || !r.height) { notes.push(selector + ' invisível'); continue; }
          if (r.left < -1 || r.top < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1) notes.push(selector + ' fora da tela');
          if (el.scrollWidth > el.clientWidth + 2) notes.push(selector + ' transborda em ' + (el.scrollWidth - el.clientWidth) + ' px');
          for(const [other, b] of rects) {
            if (r.right > b.left+2 && b.right > r.left+2 && r.bottom > b.top+2 && b.bottom > r.top+2) {
              notes.push(selector + ' sobre ' + other);
            }
          }
          rects.push([selector,r]);
        }
        const sheet=q('.sheet');
        if (${noScroll} && sheet.scrollHeight > sheet.clientHeight+1) notes.push('resultado precisa rolar ' + (sheet.scrollHeight - sheet.clientHeight) + ' px');
        return notes;`);
      await capture(path.join(dir, file + '.png'));
      for (const note of notes) problems.push(file + ' ' + note);
    };
    await watch('capa', '.brand #sound #gear #duel #solo #start #help');
    await tap('#help');
    await watch('ajuda', '#close #panel-title');
    await tap('#close');
    await tap('#gear');
    await watch('ajustes', '#close #panel-title #quality');
    await tap('#close');
    await tap('#start');
    await run('d.stepSimulation(38)');
    await watch('corrida', '.place .progress #pause #zone-pill .score-pill #hint #speed');
    const before = await run('return d.getSnapshot()');
    assert(before.distanceMeters > 0, 'Não iniciou a corrida', before);
    await tap('#pause');
    await watch('pausa', '#close #panel-title #numbers .tallies #resume #restart #home #options', true);
    await tap('#options');
    await tap('#close');
    await run('d.stepSimulation(60)');
    const paused = await run('return d.getSnapshot()');
    assert(paused.distanceMeters === before.distanceMeters && paused.personalBest === before.personalBest &&
      await run("return d.getState() === 'paused'"), 'A pausa alterou o resultado', paused);
    await tap('#resume');
    await run('d.stepSimulation(1450)');
    const end = await run('return d.getSnapshot()');
    assert(end.cause && await run("return d.getState() === 'gameover'") &&
      end.personalBest === Math.max(end.previousBest, Math.floor(end.distanceMeters)),
      'A queda não gerou o recorde correto', end);
    await watch('resultado', '#panel-title #numbers #quase .tallies #outcome #restart #home', true);
    const summary = await run("return q('#quase').textContent");
    if (end.previousBest === Math.floor(end.distanceMeters)) assert(summary.includes('igualou'), 'Empate incorreto', summary);
    await tap('#restart');
    const again = await run('return d.getSnapshot()');
    assert(again.distanceMeters === 0 && !again.cause && !again.bestBankedLinks && !again.score &&
      again.previousBest === end.personalBest, 'Reinício incorreto', again);
    await run('d.stepSimulation(1)');
    assert((await run('return d.getSnapshot()')).distanceMeters > 0, 'Não andou no passo após o toque');
    // O aviso fica sobre a área jogável. Ele também precisa aceitar o mesmo
    // arraste, mesmo que o dedo termine fora do botão.
    const prompt = async (id, dx, dy) => {
      const p = await run(`d.startRun(42); d.triggerQte('${id}');
        const r=q('#qte-prompt').getBoundingClientRect();
        return {x:r.left+r.width/2, y:r.top+r.height/2};`);
      if (!dx && dy) await watch('aviso', '.place .progress #pause #zone-pill .score-pill #qte-prompt #speed');
      await touch('touchStart', p.x, p.y);
      if (dx || dy) await touch('touchMove', p.x + dx, p.y + dy);
      await touch('touchEnd');
      await settle();
      return run('d.stepSimulation(12); return d.getSnapshot()');
    };
    const up = await prompt('mural_exit', 0, -90);
    const side = await prompt('mural_exit', width * 0.20, 0);
    const down = await prompt('train_duck', 0, 0);
    if (process.env.FLOWSTATE_QA_TRACE) {
      for (const state of [up, side, down]) console.log(size, state.locomotion, state.pendingFlow, state.lateralX, state.activeQte, state.cause);
    }
    if (up.qteActive || up.locomotion !== 'jump' || !up.pendingFlow) problems.push(size + ' não saltou a partir do aviso');
    if (!side.qteActive || side.lateralX < 0.5 || side.locomotion === 'jump' || side.locomotion === 'slide') problems.push(size + ' aviso capturou a direção lateral');
    if (down.qteActive || down.locomotion !== 'slide') problems.push(size + ' toque não confirmou o aviso de deslize');
    await tap('#pause');
    await tap('#home');
    rows.push({ size, end: end.distanceMeters, previous: end.previousBest, best: end.personalBest, summary });
    console.log(size, summary);
  }
  assert(rows.length > 0, 'Tamanho de tela desconhecido');
  fs.writeFileSync(path.join(dir, 'layouts.json'), JSON.stringify({ changed, rows, problems }, null, 2) + '\n');
  assert(!problems.length, 'Problemas de layout', problems);
}
