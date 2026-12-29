import { DifficultyCurve } from '../../core/difficulty-curve';
import { PARKOUR_PROFILE as profile } from './parkour-profile';
import { EDGE, LENGTH, WALL_X, clamp, courseAt, type AraraCourse } from './arara-course';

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
        input.axis < 0 ||
        input.target < 2.4 ||
        this.local >= 83.5 ||
        this.wallTime >= profile.wallRunDurationSec
      ) {
        const launched = this.buffered === 'jump';
        this.vx = launched ? -4 : -1;
        input.target = Math.min(input.target, launched ? 2.95 : 4.25);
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

    if (this.buffered === 'jump' && (this.grounded || this.air < profile.coyoteTimeSec))
      this.jump(profile.jumpVelocityMps);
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
    if (before < 64 && s >= 64 && this.x >= 3.05 && this.y > 0.8) {
      this.motion = 'wall';
      this.wallTime = 0;
      this.vx = this.vy = 0;
      this.slide = 0;
      this.signal('wall');
    }
    if (this.motion === 'wall') return;
    if (this.grounded && this.x > 0 && before < 178.7 && s >= 178.7) this.jump(12.3, 2);
    if (this.grounded && this.x > 1 && before < 280.8 && s >= 280.8) this.jump(14.5, 3);
    if (this.motion === 'vault') {
      this.vault -= DT;
      this.y = Math.max(0, 1.15 * Math.sin((Math.PI * this.vault) / 0.44));
      if (this.vault <= 0) this.motion = 'run';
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
      if (this.bonus === 1 && this.x >= 2.03 && s >= 89 && this.y >= 0)
        this.reward(2.5, 1.8, 'Voo da Arara');
      if (this.bonus === 2 && this.x > 0) this.reward(2.5, 1.8, 'Salto alto');
      if (this.bonus === 3 && this.x >= 1 && s >= 292) this.reward(2.5, 1.8, 'Salto longo');
      if (this.bonus === -1 || (s > 65 && s < 106 && this.y < -2)) this.miss();
      this.bonus = 0;
    }
    if (this.y < -5) this.die('Queda entre os telhados');
  }

  private collisions(course: AraraCourse, s: number) {
    for (let i = 0; i < course.hazards.length; i++) {
      const h = course.hazards[i]!;
      if (this.crossed & (1 << i)) continue;
      const dz = s - h.s;
      const vault = h.kind === 'vault';
      const tank = h.kind === 'tank';
      const radius = (h.right - h.left) / 2;
      const halfDepth = tank ? radius + 0.27 : h.depth / 2 + 0.25;
      if (dz < (vault ? -2.65 : -halfDepth) || dz > halfDepth) continue;
      const overlap = tank
        ? halfDepth - Math.hypot(this.x - h.left - radius, dz)
        : Math.min(this.x - h.left, h.right - this.x) + 0.27;
      if (overlap <= 0) continue;
      const overhead = h.kind === 'awning' || h.kind === 'pipe';
      const clearance = this.y - h.y;
      if (clearance > (h.kind === 'tank' ? 3.4 : overhead ? 2.1 : 1.05)) continue;
      this.crossed |= 1 << i;
      if (vault) {
        if (this.grounded) {
          this.vault = 0.44;
          this.motion = 'vault';
          this.air = 1;
          this.signal('vault');
        }
      } else if (overhead && this.motion === 'slide') {
        this.reward(1.5, 1.5, 'Rasteira');
      } else if (
        h.kind === 'awning' ||
        (Math.min(this.x - h.left, h.right - this.x) + 0.27 < 0.18 && this.time - this.graze > 3)
      ) {
        this.miss();
        this.graze = this.time;
      } else {
        this.die(
          overhead
            ? 'Deslize sob o cano'
            : h.kind === 'tank'
              ? 'Desvie do reservatório'
              : 'Salte a barreira',
        );
        return;
      }
    }
  }

  step(course: AraraCourse, paceMps?: number) {
    if (this.cause) return;
    const before = this.local;
    this.impact = Math.max(0, this.impact - DT * 5);
    this.stumble = Math.max(0, this.stumble - DT);
    if ((this.boostLeft -= DT) <= 0) this.boost = 0;
    const previousX = this.x;
    this.steer();
    // Travar apenas o avanço lateral contra a face da rampa. Quem já
    // corre sob a passarela continua apoiado na superfície inferior.
    if (
      this.x !== previousX &&
      this.motion !== 'wall' &&
      course.floor(this.x, before, this.y + 0.19) === -Infinity &&
      course.floor(this.x, before, Infinity) > this.y + 0.19
    ) {
      this.x = previousX;
      this.vx = 0;
    }
    const pace = this.curve.update(
      this.time,
      profile.baseSpeedMps,
      profile.maxSpeedMps,
      this.distance,
    );
    this.speed = Math.min(profile.maxSpeedMps, (paceMps ?? pace.targetSpeedMps) + this.boost);
    const ds = this.speed * DT;
    this.distance += ds;
    if (!this.tower && this.distance >= 106) this.tower = this.time + (106 - before) / this.speed;
    if (this.lap !== this.lastLap) {
      if (!this.finish) this.finish = this.time + (LENGTH - before) / this.speed;
      this.lastLap = this.lap;
      this.crossed = 0;
    }
    this.time += DT;
    this.vertical(course, before, this.local);
    if (!this.cause) this.collisions(course, this.local);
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
