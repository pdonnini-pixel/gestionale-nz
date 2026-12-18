// La Sede è un ufficio, non un negozio (Patrizio, 18/12/2026): festivi di legge chiusi,
// orario 9-13 e 14-18 dal lunedì al venerdì, settimana di 5 giorni, niente MODA.
import { describe, expect, it } from 'vitest';
import { costruisciGiorni, opzioniGiorni, regoleDaRiga, regoleDellaSede, oreLavorate, giornoIso } from './turni';
import { pianificaMese } from './pianoMensile';
import { festivitaItaliane } from './ferieRichiesta';

const orari = [1, 2, 3, 4, 5, 6, 7].map((g) => ({
  giorno: g, chiuso: g > 5, apre: '09:00', chiude: '18:00',
  chiusura_dalle: g <= 5 ? '13:00' : null, chiusura_alle: g <= 5 ? '14:00' : null,
}));
const fasce = [1, 2, 3, 4, 5].map((g) => ({ giorno: g, dalle: '09:00', alle: '18:00', persone: 2, origine: 'manuale' }));
const gennaio = Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`);
// settimane intere: dal lunedì 28/12/2026 alla domenica 31/01/2027
const tutte = Array.from({ length: 35 }, (_, i) => new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10));
const regoleSede = regoleDellaSede(regoleDaRiga(null), true);

describe('Sede come ufficio', () => {
  it('i festivi di legge sono chiusi solo in Sede', () => {
    const sede = costruisciGiorni(gennaio, orari, fasce, [], [], null, opzioniGiorni(regoleSede));
    const negozio = costruisciGiorni(gennaio, orari, fasce, [], [], null, opzioniGiorni(regoleDaRiga(null)));
    expect(sede.find((g) => g.data === '2027-01-01')!.chiuso).toBe(true);
    expect(sede.find((g) => g.data === '2027-01-06')!.chiuso).toBe(true);
    expect(sede.find((g) => g.data === '2027-01-07')!.chiuso).toBe(false);
    expect(negozio.find((g) => g.data === '2027-01-06')!.chiuso).toBe(false);
  });

  it('un giorno speciale scritto a mano vince sul festivo', () => {
    const aperto = [{ data: '2027-01-06', chiuso: false, apre: '09:00', chiude: '13:00', persone_extra: 0, nota: 'apertura straordinaria' }];
    const g = costruisciGiorni(gennaio, orari, fasce, aperto, [], null, opzioniGiorni(regoleSede)).find((x) => x.data === '2027-01-06')!;
    expect(g.chiuso).toBe(false);
  });

  it('il piano di gennaio: niente turni nei festivi e nel weekend, contratto su 5 giorni', () => {
    const giorni = costruisciGiorni(tutte, orari, fasce, [], [], null, opzioniGiorni(regoleSede));
    const persone = [
      { id: 'a', oreSettimana: 40, nonDisponibile: new Set<string>(), oreFerie: new Map<string, number>() },
      { id: 'b', oreSettimana: 20, nonDisponibile: new Set<string>(), oreFerie: new Map<string, number>() },
      { id: 'c', oreSettimana: 28, nonDisponibile: new Set<string>(), oreFerie: new Map<string, number>() },
    ];
    const e = pianificaMese({ mese: '2027-01', giorni, persone, regola: 'nessuno', storicoWeekend: new Map(), atteso: new Map(), regole: regoleSede });
    const feste = festivitaItaliane(2027);
    expect(e.turni.length).toBeGreaterThan(0);
    expect(e.turni.some((t) => giornoIso(t.data) > 5 || !!feste[t.data])).toBe(false);
    expect(e.turni.every((t) => t.inizio >= '09:00' && t.fine <= '18:00')).toBe(true);
    // settimana intera senza festivi: 40 ore piene, non 40 x 4/6 come un negozio con il riposo
    expect(e.persone.a.settimane?.['2027-01-11']).toBe(40);
    // settimana dell'Epifania (mercoledì 6): un giorno chiuso, 4 giorni su 5
    expect(e.persone.a.settimane?.['2027-01-04']).toBe(32);
    // mai oltre il contratto
    for (const p of persone) {
      for (const [lun, ore] of Object.entries(e.persone[p.id].settimane ?? {})) {
        const fatte = e.turni.filter((t) => t.employeeId === p.id && t.data >= lun && t.data <= tutte[tutte.indexOf(lun) + 6]).reduce((s, t) => s + oreLavorate(t), 0);
        expect(fatte).toBeLessThanOrEqual(ore + 1e-6);
      }
    }
  }, 60_000);

  it('in ufficio ognuno lavora le sue ore di contratto, anche oltre le persone delle fasce', () => {
    const giorni = costruisciGiorni(tutte, orari, fasce, [], [], null, opzioniGiorni(regoleSede));
    const ore: Record<string, number> = { a: 40, b: 20, c: 28, d: 18, e: 24 };
    const persone = Object.entries(ore).map(([id, o]) => ({ id, oreSettimana: o, nonDisponibile: new Set<string>(), oreFerie: new Map<string, number>() }));
    const e = pianificaMese({ mese: '2027-01', giorni, persone, regola: 'nessuno', storicoWeekend: new Map(), atteso: new Map(), regole: regoleSede });
    const fatte = (id: string, dal: string, al: string) => e.turni.filter((t) => t.employeeId === id && t.data >= dal && t.data <= al).reduce((s, t) => s + oreLavorate(t), 0);
    for (const id of Object.keys(ore)) {
      // settimana intera: tutte le ore del contratto, nessuna in più
      expect(fatte(id, '2027-01-11', '2027-01-17')).toBeCloseTo(ore[id], 6);
      expect(fatte(id, '2027-01-18', '2027-01-24')).toBeCloseTo(ore[id], 6);
    }
    // nessun turno fuori dall'orario dell'ufficio né dentro la pausa pranzo
    expect(e.turni.every((t) => t.inizio >= '09:00' && t.fine <= '18:00' && !(t.inizio > '13:00' && t.inizio < '14:00'))).toBe(true);
  }, 60_000);

  it('un negozio con la pausa pranzo conta le ore, non i minuti (guasto corretto il 18/12/2026)', () => {
    const orariPranzo = [1, 2, 3, 4, 5, 6, 7].map((g) => ({ giorno: g, chiuso: false, apre: '10:00', chiude: '19:00', chiusura_dalle: '13:00', chiusura_alle: '15:30' }));
    const fascePranzo = [1, 2, 3, 4, 5, 6, 7].map((g) => ({ giorno: g, dalle: '10:00', alle: '19:00', persone: 2, origine: 'manuale' }));
    const negozio = regoleDaRiga(null);
    const giorni = costruisciGiorni(tutte, orariPranzo, fascePranzo, [], [], null, opzioniGiorni(negozio));
    const persone = ['a', 'b'].map((id) => ({ id, oreSettimana: 32, nonDisponibile: new Set<string>(), oreFerie: new Map<string, number>() }));
    const e = pianificaMese({ mese: '2027-01', giorni, persone, regola: 'nessuno', storicoWeekend: new Map(), atteso: new Map(), regole: negozio });
    for (const id of ['a', 'b']) {
      const ore = e.turni.filter((t) => t.employeeId === id && t.data >= '2027-01-11' && t.data <= '2027-01-17').reduce((s, t) => s + oreLavorate(t), 0);
      // le fasce chiedono più ore di quante ce ne siano: ognuna arriva al suo contratto, non oltre
      expect(ore).toBeCloseTo(32, 6);
    }
    // il negozio non resta mai scoperto
    for (const g of giorni.filter((x) => x.data >= '2027-01-11' && x.data <= '2027-01-17')) {
      expect(e.turni.some((t) => t.data === g.data)).toBe(true);
    }
  }, 60_000);

  it('in ufficio si lavora tutti i giorni aperti, con il contratto diviso per cinque: niente riposi infrasettimanali', () => {
    const giorni = costruisciGiorni(tutte, orari, fasce, [], [], null, opzioniGiorni(regoleSede));
    const ore: Record<string, number> = { ceni: 40, sabrina: 20, rosseti: 28, denise: 18, sestini: 28 };
    const persone = Object.entries(ore).map(([id, o]) => ({ id, oreSettimana: o, nonDisponibile: new Set<string>(), oreFerie: new Map<string, number>() }));
    const e = pianificaMese({ mese: '2027-01', giorni, persone, regola: 'nessuno', storicoWeekend: new Map(), atteso: new Map(), regole: regoleSede });
    const feste = festivitaItaliane(2027);
    const feriali = gennaio.filter((d) => giornoIso(d) <= 5 && !feste[d]);
    for (const id of Object.keys(ore)) {
      // un turno in ogni giorno feriale aperto, nessuno nei festivi o nel weekend
      expect(e.turni.filter((t) => t.employeeId === id).map((t) => t.data).sort()).toEqual(feriali);
      const sett = (dal: string, al: string) => e.turni.filter((t) => t.employeeId === id && t.data >= dal && t.data <= al).reduce((s, t) => s + oreLavorate(t), 0);
      expect(sett('2027-01-11', '2027-01-17')).toBeCloseTo(ore[id], 6);
      // settimana dell'Epifania: quattro giorni su cinque
      expect(sett('2027-01-04', '2027-01-10')).toBeCloseTo(Math.floor(ore[id] * 4 / 5 * 2 + 1e-9) / 2, 6);
    }
    // ogni giorno il contratto diviso per cinque: Sabrina 4 ore, Ceni 8 (9-18 con la pausa pranzo)
    expect(e.turni.filter((t) => t.employeeId === 'sabrina').every((t) => oreLavorate(t) === 4)).toBe(true);
    expect(e.turni.filter((t) => t.employeeId === 'ceni').every((t) => t.inizio === '09:00' && t.fine === '18:00')).toBe(true);
    // con le fasce da 2 persone dalle 9 alle 18 la Sede non resta mai sotto le due persone
    for (const d of feriali) {
      for (let m = 9 * 60; m < 18 * 60; m += 30) {
        if (m >= 13 * 60 && m < 14 * 60) continue;
        const hh = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        expect(e.turni.filter((t) => t.data === d && t.inizio <= hh && t.fine > hh).length).toBeGreaterThanOrEqual(2);
      }
    }
  }, 60_000);

  it('un turno fisso nel piano del mese conta una volta sola: la settimana arriva al contratto', () => {
    const giorni = costruisciGiorni(tutte, orari, fasce, [], [], null, opzioniGiorni(regoleSede));
    const fisso = { employeeId: 'ceni', data: '2027-01-13', inizio: '09:00', fine: '18:00', pausaMinuti: 60 };
    // come PianiMensili: le ore dei turni fermi entrano in oreTrasferta e il giorno non è libero
    const persone = [{ id: 'ceni', oreSettimana: 40, nonDisponibile: new Set(['2027-01-13']), oreFerie: new Map<string, number>(), oreTrasferta: new Map([['2027-01-13', 8]]) }];
    const e = pianificaMese({ mese: '2027-01', giorni, persone, regola: 'nessuno', storicoWeekend: new Map(), atteso: new Map(), regole: regoleSede, fissi: [fisso] });
    const sett = e.turni.filter((t) => t.data >= '2027-01-11' && t.data <= '2027-01-17');
    expect(sett.map((t) => t.data).sort()).toEqual(['2027-01-11', '2027-01-12', '2027-01-14', '2027-01-15']);
    expect(sett.reduce((a, t) => a + oreLavorate(t), 0) + oreLavorate(fisso)).toBeCloseTo(40, 6);
  }, 60_000);
});
