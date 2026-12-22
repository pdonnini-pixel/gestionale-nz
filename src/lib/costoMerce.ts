// Costo della merce al netto degli sconti del fornitore (Patrizio, 22/12/2026, migration 603).
// MODA valorizza il venduto al listino del fornitore. Dove l'azienda ha acceso la correzione:
// - anno con le fatture nel gestionale: costo MODA meno la percentuale di sconto dei documenti dell'anno;
// - anno senza fatture ma con il bilancio: la merce è quella del bilancio (acquisti più variazione rimanenze).
// Gli sconti non si contano mai due volte: ogni documento una volta sola, i resi tolgono dal listino la merce
// e dagli sconti il suo sconto, le note di credito di solo sconto entrano solo fra gli sconti.
import type { DatiCruscottoRaw } from './cruscotto'
import type { DatiRelazioneRaw } from './relazioneSoci'

export interface AnnoScontiRaw { y: number; primo_mese: number; ultimo_mese: number; documenti: number; esclusi: number; listino: number; sconti_fattura: number; note_sconto: number }
export interface ScontiMerceRaw { attivo: boolean; anni?: AnnoScontiRaw[]; bilancio?: { y: number; ricavi: number; merce: number }[] }

export interface CorrezioneAnno {
  anno: number
  fonte: 'sconti' | 'bilancio'
  fattore: number // per cui si moltiplica il costo MODA
  pct: number // quanto si toglie dal costo MODA, in percentuale
  scontiFattura: number; noteSconto: number; listino: number; esclusi: number // solo fonte 'sconti'
}
export interface CorrezioneMerce { ora: CorrezioneAnno | null; prima: CorrezioneAnno | null }

const n = (v: unknown) => Number(v) || 0

function correzioneAnno(s: ScontiMerceRaw, y: number, moda: DatiCruscottoRaw['moda']): CorrezioneAnno | null {
  const righe = moda.filter(r => r.y === y)
  const vendite = righe.reduce((t, r) => t + n(r.vendite), 0), costo = righe.reduce((t, r) => t + n(r.costo), 0)
  if (!(vendite > 0) || !(costo > 0)) return null
  const a = (s.anni || []).find(x => x.y === y), p = (s.anni || []).find(x => x.y === y - 1)
  const b = (s.bilancio || []).find(x => x.y === y)
  const bilancioBuono = !!b && n(b.ricavi) > 0 && n(b.merce) > 0
  // fatture che partono ad anno avanzato (il gestionale è arrivato dopo): se c'è il bilancio vale quello
  if (a && n(a.listino) > 0 && !(bilancioBuono && a.primo_mese > 3)) {
    // fino a marzo i documenti dell'anno sono pochi: si guarda anche l'anno prima
    const fonti = a.ultimo_mese <= 3 && p && n(p.listino) > 0 ? [a, p] : [a]
    const t = (k: 'listino' | 'sconti_fattura' | 'note_sconto' | 'esclusi') => fonti.reduce((x, f) => x + n(f[k]), 0)
    const listino = t('listino'), scontiFattura = t('sconti_fattura'), noteSconto = t('note_sconto')
    const quota = (scontiFattura + noteSconto) / listino
    if (quota >= 0 && quota < 1) return { anno: y, fonte: 'sconti', fattore: 1 - quota, pct: quota * 100, scontiFattura, noteSconto, listino, esclusi: t('esclusi') }
    return null
  }
  if (b && bilancioBuono) {
    const fattore = (n(b.merce) / n(b.ricavi)) / (costo / vendite)
    return { anno: y, fonte: 'bilancio', fattore, pct: (1 - fattore) * 100, scontiFattura: 0, noteSconto: 0, listino: 0, esclusi: 0 }
  }
  return null
}

/** La correzione dei due anni, o null se l'azienda non l'ha accesa o la funzione non c'è. */
export function correzioneMerce(s: ScontiMerceRaw | null | undefined, raw: DatiCruscottoRaw): CorrezioneMerce | null {
  if (!s?.attivo) return null
  const anno = Number(raw.anno), moda = raw.moda || []
  const ora = correzioneAnno(s, anno, moda), prima = correzioneAnno(s, anno - 1, moda)
  return ora || prima ? { ora, prima } : null
}

const fattoreDi = (c: CorrezioneMerce, y: number) => (c.ora?.anno === y ? c.ora.fattore : c.prima?.anno === y ? c.prima.fattore : 1)

/** I dati del cruscotto con il costo della merce corretto; senza correzione sono gli stessi dati. */
export function cruscottoCorretto(raw: DatiCruscottoRaw, c: CorrezioneMerce | null): DatiCruscottoRaw {
  return c ? { ...raw, moda: (raw.moda || []).map(r => ({ ...r, costo: n(r.costo) * fattoreDi(c, r.y) })) } : raw
}
export function relazioneCorretta(raw: DatiRelazioneRaw, c: CorrezioneMerce | null): DatiRelazioneRaw {
  return c ? { ...raw, moda_anno: (raw.moda_anno || []).map(r => ({ ...r, costo: n(r.costo) * fattoreDi(c, r.y) })) } : raw
}

const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const euro = (v: number) => nf0.format(Math.round(v)) + ' €'

/** Come si chiama il costo della merce nelle tabelle: «costo MODA» o «costo MODA meno gli sconti». */
export const nomeCosto = (c: CorrezioneMerce | null | undefined): string => (c?.ora?.fonte === 'sconti' ? 'costo MODA meno gli sconti' : c ? 'costo corretto' : 'costo MODA')

/** Le righe che spiegano da dove viene il costo della merce. Vuoto senza correzione. */
export function noteCostoMerce(c: CorrezioneMerce | null | undefined): string[] {
  if (!c) return []
  return [c.ora, c.prima].filter((a): a is CorrezioneAnno => !!a).map(a => a.fonte === 'sconti'
    ? `Costo della merce ${a.anno}: MODA conta il listino del fornitore, qui si toglie il ${nf1.format(a.pct)}% di sconti letti dalle fatture (${euro(a.scontiFattura)} in fondo alle fatture, al netto dei resi, e ${euro(a.noteSconto)} di note di credito di solo sconto, su ${euro(a.listino)} di merce a listino). Ogni documento conta una volta sola${a.esclusi ? `; ${a.esclusi} documenti non quadrano o non si leggono e restano fuori` : ''}. La percentuale è la stessa per tutti i negozi.`
    : `Costo della merce ${a.anno}: le fatture di quell'anno non sono nel gestionale, quindi vale la merce del bilancio (acquisti più variazione delle rimanenze), divisa fra i negozi come il costo MODA.`)
}
