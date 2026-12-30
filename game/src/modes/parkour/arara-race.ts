import { DifficultyCurve } from '../../core/difficulty-curve';
import { PARKOUR_PROFILE as profile } from './parkour-profile';
import { BEAM, BODY, HURDLE, SKYLIGHT, TANK, WALL, launches, launchStart, EDGE, LENGTH, WALL_X, clamp, courseAt, type AraraCourse } from './arara-course';

import { FIXED_TIMESTEP_SEC as DT } from '../../core/contracts';
export type Motion = 'run' | 'jump' | 'slide' | 'wall' | 'vault' | 'fall';
export type Action = 'jump' | 'slide' | '';
export type Event =
  | 'jump'
  | 'land'
  | 'vault'
  | 'slide'
  | 'wall'
  | 'boost'
  | 'stumble'
  | 'death'
  | 'train'
  | 'overtake'
  | 'finish';
export type Signal = (e: Event) => void;
export class Steering {
  target = 0;
  axis = 0;
  action: Action = '';
  reset(x = 0) {
    this.target = x;
    this.axis = 0;
    this.action = '';
  }
}

export class Athlete {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  floor = 0;
  distance = 0;
  speed = 14;
  motion: Motion = 'run';
  time = 0;
  air = 0;
  slide = 0;
  impact = 0;
  boost = 0;
  boostLeft = 0;
  stumble = 0;
  wallTime = 0;
  cause = '';
  lastMove = '';
  flow = 0;
  finish = 0;
  tower = 0;
  private buffered: Action = '';
  private ttl = 0;
  private bonus = 0;
  private vault = 0;
  private crossed = 0;
  private sliding = 0;
  private wallUsed = false;
  private graze = -10;
  private lastLap = 0;
  private readonly curve = new DifficultyCurve();

  constructor(
    readonly signal: Signal,
    readonly controls = new Steering(),
  ) {}

  get local() {
    return this.distance % LENGTH;
  }
  get lap() {
    return Math.floor(this.distance / LENGTH);
  }
  get grounded() {
    return this.motion === 'run' || this.motion === 'slide';
  }

  private reward(amount: number, seconds: number, move: string) {
    this.flow += Math.round(amount * seconds * 100);
    if (this.boost > amount) return;
    this.boost = amount;
    this.boostLeft = seconds;
    this.lastMove = move;
    this.signal('boost');
  }

  private miss() {
    this.stumble = 0.5;
    this.boost = -2;
    this.boostLeft = 1;
    this.bonus = 0;
    this.signal('stumble');
  }

  die(reason: string) {
    this.cause = reason;
    this.motion = 'fall';
    this.signal('death');
  }

  private jump(power: number, bonus = 0) {
    this.motion = 'jump';
    this.vy = power;
    this.air = 1;
    this.bonus = bonus;
    this.buffered = '';
    this.slide = 0;
    this.signal('jump');
  }

  clearInput() {
    this.controls.reset(this.x);
    this.buffered = '';
    this.ttl = 0;
  }

  private launch(index: number, manual: boolean) {
    const ramp = launches[index]!;
    // A 12 m/s o salto longo precisa de mais altura para cruzar os 11 m.
    const flight = (ramp.land + 0.6 - this.local) / this.speed + DT;
    const power = Math.max(ramp.power, profile.gravityMps2 * flight / 2 - this.y / flight);
    this.jump(power, manual ? index + 2 : 0);
  }

  private steer() {
    const input = this.controls;
    if (input.action) {
      this.buffered = input.action;
      this.ttl = profile.inputBufferSec;
      input.action = '';
    } else if ((this.ttl -= DT) <= 0) this.buffered = '';

    if (this.motion === 'wall') {
      this.wallTime += DT;
      if (
        this.buffered === 'jump' ||
        this.buffered === 'slide' ||
        this.local >= WALL.close
      ) {
        const launched = this.buffered === 'jump';
        this.vx = launched ? -4 : -1;
        input.target = launched ? clamp(input.target - 1.05, 2.55, 3.9) : 4.25;
        this.jump(launched ? profile.jumpVelocityMps : -7, launched ? 1 : -1);
      } else {
        this.x += (WALL_X - this.x) * 0.34;
        this.y += (2.35 - this.y) * 0.15;
        return;
      }
    }
    const limit = EDGE - 0.35;
    if (input.axis) input.target = clamp(this.x + input.axis * 2, -limit, limit);
    const power = this.grounded ? 1 : 0.56;
    const want = clamp((input.target - this.x) * 15, -11, 11) * power;
    this.vx += clamp(want - this.vx, -1.55 * power, 1.55 * power);
    this.x = clamp(this.x + this.vx * DT, -limit, limit);
    if (input.axis) input.target = this.x;

    if (this.buffered === 'jump' && (this.grounded || this.air <= profile.coyoteTimeSec || this.motion === 'vault')) {
      if (this.grounded) {
        for (let i = 0; i < launches.length; i++) {
          const ramp = launches[i]!;
          if (this.x > ramp.left && this.local >= launchStart(ramp.lip, this.speed) && this.local < ramp.lip) {
            this.launch(i, true);
            return;
          }
        }
      }
      this.jump(profile.jumpVelocityMps);
    }
    if (this.buffered === 'slide') {
      if (this.grounded) {
        this.slide = profile.slideDurationSec;
        this.motion = 'slide';
        this.signal('slide');
      } else if (this.motion === 'jump') this.vy = -14;
      this.buffered = '';
    }
  }

  private vertical(course: AraraCourse, before: number, s: number) {
    this.floor = course.floor(this.x, s, this.y + 0.19);
    if (!this.wallUsed && s >= WALL.start && s < Math.min(WALL.end, 65 + this.speed*0.2)
        && this.x >= WALL.minX && this.y >= 0.72 && this.y < 3 && this.vy <= 3) {
      this.wallUsed = true;
      this.motion = 'wall';
      this.wallTime = 0;
      this.vx = this.vy = 0;
      this.slide = 0;
      this.signal('wall');
    }
    if (this.motion === 'wall') return;
    if (this.grounded) {
      for (let i=0;i<launches.length;i++) {
        const ramp = launches[i]!;
        if (this.x > ramp.left && before < ramp.lip && s >= ramp.lip) this.launch(i, false);
      }
    }
    if (this.motion === 'vault') {
      this.vault -= this.speed * DT;
      this.y = this.floor + Math.max(0, 1.18 * Math.sin(Math.PI * this.vault / 3.6));
      if (this.vault <= 0) { this.motion = 'run'; this.air = 0; }
      return;
    }
    if (this.grounded && this.floor >= this.y - 0.16) {
      this.y = this.floor;
      this.air = 0;
      this.slide = Math.max(0, this.slide - DT);
      if (this.slide === 0) this.motion = 'run';
      return;
    }
    this.air += DT;
    this.slide = 0;
    this.motion = 'jump';
    this.vy -= profile.gravityMps2 * DT;
    this.y += this.vy * DT;
    if (this.y <= this.floor && this.vy <= 0) {
      this.impact = Math.min(1, -this.vy / 13);
      this.vy = this.air = 0;
      this.y = this.floor;
      this.motion = 'run';
      this.signal('land');
      if (this.bonus === 1 && this.x >= 2.15 && s >= 89 && this.y >= 0)
        this.reward(2.5, 1.8, 'Voo da Arara');
      if (this.bonus === 2 && this.x > 0) this.reward(2.5, 1.8, launches[0].name);
      if (this.bonus === 3 && this.x >= 1 && s >= 292) this.reward(2.5, 1.8, launches[1].name);
      if (this.bonus === -1 || (s > 65 && s < 106 && this.y < -2)) this.miss();
      this.bonus = 0;
    }
    if (this.y < -5) this.die('Queda entre os telhados');
  }

  private contact(soft: boolean, reason: string, safe = false) {
    if (safe || (soft && this.time - this.graze > 3)) {
      this.miss();
      this.graze = this.time;
    } else this.die(reason);
  }

  private collisions(course: AraraCourse, before: number, s: number, x0: number, y0: number) {
    for (let i = 0; i < course.hazards.length; i++) {
      const h = course.hazards[i]!, bit = 1 << i;
      if (this.crossed & bit || Math.abs(s - h.s) > 4) continue;
      const dx = this.x - x0, ds = s - before, dz = s - h.s;
      const half = h.depth / 2;
      if (h.kind === 'tank') {
        // Distância mínima do segmento ao cilindro. Espera a penetração
        // real ou a tangência, evitando classificar toda frente como raspão.
        const cx = this.x - (h.left + h.right) / 2;
        const t = clamp((cx*dx + dz*ds) / (dx*dx + ds*ds), 0, 1);
        const depth = half + TANK.hoop - Math.hypot(cx - t*dx, dz - t*ds);
        if (depth <= -BODY || this.y >= TANK.top - 0.08) continue;
        if (depth < 0.12 && t === 0) continue;
        this.crossed |= bit;
        this.contact(depth < 0.12, 'Desvie do reservatório');
      } else if (h.kind === 'vault') {
        const front = h.s - half - SKYLIGHT.rim;
        if (s < front - SKYLIGHT.reach) continue;
        this.crossed |= bit;
        if (s <= front && this.grounded && Math.abs(this.y-h.y)<0.1 &&
            this.x >= h.left-SKYLIGHT.rim && this.x <= h.right+SKYLIGHT.rim) {
          this.vault = 3.6;
          this.motion = 'vault';
          this.air = 1;
          this.slide = 0;
          this.signal('vault');
        }
      } else {
        const hurdle = h.kind === 'hurdle', market = h.kind === 'awning';
        const face = half + (hurdle ? HURDLE.lip : BEAM.lip);
        if (dz < -face || dz-ds > face) continue;
        const u = clamp((dz + face)/ds,0,1);
        const x = x0 + dx*u;
        const feet = y0 + (this.y-y0)*u - h.y;
        const inside = Math.min(x - h.left,h.right - x);
        if (hurdle) {
          const depth = inside + HURDLE.cap;
          if (depth <= -BODY || feet >= HURDLE.top - 0.08) continue;
          this.crossed |= bit;
          this.contact(depth < 0.12 || feet >= HURDLE.top-0.2, 'Salte a barreira');
        } else {
          // O poste pode ser mais estreito que um passo a 24 m/s.
          const post = dz >= -BEAM.halfDepth && dz-ds <= BEAM.halfDepth &&
            Math.abs(inside) < BEAM.post + BODY;
          if (post && feet < 2) {
            this.crossed |= bit;
            this.contact(true, 'Desvie do poste', market);
          } else if (inside > -BODY && feet < BEAM.top-0.08 && feet +
              (this.motion === 'slide' ? 0.96 : 1.74) > BEAM.bottom+0.05) {
            this.crossed |= bit;
            this.contact(inside < 0.12, 'Deslize sob o cano', market);
          } else {
            if (this.motion === 'slide' && inside > BODY + BEAM.post) this.sliding |= bit;
            if (dz >= face && this.sliding & bit && this.motion === 'slide' && inside > BODY+BEAM.post) {
              this.crossed |= bit;
              this.reward(1.5, 1.5, 'Rasteira');
            }
          }
        }
      }
      if (this.cause) return;
    }
  }

  step(course: AraraCourse, paceMps?: number) {
    if (this.cause) return;
    const before = this.local;
    this.impact = Math.max(0, this.impact - DT * 5);
    this.stumble = Math.max(0, this.stumble - DT);
    if ((this.boostLeft -= DT) <= 0) this.boost = 0;
    const previousX = this.x, previousY = this.y;
    const pace = this.curve.update(
      this.time,
      profile.baseSpeedMps,
      profile.maxSpeedMps,
      this.distance,
    );
    this.speed = Math.min(profile.maxSpeedMps, (paceMps ?? pace.targetSpeedMps) + this.boost);
    this.steer();
    // Travar apenas o avanço lateral contra a face da rampa. Quem já
    // corre sob a passarela continua apoiado na superfície inferior.
    if (
      this.x !== previousX &&
      this.motion !== 'wall' &&
      course.floor(this.x, before, this.y + 0.19) === -Infinity &&
      course.floor(this.x, before, Infinity) > this.y + 0.19
    ) {
      // Deslize até a face sem sobrepor pisos nem cancelar a inércia.
      let lo = previousX, hi = this.x;
      for (let i=0;i<8;i++) {
        const mid = (lo+hi)*0.5;
        if (course.floor(mid,before,this.y+0.19) > -Infinity) lo=mid;
        else hi=mid;
      }
      this.x = lo;
    }
    const ds = this.speed * DT;
    this.distance += ds;
    if (!this.tower && this.distance >= 106) this.tower = this.time + (106 - before) / this.speed;
    if (this.lap !== this.lastLap) {
      if (!this.finish) this.finish = this.time + (LENGTH - before) / this.speed;
      this.lastLap = this.lap;
      this.crossed = this.sliding = 0;
      this.wallUsed = false;
    }
    this.time += DT;
    this.vertical(course, before, this.local);
    if (!this.cause) this.collisions(course, before, this.local, previousX, previousY);
  }
}

const silent = () => {};

// Captura local de comandos por passo. Regravada a cada carregamento com a
// geometria e o perfil atuais. Nenhuma posição é imposta durante a disputa.
function recordRival() {
  const athlete = new Athlete(silent);
  const xs = new Float32Array(1800);
  const moves: Action[] = [];
  let n = 0;
  athlete.x = -1.98;
  while (!athlete.finish && !athlete.cause && n < xs.length) {
    const d = athlete.distance;
    const c = athlete.controls;
    c.target = d < 98 ? -1.98 : d < 156 ? 1.15 : d < 194 ? 3.7 : d < 235 ? -2 : 2.8;
    c.action = d >= 75 && d < 76 && !athlete.slide ? 'slide' : '';
    xs[n] = c.target;
    moves.push(c.action);
    athlete.step(courseAt(0, 0));
    n++;
  }
  if (!athlete.finish || athlete.cause) throw new Error('Fita da rival sem chegada válida');
  return { xs, moves, finish: athlete.finish };
}

const tape = recordRival();
export class AraraRace {
  readonly player: Athlete;
  readonly rival = new Athlete(silent);
  trainAt = -1;
  result = '';
  margin = 0;
  private tick = 0;
  private behind = false;
  constructor(
    readonly seed = 42,
    readonly duel = true,
    readonly signal: Signal = silent,
  ) {
    this.player = new Athlete(signal);
    this.rival.x = -1.98;
  }

  step() {
    const a = this.player;
    const b = this.rival;
    if (a.cause) return;
    a.step(courseAt(this.seed, a.lap));
    if (this.duel && (!b.finish || b.distance < LENGTH + 24)) {
      b.controls.target = tape.xs[this.tick] ?? 2.8;
      b.controls.action = tape.moves[this.tick] ?? '';
      b.step(courseAt(this.seed, b.lap));
    }
    this.tick++;
    if (this.trainAt < 0 && Math.max(a.distance, b.distance) >= 48) {
      this.trainAt = a.time;
      this.signal('train');
    }
    if (!this.result && this.duel) {
      if (b.distance > a.distance + 0.35) this.behind = true;
      if (this.behind && a.distance > b.distance + 0.35) {
        this.behind = false;
        this.signal('overtake');
      }
    }
    if (a.finish && !this.result) {
      // A fita já conhece a chegada mesmo quando a rival ainda está atrás.
      this.margin = this.duel ? tape.finish - a.finish : 0;
      this.result = !this.duel
        ? 'Percurso completo'
        : Math.abs(this.margin) < 1e-6
          ? 'Empate'
          : this.margin > 0
            ? 'Vitória'
            : '2º lugar';
      this.signal('finish');
    }
  }
}
