// Pagina /prima-nota
// Riepilogo movimenti banca per periodo, formato export per la commercialista.
// Sorgente: bank_transactions (single source A-Cube post-15/05).
// Filtri: anno + mese + conto. Export CSV + XLSX.
//
// Ogni movimento porta TUTTE le fatture che salda (non una sola: una RiBa da 31
// effetti ne mostrava una a caso), il tipo di movimento (fornitore, F24, stipendi,
// POS, versamento, carta, spese bancarie, finanziamento, giroconto, da chiarire)
// e per gli F24 il codice tributo e il periodo letti da Scadenze fiscali.
// La logica è in src/lib/primaNotaExport.ts (testata), qui solo dati e UI.
//
// Seconda vista «Pagamenti fornitori» (passo B dell'audit): una riga per FATTURA
// pagata nel periodo, contanti, carta e note di credito compresi, con conto,
// data del movimento, imponibile/IVA, metodo, categoria e conto CE. È il foglio
// che serve allo studio per chiudere le partite fornitori. Logica in
// src/lib/primaNotaPagamenti.ts (testata).
//
// Terza vista «Incassi per outlet» (passo C): le entrate (POS, Amex, versamenti
// di contante, altri incassi) attribuite al punto vendita dall'abbinamento con
// la chiusura di cassa, dal codice terminale in causale (outlet_payment_channels)
// o dalla parola chiave del versamento. Logica in src/lib/primaNotaIncassi.ts
// (testata, copia fedele delle funzioni SQL del riscontro chiusure ↔ banca).
//
// Quadratura con l'estratto conto (idea di Patrizio, 15/09): per ogni conto
// saldo iniziale della banca + movimenti nostri = saldo finale della banca. I
// saldi vengono da raw_data (accountBalanceSnapshot allo scarico A-Cube), quindi
// sono indipendenti dai movimenti: se quadra, l'export è completo. Più il
// contante: versamenti e prelievi dal lato banca, fondo cassa, incassi, spese e
// versamenti dichiarati dalle chiusure di cassa. Logica in
// src/lib/primaNotaQuadratura.ts (testata).
//
// Quarta vista «Dipendenti» (richiesta di Patrizio, 15/09): per il mese la
// lista con nome e cognome e il netto pagato, riconducibile alla disposizione
// per emolumenti in banca (ID flusso CBI), così lo studio fa il collegamento.
// Le buste paga vengono da employee_cost_slips (mese prima e mese del
// pagamento), i flussi dai movimenti classificati «stipendi». Logica in
// src/lib/primaNotaStipendi.ts (testata).
//
// Quinta vista «Carte» (richiesta di Patrizio, 15/09): un foglio per carta,
// come per le banche. Gli estratti carta (CartaBCC/Numia, Carta Montepaschi,
// prepagata Tasca) si importano qui dal PDF o dall'Excel del portale (o si
// leggono dal file già archiviato in Banche → Archivio): le righe finiscono
// in card_transactions, legate al loro bank_statements (doc_kind carta).
// Per ogni estratto: righe, totale letto e dichiarato, addebito ritrovato in
// banca (carte di credito) o ricariche ritrovate (prepagata), fatture dello
// Scadenzario pagate con quella riga. Logica in src/lib/cartaEstratto.ts
// (testata sui documenti veri).

import ZonaTrascina from '../components/ui/ZonaTrascina'
import { useCompanyLabels } from '../hooks/useCompanyLabels'
import { adattaTermini } from '../lib/terminiPdv'
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Download, FileSpreadsheet, Calendar, Filter, RefreshCw, Loader2, Landmark, Receipt, Store, Scale, Users, CreditCard, Upload, Paperclip, CheckCircle2, AlertTriangle, ChevronDown } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { formatOutletName } from '../lib/formatters'
import { lastDayOfMonthYMD, todayYMD } from '../lib/dateLocal'
import {
  buildRow, classifyMovement, counterpartOf, acquirerDebitOutlet, causaleOf, pivaOf, invoiceCountOf, invoicesTotalOf,
  summarizeByKind, KIND_LABELS, isRiba, ribaCountOf, tipoMovimentoOf, nomeFileExport,
  isCardSettlement, fattureDelMovimento, fideiussioneDelPegno, fatturaEmessaDelBonifico, type PnFatturaEmessa,
  outletCodeFromNote, quoteFattura, quoteMovimento, testoNegozio, spiegazioneStudio, notaConSpiegazione, notaConNegozio,
  type PnPayable, type NegozioLookup, type QuotaNegozio, type PnFiscalDeadline, type PnMovement, type MovementKind,
} from '../lib/primaNotaExport'
import type { StyledRow } from '../lib/xlsxStyled'
import { buildCodiciRows, buildCodiciSheet, CODICI_WIDTHS, type PnContratto } from '../lib/primaNotaCodici'
import {
  buildPagamentoRow, fonteOf, includePagamento, sortPagamenti, summarizePagamenti, importoPagato, metodoLabel, rataOf,
  FONTE_LABELS, type PnPagamento, type PnLookups, type PagamentoFonte,
} from '../lib/primaNotaPagamenti'
import { isIncassoKind,
  attribuisciIncasso, buildIncassoRow, summarizeByOutlet, outletLabel,
  ATTRIBUZIONE_LABELS, INCASSI_COLUMN_WIDTHS, SENZA_OUTLET,
  type IncassiLookups, type IncassoKind, type Attribuzione,
} from '../lib/primaNotaIncassi'
import {
  quadraturaConti, quadraturaContante, saldiProgressivi, prevDay,
  type PnTxSnapshot, type PnClosingLite, type PnClosingPrima, type QuadraturaConto, type QuadraturaContante,
} from '../lib/primaNotaQuadratura'
import {
  abbinaStipendi, stipendiRientrati, buildStipendioRow, nomeDipendente, competenzaLabel, competenzeCandidate, STIPENDI_COLUMN_WIDTHS, addebitoBanca,
  type PnSlip, type PnFlusso,
} from '../lib/primaNotaStipendi'
import { prepaidBalances, nettoCarta, conSaldoProgressivo, type PrepaidBalance, debitCardsFromMovements, debitCardLabel, bankShortName,
  parseCardStatementLines, parseTascaAoa, matchStatementDebit, matchRicariche, matchPayables, agganciDaSalvare, buildCartaRow, totaliCarta, sourceLabelOf,
  ISSUER_LABELS, CARTE_COLUMN_WIDTHS, type CardStatementParsed, type CardLine, type PayableLite, type BankMovLite, type AoaCell,
} from '../lib/cartaEstratto'
import { archiviaFile, urlFileArchiviato } from '../lib/archivioFile'
import {
  archiviaExportPrimaNota, eIncompleto, NOTA_INCOMPLETO, caricaDocumentiPrimaNota, caricaInvii, registraInvio, annullaInvio,
  statoInvio, destinatarioProposto, periodoInChiaro,
  type DocumentoPrimaNota, type InvioPrimaNota,
} from '../lib/primaNotaInvii'
import { controlliPerLoStudio, esitoPronta, type Controllo, type DestinazioneControllo } from '../lib/primaNotaPronta'
import { useToast } from '../components/Toast'
import { Modal } from '../components/ui/Modal'
import { useCompany } from '../hooks/useCompany'
import { useAuth } from '../hooks/useAuth'
import { useNavigate } from 'react-router-dom'
import Tooltip from '../components/Tooltip'
import TableScroll from '../components/ui/TableScroll'
import AllegatiMovimento, { contaAllegatiMovimenti, TABELLA_MOVIMENTI, TABELLA_RIGHE_CARTA, type MovimentoLite, type TabellaAllegati } from '../components/AllegatiMovimento'

type BankAccount = { id: string; bank_name: string; account_name: string | null; iban: string | null }
type Supplier = { id: string; ragione_sociale: string | null; name: string | null; partita_iva: string | null }
type MovementRaw = {
  id: string
  transaction_date: string
  amount: number
  currency: string | null
  description: string | null
  reference: string | null
  category: string | null
  note: string | null
  counterpart: string | null
  counterpart_name: string | null
  merchant_name: string | null
  supplier_id: string | null
  bank_account_id: string | null
  bank_accounts?: BankAccount | null
  suppliers?: Supplier | null
  /** raw_data.fetchedAt, raw_data.extra.accountBalanceSnapshot e raw_data.extra.postingDate (select con JSON path) */
  fetched_at?: string | null
  snapshot?: string | number | null
  posting_date?: string | null
}
type Movement = MovementRaw & PnMovement
/** Data su cui si ragiona: quella dell'operazione (A-Cube madeOn) o quella contabile della banca (postingDate, come sull'estratto conto). */
type DateBasis = 'contabile' | 'operazione'
type WinRow = { id: string; bank_account_id: string | null; transaction_date: string; posting_date: string | null; amount: number; fetched_at: string | null; snapshot: number | null }
const addDays = (ymd: string, n: number): string => { const d = new Date(`${ymd}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/**
 * Conti tenuti fuori dalla Prima Nota (bank_accounts.escluso_prima_nota,
 * migration 566). Si legge con select('*') così sui tenant senza la colonna
 * non si rompe niente: nessun conto escluso, come prima.
 */
async function contiEsclusiPrimaNota(companyId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('bank_accounts').select('*').eq('company_id', companyId)
  if (error) { console.warn('[PrimaNota] conti esclusi:', error); return new Set() }
  return new Set(((data ?? []) as Array<{ id: string; escluso_prima_nota?: boolean | null }>).filter(a => a.escluso_prima_nota === true).map(a => a.id))
}
/** Nome foglio Excel valido (max 31 caratteri, senza : \ / ? * [ ]) e unico. */
const sheetName = (name: string, used: Set<string>): string => {
  const base = name.replace(/[:\\/?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Conto'
  let n = base; let i = 2
  while (used.has(n)) { n = `${base.slice(0, 25)} ${i}`; i += 1 }
  used.add(n)
  return n
}
type Pagamento = PnPagamento & { is_placeholder: boolean | null; is_forecast: boolean | null }
type View = 'banca' | 'pagamenti' | 'incassi' | 'dipendenti' | 'carte'
type CardStmt = { id: string; filename: string; file_type: string; source_label: string | null; card_last4: string | null; statement_total: number | null; closing_balance: number | null; settled_bank_transaction_id: string | null; period_year: number | null; period_month: number | null; transaction_count: number | null; file_path: string | null }
type CardTx = CardLine & { id: string; statement_id: string; row_no: number; payable_id: string | null; extra_payable_ids?: string[] | null }
type CardImportItem = { file: File | null; fileName: string; parsed: CardStatementParsed; existing: CardStmt | null; existingLines: number; label: string }
/** Righe da salvare: documento con operazioni e nessuna riga gia' presente per quell'estratto. */
const importable = (it: CardImportItem): boolean => it.parsed.lines.length > 0 && it.existingLines === 0
/** Estratto gia' presente con le righe ma senza documento in Archivio: il file si allega, le righe restano. */
const importNeedsAttach = (it: CardImportItem): boolean => it.existingLines > 0 && !!it.existing && !it.existing.file_path && !!it.file
const r2 = (n: number): number => Math.round(n * 100) / 100
const pad2 = (n: number): string => String(n).padStart(2, '0')
/** Movimenti bancari che possono saldare o ricaricare una carta (addebito estratto, SDD carta, ricarica prepagata). */
const RE_BANCA_CARTA = /CARTA DEL CREDITO COOPERATIVO|RICARICA CARTA|ADD\.?\s*DIRETTO CARTA|ADDEBITO DIRETTO CARTA|BANCA MONTE DEI PASCHI|CARTA DI CREDITO|ESTRATTO CONTO CARTA/i

const MONTHS = [
  { v: 1, l: 'Gennaio' }, { v: 2, l: 'Febbraio' }, { v: 3, l: 'Marzo' }, { v: 4, l: 'Aprile' },
  { v: 5, l: 'Maggio' }, { v: 6, l: 'Giugno' }, { v: 7, l: 'Luglio' }, { v: 8, l: 'Agosto' },
  { v: 9, l: 'Settembre' }, { v: 10, l: 'Ottobre' }, { v: 11, l: 'Novembre' }, { v: 12, l: 'Dicembre' },
]

const fmt = (n: number) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('it-IT') : '—'

// Colori dei badge «Tipo movimento»: verde incassi, rosso fornitori, ambra
// imposte, grigio banca, arancio da chiarire (quello che Sabrina deve guardare).
const KIND_BADGE: Record<MovementKind, string> = {
  fornitore: 'bg-red-50 text-red-700',
  f24: 'bg-amber-100 text-amber-800',
  stipendi: 'bg-violet-100 text-violet-700',
  previdenza: 'bg-violet-50 text-violet-700',
  pos: 'bg-emerald-100 text-emerald-700',
  versamento: 'bg-emerald-50 text-emerald-700',
  carta: 'bg-sky-100 text-sky-700',
  carta_debito: 'bg-sky-50 text-sky-700',
  ricarica_prepagata: 'bg-indigo-100 text-indigo-700',
  finanziamento: 'bg-slate-200 text-slate-700',
  spese_banca: 'bg-slate-100 text-slate-600',
  giroconto: 'bg-slate-100 text-slate-600',
  pegno: 'bg-slate-200 text-slate-700',
  contributo: 'bg-teal-50 text-teal-700',
  incasso_cliente: 'bg-emerald-100 text-emerald-700',
  rimborso: 'bg-teal-100 text-teal-700',
  da_chiarire: 'bg-orange-100 text-orange-800',
}

const FONTE_BADGE: Record<PagamentoFonte, string> = {
  banca: 'bg-emerald-100 text-emerald-700',
  contanti: 'bg-amber-100 text-amber-800',
  carta: 'bg-sky-100 text-sky-700',
  nota_credito: 'bg-violet-100 text-violet-700',
  provvisoria: 'bg-orange-100 text-orange-800',
  chiusa_a_mano: 'bg-slate-200 text-slate-700',
  senza_riscontro: 'bg-red-100 text-red-700',
}

const INCASSO_BADGE: Record<IncassoKind, string> = {
  pos: 'bg-emerald-100 text-emerald-700',
  amex: 'bg-sky-100 text-sky-700',
  versamento: 'bg-amber-100 text-amber-800',
  bonifico: 'bg-teal-100 text-teal-700',
  altro: 'bg-slate-100 text-slate-600',
}
const ATTRIBUZIONE_BADGE: Record<Attribuzione, string> = {
  nota: 'bg-violet-100 text-violet-700',
  chiusura: 'bg-emerald-50 text-emerald-700',
  terminale: 'bg-slate-100 text-slate-600',
  parola_chiave: 'bg-slate-100 text-slate-600',
  da_attribuire: 'bg-orange-100 text-orange-800',
}

// PostgREST IN() ha un limite di URL (~16KB): si spacchetta in blocchi da 200 UUID.
const chunk = <T,>(xs: T[], size = 200): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size))
  return out
}

export default function PrimaNota() {
  const labels = useCompanyLabels()
  // Le intestazioni «Outlet» delle righe (chiavi degli oggetti) si mostrano con la parola del tenant.
  const intest = (h: string): string => (h === 'Outlet' ? labels.pointOfSale : h)
  // Excel accetta nomi di foglio fino a 31 caratteri: un'etichetta lunga non deve bloccare l'export.
  const foglioIncassi = `Incassi per ${labels.pointOfSaleLower}`.slice(0, 31)
  const { company } = useCompany()
  const today = new Date()
  const [year, setYear] = useState<number>(today.getFullYear())
  const [month, setMonth] = useState<number | null>(today.getMonth() + 1)
  const [bankAccountId, setBankAccountId] = useState<string>('all')
  const [view, setView] = useState<View>('banca')
  const [rawMovements, setRawMovements] = useState<Movement[]>([])
  const [dateBasis, setDateBasis] = useState<DateBasis>('contabile')
  const [pagamenti, setPagamenti] = useState<Pagamento[]>([])
  const [lookups, setLookups] = useState<PnLookups>({ bankAccounts: new Map(), bankTx: new Map(), categories: new Map(), outlets: new Map() })
  const [loadingPag, setLoadingPag] = useState(false)
  const [loadingCarte, setLoadingCarte] = useState(false)
  // Filtro a clic dalle card e dalle etichette: «Da chiarire» deve portare
  // SUBITO alle righe da sistemare, non a un numero da interpretare.
  const [kindFilter, setKindFilter] = useState<MovementKind | null>(null)
  const [fonteFilter, setFonteFilter] = useState<PagamentoFonte[] | null>(null)
  // Incassi per outlet: dizionari (canali, outlet, abbinamenti chiusure) e filtro a clic per outlet
  const [incassiLk, setIncassiLk] = useState<IncassiLookups>({ channels: [], outlets: new Map(), closingMatches: new Map(), bankAccounts: new Map() })
  // Contratti Nexi e Amex (codice punto vendita, contratto, codice esercente): foglio «Codici negozi» dell'Excel
  const [contratti, setContratti] = useState<PnContratto[]>([])
  // Colonna «Negozio» (Monica, 08/10/2026): quote del riparto per fornitore e
  // classificazione delle singole fatture, come nel riquadro di Confronto Outlet
  const [negozioLk, setNegozioLk] = useState<NegozioLookup>({ perFornitore: new Map(), perFattura: new Map() })
  // Quadratura: movimenti di una finestra larga intorno al periodo (per i saldi della banca) e chiusure di cassa del periodo
  const [winRaw, setWinRaw] = useState<WinRow[]>([])
  const [closings, setClosings] = useState<PnClosingLite[]>([])
  const [closingsPrima, setClosingsPrima] = useState<PnClosingPrima[]>([])
  // Spiegazione della differenza di quadratura (si apre dal riquadro rosso)
  const [quadSpiega, setQuadSpiega] = useState(false)
  // Dipendenti: buste paga dei mesi candidati (mese prima e mese del pagamento)
  const [slips, setSlips] = useState<PnSlip[]>([])
  // Carte: estratti del periodo (bank_statements doc_kind carta), righe importate, fatture pagate con carta, movimenti banca che le saldano
  const [cardStmts, setCardStmts] = useState<CardStmt[]>([])
  const [fattureEmesse, setFattureEmesse] = useState<PnFatturaEmessa[]>([])
  const [cardTx, setCardTx] = useState<CardTx[]>([])
  const [cardPayables, setCardPayables] = useState<PayableLite[]>([])
  const [cardBankMovs, setCardBankMovs] = useState<BankMovLite[]>([])
  /** Prepagata: saldo iniziale e finale di OGNI estratto della carta (tutti i mesi, non solo il periodo), per statement id. */
  const [prepaidChain, setPrepaidChain] = useState<Map<string, PrepaidBalance>>(new Map())
  const [cardImport, setCardImport] = useState<{ items: CardImportItem[]; busy: boolean } | null>(null)
  const [cardParsing, setCardParsing] = useState(false)
  const cardFileRef = useRef<HTMLInputElement>(null)
  // «Allega il PDF»: estratto gia' presente con le righe ma senza file in Archivio
  const attachFileRef = useRef<HTMLInputElement>(null)
  const attachTarget = useRef<CardStmt | null>(null)
  const { toast } = useToast()
  const [outletFilter, setOutletFilter] = useState<string | null>(null)
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [contiEsclusi, setContiEsclusi] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const companyId = company?.id
  // Messaggio dell'area che non si e' caricata: il banner lo mostra e i pulsanti
  // CSV/Excel restano spenti finche' non si ricarica.
  const msgErrore = (area: string, e: unknown): string => {
    const m = e instanceof Error ? e.message : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)
    return `${area}: ${m}`
  }
  const dateStart = month ? `${year}-${String(month).padStart(2, '0')}-01` : `${year}-01-01`
  // Ultimo giorno del mese in LOCALE (lastDayOfMonthYMD): `.toISOString()` lo spostava a UTC.
  const dateEnd = month ? lastDayOfMonthYMD(year, month) : `${year}-12-31`
  const basisDate = useCallback((m: { transaction_date: string; posting_date?: string | null }) =>
    (dateBasis === 'contabile' && m.posting_date ? m.posting_date : m.transaction_date), [dateBasis])
  // I movimenti del periodo secondo la data scelta: si scarica una finestra di
  // ±15 giorni per data operazione e si filtra qui, così cambiare base non
  // richiede un nuovo scarico. Ordine: conto, data, id (stabile).
  const movements = useMemo<Movement[]>(
    () => rawMovements
      .filter(m => { const d = basisDate(m); return d >= dateStart && d <= dateEnd })
      .sort((a, b) => (a.bank_accounts?.bank_name ?? '').localeCompare(b.bank_accounts?.bank_name ?? '', 'it') || basisDate(a).localeCompare(basisDate(b)) || a.id.localeCompare(b.id)),
    [rawMovements, basisDate, dateStart, dateEnd],
  )

  const loadBankAccounts = useCallback(async () => {
    if (!companyId) return
    const [{ data }, esclusi] = await Promise.all([
      supabase
        .from('bank_accounts')
        .select('id, bank_name, account_name, iban')
        .eq('company_id', companyId)
        .order('bank_name'),
      contiEsclusiPrimaNota(companyId),
    ])
    setBankAccounts(((data ?? []) as BankAccount[]).filter(a => !esclusi.has(a.id)))
    setContiEsclusi(esclusi)
  }, [companyId])

  const loadMovements = useCallback(async () => {
    if (!companyId) return
    setLoading(true); setError(null)
    try {
      // Finestra di ±15 giorni per data operazione: la data contabile della banca
      // può cadere qualche giorno dopo (fino a 7 visti finora), il filtro per
      // data scelta è lato client.
      const winStart = addDays(dateStart, -15)
      const winEnd = addDays(dateEnd, 15)

      // Paginato: prima un `.limit(5000)` troncava SILENZIOSAMENTE l'estratto (su piu'
      // conti "Tutto l'anno" e' realistico superare 5.000 movimenti): KPI ed export
      // CSV/XLSX per la commercialista risultavano incompleti senza alcun avviso. Ora
      // si scarica tutto in blocchi da 1000. Ordine stabile (data + id) per non
      // perdere/duplicare righe al confine tra le pagine.
      const baseMovs = await fetchAllPaged<MovementRaw>(
        (from, to) => {
          let q = supabase
            .from('bank_transactions')
            .select(`
              id, transaction_date, amount, currency, description, reference, category, note,
              counterpart, counterpart_name, merchant_name, supplier_id, bank_account_id,
              fetched_at:raw_data->>fetchedAt, snapshot:raw_data->extra->>accountBalanceSnapshot, posting_date:raw_data->extra->>postingDate,
              bank_accounts!inner(id, bank_name, account_name, iban),
              suppliers(id, ragione_sociale, name, partita_iva)
            `)
            .eq('company_id', companyId)
            .gte('transaction_date', winStart)
            .lte('transaction_date', winEnd)
            .order('transaction_date', { ascending: true })
            .order('id', { ascending: true })
          if (bankAccountId !== 'all') q = q.eq('bank_account_id', bankAccountId)
          return q.range(from, to)
        },
        'bank_transactions',
      ) as unknown as MovementRaw[]

      // Fatture e scadenze fiscali agganciate al movimento (FK bank_transaction_id,
      // che PostgREST non risolve in embed): fetch separato e join lato client.
      // TUTTE le fatture per movimento: una RiBa o una distinta CBI ne salda decine.
      // Più gli agganci del registro di riconciliazione (reconciliation_log,
      // stato applied): un acconto agganciato «solo aggancio» (Wolf 07/08, fattura
      // 218) non porta il bank_transaction_id sulla fattura, ma è un pagamento
      // fornitore a tutti gli effetti e deve uscire come tale.
      const btIds = baseMovs.map(m => m.id).filter(Boolean)
      const payMap = new Map<string, PnPayable[]>()
      const fdMap = new Map<string, PnFiscalDeadline[]>()
      if (btIds.length > 0) {
        const chunks = chunk(btIds)
        const [payResults, fdResults, logResults] = await Promise.all([
          Promise.all(chunks.map(ids => supabase
            .from('payables')
            .select('id, bank_transaction_id, invoice_number, supplier_name, supplier_vat, gross_amount, invoice_date, amount_paid, installment_number, installment_total, payment_method, supplier_id, electronic_invoice_id')
            .in('bank_transaction_id', ids)
            .order('invoice_number', { ascending: true }))),
          Promise.all(chunks.map(ids => supabase
            .from('fiscal_deadlines')
            .select('bank_transaction_id, title, f24_code, tax_period, deadline_type')
            .in('bank_transaction_id', ids))),
          Promise.all(chunks.map(ids => supabase
            .from('reconciliation_log')
            .select('bank_transaction_id, payable_id, status, payables(id, invoice_number, supplier_name, supplier_vat, gross_amount, invoice_date, amount_paid, installment_number, installment_total, payment_method, supplier_id, electronic_invoice_id)')
            .in('bank_transaction_id', ids)
            .eq('status', 'applied'))),
        ])
        const seen = new Set<string>()
        for (const p of payResults.flatMap(r => r.data ?? [])) {
          if (!p.bank_transaction_id) continue
          seen.add(`${p.bank_transaction_id}:${p.id}`)
          const list = payMap.get(p.bank_transaction_id) ?? []
          list.push({ invoice_number: p.invoice_number, supplier_name: p.supplier_name, supplier_vat: p.supplier_vat, gross_amount: p.gross_amount, invoice_date: p.invoice_date, amount_paid: p.amount_paid, installment_number: p.installment_number, installment_total: p.installment_total, payment_method: p.payment_method, supplier_id: p.supplier_id, electronic_invoice_id: p.electronic_invoice_id })
          payMap.set(p.bank_transaction_id, list)
        }
        type LogRow = { bank_transaction_id: string | null; payable_id: string | null; payables: { id: string; invoice_number: string | null; supplier_name: string | null; supplier_vat: string | null; gross_amount: number | null; invoice_date: string | null; amount_paid: number | null; installment_number: number | null; installment_total: number | null; payment_method: string | null; supplier_id: string | null; electronic_invoice_id: string | null } | null }
        for (const l of logResults.flatMap(r => (r.data ?? []) as unknown as LogRow[])) {
          const p = l.payables
          if (!l.bank_transaction_id || !p || seen.has(`${l.bank_transaction_id}:${p.id}`)) continue
          seen.add(`${l.bank_transaction_id}:${p.id}`)
          const list = payMap.get(l.bank_transaction_id) ?? []
          list.push({ invoice_number: p.invoice_number, supplier_name: p.supplier_name, supplier_vat: p.supplier_vat, gross_amount: p.gross_amount, invoice_date: p.invoice_date, amount_paid: p.amount_paid, installment_number: p.installment_number, installment_total: p.installment_total, payment_method: p.payment_method, supplier_id: p.supplier_id, electronic_invoice_id: p.electronic_invoice_id })
          payMap.set(l.bank_transaction_id, list)
        }
        for (const f of fdResults.flatMap(r => r.data ?? [])) {
          if (!f.bank_transaction_id) continue
          const list = fdMap.get(f.bank_transaction_id) ?? []
          list.push({ title: f.title, f24_code: f.f24_code, tax_period: f.tax_period, deadline_type: f.deadline_type })
          fdMap.set(f.bank_transaction_id, list)
        }
      }
      const esclusi = await contiEsclusiPrimaNota(companyId)
      const mapped = baseMovs.filter(m => !m.bank_account_id || !esclusi.has(m.bank_account_id)).map(m => ({
        ...m,
        supplier: m.suppliers ? { name: m.suppliers.ragione_sociale ?? m.suppliers.name, partita_iva: m.suppliers.partita_iva } : null,
        payables: payMap.get(m.id) ?? [],
        fiscal_deadlines: fdMap.get(m.id) ?? [],
      }))
      // Netto restituito e rinviato: l'entrata diventa «Stipendi» e la
      // disposizione di rinvio non resta fra quelle senza buste.
      const rientri = stipendiRientrati(mapped.map(m => ({
        id: m.id, transaction_date: m.transaction_date, amount: Number(m.amount), description: m.description,
        bank_account_id: m.bank_account_id, kind: classifyMovement(m),
      })))
      setRawMovements(mapped.map(m => (rientri.has(m.id) ? { ...m, stipendio_rientrato: rientri.get(m.id) ?? null } : m)))
    } catch (e) {
      // Estrae messaggio leggibile da Error, oggetti Supabase ({message,details,code}), o stringifica
      let msg: string
      if (e instanceof Error) msg = e.message
      else if (e && typeof e === 'object' && 'message' in e) msg = String((e as { message: unknown }).message)
      else { try { msg = JSON.stringify(e) } catch { msg = String(e) } }
      setError(msg)
      // I movimenti del periodo precedente NON restano a video: erano ancora in
      // memoria quando il 18/09/2026 la Prima Nota di agosto e' stata scaricata
      // dopo un caricamento fallito, e il file per la commercialista e' uscito
      // con i soli movimenti dal 17 in poi (la finestra di settembre) sotto
      // un'intestazione che diceva «dal 01/08 al 31/08».
      setRawMovements([])
    } finally {
      setLoading(false)
    }
  }, [companyId, dateStart, dateEnd, bankAccountId])

  // Fatture pagate nel periodo (passo B): payables per payment_date, con i
  // dizionari per conto, movimento riscontrato, categoria e outlet. Il filtro
  // conto e l'esclusione di segnaposto/previsioni sono lato client
  // (includePagamento), così la regola sta in un posto solo e testato.
  const loadPagamenti = useCallback(async () => {
    if (!companyId) return
    setLoadingPag(true)
    try {
      const dateStart = month ? `${year}-${String(month).padStart(2, '0')}-01` : `${year}-01-01`
      const dateEnd = month ? lastDayOfMonthYMD(year, month) : `${year}-12-31`
      const rows = await fetchAllPaged<Pagamento>(
        (from, to) => supabase
          .from('payables')
          .select(`
            id, payment_date, invoice_number, invoice_date, supplier_name, supplier_vat,
            net_amount, vat_amount, gross_amount, amount_paid, withholding_amount,
            payment_method, payment_method_label, status, closed_manually, manual_close_reason,
            is_provisional_paid, installment_number, installment_total,
            bank_transaction_id, payment_bank_account_id, cost_category_id, outlet_id,
            is_placeholder, is_forecast
          `)
          .eq('company_id', companyId)
          .gte('payment_date', dateStart)
          .lte('payment_date', dateEnd)
          .order('payment_date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
        'payables',
      ) as unknown as Pagamento[]

      const txIds = Array.from(new Set(rows.map(r => r.bank_transaction_id).filter((x): x is string => !!x)))
      const [txResults, catRes, outRes, accRes] = await Promise.all([
        Promise.all(chunk(txIds).map(ids => supabase
          .from('bank_transactions')
          .select('id, transaction_date, bank_account_id, description')
          .in('id', ids))),
        supabase.from('cost_categories').select('id, name, ce_account_code').eq('company_id', companyId),
        supabase.from('outlets').select('id, code, name').eq('company_id', companyId),
        supabase.from('bank_accounts').select('id, bank_name, iban').eq('company_id', companyId),
      ])
      const lk: PnLookups = { bankAccounts: new Map(), bankTx: new Map(), categories: new Map(), outlets: new Map() }
      for (const t of txResults.flatMap(r => r.data ?? [])) lk.bankTx.set(t.id, { transaction_date: t.transaction_date, bank_account_id: t.bank_account_id, description: t.description })
      for (const c of catRes.data ?? []) lk.categories.set(c.id, { name: c.name, ce_account_code: c.ce_account_code })
      for (const o of outRes.data ?? []) lk.outlets.set(o.id, { code: o.code, name: o.name })
      for (const a of accRes.data ?? []) lk.bankAccounts.set(a.id, { bank_name: a.bank_name, iban: a.iban })
      setLookups(lk)
      setPagamenti(sortPagamenti(rows))
    } catch (e) {
      console.error('[PrimaNota] pagamenti:', e)
      setPagamenti([])
      setError(msgErrore('pagamenti', e))
    } finally {
      setLoadingPag(false)
    }
  }, [companyId, year, month])

  // Dizionari per gli incassi (passo C): canali con codice terminale e parola
  // chiave, outlet, conti e gli abbinamenti già fatti dal riscontro notturno
  // chiusure ↔ banca per i movimenti del periodo. Le entrate stesse sono già
  // in `movements`: qui si carica solo ciò che serve ad attribuirle.
  const loadIncassiLookups = useCallback(async (movementIds: string[]) => {
    if (!companyId) return
    try {
      const [chRes, outRes, accRes, matchResults] = await Promise.all([
        supabase.from('outlet_payment_channels').select('id, outlet_id, kind, label, terminal_code, bank_account_id, is_active').eq('company_id', companyId),
        supabase.from('outlets').select('id, code, name').eq('company_id', companyId),
        supabase.from('bank_accounts').select('id, bank_name, iban').eq('company_id', companyId),
        Promise.all(chunk(movementIds).map(ids => supabase
          .from('closing_bank_matches')
          .select('bank_transaction_id, match_type, reference_date, outlet_daily_closings!inner(outlet_id, closing_date)')
          .in('bank_transaction_id', ids))),
      ])
      const lk: IncassiLookups = { channels: [], outlets: new Map(), closingMatches: new Map(), bankAccounts: new Map() }
      lk.channels = (chRes.data ?? []).map(c => ({ id: c.id, outlet_id: c.outlet_id, kind: c.kind, label: c.label, terminal_code: c.terminal_code, bank_account_id: c.bank_account_id, is_active: c.is_active }))
      for (const o of outRes.data ?? []) lk.outlets.set(o.id, { code: o.code, name: o.name })
      for (const a of accRes.data ?? []) lk.bankAccounts.set(a.id, { bank_name: a.bank_name, iban: a.iban })
      type MatchRow = { bank_transaction_id: string; match_type: string; reference_date: string | null; outlet_daily_closings: { outlet_id: string; closing_date: string } | null }
      for (const m of matchResults.flatMap(r => (r.data ?? []) as unknown as MatchRow[])) {
        const c = m.outlet_daily_closings
        if (!c) continue
        lk.closingMatches.set(m.bank_transaction_id, { outlet_id: c.outlet_id, closing_date: m.reference_date ?? c.closing_date, match_type: m.match_type })
      }
      setIncassiLk(lk)
      const { data: ctr } = await supabase.from('acquirer_contracts').select('outlet_id, acquirer, merchant_code, payment_contract, settlement_mode, is_active').eq('company_id', companyId).limit(500)
      setContratti(((ctr ?? []) as PnContratto[]))
    } catch (e) {
      console.error('[PrimaNota] incassi:', e)
      setError(msgErrore('incassi', e))
    }
  }, [companyId])

  // Dati per la quadratura: i movimenti di una finestra larga (45 giorni prima,
  // 15 dopo) con solo data, importo, scarico e saldo allo scarico, per ricavare
  // i saldi della banca ai confini del periodo; le chiusure di cassa del
  // periodo, con la somma delle righe «Contanti», per il lato cassa.
  const loadQuadraturaData = useCallback(async () => {
    if (!companyId) return
    try {
      let winQ = supabase
        .from('bank_transactions')
        .select('id, bank_account_id, transaction_date, amount, fetched_at:raw_data->>fetchedAt, snapshot:raw_data->extra->>accountBalanceSnapshot, posting_date:raw_data->extra->>postingDate')
        .eq('company_id', companyId)
        .gte('transaction_date', addDays(dateStart, -45))
        .lte('transaction_date', addDays(dateEnd, 15))
      if (bankAccountId !== 'all') winQ = winQ.eq('bank_account_id', bankAccountId)
      const [preRes, clRes, prevRes] = await Promise.all([
        winQ.limit(10000),
        supabase
          .from('outlet_daily_closings')
          .select('id, outlet_id, closing_date, status, cash_deposit, deposit_bank_amount, deposit_bank_status, cash_expenses, customer_refunds, cash_float_opening, cash_pending_opening, cash_float_declared, cash_pending_declared')
          .eq('company_id', companyId)
          .gte('closing_date', dateStart)
          .lte('closing_date', dateEnd)
          .neq('status', 'bozza')
          .limit(5000),
        // Ultime chiusure prima del periodo: il fondo che hanno lasciato in
        // cassa è il fondo d'apertura quando la prima chiusura non lo scrive.
        supabase
          .from('outlet_daily_closings')
          .select('outlet_id, closing_date, cash_float_declared, cash_pending_declared')
          .eq('company_id', companyId)
          .gte('closing_date', addDays(dateStart, -31))
          .lt('closing_date', dateStart)
          .neq('status', 'bozza')
          .limit(5000),
      ])
      if (prevRes.error) console.warn('[PrimaNota] chiusure prima del periodo:', prevRes.error)
      setClosingsPrima((prevRes.data ?? []) as PnClosingPrima[])
      type PreRow = { id: string; bank_account_id: string | null; transaction_date: string; posting_date: string | null; amount: number; fetched_at: string | null; snapshot: string | number | null }
      const esclusi = await contiEsclusiPrimaNota(companyId)
      setWinRaw(((preRes.data ?? []) as unknown as PreRow[]).filter(r => !r.bank_account_id || !esclusi.has(r.bank_account_id)).map(r => ({
        id: r.id, bank_account_id: r.bank_account_id, transaction_date: r.transaction_date, posting_date: r.posting_date || null, amount: Number(r.amount),
        fetched_at: r.fetched_at, snapshot: r.snapshot == null || r.snapshot === '' ? null : Number(r.snapshot),
      })))
      const cls = clRes.data ?? []
      const cashByClosing = new Map<string, number>()
      if (cls.length > 0) {
        const lineResults = await Promise.all(chunk(cls.map(c => c.id)).map(ids => supabase
          .from('outlet_daily_closing_lines')
          .select('closing_id, amount, outlet_payment_channels!inner(kind)')
          .in('closing_id', ids)
          .eq('outlet_payment_channels.kind', 'contanti')))
        for (const l of lineResults.flatMap(r => (r.data ?? []) as unknown as Array<{ closing_id: string; amount: number }>)) {
          cashByClosing.set(l.closing_id, (cashByClosing.get(l.closing_id) ?? 0) + Number(l.amount))
        }
      }
      setClosings(cls.map(c => ({
        outlet_id: c.outlet_id, closing_date: c.closing_date, status: c.status,
        cash_deposit: c.cash_deposit, deposit_bank_amount: c.deposit_bank_amount, deposit_bank_status: c.deposit_bank_status,
        cash_expenses: c.cash_expenses, customer_refunds: c.customer_refunds,
        cash_float_opening: c.cash_float_opening, cash_pending_opening: c.cash_pending_opening,
        cash_float_declared: c.cash_float_declared, cash_pending_declared: c.cash_pending_declared,
        contanti: cashByClosing.get(c.id) ?? 0,
      })))
    } catch (e) {
      console.error('[PrimaNota] quadratura:', e)
      setWinRaw([]); setClosings([]); setClosingsPrima([])
      setError(msgErrore('quadratura', e))
    }
  }, [companyId, dateStart, dateEnd, bankAccountId])

  // Buste paga dei mesi che un pagamento del periodo può saldare: per ogni
  // mese del periodo, il mese stesso e quello prima (a gennaio, dicembre
  // dell'anno prima). Nome e cognome dall'anagrafica dipendenti.
  const loadSlips = useCallback(async () => {
    if (!companyId) return
    try {
      const months = month ? [month] : Array.from({ length: 12 }, (_, i) => i + 1)
      const pairs = new Map<string, { year: number; month: number }>()
      for (const mm of months) for (const c of competenzeCandidate(`${year}-${String(mm).padStart(2, '0')}-01`)) pairs.set(`${c.year}-${c.month}`, c)
      const orExpr = [...pairs.values()].map(c => `and(year.eq.${c.year},month.eq.${c.month})`).join(',')
      const { data, error: err } = await supabase
        .from('employee_cost_slips')
        .select('id, employee_id, year, month, tipo, netto, outlet_code, employees(cognome, nome, last_name, first_name)')
        .eq('company_id', companyId)
        .or(orExpr)
        .limit(5000)
      if (err) throw err
      type SlipRow = { id: string; employee_id: string | null; year: number; month: number; tipo: string | null; netto: number | null; outlet_code: string | null; employees: { cognome: string | null; nome: string | null; last_name: string | null; first_name: string | null } | null }
      setSlips(((data ?? []) as unknown as SlipRow[]).map(r => ({
        id: r.id, employee_id: r.employee_id, year: r.year, month: r.month, tipo: r.tipo, netto: r.netto == null ? null : Number(r.netto), outlet_code: r.outlet_code,
        cognome: r.employees?.cognome || r.employees?.last_name || null, nome: r.employees?.nome || r.employees?.first_name || null,
      })))
    } catch (e) {
      console.error('[PrimaNota] buste paga:', e)
      setSlips([])
      setError(msgErrore('buste paga', e))
    }
  }, [companyId, year, month])

  type PayRow = { id: string; payment_date: string | null; invoice_date: string | null; gross_amount: number | string; invoice_number: string | null; payment_method: string | null; supplier_id: string | null; supplier_name?: string | null; electronic_invoice_id: string | null; suppliers: { ragione_sociale: string | null; name: string | null } | null }
  const payLite = (rows: PayRow[], soloConNome = false): PayableLite[] => rows.map(p => ({ id: p.id, payment_date: p.payment_date, invoice_date: p.invoice_date, gross_amount: Number(p.gross_amount), invoice_number: p.invoice_number, payment_method: p.payment_method, supplier_name: p.suppliers?.ragione_sociale ?? p.suppliers?.name ?? p.supplier_name ?? null, supplier_id: p.supplier_id, electronic_invoice_id: p.electronic_invoice_id, ...(soloConNome ? { soloConNome: true } : {}) }))
  const PAY_SELECT = 'id, payment_date, invoice_date, gross_amount, invoice_number, payment_method, supplier_id, supplier_name, electronic_invoice_id, suppliers(ragione_sociale, name)'
  // Fatture che una spesa sulla carta puo' pagare (Monica, 26/11/2026: 2.925,05
  // di carte senza dettaglio, quasi tutte con la fattura nel cassetto):
  //  1. scadenze con pagamento a carta, pagate o ancora aperte (la data di
  //     pagamento manca finche' l'estratto non e' addebitato: Servizi e
  //     Gestioni Italia, 110,09 sulla Tasca, restava fuori);
  //  2. scadenze aperte con un altro metodo, che in realta' sono state pagate
  //     con la carta (Omnitekstore, bonifico «scaduto»): solo con il nome;
  //  3. autofatture reverse charge (TD17, TD18, TD19) di fornitori esteri
  //     pagati con la carta (Indeed, Bizay): la carta paga l'imponibile, lo
  //     Scadenzario non ha una riga. Solo con il nome. Non si scrive niente.
  const loadCardPayables = useCallback(async (from: string, to: string): Promise<PayableLite[]> => {
    if (!companyId) return []
    const da = addDays(from, -105); const a = addDays(to, 45)
    const [pagate, aperteCarta, aperteAltro, rc] = await Promise.all([
      supabase.from('payables').select(PAY_SELECT).eq('company_id', companyId)
        .in('payment_method', ['carta_credito', 'carta_debito']).gte('payment_date', da).lte('payment_date', a).limit(2000),
      supabase.from('payables').select(PAY_SELECT).eq('company_id', companyId)
        .in('payment_method', ['carta_credito', 'carta_debito']).is('payment_date', null).gte('invoice_date', da).lte('invoice_date', a).limit(2000),
      supabase.from('payables').select(PAY_SELECT).eq('company_id', companyId)
        .not('payment_method', 'in', '(carta_credito,carta_debito)').in('status', ['da_pagare', 'scaduto', 'in_scadenza', 'parziale']).gte('invoice_date', da).lte('invoice_date', a).limit(2000),
      supabase.from('electronic_invoices').select('id, invoice_number, invoice_date, supplier_name, net_amount, tipo_documento').eq('company_id', companyId)
        .in('tipo_documento', ['TD17', 'TD18', 'TD19']).gte('invoice_date', da).lte('invoice_date', a).limit(2000),
    ])
    const out = [
      ...payLite((pagate.data ?? []) as unknown as PayRow[]),
      ...payLite((aperteCarta.data ?? []) as unknown as PayRow[]),
      ...payLite((aperteAltro.data ?? []) as unknown as PayRow[], true),
      ...((rc.data ?? []) as Array<{ id: string; invoice_number: string | null; invoice_date: string | null; supplier_name: string | null; net_amount: number | string | null; tipo_documento: string | null }>)
        .filter(e => Number(e.net_amount) > 0)
        .map((e): PayableLite => ({ id: `ei:${e.id}`, payment_date: null, invoice_date: e.invoice_date, gross_amount: Number(e.net_amount), supplier_name: e.supplier_name, invoice_number: `${e.invoice_number ?? '?'} (autofattura ${e.tipo_documento})`, payment_method: 'carta_credito', supplier_id: null, electronic_invoice_id: e.id, soloConNome: true })),
    ]
    const visti = new Set<string>()
    return out.filter(p => (visti.has(p.id) ? false : (visti.add(p.id), true)))
  }, [companyId])
  const loadCardBankMovs = useCallback(async (from: string, to: string): Promise<BankMovLite[]> => {
    if (!companyId) return []
    const { data } = await supabase.from('bank_transactions').select('id, transaction_date, amount, description').eq('company_id', companyId)
      .lt('amount', 0).gte('transaction_date', from).lte('transaction_date', addDays(to, 75)).limit(10000)
    return ((data ?? []) as BankMovLite[]).filter(m => RE_BANCA_CARTA.test(m.description ?? '')).map(m => ({ ...m, amount: Number(m.amount) }))
  }, [companyId])

  // Righe degli estratti carta. extra_payable_ids (migration 472: una spesa che
  // paga piu' scadenze) puo' mancare dove la migration non c'e': si rilegge senza.
  const leggiRigheCarta = useCallback(async (ids: string[]) => {
    const base = 'id, statement_id, row_no, card_last4, purchase_date, posting_date, description, amount, fee, currency, original_amount, payable_id'
    const conAltre = await supabase.from('card_transactions').select(`${base}, extra_payable_ids`).in('statement_id', ids).order('purchase_date').order('row_no').limit(10000)
    // Si rilegge senza la colonna solo se manca davvero (42703); ogni altro errore resta quello vero.
    if (!conAltre.error || (conAltre.error.code !== '42703' && !/extra_payable_ids/.test(conAltre.error.message ?? ''))) return conAltre
    return supabase.from('card_transactions').select(base).in('statement_id', ids).order('purchase_date').order('row_no').limit(10000)
  }, [])

  // Carte: gli estratti del periodo con le righe importate, il file archiviato
  // (per leggerlo da qui), le fatture pagate con carta intorno al periodo e i
  // movimenti banca che possono saldare gli estratti (fino a 75 giorni dopo).
  const loadCarte = useCallback(async () => {
    if (!companyId) return
    setLoadingCarte(true)
    try {
      let q = supabase.from('bank_statements')
        .select('id, filename, file_type, source_label, card_last4, statement_total, closing_balance, settled_bank_transaction_id, period_year, period_month, transaction_count, file_url')
        .eq('company_id', companyId).eq('doc_kind', 'carta')
      // I mesi del periodo e i due prima: l'estratto della carta di credito di un
      // mese si addebita il mese dopo (BCC verso il 25), e va nel file del mese in
      // cui esce dalla banca, accanto all'addebito (Monica, 26/11/2026: la carta di
      // settembre addebitata il 26/10 non aveva il dettaglio nel file di ottobre).
      // Quali tenere lo decide `carte`, quando l'addebito e' trovato.
      const mesi: Array<[number, number]> = []
      const primo = month ?? 1
      const ultimo = month ?? 12
      for (let k = -2; k <= ultimo - primo; k++) {
        const d = new Date(year, primo - 1 + k, 1)
        mesi.push([d.getFullYear(), d.getMonth() + 1])
      }
      q = q.or(mesi.map(([y, mm]) => `and(period_year.eq.${y},period_month.eq.${mm})`).join(','))
      const { data: st, error: e1 } = await q.order('source_label').order('period_month').limit(500)
      if (e1) throw e1
      type StRow = Omit<CardStmt, 'file_path'> & { file_url: string | null }
      const stmts = (st ?? []) as unknown as StRow[]
      const ids = stmts.map(x => x.id)
      const names = stmts.map(x => x.filename)
      const [txRes, impRes, pays, movs] = await Promise.all([
        ids.length > 0 ? leggiRigheCarta(ids) : Promise.resolve({ data: [], error: null }),
        names.length > 0 ? supabase.from('bank_imports').select('file_name, file_path').eq('company_id', companyId).in('file_name', names).limit(500) : Promise.resolve({ data: [], error: null }),
        loadCardPayables(dateStart, dateEnd),
        loadCardBankMovs(dateStart, dateEnd),
      ])
      if (txRes.error) throw txRes.error
      const pathByName = new Map<string, string>()
      for (const i of (impRes.data ?? []) as Array<{ file_name: string | null; file_path: string | null }>) if (i.file_name && i.file_path) pathByName.set(i.file_name, i.file_path)
      setCardStmts(stmts.map(x => ({ ...x, statement_total: x.statement_total == null ? null : Number(x.statement_total), closing_balance: x.closing_balance == null ? null : Number(x.closing_balance), file_path: x.file_url ?? pathByName.get(x.filename) ?? null })))
      const tx = ((txRes.data ?? []) as unknown as CardTx[]).map(t => ({ ...t, amount: Number(t.amount), fee: Number(t.fee), original_amount: t.original_amount == null ? null : Number(t.original_amount) }))
      setCardTx(tx)
      // Fatture agganciate all'import ma fuori dalla finestra: si caricano per id
      const missing = [...new Set(tx.flatMap(t => [t.payable_id, ...(t.extra_payable_ids ?? [])]).filter((x): x is string => !!x && !pays.some(p => p.id === x)))]
      let extra: PayableLite[] = []
      if (missing.length > 0) {
        const res = await Promise.all(chunk(missing).map(idsChunk => supabase.from('payables').select(PAY_SELECT).in('id', idsChunk)))
        extra = payLite(res.flatMap(r => (r.data ?? []) as unknown as PayRow[]))
      }
      setCardPayables([...pays, ...extra])
      setCardBankMovs(movs)
      // Prepagata: il saldo di un mese dipende da tutti gli estratti precedenti
      // (e dalla Disponibilita' del PDF che fa da ancora), quindi si leggono
      // TUTTI gli estratti della carta prepagata, non solo quelli del periodo.
      const { data: allPre } = await supabase.from('bank_statements').select('id, period_year, period_month, closing_balance')
        .eq('company_id', companyId).eq('doc_kind', 'carta').ilike('source_label', '%prepagat%').limit(500)
      const preIds = ((allPre ?? []) as Array<{ id: string }>).map(x => x.id)
      const preTx = preIds.length > 0
        ? (await Promise.all(chunk(preIds).map(idsChunk => supabase.from('card_transactions').select('statement_id, amount, fee').in('statement_id', idsChunk).limit(10000)))).flatMap(r => (r.data ?? []) as Array<{ statement_id: string; amount: number | string; fee: number | string }>)
        : []
      const nettoById = new Map<string, number>()
      for (const id of preIds) nettoById.set(id, nettoCarta(preTx.filter(t => t.statement_id === id).map(t => ({ amount: Number(t.amount), fee: Number(t.fee) }))))
      setPrepaidChain(prepaidBalances(((allPre ?? []) as Array<{ id: string; period_year: number | null; period_month: number | null; closing_balance: number | string | null }>)
        .filter(x => (preTx.some(t => t.statement_id === x.id) || x.closing_balance != null))
        .map(x => ({ key: x.id, period: x.period_year && x.period_month ? { year: x.period_year, month: x.period_month } : null, netto: nettoById.get(x.id) ?? 0, available_balance: x.closing_balance == null ? null : Number(x.closing_balance) }))))
    } catch (e) {
      console.error('[PrimaNota] carte:', e)
      setCardStmts([]); setCardTx([])
      setError(msgErrore('carte', e))
    } finally {
      setLoadingCarte(false)
    }
  }, [companyId, year, month, dateStart, dateEnd, loadCardPayables, loadCardBankMovs, leggiRigheCarta])

  useEffect(() => { loadBankAccounts() }, [loadBankAccounts])
  useEffect(() => { loadQuadraturaData() }, [loadQuadraturaData])
  useEffect(() => { loadSlips() }, [loadSlips])
  useEffect(() => { loadCarte() }, [loadCarte])
  // Fatture emesse dall'azienda: un bonifico in entrata che ne paga una la porta
  // accanto nel file (numero, data, cliente). Se la tabella manca (Made), niente.
  useEffect(() => {
    if (!companyId) return
    let vivo = true
    void (async () => {
      const { data, error: e } = await supabase.from('active_invoices').select('id, invoice_number, invoice_date, client_name, total_amount, outlet_id')
        .eq('company_id', companyId).gte('invoice_date', addDays(dateStart, -120)).lte('invoice_date', addDays(dateEnd, 5)).limit(5000)
      if (!vivo) return
      if (e) { console.error('[PrimaNota] fatture emesse:', e); setFattureEmesse([]); return }
      setFattureEmesse(((data ?? []) as Array<Omit<PnFatturaEmessa, 'total_amount'> & { total_amount: number | string | null }>).map(f => ({ ...f, total_amount: Number(f.total_amount ?? 0) })))
    })()
    return () => { vivo = false }
  }, [companyId, dateStart, dateEnd])
  const fatturaEmessaById = useMemo(() => {
    const out = new Map<string, PnFatturaEmessa>()
    if (fattureEmesse.length === 0) return out
    for (const m of movements) {
      if (m.amount <= 0 || m.payables.length > 0) continue
      const f = fatturaEmessaDelBonifico({ amount: m.amount, description: m.description, transaction_date: m.transaction_date }, fattureEmesse)
      if (f) out.set(m.id, f)
    }
    return out
  }, [movements, fattureEmesse])
  useEffect(() => { loadMovements() }, [loadMovements])
  useEffect(() => { loadPagamenti() }, [loadPagamenti])
  useEffect(() => { loadIncassiLookups(movements.filter(m => m.amount > 0).map(m => m.id)) }, [movements, loadIncassiLookups])

  // Quote per negozio dei fornitori (v_quote_negozio_fornitore, migrazione 295)
  // e outlet delle fatture classificate una per una (invoice_cost_overrides).
  // NON usare v_negozio_fattura (negozio letto dal documento): Prima Nota e file
  // delle fatture d'acquisto hanno vite separate (Patrizio, 15/10/2026).
  useEffect(() => {
    if (!companyId) return
    let vivo = true
    const invoiceIds = Array.from(new Set([...movements.flatMap(m => m.payables.map(p => p.electronic_invoice_id)), ...cardPayables.map(p => p.electronic_invoice_id)].filter((x): x is string => !!x)))
    void (async () => {
      try {
        const [qRes, ovResults] = await Promise.all([
          supabase.from('v_quote_negozio_fornitore').select('supplier_id, outlet_id, pct').eq('company_id', companyId).range(0, 19999),
          Promise.all(chunk(invoiceIds).map(ids => supabase.from('invoice_cost_overrides').select('invoice_id, outlet_id').in('invoice_id', ids))),
        ])
        if (!vivo) return
        if (qRes.error) throw qRes.error
        const perFornitore = new Map<string, QuotaNegozio[]>()
        for (const r of qRes.data ?? []) {
          if (!r.supplier_id || !r.outlet_id) continue
          const list = perFornitore.get(r.supplier_id) ?? []
          list.push({ outlet_id: r.outlet_id, pct: Number(r.pct) || 0 })
          perFornitore.set(r.supplier_id, list)
        }
        const perFattura = new Map<string, string>()
        for (const r of ovResults.flatMap(x => x.data ?? [])) perFattura.set(r.invoice_id, r.outlet_id)
        setNegozioLk({ perFornitore, perFattura })
      } catch (e) {
        // La colonna resta vuota: la Prima Nota funziona lo stesso.
        console.error('[PrimaNota] negozio:', e)
      }
    })()
    return () => { vivo = false }
  }, [companyId, movements, cardPayables])

  // Fatture pagate visibili con il filtro conto corrente
  const pagamentiVisibili = useMemo(
    () => pagamenti.filter(p => includePagamento(p, lookups, bankAccountId, contiEsclusi)),
    [pagamenti, lookups, bankAccountId, contiEsclusi],
  )
  const pagRows = useMemo(() => pagamentiVisibili.map(p => buildPagamentoRow(p, lookups, fmtDate)), [pagamentiVisibili, lookups])
  const pagByFonte = useMemo(() => summarizePagamenti(pagamentiVisibili), [pagamentiVisibili])
  const pagTotale = useMemo(() => pagamentiVisibili.reduce((s, p) => s + importoPagato(p), 0), [pagamentiVisibili])
  const senzaRiscontro = useMemo(
    () => pagamentiVisibili.filter(p => { const f = fonteOf(p); return f === 'senza_riscontro' || f === 'provvisoria' }).length,
    [pagamentiVisibili],
  )

  // Righe mostrate in tabella: quelle del filtro a clic, se attivo. Gli export
  // restano sempre completi (la commercialista riceve tutto il periodo).
  const movementsShown = useMemo(
    () => kindFilter ? movements.filter(m => classifyMovement(m) === kindFilter) : movements,
    [movements, kindFilter],
  )
  const pagamentiShown = useMemo(
    () => fonteFilter ? pagamentiVisibili.filter(p => fonteFilter.includes(fonteOf(p))) : pagamentiVisibili,
    [pagamentiVisibili, fonteFilter],
  )
  const pagRowsShown = useMemo(() => pagamentiShown.map(p => buildPagamentoRow(p, lookups, fmtDate)), [pagamentiShown, lookups])
  const toggleKind = (k: MovementKind) => setKindFilter(cur => (cur === k ? null : k))
  const toggleFonte = (fs: PagamentoFonte[]) => setFonteFilter(cur => (cur && cur.join() === fs.join() ? null : fs))

  // Incassi per outlet: le entrate del periodo (giroconti esclusi: non sono
  // incassi) attribuite al punto vendita. Stessa fonte della vista banca.
  const incassi = useMemo(
    () => movements
      .filter(m => m.amount > 0 && isIncassoKind(classifyMovement(m)))
      .map(m => ({ m, a: attribuisciIncasso(m, incassiLk) })),
    [movements, incassiLk],
  )
  const incassiRows = useMemo(() => incassi.map(({ m, a }) => buildIncassoRow(m, a, incassiLk, fmtDate)), [incassi, incassiLk])
  // Contropartita per la Prima Nota: per POS, Amex e versamenti è l'outlet di
  // riferimento (con il canale), non il testo della banca; per gli addebiti
  // delle commissioni Amex e Nexi è il negozio letto dal codice in causale, così
  // lo studio non le registra al magazzino (Monica, 08/10/2026); per il resto
  // quella del movimento (fornitore, F24, beneficiario in causale).
  const contropartitaOf = useMemo(() => {
    const byId = new Map<string, string>()
    for (const { m, a } of incassi) {
      if (!a.outlet_id) continue
      const label = outletLabel(a.outlet_id, incassiLk)
      if (label) byId.set(m.id, a.channel?.label ? `${label}, ${a.channel.label}` : label)
    }
    for (const m of movements) {
      const hit = acquirerDebitOutlet(m, contratti)
      if (!hit) continue
      const label = outletLabel(hit.outlet_id, incassiLk)
      if (label) byId.set(m.id, `${label}, commissioni ${hit.acquirer === 'amex' ? 'Amex' : hit.acquirer === 'nexi' ? 'Nexi' : hit.acquirer}`)
    }
    return (m: Movement): string => byId.get(m.id) ?? counterpartOf(m)
  }, [incassi, incassiLk, movements, contratti])
  // Negozio per la Prima Nota (Monica, 08/10/2026), in quest'ordine:
  // outlet scritto nella nota («Outlet: BRB · …»), outlet dell'incasso o delle
  // commissioni Amex e Nexi, poi le fatture saldate (riparto del fornitore o
  // classificazione della fattura, pesate sugli importi), infine il fornitore
  // agganciato al movimento. Se nessuna fonte lo dice, la cella resta vuota.
  const outletInfo = useCallback((id: string) => {
    const o = incassiLk.outlets.get(id)
    return o ? { code: o.code, name: formatOutletName(o.name) } : null
  }, [incassiLk])
  const quoteNegozioOf = useMemo(() => {
    const byCode = new Map<string, string>()
    for (const [id, o] of incassiLk.outlets) if (o.code) byCode.set(o.code.toUpperCase(), id)
    const diretto = new Map<string, string>()
    for (const { m, a } of incassi) if (a.outlet_id) diretto.set(m.id, a.outlet_id)
    for (const m of movements) {
      const hit = acquirerDebitOutlet(m, contratti)
      if (hit) diretto.set(m.id, hit.outlet_id)
    }
    return (m: Movement): QuotaNegozio[] => {
      const daNota = outletCodeFromNote(m.note)
      const idNota = daNota ? byCode.get(daNota) : undefined
      const id = idNota ?? diretto.get(m.id) ?? fatturaEmessaById.get(m.id)?.outlet_id ?? undefined
      if (id) return [{ outlet_id: id, pct: 100 }]
      // L'addebito di un estratto carta non ha un negozio: ogni spesa ha il suo nel foglio della carta.
      if (isCardSettlement(m)) return []
      if (m.payables.length > 0) {
        return quoteMovimento(m.payables.map(p => ({ importo: Number(p.amount_paid ?? p.gross_amount ?? 0), quote: quoteFattura(p, negozioLk) })))
      }
      const qf = m.supplier_id ? negozioLk.perFornitore.get(m.supplier_id) : undefined
      return qf ?? []
    }
  }, [incassi, incassiLk, movements, contratti, negozioLk, fatturaEmessaById])
  const negozioOf = useCallback((m: Movement): string => testoNegozio(quoteNegozioOf(m), outletInfo), [quoteNegozioOf, outletInfo])
  const negozioFattura = useCallback((p: Pick<PnPayable, 'supplier_id' | 'electronic_invoice_id'> | undefined): string => {
    if (!p) return ''
    const q = quoteFattura(p, negozioLk)
    return q ? testoNegozio(q, outletInfo) : ''
  }, [negozioLk, outletInfo])
  const byOutlet = useMemo(() => summarizeByOutlet(incassi, incassiLk), [incassi, incassiLk])
  const incassiTot = useMemo(() => {
    const sum = (k: IncassoKind | null) => Math.round(incassi.filter(x => k === null || x.a.kind === k).reduce((s, x) => s + x.m.amount, 0) * 100) / 100
    return { totale: sum(null), pos: sum('pos'), amex: sum('amex'), versamenti: sum('versamento'), altro: sum('altro'), daAttribuire: incassi.filter(x => !x.a.outlet_id).length }
  }, [incassi])
  const incassiShown = useMemo(
    () => outletFilter ? incassi.filter(x => (outletFilter === SENZA_OUTLET ? !x.a.outlet_id : x.a.outlet_id === outletFilter)) : incassi,
    [incassi, outletFilter],
  )
  const incassiRowsShown = useMemo(() => incassiShown.map(({ m, a }) => buildIncassoRow(m, a, incassiLk, fmtDate)), [incassiShown, incassiLk])

  // Dipendenti ed emolumenti: le disposizioni «stipendi» del periodo abbinate
  // alle buste paga, una riga per dipendente con il collegamento al flusso.
  const stipendiFlussi = useMemo<PnFlusso[]>(
    () => {
      // Le entrate dei netti rientrati sono «Stipendi» ma non sono disposizioni:
      // restano fuori dai flussi e si legano alla disposizione che le rinvia.
      const rientroDi = new Map<string, Movement>()
      for (const m of rawMovements) if (m.stipendio_rientrato) rientroDi.set(m.stipendio_rientrato, m)
      return movements.filter(m => classifyMovement(m) === 'stipendi' && Number(m.amount) < 0).map(m => {
        const e = rientroDi.get(m.id)
        return {
          id: m.id, transaction_date: basisDate(m), amount: Number(m.amount), description: m.description, bank_account_id: m.bank_account_id,
          rientro: e ? { id: e.id, transaction_date: basisDate(e), amount: Number(e.amount), description: e.description } : null,
        }
      })
    },
    [movements, rawMovements, basisDate],
  )
  const stipendi = useMemo(() => abbinaStipendi(stipendiFlussi, slips), [stipendiFlussi, slips])
  const bankNameOf = useCallback((id: string | null) => (id ? bankAccounts.find(b => b.id === id)?.bank_name ?? '—' : ''), [bankAccounts])
  const stipendiRows = useMemo(() => stipendi.rows.map(r => buildStipendioRow(r, bankNameOf, fmtDate)), [stipendi, bankNameOf])
  const movementById = useMemo(() => new Map(movements.map(m => [m.id, m])), [movements])

  // Carte: per ogni estratto le righe, i totali, l'addebito in banca (carta di
  // credito) o le ricariche ritrovate (prepagata) e le fatture pagate.
  // Le carte di credito dello stesso emittente e mese (BCC *3145 e *5388) sono
  // addebitate in banca con un movimento solo, piu' le commissioni: l'addebito
  // si cerca sulla somma del gruppo e vale per tutti gli estratti del gruppo.
  const carte = useMemo(() => {
    const base = cardStmts.map(st => {
      const lines = cardTx.filter(t => t.statement_id === st.id)
      const tot = totaliCarta(lines)
      const computed = r2(lines.reduce((a, l) => a + l.amount + l.fee, 0))
      const isPrepagata = /prepagat/i.test(st.source_label ?? '') || lines.some(l => l.amount > 0 && /RICARICA/i.test(l.description))
      const period = st.period_year && st.period_month ? { year: st.period_year, month: st.period_month } : null
      const groupKey = `${(st.source_label ?? st.filename).replace(/\s*\*\d{4}$/, '')}|${period ? `${period.year}-${period.month}` : st.id}`
      const ricariche = isPrepagata ? matchRicariche(lines, cardBankMovs) : new Map<number, BankMovLite>()
      const nRicariche = lines.filter(l => l.amount > 0 && /RICARICA/i.test(l.description)).length
      const saldo = isPrepagata ? prepaidChain.get(st.id) ?? null : null
      return { stmt: st, lines, tot, computed, isPrepagata, period, groupKey, ricariche, nRicariche, saldo, label: st.source_label ?? st.filename }
    })
    const groups = new Map<string, typeof base>()
    for (const c of base) if (!c.isPrepagata && c.lines.length > 0) groups.set(c.groupKey, [...(groups.get(c.groupKey) ?? []), c])
    const debitByGroup = new Map<string, { movement: BankMovLite | null; differenza: number; n: number }>()
    for (const [k, g] of groups) {
      const stored = g.map(c => c.stmt.settled_bank_transaction_id).find(Boolean)
      const mov = stored ? cardBankMovs.find(m => m.id === stored) ?? null : null
      const total = r2(g.reduce((a, c) => a + (c.stmt.statement_total ?? c.computed), 0))
      const d = mov ? { movement: mov, differenza: r2(total - mov.amount) } : matchStatementDebit({ total_declared: total, total_computed: total, period: g[0].period, debit_date: null }, cardBankMovs)
      debitByGroup.set(k, { ...d, n: g.length })
    }
    const nelPeriodo = (p: { year: number; month: number } | null) => !p || (p.year === year && (!month || p.month === month))
    return base
      .map(c => ({ ...c, debit: debitByGroup.get(c.groupKey) ?? { movement: null, differenza: 0, n: 1 } }))
      .map(c => ({ ...c, addebitatoQui: !nelPeriodo(c.period) && !c.isPrepagata && !!c.debit.movement && c.debit.movement.transaction_date >= dateStart && c.debit.movement.transaction_date <= dateEnd }))
      // Gli estratti dei mesi prima restano solo se il loro addebito cade nel periodo.
      .filter(c => nelPeriodo(c.period) || c.addebitatoQui)
  }, [cardStmts, cardTx, cardBankMovs, prepaidChain, year, month, dateStart, dateEnd])
  const cartePay = useMemo(() => {
    const byId = new Map(cardPayables.map(p => [p.id, p]))
    const stored = new Set(cardTx.flatMap(t => [t.payable_id, ...(t.extra_payable_ids ?? [])]).filter(Boolean) as string[])
    return carte.map(c => {
      const m = matchPayables(c.lines, cardPayables.filter(p => !stored.has(p.id)))
      c.lines.forEach((l, i) => {
        if (!l.payable_id || !byId.has(l.payable_id)) return
        const primo = byId.get(l.payable_id)!
        // Spesa salvata su piu' scadenze (472): tutti i numeri, importo della spesa.
        const altre = (l.extra_payable_ids ?? []).map(id => byId.get(id)).filter((x): x is PayableLite => !!x)
        m.set(i, altre.length === 0 ? primo : { ...primo, gross_amount: -l.amount, invoice_number: Array.from(new Set([primo, ...altre].map(p => p.invoice_number ?? '?'))).join(' + '), gruppo: [primo.id, ...altre.map(p => p.id)] })
      })
      return m
    })
  }, [carte, cardPayables, cardTx])
  // Testo della colonna «Riscontro banca», uguale a video, nel CSV e nell'Excel.
  // Verde: riscontro trovato. Arancione: qualcosa che doveva esserci e manca
  // (ricarica senza addebito). Grigio: niente da cercare o non ancora dovuto
  // (spesa sulla prepagata, estratto di carta di credito in attesa dell'addebito).
  const riscontroOf = useCallback((ci: number, li: number): string => {
    const c = carte[ci]; const l = c.lines[li]
    if (c.isPrepagata) {
      const r = c.ricariche.get(li)
      if (l.amount > 0 && /RICARICA/i.test(l.description)) return r ? `addebito in banca il ${fmtDate(r.transaction_date)}` : 'ricarica non trovata in banca'
      return l.amount > 0 ? 'storno sulla carta: non passa dal conto' : 'spesa sulla carta: non passa dal conto'
    }
    return c.debit.movement ? `estratto addebitato il ${fmtDate(c.debit.movement.transaction_date)}` : 'in attesa dell\'addebito: la banca addebita l\'estratto intero, di solito il 25 del mese dopo'
  }, [carte])
  const riscontroClass = (risc: string): string => /^(addebito in banca|estratto addebitato|in banca il)/.test(risc) ? 'bg-emerald-50 text-emerald-700' : /non trovat/.test(risc) ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-600'
  // Carte di DEBITO: i pagamenti POS del periodo, raggruppati per conto e carta
  // (letti dalla causale della banca). Ogni riga e' gia' un movimento del conto:
  // il riscontro e' il movimento stesso, non c'e' un addebito cumulativo da cercare.
  const carteDebito = useMemo(() => debitCardsFromMovements(movements).map(g => {
    const acc = bankAccounts.find(b => b.id === g.bank_account_id)
    return { ...g, label: debitCardLabel(acc?.bank_name, g.card), bankName: acc?.bank_name ?? '—', iban: acc?.iban ?? '', tot: totaliCarta(g.lines) }
  }), [movements, bankAccounts])
  const carteDebitoPay = useMemo(() => {
    const pool = cardPayables.filter(p => p.payment_method === 'carta_debito')
    return carteDebito.map(g => matchPayables(g.lines, pool))
  }, [carteDebito, cardPayables])
  const riscontroDebito = useCallback((bankName: string, l: { posting_date: string | null; purchase_date: string }): string => `in banca il ${fmtDate(l.posting_date ?? l.purchase_date)} (${bankShortName(bankName)})`, [])
  const carteRows = useMemo(() => [
    ...carte.flatMap((c, ci) => (c.isPrepagata && c.saldo ? conSaldoProgressivo(c.lines, c.saldo.saldo_iniziale).map(x => buildCartaRow(c.label, x.line, cartePay[ci].get(x.index), riscontroOf(ci, x.index), fmtDate, x.saldo, negozioFattura(cartePay[ci].get(x.index)))) : c.lines.map((l, li) => buildCartaRow(c.label, l, cartePay[ci].get(li), riscontroOf(ci, li), fmtDate, null, negozioFattura(cartePay[ci].get(li)))))),
    ...carteDebito.flatMap((g, gi) => g.lines.map((l, li) => buildCartaRow(g.label, l, carteDebitoPay[gi].get(li), riscontroDebito(g.bankName, l), fmtDate, null, negozioFattura(carteDebitoPay[gi].get(li))))),
  ], [carte, cartePay, riscontroOf, carteDebito, carteDebitoPay, riscontroDebito, negozioFattura])
  // Allegati (scontrini, ricevute) delle righe delle carte. Solo a video: il
  // file della Prima Nota (Excel, CSV) non cambia. Le righe degli estratti carta
  // si legano a card_transactions; le carte di debito sono movimenti del conto e
  // usano gli stessi allegati di Banche → Movimenti.
  const [allegatiCarta, setAllegatiCarta] = useState<Record<string, number>>({})
  const [allegatiDi, setAllegatiDi] = useState<{ riga: MovimentoLite; tabella: TabellaAllegati } | null>(null)
  const idsRigheCarta = useMemo(() => carte.flatMap(c => c.lines.map(l => l.id)).join(','), [carte])
  const idsRigheDebito = useMemo(() => carteDebito.flatMap(g => g.lines.map(l => l.id)).join(','), [carteDebito])
  // Si contano in ogni vista: servono anche al riquadro «Pronto per lo studio?»,
  // dove una spesa con lo scontrino o la ricevuta allegata ha il suo documento
  // (Patrizio, 15/12/2026).
  useEffect(() => {
    let vivo = true
    Promise.all([
      contaAllegatiMovimenti(idsRigheCarta ? idsRigheCarta.split(',') : [], TABELLA_RIGHE_CARTA),
      contaAllegatiMovimenti(idsRigheDebito ? idsRigheDebito.split(',') : [], TABELLA_MOVIMENTI),
    ]).then(([a, b]) => { if (vivo) setAllegatiCarta({ ...a, ...b }) })
    return () => { vivo = false }
  }, [idsRigheCarta, idsRigheDebito])
  const aggiornaAllegatiCarta = useCallback((id: string, quanti: number) => {
    setAllegatiCarta(m => (m[id] === quanti ? m : { ...m, [id]: quanti }))
  }, [])
  const carteTot = useMemo(() => ({
    n: carte.length, spese: r2(carte.reduce((a, c) => a + c.tot.spese, 0)), accrediti: r2(carte.reduce((a, c) => a + c.tot.accrediti, 0)),
    righe: carte.reduce((a, c) => a + c.lines.length, 0), senzaRighe: carte.filter(c => c.lines.length === 0).length,
    addebitiTrovati: carte.filter(c => !c.isPrepagata && c.lines.length > 0 && c.debit.movement).length, addebitiAttesi: carte.filter(c => !c.isPrepagata && c.lines.length > 0).length,
    fattureAgganciate: cartePay.reduce((a, m) => a + m.size, 0), speseN: carte.reduce((a, c) => a + c.lines.filter(l => l.amount < 0).length, 0),
    saldoPrepagata: (() => { const pre = carte.filter(c => c.isPrepagata && c.saldo).sort((a, b) => ((a.period?.year ?? 0) - (b.period?.year ?? 0)) || ((a.period?.month ?? 0) - (b.period?.month ?? 0))); return pre.length > 0 ? pre[pre.length - 1].saldo!.saldo_finale : null })(),
    debitoCarte: carteDebito.length, debitoN: carteDebito.reduce((a, g) => a + g.lines.length, 0), debitoSpese: r2(carteDebito.reduce((a, g) => a + g.tot.spese, 0)), debitoFatture: carteDebitoPay.reduce((a, m) => a + m.size, 0),
    // Spese con il documento: fattura dello Scadenzario agganciata oppure
    // scontrino, ricevuta o fattura in PDF allegati alla riga (Patrizio, 15/12/2026).
    conDocumento: carte.reduce((a, c, ci) => a + c.lines.filter((l, li) => l.amount < 0 && (cartePay[ci].has(li) || (allegatiCarta[l.id] ?? 0) > 0)).length, 0)
      + carteDebito.reduce((a, g, gi) => a + g.lines.filter((l, li) => carteDebitoPay[gi].has(li) || (allegatiCarta[l.id] ?? 0) > 0).length, 0),
    // Quelle che mancano, per nominarle nel riquadro «Pronto per lo studio?».
    senzaDocumento: [
      ...carte.flatMap((c, ci) => c.lines.filter((l, li) => l.amount < 0 && !cartePay[ci].has(li) && !((allegatiCarta[l.id] ?? 0) > 0))),
      ...carteDebito.flatMap((g, gi) => g.lines.filter((l, li) => !carteDebitoPay[gi].has(li) && !((allegatiCarta[l.id] ?? 0) > 0))),
    ].map(l => ({ esercente: l.description.replace(/\s+/g, ' ').trim() || 'spesa senza descrizione', importo: Math.abs(l.amount), data: fmtDate(l.purchase_date) })),
  }), [carte, cartePay, cardTx, carteDebito, carteDebitoPay, allegatiCarta])

  // Import: legge il file (PDF via pdf.js, Excel via SheetJS) e propone l'anteprima
  const parseCardFile = useCallback(async (file: File): Promise<CardStatementParsed> => {
    const ext = (file.name.split('.').pop() ?? '').toLowerCase()
    if (ext === 'pdf') {
      const { extractPdfLines } = await import('../lib/pdfText')
      return parseCardStatementLines(await extractPdfLines(file))
    }
    const XLSX = await import('xlsx')
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true })
    let best: CardStatementParsed | null = null
    for (const name of wb.SheetNames) {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null }) as AoaCell[][]
      const parsed = parseTascaAoa(aoa)
      if (!best || parsed.lines.length > best.lines.length) best = parsed
    }
    return best ?? parseTascaAoa([])
  }, [])
  const findExistingStatement = useCallback(async (label: string, last4: string | null, period: { year: number; month: number } | null): Promise<{ stmt: CardStmt | null; lines: number }> => {
    if (!companyId || !period) return { stmt: null, lines: 0 }
    const { data } = await supabase.from('bank_statements').select('id, filename, file_type, source_label, card_last4, statement_total, settled_bank_transaction_id, period_year, period_month, transaction_count, file_url')
      .eq('company_id', companyId).eq('doc_kind', 'carta').eq('period_year', period.year).eq('period_month', period.month).limit(50)
    const prefix = label.replace(/\s*\*\d{4}$/, '')
    const hit = ((data ?? []) as unknown as Array<Omit<CardStmt, 'file_path'> & { file_url: string | null }>).find(x =>
      (last4 && (x.card_last4 === last4 || (x.source_label ?? '').includes(last4))) || (!last4 && (x.source_label ?? '').startsWith(prefix)))
    if (!hit) return { stmt: null, lines: 0 }
    const { count } = await supabase.from('card_transactions').select('id', { count: 'exact', head: true }).eq('statement_id', hit.id)
    return { stmt: { ...hit, statement_total: hit.statement_total == null ? null : Number(hit.statement_total), file_path: hit.file_url }, lines: count ?? 0 }
  }, [companyId])
  const onCardFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return
    setCardParsing(true)
    try {
      const items: CardImportItem[] = []
      for (const file of Array.from(files)) {
        const parsed = await parseCardFile(file)
        const last4 = parsed.cards[0]?.card_last4 ?? null
        const label = sourceLabelOf(parsed.issuer, last4)
        const ex = await findExistingStatement(label, last4, parsed.period)
        items.push({ file, fileName: file.name, parsed, existing: ex.stmt, existingLines: ex.lines, label: ex.stmt?.source_label ?? label })
      }
      setCardImport({ items, busy: false })
    } catch (e) {
      toast({ type: 'error', message: `Lettura del file fallita: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setCardParsing(false)
      if (cardFileRef.current) cardFileRef.current.value = ''
    }
  }
  // Estratto presente (righe e saldi) ma senza PDF in Archivio: si allega il
  // file senza toccare le righe. Archivia in bank-statements e aggancia
  // import_document_id e file_url all'estratto.
  const archiveAndLink = async (st: CardStmt, file: File) => {
    if (!companyId) throw new Error('azienda non selezionata')
    const arch = await archiviaFile({ file, companyId, userId: null, modulo: 'Banche', funzione: `Estratto carta · ${st.source_label ?? st.filename}`, bucket: 'bank-statements', year: st.period_year, month: st.period_month, referenceTable: 'bank_statements' })
    if (arch.errore) throw new Error(arch.errore)
    const { error } = await supabase.from('bank_statements').update({ filename: file.name, import_document_id: arch.id, file_url: arch.path }).eq('id', st.id)
    if (error) throw error
  }
  const attachCardFile = async (st: CardStmt, file: File) => {
    if (!companyId) return
    setCardParsing(true)
    try {
      await archiveAndLink(st, file)
      toast({ type: 'success', message: `${file.name} allegato a ${st.source_label ?? st.filename}` })
      await loadCarte()
    } catch (e) {
      toast({ type: 'error', message: `Allegato non salvato: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setCardParsing(false)
      if (attachFileRef.current) attachFileRef.current.value = ''
    }
  }
  const readCardFromArchive = async (st: CardStmt) => {
    if (!st.file_path) return
    setCardParsing(true)
    try {
      const { data, error: dErr } = await supabase.storage.from('bank-statements').download(st.file_path)
      if (dErr || !data) throw dErr ?? new Error('file non trovato nel bucket')
      const file = new File([data], st.filename.split('/').pop() ?? st.filename, { type: data.type })
      const parsed = await parseCardFile(file)
      setCardImport({ items: [{ file: null, fileName: st.filename, parsed, existing: st, existingLines: cardTx.filter(t => t.statement_id === st.id).length, label: st.source_label ?? sourceLabelOf(parsed.issuer, parsed.cards[0]?.card_last4 ?? null) }], busy: false })
    } catch (e) {
      toast({ type: 'error', message: `Lettura dall'archivio fallita: ${e instanceof Error ? e.message : String(e)}` })
    } finally { setCardParsing(false) }
  }
  const saveCardImport = async () => {
    if (!cardImport || !companyId) return
    setCardImport(c => (c ? { ...c, busy: true } : c))
    let ok = 0
    let allegati = 0
    const errs: string[] = []
    for (const it of cardImport.items) {
      // Estratto gia' presente con le righe ma senza documento in Archivio:
      // le righe non si toccano, il file si allega all'estratto.
      if (importNeedsAttach(it)) {
        try { await archiveAndLink(it.existing!, it.file!); allegati++ } catch (e) { errs.push(`${it.fileName}: ${e instanceof Error ? e.message : String(e)}`) }
        continue
      }
      if (!importable(it)) continue
      try {
        const period = it.parsed.period
        const last4 = it.parsed.cards[0]?.card_last4 ?? it.existing?.card_last4 ?? null
        const total = it.parsed.total_declared ?? it.parsed.total_computed
        let stmtId = it.existing?.id ?? null
        if (!stmtId) {
          if (!it.file) throw new Error('file mancante')
          const arch = await archiviaFile({ file: it.file, companyId, userId: null, modulo: 'Banche', funzione: `Estratto carta · ${it.label}`, bucket: 'bank-statements', year: period?.year ?? null, month: period?.month ?? null, referenceTable: 'bank_statements' })
          if (arch.errore) throw new Error(arch.errore)
          const ext = (it.file.name.split('.').pop() ?? '').toLowerCase()
          const { data: ins, error: iErr } = await supabase.from('bank_statements').insert({
            company_id: companyId, bank_account_id: null, filename: it.file.name, file_type: ext === 'pdf' ? 'pdf' : ext === 'csv' ? 'csv' : 'xlsx', status: 'completed',
            doc_kind: 'carta', source_label: it.label, period_year: period?.year ?? null, period_month: period?.month ?? null,
            card_last4: last4, statement_total: total, transaction_count: it.parsed.lines.length, import_document_id: arch.id, file_url: arch.path, closing_balance: it.parsed.available_balance,
          }).select('id').single()
          if (iErr) throw iErr
          stmtId = ins.id
        } else {
          const { error: uErr } = await supabase.from('bank_statements').update({ card_last4: last4, statement_total: total, transaction_count: it.parsed.lines.length, closing_balance: it.parsed.available_balance }).eq('id', stmtId)
          if (uErr) throw uErr
        }
        const pStart = period ? `${period.year}-${pad2(period.month)}-01` : dateStart
        const pEnd = period ? lastDayOfMonthYMD(period.year, period.month) : dateEnd
        const pm = matchPayables(it.parsed.lines, await loadCardPayables(pStart, pEnd))
        const rows = it.parsed.lines.map((l, i) => ({
          company_id: companyId, statement_id: stmtId!, row_no: i + 1, card_last4: l.card_last4 ?? last4, purchase_date: l.purchase_date, posting_date: l.posting_date,
          description: l.description, amount: l.amount, fee: l.fee, currency: l.currency, original_amount: l.original_amount, payable_id: agganciDaSalvare(pm.get(i)),
        }))
        for (const part of chunk(rows, 500)) { const { error: tErr } = await supabase.from('card_transactions').insert(part); if (tErr) throw tErr }
        // L'addebito in banca si cerca a video sulla somma degli estratti dello stesso emittente e mese (vedi carte)
        ok++
      } catch (e) {
        errs.push(`${it.fileName}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    setCardImport(null)
    const esito = `${ok} estratti carta importati${allegati > 0 ? `, ${allegati} file allegati a estratti già presenti` : ''}`
    if (errs.length > 0) toast({ type: 'error', message: `${esito}, ${errs.length} falliti: ${errs.join('; ')}`, duration: 12000 })
    else toast({ type: 'success', message: esito })
    loadCarte()
  }
  const toggleOutlet = (id: string) => setOutletFilter(cur => (cur === id ? null : id))
  // Cambiando periodo, conto o vista il filtro a clic si azzera
  // Filtro per tipo chiesto dal riquadro «Pronto per lo studio?» insieme al
  // cambio di scheda: l'effetto qui sotto azzera i filtri a ogni cambio di
  // scheda, quindi il filtro chiesto si applica dopo l'azzeramento.
  const kindDopoCambio = useRef<MovementKind | null>(null)
  useEffect(() => { setKindFilter(kindDopoCambio.current); kindDopoCambio.current = null; setFonteFilter(null); setOutletFilter(null) }, [year, month, bankAccountId, view])

  const totals = useMemo(() => {
    const dare = movements.filter(m => m.amount > 0).reduce((s, m) => s + m.amount, 0)
    const avere = movements.filter(m => m.amount < 0).reduce((s, m) => s + Math.abs(m.amount), 0)
    const daChiarire = movements.filter(m => classifyMovement(m) === 'da_chiarire').length
    return { dare, avere, netto: dare - avere, count: movements.length, daChiarire }
  }, [movements])

  const byKind = useMemo(() => summarizeByKind(movements), [movements])

  // Quadratura con l'estratto conto, per conto, e del contante
  const quadratura = useMemo<QuadraturaConto[]>(() => {
    const rows: PnTxSnapshot[] = winRaw.map(r => ({ id: r.id, bank_account_id: r.bank_account_id, date: basisDate(r), op_date: r.transaction_date, amount: r.amount, fetched_at: r.fetched_at, snapshot: r.snapshot }))
    return quadraturaConti(rows, dateStart, dateEnd)
      .sort((a, b) => (bankAccounts.find(x => x.id === a.bank_account_id)?.bank_name ?? '').localeCompare(bankAccounts.find(x => x.id === b.bank_account_id)?.bank_name ?? '', 'it'))
  }, [winRaw, basisDate, dateStart, dateEnd, bankAccounts])
  // Saldo progressivo dopo ogni movimento, per conto, dal saldo iniziale alla data (null se la banca non l'ha fornito)
  const saldoById = useMemo(() => {
    const map = new Map<string, number | null>()
    for (const q of quadratura) {
      const saldi = saldiProgressivi(q.movimenti, q.saldo_iniziale)
      q.movimenti.forEach((m, i) => map.set(m.id, saldi[i]))
    }
    return map
  }, [quadratura])
  const quadContante = useMemo<QuadraturaContante>(
    () => quadraturaContante(movements.map(m => ({ amount: Number(m.amount), description: m.description, isVersamento: classifyMovement(m) === 'versamento' })), closings, closingsPrima),
    [movements, closings, closingsPrima],
  )
  const accountName = (id: string) => bankAccounts.find(b => b.id === id)?.bank_name ?? '—'
  const fmtDateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
  // Confini del periodo per data operazione: il saldo iniziale è al giorno prima, quello finale all'ultimo giorno
  // Riquadro «Pronto per lo studio?»: le voci che mancano prima di mandare il
  // file, con gli stessi numeri delle schede (logica in primaNotaPronta.ts).
  const controlliStudio = useMemo<Controllo[]>(() => {
    const daCh = movements.filter(m => classifyMovement(m) === 'da_chiarire')
    const nomeConto = (id: string): string => {
      const a = bankAccounts.find(b => b.id === id)
      const fin = (a?.iban ?? a?.account_name ?? '').replace(/\s/g, '').slice(-4)
      return a ? `${bankShortName(a.bank_name)}${fin ? ` ${fin}` : ''}` : '—'
    }
    const senzaNeg = incassi.filter(x => !x.a.outlet_id)
    return controlliPerLoStudio({
      daChiarire: { n: daCh.length, importo: r2(daCh.reduce((t, m) => t + Math.abs(Number(m.amount)), 0)), spiegati: daCh.filter(m => spiegazioneStudio(m.note)).length },
      conti: quadratura.map(q => ({ nome: nomeConto(q.bank_account_id), stato: q.stato, differenza: q.differenza })),
      contante: quadContante.cassa ? { fondoNoto: quadContante.cassa.fondo_iniziale != null, differenza: quadContante.cassa.differenza, nChiusure: quadContante.cassa.n_chiusure } : null,
      carte: {
        estratti: carteTot.n, addebitiAttesi: carteTot.addebitiAttesi, addebitiTrovati: carteTot.addebitiTrovati,
        spese: carteTot.speseN + carteTot.debitoN, speseConFattura: carteTot.conDocumento, senzaDocumento: carteTot.senzaDocumento,
      },
      incassi: { n: incassi.length, senzaNegozio: senzaNeg.length, importoSenzaNegozio: r2(senzaNeg.reduce((t, x) => t + Number(x.m.amount), 0)) },
      stipendi: { flussi: stipendi.n_flussi, flussiSenzaBuste: stipendi.flussi_non_abbinati.length, busteSenzaPagamento: stipendi.n_buste_non_abbinate },
      pagamenti: { n: pagamentiVisibili.length, senzaRiscontro },
    })
  }, [movements, bankAccounts, incassi, quadratura, quadContante, carteTot, stipendi, pagamentiVisibili, senzaRiscontro])
  const esitoStudio = useMemo(() => esitoPronta(controlliStudio), [controlliStudio])
  const [studioAperto, setStudioAperto] = useState(false)
  const [confermaForza, setConfermaForza] = useState(false)
  // Finché pagamenti e carte caricano il controllo non è completo: il blocco non scatta.
  const studioPronto = esitoStudio.pronto || loadingPag || loadingCarte
  const scorriAQuadratura = useRef(false)
  useEffect(() => {
    if (view !== 'banca' || !scorriAQuadratura.current) return
    scorriAQuadratura.current = false
    requestAnimationFrame(() => document.getElementById('pn-quadratura')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [view])
  const vaiAlControllo = (d: DestinazioneControllo) => {
    if (d.vista === 'quadratura') {
      // La quadratura sta nella scheda Banca: da un'altra scheda prima si
      // cambia scheda, poi si scorre quando il riquadro è a video.
      if (view === 'banca') document.getElementById('pn-quadratura')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      else { scorriAQuadratura.current = true; setView('banca') }
      return
    }
    const tipo = d.vista === 'banca' ? d.tipo ?? null : null
    if (view === d.vista) { if (tipo) setKindFilter(tipo) }
    else { kindDopoCambio.current = tipo; setView(d.vista) }
  }
  const quadPeriodo = useMemo(() => ({ giornoPrima: fmtDate(prevDay(dateStart)), ultimoGiorno: fmtDate(dateEnd) }), [dateStart, dateEnd])
  const sumRows = (rows: PnTxSnapshot[]) => rows.reduce((s, r) => s + r.amount, 0)
  // «anticipati»: movimenti che la banca aveva già contato nel saldo dello scarico e ha consegnato dopo (pagamenti con carta)
  const rettificaLabel = (r: { piu: PnTxSnapshot[]; meno: PnTxSnapshot[] }, anticipati: PnTxSnapshot[] = [], giorno = '') => {
    // Datati dopo il giorno del saldo: si tolgono. Datati entro: erano fra gli «arrivati dopo», non si aggiungono.
    const dopo = anticipati.filter(a => a.date > giorno)
    const entro = anticipati.filter(a => a.date <= giorno)
    return [r.piu.length ? `+ ${r.piu.length} mov. arrivati dopo lo scarico (${fmt(sumRows(r.piu))})` : '', r.meno.length ? `− ${r.meno.length} mov. già nello scarico ma datati dopo (${fmt(sumRows(r.meno))})` : '',
      dopo.length ? `− ${dopo.length} mov. che la banca aveva già contato nel saldo e ha registrato dopo (${fmt(sumRows(dopo))})` : '',
      entro.length ? `${entro.length} mov. arrivati dopo lo scarico ma già contati dalla banca nel saldo, non aggiunti (${fmt(sumRows(entro))})` : ''].filter(Boolean).join('; ')
  }

  // Righe formato Prima Nota standardizzato (una per movimento, fatture in causale)
  const rows = useMemo(() => movements.map(m => ({ ...buildRow(m, fmtDate, contropartitaOf(m), negozioOf(m)), 'Saldo progressivo': saldoById.get(m.id) ?? '' })), [movements, saldoById, contropartitaOf, negozioOf])

  const exportCsv = () => {
    const src: Array<Record<string, unknown>> = view === 'banca' ? rows : view === 'pagamenti' ? pagRows : view === 'incassi' ? incassiRows : view === 'dipendenti' ? stipendiRows : carteRows
    if (src.length === 0) return
    const headers = Object.keys(src[0])
    const csvRows = [
      headers.map(intest).join(';'),
      ...src.map(r => headers.map(h => {
        const v = (r as Record<string, unknown>)[h]
        const s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v ?? '')
        return s.includes(';') || s.includes('\n') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s
      }).join(';')),
    ]
    const blob = new Blob(['﻿' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nomeFile(view === 'banca' ? 'Prima nota' : view === 'pagamenti' ? 'Pagamenti fornitori' : view === 'incassi' ? foglioIncassi : view === 'dipendenti' ? 'Dipendenti ed emolumenti' : 'Carte', 'csv')
    a.click()
    URL.revokeObjectURL(url)
  }

  const nomeFile = (cosa: string, ext: string): string =>
    nomeFileExport(company?.name, cosa, month ? `${MONTHS.find(m => m.v === month)?.l ?? ''} ${year}` : `Anno ${year}`, new Date(), ext)

  // forzato: il file esce anche se il riquadro «Pronto per lo studio?» ha
  // voci da sistemare (Patrizio, 09/12/2026: Sabrina può volerlo mandare
  // subito e completare dopo). Le voci aperte finiscono in testa alla Guida.
  const exportXlsx = async (forzato = false) => {
    if (rows.length === 0) return
    // ExcelJS caricata on-demand (solo all'export): serve per la grafica del file
    // (neretti, colori, riga bloccata, filtri), che la SheetJS community non scrive.
    const [{ Workbook }, { addStyledSheet, workbookBlob, scaricaBlob, tableRows }, { buildGuidaRows, GUIDA_WIDTHS }] = await Promise.all([
      import('exceljs'), import('../lib/xlsxStyled'), import('../lib/primaNotaGuida'),
    ])
    const wb = new Workbook()
    // Intestazione «Outlet» delle tabelle con la parola del tenant (su NZ resta «Outlet»).
    const conIntest = <R extends { kind: string; cells: unknown[] }>(righe: R[]): R[] =>
      righe.map(r => (r.kind === 'header' ? { ...r, cells: r.cells.map(c => (typeof c === 'string' ? intest(c) : c)) } : r))
    const periodoLabel = month ? `${MONTHS.find(m => m.v === month)?.l} ${year}` : `Anno ${year}`
    const dataUsata = dateBasis === 'contabile' ? 'data contabile (banca)' : 'data operazione'
    // Il foglio Guida è il primo del file: si costruisce alla fine (deve sapere
    // i nomi degli altri fogli) e si inserisce in testa.
    const used = new Set<string>(['Guida', foglioIncassi, 'Codici negozi', 'Dipendenti ed emolumenti'])
    const nomiConti: string[] = []
    const contoSheetByAcc = new Map<string, string>()
    // I nomi dei fogli carta si riservano subito: il foglio del conto rimanda
    // al foglio della prepagata sotto ogni ricarica.
    const nomiCartePre = carte.map(c => (c.lines.length > 0 ? sheetName(c.label, used) : null))
    const nomiCarte: string[] = []
    // Ricarica in banca → estratto della prepagata che la contiene (foglio, mese, spese e saldo)
    const ricaricaInfo = new Map<string, { foglio: string; mese: string; spese: number; nSpese: number; saldo: PrepaidBalance | null }>()
    carte.forEach((c, ci) => {
      if (!c.isPrepagata) return
      const mese = c.period ? `${MONTHS.find(x => x.v === c.period!.month)?.l ?? ''} ${c.period.year}` : periodoLabel
      for (const mov of c.ricariche.values()) ricaricaInfo.set(mov.id, { foglio: nomiCartePre[ci] ?? c.label, mese, spese: c.tot.spese, nSpese: c.lines.filter(l => l.amount < 0).length, saldo: c.saldo })
    })
    // Addebito in banca → estratti delle carte di credito che salda (foglio, mese, spese, fatture)
    const estrattiAddebitati = new Map<string, Array<{ foglio: string; label: string; mese: string; nSpese: number; spese: number; nFatture: number; totale: number }>>()
    carte.forEach((c, ci) => {
      if (c.isPrepagata || c.lines.length === 0 || !c.debit.movement) return
      const mese = c.period ? `${MONTHS.find(x => x.v === c.period!.month)?.l ?? ''} ${c.period.year}` : periodoLabel
      const list = estrattiAddebitati.get(c.debit.movement.id) ?? []
      list.push({ foglio: nomiCartePre[ci] ?? c.label, label: c.label, mese: mese.toLowerCase(), nSpese: c.lines.filter(l => l.amount < 0).length, spese: c.tot.spese, nFatture: cartePay[ci].size, totale: Math.round(-(c.stmt.statement_total ?? c.computed) * 100) / 100 })
      estrattiAddebitati.set(c.debit.movement.id, list)
    })
    // Un foglio per conto, come un estratto conto: saldo iniziale, movimenti con
    // saldo progressivo, saldo finale calcolato e della banca, differenza.
    for (const q of quadratura) {
      const acc = bankAccounts.find(b => b.id === q.bank_account_id)
      const ms = movements.filter(m => m.bank_account_id === q.bank_account_id)
      if (ms.length === 0 && q.saldo_iniziale == null) continue
      const srows: StyledRow[] = [
        { kind: 'title', cells: [`Estratto conto ${acc?.bank_name ?? '—'}`] },
        { kind: 'meta', cells: ['IBAN', acc?.iban ?? ''] },
        { kind: 'meta', cells: ['Periodo', `${periodoLabel} (dal ${fmtDate(dateStart)} al ${fmtDate(dateEnd)}, per ${dataUsata})`] },
        { kind: 'blank', cells: [] },
        { kind: 'header', cells: ['Data operazione', 'Data contabile', 'Tipo movimento', 'Contropartita', 'Negozio', 'P.IVA', 'N. fatture', 'Causale', 'Categoria', 'Entrate', 'Uscite', 'Saldo', 'Di cui fattura'] },
        { kind: 'open', cells: [`Saldo iniziale al ${quadPeriodo.giornoPrima}`, q.saldo_scarico_iniziale != null ? `banca al ${fmtDateTime(q.scaricato_iniziale)}: ${fmt(q.saldo_scarico_iniziale)}${rettificaLabel(q.rettifica_iniziale, q.anticipati_iniziale, prevDay(dateStart)) ? ' ' + rettificaLabel(q.rettifica_iniziale, q.anticipati_iniziale, prevDay(dateStart)) : ''}` : 'saldo banca non disponibile', '', '', '', '', '', '', '', '', '', q.saldo_iniziale ?? ''] },
        ...ms.flatMap((m): StyledRow[] => {
          const r = buildRow(m, fmtDate, contropartitaOf(m), negozioOf(m))
          const riba = ribaCountOf(m) > 0
          const out: StyledRow[] = [{ kind: riba ? 'data_riba' : 'data', cells: [r['Data operazione'], r['Data contabile'], r['Tipo movimento'], r.Contropartita, r.Negozio, r['P.IVA Contropartita'], r['N. fatture'], r.Causale, r.Categoria,
            m.amount > 0 ? Math.round(m.amount * 100) / 100 : '', m.amount < 0 ? Math.round(-m.amount * 100) / 100 : '', saldoById.get(m.id) ?? '', ''] }]
          // Movimento che salda piu' fatture (RiBa, distinta CBI): sotto, una riga per
          // fattura con il suo importo nella colonna «Di cui fattura», cosi' lo studio
          // verifica ogni fattura e ogni importo; la somma delle righe e' l'uscita, e
          // l'eventuale resto (commissioni, acconto, nota di credito) ha la sua riga.
          // Ricarica della prepagata: sotto, il rimando al foglio della carta dove
          // quei soldi sono spesi, con il saldo della carta a fine mese. Senza
          // estratto importato, la riga ambra dice cosa manca.
          if (classifyMovement(m) === 'ricarica_prepagata') {
            const info = ricaricaInfo.get(m.id)
            out.push(info
              ? { kind: 'sub', cells: ['', '', '↳ ricarica prepagata', `vedi foglio «${info.foglio}»`, '', '', '', `Non è una spesa: i soldi passano dal conto alla carta. Come sono stati spesi lo dice il foglio «${info.foglio}», riga per riga: ${info.nSpese} spese per ${fmt(info.spese)} nel mese di ${info.mese}, con questa ricarica fra le entrate della carta.${info.saldo ? ` Saldo della carta a fine ${info.mese}: ${fmt(info.saldo.saldo_finale)} (iniziale ${fmt(info.saldo.saldo_iniziale)}).` : ''}`, '', '', '', '', ''] }
              : { kind: 'warn', cells: ['', '', '↳ ricarica prepagata', 'estratto della carta non importato', '', '', '', 'Non è una spesa: i soldi passano dal conto alla carta. Per vedere come sono stati spesi serve l\'estratto della prepagata di questo mese: Banche → Prima Nota → Carte → «Importa estratto carta».', '', '', '', '', ''] })
          }
          // Addebito dell'estratto delle carte di credito: sotto, il rimando ai fogli
          // delle carte addebitate, con quante spese e quante hanno la fattura.
          if (isCardSettlement(m)) {
            const fogli = estrattiAddebitati.get(m.id) ?? []
            if (fogli.length > 0) {
              for (const f of fogli) out.push({ kind: 'sub', cells: ['', '', '↳ estratto carta', `vedi foglio «${f.foglio}»`, '', '', '', `${f.label}, spese di ${f.mese}: ${f.nSpese} spese per ${fmt(f.spese)}, ${f.nFatture} con la fattura accanto. Il dettaglio riga per riga è nel foglio della carta.`, '', '', '', '', f.totale] })
              const resto = Math.round((Math.abs(m.amount) - fogli.reduce((a, f) => a + f.totale, 0)) * 100) / 100
              if (Math.abs(resto) >= 0.005) out.push({ kind: 'sub', cells: ['', '', '↳ resto', resto > 0 ? 'bollo e spese della carta' : 'differenza da verificare', '', '', '', '', '', '', '', '', resto] })
            } else {
              out.push({ kind: 'warn', cells: ['', '', '↳ estratto carta', 'estratto non importato', '', '', '', 'È l\'addebito dell\'estratto di una carta di credito. Per avere il dettaglio delle spese serve l\'estratto della carta: Banche → Prima Nota → Carte → «Importa estratto carta».', '', '', '', '', ''] })
            }
          }
          // Pegno in denaro: la somma resta dell'azienda, vincolata a garanzia della fideiussione.
          if (classifyMovement(m) === 'pegno') {
            const fid = fideiussioneDelPegno(m, movements)
            out.push({ kind: 'sub', cells: ['', '', '↳ pegno in denaro', fid ? `fideiussione n. ${fid.numero} a favore di ${fid.beneficiario}` : 'somma vincolata in banca', '', '', '', `Non è un prelievo né un costo: la banca vincola la somma a garanzia${fid ? ` della fideiussione n. ${fid.numero} del ${fid.data} di ${fmt(fid.importo)} a favore di ${fid.beneficiario}` : ' di una fideiussione'}. Resta dell'azienda finché la garanzia vale (deposito cauzionale).`, '', '', '', '', ''] })
          }
          // Bonifico di un cliente che paga una fattura emessa: sotto, la fattura.
          const emessa = fatturaEmessaById.get(m.id)
          if (emessa) {
            out.push({ kind: 'sub', cells: ['', '', '↳ incassa la fattura emessa', emessa.client_name ?? '', emessa.outlet_id ? outletLabel(emessa.outlet_id, incassiLk) : '', '', '', `Fatt. ${emessa.invoice_number ?? '?'}${emessa.invoice_date ? ` del ${fmtDate(emessa.invoice_date)}` : ''}${emessa.client_name ? ` intestata a ${emessa.client_name}` : ''}`, '', '', '', '', Math.round(emessa.total_amount * 100) / 100] })
          }
          const fatture = fattureDelMovimento(m)
          if (fatture.length > 1) {
            let somma = 0
            for (const p of fatture) {
              const imp = Math.round(Number(p.amount_paid ?? p.gross_amount ?? 0) * 100) / 100
              somma += imp
              const rata = p.installment_total && p.installment_total > 1 ? ` · rata ${p.installment_number ?? '?'}/${p.installment_total}` : ''
              out.push({ kind: isRiba(p) ? 'sub_riba' : 'sub', cells: ['', '', isRiba(p) ? '↳ di cui fattura RiBa' : '↳ di cui fattura', p.supplier_name ?? '', negozioFattura(p), p.supplier_vat ?? '', '', `Fatt. ${p.invoice_number ?? '?'}${p.invoice_date ? ` del ${fmtDate(p.invoice_date)}` : ''}${rata}${isRiba(p) ? ' · RiBa' : ''}`, '', '', '', '', imp] })
            }
            const resto = Math.round((Math.abs(m.amount) - somma) * 100) / 100
            if (Math.abs(resto) >= 0.005) out.push({ kind: 'sub', cells: ['', '', '↳ resto', resto > 0 ? 'commissioni o acconto non in fattura' : 'nota di credito o sconto', '', '', '', '', '', '', '', '', resto] })
            out.push({ kind: 'subtotal', cells: ['', '', '↳ totale movimento', `${fatture.length} fatture${Math.abs(resto) >= 0.005 ? ' e resto' : ''}`, '', '', '', '', '', '', '', '', Math.round(Math.abs(m.amount) * 100) / 100] })
          }
          return out
        }),
        { kind: 'close', cells: [`Saldo finale al ${quadPeriodo.ultimoGiorno} (calcolato)`, `${ms.length} movimenti`, '', '', '', '', '', '', '', q.entrate, q.uscite, q.saldo_finale_calcolato ?? ''] },
        { kind: 'close', cells: [`Saldo finale al ${quadPeriodo.ultimoGiorno} (banca)`, q.saldo_scarico_finale != null ? `banca al ${fmtDateTime(q.scaricato_finale)}: ${fmt(q.saldo_scarico_finale)}${rettificaLabel(q.rettifica_finale, q.anticipati_finale, dateEnd) ? ' ' + rettificaLabel(q.rettifica_finale, q.anticipati_finale, dateEnd) : ''}` : 'saldo banca non disponibile', '', '', '', '', '', '', '', '', '', q.saldo_finale ?? ''] },
        { kind: q.stato === 'quadra' ? 'ok' : q.stato === 'non_quadra' ? 'ko' : 'warn', cells: ['Differenza', q.stato === 'quadra' ? 'quadra' : q.stato === 'non_quadra' ? 'NON QUADRA' : 'saldi banca non disponibili', '', '', '', '', '', '', '', '', '', q.differenza ?? ''] },
      ]
      const name = sheetName(acc?.bank_name ?? 'Conto', used)
      nomiConti.push(name)
      if (acc) contoSheetByAcc.set(acc.id, name)
      addStyledSheet(wb, { name, rows: srows, widths: [30, 14, 26, 35, 30, 16, 8, 60, 18, 14, 14, 14, 14], moneyHeaders: ['Entrate', 'Uscite', 'Saldo', 'Di cui fattura'], tabColor: '1F3864' })
    }
    // Su richiesta di Patrizio (15/09) i fogli «Tutti i movimenti», «Pagamenti
    // fornitori» e «Riepilogo» non ci sono più: allo studio bastano gli estratti
    // per conto e per carta, gli incassi per outlet e i dipendenti. Le altre
    // viste restano a video e nel CSV. Gli importi sono in formato euro.
    // Foglio Incassi per outlet: una riga per entrata, con outlet, canale e come è stato attribuito
    addStyledSheet(wb, {
      name: foglioIncassi, tabColor: '548235',
      rows: [
        { kind: 'title', cells: [foglioIncassi] },
        { kind: 'meta', cells: ['Periodo', periodoLabel] },
        // Le righe sono raggruppate per conto, come i fogli degli estratti: la
        // prima riga e' il primo incasso del PRIMO CONTO, non del mese (il
        // Banco Fiorentino raccoglie solo i versamenti di contante, che
        // cominciano piu' tardi). Detto qui per non farlo scoprire a chi legge.
        { kind: 'meta', cells: ['Ordine', 'per conto, e dentro ogni conto per data: la prima riga non e\u0027 il primo giorno del mese, ma il primo incasso di quel conto'] },
        { kind: 'blank', cells: [] },
        ...(incassiRows.length > 0 ? conIntest(tableRows(incassiRows, r => (r.Outlet ? 'data' : 'warn'))) : [{ kind: 'text' as const, cells: ['Nessun incasso nel periodo'] }]),
      ],
      widths: INCASSI_COLUMN_WIDTHS, moneyHeaders: ['Importo'],
    })
    // Foglio Codici negozi: per ogni punto vendita i codici con cui compare su
    // estratti Nexi e Amex e negli accrediti in banca (Monica, 17/09/2026).
    addStyledSheet(wb, {
      name: 'Codici negozi', tabColor: '548235', filter: false,
      rows: buildCodiciSheet(buildCodiciRows(incassiLk.outlets, incassiLk.channels, contratti, bankNameOf), periodoLabel),
      widths: CODICI_WIDTHS,
    })
    // Foglio Dipendenti ed emolumenti: una riga per busta paga con il netto e la disposizione che l'ha pagata; in coda i flussi senza buste
    const dipRows: StyledRow[] = [
      { kind: 'title', cells: ['Dipendenti ed emolumenti'] },
      { kind: 'meta', cells: ['Periodo', periodoLabel] },
      { kind: 'meta', cells: ['Come si usa', 'Prendi «Addebito in banca», cercalo nel foglio del conto indicato in «Conto Banca» (colonna Uscite): quel movimento è la distinta di tutti i dipendenti con lo stesso ID flusso.'] },
      { kind: 'blank', cells: [] },
      ...(stipendiRows.length > 0 ? conIntest(tableRows(stipendiRows, r => (r['Pagato il'] ? 'data' : 'warn'))) : [{ kind: 'text' as const, cells: ['Nessuna busta paga né disposizione per emolumenti nel periodo'] }]),
    ]
    if (stipendi.flussi_non_abbinati.length > 0) {
      dipRows.push(
        { kind: 'blank', cells: [] },
        { kind: 'section', cells: ['Disposizioni senza buste paga che le spieghino'] },
        { kind: 'header', cells: ['', 'Pagato il', 'Conto Banca', 'ID flusso', 'Bonifici nel flusso (banca)', 'Importo flusso', 'Commissioni flusso', 'Addebito in banca', 'Causale'] },
        ...stipendi.flussi_non_abbinati.map((x): StyledRow => ({ kind: 'warn', cells: [
          '', fmtDate(x.flusso.transaction_date), bankNameOf(x.flusso.bank_account_id), x.info.id_flusso ?? '', x.info.n_pagamenti ?? '',
          x.info.importo_bonifici ?? Math.round(-x.flusso.amount * 100) / 100, x.info.commissioni ?? '', addebitoBanca(x.flusso, x.info), x.flusso.description ?? '',
        ] })),
      )
    }
    if (stipendi.rinvii.length > 0) {
      dipRows.push(
        { kind: 'blank', cells: [] },
        { kind: 'section', cells: ['Netti restituiti e rinviati'] },
        { kind: 'header', cells: ['', 'Rientrato il', 'Importo rientrato', 'Rinviato il', 'Conto Banca', 'ID flusso', 'Addebito in banca', 'Causale del rientro'] },
        ...stipendi.rinvii.map((x): StyledRow => ({ kind: 'data', cells: [
          '', fmtDate(x.rientro.transaction_date), Math.round(x.rientro.amount * 100) / 100, fmtDate(x.flusso.transaction_date), bankNameOf(x.flusso.bank_account_id),
          x.info.id_flusso ?? '', addebitoBanca(x.flusso, x.info), x.rientro.description ?? '',
        ] })),
        { kind: 'text', cells: ['Il netto era già pagato con la disposizione del mese: la banca lo ha riportato indietro (entrata dello stesso importo) e la nuova disposizione lo ha pagato di nuovo. Le due righe si annullano, la busta resta una.'] },
      )
    }
    addStyledSheet(wb, { name: 'Dipendenti ed emolumenti', rows: dipRows, widths: STIPENDI_COLUMN_WIDTHS, moneyHeaders: ['Netto', 'Importo flusso', 'Commissioni flusso', 'Addebito in banca'], tabColor: '7030A0' })
    // Un foglio per carta, come per i conti: intestazione, righe, totale letto e dichiarato, addebito in banca, differenza
    carte.forEach((c, ci) => {
      if (c.lines.length === 0) return
      const pm = cartePay[ci]
      const crows: StyledRow[] = [
        { kind: 'title', cells: [`Estratto carta ${c.label}`] },
        { kind: 'meta', cells: ['Carta', c.stmt.card_last4 ? `**** ${c.stmt.card_last4}` : ''] },
        { kind: 'meta', cells: ['Periodo', c.stmt.period_year && c.stmt.period_month ? `${MONTHS.find(m => m.v === c.stmt.period_month)?.l} ${c.stmt.period_year}` : periodoLabel] },
        ...(c.addebitatoQui && c.debit.movement ? [{ kind: 'meta' as const, cells: ['Perché è in questo file', `spese di ${MONTHS.find(m => m.v === c.stmt.period_month)?.l?.toLowerCase() ?? ''} ${c.stmt.period_year ?? ''}, addebitate in banca il ${fmtDate(c.debit.movement.transaction_date)}: il dettaglio sta nel file del mese dell'addebito, accanto alla riga della banca`] }] : []),
        { kind: 'meta', cells: ['File', c.stmt.filename] },
        ...(c.isPrepagata ? [{ kind: 'meta' as const, cells: ['Come si riconcilia', (() => {
          const fogli = Array.from(new Set(Array.from(c.ricariche.values()).map(mov => contoSheetByAcc.get(movementById.get(mov.id)?.bank_account_id ?? '') ?? '').filter(Boolean)))
          const dove = fogli.length > 0 ? `nel foglio «${fogli.join('», «')}»` : 'nel foglio del conto'
          return `Le RICARICHE (righe positive) sono le uscite «Ricarica carta prepagata» ${dove}: non sono spese, sono soldi passati dal conto alla carta. Le SPESE (righe negative) sono i pagamenti fatti con la carta, con la fattura accanto quando c'è. Controllo: saldo iniziale + ricariche − spese − commissioni = saldo finale.`
        })()] }] : []),
        { kind: 'blank', cells: [] },
        { kind: 'header', cells: ['Data acquisto', 'Data registrazione', 'Descrizione', 'Importo', 'Commissioni', 'Valuta', 'Fornitore', 'Fattura', 'Negozio', 'Pagata il', 'Riscontro banca', ...(c.isPrepagata && c.saldo ? ['Saldo'] : [])] },
        ...(c.isPrepagata && c.saldo ? [{ kind: 'open' as const, cells: ['Saldo iniziale', c.saldo.ancoraggio === 'documento' ? 'disponibilità del documento meno il netto del mese' : c.saldo.ancoraggio === 'catena' ? 'saldo finale del mese precedente (catena degli estratti)' : 'da zero: nessun estratto dichiara la disponibilità', '', '', '', '', '', '', '', '', '', c.saldo.saldo_iniziale] }] : []),
        ...(c.isPrepagata && c.saldo
          ? conSaldoProgressivo(c.lines, c.saldo.saldo_iniziale).map((x): StyledRow => {
            const r = buildCartaRow(c.label, x.line, pm.get(x.index), riscontroOf(ci, x.index), fmtDate, x.saldo, negozioFattura(pm.get(x.index)))
            return { kind: 'data', cells: [r['Data acquisto'], r['Data registrazione'], r.Descrizione, r.Importo, r.Commissioni, r.Valuta, r.Fornitore, r.Fattura, r.Negozio, r['Pagata il'], r['Riscontro banca'], r.Saldo] }
          })
          : c.lines.map((l, li): StyledRow => {
            const r = buildCartaRow(c.label, l, pm.get(li), riscontroOf(ci, li), fmtDate, null, negozioFattura(pm.get(li)))
            return { kind: 'data', cells: [r['Data acquisto'], r['Data registrazione'], r.Descrizione, r.Importo, r.Commissioni, r.Valuta, r.Fornitore, r.Fattura, r.Negozio, r['Pagata il'], r['Riscontro banca']] }
          })),
        { kind: 'close', cells: ['Totale operazioni (righe lette)', `${c.lines.length} operazioni: spese ${fmt(c.tot.spese)}, accrediti ${fmt(c.tot.accrediti)}, commissioni ${fmt(c.tot.commissioni)}`, '', c.computed] },
        { kind: 'close', cells: ['Totale dichiarato dal documento', '', '', c.stmt.statement_total ?? 'n.d.'] },
        ...(c.isPrepagata
          ? [
            { kind: (c.ricariche.size === c.nRicariche ? 'ok' : 'warn') as StyledRow['kind'], cells: ['Ricariche ritrovate in banca', `${c.ricariche.size} su ${c.nRicariche}`, '', ''] },
            ...(c.saldo ? [
              { kind: 'close' as const, cells: ['Saldo finale calcolato', 'saldo iniziale + ricariche − spese − commissioni', '', '', '', '', '', '', '', '', '', c.saldo.saldo_finale] },
              { kind: (c.saldo.ancoraggio === 'da_zero' ? 'warn' : 'ok') as StyledRow['kind'], cells: ['Ancoraggio del saldo', c.saldo.ancoraggio === 'documento' ? `confermato: è la Disponibilità stampata sul PDF di questo mese (${fmt(c.stmt.closing_balance ?? 0)})` : c.saldo.ancoraggio === 'catena' ? 'ricostruito a catena dal primo PDF con la Disponibilità' : 'da zero al primo estratto: importa un PDF del portale con la Disponibilità per ancorare il saldo', '', ''] },
              ...(c.stmt.closing_balance != null && c.saldo.ancoraggio !== 'documento' ? [{ kind: 'warn' as const, cells: ['Disponibilità stampata sul documento', `${fmt(c.stmt.closing_balance)} alla data di stampa del PDF: se diversa dal saldo finale, il PDF è stato stampato dopo altri movimenti`, '', ''] }] : []),
            ] : []),
          ]
          : [
            { kind: (c.debit.movement ? 'close' : 'warn') as StyledRow['kind'], cells: ['Addebito in banca', c.debit.movement ? `${fmtDate(c.debit.movement.transaction_date)}: ${c.debit.movement.description ?? ''}` : 'non trovato', '', c.debit.movement?.amount ?? ''] },
            { kind: (c.debit.movement ? 'ok' : 'warn') as StyledRow['kind'], cells: ['Differenza (commissioni della banca)', c.debit.movement ? (Math.abs(c.debit.differenza) < 0.005 ? 'quadra' : `quadra: l'addebito copre ${c.debit.n} estratti piu' ${fmt(c.debit.differenza)} di commissioni`) : 'addebito non trovato', '', c.debit.movement ? c.debit.differenza : ''] },
          ]),
      ]
      const name = nomiCartePre[ci] ?? sheetName(c.label, used)
      nomiCarte.push(name)
      addStyledSheet(wb, { name, rows: crows, widths: [30, 16, 50, 12, 11, 7, 30, 18, 30, 12, 30, 12], moneyHeaders: ['Importo', 'Commissioni', 'Saldo'], tabColor: 'C55A11' })
    })
    // Un foglio per carta di DEBITO: i pagamenti POS del periodo letti dai
    // movimenti del conto, stessa struttura degli estratti; niente addebito
    // cumulativo perche' ogni riga e' gia' in banca.
    const nomiCarteDebito: string[] = []
    carteDebito.forEach((g, gi) => {
      const pm = carteDebitoPay[gi]
      const drows: StyledRow[] = [
        { kind: 'title', cells: [g.label] },
        { kind: 'meta', cells: ['Conto', g.bankName] },
        { kind: 'meta', cells: ['IBAN', g.iban] },
        { kind: 'meta', cells: ['Periodo', periodoLabel] },
        { kind: 'meta', cells: ['Fonte', 'pagamenti POS presenti fra i movimenti del conto: ogni riga è già sull\'estratto conto, con la stessa data e lo stesso importo'] },
        { kind: 'blank', cells: [] },
        { kind: 'header', cells: ['Data acquisto', 'Data contabile', 'Esercente', 'Importo', 'Commissioni', 'Valuta', 'Fornitore', 'Fattura', 'Negozio', 'Pagata il', 'Riscontro banca'] },
        ...g.lines.map((l, li): StyledRow => {
          const r = buildCartaRow(g.label, l, pm.get(li), riscontroDebito(g.bankName, l), fmtDate, null, negozioFattura(pm.get(li)))
          return { kind: 'data', cells: [r['Data acquisto'], r['Data registrazione'], r.Descrizione, r.Importo, r.Commissioni, r.Valuta, r.Fornitore, r.Fattura, r.Negozio, r['Pagata il'], r['Riscontro banca']] }
        }),
        { kind: 'close', cells: ['Totale pagamenti POS', `${g.lines.length} operazioni: spese ${fmt(g.tot.spese)}${g.tot.commissioni !== 0 ? `, commissioni ${fmt(g.tot.commissioni)}` : ''}`, '', r2(-g.tot.spese)] },
        { kind: 'ok', cells: ['Riscontro', `tutte le ${g.lines.length} righe sono movimenti del conto ${bankShortName(g.bankName)}: nessun addebito cumulativo da cercare`, '', ''] },
      ]
      const name = sheetName(g.label, used)
      nomiCarteDebito.push(name)
      addStyledSheet(wb, { name, rows: drows, widths: [30, 16, 50, 12, 11, 7, 30, 18, 30, 12, 34], moneyHeaders: ['Importo', 'Commissioni'], tabColor: 'ED7D31' })
    })
    // Foglio Guida in testa: cosa c'è in ogni foglio e come si cerca
    const guida = buildGuidaRows({ periodo: periodoLabel, dataUsata, conti: nomiConti, carte: nomiCarte, carteDebito: nomiCarteDebito, flussiSenzaBuste: stipendi.flussi_non_abbinati.length })
    const aperte = controlliStudio.filter(c => c.stato === 'da_fare')
    if (forzato && aperte.length > 0) {
      // Subito sotto titolo e periodo: chi apre il file vede per prima cosa che è da completare.
      const dove = Math.min(guida.length, Math.max(1, guida.findIndex(r => r.kind === 'blank')))
      guida.splice(dove, 0,
        { kind: 'blank', cells: [] },
        { kind: 'section', cells: ['Da completare: il file è stato mandato prima che fosse pronto'] },
        ...aperte.map(c => ({ kind: 'warn' as const, cells: [c.titolo, c.dettaglio] })),
        { kind: 'text', cells: ['Queste voci si sistemano nel gestionale; seguirà un file aggiornato.'] },
      )
    }
    addStyledSheet(wb, { name: 'Guida', rows: guida
      // Le righe con i nomi veri di conti e carte non si adattano: un nome con «outlet» resta com'è.
      .map(r => (['Fogli per conto', 'Fogli per carta', 'Fogli per carta di debito'].includes(String(r.cells[0]))
        ? r
        : { ...r, cells: r.cells.map(c => (typeof c === 'string' ? adattaTermini(c, labels) : c)) })), widths: GUIDA_WIDTHS, filter: false, tabColor: 'BF9000', first: true })
    // Il file si scrive UNA volta e lo stesso blob va a chi l'ha chiesto e in
    // archivio: scrivendolo due volte le due copie differirebbero al byte
    // (ExcelJS ci mette dentro l'ora), e in archivio resterebbe una copia che
    // non è quella spedita. Prima si scarica, poi si archivia: se l'archivio
    // non risponde il file è comunque in mano a chi lo stava aspettando.
    const incompleto = forzato && aperte.length > 0
    const nomeExport = nomeFile(incompleto ? 'Prima nota INCOMPLETO' : 'Prima nota', 'xlsx')
    const blob = await workbookBlob(wb)
    scaricaBlob(blob, nomeExport)
    await archiviaExport(blob, nomeExport,
      incompleto ? `${NOTA_INCOMPLETO} Mancava: ${aperte.map(c => c.titolo).join('; ')}.` : null)
  }

  // ── Il file che va allo studio: archivio e invii ──────────────────────────
  // Chiesto da Patrizio il 16/11/2026: dei diciannove file del pacco di ottobre
  // l'unico non archiviato era proprio il nostro Excel. Ora ogni export resta,
  // e accanto si scrive quando è stato mandato e a chi.
  const [documentiPn, setDocumentiPn] = useState<DocumentoPrimaNota[]>([])
  const [inviiPn, setInviiPn] = useState<InvioPrimaNota[]>([])
  const [registraPer, setRegistraPer] = useState<DocumentoPrimaNota | null>(null)
  const [dataInvio, setDataInvio] = useState<string>('')
  const [destinatarioInvio, setDestinatarioInvio] = useState<string>('')
  const [noteInvio, setNoteInvio] = useState<string>('')

  const caricaArchivioPn = useCallback(async () => {
    if (!company?.id) return
    try {
      const docs = await caricaDocumentiPrimaNota(company.id, year, month || null)
      setDocumentiPn(docs)
      setInviiPn(docs.length > 0 ? await caricaInvii(company.id, docs.map(d => d.id)) : [])
    } catch {
      // L'archivio è un'informazione in più: se non si carica, la pagina resta
      // quella di prima senza bloccare l'export.
      setDocumentiPn([]); setInviiPn([])
    }
  }, [company?.id, year, month])

  useEffect(() => { void caricaArchivioPn() }, [caricaArchivioPn])

  // Il file è già stato scaricato quando questa parte gira: qualunque cosa vada
  // storta qui si dice e si lascia stare, mai un'eccezione che risale a chi ha
  // premuto Excel e si è già visto arrivare il file.
  const archiviaExport = async (blob: Blob, nome: string, note: string | null = null) => {
    const avvisa = (perche: string) => toast({
      type: 'warning',
      message: `Il file è stato scaricato, ma non è finito in archivio (${perche}). Riprova l'export più tardi.`,
    })
    if (!company?.id) { avvisa('azienda non disponibile'); return }
    try {
      const { data: sess } = await supabase.auth.getUser()
      const esito = await archiviaExportPrimaNota({
        blob, nomeFile: nome, companyId: company.id, userId: sess?.user?.id ?? null,
        year, month: month || null, note,
      })
      if (esito.errore) { avvisa(esito.errore); return }
      toast({ type: 'success', message: 'File scaricato e archiviato: lo ritrovi qui sotto, in «File mandati fuori».' })
      await caricaArchivioPn()
    } catch (e) {
      avvisa(e instanceof Error ? e.message : String(e))
    }
  }

  const riapriDocumentoPn = async (doc: DocumentoPrimaNota) => {
    const url = await urlFileArchiviato(doc.storage_bucket, doc.file_path)
    if (!url) { toast({ type: 'error', message: 'Il file non si apre: non è più nell\'archivio.' }); return }
    window.open(url, '_blank', 'noopener')
  }

  const salvaInvioPn = async () => {
    if (!company?.id || !registraPer) return
    try {
      await registraInvio({
        companyId: company.id, documento: registraPer,
        inviatoIl: dataInvio, destinatario: destinatarioInvio, note: noteInvio,
      })
      setRegistraPer(null)
      await caricaArchivioPn()
      toast({ type: 'success', message: 'Segnato. Da qui si vede sempre quale file è andato fuori, quando e a chi.' })
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Non è stato possibile segnare l\'invio.' })
    }
  }

  const annullaInvioPn = async (id: string) => {
    try {
      await annullaInvio(id)
      await caricaArchivioPn()
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Non è stato possibile togliere la riga.' })
    }
  }

  const chiudiAllegati = useCallback(() => setAllegatiDi(null), [])
  const Graffetta = ({ id, onApri }: { id: string; onApri: () => void }) => {
    const n = allegatiCarta[id] ?? 0
    return (
      <button type="button" onClick={onApri}
        title={n ? 'Vedi o aggiungi allegati' : 'Allega scontrino o ricevuta'}
        aria-label={n ? `${n} allegati` : 'Allega scontrino o ricevuta'}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs ${n ? 'text-blue-700 bg-blue-50 hover:bg-blue-100 font-medium' : 'text-slate-400 hover:text-blue-600 hover:bg-slate-100'}`}>
        <Paperclip size={13} />{n ? n : null}
      </button>
    )
  }

  // ── Strumenti per sistemare dalla Prima Nota (Patrizio, 11/12/2026) ───────
  // Sabrina vedeva «da chiarire» e «da attribuire» senza poter fare niente da
  // qui. Le scelte si scrivono nella nota del movimento (primaNotaExport.ts:
  // notaConNegozio, notaConSpiegazione): niente schema nuovo, e una nota già
  // scritta non si perde. Scrivono solo i profili che possono modificare i
  // movimenti (RLS di bank_transactions: super_advisor e contabile).
  const { profile } = useAuth()
  const navigate = useNavigate()
  const puoSistemare = profile?.role === 'super_advisor' || profile?.role === 'contabile'
  const firma = (): string => {
    const chi = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || profile?.email || 'gestionale'
    return `scelto da ${chi} il ${fmtDate(todayYMD())}`
  }
  // La nota si rilegge dal database prima di scrivere: se nel frattempo qualcuno
  // (o la riconciliazione) ci ha aggiunto un pezzo, il pezzo resta. E la
  // scrittura vale solo se la nota è ancora quella appena letta.
  const salvaNota = async (m: Movement, cambia: (nota: string | null) => string | null): Promise<boolean> => {
    if (!companyId) return false
    const { data: fresca, error: eLet } = await supabase.from('bank_transactions')
      .select('note').eq('id', m.id).eq('company_id', companyId).maybeSingle()
    if (eLet || !fresca) { toast({ type: 'error', message: `Non salvato: ${eLet?.message ?? 'movimento non trovato.'}` }); return false }
    const prima = (fresca as { note: string | null }).note ?? null
    const nota = cambia(prima)
    let q = supabase.from('bank_transactions').update({ note: nota } as never).eq('id', m.id).eq('company_id', companyId)
    q = prima == null ? q.is('note', null) : q.eq('note', prima)
    const { data, error: e } = await q.select('id')
    if (e || !data || data.length === 0) {
      toast({ type: 'error', message: `Non salvato: ${e?.message ?? 'il tuo profilo non può modificare i movimenti, oppure la nota è cambiata proprio ora: riprova.'}` })
      return false
    }
    setRawMovements(cur => cur.map(x => (x.id === m.id ? { ...x, note: nota } : x)))
    return true
  }
  const [spiegaPer, setSpiegaPer] = useState<Movement | null>(null)
  const [testoSpiega, setTestoSpiega] = useState('')
  const apriSpiega = (m: Movement) => { setTestoSpiega(spiegazioneStudio(m.note) ?? ''); setSpiegaPer(m) }
  const salvaSpiega = async () => {
    if (!spiegaPer) return
    if (await salvaNota(spiegaPer, n => notaConSpiegazione(n, testoSpiega))) {
      toast({ type: 'success', message: testoSpiega.trim() ? 'Spiegazione salvata: va nel file per lo studio, nella causale.' : 'Spiegazione tolta.' })
      setSpiegaPer(null)
    }
  }
  const scegliNegozio = async (m: Movement, outletId: string) => {
    const code = outletId ? incassiLk.outlets.get(outletId)?.code ?? null : null
    if (outletId && !code) { toast({ type: 'error', message: 'Questo negozio non ha un codice: si sceglie solo un negozio con il codice.' }); return }
    if (await salvaNota(m, n => notaConNegozio(n, code, firma()))) {
      toast({ type: 'success', message: code ? `Incasso assegnato a ${outletLabel(outletId, incassiLk)}.` : 'Scelta del negozio tolta.' })
    }
  }
  const negoziConCodice = useMemo(
    () => [...incassiLk.outlets.entries()].filter(([, o]) => o.code).sort((a, b) => (a[1].name ?? '').localeCompare(b[1].name ?? '', 'it')),
    [incassiLk],
  )
  const strumentiChiarire = (m: Movement) => {
    if (classifyMovement(m) !== 'da_chiarire') return null
    const sp = spiegazioneStudio(m.note)
    return (
      <div className="mt-1 flex flex-wrap justify-center gap-1">
        {m.amount < 0 && (
          <button type="button" onClick={() => navigate(`/banche?tab=riconciliazione&movimento=${m.id}`)}
            title="Apre la Riconciliazione su questo movimento, per agganciarlo alla fattura che paga"
            className="text-[11px] px-1.5 py-0.5 rounded border border-blue-200 text-blue-700 hover:bg-blue-50">Aggancia</button>
        )}
        <button type="button" onClick={() => apriSpiega(m)} disabled={!puoSistemare}
          title={sp ? `Per lo studio: ${sp}` : 'Scrivi cos\'è questo movimento: va nel file per lo studio'}
          className={`text-[11px] px-1.5 py-0.5 rounded border disabled:opacity-50 ${sp ? 'border-emerald-200 text-emerald-700 bg-emerald-50' : 'border-orange-200 text-orange-800 hover:bg-orange-50'}`}>
          {sp ? 'Spiegato' : 'Spiega'}
        </button>
      </div>
    )
  }

  // Menu del negozio sugli incassi che il gestionale non sa attribuire, e su
  // quelli già scelti a mano (per correggerli). Gli altri non si toccano: il
  // negozio lo dicono la chiusura di cassa, il terminale o la parola chiave.
  const sceltaNegozio = (m: Movement, a: { outlet_id: string | null; attribuzione: string }) => {
    if (!puoSistemare || (a.outlet_id && a.attribuzione !== 'nota')) return null
    return (
      <select value={a.attribuzione === 'nota' ? a.outlet_id ?? '' : ''} onChange={e => void scegliNegozio(m, e.target.value)}
        aria-label="Scegli il negozio di questo incasso"
        className="mt-1 block text-xs border border-orange-200 rounded px-1 py-0.5 bg-white text-slate-700 max-w-[200px]">
        <option value="">{a.outlet_id ? 'Togli la scelta' : 'Scegli il negozio…'}</option>
        {negoziConCodice.map(([id, o]) => <option key={id} value={id}>{formatOutletName(o.name)}</option>)}
      </select>
    )
  }

  const KindBadge = ({ m }: { m: Movement }) => {
    const k = classifyMovement(m)
    return <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${KIND_BADGE[k]}`}>{tipoMovimentoOf(m)}</span>
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-slate-600">
          Riepilogo movimenti bancari per periodo, formato pronto per la commercialista.
          Sorgente: <strong>banche A-Cube</strong>. Ogni riga dice che tipo di movimento è e
          quali fatture o F24 salda.
        </p>
      </div>

      {/* Filtri */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="text-xs text-slate-600 flex items-center gap-1"><Calendar size={12} /> Anno</span>
          <select value={year} onChange={e => setYear(parseInt(e.target.value))}
            className="mt-1 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
            {[today.getFullYear() - 2, today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1].map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-slate-600">Mese</span>
          <select value={month ?? ''} onChange={e => setMonth(e.target.value ? parseInt(e.target.value) : null)}
            className="mt-1 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
            <option value="">Tutto l'anno</option>
            {MONTHS.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}
          </select>
        </label>
        <label className="block flex-1 min-w-[200px]">
          <span className="text-xs text-slate-600 flex items-center gap-1"><Filter size={12} /> Conto</span>
          <select value={bankAccountId} onChange={e => setBankAccountId(e.target.value)}
            className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
            <option value="all">Tutti i conti</option>
            {bankAccounts.map(b => (
              <option key={b.id} value={b.id}>
                {b.bank_name}{b.account_name ? ` — ${b.account_name}` : ''}{b.iban ? ` (***${b.iban.slice(-6)})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-slate-600">Periodo per</span>
          <select value={dateBasis} onChange={e => setDateBasis(e.target.value as DateBasis)} title="Data contabile: quella stampata dalla banca sull'estratto conto. Data operazione: quella in cui è avvenuto il movimento."
            className="mt-1 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
            <option value="contabile">Data contabile (banca)</option>
            <option value="operazione">Data operazione</option>
          </select>
        </label>
        <button onClick={loadMovements} disabled={loading} title="Aggiorna"
          className="px-3 py-2 text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100">
          {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
        </button>
        <div className="flex-1" />
        {/* Si scarica solo quello che e' stato letto per intero: mentre i dati
            arrivano, o se un'area non si e' caricata, i pulsanti restano spenti
            e dicono perche'. Un file parziale con l'intestazione del periodo
            giusto e' peggio di nessun file: finisce dalla commercialista. */}
        <Tooltip content={loading || loadingPag ? 'Attendi: i movimenti del periodo si stanno ancora caricando' : error ? `Non si scarica: ${error}. Ricarica con il pulsante qui accanto.` : 'Scarica la vista aperta'}>
          <button onClick={exportCsv} disabled={loading || loadingPag || !!error || (view === 'banca' ? rows : view === 'pagamenti' ? pagRows : view === 'incassi' ? incassiRows : view === 'dipendenti' ? stipendiRows : carteRows).length === 0}
            className="inline-flex items-center gap-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg text-sm font-medium">
            <Download size={14} /> CSV
          </button>
        </Tooltip>
        <Tooltip content={loading || loadingPag ? 'Attendi: i movimenti del periodo si stanno ancora caricando' : error ? `Non si scarica: ${error}. Ricarica con il pulsante qui accanto.` : !studioPronto ? 'Il file per lo studio non è ancora pronto: ti chiedo conferma prima di scaricarlo' : 'Scarica tutto il periodo in un file Excel'}>
          <button onClick={() => { if (studioPronto) void exportXlsx(); else setConfermaForza(true) }} disabled={loading || loadingPag || !!error || (rows.length === 0 && pagRows.length === 0)}
            className="inline-flex items-center gap-2 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
            <FileSpreadsheet size={14} /> Excel
          </button>
        </Tooltip>
      </div>

      {/* Pronto per lo studio? Le voci che mancano prima di mandare il file
          (Patrizio, 09/12/2026). Chiuso mostra solo l'esito; aperto, una riga
          per voce con cosa fare e il collegamento alla scheda giusta. */}
      {!loading && !error && (loadingPag || loadingCarte) && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 mb-4 px-3 py-2 text-sm text-slate-600 flex items-center gap-2">
          <Loader2 size={14} className="animate-spin" /> Pronto per lo studio? Controllo in corso: si stanno caricando pagamenti e carte.
        </div>
      )}
      {!loading && !error && !loadingPag && !loadingCarte && (
        <div className={`rounded-xl border mb-4 overflow-hidden ${esitoStudio.pronto ? 'border-emerald-200 bg-emerald-50' : 'border-orange-200 bg-orange-50'}`}>
          <button onClick={() => setStudioAperto(v => !v)} aria-expanded={studioAperto}
            className="w-full px-3 py-2 flex items-center gap-2 text-left text-sm">
            {esitoStudio.pronto ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={16} className="text-orange-600 shrink-0" />}
            <span className="font-semibold text-slate-800">Pronto per lo studio?</span>
            <span className={esitoStudio.pronto ? 'text-emerald-800' : 'text-orange-900'}>
              {esitoStudio.pronto
                ? `Sì, si può mandare${esitoStudio.avvisi > 0 ? ` (${esitoStudio.avvisi} ${esitoStudio.avvisi === 1 ? 'cosa' : 'cose'} da sapere)` : ''}`
                : `Non ancora: ${esitoStudio.daFare} ${esitoStudio.daFare === 1 ? 'cosa' : 'cose'} da sistemare${esitoStudio.avvisi > 0 ? `, ${esitoStudio.avvisi} da sapere` : ''}`}
            </span>
            <ChevronDown size={14} className={`ml-auto text-slate-500 transition-transform ${studioAperto ? 'rotate-180' : ''}`} />
          </button>
          {!esitoStudio.pronto && (
            <div className="px-3 pb-2 -mt-1 flex justify-end">
              <button onClick={() => setConfermaForza(true)} disabled={rows.length === 0}
                className="text-xs px-2 py-1 rounded border border-orange-300 text-orange-900 bg-white hover:bg-orange-100 disabled:opacity-50">
                Forza e scarica il file
              </button>
            </div>
          )}
          {studioAperto && (
            <ul className="bg-white border-t border-slate-100 divide-y divide-slate-100">
              {controlliStudio.map(c => (
                <li key={c.chiave} className="px-3 py-2 flex items-start gap-2 text-sm">
                  <span className={`mt-0.5 shrink-0 text-[11px] font-medium px-1.5 py-0.5 rounded ${c.stato === 'ok' ? 'bg-emerald-100 text-emerald-700' : c.stato === 'da_fare' ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-600'}`}>
                    {c.stato === 'ok' ? 'a posto' : c.stato === 'da_fare' ? 'da sistemare' : 'da sapere'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div><span className="font-medium text-slate-800">{c.titolo}</span> <span className="text-slate-600">{c.dettaglio}</span></div>
                    {c.cosaFare && <div className="text-xs text-slate-500 mt-0.5">{c.cosaFare}</div>}
                  </div>
                  {c.vai && c.stato !== 'ok' && (
                    <button onClick={() => vaiAlControllo(c.vai!)} className="shrink-0 text-xs text-blue-600 hover:underline">guarda</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* File mandati fuori. Nasce il 16/11/2026: dei diciannove file del pacco
          di ottobre l'unico non archiviato era proprio il nostro Excel, e a
          settimane di distanza non si poteva dire cosa avesse lo studio. Ora
          ogni export resta qui, e accanto c'è quando è stato mandato e a chi:
          quella riga la scrive una persona, perché le mail partono da Gmail e
          il gestionale non le vede. */}
      <div className="mb-4 bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center gap-2 mb-2">
          <FileSpreadsheet size={16} className="text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-700">
            File mandati fuori — {periodoInChiaro(year, month || null)}
          </h2>
          <span className="text-xs text-slate-400">{documentiPn.length > 0 ? `${documentiPn.length} in archivio` : ''}</span>
        </div>
        {documentiPn.length === 0 ? (
          <p className="text-sm text-slate-500">
            Per questo periodo non c'è nessun file in archivio. Si archivia da sé quando scarichi l'Excel:
            da quel momento lo ritrovi qui, e puoi segnare quando lo hai mandato.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {documentiPn.map(doc => {
              const st = statoInvio(doc.id, inviiPn)
              const miei = inviiPn.filter(i => i.document_id === doc.id)
              return (
                <li key={doc.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-sm text-slate-800 font-medium">{doc.file_name}</span>
                  <span className="text-xs text-slate-500">generato il {fmtDate(doc.uploaded_at)}</span>
                  {eIncompleto(doc) && (
                    <span title={doc.note ?? 'Scaricato con «Forza e scarica il file» prima che fosse pronto'}
                      className="text-xs px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200">
                      incompleto
                    </span>
                  )}
                  {st.inviato ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      mandato il {fmtDate(st.ultimo!.inviato_il)} a {st.ultimo!.destinatario}
                      {st.quanti > 1 ? ` (+${st.quanti - 1})` : ''}
                    </span>
                  ) : (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      non ancora mandato
                    </span>
                  )}
                  <div className="flex-1" />
                  <button onClick={() => void riapriDocumentoPn(doc)}
                    className="text-xs px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50">
                    Riapri il file
                  </button>
                  <button onClick={() => { setDestinatarioInvio(destinatarioProposto(inviiPn)); setDataInvio(todayYMD()); setNoteInvio(''); setRegistraPer(doc) }}
                    className="text-xs px-2 py-1 rounded border border-emerald-200 text-emerald-700 hover:bg-emerald-50">
                    Segna come mandato
                  </button>
                  {miei.length > 0 && (
                    <details className="w-full">
                      <summary className="text-xs text-slate-500 cursor-pointer">Gli invii di questo file ({miei.length})</summary>
                      <ul className="mt-1 ml-4 text-xs text-slate-600 space-y-0.5">
                        {miei.map(i => (
                          <li key={i.id} className="flex items-center gap-2">
                            <span>{fmtDate(i.inviato_il)} → {i.destinatario}{i.note ? ` · ${i.note}` : ''}</span>
                            <button onClick={() => void annullaInvioPn(i.id)}
                              className="text-rose-600 hover:underline" title="Toglie solo questa riga: il file resta in archivio">
                              togli
                            </button>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {spiegaPer && (
        <Modal open onClose={() => setSpiegaPer(null)} title="Spiega questo movimento allo studio">
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">
              {fmtDate(spiegaPer.transaction_date)} · {spiegaPer.amount > 0 ? '+' : '−'} € {fmt(Math.abs(spiegaPer.amount))} · {contropartitaOf(spiegaPer) || causaleOf(spiegaPer) || 'movimento'}
            </p>
            <label className="block">
              <span className="text-slate-700">Cos'è questo movimento? La frase va nel file per lo studio, nella causale.</span>
              <textarea value={testoSpiega} onChange={e => setTestoSpiega(e.target.value)} rows={3} maxLength={300} autoFocus
                placeholder="Per esempio: effetti ritirati Humatics, li ripaghiamo a gennaio"
                className="mt-1 w-full border border-slate-200 rounded-lg px-3 py-2 text-sm" />
            </label>
            <p className="text-xs text-slate-500">Un movimento spiegato non blocca più il file. Se è il pagamento di una fattura, meglio «Aggancia»: lo studio vede la fattura.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSpiegaPer(null)} className="px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">Annulla</button>
              <button onClick={() => void salvaSpiega()} className="px-3 py-2 text-sm rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium">
                {testoSpiega.trim() ? 'Salva' : 'Togli la spiegazione'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confermaForza && (
        <Modal open onClose={() => setConfermaForza(false)} title="Il file per lo studio non è ancora pronto">
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">Mancano ancora queste cose:</p>
            <ul className="space-y-1">
              {controlliStudio.filter(c => c.stato === 'da_fare').map(c => (
                <li key={c.chiave}><span className="font-medium text-slate-800">{c.titolo}</span> <span className="text-slate-600">{c.dettaglio}</span></li>
              ))}
            </ul>
            <p className="text-slate-600">Se lo scarichi lo stesso, l'elenco va in testa al foglio Guida, così lo studio sa che arriverà un file aggiornato.</p>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => { setConfermaForza(false); setStudioAperto(true) }}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                Sistemo prima
              </button>
              <button onClick={() => { setConfermaForza(false); void exportXlsx(true) }}
                className="px-3 py-2 text-sm rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-medium">
                Forza e scarica il file
              </button>
            </div>
          </div>
        </Modal>
      )}

      {registraPer && (
        <Modal open onClose={() => setRegistraPer(null)} title="Segna il file come mandato">
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              «{registraPer.file_name}», periodo {periodoInChiaro(registraPer.year, registraPer.month)}.
              Il gestionale non vede le mail: scrivi tu quando è stato mandato e a chi, così fra sei mesi
              si sa che cosa aveva in mano chi lo ha ricevuto.
            </p>
            <label className="block text-sm">
              <span className="text-slate-600">Mandato il</span>
              <input type="date" value={dataInvio} onChange={e => setDataInvio(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">A chi</span>
              <input type="text" value={destinatarioInvio} onChange={e => setDestinatarioInvio(e.target.value)}
                placeholder="studio, commercialista, banca…"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </label>
            <label className="block text-sm">
              <span className="text-slate-600">Nota (facoltativa)</span>
              <input type="text" value={noteInvio} onChange={e => setNoteInvio(e.target.value)}
                placeholder="per esempio: con gli estratti conto e i cedolini"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setRegistraPer(null)}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                Annulla
              </button>
              <button onClick={() => void salvaInvioPn()} disabled={!destinatarioInvio.trim() || !dataInvio}
                className="px-3 py-2 text-sm rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium">
                Salva
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Vista: movimenti banca (una riga per movimento) o pagamenti fornitori (una riga per fattura) */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 mb-4" role="tablist" aria-label="Vista prima nota">
        <button role="tab" aria-selected={view === 'banca'} onClick={() => setView('banca')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium ${view === 'banca' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          <Landmark size={14} /> Movimenti banca <span className="text-xs opacity-70">{totals.count}</span>
        </button>
        <button role="tab" aria-selected={view === 'pagamenti'} onClick={() => setView('pagamenti')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium ${view === 'pagamenti' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          <Receipt size={14} /> Pagamenti fornitori <span className="text-xs opacity-70">{pagamentiVisibili.length}</span>
        </button>
        <button role="tab" aria-selected={view === 'incassi'} onClick={() => setView('incassi')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium ${view === 'incassi' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          <Store size={14} /> {foglioIncassi} <span className="text-xs opacity-70">{incassi.length}</span>
        </button>
        <button role="tab" aria-selected={view === 'dipendenti'} onClick={() => setView('dipendenti')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium ${view === 'dipendenti' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          <Users size={14} /> Dipendenti <span className="text-xs opacity-70">{stipendi.rows.length}</span>
        </button>
        <button role="tab" aria-selected={view === 'carte'} onClick={() => setView('carte')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium ${view === 'carte' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          <CreditCard size={14} /> Carte <span className="text-xs opacity-70">{carte.length}</span>
        </button>
      </div>

      {view === 'banca' && (<>
      {/* KPI */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        <KpiBox label="Movimenti" value={totals.count.toString()} color="slate" />
        <KpiBox label="Entrate (Dare)" value={`€ ${fmt(totals.dare)}`} color="emerald" />
        <KpiBox label="Uscite (Avere)" value={`€ ${fmt(totals.avere)}`} color="red" />
        <KpiBox label="Saldo netto" value={`€ ${fmt(totals.netto)}`} color={totals.netto >= 0 ? 'emerald' : 'red'} />
        <KpiBox label="Da chiarire" value={totals.daChiarire.toString()} color={totals.daChiarire > 0 ? 'orange' : 'slate'}
          hint={totals.daChiarire > 0 ? 'Clicca per vedere solo questi movimenti e agganciarli in Riconciliazione o in Scadenze fiscali' : 'Nessun movimento senza spiegazione nel periodo'}
          active={kindFilter === 'da_chiarire'} onClick={totals.daChiarire > 0 ? () => toggleKind('da_chiarire') : undefined} />
      </div>

      {/* Riepilogo per tipo di movimento (solo a video) */}
      {byKind.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-3 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {byKind.map(k => (
            <button key={k.kind} type="button" onClick={() => toggleKind(k.kind)} aria-pressed={kindFilter === k.kind}
              title={kindFilter === k.kind ? 'Togli il filtro' : `Mostra solo: ${k.label}`}
              className={`inline-flex items-center gap-1.5 rounded px-1 py-0.5 -mx-1 hover:bg-slate-100 ${kindFilter === k.kind ? 'ring-2 ring-slate-900 bg-slate-100' : ''}`}>
              <span className={`inline-block px-1.5 py-0.5 rounded font-medium ${KIND_BADGE[k.kind]}`}>{k.label}</span>
              <span className="tabular-nums">{k.n}</span>
              {k.entrate > 0 && <span className="text-emerald-700 tabular-nums">+{fmt(k.entrate)}</span>}
              {k.uscite > 0 && <span className="text-red-700 tabular-nums">−{fmt(k.uscite)}</span>}
            </button>
          ))}
        </div>
      )}
      {kindFilter && (
        <div className="flex items-center justify-between gap-3 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 mb-4 text-sm text-orange-900">
          <span>
            Filtro attivo: <strong>{KIND_LABELS[kindFilter]}</strong> · {movementsShown.length} movimenti su {movements.length}.
            {kindFilter === 'da_chiarire' && ' Per ognuno: se è un pagamento a fornitore agganciarlo in Riconciliazione, se è un F24 in Scadenze fiscali; il resto va spiegato a mano alla commercialista.'}
            {' '}Gli export restano completi.
          </span>
          <button type="button" onClick={() => setKindFilter(null)} className="shrink-0 px-2 py-1 rounded bg-white border border-orange-200 hover:bg-orange-100 text-xs font-medium">Togli filtro</button>
        </div>
      )}

      {/* Differenza di quadratura: cosa vuol dire e cosa fare (si apre dal riquadro rosso) */}
      <Modal open={quadSpiega} onClose={() => setQuadSpiega(false)} title="La quadratura non torna: cosa fare" maxWidthClass="max-w-2xl">
        <div className="space-y-4 text-sm text-slate-700">
          {quadratura.filter(q => q.stato === 'non_quadra').map(q => {
            const d = q.differenza ?? 0
            return (
              <div key={q.bank_account_id} className="rounded-lg border border-red-200 bg-red-50/60 p-3 space-y-1.5">
                <div className="font-semibold text-slate-900">{accountName(q.bank_account_id)}</div>
                <div>
                  Saldo della banca al {quadPeriodo.ultimoGiorno}: <strong className="tabular-nums">{fmt(q.saldo_finale ?? 0)}</strong>. Saldo iniziale più i movimenti che abbiamo: <strong className="tabular-nums">{fmt(q.saldo_finale_calcolato ?? 0)}</strong>. Differenza: <strong className="tabular-nums text-red-700">{fmt(d)}</strong>.
                </div>
                <div>
                  {d < 0
                    ? `Da noi risultano ${fmt(Math.abs(d))} in più della banca: manca un'uscita che la banca ha già contato, oppure un'entrata è registrata due volte.`
                    : `Da noi risultano ${fmt(Math.abs(d))} in meno della banca: manca un'entrata che la banca ha già contato, oppure un'uscita è registrata due volte.`}
                </div>
                {q.nasce_allo_scarico && (
                  <div>La differenza compare con lo scarico del <strong>{fmtDateTime(q.nasce_allo_scarico)}</strong>: sull'estratto della banca si cerca da quel giorno in poi.</div>
                )}
              </div>
            )
          })}
          <div>
            <div className="font-semibold text-slate-900 mb-1">Cosa ha già controllato il gestionale</div>
            <p>Ha cercato fra i movimenti arrivati nei dieci giorni successivi quelli che la banca aveva già contato nel saldo (succede con i pagamenti con carta, registrati qualche giorno dopo l'operazione). Nessuna combinazione spiega questa differenza al centesimo, quindi non è una questione di date.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 mb-1">Cosa fare, in ordine</div>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Scheda <strong>Conti Bancari</strong>: premi «Aggiorna conti e movimenti», poi torna qui e ricarica con il pulsante accanto ai filtri. Se mancava un movimento, arriva e la riga diventa verde.</li>
              <li>Se la differenza resta, apri l'estratto o l'home banking di quel conto e confronta i movimenti dal giorno indicato sopra: cerca un importo uguale alla differenza, o due o tre che la sommano.</li>
              <li>Se non lo trovi, apri una segnalazione dalla pagina <strong>Ticket</strong> scrivendo conto, mese e importo della differenza: il movimento va recuperato dalla banca, non si inserisce a mano.</li>
            </ol>
          </div>
          <p className="text-slate-500">Il file si può esportare lo stesso: nel foglio di quel conto la riga «Differenza» porta scritto «NON QUADRA» con l'importo, così lo studio lo vede.</p>
        </div>
      </Modal>

      {/* Quadratura con l'estratto conto: saldo iniziale banca + movimenti nostri = saldo finale banca.
          I saldi vengono dallo scarico A-Cube, non dai movimenti: se quadra, l'export è completo. */}
      {!loading && movements.length > 0 && (
        <div id="pn-quadratura" className="bg-white rounded-xl border border-slate-200 mb-4 overflow-hidden scroll-mt-4">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Scale size={14} /> Quadratura con l'estratto conto
            {quadratura.every(q => q.stato === 'quadra') && <span className="ml-auto text-xs font-medium px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">tutti i conti quadrano</span>}
            {quadratura.some(q => q.stato === 'non_quadra') && <button type="button" onClick={() => setQuadSpiega(true)} className="ml-auto text-xs font-medium px-2 py-0.5 rounded bg-red-100 text-red-700 hover:bg-red-200 underline decoration-dotted underline-offset-2">c'è una differenza: cosa fare</button>}
          </div>
          <TableScroll>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left">Conto</th>
                  <th className="px-3 py-2 text-right">Saldo al {quadPeriodo.giornoPrima}</th>
                  <th className="px-3 py-2 text-right">Entrate</th>
                  <th className="px-3 py-2 text-right">Uscite</th>
                  <th className="px-3 py-2 text-right">Saldo al {quadPeriodo.ultimoGiorno} calcolato</th>
                  <th className="px-3 py-2 text-right">Saldo al {quadPeriodo.ultimoGiorno} (banca)</th>
                  <th className="px-3 py-2 text-right">Differenza</th>
                </tr>
              </thead>
              <tbody>
                {quadratura.map(q => (
                  <tr key={q.bank_account_id} className="border-t border-slate-100">
                    <td className="px-3 py-1.5 text-slate-800">
                      {accountName(q.bank_account_id)}
                      <span className="block text-slate-400">{q.n_movimenti} movimenti</span>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {q.saldo_iniziale != null ? fmt(q.saldo_iniziale) : <span className="text-slate-400">n.d.</span>}
                      {q.saldo_scarico_iniziale != null && (
                        <Tooltip content={`Saldo letto dalla banca allo scarico del ${fmtDateTime(q.scaricato_iniziale)}: ${fmt(q.saldo_scarico_iniziale)}. ${rettificaLabel(q.rettifica_iniziale, q.anticipati_iniziale, prevDay(dateStart)) || 'Nessuna rettifica.'}`}>
                          <span className="block text-slate-400 cursor-help">banca al {fmtDateTime(q.scaricato_iniziale)}{(q.rettifica_iniziale.piu.length + q.rettifica_iniziale.meno.length + q.anticipati_iniziale.length) > 0 && ` · ${q.rettifica_iniziale.piu.length + q.rettifica_iniziale.meno.length + q.anticipati_iniziale.length} rettifiche`}</span>
                        </Tooltip>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-emerald-700">+{fmt(q.entrate)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-red-700">−{fmt(q.uscite)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {q.saldo_finale_calcolato != null ? fmt(q.saldo_finale_calcolato) : <span className="text-slate-400">n.d.</span>}
                      <span className="block text-slate-400">saldo iniziale + movimenti</span>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {q.saldo_finale != null ? fmt(q.saldo_finale) : <span className="text-slate-400">n.d.</span>}
                      {q.saldo_scarico_finale != null && (
                        <Tooltip content={`Saldo letto dalla banca allo scarico del ${fmtDateTime(q.scaricato_finale)}: ${fmt(q.saldo_scarico_finale)}. ${rettificaLabel(q.rettifica_finale, q.anticipati_finale, dateEnd) || 'Nessuna rettifica.'}`}>
                          <span className="block text-slate-400 cursor-help">banca al {fmtDateTime(q.scaricato_finale)}{(q.rettifica_finale.piu.length + q.rettifica_finale.meno.length + q.anticipati_finale.length) > 0 && ` · ${q.rettifica_finale.piu.length + q.rettifica_finale.meno.length + q.anticipati_finale.length} rettifiche`}</span>
                        </Tooltip>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {q.stato === 'quadra' && <span className="inline-block px-2 py-0.5 rounded font-medium bg-emerald-100 text-emerald-700">0,00 · quadra</span>}
                      {q.stato === 'non_quadra' && <button type="button" onClick={() => setQuadSpiega(true)} title="Perché non quadra e cosa fare" className="inline-block px-2 py-0.5 rounded font-medium bg-red-100 text-red-700 hover:bg-red-200 underline decoration-dotted underline-offset-2">{fmt(q.differenza ?? 0)}</button>}
                      {q.stato === 'senza_saldi' && <Tooltip content="La banca non ha fornito il saldo allo scarico per questo periodo (movimenti importati prima di marzo 2026 o senza dati A-Cube)"><span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-500 cursor-help">saldi n.d.</span></Tooltip>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          {/* Contante: la banca vede solo versamenti e prelievi; il resto sta nelle chiusure di cassa */}
          <div className="px-3 py-2 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-x-5 gap-y-1">
            <span className="font-semibold text-slate-800">Contante</span>
            <span>Versamenti in banca <strong className="tabular-nums text-emerald-700">{fmt(quadContante.versamenti_banca)}</strong> ({quadContante.n_versamenti_banca})</span>
            <span>Prelievi dalla banca <strong className="tabular-nums text-red-700">{fmt(quadContante.prelievi_banca)}</strong> ({quadContante.n_prelievi_banca})</span>
            {quadContante.cassa ? (<>
              <span>Chiusure di cassa <strong>{quadContante.cassa.n_chiusure}</strong> su {quadContante.cassa.outlets} {quadContante.cassa.outlets === 1 ? labels.pointOfSaleLower : labels.pointOfSalePluralLower} ({fmtDate(quadContante.cassa.dal)} → {fmtDate(quadContante.cassa.al)})</span>
              <span>Contanti incassati <strong className="tabular-nums">{fmt(quadContante.cassa.contanti_incassati)}</strong></span>
              <span>Spese di cassa <strong className="tabular-nums">{fmt(quadContante.cassa.spese)}</strong>{quadContante.cassa.rimborsi > 0 && <> · rimborsi <strong className="tabular-nums">{fmt(quadContante.cassa.rimborsi)}</strong></>}</span>
              <span>Versamenti dichiarati <strong className="tabular-nums">{fmt(quadContante.cassa.versamenti_dichiarati)}</strong> ({quadContante.cassa.n_versamenti_dichiarati}), ritrovati in banca <strong className="tabular-nums">{fmt(quadContante.cassa.versamenti_trovati_in_banca)}</strong> ({quadContante.cassa.n_versamenti_trovati})</span>
              <span>Fondo + da versare: inizio <strong className="tabular-nums">{quadContante.cassa.fondo_iniziale != null ? fmt(quadContante.cassa.fondo_iniziale) : 'n.d.'}</strong>, fine contato <strong className="tabular-nums">{quadContante.cassa.fondo_finale != null ? fmt(quadContante.cassa.fondo_finale) : 'n.d.'}</strong>, fine calcolato <strong className="tabular-nums">{quadContante.cassa.fondo_finale_calcolato != null ? fmt(quadContante.cassa.fondo_finale_calcolato) : 'n.d.'}</strong>
                {quadContante.cassa.differenza != null && <> · differenza <strong className={`tabular-nums ${Math.abs(quadContante.cassa.differenza) < 0.005 ? 'text-emerald-700' : 'text-red-700'}`}>{fmt(quadContante.cassa.differenza)}</strong></>}
                {quadContante.cassa.fondo_iniziale == null && <span className="text-slate-400"> (il primo giorno di almeno {labels.art.un} parte senza fondo noto, né nella chiusura né in una chiusura dei 7 giorni prima: la quadratura cassa comincia dal periodo successivo)</span>}
                {quadContante.cassa.fondo_iniziale != null && quadContante.cassa.fondo_da_chiusura_prima > 0 && <span className="text-slate-400"> (fondo d'inizio di {quadContante.cassa.fondo_da_chiusura_prima} su {quadContante.cassa.outlets} preso dall'ultima chiusura prima del periodo, al massimo 7 giorni prima)</span>}
              </span>
            </>) : (
              <span className="text-slate-400">Nessuna chiusura di cassa nel periodo: il contante si legge solo dal lato banca (le chiusure partono dal 01/09/2026).</span>
            )}
          </div>
        </div>
      )}

      </>)}

      {view === 'pagamenti' && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <KpiBox label="Fatture pagate" value={pagamentiVisibili.length.toString()} color="slate" />
          <KpiBox label="Importo pagato" value={`€ ${fmt(pagTotale)}`} color="red" />
          <KpiBox label="Fornitori" value={new Set(pagamentiVisibili.map(p => p.supplier_vat || p.supplier_name || '')).size.toString()} color="slate" />
          <KpiBox label="Senza riscontro" value={senzaRiscontro.toString()} color={senzaRiscontro > 0 ? 'orange' : 'slate'}
            hint={senzaRiscontro > 0 ? 'Clicca per vedere solo le fatture dichiarate pagate senza movimento né contanti/carta' : 'Tutte le fatture pagate hanno un riscontro'}
            active={!!fonteFilter && fonteFilter.includes('senza_riscontro')}
            onClick={senzaRiscontro > 0 ? () => toggleFonte(['senza_riscontro', 'provvisoria']) : undefined} />
        </div>
      )}
      {view === 'pagamenti' && pagByFonte.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-3 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {pagByFonte.map(f => (
            <button key={f.fonte} type="button" onClick={() => toggleFonte([f.fonte])} aria-pressed={!!fonteFilter && fonteFilter.length === 1 && fonteFilter[0] === f.fonte}
              title={fonteFilter?.[0] === f.fonte && fonteFilter.length === 1 ? 'Togli il filtro' : `Mostra solo: ${f.label}`}
              className={`inline-flex items-center gap-1.5 rounded px-1 py-0.5 -mx-1 hover:bg-slate-100 ${fonteFilter && fonteFilter.length === 1 && fonteFilter[0] === f.fonte ? 'ring-2 ring-slate-900 bg-slate-100' : ''}`}>
              <span className={`inline-block px-1.5 py-0.5 rounded font-medium ${FONTE_BADGE[f.fonte]}`}>{f.label}</span>
              <span className="tabular-nums">{f.n}</span>
              <span className={`tabular-nums ${f.importo < 0 ? 'text-violet-700' : 'text-red-700'}`}>{f.importo < 0 ? '+' : '−'}{fmt(Math.abs(f.importo))}</span>
            </button>
          ))}
        </div>
      )}
      {view === 'pagamenti' && fonteFilter && (
        <div className="flex items-center justify-between gap-3 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 mb-4 text-sm text-orange-900">
          <span>
            Filtro attivo: <strong>{fonteFilter.map(f => FONTE_LABELS[f]).join(' + ')}</strong> · {pagamentiShown.length} fatture su {pagamentiVisibili.length}.
            {fonteFilter.includes('senza_riscontro') && ' Sono fatture segnate pagate senza un movimento collegato: si agganciano in Banche → Riconciliazione (anche se già chiuse a mano).'}
            {' '}Gli export restano completi.
          </span>
          <button type="button" onClick={() => setFonteFilter(null)} className="shrink-0 px-2 py-1 rounded bg-white border border-orange-200 hover:bg-orange-100 text-xs font-medium">Togli filtro</button>
        </div>
      )}

      {view === 'incassi' && (<>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        <KpiBox label="Incassi in banca" value={`€ ${fmt(incassiTot.totale)}`} color="emerald" hint={`${incassi.length} movimenti in entrata`} />
        <KpiBox label="POS e Amex" value={`€ ${fmt(incassiTot.pos + incassiTot.amex)}`} color="emerald" />
        <KpiBox label="Versamenti contanti" value={`€ ${fmt(incassiTot.versamenti)}`} color="slate" />
        <KpiBox label="Altri incassi" value={`€ ${fmt(incassiTot.altro)}`} color="slate" hint={`Bonifici di clienti, rimborsi: senza ${labels.pointOfSaleLower}`} />
        <KpiBox label="Da attribuire" value={incassiTot.daAttribuire.toString()} color={incassiTot.daAttribuire > 0 ? 'orange' : 'slate'}
          hint={incassiTot.daAttribuire > 0 ? `Clicca per vedere le entrate senza ${labels.pointOfSaleLower}: POS con terminale non censito o versamenti senza parola chiave si sistemano in Incassi giornalieri → Canali` : `Ogni entrata ha il suo ${labels.pointOfSaleLower}`}
          active={outletFilter === SENZA_OUTLET} onClick={incassiTot.daAttribuire > 0 ? () => toggleOutlet(SENZA_OUTLET) : undefined} />
      </div>
      {/* Riepilogo per outlet (solo a video) */}
      {byOutlet.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 mb-4 overflow-hidden">
          <TableScroll>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left">{labels.pointOfSale}</th>
                  <th className="px-3 py-2 text-right">Mov.</th>
                  <th className="px-3 py-2 text-right">POS</th>
                  <th className="px-3 py-2 text-right">Amex</th>
                  <th className="px-3 py-2 text-right">Versamenti</th>
                  <th className="px-3 py-2 text-right">Altro</th>
                  <th className="px-3 py-2 text-right">Totale</th>
                </tr>
              </thead>
              <tbody>
                {byOutlet.map(o => {
                  const key = o.outlet_id ?? SENZA_OUTLET
                  const active = outletFilter === key
                  return (
                    <tr key={key} className={`border-t border-slate-100 ${active ? 'bg-slate-100' : 'hover:bg-slate-50/50'}`}>
                      <td className="px-3 py-1.5">
                        <button type="button" onClick={() => toggleOutlet(key)} aria-pressed={active} title={active ? 'Togli il filtro' : `Mostra solo: ${o.label}`}
                          className={`inline-block px-1.5 py-0.5 rounded font-medium hover:bg-slate-200 ${o.outlet_id ? 'text-slate-800' : 'bg-orange-100 text-orange-800'} ${active ? 'ring-2 ring-slate-900' : ''}`}>
                          {o.label}
                        </button>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{o.n}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{o.pos ? fmt(o.pos) : '—'}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{o.amex ? fmt(o.amex) : '—'}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{o.versamenti ? fmt(o.versamenti) : '—'}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{o.altro ? fmt(o.altro) : '—'}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums font-semibold text-emerald-700">{fmt(o.totale)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
      {outletFilter && (
        <div className="flex items-center justify-between gap-3 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 mb-4 text-sm text-orange-900">
          <span>
            Filtro attivo: <strong>{outletFilter === SENZA_OUTLET ? 'Da attribuire' : outletLabel(outletFilter, incassiLk)}</strong> · {incassiShown.length} entrate su {incassi.length}.
            {outletFilter === SENZA_OUTLET && adattaTermini(' Un accredito POS senza outlet ha un codice terminale non censito nei canali dell\'outlet; un versamento senza outlet non contiene la parola chiave del canale Contanti. Si sistemano in Incassi giornalieri → Canali. Un bonifico di cliente prende l\'outlet dalla riga «Bonifico» della chiusura di cassa: se manca, il negozio non l\'ha registrato nella chiusura.', labels)}
            {' '}Gli export restano completi.
          </span>
          <button type="button" onClick={() => setOutletFilter(null)} className="shrink-0 px-2 py-1 rounded bg-white border border-orange-200 hover:bg-orange-100 text-xs font-medium">Togli filtro</button>
        </div>
      )}
      </>)}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700 mb-4">
          Errore caricamento: {error}
        </div>
      )}

      {view === 'pagamenti' && (<>
      {/* Pagamenti fornitori, mobile: una card per fattura */}
      <div className="md:hidden space-y-2">
        {loadingPag ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
          </div>
        ) : pagamentiShown.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            {fonteFilter ? 'Nessuna fattura con questo filtro' : 'Nessuna fattura pagata nel periodo selezionato'}
          </div>
        ) : pagamentiShown.map(p => {
          const f = fonteOf(p)
          const tx = p.bank_transaction_id ? lookups.bankTx.get(p.bank_transaction_id) : undefined
          const acc = (tx?.bank_account_id ?? p.payment_bank_account_id) ? lookups.bankAccounts.get((tx?.bank_account_id ?? p.payment_bank_account_id) as string) : undefined
          const cat = p.cost_category_id ? lookups.categories.get(p.cost_category_id) : undefined
          const paid = importoPagato(p)
          return (
            <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-500">
                  {p.payment_date ? fmtDate(p.payment_date) : '—'}
                  {acc && f === 'banca' && <><span className="mx-1 text-slate-300">·</span>{acc.bank_name}</>}
                </div>
                <span className={`shrink-0 inline-block px-2 py-0.5 rounded text-xs font-medium ${FONTE_BADGE[f]}`}>{FONTE_LABELS[f]}</span>
              </div>
              <div className={`text-lg font-bold mt-1 ${paid < 0 ? 'text-violet-700' : 'text-red-700'}`}>€ {fmt(Math.abs(paid))}</div>
              <div className="text-sm font-medium text-slate-800 mt-0.5 break-words">{p.supplier_name ?? '—'}</div>
              <div className="text-xs text-slate-600 mt-0.5">
                Fatt. {p.invoice_number ?? '?'}{p.invoice_date ? ` del ${fmtDate(p.invoice_date)}` : ''}{rataOf(p) ? ` · rata ${rataOf(p)}` : ''}
              </div>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap text-xs text-slate-500">
                {metodoLabel(p) && <span className="inline-block px-2 py-0.5 bg-slate-100 text-slate-600 rounded">{metodoLabel(p)}</span>}
                {cat && <span>{cat.name}{cat.ce_account_code ? ` (${cat.ce_account_code})` : ''}</span>}
                {p.supplier_vat && <span className="font-mono">P.IVA {p.supplier_vat}</span>}
              </div>
            </div>
          )
        })}
      </div>

      {/* Pagamenti fornitori, desktop */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <TableScroll className="max-h-[70vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600 sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="px-3 py-2 text-left">Pagata il</th>
                <th className="px-3 py-2 text-center">Fonte</th>
                <th className="px-3 py-2 text-left">Conto</th>
                <th className="px-3 py-2 text-left">Fornitore</th>
                <th className="px-3 py-2 text-left">P.IVA</th>
                <th className="px-3 py-2 text-left">Fattura</th>
                <th className="px-3 py-2 text-right">Imponibile</th>
                <th className="px-3 py-2 text-right">IVA</th>
                <th className="px-3 py-2 text-right">Pagato</th>
                <th className="px-3 py-2 text-left">Metodo</th>
                <th className="px-3 py-2 text-left">Categoria</th>
              </tr>
            </thead>
            <tbody>
              {loadingPag ? (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-400">
                  <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
                </td></tr>
              ) : pagRowsShown.length === 0 ? (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-400">
                  {fonteFilter ? 'Nessuna fattura con questo filtro' : 'Nessuna fattura pagata nel periodo selezionato'}
                </td></tr>
              ) : pagamentiShown.map((p, i) => {
                const r = pagRowsShown[i]
                const f = fonteOf(p)
                return (
                  <tr key={p.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{r['Data pagamento'] || '—'}</td>
                    <td className="px-3 py-2 text-center">
                      <Tooltip content={r.Note}>
                        <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${r.Note ? 'cursor-help' : ''} ${FONTE_BADGE[f]}`}>{r.Fonte}</span>
                      </Tooltip>
                    </td>
                    <td className="px-3 py-2 text-slate-600 text-xs max-w-[160px]">
                      <Tooltip content={r.IBAN ? `${r['Conto Banca']} · ${r.IBAN}${r['Data movimento'] ? ` · movimento del ${r['Data movimento']}` : ''}` : ''}>
                        <div className="truncate cursor-help">{r['Conto Banca'] || '—'}{r['Data movimento'] && <span className="block text-slate-400">mov. {r['Data movimento']}</span>}</div>
                      </Tooltip>
                    </td>
                    <td className="px-3 py-2 text-slate-700 max-w-[200px]">
                      <Tooltip content={r.Fornitore}><div className="truncate cursor-help">{r.Fornitore || '—'}</div></Tooltip>
                    </td>
                    <td className="px-3 py-2 text-slate-500 text-xs font-mono">{r['P.IVA'] || '—'}</td>
                    <td className="px-3 py-2 text-slate-600 text-xs whitespace-nowrap">
                      {r['N. fattura'] || '?'}{r['Data fattura'] && <span className="block text-slate-400">{r['Data fattura']}{r.Rata ? ` · rata ${r.Rata}` : ''}</span>}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600 tabular-nums whitespace-nowrap">{r.Imponibile !== '' ? fmt(r.Imponibile) : '—'}</td>
                    <td className="px-3 py-2 text-right text-slate-600 tabular-nums whitespace-nowrap">{r.IVA !== '' ? fmt(r.IVA) : '—'}</td>
                    <td className={`px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap ${r.Pagato < 0 ? 'text-violet-700' : 'text-red-700'}`}>
                      {r.Pagato < 0 ? '+' : '−'} € {fmt(Math.abs(r.Pagato))}
                    </td>
                    <td className="px-3 py-2 text-slate-500 text-xs whitespace-nowrap">{r.Metodo || '—'}</td>
                    <td className="px-3 py-2 text-slate-500 text-xs max-w-[180px]">
                      <Tooltip content={r.Categoria ? `${r.Categoria}${r['Conto CE'] ? ` · conto ${r['Conto CE']}` : ''}${r.Outlet ? ` · ${r.Outlet}` : ''}` : ''}>
                        <div className="truncate cursor-help">{r.Categoria || '—'}{r['Conto CE'] && <span className="text-slate-400"> {r['Conto CE']}</span>}</div>
                      </Tooltip>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </TableScroll>
      </div>
      </>)}

      {view === 'incassi' && (<>
      {/* Incassi, mobile: una card per entrata */}
      <div className="md:hidden space-y-2">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
          </div>
        ) : incassiShown.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            {outletFilter ? 'Nessuna entrata con questo filtro' : 'Nessun incasso nel periodo selezionato'}
          </div>
        ) : incassiShown.map(({ m, a }, i) => {
          const r = incassiRowsShown[i]
          return (
            <div key={m.id} className="bg-white rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-500">
                  {r['Data operazione']}{r['Data riferimento'] && <span className="text-slate-400"> · vendite del {r['Data riferimento']}</span>}
                  <span className="mx-1 text-slate-300">·</span>{r['Conto Banca'] || '—'}
                </div>
                <span className={`shrink-0 inline-block px-2 py-0.5 rounded text-xs font-medium ${INCASSO_BADGE[a.kind]}`}>{r.Tipo}</span>
              </div>
              <div className="text-lg font-bold mt-1 text-emerald-700">€ {fmt(r.Importo)}</div>
              <div className={`text-sm font-medium mt-0.5 ${a.outlet_id ? 'text-slate-800' : 'text-orange-800'}`}>
                {r.Outlet || 'Da attribuire'}{r.Canale && <span className="text-slate-500 font-normal"> · {r.Canale}</span>}
              </div>
              {sceltaNegozio(m, a)}
              <div className="text-xs text-slate-600 mt-0.5 break-words">{r.Causale}</div>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap text-xs">
                <span className={`inline-block px-1.5 py-0.5 rounded ${ATTRIBUZIONE_BADGE[a.attribuzione]}`}>{ATTRIBUZIONE_LABELS[a.attribuzione]}</span>
                {r.Terminale && <span className="font-mono text-slate-500">term. {r.Terminale}</span>}
              </div>
            </div>
          )
        })}
      </div>

      {/* Incassi, desktop */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <TableScroll className="max-h-[70vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600 sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="px-3 py-2 text-left">Data</th>
                <th className="px-3 py-2 text-left">Conto Banca</th>
                <th className="px-3 py-2 text-left">{labels.pointOfSale}</th>
                <th className="px-3 py-2 text-center">Tipo</th>
                <th className="px-3 py-2 text-right">Importo</th>
                <th className="px-3 py-2 text-left">Attribuzione</th>
                <th className="px-3 py-2 text-left">Causale</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                  <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
                </td></tr>
              ) : incassiShown.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                  {outletFilter ? 'Nessuna entrata con questo filtro' : 'Nessun incasso nel periodo selezionato'}
                </td></tr>
              ) : incassiShown.map(({ m, a }, i) => {
                const r = incassiRowsShown[i]
                return (
                  <tr key={m.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                      {r['Data operazione']}{r['Data riferimento'] && <span className="block text-xs text-slate-400">vendite del {r['Data riferimento']}</span>}
                    </td>
                    <td className="px-3 py-2 text-slate-600 text-xs max-w-[160px]">
                      <Tooltip content={m.bank_accounts?.iban ? `${r['Conto Banca']} · ${m.bank_accounts.iban}` : ''}><div className="truncate cursor-help">{r['Conto Banca'] || '—'}</div></Tooltip>
                    </td>
                    <td className={`px-3 py-2 ${a.outlet_id ? 'text-slate-800' : 'text-orange-800'}`}>
                      {r.Outlet || 'Da attribuire'}{r.Canale && <span className="block text-xs text-slate-400">{r.Canale}{r.Terminale ? ` · ${r.Terminale}` : ''}</span>}
                      {sceltaNegozio(m, a)}
                    </td>
                    <td className="px-3 py-2 text-center"><span className={`inline-block px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${INCASSO_BADGE[a.kind]}`}>{r.Tipo}</span></td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap text-emerald-700">+ € {fmt(r.Importo)}</td>
                    <td className="px-3 py-2"><span className={`inline-block px-2 py-0.5 rounded text-xs whitespace-nowrap ${ATTRIBUZIONE_BADGE[a.attribuzione]}`}>{ATTRIBUZIONE_LABELS[a.attribuzione]}</span></td>
                    <td className="px-3 py-2 text-slate-600 text-xs max-w-md">
                      <Tooltip content={r.Causale}><div className="truncate cursor-help">{r.Causale || '—'}</div></Tooltip>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </TableScroll>
      </div>
      </>)}

      {view === 'carte' && (<>
        <AllegatiMovimento movimento={allegatiDi?.riga ?? null} tabella={allegatiDi?.tabella} companyId={companyId ?? ''} onClose={chiudiAllegati} onCambiato={aggiornaAllegatiCarta} />
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">
        <KpiBox label="Estratti carta nel periodo" value={carteTot.n.toString()} color="slate" hint={carteTot.senzaRighe > 0 ? `${carteTot.senzaRighe} archiviati senza righe: leggili dal file` : carteTot.n > 0 ? 'tutti con le righe importate' : 'importa il PDF o l\'Excel dell\'estratto'} />
        <KpiBox label="Spese con carta" value={`€ ${fmt(carteTot.spese)}`} color="red" hint={`${carteTot.speseN} operazioni`} />
        <KpiBox label="Ricariche e storni" value={`€ ${fmt(carteTot.accrediti)}`} color="emerald" hint={carteTot.saldoPrepagata != null ? `saldo prepagata a fine periodo: € ${fmt(carteTot.saldoPrepagata)}` : undefined} />
        <KpiBox label="Addebiti trovati in banca" value={`${carteTot.addebitiTrovati} / ${carteTot.addebitiAttesi}`} color={carteTot.addebitiAttesi > 0 && carteTot.addebitiTrovati < carteTot.addebitiAttesi ? 'orange' : 'slate'} hint="carte di credito: l'addebito unico dell'estratto sul conto" />
        <KpiBox label="Fatture agganciate" value={`${carteTot.fattureAgganciate} / ${carteTot.speseN}`} color="slate" hint="spese che pagano una fattura dello Scadenzario (carta)" />
        <KpiBox label="Carte di debito (POS)" value={`€ ${fmt(carteTot.debitoSpese)}`} color="slate" hint={carteTot.debitoN > 0 ? `${carteTot.debitoN} pagamenti su ${carteTot.debitoCarte} cart${carteTot.debitoCarte === 1 ? 'a' : 'e'}, ${carteTot.debitoFatture} fatture agganciate` : 'nessun pagamento POS nel periodo'} />
      </div>
      <ZonaTrascina accept=".pdf,.xlsx,.xls,.csv" multiple disabled={cardParsing} testo="Rilascia qui gli estratti carta" onFiles={(fs) => void onCardFiles(fs)} className="mb-4">
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-3 text-sm">
        <input ref={cardFileRef} type="file" accept=".pdf,.xlsx,.xls,.csv" multiple className="hidden" onChange={e => onCardFiles(e.target.files)} />
        <input ref={attachFileRef} type="file" accept=".pdf,.xlsx,.xls,.csv" className="hidden" onChange={e => { const f = e.target.files?.[0]; const st = attachTarget.current; if (f && st) void attachCardFile(st, f) }} />
        <button type="button" onClick={() => cardFileRef.current?.click()} disabled={cardParsing}
          className="inline-flex items-center gap-2 px-3 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
          {cardParsing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Importa estratto carta
        </button>
        <span className="text-slate-600">PDF di CartaBCC (Numia) e Carta Montepaschi, Excel o PDF della prepagata Tasca. La carta, il mese e le righe si leggono dal documento; il file finisce in Archivio. Puoi anche trascinare qui i file.</span>
      </div>
      </ZonaTrascina>

      {carte.length === 0 && carteDebito.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">Nessun estratto carta né pagamento con carta di debito per il periodo selezionato</div>
      ) : carte.map((c, ci) => {
        const pm = cartePay[ci]
        return (
          <div key={c.stmt.id} className="bg-white rounded-xl border border-slate-200 mb-4 overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5"><CreditCard size={14} /> {c.label}</span>
              <span className="text-xs text-slate-500">{c.stmt.period_year && c.stmt.period_month ? `${MONTHS.find(m => m.v === c.stmt.period_month)?.l} ${c.stmt.period_year}` : ''} · <Tooltip content={c.stmt.filename}><span className="cursor-help">{c.stmt.filename.split('/').pop()}</span></Tooltip></span>
              <span className="text-xs text-slate-600">{c.lines.length} operazioni · spese <strong className="tabular-nums text-red-700">{fmt(c.tot.spese)}</strong>{c.tot.accrediti > 0 && <> · accrediti <strong className="tabular-nums text-emerald-700">{fmt(c.tot.accrediti)}</strong></>}{c.tot.commissioni !== 0 && <> · commissioni <strong className="tabular-nums">{fmt(c.tot.commissioni)}</strong></>}</span>
              {c.stmt.statement_total != null && <span className="text-xs text-slate-600">dichiarato <strong className="tabular-nums">{fmt(c.stmt.statement_total)}</strong>{Math.abs(c.stmt.statement_total - c.computed) > 0.005 && <span className="text-red-700"> (letto {fmt(c.computed)})</span>}</span>}
              {c.isPrepagata && c.saldo && <span className="text-xs text-slate-700">saldo iniziale <strong className="tabular-nums">{fmt(c.saldo.saldo_iniziale)}</strong> → finale <strong className="tabular-nums">{fmt(c.saldo.saldo_finale)}</strong> <Tooltip content={c.saldo.ancoraggio === 'documento' ? `Saldo finale = Disponibilità stampata sul PDF di questo mese (${fmt(c.stmt.closing_balance ?? 0)}); il saldo iniziale è finale meno il netto del mese.` : c.saldo.ancoraggio === 'catena' ? 'Saldo ricostruito concatenando gli estratti a partire dal primo PDF con la Disponibilità.' : 'Nessun estratto dichiara la Disponibilità: la catena parte da zero al primo estratto. Importa un PDF del portale per ancorare il saldo.'}><span className={`cursor-help px-1.5 py-0.5 rounded ${c.saldo.ancoraggio === 'da_zero' ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-600'}`}>{c.saldo.ancoraggio === 'documento' ? 'dal documento' : c.saldo.ancoraggio === 'catena' ? 'a catena' : 'da zero'}</span></Tooltip></span>}
              {c.lines.length > 0 && (c.isPrepagata
                ? <span className={`text-xs px-2 py-0.5 rounded ${c.ricariche.size === c.nRicariche ? 'bg-emerald-50 text-emerald-700' : 'bg-orange-100 text-orange-800'}`}>ricariche in banca {c.ricariche.size}/{c.nRicariche}</span>
                : c.debit.movement
                  ? <span className="text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">addebito in banca {fmtDate(c.debit.movement.transaction_date)} {fmt(c.debit.movement.amount)}{c.debit.n > 1 && ` (${c.debit.n} estratti)`}{Math.abs(c.debit.differenza) >= 0.005 && ` · commissioni ${fmt(c.debit.differenza)}`}</span>
                  : <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">addebito dell'estratto non ancora in banca: la BCC addebita le carte in un movimento solo, di solito il 25 del mese dopo</span>)}
              <span className="flex-1" />
              {c.lines.length === 0 && (c.stmt.file_path
                ? <button type="button" onClick={() => readCardFromArchive(c.stmt)} disabled={cardParsing} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"><Upload size={12} /> Leggi le righe dal file archiviato</button>
                : <span className="text-xs text-orange-800">file archiviato non trovato: importa di nuovo il documento</span>)}
              {c.lines.length > 0 && !c.stmt.file_path && (
                <ZonaTrascina accept=".pdf,.xlsx,.xls,.csv" disabled={cardParsing} testo="Rilascia" onFiles={(fs) => void attachCardFile(c.stmt, fs[0])}>
                <Tooltip content="Le righe ci sono ma il documento non è in Archivio: allega il PDF (o l'Excel) di questo estratto. Le righe non vengono toccate.">
                  <button type="button" onClick={() => { attachTarget.current = c.stmt; attachFileRef.current?.click() }} disabled={cardParsing} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-orange-300 bg-orange-50 text-orange-900 text-xs font-medium hover:bg-orange-100 disabled:opacity-50"><Upload size={12} /> Allega il PDF</button>
                </Tooltip>
                </ZonaTrascina>
              )}
            </div>
            {c.lines.length > 0 && (
              <TableScroll>
                <table className="w-full text-sm">
                  <thead className="bg-white text-xs uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">Data acquisto</th>
                      <th className="px-3 py-2 text-left">Registr.</th>
                      <th className="px-3 py-2 text-left">Descrizione</th>
                      <th className="px-3 py-2 text-right">Importo</th>
                      <th className="px-3 py-2 text-right">Comm.</th>
                      <th className="px-3 py-2 text-left">Fattura pagata</th>
                      <th className="px-3 py-2 text-left">Riscontro banca</th>
                      {c.isPrepagata && c.saldo && <th className="px-3 py-2 text-right">Saldo</th>}
                      <th className="px-3 py-2 text-center">Allegati</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(c.isPrepagata && c.saldo ? conSaldoProgressivo(c.lines, c.saldo.saldo_iniziale) : c.lines.map((line, index) => ({ line, index, saldo: null as number | null }))).map(({ line: l, index: li, saldo }) => {
                      const p = pm.get(li)
                      const risc = riscontroOf(ci, li)
                      return (
                        <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                          <td className="px-3 py-1.5 whitespace-nowrap text-slate-700">{fmtDate(l.purchase_date)}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap text-xs text-slate-500">{l.posting_date ? fmtDate(l.posting_date) : '—'}</td>
                          <td className="px-3 py-1.5 text-slate-700 text-xs max-w-md"><Tooltip content={l.description}><div className="truncate cursor-help">{l.description}</div></Tooltip>{l.currency !== 'EUR' && l.original_amount != null && <span className="text-slate-400">{fmt(l.original_amount)} {l.currency}</span>}</td>
                          <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap font-medium ${l.amount < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{fmt(l.amount)}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-xs text-slate-500">{l.fee ? fmt(l.fee) : ''}</td>
                          <td className="px-3 py-1.5 text-xs">{p ? <span className="text-slate-700">{p.supplier_name ?? '—'}<span className="block text-slate-400">fatt. {p.invoice_number ?? '?'}{p.payment_date ? ` · pagata il ${fmtDate(p.payment_date)}` : ''}</span>{negozioFattura(p) && <span className="block text-slate-500">negozio: {negozioFattura(p)}</span>}</span> : l.amount < 0 ? <span className="text-slate-400">nessuna fattura con carta per questo importo</span> : ''}</td>
                          <td className="px-3 py-1.5 text-xs">{risc && <span className={`inline-block px-1.5 py-0.5 rounded ${riscontroClass(risc)}`}>{risc}</span>}</td>
                          {c.isPrepagata && c.saldo && <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap font-medium ${saldo != null && saldo < 0 ? 'text-red-700' : 'text-slate-900'}`}>{saldo == null ? '' : fmt(saldo)}</td>}
                          <td className="px-3 py-1.5 text-center"><Graffetta id={l.id} onApri={() => setAllegatiDi({ riga: { id: l.id, transaction_date: l.purchase_date, amount: l.amount, description: l.description }, tabella: TABELLA_RIGHE_CARTA })} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        )
      })}

      {carteDebito.map((g, gi) => {
        const pm = carteDebitoPay[gi]
        return (
          <div key={g.key} className="bg-white rounded-xl border border-slate-200 mb-4 overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5"><CreditCard size={14} /> {g.label}</span>
              <span className="text-xs text-slate-500">conto {g.bankName}{g.iban && <> · <span className="font-mono">{g.iban}</span></>}</span>
              <span className="text-xs text-slate-600">{g.lines.length} pagamenti POS · spese <strong className="tabular-nums text-red-700">{fmt(g.tot.spese)}</strong>{g.tot.commissioni !== 0 && <> · commissioni <strong className="tabular-nums">{fmt(g.tot.commissioni)}</strong></>}</span>
              <span className="text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">ogni riga è già un movimento del conto</span>
            </div>
            <TableScroll>
              <table className="w-full text-sm">
                <thead className="bg-white text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left">Data acquisto</th>
                    <th className="px-3 py-2 text-left">In banca</th>
                    <th className="px-3 py-2 text-left">Esercente</th>
                    <th className="px-3 py-2 text-right">Importo</th>
                    <th className="px-3 py-2 text-right">Comm.</th>
                    <th className="px-3 py-2 text-left">Fattura pagata</th>
                    <th className="px-3 py-2 text-left">Riscontro banca</th>
                    <th className="px-3 py-2 text-center">Allegati</th>
                  </tr>
                </thead>
                <tbody>
                  {g.lines.map((l, li) => {
                    const p = pm.get(li)
                    return (
                      <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                        <td className="px-3 py-1.5 whitespace-nowrap text-slate-700">{fmtDate(l.purchase_date)}</td>
                        <td className="px-3 py-1.5 whitespace-nowrap text-xs text-slate-500">{l.posting_date ? fmtDate(l.posting_date) : '—'}</td>
                        <td className="px-3 py-1.5 text-slate-700 text-xs max-w-md"><Tooltip content={l.description}><div className="truncate cursor-help">{l.description}</div></Tooltip>{l.original_amount != null && Math.abs(l.original_amount) !== Math.abs(l.amount) && <span className="text-slate-400">{fmt(l.original_amount)} in divisa</span>}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap font-medium text-red-700">{fmt(l.amount)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-xs text-slate-500">{l.fee ? fmt(l.fee) : ''}</td>
                        <td className="px-3 py-1.5 text-xs">{p ? <span className="text-slate-700">{p.supplier_name ?? '—'}<span className="block text-slate-400">fatt. {p.invoice_number ?? '?'}{p.payment_date ? ` · pagata il ${fmtDate(p.payment_date)}` : ''}</span>{negozioFattura(p) && <span className="block text-slate-500">negozio: {negozioFattura(p)}</span>}</span> : <span className="text-slate-400">nessuna fattura con carta di debito per questo importo</span>}</td>
                        <td className="px-3 py-1.5 text-xs"><span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">{riscontroDebito(g.bankName, l)}</span></td>
                        <td className="px-3 py-1.5 text-center"><Graffetta id={l.id} onApri={() => setAllegatiDi({ riga: { id: l.id, transaction_date: l.purchase_date, amount: l.amount, description: l.description }, tabella: TABELLA_MOVIMENTI })} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </TableScroll>
          </div>
        )
      })}

      <Modal open={cardImport !== null} onClose={() => { if (!cardImport?.busy) setCardImport(null) }} title="Importa estratti carta" maxWidthClass="max-w-3xl" closeOnBackdrop={false}>
        {cardImport && (
          <div className="space-y-3 text-sm">
            {cardImport.items.map((it, i) => (
              <div key={i} className="border border-slate-200 rounded-lg p-3">
                <div className="font-medium text-slate-800">{it.fileName}</div>
                <div className="text-xs text-slate-600 mt-1">
                  {ISSUER_LABELS[it.parsed.issuer]}{it.parsed.cards.length > 0 && <> · carta {it.parsed.cards.map(cc => `**** ${cc.card_last4 ?? '?'}${cc.holder ? ` (${cc.holder})` : ''}`).join(', ')}</>}
                  {it.parsed.period && <> · {MONTHS.find(m => m.v === it.parsed.period!.month)?.l} {it.parsed.period.year}</>}
                </div>
                <div className="text-xs text-slate-600">
                  {it.parsed.lines.length} operazioni · totale letto <strong className="tabular-nums">{fmt(it.parsed.total_computed)}</strong>
                  {it.parsed.total_declared != null && <> · dichiarato dal documento <strong className="tabular-nums">{fmt(it.parsed.total_declared)}</strong></>}
                  {it.parsed.debit_date && <> · addebito annunciato il {fmtDate(it.parsed.debit_date)}</>}
                </div>
                {it.parsed.warnings.map((w, k) => <div key={k} className="text-xs text-orange-800 mt-1">⚠ {w}</div>)}
                <div className="text-xs mt-1">
                  {it.parsed.lines.length === 0 ? <span className="text-red-700">niente da importare</span>
                    : importNeedsAttach(it) ? <span className="text-emerald-700">già importato in «{it.label}» con {it.existingLines} righe ma senza documento in Archivio: le righe restano, questo file viene allegato all'estratto</span>
                    : it.existingLines > 0 ? <span className="text-orange-800">già importato in «{it.label}» con {it.existingLines} righe e già in Archivio: questo file viene saltato (niente da fare)</span>
                    : it.existing ? <span className="text-emerald-700">aggiorna «{it.label}» già in Archivio senza righe: le {it.parsed.lines.length} operazioni vengono salvate</span>
                    : <span className="text-emerald-700">nuovo estratto «{it.label}»: il file va in Archivio e le {it.parsed.lines.length} operazioni vengono salvate</span>}
                </div>
              </div>
            ))}
            <div className="text-xs text-slate-500">Ogni spesa viene agganciata alla fattura dello Scadenzario pagata con carta con lo stesso importo (entro 10 giorni); per le carte di credito si cerca in banca l'addebito con lo stesso totale.</div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setCardImport(null)} disabled={cardImport.busy} className="px-3 py-2 rounded-lg border border-slate-200 text-sm hover:bg-slate-50 disabled:opacity-50">Annulla</button>
              <button type="button" onClick={saveCardImport} disabled={cardImport.busy || !cardImport.items.some(it => importable(it) || importNeedsAttach(it))}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-50">
                {cardImport.busy && <Loader2 size={14} className="animate-spin" />} {(() => {
                  const n = cardImport.items.filter(importable).length
                  const a = cardImport.items.filter(importNeedsAttach).length
                  return n === 0 && a > 0 ? `Allega ${a} file` : a > 0 ? `Importa ${n} estratti e allega ${a} file` : `Importa ${n} estratti`
                })()}
              </button>
            </div>
          </div>
        )}
      </Modal>
      </>)}

      {view === 'dipendenti' && (<>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        <KpiBox label="Disposizioni per emolumenti" value={stipendi.n_flussi.toString()} color="slate" hint={`bonifici € ${fmt(stipendi.totale_bonifici)} · commissioni € ${fmt(stipendi.totale_commissioni)}`} />
        <KpiBox label="Netti pagati" value={`€ ${fmt(stipendi.totale_netti_abbinati)}`} color="emerald" hint={`${stipendi.n_buste_abbinate} buste paga abbinate a una disposizione`} />
        <KpiBox label="Buste paga nel foglio" value={stipendi.rows.length.toString()} color="slate" hint="una riga per dipendente, con la disposizione che l'ha pagato" />
        <KpiBox label="Buste senza pagamento" value={stipendi.n_buste_non_abbinate.toString()} color={stipendi.n_buste_non_abbinate > 0 ? 'orange' : 'slate'}
          hint={stipendi.n_buste_non_abbinate > 0 ? 'Netti del mese prima che nessuna disposizione del periodo paga: pagati altrove (contanti, altro conto, altro mese) o busta da controllare' : 'Ogni busta del mese prima ha il suo pagamento'} />
        <KpiBox label="Disposizioni senza buste" value={stipendi.flussi_non_abbinati.length.toString()} color={stipendi.flussi_non_abbinati.length > 0 ? 'orange' : 'slate'}
          hint={stipendi.flussi_non_abbinati.length > 0 ? 'Flussi che nessun gruppo di buste spiega al centesimo: buste non ancora importate in Costo del personale, o importo diverso' : 'Ogni disposizione è spiegata dalle buste paga'} />
      </div>
      {stipendi.flussi_non_abbinati.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 mb-4 text-sm text-orange-900">
          <div className="font-medium mb-1">Disposizioni senza buste paga che le spieghino</div>
          <ul className="text-xs space-y-0.5">
            {stipendi.flussi_non_abbinati.map(x => (
              <li key={x.flusso.id}>
                {fmtDate(x.flusso.transaction_date)} · {bankNameOf(x.flusso.bank_account_id)} · flusso {x.info.id_flusso ?? '—'}{x.info.n_pagamenti != null && ` (${x.info.n_pagamenti} pagamenti)`} · bonifici <strong className="tabular-nums">{fmt(x.info.importo_bonifici ?? -x.flusso.amount)}</strong>
                {x.info.commissioni != null && <> · commissioni {fmt(x.info.commissioni)}</>}
              </li>
            ))}
          </ul>
          <div className="text-xs mt-1">Se le buste del mese sono già importate in Costo del personale, l'importo del flusso non coincide con nessun gruppo di netti: da guardare con lo studio paghe.</div>
        </div>
      )}

      {stipendi.rinvii.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mb-4 text-sm text-slate-700">
          <div className="font-medium mb-1">Netti restituiti e rinviati</div>
          <ul className="text-xs space-y-0.5">
            {stipendi.rinvii.map(x => (
              <li key={x.flusso.id}>
                rientrati <strong className="tabular-nums">{fmt(x.rientro.amount)}</strong> il {fmtDate(x.rientro.transaction_date)} · rinviati il {fmtDate(x.flusso.transaction_date)} con il flusso {x.info.id_flusso ?? '—'} · {bankNameOf(x.flusso.bank_account_id)}
              </li>
            ))}
          </ul>
          <div className="text-xs mt-1">La busta era già pagata: l'entrata e il rinvio si annullano, non c'è niente da chiarire.</div>
        </div>
      )}

      {/* Dipendenti, mobile: una card per busta paga */}
      <div className="md:hidden space-y-2">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
          </div>
        ) : stipendi.rows.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            Nessuna busta paga né disposizione per emolumenti nel periodo selezionato
          </div>
        ) : stipendi.rows.map((r, i) => {
          const x = stipendiRows[i]
          return (
            <div key={r.slip.id} className="bg-white rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium text-slate-800">{x.Dipendente}</div>
                <div className="text-lg font-bold tabular-nums text-slate-900">{x.Netto === '' ? '—' : `€ ${fmt(x.Netto)}`}</div>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{x.Outlet || '—'} · competenza {x.Competenza}</div>
              <div className={`text-xs mt-1 ${r.flusso ? 'text-slate-600' : 'text-orange-800'}`}>
                {r.flusso ? <>Pagato il {x['Pagato il']} · {x['Conto Banca']} · flusso {x['Disposizione (ID flusso)'] || '—'} ({x['Bonifici nel flusso (banca)'] || '?'} bonifici per {x['Buste nel flusso'] || '?'} buste, € {x['Importo flusso'] === '' ? '—' : fmt(x['Importo flusso'])})</> : x.Esito}
              </div>
            </div>
          )
        })}
      </div>

      {/* Dipendenti, desktop */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <TableScroll className="max-h-[70vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600 sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="px-3 py-2 text-left">Dipendente</th>
                <th className="px-3 py-2 text-left">{labels.pointOfSale}</th>
                <th className="px-3 py-2 text-left">Competenza</th>
                <th className="px-3 py-2 text-right">Netto</th>
                <th className="px-3 py-2 text-left">Pagato il</th>
                <th className="px-3 py-2 text-left">Conto Banca</th>
                <th className="px-3 py-2 text-left">Disposizione</th>
                <th className="px-3 py-2 text-right">Importo flusso</th>
                <th className="px-3 py-2 text-right">Addebito in banca</th>
                <th className="px-3 py-2 text-left">Esito</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={10} className="px-3 py-8 text-center text-slate-400">
                  <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
                </td></tr>
              ) : stipendi.rows.length === 0 ? (
                <tr><td colSpan={10} className="px-3 py-8 text-center text-slate-400">
                  Nessuna busta paga né disposizione per emolumenti nel periodo selezionato
                </td></tr>
              ) : stipendi.rows.map((r, i) => {
                const x = stipendiRows[i]
                const mv = r.flusso ? movementById.get(r.flusso.id) : undefined
                return (
                  <tr key={r.slip.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                    <td className="px-3 py-2 text-slate-800 whitespace-nowrap">{nomeDipendente(r.slip)}</td>
                    <td className="px-3 py-2 text-slate-600 text-xs">{x.Outlet || '—'}</td>
                    <td className="px-3 py-2 text-slate-600 text-xs whitespace-nowrap">{competenzaLabel(r.slip)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">{x.Netto === '' ? '—' : `€ ${fmt(x.Netto)}`}</td>
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{x['Pagato il'] || '—'}</td>
                    <td className="px-3 py-2 text-slate-600 text-xs max-w-[160px]"><div className="truncate">{x['Conto Banca'] || '—'}</div></td>
                    <td className="px-3 py-2 text-xs">
                      {r.flusso ? (
                        <Tooltip content={mv?.description ?? ''}>
                          <span className="cursor-help font-mono text-slate-700">{x['Disposizione (ID flusso)'] || '—'}</span>
                        </Tooltip>
                      ) : '—'}
                      {x['Bonifici nel flusso (banca)'] !== '' && <span className={`block ${x['Bonifici nel flusso (banca)'] !== x['Buste nel flusso'] ? 'text-orange-700' : 'text-slate-400'}`}>{x['Bonifici nel flusso (banca)']} bonifici per {x['Buste nel flusso']} buste{x['Commissioni flusso'] !== '' && `, comm. ${fmt(x['Commissioni flusso'])}`}</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-slate-700">{x['Importo flusso'] === '' ? '—' : fmt(x['Importo flusso'])}</td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap font-medium text-slate-900">{x['Addebito in banca'] === '' ? '—' : fmt(x['Addebito in banca'])}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className={`inline-block px-2 py-0.5 rounded whitespace-nowrap ${r.flusso ? 'bg-emerald-50 text-emerald-700' : 'bg-orange-100 text-orange-800'}`}>{x.Esito}</span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </TableScroll>
      </div>
      </>)}

      {view === 'banca' && (<>

      {/* Lista mobile a schede (sotto md): stessa fonte dati della tabella,
          una card per movimento con i dati chiave. La tabella resta su desktop. */}
      <div className="md:hidden space-y-2">
        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
          </div>
        ) : movementsShown.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-sm">
            {kindFilter ? 'Nessun movimento con questo filtro' : 'Nessun movimento nel periodo selezionato'}
          </div>
        ) : movementsShown.map(m => (
          <div key={m.id} className="bg-white rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-slate-500">
                {fmtDate(basisDate(m))}{m.posting_date && m.posting_date !== m.transaction_date && <span className="text-slate-400"> (op. {fmtDate(m.transaction_date)}, cont. {fmtDate(m.posting_date)})</span>}
                <span className="mx-1 text-slate-300">·</span>
                {m.bank_accounts?.bank_name ?? '—'}
                {m.bank_accounts?.iban && <span className="text-slate-400"> ***{m.bank_accounts.iban.slice(-6)}</span>}
              </div>
              <KindBadge m={m} />
            </div>
            {strumentiChiarire(m)}
            <div className={`text-lg font-bold mt-1 ${m.amount > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              € {fmt(Math.abs(m.amount))}
              {!kindFilter && saldoById.get(m.id) != null && <span className="ml-2 text-xs font-normal text-slate-400">saldo {fmt(saldoById.get(m.id) as number)}</span>}
            </div>
            <div className="text-sm font-medium text-slate-800 mt-0.5 break-words">{contropartitaOf(m) || '—'}</div>
            {negozioOf(m) && <div className="text-xs text-slate-500 mt-0.5 break-words">Negozio: {negozioOf(m)}</div>}
            {causaleOf(m) && (
              <div className="text-xs text-slate-600 mt-0.5 break-words">{causaleOf(m)}</div>
            )}
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              {m.category && (
                <span className="inline-block px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs">{m.category}</span>
              )}
              {invoiceCountOf(m) > 1 && (
                <span className="text-xs text-slate-500">{invoiceCountOf(m)} fatture · tot. {fmt(invoicesTotalOf(m) ?? 0)}</span>
              )}
              {pivaOf(m) && (
                <span className="text-xs text-slate-500 font-mono">P.IVA {pivaOf(m)}</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Tabella desktop — max-height 70vh + sticky header per gestire bene 200+ movimenti */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 overflow-hidden">
        <TableScroll className="max-h-[70vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600 sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="px-3 py-2 text-left">{dateBasis === 'contabile' ? 'Data contabile' : 'Data operazione'}</th>
                <th className="px-3 py-2 text-left">Conto Banca</th>
                <th className="px-3 py-2 text-center">Tipo movimento</th>
                <th className="px-3 py-2 text-right">Importo</th>
                <th className="px-3 py-2 text-right">Saldo</th>
                <th className="px-3 py-2 text-left">Contropartita</th>
                <th className="px-3 py-2 text-left">Negozio</th>
                <th className="px-3 py-2 text-left">P.IVA</th>
                <th className="px-3 py-2 text-right">Fatt.</th>
                <th className="px-3 py-2 text-left">Causale</th>
                <th className="px-3 py-2 text-left">Categoria</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-400">
                  <Loader2 size={20} className="inline animate-spin mr-2" /> Caricamento…
                </td></tr>
              ) : movementsShown.length === 0 ? (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-400">
                  {kindFilter ? 'Nessun movimento con questo filtro' : 'Nessun movimento nel periodo selezionato'}
                </td></tr>
              ) : quadratura.filter(q => movementsShown.some(m => m.bank_account_id === q.bank_account_id)).flatMap(q => {
                // Estratto conto per conto: riga di apertura, movimenti con saldo progressivo, riga di chiusura.
                // Con un filtro per tipo attivo l'elenco è parziale: niente saldi, solo le righe.
                const ms = movementsShown.filter(m => m.bank_account_id === q.bank_account_id)
                const open = !kindFilter ? [(
                  <tr key={`open-${q.bank_account_id}`} className="border-t-2 border-slate-200 bg-slate-50/80">
                    <td colSpan={4} className="px-3 py-2 font-semibold text-slate-800">{accountName(q.bank_account_id)} · saldo iniziale al {quadPeriodo.giornoPrima}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">{q.saldo_iniziale != null ? fmt(q.saldo_iniziale) : <span className="text-slate-400 font-normal">n.d.</span>}</td>
                    <td colSpan={6} className="px-3 py-2 text-xs text-slate-400">{q.saldo_scarico_iniziale != null ? `banca al ${fmtDateTime(q.scaricato_iniziale)}: ${fmt(q.saldo_scarico_iniziale)}${rettificaLabel(q.rettifica_iniziale, q.anticipati_iniziale, prevDay(dateStart)) ? ' · ' + rettificaLabel(q.rettifica_iniziale, q.anticipati_iniziale, prevDay(dateStart)) : ''}` : 'la banca non ha fornito il saldo per questo periodo'}</td>
                  </tr>
                )] : [(
                  <tr key={`open-${q.bank_account_id}`} className="border-t-2 border-slate-200 bg-slate-50/80">
                    <td colSpan={11} className="px-3 py-2 font-semibold text-slate-800">{accountName(q.bank_account_id)} <span className="font-normal text-slate-400">· {ms.length} movimenti con il filtro attivo</span></td>
                  </tr>
                )]
                const close = !kindFilter ? [(
                  <tr key={`close-${q.bank_account_id}`} className={`border-t border-slate-200 ${q.stato === 'non_quadra' ? 'bg-red-50' : 'bg-slate-50/80'}`}>
                    <td colSpan={4} className="px-3 py-2 font-semibold text-slate-800">
                      Saldo finale al {quadPeriodo.ultimoGiorno}
                      <span className="font-normal text-slate-500"> · {ms.length} movimenti, entrate +{fmt(q.entrate)}, uscite −{fmt(q.uscite)}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">{q.saldo_finale_calcolato != null ? fmt(q.saldo_finale_calcolato) : <span className="text-slate-400 font-normal">n.d.</span>}</td>
                    <td colSpan={6} className="px-3 py-2 text-xs">
                      {q.saldo_finale != null ? (<>
                        <span className="text-slate-600">banca: <strong className="tabular-nums">{fmt(q.saldo_finale)}</strong></span>
                        <span className="text-slate-400"> (al {fmtDateTime(q.scaricato_finale)}: {fmt(q.saldo_scarico_finale ?? 0)}{rettificaLabel(q.rettifica_finale, q.anticipati_finale, dateEnd) ? ' · ' + rettificaLabel(q.rettifica_finale, q.anticipati_finale, dateEnd) : ''})</span>
                        {q.stato === 'quadra' && <span className="ml-2 inline-block px-2 py-0.5 rounded font-medium bg-emerald-100 text-emerald-700">quadra</span>}
                        {q.stato === 'non_quadra' && <button type="button" onClick={() => setQuadSpiega(true)} title="Perché non quadra e cosa fare" className="ml-2 inline-block px-2 py-0.5 rounded font-medium bg-red-100 text-red-700 hover:bg-red-200 underline decoration-dotted underline-offset-2">differenza {fmt(q.differenza ?? 0)}</button>}
                      </>) : <span className="text-slate-400">saldo banca non disponibile</span>}
                    </td>
                  </tr>
                )] : []
                return [...open, ...ms.map(m => {
                const nFatt = invoiceCountOf(m)
                const totFatt = invoicesTotalOf(m)
                const saldo = kindFilter ? null : saldoById.get(m.id)
                return (
                <tr key={m.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                  <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                    {fmtDate(basisDate(m))}
                    {m.posting_date && m.posting_date !== m.transaction_date && <span className="block text-xs text-slate-400">{dateBasis === 'contabile' ? `op. ${fmtDate(m.transaction_date)}` : `cont. ${fmtDate(m.posting_date)}`}</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-600 text-xs">
                    <Tooltip content={`${m.bank_accounts?.bank_name ?? ''}${m.bank_accounts?.account_name ? ' — ' + m.bank_accounts.account_name : ''}${m.bank_accounts?.iban ? ' · ' + m.bank_accounts.iban : ''}`}>
                      <div>
                        {m.bank_accounts?.bank_name ?? '—'}
                        {m.bank_accounts?.iban && <span className="block text-slate-400">***{m.bank_accounts.iban.slice(-6)}</span>}
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-3 py-2 text-center"><KindBadge m={m} />{strumentiChiarire(m)}</td>
                  <td className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${m.amount > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {m.amount > 0 ? '+' : '−'} € {fmt(Math.abs(m.amount))}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-600 tabular-nums whitespace-nowrap text-xs">{saldo != null ? fmt(saldo) : '—'}</td>
                  <td className="px-3 py-2 text-slate-700 max-w-[200px]">
                    <Tooltip content={contropartitaOf(m)}>
                      <div className="truncate cursor-help">{contropartitaOf(m) || '—'}</div>
                    </Tooltip>
                  </td>
                  <td className="px-3 py-2 text-slate-600 text-xs max-w-[180px]">
                    <Tooltip content={negozioOf(m)}>
                      <div className="truncate cursor-help">{negozioOf(m) || '—'}</div>
                    </Tooltip>
                  </td>
                  <td className="px-3 py-2 text-slate-500 text-xs font-mono">{pivaOf(m) || '—'}</td>
                  <td className="px-3 py-2 text-right text-xs text-slate-600 whitespace-nowrap">
                    {nFatt > 0 ? (
                      <Tooltip content={totFatt != null ? `Totale fatture € ${fmt(totFatt)}${Math.abs(totFatt - Math.abs(m.amount)) >= 0.01 ? ` (differenza € ${fmt(Math.abs(m.amount) - totFatt)}: acconto, commissioni o note di credito)` : ''}` : ''}>
                        <span className="cursor-help">{nFatt}</span>
                      </Tooltip>
                    ) : '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-600 text-xs max-w-md">
                    <Tooltip content={causaleOf(m)}>
                      <div className="truncate cursor-help">{causaleOf(m) || '—'}</div>
                    </Tooltip>
                    {spiegazioneStudio(m.note) && <div className="text-emerald-700 truncate" title={spiegazioneStudio(m.note) ?? ''}>Per lo studio: {spiegazioneStudio(m.note)}</div>}
                  </td>
                  <td className="px-3 py-2 text-slate-500 text-xs max-w-[160px]">
                    <Tooltip content={m.category ?? ''}>
                      <div className="truncate cursor-help">{m.category ?? '—'}</div>
                    </Tooltip>
                  </td>
                </tr>
                )
                }), ...close]
              })}
            </tbody>
          </table>
        </TableScroll>
      </div>
      </>)}
    </div>
  )
}

type KpiColor = 'slate' | 'emerald' | 'red' | 'orange'
function KpiBox({ label, value, color, hint, onClick, active }: { label: string; value: string; color: KpiColor; hint?: string; onClick?: () => void; active?: boolean }) {
  const colors: Record<KpiColor, string> = {
    slate: 'text-slate-900',
    emerald: 'text-emerald-700',
    red: 'text-red-700',
    orange: 'text-orange-700',
  }
  const inner = (
    <>
      <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
        <span>{label}</span>
        {onClick && <span className="text-[10px] uppercase tracking-wide text-slate-400">{active ? 'filtro attivo' : 'clicca'}</span>}
      </div>
      <div className={`text-2xl font-bold mt-1 ${colors[color]}`}>{value}</div>
      {hint && <div className="text-[11px] text-slate-400 mt-1 leading-tight">{hint}</div>}
    </>
  )
  // Una card cliccabile è un bottone vero: tastiera e screen reader la usano come tale.
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={!!active}
        className={`text-left w-full bg-white rounded-xl border p-4 cursor-pointer hover:border-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${active ? 'border-orange-400 ring-2 ring-orange-300' : 'border-slate-200'}`}>
        {inner}
      </button>
    )
  }
  return <div className="bg-white rounded-xl border border-slate-200 p-4">{inner}</div>
}
