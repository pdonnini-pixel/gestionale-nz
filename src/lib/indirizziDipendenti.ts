// Ogni scheda di Dipendenti ha il suo indirizzo (Patrizio, 01/12/2026, «vai con gli indirizzi
// delle altre schede»), come i Turni (indirizziTurni.ts): chi manda il link delle approvazioni
// delle ferie fa aprire proprio quelle. Prima tutto stava in /dipendenti?view=...&ferie=...;
// quei link (mail delle ferie, notifiche delle presenze, segnalibri) restano validi e portano
// all'indirizzo nuovo. La scheda della singola persona resta /dipendenti/nome-cognome.

export type SchedaPersonale = 'panoramica' | 'per_outlet' | 'oggi' | 'costi' | 'lordi' | 'turni' | 'presenze' | 'ferie';
export type SottoFerie = 'richieste' | 'piano' | 'approvazioni' | 'ratei';
export type SottoPresenze = 'giornata' | 'conferme' | 'riepilogo' | 'studio' | 'regole';
export type SottoOrganico = 'organico' | 'confronto';

/** Prima parola dopo /dipendenti di ogni scheda (i Turni hanno la loro libreria). */
const BASE: Record<Exclude<SchedaPersonale, 'turni'>, string> = {
  oggi: 'organico',
  presenze: 'presenze',
  ferie: 'ferie',
  panoramica: 'costi',
  per_outlet: 'costi/per-negozio',
  costi: 'costi/cedolini',
  lordi: 'costi/costo-lordo',
};

/** Le sotto-schede: la prima di ogni elenco e' quella di partenza e non aggiunge niente all'indirizzo. */
const SOTTO_FERIE: Record<SottoFerie, string> = { richieste: '', piano: 'piano', approvazioni: 'approvazioni', ratei: 'saldi' };
const SOTTO_PRESENZE: Record<SottoPresenze, string> = { giornata: '', conferme: 'da-confermare', riepilogo: 'riepilogo', studio: 'per-lo-studio', regole: 'regole' };
const SOTTO_ORGANICO: Record<SottoOrganico, string> = { organico: '', confronto: 'confronto' };

/** Le prime parole che sono schede e non persone: le rotte di App.tsx le prendono prima di /dipendenti/:persona. */
export const PAROLE_SCHEDE = ['organico', 'presenze', 'ferie', 'costi'] as const;

export type Posizione = { scheda: SchedaPersonale; ferie?: SottoFerie; presenze?: SottoPresenze; organico?: SottoOrganico };

export function indirizzoScheda(p: Posizione): string {
  if (p.scheda === 'turni') return '/dipendenti/turni';
  let s = `/dipendenti/${BASE[p.scheda]}`;
  const sotto = p.scheda === 'ferie' && p.ferie ? SOTTO_FERIE[p.ferie]
    : p.scheda === 'presenze' && p.presenze ? SOTTO_PRESENZE[p.presenze]
      : p.scheda === 'oggi' && p.organico ? SOTTO_ORGANICO[p.organico] : '';
  if (sotto) s += `/${sotto}`;
  return s;
}

const cerca = <K extends string>(m: Record<K, string>, parola: string): K | undefined =>
  (Object.keys(m) as K[]).find((k) => m[k] === parola);

/**
 * Dall'indirizzo alla scheda: /dipendenti/ferie/approvazioni → ferie, approvazioni.
 * null se il percorso non e' l'indirizzo di una scheda (/dipendenti, una persona, i Turni)
 * o se la seconda parola non esiste: la pagina allora riscrive l'indirizzo sulla scheda.
 */
export function posizioneDa(percorso: string): Posizione | null {
  const m = /^\/dipendenti\/([^/?#]+)(?:\/([^/?#]+))?\/?$/i.exec(percorso);
  if (!m) return null;
  const a = m[1].toLowerCase();
  const b = (m[2] ?? '').toLowerCase();
  if (a === 'organico') {
    const o = cerca(SOTTO_ORGANICO, b);
    return o ? { scheda: 'oggi', organico: o } : null;
  }
  if (a === 'presenze') {
    const o = cerca(SOTTO_PRESENZE, b);
    return o ? { scheda: 'presenze', presenze: o } : null;
  }
  if (a === 'ferie') {
    const o = cerca(SOTTO_FERIE, b);
    return o ? { scheda: 'ferie', ferie: o } : null;
  }
  if (a === 'costi') {
    const k = cerca(BASE, b ? `costi/${b}` : 'costi');
    return k ? { scheda: k } : null;
  }
  return null;
}

/** true se il percorso comincia con la parola di una scheda (anche con una seconda parola sbagliata). */
export const eIndirizzoScheda = (percorso: string): boolean =>
  new RegExp(`^/dipendenti/(${PAROLE_SCHEDE.join('|')})(/|$)`, 'i').test(percorso);

const VISTE: SchedaPersonale[] = ['panoramica', 'per_outlet', 'oggi', 'costi', 'lordi', 'turni', 'presenze', 'ferie'];

/**
 * I link di prima (/dipendenti?view=ferie&ferie=approvazioni): la posizione che indicano, e
 * gli altri parametri da tenere. null se non c'e' ?view= valido.
 */
export function posizioneDaVecchio(cerca: URLSearchParams): { posizione: Posizione; resto: string } | null {
  const v = cerca.get('view') === 'organico' ? 'oggi' : cerca.get('view');
  if (!v || !VISTE.includes(v as SchedaPersonale)) return null;
  const pos: Posizione = { scheda: v as SchedaPersonale };
  const f = cerca.get('ferie');
  if (pos.scheda === 'ferie' && f && f in SOTTO_FERIE) pos.ferie = f as SottoFerie;
  const pr = cerca.get('presenze');
  if (pos.scheda === 'presenze' && pr && pr in SOTTO_PRESENZE) pos.presenze = pr as SottoPresenze;
  const resto = new URLSearchParams(cerca);
  resto.delete('view'); resto.delete('ferie'); resto.delete('presenze');
  const s = resto.toString();
  return { posizione: pos, resto: s ? `?${s}` : '' };
}
