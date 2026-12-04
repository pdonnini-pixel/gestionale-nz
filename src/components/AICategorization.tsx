import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Brain, Sparkles, CheckCircle2, AlertTriangle, Tag, ChevronDown, ChevronUp,
  RefreshCw, Search, Check, X, Eye, Zap, BarChart3, Clock,
  AlertCircle,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { getCurrentTenant } from '../lib/tenants'
import { useToast } from './Toast'
import Tooltip from './Tooltip'
import { useConferma } from './ui/Conferma'

interface CashMovement {
  id: string
  date: string
  description?: string | null
  counterpart?: string | null
  amount: number
  type: string
  cost_category_id?: string | null
  ai_category_id?: string | null
  ai_confidence?: number | null
  ai_method?: string | null
  ai_categorized_at?: string | null
  verified?: boolean | null
  bank_account_id?: string | null
}

interface Category {
  id: string
  name: string
}

// BUG-003 fix (PROMPT_TS_STRICT_COMPLETION Fase 2): allineato a schema reale
// di ai_anomaly_log (is_resolved/created_at, non resolved/detected_at).
// `amount` non esiste come colonna: l'importo (se presente) sta in `details` (Json).
interface AnomalyEntry {
  id: string
  anomaly_type: string
  description: string | null
  created_at: string | null
  is_resolved: boolean | null
  resolved_at?: string | null
  details?: Record<string, unknown> | null
  company_id: string
  severity?: string | null
}

interface AIStats {
  total: number
  categorized: number
  aiPending: number
  confirmed: number
  uncategorized: number
  anomalies: number
}

/* ───── helpers ───── */
function fmt(n: number | null | undefined, dec = 2): string {
  if (n == null) return '—'
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n)
}
const fmtDate = (d: string | null | undefined) => d ? new Date(d).toLocaleDateString('it-IT') : '—'

// La conferma riesce anche se la regola imparata non si salva: lo si dice,
// perché quella riga non aiuterà le proposte successive.
function avvisaRegola(res: Record<string, unknown>, toast: (t: { type: 'error' | 'success' | 'info' | 'warning'; message: string }) => void) {
  const d = res?.data as { regolaNonSalvata?: boolean } | undefined
  if (d?.regolaNonSalvata) toast({ type: 'warning', message: 'Categoria confermata, ma la regola per le prossime proposte non è stata salvata.' })
}

async function callEdgeFunction(fnName: string, method = 'GET', body: Record<string, unknown> | null = null, params: Record<string, string> | null = null): Promise<Record<string, unknown>> {
  // URL del tenant attivo via tenants.ts (hostname → env suffissate).
  // Niente fallback hardcoded sul progetto NZ: su Made/Zago punterebbe
  // le Edge Function al progetto sbagliato.
  const baseUrl = getCurrentTenant().supabaseUrl
  let url = `${baseUrl}/functions/v1/${fnName}`
  if (params) {
    url += '?' + new URLSearchParams(params).toString()
  }

  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Non autenticato')

  const headers: Record<string, string> = {
    'Authorization': `Bearer ${session.access_token}`,
    'Content-Type': 'application/json',
  }

  const opts: RequestInit = { method, headers }
  if (body && (method === 'POST' || method === 'PUT')) {
    opts.body = JSON.stringify(body)
  }

  const res = await fetch(url, opts)
  if (res.status === 401) {
    // Refresh e retry
    const { data: refreshData } = await supabase.auth.refreshSession()
    if (refreshData?.session) {
      headers['Authorization'] = `Bearer ${refreshData.session.access_token}`
      const retry = await fetch(url, { ...opts, headers })
      if (!retry.ok) throw new Error(`Edge Function error: ${retry.status}`)
      return retry.json()
    }
    throw new Error('Sessione scaduta')
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    throw new Error(errBody.error || `Errore ${res.status}`)
  }
  return res.json()
}

/* ───── confidence badge ───── */
function ConfidenceBadge({ confidence }: { confidence?: number | null }) {
  if (confidence == null) return null
  const pct = Math.round(confidence * 100)
  const color = pct >= 85 ? 'bg-emerald-100 text-emerald-700'
    : pct >= 65 ? 'bg-amber-100 text-amber-700'
    : 'bg-red-100 text-red-600'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${color}`}>
      {pct}%
    </span>
  )
}

/* ───── method badge ───── */
type MethodConfig = { label: string; color: string; icon: typeof Brain }
// 'fattura' (04/12/2026): categoria presa dalla fattura collegata al pagamento.
// 'learned_rule' è tenuto come alias storico per compatibilità.
const METHOD_CONFIG: Record<string, MethodConfig> = {
  fattura: { label: 'Da fattura', color: 'bg-emerald-50 text-emerald-700', icon: CheckCircle2 },
  learned: { label: 'Regola appresa', color: 'bg-blue-50 text-blue-600', icon: Brain },
  learned_rule: { label: 'Regola appresa', color: 'bg-blue-50 text-blue-600', icon: Brain },
  keyword: { label: 'Keyword', color: 'bg-purple-50 text-purple-600', icon: Tag },
  pattern: { label: 'Pattern', color: 'bg-cyan-50 text-cyan-600', icon: Zap },
  manual: { label: 'Manuale', color: 'bg-slate-100 text-slate-600', icon: Check },
}
function MethodBadge({ method }: { method?: string }) {
  const cfg = (method && METHOD_CONFIG[method]) || { label: method || '?', color: 'bg-slate-100 text-slate-500', icon: Tag }
  const Icon = cfg.icon
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${cfg.color}`}>
      <Icon size={10} /> {cfg.label}
    </span>
  )
}

/* ───── tooltip esteso su Descrizione ─────
   Spiega, per ogni movimento, la logica del suggerimento IA e l'impatto a valle:
   quali sezioni conteggiano il dato e perché. La regola chiave: solo la categoria
   CONFERMATA (cost_category_id) entra nei report; il suggerimento IA (ai_category_id)
   resta "in attesa" e non muove nessun numero finché non lo confermi. */
const METHOD_MEANING: Record<string, string> = {
  fattura: 'categoria della fattura collegata a questo pagamento (o, se la fattura non ce l\'ha, quella del fornitore)',
  learned: 'regola appresa dalle conferme precedenti su movimenti simili',
  learned_rule: 'regola appresa dalle conferme precedenti su movimenti simili',
  keyword: 'parola chiave della categoria trovata nella descrizione: da controllare sempre',
  pattern: 'pattern ricorrente (stessa controparte o importo tipico)',
  manual: 'categoria assegnata o confermata a mano da un operatore',
}
function confidenceMeaning(pct: number): string {
  if (pct >= 85) return 'alta (fattura collegata o regola confermata più volte), confermabile anche in blocco'
  if (pct >= 65) return 'media, conviene controllare prima di confermare'
  return 'bassa, verifica con attenzione'
}
function DescriptionTooltipContent(
  { m, catName, isConfirmed }: { m: CashMovement; catName: string | null; isConfirmed: boolean },
) {
  const pct = m.ai_confidence != null ? Math.round(m.ai_confidence * 100) : null
  const stato = isConfirmed
    ? 'Confermato'
    : m.ai_category_id ? "Suggerito dall'IA — da verificare" : 'Non categorizzato'
  // Impatto a valle: perché e dove conta questo dato.
  const impatto = isConfirmed
    ? 'Conteggiato nei report per categoria: Conto Economico (vista cassa), Margini per Categoria e Costi Ricorrenti.'
    : m.ai_category_id
      ? 'Il suggerimento NON è ancora conteggiato: entra nei report solo dopo la tua conferma.'
      : 'Non entra in nessun report per categoria finché non gli assegni una categoria.'
  return (
    <div className="space-y-1.5">
      <div className="font-semibold text-white break-words">{m.description || '—'}</div>
      <div className="h-px bg-white/15" />
      <div className="space-y-0.5 text-slate-200">
        {m.counterpart && <div><span className="text-slate-400">Controparte:</span> {m.counterpart}</div>}
        <div><span className="text-slate-400">Stato:</span> {stato}</div>
        <div><span className="text-slate-400">Categoria:</span> {catName || 'nessuna'}</div>
        {pct != null && (
          <div><span className="text-slate-400">Confidenza:</span> {pct}% — {confidenceMeaning(pct)}</div>
        )}
        {m.ai_method && (
          <div><span className="text-slate-400">Metodo:</span> {METHOD_MEANING[m.ai_method] || m.ai_method}</div>
        )}
      </div>
      <div className="h-px bg-white/15" />
      <div className="text-slate-200"><span className="text-slate-400">Impatto:</span> {impatto}</div>
    </div>
  )
}

/* ═══════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════ */
interface AICategorizationProps {
  companyId: string
}

export default function AICategorization({ companyId }: AICategorizationProps) {
  // conferme dentro il gestionale, non del browser (Patrizio, 26/11/2026)
  const { conferma } = useConferma()
  const { toast } = useToast()
  // Data
  const [movements, setMovements] = useState<CashMovement[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [anomalies, setAnomalies] = useState<AnomalyEntry[]>([])
  const [stats, setStats] = useState<AIStats | null>(null)
  const [loading, setLoading] = useState(true)

  // UI state
  const [filter, setFilter] = useState('da_verificare') // da_verificare, categorizzati, tutti, non_categorizzati
  const [search, setSearch] = useState('')
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchResult, setBatchResult] = useState<Record<string, unknown> | null>(null)
  const [anomalyRunning, setAnomalyRunning] = useState(false)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editCategory, setEditCategory] = useState('')
  const [showAnomalies, setShowAnomalies] = useState(false)

  // Load data
  const loadData = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      // BUG-003 fix (PROMPT_TS_STRICT_COMPLETION Fase 2): allineato a schema
      // reale di ai_anomaly_log (is_resolved + created_at).
      // cash_movements paginato: prima `.limit(500)` calcolava i KPI e i contatori
      // dei tab solo sui 500 movimenti piu' recenti (il resto restava fuori senza
      // avviso, e "Conferma tutti" agiva solo su quei 500). Ora l'intero dataset.
      // Solo le uscite (04/12/2026): un incasso non riceve mai una categoria di
      // costo, e contarli gonfiava «Non categorizzati» (9.616 incassi su NZ).
      const [movData, catRes, anomRes] = await Promise.all([
        fetchAllPaged<CashMovement>(
          (from, to) => supabase
            .from('cash_movements')
            .select('id, date, description, counterpart, amount, type, cost_category_id, ai_category_id, ai_confidence, ai_method, ai_categorized_at, verified, bank_account_id')
            .eq('company_id', companyId)
            .eq('type', 'uscita')
            .order('date', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to),
          'cash_movements (AI categorie)',
        ),
        supabase
          .from('cost_categories')
          .select('id, name')
          .eq('company_id', companyId)
          .order('name'),
        supabase
          .from('ai_anomaly_log')
          .select('*')
          .eq('company_id', companyId)
          .eq('is_resolved', false)
          .order('created_at', { ascending: false })
          .limit(50),
      ])
      setMovements(movData as unknown as CashMovement[])
      if (catRes.data) setCategories(catRes.data)
      if (anomRes.data) setAnomalies(anomRes.data as unknown as AnomalyEntry[])

      // Compute stats
      const all = movData || []
      const categorized = all.filter(m => m.cost_category_id || m.ai_category_id)
      const aiCat = all.filter(m => m.ai_category_id && !m.cost_category_id)
      const confirmed = all.filter(m => m.cost_category_id)
      const uncategorized = all.filter(m => !m.cost_category_id && !m.ai_category_id)
      setStats({
        total: all.length,
        categorized: categorized.length,
        aiPending: aiCat.length,
        confirmed: confirmed.length,
        uncategorized: uncategorized.length,
        anomalies: (anomRes.data || []).length,
      })
    } catch (e) {
      console.error('AICategorization load error:', e)
    } finally {
      setLoading(false)
    }
  }, [companyId])

  useEffect(() => { loadData() }, [loadData])

  // Filtered movements
  const filtered = useMemo(() => {
    let list = movements
    if (filter === 'da_verificare') list = list.filter(m => m.ai_category_id && !m.cost_category_id)
    else if (filter === 'categorizzati') list = list.filter(m => m.cost_category_id)
    else if (filter === 'non_categorizzati') list = list.filter(m => !m.cost_category_id && !m.ai_category_id)

    if (search) {
      const q = search.toLowerCase()
      list = list.filter(m =>
        (m.description || '').toLowerCase().includes(q) ||
        (m.counterpart || '').toLowerCase().includes(q)
      )
    }
    return list
  }, [movements, filter, search])

  // Get category name
  const getCategoryName = (id: string | null | undefined): string | null => {
    if (!id) return null
    const cat = categories.find(c => c.id === id)
    return cat?.name || '?'
  }

  // ─── Batch categorization ───
  const runBatch = async () => {
    setBatchRunning(true)
    setBatchResult(null)
    try {
      const result = await callEdgeFunction('ai-categorize', 'POST', { mode: 'batch' })
      setBatchResult(result)
      await loadData()
    } catch (e) {
      setBatchResult({ error: e instanceof Error ? e.message : 'Errore' })
    } finally {
      setBatchRunning(false)
    }
  }

  // ─── Confirm AI suggestion ───
  const confirmCategory = async (movementId: string, categoryId: string) => {
    setConfirmingId(movementId)
    try {
      const res = await callEdgeFunction('ai-categorize', 'POST', {
        mode: 'confirm',
        movementId,
        categoryId,
        confirmed: true,
      })
      avvisaRegola(res, toast)
      // Update local state
      setMovements(prev => prev.map(m =>
        m.id === movementId
          ? { ...m, cost_category_id: categoryId, ai_method: 'manual', ai_confidence: 1 }
          : m
      ))
    } catch (e) {
      console.error('Confirm error:', e)
      toast({ type: 'error', message: 'Errore nella conferma: ' + (e instanceof Error ? e.message : 'errore') })
    } finally {
      setConfirmingId(null)
    }
  }

  // ─── Correct category ───
  const correctCategory = async (movementId: string, newCategoryId: string) => {
    setConfirmingId(movementId)
    try {
      const res = await callEdgeFunction('ai-categorize', 'POST', {
        mode: 'confirm',
        movementId,
        categoryId: newCategoryId,
        confirmed: true,
      })
      avvisaRegola(res, toast)
      setMovements(prev => prev.map(m =>
        m.id === movementId
          ? { ...m, cost_category_id: newCategoryId, ai_method: 'manual', ai_confidence: 1 }
          : m
      ))
      setEditingId(null)
      setEditCategory('')
    } catch (e) {
      console.error('Correct error:', e)
      toast({ type: 'error', message: 'Errore nella correzione: ' + (e instanceof Error ? e.message : 'errore') })
    } finally {
      setConfirmingId(null)
    }
  }

  // ─── Run anomaly detection ───
  const runAnomalies = async () => {
    setAnomalyRunning(true)
    try {
      await callEdgeFunction('ai-categorize', 'POST', { mode: 'anomalies' })
      await loadData()
    } catch (e) {
      console.error('Anomaly detection error:', e)
      toast({ type: 'error', message: 'Errore: ' + (e instanceof Error ? e.message : 'errore') })
    } finally {
      setAnomalyRunning(false)
    }
  }

  // ─── Resolve anomaly ───
  const resolveAnomaly = async (anomalyId: string) => {
    try {
      // BUG-003 fix: is_resolved (non resolved) sullo schema reale.
      await supabase.from('ai_anomaly_log')
        .update({ is_resolved: true, resolved_at: new Date().toISOString() })
        .eq('id', anomalyId)
      setAnomalies(prev => prev.filter(a => a.id !== anomalyId))
    } catch (e) {
      console.error('Resolve anomaly error:', e)
    }
  }

  // ─── Confirm all high-confidence suggestions ───
  const confirmAllHighConfidence = async () => {
    const highConf = movements.filter(m =>
      m.ai_category_id && !m.cost_category_id && (m.ai_confidence ?? 0) >= 0.85
    )
    if (highConf.length === 0) return

    if (!(await conferma({ titolo: 'Confermare le categorie proposte?', testo: `${highConf.length} categorizzazioni con confidenza da 85% in su.`, ok: 'Conferma' }))) return

    setBatchRunning(true)
    try {
      // Stessa strada della conferma singola (confirmCategory): la edge function
      // scrive lei su cash_movements, che e' una VISTA su bank_transactions +
      // cash_movement_ai aggiornabile grazie al trigger INSTEAD OF UPDATE
      // cash_movements_ai_upd. I tipi generati danno ogni vista in sola lettura
      // (Update: never), quindi scrivere dal client obbligherebbe a forzarli.
      // In piu' il metodo resta 'manual' (l'unico valore che il CHECK su
      // ai_method ammette per una conferma dell'operatore) e le regole apprese
      // vengono rinforzate, esattamente come confermando una riga alla volta.
      let failed = 0
      for (const m of highConf) {
        try {
          await callEdgeFunction('ai-categorize', 'POST', {
            mode: 'confirm',
            movementId: m.id,
            categoryId: m.ai_category_id,
            confirmed: true,
          })
        } catch (e) {
          // Una riga che fallisce non ferma le altre: la vecchia versione
          // ignorava l'errore di ogni update, qui almeno lo si conta.
          failed++
          console.error('Batch confirm error su', m.id, e)
        }
      }
      if (failed > 0) {
        toast({ type: 'error', message: `${failed} conferme su ${highConf.length} non riuscite` })
      }
      await loadData()
    } catch (e) {
      console.error('Batch confirm error:', e)
    } finally {
      setBatchRunning(false)
    }
  }

  const filterTabs = [
    { key: 'da_verificare', label: 'Da verificare', count: stats?.aiPending || 0, icon: Eye },
    { key: 'non_categorizzati', label: 'Non categorizzati', count: stats?.uncategorized || 0, icon: AlertCircle },
    { key: 'categorizzati', label: 'Confermati', count: stats?.confirmed || 0, icon: CheckCircle2 },
    { key: 'tutti', label: 'Tutti', count: stats?.total || 0, icon: BarChart3 },
  ]

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw size={20} className="animate-spin text-blue-500 mr-2" />
        <span className="text-sm text-slate-500">Caricamento categorizzazione AI...</span>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* ─── KPI Cards ─── */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600"><BarChart3 size={16} /></div>
            <span className="text-xs text-slate-400">Uscite</span>
          </div>
          <div className="text-xl font-bold text-slate-900">{stats?.total || 0}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">pagamenti in banca (gli incassi non hanno categoria di costo)</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600"><CheckCircle2 size={16} /></div>
            <span className="text-xs text-slate-400">Confermati</span>
          </div>
          <div className="text-xl font-bold text-emerald-600">{stats?.confirmed || 0}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {stats?.total ? `${Math.round((stats.confirmed / stats.total) * 100)}%` : '0%'} del totale
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600"><Eye size={16} /></div>
            <span className="text-xs text-slate-400">Da verificare</span>
          </div>
          <div className="text-xl font-bold text-amber-600">{stats?.aiPending || 0}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">proposte in attesa di conferma</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-red-50 text-red-500"><AlertCircle size={16} /></div>
            <span className="text-xs text-slate-400">Non categorizzati</span>
          </div>
          <div className="text-xl font-bold text-red-500">{stats?.uncategorized || 0}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">nessun suggerimento</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-purple-50 text-purple-600"><AlertTriangle size={16} /></div>
            <span className="text-xs text-slate-400">Anomalie</span>
          </div>
          <div className="text-xl font-bold text-purple-600">{stats?.anomalies || 0}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">da investigare</div>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Le proposte vengono prima dalla fattura collegata al pagamento (o dal fornitore), poi dalle regole
        imparate dalle tue conferme, poi dalle parole chiave delle categorie. Una parola chiave da sola resta
        sotto l&apos;85%: va controllata riga per riga. Saldi della carta di credito, ricariche e giroconti non
        ricevono proposte: le spese della carta non entrano nei report per categoria, quindi il costo passa
        dal saldo e la categoria la scegli tu. Solo la categoria confermata entra nei report.
      </p>

      {/* ─── Action Bar ─── */}
      <div className="flex items-center flex-wrap gap-3">
        <button
          onClick={runBatch}
          disabled={batchRunning}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition shadow-sm"
        >
          {batchRunning ? <RefreshCw size={15} className="animate-spin" /> : <Brain size={15} />}
          {batchRunning ? 'Ricalcolo in corso...' : 'Ricalcola le proposte'}
        </button>

        {(stats?.aiPending ?? 0) > 0 && (
          <button
            onClick={confirmAllHighConfidence}
            disabled={batchRunning}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition shadow-sm"
          >
            <Sparkles size={15} />
            Conferma tutti ≥85%
          </button>
        )}

        <button
          onClick={runAnomalies}
          disabled={anomalyRunning}
          className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 disabled:opacity-50 transition"
        >
          {anomalyRunning ? <RefreshCw size={14} className="animate-spin" /> : <AlertTriangle size={14} />}
          Rileva anomalie
        </button>

        <button
          onClick={() => setShowAnomalies(!showAnomalies)}
          className={`inline-flex items-center gap-2 px-3 py-2 border text-sm font-medium rounded-lg transition ${
            showAnomalies ? 'border-purple-300 bg-purple-50 text-purple-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle size={14} />
          Anomalie ({anomalies.length})
          {showAnomalies ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {/* ─── Batch result message ─── */}
      {batchResult && (
        <div className={`p-3 rounded-lg text-sm ${batchResult.error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {batchResult.error
            ? `Errore: ${batchResult.error}`
            : `Finito: ${batchResult.total || 0} uscite senza categoria confermata, ${batchResult.categorized || 0} con una proposta (${batchResult.daFattura || 0} dalla fattura collegata), ${batchResult.tolti || 0} proposte vecchie tolte perché non reggevano, ${batchResult.senza || 0} senza proposta.${Number(batchResult.errori) > 0 ? ` ${batchResult.errori} scritture non riuscite: riprova.` : ''}`
          }
        </div>
      )}

      {/* ─── Anomalies panel ─── */}
      {showAnomalies && anomalies.length > 0 && (
        <div className="bg-white rounded-xl border border-purple-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-purple-50 border-b border-purple-100 flex items-center gap-2">
            <AlertTriangle size={16} className="text-purple-600" />
            <span className="text-sm font-semibold text-purple-800">Anomalie rilevate</span>
          </div>
          <div className="divide-y divide-slate-100">
            {anomalies.map(a => (
              <div key={a.id} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition">
                <div className={`p-1.5 rounded-lg ${
                  a.anomaly_type === 'duplicate' ? 'bg-red-50 text-red-500'
                  : a.anomaly_type === 'unusual_amount' ? 'bg-amber-50 text-amber-600'
                  : 'bg-purple-50 text-purple-600'
                }`}>
                  <AlertTriangle size={14} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-slate-800">
                    {a.anomaly_type === 'duplicate' ? 'Possibile duplicato'
                    : a.anomaly_type === 'unusual_amount' ? 'Importo anomalo'
                    : a.anomaly_type === 'overdue_payable' ? 'Scadenza non pagata'
                    : a.anomaly_type}
                  </div>
                  <Tooltip content={a.description ?? ''}>
                    <div className="text-xs text-slate-500 truncate">{a.description}</div>
                  </Tooltip>
                  <div className="text-[10px] text-slate-400 mt-0.5">{fmtDate(a.created_at)}</div>
                </div>
                {/* BUG-003: amount non è colonna, è dentro details (Json). */}
                {(() => {
                  const amt = (a.details && typeof a.details === 'object' && 'amount' in a.details)
                    ? Number((a.details as { amount?: unknown }).amount) : null
                  return amt && !isNaN(amt) ? (
                    <div className="text-sm font-medium text-slate-700">{fmt(amt)} €</div>
                  ) : null
                })()}
                <button
                  onClick={() => resolveAnomaly(a.id)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-100 transition"
                >
                  Risolvi
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─── Filter tabs + search ─── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex gap-1 bg-slate-100/80 rounded-lg p-0.5">
          {filterTabs.map(t => (
            <button
              key={t.key}
              onClick={() => setFilter(t.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                filter === t.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <t.icon size={12} />
              {t.label}
              <span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-full ${
                filter === t.key ? 'bg-slate-100 text-slate-600' : 'bg-transparent text-slate-400'
              }`}>{t.count}</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-300" />
          <input
            type="text"
            placeholder="Cerca..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-400/40 bg-white w-56"
          />
        </div>
      </div>

      {/* ─── Movements table ─── */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            {filter === 'da_verificare'
              ? 'Nessuna proposta in attesa di conferma. «Ricalcola le proposte» rilegge le uscite senza categoria.'
              : filter === 'non_categorizzati'
                ? 'Tutte le uscite hanno una categoria confermata o proposta.'
                : 'Nessun movimento trovato.'}
          </div>
        ) : (
          <div className="overflow-x-auto scroll-shadow-x">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white z-10">
                <tr className="border-b border-slate-100 text-[11px] text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 px-4 text-left font-medium">Data</th>
                  <th className="py-2.5 px-4 text-left font-medium">Descrizione</th>
                  <th className="py-2.5 px-4 text-left font-medium">Controparte</th>
                  <th className="py-2.5 px-4 text-right font-medium">Importo</th>
                  <th className="py-2.5 px-4 text-left font-medium">Categoria</th>
                  <th className="py-2.5 px-4 text-center font-medium">Confidenza</th>
                  <th className="py-2.5 px-4 text-center font-medium">Metodo</th>
                  <th className="py-2.5 px-4 text-center font-medium w-40">Azioni</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 100).map(m => {
                  const isEntrata = m.type === 'entrata'
                  const catName = getCategoryName(m.cost_category_id || m.ai_category_id)
                  const isConfirmed = !!m.cost_category_id
                  const isEditing = editingId === m.id

                  return (
                    <tr key={m.id} className={`border-b border-slate-50 hover:bg-blue-50/30 transition ${
                      isConfirmed ? '' : m.ai_category_id ? 'bg-amber-50/20' : 'bg-red-50/10'
                    }`}>
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap text-xs">
                        {fmtDate(m.date)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 max-w-[240px]">
                        <Tooltip
                          content={<DescriptionTooltipContent m={m} catName={catName} isConfirmed={isConfirmed} />}
                          maxWidth={440}
                        >
                          <span className="block truncate text-[13px]">
                            {m.description || '—'}
                          </span>
                        </Tooltip>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500 max-w-[150px]">
                        <Tooltip content={m.counterpart || ''}>
                          <div className="truncate">{m.counterpart || '—'}</div>
                        </Tooltip>
                      </td>
                      <td className={`py-2.5 px-4 text-right font-medium whitespace-nowrap text-[13px] ${isEntrata ? 'text-emerald-600' : 'text-red-500'}`}>
                        {isEntrata ? '+' : '-'}{fmt(Math.abs(m.amount))} €
                      </td>
                      <td className="py-2.5 px-4">
                        {isEditing ? (
                          <select
                            value={editCategory}
                            onChange={e => setEditCategory(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-blue-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
                            autoFocus
                          >
                            <option value="">Seleziona categoria...</option>
                            {categories.map(c => (
                              <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                          </select>
                        ) : catName ? (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                            isConfirmed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                          }`}>
                            <Tag size={10} />
                            {catName}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Non categorizzato</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <ConfidenceBadge confidence={m.ai_confidence} />
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {m.ai_method && <MethodBadge method={m.ai_method} />}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {isEditing ? (
                          <div className="flex items-center gap-1 justify-center">
                            <button
                              onClick={() => editCategory && correctCategory(m.id, editCategory)}
                              disabled={!editCategory || confirmingId === m.id}
                              className="inline-flex items-center gap-0.5 px-2 py-1 text-[10px] font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 transition"
                            >
                              <Check size={10} /> Salva
                            </button>
                            <button
                              onClick={() => { setEditingId(null); setEditCategory('') }}
                              className="inline-flex items-center gap-0.5 px-2 py-1 text-[10px] font-medium text-slate-500 border border-slate-200 rounded-md hover:bg-slate-50 transition"
                              title="Annulla"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ) : isConfirmed ? (
                          <button
                            onClick={() => { setEditingId(m.id); setEditCategory(m.cost_category_id || '') }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-100 rounded-md transition"
                          >
                            Modifica
                          </button>
                        ) : m.ai_category_id ? (
                          <div className="flex items-center gap-1 justify-center">
                            <button
                              onClick={() => m.ai_category_id && confirmCategory(m.id, m.ai_category_id)}
                              disabled={confirmingId === m.id}
                              className="inline-flex items-center gap-0.5 px-2 py-1 text-[10px] font-medium bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-50 transition"
                            >
                              {confirmingId === m.id ? <Clock size={10} className="animate-spin" /> : <Check size={10} />}
                              Conferma
                            </button>
                            <button
                              onClick={() => { setEditingId(m.id); setEditCategory('') }}
                              className="inline-flex items-center gap-0.5 px-2 py-1 text-[10px] font-medium text-blue-600 border border-blue-200 rounded-md hover:bg-blue-50 transition"
                            >
                              Correggi
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => { setEditingId(m.id); setEditCategory('') }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-blue-600 border border-blue-200 rounded-md hover:bg-blue-50 transition"
                          >
                            <Tag size={10} /> Assegna
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {filtered.length > 100 && (
              <div className="p-3 text-center border-t border-slate-100 text-xs text-slate-400">
                Mostrati 100 di {filtered.length} movimenti. Usa la ricerca per trovare movimenti specifici.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
