// «Quando lavora e riposi» (Patrizio, 01/12/2026): un solo riquadro diviso in blocchi.
//  1. Quando lavora: una riga per giorno (Sempre / Solo in certe ore / Mai), festivi e giorni speciali.
//  2. Giorno libero preferito: caselle da lunedi' a domenica (anche sabato e domenica, migration
//     506, scelta «B»: il piano non propone mai riposi nel weekend, la preferenza la vede chi fa i
//     turni) e caselle «mai libera» solo nei feriali.
//  3. Accordo e validita'.
// I dati restano dove sono: gli accordi in employee_availability (322, 494), i giorni liberi in
// employee_riposi (405, 506). Qui si passa dalle scelte del riquadro a quei due dati e ritorno.

import type { Accordo } from './accordiOrario';

export type Lavora = 'sempre' | 'fascia' | 'mai';
export type RigaGiorno = { lavora: Lavora; dalle: string; alle: string };
export type Righe = Record<number, RigaGiorno>;
export type Liberi = { preferiti: number[]; mai: number[] };

export const GIORNI_SETTIMANA = [1, 2, 3, 4, 5, 6, 7] as const;
export const NOMI_GIORNI = ['', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
export const NOMI_BREVI = ['', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

/** «Mai libera» si sceglie solo nei feriali: sabato e domenica si lavora comunque. */
export const eFeriale = (g: number): boolean => g >= 1 && g <= 5;

export function righeDa(accordo: Accordo | null): Righe {
  return Object.fromEntries(GIORNI_SETTIMANA.map((g) => {
    const f = accordo?.fasce[String(g)]?.[0];
    const lavora: Lavora = accordo && !accordo.giorni.includes(g) ? 'mai' : f ? 'fascia' : 'sempre';
    return [g, { lavora, dalle: f?.dalle?.slice(0, 5) ?? '', alle: f?.alle?.slice(0, 5) ?? '' }];
  })) as Righe;
}

export type Extra = { nota: string; dal: string; al: string; festivi: boolean; speciali: boolean };

/** L'accordo come lo scrive il salvataggio (giorni, fasce, validita', nota, festivi, speciali). */
export function accordoDa(righe: Righe, x: Extra): Accordo {
  return {
    giorni: GIORNI_SETTIMANA.filter((g) => righe[g].lavora !== 'mai'),
    fasce: Object.fromEntries(GIORNI_SETTIMANA
      .filter((g) => righe[g].lavora === 'fascia' && righe[g].dalle && righe[g].alle)
      .map((g) => [String(g), [{ dalle: righe[g].dalle, alle: righe[g].alle }]])),
    validoDal: x.dal || null, validoAl: x.al || null, nota: x.nota.trim() || null,
    festivi: x.festivi, speciali: x.speciali,
  };
}

/** Nessun vincolo: tutti i giorni sempre, niente nota, date, festivi o speciali (l'accordo si toglie). */
export const accordoVuoto = (a: Accordo): boolean =>
  a.giorni.length === 7 && !Object.keys(a.fasce).length && !a.nota && !a.validoDal && !a.validoAl && !a.festivi && !a.speciali;

const ordina = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);

/** Clic su una casella «preferito»: accende o spegne il giorno; un giorno preferito non puo' essere anche «mai libera». */
export function toccaPreferito(l: Liberi, g: number): Liberi {
  const si = l.preferiti.includes(g);
  return { preferiti: ordina(si ? l.preferiti.filter((x) => x !== g) : [...l.preferiti, g]), mai: si ? l.mai : l.mai.filter((x) => x !== g) };
}

/** Clic su una casella «mai libera» (solo feriali): accende o spegne; toglie il giorno dai preferiti. */
export function toccaMai(l: Liberi, g: number): Liberi {
  if (!eFeriale(g)) return l;
  const si = l.mai.includes(g);
  return { mai: ordina(si ? l.mai.filter((x) => x !== g) : [...l.mai, g]), preferiti: si ? l.preferiti : l.preferiti.filter((x) => x !== g) };
}

/** Stessi giorni liberi? (ordine e doppioni non contano) */
export const stessiRiposi = (a: Liberi, b: Liberi): boolean => {
  const k = (v: number[]) => ordina(v).join(',');
  return k(a.preferiti) === k(b.preferiti) && k(a.mai) === k(b.mai);
};

/**
 * Chiave di confronto di un accordo, indipendente da come lo restituisce il database: orari
 * tagliati a ore:minuti («14:00:00» = «14:00»), giorni in ordine, chiavi delle fasce in ordine.
 */
export function chiaveAccordo(a: Accordo): string {
  const fasce = Object.keys(a.fasce).filter((g) => (a.fasce[g] ?? []).length).sort()
    .map((g) => `${g}=${(a.fasce[g] ?? []).map((f) => `${f.dalle.slice(0, 5)}-${f.alle.slice(0, 5)}`).join('+')}`);
  return JSON.stringify([[...a.giorni].map(Number).sort(), fasce, a.validoDal ?? null, a.validoAl ?? null, (a.nota ?? '').trim() || null, !!a.festivi, !!a.speciali]);
}

/** Il primo errore che ferma il salvataggio, in parole semplici; null se si puo' salvare. */
export function erroreRighe(righe: Righe, x: Pick<Extra, 'dal' | 'al'>, liberi?: Liberi): string | null {
  if (!GIORNI_SETTIMANA.some((g) => righe[g].lavora !== 'mai')) return 'Serve almeno un giorno in cui può lavorare.';
  const errata = GIORNI_SETTIMANA.find((g) => righe[g].lavora === 'fascia' && (!righe[g].dalle || !righe[g].alle || righe[g].alle <= righe[g].dalle));
  if (errata) return `${NOMI_GIORNI[errata]}: scrivi dalle e alle, con «alle» dopo «dalle».`;
  if (x.dal && x.al && x.al < x.dal) return 'La data di fine viene prima di quella di inizio.';
  // per legge almeno un giorno di riposo a settimana: se lavora tutti i feriali, non possono essere tutti «mai libera»
  if (liberi && GIORNI_SETTIMANA.filter((g) => eFeriale(g) && righe[g].lavora !== 'mai' && liberi.mai.includes(g)).length === 5) {
    return 'Almeno un giorno feriale deve restare libero per il riposo: per legge c’è almeno un giorno di riposo a settimana.';
  }
  return null;
}

/** Riassunto dei giorni liberi per l'elenco delle persone: «libero preferito mar · mai libero ven». */
export function testoRiposi(preferiti: number[], mai: number[]): string {
  const brevi = ['', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
  const parti: string[] = [];
  if (preferiti.length) parti.push(`libero preferito ${ordina(preferiti).map((g) => brevi[g]).join(', ')}`);
  if (mai.length) parti.push(`mai libero ${ordina(mai).map((g) => brevi[g]).join(', ')}`);
  return parti.join(' · ') || 'giorno libero deciso dall’azienda';
}
