// Conservazione dei documenti fiscali: 10 anni dalla data del documento.
//
// Le colonne retention_start / retention_end di electronic_invoices non sono mai
// state compilate (0 su New Zago e 0 su Zago, misura del 28/12/2026): la scadenza
// si ricava dalla data della fattura, che c'è sempre. Una data scritta a database,
// se un giorno ci sarà, vince sul calcolo.

export const ANNI_CONSERVAZIONE = 10
export const GIORNI_IN_SCADENZA = 180

export type StatoConservazione = 'unknown' | 'archived' | 'expired' | 'expiring' | 'active'

export interface DocConservato {
  invoice_date?: string | null
  retention_start?: string | null
  retention_end?: string | null
  retention_status?: string | null
}

/** Ultimo giorno di conservazione (YYYY-MM-DD). Il 29 febbraio cade sul 28 negli anni non bisestili. */
export function fineConservazione(d: DocConservato): string | null {
  if (d.retention_end) return d.retention_end.slice(0, 10)
  const inizio = (d.retention_start || d.invoice_date || '').slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inizio)
  if (!m) return null
  const anno = Number(m[1]) + ANNI_CONSERVAZIONE
  const ultimo = new Date(Date.UTC(anno, Number(m[2]), 0)).getUTCDate()
  return `${anno}-${m[2]}-${String(Math.min(Number(m[3]), ultimo)).padStart(2, '0')}`
}

/** Giorni che mancano alla fine della conservazione; oggi = giorno di Roma (YYYY-MM-DD). */
export function giorniAllaFine(d: DocConservato, oggi: string): number | null {
  const fine = fineConservazione(d)
  if (!fine) return null
  return Math.round((Date.parse(`${fine}T00:00:00Z`) - Date.parse(`${oggi}T00:00:00Z`)) / 86_400_000)
}

export function statoConservazione(d: DocConservato, oggi: string): StatoConservazione {
  const giorni = giorniAllaFine(d, oggi)
  if (giorni == null) return 'unknown'
  if (giorni < 0) return d.retention_status === 'archived' ? 'archived' : 'expired'
  return giorni < GIORNI_IN_SCADENZA ? 'expiring' : 'active'
}

/** Nome del tipo documento della fattura elettronica ricevuta. */
export function tipoFattura(td: string | null | undefined): string {
  if (td === 'TD04' || td === 'TD08') return 'Nota di credito'
  if (td === 'TD16' || td === 'TD17' || td === 'TD18' || td === 'TD19' || td === 'TD20') return 'Autofattura'
  return 'Fattura ricevuta'
}
