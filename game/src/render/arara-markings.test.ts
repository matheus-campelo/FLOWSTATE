import { guidance } from '../ui/arara-guidance';
import { expect, it } from 'vitest';
import { MeshBasicMaterial } from 'three';
import { Batch } from './arara-mesh';
import { roof } from './arara-roofs';
import { Athlete, AraraRace } from '../modes/parkour/arara-race';
import { courses, launchStart, launches, WALL } from '../modes/parkour/arara-course';

it('fecha o aviso da asa no primeiro passo sem saída válida', () => {
  const r = new AraraRace(42,true);
  const a = r.player;
  a.controls.target = 4;
  while (a.distance < WALL.close && !a.cause) r.step();
  expect(a.qte).toBe('miss');
  a.controls.action = 'jump';
  while (a.distance < 108 && !a.cause) r.step();
  expect(a.qte).toBe('idle');
  expect(a.cause).toBe('');
});

it.each([12,14])('preserva alcance sem crédito com ↑278,4 e ↑278,8 a %i m/s', speed => {
  for (const early of [278.4,278.8]) {
    const a = new Athlete(()=>{});
    let sent = false;
    while (a.distance < 310 && !a.cause) {
      const d = a.distance;
      a.controls.target = d < 151 ? 0 : d < 187 ? 1.8 : d < 253 ? 0 : 2.5;
      if (!sent && d >= early) {
        a.controls.action = 'jump';
        sent = true;
      }
      a.step(courses[0]!,speed);
    }
    expect(a.cause).toBe('');
    expect(a.flow).toBe(0);
  }
});

it.each([12,14,19,24])('seguir o primeiro aviso de cada gesto funciona a %i m/s',speed=>{
  const r = new AraraRace(42,false), a = r.player;
  let vault = 0, slide = 0;
  while (a.distance < 86 && !a.cause) {
    const hint = guidance(r);
    if (!vault && hint.startsWith('↑')) {
      vault = a.distance;
      a.controls.action = 'jump';
    }
    if (!slide && hint.startsWith('↓')) {
      slide = a.distance;
      a.controls.action = 'slide';
    }
    if (a.distance > 32) a.controls.target = -2.5;
    a.step(courses[0]!,speed);
  }
  expect(vault).toBeGreaterThanOrEqual(17);
  expect(slide).toBeLessThan(78.125);
  expect(a.flow).toBe(340);
});

it('a borda real da tinta acompanha o primeiro salto premiado em ambas as rampas',()=>{
  const material = new MeshBasicMaterial();
  for (const launch of launches) {
    const r = courses[0]!.roofs.find(s=>s.kind==='ramp' && s.from<launch.lip && s.to>launch.lip)!;
    const batch = new Batch();
    const mark = roof(batch,r)!;
    const mesh = batch.mesh(material);
    const positions = mesh.geometry.getAttribute('position');
    for (const v of [12,14,19,24,14]) {
      mark.update(positions,v);
      const painted = -positions.getZ(0);
      expect(painted).toBeCloseTo(launchStart(launch.lip,v),4);
      expect(-positions.getZ(1)).toBe(painted);
      const a = new Athlete(()=>{});
      a.x = a.controls.target = 3;
      a.distance = r.from;
      while (a.distance < painted && !a.cause) a.step(courses[0]!,v);
      a.controls.action='jump';
      while (a.distance < launch.land+16 && !a.cause) a.step(courses[0]!,v);
      expect(a.flow, JSON.stringify({lip:launch.lip,v,painted,d:a.distance,x:a.x,y:a.y,cause:a.cause})).toBe(450);
      expect(a.cause).toBe('');
    }
    mesh.geometry.dispose();
  }
  material.dispose();
});
it.each([0,14])('voltar à rampa não confirma o prêmio do outro telhado a %i',v=>{
  const a=new Athlete(()=>{});
  const up=v ? 178 : 177.3;
  const down=v ? 178.41 : 177.71;
  let sent=0;
  while (a.distance<195 && !a.cause) {
    const d=a.distance;
    a.controls.target=d<151 ? 0 : 1.8;
    if (!sent && d>=up) { a.controls.action='jump'; sent++; }
    if (sent===1 && d>=down) { a.controls.action='slide'; sent++; }
    a.step(courses[0]!, v || undefined);
    if (sent===2) expect(a.flow).toBe(0);
  }
  expect(sent).toBe(2);
});
it.each([2,3])('a primeira dica do cano da segunda volta é executável, semente %i',seed=>{
  const r = new AraraRace(seed,false), a = r.player;
  let slide = 0;
  for(let tick=0;tick<2300 && a.distance<480 && !a.cause;tick++){
    const d=a.local;
    a.controls.target = a.lap ? (d<92 ? 0 : seed===2 ? 3 : -3) :
      d<151 ? 0 : d<187 ? 1.8 : d<253 ? 0 : d<302 ? 2.5 : 0;
    if (a.lap && d>=98 && !slide && guidance(r).startsWith('↓')) {
      slide=d;
      a.controls.action='slide';
    }
    r.step();
  }
  expect(slide).toBeGreaterThan(98);
  expect(a.cause).toBe('');
  expect(a.flow).toBe(225);
});
it.each([0,12,14,19,24])('primeira seta nos vãos da linha baixa continua executável a %i', speed=>{
  for(const first of [true,false]){
    const r=new AraraRace(42,false), a=r.player;
    let count=0, last='';
    while (a.distance<(first ? 149 : 310) && !a.cause) {
      const d=a.local;
      a.controls.target=first ? (d<97 ? 0 : -3) : d<151 ? 0 : d<187 ? 1.8 : d<253 ? 0 : -3;
      const hint=guidance(r);
      if(d>(first?108:254) && hint.startsWith('↑') && hint!==last) {
        count++;
        a.controls.action='jump';
      }
      last=hint;
      a.step(courses[0]!,speed || undefined);
    }
    expect(a.cause, 'vão '+(first?131:281)+' a '+speed).toBe('');
    expect(count).toBe(2);
  }
});

it.each([-0.20,0.20,-0.34])('separa o poste da passagem em X=%i',x=>{
  const r=new AraraRace(42,false), a=r.player;
  let hint='';
  while(a.local<167 && !a.cause) {
    a.controls.target = a.local<136 ? 0 : a.local<151 ? -0.32 : x;
    if(a.local>=165.5) hint=guidance(r);
    r.step();
  }
  expect(a.cause).toBe('');
  expect(hint).toBe(x===-0.34 ? '↓  Deslize agora!' : 'Afaste-se do poste');
});
