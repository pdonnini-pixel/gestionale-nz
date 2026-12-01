import { describe, it, expect } from 'vitest';
import { cambiaBlocco, ferieDellaFotografia, fotografaSettimana, giorniBloccati, lunediBloccati, riposiDellaFotografia, turniDellaFotografia } from './settimaneBloccate';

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

describe('fotografia della settimana bloccata (01/12/2026)', () => {
  const turni = [
    { employee_id: 'a', data: '2026-11-30', inizio: '10:00:00', fine: '15:00:00', pausa_minuti: 0, origine: 'manuale', stato: 'pubblicato' },
    { employee_id: 'b', data: '2026-12-02', inizio: '10:00:00', fine: '16:00:00', pausa_minuti: 0, origine: 'proposta', stato: 'bozza' },
    { employee_id: 'a', data: '2026-12-01', inizio: '15:00', fine: '20:00', pausa_minuti: 0, origine: 'manuale', stato: 'bozza', straordinario: true, ore_straordinario: '1.50' },
    { employee_id: 'c', data: '2026-12-03', inizio: '10:00', fine: '18:00', pausa_minuti: 30, origine: 'proposta', stato: 'annullato' },
    { employee_id: 'c', data: '2026-12-07', inizio: '10:00', fine: '18:00', pausa_minuti: 30, origine: 'proposta', stato: 'bozza' },
  ];
  it('tiene solo i giorni del mese della settimana, senza annullati, in ordine e con gli orari a minuti', () => {
    const f = fotografaSettimana(turni, '2026-12-02', '2026-12');
    expect(f.map((t) => `${t.employee_id}|${t.data}|${t.inizio}-${t.fine}`)).toEqual(['a|2026-12-01|15:00-20:00', 'b|2026-12-02|10:00-16:00']);
    expect(f[0]).toMatchObject({ origine: 'manuale', straordinario: true, ore_straordinario: 1.5 });
  });
  it('rilegge la fotografia dal database scartando le righe incomplete', () => {
    const f = fotografaSettimana(turni, '2026-11-30', '2026-12');
    expect(turniDellaFotografia([...f, { data: '2026-12-01' }, null], '2026-11-30', '2026-12')).toEqual(f);
    expect(turniDellaFotografia('x', '2026-11-30', '2026-12')).toEqual([]);
  });
});

describe('proposte di ferie nella fotografia (01/12/2026)', () => {
  it('tiene solo le proposte complete nei giorni del mese della settimana', () => {
    const v = [
      { employeeId: 'a', data: '2026-12-02', voce: 'F01', tipo: 'giornata', ore: 5 },
      { employeeId: 'a', data: '2026-11-30', voce: 'F01', tipo: 'giornata', ore: 5 },
      { employeeId: 'b', data: '2026-12-03', voce: 'F01', tipo: 'mezza', ore: 5 },
      { employeeId: 'b', data: '2026-12-04', voce: 'F01', tipo: 'ore', ore: 0 },
      null,
    ];
    expect(ferieDellaFotografia(v, '2026-11-30', '2026-12')).toEqual([{ employeeId: 'a', data: '2026-12-02', voce: 'F01', tipo: 'giornata', ore: 5 }]);
    expect(ferieDellaFotografia({}, '2026-11-30', '2026-12')).toEqual([]);
  });
});

describe('riposi nella fotografia (01/12/2026)', () => {
  it('tiene i riposi dei giorni del mese della settimana, senza doppioni', () => {
    const v = [
      { employee_id: 'b', data: '2026-12-03' }, { employee_id: 'a', data: '2026-12-01' },
      { employee_id: 'a', data: '2026-12-01' }, { employee_id: 'c', data: '2026-11-30' }, { data: '2026-12-02' },
    ];
    expect(riposiDellaFotografia(v, '2026-11-30', '2026-12')).toEqual([{ employee_id: 'a', data: '2026-12-01' }, { employee_id: 'b', data: '2026-12-03' }]);
    expect(riposiDellaFotografia(null, '2026-11-30', '2026-12')).toEqual([]);
  });
});
