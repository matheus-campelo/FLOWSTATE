/* Sequência contínua de toques, com câmeras de perfil apenas para inspecionar os apoios. */
import path from 'node:path';
import fs from 'node:fs';

export async function checkMoves({ cdp, dir, capture, width, height }) {
  fs.mkdirSync(dir, { recursive: true });
  const run = code => cdp.evaluate(
    '(() => { const d = window.__FLOWSTATE_DEBUG__; ' + code + ' })()',
  );
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
  });
  const move = async (dx, dy = 0) => {
    const x = width * 0.5, y = height * 0.6;
    await touch('touchStart', x, y);
    if (dx || dy) await touch('touchMove', x + dx * width, y + dy * width);
    await touch('touchEnd');
  };
  const go = async meters => {
    const state = await run(`for (let i=0; i<80 && d.getState()==='playing'; i++) {
      const delta=${meters}-d.getSnapshot().distanceMeters;
      if(delta<=0) break;
      d.stepSimulation(Math.max(1,Math.floor(delta * 2.5)));
    } return d.getSnapshot();`);
    if (state.cause || state.distanceMeters < meters) throw new Error('Sem acesso a ' + meters + ' m');
    return state;
  };
  const checks = [];
  const observe = async (s, label, expected, cx, cy, cz, target) => {
    const snap = await go(s);
    if (expected && snap.locomotion !== expected) throw new Error(label + ' ' + JSON.stringify(snap));
    await capture(path.join(dir, label + '.png'));
    const angle = Math.PI * snap.distanceMeters / 90;
    const x = snap.lateralX + 4 * Math.sin(angle) * (1 - Math.cos(angle / 2));
    const y = snap.y;
    const camera = {
      position: [x + cx, y + cy, cz],
      lookAt: [x, y + target, 0],
      fovDeg: 48,
    };
    await run('d.setCameraDebugPose(' + JSON.stringify(camera) + ')');
    await capture(path.join(dir, label + '-perfil.png'));
    await run('d.setCameraDebugPose(null)');
    checks.push({ label, camera, snap });
  };
  await run("d.freeze(true); d.setQualityTier('high'); document.getElementById('solo').click(); d.startRun(42)");
  await cdp.evaluate('document.fonts.ready.then(() => true)');
  await go(19);
  await move(0);
  await observe(21.07, '01-apoio', 'vault', 4.4, 0.53, 2.68, 0.36);
  await go(27);
  await move(-0.2625);
  await observe(36, '02-corrimao', 'grind', 4.95, 0.91, 1.25, 0.97);
  await go(48);
  await move(0.115);
  await go(76);
  await move(0, 0.23);
  await observe(79.7, '03-mercado', 'slide', 4.62, 0.66, 0.44, 0.68);
  await go(84);
  await move(-0.133);
  await go(88);
  await move(0, -0.23);
  await observe(96, '04-tirolesa', 'zip', 4.8, 0.36, 1.45, 0.06);
  const last = await go(109);
  if (!last.bestBankedLinks || last.flowScore <= 0) throw new Error('Nenhuma manobra confirmada');
  fs.writeFileSync(path.join(dir, 'moves.json'), JSON.stringify(checks, null, 2) + '\n');
}
