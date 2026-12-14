import { useState, useEffect, useCallback, useMemo, type ComponentProps } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import StatKpi from '../components/ui/StatKpi'
import { useToast } from '../components/Toast'

// Tab principale Fatturazione — persistito in URL come ?tab=
type FatturazioneTab = 'passive' | 'active' | 'corrispettivi'
const VALID_FATTURAZIONE_TABS: FatturazioneTab[] = ['passive', 'active', 'corrispettivi']
import InvoiceViewer from '../components/InvoiceViewer'
import StatusBadge from '../components/ui/StatusBadge'
import { supabase } from '../lib/supabase'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { useCompany } from '../hooks/useCompany'
import { useCompanyLabels } from '../hooks/useCompanyLabels'
import { getCurrentTenant } from '../lib/tenants'
import { usePeriod } from '../hooks/usePeriod'
import { useTableSort } from '../hooks/useTableSort'
import SortableTh from '../components/ui/SortableTh'
import Tooltip from '../components/Tooltip'
import SyncStatusBadge from '../components/SyncStatusBadge'
import PaymentAnomaliesPanel from '../components/PaymentAnomaliesPanel'
import NotuleDuplicatePanel from '../components/NotuleDuplicatePanel'
import ElencoFattureStudio from '../components/ElencoFattureStudio'
import { pivaPulita } from '../lib/stessaAzienda'
import { archiviaFile } from '../lib/archivioFile'
import { processImport } from '../lib/parsers/importEngine'
import { ultimoAnnoConDati } from '../lib/periodoVuoto'
import { useAuth } from '../hooks/useAuth'
import {
  FileText, Upload, Send, RefreshCw, Search, Filter, ChevronDown, ChevronUp,
  CheckCircle, XCircle, Clock, AlertTriangle, Eye, Download, X,
  Building2, Calendar, Euro, Hash, FileCode, Inbox, ArrowUpRight, Loader2,
  BarChart3, Store, FileMinus
} from 'lucide-react'

// ─── Helpers ────────────────────────────────────────────────────────────

const fmt = (n: number | null | undefined): string => n != null ? Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'
const fmtDate = (d: string | null | undefined): string => d ? new Date(d).toLocaleDateString('it-IT') : '—'

// Periodi mese-per-mese (non per giorno) per i filtri
const MESI_IT = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre']
const monthKey = (d?: string | null): string => { const s = String(d || ''); return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : '' }
const monthLabel = (key: string): string => { const [y, m] = key.split('-'); return `${MESI_IT[Number(m) - 1] ?? m} ${y}` }

// Tipo documento FatturaPA: codice → etichetta leggibile. Codici sconosciuti
// restano mostrati così come arrivano (con il codice nel tooltip).
const TIPO_DOC_LABEL: Record<string, string> = {
  TD01: 'Fattura', TD02: 'Acconto fattura', TD03: 'Acconto parcella',
  TD04: 'Nota di credito', TD05: 'Nota di debito', TD06: 'Parcella',
  TD16: 'Integrazione reverse charge interno',
  TD17: 'Integrazione/autofattura acquisti estero servizi',
  TD18: 'Integrazione acquisti intra UE beni',
  TD19: 'Integrazione/autofattura art.17 c.2',
  TD24: 'Fattura differita', TD25: 'Fattura differita (triangolazione)',
  TD26: 'Cessione beni ammortizzabili', TD27: 'Autofattura per autoconsumo',
}
const tipoDocLabel = (code?: string | null): string => {
  if (!code) return '—'
  return TIPO_DOC_LABEL[code.toUpperCase()] ?? code
}

// Etichetta CORTA per la colonna Tipo della tabella fatture passive.
// Le descrizioni ufficiali dei documenti di integrazione/reverse charge sono
// lunghissime ("Integrazione/autofattura acquisti estero servizi"): in una
// cella su riga singola bastavano poche fatture TD16/TD17 per allargare la
// colonna a ~360px e mandare l'intera tabella fuori schermo. In tabella si
// mostra la versione breve, la descrizione completa resta nel tooltip.
const TIPO_DOC_SHORT: Record<string, string> = {
  TD01: 'Fattura', TD02: 'Acconto fatt.', TD03: 'Acconto parc.',
  TD04: 'Nota credito', TD05: 'Nota debito', TD06: 'Parcella',
  TD16: 'Reverse charge', TD17: 'Autofatt. estero', TD18: 'Acquisti UE',
  TD19: 'Autofatt. art.17', TD24: 'Fatt. differita', TD25: 'Fatt. differita',
  TD26: 'Cessione beni', TD27: 'Autoconsumo',
}
const tipoDocShort = (code?: string | null): string => {
  if (!code) return '—'
  return TIPO_DOC_SHORT[code.toUpperCase()] ?? tipoDocLabel(code)
}

const SDI_STATUS_CONFIG = {
  DRAFT: { label: 'Bozza', color: 'bg-slate-100 text-slate-700', icon: FileText },
  SENT: { label: 'Inviata', color: 'bg-blue-100 text-blue-700', icon: Send },
  RECEIVED: { label: 'Ricevuta', color: 'bg-blue-100 text-blue-700', icon: Inbox },
  DELIVERED: { label: 'Consegnata', color: 'bg-green-100 text-green-700', icon: CheckCircle },
  ACCEPTED: { label: 'Accettata', color: 'bg-green-100 text-green-700', icon: CheckCircle },
  REJECTED: { label: 'Scartata', color: 'bg-red-100 text-red-700', icon: XCircle },
  DEPOSITED: { label: 'Depositata', color: 'bg-amber-100 text-amber-700', icon: Clock },
  ERROR: { label: 'Errore', color: 'bg-red-100 text-red-700', icon: AlertTriangle },
  PENDING: { label: 'In attesa', color: 'bg-slate-100 text-slate-600', icon: Clock },
}

const CORR_STATUS_CONFIG = {
  PENDING: { label: 'Da inviare', color: 'bg-slate-100 text-slate-700' },
  SENT: { label: 'Inviato', color: 'bg-blue-100 text-blue-700' },
  ACCEPTED: { label: 'Accettato', color: 'bg-green-100 text-green-700' },
  REJECTED: { label: 'Rifiutato', color: 'bg-red-100 text-red-700' },
  ERROR: { label: 'Errore', color: 'bg-red-100 text-red-700' },
}

type StatusConfigEntry = { label: string; color: string; icon?: React.ComponentType<{ size?: number }> }
type StatusConfigMap = Record<string, StatusConfigEntry>

function SdiStatusBadge({ status, configMap = SDI_STATUS_CONFIG as StatusConfigMap }: { status: string; configMap?: StatusConfigMap }) {
  const cfg = configMap[status] || configMap.PENDING
  const Icon = cfg.icon || Clock
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color}`}>
      {cfg.icon && <Icon size={12} />}
      {cfg.label}
    </span>
  )
}

// KpiCard locale sostituita dal componente condiviso ui/StatKpi
const KpiCard = (props: Omit<ComponentProps<typeof StatKpi>, 'size'>) => <StatKpi {...props} size="lg" />

// ─── callFunction helper (same pattern as useYapily) ────────────────────

// Errore semantico: l'Edge Function ha risposto in modo che indica che SDI
// non è configurato per il tenant (401 reale, oppure response con
// `code: 'SDI_NOT_CONFIGURED'`). Usato per disabilitare bottoni SDI
// senza ritentare in loop.
export class SdiNotConfiguredError extends Error {
  constructor(message = 'SDI non configurato per questo tenant') {
    super(message)
    this.name = 'SdiNotConfiguredError'
  }
}

async function callEdgeFunction(fnName: string, method = 'GET', body: Record<string, unknown> | null = null, params: Record<string, string> | null = null) {
  // URL e anon key del tenant attivo: vengono dalla config tenants.ts
  // (selezionata via hostname). Niente più fallback hardcoded sul progetto NZ.
  const tenant = getCurrentTenant()
  const anonKey = tenant.supabaseAnonKey
  const baseUrl = tenant.supabaseUrl

  let url = `${baseUrl}/functions/v1/${fnName}`
  if (params) {
    const qs = new URLSearchParams(params).toString()
    if (qs) url += `?${qs}`
  }

  const doFetch = async (accessToken: string) => {
    return fetch(url, {
      method,
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'apikey': anonKey,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  }

  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Non autenticato')

  // Singolo tentativo. Niente retry-on-401: per le Edge Function SDI il 401
  // arriva quando il tenant non ha certificati SDI configurati nel Vault,
  // e ritentare con un nuovo token NON cambia il risultato — anzi, il loop
  // di refreshSession + re-fetch può scatenare ri-render cascata.
  // Inoltre catturiamo CORS/network failures (TypeError "Failed to fetch")
  // come SdiNotConfigured: succede quando l'Edge Function non è deployata
  // sul tenant o il preflight CORS fallisce. Stesso effetto pratico: SDI
  // non disponibile per questo tenant.
  let res: Response
  try {
    res = await doFetch(session.access_token)
  } catch (fetchErr) {
    throw new SdiNotConfiguredError(`Edge Function ${fnName} non raggiungibile (CORS/network): ${(fetchErr as Error).message}`)
  }
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    throw new SdiNotConfiguredError(`Edge Function ${fnName} ha risposto ${res.status} — SDI probabilmente non configurato.`)
  }
  let json: { error?: string } & Record<string, unknown>
  try {
    json = await res.json()
  } catch {
    throw new Error(`Edge Function ${fnName}: risposta non-JSON (status ${res.status})`)
  }
  if (!res.ok) {
    const code = (json as { code?: string }).code
    if (code === 'SDI_NOT_CONFIGURED' || code === 'CERTIFICATE_MISSING') {
      throw new SdiNotConfiguredError(json.error || code)
    }
    throw new Error(json.error || `Errore ${res.status}`)
  }
  return json
}

// ═══════════════════════════════════════════════════════════════════════
// TAB 1: FATTURE PASSIVE (ricevute da fornitori)
// ═══════════════════════════════════════════════════════════════════════

function FatturePassive() {
  type InvoiceRow = {
    id: string
    invoice_date?: string | null
    invoice_number?: string | null
    supplier_name?: string | null
    supplier_vat?: string | null
    supplier_fiscal_code?: string | null
    sdi_status?: string | null
    sdi_id?: string | null
    description?: string | null
    notes?: string | null
    gross_amount?: number | null
    net_amount?: number | null
    taxable_amount?: number | null
    vat_amount?: number | null
    tipo_documento?: string | null
    payment_method?: string | null
    payment_terms?: string | null
    codice_destinatario?: string | null
    due_date?: string | null
    has_xml?: boolean | null
    notification_history?: Array<{ tipo?: string; data?: string; codice?: string; descrizione?: string }> | null
  }
  const [invoices, setInvoices] = useState<InvoiceRow[]>([])
  const [loading, setLoading] = useState(true)
  // Errore di caricamento: distingue "archivio vuoto" da "errore di rete/RLS".
  // Prima il catch faceva solo console.error e la tabella mostrava "Nessuna
  // fattura trovata" -> su una pagina fiscale un errore sembrava 0 fatture reali.
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  // Filtro anno: si allinea al filtro globale del PeriodContext (header
  // in alto). Quando l'utente cambia anno nell'header, qui si aggiorna
  // automaticamente. L'utente puo' comunque sovrascriverlo localmente col
  // select in pagina. Se arriva da Dashboard con ?year= ha la priorita'.
  const { toast } = useToast()
  const { year: globalYear } = usePeriod()
  const { company } = useCompany()
  const [yearFilter, setYearFilter] = useState(() => {
    if (typeof window === 'undefined') return String(globalYear || new Date().getFullYear())
    const p = new URLSearchParams(window.location.search).get('year')
    if (p && /^\d{4}$/.test(p)) return p
    return String(globalYear || new Date().getFullYear())
  })
  // Sync quando il globalYear cambia (es. utente cambia selettore header)
  useEffect(() => {
    if (globalYear) setYearFilter(String(globalYear))
  }, [globalYear])
  const { profile } = useAuth()
  const [viewingXml, setViewingXml] = useState<string | null>(null) // XML content for InvoiceViewer
  const [uploading, setUploading] = useState(false)
  const [openingId, setOpeningId] = useState<string | null>(null) // id fattura in apertura (spinner occhio)

  // Scarica xml_content della singola fattura on-demand (per-id). Evita di
  // tenere i 54 MB di XML in memoria sulla lista. Restituisce null in errore.
  const fetchXmlFor = useCallback(async (id: string): Promise<string | null> => {
    const { data, error } = await supabase
      .from('electronic_invoices')
      .select('xml_content')
      .eq('id', id)
      .single()
    if (error) {
      toast({ type: 'error', message: 'Errore caricamento XML: ' + error.message })
      return null
    }
    return (data?.xml_content as string | null) ?? null
  }, [toast])

  // Apre direttamente la fattura formattata (InvoiceViewer) dall'XML reale.
  // Niente scheda-riepilogo: il documento formattato contiene già tutti i dati.
  const openFormatted = useCallback(async (inv: InvoiceRow) => {
    setOpeningId(inv.id)
    const xml = await fetchXmlFor(inv.id)
    setOpeningId(null)
    const clean = (xml ?? '').replace(/^﻿/, '').trimStart()
    // Il documento può essere XML FatturaPA oppure il JSON strutturato di A-Cube
    // (tutte le fatture passive sincronizzate da A-Cube): InvoiceViewer li legge entrambi.
    const isXml = clean.startsWith('<') && clean.includes('FatturaElettronica')
    const isJson = clean.startsWith('{') && clean.includes('fattura_elettronica_')
    if (isXml || isJson) setViewingXml(clean)
    else toast({ type: 'warning', message: 'Documento XML non disponibile per questa fattura.' })
  }, [fetchXmlFor, toast])

  const loadInvoices = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      // Lista da v_electronic_invoices_list: tutte le colonne TRANNE xml_content
      // (54 MB complessivi, causa del timeout 15s) + flag has_xml. L'XML si
      // carica lazy per-id solo al click "Visualizza" (vedi fetchXmlFor).
      // Niente .limit(500): la vista esclude xml_content (leggera), quindi
      // carichiamo l'intero set → KPI e conteggi coincidono col badge tab.
      // Paginato: `.limit(10000)` NON aggira il cap PostgREST di 1000 righe -> oltre
      // 1000 fatture l'elenco (e i KPI/badge) veniva troncato senza errore. Ordine
      // stabile (data + id) per una paginazione affidabile.
      const data = await fetchAllPaged<InvoiceRow>(
        (from, to) => supabase
          .from('v_electronic_invoices_list')
          .select('*')
          .order('invoice_date', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
        'v_electronic_invoices_list',
      )
      setInvoices(data as InvoiceRow[])
    } catch (err: unknown) {
      console.error('Errore caricamento fatture passive:', err)
      const msg = err instanceof Error ? err.message : 'Errore di caricamento'
      setLoadError(msg)
      toast({ type: 'error', message: `Errore nel caricamento delle fatture: ${msg}` })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { loadInvoices() }, [loadInvoices])

  // Dati che identificano la fattura dentro l'XML: P.IVA del cedente, numero, data.
  const datiDaXml = (xmlText: string) => {
    const doc = new DOMParser().parseFromString(xmlText, 'text/xml')
    const root = doc.documentElement
    const numero = root.querySelector('FatturaElettronicaBody DatiGenerali DatiGeneraliDocumento Numero')?.textContent?.trim() || null
    const data = root.querySelector('FatturaElettronicaBody DatiGenerali DatiGeneraliDocumento Data')?.textContent?.trim() || null
    const piva = root.querySelector('FatturaElettronicaHeader CedentePrestatore DatiAnagrafici IdFiscaleIVA IdCodice')?.textContent?.trim() || null
    const pivaCliente = root.querySelector('FatturaElettronicaHeader CessionarioCommittente DatiAnagrafici IdFiscaleIVA IdCodice')?.textContent?.trim() || null
    const cfCliente = root.querySelector('FatturaElettronicaHeader CessionarioCommittente DatiAnagrafici CodiceFiscale')?.textContent?.trim() || null
    return { numero, data, piva, pivaCliente, cfCliente }
  }

  // La fattura nel DATABASE (fornitore per P.IVA, mai per nome), con l'XML o senza.
  const cercaFatturaInDb = async (d: { numero: string | null; data: string | null; piva: string | null }) => {
    if (!d.numero || !d.piva) return null
    const { data: righe } = await supabase.from('v_electronic_invoices_list')
      .select('id, invoice_number, invoice_date, has_xml')
      .eq('supplier_vat', d.piva)
    const chiave = d.numero.replace(/\s+/g, '').toUpperCase()
    const stessoNumero = ((righe || []) as Array<{ id: string; invoice_number: string | null; invoice_date: string | null; has_xml: boolean | null }>)
      .filter(x => (x.invoice_number || '').replace(/\s+/g, '').toUpperCase() === chiave)
    // prima la stessa data; se la data non torna (come faceva «Associa XML», per numero e P.IVA)
    // vale l'unica fattura con quel numero che aspetta ancora l'XML
    const r = (d.data ? stessoNumero.find(x => x.invoice_date === d.data) : undefined)
      ?? (stessoNumero.length === 1 && !stessoNumero[0].has_xml ? stessoNumero[0] : undefined)
      ?? (!d.data ? stessoNumero[0] : undefined)
    return r || null
  }

  // Periodo dell'archivio = quello della fattura, non il giorno del caricamento.
  const periodoFattura = (data: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})/.exec(data || '')
    return m ? { year: Number(m[1]), month: Number(m[2]) } : { year: null, month: null }
  }

  // Una zona sola per gli XML (Patrizio, 03/12/2026, priorità 2 della revisione delle pagine): prima c'erano
  // «Importa XML» (un file, fattura nuova o XML mancante) e «Associa XML» (più file, solo XML mancante,
  // aggancio per numero e P.IVA senza data). Ora ogni file passa dallo stesso motore: fattura nuova
  // importata, oppure XML aggiunto alla fattura che lo aspettava, oppure «già presente». L'esito si
  // legge dal database. I file si lavorano uno alla volta e alla fine un riquadro dice se è finito.
  type EsitoXml = { nome: string; stato: 'attesa' | 'lavoro' | 'ok' | 'gia' | 'avviso' | 'errore'; testo: string }
  const [esitiXml, setEsitiXml] = useState<EsitoXml[] | null>(null)

  const elaboraXml = async (file: File): Promise<{ stato: EsitoXml['stato']; testo: string }> => {
    try {
      const xmlContent = await file.text()
      if (!xmlContent.includes('FatturaElettronica')) {
        return { stato: 'errore', testo: 'non è un XML di fattura elettronica' }
      }
      const dati = datiDaXml(xmlContent)
      // La fattura deve essere intestata a questa azienda: una fattura di Zago trascinata in New Zago
      // non entra nello scadenzario sbagliato (revisore sicurezza, 03/12/2026).
      const nostra = pivaPulita(company?.vat_number)
      const destinatario = [dati.pivaCliente, dati.cfCliente].map(pivaPulita).filter(Boolean)
      if (nostra && destinatario.length && !destinatario.includes(nostra)) {
        return { stato: 'errore', testo: `è intestata a un'altra azienda (P.IVA ${destinatario[0]}): non l'ho caricata` }
      }
      const prima = await cercaFatturaInDb(dati)

      // Prima passava da sdi-receive, che e' il webhook dello SDI e legge il
      // corpo come XML grezzo: la pagina gli mandava un JSON e nella fattura
      // finiva il JSON (16/11/2026). Ora usa lo stesso motore dell'Hub
      // importazioni (processInvoiceXML): controllo dei doppioni per P.IVA,
      // numero e data, fornitore agganciato per P.IVA, scadenze collegate.
      let errore: Error | null = null
      let daFare: string | null = null   // salvata, ma qualcosa non e' entrato (es. una scadenza)
      let giaPresente = false            // il motore l'ha riconosciuta come doppione
      try {
        if (prima && !prima.has_xml) {
          // La fattura c'e' gia' (arrivata dal cassetto) ma senza XML: si aggiunge solo quello.
          const { data: toccate, error: upErr } = await supabase.from('electronic_invoices')
            .update({ xml_content: xmlContent }).eq('id', prima.id).is('xml_content', null).select('id')
          if (upErr) errore = new Error(upErr.message)
          else if (!toccate || toccate.length === 0) errore = new Error("l'XML non e' stato aggiunto alla fattura")
        } else if (!prima) {
          if (!profile?.company_id) throw new Error('profilo senza azienda')
          const res = await processImport({ file, sourceType: 'invoices', context: { company_id: profile.company_id } })
          const testi = (righe: Record<string, unknown>[] | undefined) =>
            (righe || []).map(x => String((x as { message?: unknown }).message ?? '')).filter(Boolean).join('; ')
          if (!res.success) {
            errore = new Error(testi(res.errors) || 'importazione non riuscita')
          } else if (res.errors.length > 0) {
            daFare = testi(res.errors) || 'una parte della fattura non e\' stata salvata'
          }
          giaPresente = /gi[aà] presente/i.test(testi(res.warnings))
        }
      } catch (err: unknown) {
        errore = err as Error
      }

      // L'esito si legge dal DATABASE: la fattura prima c'era? aveva l'XML?
      const dopo = await cercaFatturaInDb(dati)
      const nuova = !prima && !!dopo
      const xmlArrivato = !!prima && !prima.has_xml && !!dopo?.has_xml
      if (errore && !nuova && !xmlArrivato) throw errore
      if (errore && (nuova || xmlArrivato)) daFare = daFare ?? errore.message

      // L'XML originale va in archivio solo se ha portato qualcosa: fattura nuova
      // o XML che mancava. Ricaricare la stessa fattura non lo duplica piu'.
      if ((nuova || xmlArrivato) && profile?.company_id) {
        const per = periodoFattura(dopo?.invoice_date || dati.data)
        const archiviato = await archiviaFile({
          file, companyId: profile.company_id, userId: profile.id ?? null, modulo: 'Fatturazione',
          funzione: 'XML FatturaPA caricato a mano', bucket: 'invoices',
          year: per.year, month: per.month,
          referenceTable: 'electronic_invoices', referenceId: dopo?.id ?? null,
        })
        if (archiviato.errore) daFare = daFare ? `${daFare}; il file non è finito in archivio` : `il file non è finito in archivio (${archiviato.errore})`
      }

      const numero = dopo?.invoice_number || dati.numero || ''
      if (nuova && daFare) return { stato: 'avviso', testo: `Fattura ${numero} importata, ma resta da sistemare: ${daFare}. Controlla le sue scadenze nello Scadenzario.` }
      if (nuova) return { stato: 'ok', testo: `Fattura ${numero} importata` }
      if (xmlArrivato && daFare) return { stato: 'avviso', testo: `Fattura ${numero}: aggiunto l'XML che mancava, ma ${daFare}` }
      if (xmlArrivato) return { stato: 'ok', testo: `Fattura ${numero}: aggiunto l'XML che mancava` }
      if (prima || giaPresente) return { stato: 'gia', testo: `Fattura ${numero} già presente con il suo XML: niente da aggiungere` }
      return { stato: 'errore', testo: `La fattura ${numero} non risulta salvata: riprova o caricala dall'Hub importazioni` }
    } catch (err: unknown) {
      return { stato: 'errore', testo: (err as Error).message || 'errore sconosciuto' }
    }
  }

  const caricaXml = async (lista: File[]) => {
    const files = lista.filter(f => f.name.toLowerCase().endsWith('.xml'))
    const scartati = lista.filter(f => !f.name.toLowerCase().endsWith('.xml'))
    if (files.length === 0) {
      toast({ type: 'warning', message: 'Nessun file XML fra quelli scelti.' })
      return
    }
    const esiti: EsitoXml[] = [
      ...files.map(f => ({ nome: f.name, stato: 'attesa' as const, testo: 'in coda' })),
      ...scartati.map(f => ({ nome: f.name, stato: 'errore' as const, testo: 'non è un file XML' })),
    ]
    setEsitiXml([...esiti])
    setUploading(true)
    try {
      for (let k = 0; k < files.length; k++) {
        esiti[k] = { ...esiti[k], stato: 'lavoro', testo: 'lo sto salvando…' }
        setEsitiXml([...esiti])
        const r = await elaboraXml(files[k])
        esiti[k] = { nome: files[k].name, ...r }
        setEsitiXml([...esiti])
      }
    } finally {
      setUploading(false)
      loadInvoices()
    }
  }

  const [sopraZona, setSopraZona] = useState(false)

  // Anni disponibili per il filtro: estratti dalle date fatture + anno corrente
  const availableYears = useMemo(() => {
    const years = new Set([String(new Date().getFullYear())])
    invoices.forEach(inv => {
      if (inv.invoice_date) years.add(String(new Date(inv.invoice_date).getFullYear()))
    })
    return Array.from(years).sort((a, b) => Number(b) - Number(a))
  }, [invoices])

  const filtered = invoices.filter(inv => {
    if (yearFilter !== 'ALL' && inv.invoice_date) {
      const y = String(new Date(inv.invoice_date).getFullYear())
      if (y !== yearFilter) return false
    }
    if (searchTerm) {
      const q = searchTerm.toLowerCase()
      return (
        (inv.supplier_name || '').toLowerCase().includes(q) ||
        (inv.invoice_number || '').toLowerCase().includes(q) ||
        (inv.sdi_id || '').toLowerCase().includes(q) ||
        (inv.description || '').toLowerCase().includes(q)
      )
    }
    return true
  })

  // KPI sull'intero set filtrato per ANNO (indipendenti da ricerca/stato) →
  // coerenti col badge del tab. Note di credito = tipo_documento TD04
  // (la classificazione corretta, non gross<0).
  const yearSet = useMemo(() => invoices.filter(inv =>
    yearFilter === 'ALL' || (inv.invoice_date && String(new Date(inv.invoice_date).getFullYear()) === yearFilter)
  ), [invoices, yearFilter])
  // Anno a video senza fatture ma fatture in un altro anno: l'ultimo che ne ha,
  // per portarci invece di dire «Nessuna fattura trovata» (16/11/2026).
  const ultimoAnnoFatture = useMemo(() => yearFilter === 'ALL' ? null : ultimoAnnoConDati(
    invoices.map(inv => (inv.invoice_date ? new Date(inv.invoice_date).getFullYear() : null)),
    Number(yearFilter),
  ), [invoices, yearFilter])
  type Stats = { total: number; totalAmount: number; totalVat: number; noteCredito: number }
  const stats = useMemo<Stats>(() => {
    const s: Stats = { total: 0, totalAmount: 0, totalVat: 0, noteCredito: 0 }
    for (const inv of yearSet) {
      s.total++
      s.totalAmount += Number(inv.gross_amount || 0)
      s.totalVat += Number(inv.vat_amount || 0)
      if ((inv.tipo_documento || '').toUpperCase() === 'TD04') s.noteCredito++
    }
    return s
  }, [yearSet])

  // Sort tabella fatture passive: default invoice_date desc (le piu' recenti
  // in cima), persistente per refresh, reset al cambio anno.
  const { sorted: sortedFiltered, sortBy: ftSortBy, onSort: ftOnSort, reset: ftResetSort } = useTableSort(
    filtered,
    [{ key: 'invoice_date', dir: 'desc' }],
    { persistKey: 'fatture_passive', resetOn: [yearFilter] }
  );

  return (
    <div className="space-y-4">
      {/* KPI sull'intero set filtrato per anno: fatture e note di credito (TD04)
          sono conteggi distinti; importi su tutto il set. */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard icon={FileText} label="Fatture passive" value={stats.total - stats.noteCredito} color="blue" />
        <KpiCard icon={FileMinus} label="Note di credito" value={stats.noteCredito} color="amber" />
        <KpiCard icon={Euro} label="Totale lordo" value={`€ ${fmt(stats.totalAmount)}`} color="blue" />
        <KpiCard icon={Euro} label="Totale IVA" value={`€ ${fmt(stats.totalVat)}`} color="blue" />
      </div>

      {/* Segnalazioni: anomalie configurazione pagamento fornitore (badge rosso) */}
      <PaymentAnomaliesPanel />

      {/* Segnalazioni: notule/proforma inserite a mano che potrebbero essere già
          arrivate come fattura elettronica (possibile doppione da agganciare) */}
      <NotuleDuplicatePanel />

      {/* Elenco fatture d'acquisto del mese con il negozio, per lo studio (file di Sabrina) */}
      <ElencoFattureStudio />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cerca fornitore, numero fattura, SDI..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
          title="Filtra per anno (coerente con KPI Costi della Dashboard)"
        >
          <option value="ALL">Tutti gli anni</option>
          {availableYears.map(y => <option key={y} value={y}>Anno {y}</option>)}
        </select>
        <button onClick={loadInvoices} title="Ricarica" className="p-2 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Una zona sola per gli XML: fatture nuove e XML che mancano, anche più file insieme */}
      <label
        onDragOver={(e) => { e.preventDefault(); setSopraZona(true) }}
        onDragLeave={() => setSopraZona(false)}
        onDrop={(e) => { e.preventDefault(); setSopraZona(false); if (!uploading) void caricaXml(Array.from(e.dataTransfer.files)) }}
        className={`flex flex-wrap items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-3 text-sm cursor-pointer transition ${sopraZona ? 'border-blue-500 bg-blue-100 text-blue-900' : 'border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100'} ${uploading ? 'opacity-60 cursor-wait' : ''}`}
      >
        <Upload size={16} />
        <span><strong>Carica fatture XML</strong>: trascina qui uno o più file, o tocca per sceglierli. Fattura nuova o XML che mancava a una fattura già arrivata: si salva da solo.</span>
        <input type="file" accept=".xml" multiple className="hidden" disabled={uploading}
          onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ''; if (l.length) void caricaXml(l) }} />
      </label>

      {esitiXml && (() => {
        const finito = !esitiXml.some(x => x.stato === 'attesa' || x.stato === 'lavoro')
        const restano = esitiXml.filter(x => x.stato === 'avviso' || x.stato === 'errore')
        const icona = (st: EsitoXml['stato']) =>
          st === 'ok' ? <CheckCircle size={16} className="text-emerald-600 shrink-0" />
          : st === 'gia' ? <CheckCircle size={16} className="text-slate-400 shrink-0" />
          : st === 'avviso' ? <AlertTriangle size={16} className="text-amber-600 shrink-0" />
          : st === 'errore' ? <XCircle size={16} className="text-red-600 shrink-0" />
          : st === 'lavoro' ? <Loader2 size={16} className="text-blue-600 animate-spin shrink-0" />
          : <Clock size={16} className="text-slate-400 shrink-0" />
        return (
          <div className="space-y-1.5" role="status">
            {esitiXml.map((x, k) => (
              <div key={`${x.nome}-${k}`} className="flex items-start gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm">
                {icona(x.stato)}
                <span className="font-medium text-slate-800 break-all">{x.nome}</span>
                <span className="text-slate-600">{x.testo}</span>
              </div>
            ))}
            {finito && (
              <div className={`flex items-start justify-between gap-3 rounded-xl border-2 px-4 py-3 text-sm ${restano.length ? 'border-amber-500 bg-amber-50 text-amber-950' : 'border-emerald-600 bg-emerald-50 text-emerald-950'}`}>
                <span>
                  {restano.length === 0
                    ? <><strong>Finito, tutti i dati sono aggiornati.</strong> {esitiXml.length === 1 ? 'Il file è stato lavorato.' : `I ${esitiXml.length} file sono stati lavorati.`}</>
                    : <><strong>Quasi finito.</strong> {restano.length === 1 ? 'Resta un file' : `Restano ${restano.length} file`} da guardare: {restano.map(x => `${x.nome} (${x.testo})`).join('; ')}.</>}
                </span>
                <button onClick={() => setEsitiXml(null)} title="Chiudi" className="shrink-0 text-slate-500 hover:text-slate-800">
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        )
      })()}

      {/* Errore di caricamento (distinto dall'archivio vuoto) */}
      {loadError && !loading && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm flex items-center justify-between gap-3">
          <span className="text-red-800">Errore nel caricamento delle fatture: {loadError}. I dati mostrati potrebbero essere incompleti.</span>
          <button onClick={loadInvoices} className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700">Riprova</button>
        </div>
      )}

      {/* Tabella */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {ftSortBy.length > 0 && !(ftSortBy.length === 1 && ftSortBy[0].key === 'invoice_date' && ftSortBy[0].dir === 'desc') && (
          <div className="px-3 py-1.5 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-700 flex items-center gap-2">
            <span>Ordinamento personalizzato attivo</span>
            <button onClick={ftResetSort} className="ml-auto text-blue-600 hover:text-blue-800 font-medium">Reset</button>
          </div>
        )}
        <div className="overflow-x-auto scroll-shadow-x">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 z-10">
              <tr className="bg-slate-50 border-b border-slate-200">
                <SortableTh sortKey="invoice_date" sortBy={ftSortBy} onSort={ftOnSort}>Data</SortableTh>
                <SortableTh sortKey="invoice_number" sortBy={ftSortBy} onSort={ftOnSort}>Numero</SortableTh>
                <SortableTh sortKey="supplier_name" sortBy={ftSortBy} onSort={ftOnSort}>Fornitore</SortableTh>
                <SortableTh sortKey="tipo_documento" sortBy={ftSortBy} onSort={ftOnSort}>Tipo</SortableTh>
                <SortableTh sortKey="net_amount" sortBy={ftSortBy} onSort={ftOnSort} align="right">Imponibile</SortableTh>
                <SortableTh sortKey="vat_amount" sortBy={ftSortBy} onSort={ftOnSort} align="right">IVA</SortableTh>
                <SortableTh sortKey="gross_amount" sortBy={ftSortBy} onSort={ftOnSort} align="right">Totale</SortableTh>
                <th className="text-center px-2 py-3 font-medium text-slate-600 text-[11px] uppercase tracking-wider">Azioni</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="text-center py-12 text-slate-400"><Loader2 size={24} className="animate-spin mx-auto mb-2" />Caricamento fatture...</td></tr>
              ) : sortedFiltered.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-12 text-slate-400">
                  {invoices.length === 0 && !loadError ? (
                    // Solo senza nessuna fattura in nessun anno si invita a importare.
                    <>Nessuna fattura passiva caricata. Trascina gli XML nella zona «Carica fatture XML» qui sopra.</>
                  ) : yearSet.length === 0 && ultimoAnnoFatture != null ? (
                    <div className="text-slate-500">
                      <div>Le fatture passive del <strong className="text-slate-700">{yearFilter}</strong> non sono ancora caricate. L'ultimo anno con fatture è il <strong className="text-slate-700">{ultimoAnnoFatture}</strong>.</div>
                      <button type="button" onClick={() => setYearFilter(String(ultimoAnnoFatture))}
                        className="mt-3 inline-flex items-center px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
                        Vai al {ultimoAnnoFatture}
                      </button>
                    </div>
                  ) : searchTerm ? (
                    <>Nessuna fattura trovata per «{searchTerm}»{yearFilter !== 'ALL' ? ` nel ${yearFilter}` : ''}.</>
                  ) : (
                    <>Nessuna fattura trovata</>
                  )}
                </td></tr>
              ) : sortedFiltered.map((inv, idx) => (
                <tr key={inv.id} onClick={() => openFormatted(inv)} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') openFormatted(inv) }} className={`border-b border-slate-100 hover:bg-blue-50/50 transition-colors cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                  <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{fmtDate(inv.invoice_date)}</td>
                  <td className="px-3 py-3 font-medium text-slate-900">
                    {/* Il truncate va sul div interno: su un <td> con table-layout auto
                        il browser allarga comunque la colonna al contenuto (numeri SDI
                        lunghi tipo 120260000000628 sfondavano la tabella). */}
                    <Tooltip content={inv.invoice_number || ''}>
                      <div className="truncate max-w-[130px]">{inv.invoice_number || '—'}</div>
                    </Tooltip>
                  </td>
                  <td className="px-3 py-3">
                    <Tooltip content={inv.supplier_name || ''}>
                      <div className="font-medium text-slate-800 truncate max-w-[180px]">{inv.supplier_name || '—'}</div>
                    </Tooltip>
                    {inv.supplier_vat && <div className="text-xs text-slate-400 whitespace-nowrap">P.IVA {inv.supplier_vat}</div>}
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    <Tooltip content={inv.tipo_documento ? `${inv.tipo_documento} · ${tipoDocLabel(inv.tipo_documento)}` : ''}>
                      <div className="truncate max-w-[120px]">{tipoDocShort(inv.tipo_documento)}</div>
                    </Tooltip>
                  </td>
                  <td className="px-3 py-3 text-right text-slate-700 whitespace-nowrap">{fmt(inv.net_amount)}</td>
                  <td className="px-3 py-3 text-right text-slate-500 whitespace-nowrap">{fmt(inv.vat_amount)}</td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">{fmt(inv.gross_amount)}</td>
                  <td className="px-2 py-3 text-center">
                    <button
                      onClick={(e) => { e.stopPropagation(); openFormatted(inv) }}
                      disabled={openingId === inv.id}
                      className="p-1.5 text-slate-400 hover:text-blue-600 rounded transition disabled:opacity-50"
                      title="Apri fattura formattata"
                    >
                      {openingId === inv.id ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && <div className="px-4 py-2 bg-slate-50 text-xs text-slate-500 border-t border-slate-200">{filtered.length} fatture visualizzate su {invoices.length} totali</div>}
      </div>


      {/* InvoiceViewer modal */}
      {viewingXml && (
        <InvoiceViewer xmlContent={viewingXml} onClose={() => setViewingXml(null)} />
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════
// TAB 2: FATTURE ATTIVE (emesse)
// ═══════════════════════════════════════════════════════════════════════

function FattureAttive() {
  type ActiveInvoiceRow = {
    id: string
    invoice_number?: string | null
    invoice_date?: string | null
    client_name?: string | null
    client_vat?: string | null
    client_fiscal_code?: string | null
    codice_destinatario?: string | null
    pec_destinatario?: string | null
    sdi_id?: string | null
    sdi_status?: string | null
    sdi_notifications?: Array<{ type?: string; timestamp?: string; message?: string; date?: string; description?: string }> | null
    notes?: string | null
    tipo_documento?: string | null
    total_amount?: number | null
    taxable_amount?: number | null
    vat_amount?: number | null
    vat_rate?: number | string | null
    gross_amount?: number | null
    xml_content?: string | null
    description?: string | null
    payment_method?: string | null
    due_date?: string | null
    [key: string]: unknown
  }
  const { toast } = useToast()
  const [invoices, setInvoices] = useState<ActiveInvoiceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sending, setSending] = useState<string | null>(null) // invoiceId in corso di invio
  const [searchTerm, setSearchTerm] = useState('')
  const [periodFilter, setPeriodFilter] = useState('ALL') // 'ALL' o 'YYYY-MM'
  const [selectedInvoice, setSelectedInvoice] = useState<ActiveInvoiceRow | null>(null)
  const [showXml, setShowXml] = useState(false)
  const [viewingXml, setViewingXml] = useState<string | null>(null)

  const loadInvoices = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      // Paginato (no .limit(500)) + errore mostrato: prima un errore rete/RLS
      // faceva vedere "Nessuna fattura attiva" come se non ce ne fossero.
      const data = await fetchAllPaged<ActiveInvoiceRow>(
        (from, to) => supabase
          .from('active_invoices')
          .select('*')
          .order('invoice_date', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
        'active_invoices',
      )
      setInvoices(data as ActiveInvoiceRow[])
    } catch (err: unknown) {
      console.error('Errore caricamento fatture attive:', err)
      const msg = err instanceof Error ? err.message : 'Errore di caricamento'
      setLoadError(msg)
      toast({ type: 'error', message: `Errore nel caricamento delle fatture: ${msg}` })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { loadInvoices() }, [loadInvoices])

  // Genera XML per una fattura
  const handleGenerateXml = async (invoiceId: string) => {
    try {
      await callEdgeFunction('sdi-generate-xml', 'POST', { invoiceId })
      toast({ type: 'success', message: 'XML generato con successo' })
      loadInvoices()
    } catch (err: unknown) {
      toast({ type: 'error', message: 'Errore generazione XML: ' + (err as Error).message })
    }
  }

  // Invia fattura a SDI
  const handleSend = async (invoiceId: string) => {
    setSending(invoiceId)
    try {
      const result = await callEdgeFunction('sdi-send', 'POST', { invoiceId }) as { data?: { sdiId?: string; environment?: string } }
      toast({ type: 'success', message: `Fattura inviata! SDI ID: ${result.data?.sdiId} (${result.data?.environment})` })
      loadInvoices()
    } catch (err: unknown) {
      toast({ type: 'error', message: 'Errore invio SDI: ' + (err as Error).message })
    } finally {
      setSending(null)
    }
  }

  // Periodi disponibili (mese in mese) dalle date fattura, dal più recente
  const availableMonths = useMemo(() => {
    const set = new Set<string>()
    invoices.forEach(inv => { const k = monthKey(inv.invoice_date); if (k) set.add(k) })
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1))
  }, [invoices])

  const filtered = invoices.filter(inv => {
    if (periodFilter !== 'ALL' && monthKey(inv.invoice_date) !== periodFilter) return false
    if (searchTerm) {
      const q = searchTerm.toLowerCase()
      if (!((inv.client_name || '').toLowerCase().includes(q) || (inv.invoice_number || '').toLowerCase().includes(q))) return false
    }
    return true
  })

  const stats = {
    total: invoices.length,
    draft: invoices.filter(i => i.sdi_status === 'DRAFT').length,
    sent: invoices.filter(i => ['SENT', 'DELIVERED', 'ACCEPTED'].includes(i.sdi_status || '')).length,
    totalAmount: invoices.reduce((s, i) => s + Number(i.total_amount || 0), 0),
  }

  // Sort tabella fatture attive: SEMPRE default invoice_date desc a ogni caricamento
  // (nessuna persistenza) → la fattura più recente resta in cima.
  const { sorted: sortedFiltered, sortBy: faSortBy, onSort: faOnSort, reset: faResetSort } = useTableSort(
    filtered,
    [{ key: 'invoice_date', dir: 'desc' }]
  );

  return (
    <div className="space-y-4">
      {/* KPI */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard icon={FileText} label="Fatture emesse" value={stats.total} color="blue" />
        <KpiCard icon={Euro} label="Totale emesso" value={`€ ${fmt(stats.totalAmount)}`} color="green" />
        <KpiCard icon={Clock} label="Bozze" value={stats.draft} color="amber" />
        <KpiCard icon={Send} label="Inviate SDI" value={stats.sent} color="green" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cerca per cliente o numero fattura..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          title="Filtra per periodo (mese per mese)"
        >
          <option value="ALL">Tutti i periodi</option>
          {availableMonths.map(k => <option key={k} value={k}>{monthLabel(k)}</option>)}
        </select>
        <Link
          to="/fatturazione/converti-xml"
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm rounded-lg hover:bg-emerald-700 transition"
          title="Converti l'export Excel del gestionale in XML FatturaPA (FPR12) per l'import in AdE"
        >
          <FileCode size={16} />
          Converti Excel → XML
        </Link>
        <button
          type="button"
          disabled
          aria-disabled="true"
          className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-400 text-sm rounded-lg border border-slate-200 cursor-not-allowed"
          title="Emissione diretta via A-Cube temporaneamente disattivata — per ora usa «Converti Excel → XML»"
        >
          <Send size={16} />
          Nuova via A-Cube
        </button>
        <button onClick={loadInvoices} title="Ricarica" className="p-2 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Errore di caricamento (distinto dall'archivio vuoto) */}
      {loadError && !loading && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm flex items-center justify-between gap-3">
          <span className="text-red-800">Errore nel caricamento delle fatture: {loadError}. I dati mostrati potrebbero essere incompleti.</span>
          <button onClick={loadInvoices} className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700">Riprova</button>
        </div>
      )}

      {/* Tabella */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {faSortBy.length > 0 && !(faSortBy.length === 1 && faSortBy[0].key === 'invoice_date' && faSortBy[0].dir === 'desc') && (
          <div className="px-3 py-1.5 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-700 flex items-center gap-2">
            <span>Ordinamento personalizzato attivo</span>
            <button onClick={faResetSort} className="ml-auto text-blue-600 hover:text-blue-800 font-medium">Reset</button>
          </div>
        )}
        <div className="overflow-x-auto scroll-shadow-x">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 z-10">
              <tr className="bg-slate-50 border-b border-slate-200">
                <SortableTh sortKey="invoice_date" sortBy={faSortBy} onSort={faOnSort}>Data</SortableTh>
                <SortableTh sortKey="invoice_number" sortBy={faSortBy} onSort={faOnSort}>Numero</SortableTh>
                <SortableTh sortKey="client_name" sortBy={faSortBy} onSort={faOnSort}>Cliente</SortableTh>
                <SortableTh sortKey="tipo_documento" sortBy={faSortBy} onSort={faOnSort}>Tipo</SortableTh>
                <SortableTh sortKey="total_amount" sortBy={faSortBy} onSort={faOnSort} align="right">Totale</SortableTh>
                <SortableTh sortKey="sdi_status" sortBy={faSortBy} onSort={faOnSort} align="center">Stato SDI</SortableTh>
                <th className="text-center px-4 py-3 font-medium text-slate-600 text-[11px] uppercase tracking-wider">Azioni</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="text-center py-12 text-slate-400"><Loader2 size={24} className="animate-spin mx-auto mb-2" />Caricamento...</td></tr>
              ) : sortedFiltered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-12 text-slate-400">
                  <FileText size={32} className="mx-auto mb-2 text-slate-300" />
                  Nessuna fattura attiva. Crea la prima!
                </td></tr>
              ) : sortedFiltered.map((inv, idx) => (
                <tr key={inv.id} onClick={() => { setSelectedInvoice(inv); setShowXml(false) }} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') { setSelectedInvoice(inv); setShowXml(false) } }} className={`border-b border-slate-100 hover:bg-blue-50/50 transition-colors cursor-pointer ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                  <td className="px-4 py-3 text-slate-600">{fmtDate(inv.invoice_date)}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{inv.invoice_number}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">{inv.client_name}</div>
                    {inv.client_vat && <div className="text-xs text-slate-400">P.IVA {inv.client_vat}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{inv.tipo_documento}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">{fmt(inv.total_amount)}</td>
                  <td className="px-4 py-3 text-center"><StatusBadge status={inv.sdi_status || 'DRAFT'} /></td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      {inv.sdi_status === 'DRAFT' && !inv.xml_content && (
                        <button onClick={(e) => { e.stopPropagation(); handleGenerateXml(inv.id) }} className="p-1.5 text-slate-400 hover:text-blue-600 rounded transition" title="Genera XML">
                          <FileCode size={16} />
                        </button>
                      )}
                      {(inv.sdi_status === 'DRAFT' || inv.sdi_status === 'ERROR') && inv.xml_content && (
                        <button
                          onClick={(e) => { e.stopPropagation(); handleSend(inv.id) }}
                          disabled={sending === inv.id}
                          className="p-1.5 text-slate-400 hover:text-green-600 rounded transition disabled:opacity-50"
                          title="Invia a SDI"
                        >
                          {sending === inv.id ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                        </button>
                      )}
                      {inv.sdi_id && (
                        <span className="text-xs text-slate-400 font-mono ml-1">{inv.sdi_id.substring(0, 12)}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>


      {/* Slide-over dettaglio fattura attiva */}
      {selectedInvoice && (
        <>
          <div className="fixed inset-0 bg-black/30 z-40 transition-opacity" onClick={() => setSelectedInvoice(null)} />
          <div className="fixed inset-y-0 right-0 z-50 w-full max-w-lg bg-white shadow-2xl border-l border-slate-200 flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50/50">
              <div>
                <h3 className="font-semibold text-lg text-slate-900">Fattura {selectedInvoice.invoice_number}</h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <StatusBadge status={selectedInvoice.sdi_status || 'DRAFT'} />
                  <span className="text-xs text-slate-400 font-medium">{selectedInvoice.tipo_documento}</span>
                </div>
              </div>
              <button onClick={() => setSelectedInvoice(null)} title="Chiudi" className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition"><X size={20} /></button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Cliente */}
              <div className="bg-slate-50 rounded-lg p-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Cliente</h4>
                <div className="text-base font-semibold text-slate-900">{selectedInvoice.client_name}</div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-xs text-slate-500">P.IVA</span>
                    <div className="text-sm font-medium text-slate-800 font-mono">{selectedInvoice.client_vat || '—'}</div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Codice Fiscale</span>
                    <div className="text-sm font-medium text-slate-800 font-mono">{selectedInvoice.client_fiscal_code || '—'}</div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Codice SDI</span>
                    <div className="text-sm font-medium text-slate-800 font-mono">{selectedInvoice.codice_destinatario || '—'}</div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">PEC</span>
                    <div className="text-sm font-medium text-slate-800">{selectedInvoice.pec_destinatario || '—'}</div>
                  </div>
                </div>
              </div>

              {/* Importi */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Importi</h4>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-white border border-slate-200 rounded-lg p-3 text-center">
                    <span className="text-xs text-slate-500 block">Imponibile</span>
                    <div className="text-sm font-semibold text-slate-800 mt-0.5">{fmt(selectedInvoice.taxable_amount)}</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3 text-center">
                    <span className="text-xs text-slate-500 block">IVA {selectedInvoice.vat_rate}%</span>
                    <div className="text-sm font-semibold text-slate-800 mt-0.5">{fmt(selectedInvoice.vat_amount)}</div>
                  </div>
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center">
                    <span className="text-xs text-blue-600 block">Totale</span>
                    <div className="text-lg font-bold text-blue-700 mt-0.5">{fmt(selectedInvoice.total_amount)}</div>
                  </div>
                </div>
              </div>

              {/* Dettagli */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Dettagli</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-xs text-slate-500">Data fattura</span>
                    <div className="text-sm font-medium text-slate-800">{fmtDate(selectedInvoice.invoice_date)}</div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Scadenza</span>
                    <div className="text-sm font-medium text-slate-800">{fmtDate(selectedInvoice.due_date)}</div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Metodo pagamento</span>
                    <div className="text-sm font-medium text-slate-800">{selectedInvoice.payment_method || '—'}</div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">ID SDI</span>
                    <div className="text-sm font-medium text-slate-800 font-mono">{selectedInvoice.sdi_id || '—'}</div>
                  </div>
                </div>
              </div>

              {/* Timeline notifiche SDI */}
              {selectedInvoice.sdi_notifications && Array.isArray(selectedInvoice.sdi_notifications) && selectedInvoice.sdi_notifications.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Timeline SDI</h4>
                  <div className="relative pl-4 border-l-2 border-slate-200 space-y-3">
                    {selectedInvoice.sdi_notifications.map((notif, i) => {
                      const NOTIF_COLORS: Record<string, string> = {
                        RC: 'bg-green-500', NS: 'bg-red-500', MC: 'bg-amber-500',
                        AT: 'bg-amber-500', NE: 'bg-blue-500', DT: 'bg-green-500',
                      }
                      const NOTIF_LABELS: Record<string, string> = {
                        RC: 'Ricevuta di consegna', NS: 'Notifica di scarto', MC: 'Mancata consegna',
                        AT: 'Attestazione trasmissione', NE: 'Esito committente', DT: 'Decorrenza termini',
                      }
                      const t = notif.type || ''
                      return (
                        <div key={i} className="relative">
                          <div className={`absolute -left-[21px] top-1 w-3 h-3 rounded-full ${NOTIF_COLORS[t] || 'bg-slate-400'} border-2 border-white`} />
                          <div className="text-sm font-medium text-slate-800">{NOTIF_LABELS[t] || t}</div>
                          <div className="text-xs text-slate-400">{notif.timestamp ? new Date(notif.timestamp).toLocaleString('it-IT') : '—'}</div>
                          {notif.message && <div className="text-xs text-slate-500 mt-0.5">{notif.message}</div>}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Azioni */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Azioni</h4>
                <div className="flex flex-wrap gap-2">
                  {selectedInvoice.sdi_status === 'DRAFT' && !selectedInvoice.xml_content && (
                    <button onClick={() => { handleGenerateXml(selectedInvoice.id); setSelectedInvoice(null) }}
                      className="flex items-center gap-2 px-3 py-2 text-sm bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition">
                      <FileCode size={14} /> Genera XML
                    </button>
                  )}
                  {(selectedInvoice.sdi_status === 'DRAFT' || selectedInvoice.sdi_status === 'ERROR') && selectedInvoice.xml_content && (
                    <button onClick={() => { handleSend(selectedInvoice.id); setSelectedInvoice(null) }}
                      className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition">
                      <Send size={14} /> Invia a SDI
                    </button>
                  )}
                </div>
              </div>

              {/* XML */}
              {selectedInvoice.xml_content && (
                <div className="space-y-2">
                  <button
                    onClick={() => setViewingXml(selectedInvoice.xml_content ?? null)}
                    className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition"
                  >
                    <Eye size={14} />
                    Visualizza fattura formattata
                  </button>
                  <button onClick={() => setShowXml(!showXml)}
                    className="flex items-center gap-2 text-xs text-slate-500 hover:text-slate-700 transition">
                    <FileCode size={12} />
                    {showXml ? 'Nascondi XML grezzo' : 'Mostra XML grezzo'}
                  </button>
                  {showXml && (
                    <pre className="p-3 bg-slate-900 text-green-400 rounded-lg text-xs overflow-x-auto max-h-72 border border-slate-700 font-mono leading-relaxed">
                      {selectedInvoice.xml_content}
                    </pre>
                  )}
                </div>
              )}

              {/* Note */}
              {selectedInvoice.notes && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Note</h4>
                  <div className="text-sm text-slate-700 bg-slate-50 rounded-lg p-3">{selectedInvoice.notes}</div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* InvoiceViewer modal */}
      {viewingXml && (
        <InvoiceViewer xmlContent={viewingXml} onClose={() => setViewingXml(null)} />
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════
// TAB 3: CORRISPETTIVI TELEMATICI
// ═══════════════════════════════════════════════════════════════════════

function Corrispettivi() {
  const labels = useCompanyLabels()
  type RevenueRow = {
    id?: string
    date?: string | null
    outlet_id?: string | null
    outlet_name?: string | null
    gross_revenue?: number | null
    net_revenue?: number | null
    transactions_count?: number | null
    avg_ticket?: number | null
    outlets?: { name?: string | null } | null
    [key: string]: unknown
  }
  type OutletLite = { id: string; name?: string | null }
  type MonthAgg = { month: string; outlet: string; grossRevenue: number; netRevenue: number; transactions: number; days: number; totalTicket: number }
  const [dailyRevenue, setDailyRevenue] = useState<RevenueRow[]>([])
  const [corrispettiviLog, setCorrispettiviLog] = useState<RevenueRow[]>([])
  const [outlets, setOutlets] = useState<OutletLite[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedOutlet, setSelectedOutlet] = useState('ALL')
  const [viewSource, setViewSource] = useState('pos') // 'pos' | 'ade'

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      // Paginato: `.limit(5000)` NON aggira il cap PostgREST di 1000 righe. Con 7
      // outlet x 365 gg si superano le 2555 righe/anno e, oltre le 1000, i
      // corrispettivi venivano troncati senza errore (totali incompleti). Ora si
      // scarica tutto in blocchi da 1000 (ordine stabile data + id).
      // Embed outlets(name) rimosso per evitare 400 se FK non definita: lookup client.
      const [revenue, { data: outs }, corrLog] = await Promise.all([
        fetchAllPaged<RevenueRow>(
          (from, to) => supabase.from('daily_revenue').select('*')
            .order('date', { ascending: false }).order('id', { ascending: false }).range(from, to),
          'daily_revenue',
        ),
        supabase.from('outlets').select('id, name').order('name'),
        fetchAllPaged<RevenueRow>(
          (from, to) => supabase.from('corrispettivi_log').select('*')
            .order('date', { ascending: false }).order('id', { ascending: false }).range(from, to),
          'corrispettivi_log',
        ),
      ])
      const outletMap = new Map<string, string>((outs || []).map(o => [o.id, o.name || '']))
      const enrich = (rows: RevenueRow[] | null): RevenueRow[] => (rows || []).map(r => ({
        ...r,
        outlets: { name: (r.outlet_id ? outletMap.get(r.outlet_id) : null) || r.outlet_name || 'Sconosciuto' },
      }))
      setDailyRevenue(enrich(revenue as RevenueRow[]))
      setOutlets((outs || []) as OutletLite[])
      setCorrispettiviLog(enrich(corrLog as RevenueRow[]))
    } catch (err: unknown) {
      console.error('Errore caricamento corrispettivi:', err)
      setLoadError(err instanceof Error ? err.message : 'Errore di caricamento')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const filtered = dailyRevenue.filter(e => selectedOutlet === 'ALL' || e.outlet_id === selectedOutlet)

  // Aggregate by month + outlet
  const monthlyData = filtered.reduce<Record<string, MonthAgg>>((acc, row) => {
    const d = new Date(row.date || '')
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const outletName = row.outlets?.name || 'Sconosciuto'
    const key = `${monthKey}|${outletName}`
    if (!acc[key]) {
      acc[key] = { month: monthKey, outlet: outletName, grossRevenue: 0, netRevenue: 0, transactions: 0, days: 0, totalTicket: 0 }
    }
    acc[key].grossRevenue += Number(row.gross_revenue || 0)
    acc[key].netRevenue += Number(row.net_revenue || 0)
    acc[key].transactions += Number(row.transactions_count || 0)
    acc[key].days += 1
    acc[key].totalTicket += Number(row.avg_ticket || 0)
    return acc
  }, {})

  const monthlyRows = Object.values(monthlyData).sort((a, b) => b.month.localeCompare(a.month) || a.outlet.localeCompare(b.outlet))

  const stats = {
    total: dailyRevenue.length,
    totalGross: dailyRevenue.reduce((s, e) => s + Number(e.gross_revenue || 0), 0),
    totalTransactions: dailyRevenue.reduce((s, e) => s + Number(e.transactions_count || 0), 0),
    avgTicket: dailyRevenue.length > 0
      ? dailyRevenue.reduce((s, e) => s + Number(e.avg_ticket || 0), 0) / dailyRevenue.length
      : 0,
  }

  const fmtMonth = (m: string) => {
    const [y, mo] = m.split('-')
    const monthNames = ['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic']
    return `${monthNames[parseInt(mo) - 1]} ${y}`
  }

  return (
    <div className="space-y-4">
      {/* Errore di caricamento (distinto dall'assenza di dati) */}
      {loadError && !loading && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm flex items-center justify-between gap-3">
          <span className="text-red-800">Errore nel caricamento dei corrispettivi: {loadError}. I totali potrebbero essere incompleti.</span>
          <button onClick={loadData} className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700">Riprova</button>
        </div>
      )}
      {/* KPI */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KpiCard icon={Store} label="Giorni registrati" value={stats.total} sub={(() => { const n = new Set(dailyRevenue.map(r => r.outlet_id)).size; return `${n} ${n === 1 ? labels.pointOfSaleLower : labels.pointOfSalePluralLower}` })()} color="blue" />
        <KpiCard icon={Euro} label="Incasso lordo totale" value={`${fmt(stats.totalGross)}`} color="green" />
        <KpiCard icon={Hash} label="Transazioni totali" value={stats.totalTransactions.toLocaleString('de-DE')} color="amber" />
        <KpiCard icon={BarChart3} label="Scontrino medio" value={`${fmt(stats.avgTicket)}`} color="slate" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-0.5 bg-slate-100 rounded-lg p-0.5">
          <button onClick={() => setViewSource('pos')} className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${viewSource === 'pos' ? 'bg-white shadow-sm text-blue-700' : 'text-slate-500'}`}>
            POS ({dailyRevenue.length})
          </button>
          <button onClick={() => setViewSource('ade')} className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${viewSource === 'ade' ? 'bg-white shadow-sm text-green-700' : 'text-slate-500'}`}>
            Cassetto Fiscale ({corrispettiviLog.length})
          </button>
        </div>
        <select
          value={selectedOutlet}
          onChange={(e) => setSelectedOutlet(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
        >
          <option value="ALL">Tutti {labels.art.i}</option>
          {outlets.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <button onClick={loadData} title="Ricarica" className="p-2 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Vista AdE: corrispettivi_log */}
      {viewSource === 'ade' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto scroll-shadow-x">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Data</th>
                  <th className="text-left px-4 py-3 font-medium text-slate-600">{labels.pointOfSale}/Dispositivo</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-600">Totale</th>
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Dettaglio IVA</th>
                  <th className="text-center px-4 py-3 font-medium text-slate-600">Stato AdE</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={5} className="text-center py-12 text-slate-400"><Loader2 size={24} className="animate-spin mx-auto mb-2" />Caricamento...</td></tr>
                ) : corrispettiviLog.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-12 text-slate-400">
                    <Inbox size={32} className="mx-auto mb-2 text-slate-300" />
                    <p>Nessun corrispettivo dal cassetto fiscale.</p>
                    <p className="text-xs mt-1">Il canale di sincronizzazione dei corrispettivi telematici non è ancora attivo.</p>
                  </td></tr>
                ) : corrispettiviLog
                    .filter(c => selectedOutlet === 'ALL' || c.outlet_id === selectedOutlet)
                    .map((corr) => (
                  <tr key={String(corr.id)} className="border-b border-slate-100 hover:bg-blue-50/50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800">{fmtDate(corr.date)}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {corr.outlets?.name || 'N/A'}
                      {Boolean(corr.device_serial) && <span className="text-xs text-slate-400 ml-1">({String(corr.device_serial)})</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">{fmt(Number(corr.total_amount) || 0)}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">
                      {corr.vat_breakdown ? (
                        typeof corr.vat_breakdown === 'object'
                          ? Object.entries(corr.vat_breakdown as Record<string, unknown>).map(([k, v]) => `${k}: ${fmt(Number(v) || 0)}`).join(', ')
                          : String(corr.vat_breakdown)
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <SdiStatusBadge status={String(corr.submission_status || 'PENDING')} configMap={{
                        SUBMITTED: { label: 'Inviato', color: 'bg-green-100 text-green-700', icon: CheckCircle },
                        PENDING: { label: 'In attesa', color: 'bg-amber-100 text-amber-700', icon: Clock },
                        ERROR: { label: 'Errore', color: 'bg-red-100 text-red-700', icon: XCircle },
                      }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!loading && corrispettiviLog.length > 0 && (
            <div className="px-4 py-2 bg-slate-50 text-xs text-slate-500 border-t border-slate-200">
              {corrispettiviLog.length} corrispettivi dal cassetto fiscale AdE
            </div>
          )}
        </div>
      )}

      {/* Vista POS: tabella riepilogo mensile */}
      {viewSource === 'pos' && <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto scroll-shadow-x">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 z-10">
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-4 py-3 font-medium text-slate-600">Mese</th>
                <th className="text-left px-4 py-3 font-medium text-slate-600">{labels.pointOfSale}</th>
                <th className="text-right px-4 py-3 font-medium text-slate-600">Incasso Lordo</th>
                <th className="text-right px-4 py-3 font-medium text-slate-600">Transazioni</th>
                <th className="text-right px-4 py-3 font-medium text-slate-600">Scontrino Medio</th>
                <th className="text-right px-4 py-3 font-medium text-slate-600">Giorni</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center py-12 text-slate-400"><Loader2 size={24} className="animate-spin mx-auto mb-2" />Caricamento...</td></tr>
              ) : monthlyRows.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-12 text-slate-400">
                  <BarChart3 size={32} className="mx-auto mb-2 text-slate-300" />
                  Nessun corrispettivo. Importa i dati POS per visualizzarli.
                </td></tr>
              ) : monthlyRows.map((row, i) => {
                const avgTicket = row.transactions > 0 ? row.grossRevenue / row.transactions : (row.days > 0 ? row.totalTicket / row.days : 0)
                return (
                  <tr key={`${row.month}-${row.outlet}`} className={`border-b border-slate-100 hover:bg-blue-50/50 transition-colors ${i % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                    <td className="px-4 py-3 font-medium text-slate-800">{fmtMonth(row.month)}</td>
                    <td className="px-4 py-3 text-slate-700">{row.outlet}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">{fmt(row.grossRevenue)}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{row.transactions.toLocaleString('de-DE')}</td>
                    <td className="px-4 py-3 text-right text-slate-600">{fmt(avgTicket)}</td>
                    <td className="px-4 py-3 text-right text-slate-500">{row.days}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!loading && monthlyRows.length > 0 && (
          <div className="px-4 py-2 bg-slate-50 text-xs text-slate-500 border-t border-slate-200">
            {monthlyRows.length} righe mensili da {filtered.length} record giornalieri
          </div>
        )}
      </div>}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════
// PAGINA PRINCIPALE: FATTURAZIONE
// ═══════════════════════════════════════════════════════════════════════

export default function Fatturazione() {
  const { year } = usePeriod()
  const { toast } = useToast()
  // activeTab persistito in URL come ?tab=… (default 'passive')
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const activeTab: FatturazioneTab = VALID_FATTURAZIONE_TABS.includes(tabParam as FatturazioneTab)
    ? (tabParam as FatturazioneTab)
    : 'passive'
  const setActiveTab = (next: FatturazioneTab) => {
    const params = new URLSearchParams(searchParams)
    params.set('tab', next)
    setSearchParams(params)
  }
  type SdiStats = {
    config?: { sdi_environment?: string; sdi_recipient_code?: string; auto_send_enabled?: boolean; environment?: string; accreditation_status?: string }
    passive?: { total?: number }
    active?: { total?: number }
    corrispettivi?: { total?: number }
    sentToday?: number
    pendingCount?: number
    errorCount?: number
    totalToday?: number
  } | null
  const [sdiStats, setSdiStats] = useState<SdiStats>(null)
  // Stato disponibilità SDI:
  //  null    = non ancora controllato
  //  true    = sdi-status-check ha risposto OK
  //  false   = ha risposto 401/403/SDI_NOT_CONFIGURED → tenant senza
  //            accreditamento. NON ritentare automaticamente.
  const [sdiAvailable, setSdiAvailable] = useState<boolean | null>(null)
  const [invoiceCounts, setInvoiceCounts] = useState({ passive: 0, active: 0 })
  const [syncing, setSyncing] = useState(false)
  const [syncKey, setSyncKey] = useState(0) // increment to force child refresh

  // Carica statistiche SDI globali (config + stato). Se l'Edge Function
  // risponde 401/403 o con codice SDI_NOT_CONFIGURED, marchiamo il tenant
  // come "senza SDI" e NON ritentiamo. L'utente vede un banner informativo
  // e i bottoni SDI sono disabilitati.
  const loadStats = useCallback(async () => {
    try {
      const result = await callEdgeFunction('sdi-status-check', 'GET') as { data?: NonNullable<SdiStats> }
      setSdiStats(result.data ?? null)
      setSdiAvailable(true)
    } catch (err: unknown) {
      if (err instanceof SdiNotConfiguredError) {
        setSdiAvailable(false)
        setSdiStats(null)
        // Niente console.error: questo è uno stato "atteso" per tenant senza
        // accreditamento, non un errore.
        return
      }
      console.error('Errore caricamento statistiche SDI:', err)
      // Errori di rete o altre eccezioni → trattiamo come "non disponibile"
      // per coerenza UX (evitiamo loop di retry).
      setSdiAvailable(false)
    }
  }, [])

  // Count per badge tab: ogni badge conta ESATTAMENTE la tabella che la
  // rispettiva lista mostra, così badge e lista coincidono sempre.
  //   passive → electronic_invoices (stessa fonte della vista v_electronic_invoices_list)
  //   active  → active_invoices     (le attive A-Cube arrivano qui via trigger DB
  //                                   sync_acube_sdi_active_to_einvoice; ci finiscono
  //                                   anche le fatture create dal form manuale)
  // Storico: il vecchio conteggio discriminava attiva/passiva su
  // electronic_invoices.supplier_vat == company.vat_number. Ma le fatture attive
  // NON stanno in electronic_invoices — vanno in active_invoices — quindi il badge
  // attive contava 0 mentre la lista ne elencava 27. Le due tabelle sono già
  // disgiunte per costruzione (nessuna attiva "sfuggita" in electronic_invoices).
  const loadInvoiceCounts = useCallback(async () => {
    try {
      // Filtro anno globale (da usePeriod) → counter coerente con le tabelle sotto.
      const yearStart = `${year}-01-01`
      const yearEnd = `${year}-12-31`
      const [passiveRes, activeRes] = await Promise.all([
        supabase.from('electronic_invoices').select('id', { count: 'exact', head: true })
          .gte('invoice_date', yearStart).lte('invoice_date', yearEnd),
        supabase.from('active_invoices').select('id', { count: 'exact', head: true })
          .gte('invoice_date', yearStart).lte('invoice_date', yearEnd),
      ])
      setInvoiceCounts({
        passive: passiveRes.count || 0,
        active: activeRes.count || 0,
      })
    } catch (err: unknown) {
      console.warn('loadInvoiceCounts:', (err as Error).message)
    }
  }, [year])

  useEffect(() => { loadStats(); loadInvoiceCounts() }, [loadStats, loadInvoiceCounts])

  // Sincronizza fatture passive da A-Cube SDI (pull manuale on-demand).
  // Fonte: pull REST A-Cube via RPC acube_sdi_sync_inbound_production (lo stesso
  // motore del cron automatico ogni 6h). Questo bottone forza un pull immediato.
  // Stage A-Cube fisso a 'production': in esercizio si scaricano sempre le
  // fatture reali. La sandbox serve solo a noi per test e si lancia da SQL/RPC,
  // non dalla UI (un toggle in pagina sarebbe una trappola per l'utente finale).
  const handleSyncAcubeSdi = async () => {
    setSyncing(true)
    try {
      // Pull manuale via RPC SECURITY DEFINER (stesso motore del cron 6h:
      // login A-Cube + fetch /invoices con guardia tenant, idempotente, logga
      // sync_runs con origine='manuale'). Un'unica implementazione corretta.
      const { data, error } = await supabase.rpc('acube_sdi_sync_inbound_production' as never, {
        p_stage: 'production',
        p_origine: 'manuale',
      } as never)
      if (error) throw new Error(error.message)
      const result = (data ?? {}) as { ok?: boolean; inserted?: number; found?: number; status?: string; error?: string | null }
      const inserted = result.inserted ?? 0
      const total = result.found ?? 0
      const skipped = Math.max(0, total - inserted)
      const hasErrors = result.ok === false || !!result.error || result.status === 'parziale' || result.status === 'errore'

      const summary = `${inserted} nuove fatture, ${skipped} già presenti\n(trovate su A-Cube: ${total})`
      toast({
        type: hasErrors ? 'warning' : 'success',
        message: hasErrors && result.error ? `${summary}\n\n${result.error}` : summary,
      })
      setSyncKey(prev => prev + 1)
      loadStats()
    } catch (err: unknown) {
      toast({ type: 'error', message: 'Errore sincronizzazione:\n' + (err as Error).message, duration: 20000 })
    } finally {
      setSyncing(false)
    }
  }

  const tabs: { id: FatturazioneTab; label: string; icon: typeof Inbox; count: number | undefined }[] = [
    // Badge: count diretto da electronic_invoices (stessa fonte del KPI
    // dentro la tab) cosi' i due numeri NON divergono mai.
    { id: 'passive', label: 'Fatture Passive', icon: Inbox, count: invoiceCounts.passive || sdiStats?.passive?.total },
    { id: 'active', label: 'Fatture Attive', icon: ArrowUpRight, count: invoiceCounts.active || sdiStats?.active?.total },
    { id: 'corrispettivi', label: 'Corrispettivi', icon: Store, count: sdiStats?.corrispettivi?.total },
  ]

  return (
    <div className="min-h-screen bg-white">
      <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Le fatture passive SDI arrivano via pull REST A-Cube: cron automatico
          ogni 6h + pull manuale on-demand col bottone "Sincronizza SDI". */}

      <PageHeader
        title="Fatturazione Elettronica"
        subtitle="Gestione fatture SDI, emissione e corrispettivi telematici"
        noDivider
        actions={
          <>
            <SyncStatusBadge feed="fatture_passive" refreshKey={syncKey} />
            <button
              onClick={handleSyncAcubeSdi}
              disabled={syncing}
              title="Forza ora il pull delle fatture passive da A-Cube SDI. In automatico vengono già scaricate ogni 6 ore."
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
            >
              <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Sincronizzazione...' : 'Sincronizza SDI'}
            </button>
          </>
        }
      />

      {/* Banner syncResult rimosso: il risultato della sync ora è mostrato via toast centrale globale. */}

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="flex gap-1">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}
            >
              <tab.icon size={16} />
              {tab.label}
              {tab.count != null && tab.count > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full text-xs bg-slate-100 text-slate-600">{tab.count}</span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab content */}
      {activeTab === 'passive' && <FatturePassive key={`p-${syncKey}`} />}
      {activeTab === 'active' && <FattureAttive key={`a-${syncKey}`} />}
      {activeTab === 'corrispettivi' && <Corrispettivi key={`c-${syncKey}`} />}
      </div>
    </div>
  )
}
