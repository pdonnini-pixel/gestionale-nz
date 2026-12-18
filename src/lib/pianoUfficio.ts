// La Sede è un ufficio, non un negozio (Patrizio, 18/12/2026: «Perché applichi ai dipendenti della sede
// le regole per i dipendenti dei negozi? Quale logica ti sembra di dare un giorno libero pianificato a un
// dipendente che lavora dal lunedì al venerdì?»).
//
// In ufficio non ci sono turni a rotazione, riposi infrasettimanali, turno minimo di 4 ore, MODA o
// lunedì fisso: ognuno lavora TUTTI i giorni aperti in cui è disponibile, con le ore di contratto divise
// in parti uguali sui cinque giorni (un festivo chiuso o una ferie tolgono la loro quota). Chi ha meno di
// una giornata piena lavora la mattina o il pomeriggio, dove le fasce di «Fabbisogno e traffico» hanno
// ancora bisogno di qualcuno; chi supera le ore della mattina attraversa la pausa pranzo.

import { limitiPersona, pausaDelTurno, type GiornoPiano, type PersonaTurni, type RegoleTurni, type Turno } from './turni';

const SLOT = 30;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minuti = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** Giorni di lavoro della settimana in ufficio: le ore settimanali si dividono per questi. */
export const GIORNI_UFFICIO = 5;

/** Mezz'ore lavorate di un turno da `s` a `e` nel giorno (la pausa pranzo, cioè la chiusura, non conta). */
function lavoroDi(g: GiornoPiano, s: number, e: number, regole: RegoleTurni): number {
  return e - s - pausaDelTurno(g, s, e, regole);
}

/** Il turno che parte da `s` e lavora `w` minuti, scavalcando la pausa pranzo; null se non ci sta. */
function avanti(g: GiornoPiano, s: number, w: number, fine: number, regole: RegoleTurni): { s: number; e: number } | null {
  for (let e = s + SLOT; e <= fine; e += SLOT) {
    if (g.chiusura && e > g.chiusura.dalle && e <= g.chiusura.alle) continue;
    if (lavoroDi(g, s, e, regole) >= w) return { s, e };
  }
  return null;
}

/** Il turno che finisce a `e` e lavora `w` minuti, scavalcando la pausa pranzo; null se non ci sta. */
function indietro(g: GiornoPiano, e: number, w: number, inizio: number, regole: RegoleTurni): { s: number; e: number } | null {
  for (let s = e - SLOT; s >= inizio; s -= SLOT) {
    if (g.chiusura && s >= g.chiusura.dalle && s < g.chiusura.alle) continue;
    if (lavoroDi(g, s, e, regole) >= w) return { s, e };
  }
  return null;
}

/**
 * I turni di una settimana della Sede.
 * - `persone[].ore`: le ore che restano da fare nella settimana (contratto, meno ferie, trasferte e turni fissi);
 * - `oreSettimana(id)`: il contratto settimanale intero, che diviso cinque dà le ore del giorno;
 * - `fissi`: turni che non si toccano (a mano, pubblicati, trasferte): contano nelle ore e nella copertura.
 */
export function turniUfficio(args: {
  giorni: GiornoPiano[];
  persone: PersonaTurni[];
  oreSettimana: (id: string) => number;
  regole: RegoleTurni;
  fissi?: Turno[];
}): Turno[] {
  const { giorni, persone, regole } = args;
  const fissi = args.fissi ?? [];
  // dal lunedì al venerdì: un sabato o una domenica aperti a mano restano a chi fa i turni
  const aperti = giorni.filter((g) => !g.chiuso && new Date(`${g.data}T00:00:00Z`).getUTCDay() % 6 !== 0);
  // quante persone ci sono ogni mezz'ora, giorno per giorno (i fissi ci sono già)
  const cop = new Map(aperti.map((g) => [g.data, g.fabbisogno.map((_, k) => {
    const m = g.apre + k * SLOT;
    return fissi.filter((t) => t.data === g.data && minuti(t.inizio) <= m && minuti(t.fine) > m).length;
  })]));
  const out: Turno[] = [];
  // prima chi ha più ore: le giornate piene stanno ferme, le mezze giornate riempiono i buchi
  const ordine = [...persone].sort((a, b) => args.oreSettimana(b.id) - args.oreSettimana(a.id) || a.id.localeCompare(b.id));
  for (const p of ordine) {
    const giaFisse = fissi.filter((t) => t.employeeId === p.id && giorni.some((g) => g.data === t.data));
    const giorniSuoi = aperti.filter((g) => !p.nonDisponibile.has(g.data) && !giaFisse.some((t) => t.data === g.data));
    if (!giorniSuoi.length) continue;
    // `p.ore` è già al netto dei turni fissi della persona (li toglie chi chiama: revisore, 18/12/2026)
    const resta = p.ore ?? 0;
    const alGiorno = args.oreSettimana(p.id) / GIORNI_UFFICIO;
    const ore = Math.min(resta, alGiorno * giorniSuoi.length);
    // a mezz'ore, mai oltre il contratto (28 ore in una settimana di 4 giorni = 22,4: 22 ore)
    const mezze = Math.floor(ore * 2 + 1e-9);
    if (mezze <= 0) continue;
    // in parti uguali, a mezz'ore: la mezz'ora che avanza va ai primi giorni della settimana
    const base = Math.floor(mezze / giorniSuoi.length);
    const avanzo = mezze - base * giorniSuoi.length;
    giorniSuoi.forEach((g, i) => {
      const w = (base + (i < avanzo ? 1 : 0)) * SLOT;
      if (w <= 0) return;
      const l = limitiPersona(p, g);
      const c = cop.get(g.data)!;
      const prova = [avanti(g, l.apre, w, l.chiude, regole), indietro(g, l.chiude, w, l.apre, regole)]
        .filter((x): x is { s: number; e: number } => !!x);
      // se le ore non ci stanno tutte (fascia della persona più corta), la giornata intera che le è possibile
      if (!prova.length) prova.push({ s: l.apre, e: l.chiude });
      // dove le fasce hanno ancora bisogno di qualcuno; a parità, la mattina
      const utile = (x: { s: number; e: number }) => g.fabbisogno.reduce((a, serve, k) => {
        const m = g.apre + k * SLOT;
        return a + (m >= x.s && m < x.e && c[k] < serve ? 1 : 0);
      }, 0);
      const scelto = prova.reduce((a, x) => (utile(x) > utile(a) ? x : a));
      for (let k = 0; k < c.length; k++) { const m = g.apre + k * SLOT; if (m >= scelto.s && m < scelto.e) c[k] += 1; }
      out.push({ employeeId: p.id, data: g.data, inizio: hhmm(scelto.s), fine: hhmm(scelto.e), pausaMinuti: pausaDelTurno(g, scelto.s, scelto.e, regole) });
    });
  }
  return out;
}
