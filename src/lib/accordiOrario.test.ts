import { describe, it, expect } from 'vitest';
import { fasciaIl, orePossibiliSettimana, puoLavorareIl, testoAccordo, type Accordo } from './accordiOrario';
import { REGOLE_DEFAULT } from './turni';

// Queste prove sono nate prima del 27/11/2026: tetto di 10 ore lavorate e lunedì pianificato come gli altri
// giorni. Le regole nuove (turno massimo 8 ore, lunedì fisso) hanno le loro prove in lunediFisso.test.ts.
Object.assign(REGOLE_DEFAULT, { turnoMaxOre: 10, lunediFisso: false });

const accordo = (x: Partial<Accordo>): Accordo => ({ giorni: [1, 2, 3, 4, 5, 6, 7], fasce: {}, validoDal: null, validoAl: null, nota: null, ...x });
const aperto10 = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((g) => [g, { apre: 600, chiude: 1200 }]));

describe('accordi con il dipendente', () => {
  it('riassunto breve per la pagina', () => {
    expect(testoAccordo(accordo({ giorni: [6, 7] }))).toBe('solo sab e dom');
    expect(testoAccordo(accordo({ giorni: [1, 3, 4, 5, 6, 7], fasce: { 4: [{ dalle: '14:00', alle: '20:00' }] } }))).toBe('mar mai · gio 14-20');
    expect(testoAccordo(accordo({}))).toBe('sempre disponibile');
  });

  it('giorni e fasce valgono solo nelle date di validita\'', () => {
    const m = new Map([['a', accordo({ giorni: [1, 3, 4, 5, 6, 7], fasce: { 4: [{ dalle: '14:00', alle: '20:00' }] }, validoDal: '2026-11-01', validoAl: '2026-11-30' })]]);
    expect(puoLavorareIl(m, 'a', '2026-11-03')).toBe(false); // martedi'
    expect(puoLavorareIl(m, 'a', '2026-12-01')).toBe(true); // accordo scaduto
    expect(puoLavorareIl(m, 'b', '2026-11-03')).toBe(true); // senza accordo: sempre
    expect(fasciaIl(m, 'a', '2026-11-05')).toEqual({ dalle: 840, alle: 1200 }); // giovedi'
    expect(fasciaIl(m, 'a', '2026-11-06')).toBeNull();
  });

  it('ore possibili a settimana contro il contratto', () => {
    // senza vincoli, negozio aperto 10 ore: 6 giorni da 9 ore e mezza lavorate (mezz'ora di pausa)
    expect(orePossibiliSettimana(null, aperto10)).toBe(57);
    // solo dalle 16 alle 20 tutti i giorni: 4 ore al giorno, 6 giorni = 24
    const sera = accordo({ fasce: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((g) => [g, [{ dalle: '16:00', alle: '20:00' }]])) });
    expect(orePossibiliSettimana(sera, aperto10)).toBe(24);
    // una fascia di 3 ore non basta per il turno minimo di 4
    const corta = accordo({ giorni: [1], fasce: { 1: [{ dalle: '17:00', alle: '20:00' }] } });
    expect(orePossibiliSettimana(corta, aperto10)).toBe(0);
  });
});

describe('quando lavora: festivi e giorni speciali (Patrizio, 30/11/2026)', () => {
  // «Daria Pampaloni lavora solo il mercoledì, venerdì, sabato, domenica e festivi»
  const daria = accordo({ giorni: [3, 5, 6, 7], festivi: true });
  const m = new Map([['d', daria]]);
  it('nei suoi giorni lavora, negli altri no', () => {
    expect(puoLavorareIl(m, 'd', '2026-12-02')).toBe(true); // mercoledi'
    expect(puoLavorareIl(m, 'd', '2026-12-01')).toBe(false); // martedi'
    expect(puoLavorareIl(m, 'd', '2026-12-10')).toBe(false); // giovedi'
  });
  it('un festivo fuori dai suoi giorni lo lavora solo con «festivi»', () => {
    expect(puoLavorareIl(m, 'd', '2026-12-08')).toBe(true); // Immacolata, martedi'
    expect(puoLavorareIl(new Map([['d', { ...daria, festivi: false }]]), 'd', '2026-12-08')).toBe(false);
  });
  it('un giorno speciale fuori dai suoi giorni lo lavora solo con «giorni speciali»', () => {
    const speciale = (d: string) => d === '2026-12-14';
    expect(puoLavorareIl(m, 'd', '2026-12-14', speciale)).toBe(false); // lunedi', senza la scelta
    expect(puoLavorareIl(new Map([['d', { ...daria, speciali: true }]]), 'd', '2026-12-14', speciale)).toBe(true);
    expect(puoLavorareIl(new Map([['d', { ...daria, speciali: true }]]), 'd', '2026-12-15', speciale)).toBe(false);
  });
  it('il riassunto lo dice', () => {
    expect(testoAccordo(daria)).toBe('lun, mar, gio mai · anche festivi');
    expect(testoAccordo(accordo({ festivi: true }))).toBe('sempre disponibile');
  });
});

import { oreEMinuti } from './turni';
describe('ore e minuti (Patrizio, 30/11/2026)', () => {
  it('gli straordinari si scrivono in ore e minuti', () => {
    expect(oreEMinuti(2.3333)).toBe("2 h 20'");
    expect(oreEMinuti(3)).toBe('3 h');
    expect(oreEMinuti(0.75)).toBe("45'");
    expect(oreEMinuti(1.5)).toBe("1 h 30'");
  });
});
