import type { Steering } from '../modes/parkour/arara-race';

type Phase = 'down' | 'move' | 'hold' | 'up' | 'cancel';
type Point = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'timeStamp'>;
type Tap = Steering['gesture'];

class Sample {
  phase: Phase = 'down';
  run = 0;
  tick = 0;
  atMs = 0;
  px = 0;
  py = 0;
  width = 0;
  height = 0;
  athleteX = 0;
  meters = 0;
  tap: Tap = '';
  gesture: Tap = '';
  action: Steering['action'] = '';
  target = 0;
}

/** Último trecho de contato no campo de jogo. Nada do teclado, menus ou dispositivo. */
export class InputTrace {
  private readonly samples: Sample[];
  private count = 0;
  private active = -1;
  private originTime = 0;
  private width = 0;
  private height = 0;

  constructor(capacity = 1024) {
    this.samples = Array.from({ length: Math.max(2, capacity) }, () => new Sample());
  }

  /** Chamar após o reconhecedor, só quando o toque inicial foi aceito. */
  record(
    phase: Phase, point: Point | number, run: number, tick: number,
    x: number, meters: number, controls: Steering, tap: Tap = '', width = 0, height = 0,
  ) {
    if (phase === 'down' && typeof point !== 'number') {
      this.active = point.pointerId;
      this.originTime = point.timeStamp;
      this.width = width;
      this.height = height;
    }
    if (this.active < 0 || (typeof point !== 'number' && point.pointerId !== this.active)) return;
    const p = this.samples[this.count % this.samples.length]!;
    const last = this.samples[(this.count - 1) % this.samples.length];
    p.phase = phase;
    p.run = run;
    p.tick = tick;
    p.atMs = (typeof point === 'number' ? point : point.timeStamp) - this.originTime;
    p.px = typeof point === 'number' ? last!.px : point.clientX;
    p.py = typeof point === 'number' ? last!.py : point.clientY;
    p.width = this.width;
    p.height = this.height;
    p.athleteX = x;
    p.meters = meters;
    p.tap = tap;
    p.gesture = controls.gesture;
    p.action = controls.action;
    p.target = controls.target;
    this.count++;
    if (phase === 'up' || phase === 'cancel') this.active = -1;
  }

  report() {
    const samples = [];
    const discarded = Math.max(0, this.count - this.samples.length);
    for (let i = discarded; i < this.count; i++) {
      samples.push({ ...this.samples[i % this.samples.length]! });
    }
    return { discarded, samples };
  }
}

export type TraceSample = ReturnType<InputTrace['report']>['samples'][number];
