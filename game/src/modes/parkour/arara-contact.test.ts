import { it, expect } from 'vitest';
import { AraraInput } from '../../core/arara-input';
import { Athlete, Steering, type Event } from './arara-race';
import { courses, HURDLE, BODY, TANK, height, launches, launchStart } from './arara-course';

it('ignora ruído, rejeita segundo dedo e cancela ou rearma sem soltar', () => {
  const touch = new AraraInput(), c = new Steering();
  touch.down(2,100,500,390,0,0);
  for(let i=1;i<=80;i++) touch.move(2,100+i,500+(i%2)*7,20*i,c);
  expect(c.action).toBe('');
  expect(touch.down(1,0,0,390,0,0)).toBe(false);
  touch.move(1,50,900,1650,c);
  expect(c.action).toBe('');
  touch.move(2,140,465,1700,c);
  expect(c.action).toBe('jump');
  c.action='';
  touch.move(2,150,402,1730,c);
  expect(c.action).toBe('');
  touch.move(2,160,450,1790,c);
  expect(c.action).toBe('slide');
  touch.cancel(c,1);
  touch.move(2,0,100,1990,c);
  expect(c).toMatchObject({action:'',target:1});
});

for (const speed of [12,14,19,24]) {
  for (const side of [0,1]) {
    const course = courses[side]!;
    const dir = course.highSide;
    for(const phase of [0.01,0.49,0.99]) {
      function actor(d:number,x:number) {
        const events: Event[]=[];
        const a = new Athlete(e=>events.push(e));
        a.distance=d-phase*speed/60;
        a.x=a.controls.target=x;
        a.y=course.floor(x,a.local,Infinity);
        const to=(s:number)=>{
          let steps=0;
          while (a.distance<s && !a.cause && ++steps<600) a.step(course,speed);
          expect(steps).toBeLessThan(600);
        };
        return {a,events,to};
      }
      it(`contato a ${speed} m/s, variante ${side}, fase ${phase}`,()=>{
        for(const depth of [-BODY-0.001,-BODY+0.001,0.119,0.121]) {
          const {a,to,events}=actor(143,(-0.4+HURDLE.cap-depth)*dir);
          to(147);
          expect(!!a.cause).toBe(depth>0.12);
          expect(events.filter(e=>e==='stumble')).toHaveLength(depth>-BODY && depth<0.12 ? 1 : 0);
        }
        for(const feet of [0.6,0.91,0.97,1.044,1.045,1.06]) {
          const {a,to}=actor(145-0.35,-2*dir);
          a.motion='jump'; a.air=1; a.y=feet; a.vy=34/60;
          to(145-0.35);
          expect(!!a.cause).toBe(feet<0.845);
        }
        for(const h of course.hazards.filter(h=>h.kind==='tank')) {
          const mid=(h.left+h.right)/2, r=h.depth/2+TANK.hoop;
          const sign=Math.sign(mid);
          for(const delta of [-r,-0.13,0,0.24,0.26]) {
            const {a,to,events}=actor(h.s-4,mid-sign*(r+delta));
            to(h.s+4);
            expect(!!a.cause).toBe(delta < -0.12);
            expect(events.filter(e=>e==='stumble')).toHaveLength(delta>=-0.12 && delta<BODY?1:0);
          }
          const diagonal=actor(h.s-3,0);
          diagonal.a.controls.target=mid;
          diagonal.to(h.s+3);
          expect(diagonal.a.cause).toMatch(/reservatório/);
        }
        for(const x of [-2,0,0.4]) {
          const {a,to,events}=actor(171,x);
          a.controls.action='slide';
          to(176);
          expect(a.cause).toBe('');
          expect(events.filter(e=>e==='stumble')).toHaveLength(x===0?1:0);
          expect(events.filter(e=>e==='boost')).toHaveLength(x===-2?1:0);
        }
        const frontal=actor(173.275,-2);
        expect(frontal.a.cause).toBe('');
        frontal.to(173.275);
        expect(frontal.a.cause).toMatch(/cano/);
        const above=actor(174-speed*0.4,-2);
        above.a.controls.action='jump'; above.to(176);
        expect(above.a.cause).toBe('');
        const sidePass=actor(18,1.45);
        sidePass.to(23);
        expect(sidePass.events).not.toContain('vault');
        const early=actor(15,0);
        early.a.controls.action='jump'; early.to(23);
        expect(early.events).not.toContain('vault');
        const vault=actor(17,0);
        vault.to(19.56);
        expect(vault.a.motion).toBe('vault');
        vault.a.controls.action='jump'; vault.to(29);
        expect(vault.events.filter(e=>e==='vault')).toHaveLength(1);
        expect(vault.events.filter(e=>e==='jump')).toHaveLength(1);
        expect(vault.a.flow).toBe(0);
        for(const sign of [-1,1]){
          const seam=actor(52,1.45-sign*0.24);
          seam.a.controls.target=1.45+sign*0.24;
          seam.to(56);
          expect((seam.a.x-1.45)*sign).toBeGreaterThan(0);
        }
        for(const j of launches) {
          const start=launchStart(j.lip,speed);
          const ramp=actor(start,3);
          ramp.to(start); ramp.a.controls.action='jump';
          ramp.to(j.land+16);
          expect(ramp.a.cause).toBe('');
          expect(ramp.a.speed).toBeLessThanOrEqual(24);
          expect(ramp.a.flow).toBe(450);
          expect(ramp.events.filter(e=>e==='boost')).toHaveLength(1);
        }
      });
    }
  }
}
it('respeita os dois níveis e a emenda do arco',()=>{
  const c=courses[0]!, bridge=c.roofs.find(r=>r.from===89)!;
  expect(c.floor(3,91,0)).toBe(-3.1);
  expect(c.floor(3,91,1)).toBe(height(bridge,91));
  expect(c.floor(1.449,64,2)).toBeLessThan(0);
  expect(c.floor(1.451,64,2)).toBeGreaterThan(0);
  const a=new Athlete(()=>{});
  a.distance=359.96;
  a.controls.target=a.x=2.1;
  a.step(c,24);
  expect(a.lap).toBe(1);
  expect(a.x).toBe(2.1);
  expect(a.finish).toBeCloseTo(0.04/24,8);
});
