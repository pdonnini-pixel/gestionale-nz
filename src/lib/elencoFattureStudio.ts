// Elenco delle fatture d'acquisto del mese per lo studio, con il negozio di
// ognuna: lo stesso file che Sabrina prepara a mano da Fattura SMART
// («Elenco documenti», colonna «Note piede»), prodotto dal gestionale.
//
// Questo file NON tocca la Prima Nota: è un lavoro separato (regola del
// 15/10/2026). Legge solo la vista v_fatture_acquisto_negozio (migration 576).
//
// Quali fatture entrano nel file del mese M (regola ricavata dai file di
// Sabrina di ottobre e novembre 2026):
//  - mai le note di credito (TD04) né integrazioni e autofatture (TD16-TD19):
//    finiscono nel foglio «Escluse», così non si perdono di vista;
//  - le fatture datate nel mese M;
//  - le fatture datate prima del mese M arrivate DOPO il giorno del file del
//    mese prima (di solito il 5 del mese M): quelle arrivate prima erano già
//    nel file precedente;
//  - solo quelle arrivate entro il giorno del file (di solito oggi): le altre
//    andranno nel file del mese dopo.
import type { CellValue, StyledRow } from './xlsxStyled'

export type FatturaAcquisto = {
  invoice_id: string
  numero: string | null
  data_fattura: string | null   // YYYY-MM-DD
  arrivata_il: string | null    // YYYY-MM-DD, giorno di arrivo nel gestionale (ora di Roma)
  tipo_documento: string | null
  fornitore: string | null
  partita_iva: string | null
  imponibile: number | null
  imposta: number | null
  totale: number | null
  ritenuta: number | null
  netto_a_pagare: number | null
  negozio: string | null
  fonte_negozio: string | null
  riparto: string | null
}

export type PeriodoFile = {
  /** Primo giorno del mese del file, YYYY-MM-01. */
  meseInizio: string
  /** Giorno del file del mese prima: le fatture più vecchie arrivate fino a questo giorno compreso erano già lì. */
  filePrecedente: string
  /** Giorno di questo file: le fatture arrivate dopo vanno nel file del mese dopo. */
  fileAttuale: string
}

/** Tipi esclusi dal file di Sabrina, con il motivo. */
const ESCLUSI: Record<string, string> = {
  TD04: 'nota di credito',
  TD16: 'integrazione reverse charge interno',
  TD17: 'integrazione acquisto servizi dall\'estero',
  TD18: 'integrazione acquisto beni intracomunitari',
  TD19: 'integrazione acquisto beni ex art. 17',
}

const TIPI: Record<string, string> = {
  TD01: 'Fattura',
  TD02: 'Acconto su fattura',
  TD03: 'Acconto su parcella',
  TD04: 'Nota di credito',
  TD05: 'Nota di debito',
  TD06: 'Parcella',
  TD16: 'Integrazione reverse charge interno',
  TD17: 'Integrazione servizi dall\'estero',
  TD18: 'Integrazione beni intracomunitari',
  TD19: 'Integrazione beni ex art. 17',
  TD20: 'Autofattura',
  TD24: 'Fattura differita',
  TD25: 'Fattura differita (triangolare)',
  TD26: 'Cessione beni ammortizzabili',
  TD27: 'Autoconsumo',
  TD28: 'Acquisti da San Marino',
}

const FONTI: Record<string, string> = {
  classificata: 'assegnata a mano sulla fattura',
  contatore: 'contatore o utenza della fattura',
  luogo: 'indirizzo scritto nella fattura',
  nominato: 'negozio nominato nella fattura',
  'centro di costo': 'centro di costo del fornitore',
  'regola del fornitore': 'regola del fornitore',
}

export function tipoDocumento(td: string | null): string {
  const c = (td || 'TD01').toUpperCase()
  return TIPI[c] ? `${c} ${TIPI[c]}` : c
}

export function comeDeciso(fonte: string | null): string {
  if (!fonte) return 'da decidere'
  return FONTI[fonte] ?? fonte
}

/** Giorno del mese successivo a YYYY-MM-01, nello stesso formato. */
export function meseDopo(meseInizio: string): string {
  const [y, m] = meseInizio.split('-').map(Number)
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
}

/** Periodo di default: file precedente il 5 del mese, file attuale oggi. */
export function periodoDefault(meseInizio: string, oggi: string): PeriodoFile {
  return { meseInizio, filePrecedente: meseInizio.slice(0, 8) + '05', fileAttuale: oggi }
}

export type Scelta = { dentro: FatturaAcquisto[]; escluse: { f: FatturaAcquisto; motivo: string }[] }

/** Sceglie le fatture del file del mese (vedi regola in testa al file). */
export function scegliFattureDelMese(fatture: FatturaAcquisto[], p: PeriodoFile): Scelta {
  const fine = meseDopo(p.meseInizio)
  const dentro: FatturaAcquisto[] = []
  const escluse: { f: FatturaAcquisto; motivo: string }[] = []
  for (const f of fatture) {
    const d = f.data_fattura
    const a = f.arrivata_il
    if (!d || !a) continue
    if (a > p.fileAttuale) continue
    const delMese = d >= p.meseInizio && d < fine
    const arretrata = d < p.meseInizio && a > p.filePrecedente
    if (!delMese && !arretrata) continue
    const td = (f.tipo_documento || 'TD01').toUpperCase()
    if (ESCLUSI[td]) { escluse.push({ f, motivo: ESCLUSI[td] }); continue }
    dentro.push(f)
  }
  // Come il file di Sabrina: in ordine di arrivo, poi per numero.
  const ord = (x: FatturaAcquisto, y: FatturaAcquisto) =>
    (x.arrivata_il || '').localeCompare(y.arrivata_il || '') || (x.numero || '').localeCompare(y.numero || '')
  dentro.sort(ord)
  escluse.sort((x, y) => ord(x.f, y.f))
  return { dentro, escluse }
}

/** YYYY-MM-DD → GG/MM/AAAA. */
export function dataIt(iso: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

const n = (v: number | null | undefined): number => Math.round((Number(v) || 0) * 100) / 100

export const COLONNE = [
  'Numero', 'Anno', 'Data', 'Numero Rif.', 'Data Rif.', 'Tipo Documento', 'Fornitore', 'P.IVA',
  'Imponibile', 'Imposta', 'Totale', 'Ritenuta', 'Netto a pagare', 'Note piede', 'Come è deciso', 'Riparto',
] as const

export const COLONNE_EURO = ['Imponibile', 'Imposta', 'Totale', 'Ritenuta', 'Netto a pagare']

export const LARGHEZZE = [8, 7, 11, 16, 11, 30, 40, 14, 13, 12, 13, 11, 14, 28, 32, 60]

/** Righe del foglio principale, nello stesso ordine di colonne del file di Sabrina. */
export function righeElenco(dentro: FatturaAcquisto[]): StyledRow[] {
  const righe: StyledRow[] = [{ kind: 'header', cells: [...COLONNE] }]
  dentro.forEach((f, i) => {
    const cells: CellValue[] = [
      i + 1,
      Number((f.arrivata_il || '').slice(0, 4)) || null,
      dataIt(f.arrivata_il),
      f.numero ?? '',
      dataIt(f.data_fattura),
      tipoDocumento(f.tipo_documento),
      f.fornitore ?? '',
      f.partita_iva ?? '',
      n(f.imponibile), n(f.imposta), n(f.totale), n(f.ritenuta), n(f.netto_a_pagare),
      f.negozio ?? 'DA DECIDERE',
      comeDeciso(f.fonte_negozio),
      f.riparto ?? '',
    ]
    righe.push({ kind: f.negozio ? 'data' : 'warn', cells })
  })
  const somma = (k: keyof FatturaAcquisto) => n(dentro.reduce((s, f) => s + (Number(f[k]) || 0), 0))
  righe.push({
    kind: 'close',
    cells: ['', '', '', '', '', '', `Totale (${dentro.length} fatture)`, '',
      somma('imponibile'), somma('imposta'), somma('totale'), somma('ritenuta'), somma('netto_a_pagare'), '', '', ''],
  })
  return righe
}

/** Righe del foglio «Escluse»: note di credito e integrazioni dello stesso periodo. */
export function righeEscluse(escluse: { f: FatturaAcquisto; motivo: string }[]): StyledRow[] {
  const righe: StyledRow[] = [{
    kind: 'header',
    cells: ['Data arrivo', 'Numero Rif.', 'Data Rif.', 'Tipo Documento', 'Fornitore', 'Totale', 'Perché non è nell\'elenco', 'Note piede'],
  }]
  for (const { f, motivo } of escluse) {
    righe.push({
      kind: 'data',
      cells: [dataIt(f.arrivata_il), f.numero ?? '', dataIt(f.data_fattura), tipoDocumento(f.tipo_documento),
        f.fornitore ?? '', n(f.totale), motivo, f.negozio ?? ''],
    })
  }
  return righe
}

/** Quante fatture per negozio, con il totale: il riepilogo in fondo al file. */
export function riepilogoNegozi(dentro: FatturaAcquisto[]): StyledRow[] {
  const m = new Map<string, { n: number; tot: number }>()
  for (const f of dentro) {
    const k = f.negozio ?? 'DA DECIDERE'
    const r = m.get(k) ?? { n: 0, tot: 0 }
    r.n += 1; r.tot += Number(f.totale) || 0
    m.set(k, r)
  }
  const righe: StyledRow[] = [{ kind: 'header', cells: ['Note piede', 'Fatture', 'Totale'] }]
  for (const [k, r] of [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))) righe.push({ kind: 'data', cells: [k, r.n, n(r.tot)] })
  return righe
}
