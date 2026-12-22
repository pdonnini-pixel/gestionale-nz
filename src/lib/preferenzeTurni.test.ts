import { describe, it, expect } from 'vitest';
import { aggiornaSaldo, chiaveSaldo, vantaggi } from './preferenzeTurni';
import { scegliLunedi } from './lunediFisso';
import { contoSettimana, ottimizzaSettimana } from './ottimizzaTurni';
import { REGOLE_DEFAULT, type GiornoPiano, type PersonaTurni, type Turno } from './turni';

// Il giorno preferito è una richiesta, non un obbligo: chi chiede lo stesso giorno gira (Patrizio, 22/12/2026).
const R = { ...REGOLE_DEFAULT, pausaMinuti: 30, pausaLungaMinuti: 30 };
const giorno = (data: string, g: number, persone = 1): GiornoPiano => ({
  data, giorno: g, chiuso: false, apre: 600, chiude: 1110, fabbisogno: new Array(17).fill(persone), minimo: new Array(17).fill(persone), nota: null, speciale: false,
});
const persona = (id: string, ore = 40): PersonaTurni => ({ id, ore, nonDisponibile: new Set() });
const t = (employeeId: string, data: string): Turno => ({ employeeId, data, inizio: '10:00', fine: '18:30', pausaMinuti: 30 });

describe('il conto dei giorni preferiti', () => {
  it('avuto +1, lavorato -1; ferie e settimane senza turni non contano; sabato e domenica nemmeno', () => {
    const s = new Map<string, number>();
    aggiornaSaldo(s, [t('a', '2027-02-03'), t('b', '2027-02-04'), t('a', '2027-02-06')], ['a', 'b', 'c']);
    expect(s.get(chiaveSaldo('a', 3))).toBe(-1);
    expect(s.get(chiaveSaldo('b', 3))).toBe(1);
    expect(s.has(chiaveSaldo('c', 3))).toBe(false); // nessun turno in quella settimana
    expect(s.has(chiaveSaldo('b', 6))).toBe(false);
    const f = new Map<string, number>();
    aggiornaSaldo(f, [t('a', '2027-02-03')], ['a', 'b'], (id) => id === 'b');
    expect(f.has(chiaveSaldo('b', 3))).toBe(false); // in ferie
  });

  it('il vantaggio si misura fra chi chiede il giorno, al massimo 3; da sola non gira nessuno', () => {
    const s = new Map([[chiaveSaldo('a', 3), 6], [chiaveSaldo('b', 3), -1], [chiaveSaldo('c', 3), 0]]);
    expect([...vantaggi(['a', 'b', 'c'], 3, s)]).toEqual([['a', 3], ['b', 0], ['c', 1]]);
    expect(vantaggi(['a'], 3, s).get('a')).toBe(0);
    expect(vantaggi(['a', 'b'], 3, undefined).get('a')).toBe(0);
  });
});

describe('chi chiede lo stesso giorno gira', () => {
  it('settimana per settimana il mercoledì tocca a persone diverse', () => {
    const saldo = new Map<string, number>();
    const libere: string[] = [];
    const persone = [persona('a'), persona('b'), persona('c')];
    const riposi = { preferiti: new Map([['a', [3]], ['b', [3]], ['c', [3]]]) };
    for (let w = 0; w < 6; w++) {
      const data = new Date(Date.UTC(2027, 1, 3 + 7 * w)).toISOString().slice(0, 10);
      const gg = [giorno(data, 3, 2)]; // servono due persone: una sola può essere libera
      const esce = ottimizzaSettimana(gg, [t('a', data), t('b', data)], persone, R, { riposi, prefSaldo: saldo, giri: 1500 });
      expect(new Set(esce.map((x) => x.employeeId)).size).toBe(2);
      libere.push(['a', 'b', 'c'].find((id) => !esce.some((x) => x.employeeId === id))!);
      aggiornaSaldo(saldo, esce, ['a', 'b', 'c'], () => false);
    }
    expect(new Set(libere.slice(0, 3)).size, libere.join()).toBe(3);
    expect(new Set(libere.slice(3)).size, libere.join()).toBe(3);
  });

  it('se c\'è posto hanno il giorno tutte e due, anche chi lo ha già avuto', () => {
    const data = '2027-02-03';
    const riposi = { preferiti: new Map([['a', [3]], ['b', [3]]]) };
    const saldo = new Map([[chiaveSaldo('a', 3), 4], [chiaveSaldo('b', 3), -4]]);
    const esce = ottimizzaSettimana([giorno(data, 3, 2)], [t('a', data), t('b', data)], ['a', 'b', 'c', 'd'].map((id) => persona(id)), R, { riposi, prefSaldo: saldo, giri: 2000 });
    expect([...new Set(esce.map((x) => x.employeeId))].sort()).toEqual(['c', 'd']);
  });

  it('la preferenza non pesa mai più di prima', () => {
    const data = '2027-02-03';
    const riposi = { preferiti: new Map([['a', [3]], ['b', [3]]]) };
    const persone = [persona('a'), persona('b')];
    const senza = contoSettimana([giorno(data, 3)], [t('b', data)], persone, R, { riposi });
    for (const n of [-9, 0, 9]) {
      expect(contoSettimana([giorno(data, 3)], [t('b', data)], persone, R, { riposi, prefSaldo: new Map([[chiaveSaldo('b', 3), n]]) })).toBeLessThanOrEqual(senza);
    }
  });

  it('il lunedì: fra chi lo chiede libero lavora chi lo ha già avuto', () => {
    const g: GiornoPiano = { ...giorno('2027-02-01', 1), chiude: 1200, fabbisogno: new Array(20).fill(1) };
    const persone = ['a', 'b', 'c'].map((id) => persona(id));
    const riposi = { preferiti: new Map([['a', [1]], ['b', [1]], ['c', [1]]]) };
    for (const indietro of ['a', 'b', 'c']) {
      const prefSaldo = new Map(['a', 'b', 'c'].map((id) => [chiaveSaldo(id, 1), id === indietro ? -2 : 1]));
      const due = scegliLunedi({ g, persone, regole: R, riposi, prefSaldo })!;
      expect(due.map((x) => x.employeeId)).not.toContain(indietro);
    }
  });

  it('il lunedì vincono le preferenze: in 5 con 3 richieste lavorano sempre le altre due', () => {
    const g: GiornoPiano = { ...giorno('2027-02-01', 1), chiude: 1200, fabbisogno: new Array(20).fill(1) };
    const persone = ['resp', 'vice', 'c', 'd', 'e'].map((id) => persona(id));
    const riposi = { preferiti: new Map([['vice', [1]], ['d', [1]], ['e', [1]]]) };
    const stessa = ['c|resp', 'c|resp', 'c|resp'];
    const base = { g, persone, regole: R, riposi, guida: { responsabile: 'resp', vice: 'vice' }, lunediPrima: stessa };
    // la stessa coppia da tre lunedì, e chi chiede il lunedì lo ha sempre avuto: lo ha ancora
    const prefSaldo = new Map(['vice', 'd'].map((id) => [chiaveSaldo(id, 1), 9]));
    expect(scegliLunedi({ ...base, prefSaldo })!.map((x) => x.employeeId).sort()).toEqual(['c', 'resp']);
    // senza richieste la coppia cambia come prima
    expect(scegliLunedi({ ...base, riposi: {} })!.map((x) => x.employeeId).sort()).not.toEqual(['c', 'resp']);
    // le regole restano sopra: con la referente assente una fra referente e vice deve esserci, e tocca alla vice
    const senzaResp = persone.map((p) => (p.id === 'resp' ? { ...p, nonDisponibile: new Set([g.data]) } : p));
    expect(scegliLunedi({ ...base, persone: senzaResp })!.map((x) => x.employeeId).sort()).toEqual(['c', 'vice']);
  });
});
