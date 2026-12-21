// Chiusura di cassa giornaliera (specchietto incassi) — helper puri + tipi.
//
// Qui vive la logica che la pagina della cassiera (ChiusuraCassa) e quella
// amministrativa (IncassiGiornalieri) condividono: parsing degli importi
// scritti all'italiana, le due quadrature dell'Excel (totale = somma canali,
// fondo cassa atteso = fondo di ieri + contanti − spese − versamento),
// calendario del mese e riduzione delle foto prima del caricamento.
// La stessa quadratura la ricalcola il DB (trigger fn_cash_closing_compute):
// qui serve solo per il feedback in tempo reale mentre si scrive.

export type ChannelKind = 'contanti' | 'pos' | 'pos_amex' | 'paybylink' | 'fattura' | 'bonifico' | 'altro'
export type ClosingStatus = 'bozza' | 'confermata' | 'verificata'
export type AttachmentKind = 'rt_chiusura' | 'rt_rapporto_finanziario' | 'rt_trasmissione' | 'pos_chiusura' | 'scontrino_spesa' | 'ricevuta_versamento' | 'altro'
/** A cosa si riferisce una foto: ogni valore della chiusura ha la sua (migrazione 174). */
export type AttachmentTarget = 'totale' | 'canale' | 'spesa' | 'versamento' | 'altro'

export const ATTACHMENT_TARGET_LABELS: Record<AttachmentTarget, string> = {
  totale: 'Scontrino di chiusura',
  canale: 'Chiusura POS',
  spesa: 'Scontrino spesa',
  versamento: 'Ricevuta versamento',
  altro: 'Altro',
}

/** Tipo di documento atteso per una riga: serve alla lettura automatica (fase 1b). */
export function kindForTarget(target: AttachmentTarget, channelKind?: ChannelKind): AttachmentKind {
  switch (target) {
    case 'totale': return 'rt_chiusura'
    case 'canale': return channelKind === 'pos' || channelKind === 'pos_amex' ? 'pos_chiusura' : 'altro'
    case 'spesa': return 'scontrino_spesa'
    case 'versamento': return 'ricevuta_versamento'
    default: return 'altro'
  }
}

/** Stato della lettura automatica della foto (fase 1b, edge function closing-photo-extract). */
export type ExtractionStatus = 'in_attesa' | 'letta' | 'da_rivedere' | 'fallita'

export const EXTRACTION_STATUS_LABELS: Record<ExtractionStatus, string> = {
  in_attesa: 'Foto non ancora letta',
  letta: 'Letta dalla foto',
  da_rivedere: 'Lettura incerta',
  fallita: 'Lettura non riuscita',
}

/** Dati letti da una foto: chiavi libere per tipo di documento, più "amount" (valore chiave della riga). */
export type ExtractedData = Record<string, unknown>

/** Importo chiave letto dalla foto (totale corrispettivi, totale POS, totale spesa, importo versato). */
export function extractedAmount(extracted: unknown): number | null {
  if (!extracted || typeof extracted !== 'object') return null
  const v = (extracted as ExtractedData).amount
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null
}

/** Un altro valore numerico letto dalla foto, per chiave (es. `cancellations_total`). */
export function extractedNumber(extracted: unknown, key: string): number | null {
  if (!extracted || typeof extracted !== 'object') return null
  const v = (extracted as ExtractedData)[key]
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null
}

/**
 * Corrispettivo letto dalla foto dello scontrino di chiusura: quello stampato
 * (`fiscal_total`) se c'è, altrimenti le vendite (`amount`) meno annulli e resi.
 * È il numero da scrivere nel totale corrispettivi: le vendite da sole sono
 * lorde. Nata da Roma Soratte, 19/11/2026: vendite 2.034,65, annulli 111,90,
 * corrispettivo 1.922,75; la cassiera aveva scritto 1.922,75 e i controlli le
 * dicevano di scrivere 2.034,65. Stessa regola nelle edge function
 * closing-checks-run e daily-cash-report-send.
 */
export function corrispettivoDaFoto(extracted: unknown): number | null {
  const fiscale = extractedNumber(extracted, 'fiscal_total')
  if (fiscale != null) return fiscale
  const vendite = extractedAmount(extracted)
  if (vendite == null) return null
  const annulli = Math.max(extractedNumber(extracted, 'cancellations_total') ?? 0, 0)
  const resi = Math.max(extractedNumber(extracted, 'returns_total') ?? 0, 0)
  return Math.round((vendite - annulli - resi) * 100) / 100
}

function extractedStr(e: ExtractedData, key: string): string | null {
  const v = e[key]
  return typeof v === 'string' && v.trim() ? v.trim() : null
}
function extractedNum(e: ExtractedData, key: string): number | null {
  const v = e[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/**
 * Riassunto leggibile dei campi letti da una foto, per il dettaglio
 * amministrativo: "totale 1.234,56 € · contanti 612,00 € · 14/09 21:03 · 38 documenti".
 */
export function extractedSummary(target: AttachmentTarget, extracted: unknown): string[] {
  if (!extracted || typeof extracted !== 'object') return []
  const e = extracted as ExtractedData
  const out: string[] = []
  const money = (label: string, key: string) => { const n = extractedNum(e, key); if (n != null) out.push(`${label} ${formatEuro(n)}`) }
  const text = (label: string, key: string) => { const s = extractedStr(e, key); if (s) out.push(label ? `${label} ${s}` : s) }
  const count = (label: string, key: string) => { const n = extractedNum(e, key); if (n != null) out.push(`${n} ${label}`) }
  if (e.document_ok === false) out.push('documento diverso da quello atteso')
  switch (target) {
    case 'totale':
      money('totale', 'total_sales'); money('corrispettivo', 'fiscal_total'); money('contanti', 'cash'); money('elettronico', 'electronic'); money('altro', 'other_payments')
      count('documenti', 'documents_count'); money('resi', 'returns_total'); money('annulli', 'cancellations_total')
      money('gran totale', 'grand_total'); count('azzeramenti', 'closure_number'); text('RT', 'serial')
      if (e.transmission_ok === true) out.push('trasmissione ok')
      if (e.transmission_ok === false) out.push('trasmissione NON riuscita')
      break
    case 'canale':
      money('totale', 'total'); count('transazioni', 'transactions_count'); text('terminale', 'terminal_id'); text('', 'merchant'); text('', 'description')
      break
    case 'spesa':
      money('totale', 'total'); text('', 'merchant'); text('', 'description')
      break
    case 'versamento':
      money('importo', 'amount'); text('', 'bank'); text('conto', 'account_hint'); text('rif.', 'reference')
      break
    default:
      money('importo', 'total'); text('', 'description')
  }
  const d = extractedStr(e, 'date'); const t = extractedStr(e, 'time')
  if (d) out.push(`${/^\d{4}-\d{2}-\d{2}$/.test(d) ? formatDateIt(d) : d}${t ? ` ${t}` : ''}`)
  if (e.uncertain === true) out.push('lettura incerta')
  const notes = extractedStr(e, 'notes'); if (notes) out.push(notes)
  return out
}

/** Esito del riscontro con la banca (fase 3): righe POS/Amex e versamento. */
export type BankStatus = 'in_attesa' | 'accreditato' | 'differenza' | 'mancante' | 'non_verificabile'

export const BANK_STATUS_LABELS: Record<BankStatus, string> = {
  in_attesa: 'In attesa dell\'accredito',
  accreditato: 'Accreditato in banca',
  differenza: 'Accreditato con differenza',
  mancante: 'Accredito non trovato',
  non_verificabile: 'Non verificabile (canale senza codice terminale)',
}

/** Simbolo compatto per le celle: ✓ accreditato, ≠ differenza, ✗ mancante, · in attesa, ? non verificabile. */
export function bankStatusMark(status: string | null | undefined): { mark: string; cls: string } {
  switch (status) {
    case 'accreditato': return { mark: '✓', cls: 'text-emerald-700' }
    case 'differenza': return { mark: '≠', cls: 'text-amber-700' }
    case 'mancante': return { mark: '✗', cls: 'text-red-700' }
    case 'non_verificabile': return { mark: '?', cls: 'text-slate-400' }
    default: return { mark: '', cls: 'text-slate-400' }
  }
}

/**
 * Più cedolini di versamento nella stessa chiusura (migration 338). A fine mese
 * chi chiude la cassa può aver fatto due versamenti (per esempio i contanti
 * fino al 30 e quelli fino al 2): ogni cedolino è una riga con importo, causale
 * e foto, e in banca si cerca da solo. Il versamento della giornata è la somma.
 */
export interface DepositDraft { id: string; amount: string; note: string }

/** Totale e causale della giornata ricavati dai cedolini (come fa il trigger 338). */
export function depositTotals(list: DepositDraft[]): { total: number; note: string } {
  const total = Math.round(list.reduce((s, d) => s + (parseAmount(d.amount) ?? 0), 0) * 100) / 100
  const note = list.map((d) => d.note.trim()).filter(Boolean).join(' + ')
  return { total, note }
}

/**
 * La foto del versamento appartiene a questo cedolino? Le foto scattate prima
 * di aggiungere il secondo cedolino non hanno deposit_id: restano del primo.
 */
export function depositPhotoBelongs(photoDepositId: string | null | undefined, depositId: string, firstDepositId: string | undefined): boolean {
  if (photoDepositId) return photoDepositId === depositId
  return depositId === firstDepositId
}

/**
 * Riga di uscita in contanti: spesa cassa (con scontrino), rimborso a cliente
 * (solo nota) o pagamento di una fattura del fornitore con i contanti della
 * cassa (migrazione 341).
 *
 * I tre tipi escono tutti dal cassetto e abbassano il contante atteso, ma solo
 * la spesa cassa è un costo dell'outlet: il pagamento di una fattura è soldi
 * che escono per un costo già registrato nella fattura, quindi contarlo anche
 * qui lo conterebbe due volte (v_costi_outlet_da_fatture prende solo 'spesa').
 *
 * Nato da Palmanova, 3 novembre 2026: in cassa mancavano 75,84 €, erano la
 * fattura RICA GEST del 28 ottobre pagata in contanti e non scritta.
 */
export type ExpenseKind = 'spesa' | 'rimborso_cliente' | 'pagamento_fattura'

export const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = {
  spesa: 'Spesa cassa',
  rimborso_cliente: 'Rimborso a cliente',
  pagamento_fattura: 'Fattura pagata in contanti',
}

/** I tipi che escono dalla cassa come una spesa (tutti tranne il rimborso). */
export const EXPENSE_KINDS_OUT: ExpenseKind[] = ['spesa', 'pagamento_fattura']

export interface ClosingExpense {
  id: string
  kind: ExpenseKind
  amount: number
  description: string | null
  sort_order: number
}

export const CHANNEL_KIND_LABELS: Record<ChannelKind, string> = {
  contanti: 'Contanti',
  pos: 'POS (carte)',
  pos_amex: 'POS American Express',
  paybylink: 'Pay by link',
  fattura: 'Fatture',
  bonifico: 'Bonifico',
  altro: 'Altro',
}

export const CLOSING_STATUS_LABELS: Record<ClosingStatus, string> = {
  bozza: 'Bozza',
  confermata: 'Confermata',
  verificata: 'Verificata con la banca',
}

export const ATTACHMENT_KIND_LABELS: Record<AttachmentKind, string> = {
  rt_chiusura: 'Chiusura registratore',
  rt_rapporto_finanziario: 'Rapporto finanziario',
  rt_trasmissione: 'Trasmissione AdE',
  pos_chiusura: 'Chiusura POS',
  scontrino_spesa: 'Scontrino spesa',
  ricevuta_versamento: 'Ricevuta versamento',
  altro: 'Altro',
}

/** Canali proposti quando un outlet non ne ha ancora: si rinominano e si integrano dopo. */
export const DEFAULT_CHANNELS: Array<{ label: string; kind: ChannelKind; sort_order: number; bank_tolerance_pct: number }> = [
  { label: 'Contanti', kind: 'contanti', sort_order: 1, bank_tolerance_pct: 0 },
  // POS: l'acquirer accredita al netto delle commissioni (0,4-1,1 % osservato): 1,5 % di scarto ammesso
  { label: 'POS', kind: 'pos', sort_order: 2, bank_tolerance_pct: 1.5 },
  { label: 'Pay by link', kind: 'paybylink', sort_order: 3, bank_tolerance_pct: 0 },
  { label: 'Fatture', kind: 'fattura', sort_order: 4, bank_tolerance_pct: 0 },
  { label: 'Bonifico', kind: 'bonifico', sort_order: 5, bank_tolerance_pct: 0 },
]

export interface PaymentChannel {
  id: string
  outlet_id: string
  label: string
  kind: ChannelKind
  bank_account_id: string | null
  terminal_code: string | null
  pos_terminal_id: string | null
  /** Scarto % ammesso fra dichiarato e accreditato in banca (commissioni dell'acquirer) */
  bank_tolerance_pct: number
  counts_in_total: boolean
  sort_order: number
  is_active: boolean
}

/**
 * Importo scritto dalla cassiera: accetta "1.234,56", "1234,56", "1234.56",
 * "1234", spazi ed euro. Vuoto → null. Non numerico → null.
 */
export function parseAmount(raw: string | null | undefined): number | null {
  if (raw == null) return null
  let s = String(raw).trim().replace(/€/g, '').replace(/\s+/g, '')
  if (!s) return null
  const hasComma = s.includes(',')
  const hasDot = s.includes('.')
  if (hasComma && hasDot) {
    // "1.234,56": il punto e' il separatore delle migliaia
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (hasComma) {
    s = s.replace(',', '.')
  } else if (hasDot) {
    // "1.234" (migliaia) vs "12.5" (decimali): se dopo il punto ci sono
    // esattamente 3 cifre e non e' l'unico gruppo, e' un separatore migliaia.
    const parts = s.split('.')
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3)) {
      s = parts.join('')
    }
  }
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  return Math.round(n * 100) / 100
}

/**
 * Formato it-IT con due decimali: 1234.5 → "1.234,50". Fatto a mano (non
 * toLocaleString) cosi' il risultato e' identico in browser, test e Deno,
 * indipendentemente dai dati ICU installati.
 */
export function formatAmount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return ''
  const sign = n < 0 ? '-' : ''
  const abs = Math.round(Math.abs(n) * 100)
  const intPart = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const dec = String(abs % 100).padStart(2, '0')
  return `${sign}${intPart},${dec}`
}

export function formatEuro(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${formatAmount(n)} €`
}

export interface QuadratureInput {
  totalReceipts: number
  lines: Array<{ kind: ChannelKind; counts_in_total: boolean; amount: number }>
  cashExpenses: number
  /** Rimborsi a cliente pagati in contanti (riducono il contante come le spese). */
  customerRefunds?: number
  cashDeposit: number
  /** Fondo di ieri (ultima chiusura confermata) oppure fondo iniziale; null se ignoto. */
  prevFloat: number | null
  /** Contanti ancora da versare di ieri (ultima chiusura confermata) oppure iniziali; null = 0. */
  prevPending?: number | null
  /** Fondo cassa contato stasera. */
  cashFloatDeclared: number | null
  /** Contanti ancora da versare contati stasera (separati dal fondo). */
  cashPendingDeclared?: number | null
}

export interface QuadratureResult {
  /** Somma dei mezzi di pagamento (contanti, POS, pay by link, bonifico…): le fatture NON ci sono. */
  channelsTotal: number
  /** Righe di tipo «fattura»: si sommano ai corrispettivi, non ai mezzi di pagamento. */
  invoicesTotal: number
  /** Totale incassato = corrispettivi + fatture. */
  totalCollected: number
  /** totale incassato − mezzi di pagamento (0 = quadra). */
  receiptsDifference: number
  cashLine: number
  /** Contante atteso in cassa stasera (fondo + da versare), null se la partenza è ignota. */
  cashFloatExpected: number | null
  /** Fondo contato + da versare contati; null se il fondo non è stato contato. */
  cashDeclaredTotal: number | null
  /** contato − atteso (0 = quadra). */
  cashDifference: number | null
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Le due quadrature della chiusura, identiche al trigger DB (migration 202):
 *   1. corrispettivi + fatture = contanti + POS + pay by link + bonifico
 *   2. fondo ieri + da versare ieri + contanti oggi − spese − rimborsi − versamento
 *      = fondo contato stasera + da versare contati stasera
 */
export function computeQuadrature(q: QuadratureInput): QuadratureResult {
  const channelsTotal = r2(q.lines.filter((l) => l.counts_in_total && l.kind !== 'fattura').reduce((s, l) => s + (l.amount || 0), 0))
  const invoicesTotal = r2(q.lines.filter((l) => l.kind === 'fattura').reduce((s, l) => s + (l.amount || 0), 0))
  const cashLine = r2(q.lines.filter((l) => l.kind === 'contanti').reduce((s, l) => s + (l.amount || 0), 0))
  const totalCollected = r2((q.totalReceipts || 0) + invoicesTotal)
  const receiptsDifference = r2(totalCollected - channelsTotal)
  if (q.prevFloat == null) {
    return { channelsTotal, invoicesTotal, totalCollected, receiptsDifference, cashLine, cashFloatExpected: null, cashDeclaredTotal: null, cashDifference: null }
  }
  const cashFloatExpected = r2(q.prevFloat + (q.prevPending ?? 0) + cashLine - (q.cashExpenses || 0) - (q.customerRefunds || 0) - (q.cashDeposit || 0))
  const cashDeclaredTotal = q.cashFloatDeclared == null ? null : r2(q.cashFloatDeclared + (q.cashPendingDeclared ?? 0))
  const cashDifference = cashDeclaredTotal == null ? null : r2(cashDeclaredTotal - cashFloatExpected)
  return { channelsTotal, invoicesTotal, totalCollected, receiptsDifference, cashLine, cashFloatExpected, cashDeclaredTotal, cashDifference }
}

/**
 * Dati obbligatori che mancano alla conferma della chiusura.
 *
 * Nati dal caso di Brugnato del 16/09/2026: la chiusura è stata confermata con
 * il fondo cassa (punto 4) vuoto, la giornata è rimasta senza quadratura e la
 * mattina dopo è servita una riapertura. Fondo contato e contanti da versare
 * sono le due cose che solo chi è in negozio può sapere: senza, la sera dopo
 * il gestionale non sa da dove ripartire.
 *
 * Il punto 5 si può soddisfare anche con la spunta «in cassa non c'è altro
 * oltre al fondo», che scrive 0: non è una scorciatoia, è la stessa
 * informazione detta in un gesto solo.
 */
/**
 * Punto 5 scritto male: nel campo «contanti da versare» è finito il contante
 * ATTESO TOTALE in cassa (fondo + da versare) invece dei soli contanti che
 * aspettano il versamento. È l'errore di Valmontone del 21/09/2026: atteso
 * 748,85, fondo contato 500,25, e nel punto 5 748,85 invece di 248,60, con una
 * finta eccedenza di 500,25 e una richiesta di riapertura il giorno dopo.
 *
 * Restituisce il valore giusto da proporre (atteso − fondo contato), oppure
 * null se non è questo il caso. Non è un blocco: la cassiera può confermare
 * lo stesso, perché il contante vero lo vede solo lei.
 */
/**
 * Totale corrispettivi lasciato a zero mentre la foto dello scontrino di
 * chiusura dice un'altra cifra. È il caso di Franciacorta del 30/09/2026: foto
 * letta alle 20:03 con 2.114,56 di vendite, chiusura confermata alle 20:08 con
 * tutti i campi a zero, numeri scritti solo nella nota. Risultato: 2.114,56
 * fuori dal mese e un finto ammanco di cassa di 2.139,36.
 *
 * Restituisce l'importo letto dalla foto, da proporre; null se non è il caso.
 * Non blocca per sempre: la cassiera può confermare lo zero, perché la lettura
 * automatica può sbagliare e il negozio può davvero non aver venduto nulla.
 */
export function totalMissingFromPhoto(i: {
  isClosedDay: boolean
  /** Totale scritto nel punto 1 (null se il campo è vuoto). */
  totalReceipts: number | null
  /** Totale letto dalla foto dello scontrino di chiusura. */
  photoTotal: number | null
}): number | null {
  if (i.isClosedDay) return null
  if (i.photoTotal == null || !(i.photoTotal > 0)) return null
  return Math.abs(i.totalReceipts ?? 0) < 0.005 ? r2(i.photoTotal) : null
}

/** Fino a un euro di differenza fra totale scritto e foto si può sbagliare (Patrizio, 18/11/2026). */
export const TOTALE_FOTO_TOLLERANZA = 1

/**
 * Totale scritto diverso dal corrispettivo della foto, e non zero (lo zero lo
 * copre totalMissingFromPhoto). Fino al 20/11/2026 la pagina avvisava solo
 * per lo zero; un numero diverso restava una scritta piccola sotto la foto.
 * Restituisce il corrispettivo da proporre; null se non è il caso.
 * Non blocca: la lettura automatica può sbagliare, la cassiera può confermare il suo.
 */
export function totalDifferentFromPhoto(i: {
  isClosedDay: boolean
  totalReceipts: number | null
  /** Corrispettivo letto dalla foto (corrispettivoDaFoto). */
  photoTotal: number | null
}): number | null {
  if (i.isClosedDay || i.photoTotal == null) return null
  const scritto = i.totalReceipts ?? 0
  if (Math.abs(scritto) < 0.005) return null
  return r2(Math.abs(scritto - i.photoTotal)) > TOTALE_FOTO_TOLLERANZA ? r2(i.photoTotal) : null
}

/**
 * Fattura incassata ma non scritta nei mezzi di pagamento.
 *
 * Nata da Barberino, 20/12/2026: fattura di 160,95 € pagata 56,40 € col POS
 * MPS e 104,55 € in contanti. Il registratore non vede la fattura, quindi la
 * cassiera ha copiato dallo scontrino di chiusura contanti e pagato
 * elettronico: le righe dei pagamenti restavano 160,95 € sotto il totale
 * incassato e in cassa c'erano 104,55 € «in più». I soldi della fattura
 * vanno nelle righe di come è stato pagato, come ogni altra vendita.
 *
 * La parte POS si legge dalla foto: per ogni riga POS, quanto la chiusura del
 * terminale supera il numero scritto. Il resto è contante, e si propone solo
 * se l'eccedenza contata in cassa è proprio quella: due prove indipendenti,
 * niente da chiedere. Restituisce null se non è il caso.
 */
export interface InvoicePaymentsFix {
  /** Quanto aggiungere a ciascuna riga POS (id del canale → euro). */
  pos: Record<string, number>
  /** Quanto aggiungere alla riga Contanti. */
  cash: number
}

export function invoicePaymentsMissing(i: {
  isClosedDay: boolean
  invoicesTotal: number
  /** totale incassato − mezzi di pagamento. */
  receiptsDifference: number
  /** contato − atteso; null se il fondo non è contato. */
  cashDifference: number | null
  /** Righe POS scritte (id → euro). */
  posTyped: Record<string, number>
  /** Chiusure POS lette dalla foto per riga (id → euro). */
  posFromPhoto: Record<string, number>
}): InvoicePaymentsFix | null {
  if (i.isClosedDay || !(i.invoicesTotal > 0)) return null
  const manca = r2(i.receiptsDifference)
  if (manca < 0.01 || manca > r2(i.invoicesTotal) + 0.005) return null
  const pos: Record<string, number> = {}
  let posTot = 0
  for (const [id, foto] of Object.entries(i.posFromPhoto)) {
    const gap = r2(foto - (i.posTyped[id] ?? 0))
    if (gap < 0.01) continue
    if (posTot + gap > manca + 0.005) return null
    pos[id] = gap
    posTot = r2(posTot + gap)
  }
  const cash = r2(manca - posTot)
  if (cash > 0.005) {
    if (i.cashDifference == null || Math.abs(i.cashDifference - cash) >= 0.005) return null
  } else if (i.cashDifference != null && Math.abs(i.cashDifference) >= 0.005) {
    return null
  }
  return { pos, cash: cash > 0.005 ? cash : 0 }
}

/** Nota scritta in chiusura quando si aggiungono i pagamenti della fattura. */
export function invoicePaymentsNote(fix: InvoicePaymentsFix, labels: Record<string, string>): string {
  const euro = (n: number) => n.toFixed(2).replace('.', ',')
  const parti = [
    ...Object.entries(fix.pos).map(([id, v]) => `${euro(v)} € con ${labels[id] ?? 'POS'}`),
    ...(fix.cash > 0 ? [`${euro(fix.cash)} € in contanti`] : []),
  ]
  return `Fattura pagata ${parti.join(' e ')}: il registratore non la comprende, quindi gli importi sono aggiunti alle righe dei pagamenti.`
}

export function pendingLooksLikeExpected(i: {
  cashFloatExpected: number | null
  cashFloatDeclared: number | null
  cashPendingDeclared: number | null
}): number | null {
  const { cashFloatExpected: atteso, cashFloatDeclared: fondo, cashPendingDeclared: daVersare } = i
  if (atteso == null || fondo == null || daVersare == null) return null
  if (!(atteso > 0) || !(fondo > 0)) return null
  // Il punto 5 coincide con l'atteso totale: è la firma dell'errore.
  if (Math.abs(daVersare - atteso) >= 0.005) return null
  const proposto = r2(atteso - fondo)
  if (proposto < 0) return null
  return Math.abs(proposto - daVersare) < 0.005 ? null : proposto
}

/**
 * Annullo che ha spostato denaro: lo scontrino annullato era in contanti,
 * quindi quei soldi non sono entrati in cassa, ma nei totali del registratore
 * ci sono ancora. Scritti così, il gestionale vede un ammanco che non esiste e
 * conta un ricavo che non c'è.
 *
 * È il caso di Franciacorta del 12/10/2026: chiusura RT con 47,20 € di annulli,
 * «buono per cliente causa reso fallato» nella nota, contanti dell'RT 87,10 €
 * ma in cassa 39,90 €, e un finto ammanco di 47,20 €. Lo stesso il 04/10, dove
 * la cassiera aveva corretto i contanti ma non il totale, lasciando 68 € di
 * ricavo in più.
 *
 * Gli annulli da soli non vogliono dire niente: a Franciacorta ce ne sono
 * quasi ogni giorno (scontrini sbagliati e subito rifatti) e la cassa quadra.
 * La firma del caso è un'altra, e si misura: la differenza di cassa è un
 * ammanco esattamente pari agli annulli letti dalla foto. Allora il totale e i
 * contanti vanno riportati al netto, e tutto torna da sé.
 */
export interface CancelledCashInput {
  isClosedDay: boolean
  /** Annulli letti dalla foto dello scontrino di chiusura (`cancellations_total`). */
  photoCancellations: number | null
  /** Differenza di cassa calcolata adesso (contato − atteso). */
  cashDifference: number | null
  /** Totale corrispettivi scritto nel punto 1 (null se vuoto). */
  totalReceipts: number | null
  /** Contanti scritti nel punto 1 (riga «Contanti»). */
  cashLine: number
}

export interface CancelledCashFix {
  /** Annulli letti dalla foto. */
  annulli: number
  /** Totale corrispettivi da scrivere. */
  total: number
  /** Contanti da scrivere. */
  cash: number
}

export function cancelledCashNotCollected(i: CancelledCashInput): CancelledCashFix | null {
  if (i.isClosedDay) return null
  const annulli = i.photoCancellations
  if (annulli == null || !(annulli > 0)) return null
  if (i.cashDifference == null) return null
  // Ammanco esattamente pari agli annulli: è la firma del caso.
  if (Math.abs(i.cashDifference + annulli) >= 0.005) return null
  if (i.totalReceipts == null) return null
  // I netti devono restare numeri sensati: mai negativi.
  if (i.cashLine - annulli < -0.005 || i.totalReceipts - annulli < -0.005) return null
  return { annulli: r2(annulli), total: r2(i.totalReceipts - annulli), cash: r2(i.cashLine - annulli) }
}

/**
 * Il fondo cassa che questo negozio scrive di solito.
 *
 * Il fondo e' un numero fisso: a Palmanova e' 504,00 € tutti i giorni da
 * settembre. Serve per accorgersi di un fondo fuori scala mentre lo si
 * scrive, non la sera dopo per mail.
 *
 * Si prende il valore piu' frequente delle ultime chiusure confermate, e solo
 * se e' davvero un'abitudine: almeno `minGiorni` giornate e almeno meta' di
 * quelle che abbiamo. Un negozio che cambia fondo ogni giorno non ha un
 * solito, e allora non si dice niente.
 */
export function usualCashFloat(storico: Array<number | null | undefined>, minGiorni = 5): number | null {
  const valori = storico.map((v) => (v == null ? null : r2(Number(v)))).filter((v): v is number => v != null && Number.isFinite(v))
  if (valori.length < minGiorni) return null
  const conta = new Map<number, number>()
  for (const v of valori) conta.set(v, (conta.get(v) ?? 0) + 1)
  let solito: number | null = null
  let quante = 0
  for (const [v, n] of conta) if (n > quante) { solito = v; quante = n }
  if (solito == null || quante < minGiorni) return null
  return quante * 2 >= valori.length ? solito : null
}

/**
 * Fondo cassa molto diverso dal solito: quasi sempre sono i punti 4 e 5
 * scambiati.
 *
 * Palmanova, 23/11/2026: fondo 3.360,30 € e da versare 69,90 €, quando il
 * fondo e' 504,00 € tutti i giorni. La pagina l'ha accettato senza dire
 * niente, la sera dopo il contante atteso partiva da quel numero e il
 * negozio si e' visto la stessa cifra sbagliata al contrario, 434,10 €, due
 * sere di fila.
 *
 * Qui si avvisa e basta: il fondo l'ha contato lei e il gestionale non lo
 * riscrive mai da solo. Se il fondo e' davvero cambiato, conferma com'e'.
 */
export interface UnusualFloatInput {
  isClosedDay: boolean
  /** Fondo scritto stasera (null se il campo e' vuoto). */
  cashFloatDeclared: number | null
  /** Il fondo di solito, da usualCashFloat (null se non c'e' un'abitudine). */
  usual: number | null
  /** Il fondo dell'ultima chiusura confermata, per il fondo cambiato davvero. */
  previous?: number | null
}

export interface UnusualFloat {
  /** Il fondo di tutti i giorni. */
  usual: number
  /** Quello scritto stasera. */
  scritto: number
  /** Scritto piu' alto del solito: la firma dei due punti scambiati. */
  piuAlto: boolean
}

/** Sotto questo scarto il fondo e' quello di sempre (un euro o il 10%). */
export const FONDO_SCARTO_MIN = 1

export function unusualCashFloat(i: UnusualFloatInput): UnusualFloat | null {
  if (i.isClosedDay) return null
  const { cashFloatDeclared: scritto, usual } = i
  if (scritto == null || usual == null) return null
  if (!(usual > 0)) return null
  // Fondo cambiato davvero: ieri era gia' questo. I due punti scambiati non
  // danno quasi mai il fondo di ieri, quindi qui si tace e il negozio che
  // passa da 504 a 600 non si vede l'avviso ogni sera per due settimane.
  if (i.previous != null && Math.abs(scritto - i.previous) < 0.005) return null
  const scarto = Math.abs(scritto - usual)
  if (scarto <= Math.max(FONDO_SCARTO_MIN, usual * 0.1)) return null
  return { usual: r2(usual), scritto: r2(scritto), piuAlto: scritto > usual }
}

export type ClosingBlockField = 'fondo' | 'da_versare'

export interface ClosingBlocker {
  field: ClosingBlockField
  /** Titolo del blocco nella pagina, come lo legge l'operatrice. */
  title: string
  /** Cosa deve fare, in una riga. */
  what: string
}

export interface ClosingBlockersInput {
  isClosedDay: boolean
  cashFloatDeclared: number | null
  cashPendingDeclared: number | null
}

export function closingBlockers(i: ClosingBlockersInput): ClosingBlocker[] {
  if (i.isClosedDay) return []
  const out: ClosingBlocker[] = []
  if (i.cashFloatDeclared == null) {
    out.push({
      field: 'fondo',
      title: '4. Fondo cassa contato stasera',
      what: 'Conta il fondo che resta in cassa per domani e scrivilo. È il fondo fisso, senza gli incassi da versare.',
    })
  }
  if (i.cashPendingDeclared == null) {
    out.push({
      field: 'da_versare',
      title: '5. Contanti ancora da versare, contati stasera',
      what: 'Conta i contanti che aspettano il prossimo versamento e scrivili. Se in cassa non c\'è altro oltre al fondo, spunta la casella: vale come zero.',
    })
  }
  return out
}

/** Data locale in formato ISO (YYYY-MM-DD), senza sorprese di fuso orario. */
export function toIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayIso(): string {
  return toIsoDate(new Date())
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + days)
  return toIsoDate(dt)
}

/** Tutti i giorni (ISO) di un mese: month e' 1-12. */
export function monthDays(year: number, month: number): string[] {
  const n = new Date(year, month, 0).getDate()
  return Array.from({ length: n }, (_, i) => `${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`)
}

export const MESI_IT = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre']
const GIORNI_IT = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato']

export function formatDateIt(iso: string, withWeekday = false): string {
  const [y, m, d] = iso.split('-').map(Number)
  const base = `${d} ${MESI_IT[m - 1].toLowerCase()} ${y}`
  if (!withWeekday) return base
  return `${GIORNI_IT[new Date(y, m - 1, d).getDay()].toLowerCase()} ${base}`
}

/** Percorso nel bucket 'cash-closings' (la RLS legge azienda e outlet dai primi due segmenti). */
export function attachmentPath(companyId: string, outletId: string, dateIso: string, fileId: string, ext = 'jpg'): string {
  return `${companyId}/${outletId}/${dateIso}/${fileId}.${ext}`
}

/**
 * Riduce una foto dello smartphone (spesso 3-6 MB) a lato massimo `maxSide`
 * in JPEG: abbastanza per leggere uno scontrino, leggera per la rete del
 * negozio. Se il browser non riesce a decodificare il file (es. HEIC su
 * desktop), restituisce il file originale.
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * scale)
    const h = Math.round(bmp.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    return blob ?? file
  } catch {
    return file
  }
}

// ─── Aliquota IVA del confronto con il budget ──────────────────────────
// Fissa al 22 % su NZ e Zago (Patrizio, 17/11/2026): non si sceglie più da
// Impostazioni → Report incassi serale. Il budget dell'Inserimento rapido è
// netto IVA, le chiusure di cassa sono lorde: si passa dall'uno all'altro con
// questa aliquota, in pagina, nella proposta del consuntivo e nelle simulazioni.
export const BUDGET_VAT_RATE = 22

/** Incasso di una chiusura come lo conta il confronto con il budget: corrispettivi + fatture del negozio (lordo). */
export function closingIncasso(c: { total_receipts: number | string | null; invoices_total?: number | string | null }): number {
  return (Number(c.total_receipts) || 0) + (Number(c.invoices_total) || 0)
}

// ─── Obiettivo dal budget (Inserimento rapido) ────────────────────────
// Il budget ricavi mensile per outlet (budget_confronto, rev_monthly) è netto
// IVA; le chiusure di cassa sono corrispettivi lordi. L'obiettivo del giorno è
// budget × (1 + IVA) ÷ giorni del mese; «a oggi» = obiettivo giorno × giorni
// trascorsi (giorno del mese compreso). Stessa formula del report serale.
export interface BudgetTargetInput {
  monthNet: number       // budget ricavi del mese, netto IVA
  vatRate: number        // aliquota IVA in % (es. 22)
  daysInMonth: number
  dayOfMonth: number     // giorni trascorsi del mese (0 = mese futuro, = daysInMonth per mesi chiusi)
  mtd: number            // incassato nel mese fino a oggi (chiusure non in bozza)
  /**
   * Obiettivi giornalieri pesati (RPC get_outlet_day_targets, migration 203), in ordine
   * di giorno del mese (indice 0 = giorno 1). Se presenti, «obiettivo giorno» e
   * «obiettivo a oggi» seguono i pesi per giorno della settimana invece della
   * divisione uniforme: dayTarget = obiettivo dell'ultimo giorno trascorso (o del
   * primo, per un mese futuro), toDateTarget = somma degli obiettivi dei giorni trascorsi.
   */
  dayTargets?: Array<number | null>
}
export interface BudgetTarget {
  monthGross: number
  dayTarget: number
  toDateTarget: number
  mtd: number
  delta: number          // mtd − toDateTarget (andamento rispetto all'obiettivo a oggi)
  pct: number | null     // mtd / toDateTarget × 100 (andamento a oggi), null se obiettivo a oggi = 0
  pctMonth: number | null  // mtd / monthGross × 100: quanto del budget del MESE è già incassato, null se budget = 0
  projection: number | null  // media dei giorni trascorsi × giorni del mese, null se nessun giorno trascorso
}
export function budgetTargets(i: BudgetTargetInput): BudgetTarget {
  const r2 = (n: number) => Math.round(n * 100) / 100
  const days = Math.max(1, i.daysInMonth)
  const elapsed = Math.min(Math.max(0, i.dayOfMonth), days)
  const monthGross = r2(i.monthNet * (1 + Math.max(0, i.vatRate) / 100))
  const dt = i.dayTargets && i.dayTargets.length >= days && i.dayTargets.slice(0, days).every((v) => v != null) ? i.dayTargets.slice(0, days) as number[] : null
  const dayTarget = dt ? r2(dt[Math.max(0, Math.min(days, elapsed) - 1)]) : r2(monthGross / days)
  // Senza arrotondamento intermedio: a fine mese l'obiettivo a oggi coincide con il budget lordo
  const toDateTarget = dt ? r2(dt.slice(0, elapsed).reduce((a, b) => a + b, 0)) : r2((monthGross / days) * elapsed)
  const mtd = r2(i.mtd)
  return {
    monthGross, dayTarget, toDateTarget, mtd,
    delta: r2(mtd - toDateTarget),
    pct: toDateTarget > 0 ? Math.round((mtd / toDateTarget) * 100) : null,
    pctMonth: monthGross > 0 ? Math.round((mtd / monthGross) * 100) : null,
    // Con i pesi: proiezione = incassato / quota di budget attesa a oggi × budget mese
    projection: elapsed > 0 ? (dt && toDateTarget > 0 ? r2((mtd / toDateTarget) * monthGross) : r2((mtd / elapsed) * days)) : null,
  }
}

// ─── Scostamento serale: giorno, settimana a oggi, mese a oggi ───────────
// Il singolo giorno e' rumoroso (errore mediano ~30 % anche con i pesi giusti,
// analisi sui registri ago 2025 – lug 2026): si mostra come fascia, non come
// cifra da inseguire. Settimana (±15 %) e mese (±8 %) sono i segnali affidabili.
export type DeviationBand = 'in_linea' | 'sopra' | 'sotto'
export const DEVIATION_TOLERANCE = { giorno: 0.30, settimana: 0.15, mese: 0.08 } as const
export const DEVIATION_LABELS: Record<DeviationBand, string> = { in_linea: 'in linea', sopra: 'sopra', sotto: 'sotto' }

export function deviationBand(actual: number, target: number, tolerance: number): DeviationBand | null {
  if (!(target > 0)) return null
  const d = (actual - target) / target
  if (d > tolerance) return 'sopra'
  if (d < -tolerance) return 'sotto'
  return 'in_linea'
}

export interface DayTargetRow { day: string; target: number | null; weight: number; day_type: string }
export interface EveningDeviationInput {
  day: string                                   // giorno della chiusura (YYYY-MM-DD)
  dayActual: number                             // totale corrispettivi + fatture scritti stasera
  targets: DayTargetRow[]                       // obiettivi del mese dell'outlet (RPC)
  /** incassi delle altre giornate del mese (non in bozza, non chiuse), escluso `day` */
  monthActuals: Record<string, number>
}
export interface DeviationLine { target: number; actual: number; delta: number; pct: number | null; band: DeviationBand | null }
export interface EveningDeviation { giorno: DeviationLine; settimana: DeviationLine; mese: DeviationLine; dayType: string | null }

/** Lunedi' della settimana ISO che contiene `day`. */
export function weekStartIso(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  const dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

export function eveningDeviation(i: EveningDeviationInput): EveningDeviation | null {
  const r2 = (n: number) => Math.round(n * 100) / 100
  const byDay = new Map(i.targets.map((t) => [t.day, t]))
  const today = byDay.get(i.day)
  if (!today || today.target == null) return null
  const ws = weekStartIso(i.day)
  const line = (from: string, tolerance: number): DeviationLine => {
    let target = 0, actual = 0
    for (const t of i.targets) {
      if (t.day < from || t.day > i.day) continue
      const a = t.day === i.day ? i.dayActual : i.monthActuals[t.day]
      if (a == null) continue                     // giornata mancante: non conta ne' nell'atteso ne' nell'incassato
      if (t.target != null) target += t.target
      actual += a
    }
    target = r2(target); actual = r2(actual)
    return { target, actual, delta: r2(actual - target), pct: target > 0 ? Math.round(((actual - target) / target) * 100) : null, band: deviationBand(actual, target, tolerance) }
  }
  const giorno: DeviationLine = { target: r2(today.target), actual: r2(i.dayActual), delta: r2(i.dayActual - today.target), pct: today.target > 0 ? Math.round(((i.dayActual - today.target) / today.target) * 100) : null, band: deviationBand(i.dayActual, today.target, DEVIATION_TOLERANCE.giorno) }
  return { giorno, settimana: line(ws < i.day.slice(0, 8) + '01' ? i.day.slice(0, 8) + '01' : ws, DEVIATION_TOLERANCE.settimana), mese: line(i.day.slice(0, 8) + '01', DEVIATION_TOLERANCE.mese), dayType: today.day_type ?? null }
}

// ─── Fase 4: proposta consuntivo mensile dalle chiusure di cassa ────────
export interface ConsuntivoClosingInput {
  /** cost_center_key dell'outlet (= budget_confronto.cost_center) */
  costCenter: string
  total: number
  isClosedDay: boolean
}
export interface ConsuntivoProposal {
  /** Somma dei totali corrispettivi delle chiusure confermate (lordo IVA) */
  gross: number
  /** Lordo scorporato dell'aliquota: è il valore proposto per la riga Consuntivo (netta IVA) */
  net: number
  /** Giornate con chiusura confermata (compresi i giorni di negozio chiuso) */
  daysCovered: number
  closedDays: number
  daysInMonth: number
  /** Tutte le giornate del mese hanno una chiusura confermata */
  complete: boolean
}

/**
 * Per ogni centro di costo somma le chiusure confermate del mese e scorpora
 * l'IVA: il consuntivo dell'Inserimento rapido è netto IVA, i corrispettivi
 * sono lordi. Nessuna scrittura: è una proposta che l'utente accetta.
 */
export function proposeConsuntivo(closings: ConsuntivoClosingInput[], vatRate: number, daysInMonth: number): Map<string, ConsuntivoProposal> {
  const r2 = (n: number) => Math.round(n * 100) / 100
  const vat = Number.isFinite(vatRate) && vatRate >= 0 ? vatRate : 22
  const days = Math.max(1, daysInMonth)
  const out = new Map<string, ConsuntivoProposal>()
  for (const c of closings) {
    const cur = out.get(c.costCenter) ?? { gross: 0, net: 0, daysCovered: 0, closedDays: 0, daysInMonth: days, complete: false }
    cur.gross = r2(cur.gross + (c.isClosedDay ? 0 : Number(c.total) || 0))
    cur.daysCovered += 1
    if (c.isClosedDay) cur.closedDays += 1
    out.set(c.costCenter, cur)
  }
  for (const p of out.values()) {
    p.net = r2(p.gross / (1 + vat / 100))
    p.complete = p.daysCovered >= days
  }
  return out
}
