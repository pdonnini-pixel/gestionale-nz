// Incassi giornalieri — la vista amministrativa dello specchietto incassi.
//
// Chi amministra (super_advisor, contabile, cfo, ceo) vede qui:
//   * il mese per tutti gli outlet (giorni × outlet, con lo stato di ogni
//     chiusura e i giorni mancanti in evidenza), oppure
//   * il mese di un solo outlet nella stessa forma del foglio Excel: una riga
//     al giorno, una colonna per canale di incasso, spese, versamento, fondo
//     cassa, differenze, stato, foto;
//   * il dettaglio di ogni giornata con le foto degli scontrini;
//   * la configurazione dei canali di incasso per outlet (tab "Canali"):
//     e' qui che si decidono le "colonne" che la cassiera vede.
// La riapertura di una chiusura confermata passa da qui (o dalla pagina
// Chiusura cassa) tramite la funzione reopen_cash_closing.

import { useAvvisoModifiche } from '../hooks/useAvvisoModifiche'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Unlock, Pencil, Image as ImageIcon, Plus, Save, Loader2, Settings2, Table2, ScanSearch, Trash2, Landmark, RefreshCw, FileSpreadsheet, RotateCcw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useCompany } from '../hooks/useCompany'
import { useCompanyLabels } from '../hooks/useCompanyLabels'
import { useOutlets } from '../hooks/useOutlets'
import { useToast } from '../components/Toast'
import { Modal } from '../components/ui/Modal'
import PageHeader from '../components/PageHeader'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { buildCashClosingsSheets } from '../lib/cashClosingsExport'
import { eveningDeviation, DEVIATION_LABELS, type DayTargetRow, type EveningDeviation, type DeviationLine } from '../lib/cashClosings'
import type { Database } from '../types/database'
import {
  type PaymentChannel, type ChannelKind, type AttachmentTarget, type ExpenseKind, type ExtractionStatus, CHANNEL_KIND_LABELS, ATTACHMENT_TARGET_LABELS, EXPENSE_KIND_LABELS,
  CLOSING_STATUS_LABELS, DEFAULT_CHANNELS, EXTRACTION_STATUS_LABELS, BANK_STATUS_LABELS, formatEuro, monthDays, todayIso, formatDateIt, MESI_IT, extractedAmount, extractedSummary, bankStatusMark, budgetTargets, type BudgetTarget, BUDGET_VAT_RATE, closingIncasso,
} from '../lib/cashClosings'

type ClosingRow = Database['public']['Tables']['outlet_daily_closings']['Row']
interface LineLite { closing_id: string; channel_id: string; amount: number; bank_status: string; bank_amount: number | null }
interface LineBank { status: string; amount: number | null }
interface AttachmentLite { id: string; closing_id: string; storage_path: string; kind: string; target: string; line_id: string | null; expense_id: string | null; extraction_status: string; extracted: unknown }
interface ExpenseLite { id: string; closing_id: string; kind: string; amount: number; description: string | null; sort_order: number }
interface BankAccountLite { id: string; bank_name: string | null; account_name: string | null }
/** Una segnalazione presa in carico dall'istruttoria serale (migrazione 342). */
interface ClosingCheckLite {
  id: string; kind: string; amount: number | null; detail: string
  outcome: 'falso_allarme' | 'sistemato' | 'da_fare' | 'informazione'
  reason: string | null; action: string | null
  undo_kind: string | null; undone_at: string | null
  message_to: string | null; message_sent_at: string | null
}
const CHECK_OUTCOME: Record<ClosingCheckLite['outcome'], { label: string; cls: string }> = {
  sistemato: { label: 'sistemato dal gestionale', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  falso_allarme: { label: 'niente da fare', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
  da_fare: { label: 'da fare', cls: 'bg-red-50 text-red-700 border-red-200' },
  informazione: { label: 'nota del negozio', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
}

const BUCKET = 'cash-closings'
const ALL = 'all'

export default function IncassiGiornalieri() {
  const { profile } = useAuth()
  const { company } = useCompany()
  const labels = useCompanyLabels()
  // Solo punti vendita: sede e magazzino non hanno cassa (tipo outlet «sede»).
  const { outlets, loading: outletsLoading } = useOutlets({ sellingOnly: true })
  const { toast } = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const role = profile?.role ?? ''
  const canManage = role === 'super_advisor' || role === 'contabile'
  const isSuper = role === 'super_advisor'
  const companyId = company?.id ?? null

  const outletFilter = params.get('outlet') || ALL
  const tabParam = params.get('tab')
  const tab = tabParam === 'canali' ? 'canali' : tabParam === 'banca' ? 'banca' : 'riepilogo'
  const initialDate = params.get('date') || todayIso()
  const [ym, setYm] = useState<{ y: number; m: number }>(() => {
    const [y, m] = initialDate.split('-').map(Number)
    return { y, m }
  })
  const [detail, setDetail] = useState<{ outletId: string; date: string } | null>(
    params.get('date') && params.get('outlet') && params.get('outlet') !== ALL ? { outletId: params.get('outlet')!, date: params.get('date')! } : null,
  )

  const [channels, setChannels] = useState<PaymentChannel[]>([])
  const [closings, setClosings] = useState<ClosingRow[]>([])
  // Corrispettivi del registro (daily_revenue) dei giorni senza chiusura di cassa:
  // i mesi caricati dal registro dello studio (es. storico Zago 2025) non hanno
  // chiusure, ma l'incasso del giorno c'e' e la griglia lo deve mostrare.
  const [registro, setRegistro] = useState<Map<string, number>>(new Map())
  const [dayTargets, setDayTargets] = useState<Map<string, Array<number | null>>>(new Map()) // outlet_id → obiettivi per giorno del mese (RPC, migration 203)
  const [targetRows, setTargetRows] = useState<Map<string, DayTargetRow[]>>(new Map())          // outlet_id → righe obiettivo del mese (per lo scostamento nel dettaglio)
  const [lines, setLines] = useState<LineLite[]>([])
  const [attachments, setAttachments] = useState<AttachmentLite[]>([])
  const [bankAccounts, setBankAccounts] = useState<BankAccountLite[]>([])
  // Obiettivo dal budget: ricavi mensili per centro di costo (Inserimento rapido, netti IVA); IVA fissa al 22 %
  const [budgetNet, setBudgetNet] = useState<Map<string, number>>(new Map())
  const vatRate = BUDGET_VAT_RATE
  const [loading, setLoading] = useState(true)

  const setFilter = (k: string, v: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p })

  const days = useMemo(() => monthDays(ym.y, ym.m), [ym])
  const today = todayIso()
  const visibleOutlets = useMemo(
    () => outlets.filter((o) => outletFilter === ALL || o.id === outletFilter),
    [outlets, outletFilter],
  )

  // ─── Caricamento del mese ─────────────────────────────────────────────
  const load = useCallback(async () => {
    if (!companyId) return
    // Nessun punto vendita visibile a questo accesso: niente da caricare, ma la
    // pagina non deve restare su «Caricamento…» (mostra l'avviso qui sotto).
    if (outlets.length === 0) { if (!outletsLoading) setLoading(false); return }
    setLoading(true)
    const from = days[0]
    const to = days[days.length - 1]
    const [chRes, clRes, baRes, bgRes, tgtRes, drRes] = await Promise.all([
      supabase.from('outlet_payment_channels').select('*').eq('company_id', companyId).order('outlet_id').order('sort_order'),
      supabase.from('outlet_daily_closings').select('*').eq('company_id', companyId).gte('closing_date', from).lte('closing_date', to).order('closing_date'),
      supabase.from('bank_accounts').select('id, bank_name, account_name').eq('company_id', companyId).eq('is_active', true).order('bank_name'),
      supabase.from('budget_confronto').select('cost_center, amount').eq('company_id', companyId).eq('year', ym.y).eq('month', ym.m).eq('entry_type', 'rev_monthly'),
      supabase.rpc('get_outlet_day_targets', { p_company_id: companyId, p_from: from, p_to: to }),
      supabase.from('daily_revenue').select('outlet_id, date, gross_revenue').eq('company_id', companyId).gte('date', from).lte('date', to),
    ])
    const reg = new Map<string, number>()
    for (const r of (drRes.data ?? []) as Array<{ outlet_id: string; date: string; gross_revenue: number | string | null }>) {
      if (r.gross_revenue != null) reg.set(`${r.outlet_id}|${r.date}`, Number(r.gross_revenue))
    }
    setRegistro(reg)
    setChannels((chRes.data ?? []) as PaymentChannel[])
    const bn = new Map<string, number>()
    for (const r of (bgRes.data ?? []) as Array<{ cost_center: string; amount: number | string }>) bn.set(r.cost_center, (bn.get(r.cost_center) ?? 0) + Number(r.amount))
    setBudgetNet(bn)
    const cls = (clRes.data ?? []) as ClosingRow[]
    const tmap = new Map<string, Array<number | null>>()
    const rmap = new Map<string, DayTargetRow[]>()
    for (const t of tgtRes.data ?? []) {
      const arr = tmap.get(t.outlet_id) ?? []
      arr[Number(t.day.slice(8, 10)) - 1] = t.target == null ? null : Number(t.target)
      tmap.set(t.outlet_id, arr)
      const rows = rmap.get(t.outlet_id) ?? []
      rows.push({ day: t.day, target: t.target == null ? null : Number(t.target), weight: Number(t.weight), day_type: t.day_type })
      rmap.set(t.outlet_id, rows)
    }
    setDayTargets(tmap)
    setTargetRows(rmap)
    setClosings(cls)
    setBankAccounts((baRes.data ?? []) as BankAccountLite[])
    if (cls.length > 0) {
      const ids = cls.map((c) => c.id)
      const [ls, as] = await Promise.all([
        fetchAllPaged<LineLite>((f, t) => supabase.from('outlet_daily_closing_lines').select('closing_id, channel_id, amount, bank_status, bank_amount').in('closing_id', ids).order('id').range(f, t), 'closing_lines'),
        fetchAllPaged<AttachmentLite>((f, t) => supabase.from('outlet_daily_closing_attachments').select('id, closing_id, storage_path, kind, target, line_id, expense_id, extraction_status, extracted').in('closing_id', ids).order('id').range(f, t), 'closing_attachments'),
      ])
      setLines(ls.map((l) => ({ ...l, amount: Number(l.amount), bank_amount: l.bank_amount == null ? null : Number(l.bank_amount) })))
      setAttachments(as)
    } else {
      setLines([]); setAttachments([])
    }
    setLoading(false)
  }, [companyId, outlets.length, outletsLoading, days, ym.y, ym.m])

  useEffect(() => { void load() }, [load])

  const closingAt = useMemo(() => {
    const map = new Map<string, ClosingRow>()
    for (const c of closings) map.set(`${c.outlet_id}|${c.closing_date}`, c)
    return map
  }, [closings])
  const linesByClosing = useMemo(() => {
    const map = new Map<string, Map<string, number>>()
    for (const l of lines) {
      if (!map.has(l.closing_id)) map.set(l.closing_id, new Map())
      map.get(l.closing_id)!.set(l.channel_id, l.amount)
    }
    return map
  }, [lines])

  // Fase 4: export Excel del mese (foglio «Riepilogo» giorni × outlet + un foglio per outlet come il vecchio Excel)
  const [exporting, setExporting] = useState(false)
  const exportExcel = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const XLSX = await import('xlsx')
      const wb = XLSX.utils.book_new()
      const sheets = buildCashClosingsSheets({ days, outlets: visibleOutlets, channels, closings, linesByClosing })
      for (const sh of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh.aoa), sh.name)
      const suffix = outletFilter === ALL ? '' : `_${(visibleOutlets[0]?.name ?? labels.pointOfSaleLower).replace(/[^\w]+/g, '_')}`
      XLSX.writeFile(wb, `incassi_${ym.y}-${String(ym.m).padStart(2, '0')}${suffix}.xlsx`)
    } catch (e) {
      toast({ type: 'error', message: `Export non riuscito: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setExporting(false)
    }
  }
  const lineBankByClosing = useMemo(() => {
    const map = new Map<string, Map<string, LineBank>>()
    for (const l of lines) {
      if (!map.has(l.closing_id)) map.set(l.closing_id, new Map())
      map.get(l.closing_id)!.set(l.channel_id, { status: l.bank_status, amount: l.bank_amount })
    }
    return map
  }, [lines])
  // Numero di foto per chiusura e segnale "≠" se una lettura automatica non
  // coincide con quanto scritto (totale corrispettivi o versamento).
  // Obiettivo del mese per outlet. Giorni trascorsi: tutto il mese se passato,
  // 0 se futuro; per il mese corrente i giorni PRIMA di oggi, piu' oggi solo se
  // la chiusura di oggi e' gia' stata inserita (altrimenti l'obiettivo di un
  // giorno ancora aperto abbasserebbe il confronto).
  const budgetRows = useMemo(() => {
    const [ty, tm, td] = today.split('-').map(Number)
    const isPast = ym.y < ty || (ym.y === ty && ym.m < tm)
    const isCurrent = ym.y === ty && ym.m === tm
    return visibleOutlets.flatMap((o) => {
      const net = o.cost_center_key ? budgetNet.get(o.cost_center_key) : undefined
      if (net == null || net <= 0) return []
      const mine = closings.filter((c) => c.outlet_id === o.id && c.status !== 'bozza')
      const daRegistro = days.reduce((s, d) => s + (closingAt.has(`${o.id}|${d}`) ? 0 : registro.get(`${o.id}|${d}`) ?? 0), 0)
      // Incassato a oggi: corrispettivi + fatture delle chiusure non in bozza (lordo), più il registro nei giorni senza chiusura
      const mtd = mine.filter((c) => !c.is_closed_day).reduce((s, c) => s + closingIncasso(c), 0) + daRegistro
      const todayDone = mine.some((c) => c.closing_date === today)
      const elapsed = isPast ? days.length : isCurrent ? Math.max(0, td - 1) + (todayDone ? 1 : 0) : 0
      return [{ outlet: o, t: budgetTargets({ monthNet: net, vatRate, daysInMonth: days.length, dayOfMonth: elapsed, mtd, dayTargets: dayTargets.get(o.id) }) }]
    })
  }, [visibleOutlets, budgetNet, closings, closingAt, registro, days, ym, today, dayTargets])

  const attCount = useMemo(() => {
    const map = new Map<string, { n: number; mismatch: boolean }>()
    for (const a of attachments) {
      const cur = map.get(a.closing_id) ?? { n: 0, mismatch: false }
      cur.n += 1
      const c = closings.find((x) => x.id === a.closing_id)
      const read = extractedAmount(a.extracted)
      if (c && read != null && (a.extraction_status === 'letta' || a.extraction_status === 'da_rivedere')) {
        const declared = a.target === 'totale' ? Number(c.total_receipts) : a.target === 'versamento' ? Number(c.cash_deposit) : null
        if (declared != null && Math.abs(declared - read) >= 0.005) cur.mismatch = true
      }
      map.set(a.closing_id, cur)
    }
    return map
  }, [attachments, closings])

  const prevMonth = () => setYm(({ y, m }) => (m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 }))
  const nextMonth = () => setYm(({ y, m }) => (m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 }))

  const statusCls = (c: ClosingRow | undefined, d: string) => {
    if (!c) return d < today ? 'bg-red-50 text-red-700' : 'bg-white text-slate-300'
    if (c.is_closed_day) return 'bg-slate-100 text-slate-500'
    if (c.status === 'bozza') return 'bg-amber-50 text-amber-800'
    return 'bg-emerald-50 text-emerald-800'
  }

  const openClosingPage = (outletId: string, date: string) => navigate(`/chiusura-cassa?outlet=${outletId}&date=${date}`)

  // ─── Render ───────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-white">
      <div className="p-4 sm:p-6 max-w-[1600px] mx-auto">
      <PageHeader
        title="Incassi giornalieri"
        subtitle="Chiusure di cassa dei punti vendita: totali, canali, foto degli scontrini"
        actions={(
          <div className="flex items-center gap-2">
            <button onClick={() => setFilter('tab', '')} className={`px-3 py-1.5 text-sm rounded-lg border ${tab === 'riepilogo' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-300 text-slate-700'}`}><Table2 size={14} className="inline mr-1" />Riepilogo</button>
            {canManage && <button onClick={() => setFilter('tab', 'banca')} className={`px-3 py-1.5 text-sm rounded-lg border ${tab === 'banca' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-300 text-slate-700'}`}><Landmark size={14} className="inline mr-1" />Banca</button>}
            <button onClick={() => setFilter('tab', 'canali')} className={`px-3 py-1.5 text-sm rounded-lg border ${tab === 'canali' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-300 text-slate-700'}`}><Settings2 size={14} className="inline mr-1" />Canali di incasso</button>
          </div>
        )}
      />

      {tab === 'riepilogo' && (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="flex items-center bg-white border border-slate-200 rounded-lg">
              <button onClick={prevMonth} className="p-2 hover:bg-slate-100 rounded-l-lg" aria-label="Mese precedente"><ChevronLeft size={18} /></button>
              <span className="px-3 text-sm font-semibold text-slate-800 min-w-[140px] text-center">{MESI_IT[ym.m - 1]} {ym.y}</span>
              <button onClick={nextMonth} className="p-2 hover:bg-slate-100 rounded-r-lg" aria-label="Mese successivo"><ChevronRight size={18} /></button>
            </div>
            <select value={outletFilter} onChange={(e) => setFilter('outlet', e.target.value === ALL ? '' : e.target.value)} className="text-sm border border-slate-300 rounded-lg px-2 py-2 bg-white">
              <option value={ALL}>Tutti i punti vendita</option>
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button onClick={() => void exportExcel()} disabled={loading || exporting || closings.length === 0}
              title="Scarica il mese in Excel: foglio Riepilogo giorni × punti vendita e un foglio per punto vendita con tutti i canali"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50">
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}Esporta Excel
            </button>
            <div className="flex gap-3 text-[11px] text-slate-500 ml-auto">
              <span><i className="inline-block w-3 h-3 rounded bg-emerald-100 border border-emerald-300 mr-1 align-middle" />confermata</span>
              <span><i className="inline-block w-3 h-3 rounded bg-amber-100 border border-amber-300 mr-1 align-middle" />bozza</span>
              <span title="Incasso letto dal registro corrispettivi: per questo giorno non c'è una chiusura di cassa"><i className="inline-block w-3 h-3 rounded bg-sky-100 border border-sky-300 mr-1 align-middle" />dal registro</span>
              <span><i className="inline-block w-3 h-3 rounded bg-red-50 border border-red-200 mr-1 align-middle" />mancante</span>
            </div>
          </div>

          {!loading && (
            <BudgetPanel rows={budgetRows} missing={visibleOutlets.filter((o) => !budgetRows.some((r) => r.outlet.id === o.id)).map((o) => o.name)} vatRate={vatRate} daysInMonth={days.length} monthLabel={`${MESI_IT[ym.m - 1]} ${ym.y}`} />
          )}

          {loading ? (
            <div className="py-12 text-center text-slate-500"><Loader2 className="inline animate-spin mr-2" size={18} />Caricamento…</div>
          ) : outlets.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
              Nessun punto vendita è collegato a questo accesso. Chiedi a chi amministra il gestionale di assegnarti i punti vendita da
              Impostazioni → Utenti.
            </div>
          ) : outletFilter === ALL ? (
            <MatrixView days={days} outlets={visibleOutlets} closingAt={closingAt} registroAt={registro} statusCls={statusCls} onOpen={(o, d) => setDetail({ outletId: o, date: d })} />
          ) : (
            <OutletSheet
              days={days} outletId={outletFilter} channels={channels.filter((c) => c.outlet_id === outletFilter && c.is_active)}
              closingAt={closingAt} registroAt={registro} linesByClosing={linesByClosing} lineBankByClosing={lineBankByClosing} attCount={attCount} statusCls={statusCls}
              onOpen={(d) => setDetail({ outletId: outletFilter, date: d })}
            />
          )}
        </>
      )}

      {tab === 'canali' && (
        <ChannelsEditor outlets={outlets} channels={channels} bankAccounts={bankAccounts} companyId={companyId} canManage={canManage} onChanged={load} />
      )}

      {tab === 'banca' && canManage && (
        <BankCheckPanel ym={ym} onPrev={prevMonth} onNext={nextMonth} onMatched={load} />
      )}

      {detail && (
        <ClosingDetail
          outletName={outlets.find((o) => o.id === detail.outletId)?.name ?? ''}
          date={detail.date}
          closing={closingAt.get(`${detail.outletId}|${detail.date}`) ?? null}
          channels={channels.filter((c) => c.outlet_id === detail.outletId)}
          lines={linesByClosing}
          lineBank={lineBankByClosing.get(closingAt.get(`${detail.outletId}|${detail.date}`)?.id ?? '')}
          attachments={attachments}
          deviation={(() => {
            const c = closingAt.get(`${detail.outletId}|${detail.date}`)
            if (!c || c.is_closed_day) return null
            const monthActuals: Record<string, number> = {}
            for (const x of closings) if (x.outlet_id === detail.outletId && x.closing_date !== detail.date && x.status !== 'bozza' && !x.is_closed_day) monthActuals[x.closing_date] = Number(x.total_receipts) + Number(x.invoices_total ?? 0)
            return eveningDeviation({ day: detail.date, dayActual: Number(c.total_receipts) + Number(c.invoices_total ?? 0), targets: targetRows.get(detail.outletId) ?? [], monthActuals })
          })()}
          canManage={canManage}
          isSuper={isSuper}
          onClose={() => setDetail(null)}
          onEdit={() => openClosingPage(detail.outletId, detail.date)}
          onReopened={async () => { setDetail(null); await load(); toast({ type: 'success', message: 'Chiusura riaperta' }) }}
          onDeleted={async () => { setDetail(null); await load(); toast({ type: 'success', message: 'Giornata cancellata: si può reinserire da zero' }) }}
        />
      )}
      </div>
    </div>
  )
}

// ─── Obiettivo del mese (budget Inserimento rapido) ────────────────────
function BudgetPanel({ rows, missing, vatRate, daysInMonth, monthLabel }: {
  rows: Array<{ outlet: { id: string; name: string }; t: BudgetTarget }>
  missing: string[]
  vatRate: number
  daysInMonth: number
  monthLabel: string
}) {
  const [open, setOpen] = useState(true)
  if (rows.length === 0) {
    return (
      <div className="mb-4 text-xs text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-3">
        Nessun budget ricavi per {monthLabel} nell'Inserimento rapido: l'obiettivo del mese non è disponibile.{' '}
        <a href="/budget?tab=rapido" className="text-blue-600 hover:underline">Inserisci il budget</a>.
      </div>
    )
  }
  const sum = (f: (t: BudgetTarget) => number) => rows.reduce((s, r) => s + f(r.t), 0)
  const tot = { monthGross: sum((t) => t.monthGross), toDateTarget: sum((t) => t.toDateTarget), mtd: sum((t) => t.mtd), dayTarget: sum((t) => t.dayTarget) }
  const totDelta = tot.mtd - tot.toDateTarget
  const totPct = tot.toDateTarget > 0 ? Math.round((tot.mtd / tot.toDateTarget) * 100) : null
  const totPctMonth = tot.monthGross > 0 ? Math.round((tot.mtd / tot.monthGross) * 100) : null
  const segno = (n: number) => `${n >= 0 ? '+' : ''}${formatEuro(n)}`
  const andamento = (n: number, pct: number | null) => `${n >= 0 ? '+' : ''}${formatEuro(n)}${pct != null ? ` (${pct} %)` : ''}`
  const totProj = rows.some((r) => r.t.projection != null) ? sum((t) => t.projection ?? 0) : null
  const deltaCls = (n: number) => (Math.abs(n) < 0.005 ? 'text-slate-700' : n > 0 ? 'text-emerald-700' : 'text-red-700')
  const delta = (n: number) => `${n >= 0 ? '+' : ''}${formatEuro(n)}`
  return (
    <div className="mb-4 bg-white border border-slate-200 rounded-xl">
      <button onClick={() => setOpen((v) => !v)} className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left">
        <span className="text-sm font-semibold text-slate-800">Obiettivo del mese</span>
        <span className="text-xs text-slate-500">budget mese <strong className="text-slate-700">{formatEuro(tot.monthGross)}</strong> · incassato <strong className="text-slate-700">{formatEuro(tot.mtd)}</strong>{totPctMonth != null ? ` (${totPctMonth} % del mese)` : ''} · rispetto all'obiettivo a oggi {formatEuro(tot.toDateTarget)}: <strong className={deltaCls(totDelta)}>{andamento(totDelta, totPct)}</strong></span>
        <span className="ml-auto text-xs text-blue-600">{open ? 'nascondi' : 'mostra'}</span>
      </button>
      {open && (
        <div className="overflow-x-auto border-t border-slate-100">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">Punto vendita</th>
                <th className="px-3 py-2 text-right">Budget mese</th>
                <th className="px-3 py-2 text-right">Obiettivo giorno</th>
                <th className="px-3 py-2 text-right">Obiettivo a oggi</th>
                <th className="px-3 py-2 text-right">Incassato a oggi</th>
                <th className="px-3 py-2 text-right">Vs obiettivo a oggi</th>
                <th className="px-3 py-2 text-right">Raggiunto del mese</th>
                <th className="px-3 py-2 text-right">Proiezione fine mese</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ outlet, t }) => (
                <tr key={outlet.id} className="border-t border-slate-100">
                  <td className="px-3 py-1.5 font-medium text-slate-800 whitespace-nowrap">{outlet.name}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEuro(t.monthGross)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEuro(t.dayTarget)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEuro(t.toDateTarget)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatEuro(t.mtd)}</td>
                  <td className={`px-3 py-1.5 text-right tabular-nums ${deltaCls(t.delta)}`}>{segno(t.delta)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{t.pctMonth == null ? '—' : `${t.pctMonth} %`}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{t.projection == null ? '—' : formatEuro(t.projection)}</td>
                </tr>
              ))}
            </tbody>
            {rows.length > 1 && (
              <tfoot className="bg-slate-50 font-semibold">
                <tr>
                  <td className="px-3 py-2">Totale</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEuro(tot.monthGross)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEuro(tot.dayTarget)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEuro(tot.toDateTarget)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEuro(tot.mtd)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${deltaCls(totDelta)}`}>{segno(totDelta)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{totPctMonth == null ? '—' : `${totPctMonth} %`}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{totProj == null ? '—' : formatEuro(totProj)}</td>
                </tr>
              </tfoot>
            )}
          </table>
          <p className="px-4 py-2 text-[11px] text-slate-500">
            Budget ricavi dell'<a href="/budget?tab=rapido" className="text-blue-600 hover:underline">Inserimento rapido</a> + IVA {String(vatRate).replace('.', ',')} % (fissa), distribuito sui {daysInMonth} giorni con i pesi per giorno della settimana. Incassato = corrispettivi + fatture delle chiusure di cassa non in bozza (nei giorni senza chiusura, il registro corrispettivi), IVA compresa. Come si calcola: pulsante «?» in basso a destra.
            {missing.length > 0 && <> Senza budget per questo mese: {missing.join(', ')}.</>}
          </p>
        </div>
      )}
    </div>
  )
}

// ─── Vista giorni × outlet ─────────────────────────────────────────────
function MatrixView({ days, outlets, closingAt, registroAt, statusCls, onOpen }: {
  days: string[]
  outlets: Array<{ id: string; name: string }>
  closingAt: Map<string, ClosingRow>
  registroAt: Map<string, number>
  statusCls: (c: ClosingRow | undefined, d: string) => string
  onOpen: (outletId: string, date: string) => void
}) {
  const today = todayIso()
  // Il giorno con la chiusura vale la chiusura; senza chiusura vale il registro corrispettivi.
  const valore = (oid: string, d: string) => {
    const c = closingAt.get(`${oid}|${d}`)
    return c ? Number(c.total_receipts ?? 0) : registroAt.get(`${oid}|${d}`) ?? 0
  }
  const colTotal = (oid: string) => days.reduce((s, d) => s + valore(oid, d), 0)
  const rowTotal = (d: string) => outlets.reduce((s, o) => s + valore(o.id, d), 0)
  return (
    <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th className="px-3 py-2 text-left sticky left-0 bg-slate-50">Giorno</th>
            {outlets.map((o) => <th key={o.id} className="px-3 py-2 text-right whitespace-nowrap">{o.name}</th>)}
            <th className="px-3 py-2 text-right">Totale</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d} className={`border-t border-slate-100 ${d === today ? 'bg-blue-50/40' : ''}`}>
              <td className="px-3 py-1.5 sticky left-0 bg-white whitespace-nowrap text-slate-700">{formatDateIt(d, true).replace(/ \d{4}$/, '')}</td>
              {outlets.map((o) => {
                const c = closingAt.get(`${o.id}|${d}`)
                const reg = c ? undefined : registroAt.get(`${o.id}|${d}`)
                return (
                  <td key={o.id} className="px-1 py-1">
                    <button onClick={() => onOpen(o.id, d)}
                      title={reg != null ? "Incasso dal registro corrispettivi: per questo giorno non c'è una chiusura di cassa" : undefined}
                      className={`w-full text-right px-2 py-1 rounded-md tabular-nums ${reg != null ? 'bg-sky-50 text-sky-800' : statusCls(c, d)} hover:ring-1 hover:ring-blue-400`}>
                      {c ? (c.is_closed_day ? 'chiuso' : formatEuro(Number(c.total_receipts))) : reg != null ? formatEuro(reg) : d <= today ? '—' : ''}
                    </button>
                  </td>
                )
              })}
              <td className="px-3 py-1.5 text-right tabular-nums font-semibold text-slate-800">{d <= today ? formatEuro(rowTotal(d)) : ''}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-50 font-semibold">
          <tr>
            <td className="px-3 py-2 sticky left-0 bg-slate-50">Totale mese</td>
            {outlets.map((o) => <td key={o.id} className="px-3 py-2 text-right tabular-nums">{formatEuro(colTotal(o.id))}</td>)}
            <td className="px-3 py-2 text-right tabular-nums">{formatEuro(outlets.reduce((s, o) => s + colTotal(o.id), 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

// ─── Vista di un outlet come il foglio Excel ───────────────────────────
function OutletSheet({ days, outletId, channels, closingAt, registroAt, linesByClosing, lineBankByClosing, attCount, statusCls, onOpen }: {
  days: string[]
  outletId: string
  registroAt: Map<string, number>
  channels: PaymentChannel[]
  closingAt: Map<string, ClosingRow>
  linesByClosing: Map<string, Map<string, number>>
  lineBankByClosing: Map<string, Map<string, LineBank>>
  attCount: Map<string, { n: number; mismatch: boolean }>
  statusCls: (c: ClosingRow | undefined, d: string) => string
  onOpen: (date: string) => void
}) {
  const today = todayIso()
  const sum = (pick: (c: ClosingRow) => number) => days.reduce((s, d) => { const c = closingAt.get(`${outletId}|${d}`); return s + (c ? pick(c) : 0) }, 0)
  const sumCh = (chId: string) => days.reduce((s, d) => { const c = closingAt.get(`${outletId}|${d}`); return s + (c ? linesByClosing.get(c.id)?.get(chId) ?? 0 : 0) }, 0)
  const num = (n: number | null | undefined) => (n == null ? '' : formatEuro(Number(n)))
  return (
    <div className="max-w-full overflow-x-auto bg-white border border-slate-200 rounded-xl">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500 leading-tight">
          <tr>
            <th className="px-2 py-2 text-left sticky left-0 bg-slate-50">Data</th>
            <th className="px-2 py-2 text-right">Totale corrisp.</th>
            {channels.map((ch) => <th key={ch.id} className="px-2 py-2 text-right">{ch.label}</th>)}
            <th className="px-2 py-2 text-right">Spese cassa</th>
            <th className="px-2 py-2 text-right">Rimborsi</th>
            <th className="px-2 py-2 text-right">Versamenti</th>
            <th className="px-2 py-2 text-right">Fondo cassa</th>
            <th className="px-2 py-2 text-right">Diff. cassa</th>
            <th className="px-2 py-2 text-center">Foto</th>
            <th className="px-2 py-2 text-left">Stato</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const c = closingAt.get(`${outletId}|${d}`)
            const lm = c ? linesByClosing.get(c.id) : undefined
            const reg = c ? undefined : registroAt.get(`${outletId}|${d}`)
            return (
              <tr key={d} className={`border-t border-slate-100 cursor-pointer hover:bg-blue-50/40 ${reg != null ? 'bg-sky-50 text-sky-800' : statusCls(c, d)}`} onClick={() => onOpen(d)}>
                <td className="px-2 py-1.5 sticky left-0 bg-inherit whitespace-nowrap">{formatDateIt(d, true).replace(/ \d{4}$/, '')}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{c ? (c.is_closed_day ? 'chiuso' : num(c.total_receipts)) : reg != null ? num(reg) : d <= today ? '—' : ''}</td>
                {channels.map((ch) => {
                  const b = c && (ch.kind === 'pos' || ch.kind === 'pos_amex') ? lineBankByClosing.get(c.id)?.get(ch.id) : undefined
                  const bm = bankStatusMark(b?.status)
                  return (
                    <td key={ch.id} className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                      {lm ? num(lm.get(ch.id) ?? 0) : ''}
                      {b && bm.mark && <span className={`ml-1 text-xs ${bm.cls}`} title={`${BANK_STATUS_LABELS[b.status as keyof typeof BANK_STATUS_LABELS] ?? b.status}${b.amount != null ? ` · banca ${formatEuro(b.amount)}` : ''}`}>{bm.mark}</span>}
                    </td>
                  )
                })}
                <td className="px-2 py-1.5 text-right tabular-nums" title={c?.cash_expenses_note ?? ''}>{c ? num(c.cash_expenses) : ''}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{c ? num(c.customer_refunds) : ''}</td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap" title={`${c?.cash_deposit_note ?? ''}${c && Number(c.cash_deposit) > 0 ? ` · ${BANK_STATUS_LABELS[c.deposit_bank_status as keyof typeof BANK_STATUS_LABELS] ?? c.deposit_bank_status}` : ''}`}>
                  {c ? num(c.cash_deposit) : ''}
                  {c && Number(c.cash_deposit) > 0 && bankStatusMark(c.deposit_bank_status).mark && <span className={`ml-1 text-xs ${bankStatusMark(c.deposit_bank_status).cls}`}>{bankStatusMark(c.deposit_bank_status).mark}</span>}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">{c ? num(c.cash_float_declared) : ''}</td>
                <td className={`px-2 py-1.5 text-right tabular-nums ${c && Number(c.cash_difference) !== 0 ? 'text-red-700' : ''}`}>{c ? num(c.cash_difference) : ''}</td>
                <td className="px-2 py-1.5 text-center">{c ? <>{attCount.get(c.id)?.n ?? 0}{attCount.get(c.id)?.mismatch && <span className="ml-1 text-amber-700 font-semibold" title="Una foto letta automaticamente non coincide con quanto scritto: apri il dettaglio">≠</span>}</> : ''}</td>
                <td className="px-2 py-1.5 text-xs">{c ? (c.is_closed_day ? 'Negozio chiuso' : CLOSING_STATUS_LABELS[c.status as keyof typeof CLOSING_STATUS_LABELS]) : reg != null ? 'Dal registro' : d < today ? 'Mancante' : ''}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot className="bg-slate-50 font-semibold">
          <tr>
            <td className="px-2 py-1.5 sticky left-0 bg-slate-50">Totale mese</td>
            <td className="px-2 py-1.5 text-right tabular-nums">{formatEuro(sum((c) => Number(c.total_receipts)) + days.reduce((s, d) => s + (closingAt.has(`${outletId}|${d}`) ? 0 : registroAt.get(`${outletId}|${d}`) ?? 0), 0))}</td>
            {channels.map((ch) => <td key={ch.id} className="px-2 py-1.5 text-right tabular-nums">{formatEuro(sumCh(ch.id))}</td>)}
            <td className="px-2 py-1.5 text-right tabular-nums">{formatEuro(sum((c) => Number(c.cash_expenses)))}</td>
            <td className="px-2 py-1.5 text-right tabular-nums">{formatEuro(sum((c) => Number(c.customer_refunds)))}</td>
            <td className="px-2 py-1.5 text-right tabular-nums">{formatEuro(sum((c) => Number(c.cash_deposit)))}</td>
            <td colSpan={4} />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

// ─── Dettaglio di una giornata ─────────────────────────────────────────
function ClosingDetail({ outletName, date, closing, channels, lines, lineBank, attachments, deviation, canManage, isSuper, onClose, onEdit, onReopened, onDeleted }: {
  outletName: string
  date: string
  closing: ClosingRow | null
  channels: PaymentChannel[]
  lines: Map<string, Map<string, number>>
  lineBank: Map<string, LineBank> | undefined
  attachments: AttachmentLite[]
  deviation: EveningDeviation | null
  canManage: boolean
  isSuper: boolean
  onClose: () => void
  onEdit: () => void
  onReopened: () => Promise<void>
  onDeleted: () => Promise<void>
}) {
  const { toast } = useToast()
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [bankMatches, setBankMatches] = useState<Array<{ id: string; line_id: string | null; amount: number; match_type: string; reference_date: string | null; tx_date: string | null; descr: string | null }>>([])
  const [expenses, setExpenses] = useState<ExpenseLite[]>([])
  const [lineChannel, setLineChannel] = useState<Record<string, string>>({})
  /** Esiti dell'istruttoria serale su questa giornata (migrazione 342). */
  const [checks, setChecks] = useState<ClosingCheckLite[]>([])
  const [undoing, setUndoing] = useState<Set<string>>(new Set())
  /** Letture rifatte da qui (pulsante "Rileggi"): sovrascrivono quelle arrivate dalla pagina. */
  const [reread, setReread] = useState<Record<string, { extraction_status: string; extracted: unknown }>>({})
  const [rereading, setRereading] = useState<Set<string>>(new Set())
  const atts = closing ? attachments.filter((a) => a.closing_id === closing.id).map((a) => (reread[a.id] ? { ...a, ...reread[a.id] } : a)) : []

  const rereadPhoto = async (id: string) => {
    setRereading((set) => new Set(set).add(id))
    try {
      const { data, error } = await supabase.functions.invoke<{ data?: { status: string; extracted: unknown } }>('closing-photo-extract', { body: { attachment_id: id } })
      if (error || !data?.data) throw new Error(error?.message ?? 'risposta vuota')
      setReread((m) => ({ ...m, [id]: { extraction_status: data.data!.status, extracted: data.data!.extracted } }))
    } catch (e) {
      toast({ type: 'error', message: 'Lettura non riuscita: ' + String((e as Error).message) })
    } finally {
      setRereading((set) => { const n = new Set(set); n.delete(id); return n })
    }
  }

  // Spese/rimborsi e mappa riga→canale servono solo qui: si caricano all'apertura.
  useEffect(() => {
    if (!closing) { setExpenses([]); setLineChannel({}); setChecks([]); return }
    let cancelled = false
    ;(async () => {
      const [eRes, lRes, cRes] = await Promise.all([
        supabase.from('outlet_daily_closing_expenses').select('id, closing_id, kind, amount, description, sort_order').eq('closing_id', closing.id).order('sort_order'),
        supabase.from('outlet_daily_closing_lines').select('id, channel_id').eq('closing_id', closing.id),
        supabase.from('closing_checks').select('id, kind, amount, detail, outcome, reason, action, undo_kind, undone_at, message_to, message_sent_at').eq('closing_id', closing.id).order('created_at'),
      ])
      if (cancelled) return
      setChecks((cRes.data ?? []) as ClosingCheckLite[])
      setExpenses(((eRes.data ?? []) as ExpenseLite[]).map((e) => ({ ...e, amount: Number(e.amount) })))
      const map: Record<string, string> = {}
      for (const l of lRes.data ?? []) map[l.id] = l.channel_id
      setLineChannel(map)
      // Movimenti bancari abbinati a questa giornata (fase 3)
      const { data: mRes } = await supabase.from('closing_bank_matches').select('id, line_id, amount, match_type, reference_date, bank_transaction_id').eq('closing_id', closing.id)
      const ms = mRes ?? []
      const txIds = ms.map((m) => m.bank_transaction_id)
      const { data: txRes } = txIds.length ? await supabase.from('bank_transactions').select('id, transaction_date, description').in('id', txIds) : { data: [] }
      if (cancelled) return
      const txMap = new Map((txRes ?? []).map((t) => [t.id, t]))
      setBankMatches(ms.map((m) => ({ id: m.id, line_id: m.line_id, amount: Number(m.amount), match_type: m.match_type, reference_date: m.reference_date,
        tx_date: txMap.get(m.bank_transaction_id)?.transaction_date ?? null, descr: (txMap.get(m.bank_transaction_id)?.description ?? '').replace(/^Causale:.*?Descrizione:\s*/i, '').slice(0, 110) || null })))
    })()
    return () => { cancelled = true }
  }, [closing?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (atts.length === 0) { setUrls({}); return }
    let cancelled = false
    ;(async () => {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(atts.map((a) => a.storage_path), 3600)
      if (cancelled || !data) return
      const map: Record<string, string> = {}
      data.forEach((d, i) => { if (d.signedUrl) map[atts[i].storage_path] = d.signedUrl })
      setUrls(map)
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing?.id, attachments.length])

  /** Annulla una correzione fatta dall'istruttoria e rimette i valori di prima. */
  const undoCheck = async (id: string) => {
    setUndoing((set) => new Set(set).add(id))
    try {
      const { error } = await supabase.rpc('undo_closing_check', { p_check_id: id })
      if (error) throw new Error(error.message)
      setChecks((list) => list.map((c) => (c.id === id ? { ...c, undone_at: new Date().toISOString(), outcome: 'da_fare' } : c)))
      toast({ type: 'success', message: 'Correzione annullata: i valori sono tornati come li aveva scritti il negozio.' })
      await onReopened()
    } catch (e) {
      toast({ type: 'error', message: 'Annullo non riuscito: ' + String((e as Error).message) })
    } finally {
      setUndoing((set) => { const n = new Set(set); n.delete(id); return n })
    }
  }

  const reopen = async () => {
    if (!closing) return
    setBusy(true)
    const { error } = await supabase.rpc('reopen_cash_closing', { p_closing_id: closing.id, p_reason: reason || undefined })
    setBusy(false)
    if (error) { toast({ type: 'error', message: error.message }); return }
    await onReopened()
  }

  // Solo super advisor: file dal bucket via Storage API, poi la RPC che toglie
  // tutto il resto (righe, spese, foto, ricavo proiettato) e lascia traccia.
  const deleteDay = async () => {
    if (!closing || !isSuper) return
    setBusy(true)
    const paths = atts.map((a) => a.storage_path)
    if (paths.length > 0) {
      const { error: stErr } = await supabase.storage.from(BUCKET).remove(paths)
      if (stErr) console.warn('[incassi] file non rimossi dal bucket', stErr)
    }
    const { error } = await supabase.rpc('delete_cash_closing', { p_closing_id: closing.id, p_reason: reason || undefined })
    setBusy(false)
    if (error) { toast({ type: 'error', message: error.message }); return }
    await onDeleted()
  }

  const lm = closing ? lines.get(closing.id) : undefined
  const photoLabel = (a: AttachmentLite): string => {
    const t = a.target as AttachmentTarget
    if (t === 'canale') return `Chiusura POS · ${channels.find((c) => c.id === lineChannel[a.line_id ?? ''])?.label ?? 'canale'}`
    if (t === 'spesa') { const e = expenses.find((x) => x.id === a.expense_id); return `Spesa · ${e?.description || formatEuro(e?.amount ?? 0)}` }
    return ATTACHMENT_TARGET_LABELS[t] ?? a.kind
  }
  /** Valore scritto nella chiusura per la riga a cui la foto appartiene. */
  const declaredFor = (a: AttachmentLite): number | null => {
    if (!closing) return null
    const t = a.target as AttachmentTarget
    if (t === 'totale') return Number(closing.total_receipts)
    if (t === 'canale') { const chId = lineChannel[a.line_id ?? '']; return chId ? (lm?.get(chId) ?? 0) : null }
    if (t === 'spesa') { const e = expenses.find((x) => x.id === a.expense_id); return e ? e.amount : null }
    if (t === 'versamento') return Number(closing.cash_deposit)
    return null
  }
  const extractionBadge = (a: AttachmentLite) => {
    if (rereading.has(a.id)) return <span className="inline-flex items-center gap-1 text-[11px] text-blue-700"><Loader2 size={11} className="animate-spin" />lettura…</span>
    const st = a.extraction_status as ExtractionStatus
    const amount = extractedAmount(a.extracted)
    const declared = declaredFor(a)
    const diff = amount != null && declared != null ? Math.round((amount - declared) * 100) / 100 : null
    const cls = st === 'letta' && diff === 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : st === 'letta' || st === 'da_rivedere' ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-slate-50 text-slate-500 border-slate-200'
    return (
      <div className="mt-1 space-y-0.5">
        <span className={`inline-block text-[11px] border rounded px-1.5 py-0.5 ${cls}`}>
          {amount != null ? `dalla foto ${formatEuro(amount)}` : EXTRACTION_STATUS_LABELS[st] ?? st}
          {diff != null && diff !== 0 && ` · scritto ${formatEuro(declared)} (${diff > 0 ? '+' : ''}${formatEuro(diff)})`}
          {diff === 0 && st === 'da_rivedere' && ' · incerta'}
        </span>
        {extractedSummary(a.target as AttachmentTarget, a.extracted).filter((x) => !/^(totale|importo) /.test(x)).length > 0 && (
          <div className="text-[10px] text-slate-500 leading-tight">{extractedSummary(a.target as AttachmentTarget, a.extracted).filter((x) => !/^(totale|importo) /.test(x)).join(' · ')}</div>
        )}
        {canManage && (
          <button type="button" onClick={() => void rereadPhoto(a.id)} className="text-[10px] text-blue-700 underline inline-flex items-center gap-0.5"><ScanSearch size={10} />Rileggi</button>
        )}
      </div>
    )
  }
  const row = (label: string, value: string, strong = false) => (
    <div className="flex justify-between py-1 border-b border-slate-100 text-sm"><span className="text-slate-600">{label}</span><span className={`tabular-nums ${strong ? 'font-semibold' : ''}`}>{value}</span></div>
  )
  const thumb = (a: AttachmentLite) => (
    <div key={a.id}>
      <a href={urls[a.storage_path]} target="_blank" rel="noreferrer" className="block">
        {urls[a.storage_path] ? <img src={urls[a.storage_path]} alt={photoLabel(a)} className="w-full h-28 object-cover rounded-lg border border-slate-200" /> : <div className="h-28 bg-slate-100 rounded-lg" />}
        <div className="text-[11px] text-slate-500 truncate mt-0.5">{photoLabel(a)}</div>
      </a>
      {extractionBadge(a)}
    </div>
  )

  return (
    <Modal open onClose={onClose} title={`${outletName} · ${formatDateIt(date, true)}`} maxWidthClass="max-w-2xl">
      {!closing ? (
        <div className="text-sm text-slate-600">
          <p>Nessuna chiusura registrata per questo giorno.</p>
          <button onClick={onEdit} className="mt-3 px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-medium inline-flex items-center gap-1"><Pencil size={14} />Compila la chiusura</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`px-2 py-0.5 rounded-full ${closing.status === 'bozza' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
              {closing.is_closed_day ? 'Negozio chiuso' : CLOSING_STATUS_LABELS[closing.status as keyof typeof CLOSING_STATUS_LABELS]}
            </span>
            {closing.closed_by_name && <span className="text-slate-500">chiusa da {closing.closed_by_name}</span>}
            {closing.confirmed_at && <span className="text-slate-500">confermata il {new Date(closing.confirmed_at).toLocaleString('it-IT')}</span>}
            {closing.reopen_reason && <span className="text-amber-700">riaperta: {closing.reopen_reason}</span>}
          </div>
          {!closing.is_closed_day && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
              <div>
                {row('Totale corrispettivi', formatEuro(Number(closing.total_receipts)), true)}
                {Number(closing.invoices_total) !== 0 && row('+ Fatture', formatEuro(Number(closing.invoices_total)))}
                {row('= Totale incassato', formatEuro(Number(closing.total_receipts) + Number(closing.invoices_total)), true)}
                {channels.filter((ch) => ch.kind !== 'fattura').map((ch) => {
                  const b = ch.kind === 'pos' || ch.kind === 'pos_amex' ? lineBank?.get(ch.id) : undefined
                  const bm = bankStatusMark(b?.status)
                  return (
                    <div key={ch.id}>
                      {row(ch.label, formatEuro(lm?.get(ch.id) ?? 0))}
                      {b && (lm?.get(ch.id) ?? 0) > 0 && (
                        <div className={`text-[11px] -mt-0.5 mb-1 ${bm.cls}`}>{bm.mark} {BANK_STATUS_LABELS[b.status as keyof typeof BANK_STATUS_LABELS] ?? b.status}{b.amount != null ? ` · banca ${formatEuro(b.amount)}` : ''}</div>
                      )}
                    </div>
                  )
                })}
                {row('Somma mezzi di pagamento', formatEuro(Number(closing.channels_total)))}
                {row('Differenza incassato − mezzi', formatEuro(Number(closing.receipts_difference)), Number(closing.receipts_difference) !== 0)}
              </div>
              <div>
                {expenses.map((e) => <div key={e.id}>{row(`${EXPENSE_KIND_LABELS[e.kind as ExpenseKind] ?? e.kind}${e.description ? ` · ${e.description}` : ''}`, formatEuro(e.amount))}</div>)}
                {row('Totale spese cassa', formatEuro(Number(closing.cash_expenses)))}
                {Number(closing.customer_refunds) > 0 && row('Totale rimborsi a cliente', formatEuro(Number(closing.customer_refunds)))}
                {row(`Versamento${closing.cash_deposit_note ? ` (${closing.cash_deposit_note})` : ''}`, formatEuro(Number(closing.cash_deposit)))}
                {Number(closing.cash_deposit) > 0 && (
                  <div className={`text-[11px] -mt-0.5 mb-1 ${bankStatusMark(closing.deposit_bank_status).cls}`}>{bankStatusMark(closing.deposit_bank_status).mark} {BANK_STATUS_LABELS[closing.deposit_bank_status as keyof typeof BANK_STATUS_LABELS] ?? closing.deposit_bank_status}{closing.deposit_bank_amount != null ? ` · banca ${formatEuro(Number(closing.deposit_bank_amount))}` : ''}</div>
                )}
                {row('Contante atteso in cassa', closing.cash_float_expected == null ? '—' : formatEuro(Number(closing.cash_float_expected)))}
                {row('Fondo cassa contato', closing.cash_float_declared == null ? '—' : formatEuro(Number(closing.cash_float_declared)))}
                {row('Contanti da versare contati', closing.cash_pending_declared == null ? '—' : formatEuro(Number(closing.cash_pending_declared)))}
                {row('Differenza di cassa', closing.cash_difference == null ? '—' : formatEuro(Number(closing.cash_difference)), Number(closing.cash_difference) !== 0)}
              </div>
            </div>
          )}
          {deviation && (
            <div className="border border-slate-200 rounded-lg px-3 py-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-slate-800">Rispetto all'obiettivo</span>
                <span className="text-[11px] text-slate-500">obiettivo del giorno {formatEuro(deviation.giorno.target)}{deviation.dayType === 'fest' ? ' (festivo)' : ''} · fasce: giorno ±30 %, settimana ±15 %, mese ±8 %</span>
              </div>
              {([['Giorno', deviation.giorno], ['Settimana a questo giorno', deviation.settimana], ['Mese a questo giorno', deviation.mese]] as Array<[string, DeviationLine]>).map(([label, l]) => (
                <div key={label} className="flex justify-between py-1 border-b border-slate-100 text-sm last:border-0">
                  <span className="text-slate-600">{label} <span className="text-slate-400 text-xs">{formatEuro(l.actual)} su {formatEuro(l.target)}</span></span>
                  <span className={`font-semibold px-2 py-0.5 rounded-full text-xs ${l.band === 'sopra' ? 'bg-emerald-50 text-emerald-700' : l.band === 'sotto' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'}`}>
                    {l.band ? DEVIATION_LABELS[l.band] : '—'}{l.pct != null ? ` ${l.pct > 0 ? '+' : ''}${l.pct} %` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
          {closing.notes && <div className="text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"><span className="text-slate-500">Note: </span>{closing.notes}</div>}
          {checks.length > 0 && (
            <div>
              <div className="text-sm font-medium text-slate-700 mb-1 flex items-center gap-1"><ScanSearch size={14} />Controlli del gestionale ({checks.length})</div>
              <div className="space-y-2">
                {checks.map((c) => {
                  const st = CHECK_OUTCOME[c.outcome] ?? CHECK_OUTCOME.da_fare
                  return (
                    <div key={c.id} className={`border rounded-lg px-3 py-2 text-xs ${st.cls}`}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold">{c.detail}</span>
                        <span className="whitespace-nowrap opacity-80">{c.undone_at ? 'correzione annullata' : st.label}</span>
                      </div>
                      {c.reason && <div className="mt-1 opacity-90">{c.reason}</div>}
                      {c.action && <div className="mt-1 font-medium">{c.action}</div>}
                      {c.message_to && (
                        <div className="mt-1 opacity-80">
                          {c.message_sent_at ? `Scritto al negozio (${c.message_to})` : `Messaggio al negozio non inviato (${c.message_to})`}
                        </div>
                      )}
                      {canManage && c.outcome === 'sistemato' && c.undo_kind && !c.undone_at && (
                        <button type="button" disabled={undoing.has(c.id)} onClick={() => void undoCheck(c.id)}
                          className="mt-2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium disabled:opacity-60">
                          {undoing.has(c.id) ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}Annulla la correzione
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {bankMatches.length > 0 && (
            <div>
              <div className="text-sm font-medium text-slate-700 mb-1 flex items-center gap-1"><Landmark size={14} />Movimenti bancari abbinati ({bankMatches.length})</div>
              <div className="text-xs space-y-0.5">
                {bankMatches.map((m) => (
                  <div key={m.id} className="flex justify-between gap-2 border-b border-slate-100 py-0.5">
                    <span className="text-slate-600 truncate">{m.tx_date ? m.tx_date.split('-').reverse().join('/') : ''} · {m.match_type === 'versamento' ? 'versamento' : m.match_type === 'amex' ? 'Amex' : 'POS'}{m.descr ? ` · ${m.descr}` : ''}</span>
                    <span className="tabular-nums whitespace-nowrap">{formatEuro(m.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div>
            <div className="text-sm font-medium text-slate-700 mb-2 flex items-center gap-1"><ImageIcon size={14} />Foto ({atts.length})</div>
            {atts.length === 0 ? <p className="text-xs text-slate-500">Nessuna foto allegata.</p> : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(['totale', 'canale', 'spesa', 'versamento', 'altro'] as AttachmentTarget[]).flatMap((t) => atts.filter((a) => a.target === t).map(thumb))}
              </div>
            )}
            {!closing.is_closed_day && atts.filter((a) => a.target === 'totale').length === 0 && (
              <p className="text-xs text-red-600 mt-1">Manca la foto dello scontrino di chiusura.</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            {closing.status === 'bozza' ? (
              <button onClick={onEdit} className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-medium inline-flex items-center gap-1"><Pencil size={14} />Apri per modificare</button>
            ) : canManage && (
              <>
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (riapertura o cancellazione)" className="flex-1 min-w-[160px] text-sm border border-slate-300 rounded-lg px-3 py-2" />
                <button onClick={() => void reopen()} disabled={busy} className="px-4 py-2 text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-800 font-medium inline-flex items-center gap-1 disabled:opacity-60">
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Unlock size={14} />}Riapri
                </button>
              </>
            )}
            {isSuper && !confirmDelete && (
              <button onClick={() => setConfirmDelete(true)} disabled={busy} title="Cancella la giornata per reinserirla da zero (solo super advisor)"
                className="px-4 py-2 text-sm rounded-lg border border-red-300 text-red-700 bg-white font-medium inline-flex items-center gap-1 disabled:opacity-60">
                <Trash2 size={14} />Cancella giornata
              </button>
            )}
          </div>
          {isSuper && confirmDelete && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 space-y-2">
              <p>Cancelli la chiusura di <strong>{outletName}</strong> del <strong>{formatDateIt(date)}</strong>: importi, spese, rimborsi, {atts.length} foto e il ricavo giornaliero proiettato. La giornata torna vuota e va reinserita. Resta traccia tra le notifiche.</p>
              <div className="flex justify-end gap-2">
                <button onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-700">Annulla</button>
                <button onClick={() => void deleteDay()} disabled={busy} className="px-3 py-1.5 text-sm rounded-lg bg-red-600 text-white font-medium inline-flex items-center gap-1 disabled:opacity-60">
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}Cancella davvero
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

// ─── Configurazione canali per outlet ──────────────────────────────────
interface ChannelDraft {
  id?: string
  outlet_id: string
  label: string
  kind: ChannelKind
  bank_account_id: string
  terminal_code: string
  pos_terminal_id: string
  bank_tolerance_pct: string
  counts_in_total: boolean
  sort_order: number
  is_active: boolean
}

function ChannelsEditor({ outlets, channels, bankAccounts, companyId, canManage, onChanged }: {
  outlets: Array<{ id: string; name: string }>
  channels: PaymentChannel[]
  bankAccounts: BankAccountLite[]
  companyId: string | null
  canManage: boolean
  onChanged: () => Promise<void>
}) {
  const { toast } = useToast()
  const [drafts, setDrafts] = useState<Record<string, ChannelDraft>>({})
  // righe cambiate e non salvate: uscendo dalla pagina si avvisa (revisione del 02/12/2026)
  const nBozze = Object.keys(drafts).length
  useAvvisoModifiche(nBozze ? `${nBozze} ${nBozze === 1 ? 'canale di incasso' : 'canali di incasso'}` : null)
  const [busy, setBusy] = useState<string | null>(null)
  type BankCode = { code: string; circuit: string | null; bank_account_id: string | null; n: number; total: number; first_date: string; last_date: string; sample: string | null; mapped_channel_id: string | null }
  const [bankCodes, setBankCodes] = useState<BankCode[]>([])

  // Codici terminale visti negli accrediti in banca negli ultimi 90 giorni:
  // servono a mappare i canali POS/Amex senza cercare i codici sugli scontrini.
  useEffect(() => {
    if (!canManage) return
    let cancelled = false
    ;(async () => {
      const { data } = await supabase.rpc('list_bank_terminal_codes', { p_days: 90 })
      if (!cancelled) setBankCodes(((data ?? []) as BankCode[]).map((b) => ({ ...b, n: Number(b.n), total: Number(b.total) })))
    })()
    return () => { cancelled = true }
  }, [canManage])
  const channelLabel = (id: string | null) => { const c = channels.find((x) => x.id === id); return c ? `${outlets.find((o) => o.id === c.outlet_id)?.name ?? ''} · ${c.label}` : null }

  const toDraft = (c: PaymentChannel): ChannelDraft => ({
    id: c.id, outlet_id: c.outlet_id, label: c.label, kind: c.kind, bank_account_id: c.bank_account_id ?? '',
    terminal_code: c.terminal_code ?? '', pos_terminal_id: c.pos_terminal_id ?? '', bank_tolerance_pct: String(c.bank_tolerance_pct ?? 0), counts_in_total: c.counts_in_total,
    sort_order: c.sort_order, is_active: c.is_active,
  })
  const key = (d: ChannelDraft) => d.id ?? `new-${d.outlet_id}-${d.sort_order}`
  const draftOf = (c: PaymentChannel) => drafts[c.id] ?? toDraft(c)
  const setDraft = (k: string, patch: Partial<ChannelDraft>, base: ChannelDraft) => setDrafts((m) => ({ ...m, [k]: { ...(m[k] ?? base), ...patch } }))

  const save = async (k: string, d: ChannelDraft) => {
    if (!companyId) return
    if (!d.label.trim()) { toast({ type: 'warning', message: 'Serve un nome per il canale' }); return }
    const tol = Number(String(d.bank_tolerance_pct).replace(',', '.'))
    if (!Number.isFinite(tol) || tol < 0 || tol > 10) { toast({ type: 'warning', message: 'La tolleranza banca va da 0 a 10 %' }); return }
    setBusy(k)
    const payload = {
      company_id: companyId, outlet_id: d.outlet_id, label: d.label.trim(), kind: d.kind,
      bank_account_id: d.bank_account_id || null, terminal_code: d.terminal_code.trim() || null,
      pos_terminal_id: d.pos_terminal_id.trim() || null, bank_tolerance_pct: Math.round(tol * 100) / 100, counts_in_total: d.counts_in_total,
      sort_order: d.sort_order, is_active: d.is_active, updated_at: new Date().toISOString(),
    }
    const { error } = d.id
      ? await supabase.from('outlet_payment_channels').update(payload).eq('id', d.id)
      : await supabase.from('outlet_payment_channels').insert(payload)
    setBusy(null)
    if (error) { toast({ type: 'error', message: error.message }); return }
    setDrafts((m) => { const n = { ...m }; delete n[k]; return n })
    await onChanged()
    toast({ type: 'success', message: 'Canale salvato' })
  }

  const createDefaults = async (outletId: string) => {
    if (!companyId) return
    setBusy(`def-${outletId}`)
    const { error } = await supabase.from('outlet_payment_channels').insert(DEFAULT_CHANNELS.map((c) => ({ ...c, company_id: companyId, outlet_id: outletId })))
    setBusy(null)
    if (error) { toast({ type: 'error', message: error.message }); return }
    await onChanged()
    toast({ type: 'success', message: 'Canali standard creati: rinominali e aggiungi i POS della banca' })
  }

  const addNew = (outletId: string) => {
    const existing = channels.filter((c) => c.outlet_id === outletId)
    const d: ChannelDraft = { outlet_id: outletId, label: '', kind: 'pos', bank_account_id: '', terminal_code: '', pos_terminal_id: '', bank_tolerance_pct: '1.5', counts_in_total: true, sort_order: existing.length + 1, is_active: true }
    setDrafts((m) => ({ ...m, [key(d)]: d }))
  }

  const inp = 'w-full text-sm border border-slate-300 rounded-md px-2 py-1 disabled:bg-slate-50'

  return (
    <div className="space-y-6">
      <datalist id="bank-codes-pos">{bankCodes.filter((b) => b.circuit === 'pos').map((b) => <option key={b.code} value={b.code}>{`${b.n} accrediti, ${formatEuro(b.total)}`}</option>)}</datalist>
      <datalist id="bank-codes-pos_amex">{bankCodes.filter((b) => b.circuit === 'amex').map((b) => <option key={b.code} value={b.code}>{`${b.n} accrediti, ${formatEuro(b.total)}`}</option>)}</datalist>
      {canManage && bankCodes.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-sm font-semibold text-slate-900 mb-1 flex items-center gap-1"><Landmark size={14} />Codici terminale visti in banca (ultimi 90 giorni)</div>
          <p className="text-xs text-slate-500 mb-2">Ogni accredito POS in banca porta il codice del terminale. Scrivi le ultime 5 cifre nel campo «Codice terminale» del canale giusto (POS per i circuiti carte, Amex per American Express): da quel momento il riscontro con la banca è automatico. Nei canali Contanti scrivi invece la parola che compare nella causale del versamento del negozio.</p>
          <div className="overflow-x-auto">
            <table className="text-xs w-full">
              <thead className="text-slate-500"><tr><th className="text-left py-1 pr-3">Codice</th><th className="text-left py-1 pr-3">Circuito</th><th className="text-right py-1 pr-3">Accrediti</th><th className="text-right py-1 pr-3">Totale</th><th className="text-left py-1 pr-3">Ultimo</th><th className="text-left py-1 pr-3">Causale</th><th className="text-left py-1">Canale</th></tr></thead>
              <tbody>
                {bankCodes.map((b) => (
                  <tr key={`${b.circuit}-${b.code}-${b.bank_account_id ?? ''}`} className="border-t border-slate-100">
                    <td className="py-1 pr-3 font-mono">{b.code}</td>
                    <td className="py-1 pr-3">{b.circuit === 'amex' ? 'American Express' : 'POS carte'}</td>
                    <td className="py-1 pr-3 text-right">{b.n}</td>
                    <td className="py-1 pr-3 text-right tabular-nums">{formatEuro(b.total)}</td>
                    <td className="py-1 pr-3 whitespace-nowrap">{b.last_date.split('-').reverse().join('/')}</td>
                    <td className="py-1 pr-3 text-slate-500 truncate max-w-[280px]" title={b.sample ?? ''}>{b.sample}</td>
                    <td className={`py-1 ${b.mapped_channel_id ? 'text-emerald-700' : 'text-amber-700'}`}>{channelLabel(b.mapped_channel_id) ?? 'non mappato'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="text-sm text-slate-600 max-w-3xl">
        I canali sono le colonne che la cassiera compila ogni sera (contanti, POS per banca, pay by link, fatture, bonifico…).
        Il <strong>codice terminale</strong> (es. COD.SIA <code>6181087-00002</code> nella causale dell'accredito) e l'<strong>ID terminale POS</strong> (TML sulla chiusura POS)
        servono alla verifica automatica con la banca. Un canale non più usato si disattiva, non si cancella.
      </p>
      {outlets.map((o) => {
        const list = channels.filter((c) => c.outlet_id === o.id).sort((a, b) => a.sort_order - b.sort_order)
        const news = Object.values(drafts).filter((d) => !d.id && d.outlet_id === o.id)
        return (
          <div key={o.id} className="bg-white border border-slate-200 rounded-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <h3 className="font-semibold text-slate-800">{o.name}</h3>
              {canManage && (
                <div className="flex gap-2">
                  {list.length === 0 && (
                    <button onClick={() => void createDefaults(o.id)} disabled={busy === `def-${o.id}`} className="text-xs px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 bg-blue-50 font-medium">Crea canali standard</button>
                  )}
                  <button onClick={() => addNew(o.id)} className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 inline-flex items-center gap-1"><Plus size={12} />Aggiungi canale</button>
                </div>
              )}
            </div>
            {list.length === 0 && news.length === 0 ? (
              <div className="px-4 py-4 text-sm text-slate-500">Nessun canale configurato: la cassiera non può ancora compilare la chiusura di questo punto vendita.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-xs uppercase text-slate-500 bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left">Ordine</th>
                      <th className="px-3 py-2 text-left">Nome</th>
                      <th className="px-3 py-2 text-left">Tipo</th>
                      <th className="px-3 py-2 text-left">Conto di accredito</th>
                      <th className="px-3 py-2 text-left">Codice terminale (banca)</th>
                      <th className="px-3 py-2 text-left">ID terminale POS</th>
                      <th className="px-3 py-2 text-left" title="Scarto % ammesso fra importo dichiarato e accreditato in banca: le commissioni che l'acquirer trattiene prima dell'accredito">Tolleranza banca %</th>
                      <th className="px-3 py-2 text-center">Nel totale</th>
                      <th className="px-3 py-2 text-center">Attivo</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {[...list.map(draftOf), ...news].map((d) => {
                      const k = key(d)
                      const changed = !!drafts[k]
                      const set = (patch: Partial<ChannelDraft>) => setDraft(k, patch, d)
                      return (
                        <tr key={k} className={`border-t border-slate-100 ${d.is_active ? '' : 'opacity-60'}`}>
                          <td className="px-3 py-1.5 w-16"><input type="number" value={d.sort_order} disabled={!canManage} onChange={(e) => set({ sort_order: Number(e.target.value) })} className={inp} /></td>
                          <td className="px-3 py-1.5 min-w-[140px]"><input value={d.label} disabled={!canManage} onChange={(e) => set({ label: e.target.value })} placeholder="es. POS MPS" className={inp} /></td>
                          <td className="px-3 py-1.5">
                            <select value={d.kind} disabled={!canManage} onChange={(e) => set({ kind: e.target.value as ChannelKind })} className={inp}>
                              {(Object.keys(CHANNEL_KIND_LABELS) as ChannelKind[]).map((kk) => <option key={kk} value={kk}>{CHANNEL_KIND_LABELS[kk]}</option>)}
                            </select>
                          </td>
                          <td className="px-3 py-1.5 min-w-[160px]">
                            <select value={d.bank_account_id} disabled={!canManage || d.kind === 'contanti'} onChange={(e) => set({ bank_account_id: e.target.value })} className={inp}>
                              <option value="">—</option>
                              {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.bank_name ?? ''} {b.account_name ? `(${b.account_name.slice(-6)})` : ''}</option>)}
                            </select>
                          </td>
                          <td className="px-3 py-1.5">
                            <input value={d.terminal_code} disabled={!canManage} onChange={(e) => set({ terminal_code: e.target.value })}
                              list={d.kind === 'pos' || d.kind === 'pos_amex' ? `bank-codes-${d.kind}` : undefined}
                              placeholder={d.kind === 'contanti' ? 'parola chiave versamento' : d.kind === 'pos' || d.kind === 'pos_amex' ? '00002' : '—'}
                              title={d.kind === 'contanti' ? 'Parola che compare nella causale del versamento di questo negozio (es. PALMANOVA, FOIANO, 2121). Più parole separate da |' : 'Ultime 5 cifre del codice terminale che compare negli accrediti in banca'}
                              className={`${inp} font-mono`} />
                          </td>
                          <td className="px-3 py-1.5"><input value={d.pos_terminal_id} disabled={!canManage} onChange={(e) => set({ pos_terminal_id: e.target.value })} placeholder="40092505" className={`${inp} font-mono`} /></td>
                          <td className="px-3 py-1.5 w-24">
                            <input type="number" min={0} max={10} step={0.1} value={d.bank_tolerance_pct} disabled={!canManage || !(d.kind === 'pos' || d.kind === 'pos_amex')}
                              onChange={(e) => set({ bank_tolerance_pct: e.target.value })}
                              title="Scarto % ammesso fra dichiarato e accreditato (commissioni trattenute dall'acquirer). 0 = solo il centesimo"
                              className={`${inp} font-mono`} />
                          </td>
                          <td className="px-3 py-1.5 text-center"><input type="checkbox" checked={d.counts_in_total} disabled={!canManage} onChange={(e) => set({ counts_in_total: e.target.checked })} /></td>
                          <td className="px-3 py-1.5 text-center"><input type="checkbox" checked={d.is_active} disabled={!canManage} onChange={(e) => set({ is_active: e.target.checked })} /></td>
                          <td className="px-3 py-1.5 text-right">
                            {canManage && changed && (
                              <button onClick={() => void save(k, d)} disabled={busy === k} className="text-xs px-3 py-1 rounded-lg bg-blue-600 text-white font-medium inline-flex items-center gap-1 disabled:opacity-60">
                                {busy === k ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}Salva
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}


// ─── Verifica con la banca: controlli del mese (fase 3) ────────────────
interface BankChannelRow { channel_id: string; label: string; kind: string; terminal_code: string | null; outlet_id: string; outlet_name: string; declared: number; credited: number; days: number; accreditato: number; differenza: number; mancante: number; in_attesa: number; non_verificabile: number }
interface BankOutletRow { outlet_id: string; outlet_name: string; closings: number; verified: number; cash_in: number; expenses: number; deposits_declared: number; deposits_found: number; deposits_missing: number; deposits_pending: number; float_start: number | null; float_end: number | null }
interface BankUnmatched { code: string; circuit: string; ref_date: string; n: number; total: number; mapped: boolean }

function BankCheckPanel({ ym, onPrev, onNext, onMatched }: { ym: { y: number; m: number }; onPrev: () => void; onNext: () => void; onMatched: () => Promise<void> }) {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [data, setData] = useState<{ channels: BankChannelRow[]; outlets: BankOutletRow[]; unmatched: BankUnmatched[] } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data: res, error } = await supabase.rpc('cash_bank_monthly_summary', { p_year: ym.y, p_month: ym.m })
    setLoading(false)
    if (error) { toast({ type: 'error', message: error.message }); return }
    const r = (res ?? {}) as { channels?: BankChannelRow[]; outlets?: BankOutletRow[]; unmatched?: BankUnmatched[] }
    setData({ channels: r.channels ?? [], outlets: r.outlets ?? [], unmatched: r.unmatched ?? [] })
  }, [ym.y, ym.m]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load() }, [load])

  const runNow = async () => {
    setRunning(true)
    const { data: res, error } = await supabase.rpc('run_cash_bank_matching', { p_days: 60 })
    setRunning(false)
    if (error) { toast({ type: 'error', message: error.message }); return }
    const r = (res ?? {}) as { gruppi_pos_abbinati?: number; versamenti_abbinati?: number; chiusure_verificate?: number }
    toast({ type: 'success', message: `Riscontro fatto: ${r.gruppi_pos_abbinati ?? 0} accrediti POS abbinati, ${r.versamenti_abbinati ?? 0} versamenti trovati, ${r.chiusure_verificate ?? 0} chiusure verificate` })
    await Promise.all([load(), onMatched()])
  }

  const num = (n: number | null | undefined) => (n == null ? '—' : formatEuro(Number(n)))
  const unmapped = data?.unmatched.filter((u) => !u.mapped) ?? []
  const unmappedByCode = new Map<string, { circuit: string; n: number; total: number; days: number }>()
  for (const u of unmapped) {
    const k = `${u.circuit}-${u.code}`
    const cur = unmappedByCode.get(k) ?? { circuit: u.circuit, n: 0, total: 0, days: 0 }
    cur.n += Number(u.n); cur.total += Number(u.total); cur.days += 1
    unmappedByCode.set(k, cur)
  }
  const noClosing = data?.unmatched.filter((u) => u.mapped) ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
        <div className="flex items-center gap-2">
          <button onClick={onPrev} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Mese precedente"><ChevronLeft size={18} /></button>
          <span className="font-semibold text-slate-900">{MESI_IT[ym.m - 1]} {ym.y}</span>
          <button onClick={onNext} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Mese successivo"><ChevronRight size={18} /></button>
        </div>
        <button onClick={() => void runNow()} disabled={running} className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg bg-blue-600 text-white font-medium disabled:opacity-60">
          {running ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}Verifica con la banca ora
        </button>
      </div>
      <p className="text-xs text-slate-500">Ogni mattina il gestionale confronta le chiusure confermate con gli accrediti POS e i versamenti arrivati in banca. Qui vedi il mese: per ogni canale POS quanto è stato dichiarato e quanto accreditato, per ogni negozio i contanti incassati e versati, e gli accrediti in banca che non trovano una chiusura.</p>

      {loading || !data ? <div className="py-8 text-center text-slate-500"><Loader2 className="inline animate-spin mr-2" size={18} />Caricamento…</div> : (
        <>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2 text-sm font-semibold text-slate-900 border-b border-slate-100">Canali POS e Amex: dichiarato nelle chiusure vs accreditato in banca</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
                  <th className="px-3 py-2 text-left">Punto vendita</th><th className="px-3 py-2 text-left">Canale</th><th className="px-3 py-2 text-left">Terminale</th>
                  <th className="px-3 py-2 text-right">Giorni</th><th className="px-3 py-2 text-right">Dichiarato</th><th className="px-3 py-2 text-right">Accreditato</th><th className="px-3 py-2 text-right">Differenza</th>
                  <th className="px-3 py-2 text-center" title="Giornate accreditate in banca">✓</th>
                  <th className="px-3 py-2 text-center" title="Giornate accreditate con un importo diverso da quello dichiarato">≠</th>
                  <th className="px-3 py-2 text-center" title="Giornate di cui non è arrivato l'accredito">✗</th>
                  <th className="px-3 py-2 text-center" title="Giornate in attesa dell'accredito o senza codice terminale">in attesa</th>
                </tr></thead>
                <tbody>
                  {data.channels.length === 0 && <tr><td colSpan={11} className="px-3 py-4 text-center text-slate-500">Nessun canale POS configurato.</td></tr>}
                  {data.channels.map((c) => {
                    const diff = Math.round((Number(c.credited) - Number(c.declared)) * 100) / 100
                    return (
                      <tr key={c.channel_id} className="border-t border-slate-100">
                        <td className="px-3 py-1.5">{c.outlet_name}</td>
                        <td className="px-3 py-1.5">{c.label}</td>
                        <td className={`px-3 py-1.5 font-mono ${c.terminal_code ? '' : 'text-amber-700'}`}>{c.terminal_code ?? 'da mappare'}</td>
                        <td className="px-3 py-1.5 text-right">{c.days}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{num(c.declared)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{num(c.credited)}</td>
                        <td className={`px-3 py-1.5 text-right tabular-nums ${diff !== 0 && Number(c.days) > 0 ? 'text-red-700' : ''}`}>{Number(c.days) > 0 ? num(diff) : '—'}</td>
                        <td className="px-3 py-1.5 text-center text-emerald-700">{c.accreditato || ''}</td>
                        <td className="px-3 py-1.5 text-center text-amber-700">{c.differenza || ''}</td>
                        <td className="px-3 py-1.5 text-center text-red-700">{c.mancante || ''}</td>
                        <td className="px-3 py-1.5 text-center text-slate-500">{(Number(c.in_attesa) + Number(c.non_verificabile)) || ''}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2 border-t border-slate-100 text-xs text-slate-500">
              «Dichiarato» è la somma scritta dalle cassiere sulle chiusure del mese, «Accreditato» quanto è arrivato davvero in banca su quel terminale.
              Le ultime quattro colonne contano le giornate: <span className="text-emerald-700 font-semibold">✓</span> accreditate,
              <span className="text-amber-700 font-semibold"> ≠</span> accreditate con un importo diverso,
              <span className="text-red-700 font-semibold"> ✗</span> senza accredito, «in attesa» ancora da accreditare o su un canale senza codice terminale.
              Una piccola differenza in meno è normale: l'acquirer accredita al netto delle commissioni, entro la tolleranza impostata sul canale.
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2 text-sm font-semibold text-slate-900 border-b border-slate-100">Contanti per punto vendita: incassati, spesi, versati e trovati in banca</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
                  <th className="px-3 py-2 text-left">Punto vendita</th><th className="px-3 py-2 text-right">Chiusure</th><th className="px-3 py-2 text-right">Verificate</th>
                  <th className="px-3 py-2 text-right">Contanti incassati</th><th className="px-3 py-2 text-right">Spese e rimborsi</th><th className="px-3 py-2 text-right">Versamenti dichiarati</th><th className="px-3 py-2 text-right">Versamenti in banca</th>
                  <th className="px-3 py-2 text-right">Fondo inizio</th><th className="px-3 py-2 text-right">Fondo fine</th><th className="px-3 py-2 text-center">Vers. non trovati</th>
                </tr></thead>
                <tbody>
                  {data.outlets.map((o) => (
                    <tr key={o.outlet_id} className="border-t border-slate-100">
                      <td className="px-3 py-1.5">{o.outlet_name}</td>
                      <td className="px-3 py-1.5 text-right">{o.closings}</td>
                      <td className="px-3 py-1.5 text-right text-emerald-700">{o.verified}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{num(o.cash_in)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{num(o.expenses)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{num(o.deposits_declared)}</td>
                      <td className={`px-3 py-1.5 text-right tabular-nums ${Number(o.deposits_found) !== Number(o.deposits_declared) && Number(o.closings) > 0 ? 'text-amber-700' : ''}`}>{num(o.deposits_found)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{num(o.float_start)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{num(o.float_end)}</td>
                      <td className={`px-3 py-1.5 text-center ${Number(o.deposits_missing) > 0 ? 'text-red-700' : 'text-slate-400'}`}>{Number(o.deposits_missing) > 0 ? o.deposits_missing : Number(o.deposits_pending) > 0 ? `${o.deposits_pending} in attesa` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2 border-t border-slate-100 text-xs text-slate-500">
              «Versamenti dichiarati» è quanto le cassiere hanno scritto di aver portato in banca, «Versamenti in banca» quanto è stato ritrovato sull'estratto conto
              (in arancione se i due numeri non coincidono). L'ultima colonna conta i versamenti che in banca non si trovano: il contante è uscito dalla cassa ma non risulta ancora accreditato.
              Il fondo cassa è quello a inizio e a fine mese.
            </div>
          </div>

          {unmappedByCode.size > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
              <div className="font-semibold mb-1">Accrediti del mese di terminali non ancora mappati su un canale</div>
              <p className="text-xs mb-2">Finché un codice non è scritto nel canale giusto (scheda «Canali di incasso»), i suoi accrediti non possono essere confrontati con le chiusure.</p>
              <ul className="text-xs space-y-0.5">
                {[...unmappedByCode.entries()].map(([k, v]) => <li key={k}>codice <span className="font-mono">{k.split('-')[1]}</span> ({v.circuit === 'amex' ? 'American Express' : 'POS carte'}): {v.n} accrediti in {v.days} giorni, {formatEuro(v.total)}</li>)}
              </ul>
            </div>
          )}
          {noClosing.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm">
              <div className="font-semibold text-slate-900 mb-1">Accrediti in banca senza una chiusura confermata per quel giorno ({noClosing.length})</div>
              <p className="text-xs text-slate-500 mb-2">Il terminale è mappato ma per il giorno di vendita non c'è una chiusura confermata: la cassiera non l'ha ancora fatta, oppure è ancora in bozza. Appena confermata, il riscontro del mattino la abbina.</p>
              <div className="text-xs grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                {noClosing.slice(0, 60).map((u) => <div key={`${u.circuit}-${u.code}-${u.ref_date}`} className="flex justify-between border-b border-slate-100 py-0.5"><span>{u.ref_date.split('-').reverse().join('/')} · terminale <span className="font-mono">{u.code}</span> {u.circuit === 'amex' ? 'Amex' : ''}</span><span className="tabular-nums">{formatEuro(Number(u.total))}</span></div>)}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
