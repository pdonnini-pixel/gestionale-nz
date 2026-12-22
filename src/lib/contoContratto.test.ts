// Il contratto della settimana, uno solo per motore, giro, piano settimanale e stampe (Patrizio, 22/12/2026).
import { describe, expect, it } from 'vitest';
import { contoContratto } from './contoContratto';
import { contrattoDellaSettimana, pianificaMese, servizioNellaSettimana } from './pianoMensile';
import { costruisciContesto, oreDisponibiliSettimana } from './giroTurni';
import { REGOLE_DEFAULT, giorniDellaSettimana, giornoIso, type GiornoPiano } from './turni';

const R = { ...REGOLE_DEFAULT, pausaMinuti: 30, pausaLungaMinuti: 30 };
const SEDE = { ...R, ufficio: true, giorniLavoroMax: 5 };
const giorno = (data: string, chiuso = false): GiornoPiano => ({ data, giorno: giornoIso(data), chiuso, apre: 600, chiude: 1200, fabbisogno: new Array(20).fill(1), nota: null, speciale: false });
const DIC = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
const conto = (ore: number, sett: string[], chiusi: string[], opz: { ferie?: Record<string, number>; fuori?: number; giornoFuori?: string; regole?: typeof R; servizio?: (d: string) => boolean } = {}) =>
  contoContratto('a', ore, sett, new Set(chiusi), Object.entries(opz.ferie ?? {}).map(([data, o]) => ({ employee_id: 'a', data, ore: o, tipo: 'giornata' })), [], opz.fuori ? [{ data: opz.giornoFuori ?? sett[0], ore: opz.fuori }] : [], opz.regole ?? R, opz.servizio);

describe('contoContratto', () => {
  const capodanno = giorniDellaSettimana('2026-12-28');
  it('settimana di Capodanno: 29,5 di 35 ore, con e senza ore gia\' fatte nell\'altro mese', () => {
    expect(conto(35, capodanno, ['2027-01-01']).dovute).toBe(29.5);
    expect(conto(35, capodanno, ['2027-01-01'], { fuori: 13.5 })).toMatchObject({ resto: 16, dovute: 29.5, fuoriServizio: 0 });
  });
  it('se l\'altro mese ha superato il contratto l\'eccedenza resta visibile', () => {
    expect(conto(20, capodanno, ['2027-01-01'], { fuori: 21 })).toMatchObject({ resto: 0, dovute: 17 });
  });
  it('una ferie nel giorno chiuso non si toglie due volte', () => {
    expect(conto(40, capodanno, ['2027-01-01'], { ferie: { '2027-01-01': 6.67 } }).dovute).toBe(33.5);
  });
  it('in Sede il fine settimana non toglie niente e il festivo vale un quinto', () => {
    const chiusi = ['2027-01-01', '2027-01-02', '2027-01-03'];
    expect(conto(40, capodanno, chiusi, { regole: SEDE })).toMatchObject({ chiuse: 8, dovute: 32, fuoriServizio: 0 });
    expect(contrattoDellaSettimana(40, capodanno, new Set(chiusi), SEDE, (d) => d >= '2026-12-31')).toEqual({ contratto: 16, chiuse: 8 });
    // una ferie scritta di sabato non toglie ore
    expect(conto(40, capodanno, chiusi, { regole: SEDE, ferie: { '2027-01-02': 8 } }).dovute).toBe(32);
  });
});

describe('assunta a meta\' settimana (De Vittori, 30 ore, dal 16/12/2026)', () => {
  const servizio = (d: string) => d >= '2026-12-16';
  const lunedi = ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'];
  const base = [...lunedi.flatMap(giorniDellaSettimana)].map((d) => giorno(d));
  it('motore, giro e piano settimanale danno le stesse ore', () => {
    const fuori = new Map([['b', new Map([['2026-11-30', 8]])]]);
    const persona = (id: string, inServizio?: Set<string>) => ({ id, oreSettimana: 30, nonDisponibile: new Set(DIC.filter((d) => inServizio && !inServizio.has(d))), oreFerie: new Map<string, number>(), inServizio });
    const esito = pianificaMese({ mese: '2026-12', giorni: base, atteso: new Map(), regole: R, regola: 'nessuno', storicoWeekend: new Map(), oreFuoriMese: fuori,
      persone: [persona('a', new Set(DIC.filter(servizio))), persona('b'), persona('c')] } as unknown as Parameters<typeof pianificaMese>[0]);
    const ctx = costruisciContesto({ mese: '2026-12', dateMese: DIC, giorniBase: base, atteso: new Map(), extra: new Map(), regole: R,
      persone: [{ id: 'a', nome: 'A', oreSett: 30, nonDisponibile: new Set(), ferieOre: new Map(), trasfOre: new Map(), fuoriServizio: DIC.filter((d) => !servizio(d)) }],
      oreFuoriMese: new Map(), guida: { responsabile: null, vice: null }, giornoLibero: new Map(), lunediPrima: [], fonte: 'fasce' });
    const attese: Record<string, number> = { '2026-11-30': 0, '2026-12-07': 0, '2026-12-14': 25, '2026-12-21': 30 };
    for (const [lun, ore] of Object.entries(attese)) {
      const sett = giorniDellaSettimana(lun);
      expect(esito.persone.a.settimane?.[lun]).toBeCloseTo(ore, 5);
      expect(oreDisponibiliSettimana(ctx.persone[0], lun, DIC, ctx)).toBe(ore);
      expect(conto(30, sett, [], { servizio: servizioNellaSettimana(sett.filter((d) => d.startsWith('2026-12')), servizio) })).toMatchObject({ resto: ore, fuoriServizio: 30 - ore });
    }
  });
});

describe('cambia negozio a meta\' settimana: i giorni nell\'altro negozio non si tolgono due volte', () => {
  const sett = giorniDellaSettimana('2026-12-07');
  const servizio = (d: string) => d >= '2026-12-10';
  it('una ferie presa quando era nell\'altro negozio non toglie ore qui', () => {
    expect(conto(40, sett, [], { servizio, ferie: { '2026-12-07': 6.67 } })).toMatchObject({ resto: 27, assenze: 0 });
    expect(conto(40, sett, [], { servizio, ferie: { '2026-12-11': 6.67 } }).resto).toBe(20);
  });
  it('un turno dell\'altro mese nell\'altro negozio nemmeno, e non diventa straordinario', () => {
    const cav = giorniDellaSettimana('2026-11-30');
    const qui = servizioNellaSettimana(cav.slice(1), (d) => d >= '2026-12-03');
    expect(conto(40, cav, [], { servizio: qui, fuori: 8, giornoFuori: '2026-11-30' })).toMatchObject({ resto: 27, dovute: 35 });
  });
  it('motore e giro danno le stesse ore', () => {
    const base = ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'].flatMap(giorniDellaSettimana).map((d) => giorno(d));
    const ferieOre = new Map([['2026-12-07', 6.67]]);
    const p = { id: 'a', oreSettimana: 40, nonDisponibile: new Set(DIC.filter((d) => !servizio(d))), oreFerie: ferieOre, inServizio: new Set(DIC.filter(servizio)) };
    const esito = pianificaMese({ mese: '2026-12', giorni: base, atteso: new Map(), regole: R, regola: 'nessuno', storicoWeekend: new Map(),
      persone: [p, { ...p, id: 'b', nonDisponibile: new Set(), oreFerie: new Map(), inServizio: undefined }] } as unknown as Parameters<typeof pianificaMese>[0]);
    expect(esito.persone.a.ferie).toBeLessThan(0.01);
    const ctx = costruisciContesto({ mese: '2026-12', dateMese: DIC, giorniBase: base, atteso: new Map(), extra: new Map(), regole: R,
      persone: [{ id: 'a', nome: 'A', oreSett: 40, nonDisponibile: new Set(), ferieOre, trasfOre: new Map(), fuoriServizio: DIC.filter((d) => !servizio(d)) }],
      oreFuoriMese: new Map(), guida: { responsabile: null, vice: null }, giornoLibero: new Map(), lunediPrima: [], fonte: 'fasce' });
    expect(oreDisponibiliSettimana(ctx.persone[0], '2026-12-07', DIC, ctx)).toBe(27);
  });
});
