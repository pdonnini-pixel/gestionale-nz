// Ogni pulsante dei Turni ha il suo indirizzo (Patrizio, 30/11 e 01/12/2026): chi manda il link
// di «Persone» deve far aprire proprio quella, non il mese. I tre passi e i pulsanti del
// resto del negozio stanno in /dipendenti/turni/<parola>; i vecchi /dipendenti?view=turni
// portano a /dipendenti/turni/mese.

export const INDIRIZZI_TURNI = {
  mese: 'mese',
  piano: 'settimana',
  pubblica: 'pubblica',
  // le 6 impostazioni del negozio (Patrizio, 01/12/2026)
  calendario: 'orari',
  fabbisogno: 'fabbisogno',
  regole: 'regole',
  persone: 'persone',
  ferie: 'ferie',
  servizi: 'servizi',
} as const;

/** Indirizzi dei pulsanti di prima: portano all'impostazione che oggi li contiene. */
const INDIRIZZI_VECCHI: Record<string, SottoTurni> = { eventi: 'calendario', traffico: 'fabbisogno', trasferte: 'servizi' };

export type SottoTurni = keyof typeof INDIRIZZI_TURNI;

export const BASE_TURNI = '/dipendenti/turni';

/** La parola dell'indirizzo diventa il pulsante (anche le parole di prima); null se manca o non esiste. */
export function sottoDaIndirizzo(parola: string | undefined): SottoTurni | null {
  if (!parola) return null;
  const p = parola.toLowerCase();
  return (Object.keys(INDIRIZZI_TURNI) as SottoTurni[]).find((x) => INDIRIZZI_TURNI[x] === p) ?? INDIRIZZI_VECCHI[p] ?? null;
}

export const indirizzoTurni = (sotto: SottoTurni): string => `${BASE_TURNI}/${INDIRIZZI_TURNI[sotto]}`;

/** true se la parola e' gia' quella di oggi (altrimenti l'indirizzo si riscrive). */
export const parolaAttuale = (parola: string | undefined): boolean => {
  const k = sottoDaIndirizzo(parola);
  return !!k && INDIRIZZI_TURNI[k] === parola!.toLowerCase();
};

/** true se il percorso e' dentro i Turni (/dipendenti/turni o /dipendenti/turni/...). */
export const eIndirizzoTurni = (percorso: string): boolean => /^\/dipendenti\/turni(\/|$)/i.test(percorso);
