import type { BufferAttribute, InterleavedBufferAttribute } from 'three';
import { type Batch, SLOPE, chalk, ink, random, red, sun, teal, type V } from './arara-mesh';
import { center, BEAM, HURDLE, SKYLIGHT, TANK, launches, launchStart, EDGE, height, type Hazard, type Roof } from '../modes/parkour/arara-course';

const terracotta = 0xd6704e;

function arrow(b: Batch, x: number, y: number, s: number, w: number, up: boolean) {
  const sign = up ? 1 : -1;
  for (const side of [-1, 1]) {
    b.quad(
      [x, y + sign * 0.26, s],
      [x + (side * w) / 2, y - sign * 0.06, s],
      [x + (side * w) / 2, y - sign * 0.27, s],
      [x, y + sign * 0.04, s],
      chalk,
    );
  }
}

// O primeiro quad do lote de cada rampa é a faixa. Só seus dois vértices
// de entrada se movem. Mantém o mesmo material e a mesma chamada de desenho.
class LaunchMark {
  private last = -1;
  constructor(private readonly ramp: Roof, readonly lip: number) {}
  update(position: BufferAttribute | InterleavedBufferAttribute, speed: number) {
    const s = launchStart(this.lip, speed);
    if (s === this.last) return;
    this.last = s;
    const x = center(s), y = height(this.ramp, s) + 0.045 - s*SLOPE;
    position.setXYZ(0, x + this.ramp.left, y, -s);
    position.setXYZ(1, x + this.ramp.right, y, -s);
    position.needsUpdate = true;
  }
}

export function roof(b: Batch, r: Roof) {
  const rng = random(1345 + r.from);
  const l = r.left,
    h = r.right;
  const tint =
    r.kind === 'market'
      ? 0xe7bb9a
      : r.kind === 'awning'
        ? 0xf59242
        : r.kind === 'ramp'
          ? 0xf8ba61
          : 0xffdfa8;
  const point = (x: number, s: number, offset = 0): V => [x, height(r, s) + offset, s];
  const paint = (x0: number, x1: number, a: number, z: number, c: number, o = 0.012) =>
    b.quad(point(x0, a, o), point(x1, a, o), point(x1, z, o), point(x0, z, o), c);
  let mark: LaunchMark | undefined;
  if (r.kind === 'ramp') {
    for (const j of launches) {
      if (j.lip < r.from || j.lip >= r.to) continue;
      mark = new LaunchMark(r,j.lip);
      paint(l,h,launchStart(j.lip,12),j.lip,0x087f81,0.045);
    }
  }
  for (let a = r.from; a < r.to; a += 2) {
    const z = Math.min(a + 2, r.to);
    const net = r.kind === 'awning' && r.from === 65;
    if (net) {
      // A rede de resgate deixa passar a vista para o viaduto.
      paint(l, l + 0.08, a, z, teal);
      paint(h - 0.25, h, a, z, teal);
      for (let x = l + 0.15; x < h - 0.04; x += 0.89) paint(x, x + 0.021, a, z, ink);
      for (let t = a; t < z; t += 1) paint(l, h, t, t + 0.023, 0x396e8a);
    } else paint(l, h, a, z, tint, 0);
    for (const side of [l, h]) {
      b.quad(
        point(side, a),
        point(side, z),
        point(side, z, -0.42),
        point(side, a, -0.42),
        terracotta,
        0.7,
      );
      if (!net && r.kind !== 'bridge' && r.kind !== 'market')
        b.quad(
          point(side, a, -0.42),
          point(side, z, -0.42),
          point(side, z, -10),
          point(side, a, -10),
          0xdd946a,
          0.42,
        );
      if (Math.abs(side) === EDGE) {
        const k = side < 0 ? 1 : -1;
        paint(side, side + k * 0.22, a, z, 0xfff5d3);
        paint(side + k * 0.22, side + k * 0.26, a, z, 0xc18c72);
        paint(side + k * 0.36, side + k * 0.43, a, z, teal);
      }
    }
    if (net) continue;
    if (r.kind === 'awning') {
      for (let x = l; x < h; x += 1.1) paint(x, Math.min(h, x + 0.53), a, z, chalk);
    } else {
      // Juntas irregulares, cacos de cerâmica e pintura gasta.
      if (a % 6 < 2) paint(l, h, a, a + 0.024, 0xe3b88b);
      for (let n = 0; n < 6; n++) {
        const x = l + (h - l - 0.25) * rng(),
          s = a + (z - a - 0.08) * rng();
        paint(x, x + rng() * 0.23, s, s + 0.05 * rng(), n % 2 ? 0xf0c58c : 0xffefcc, 0.008);
      }
      if (r.kind === 'ramp') {
        const x = (l + h) / 2;
        for (const sign of [-1, 1])
          b.quad(
            point(x, z - 0.1, 0.03),
            point(x + sign * 1.36, z - 0.95, 0.03),
            point(x + sign * 1.36, z - 1.4, 0.03),
            point(x, z - 0.55, 0.03),
            teal,
          );
      }
    }
  }
  if (r.kind === 'ramp') {
    for (const j of launches) {
      if (j.lip < r.from || j.lip >= r.to) continue;
      paint(l,h,j.lip-0.12,j.lip,chalk,0.055);
      for (let x=l+0.4;x<h-0.55;x+=0.96) {
        for (const side of [-1,1]) b.quad(
          point(x,j.lip-0.26,0.06),point(x+side*0.37,j.lip-0.94,0.06),
          point(x+side*0.37,j.lip-1.22,0.06),point(x,j.lip-0.54,0.06),chalk);
      }
    }
  }
  // Duas pinceladas contínuas, com símbolos distintos, até a torre.
  const trail = (from:number,to:number,x0:number,x1:number,color:number) => {
    const line = (t:number):V => {
      const u=(t-from)/(to-from);
      return point(x0+(x1-x0)*u*u*(3-2*u),t,0.032);
    };
    for(let t=from;t<to;t+=1) {
      const p=line(t), q=line(t+1);
      const w=0.24+0.07*Math.sin(t*1.3);
      b.quad(p,[p[0]+w,p[1],t],[q[0]+w,q[1],t+1],q,color);
      if (t%4) b.quad([p[0]-0.09,p[1],t],[p[0]-0.05,p[1],t],
        [q[0]-0.05,q[1],t+1],[q[0]-0.09,q[1],t+1],color);
      if (t%5 === 1) {
        for (const side of [-1,1])
          b.quad(point(p[0]+0.12,t+0.9,0.04),point(p[0]+side*0.59,t+0.18,0.04),
            point(p[0]+side*0.59,t-0.11,0.04),point(p[0]+0.12,t+0.52,0.04),color);
      }
    }
  };
  const berry = 0xc01a51;
  if(r.from===0) {
    paint(-1.42,1.42,17,19.56,0x087f81);
    for(let t=17;t<19;t+=0.75) paint(-1.42,1.42,t,t+0.1,chalk,0.022);
    trail(23,53,-0.38,-2.7,berry);
    trail(23,53,0.1,3.95,0x009d95);
  }
  if(r.kind==='market') trail(r.from,r.to,-2.7,r.to===106?0: -2.7,berry);
  if(r.from===89) {
    trail(89,106,3.8,2.6,teal);
    for(let t=89;t<91;t+=0.52) paint(l,h,t,t+0.25,teal,0.024);
  }
  if(r.from===106) { trail(106,119,2.6,0.9,teal); trail(106,119,0,0.9,berry); }
  const first = r.from;
  if (first > 0) {
    const deep = r.kind === 'bridge' || r.kind === 'awning' || r.kind === 'market' ? -0.4 : -9;
    b.quad(
      point(l, first),
      point(h, first),
      point(h, first, deep),
      point(l, first, deep),
      0xb57560,
      0.6,
    );
    b.quad(
      point(l, first, 0.02),
      point(h, first, 0.02),
      point(h, first, -0.19),
      point(l, first, -0.19),
      chalk,
    );
  }
  if ([131, 179, 281, 297].includes(r.to) && r.kind !== 'ramp') {
    paint(l, h, r.to - 0.92, r.to, red);
    for (let x = l; x < h - 0.65; x += 1.1)
      b.quad(
        point(x, r.to - 0.92, 0.02),
        point(x + 0.34, r.to - 0.92, 0.02),
        point(x + 0.68, r.to, 0.02),
        point(x + 0.34, r.to, 0.02),
        chalk,
      );
  }
  return mark;
}

export function hazard(b: Batch, h: Hazard) {
  const { s, left: l, right: r, depth: d, y } = h,
    x = (l + r) / 2,
    w = r - l;
  if (h.kind === 'vault') {
    b.box(x, y + 0.37, s, w, 0.74, d, ink);
    b.box(x, y + 0.44, s, w + 0.04, 0.53, d + 0.02, 0x338bb4);
    b.box(x, y + 0.82, s, w + 2*SKYLIGHT.rim, 0.16, d + 2*SKYLIGHT.rim, teal);
    for (let i = 0; i < 4; i++)
      b.box(l + 0.35 + i * 0.7, y + SKYLIGHT.top - 0.045, s, 0.63, 0.09, d - 0.1, 0x89ebe2);
    arrow(b, x, y + 0.41, s - d / 2 - 0.02, 1.15, true);
  } else if (h.kind === 'tank') {
    b.pole([x, 0, s], [x, 3.4, s], w / 2, 0xf45528, w / 2, 32);
    for (const k of [0.12, 1.7, 3.32])
      b.pole([x, k - 0.09, s], [x, k + 0.09, s], w / 2 + TANK.hoop, ink, w / 2 + TANK.hoop, 32);
    b.pole([x, 3.4, s], [x, TANK.top, s], w / 2, red, 0.42, 32);
    // Sinal pintado no cilindro, sem placa retangular atravessando o caminho.
    const mark = (angle: number, y: number): V =>
      [x + Math.sin(angle)*(w/2+0.018), y, s-Math.cos(angle)*(w/2+0.018)];
    const dir = x>0 ? -1 : 1;
    for (let j=-2;j<=2;j++) for (const k of [-1,1]) {
      const a=j*0.4;
      b.quad(mark(a+dir*0.14,1.38),mark(a,1.38+k*0.36),
        mark(a-dir*0.14,1.38+k*0.36),mark(a,1.38),sun);
    }
  } else if (h.kind === 'hurdle') {
    b.box(x, 0.51, s, w, 1.02, d, red);
    b.box(x, HURDLE.top-0.085, s, w + 2*HURDLE.cap, 0.17, d + 2*HURDLE.lip, ink);
    for (let j = x - 1.4; j <= x + 1.4; j += 1.35) arrow(b, j, 0.53, s - d / 2 - 0.02, 1, true);
  } else {
    for (const xx of [l, r]) b.box(xx, y + 1, s, 2*BEAM.post, 2, 2*BEAM.halfDepth, ink);
    if (h.kind === 'awning') {
      const front=s-d/2-BEAM.lip, peak=y+BEAM.top, low=y+BEAM.bottom;
      b.box(x,low+0.05,front+0.12,w,0.10,0.22,ink);
      b.box(x,peak-0.06,s,w,0.12,0.14,ink);
      for (let i=0;i<9;i++){
        const a=l+i*w/9, z=a+w/9;
        const stripe=i%2 ? 0xffe6a0 : 0xd81955;
        for(const side of [-1,1]){
          const edge=s+side*(d/2+BEAM.lip);
          b.quad([a,peak,s],[z,peak,s],[z,low+0.36,edge],[a,low+0.36,edge],stripe);
          b.quad([a,low+0.36,edge],[z,low+0.36,edge],[z,low+0.11,edge],[a,low+0.11,edge],stripe,0.86);
          b.quad([a,low+0.11,edge],[z,low+0.11,edge],[(z+a)/2,low,edge],[(z+a)/2,low,edge],stripe);
        }
      }
      for (const xx of [l,r]) b.box(xx,y+0.55,s,0.14,1.1,0.22,0xffae39);
      for(let n=0;n<3;n++) arrow(b,l+0.76+n*1.45,y+1.64,front-0.07,0.8,false);
      return;
    }
    b.box(x, y + BEAM.top - 0.485, s, w, 0.97, d, red);
    b.box(x, y + BEAM.bottom + 0.08, s, w, 0.16, d + 2*BEAM.lip, ink);
    for (let a = l + 0.7; a < r - 0.35; a += 1.4)
      arrow(b, a, y + 1.77, s - d / 2 - 0.02, 1.1, false);
  }
}

export function arch(b: Batch, s: number) {
  for (const k of [-1, 1]) {
    b.box(k * 5.93, 3.5, s, 0.65, 7, 0.7, ink);
    b.box(k * 5.93, 2, s - 0.1, 0.74, 4, 0.75, teal);
    for (let i = 0; i < 4; i++) b.box(k * 5.93, 4.2 + i * 0.48, s - 0.4, 0.59, 0.23, 0.15, sun);
  }
  b.box(0, 6.45, s, 12.5, 1.3, 0.7, ink);
  b.box(0, 5.79, s, 12.5, 0.1, 0.76, teal);
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 2; j++) {
      const color = (i + j) % 2 ? chalk : ink;
      b.box((i - 11.5) * 0.46, 0.023, s + j * 0.46, 0.46, 0.04, 0.46, color);
      b.box((i - 11.5) * 0.46, 6.2 + j * 0.46, s - 0.36, 0.46, 0.46, 0.06, color);
    }
}
