/**
 * Riquadro «Elenco fatture d'acquisto per lo studio» della scheda Fatture passive.
 *
 * Produce lo stesso file che Sabrina prepara a mano da Fattura SMART ogni mese
 * (colonna «Note piede» = negozio della fattura), leggendo la vista
 * v_fatture_acquisto_negozio (migration 576). Sola lettura: non scrive niente
 * e non tocca la Prima Nota, che resta un lavoro separato (regola 15/10/2026).
 */
import { useMemo, useState } from 'react'
import { FileSpreadsheet, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { useCompany } from '../hooks/useCompany'
import { useToast } from './Toast'
import {
  scegliFattureDelMese, periodoDefault, meseDopo, righeElenco, righeEscluse, riepilogoNegozi,
  COLONNE_EURO, LARGHEZZE, type FatturaAcquisto, type PeriodoFile,
} from '../lib/elencoFattureStudio'

/** Data ISO di oggi nel fuso di Roma. */
const oggiRoma = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())

const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre']

/** Primo giorno del mese prima di oggi (il file si prepara a inizio mese per il mese chiuso). */
function mesePrima(oggi: string): string {
  const [y, m] = oggi.split('-').map(Number)
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`
}

const COLONNE_VISTA = 'invoice_id, numero, data_fattura, arrivata_il, tipo_documento, fornitore, partita_iva, imponibile, imposta, totale, ritenuta, netto_a_pagare, negozio, fonte_negozio, riparto'

export default function ElencoFattureStudio() {
  const { company } = useCompany()
  const { toast } = useToast()
  const oggi = oggiRoma()
  const [periodo, setPeriodo] = useState<PeriodoFile>(() => periodoDefault(mesePrima(oggi), oggi))
  const [lavoro, setLavoro] = useState(false)
  const [esito, setEsito] = useState<string | null>(null)

  const mesi = useMemo(() => {
    const out: { v: string; l: string }[] = []
    const [y, m] = oggi.split('-').map(Number)
    for (let i = 0; i < 13; i++) {
      const d = new Date(y, m - 1 - i, 1)
      out.push({ v: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`, l: `${MESI[d.getMonth()]} ${d.getFullYear()}` })
    }
    return out
  }, [oggi])

  const scegliMese = (v: string) => setPeriodo(p => ({ ...periodoDefault(v, oggi), fileAttuale: p.fileAttuale }))

  const scarica = async () => {
    if (!company?.id) return
    setLavoro(true)
    setEsito(null)
    try {
      // Solo quello che può entrare: fatture datate nel mese, oppure più vecchie
      // (fino a un anno prima) arrivate dopo il file del mese prima; tutte
      // arrivate entro il giorno del file. Lettura a pagine da 1.000 righe:
      // PostgREST taglia oltre le 1.000 senza dare errore.
      const [y, m] = periodo.meseInizio.split('-').map(Number)
      const da = `${y - 1}-${String(m).padStart(2, '0')}-01`
      const data = await fetchAllPaged<FatturaAcquisto>(
        (from, to) => supabase
          .from('v_fatture_acquisto_negozio')
          .select(COLONNE_VISTA)
          .eq('company_id', company.id)
          .gte('data_fattura', da)
          .lt('data_fattura', meseDopo(periodo.meseInizio))
          .lte('arrivata_il', periodo.fileAttuale)
          .or(`data_fattura.gte.${periodo.meseInizio},arrivata_il.gt.${periodo.filePrecedente}`)
          .order('invoice_id', { ascending: true })
          .range(from, to),
        'v_fatture_acquisto_negozio',
      )
      const { dentro, escluse } = scegliFattureDelMese(data, periodo)
      if (dentro.length === 0) {
        setEsito('Nessuna fattura d\'acquisto per questo mese con queste date.')
        return
      }
      const [{ Workbook }, { addStyledSheet, workbookBlob, scaricaBlob }] = await Promise.all([
        import('exceljs'), import('../lib/xlsxStyled'),
      ])
      const wb = new Workbook()
      const meseLabel = mesi.find(x => x.v === periodo.meseInizio)?.l ?? periodo.meseInizio
      const dd = (iso: string) => iso.split('-').reverse().join('/')
      addStyledSheet(wb, {
        name: 'Elenco documenti',
        widths: LARGHEZZE,
        moneyHeaders: COLONNE_EURO,
        rows: [
          { kind: 'title', cells: [`Fatture d'acquisto ${meseLabel}`] },
          { kind: 'meta', cells: ['Arrivate', `dal ${dd(periodo.filePrecedente)} (escluso) al ${dd(periodo.fileAttuale)}, più quelle datate nel mese`] },
          { kind: 'blank', cells: [] },
          ...righeElenco(dentro),
        ],
      })
      addStyledSheet(wb, { name: 'Per negozio', widths: [32, 10, 16], moneyHeaders: ['Totale'], rows: riepilogoNegozi(dentro) })
      addStyledSheet(wb, {
        name: 'Escluse', widths: [12, 18, 12, 34, 40, 14, 40, 28], moneyHeaders: ['Totale'],
        rows: escluse.length ? righeEscluse(escluse) : [{ kind: 'text', cells: ['Nessuna nota di credito o integrazione nel periodo.'] }],
      })
      const nome = `${(company.name ?? 'Azienda').trim()} Fatture acquisto ${meseLabel} - fino al ${periodo.fileAttuale.split('-').reverse().join('-')}.xlsx`
      scaricaBlob(await workbookBlob(wb), nome.replace(/[\\/:*?"<>|]+/g, ' '))
      const senza = dentro.filter(f => !f.negozio).length
      setEsito(`Finito: ${dentro.length} fatture nel file${senza ? `, ${senza} senza negozio (in giallo)` : ', tutte con il negozio'}; ${escluse.length} note di credito o integrazioni nel foglio «Escluse».`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      toast({ type: 'error', message: `Elenco non preparato: ${msg}` })
    } finally {
      setLavoro(false)
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex items-start gap-2">
        <FileSpreadsheet size={18} className="mt-0.5 text-emerald-600 shrink-0" />
        <div>
          <div className="font-semibold text-slate-900">Elenco fatture d'acquisto per lo studio</div>
          <div className="text-xs text-slate-500">
            Il file del mese con il negozio di ogni fattura (colonna «Note piede»). Entrano le fatture datate nel mese e quelle più vecchie arrivate dopo il file del mese prima; note di credito e integrazioni vanno nel foglio «Escluse».
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Mese</span>
          <select value={periodo.meseInizio} onChange={e => scegliMese(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5">
            {mesi.map(x => <option key={x.v} value={x.v}>{x.l}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">File del mese prima fatto il</span>
          <input type="date" value={periodo.filePrecedente} onChange={e => e.target.value && setPeriodo(p => ({ ...p, filePrecedente: e.target.value }))} className="rounded-lg border border-slate-300 px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-500">Arrivate fino al</span>
          <input type="date" value={periodo.fileAttuale} onChange={e => e.target.value && setPeriodo(p => ({ ...p, fileAttuale: e.target.value }))} className="rounded-lg border border-slate-300 px-2 py-1.5" />
        </label>
        <button type="button" onClick={scarica} disabled={lavoro || !company?.id}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
          {lavoro ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
          Scarica Excel
        </button>
      </div>
      {esito && <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{esito}</div>}
    </div>
  )
}
