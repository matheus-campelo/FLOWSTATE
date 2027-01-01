import type { PerfMetricsSnapshot } from '../core/contracts';
import { InputTrace } from '../core/input-trace';
import { SessionPerf } from '../core/session-perf';

class Attempt {
  firstDrawCpuMs = 0;
  firstMotionCpuMs: number | null = null;
  firstStumble = '';
  firstStumbleMeters = 0;
  firstStumbleTick = 0;
  route = '';
  ticks = 0;
  trickCount = 0;
  readonly tricks = new Array<string>(32);
  readonly trickMeters = new Float32Array(32);
  result: Record<string, unknown> | null = null;

  constructor(
    readonly number: number, readonly seed: number, readonly kind: string, readonly preset: string,
    readonly width: number, readonly height: number, readonly stepped: boolean, readonly reduced: boolean,
  ) {}

  trick(name: string, meters: number) {
    const slot = this.trickCount++ % this.tricks.length;
    this.tricks[slot] = name;
    this.trickMeters[slot] = meters;
  }

  stumble(name: string, meters: number) {
    if (this.firstStumble) return;
    this.firstStumble = name;
    this.firstStumbleMeters = meters;
    this.firstStumbleTick = this.ticks;
  }

  report() {
    const { tricks, trickMeters, ...data } = this;
    const lastTricks = [];
    for (let i = Math.max(0, this.trickCount - tricks.length); i < this.trickCount; i++) {
      const k = i % tricks.length;
      lastTricks.push({ name: tricks[k], meters: trickMeters[k] });
    }
    return { ...data, lastTricks };
  }
}

/** Só existe em uma sessão solicitada pelo operador. Sem armazenamento persistente ou rede. */
export class LocalReport {
  readonly perf = new SessionPerf();
  readonly trace: InputTrace | null;
  private readonly attempts: Attempt[] = [];
  private number = 0;
  private beganAt = -1;
  current?: Attempt;
  private readonly details: HTMLDetailsElement;
  private readonly source: HTMLTextAreaElement;
  private readonly message: HTMLElement;

  constructor(
    sheet: HTMLElement, includeTouches: boolean,
    readMetrics: () => PerfMetricsSnapshot, readAssetsReady: () => number,
  ) {
    this.trace = includeTouches ? new InputTrace() : null;
    const box = this.details = document.createElement('details');
    box.id = 'local-report';
    box.hidden = true;
    box.innerHTML = `
      <summary>Dados desta sessão</summary>
      <strong></strong>
      <p>Somente nesta aba. ${includeTouches ? 'Inclui os últimos toques na pista.' : 'Sem coordenadas de toque.'}</p>
      <div><button type="button">Copiar</button><button type="button">Salvar JSON</button></div>
      <textarea aria-label="Relatório local em JSON" readonly spellcheck="false"></textarea>
      <p role="status" aria-live="polite"></p>`;
    sheet.appendChild(box);
    const source = this.source = box.querySelector('textarea')!;
    this.message = box.querySelector('[role=status]')!;
    box.ontoggle = () => {
      if (!box.open || box.hidden) return;
      const metrics = readMetrics();
      const perf = this.perf.report();
      const t = perf.total;
      const p95 = !t.frames ? 'sem amostra' : t.p95Ms === null ? '≥100 ms' : t.p95Ms.toFixed(2).replace('.', ',') + ' ms';
      box.querySelector('strong')!.textContent =
        (t.activeMs / 1000).toFixed(1).replace('.', ',') + ' s · p95 ' + p95 + ' · ' + t.peakCalls + ' chamadas';
      source.value = JSON.stringify({
        format: 'flowstate-playtest-v1',
        assetsReadyMs: readAssetsReady() || null,
        sceneReadyCpuMs: metrics.coldStartMs || null,
        jsHeapAtExportMb: metrics.heapUsedMb < 0 ? null : metrics.heapUsedMb,
        perf,
        attemptsStarted: this.number,
        attempts: this.attempts.map(a => a.report()),
        touchTrace: this.trace?.report() ?? null,
      });
      box.scrollIntoView({ block: 'nearest' });
    };
    const buttons = box.querySelectorAll('button');
    buttons[0]!.onclick = async () => {
      try {
        await navigator.clipboard.writeText(source.value);
        this.message.textContent = 'Relatório copiado.';
      } catch {
        source.focus();
        source.select();
        this.message.textContent = 'Texto selecionado. Use Copiar no aparelho.';
      }
    };
    buttons[1]!.onclick = () => {
      const url = URL.createObjectURL(new Blob([source.value], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'flowstate-sessao.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    };
  }

  start(now: number, seed: number, kind: string, preset: string, width: number, height: number, stepped: boolean, reduced: boolean) {
    this.beganAt = now;
    this.current = new Attempt(++this.number, seed, kind, preset, width, height, stepped, reduced);
    if (this.attempts.length >= 64) this.attempts.shift();
    this.attempts.push(this.current);
  }

  frame(now: number, metrics: PerfMetricsSnapshot) {
    this.perf.record(now, metrics);
    if (this.beganAt >= 0 && this.current?.ticks) {
      this.current.firstMotionCpuMs = performance.now() - this.beganAt;
      this.beganAt = -1;
    }
  }

  show(screen: string, snapshot: () => Record<string, unknown>) {
    const visible = screen === 'paused' || screen === 'gameover';
    this.details.open = false;
    this.details.hidden = !visible;
    this.source.value = this.message.textContent = '';
    if (screen === 'playing') this.perf.cut();
    else this.beganAt = -1;
    if (!this.current || !visible) return;
    const s = snapshot();
    this.current.result = {
      screen, meters: s.distanceMeters, modality: s.modality, motion: s.locomotion,
      flow: s.flowScore, links: s.bestBankedLinks, cause: s.cause, trial: s.trial,
    };
  }
}
