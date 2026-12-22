// Chiusura cassa — la schermata della cassiera (ruolo operatore_cassa).
//
// Un solo compito, pensato per lo smartphone a fine giornata:
//   1. scrivere totale corrispettivi (con la foto dello scontrino di chiusura,
//      l'unica OBBLIGATORIA), un importo per ogni canale di incasso
//      dell'outlet, le spese cassa (una riga per spesa), il versamento e il
//      fondo cassa contato;
//   2. fotografare, riga per riga, lo scontrino che giustifica ogni valore:
//      chiusura POS di ogni terminale, scontrino di ogni spesa, ricevuta del
//      versamento. Sono facoltative, ma senza foto potra' essere chiesto un
//      chiarimento (decisione di Patrizio, 2026-09-04). Agganciare la foto
//      alla riga serve anche alla lettura automatica (fase 1b);
//   3. vedere in tempo reale se la giornata quadra (totale = somma canali,
//      fondo contato = fondo atteso);
//   4. salvare la bozza o confermare. Dopo la conferma il giorno e' in sola
//      lettura: si puo' solo chiedere la riapertura (notifica a chi amministra).
//
// super_advisor e contabile usano la stessa pagina scegliendo l'outlet (e
// possono riaprire direttamente). La sicurezza vera e' la RLS (migrazioni
// 172-174): l'operatore di cassa vede e scrive solo il proprio outlet, solo
// in bozza. I campi calcolati li rifà il DB (trigger); qui si calcolano per
// il feedback immediato.

import ZonaTrascina from '../components/ui/ZonaTrascina'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Camera, CalendarDays, ChevronLeft, ChevronRight, Check, AlertTriangle, Lock,
  Unlock, Trash2, Loader2, Save, Store, Image as ImageIcon, MessageSquareWarning, Plus, X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useCompany } from '../hooks/useCompany'
import { useCompanyLabels } from '../hooks/useCompanyLabels'
import { useOutlets } from '../hooks/useOutlets'
import { useToast } from '../components/Toast'
import { Modal } from '../components/ui/Modal'
import PageHeader from '../components/PageHeader'
import type { Database } from '../types/database'
import { quadraturaDaFoto, propostaContantiNota, type PropostaContanti } from '../lib/quadraturaFoto'
import {
  chiusureCheValgono, sommaChiusure, incassatoSenzaScontrino, forzaturaPossibile, correzioneCassetto,
  scontrinoDiGiorniPrima, scontrinoDiGiorniPrimaNota, chiusuraForzataNota, chiusuraForzataScelta, MOTIVO_MINIMO, CHIUSURA_FORZATA_PREFISSO, type ChiusuraPrecedente,
} from '../lib/scontrinoMancante'
import { assignPosReceipts, isPayByLink, posReceiptsFrom, openPosTotal, posCarryOver, carryOverChannel, carryOverNote, pendingReceiptNote, posRowsVsPhoto, carryRemovedFromNote, type PosRowMismatch, type CarryOver, type PosChannelAssignment } from '../lib/posScontrini'
import {
  type PaymentChannel, type AttachmentTarget, type ExpenseKind, type ExtractedData, CLOSING_STATUS_LABELS, EXPENSE_KIND_LABELS, kindForTarget,
  parseAmount, formatAmount, formatEuro, computeQuadrature, todayIso, addDaysIso, monthDays,
  formatDateIt, MESI_IT, attachmentPath, compressImage, extractedAmount, extractedNumber, corrispettivoDaFoto,
  eveningDeviation, DEVIATION_LABELS, type DayTargetRow, type DeviationLine,
  closingBlockers, pendingLooksLikeExpected, totalMissingFromPhoto, totalDifferentFromPhoto, TOTALE_FOTO_TOLLERANZA, cancelledCashNotCollected, invoicePaymentsMissing, invoicePaymentsNote, EXPENSE_KINDS_OUT,
  usualCashFloat, unusualCashFloat,
  type ClosingBlocker, type ClosingBlockField, type CancelledCashFix,
  type DepositDraft, depositTotals, depositPhotoBelongs, BANK_STATUS_LABELS, bankStatusMark, type BankStatus,
} from '../lib/cashClosings'

type ClosingRow = Database['public']['Tables']['outlet_daily_closings']['Row']
type AttachmentRow = Database['public']['Tables']['outlet_daily_closing_attachments']['Row']
type ExpenseRow = Database['public']['Tables']['outlet_daily_closing_expenses']['Row']
type DepositRow = Database['public']['Tables']['outlet_daily_closing_deposits']['Row']

interface ExpenseDraft { id: string; kind: ExpenseKind; amount: string; description: string }

interface FormState {
  total: string
  amounts: Record<string, string>
  cashDeposit: string
  cashDepositNote: string
  cashFloatDeclared: string
  cashFloatOpening: string
  /** Contanti ancora da versare contati stasera (separati dal fondo). */
  cashPendingDeclared: string
  /** Contanti da versare di ieri: solo alla prima chiusura del negozio. */
  cashPendingOpening: string
  closedByName: string
  notes: string
  isClosedDay: boolean
  /** Vendite pagate ma senza scontrino fiscale (Valdichiana, 20/12/2026). */
  unreceipted: string
}

/** Riga a cui agganciare la prossima foto scattata. */
interface PhotoTarget { target: AttachmentTarget; channelId?: string; expenseId?: string; depositId?: string }

const emptyForm = (closedBy: string): FormState => ({
  total: '', amounts: {}, cashDeposit: '', cashDepositNote: '',
  cashFloatDeclared: '', cashFloatOpening: '', cashPendingDeclared: '', cashPendingOpening: '', closedByName: closedBy, notes: '', isClosedDay: false, unreceipted: '',
})

const LS_CLOSED_BY = 'nz_cassa_closed_by'
const BUCKET = 'cash-closings'
const NO_PHOTO_HINT = 'senza foto potrà essere chiesto un chiarimento'
/** Immagine d'esempio della foto unica, la stessa della guida passo passo. */
const ESEMPIO_FOTO = '/guide/chiusura-cassa-negozio/esempio_chiusura.jpg'

function errMsg(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message)
  return String(e)
}

export default function ChiusuraCassa() {
  const { profile, session } = useAuth()
  const { company } = useCompany()
  const labels = useCompanyLabels()
  // Solo punti vendita: sede e magazzino non hanno cassa.
  const { outlets, loading: outletsLoading } = useOutlets({ sellingOnly: true })
  const { toast } = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const role = profile?.role ?? ''
  const isAdmin = role === 'super_advisor' || role === 'contabile'
  const isSuper = role === 'super_advisor'
  const canWrite = isAdmin || role === 'operatore_cassa'
  const userId = session?.user?.id ?? null
  const companyId = company?.id ?? null

  // Outlet e giorno selezionati (da URL se presenti: la notifica di riapertura e la pagina admin li passano)
  const outletId = params.get('outlet') || outlets[0]?.id || ''
  const dateIso = params.get('date') || todayIso()
  const outlet = outlets.find((o) => o.id === outletId) ?? null
  const setOutlet = (id: string) => setParams((p) => { p.set('outlet', id); return p })
  const setDate = (iso: string) => setParams((p) => { p.set('date', iso); return p })

  const [channels, setChannels] = useState<PaymentChannel[]>([])
  const [closing, setClosing] = useState<ClosingRow | null>(null)
  const [lineIds, setLineIds] = useState<Record<string, string>>({})
  const [expenses, setExpenses] = useState<ExpenseDraft[]>([])
  // Cedolini di versamento (338): vuoto = un solo versamento nel campo unico, come prima.
  const [deposits, setDeposits] = useState<DepositDraft[]>([])
  // Copia sempre aggiornata: la lettura della foto e i salvataggi arrivano dopo
  // un await e non devono ripartire da una lista vecchia.
  const depositsRef = useRef<DepositDraft[]>([])
  const setDepositsNow = (list: DepositDraft[]) => { depositsRef.current = list; setDeposits(list) }
  const [depositRows, setDepositRows] = useState<DepositRow[]>([])
  // La tabella dei cedolini c'è su questo tenant? Se manca resta il campo unico.
  const [depositsAvailable, setDepositsAvailable] = useState(false)
  const [attachments, setAttachments] = useState<AttachmentRow[]>([])
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({})
  const [prevFloat, setPrevFloat] = useState<number | null>(null)
  // Il fondo cassa che questo negozio scrive di solito (null se non ha un'abitudine).
  const [usualFloat, setUsualFloat] = useState<number | null>(null)
  // Mentre si scrive il fondo l'avviso tace: a «5» e a «50» sarebbe sempre
  // fuori scala, e un avviso che lampeggia a ogni tasto si impara a ignorare.
  const [fondoAttivo, setFondoAttivo] = useState(false)
  // Contanti ancora da versare secondo l'ultima chiusura confermata (0 se non c'era il campo).
  const [prevPending, setPrevPending] = useState<number>(0)
  // Prima chiusura del negozio: se la cassiera non sa il fondo di ieri, conta
  // tutti i contanti nel cassetto adesso e il fondo di ieri lo ricaviamo noi
  // (contanti adesso − incassi in contanti di oggi + spese e rimborsi in contanti).
  const [allCashNow, setAllCashNow] = useState('')
  const [monthStatus, setMonthStatus] = useState<Record<string, string>>({})
  const [dayTargets, setDayTargets] = useState<DayTargetRow[]>([])           // obiettivi del mese (RPC get_outlet_day_targets)
  const [monthActuals, setMonthActuals] = useState<Record<string, number>>({}) // incassi delle altre giornate del mese (non bozza)
  const [form, setForm] = useState<FormState>(() => emptyForm(safeGetLs(LS_CLOSED_BY)))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const [reopenReason, setReopenReason] = useState('')
  // «Chiedi aiuto»: la cassiera che non riesce a far tornare i conti avvisa subito l'amministrazione.
  const [helpOpen, setHelpOpen] = useState(false)
  // Ultima possibilità quando l'incassato supera lo scontrino fiscale (Patrizio, 22/12/2026).
  const [forzaSpunta, setForzaSpunta] = useState(false)
  const [forzaMotivo, setForzaMotivo] = useState('')
  const [forzaVai, setForzaVai] = useState(false)
  const [helpText, setHelpText] = useState('')
  const [helpSending, setHelpSending] = useState(false)
  // Dopo un invio riuscito il pulsante si ferma 10 minuti: niente mail doppie per un tocco ripetuto.
  const [helpSentAt, setHelpSentAt] = useState<number | null>(null)
  const helpRecent = helpSentAt != null && Date.now() - helpSentAt < 10 * 60 * 1000
  const [missingPhotos, setMissingPhotos] = useState<string[] | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteReason, setDeleteReason] = useState('')
  const [deleting, setDeleting] = useState(false)
  // Esempio della foto giusta (stessa immagine della guida passo passo).
  const [esempioOpen, setEsempioOpen] = useState(false)
  /** Foto in lettura automatica (edge function closing-photo-extract), per id allegato. */
  const [readingIds, setReadingIds] = useState<Set<string>>(new Set())
  const fileRef = useRef<HTMLInputElement>(null)
  const pendingTarget = useRef<PhotoTarget | null>(null)
  // Dati obbligatori mancanti alla conferma: avviso al centro + salto al blocco giusto.
  const [blockers, setBlockers] = useState<ClosingBlocker[] | null>(null)
  // Punto 5 che sembra il contante atteso: avviso al centro, una volta sola.
  const [pendingWarn, setPendingWarn] = useState<number | null>(null)
  const [pendingAccepted, setPendingAccepted] = useState(false)
  // Punto 1 a zero mentre la foto dello scontrino dice un'altra cifra.
  const [totalWarn, setTotalWarn] = useState<number | null>(null)
  const [totalAccepted, setTotalAccepted] = useState(false)
  const [diffWarn, setDiffWarn] = useState<number | null>(null)
  const [diffAccepted, setDiffAccepted] = useState(false)
  // Annullo in contanti: ammanco pari agli annulli letti dalla foto.
  const [cancelWarn, setCancelWarn] = useState<CancelledCashFix | null>(null)
  const [cancelAccepted, setCancelAccepted] = useState(false)
  // POS non chiuso il giorno prima: scontrini «non chiusa» della chiusura precedente.
  const [prevOpenPos, setPrevOpenPos] = useState<{ total: number; tids: string[]; date: string | null }>({ total: 0, tids: [], date: null })
  // Differenza corrispettivo − mezzi di pagamento della chiusura precedente (scontrino emesso il giorno dopo).
  /** Chiusure confermate dei giorni prima (la più recente per prima), per riconoscere uno scontrino emesso in ritardo. */
  const [precedenti, setPrecedenti] = useState<ChiusuraPrecedente[]>([])
  const [prevCash, setPrevCash] = useState<{ diff: number | null; ok: boolean }>({ diff: null, ok: false })
  const [carryWarn, setCarryWarn] = useState<CarryOver | null>(null)
  const [posWarn, setPosWarn] = useState<PosRowMismatch[] | null>(null)
  /** L'amministrazione ha confermato con le righe POS diverse dalla foto. */
  // Ref e non stato: il pulsante la accende e richiama subito la conferma, che deve già vederla.
  const posOverride = useRef(false)
  const [carryAccepted, setCarryAccepted] = useState(false)
  const fondoRef = useRef<HTMLElement>(null)
  const posRowsRef = useRef<HTMLParagraphElement>(null)
  const daVersareRef = useRef<HTMLElement>(null)

  const readOnly = !!closing && closing.status !== 'bozza'
  const editable = canWrite && !readOnly

  // ─── Caricamento ──────────────────────────────────────────────────────
  const loadClosingChildren = useCallback(async (closingId: string) => {
    const [lRes, eRes, aRes, dRes] = await Promise.all([
      supabase.from('outlet_daily_closing_lines').select('id, channel_id, amount').eq('closing_id', closingId),
      supabase.from('outlet_daily_closing_expenses').select('*').eq('closing_id', closingId).order('sort_order'),
      supabase.from('outlet_daily_closing_attachments').select('*').eq('closing_id', closingId).order('uploaded_at'),
      supabase.from('outlet_daily_closing_deposits').select('*').eq('closing_id', closingId).order('sort_order').order('id'),
    ])
    const amounts: Record<string, string> = {}
    const ids: Record<string, string> = {}
    for (const l of lRes.data ?? []) { amounts[l.channel_id] = formatAmount(Number(l.amount)); ids[l.channel_id] = l.id }
    setLineIds(ids)
    setExpenses(((eRes.data ?? []) as ExpenseRow[]).map((e) => ({ id: e.id, kind: (e.kind as ExpenseKind) ?? 'spesa', amount: Number(e.amount) ? formatAmount(Number(e.amount)) : '', description: e.description ?? '' })))
    setAttachments((aRes.data ?? []) as AttachmentRow[])
    const dRows = dRes.error ? [] : ((dRes.data ?? []) as DepositRow[])
    setDepositRows(dRows)
    // Tabella assente (tenant senza la 338): campo unico come prima, nessun avviso.
    if (dRes.error && !['PGRST205', '42P01'].includes(dRes.error.code ?? '')) {
      toast({ type: 'warning', message: 'Cedolini di versamento non letti: ricarica la pagina prima di salvare.' })
    }
    setDepositsNow(dRows.map((d) => ({ id: d.id, amount: Number(d.amount) ? formatAmount(Number(d.amount)) : '', note: d.note ?? '' })))
    return amounts
  }, [])

  const load = useCallback(async () => {
    if (!companyId || !outletId || !dateIso) return
    setLoading(true)
    const [y, m] = dateIso.split('-').map(Number)
    const monthStart = `${y}-${String(m).padStart(2, '0')}-01`
    const monthEnd = monthDays(y, m).slice(-1)[0]
    const [chRes, clRes, prevRes, monthRes, tgtRes] = await Promise.all([
      supabase.from('outlet_payment_channels').select('*').eq('outlet_id', outletId).eq('is_active', true).order('sort_order'),
      supabase.from('outlet_daily_closings').select('*').eq('outlet_id', outletId).eq('closing_date', dateIso).maybeSingle(),
      // Le ultime 30 chiusure confermate: la prima e' la partenza di stasera, tutte
      // insieme dicono qual e' il fondo di tutti i giorni (avviso sul punto 4).
      supabase.from('outlet_daily_closings').select('cash_float_declared, cash_pending_declared, closing_date')
        .eq('outlet_id', outletId).lt('closing_date', dateIso).in('status', ['confermata', 'verificata'])
        .not('cash_float_declared', 'is', null).order('closing_date', { ascending: false }).limit(30),
      supabase.from('outlet_daily_closings').select('closing_date, status, is_closed_day, total_receipts, invoices_total')
        .eq('outlet_id', outletId).gte('closing_date', monthStart).lte('closing_date', monthEnd),
      supabase.rpc('get_outlet_day_targets', { p_company_id: companyId, p_from: monthStart, p_to: monthEnd }),
    ])
    setChannels((chRes.data ?? []) as PaymentChannel[])
    // Chiusura precedente: c'era un POS che non ha chiuso (totali locali)?
    // Se sì, il suo scontrino di oggi comprende anche quelle vendite.
    const { data: prevCl } = await supabase.from('outlet_daily_closings').select('id, closing_date, receipts_difference, cash_difference')
      .eq('outlet_id', outletId).lt('closing_date', dateIso).neq('status', 'bozza').eq('is_closed_day', false)
      .order('closing_date', { ascending: false }).limit(10)
    setPrecedenti((prevCl ?? []).map((c) => ({ date: c.closing_date, difference: c.receipts_difference == null ? null : Number(c.receipts_difference) })))
    // Contanti in più nel cassetto: contano come incassati senza scontrino solo se
    // ieri c'è, è confermata ed è la partenza dell'atteso (revisore, 22/12/2026).
    const { data: ieriCl } = await supabase.from('outlet_daily_closings').select('closing_date, status, cash_difference')
      .eq('outlet_id', outletId).lt('closing_date', dateIso).order('closing_date', { ascending: false }).limit(1)
    const ieri = ieriCl?.[0]
    const giornoPrima = new Date(new Date(`${dateIso}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10)
    setPrevCash({
      diff: ieri?.cash_difference == null ? null : Number(ieri.cash_difference),
      ok: !!ieri && ieri.closing_date === giornoPrima && (ieri.status === 'confermata' || ieri.status === 'verificata')
        && prevRes.data?.[0]?.closing_date === ieri.closing_date,
    })
    if (prevCl?.[0]) {
      // Solo l'ultima foto letta: se è stata rifatta, le vecchie non contano.
      const { data: prevAtt } = await supabase.from('outlet_daily_closing_attachments').select('extracted')
        .eq('closing_id', prevCl[0].id).eq('target', 'totale').in('extraction_status', ['letta', 'da_rivedere'])
        .order('uploaded_at', { ascending: false }).limit(1)
      const open = (prevAtt ?? []).flatMap((a) => posReceiptsFrom(a.extracted)).filter((r) => r.status === 'non_chiusa')
      setPrevOpenPos({ total: openPosTotal(open), tids: open.map((r) => r.terminal_id ?? '').filter(Boolean), date: prevCl[0].closing_date })
    } else {
      setPrevOpenPos({ total: 0, tids: [], date: null })
    }
    const prev = prevRes.data?.[0]?.cash_float_declared
    setPrevFloat(prev == null ? null : Number(prev))
    setPrevPending(prev == null ? 0 : Number(prevRes.data?.[0]?.cash_pending_declared ?? 0))
    setUsualFloat(usualCashFloat((prevRes.data ?? []).map((r) => r.cash_float_declared)))
    const ms: Record<string, string> = {}
    const ma: Record<string, number> = {}
    for (const r of monthRes.data ?? []) {
      ms[r.closing_date] = r.is_closed_day ? 'chiuso' : r.status
      if (r.closing_date !== dateIso && r.status !== 'bozza' && !r.is_closed_day) ma[r.closing_date] = Number(r.total_receipts) + Number(r.invoices_total ?? 0)
    }
    setMonthStatus(ms)
    setMonthActuals(ma)
    setDayTargets(((tgtRes.data ?? []) as Array<{ outlet_id: string; day: string; target: number | null; weight: number; day_type: string }>)
      .filter((t) => t.outlet_id === outletId)
      .map((t) => ({ day: t.day, target: t.target == null ? null : Number(t.target), weight: Number(t.weight), day_type: t.day_type })))

    const c = clRes.data ?? null
    setClosing(c)
    if (c) {
      const amounts = await loadClosingChildren(c.id)
      setForm({
        total: formatAmount(Number(c.total_receipts)),
        amounts,
        cashDeposit: Number(c.cash_deposit) ? formatAmount(Number(c.cash_deposit)) : '',
        cashDepositNote: c.cash_deposit_note ?? '',
        cashFloatDeclared: c.cash_float_declared == null ? '' : formatAmount(Number(c.cash_float_declared)),
        cashFloatOpening: c.cash_float_opening == null ? '' : formatAmount(Number(c.cash_float_opening)),
        cashPendingDeclared: c.cash_pending_declared == null ? '' : formatAmount(Number(c.cash_pending_declared)),
        cashPendingOpening: c.cash_pending_opening == null ? '' : formatAmount(Number(c.cash_pending_opening)),
        closedByName: c.closed_by_name ?? safeGetLs(LS_CLOSED_BY),
        notes: c.notes ?? '',
        isClosedDay: c.is_closed_day,
        unreceipted: c.unreceipted_sales ? formatAmount(Number(c.unreceipted_sales)) : '',
      })
    } else {
      setForm(emptyForm(safeGetLs(LS_CLOSED_BY)))
      setLineIds({}); setExpenses([]); setAttachments([]); setDepositsNow([]); setDepositRows([])
    }
    setDirty(false)
    setLoading(false)
  }, [companyId, outletId, dateIso, loadClosingChildren])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    void supabase.from('outlet_daily_closing_deposits').select('id').limit(1)
      .then(({ error }) => setDepositsAvailable(!error))
  }, [])

  // URL firmate per le anteprime (bucket privato)
  useEffect(() => {
    if (attachments.length === 0) { setSignedUrls({}); return }
    let cancelled = false
    ;(async () => {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(attachments.map((a) => a.storage_path), 3600)
      if (cancelled || !data) return
      const map: Record<string, string> = {}
      data.forEach((d, i) => { if (d.signedUrl) map[attachments[i].storage_path] = d.signedUrl })
      setSignedUrls(map)
    })()
    return () => { cancelled = true }
  }, [attachments])

  // ─── Quadratura in tempo reale ────────────────────────────────────────
  const expensesTotal = useMemo(() => expenses.filter((e) => EXPENSE_KINDS_OUT.includes(e.kind)).reduce((s, e) => s + (parseAmount(e.amount) ?? 0), 0), [expenses])
  const refundsTotal = useMemo(() => expenses.filter((e) => e.kind === 'rimborso_cliente').reduce((s, e) => s + (parseAmount(e.amount) ?? 0), 0), [expenses])
  const quad = useMemo(() => computeQuadrature({
    totalReceipts: form.isClosedDay ? 0 : parseAmount(form.total) ?? 0,
    lines: channels.map((ch) => ({ kind: ch.kind, counts_in_total: ch.counts_in_total, amount: parseAmount(form.amounts[ch.id]) ?? 0 })),
    cashExpenses: expensesTotal,
    customerRefunds: refundsTotal,
    cashDeposit: parseAmount(form.cashDeposit) ?? 0,
    prevFloat: prevFloat ?? parseAmount(form.cashFloatOpening),
    prevPending: prevFloat == null ? (parseAmount(form.cashPendingOpening) ?? 0) : prevPending,
    cashFloatDeclared: parseAmount(form.cashFloatDeclared),
    cashPendingDeclared: parseAmount(form.cashPendingDeclared),
  }), [form, channels, prevFloat, prevPending, expensesTotal, refundsTotal])
  const cassetto = correzioneCassetto(quad.cashDifference, prevCash.diff, prevCash.ok)

  const needsNote = quad.receiptsDifference !== 0 || (quad.cashDifference != null && quad.cashDifference !== 0)
  // Il corrispettivo supera i pagamenti quanto ieri il POS superava il corrispettivo: è lo scontrino di ieri.
  // Scontrino incassato in una chiusura dei giorni prima ed emesso oggi (dal 22/12/2026 anche dopo più giorni).
  const prevReceiptFound = useMemo(() => scontrinoDiGiorniPrima({ isClosedDay: form.isClosedDay, receiptsDifference: quad.receiptsDifference, precedenti }),
    [form.isClosedDay, quad.receiptsDifference, precedenti])
  const prevReceipt = prevReceiptFound?.importo ?? null
  const prevReceiptDate = prevReceiptFound?.date ?? null
  const prevReceiptNote = prevReceiptFound != null ? scontrinoDiGiorniPrimaNota(prevReceiptFound.importo, prevReceiptFound.date) : null
  // Regola «niente da chiedere»: se la differenza è lo scontrino di ieri, la nota si scrive da sola
  // (solo in bozza e solo se la cassiera non ha già scritto qualcosa).
  useEffect(() => {
    if (!editable || prevReceiptNote == null) return
    if (form.notes.trim()) return
    setForm((f) => (f.notes.trim() ? f : { ...f, notes: prevReceiptNote }))
    setDirty(true)
    // Dipende solo dal caso, non da ogni tasto nella nota.
  }, [editable, prevReceiptNote])

  // Punti 4 e 5: senza questi due numeri la giornata non quadra e la sera dopo
  // il gestionale non sa da dove ripartire. La conferma si ferma finché mancano.
  const missingData = useMemo(() => closingBlockers({
    isClosedDay: form.isClosedDay,
    cashFloatDeclared: parseAmount(form.cashFloatDeclared),
    cashPendingDeclared: parseAmount(form.cashPendingDeclared),
  }), [form.isClosedDay, form.cashFloatDeclared, form.cashPendingDeclared])
  const missesFondo = missingData.some((b) => b.field === 'fondo')
  const missesDaVersare = missingData.some((b) => b.field === 'da_versare')
  /** Spunta del punto 5: «in cassa non c'è altro oltre al fondo» vale zero da versare. */
  const noPendingCash = parseAmount(form.cashPendingDeclared) === 0
  // Valore da proporre quando nel punto 5 è finito il contante atteso totale.
  const pendingHint = useMemo(() => pendingLooksLikeExpected({
    cashFloatExpected: quad.cashFloatExpected,
    cashFloatDeclared: parseAmount(form.cashFloatDeclared),
    cashPendingDeclared: parseAmount(form.cashPendingDeclared),
  }), [quad.cashFloatExpected, form.cashFloatDeclared, form.cashPendingDeclared])
  const fixPending = (v: number) => { update({ cashPendingDeclared: formatAmount(v) }); setPendingWarn(null) }
  const fixTotal = (v: number) => { update({ total: formatAmount(v) }); setTotalWarn(null); setDiffWarn(null) }
  const goToBlock = (field: ClosingBlockField) => {
    setBlockers(null)
    const el = field === 'fondo' ? fondoRef.current : daVersareRef.current
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  // Scostamento serale rispetto all'obiettivo (budget del mese distribuito per giorno
  // della settimana, migration 203): giorno, settimana a oggi, mese a oggi.
  const deviation = useMemo(() => form.isClosedDay ? null : eveningDeviation({ day: dateIso, dayActual: quad.totalCollected, targets: dayTargets, monthActuals }), [form.isClosedDay, dateIso, quad.totalCollected, dayTargets, monthActuals])

  // Fondo di ieri ricavato dai contanti presenti adesso (solo prima chiusura).
  const derivedOpening = useMemo(() => {
    const now = parseAmount(allCashNow)
    if (prevFloat != null || now == null) return null
    return Math.round((now - quad.cashLine + expensesTotal + refundsTotal) * 100) / 100
  }, [allCashNow, prevFloat, quad.cashLine, expensesTotal, refundsTotal])
  useEffect(() => {
    if (derivedOpening == null) return
    const v = formatAmount(derivedOpening)
    setForm((f) => (f.cashFloatOpening === v ? f : { ...f, cashFloatOpening: v }))
    setDirty(true)
  }, [derivedOpening])
  useEffect(() => { setAllCashNow(''); setPendingAccepted(false); setPendingWarn(null); setTotalAccepted(false); setTotalWarn(null); setDiffAccepted(false); setDiffWarn(null); setCancelAccepted(false); setCancelWarn(null); setCarryAccepted(false); setCarryWarn(null); setPosWarn(null); posOverride.current = false }, [outletId, dateIso])

  const update = (patch: Partial<FormState>) => { setForm((f) => ({ ...f, ...patch })); setDirty(true) }
  const updateAmount = (channelId: string, v: string) => { setForm((f) => ({ ...f, amounts: { ...f.amounts, [channelId]: v } })); setDirty(true) }
  const updateExpense = (id: string, patch: Partial<ExpenseDraft>) => { setExpenses((list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e))); setDirty(true) }
  /** Con più cedolini il versamento della giornata (campo unico) è sempre la loro somma. */
  const applyDeposits = (fn: (prev: DepositDraft[]) => DepositDraft[]) => {
    const next = fn(depositsRef.current)
    setDepositsNow(next)
    const { total, note } = depositTotals(next)
    setForm((f) => ({ ...f, cashDeposit: total ? formatAmount(total) : '', cashDepositNote: note }))
    setDirty(true)
  }
  const updateDeposit = (id: string, patch: Partial<DepositDraft>) => applyDeposits((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)))

  // Foto per riga
  const photosFor = (t: AttachmentTarget, id?: string) => attachments.filter((a) =>
    a.target === t && (t === 'canale' ? a.line_id === id : t === 'spesa' ? a.expense_id === id
      : t === 'versamento' && id ? depositPhotoBelongs(a.deposit_id, id, deposits[0]?.id) : true))
  const totalPhotos = photosFor('totale')
  /**
   * Lettura dello scontrino di chiusura: l'ultima foto letta, oppure la somma
   * della prima e della seconda chiusura del registratore quando la cassiera ha
   * battuto dopo uno scontrino mancante (Patrizio, 22/12/2026).
   */
  const fotoChiusura = useMemo(() => {
    const lette = totalPhotos
      .filter((a) => ['letta', 'da_rivedere'].includes(a.extraction_status ?? ''))
      .map((a) => ({ status: a.extraction_status ?? null, extracted: a.extracted as unknown }))
    const valide = chiusureCheValgono(lette)
    if (valide.length === 0) return null
    return {
      extracted: sommaChiusure(valide.map((v) => v.extracted)), sicura: valide.every((v) => v.status === 'letta'), quante: valide.length,
      singole: valide.map((v) => corrispettivoDaFoto(v.extracted)).filter((x): x is number => x != null),
    }
  }, [totalPhotos])
  /** Corrispettivo letto dalla foto dello scontrino di chiusura, al netto di annulli e resi. */
  const photoTotal = useMemo(() => (fotoChiusura ? corrispettivoDaFoto(fotoChiusura.extracted) : null), [fotoChiusura])
  const totalHint = useMemo(() => totalMissingFromPhoto({
    isClosedDay: form.isClosedDay, totalReceipts: parseAmount(form.total), photoTotal,
  }), [form.isClosedDay, form.total, photoTotal])
  // Cambiato il totale (o la foto), il «Il mio numero è giusto» di prima non vale più.
  /** Totale scritto diverso dal corrispettivo della foto (non zero: quello è totalHint). */
  const unreceiptedTyped = form.isClosedDay ? 0 : (parseAmount(form.unreceipted) ?? 0)
  const totalDiff = useMemo(() => {
    const d = totalDifferentFromPhoto({ isClosedDay: form.isClosedDay, totalReceipts: parseAmount(form.total), photoTotal })
    // Il totale supera la foto esattamente della vendita senza scontrino segnata: è spiegato.
    if (d != null && unreceiptedTyped > 0 && Math.abs((parseAmount(form.total) ?? 0) - (d + unreceiptedTyped)) <= TOTALE_FOTO_TOLLERANZA) return null
    return d
  }, [form.isClosedDay, form.total, photoTotal, unreceiptedTyped])
  useEffect(() => { setDiffAccepted(false) }, [totalDiff])
  /** Annulli letti dalla foto dello scontrino di chiusura. */
  const photoCancellations = useMemo(() => (fotoChiusura ? extractedNumber(fotoChiusura.extracted, 'cancellations_total') : null), [fotoChiusura])
  // Annullo in contanti: l'ammanco è esattamente pari agli annulli della foto.
  const cancelHint = useMemo(() => cancelledCashNotCollected({
    isClosedDay: form.isClosedDay, photoCancellations, cashDifference: quad.cashDifference,
    totalReceipts: parseAmount(form.total), cashLine: quad.cashLine,
  }), [form.isClosedDay, photoCancellations, quad.cashDifference, form.total, quad.cashLine])
  // Fondo molto diverso da quello di tutti i giorni: quasi sempre sono i punti
  // 4 e 5 scambiati (Palmanova, 23/11/2026).
  const floatHint = useMemo(() => unusualCashFloat({
    isClosedDay: form.isClosedDay, cashFloatDeclared: parseAmount(form.cashFloatDeclared), usual: usualFloat, previous: prevFloat,
  }), [form.isClosedDay, form.cashFloatDeclared, usualFloat, prevFloat])
  const cashChannelId = useMemo(() => channels.find((ch) => ch.kind === 'contanti')?.id ?? null, [channels])
  /** Riporta totale e contanti al netto dell'annullo, in un gesto solo. */
  const fixCancelled = (h: CancelledCashFix) => {
    setForm((f) => ({
      ...f,
      total: formatAmount(h.total),
      amounts: cashChannelId ? { ...f.amounts, [cashChannelId]: formatAmount(h.cash) } : f.amounts,
    }))
    setDirty(true)
    setCancelWarn(null)
  }

  /** Scontrini POS letti dalla foto dello scontrino di chiusura, già messi sulle righe. */
  const photoPos = useMemo(() => {
    const receipts = fotoChiusura ? posReceiptsFrom(fotoChiusura.extracted) : []
    const electronic = fotoChiusura ? extractedNumber(fotoChiusura.extracted, 'electronic') : null
    // Lettura incerta («da_rivedere»): i numeri si mostrano ma non bloccano la conferma.
    const sicura = fotoChiusura?.sicura === true
    return { receipts, electronic, sicura, byChannel: assignPosReceipts(receipts, channels) as Record<string, PosChannelAssignment> }
  }, [fotoChiusura, channels])
  const openToday = useMemo(() => photoPos.receipts.filter((r) => r.status === 'non_chiusa'), [photoPos])
  const posTypedByChannel = useMemo(() => {
    const out: Record<string, number> = {}
    for (const ch of channels) if ((ch.kind === 'pos' || ch.kind === 'pos_amex') && !isPayByLink(ch)) out[ch.id] = parseAmount(form.amounts[ch.id]) ?? 0
    return out
  }, [channels, form.amounts])
  // Le righe POS superano il pagato elettronico dell'RT: POS non chiuso il giorno prima?
  const carryHint = useMemo(() => photoPos.receipts.length === 0 ? null : posCarryOver({
    isClosedDay: form.isClosedDay, rtElectronic: photoPos.electronic,
    posTyped: Object.values(posTypedByChannel).reduce((s, v) => s + v, 0), previousOpen: prevOpenPos.total,
    invoicesTotal: quad.invoicesTotal,
  }), [photoPos, form.isClosedDay, posTypedByChannel, prevOpenPos.total, quad.invoicesTotal])
  // Quadratura con i numeri della foto (Valdichiana, 20/12/2026): corrispettivo e
  // POS dalla foto, contanti per differenza; dice quale riga non torna e, se il POS
  // è giusto, propone totale e contanti in un gesto solo.
  const quadFoto = useMemo(() => {
    const last = fotoChiusura
    const ricevute = photoPos.receipts
    const posFromPhoto = ricevute.length === 0 || ricevute.some((r) => r.status === 'non_chiusa')
      ? null : Math.round(ricevute.reduce((s, r) => s + r.amount, 0) * 100) / 100
    const otherTyped = channels
      .filter((ch) => ch.counts_in_total && ch.kind !== 'contanti' && ch.kind !== 'fattura' && !((ch.kind === 'pos' || ch.kind === 'pos_amex') && !isPayByLink(ch)))
      .reduce((s, ch) => s + (parseAmount(form.amounts[ch.id]) ?? 0), 0)
    return quadraturaDaFoto({
      isClosedDay: form.isClosedDay, photoTotal,
      photoRtCash: last ? extractedNumber(last.extracted, 'cash') : null,
      photoCancellations, photoPosRefunds: last ? extractedNumber(last.extracted, 'pos_refunds') : null,
      posFromPhoto, totalTyped: parseAmount(form.total),
      posTyped: Object.values(posTypedByChannel).reduce((s, v) => s + v, 0),
      cashTyped: quad.cashLine, otherTyped, invoicesTotal: quad.invoicesTotal,
      fotoCerta: last?.sicura === true,
      cashDifference: quad.cashDifference, senzaScontrinoSegnate: unreceiptedTyped,
    })
  }, [fotoChiusura, photoPos, channels, form.amounts, form.isClosedDay, form.total, photoTotal, photoCancellations, posTypedByChannel, quad.cashLine, quad.invoicesTotal, quad.cashDifference, unreceiptedTyped])
  // Dove la pagina ha già un avviso più preciso (POS che comprende ieri, annullo in
  // contanti) il riquadro tace: due correzioni diverse per gli stessi soldi confondono.
  const quadFotoVisibile = quadFoto != null && carryHint == null && cancelHint == null
  /** Scrive corrispettivo e contanti della proposta, con la nota. */
  const fixQuadFoto = (p: PropostaContanti) => {
    if (!cashChannelId) return
    const nota = propostaContantiNota(p)
    setForm((f) => ({
      ...f,
      total: formatAmount(p.total),
      amounts: { ...f.amounts, [cashChannelId]: formatAmount(p.cash) },
      notes: f.notes.includes(nota) ? f.notes : [f.notes.trim(), nota].filter(Boolean).join('\n'),
    }))
    setDirty(true)
    setDiffWarn(null)
    setCancelWarn(null)
  }
  const unfixSenzaScontrino = () => {
    setForm((f) => ({ ...f, unreceipted: '' }))
    setDirty(true)
  }
  // Fattura incassata ma non scritta nei pagamenti (Barberino, 20/12/2026): parte POS dalla foto, il resto in contanti se la cassa lo conferma.
  const invoiceFix = useMemo(() => invoicePaymentsMissing({
    isClosedDay: form.isClosedDay, invoicesTotal: quad.invoicesTotal, receiptsDifference: quad.receiptsDifference,
    cashDifference: quad.cashDifference, posTyped: posTypedByChannel,
    posFromPhoto: Object.fromEntries(Object.entries(photoPos.byChannel).filter(([id]) => id in posTypedByChannel).map(([id, a]) => [id, a.total])),
  }), [form.isClosedDay, quad.invoicesTotal, quad.receiptsDifference, quad.cashDifference, posTypedByChannel, photoPos])
  const fixInvoice = () => {
    if (!invoiceFix) return
    if (invoiceFix.cash > 0 && !cashChannelId) return
    const labels = Object.fromEntries(channels.map((c) => [c.id, c.label]))
    const note = invoicePaymentsNote(invoiceFix, labels)
    setForm((f) => {
      const amounts = { ...f.amounts }
      const add = (id: string, v: number) => { amounts[id] = formatAmount(Math.round(((parseAmount(amounts[id]) ?? 0) + v) * 100) / 100) }
      for (const [id, v] of Object.entries(invoiceFix.pos)) add(id, v)
      if (invoiceFix.cash > 0 && cashChannelId) add(cashChannelId, invoiceFix.cash)
      return { ...f, amounts, notes: f.notes.includes(note) ? f.notes : [f.notes.trim(), note].filter(Boolean).join('\n') }
    })
    setDirty(true)
  }
  // Incassato senza scontrino fiscale: la chiusura non si conferma finché lo
  // scontrino non c'è (Patrizio, 22/12/2026, Valdichiana del 20/12). Conta il
  // registratore, non il programma di cassa.
  const senzaScontrino = useMemo(() => incassatoSenzaScontrino({
    isClosedDay: form.isClosedDay, photoTotal, fotoCerta: fotoChiusura?.sicura === true,
    channelsTotal: quad.channelsTotal, invoicesTotal: quad.invoicesTotal, cashDifference: quad.cashDifference,
    altroAvvisoSpiega: carryHint?.fromPreviousDay === true || cancelHint != null,
    cashCollected: Math.round((quad.cashLine + cassetto) * 100) / 100,
    rtCash: fotoChiusura ? extractedNumber(fotoChiusura.extracted, 'cash') : null,
    cashDifferencePrev: prevCash.diff,
    ieriConfermato: prevCash.ok,
  }), [form.isClosedDay, photoTotal, fotoChiusura, quad.channelsTotal, quad.invoicesTotal, quad.cashDifference, quad.cashLine, carryHint, cancelHint, prevCash])
  const forzataScelta = senzaScontrino != null && chiusuraForzataScelta({ notes: form.notes, importo: senzaScontrino, totalTyped: parseAmount(form.total), photoTotal })
  const bloccoSenzaScontrino = senzaScontrino != null && !forzataScelta
  const forzaOk = senzaScontrino != null && forzaturaPossibile(senzaScontrino, photoTotal)
  // Seconda chiusura appena letta: il totale diventa la somma delle chiusure, una volta per somma.
  const sommaScritta = useRef<number | null>(null)
  useEffect(() => {
    if (!editable || !fotoChiusura || fotoChiusura.quante < 2 || photoTotal == null) return
    if (sommaScritta.current === photoTotal) return
    sommaScritta.current = photoTotal
    const scritto = parseAmount(form.total)
    if (scritto != null && Math.abs(scritto - photoTotal) < 0.005) return
    // Solo se il totale è vuoto o è quello di una chiusura sola: un totale scritto a mano diverso non si tocca.
    if (scritto != null && scritto !== 0 && !fotoChiusura.singole.some((v) => Math.abs(v - scritto) < 0.005)) return
    setForm((f) => ({ ...f, total: formatAmount(photoTotal) }))
    setDirty(true)
    toast({ type: 'success', message: `Due chiusure del registratore: il totale è la loro somma, ${formatEuro(photoTotal)}.` })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, fotoChiusura, photoTotal])
  useEffect(() => { setForzaSpunta(false); setForzaMotivo('') }, [outletId, dateIso])
  const aggiungiNota = (nota: string) => (f: typeof form) => ({ ...f, notes: f.notes.includes(nota) ? f.notes : [f.notes.trim(), nota].filter(Boolean).join('\n') })
  /** Ultima possibilità: chiude con la nota firmata e avvisa subito l'amministrazione (in confirm). */
  const chiudiForzata = () => {
    if (senzaScontrino == null || photoTotal == null || !forzaOk || !forzaSpunta || forzaMotivo.trim().length < MOTIVO_MINIMO) return
    const nome = form.closedByName.trim() || [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')
    setForm((f) => ({ ...aggiungiNota(chiusuraForzataNota(senzaScontrino, nome, forzaMotivo))(f), total: formatAmount(photoTotal), unreceipted: '' }))
    setDirty(true)
    setCarryAccepted(true)
    setCarryWarn(null)
    setDiffWarn(null)
    setForzaVai(true)
  }
  const carryChannelId = useMemo(() => carryHint ? carryOverChannel(photoPos.byChannel, prevOpenPos.tids, posTypedByChannel, carryHint.excess) : null,
    [carryHint, photoPos, prevOpenPos.tids, posTypedByChannel])
  // Righe POS uguali allo scontrino della foto, al centesimo: blocca la conferma (Patrizio, 21/12/2026).
  const posMismatch = useMemo(() => posRowsVsPhoto({
    isClosedDay: form.isClosedDay, byChannel: photoPos.byChannel, typed: posTypedByChannel, previousOpen: prevOpenPos.total,
    removedForOtherDay: carryRemovedFromNote(form.notes),
  }), [form.isClosedDay, photoPos, posTypedByChannel, prevOpenPos.total, form.notes])
  const posBlocks = posMismatch.length > 0 && photoPos.sicura
  const posMismatchOf = (id: string) => posMismatch.find((m) => m.channelId === id) ?? null
  /** Scrive nelle righe POS gli importi dello scontrino della foto. */
  const fixPosRows = (list: PosRowMismatch[]) => {
    const certe = list.filter((m) => m.certain)
    setForm((f) => ({ ...f, amounts: { ...f.amounts, ...Object.fromEntries(certe.map((m) => [m.channelId, formatAmount(m.photo)])) } }))
    setDirty(true)
    setPosWarn(null)
  }
  /** Il POS è giusto: uno scontrino pagato oggi lo emette il registratore domani. Solo la nota. */
  const keepPending = (h: CarryOver) => {
    const note = pendingReceiptNote(h.excess)
    setForm((f) => ({ ...f, notes: f.notes.includes(note) ? f.notes : [f.notes.trim(), note].filter(Boolean).join('\n') }))
    setDirty(true)
    setCarryAccepted(true)
    setCarryWarn(null)
  }
  /** Toglie dalla riga POS la parte del giorno prima e lo scrive in nota. */
  const fixCarry = (h: CarryOver) => {
    if (!carryChannelId) { setCarryWarn(null); return }
    const note = carryOverNote(h.excess, h.fromPreviousDay ? prevOpenPos.date : null)
    setForm((f) => ({
      ...f,
      amounts: { ...f.amounts, [carryChannelId]: formatAmount(Math.round(((parseAmount(f.amounts[carryChannelId]) ?? 0) - h.excess) * 100) / 100) },
      notes: f.notes.includes(note) ? f.notes : [f.notes.trim(), note].filter(Boolean).join('\n'),
    }))
    setDirty(true)
    setCarryWarn(null)
  }

  // ─── Persistenza ──────────────────────────────────────────────────────
  /** La riga letta dal database ha la colonna delle vendite senza scontrino (migration 600). */
  const hasUnreceiptedCol = closing != null && 'unreceipted_sales' in closing
  const closingPayload = () => ({
    total_receipts: form.isClosedDay ? 0 : parseAmount(form.total) ?? 0,
    cash_deposit: parseAmount(form.cashDeposit) ?? 0,
    cash_deposit_note: form.cashDepositNote.trim() || null,
    cash_float_declared: parseAmount(form.cashFloatDeclared),
    cash_float_opening: prevFloat == null ? parseAmount(form.cashFloatOpening) : null,
    cash_pending_declared: parseAmount(form.cashPendingDeclared),
    cash_pending_opening: prevFloat == null ? (parseAmount(form.cashPendingOpening) ?? 0) : null,
    closed_by_name: form.closedByName.trim() || null,
    notes: form.notes.trim() || null,
    is_closed_day: form.isClosedDay,
    // La colonna c'è solo dove è passata la migration 600: altrove non si scrive.
    ...(hasUnreceiptedCol ? { unreceipted_sales: form.isClosedDay ? null : (Math.max(0, parseAmount(form.unreceipted) ?? 0) || null) } : {}),
  })

  /** Crea la riga di chiusura se non esiste ancora (serve prima di foto e spese). */
  const ensureClosing = async (): Promise<ClosingRow> => {
    if (closing) return closing
    if (!companyId || !outletId) throw new Error(`${labels.pointOfSale} non selezionato`)
    const { data, error } = await supabase.from('outlet_daily_closings')
      .insert({ company_id: companyId, outlet_id: outletId, closing_date: dateIso, created_by: userId, ...closingPayload() })
      .select('*').single()
    if (error || !data) throw new Error(errMsg(error))
    setClosing(data)
    return data
  }

  /** Salva chiusura, righe canale e spese; restituisce la chiusura aggiornata (o null se fallisce). */
  const saveDraft = async (silent = false): Promise<ClosingRow | null> => {
    if (!editable) return closing
    setSaving(true)
    try {
      const c = await ensureClosing()
      const { error: upErr } = await supabase.from('outlet_daily_closings').update(closingPayload()).eq('id', c.id)
      if (upErr) throw new Error(upErr.message)
      if (channels.length > 0 && companyId) {
        const rows = channels.map((ch) => ({
          closing_id: c.id, company_id: companyId, outlet_id: outletId, channel_id: ch.id,
          amount: form.isClosedDay ? 0 : parseAmount(form.amounts[ch.id]) ?? 0,
        }))
        const { error: lErr } = await supabase.from('outlet_daily_closing_lines').upsert(rows, { onConflict: 'closing_id,channel_id' })
        if (lErr) throw new Error(lErr.message)
      }
      for (const [i, e] of expenses.entries()) {
        const { error: eErr } = await supabase.from('outlet_daily_closing_expenses')
          .update({ amount: parseAmount(e.amount) ?? 0, description: e.description.trim() || null, sort_order: i + 1, updated_at: new Date().toISOString() })
          .eq('id', e.id)
        if (eErr) throw new Error(eErr.message)
      }
      for (const [i, d] of depositsRef.current.entries()) {
        const { error: dErr } = await supabase.from('outlet_daily_closing_deposits')
          .update({ amount: parseAmount(d.amount) ?? 0, note: d.note.trim() || null, sort_order: i + 1, updated_at: new Date().toISOString() })
          .eq('id', d.id)
        if (dErr) throw new Error(dErr.message)
      }
      safeSetLs(LS_CLOSED_BY, form.closedByName.trim())
      const { data: fresh } = await supabase.from('outlet_daily_closings').select('*').eq('id', c.id).single()
      if (fresh) setClosing(fresh)
      const { data: lines } = await supabase.from('outlet_daily_closing_lines').select('id, channel_id').eq('closing_id', c.id)
      const ids: Record<string, string> = {}
      for (const l of lines ?? []) ids[l.channel_id] = l.id
      setLineIds(ids)
      setDirty(false)
      if (!silent) toast({ type: 'success', message: 'Bozza salvata' })
      return fresh ?? c
    } catch (e) {
      toast({ type: 'error', message: 'Salvataggio non riuscito: ' + errMsg(e) })
      return null
    } finally {
      setSaving(false)
    }
  }

  // Cambiando giorno o negozio la chiusura non salvata non si perde (revisione del 02/12/2026: prima
  // il modulo si ricaricava e le cifre scritte sparivano senza avviso): si salva in bozza, poi si cambia.
  const conBozzaSalvata = async (fai: () => void) => {
    if (dirty && editable && !saving) {
      const salvata = await saveDraft(true)
      if (!salvata) return // l'errore lo ha gia' detto saveDraft: si resta qui, con le cifre scritte
      toast({ type: 'success', message: `Bozza del ${formatDateIt(dateIso)} salvata prima di cambiare.` })
    }
    fai()
  }

  const addExpense = async (kind: ExpenseKind) => {
    if (!companyId || !editable) return
    try {
      const c = await ensureClosing()
      const { data, error } = await supabase.from('outlet_daily_closing_expenses')
        .insert({ closing_id: c.id, company_id: companyId, outlet_id: outletId, kind, amount: 0, sort_order: expenses.length + 1 })
        .select('*').single()
      if (error || !data) throw new Error(errMsg(error))
      setExpenses((list) => [...list, { id: data.id, kind, amount: '', description: '' }])
    } catch (e) {
      toast({ type: 'error', message: 'Spesa non aggiunta: ' + errMsg(e) })
    }
  }

  const removeExpense = async (id: string) => {
    const { error } = await supabase.from('outlet_daily_closing_expenses').delete().eq('id', id)
    if (error) { toast({ type: 'error', message: error.message }); return }
    const orphan = attachments.filter((a) => a.expense_id === id)
    for (const a of orphan) {
      await supabase.from('outlet_daily_closing_attachments').delete().eq('id', a.id)
      await supabase.storage.from(BUCKET).remove([a.storage_path])
    }
    setExpenses((list) => list.filter((e) => e.id !== id))
    setAttachments((list) => list.filter((a) => a.expense_id !== id))
  }

  /**
   * Aggiunge un cedolino di versamento. Al primo clic il versamento già scritto
   * diventa il cedolino 1 (con le sue foto) e si apre il cedolino 2 vuoto.
   */
  const addDeposit = async () => {
    if (!companyId || !editable) return
    const first = depositsRef.current.length === 0
    const startAmount = form.cashDeposit
    const startNote = form.cashDepositNote
    try {
      const c = await ensureClosing()
      const base = { closing_id: c.id, company_id: companyId, outlet_id: outletId }
      const rows = first
        ? [{ ...base, amount: parseAmount(form.cashDeposit) ?? 0, note: form.cashDepositNote.trim() || null, sort_order: 1 }, { ...base, amount: 0, note: null, sort_order: 2 }]
        : [{ ...base, amount: 0, note: null, sort_order: depositsRef.current.length + 1 }]
      const { data, error } = await supabase.from('outlet_daily_closing_deposits').insert(rows).select('*')
      if (error || !data) throw new Error(errMsg(error))
      const added = (data as DepositRow[]).sort((a, b) => a.sort_order - b.sort_order)
      setDepositRows((list) => [...list, ...added])
      const drafts = added.map((d) => ({ id: d.id, amount: Number(d.amount) ? formatAmount(Number(d.amount)) : '', note: d.note ?? '' }))
      // Il primo cedolino tiene quanto scritto adesso nel campo, anche se non ancora salvato.
      if (first && drafts[0]) { drafts[0].amount = startAmount; drafts[0].note = startNote }
      applyDeposits((prev) => [...prev, ...drafts])
    } catch (e) {
      toast({ type: 'error', message: 'Cedolino non aggiunto: ' + errMsg(e) })
    }
  }

  const removeDeposit = async (id: string) => {
    if (depositsRef.current.length <= 1) return
    const isFirst = depositsRef.current[0]?.id === id
    // Prima le foto, poi il cedolino: se una foto non si toglie, il cedolino resta
    // (altrimenti la sua ricevuta finirebbe sotto il cedolino 1).
    const orphan = attachments.filter((a) => a.target === 'versamento' && (a.deposit_id === id || (isFirst && !a.deposit_id)))
    for (const a of orphan) {
      const { error: aErr } = await supabase.from('outlet_daily_closing_attachments').delete().eq('id', a.id)
      if (aErr) { toast({ type: 'error', message: 'Foto del cedolino non tolta: ' + aErr.message }); return }
      await supabase.storage.from(BUCKET).remove([a.storage_path])
      setAttachments((list) => list.filter((x) => x.id !== a.id))
    }
    const { error } = await supabase.from('outlet_daily_closing_deposits').delete().eq('id', id)
    if (error) { toast({ type: 'error', message: error.message }); return }
    setDepositRows((list) => list.filter((d) => d.id !== id))
    applyDeposits((prev) => prev.filter((d) => d.id !== id))
  }

  /** Righe con importo ma senza foto: solo un avviso, la conferma resta possibile. */
  const missingOptionalPhotos = (): string[] => {
    const out: string[] = []
    for (const e of expenses) {
      if (e.kind === 'spesa' && photosFor('spesa', e.id).length === 0) out.push(`scontrino della spesa "${e.description.trim() || 'senza descrizione'}"`)
    }
    if (depositsRef.current.length > 0) {
      depositsRef.current.forEach((d, i) => {
        if ((parseAmount(d.amount) ?? 0) > 0 && photosFor('versamento', d.id).length === 0) out.push(`ricevuta del versamento n. ${i + 1}`)
      })
    } else if ((parseAmount(form.cashDeposit) ?? 0) > 0 && photosFor('versamento').length === 0) out.push('ricevuta del versamento')
    return out
  }

  const confirm = async (force = false, pendingOk = false, totalOk = false, cancelOk = false, carryOk = false, diffOk = false) => {
    if (missingData.length > 0) { setBlockers(missingData); return }
    if (totalPhotos.some((a) => readingIds.has(a.id))) {
      toast({ type: 'warning', message: 'Aspetta qualche secondo: la foto dello scontrino si sta ancora leggendo.' })
      return
    }
    if (posBlocks && !posOverride.current) { setPosWarn(posMismatch); return }
    if (bloccoSenzaScontrino) {
      document.getElementById('blocco-senza-scontrino')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      toast({ type: 'warning', message: 'Non puoi ancora confermare: hai incassato più di quanto dice lo scontrino di chiusura. Segui i passi nel riquadro rosso.' })
      return
    }
    if (!totalOk && !totalAccepted && totalHint != null) { setTotalWarn(totalHint); return }
    if (!pendingOk && !pendingAccepted && pendingHint != null) { setPendingWarn(pendingHint); return }
    if (!cancelOk && !cancelAccepted && cancelHint != null) { setCancelWarn(cancelHint); return }
    // Totale diverso dalla foto: dopo l'annullo in contanti, che sistema totale e contanti insieme.
    // Un suo parametro, non totalOk: gli altri avvisi passano totalOk=true per altri motivi e lo salterebbero.
    if (!diffOk && !diffAccepted && cancelHint == null && totalDiff != null) { setDiffWarn(totalDiff); return }
    if (!carryOk && !carryAccepted && carryHint != null) { setCarryWarn(carryHint); return }
    if (!form.isClosedDay && totalPhotos.length === 0) {
      toast({ type: 'warning', message: 'Serve la foto dello scontrino di chiusura: è l\'unica obbligatoria.' })
      return
    }
    if (needsNote && !form.notes.trim()) {
      toast({ type: 'warning', message: 'La giornata non quadra: scrivi una nota che spieghi la differenza.' })
      return
    }
    if (expenses.some((e) => e.kind === 'rimborso_cliente' && !e.description.trim())) {
      toast({ type: 'warning', message: 'Ogni rimborso a cliente deve avere una nota di spiegazione.' })
      return
    }
    if (expenses.some((e) => e.kind === 'pagamento_fattura' && !e.description.trim())) {
      toast({ type: 'warning', message: 'Per una fattura pagata in contanti scrivi fornitore e numero della fattura.' })
      return
    }
    if (!force && !form.isClosedDay) {
      const missing = missingOptionalPhotos()
      if (missing.length > 0) { setMissingPhotos(missing); return }
    }
    setMissingPhotos(null)
    const c = await saveDraft(true)
    if (!c) return
    if (forzataScelta && c.status === 'bozza') {
      // Ultima possibilità: l'amministrazione lo sa subito, prima della conferma (la funzione accetta solo bozze).
      const { data: avviso, error: avvErr } = await supabase.functions.invoke<{ data?: { mail?: string } }>('cash-closing-help-request', {
        body: { closing_id: c.id, tipo: 'chiusura_forzata', message: form.notes.split('\n').find((r) => r.includes(CHIUSURA_FORZATA_PREFISSO)) ?? '' },
      })
      if (avvErr || avviso?.data?.mail !== 'sent') toast({ type: 'warning', message: 'L\'avviso all\'amministrazione non è partito: chiamala tu. La chiusura si conferma lo stesso, con la nota.' })
    }
    setSaving(true)
    const { error } = await supabase.rpc('confirm_cash_closing', { p_closing_id: c.id, p_note: form.notes.trim() || undefined })
    setSaving(false)
    if (error) { toast({ type: 'error', message: error.message }); return }
    toast({ type: 'success', message: `Chiusura del ${formatDateIt(dateIso)} confermata` })
    await load()
  }

  // «Chiudi ugualmente»: la nota e il totale sono già nel form di questo giro, ora si conferma.
  useEffect(() => {
    if (!forzaVai) return
    setForzaVai(false)
    void confirm(false, false, false, false, true, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forzaVai])

  const reopen = async () => {
    if (!closing) return
    const { error } = await supabase.rpc('reopen_cash_closing', { p_closing_id: closing.id, p_reason: reopenReason || undefined })
    if (error) { toast({ type: 'error', message: error.message }); return }
    setReopenOpen(false); setReopenReason('')
    toast({ type: 'success', message: 'Chiusura riaperta: ora si può correggere' })
    await load()
  }

  /**
   * Cancella l'intera giornata (solo super advisor): prima i file nel bucket
   * via Storage API, poi la RPC che toglie righe, spese, foto, la proiezione
   * in daily_revenue e lascia una notifica di traccia. La giornata torna
   * vuota e si puo' reinserire da zero.
   */
  const deleteDay = async () => {
    if (!closing || !isSuper) return
    setDeleting(true)
    try {
      const paths = attachments.map((a) => a.storage_path)
      if (paths.length > 0) {
        const { error: stErr } = await supabase.storage.from(BUCKET).remove(paths)
        if (stErr) console.warn('[chiusura-cassa] file non rimossi dal bucket', stErr)
      }
      const { error } = await supabase.rpc('delete_cash_closing', { p_closing_id: closing.id, p_reason: deleteReason || undefined })
      if (error) throw new Error(error.message)
      setDeleteOpen(false); setDeleteReason('')
      toast({ type: 'success', message: 'Giornata cancellata: ora puoi reinserirla da zero' })
      await load()
    } catch (e) {
      toast({ type: 'error', message: 'Cancellazione non riuscita: ' + errMsg(e) })
    } finally {
      setDeleting(false)
    }
  }

  /** «Chiedi aiuto»: salva la bozza e manda subito i numeri all'amministrazione (Valdichiana, 20/12/2026). */
  const requestHelp = async () => {
    setHelpSending(true)
    try {
      const c = await saveDraft(true)
      if (!c) return
      const { data, error } = await supabase.functions.invoke<{ data?: { mail?: string }; error?: string }>(
        'cash-closing-help-request', { body: { closing_id: c.id, message: helpText.trim() } })
      if (error || !data?.data) { toast({ type: 'error', message: 'Richiesta non partita: chiama l\'amministrazione.' }); return }
      setHelpOpen(false); setHelpText('')
      if (data.data.mail === 'sent') setHelpSentAt(Date.now())
      toast({
        type: data.data.mail === 'sent' ? 'success' : 'warning',
        message: data.data.mail === 'sent'
          ? 'Richiesta inviata: l\'amministrazione ha ricevuto i numeri e la foto. La chiusura resta in bozza finché non la confermi.'
          : 'La mail non è partita: chiama l\'amministrazione. La chiusura è salvata in bozza.',
      })
    } finally { setHelpSending(false) }
  }
  /**
   * Richiesta di riapertura. La manda la edge function, che crea l'avviso in-app
   * (stessa funzione SQL di prima) e avvisa l'amministrazione per mail: il
   * 21/09/2026 la richiesta di Valmontone era rimasta nella sola campanella e
   * nessuno l'aveva vista. Se la function non risponde si ricade sulla RPC, così
   * la richiesta parte comunque.
   */
  const requestReopen = async () => {
    if (!closing) return
    const reason = reopenReason || undefined
    const { data, error } = await supabase.functions.invoke<{ data?: { mail?: string }; error?: string }>(
      'cash-closing-reopen-request', { body: { closing_id: closing.id, reason: reopenReason || '' } })
    if (error || !data?.data) {
      const { error: rpcErr } = await supabase.rpc('request_cash_closing_reopen', { p_closing_id: closing.id, p_reason: reason })
      if (rpcErr) { toast({ type: 'error', message: rpcErr.message }); return }
      setReopenOpen(false); setReopenReason('')
      toast({ type: 'success', message: 'Richiesta inviata: chi amministra la vedrà negli avvisi del gestionale' })
      return
    }
    setReopenOpen(false); setReopenReason('')
    toast({
      type: 'success',
      message: data.data.mail === 'sent'
        ? 'Richiesta inviata: l\'amministrazione l\'ha ricevuta per mail e negli avvisi'
        : 'Richiesta inviata: chi amministra la vedrà negli avvisi del gestionale',
    })
  }

  // ─── Foto ─────────────────────────────────────────────────────────────
  // Il click sull'input file deve avvenire nel gesto dell'utente (altrimenti
  // iOS non apre la fotocamera): si memorizza la riga e si apre subito; il
  // salvataggio della bozza avviene dopo, alla scelta del file.
  const takePhoto = (t: PhotoTarget) => {
    pendingTarget.current = t
    fileRef.current?.click()
  }

  const onFiles = async (files: FileList | File[] | null) => {
    const t = pendingTarget.current
    if (!files || files.length === 0 || !companyId || !userId || !t) return
    setUploading(true)
    const newIds: string[] = []
    try {
      const c = await ensureClosing()
      let lineId: string | null = null
      if (t.target === 'canale' && t.channelId) {
        lineId = lineIds[t.channelId] ?? null
        if (!lineId) {
          const saved = await saveDraft(true)
          if (!saved) return
          const { data: l } = await supabase.from('outlet_daily_closing_lines').select('id').eq('closing_id', c.id).eq('channel_id', t.channelId).maybeSingle()
          lineId = l?.id ?? null
        }
      }
      const channelKind = t.channelId ? channels.find((ch) => ch.id === t.channelId)?.kind : undefined
      for (const file of Array.from(files)) {
        const blob = await compressImage(file)
        const id = crypto.randomUUID()
        const path = attachmentPath(companyId, outletId, dateIso, id)
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false })
        if (upErr) throw new Error(upErr.message)
        const { data: ins, error: insErr } = await supabase.from('outlet_daily_closing_attachments').insert({
          closing_id: c.id, company_id: companyId, outlet_id: outletId,
          target: t.target, kind: kindForTarget(t.target, channelKind),
          line_id: lineId, expense_id: t.expenseId ?? null,
          // deposit_id solo se c'è un cedolino: dove la colonna non esiste l'insert resta quello di prima.
          ...(t.depositId ? { deposit_id: t.depositId } : {}),
          storage_path: path, mime_type: 'image/jpeg', size_bytes: blob.size, uploaded_by: userId,
        }).select('id').single()
        if (insErr || !ins) throw new Error(errMsg(insErr))
        newIds.push(ins.id)
      }
      const { data } = await supabase.from('outlet_daily_closing_attachments').select('*').eq('closing_id', c.id).order('uploaded_at')
      setAttachments((data ?? []) as AttachmentRow[])
    } catch (e) {
      toast({ type: 'error', message: 'Foto non caricata: ' + errMsg(e) })
    } finally {
      setUploading(false)
      pendingTarget.current = null
      if (fileRef.current) fileRef.current.value = ''
    }
    // La lettura automatica parte dopo il caricamento e non blocca la cassiera.
    for (const id of newIds) void readPhoto(id, t)
  }

  /**
   * Lettura automatica della foto (fase 1b): chiede alla edge function di
   * leggere lo scontrino e, se il campo della riga è ancora vuoto, lo
   * precompila col valore letto. Se il campo è già scritto non lo tocca:
   * la differenza si vede nel chip "dalla foto" sotto la foto.
   */
  const readPhoto = async (attachmentId: string, t: PhotoTarget) => {
    setReadingIds((set) => new Set(set).add(attachmentId))
    try {
      const { data, error } = await supabase.functions.invoke<{ data?: { status: string; extracted: ExtractedData } }>('closing-photo-extract', { body: { attachment_id: attachmentId } })
      const res = data?.data
      if (error || !res) throw new Error(error?.message ?? 'risposta vuota')
      setAttachments((list) => list.map((a) => (a.id === attachmentId
        ? { ...a, extraction_status: res.status, extracted: res.extracted as AttachmentRow['extracted'], extracted_at: new Date().toISOString() }
        : a)))
      if (res.status === 'letta' || res.status === 'da_rivedere') prefillFromPhoto(t, res.extracted)
    } catch (e) {
      // Nessun errore bloccante: la cassiera scrive i numeri a mano come prima.
      console.warn('[chiusura-cassa] lettura foto non riuscita', e)
      setAttachments((list) => list.map((a) => (a.id === attachmentId ? { ...a, extraction_status: 'fallita' } : a)))
    } finally {
      setReadingIds((set) => { const n = new Set(set); n.delete(attachmentId); return n })
    }
  }

  const isBlank = (v: string | undefined) => parseAmount(v) == null
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '')

  /** Precompila SOLO i campi vuoti della riga con i valori letti dalla foto. */
  const prefillFromPhoto = (target: PhotoTarget, ex: ExtractedData) => {
    // Foto scattata sul campo unico ma letta dopo l'aggiunta dei cedolini: va al cedolino 1.
    const t = target.target === 'versamento' && !target.depositId && depositsRef.current.length > 0
      ? { ...target, depositId: depositsRef.current[0].id } : target
    const amount = extractedAmount(ex)
    const corrispettivo = corrispettivoDaFoto(ex)
    setForm((f) => {
      const next = { ...f, amounts: { ...f.amounts } }
      let changed = false
      if (t.target === 'totale') {
        if (corrispettivo != null && isBlank(f.total)) { next.total = formatAmount(corrispettivo); changed = true }
        const cash = typeof ex.cash === 'number' ? ex.cash : null
        const cashCh = channels.find((c) => c.kind === 'contanti')
        if (cash != null && cashCh && isBlank(f.amounts[cashCh.id])) { next.amounts[cashCh.id] = formatAmount(cash); changed = true }
        // Chiusure POS nella stessa foto: ogni scontrino va alla riga del suo terminale
        // (anche con una cifra letta male), poi della sua banca (POS di riserva).
        // Più scontrini della stessa riga (POS di riserva) si sommano.
        for (const [chId, a] of Object.entries(assignPosReceipts(posReceiptsFrom(ex), channels))) {
          if (isBlank(f.amounts[chId])) { next.amounts[chId] = formatAmount(a.total); changed = true }
        }
      } else if (t.target === 'canale' && t.channelId) {
        if (amount != null && isBlank(f.amounts[t.channelId])) { next.amounts[t.channelId] = formatAmount(amount); changed = true }
      } else if (t.target === 'versamento' && !t.depositId) {
        if (amount != null && isBlank(f.cashDeposit)) { next.cashDeposit = formatAmount(amount); changed = true }
        if (!f.cashDepositNote.trim() && str(ex.bank)) { next.cashDepositNote = `Versamento ${str(ex.bank)}`; changed = true }
      }
      if (changed) setDirty(true)
      return changed ? next : f
    })
    if (t.target === 'versamento' && t.depositId) {
      const d = depositsRef.current.find((x) => x.id === t.depositId)
      if (d) {
        const patch: Partial<DepositDraft> = {}
        if (amount != null && isBlank(d.amount)) patch.amount = formatAmount(amount)
        if (!d.note.trim() && str(ex.bank)) patch.note = `Versamento ${str(ex.bank)}`
        if (Object.keys(patch).length > 0) updateDeposit(d.id, patch)
      }
    }
    if (t.target === 'spesa' && t.expenseId) {
      setExpenses((list) => list.map((e) => {
        if (e.id !== t.expenseId) return e
        const patch: Partial<ExpenseDraft> = {}
        if (amount != null && isBlank(e.amount)) patch.amount = formatAmount(amount)
        if (!e.description.trim()) { const d = str(ex.description) || str(ex.merchant); if (d) patch.description = d }
        if (Object.keys(patch).length === 0) return e
        setDirty(true)
        return { ...e, ...patch }
      }))
    }
  }

  /** Valore scritto nel campo della riga, per confrontarlo con la lettura. */
  const fieldValueFor = (t: PhotoTarget): number | null => {
    if (t.target === 'totale') return parseAmount(form.total)
    if (t.target === 'canale' && t.channelId) return parseAmount(form.amounts[t.channelId])
    if (t.target === 'spesa' && t.expenseId) return parseAmount(expenses.find((e) => e.id === t.expenseId)?.amount)
    if (t.target === 'versamento' && t.depositId) return parseAmount(deposits.find((d) => d.id === t.depositId)?.amount)
    if (t.target === 'versamento') return parseAmount(form.cashDeposit)
    return null
  }

  /** "Usa" nel chip: scrive nel campo il valore letto dalla foto. */
  const useExtracted = (t: PhotoTarget, amount: number) => {
    const v = formatAmount(amount)
    if (t.target === 'totale') update({ total: v })
    else if (t.target === 'canale' && t.channelId) updateAmount(t.channelId, v)
    else if (t.target === 'spesa' && t.expenseId) updateExpense(t.expenseId, { amount: v })
    else if (t.target === 'versamento' && t.depositId) updateDeposit(t.depositId, { amount: v })
    else if (t.target === 'versamento') update({ cashDeposit: v })
  }

  /** Chip sotto la foto: stato della lettura e confronto col campo. */
  const ExtractionChip = ({ a, t }: { a: AttachmentRow; t: PhotoTarget }) => {
    if (a.target === 'altro') return null
    if (readingIds.has(a.id)) return <span className="inline-flex items-center gap-1 text-[11px] text-blue-700"><Loader2 size={11} className="animate-spin" />lettura…</span>
    // Per lo scontrino di chiusura si propone il corrispettivo, non le vendite lorde.
    const amount = a.target === 'totale' ? corrispettivoDaFoto(a.extracted) : extractedAmount(a.extracted)
    const status = a.extraction_status
    if (status === 'in_attesa') {
      return editable ? <button type="button" onClick={() => void readPhoto(a.id, t)} className="text-[11px] text-blue-700 underline">leggi la foto</button> : null
    }
    if (status === 'fallita' || amount == null) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
          {status === 'fallita' ? 'lettura non riuscita' : 'importo non leggibile'}
          {editable && <button type="button" onClick={() => void readPhoto(a.id, t)} className="underline text-blue-700">riprova</button>}
        </span>
      )
    }
    const field = fieldValueFor(t)
    const same = field != null && Math.abs(field - amount) < 0.005
    const uncertain = status === 'da_rivedere'
    if (same) return <span className={`inline-flex items-center gap-1 text-[11px] ${uncertain ? 'text-amber-700' : 'text-emerald-700'}`}><Check size={11} />dalla foto: {formatEuro(amount)}{uncertain ? ' (da controllare)' : ''}</span>
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
        dalla foto: <strong>{formatEuro(amount)}</strong>{uncertain ? ' ?' : ''}
        {editable && <button type="button" onClick={() => useExtracted(t, amount)} className="underline font-medium">usa</button>}
      </span>
    )
  }

  const removeAttachment = async (a: AttachmentRow) => {
    const { error } = await supabase.from('outlet_daily_closing_attachments').delete().eq('id', a.id)
    if (error) { toast({ type: 'error', message: error.message }); return }
    await supabase.storage.from(BUCKET).remove([a.storage_path])
    setAttachments((list) => list.filter((x) => x.id !== a.id))
  }

  /** Pulsante fotocamera + anteprime per una riga. */
  const PhotoStrip = ({ t, required = false, hint = true }: { t: PhotoTarget; required?: boolean; hint?: boolean }) => {
    const list = photosFor(t.target, t.channelId ? lineIds[t.channelId] : t.expenseId ?? t.depositId)
    return (
      <ZonaTrascina accept="image/*" disabled={!editable || form.isClosedDay || uploading} testo="Rilascia qui la foto"
        onFiles={(fs) => { pendingTarget.current = t; void onFiles(fs) }}>
      <div className="flex items-center gap-2 flex-wrap mt-1.5">
        {editable && !form.isClosedDay && (
          <button type="button" onClick={() => takePhoto(t)} disabled={uploading}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border ${required && list.length === 0 ? 'bg-red-50 border-red-300 text-red-700' : 'bg-white border-slate-300 text-slate-700'} disabled:opacity-60`}>
            <Camera size={16} />{list.length === 0 ? 'Foto' : 'Altra foto'}
          </button>
        )}
        {list.map((a) => (
          <span key={a.id} className="relative inline-block">
            {signedUrls[a.storage_path] ? (
              <a href={signedUrls[a.storage_path]} target="_blank" rel="noreferrer">
                <img src={signedUrls[a.storage_path]} alt="" className="w-12 h-12 object-cover rounded-md border border-slate-200" />
              </a>
            ) : (
              <span className="inline-flex w-12 h-12 rounded-md bg-slate-100 items-center justify-center text-slate-400"><ImageIcon size={16} /></span>
            )}
            {editable && a.uploaded_by === userId && (
              <button type="button" onClick={() => void removeAttachment(a)} title="Togli questa foto" className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-white text-red-600 shadow border border-slate-200"><X size={12} /></button>
            )}
          </span>
        ))}
        {list.length === 0 && !form.isClosedDay && (
          <span className={`text-[11px] ${required ? 'text-red-600 font-medium' : 'text-slate-400'}`}>{required ? 'obbligatoria' : hint ? NO_PHOTO_HINT : ''}</span>
        )}
        {list.length > 0 && (
          <div className="basis-full flex flex-wrap gap-2">
            {list.map((a) => <ExtractionChip key={a.id} a={a} t={t} />)}
          </div>
        )}
      </div>
      </ZonaTrascina>
    )
  }

  // ─── Calendario del mese ──────────────────────────────────────────────
  const [cy, cm] = dateIso.split('-').map(Number)
  const days = monthDays(cy, cm)
  const today = todayIso()
  const firstDow = (new Date(cy, cm - 1, 1).getDay() + 6) % 7 // lunedì = 0

  // ─── Render ───────────────────────────────────────────────────────────
  if (outletsLoading) return <div className="p-6 text-center text-slate-500">Caricamento…</div>
  if (outlets.length === 0) {
    return (
      <div className="p-6 max-w-xl mx-auto">
        <PageHeader title="Chiusura cassa" />
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          Nessun punto vendita è collegato a questo accesso. Chiedi a chi amministra il gestionale di assegnarti {labels.art.un} da
          Impostazioni → Utenti.
        </div>
      </div>
    )
  }

  const inputCls = 'w-full rounded-xl border border-slate-300 px-4 py-3 text-lg text-right tabular-nums focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-500'
  const textCls = 'w-full rounded-xl border border-slate-300 px-4 py-3 text-base disabled:bg-slate-100'
  const labelCls = 'block text-sm font-medium text-slate-700 mb-1'
  const okCls = 'text-emerald-700 bg-emerald-50 border-emerald-200'
  const koCls = 'text-red-700 bg-red-50 border-red-200'
  /** Campo obbligatorio ancora vuoto: bordo rosso, così si vede prima di premere Conferma. */
  const reqCls = (missing: boolean) => (missing ? inputCls.replace('border-slate-300', 'border-red-400 ring-2 ring-red-100') : inputCls)

  return (
    <div className="p-4 sm:p-6 max-w-xl mx-auto pb-28">
      {/* Account di negozio: la fotocamera si apre subito (un tocco in meno).
          Amministrazione: nessun "capture", cosi' il telefono propone anche la
          galleria e si puo' caricare la foto ricevuta dal negozio. */}
      <input ref={fileRef} type="file" accept="image/*" capture={isAdmin ? undefined : 'environment'} className="hidden" onChange={(e) => void onFiles(e.target.files)} />
      <PageHeader
        title="Chiusura cassa"
        subtitle={outlet ? outlet.name : undefined}
        actions={isAdmin && outlets.length > 1 ? (
          <select value={outletId} onChange={(e) => { const id = e.target.value; void conBozzaSalvata(() => setOutlet(id)) }} className="text-sm border border-slate-300 rounded-lg px-2 py-1.5">
            {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        ) : undefined}
      />

      {/* Giorno */}
      <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-2 py-2 mb-4">
        <button onClick={() => void conBozzaSalvata(() => setDate(addDaysIso(dateIso, -1)))} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Giorno precedente"><ChevronLeft size={20} /></button>
        <div className="text-center">
          <div className="font-semibold text-slate-900 capitalize">{formatDateIt(dateIso, true)}</div>
          {closing && (
            <div className={`text-xs mt-0.5 ${readOnly ? 'text-emerald-700' : 'text-amber-700'}`}>
              {readOnly ? <><Lock size={12} className="inline mr-1" />{CLOSING_STATUS_LABELS[closing.status as keyof typeof CLOSING_STATUS_LABELS]}</> : 'Bozza'}
            </div>
          )}
        </div>
        <button onClick={() => void conBozzaSalvata(() => setDate(addDaysIso(dateIso, 1)))} disabled={dateIso >= today} className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-30" aria-label="Giorno successivo"><ChevronRight size={20} /></button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-slate-500"><Loader2 className="inline animate-spin mr-2" size={18} />Caricamento…</div>
      ) : channels.length === 0 && !form.isClosedDay ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-sm">
          Per questo punto vendita non sono ancora configurati i canali di incasso (contanti, POS, …).
          {isAdmin ? (
            <button onClick={() => navigate(`/incassi-giornalieri?outlet=${outletId}&tab=canali`)} className="ml-1 underline font-medium">Configurali in Incassi giornalieri</button>
          ) : ' Chiedi a chi amministra il gestionale di configurarli.'}
        </div>
      ) : (
        <>
          {uploading && (
            <div className="mb-3 text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" />Caricamento foto…</div>
          )}

          {/* Negozio chiuso */}
          {(!readOnly || form.isClosedDay) && (
            <label className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3 mb-4 cursor-pointer">
              <input type="checkbox" checked={form.isClosedDay} disabled={!editable} onChange={(e) => update({ isClosedDay: e.target.checked })} className="w-5 h-5" />
              <span className="text-sm text-slate-700"><strong>Negozio chiuso</strong> in questo giorno (nessun incasso, foto non richieste)</span>
            </label>
          )}

          {!form.isClosedDay && (
            <>
              {/* 1. Totale + canali */}
              <section className="bg-white border border-slate-200 rounded-xl p-4 mb-4 space-y-4">
                <h2 className="font-semibold text-slate-900">1. Incassi del giorno</h2>
                <p className="text-xs text-slate-500 -mt-2">Una sola foto: lo scontrino di chiusura del registratore con accanto le chiusure dei POS, come negli esempi (<button type="button" onClick={() => setEsempioOpen(true)} className="text-blue-700 underline font-medium">Guarda un esempio</button>). È obbligatoria. Il gestionale legge totale, contanti e chiusure POS e li propone nei campi vuoti: controllali sempre con lo scontrino in mano.</p>
                <div>
                  <label className={labelCls}>Totale corrispettivi (dallo scontrino di chiusura)</label>
                  <input inputMode="decimal" value={form.total} disabled={!editable} onChange={(e) => update({ total: e.target.value })} placeholder="0,00" className={(totalHint != null || totalDiff != null) && !readOnly ? `${inputCls} border-red-400 ring-2 ring-red-100` : `${inputCls} border-blue-300 bg-blue-50/40`} />
                  <PhotoStrip t={{ target: 'totale' }} required />
                  {fotoChiusura != null && fotoChiusura.quante > 1 && photoTotal != null && (
                    <p className="mt-1.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                      <strong>{fotoChiusura.quante} chiusure del registratore nella stessa giornata</strong>: il corrispettivo è la loro somma, <strong>{formatEuro(photoTotal)}</strong>.
                    </p>
                  )}
                  {totalHint != null && !readOnly && (
                    <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 space-y-2">
                      <p className="text-sm text-amber-900">
                        <strong>Manca il totale.</strong> Dalla foto dello scontrino risulta <strong>{formatEuro(totalHint)}</strong>, qui invece c'è zero.
                      </p>
                      <button type="button" onClick={() => fixTotal(totalHint)}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold">
                        <Check size={14} />Scrivi {formatEuro(totalHint)}
                      </button>
                    </div>
                  )}
                  {totalDiff != null && !readOnly && (
                    <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 space-y-2">
                      <p className="text-sm text-amber-900">
                        <strong>Il totale non è quello della foto.</strong> Dallo scontrino di chiusura il corrispettivo (vendite meno annulli e resi) è <strong>{formatEuro(totalDiff)}</strong>, qui c'è {formatEuro(parseAmount(form.total))}.
                      </p>
                      {editable && (
                        <button type="button" onClick={() => fixTotal(totalDiff)}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold">
                          <Check size={14} />Scrivi {formatEuro(totalDiff)}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {/* Fatture: si sommano ai corrispettivi (totale incassato), non ai mezzi di pagamento */}
                {channels.filter((ch) => ch.kind === 'fattura').map((ch) => (
                  <div key={ch.id}>
                    <label className={labelCls}>+ {ch.label} <span className="text-xs text-slate-400 font-normal">(vendite con fattura, fuori dallo scontrino: quanto è stato pagato va anche nelle righe qui sotto, contanti o POS)</span></label>
                    <input inputMode="decimal" value={form.amounts[ch.id] ?? ''} disabled={!editable} onChange={(e) => updateAmount(ch.id, e.target.value)} placeholder="0,00" className={inputCls} />
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-sm">
                  <span>= Totale incassato</span>
                  <strong className="tabular-nums">{formatEuro(quad.totalCollected)}</strong>
                </div>
                <p ref={posRowsRef} className="text-xs font-semibold text-slate-700 pt-1">Come è stato incassato</p>
                {channels.filter((ch) => ch.kind !== 'fattura').map((ch) => (
                  <div key={ch.id}>
                    <label className={labelCls}>{ch.label}{!ch.counts_in_total && <span className="text-xs text-slate-400 ml-1">(fuori totale)</span>}</label>
                    <input inputMode="decimal" value={form.amounts[ch.id] ?? ''} disabled={!editable} onChange={(e) => updateAmount(ch.id, e.target.value)} placeholder="0,00" className={inputCls} />
                    {/* Le foto per canale non si scattano più: la cassiera fa una sola foto (scontrino RT + chiusure POS). Le foto 'canale' già caricate restano visibili. */}
                    {photosFor('canale', lineIds[ch.id]).length > 0 && <PhotoStrip t={{ target: 'canale', channelId: ch.id }} />}
                    {(photoPos.byChannel[ch.id]?.receipts.length ?? 0) > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        Dalla foto: {photoPos.byChannel[ch.id].receipts.map((x, i) => (
                          <span key={i}>{i > 0 && ' + '}{formatEuro(x.receipt.amount)}
                            {x.receipt.terminal_id && <span className="text-slate-400"> (TML {x.receipt.terminal_id}{x.reason === 'banca' || x.reason === 'terminale_simile' ? ', altro POS della stessa banca' : ''}{x.receipt.status === 'non_chiusa' ? ', NON chiuso' : ''})</span>}
                          </span>
                        ))}
                        {photoPos.byChannel[ch.id].receipts.length > 1 && <> = <strong>{formatEuro(photoPos.byChannel[ch.id].total)}</strong></>}
                      </p>
                    )}
                    {posMismatchOf(ch.id) != null && !readOnly && (
                      <p className="mt-1 text-xs text-red-700">
                        {posMismatchOf(ch.id)!.certain
                          ? <>{posMismatchOf(ch.id)!.typed === 0 ? 'Riga vuota' : 'Importo diverso'}: lo scontrino di questo POS nella foto dice <strong>{formatEuro(posMismatchOf(ch.id)!.photo)}</strong>. La riga deve essere uguale allo scontrino{photoPos.sicura ? ', altrimenti la chiusura non si conferma' : ''}.</>
                          : <>Nella foto ci sono scontrini POS per <strong>{formatEuro(posMismatchOf(ch.id)!.photo)}</strong> di cui non si riconosce il terminale, e nelle righe POS mancano: scrivili nella riga del POS che hai usato.</>}
                        {editable && posMismatchOf(ch.id)!.certain && <button type="button" onClick={() => fixPosRows([posMismatchOf(ch.id)!])} className="ml-2 underline font-semibold">Scrivi {formatEuro(posMismatchOf(ch.id)!.photo)}</button>}
                      </p>
                    )}
                  </div>
                ))}
                {quadFotoVisibile && quadFoto != null && !readOnly && (parseAmount(form.total) ?? 0) > 0 && (
                  <div className={`rounded-lg border px-3 py-2 space-y-2 ${quadFoto.tuttoTorna ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
                    <p className={`text-sm font-semibold ${quadFoto.tuttoTorna ? 'text-emerald-900' : 'text-amber-900'}`}>
                      {quadFoto.tuttoTorna ? 'I numeri tornano con la foto.' : 'Controllo con la foto: qualcosa non torna.'}
                    </p>
                    <table className="w-full text-sm tabular-nums">
                      <thead><tr className="text-xs text-slate-500"><th className="text-left font-normal">Voce</th><th className="text-right font-normal">Dalla foto</th><th className="text-right font-normal">Scritto</th><th></th></tr></thead>
                      <tbody>
                        {quadFoto.righe.map((r) => (
                          <tr key={r.voce} className={r.ok ? 'text-slate-700' : 'text-red-700 font-semibold'}>
                            <td>{r.voce === 'corrispettivo' ? (unreceiptedTyped > 0 ? 'Corrispettivo + vendita senza scontrino' : 'Corrispettivo') : r.voce === 'pos' ? 'POS (chiusure)' : 'Contanti (corrispettivo + fatture − POS)'}</td>
                            <td className="text-right">{r.foto == null ? '—' : formatEuro(r.foto)}</td>
                            <td className="text-right">{formatEuro(r.scritto)}</td>
                            <td className="text-right pl-2">{r.foto == null ? '' : r.ok ? '✓' : `${(r.differenza ?? 0) > 0 ? '+' : ''}${formatEuro(r.differenza)}`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {quadFoto.proposta != null && (
                      <>
                        <p className="text-sm text-amber-900">
                          <strong>Il POS è giusto, i contanti del registratore no.</strong> Il registratore divide i pagamenti contando
                          {quadFoto.proposta.annulli != null ? <> anche gli annulli ({formatEuro(quadFoto.proposta.annulli)}{quadFoto.proposta.storniPos != null ? <>, già stornati sul POS per {formatEuro(quadFoto.proposta.storniPos)}</> : null})</> : ' in modo diverso dal POS'}
                          {', oppure una carta è stata battuta come contanti. '}
                          I contanti veri sono il corrispettivo meno il POS: <strong>{formatEuro(quadFoto.proposta.cash)}</strong>, cioè {formatEuro(quadFoto.proposta.gap)} meno di quelli scritti. Dopo, ricontali: fondo e da versare devono tornare con questi.
                        </p>
                        {editable && cashChannelId && (
                          <button type="button" onClick={() => fixQuadFoto(quadFoto.proposta!)}
                            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold">
                            <Check size={14} />Scrivi totale {formatEuro(quadFoto.proposta.total)} e contanti {formatEuro(quadFoto.proposta.cash)}
                          </button>
                        )}
                      </>
                    )}
                    {unreceiptedTyped > 0 && (
                      <p className="text-sm text-slate-700">
                        Vendita senza scontrino fiscale segnata: <strong>{formatEuro(unreceiptedTyped)}</strong>. L'amministrazione la vede nel controllo serale e la regolarizza con lo studio.
                        {editable && <> <button type="button" onClick={unfixSenzaScontrino} className="text-blue-700 underline">Togli</button></>}
                      </p>
                    )}
                    {!quadFoto.tuttoTorna && quadFoto.proposta == null && (
                      <p className="text-sm text-amber-900">
                        {quad.cashDifference == null && quadFoto.righe[1].ok && !quadFoto.righe[0].ok
                          ? 'Il POS è giusto ma il totale non è il corrispettivo dello scontrino di chiusura. Conta il cassetto (punto del fondo e del da versare): dopo, il controllo ti dice se la differenza è nei contanti o in una vendita senza scontrino.'
                          : !quadFoto.righe[1].ok
                          ? 'Il POS scritto non è quello delle chiusure POS nella foto: controlla gli scontrini dei POS riga per riga.'
                          : !quadFoto.righe[0].ok
                            ? 'Il totale non è il corrispettivo dello scontrino di chiusura: controllalo con lo scontrino in mano.'
                            : 'I contanti non sono il corrispettivo meno il POS: controlla la riga Contanti e le fatture pagate in contanti.'}
                        {' Se non riesci a farla tornare, usa «Chiedi aiuto» in fondo alla pagina.'}
                      </p>
                    )}
                  </div>
                )}
                {openToday.length > 0 && !readOnly && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <strong>POS non chiuso.</strong> Lo scontrino {openToday.map((r) => r.terminal_id ? `del TML ${r.terminal_id}` : 'POS').join(', ')} riporta solo i totali, la chiusura non è riuscita ({formatEuro(openPosTotal(openToday))}).
                    Quelle vendite restano su oggi. Domattina, prima di vendere, chiudi quel POS: così si azzera e stasera la chiusura riporterà solo la giornata.
                  </div>
                )}
                {carryHint != null && !readOnly && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 space-y-2">
                    <p className="text-sm text-amber-900">
                      {carryHint.fromPreviousDay
                        ? <><strong>Il POS comprende anche ieri.</strong> Le righe POS superano il pagato elettronico del registratore ({formatEuro(photoPos.electronic)}) di <strong>{formatEuro(carryHint.excess)}</strong>, esattamente quanto il POS non chiuso del {prevOpenPos.date?.split('-').reverse().join('/')}. Quelle vendite sono già nella chiusura di quel giorno.</>
                        : <><strong>Le righe POS superano il registratore.</strong> Il pagato elettronico dello scontrino di chiusura è {formatEuro(photoPos.electronic)}, le righe POS fanno {formatEuro(carryHint.excess)} in più. Due casi: se un POS non ha chiuso un giorno prima, la differenza sono vendite di quel giorno e vanno tolte da qui; se invece oggi una cliente ha pagato col POS e il registratore non ha emesso lo scontrino, il POS è giusto e lo scontrino sarà nel corrispettivo di domani.</>}
                    </p>
                    {carryChannelId && (
                      <button type="button" onClick={() => fixCarry(carryHint)}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold">
                        <Check size={14} />Togli {formatEuro(carryHint.excess)} da {channels.find((c) => c.id === carryChannelId)?.label} e scrivilo in nota
                      </button>
                    )}
                    {!carryHint.fromPreviousDay && !bloccoSenzaScontrino && (
                      <button type="button" onClick={() => keepPending(carryHint)}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-600 text-amber-800 bg-white text-sm font-semibold sm:ml-2">
                        <Check size={14} />Lo scontrino si emette domani: lascia il POS e scrivilo in nota
                      </button>
                    )}
                  </div>
                )}
                {prevReceiptNote != null && !readOnly && (
                  <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 space-y-2">
                    <p className="text-sm text-emerald-900">
                      <strong>È lo scontrino di una chiusura precedente{prevReceiptDate ? ` (${prevReceiptDate.split('-').reverse().join('/')})` : ''}.</strong> Il corrispettivo supera i pagamenti di {formatEuro(prevReceipt)}, esattamente quanto quel giorno l'incassato superava il registratore: lo scontrino incassato allora è stato emesso oggi. Non c'è niente da correggere.
                    </p>
                    {!form.notes.includes(prevReceiptNote) && (
                      <button type="button" onClick={() => { setForm((f) => ({ ...f, notes: [f.notes.trim(), prevReceiptNote].filter(Boolean).join('\n') })); setDirty(true) }}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">
                        <Check size={14} />Scrivilo in nota
                      </button>
                    )}
                  </div>
                )}
                {invoiceFix != null && !readOnly && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 space-y-2">
                    <p className="text-sm text-amber-900">
                      <strong>La fattura non è nelle righe dei pagamenti.</strong> Il registratore non comprende la fattura, ma i soldi sono stati incassati: vanno aggiunti a come è stato pagato.
                      {' '}{[
                        ...Object.entries(invoiceFix.pos).map(([id, v]) => `${formatEuro(v)} a ${channels.find((c) => c.id === id)?.label ?? 'POS'} (dalla chiusura del POS nella foto)`),
                        ...(invoiceFix.cash > 0 ? [`${formatEuro(invoiceFix.cash)} ai contanti (è l'eccedenza contata in cassa)`] : []),
                      ].join(' e ')}.
                    </p>
                    {editable && (
                      <button type="button" onClick={fixInvoice}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold">
                        <Check size={14} />Aggiungi i pagamenti della fattura e scrivilo in nota
                      </button>
                    )}
                  </div>
                )}
                <div className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${quad.receiptsDifference === 0 ? okCls : koCls}`}>
                  <span>Somma mezzi di pagamento: <strong>{formatEuro(quad.channelsTotal)}</strong></span>
                  <span className="font-semibold">{quad.receiptsDifference === 0 ? <><Check size={16} className="inline" /> quadra</> : `differenza ${formatEuro(quad.receiptsDifference)}`}</span>
                </div>
              </section>

              {/* Scostamento rispetto all'obiettivo: solo per chi amministra (super advisor,
                  contabile), non per l'operatrice di cassa. Il giorno da solo dice poco
                  (fascia ±30 %), settimana e mese a oggi sono i numeri da guardare. */}
              {isAdmin && deviation && quad.totalCollected > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-4 mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="font-semibold text-slate-900 text-sm">Rispetto all'obiettivo</h2>
                    <span className="text-[11px] text-slate-500">obiettivo di oggi {formatEuro(deviation.giorno.target)}{deviation.dayType === 'fest' ? ' (festivo)' : ''}</span>
                  </div>
                  <div className="space-y-1.5">
                    {([['Oggi', deviation.giorno], ['Settimana a oggi', deviation.settimana], ['Mese a oggi', deviation.mese]] as Array<[string, DeviationLine]>).map(([label, l]) => (
                      <div key={label} className="flex items-center justify-between text-sm">
                        <span className="text-slate-600">{label} <span className="text-slate-400 text-xs">{formatEuro(l.actual)} su {formatEuro(l.target)}</span></span>
                        <span className={`font-semibold px-2 py-0.5 rounded-full text-xs ${l.band === 'sopra' ? 'bg-emerald-50 text-emerald-700' : l.band === 'sotto' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'}`}>
                          {l.band ? DEVIATION_LABELS[l.band] : '—'}{l.pct != null ? ` ${l.pct > 0 ? '+' : ''}${l.pct} %` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2">Il singolo giorno oscilla molto: conta soprattutto la settimana e il mese.</p>
                </section>
              )}

              {/* 2. Spese cassa e rimborsi */}
              <section className="bg-white border border-slate-200 rounded-xl p-4 mb-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">2. Spese cassa e rimborsi</h2>
                  <span className="text-sm text-slate-600 tabular-nums">{formatEuro(expensesTotal + refundsTotal)}</span>
                </div>
                {expenses.length === 0 && <p className="text-xs text-slate-500">Nessuna uscita pagata con i contanti del negozio.</p>}
                {expenses.map((e, i) => {
                  const isRefund = e.kind === 'rimborso_cliente'
                  const isInvoice = e.kind === 'pagamento_fattura'
                  const cornice = isRefund ? 'border-violet-200 bg-violet-50/30' : isInvoice ? 'border-amber-200 bg-amber-50/30' : 'border-slate-200'
                  const etichetta = isRefund ? 'bg-violet-100 text-violet-800' : isInvoice ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'
                  return (
                    <div key={e.id} className={`border rounded-xl p-3 space-y-2 ${cornice}`}>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 w-5">{i + 1}.</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${etichetta}`}>{EXPENSE_KIND_LABELS[e.kind]}</span>
                        <div className="flex-1" />
                        {editable && <button type="button" onClick={() => void removeExpense(e.id)} title="Togli la riga" className="p-2 text-red-600 rounded-lg hover:bg-red-50"><Trash2 size={18} /></button>}
                      </div>
                      <input inputMode="decimal" value={e.amount} disabled={!editable} onChange={(ev) => updateExpense(e.id, { amount: ev.target.value })} placeholder="0,00" className={inputCls} />
                      <input value={e.description} disabled={!editable} onChange={(ev) => updateExpense(e.id, { description: ev.target.value })}
                        placeholder={isRefund ? 'Motivo del rimborso (obbligatorio)' : isInvoice ? 'Fornitore e numero della fattura (obbligatorio)' : 'Descrizione (es. cancelleria)'}
                        className={`${textCls} ${(isRefund || isInvoice) && !e.description.trim() ? 'border-red-300' : ''}`} />
                      {isRefund
                        ? <p className="text-[11px] text-slate-500">Nessuna foto richiesta: basta la spiegazione.</p>
                        : <PhotoStrip t={{ target: 'spesa', expenseId: e.id }} />}
                      {isInvoice && <p className="text-[11px] text-amber-800">Fattura di un fornitore pagata con i contanti della cassa: i soldi escono dal cassetto, il costo resta quello della fattura e non viene contato due volte.</p>}
                    </div>
                  )
                })}
                {editable && (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => void addExpense('spesa')} className="flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"><Plus size={16} />Spesa cassa</button>
                    <button type="button" onClick={() => void addExpense('rimborso_cliente')} className="flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-violet-300 text-violet-800 text-sm font-medium hover:bg-violet-50"><Plus size={16} />Rimborso a cliente</button>
                    <button type="button" onClick={() => void addExpense('pagamento_fattura')} className="col-span-2 flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-amber-300 text-amber-900 text-sm font-medium hover:bg-amber-50"><Plus size={16} />Fattura pagata in contanti</button>
                  </div>
                )}
              </section>

              {/* 3. Versamento */}
              <section className="bg-white border border-slate-200 rounded-xl p-4 mb-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">3. Versamento in banca</h2>
                  {deposits.length > 0 && <span className="text-sm text-slate-600 tabular-nums">{formatEuro(depositTotals(deposits).total)}</span>}
                </div>
                {deposits.length === 0 ? (
                  <div>
                    <input inputMode="decimal" value={form.cashDeposit} disabled={!editable} onChange={(e) => update({ cashDeposit: e.target.value })} placeholder="0,00" className={inputCls} />
                    <input value={form.cashDepositNote} disabled={!editable} onChange={(e) => update({ cashDepositNote: e.target.value })} placeholder="Causale (es. ATM MPS)" className={`${textCls} mt-2`} />
                    <PhotoStrip t={{ target: 'versamento' }} hint={(parseAmount(form.cashDeposit) ?? 0) > 0} />
                  </div>
                ) : deposits.map((d, i) => {
                  const row = depositRows.find((r) => r.id === d.id)
                  const st = row && Number(row.amount) > 0 && readOnly ? row.bank_status : null
                  return (
                    <div key={d.id} className="border border-slate-200 rounded-xl p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">Cedolino {i + 1}</span>
                        {st && <span className={`text-[11px] ${bankStatusMark(st).cls}`}>{bankStatusMark(st).mark} {BANK_STATUS_LABELS[st as BankStatus] ?? st}</span>}
                        <div className="flex-1" />
                        {editable && deposits.length > 1 && <button type="button" onClick={() => void removeDeposit(d.id)} title="Togli questo cedolino" className="p-2 text-red-600 rounded-lg hover:bg-red-50"><Trash2 size={18} /></button>}
                      </div>
                      <input inputMode="decimal" value={d.amount} disabled={!editable} onChange={(e) => updateDeposit(d.id, { amount: e.target.value })} placeholder="0,00" className={inputCls} />
                      <input value={d.note} disabled={!editable} onChange={(e) => updateDeposit(d.id, { note: e.target.value })} placeholder="Causale (es. contanti fino al 30/10)" className={textCls} />
                      <PhotoStrip t={{ target: 'versamento', depositId: d.id }} hint={(parseAmount(d.amount) ?? 0) > 0} />
                    </div>
                  )
                })}
                {editable && depositsAvailable && !form.isClosedDay && (
                  <button type="button" onClick={() => void addDeposit()} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50">
                    <Plus size={16} />{deposits.length === 0 ? 'Ho un altro cedolino di versamento' : 'Aggiungi un altro cedolino'}
                  </button>
                )}
                {deposits.length > 0 && <p className="text-[11px] text-slate-500">Ogni cedolino si cerca in banca da solo. Il versamento della giornata è la somma.</p>}
              </section>

              {/* 4. Fondo cassa */}
              <section ref={fondoRef} className="bg-white border border-slate-200 rounded-xl p-4 mb-4 space-y-4">
                <h2 className="font-semibold text-slate-900">4. Fondo cassa contato stasera{!readOnly && <span className="ml-2 text-xs font-normal text-red-600">obbligatorio</span>}</h2>
                {prevFloat == null && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
                    <p className="text-xs text-slate-700">È la prima chiusura di questo punto vendita: il gestionale non sa quanto contante c'era in cassa stamattina. Compila la partenza una volta sola.</p>
                    <div>
                      <label className={labelCls}>Fondo cassa di ieri</label>
                      <input inputMode="decimal" value={form.cashFloatOpening} disabled={!editable} onChange={(e) => { setAllCashNow(''); update({ cashFloatOpening: e.target.value }) }} placeholder="0,00" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Contanti ancora da versare di ieri</label>
                      <input inputMode="decimal" value={form.cashPendingOpening} disabled={!editable} onChange={(e) => { setAllCashNow(''); update({ cashPendingOpening: e.target.value }) }} placeholder="0,00" className={inputCls} />
                      <p className="text-xs text-slate-600 mt-1">Incassi in contanti dei giorni scorsi non ancora portati in banca. Se non ce n'erano, lascia 0.</p>
                    </div>
                    <div>
                      <label className={labelCls}>Oppure: contanti in cassa adesso, tutti (fondo + da versare + incassi di oggi)</label>
                      <input inputMode="decimal" value={allCashNow} disabled={!editable} onChange={(e) => setAllCashNow(e.target.value)} placeholder="0,00" className={inputCls} />
                      <p className="text-xs text-slate-600 mt-1">
                        Se non sai i due valori qui sopra, conta tutto il contante nel cassetto prima del versamento e scrivilo: la partenza la ricava il gestionale togliendo gli incassi in contanti di oggi e rimettendo spese e rimborsi.
                        {derivedOpening != null && <> <strong>Partenza ricavata: {formatEuro(derivedOpening)}</strong>.</>}
                      </p>
                    </div>
                  </div>
                )}
                <div>
                  <label className={labelCls}>Fondo cassa contato stasera</label>
                  <input inputMode="decimal" value={form.cashFloatDeclared} disabled={!editable} onChange={(e) => update({ cashFloatDeclared: e.target.value })} onFocus={() => setFondoAttivo(true)} onBlur={() => setFondoAttivo(false)} placeholder="0,00" className={reqCls(missesFondo && !readOnly)} />
                  <p className="text-xs text-slate-500 mt-1">Il fondo fisso che resta in cassa per domani, senza gli incassi da versare.</p>
                  {missesFondo && !readOnly && <p className="text-xs text-red-600 mt-1">Conta il fondo e scrivilo: senza questo numero non puoi confermare la chiusura.</p>}
                </div>
                {floatHint != null && !fondoAttivo && !readOnly && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
                    <p className="text-sm text-amber-900">
                      <strong>Controlla il fondo cassa.</strong> Qui il fondo è sempre {formatEuro(floatHint.usual)}, e stasera hai scritto {formatEuro(floatHint.scritto)}.
                      {floatHint.piuAlto
                        ? ' Controlla di non aver messo nel punto 4 i contanti da versare, che vanno nel punto 5.'
                        : ' Controlla di aver contato tutto il fondo che resta in cassa per domani.'}
                      {' '}Se il fondo è cambiato davvero va bene così: conferma pure.
                    </p>
                  </div>
                )}
              </section>

              {/* 5. Contanti da versare */}
              <section ref={daVersareRef} className="bg-white border border-slate-200 rounded-xl p-4 mb-4 space-y-3">
                <h2 className="font-semibold text-slate-900">5. Contanti ancora da versare, contati stasera{!readOnly && <span className="ml-2 text-xs font-normal text-red-600">obbligatorio</span>}</h2>
                <div>
                  <input inputMode="decimal" value={form.cashPendingDeclared} disabled={!editable || noPendingCash} onChange={(e) => update({ cashPendingDeclared: e.target.value })} placeholder="0,00" className={reqCls(missesDaVersare && !readOnly)} />
                  <p className="text-xs text-slate-500 mt-1">Gli incassi in contanti (di oggi e dei giorni scorsi) che aspettano il prossimo versamento. Dopo un versamento, qui resta solo quello che non hai portato in banca.</p>
                  {missesDaVersare && !readOnly && <p className="text-xs text-red-600 mt-1">Scrivi quanto c'è da versare, oppure spunta la casella qui sotto se in cassa non c'è altro oltre al fondo.</p>}
                </div>
                {!readOnly && (
                  <label className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 cursor-pointer hover:bg-slate-50">
                    <input type="checkbox" checked={noPendingCash} disabled={!editable}
                      onChange={(e) => update({ cashPendingDeclared: e.target.checked ? formatAmount(0) : '' })} className="mt-0.5 w-5 h-5" />
                    <span className="text-sm text-slate-800">
                      <span className="font-medium">Oggi in cassa non c'è altro oltre al fondo</span>
                      <span className="block text-xs text-slate-600 mt-0.5">Nessun contante da versare: il punto 5 vale 0,00 € e la chiusura si può confermare.</span>
                    </span>
                  </label>
                )}
                {pendingHint != null && !readOnly && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 space-y-2">
                    <p className="text-sm text-amber-900">
                      <strong>Controlla il punto 5.</strong> Hai scritto {formatEuro(parseAmount(form.cashPendingDeclared))}, che è il contante <em>atteso in tutta la cassa</em> (fondo compreso).
                      I contanti ancora da versare, tolto il fondo di {formatEuro(parseAmount(form.cashFloatDeclared))}, sono <strong>{formatEuro(pendingHint)}</strong>.
                    </p>
                    <button type="button" onClick={() => fixPending(pendingHint)}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold">
                      <Check size={14} />Scrivi {formatEuro(pendingHint)}
                    </button>
                  </div>
                )}
                {quad.cashFloatExpected != null ? (
                  <div className={`rounded-lg border px-3 py-2 text-sm space-y-1 ${quad.cashDifference === 0 ? okCls : quad.cashDifference == null ? 'text-slate-600 bg-slate-50 border-slate-200' : koCls}`}>
                    <div className="flex items-center justify-between">
                      <span>Contante atteso in cassa: <strong>{formatEuro(quad.cashFloatExpected)}</strong></span>
                      <span className="font-semibold">
                        {quad.cashDifference == null ? 'conta il fondo' : quad.cashDifference === 0 ? <><Check size={16} className="inline" /> quadra</> : `${quad.cashDifference > 0 ? 'eccedenza' : 'ammanco'} ${formatEuro(Math.abs(quad.cashDifference))}`}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-80">
                      {formatEuro(prevFloat ?? parseAmount(form.cashFloatOpening))} fondo di ieri + {formatEuro(prevFloat == null ? (parseAmount(form.cashPendingOpening) ?? 0) : prevPending)} da versare di ieri + {formatEuro(quad.cashLine)} contanti di oggi − {formatEuro(expensesTotal + refundsTotal)} spese e rimborsi − {formatEuro(parseAmount(form.cashDeposit) ?? 0)} versamento
                      {quad.cashDeclaredTotal != null && <> · contato {formatEuro(quad.cashDeclaredTotal)} (fondo + da versare)</>}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Il contante atteso si calcola dopo aver scritto la partenza (fondo e da versare di ieri).</p>
                )}
                {cancelHint != null && !readOnly && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 space-y-2">
                    <p className="text-sm text-amber-900">
                      <strong>Non è un ammanco, è un annullo.</strong> Dalla foto dello scontrino risultano {formatEuro(cancelHint.annulli)} di annulli e in cassa manca la stessa cifra:
                      lo scontrino annullato era in contanti, quindi quei soldi non sono entrati. Il totale del punto 1 diventa <strong>{formatEuro(cancelHint.total)}</strong> e i contanti <strong>{formatEuro(cancelHint.cash)}</strong>.
                    </p>
                    <button type="button" onClick={() => fixCancelled(cancelHint)}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold">
                      <Check size={14} />Togli l'annullo
                    </button>
                  </div>
                )}
              </section>
            </>
          )}

          {/* 4. Chi chiude + note */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 mb-4 space-y-3">
            <div>
              <label className={labelCls}>Chi ha fatto la chiusura</label>
              <input value={form.closedByName} disabled={!editable} onChange={(e) => update({ closedByName: e.target.value })} placeholder="Nome" className={textCls} />
            </div>
            <div>
              <label className={labelCls}>Note {needsNote && !readOnly && <span className="text-red-600">(obbligatorie: la giornata non quadra)</span>}</label>
              <textarea value={form.notes} disabled={!editable} onChange={(e) => update({ notes: e.target.value })} rows={2} placeholder="Spiega eventuali differenze" className={textCls} />
            </div>
            {closing?.reopen_reason && closing.status === 'bozza' && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Riaperta: {closing.reopen_reason}</div>
            )}
            {readOnly && photosFor('altro').length > 0 && <PhotoStrip t={{ target: 'altro' }} hint={false} />}
          </section>

          {/* Chiusa con i conti che non tornano: resta in rosso con il nome */}
          {!form.isClosedDay && form.notes.includes(CHIUSURA_FORZATA_PREFISSO) && (
            <div className="rounded-xl border-2 border-red-700 bg-red-50 px-4 py-3 mb-4 text-sm text-red-900">
              <strong>Chiusura con soldi incassati senza scontrino fiscale.</strong>{' '}
              {form.notes.split('\n').find((r) => r.includes(CHIUSURA_FORZATA_PREFISSO))}
            </div>
          )}

          {/* Incassato senza scontrino fiscale: blocco della conferma (Patrizio, 22/12/2026) */}
          {bloccoSenzaScontrino && senzaScontrino != null && editable && !form.isClosedDay && (
            <section id="blocco-senza-scontrino" className="rounded-xl border-2 border-red-600 bg-white p-4 mb-4 space-y-3">
              <h2 className="text-base font-bold text-red-800">Non puoi ancora confermare: il registratore non torna con i soldi incassati</h2>
              <p className="text-sm text-slate-800">
                Hai incassato <strong>{formatEuro(senzaScontrino)}</strong> in più di quello che dice lo scontrino di chiusura. Quello che conta è lo <strong>scontrino fiscale</strong>, non il programma di cassa: ogni euro incassato deve avere il suo scontrino.
              </p>
              <table className="w-full text-sm">
                <tbody>
                  <tr className="border-b border-slate-200"><td className="py-1.5">Corrispettivo dello scontrino di chiusura (dalla foto{fotoChiusura && fotoChiusura.quante > 1 ? `, somma di ${fotoChiusura.quante} chiusure` : ''})</td><td className="py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">{formatEuro(photoTotal)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="py-1.5">POS e altri pagamenti scritti</td><td className="py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">{formatEuro(Math.round((quad.channelsTotal - quad.cashLine) * 100) / 100)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="py-1.5">Contanti incassati{cassetto !== 0 ? ' (come dice il cassetto)' : ''}</td><td className="py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">{formatEuro(Math.round((quad.cashLine + cassetto) * 100) / 100)}</td></tr>
                  {quad.invoicesTotal > 0 && <tr className="border-b border-slate-200"><td className="py-1.5">Meno le fatture (non sono scontrini)</td><td className="py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">−{formatEuro(quad.invoicesTotal)}</td></tr>}
                  <tr className="bg-red-50 text-red-800 font-bold"><td className="py-1.5 px-1">Incassato senza scontrino</td><td className="py-1.5 px-1 text-right tabular-nums whitespace-nowrap">{formatEuro(senzaScontrino)}</td></tr>
                </tbody>
              </table>
              <div className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-2">
                <p className="text-sm font-semibold text-orange-900 mb-1">Cosa fare adesso</p>
                <ol className="list-decimal ml-5 text-sm text-slate-800 space-y-1">
                  {cassetto > 0 && <li><strong>Prima ricontrolla il cassetto</strong>: nel conteggio ci sono {formatEuro(cassetto)} di contanti in più. Controlla fondo cassa, contanti da versare e versamento scritto: se un numero è sbagliato, correggilo e il blocco si toglie da solo.</li>}
                  <li>Cerca fra gli scontrini di oggi una vendita da <strong>{formatEuro(senzaScontrino)}</strong>, o più vendite che fanno questa cifra (spesso pagate con carta o Bancomat).</li>
                  <li>Se lo scontrino è uscito, controlla di aver fotografato la chiusura giusta e rifai la foto.</li>
                  <li>Se lo scontrino <strong>non è uscito</strong>, battilo adesso, <strong>anche se hai già fatto la chiusura del registratore</strong>: riapri il registratore, batti lo scontrino che manca per lo stesso importo e fai una seconda chiusura.</li>
                  <li>Fotografa <strong>tutte e due</strong> le chiusure, la prima e la seconda: il gestionale le somma e ricontrolla.</li>
                </ol>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => takePhoto({ target: 'totale' })} disabled={uploading}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:opacity-60">
                  <Camera size={16} />Fotografa la seconda chiusura
                </button>
              </div>
              {!forzaOk && photoTotal != null && senzaScontrino - Math.max(cassetto, 0) > photoTotal && (
                <p className="text-sm text-red-900 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  L'incassato senza scontrino supera il corrispettivo letto dalla foto: la foto non è la chiusura completa del registratore. Rifai la foto della prima chiusura (e della seconda, se l'hai fatta).
                </p>
              )}
              {forzaOk && <div className="border-t border-dashed border-slate-300 pt-3">
                <div className="rounded-lg border-2 border-red-900 bg-red-50 px-3 py-3 space-y-2">
                  <p className="text-sm font-bold uppercase tracking-wide text-red-900">Ultima possibilità: chiudere senza che i conti tornino</p>
                  <ul className="list-disc ml-5 text-sm text-slate-800 space-y-1">
                    <li>Usala <strong>solo</strong> se hai già provato tutti i passi qui sopra e lo scontrino stasera non si può proprio battere (carta finita, registratore guasto).</li>
                    <li>Chiudendo così dichiari che in cassa ci sono <strong>{formatEuro(senzaScontrino)} incassati senza scontrino fiscale</strong>: è un'irregolarità che può costare una sanzione all'azienda.</li>
                    <li>Il totale resta quello del registratore. Se lo scontrino lo batti domani, la chiusura di quel giorno lo riconosce da sola.</li>
                    <li>La chiusura resta <strong>segnata in rosso con il tuo nome</strong> e il motivo, e l'amministrazione riceve subito una mail.</li>
                  </ul>
                  <label className="flex items-start gap-2 text-sm text-slate-800 cursor-pointer">
                    <input type="checkbox" checked={forzaSpunta} onChange={(e) => setForzaSpunta(e.target.checked)} className="mt-0.5 w-4 h-4 accent-red-800" />
                    <span>Ho provato tutti i passi e i conti non tornano.</span>
                  </label>
                  <textarea value={forzaMotivo} onChange={(e) => setForzaMotivo(e.target.value)} rows={2} maxLength={300}
                    placeholder="Scrivi perché non è stato possibile battere lo scontrino (obbligatorio)" className={textCls} />
                  <button type="button" onClick={chiudiForzata}
                    disabled={!forzaSpunta || forzaMotivo.trim().length < MOTIVO_MINIMO || saving || uploading}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border-2 border-red-900 text-red-900 bg-white text-sm font-semibold disabled:opacity-50">
                    Chiudi ugualmente
                  </button>
                </div>
              </div>}
            </section>
          )}

          {/* Chiedi aiuto: prima di lasciare la chiusura in bozza (Valdichiana, 20/12/2026) */}
          {canWrite && !readOnly && !form.isClosedDay && !bloccoSenzaScontrino && (
            <div className={`rounded-xl border px-4 py-3 mb-4 flex flex-wrap items-center gap-3 ${needsNote || (quadFotoVisibile && quadFoto != null && !quadFoto.tuttoTorna) ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
              <p className="text-sm text-slate-700 flex-1 min-w-[12rem]">Non riesci a far tornare i conti? Non lasciare la chiusura a metà: l'amministrazione riceve subito i numeri e la foto e ti aiuta.</p>
              <button type="button" onClick={() => setHelpOpen(true)} disabled={saving || helpSending || helpRecent}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-600 text-amber-800 bg-white text-sm font-semibold disabled:opacity-60">
                <MessageSquareWarning size={16} />{helpRecent ? 'Richiesta inviata' : 'Chiedi aiuto'}
              </button>
            </div>
          )}

          {/* Azioni */}
          {/* Su telefono la barra sta sopra la bottom nav; il padding a destra lascia
              libero il pulsante "?" dell'aiuto (fixed bottom-20 right-4), che altrimenti
              copre "Conferma chiusura". */}
          {canWrite && (
            <div className="fixed bottom-14 md:bottom-0 left-0 right-0 md:static bg-white/95 backdrop-blur border-t md:border-0 border-slate-200 p-3 pr-20 md:p-0 z-30">
              <div className="max-w-xl mx-auto flex gap-2">
                {readOnly ? (
                  isAdmin ? (
                    <button onClick={() => setReopenOpen(true)} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border border-amber-300 text-amber-800 bg-amber-50 font-semibold"><Unlock size={18} />Riapri la chiusura</button>
                  ) : (
                    <button onClick={() => setReopenOpen(true)} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border border-slate-300 text-slate-700 bg-white font-semibold"><MessageSquareWarning size={18} />Chiedi riapertura</button>
                  )
                ) : (
                  <>
                    <button onClick={() => void saveDraft()} disabled={saving} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border border-slate-300 text-slate-700 bg-white font-semibold disabled:opacity-60">
                      {saving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}Salva bozza{dirty && ' •'}
                    </button>
                    <button onClick={() => void confirm()} disabled={saving || uploading || bloccoSenzaScontrino} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60">
                      <Check size={18} />Conferma chiusura
                    </button>
                  </>
                )}
                {isSuper && closing && (
                  <button onClick={() => setDeleteOpen(true)} title="Cancella la giornata per reinserirla da zero (solo super advisor)"
                    className="flex items-center justify-center gap-1 px-3 py-3 rounded-xl border border-red-300 text-red-700 bg-white font-semibold">
                    <Trash2 size={18} /><span className="hidden sm:inline">Cancella giornata</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Calendario del mese */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 mt-4">
        <h2 className="font-semibold text-slate-900 flex items-center gap-2 mb-3"><CalendarDays size={18} className="text-blue-600" />{MESI_IT[cm - 1]} {cy}</h2>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-400 mb-1">
          {['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((d, i) => <div key={i}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: firstDow }).map((_, i) => <div key={`pad${i}`} />)}
          {days.map((d) => {
            const st = monthStatus[d]
            const isFuture = d > today
            const isSel = d === dateIso
            const cls = isFuture ? 'bg-slate-50 text-slate-300'
              : st === 'confermata' || st === 'verificata' ? 'bg-emerald-500 text-white'
              : st === 'chiuso' ? 'bg-slate-300 text-white'
              : st === 'bozza' ? 'bg-amber-400 text-white'
              : d === today ? 'border-2 border-dashed border-slate-400 text-slate-700'
              : 'bg-red-100 text-red-700'
            return (
              <button key={d} disabled={isFuture} onClick={() => void conBozzaSalvata(() => setDate(d))} title={d}
                className={`h-9 rounded-md text-sm font-medium ${cls} ${isSel ? 'ring-2 ring-blue-600 ring-offset-1' : ''} disabled:cursor-default`}>
                {Number(d.slice(-2))}
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap gap-3 mt-3 text-[11px] text-slate-500">
          <span><i className="inline-block w-3 h-3 rounded bg-emerald-500 mr-1 align-middle" />confermata</span>
          <span><i className="inline-block w-3 h-3 rounded bg-amber-400 mr-1 align-middle" />bozza</span>
          <span><i className="inline-block w-3 h-3 rounded bg-red-100 mr-1 align-middle" />mancante</span>
          <span><i className="inline-block w-3 h-3 rounded bg-slate-300 mr-1 align-middle" />negozio chiuso</span>
        </div>
      </section>

      {isAdmin && (
        <div className="mt-4 text-center">
          <button onClick={() => navigate(`/incassi-giornalieri?outlet=${outletId}&date=${dateIso}`)} className="text-sm text-blue-600 underline inline-flex items-center gap-1"><Store size={14} />Vai agli incassi giornalieri</button>
        </div>
      )}

      {/* Punto 1 a zero mentre la foto dice un'altra cifra: avviso al centro prima di confermare */}
      <Modal open={totalWarn != null} onClose={() => setTotalWarn(null)} title="Manca il totale del giorno">
        <p className="text-sm text-slate-700 mb-3">
          Nel punto 1 il totale corrispettivi è <strong>0,00 €</strong>, ma dalla foto dello scontrino di chiusura risulta <strong>{formatEuro(totalWarn)}</strong>.
        </p>
        <p className="text-sm text-slate-600 mb-4">
          Senza questo numero la giornata non entra negli incassi del mese e la cassa risulta non quadrare. Scrivere i numeri nelle note non basta: vanno nei campi.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => { setTotalAccepted(true); setTotalWarn(null); void confirm(false, false, true) }}
            className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">Oggi è davvero 0,00 €</button>
          <button onClick={() => totalWarn != null && fixTotal(totalWarn)}
            className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
            <Check size={16} />Scrivi {formatEuro(totalWarn)}
          </button>
        </div>
      </Modal>

      {/* Punto 5 che sembra il contante atteso: avviso al centro prima di confermare */}
      <Modal open={pendingWarn != null} onClose={() => setPendingWarn(null)} title="Controlla i contanti da versare">
        <p className="text-sm text-slate-700 mb-3">
          Nel punto 5 hai scritto <strong>{formatEuro(parseAmount(form.cashPendingDeclared))}</strong>, che è il contante atteso in tutta la cassa, fondo compreso.
          I contanti che restano da versare, tolto il fondo di {formatEuro(parseAmount(form.cashFloatDeclared))}, sono <strong>{formatEuro(pendingWarn)}</strong>.
        </p>
        <p className="text-sm text-slate-600 mb-4">Se in cassa hai contato davvero quella cifra lascia pure com'è: il contante lo vedi solo tu.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => { setPendingAccepted(true); setPendingWarn(null); void confirm(false, true, true, cancelAccepted || cancelHint == null) }}
            className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">Ho contato così, conferma</button>
          <button onClick={() => pendingWarn != null && fixPending(pendingWarn)}
            className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
            <Check size={16} />Correggi in {formatEuro(pendingWarn)}
          </button>
        </div>
      </Modal>

      {/* Chiedi aiuto all'amministrazione */}
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Chiedi aiuto all'amministrazione">
        <p className="text-sm text-slate-700 mb-3">
          La chiusura si salva in bozza e l'amministrazione riceve subito per mail i numeri che hai scritto, quelli letti dalla foto e la tua domanda. Resta in negozio finché non ti rispondono, poi conferma la chiusura.
        </p>
        <textarea value={helpText} onChange={(e) => setHelpText(e.target.value)} rows={3} maxLength={500}
          placeholder="Cosa non ti torna? (es. il totale della foto è diverso dal mio)" className={textCls} />
        <div className="flex flex-wrap justify-end gap-2 mt-3">
          <button onClick={() => setHelpOpen(false)} className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">Annulla</button>
          <button onClick={() => void requestHelp()} disabled={helpSending}
            className="px-4 py-3 text-sm rounded-xl bg-amber-600 text-white font-semibold inline-flex items-center gap-2 disabled:opacity-60">
            {helpSending ? <Loader2 className="animate-spin" size={16} /> : <MessageSquareWarning size={16} />}Invia la richiesta
          </button>
        </div>
      </Modal>

      {/* Totale diverso dal corrispettivo della foto: avviso al centro prima di confermare */}
      <Modal open={diffWarn != null} onClose={() => setDiffWarn(null)} title="Il totale non è quello della foto">
        <p className="text-sm text-slate-700 mb-3">
          Nel punto 1 hai scritto <strong>{formatEuro(parseAmount(form.total))}</strong>, ma dallo scontrino di chiusura il corrispettivo (vendite meno annulli e resi) è <strong>{formatEuro(diffWarn)}</strong>.
        </p>
        <p className="text-sm text-slate-600 mb-4">
          Controlla con lo scontrino in mano. La lettura della foto può sbagliare: se il tuo numero è giusto, confermalo.
        </p>
        {quadFotoVisibile && quadFoto?.proposta != null && (
          <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 mb-4">
            Il POS scritto è quello della foto: con il corrispettivo giusto i contanti diventano <strong>{formatEuro(quadFoto.proposta.cash)}</strong>. Il pulsante qui sotto scrive tutti e due.
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => { setDiffAccepted(true); setDiffWarn(null); void confirm(false, false, true, false, false, true) }}
            className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">Il mio numero è giusto</button>
          {quadFotoVisibile && quadFoto?.proposta != null && cashChannelId ? (
            <button onClick={() => fixQuadFoto(quadFoto.proposta!)}
              className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
              <Check size={16} />Scrivi {formatEuro(quadFoto.proposta.total)} e contanti {formatEuro(quadFoto.proposta.cash)}
            </button>
          ) : (
            <button onClick={() => diffWarn != null && fixTotal(diffWarn)}
              className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
              <Check size={16} />Scrivi {formatEuro(diffWarn)}
            </button>
          )}
        </div>
      </Modal>

      {/* Annullo in contanti: l'ammanco è esattamente pari agli annulli della foto */}
      <Modal open={cancelWarn != null} onClose={() => setCancelWarn(null)} title="C'è un annullo da togliere">
        <p className="text-sm text-slate-700 mb-3">
          Dalla foto dello scontrino di chiusura risultano <strong>{formatEuro(cancelWarn?.annulli)}</strong> di annulli, e in cassa manca esattamente la stessa cifra.
          Succede quando lo scontrino annullato era in contanti: quei soldi non sono entrati, ma nei totali del registratore ci sono ancora.
        </p>
        <p className="text-sm text-slate-600 mb-4">
          Scrivendo il totale e i contanti al netto, <strong>{formatEuro(cancelWarn?.total)}</strong> e <strong>{formatEuro(cancelWarn?.cash)}</strong>, la cassa torna da sé. Spiega poi in nota com'è andata (reso, buono al cliente, vendita annullata).
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => { setCancelAccepted(true); setCancelWarn(null); void confirm(false, true, true, true) }}
            className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">I contanti sono giusti, conferma</button>
          <button onClick={() => cancelWarn != null && fixCancelled(cancelWarn)}
            className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
            <Check size={16} />Togli l'annullo
          </button>
        </div>
      </Modal>

      {/* Righe POS diverse dallo scontrino della foto: blocca (Patrizio, 21/12/2026) */}
      <Modal open={posWarn != null} onClose={() => setPosWarn(null)} title="Le righe POS non sono uguali agli scontrini">
        <p className="text-sm text-slate-700 mb-3">
          Nella foto ci sono le chiusure di questi POS. Ogni riga POS deve avere lo stesso importo dello scontrino del suo terminale: scriverlo solo nella nota non basta, perché il gestionale non lo conta.
        </p>
        <ul className="space-y-2 mb-4">
          {(posWarn ?? []).map((m) => (
            <li key={m.channelId} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm">
              {m.certain
                ? <><strong>{channels.find((c) => c.id === m.channelId)?.label ?? 'POS'}</strong>: scontrino {formatEuro(m.photo)}, nella riga {m.typed === 0 ? 'niente' : formatEuro(m.typed)}</>
                : <><strong>POS senza terminale riconosciuto</strong>: scontrini per {formatEuro(m.photo)}, nelle righe POS {formatEuro(m.typed)}. Scrivili nella riga del POS che hai usato.</>}
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-500 mb-4">Se lo scontrino comprende vendite di un altro giorno (POS non chiuso), usa «Togli dal POS» nel riquadro giallo dei POS. Se la foto è stata letta male, rifai la foto o tocca «riprova» sotto la foto; se non basta, chiedi all'amministrazione.</p>
        <div className="flex flex-wrap justify-end gap-2">
          {isAdmin && (
            <button onClick={() => { posOverride.current = true; setPosWarn(null); void confirm() }}
              className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">Conferma lo stesso (amministrazione)</button>
          )}
          <button onClick={() => { setPosWarn(null); posRowsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}
            className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">Portami alle righe POS</button>
          {editable && (posWarn ?? []).some((m) => m.certain) && (
            <button onClick={() => fixPosRows(posWarn ?? [])}
              className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
              <Check size={16} />Scrivi gli importi degli scontrini
            </button>
          )}
        </div>
      </Modal>

      {/* POS che comprende vendite di un giorno precedente non chiuso */}
      <Modal open={carryWarn != null} onClose={() => setCarryWarn(null)} title="Il POS comprende un altro giorno?">
        <p className="text-sm text-slate-700 mb-3">
          Le righe POS fanno <strong>{formatEuro(carryWarn?.excess)}</strong> in più del pagato elettronico stampato dal registratore ({formatEuro(photoPos.electronic)}).
          {carryWarn?.fromPreviousDay
            ? <> È esattamente quanto il POS non chiuso del {prevOpenPos.date?.split('-').reverse().join('/')}: quelle vendite sono già contate in quel giorno.</>
            : <> Succede quando un POS non ha chiuso il giorno prima (il suo scontrino di oggi comprende anche quelle vendite), oppure quando oggi una cliente ha pagato col POS ma il registratore non ha emesso lo scontrino, che si emetterà domani.</>}
        </p>
        <p className="text-sm text-slate-600 mb-4">Se i POS di oggi sono davvero questi, conferma pure e spiega in nota.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => { setCarryAccepted(true); setCarryWarn(null); void confirm(false, true, true, true, true) }}
            className="px-4 py-3 text-sm rounded-xl border border-slate-300 text-slate-700 font-medium">I POS sono giusti, conferma</button>
          {carryWarn != null && !carryWarn.fromPreviousDay && (
            <button onClick={() => keepPending(carryWarn)}
              className="px-4 py-3 text-sm rounded-xl border border-amber-600 text-amber-800 font-semibold">Lo scontrino si emette domani</button>
          )}
          {carryChannelId && (
            <button onClick={() => carryWarn != null && fixCarry(carryWarn)}
              className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
              <Check size={16} />Togli {formatEuro(carryWarn?.excess)} dal POS
            </button>
          )}
        </div>
      </Modal>

      {/* Dati obbligatori mancanti: avviso al centro, con il salto al punto da compilare */}
      <Modal open={blockers != null} onClose={() => setBlockers(null)} title="Manca un dato per chiudere">
        <p className="text-sm text-slate-600 mb-3">
          Prima di confermare servono questi numeri: puoi contarli solo tu che sei in negozio. Senza, la giornata non quadra e domani sera il gestionale non sa da quanto contante ripartire.
        </p>
        <ul className="space-y-2 mb-4">
          {(blockers ?? []).map((b) => (
            <li key={b.field} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-sm font-semibold text-slate-900">{b.title}</p>
              <p className="text-sm text-slate-700 mt-0.5">{b.what}</p>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <button onClick={() => goToBlock((blockers ?? [])[0]?.field ?? 'fondo')}
            className="px-4 py-3 text-sm rounded-xl bg-emerald-600 text-white font-semibold inline-flex items-center gap-2">
            <ChevronRight size={16} />Portami al {(blockers ?? [])[0]?.field === 'da_versare' ? 'punto 5' : 'punto 4'}
          </button>
        </div>
      </Modal>

      {/* Esempio della foto unica: il file è quello della guida passo passo (public/guide/chiusura-cassa-negozio/) */}
      <Modal open={esempioOpen} onClose={() => setEsempioOpen(false)} title="Esempio di foto giusta">
        <img src={ESEMPIO_FOTO} alt="Scontrino di chiusura del registratore con accanto le chiusure dei POS" className="w-full rounded-lg border border-slate-200" />
        <p className="text-sm text-slate-600 mt-3">Scontrino di chiusura e chiusure di tutti i POS insieme, dritti e ben illuminati: si devono leggere i totali.</p>
      </Modal>

      {/* Avviso foto facoltative mancanti */}
      <Modal open={missingPhotos != null} onClose={() => setMissingPhotos(null)} title="Mancano alcune foto">
        <p className="text-sm text-slate-600 mb-2">Puoi confermare lo stesso, ma senza queste foto potrà esserti chiesto un chiarimento:</p>
        <ul className="text-sm text-slate-800 list-disc pl-5 mb-4 space-y-1">
          {(missingPhotos ?? []).map((m) => <li key={m}>{m}</li>)}
        </ul>
        <div className="flex justify-end gap-2">
          <button onClick={() => setMissingPhotos(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg inline-flex items-center gap-1"><Camera size={14} />Torna a fotografare</button>
          <button onClick={() => void confirm(true, true, true)} className="px-4 py-2 text-sm rounded-lg bg-emerald-600 text-white font-medium inline-flex items-center gap-1"><Check size={14} />Conferma comunque</button>
        </div>
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Cancella la giornata">
        <p className="text-sm text-slate-700">
          Cancelli la chiusura di <strong>{outlet?.name}</strong> del <strong>{formatDateIt(dateIso)}</strong>: importi, spese, rimborsi, foto e il ricavo
          giornaliero proiettato. La giornata torna vuota e va reinserita da zero. L'operazione resta tracciata tra le notifiche.
        </p>
        <input value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="Motivo (facoltativo, es. dati di prova)" className={`${textCls} mt-3`} />
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={() => setDeleteOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Annulla</button>
          <button onClick={() => void deleteDay()} disabled={deleting} className="px-4 py-2 text-sm rounded-lg bg-red-600 text-white font-medium inline-flex items-center gap-1 disabled:opacity-60">
            {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}Cancella davvero
          </button>
        </div>
      </Modal>

      <Modal open={reopenOpen} onClose={() => setReopenOpen(false)} title={isAdmin ? 'Riapri la chiusura' : 'Chiedi la riapertura'}>
        <p className="text-sm text-slate-600 mb-3">
          {isAdmin
            ? 'La chiusura torna in bozza e potrà essere corretta. Il motivo resta registrato.'
            : 'Chi amministra il gestionale riceverà un avviso e potrà riaprire la giornata. Indica il motivo.'}
        </p>
        <textarea value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} rows={3} placeholder="Motivo" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <div className="flex justify-end gap-2 mt-3">
          <button onClick={() => setReopenOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Annulla</button>
          <button onClick={() => void (isAdmin ? reopen() : requestReopen())} className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-medium inline-flex items-center gap-1">
            {isAdmin ? <Unlock size={14} /> : <AlertTriangle size={14} />}{isAdmin ? 'Riapri' : 'Invia richiesta'}
          </button>
        </div>
      </Modal>
    </div>
  )
}

function safeGetLs(key: string): string {
  try { return localStorage.getItem(key) ?? '' } catch { return '' }
}
function safeSetLs(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* privato / bloccato */ }
}
