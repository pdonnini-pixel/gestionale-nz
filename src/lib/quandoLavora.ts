// «Quando lavora e riposi» (Patrizio, 01/12/2026): un solo riquadro, una riga per giorno, al
// posto di «Disponibilita' per i turni», «Giorni di riposo» e il vecchio «Giorno libero fisso» (tolto: il giorno libero si chiede come preferenza).
// I dati restano dove sono: gli accordi in employee_availability (322, 494), i riposi in
// employee_riposi (405). Qui si passa dalle righe del riquadro a quei due dati e ritorno.

import type { Accordo } from './accordiOrario';

export type Lavora = 'sempre' | 'fascia' | 'mai';
/** riposo di un feriale lavorato: di preferenza, mai di riposo, oppure lo decide il piano */
export type Riposo = 'preferito' | 'mai' | 'piano';

export type RigaGiorno = { lavora: Lavora; dalle: string; alle: string; riposo: Riposo };
export type Righe = Record<number, RigaGiorno>;

export const GIORNI_SETTIMANA = [1, 2, 3, 4, 5, 6, 7] as const;
export const NOMI_GIORNI = ['', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

/** Il riposo per persona si sceglie solo nei feriali (sabato e domenica si lavora: migration 405). */
export const eFerialeRiposo = (g: number): boolean => g >= 1 && g <= 5;

export function righeDa(accordo: Accordo | null, preferiti: number[], mai: number[]): Righe {
  return Object.fromEntries(GIORNI_SETTIMANA.map((g) => {
    const f = accordo?.fasce[String(g)]?.[0];
    const lavora: Lavora = accordo && !accordo.giorni.includes(g) ? 'mai' : f ? 'fascia' : 'sempre';
    // anche nei giorni che oggi non lavora si ricorda il riposo salvato: se il giorno torna lavorato ricompare
    const riposo: Riposo = !eFerialeRiposo(g) ? 'piano' : mai.includes(g) ? 'mai' : preferiti.includes(g) ? 'preferito' : 'piano';
    return [g, { lavora, dalle: f?.dalle?.slice(0, 5) ?? '', alle: f?.alle?.slice(0, 5) ?? '', riposo }];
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

/**
 * I riposi come li scrive il salvataggio: nei feriali lavorati quelli scelti nelle righe; nei
 * feriali in cui oggi non lavora restano quelli gia' salvati (revisore, 01/12/2026: altrimenti un
 * «Salva» qualsiasi cancellava una preferenza messa a mano quando lavorava quel giorno).
 */
export function riposiDa(righe: Righe, salvati: { preferiti: number[]; mai: number[] } = { preferiti: [], mai: [] }): { preferiti: number[]; mai: number[] } {
  const feriali = GIORNI_SETTIMANA.filter((g) => eFerialeRiposo(g));
  const lavora = (g: number) => righe[g].lavora !== 'mai';
  return {
    preferiti: feriali.filter((g) => (lavora(g) ? righe[g].riposo === 'preferito' : salvati.preferiti.includes(g))),
    mai: feriali.filter((g) => (lavora(g) ? righe[g].riposo === 'mai' : salvati.mai.includes(g))),
  };
}

/** Stessi riposi? (ordine e doppioni non contano) */
export const stessiRiposi = (a: { preferiti: number[]; mai: number[] }, b: { preferiti: number[]; mai: number[] }): boolean => {
  const k = (v: number[]) => [...new Set(v)].sort().join(',');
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
export function erroreRighe(righe: Righe, x: Pick<Extra, 'dal' | 'al'>): string | null {
  if (!GIORNI_SETTIMANA.some((g) => righe[g].lavora !== 'mai')) return 'Serve almeno un giorno in cui può lavorare.';
  const errata = GIORNI_SETTIMANA.find((g) => righe[g].lavora === 'fascia' && (!righe[g].dalle || !righe[g].alle || righe[g].alle <= righe[g].dalle));
  if (errata) return `${NOMI_GIORNI[errata]}: scrivi dalle e alle, con «alle» dopo «dalle».`;
  if (x.dal && x.al && x.al < x.dal) return 'La data di fine viene prima di quella di inizio.';
  // per legge almeno un giorno di riposo a settimana: se lavora tutti i feriali, non possono essere tutti «mai di riposo»
  if (GIORNI_SETTIMANA.filter((g) => eFerialeRiposo(g) && righe[g].lavora !== 'mai' && righe[g].riposo === 'mai').length === 5) return 'Almeno un giorno feriale deve restare libero per il riposo: per legge c’è almeno un giorno di riposo a settimana.';
  return null;
}

/** Riassunto dei riposi per l'elenco delle persone: «riposa di preferenza mar · mai sab». */
export function testoRiposi(preferiti: number[], mai: number[]): string {
  const brevi = ['', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
  const parti: string[] = [];
  if (preferiti.length) parti.push(`libero preferito ${preferiti.map((g) => brevi[g]).join(', ')}`);
  if (mai.length) parti.push(`mai libero ${mai.map((g) => brevi[g]).join(', ')}`);
  return parti.join(' · ') || 'giorno libero deciso dall’azienda';
}
