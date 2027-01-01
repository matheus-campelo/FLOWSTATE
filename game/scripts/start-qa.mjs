/* Janela da largada após a exibição da capa. Nenhuma amostra inicial é descartada. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export async function checkStart({ cdp, dir, wait }) {
  const run = source => cdp.evaluate(
    '(() => { const d=window.__FLOWSTATE_DEBUG__; ' + source + ' })()',
  );
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const ready = await run(`return new Promise(resolve => {
    let tries=0;
    function check() {
      if ((d.getColdStartMs() && ++tries>24) || performance.now()>10000) {
        return resolve({at:performance.now(), stats:{...d.getMetrics()}, before:d.getSnapshot()});
      }
      requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  })`);
  assert(ready.stats.coldStartMs > 0, 'Recursos não carregados');
  assert.equal(ready.before.distanceMeters, 0);
  assert.equal(ready.before.flowScore, 0);
  assert(await run("const hud=document.querySelector('.hud'); return (hud.inert || hud.hidden) && d.getState()==='title'"));
  console.log('Cena preparada', ready.stats.coldStartMs.toFixed(1), 'ms');

  async function measure(button) {
    const point = await run(`
      const el=document.querySelector('#${button}'), rect=el.getBoundingClientRect();
      const click={};
      el.addEventListener('pointerdown',e=>click.press=e.timeStamp,{capture:true,once:true});
      window.startSample=new Promise(resolve=>{
        el.addEventListener('click', e=>{
          click.received=performance.now();
          click.inputDelay=click.received-e.timeStamp;
          const times=[];
          let firstMotionMs=null, previous;
          function frame(now) {
            if(firstMotionMs===null && d.getSnapshot().distanceMeters>0)
              firstMotionMs=performance.now()-click.received;
            if(previous!==undefined)times.push(now-previous);
            previous=now;
            if(times.length<90)return requestAnimationFrame(frame);
            resolve({ ...click, firstMotionMs, times, after:d.getSnapshot(), stats:d.getMetrics() });
          }
          requestAnimationFrame(frame);
        },{capture:true,once:true});
        el.addEventListener('click',()=>click.handlerMs=performance.now()-click.received,{once:true});
      });
      return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};`);
    await touch('touchStart', point.x, point.y);
    await touch('touchEnd');
    const data = await cdp.evaluate('window.startSample', true, 90000);
    const times = data.times.slice().sort((a,b) => a-b);
    assert(data.firstMotionMs > 0 && data.after.distanceMeters > 0);
    assert(data.stats.drawCalls <= 150 && data.stats.triangles <= 600000);
    const result = {
      ...data,
      pressToMotionMs: data.firstMotionMs + data.received - data.press,
      p95: times[Math.ceil(0.95*times.length)-1],
      worst: times.at(-1),
      over50: times.filter(ms=>ms>50).length,
    };
    console.log(button, data.stats.currentTier, 'dedo até movimento CPU', result.pressToMotionMs.toFixed(1),
      'ms, clique', result.firstMotionMs.toFixed(1), 'ms, p95',
      result.p95.toFixed(1), 'ms, pior', result.worst.toFixed(1), 'ms, acima de 50', result.over50);
    return result;
  }

  const first = await measure('start');
  await run('d.stepSimulation(2000)');
  await wait(5);
  assert.equal(await run('return d.getState()'), 'gameover');
  const retry = await measure('restart');
  const switchMs = await cdp.evaluate(`(async () => {
    const d=window.__FLOWSTATE_DEBUG__;
    const t=performance.now();
    d.setQualityTier('medium');
    const cpu=performance.now()-t;
    const times=[];
    let prev=t;
    for(let i=0;i<10;i++){
      await new Promise(requestAnimationFrame);
      const now=performance.now();
      times.push(now-prev);
      prev=now;
    }
    return {cpu, worst:Math.max(...times), tier:d.getMetrics().currentTier};
  })()`);
  assert.equal(switchMs.tier, 'medium');
  console.log('Seleção de Média', switchMs.cpu.toFixed(1), 'ms CPU, pior', switchMs.worst.toFixed(1), 'ms');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'start.json'), JSON.stringify({ ready, first, retry, switchMs }, null, 2));
}
