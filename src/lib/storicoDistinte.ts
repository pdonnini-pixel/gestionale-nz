// Storico Distinte: quali righe formano UNA distinta e quali UN bonifico (17/12/2026).
//
// Fino al 16/12/2026 lo Storico raggruppava per GIORNO: la distinta MPS · FDM delle
// 12:35 e quella MPS · FI delle 13:05 di Zago comparivano come una sola. Ora:
//  - le righe confermate dopo la migration 580 portano distinta_id e bonifico_n;
//  - quelle di prima si separano per ORARIO: le righe di una conferma si salvano a
//    pochi secondi l'una dall'altra, due distinte dello stesso giorno sono lontane
//    minuti. Oltre PAUSA_MINUTI di silenzio comincia un'altra distinta.

import { noteDallaNota } from './distintaBonifici'

export const PAUSA_MINUTI = 5

export interface RigaStorico {
  id: string
  amount: number | null
  performed_at: string
  note: string | null
  distinta_id?: string | null
  bonifico_n?: number | null
  bonifico_causale?: string | null
}

export interface GruppoDistinta<R extends RigaStorico> {
  chiave: string
  /** istante della prima riga (ISO) */
  inizio: string
  righe: R[]
}

/** Giorno (YYYY-MM-DD) e ora (HH:MM) a Roma di un istante salvato in UTC. */
export function giornoOraRoma(iso: string): { giorno: string; ora: string } {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return { giorno: iso.slice(0, 10), ora: '' }
  const parti = new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d)
  const v = (t: string) => parti.find(p => p.type === t)?.value || ''
  return { giorno: `${v('year')}-${v('month')}-${v('day')}`, ora: `${v('hour')}:${v('minute')}` }
}

/** Divide le righe in distinte: per distinta_id quando c'è, altrimenti per pause di orario. */
export function raggruppaDistinte<R extends RigaStorico>(righe: R[], pausaMinuti = PAUSA_MINUTI): GruppoDistinta<R>[] {
  const perId = new Map<string, R[]>()
  const vecchie: R[] = []
  for (const r of righe) {
    if (!r.performed_at) continue
    if (r.distinta_id) {
      if (!perId.has(r.distinta_id)) perId.set(r.distinta_id, [])
      perId.get(r.distinta_id)!.push(r)
    } else vecchie.push(r)
  }
  const gruppi: GruppoDistinta<R>[] = []
  for (const [id, rr] of perId) {
    rr.sort((a, b) => (a.performed_at < b.performed_at ? -1 : 1))
    gruppi.push({ chiave: `d:${id}`, inizio: rr[0].performed_at, righe: rr })
  }
  vecchie.sort((a, b) => (a.performed_at < b.performed_at ? -1 : 1))
  let corrente: R[] = []
  let ultimo = 0
  const chiudi = () => {
    if (corrente.length) gruppi.push({ chiave: `t:${corrente[0].performed_at}`, inizio: corrente[0].performed_at, righe: corrente })
    corrente = []
  }
  for (const r of vecchie) {
    const t = new Date(r.performed_at).getTime()
    const stessoGiorno = corrente.length > 0 && giornoOraRoma(corrente[0].performed_at).giorno === giornoOraRoma(r.performed_at).giorno
    if (!corrente.length || !stessoGiorno || t - ultimo > pausaMinuti * 60_000) chiudi()
    corrente.push(r)
    ultimo = t
  }
  chiudi()
  return gruppi.sort((a, b) => (a.inizio < b.inizio ? 1 : -1))
}

export interface BonificoStorico<R extends RigaStorico> {
  chiave: string
  n: number | null
  causale: string | null
  righe: R[]
  /** importo del bonifico: somma delle disposizioni (già al netto delle note) */
  importo: number
  /** note di credito scalate, lette dalla nota di ogni riga */
  note: { rigaId: string; numero: string; data: string | null; importo: number }[]
}

/**
 * Bonifici di una distinta: per bonifico_n quando c'è; le righe di prima sono un
 * bonifico ciascuna, com'erano. L'ordine è quello del numero di bonifico, poi di
 * salvataggio.
 */
export function bonificiDellaDistinta<R extends RigaStorico>(righe: R[], importoDi: (r: R) => number): BonificoStorico<R>[] {
  const out: BonificoStorico<R>[] = []
  const perN = new Map<number, BonificoStorico<R>>()
  for (const r of righe) {
    const note = noteDallaNota(r.note).map(n => ({ rigaId: r.id, ...n }))
    const n = r.bonifico_n ?? null
    if (n != null && perN.has(n)) {
      const b = perN.get(n)!
      b.righe.push(r)
      b.importo += importoDi(r)
      b.note.push(...note)
      continue
    }
    const b: BonificoStorico<R> = { chiave: n != null ? `n:${n}` : `r:${r.id}`, n, causale: r.bonifico_causale ?? null, righe: [r], importo: importoDi(r), note }
    if (n != null) perN.set(n, b)
    out.push(b)
  }
  for (const b of out) b.importo = Math.round(b.importo * 100) / 100
  return out.sort((a, b) => (a.n ?? Number.MAX_SAFE_INTEGER) - (b.n ?? Number.MAX_SAFE_INTEGER))
}
