import { DEFAULT_CONTROL_CONFIG, type DeathCause } from '../core/contracts';
import { LENGTH } from '../modes/parkour/arara-course';
import { QUALITY_SELECTION_OPTIONS, type QualitySelection } from './hud-state';

type Store = Pick<Storage, 'getItem' | 'setItem'> | null;
const PREFERENCES_KEY = 'arara.settings.v1';
const BEST_KEY = 'arara.best';

export interface RunPreferences {
  audio: boolean;
  buzz: boolean;
  stepped: boolean;
  /** null acompanha o sistema até a primeira escolha explícita do jogador. */
  reduced: boolean | null;
  quality: QualitySelection;
}

export function localStore(): Store {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPreferences(store: Store): RunPreferences {
  const defaults: RunPreferences = {
    audio: true,
    buzz: true,
    stepped: DEFAULT_CONTROL_CONFIG.steppedAnimation15Fps,
    reduced: null,
    quality: 'auto',
  };
  try {
    const raw: unknown = JSON.parse(store?.getItem(PREFERENCES_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return defaults;
    const p = raw as Partial<RunPreferences>;
    if (typeof p.audio === 'boolean') defaults.audio = p.audio;
    if (typeof p.buzz === 'boolean') defaults.buzz = p.buzz;
    if (typeof p.stepped === 'boolean') defaults.stepped = p.stepped;
    if (typeof p.reduced === 'boolean') defaults.reduced = p.reduced;
    if (p.quality && QUALITY_SELECTION_OPTIONS.includes(p.quality)) defaults.quality = p.quality;
  } catch {
    // Arquivos locais e WebViews privadas podem bloquear até a leitura.
  }
  return defaults;
}

export function savePreferences(store: Store, preferences: RunPreferences): void {
  try {
    store?.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
  } catch {
    // As escolhas permanecem válidas para esta sessão.
  }
}

/** Só o fim natural da corrida principal pode chamar finish(). */
export class RunResults {
  best = 0;
  previousBest = 0;
  bestLinks = 0;
  bestComboFlow = 0;

  constructor(private readonly store: Store) {
    try {
      const value = Number(store?.getItem(BEST_KEY));
      if (Number.isSafeInteger(value) && value > 0) this.best = value;
    } catch {
      // Mantém o recorde em memória.
    }
  }

  start(): void {
    this.previousBest = this.best;
    this.bestLinks = this.bestComboFlow = 0;
  }

  bank(links: number, flow: number): void {
    if (flow > 0 && (links > this.bestLinks || (links === this.bestLinks && flow > this.bestComboFlow))) {
      this.bestLinks = links;
      this.bestComboFlow = flow;
    }
  }

  finish(distance: number): void {
    const meters = Math.floor(distance);
    if (!Number.isSafeInteger(meters) || meters <= this.best) return;
    this.best = meters;
    try {
      this.store?.setItem(BEST_KEY, String(meters));
    } catch {
      // A comparação da próxima partida usa o valor em memória.
    }
  }
}

/** Pistas contínuas não têm as faixas da antiga simulação de solvabilidade. */
export function parkourFall(cause: DeathCause) {
  const s = cause.distanceMeters % LENGTH;
  switch (cause.code) {
    case 'gap_fall':
      return {
        reasonPtBr: 'Queda entre os telhados',
        tipPtBr: s < 110
          ? 'Escolha o mercado à esquerda ou a rampa à direita antes do vão.'
          : 'Salte na borda e ajuste a direção no ar para alcançar a próxima laje.',
      };
    case 'frontal_collision':
      return {
        reasonPtBr: 'Colisão com o reservatório',
        tipPtBr: 'Arraste para o lado ao avistar o tanque. Deixe espaço para a curva.',
      };
    case 'overhead_collision':
      return {
        reasonPtBr: 'Batida na passagem baixa',
        tipPtBr: 'Deslize para baixo antes da barra e passe por baixo dela.',
      };
    case 'low_obstacle_trip':
      return {
        reasonPtBr: 'Batida na barreira',
        tipPtBr: 'Deslize para cima um pouco antes da barreira ou contorne pelo lado.',
      };
    case 'double_stumble':
      return {
        reasonPtBr: 'Dois tropeços seguidos',
        tipPtBr: 'Depois de um tropeço, busque espaço livre para recuperar o equilíbrio.',
      };
    default:
      return cause;
  }
}
