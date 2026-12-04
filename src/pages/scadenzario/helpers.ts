// ─────────────────────────────────────────────────────────────────────────────
// Helper, costanti e configurazioni condivise dello Scadenzario.
// Estratti da ScadenzarioSmart.tsx (spezzatura ondata 9) SENZA cambi funzionali:
// qui vive tutto ciò che non dipende dallo stato del componente pagina.
// ─────────────────────────────────────────────────────────────────────────────

// Tab principale ScadenzarioSmart — persistito in URL come ?section=
export type ScadenzarioSection = 'situazione' | 'scadenze' | 'ricorrenti';
export const VALID_SCADENZARIO_SECTIONS: ScadenzarioSection[] = ['situazione', 'scadenze', 'ricorrenti'];

/**
 * Calcola lo stato di una payable in base alle sue date.
 * Stati terminali (pagato, nota_credito, sospeso, rimandato, annullato,
 * parziale) rispettati. Gli addebiti automatici (carta MP08, is_auto_debit)
 * hanno uno stato dedicato 'addebito_automatico' e non risultano mai 'scaduto'
 * (sono automatici: si chiudono con la riconciliazione bancaria, ma restano
 * nel saldo come uscita prevista). Altrimenti deduce da due_date:
 *   - oggi > due_date  -> 'scaduto'
 *   - 0..30 giorni     -> 'in_scadenza' (allineato al filtro 'Prossimi 30gg')
 *   - oltre 30 giorni  -> 'da_pagare'
 */
// TODO: tighten type
export function calculatePayableStatus(p: any): string {
  // RiBa chiusa in via provvisoria alla scadenza: badge dedicato, ha
  // precedenza sul 'pagato' terminale (la riga in DB e' gia' 'pagato').
  // Si conferma (perde il flag) quando arriva distinta o movimento bancario.
  if (p.is_provisional_paid) return 'pagato_provvisorio';
  const TERMINAL = new Set(['pagato', 'nota_credito', 'sospeso', 'rimandato', 'annullato', 'parziale']);
  if (p.status && TERMINAL.has(p.status)) return p.status;
  if (p.payment_date) return 'pagato';
  // Addebito automatico: carta (MP08 o categoria a carta) oppure addebito diretto
  // SDD/RID. Esce dal conto da solo, quindi non è mai 'scaduto': badge dedicato.
  if (p.is_auto_debit) return 'addebito_automatico';
  if (!p.due_date) return p.status || 'da_pagare';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(p.due_date);
  due.setHours(0, 0, 0, 0);
  const days = Math.ceil((due.getTime() - today.getTime()) / 86400000);
  if (days < 0) return 'scaduto';
  if (days <= 30) return 'in_scadenza';
  return 'da_pagare';
}

/**
 * Formattatore importi unico per tutto lo Scadenzario.
 * Sempre formato italiano "1.234,56" con simbolo o senza, due decimali.
 * Usato per Fix 5.3 (formato numeri inconsistente).
 */
export function formatCurrency(n: number | null | undefined): string {
  if (n == null || isNaN(Number(n))) return '—';
  return new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n)) + ' €';
}

export function fmt(n: number | null | undefined): string {
  if (n == null) return '—'
  // Parsing robusto. Supabase puo' ritornare gross_amount come:
  //   - number (1234.56) -> ok
  //   - string '1234.56' -> Number() funziona
  //   - string '1.234,56' (formato IT) -> Number() ritorna NaN, parse a mano
  // useGrouping: 'always' forza il separatore migliaia anche per browser
  // che lo omettono per default su numeri 4 cifre.
  let num
  if (typeof n === 'number') {
    num = n
  } else {
    const s = String(n).trim()
    // Se contiene sia '.' che ',' assumo formato italiano: '.' migliaia, ',' decimali
    if (s.includes(',') && s.includes('.')) {
      num = parseFloat(s.replace(/\./g, '').replace(',', '.'))
    } else if (s.includes(',') && !s.includes('.')) {
      num = parseFloat(s.replace(',', '.'))
    } else {
      num = parseFloat(s)
    }
  }
  if (!isFinite(num)) return '—'
  return new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: true,
  }).format(num)
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

// Testo delle note della distinta quando una fattura si paga scalando note di credito
// (regola Patrizio, 22/10/2026). Formato, per la mail della distinta:
//   "Saldo fattura N. 285 del 30/06/2026 — al netto NC n.92 del 05/08/2026 (67,22) e NC n.109 del 14/09/2026 (237,90)"
// Per un acconto la parola iniziale diventa "Acconto". Senza NC restituisce ''.
export function notaDistintaNC(
  tipo: 'ACCONTO' | 'SALDO',
  invoiceNumber: string | null | undefined,
  invoiceDate: string | null | undefined,
  ncList: { num: string; date: string | null; amt: number }[],
): string {
  if (!ncList.length) return ''
  const fattura = `${tipo === 'ACCONTO' ? 'Acconto' : 'Saldo'} fattura N. ${invoiceNumber || 's/n'}${invoiceDate ? ` del ${fmtDate(invoiceDate)}` : ''}`
  const nc = ncList.map(n => `NC n.${n.num}${n.date ? ` del ${fmtDate(n.date)}` : ''} (${fmt(n.amt)})`).join(' e ')
  return `${fattura} — al netto ${nc}`
}

// Status config
export const statusConfig = {
  scaduto: { label: 'Scaduto', bg: 'bg-red-100 text-red-700' },
  addebito_automatico: { label: 'Addebito automatico', bg: 'bg-indigo-100 text-indigo-700' },
  in_scadenza: { label: 'In scadenza', bg: 'bg-amber-100 text-amber-700' },
  da_pagare: { label: 'Da pagare', bg: 'bg-blue-100 text-blue-700' },
  parziale: { label: 'Parziale', bg: 'bg-orange-100 text-orange-700' },
  pagato_provvisorio: { label: 'Pagato (provvisorio)', bg: 'bg-teal-100 text-teal-700' },
  sospeso: { label: 'Sospeso', bg: 'bg-slate-100 text-slate-600' },
  rimandato: { label: 'Rimandato', bg: 'bg-purple-100 text-purple-700' },
  pagato: { label: 'Pagato', bg: 'bg-emerald-100 text-emerald-700' },
  annullato: { label: 'Annullato', bg: 'bg-gray-100 text-gray-500' },
  contestato: { label: 'Contestato', bg: 'bg-purple-100 text-purple-700' },
  nota_credito: { label: 'Nota Credito', bg: 'bg-emerald-100 text-emerald-700' },
};

// Payment method labels
export const paymentMethodLabels = {
  bonifico_ordinario: 'Bonifico ordinario',
  bonifico_urgente: 'Bonifico urgente',
  bonifico_sepa: 'Bonifico SEPA',
  bonifico: 'Bonifico',
  riba_30: 'RiBa 30 gg',
  riba_60: 'RiBa 60 gg',
  riba_90: 'RiBa 90 gg',
  riba_120: 'RiBa 120 gg',
  riba: 'RiBa',
  rid: 'RID',
  sdd_core: 'SDD Core',
  sdd_b2b: 'SDD B2B',
  rimessa_diretta: 'Rimessa diretta',
  carta_credito: 'Carta di credito',
  carta_debito: 'Carta di debito',
  carta: 'Carta',
  assegno: 'Assegno',
  contanti: 'Contanti',
  compensazione: 'Compensazione',
  f24: 'F24',
  mav: 'MAV',
  rav: 'RAV',
  bollettino_postale: 'Bollettino postale',
  altro: 'Altro',
};

// Payment groups for filtering
export const paymentGroups = [
  { label: 'Bonifici', key: 'bonifici', methods: ['bonifico_ordinario', 'bonifico_urgente', 'bonifico_sepa', 'bonifico'] },
  { label: 'RiBa', key: 'riba', methods: ['riba_30', 'riba_60', 'riba_90', 'riba_120', 'riba'] },
  { label: 'Addebito diretto', key: 'addebito', methods: ['rid', 'sdd_core', 'sdd_b2b'] },
  { label: 'Altro', key: 'altro', methods: ['rimessa_diretta', 'carta_credito', 'carta_debito', 'carta', 'assegno', 'contanti', 'compensazione', 'f24', 'mav', 'rav', 'bollettino_postale', 'altro'] },
];

// Pseudo-metodi usati SOLO per raggruppare i filtri ('bonifico'/'riba'/'carta'):
// NON esistono nell'enum payment_method del DB, quindi non devono mai finire in
// un INSERT su payables (Postgres 22P02 → la scadenza non si salva). Mappa
// alias → valore enum reale; usata per normalizzare prima dell'INSERT e per
// nasconderli dal menù di creazione (restano validi per il filtro).
export const PAYMENT_METHOD_ALIAS: Record<string, string> = { bonifico: 'bonifico_ordinario', riba: 'riba_30', carta: 'carta_credito' };
export const toDbPaymentMethod = (m?: string | null): string => PAYMENT_METHOD_ALIAS[m || ''] || m || 'bonifico_ordinario';

// Tipo del documento da cui nasce la scadenza (payables.document_type).
// NULL = fattura, il caso di sempre (fatture elettroniche dal bridge SDI).
export const DOCUMENT_TYPE_OPTIONS: { value: string; label: string; short: string }[] = [
  { value: 'fattura', label: 'Fattura', short: 'Fatt.' },
  { value: 'proforma', label: 'Proforma', short: 'Proforma' },
  { value: 'notula', label: 'Notula', short: 'Notula' },
  { value: 'parcella', label: 'Parcella', short: 'Parcella' },
  { value: 'altro', label: 'Altro documento', short: 'Doc.' },
];

// Riconduce il tipo letto dal PDF (testo libero: "Fattura proforma",
// "progetto di notula", "avviso di parcella"…) a uno dei valori ammessi.
// La proforma si controlla prima della fattura: «fattura proforma» è una proforma.
export function normalizeDocumentType(raw: string | null | undefined): string {
  const s = String(raw ?? '').toLowerCase();
  if (!s.trim()) return 'fattura';
  if (/pro[\s-]?forma/.test(s)) return 'proforma';
  if (/notul/.test(s)) return 'notula';
  if (/parcell/.test(s)) return 'parcella';
  if (/fattur|invoice/.test(s)) return 'fattura';
  return 'altro';
}

// Etichetta della riga in lista: «Fatt.», «Proforma», «Notula»…
export function documentTypeLabel(dt: string | null | undefined, form: 'short' | 'long' = 'short'): string {
  const o = DOCUMENT_TYPE_OPTIONS.find(x => x.value === (dt || 'fattura')) || DOCUMENT_TYPE_OPTIONS[0];
  return form === 'short' ? o.short : o.label;
}

// Motivo dell'annullamento scritto nelle note: l'ultima «[Annullata: …]»
// (rpc_merge_manual_notula e le correzioni dati lo scrivono così). Serve quando
// si ricrea a mano una scadenza che esiste già annullata: il database scarta la
// riga nuova e la pagina deve dire perché la vecchia era stata annullata.
export function motivoAnnullamento(notes: string | null | undefined): string | null {
  const trovati = [...String(notes ?? '').matchAll(/\[Annullata:\s*([^\]]+)\]/gi)];
  const ultimo = trovati[trovati.length - 1];
  return ultimo ? ultimo[1].trim() : null;
}

export const RIBA_DAYS = { riba_30: 30, riba_60: 60, riba_90: 90, riba_120: 120 };

// ── SCADENZE-STIMA da ricorrenza (on-the-fly) ─────────────────────────────
// Orizzonte mobile e tolleranza di riconciliazione: definiti UNA volta qui,
// niente valori sparsi. La finestra parte sempre dal mese corrente (mobile:
// si sposta da sola a ogni apertura, nessun job schedulato necessario).
export const ESTIMATE_HORIZON_MONTHS = 12;
// Tolleranza importo per considerare una stima "coperta" da una fattura reale
// (stesso fornitore + stesso mese). ±8% oppure ±€20, il maggiore: copre IVA/
// arrotondamenti senza abbinare importi palesemente diversi.
export const ESTIMATE_MATCH_TOLERANCE_PCT = 0.08;
export const ESTIMATE_MATCH_TOLERANCE_ABS = 20;
// Passo in mesi per frequenza ricorrenza (allineato a recurring_costs.frequency
// e alla tab Ricorrenze / cashflow).
export const RECURRENCE_STEP_MONTHS: Record<string, number> = {
  monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12,
};
// Normalizza un nome fornitore per il match (case/spazi).
export function normSupplier(s: string | null | undefined): string {
  return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Categorizzazione automatica degli INCASSI dalla descrizione del movimento.
// Solo etichetta categoriale (chip), NON un numero: niente verde sugli importi.
// Per rispettare la convenzione "niente verde" evito classi emerald: Accredito/
// Incasso/Giroconto/Altro su slate, gli altri su tinte non-verdi.
export function categorizeIncome(desc: string | null | undefined): { tipo: string; cls: string } {
  const d = (desc || '').toLowerCase();
  if (d.includes('p.o.s.') || /\bpos\b/.test(d)) return { tipo: 'POS', cls: 'bg-violet-50 text-violet-700' };
  if (d.includes('bonifico') && (d.includes('favore') || d.includes('ordinante'))) return { tipo: 'Bonifico', cls: 'bg-blue-50 text-blue-700' };
  if (d.includes('versamento') && d.includes('contant')) return { tipo: 'Contanti', cls: 'bg-amber-50 text-amber-700' };
  if (d.includes('accredito')) return { tipo: 'Accredito', cls: 'bg-slate-100 text-slate-600' };
  if (d.includes('incass')) return { tipo: 'Incasso', cls: 'bg-slate-100 text-slate-600' };
  if (d.includes('giroconto')) return { tipo: 'Giroconto', cls: 'bg-slate-100 text-slate-600' };
  return { tipo: 'Altro', cls: 'bg-slate-100 text-slate-600' };
}

// ─────────────────────────────────────────────────────────────────────────────
// RiBa chiuse in via provvisoria (05/11/2026).
// Il controllo notturno chiude in via provvisoria non solo le RiBa (R13) ma anche
// carte, contanti e addebiti diretti (R15/R24). Il pulsante «RiBa provvisorie»
// deve contare solo le RiBa: il 05/11 ne mostrava 92, di cui 7 RiBa.
// ─────────────────────────────────────────────────────────────────────────────

/** true se il metodo di pagamento è una RiBa (riba, riba_30, riba_60, …). */
export function isRibaMethod(method: string | null | undefined): boolean {
  return /^riba(_|$)/.test(String(method ?? '').toLowerCase())
}

/** Filtro di stato dedicato alle sole RiBa chiuse in via provvisoria. */
export const RIBA_PROVVISORIE_FILTER = 'riba_provvisorie'

type ProvisionalRow = {
  id?: string | null
  supplier_id?: string | null
  invoice_number?: string | null
  status?: string | null
  due_date?: string | null
  gross_amount?: number | string | null
  installment_number?: number | null
}

function invoiceKey(p: ProvisionalRow): string | null {
  const num = String(p.invoice_number ?? '').trim()
  if (!p.supplier_id || !num || num === '-') return null
  return `${p.supplier_id}|${num}`
}

/**
 * Per ogni fattura (fornitore + numero), le sue rate chiuse in via provvisoria.
 * Serve a mostrare sulla rata ancora aperta che un'altra rata della stessa
 * fattura risulta pagata senza riscontro (caso SHINE 1574/1579, 05/11/2026):
 * la rata provvisoria esce dalla lista e altrimenti non si vede.
 */
export function provisionalRatesByInvoice<T extends ProvisionalRow>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const r of rows) {
    if (r.status !== 'pagato_provvisorio') continue
    const k = invoiceKey(r)
    if (!k) continue
    const list = out.get(k)
    if (list) list.push(r)
    else out.set(k, [r])
  }
  return out
}

/** Le rate provvisorie della stessa fattura di `row`, esclusa `row` stessa. */
export function provisionalSiblingsOf<T extends ProvisionalRow>(row: T, byInvoice: Map<string, T[]>): T[] {
  const k = invoiceKey(row)
  if (!k) return []
  return (byInvoice.get(k) || []).filter(r => r.id !== row.id)
}
