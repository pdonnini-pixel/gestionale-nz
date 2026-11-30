// Settimane bloccate del piano del mese (Patrizio, 30/11/2026: «voglio poter gestire la singola
// settimana salvandola e poi potendo anche richiedere il ricalcolo del mese senza andare a
// modificare quella singola settimana»).
//
// Una settimana bloccata e' una settimana i cui turni restano come sono, qualunque sia la loro
// origine (proposti, a mano, pubblicati), e in cui non nascono e non si tolgono proposte di ferie.
// «Ricalcola il mese» e i ricalcoli automatici rifanno solo le altre settimane, contando i turni
// di quella bloccata come fissi (ore della settimana, riposo, coppie). Si sblocca dallo stesso
// pulsante. Il blocco e' salvato nel riepilogo del piano (`riepilogo.settimaneBloccate`, i lunedi'),
// quindi vale per quel piano e sparisce con lui.
import { giorniDellaSettimana, lunediDi } from './turni';

/** I lunedi' delle settimane bloccate, puliti: solo date valide, senza doppioni, in ordine. */
export function lunediBloccati(valore: unknown): string[] {
  if (!Array.isArray(valore)) return [];
  return [...new Set(valore.filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)).map(lunediDi))].sort();
}

/** Tutti i giorni delle settimane bloccate. */
export function giorniBloccati(valore: unknown): Set<string> {
  return new Set(lunediBloccati(valore).flatMap(giorniDellaSettimana));
}

/** L'elenco dopo aver bloccato o sbloccato la settimana del lunedi' dato. */
export function cambiaBlocco(valore: unknown, lunedi: string, blocca: boolean): string[] {
  const lun = lunediDi(lunedi);
  const prima = lunediBloccati(valore).filter((x) => x !== lun);
  return blocca ? [...prima, lun].sort() : prima;
}
