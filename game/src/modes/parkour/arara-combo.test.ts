import { it, expect } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Athlete, AraraRace, type Action, type Event } from './arara-race';
import { courseAt, courses } from './arara-course';

type Route = 'neutra'|'mercado'|'arara'|'cedo'|'tarde'|'erro'|'ausente'|'buffer'|'normal'|'spam';
function play(route:Route, cadence=1, prior=0, duel=true) {
  const log: {event:string; tick:number; s:number; y:number; x:number; flow:number; risk:number; gap:number}[] = [];
  const race=new AraraRace(42,duel,record), a=race.player;
  a.flow=prior;
  let tick=0;
  function record(event: Event|'action'|'open') {
    log.push({event,tick,s:a.distance,x:a.x,y:a.y,flow:a.flow,risk:a.pending,gap:a.distance-race.rival.distance});
  }
  const neutral=route==='neutra', market=route==='mercado';
  const kick=route==='cedo'?75:route==='tarde'?84:route==='buffer'?77:81;
  const moves:[number,Action][]=[];
  if(!neutral) moves.push([18,'jump']);
  if(market) moves.push([75,'slide']);
  else if(!neutral && route!=='ausente') {
    moves.push([kick, route==='erro'?'slide':'jump']);
    if(route==='spam') moves.push([81.25,'jump'],[82,'jump']);
    if(route!=='normal') moves.push([91,'slide']);
  }
  moves.push([178,'jump'],[280,'jump']);
  let next=0, towerFlow=-1;
  while(a.distance<380 && !a.cause && tick<1800) {
    for(let i=0;i<cadence && a.distance<380;i++){
      const d=a.distance;
      a.controls.target=d<33?0:d<98?(neutral?0:market?-2.5:4):d<156?1.15:d<194?3.7:d<235?-2:2.8;
      if(next<moves.length && d>=moves[next]![0]) {
        a.controls.action=moves[next++]![1];
        record('action');
      }
      const q=a.qte;
      race.step();
      if(q!=='open' && a.qte==='open') record('open');
      if(towerFlow===-1 && a.distance>=106) towerFlow=a.flow;
      tick++;
    }
  }
  expect(a.cause, route + JSON.stringify(log.slice(-4))).toBe('');
  expect(a.lap).toBe(1);
  return {route,moves,log,towerFlow,flow:a.flow,best:a.best,finish:a.finish,rival:race.rival.finish,
    tower:a.tower,rivalTower:race.rival.tower,margin:race.margin,result:race.result};
}
const routes = (['neutra','mercado','arara','cedo','tarde','erro','ausente','buffer','normal','spam'] as const)
  .map(r=>play(r));
if(process.env.M0_REPORT) {
  mkdirSync(process.env.M0_REPORT,{recursive:true});
  writeFileSync(process.env.M0_REPORT+'/routes.json',JSON.stringify(routes,null,2)+'\n');
}
it('escolha real, pontuação no pouso e ultrapassagem antes da torre',()=>{
  const low=play('mercado',1,777), high=play('arara',1,777), fail=play('erro',1,777);
  expect(high.towerFlow).toBe(777+100+2*100+3*180+4*90);
  expect(high.best).toBe(1200);
  expect(low.towerFlow).toBe(777+100+2*120);
  expect(fail.towerFlow).toBe(777);
  expect(high.log.some(e=>e.s<106 && e.event==='overtake')).toBe(true);
  expect(high.tower).toBeLessThan(high.rivalTower);
  expect(high.log.find(e=>e.event==='kick')?.flow).toBe(777);
  expect(high.finish).toBeLessThan(low.finish);
  expect(high.result).toBe('Vitória');
  expect(play('normal').towerFlow).toBe(840);
  expect(play('neutra').towerFlow).toBe(0);
  expect(play('arara',1,0,false).flow).toBe(high.flow-777);
});
it.each(routes.slice(2))('uma ocorrência de QTE, gesto e pouso em $route',({route,log,towerFlow})=>{
  const win=['arara','normal','spam','buffer'].includes(route);
  const count=(event:string)=>log.filter(e=>e.event===event && e.s<106).length;
  expect(count('cue')).toBe(1);
  expect(count('kick')).toBe(win?1:0);
  expect(count('boost')).toBe(win?1:0);
  expect(count('break')).toBe(win?0:1);
  expect(log.filter(e=>e.event==='land' && e.s>80 && e.s<98)).toHaveLength(1);
  if(!win) {
    expect(towerFlow).toBe(0);
    expect(log.some(e=>e.event==='land' && e.y===-3.1)).toBe(true);
  }
});
it('não multiplica com spam, revanche ou cadência',()=>{
  expect(play('arara',4)).toEqual(play('arara',1));
  expect(play('arara',2)).toEqual(play('arara',7));
  expect(play('arara').flow).toBe(play('spam').flow);
});
it.each([12,14,19,24])('conecta até o próximo elo, em %i m/s, e rearma na volta seguinte',speed=>{
  for(const low of [true,false]){
    const events:Event[]=[];
    const a=new Athlete(e=>events.push(e));
    let old=-1;
    for(let tick=0;tick<3000 && a.distance<468 && !a.cause;tick++){
      const d=a.local, course=courseAt(42,a.lap);
      a.controls.target=d<32?0:d<106?(low?-2.5:4):d<151?0:d<187?1.8:d<253?0:d<302?2.5:0;
      if(old<18 && d>=18) a.controls.action='jump';
      if(low && old<75 && d>=75) a.controls.action='slide';
      if(!low && old<81 && d>=81) a.controls.action='jump';
      if(a.rollingIn) a.controls.action='slide';
      old=d;
      a.step(course,speed);
    }
    expect(a.cause).toBe('');
    expect(a.distance).toBeGreaterThanOrEqual(468);
    expect(a.flow).toBe(low?680:2400);
    expect(events.filter(e=>e==='cue')).toHaveLength(low?0:2);
    expect(events.filter(e=>e==='boost')).toHaveLength(2);
  }
});
it('tropeço após vault preserva só o saldo anterior',()=>{
  const a = new Athlete(()=>{});
  a.flow=250;
  while (a.distance<85 && !a.cause) {
    if(a.distance>=18 && a.distance<18.2) a.controls.action='jump';
    if(a.distance>30) a.controls.target=-2.5;
    a.step(courses[0]!,12);
  }
  expect(a.flow).toBe(250);
  expect(a.pending).toBe(0);
  expect(a.best).toBe(0);
});
