import { describe, it, expect } from 'vitest';
import { ottimizzaSettimana, nienteRiposoInFerie, PESI } from './ottimizzaTurni';
import { REGOLE_DEFAULT, type GiornoPiano, type PersonaTurni, type Turno } from './turni';

// Regole dei riposi del 01/12/2026 (Patrizio)
const date = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
const giorno = (d: string, i: number): GiornoPiano => ({
  data: d, giorno: i + 1, chiuso: false, apre: 600, chiude: 1200,
  fabbisogno: new Array(20).fill(1), esatto: new Array(20).fill(1), minimo: new Array(20).fill(1), nota: null, speciale: false, evento: null,
} as GiornoPiano);

describe('riposi: ferie di una collega e ordine dei pesi (01/12/2026)', () => {
  it("l'ordine dei pesi: fasce > giorno di ferie di una collega > MODA > straordinario > secondo riposo", () => {
    expect(PESI.sottoMinimo).toBeGreaterThan(PESI.riposoGiornoFerie);
    expect(PESI.riposoGiornoFerie).toBeGreaterThan(PESI.scoperta);
    expect(PESI.scoperta).toBeGreaterThan(PESI.straordinario);
    expect(PESI.straordinario).toBeGreaterThan(PESI.riposoMancante);
    expect(PESI.weekendLibero).toBeGreaterThan(PESI.riposoGiornoFerie);
    // Patrizio, 01/12/2026: fra festivo di un feriale e giorno di ferie di una collega vince la regola delle ferie
    expect(PESI.riposoGiornoFerie).toBeGreaterThan(PESI.festivoLibero);
  });

  it('nel giorno di ferie di una collega le altre lavorano tutte', () => {
    const giorni = date.map(giorno);
    const giovedi = '2026-12-17';
    const persone: PersonaTurni[] = [
      { id: 'a', ore: 24, nonDisponibile: new Set() },
      { id: 'b', ore: 24, nonDisponibile: new Set() },
      { id: 'd', ore: 24, nonDisponibile: new Set() },
      { id: 'c', ore: 24, nonDisponibile: new Set([giovedi]) }, // in ferie giovedi'
    ];
    const conRegola = ottimizzaSettimana(giorni, [] as Turno[], persone, REGOLE_DEFAULT, { giorniFerie: new Set([giovedi]) });
    const inTurno = new Set(conRegola.filter((t) => t.data === giovedi).map((t) => t.employeeId));
    expect(inTurno.has('a')).toBe(true);
    expect(inTurno.has('b')).toBe(true);
    expect(inTurno.has('d')).toBe(true);
    expect(inTurno.has('c')).toBe(false);
  });

  it("l'ultimo passo dà un turno a chi riposa nel giorno di ferie di una collega", () => {
    const giorni = date.map(giorno);
    const giovedi = '2026-12-17';
    const persone: PersonaTurni[] = [
      { id: 'a', ore: 24, nonDisponibile: new Set() },
      { id: 'b', ore: 24, nonDisponibile: new Set() },
      { id: 'd', ore: 24, nonDisponibile: new Set() },
      { id: 'c', ore: 24, nonDisponibile: new Set([giovedi]) },
    ];
    // senza la regola qualcuna riposa giovedi'
    const senza = ottimizzaSettimana(giorni, [] as Turno[], persone, REGOLE_DEFAULT, {});
    expect(new Set(senza.filter((t) => t.data === giovedi).map((t) => t.employeeId)).size).toBeLessThan(3);
    const dopo = nienteRiposoInFerie(giorni, senza, persone, REGOLE_DEFAULT, { giorniFerie: new Set([giovedi]) });
    const inTurno = new Set(dopo.filter((t) => t.data === giovedi).map((t) => t.employeeId));
    expect([...inTurno].sort()).toEqual(['a', 'b', 'd']);
    // i turni nuovi rispettano il minimo di 4 ore
    for (const t of dopo) expect(Number(t.fine.slice(0, 2)) * 60 + Number(t.fine.slice(3)) - (Number(t.inizio.slice(0, 2)) * 60 + Number(t.inizio.slice(3)))).toBeGreaterThanOrEqual(240);
  });
});
