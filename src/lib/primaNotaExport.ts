// Helper puri per la Prima Nota (export per il commercialista).
// Estratti da PrimaNota.tsx per essere testabili in isolamento (Vitest).
//
// Nascono dall'audit del 14/09/2026 (AUDIT_PRIMA_NOTA_COMMERCIALISTA_2026-09-14.md):
// su agosto 2026 l'export mostrava il fornitore su 56 righe su 757 e, dove un
// movimento saldava più fatture (RiBa del 31/08: 31 effetti in un addebito),
// ne teneva UNA sola, con fornitore e numero a caso. Qui ogni movimento porta
// TUTTE le fatture che salda, un tipo di movimento leggibile (fornitore, F24,
// stipendi, POS, versamento, carta, spese bancarie, finanziamento, giroconto)
// ricavato da aggancio, etichetta e causale, e per gli F24 il codice tributo.
//
// Regola della casa: il gestionale non chiede quello che può ricavare. Le
// letture della causale riusano quelle del motore di riconciliazione
// (reconcileMatch.ts), così le due pagine dicono la stessa cosa.

import { extractBeneficiary } from './reconcileMatch'
import { RE_POS_DEBITO } from './cartaEstratto'

export type PnPayable = {
  invoice_number: string | null
  supplier_name: string | null
  supplier_vat: string | null
  gross_amount: number | null
  /** Dettaglio per il sottoinsieme fatture nei fogli per conto (facoltativi: non tutti i chiamanti li hanno). */
  invoice_date?: string | null
  amount_paid?: number | null
  installment_number?: number | null
  installment_total?: number | null
  /** Metodo di pagamento della scadenza (riba_30, bonifico_ordinario, …): serve a far capire le RiBa. */
  payment_method?: string | null
  /** Fornitore e fattura elettronica: servono alla colonna «Negozio» (facoltativi). */
  supplier_id?: string | null
  electronic_invoice_id?: string | null
}

export type PnFiscalDeadline = {
  title: string | null
  f24_code: string | null
  tax_period: string | null
  deadline_type: string | null
}

export type PnMovement = {
  amount: number
  description: string | null
  reference: string | null
  category: string | null
  counterpart: string | null
  merchant_name: string | null
  counterpart_name?: string | null
  /** Nota del movimento: "Outlet: BRB · …" assegna a mano l'outlet (vedi outletCodeFromNote). */
  note?: string | null
  supplier?: { name: string | null; partita_iva: string | null } | null
  payables: PnPayable[]
  fiscal_deadlines: PnFiscalDeadline[]
  /**
   * Entrata che è un netto restituito e subito rinviato con una nuova
   * disposizione di emolumenti (id del flusso di rinvio): vedi
   * `stipendiRientrati` in primaNotaStipendi.ts. La scrive la pagina.
   */
  stipendio_rientrato?: string | null
}

export type MovementKind =
  | 'fornitore'
  | 'f24'
  | 'stipendi'
  | 'previdenza'
  | 'pos'
  | 'versamento'
  | 'carta'
  | 'carta_debito'
  | 'ricarica_prepagata'
  | 'finanziamento'
  | 'spese_banca'
  | 'giroconto'
  | 'pegno'
  | 'contributo'
  | 'incasso_cliente'
  | 'rimborso'
  | 'da_chiarire'

export const KIND_LABELS: Record<MovementKind, string> = {
  fornitore: 'Pagamento fornitore',
  f24: 'F24 / imposte',
  stipendi: 'Stipendi',
  previdenza: 'Previdenza complementare',
  pos: 'Incasso POS',
  versamento: 'Versamento contanti',
  carta: 'Carta di credito',
  carta_debito: 'Carta di debito (POS)',
  ricarica_prepagata: 'Ricarica carta prepagata',
  finanziamento: 'Finanziamento',
  spese_banca: 'Spese e commissioni bancarie',
  giroconto: 'Giroconto / prelievo',
  pegno: 'Pegno in denaro (somma vincolata)',
  contributo: 'Contributo pubblico',
  incasso_cliente: 'Incasso cliente (bonifico)',
  rimborso: 'Rimborso / restituzione',
  da_chiarire: 'Da chiarire',
}

// Pattern sulla CAUSALE, che la banca scrive sempre (l'etichetta `category`
// invece manca su 87 movimenti di agosto 2026). Stessa cautela di
// reconcileMatch.ts: «CANONE» da solo non basta, un canone di locazione è un
// fornitore. L'ordine dei controlli conta: prima gli agganci (fattura, F24),
// poi la causale, poi l'etichetta.
const RE_F24 = /\bF24\b|\bI24\b|DELEGA UNIFICATA|DELEGHE MOD|IMPOSTE,?\s*TASSE|IMPOSTE\/TASSE/i
const RE_STIPENDI = /EMOLUMENT|STIPEND|SALARI\b/i
// Versamenti trimestrali ai fondi di previdenza complementare dei dipendenti
// (Patrizio, 10/11/2026): costo del personale, ma distinto dai netti. La banca
// a volte tronca «FONDO PENSIONE», quindi contano anche i nomi dei fondi.
const RE_PREVIDENZA = /FONDO PENSIONE|PREVIDENZA COMPLEMENTARE|MEDIOLANUM VITA|AZIMUT SUSTAINABLE FUTUR/i
const RE_POS = /INCASSO TRAMITE P\.?O\.?S|ACCREDITO POS|PAGOBANCOMAT|NUMIA|AMERICAN EXPRESS|ACCREDITO PER INCASSI/i
const RE_VERSAMENTO = /VERS\.?\s*(CONTANT|SPORT)|VERSAMENTO (DA ATM|CONTANTE)|VERSAMENTO CONTANTE/i
// Ricarica della carta PREPAGATA (Tasca): non e' una spesa ne' un estratto di
// carta di credito, e' un passaggio di soldi dal conto alla carta. Le spese
// fatte con quei soldi stanno nell'estratto della prepagata, non in banca.
export const RE_RICARICA_PREPAGATA = /RICARICA\s+(?:CARTA\s+)?PREPAGATA|PREPAGATA\s+TASCA|RICARICA\b.*\bTASCA\b/i
const RE_CARTA = /CARTA DEL CREDITO COOPERATIVO|RICARICA CARTA|ADD\.?\s*DIRETTO CARTA|ADDEBITO DIRETTO CARTA|POSIZIONE CARTA|ESTRATTO CONTO CARTA|CARTA DI CREDITO/i
const RE_FINANZIAMENTO = /RATA DI MUTUO|RIMBORSO FINANZ|RATA FINANZ|MUTUO/i
const RE_SPESE_BANCA = /COMMISSION|COMM\.|COMM\/SPESE|CANONE RAPPORTO|CANONE SET DI BASE|CANONE HOME BANKING|CANONE MENSILE|FIDEJUSSION|FIDEIUSSION|FONDO DI GARANZIA|A FAVORE NEXI PAYMENTS|A FAVORE GLOBAL BLUE|SPESE TENUTA|BOLL[OI]\b|IMPOSTA DI BOLLO|COMPETENZE/i
const RE_GIROCONTO = /GIROCONTO|PASSAGGIO CONTANTI|PREL\.?\s*CONT|PRELEVAMENTO/i
// Pegno in denaro (Patrizio, 26/11/2026): la banca vincola una somma a garanzia
// di una fideiussione. Non e' un prelievo ne' un costo: i soldi restano
// dell'azienda, vincolati finche' la garanzia vale (deposito cauzionale). Il
// 28/10/2026 MPS ha addebitato 44.100,00 «DISPOSIZIONE PEGNO DENARO» per la
// fideiussione a favore del locatore di Roma Soratte, e il file allo studio
// lo chiamava «Giroconto / prelievo» (Monica: «prelievo per pegno?»).
// Contributo pubblico in entrata (Nuova Sabatini, Invitalia, credito d'imposta):
// non e' un incasso di un negozio ne' un rimborso. Il 24/11/2026 su NZ «MIMIT -
// DGIAI PAGAMENTO QUOTA 1 EROGAZIONE ... (NUOVA SABATINI)», 3.162,12, sarebbe
// uscito «Da chiarire».
export const RE_CONTRIBUTO = /\bMIMIT\b|NUOVA SABATINI|INVITALIA|CONTRIBUTO A FONDO PERDUTO|\bMISE\b.*\bAGEVOLAZION|EROGAZIONE CONTRIBUTO/i
export const RE_PEGNO = /COSTITUZIONE PEGNO|PEGNO DENARO|PEGNO IN DENARO/i
// SDD di servizi bancari (commissioni POS, rimborsi tax free): spese, non fornitori.
const RE_SDD_SERVIZI = /A FAVORE NEXI PAYMENTS|A FAVORE GLOBAL BLUE/i
// Addebito delle commissioni di incasso (Amex, Nexi): un SDD per punto vendita.
// Su MPS l'Amex arriva come «ADD.DIRETTO CARTA CREDITO ... A FAVORE AMERICAN
// EXPRESS PAYMENTS»: la parola «carta» non lo fa diventare un estratto carta
// (su NZ, 57 addebiti su 57 da ottobre 2025 sono commissioni Amex).
export const RE_SDD_ACQUIRER = /A FAVORE NEXI PAYMENTS|AMERICAN EXPRESS PAYMENTS/i
// Un flusso CBI o un bonifico ha la STRUTTURA di un pagamento: se nessuno l'ha
// agganciato a una fattura resta «da chiarire», non diventa «spese bancarie»
// solo perché la causale cita le commissioni scorporate (IMPORTO COMMISSIONI).
const RE_TRANSFER = /IMPORTO BONIFICI|DISPOSIZIONE|BONIFICO|BEU INTERN BANK/i
// La disposizione di pagamento CBI porta l'importo dei bonifici scorporato dalle
// commissioni: e' un pagamento, mai una spesa bancaria, per quanto dica l'etichetta.
// Diverso da «Commissioni su bonifico», che e' l'addebito della sola commissione.
const RE_DISPOSIZIONE_CBI = /IMPORTO BONIFICI/i
// Addebito della SOLA commissione di un bonifico: la causale comincia con
// «Commissioni su bonifico» (BCC, 0,45-0,75 EUR) o «COMM. BEU INTER.» (Intesa,
// 1,00 EUR). Le parole «bonifico» e «a favore di» che seguono descrivono il
// bonifico a cui la commissione si riferisce, non un pagamento da agganciare.
// Vale anche senza etichetta `category`: la chiusura notturna la scrive il
// giorno dopo, e la Prima Nota non deve mostrarle «da chiarire» nel frattempo
// (10/11/2026: 41 righe su 46 erano commissioni arrivate dopo la chiusura).
const RE_COMMISSIONE_BONIFICO = /^\s*(?:COMMISSIONI SU BONIFIC|COMM\.\s*BEU\b)/i
// Bonifico in ENTRATA da un cliente privato per un acquisto in negozio o online
// (corrispettivo pagato con bonifico): "BON. IST./SEPA ... ORD: NOME ... RI: Acquisto merce".
const RE_BONIFICO_IN = /\bBON\.\s*(IST|SEPA)\b|BONIFICO/i
// «Pagamento fattura n. 2»: un cliente che salda con bonifico una fattura emessa dal negozio.
const RE_ACQUISTO = /ACQUIST|ABITO|MERCE|ORDINE|\bODL\b|TAGLIA|SPEDIZION|\bFATTURA\b|\bFATT\./i
// Rimborso o restituzione in entrata (fornitore, corriere, assicurazione)
const RE_RIMBORSO = /RIMBORS|RESTITUZ|STORNO|LIQUIDAZIONE TRANSATTIVA|RIACCREDIT|NOTA (DI )?CREDITO/i

const CATEGORY_KIND: Record<string, MovementKind> = {
  incassi_pos: 'pos',
  versamenti: 'versamento',
  stipendi: 'stipendi',
  tasse: 'f24',
  carte: 'carta',
  spese_banca: 'spese_banca',
  commissioni_incasso: 'spese_banca',
  finanziamenti: 'finanziamento',
  giroconti: 'giroconto',
  incassi_clienti: 'incasso_cliente',
  rimborsi_fornitori: 'rimborso',
  rimborsi: 'rimborso',
}

/**
 * Addebito in banca dell'estratto di una carta di credito (BCC «Carta del
 * Credito Cooperativo», SDD della carta). Le fatture pagate con la carta possono
 * essere agganciate anche a questo movimento, ma non lo spiegano: la spiegazione
 * e' l'estratto della carta, riga per riga. Il 26/10/2026 l'addebito di 3.983,62
 * usciva come «3 fornitori (3 fatture)» e «totale fatture 3.983,62», mentre le
 * tre fatture facevano 1.055,28 (Monica: «manca dettaglio» per 2.925,05).
 */
export function isCardSettlement(m: Pick<PnMovement, 'amount' | 'description'>): boolean {
  const d = String(m.description || '')
  return m.amount < 0 && RE_CARTA.test(d) && !RE_RICARICA_PREPAGATA.test(d) && !RE_SDD_ACQUIRER.test(d) && !RE_PEGNO.test(d)
}

/**
 * Fideiussione che il pegno garantisce, letta dall'addebito delle commissioni
 * nello stesso periodo: MPS scrive «FIDEIUSSIONE DEL 28.10.2026 N. 7017101 -
 * EUR 44.100,00 A FAVORE: WESTI SRL CAUSALE: …». Si prende quella con lo
 * stesso importo del pegno; se non c'e', o ce n'e' piu' d'una, null.
 */
export function fideiussioneDelPegno(
  pegno: Pick<PnMovement, 'amount' | 'description'>,
  movimenti: Array<Pick<PnMovement, 'description'>>,
): { data: string; numero: string; importo: number; beneficiario: string } | null {
  if (!RE_PEGNO.test(String(pegno.description || ''))) return null
  const target = Math.round(Math.abs(pegno.amount) * 100) / 100
  const re = /FIDE[IJ]USSIONE DEL (\d{2})[./](\d{2})[./](\d{4}) N\.?\s*(\S+)\s*-?\s*EUR\s*([\d.]+,\d{2})\s*A FAVORE:?\s*(.+?)(?:\s+CAUSALE\b|$)/i
  const trovate = new Map<string, { data: string; numero: string; importo: number; beneficiario: string }>()
  for (const m of movimenti) {
    const x = re.exec(String(m.description || ''))
    if (!x) continue
    const importo = Number(x[5].replace(/\./g, '').replace(',', '.'))
    if (Math.abs(importo - target) >= 0.005) continue
    trovate.set(x[4], { data: `${x[1]}/${x[2]}/${x[3]}`, numero: x[4], importo, beneficiario: x[6].trim() })
  }
  return trovate.size === 1 ? Array.from(trovate.values())[0] : null
}

/** Fattura emessa dall'azienda (active_invoices), per riconoscere chi la paga con un bonifico. */
export type PnFatturaEmessa = { id: string; invoice_number: string | null; invoice_date: string | null; client_name: string | null; total_amount: number; outlet_id: string | null }

const paroleNome = (s: string | null | undefined): string[] =>
  String(s ?? '').toUpperCase().replace(/[^A-Z0-9À-Ü]+/g, ' ').split(' ').filter(t => t.length >= 3 && !/^(SRL|SPA|SNC|SAS|SRLS|DEL|DELLA|DEI)$/.test(t))

/**
 * Fattura emessa che un bonifico in entrata incassa (Monica, 26/11/2026: due
 * bonifici di clienti, 14,85 e 81,00, «di quale negozio?», mentre le fatture
 * 3/2026/MAGA e 2/2026/MAGA erano nel gestionale). Stesso importo, fattura
 * emessa fino a 120 giorni prima del bonifico (o 5 dopo), e una prova in piu':
 * il nome del cliente nell'ordinante, oppure il numero della fattura nella
 * causale («Pagamento fattura n.2»: chi paga puo' essere un'altra persona).
 * Se le fatture possibili restano piu' d'una, non si sceglie: null.
 */
export function fatturaEmessaDelBonifico(
  m: { amount: number; description: string | null; transaction_date: string },
  fatture: PnFatturaEmessa[],
): PnFatturaEmessa | null {
  if (m.amount <= 0) return null
  const d = String(m.description ?? '').toUpperCase()
  if (!/\bBON\.|BONIFICO/.test(d)) return null
  const giorno = new Date(`${m.transaction_date}T00:00:00`).getTime()
  const numCausale = /FATT(?:URA)?\.?\s*(?:N\.?|NR\.?|NUM\.?|NUMERO)?\s*(\d+)/i.exec(d)?.[1]?.replace(/^0+/, '')
  const cands = fatture
    .filter(f => Math.abs(Number(f.total_amount) - m.amount) < 0.005 && f.invoice_date)
    .filter(f => {
      const diff = (giorno - new Date(`${f.invoice_date}T00:00:00`).getTime()) / 86400000
      return diff <= 120 && diff >= -5
    })
    .map(f => {
      const parole = paroleNome(f.client_name)
      const trovate = parole.filter(t => d.includes(t)).length
      const nomeOk = parole.length > 0 && trovate >= Math.min(2, parole.length)
      const numOk = !!numCausale && /^0*(\d+)/.exec(String(f.invoice_number ?? ''))?.[1] === numCausale
      return { f, score: (nomeOk ? 1 : 0) + (numOk ? 1 : 0) }
    })
    .filter(c => c.score > 0)
    .sort((a, b) => b.score - a.score)
  if (cands.length === 0) return null
  if (cands.length > 1 && cands[1].score === cands[0].score) return null
  return cands[0].f
}

/** Fatture che il movimento salda davvero: nessuna per l'addebito di un estratto carta (le fatture stanno nel foglio della carta). */
export const fattureDelMovimento = (m: PnMovement): PnPayable[] => (isCardSettlement(m) ? [] : m.payables)

export function classifyMovement(m: PnMovement): MovementKind {
  if (isCardSettlement(m)) return 'carta'
  if (m.payables.length > 0) return 'fornitore'
  if (m.fiscal_deadlines.length > 0) return 'f24'
  if (m.stipendio_rientrato && m.amount > 0) return 'stipendi'
  const d = String(m.description || '')
  if (RE_F24.test(d)) return 'f24'
  if (RE_STIPENDI.test(d)) return 'stipendi'
  if (m.amount < 0 && RE_PREVIDENZA.test(d)) return 'previdenza'
  if (RE_FINANZIAMENTO.test(d)) return 'finanziamento'
  if (RE_PEGNO.test(d)) return 'pegno'
  if (m.amount > 0 && RE_CONTRIBUTO.test(d)) return 'contributo'
  if (RE_GIROCONTO.test(d)) return 'giroconto'
  if (RE_RICARICA_PREPAGATA.test(d)) return 'ricarica_prepagata'
  if (m.amount < 0 && RE_SDD_ACQUIRER.test(d)) return 'spese_banca'
  if (RE_CARTA.test(d)) return 'carta'
  // Pagamento POS con la carta di debito: esce direttamente dal conto, non da un estratto.
  if (m.amount < 0 && RE_POS_DEBITO.test(d)) return 'carta_debito'
  if (RE_SDD_SERVIZI.test(d)) return 'spese_banca'
  if (m.amount > 0 && RE_POS.test(d)) return 'pos'
  if (m.amount > 0 && RE_VERSAMENTO.test(d)) return 'versamento'
  if (m.amount < 0 && RE_COMMISSIONE_BONIFICO.test(d)) return 'spese_banca'
  if (RE_SPESE_BANCA.test(d) && !RE_TRANSFER.test(d)) return 'spese_banca'
  const byCat = m.category ? CATEGORY_KIND[m.category] : undefined
  // L'etichetta `category` scritta in banca dati non vince sulla struttura del
  // movimento. Su otto flussi CBI di giugno e luglio 2026 (126.036,89 EUR, il
  // piu' grande da 56.031,89) e' rimasta 'spese_banca', scritta da una chiusura
  // automatica poi corretta e mai ripulita: senza questo controllo un bonifico a
  // fornitore uscirebbe in Prima Nota sotto «Spese e commissioni bancarie».
  if (byCat === 'spese_banca' && RE_DISPOSIZIONE_CBI.test(d)) return 'da_chiarire'
  if (byCat) return byCat
  // Entrate senza etichetta: un bonifico di un privato per un acquisto è un
  // corrispettivo pagato con bonifico; un rimborso o una restituzione è tale.
  // Si guarda la causale scritta dall'ordinante (dopo "RI:"), non l'intestazione
  // tecnica della banca ("BONIFICO PER ORDINE/CONTO" conterrebbe "ordine").
  const ri = /\bRI:\s*(.*)$/i.exec(d)?.[1] ?? d.replace(/BONIFICO PER ORDINE\/CONTO/i, '')
  if (m.amount > 0 && RE_BONIFICO_IN.test(d) && RE_RIMBORSO.test(ri)) return 'rimborso'
  if (m.amount > 0 && RE_BONIFICO_IN.test(d) && RE_ACQUISTO.test(ri)) return 'incasso_cliente'
  return 'da_chiarire'
}

// Fornitori distinti fra le fatture saldate dal movimento, per P.IVA (regola di
// progetto: l'identità del fornitore è la P.IVA, non il nome).
const distinctSuppliers = (ps: PnPayable[]): Array<{ name: string; vat: string }> => {
  const seen = new Map<string, { name: string; vat: string }>()
  for (const p of ps) {
    // Stessa P.IVA con o senza prefisso paese (IT01234567890 = 01234567890).
    const vat = String(p.supplier_vat || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase().replace(/^[A-Z]{2}(?=\d)/, '')
    const name = String(p.supplier_name || '').trim()
    const key = vat.length >= 8 ? `VAT:${vat}` : `NAME:${name.toUpperCase()}`
    if (!seen.has(key)) seen.set(key, { name: name || vat, vat: String(p.supplier_vat || '').trim() })
  }
  return Array.from(seen.values())
}

/** Nome della carta prepagata dalla causale della ricarica («… PREPAGATA TASCA …» → «Carta prepagata Tasca»). */
export function prepaidCardNameOf(description: string | null | undefined): string {
  const m = /PREPAGATA\s+([A-Z][A-Z0-9]*)/i.exec(String(description ?? ''))
  const nome = m ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : ''
  return nome ? `Carta prepagata ${nome}` : 'Carta prepagata'
}

export function counterpartOf(m: PnMovement): string {
  if (isCardSettlement(m)) return 'Estratto carta di credito'
  const sups = distinctSuppliers(m.payables)
  if (sups.length === 0 && RE_RICARICA_PREPAGATA.test(String(m.description || ''))) return prepaidCardNameOf(m.description)
  if (sups.length === 1) return sups[0].name
  if (sups.length > 1) return `${sups.length} fornitori (${m.payables.length} fatture)`
  if (m.supplier?.name) return m.supplier.name
  const fd = m.fiscal_deadlines[0]
  if (fd?.title) return fd.title
  const benef = extractBeneficiary(m.description || '')
  if (benef) return benef
  // Bonifico in entrata (MPS): "ORD: SCANU SABRINA BIC: …"
  const ord = /\bORD:\s*(.+?)\s+(?:BIC|IND|INF)\s*:/i.exec(m.description || '')
  if (ord) return ord[1].trim()
  if (m.counterpart_name) return m.counterpart_name
  if (m.counterpart) return m.counterpart
  if (m.merchant_name) return m.merchant_name
  return ''
}

/**
 * Outlet assegnato a mano nella nota del movimento, con la convenzione
 * "Outlet: CODICE · …" (es. "Outlet: BRB · corrispettivi Barberino agosto 2026").
 * Serve per i casi che solo una persona può sapere (bonifico di un cliente
 * privato per un acquisto in negozio) senza cambiare lo schema.
 */
export function outletCodeFromNote(note: string | null | undefined): string | null {
  const m = /^\s*Outlet:\s*([A-Za-z0-9_-]+)/i.exec(note ?? '')
  return m ? m[1].toUpperCase() : null
}

// ── Le scelte di Sabrina sul movimento (Patrizio, 11/12/2026) ──────────────
// La nota del movimento è fatta di pezzi separati da « | ». Due pezzi li scrive
// la pagina Prima Nota, senza toccare lo schema:
//  - «Outlet: CODICE · scelto da … il gg/mm/aaaa», sempre per primo: il negozio
//    di un incasso che il gestionale non sa trovare da solo;
//  - «Per lo studio: …»: la spiegazione di un movimento da chiarire, che va nel
//    file nella colonna Causale.
// Gli altri pezzi (per esempio «Ignorato manualmente») restano come sono.
const SEP_NOTA = ' | '
const pezziNota = (note: string | null | undefined): string[] =>
  (note ?? '').split('|').map(x => x.trim()).filter(Boolean)
const RE_PEZZO_STUDIO = /^Per lo studio:\s*/i

/** La spiegazione per lo studio scritta sul movimento, o null. */
export function spiegazioneStudio(note: string | null | undefined): string | null {
  const p = pezziNota(note).find(x => RE_PEZZO_STUDIO.test(x))
  const t = p ? p.replace(RE_PEZZO_STUDIO, '').trim() : ''
  return t || null
}

/** Nota con la spiegazione nuova al posto della vecchia; testo vuoto la toglie. */
export function notaConSpiegazione(note: string | null | undefined, testo: string): string | null {
  const pulito = testo.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()
  const altri = pezziNota(note).filter(x => !RE_PEZZO_STUDIO.test(x))
  const tutti = pulito ? [...altri, `Per lo studio: ${pulito}`] : altri
  return tutti.length ? tutti.join(SEP_NOTA) : null
}

/**
 * Nota con il negozio scelto a mano in testa (sostituisce quello di prima);
 * codice vuoto lo toglie. Il testo scritto dopo il codice in una nota di prima
 * («Outlet: BRB · corrispettivi Barberino agosto 2026») non si perde mai: resta
 * dopo la firma nuova o, se il negozio si toglie, come pezzo a sé. Si toglie
 * solo la firma che scrive questa funzione («scelto da … il gg/mm/aaaa»).
 */
export function notaConNegozio(note: string | null | undefined, codice: string | null, firma: string): string | null {
  const pezzi = pezziNota(note)
  const vecchio = pezzi.find(x => /^Outlet:/i.test(x))
  const altri = pezzi.filter(x => x !== vecchio)
  const resto = vecchio
    ? vecchio.replace(/^Outlet:\s*[A-Za-z0-9_-]*\s*(·\s*)?/i, '').replace(/^scelto da .*? il \d{2}\/\d{2}\/\d{4}\s*(·\s*)?/i, '').trim()
    : ''
  const tutti = codice
    ? [[`Outlet: ${codice.toUpperCase()}`, firma.trim(), resto].filter(Boolean).join(' · '), ...altri]
    : [...(resto ? [resto] : []), ...altri]
  return tutti.length ? tutti.join(SEP_NOTA) : null
}

export type PnAcquirerContract = { outlet_id: string | null; acquirer: string; merchant_code: string; payment_contract: string | null }

/**
 * Negozio di un addebito di commissioni Amex o Nexi, letto dalla causale.
 * Lo studio chiede a quale negozio appartiene ogni spesa (Monica, 08/10/2026):
 * senza, le commissioni finiscono al magazzino. La causale porta sempre il
 * codice del punto vendita: Amex il codice esercente di 10 cifre in coda al
 * mandato («7043090000007377153036»), Nexi il Payment Contract nel mandato
 * («CL2XV900518975PC0001000583»). Si confronta con `acquirer_contracts`,
 * contratti cessati compresi (un addebito arriva il mese dopo). Se i codici
 * trovati portano a piu' negozi, o a nessuno, non si indovina: null.
 * Su NZ, gennaio-ottobre 2026: 156 addebiti su 156 con un negozio solo.
 */
export function acquirerDebitOutlet(
  m: { amount: number; description: string | null },
  contratti: PnAcquirerContract[],
): { outlet_id: string; acquirer: string } | null {
  if (m.amount >= 0) return null
  const d = String(m.description ?? '').toUpperCase()
  if (!RE_SDD_ACQUIRER.test(d)) return null
  // Codici corti (meno di 8 caratteri) non sono un aggancio sicuro dentro una causale.
  const has = (code: string | null | undefined) => !!code && code.trim().length >= 8 && d.includes(code.trim().toUpperCase())
  const hits = contratti.filter(c => c.outlet_id && (has(c.merchant_code) || has(c.payment_contract)))
  const outlets = new Set(hits.map(h => h.outlet_id))
  if (outlets.size !== 1) return null
  return { outlet_id: hits[0].outlet_id as string, acquirer: hits[0].acquirer }
}

export function pivaOf(m: PnMovement): string {
  if (isCardSettlement(m)) return ''
  const sups = distinctSuppliers(m.payables)
  if (sups.length === 1) return sups[0].vat
  if (sups.length > 1) return ''
  return m.supplier?.partita_iva ?? ''
}

// Fattura pagata a ricevuta bancaria (riba, riba_30/60/90/120): lo studio la
// registra diversamente da un bonifico, quindi va fatta capire ovunque.
export const isRiba = (p: PnPayable): boolean => /^riba/i.test(String(p.payment_method ?? ''))
export const ribaCountOf = (m: PnMovement): number => fattureDelMovimento(m).filter(isRiba).length

// Tipo movimento con la RiBa in chiaro: «Pagamento fornitore (RiBa)» quando
// tutte le fatture saldate sono a ricevuta bancaria, «(RiBa e altro)» se
// solo alcune lo sono.
export function tipoMovimentoOf(m: PnMovement): string {
  const kind = classifyMovement(m)
  const label = KIND_LABELS[kind]
  if (kind !== 'fornitore') return label
  const nRiba = ribaCountOf(m)
  if (nRiba === 0) return label
  return nRiba === m.payables.length ? `${label} (RiBa)` : `${label} (RiBa e altro)`
}

// Causale: tutte le fatture saldate (numero, e fornitore quando sono di più
// fornitori), oppure il dettaglio dell'F24 (titolo, codice tributo, periodo),
// altrimenti riferimento o causale bancaria. Le RiBa si vedono: «RiBa · Fatt. …»
// quando lo sono tutte, altrimenti «· RiBa» accanto alla singola fattura.
export function causaleOf(m: PnMovement): string {
  if (m.payables.length > 0 && !isCardSettlement(m)) {
    const multi = distinctSuppliers(m.payables).length > 1
    const nRiba = ribaCountOf(m)
    const allRiba = nRiba === m.payables.length
    const parts = m.payables.map((p) => {
      const n = String(p.invoice_number || '').trim() || '?'
      const base = multi ? `${n} (${String(p.supplier_name || '').trim()})` : n
      return !allRiba && isRiba(p) ? `${base} · RiBa` : base
    })
    return `${allRiba ? 'RiBa · ' : ''}Fatt. ${parts.join('; ')}`
  }
  if (m.fiscal_deadlines.length > 0) {
    return m.fiscal_deadlines
      .map((f) => [f.title, f.f24_code ? `cod. ${f.f24_code}` : '', f.tax_period ? `periodo ${f.tax_period}` : ''].filter(Boolean).join(' · '))
      .join('; ')
  }
  if (m.reference) return m.reference
  if (m.description) return m.description
  return ''
}

export const invoiceCountOf = (m: PnMovement): number => fattureDelMovimento(m).length

// Somma delle fatture saldate, per un controllo a colpo d'occhio con l'importo
// del movimento (nei flussi CBI la differenza è la commissione).
export const invoicesTotalOf = (m: PnMovement): number | null =>
  fattureDelMovimento(m).length > 0 ? Math.round(fattureDelMovimento(m).reduce((s, p) => s + (Number(p.gross_amount) || 0), 0) * 100) / 100 : null

export type PnRow = {
  'Data operazione': string
  /** Data contabile della banca (raw_data.extra.postingDate); vuota se non fornita. */
  'Data contabile': string
  'Conto Banca': string
  IBAN: string
  Tipo: 'Entrata' | 'Uscita'
  'Tipo movimento': string
  Importo: number
  Valuta: string
  Contropartita: string
  /** Negozio a cui va il movimento (vuoto se non si sa): vedi testoNegozio. */
  Negozio: string
  'P.IVA Contropartita': string
  'N. fatture': number | ''
  'Totale fatture': number | ''
  Causale: string
  Categoria: string
}

export type PnBankAccount = { bank_name: string; account_name: string | null; iban: string | null } | null | undefined

/**
 * Riga di export. `contropartita`, se passata, sostituisce quella letta dal
 * movimento: per POS e versamenti la pagina passa l'outlet di riferimento
 * (attribuito dal codice terminale o dalla parola chiave), che allo studio
 * dice più del testo della banca.
 */
export function buildRow(
  m: PnMovement & { transaction_date: string; posting_date?: string | null; currency: string | null; bank_accounts?: PnBankAccount },
  fmtDate: (d: string) => string,
  contropartita?: string,
  negozio?: string,
): PnRow {
  const n = invoiceCountOf(m)
  const tot = invoicesTotalOf(m)
  return {
    'Data operazione': fmtDate(m.transaction_date),
    'Data contabile': m.posting_date ? fmtDate(m.posting_date) : '',
    'Conto Banca': m.bank_accounts ? `${m.bank_accounts.bank_name}${m.bank_accounts.account_name ? ' — ' + m.bank_accounts.account_name : ''}` : '',
    IBAN: m.bank_accounts?.iban ?? '',
    Tipo: m.amount > 0 ? 'Entrata' : 'Uscita',
    'Tipo movimento': tipoMovimentoOf(m),
    Importo: Math.abs(m.amount),
    Valuta: m.currency ?? 'EUR',
    Contropartita: contropartita || counterpartOf(m),
    Negozio: negozio ?? '',
    'P.IVA Contropartita': pivaOf(m),
    'N. fatture': n > 0 ? n : '',
    'Totale fatture': tot ?? '',
    Causale: [causaleOf(m), spiegazioneStudio(m.note) ? `Per lo studio: ${spiegazioneStudio(m.note)}` : ''].filter(Boolean).join(' · '),
    Categoria: m.category ?? '',
  }
}

export const PN_COLUMN_WIDTHS = [14, 14, 30, 30, 9, 22, 12, 6, 35, 30, 16, 8, 12, 60, 18]

// Riepilogo per tipo di movimento (foglio «Riepilogo» dell'Excel e controllo a
// video): quante righe e quanto importo per ciascun tipo, entrate e uscite.
export function summarizeByKind(ms: PnMovement[]): Array<{ kind: MovementKind; label: string; n: number; entrate: number; uscite: number }> {
  const acc = new Map<MovementKind, { n: number; entrate: number; uscite: number }>()
  for (const m of ms) {
    const k = classifyMovement(m)
    const cur = acc.get(k) ?? { n: 0, entrate: 0, uscite: 0 }
    cur.n += 1
    if (m.amount > 0) cur.entrate += m.amount
    else cur.uscite += Math.abs(m.amount)
    acc.set(k, cur)
  }
  return (Object.keys(KIND_LABELS) as MovementKind[])
    .filter((k) => acc.has(k))
    .map((k) => {
      const v = acc.get(k)!
      return { kind: k, label: KIND_LABELS[k], n: v.n, entrate: Math.round(v.entrate * 100) / 100, uscite: Math.round(v.uscite * 100) / 100 }
    })
}

/**
 * Nome del file scaricato dalla Prima Nota: azienda, cosa contiene, periodo e
 * giorno di esportazione in formato italiano (18-09-2026). L'azienda arriva dal
 * tenant attivo, mai scritta nel codice. Sabrina ne archivia uno al mese e li
 * gira allo studio: senza l'azienda e la data si confondono nella cartella.
 * I caratteri che un file system non accetta (barra compresa, per questo la
 * data va con i trattini) diventano spazi.
 */
export function nomeFileExport(azienda: string | null | undefined, cosa: string, periodo: string, oggi: Date, ext: string): string {
  const due = (n: number) => String(n).padStart(2, '0')
  const esportato = `${due(oggi.getDate())}-${due(oggi.getMonth() + 1)}-${oggi.getFullYear()}`
  const nome = `${(azienda ?? '').trim() || 'Azienda'} ${cosa} ${periodo} - esportato il ${esportato}`
  return `${nome.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.${ext}`
}

// ============================================================================
// COLONNA «NEGOZIO» (Monica, Studio Poli, 08/10/2026)
// «Verificare sempre a quale negozio appartengono le spese, altrimenti sono
// costretta a registrarle al magazzino.» Il negozio di una fattura viene dal
// riparto dei fornitori (v_quote_negozio_fornitore, migrazione 295), con la
// classificazione della singola fattura (invoice_cost_overrides) che vince,
// come nel riquadro di Confronto Outlet. Un movimento che salda più fatture
// pesa le quote sugli importi. Niente si indovina: senza quote, cella vuota.
// ============================================================================

export type QuotaNegozio = { outlet_id: string; pct: number }

export type NegozioLookup = {
  /** supplier_id → quote del riparto (somma 100) */
  perFornitore: Map<string, QuotaNegozio[]>
  /** electronic_invoice_id → outlet della singola fattura (vince sul fornitore) */
  perFattura: Map<string, string>
}

/** Quote di una fattura: classificazione della fattura, altrimenti il riparto del fornitore. */
export function quoteFattura(p: Pick<PnPayable, 'supplier_id' | 'electronic_invoice_id'>, lk: NegozioLookup): QuotaNegozio[] | null {
  const ov = p.electronic_invoice_id ? lk.perFattura.get(p.electronic_invoice_id) : undefined
  if (ov) return [{ outlet_id: ov, pct: 100 }]
  const q = p.supplier_id ? lk.perFornitore.get(p.supplier_id) : undefined
  return q && q.length > 0 ? q : null
}

/** Chiave delle quote senza negozio: la parte di un movimento che non si sa a chi va. */
export const NEGOZIO_NON_ASSEGNATO = ''

/**
 * Quote di un movimento che salda più fatture: media delle quote pesata sugli
 * importi. La parte delle fatture senza quote resta «non assegnata» (chiave
 * vuota), così la percentuale degli altri negozi non si gonfia.
 */
export function quoteMovimento(parti: Array<{ importo: number; quote: QuotaNegozio[] | null }>): QuotaNegozio[] {
  const tot = parti.reduce((s, p) => s + Math.abs(p.importo), 0)
  if (tot <= 0) {
    // Importi mancanti: se tutte le parti dicono la stessa cosa vale quella.
    const conQuote = parti.filter(p => p.quote)
    return conQuote.length === parti.length && conQuote.length > 0 && conQuote.every(p => JSON.stringify(p.quote) === JSON.stringify(conQuote[0].quote))
      ? conQuote[0].quote as QuotaNegozio[]
      : []
  }
  const acc = new Map<string, number>()
  for (const p of parti) {
    const peso = Math.abs(p.importo) / tot
    if (!p.quote) { acc.set(NEGOZIO_NON_ASSEGNATO, (acc.get(NEGOZIO_NON_ASSEGNATO) ?? 0) + peso * 100); continue }
    for (const q of p.quote) acc.set(q.outlet_id, (acc.get(q.outlet_id) ?? 0) + peso * q.pct)
  }
  if (acc.size === 1 && acc.has(NEGOZIO_NON_ASSEGNATO)) return []
  return [...acc.entries()].map(([outlet_id, pct]) => ({ outlet_id, pct })).sort((a, b) => b.pct - a.pct)
}

/**
 * Testo della cella: il negozio quando è uno solo («BRB · Barberino»),
 * altrimenti «Diviso: BRB 22%, VDC 18%, …» con i codici del foglio «Codici
 * negozi». Vuoto quando non si sa.
 */
export function testoNegozio(quote: QuotaNegozio[], outlet: (id: string) => { code: string | null; name: string } | null): string {
  const valide = quote.filter(q => q.pct > 0.005)
  if (valide.length === 0) return ''
  const label = (id: string) => {
    if (id === NEGOZIO_NON_ASSEGNATO) return 'non assegnato'
    const o = outlet(id)
    return o ? (o.code || o.name) : 'non assegnato'
  }
  if (valide.length === 1 && valide[0].outlet_id !== NEGOZIO_NON_ASSEGNATO) {
    const o = outlet(valide[0].outlet_id)
    return o ? (o.code ? `${o.code} · ${o.name}` : o.name) : ''
  }
  const pct = (v: number) => (v < 1 ? '<1%' : `${Math.round(v)}%`)
  return `Diviso: ${valide.map(q => `${label(q.outlet_id)} ${pct(q.pct)}`).join(', ')}`
}
