// Il giorno libero preferito e' una richiesta, non un obbligo (Patrizio, 22/12/2026): piu' persone
// possono chiedere lo stesso giorno e, se i turni non permettono di darlo a tutte, girano fra loro.
// Qui si tiene il conto: per ogni persona e giorno feriale, quante volte lo ha avuto libero meno
// quante volte lo ha lavorato. Chi e' piu' indietro ha la precedenza la volta dopo.
//
// Libreria pura: il conto lo usano il motore della settimana (`costo` in ottimizzaTurni) e la scelta
// delle due persone del lunedi' (`scegliLunedi` in lunediFisso).

import { giornoIso, lunediDi, type Turno } from './turni';

/** Chiave del conto: persona e giorno della settimana (1 = lunedi' ... 5 = venerdi'). */
export const chiaveSaldo = (id: string, iso: number): string => `${id}|${iso}`;

/** Oltre tre volte di vantaggio la precedenza non cresce piu'. */
export const VANTAGGIO_MAX = 3;

/**
 * Aggiunge al conto i giorni feriali di questi turni. Contano solo i giorni in cui il negozio ha
 * lavorato. Un giorno senza turno vale come avuto, salvo che la persona quel giorno non fosse
 * disponibile (`assente`: ferie, accordi, fuori servizio): allora non conta ne' in piu' ne' in meno.
 * Senza `assente` (turni letti dal database) non conta chi in quella settimana non ha nessun turno.
 */
export function aggiornaSaldo(saldo: Map<string, number>, turni: Pick<Turno, 'employeeId' | 'data'>[], ids: string[], assente?: (id: string, data: string) => boolean): void {
  const lavora = new Set(turni.map((t) => `${t.employeeId}|${t.data}`));
  const settimane = new Set(turni.map((t) => `${t.employeeId}|${lunediDi(t.data)}`));
  for (const data of new Set(turni.map((t) => t.data))) {
    const iso = giornoIso(data);
    if (iso > 5) continue;
    for (const id of ids) {
      const haTurno = lavora.has(`${id}|${data}`);
      if (!haTurno && (assente ? assente(id, data) : !settimane.has(`${id}|${lunediDi(data)}`))) continue;
      const k = chiaveSaldo(id, iso);
      saldo.set(k, (saldo.get(k) ?? 0) + (haTurno ? -1 : 1));
    }
  }
}

/**
 * Di quante volte ognuna e' in vantaggio, in questo giorno, sulla piu' indietro fra quelle che lo
 * chiedono (0-3). Se lo chiede una persona sola non c'e' niente da far girare: vantaggio 0.
 */
export function vantaggi(chiLoChiede: string[], iso: number, saldo: Map<string, number> | undefined): Map<string, number> {
  if (!saldo || chiLoChiede.length < 2) return new Map(chiLoChiede.map((id) => [id, 0]));
  const di = (id: string) => saldo.get(chiaveSaldo(id, iso)) ?? 0;
  const minimo = Math.min(...chiLoChiede.map(di));
  return new Map(chiLoChiede.map((id) => [id, Math.min(VANTAGGIO_MAX, di(id) - minimo)]));
}
