import { describe, expect, it } from 'vitest';
import { RunResults, parkourFall, readPreferences, savePreferences } from './run-session';
import { formatQuaseRecordMessage } from './hud-state';
import { AraraRace } from '../modes/parkour/arara-race';

function makeStore() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe('Resumo da tentativa', () => {
  it('compara com o recorde anterior sem inventar um metro de diferença', () => {
    const store = makeStore();
    store.setItem('arara.best', '142');
    const results = new RunResults(store);
    results.start();
    results.finish(143.35);
    expect(results.previousBest).toBe(142);
    expect(results.best).toBe(143);
    results.start();
    results.finish(143.99);
    expect(formatQuaseRecordMessage(143.99, results.previousBest)).toBe('Você igualou seu recorde!');
    results.finish(39);
    expect(new RunResults(store).best).toBe(143);
  });

  it('conta só a maior sequência confirmada, com desempate pelo Flow', () => {
    const results = new RunResults(null);
    const a = new AraraRace(42).player;
    const combo = a.combo;
    a.eventBus.on('combo:cash_in', ev => results.bank(ev.chainCount, ev.bankedFlow));
    results.start();
    combo.addLink('Salto', 30);
    combo.addLink('Giro', 50);
    combo.bail('stumble');
    expect(results.bestLinks).toBe(0);
    combo.addLink('Salto', 30);
    combo.cashIn();
    expect(results.bestLinks).toBe(1);
    results.bank(3, 200);
    results.bank(2, 300);
    results.bank(3, 180);
    expect(results.bestComboFlow).toBe(200);
    results.bank(3, 220);
    expect(results.bestComboFlow).toBe(220);
    results.start();
    expect(results.bestLinks + results.bestComboFlow).toBe(0);
  });

  it('não grava tentativas abandonadas e tolera valores inválidos', () => {
    const store = makeStore();
    for (const corrupt of ['NaN', 'Infinity', '-8', '23.3', '']) {
      store.setItem('arara.best', corrupt);
      const results = new RunResults(store);
      results.start();
      results.bank(2, 330);
      results.start();
      results.finish(Infinity);
      expect(results.best).toBe(0);
      expect(store.getItem('arara.best')).toBe(corrupt);
    }
  });

  it('mostra uma dica do percurso contínuo conforme o vão onde houve queda', () => {
    const a = new AraraRace(42).player;
    a.die('Queda entre os telhados');
    const cause = a.deathCause!;
    expect(parkourFall({ ...cause, distanceMeters: 430 }).tipPtBr).toContain('mercado');
    expect(parkourFall({ ...cause, distanceMeters: 287 }).tipPtBr).toContain('borda');
  });
});

describe('Preferências locais', () => {
  it('preserva escolhas explícitas e deixa movimento seguir o sistema até ser escolhido', () => {
    const store = makeStore();
    const original = readPreferences(store);
    expect(original.reduced).toBeNull();
    const changed = { ...original, audio: false, buzz: false, stepped: false, reduced: true, quality: 'low' as const };
    savePreferences(store, changed);
    expect(readPreferences(store)).toEqual(changed);
  });

  it('recupera campos válidos e ignora configurações corrompidas', () => {
    const defaults = readPreferences(null);
    expect(readPreferences({ ...makeStore(), getItem: () => '[' })).toEqual(defaults);
    const corrupt = () => JSON.stringify({ buzz: false, stepped: 'false', quality: 'hi', audio: 0 });
    expect(readPreferences({ ...makeStore(), getItem: corrupt })).toEqual({ ...defaults, buzz: false });
  });

  it('mantém a sessão jogável quando o armazenamento nega leitura e escrita', () => {
    const denied = () => { throw new Error('private'); };
    const store = { getItem: denied, setItem: denied };
    const prefs = readPreferences(store);
    expect(prefs).toEqual(readPreferences(null));
    expect(() => savePreferences(store, prefs)).not.toThrow();
    const results = new RunResults(store);
    results.start();
    results.finish(180);
    results.start();
    expect(results.previousBest).toBe(180);
  });
});
