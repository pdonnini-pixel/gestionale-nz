import { describe, it, expect } from 'vitest';
import { cambiaBlocco, giorniBloccati, lunediBloccati } from './settimaneBloccate';

describe('settimane bloccate del piano del mese', () => {
  it('senza blocchi salvati: nessun giorno bloccato', () => {
    expect(lunediBloccati(undefined)).toEqual([]);
    expect(giorniBloccati(null).size).toBe(0);
  });
  it('la settimana a cavallo 30/11-6/12 blocca anche i giorni di dicembre', () => {
    const g = giorniBloccati(['2026-11-30']);
    expect([...g].sort()).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.has('2026-12-07')).toBe(false);
  });
  it('bloccare due volte non duplica, sbloccare toglie solo quella settimana', () => {
    const una = cambiaBlocco([], '2026-11-30', true);
    const due = cambiaBlocco(una, '2026-12-14', true);
    expect(cambiaBlocco(due, '2026-11-30', true)).toEqual(['2026-11-30', '2026-12-14']);
    expect(cambiaBlocco(due, '2026-11-30', false)).toEqual(['2026-12-14']);
  });
  it('un giorno qualsiasi della settimana vale come il suo lunedì', () => {
    expect(cambiaBlocco([], '2026-12-03', true)).toEqual(['2026-11-30']);
  });
  it('valori sporchi nel riepilogo non rompono niente', () => {
    expect(lunediBloccati(['2026-11-30', 7, null, 'ciao', '2026-11-30'])).toEqual(['2026-11-30']);
    expect(lunediBloccati('2026-11-30')).toEqual([]);
  });
});
