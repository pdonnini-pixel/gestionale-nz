// Documenti della banca: la porta unica da cui Sabrina carica tutto (R27, R28
// in RICONCILIAZIONE_REGOLE.md).
//
// Qui c'e' solo logica pura e testata: riconoscere che documento e' arrivato
// (dal contenuto, non dal nome del file), a quale conto appartiene (dall'IBAN
// nell'intestazione o, se manca, da dove stanno i suoi movimenti), quali saldi
// dichiara, e preparare le righe per la
// funzione del database `apply_bank_statement`, che le confronta coi movimenti
// e applica la regola «l'estratto comanda».
//
// Il file lo legge la pagina (SheetJS per Excel, extractPdfLines per PDF): qui
// arrivano righe di testo e celle.

import { parseEcAoa, parseEcLines, parseAmountCell, parseDateCell, type EcParsed, type EcRow } from './estrattoConto'
import { detectIssuer, parseCardStatementLines, parseTascaAoa, type CardStatementParsed } from './cartaEstratto'
import { tipoEstratto } from './acquirerFees'
import { extractBeneficiary } from './reconcileMatch'

export type TipoDocumento = 'estratto_conto' | 'estratto_carta' | 'distinta_riba' | 'commissioni' | 'sconosciuto'

export const ETICHETTA_TIPO: Record<TipoDocumento, string> = {
  estratto_conto: 'Estratto conto corrente',
  estratto_carta: 'Estratto carta',
  distinta_riba: 'Distinta RiBa',
  commissioni: 'Estratto commissioni Nexi/Amex',
  sconosciuto: 'Documento non riconosciuto',
}

export type ContoLite = {
  id: string
  bank_name: string | null
  iban: string | null
  account_name: string | null
  account_type?: string | null
  acube_account_uuid?: string | null
  is_active?: boolean | null
}

const norm = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim()

/** IBAN senza spazi, maiuscolo. */
export const normIban = (s: string | null | undefined): string => String(s ?? '').replace(/[\s-]/g, '').toUpperCase()

// IBAN italiano: IT + 2 cifre di controllo + CIN + ABI(5) + CAB(5) + conto(12).
// Le banche lo stampano spesso a gruppi di quattro, separati da spazi o da
// trattini (il PDF MPS: «IT04-V010-3038-0200-0000-0621-460»).
const RE_IBAN_IT = /I[\s-]*T[\s-]*\d[\s-]*\d[\s-]*[A-Z](?:[\s-]*\d){10}(?:[\s-]*[0-9A-Z]){12}/gi

/** Tutti gli IBAN italiani che compaiono nel testo, normalizzati. */
export function ibanNelTesto(testo: string): string[] {
  const out = new Set<string>()
  for (const m of String(testo || '').matchAll(RE_IBAN_IT)) out.add(normIban(m[0]))
  return [...out]
}

/**
 * Le righe del file che non sono movimenti: intestazione, riepiloghi, totali.
 *
 * L'IBAN del conto e le parole che dicono che documento e' (distinta, carta,
 * commissioni) si cercano solo qui. Nelle causali dei movimenti ci sono gli IBAN
 * dei beneficiari e parole come «Ricarica carta prepagata» o «Nexi»: provato sugli
 * estratti veri di agosto 2026, l'Excel MPS veniva preso per un estratto
 * commissioni e quello BCC per un estratto carta.
 */
export function righeIntestazione(righe: string[], movimenti: Array<{ description?: string | null }>): string[] {
  const causali = [...new Set(movimenti.map((m) => norm(m.description)).filter((d) => d.length >= 6))]
  if (causali.length === 0) return righe
  // Una causale lunga sta su piu' righe (PDF MPS): anche il suo pezzo e' movimento.
  // Solo pezzi di almeno 12 caratteri, perche' un pezzo corto puo' essere anche
  // una parola dell'intestazione.
  const tutte = causali.join('\n')
  return righe.filter((l) => {
    const riga = norm(l)
    if (causali.some((c) => riga.includes(c))) return false
    // La prima riga del movimento: date, importo e causale breve, poi l'inizio della causale.
    const resto = riga.replace(/^\d{2}\/\d{2}\/\d{2,4}\s+(?:\d{2}\/\d{2}\/\d{2,4}\s+)?(?:-?\d{1,3}(?:\.\d{3})*,\d{2}-?\s+(?:[0-9A-Z]{2}\s+)?)?/, '')
    return !(resto.length >= 12 && tutte.includes(resto))
  })
}

/**
 * Il conto a cui appartiene il documento, dall'IBAN scritto nell'intestazione
 * (vedi righeIntestazione: gli IBAN nelle causali sono dei beneficiari).
 *
 * Su NZ lo stesso IBAN compare su due righe di `bank_accounts` (una collegata
 * all'open banking, una rimasta dal primo caricamento): si preferisce quella
 * collegata, poi quella attiva. Se l'IBAN non c'e' o non corrisponde a nessun
 * conto torna null: allora si guarda dove stanno i movimenti (contoDaiMovimenti).
 */
export function trovaConto(testo: string, conti: ContoLite[]): ContoLite | null {
  const ibans = ibanNelTesto(testo)
  let candidati = ibans.length === 0 ? [] : conti.filter((c) => {
    const a = normIban(c.iban)
    const b = normIban(c.account_name)
    return ibans.some((i) => i === a || i === b)
  })
  // Senza IBAN, il numero del conto: e' la coda dell'IBAN (le ultime 12 cifre,
  // senza gli zeri davanti). Intesa lo stampa cosi': «Numero conto: 1000000…».
  // Vale solo con l'etichetta nell'intestazione e almeno 6 cifre, per non
  // scambiarlo con un numero qualunque.
  if (candidati.length === 0 && RE_NUMERO_CONTO.test(testo)) {
    const numeri = new Set(testo.match(/\d{6,12}/g) ?? [])
    candidati = conti.filter((c) => {
      const n = numeroConto(c.iban) ?? numeroConto(c.account_name)
      return n !== null && numeri.has(n)
    })
  }
  if (candidati.length === 0) return null
  const punteggio = (c: ContoLite) => (c.acube_account_uuid ? 2 : 0) + (c.is_active === false ? 0 : 1)
  return [...candidati].sort((x, y) => punteggio(y) - punteggio(x))[0]
}

const RE_NUMERO_CONTO = /N(?:UMERO|\.|°)\s*(?:DI\s+)?CONTO|CONTO\s+N(?:UMERO|\.|°)/i

/** Il numero del conto dentro un IBAN italiano: le ultime 12 cifre senza zeri davanti. */
export function numeroConto(iban: string | null | undefined): string | null {
  const i = normIban(iban)
  if (!/^IT\d{2}[A-Z]\d{10}[0-9A-Z]{12}$/.test(i)) return null
  const n = i.slice(-12).replace(/^0+/, '')
  return /^\d{6,12}$/.test(n) ? n : null
}

/** Una riga di `fn_bank_doc_guess_account`: quante righe del file ritrova su quel conto. */
export type ContoTrovato = { bank_account_id: string; righe_trovate: number; righe: number }

/**
 * Il conto di un estratto senza IBAN, da dove il gestionale ritrova i suoi
 * movimenti (stesso importo, data entro 3 giorni). Si sceglie solo se il
 * vincitore e' netto: almeno 3 righe e il 60% del file, e il secondo conto non
 * oltre un quinto del primo. Sugli estratti veri di agosto: BCC 190/190 contro 2,
 * MPS 150/150 contro 0. Altrimenti null, e si chiede a Sabrina.
 */
export function contoDaiMovimenti(trovati: ContoTrovato[], conti: ContoLite[]): ContoLite | null {
  const ord = [...trovati].sort((a, b) => b.righe_trovate - a.righe_trovate)
  const primo = ord[0]
  if (!primo || primo.righe <= 0) return null
  const secondo = ord[1]?.righe_trovate ?? 0
  if (primo.righe_trovate < Math.max(3, Math.ceil(primo.righe * 0.6))) return null
  if (secondo > primo.righe_trovate * 0.2) return null
  return conti.find((c) => c.id === primo.bank_account_id) ?? null
}

/**
 * Il messaggio di un errore in parole. Gli errori di Supabase non sono Error ma
 * oggetti con `message` e `code`: con String(e) la pagina scriveva «[object Object]»
 * (Zago, 17/11/2026, due estratti MPS fermati dal tempo massimo del database).
 */
export function messaggioErrore(e: unknown): string {
  const o = (e && typeof e === 'object' ? e : {}) as { message?: unknown; code?: unknown; details?: unknown }
  if (o.code === '57014' || /statement timeout/i.test(String(o.message ?? ''))) {
    return 'Il database ci ha messo troppo a salvare questo estratto e si è fermato: non è stato salvato niente. Ricarica il file; se si ripete, dividi l\'estratto in periodi più corti.'
  }
  if (e instanceof Error) return e.message
  if (typeof o.message === 'string' && o.message) return o.details ? `${o.message} (${String(o.details)})` : o.message
  return typeof e === 'string' ? e : 'errore sconosciuto'
}

/** Un canale di incasso, per riconoscere il conto dai codici dei POS e del contante. */
export type CanaleConto = { bank_account_id: string | null; kind: string; terminal_code: string | null }

// Le righe di accredito dei POS e la banca che le scrive: MPS «ACCREDITO POS …
// COD.SIA: 5027159-00002», BCC/Numia «Incassi PagoBancomat / Internazionali Numia /
// American Express … 502715900004». Il codice si legge solo in questi due formati.
const RE_POS_MPS = /ACCREDITO\s+POS|INCASSO\s+TRAMITE\s+P\.?O\.?S/i
const RE_POS_BCC = /INCASSI\s+(?:PAGOBANCOMAT|INTERNAZIONALI|AMERICAN\s+EXPRESS)|NUMIA/i
const RE_CODICE_MPS = /COD\.?\s*SIA:?\s*\d{5,8}-(\d{5})\b/i
const RE_CODICE_BCC = /\b\d{7}(\d{5})\b/
const eMps = (c: ContoLite | undefined) => /MPS|MONTE\s+DEI\s+PASCHI|MONTEPASCHI/i.test(`${c?.bank_name ?? ''}`)

/**
 * Il conto di un estratto senza IBAN e di un periodo mai caricato, dai canali di
 * incasso: gli accrediti dei POS portano il codice del terminale (le ultime 5
 * cifre del codice SIA) e i versamenti il numero della carta o dello sportello
 * scritto nel canale contanti, e ogni canale dice su quale conto accredita.
 *
 * Nato il 17/11/2026: gli Excel MPS di Zago da gennaio ad agosto non hanno
 * l'IBAN e nel gestionale non c'era ancora nessun movimento di quei mesi, cosi'
 * contoDaiMovimenti non trovava niente e la pagina chiedeva il conto per sei
 * file su otto, anche se ogni riga POS diceva di quale negozio era.
 *
 * Scegliere il conto sbagliato e' peggio che chiederlo, quindi:
 * - il codice POS vale solo a 5 cifre, letto nei due formati noti, e solo per un
 *   conto della stessa banca che scrive la riga (una riga MPS non vota un conto BCC);
 * - dei canali contanti valgono solo le parole con almeno 6 cifre di fila (numero
 *   della carta o dello sportello), mai parole generiche come «CASSA»;
 * - almeno 3 righe riconosciute e il secondo conto non oltre un quinto del primo.
 * Altrimenti null, e si chiede.
 */
export function contoDaiCanali(
  righe: { description: string | null | undefined }[],
  canali: CanaleConto[],
  conti: ContoLite[],
): ContoLite | null {
  const contoDi = new Map(conti.map((c) => [c.id, c]))
  const perTerminale = new Map<string, Set<string>>()
  const parole: { parola: string; conto: string }[] = []
  for (const c of canali) {
    if (!c.bank_account_id || !c.terminal_code) continue
    if (c.kind === 'pos' || c.kind === 'pos_amex') {
      const t = c.terminal_code.trim()
      if (!/^\d{5}$/.test(t)) continue
      if (!perTerminale.has(t)) perTerminale.set(t, new Set())
      perTerminale.get(t)!.add(c.bank_account_id)
    } else if (c.kind === 'contanti') {
      for (const p of c.terminal_code.split('|').map((s) => s.trim().toUpperCase())) {
        if (/\d{6,}/.test(p)) parole.push({ parola: p, conto: c.bank_account_id })
      }
    }
  }
  const voti = new Map<string, number>()
  const vota = (id: string) => voti.set(id, (voti.get(id) ?? 0) + 1)
  for (const r of righe) {
    const d = (r.description ?? '').toUpperCase()
    if (!d) continue
    const mps = RE_POS_MPS.test(d)
    if (mps || RE_POS_BCC.test(d)) {
      const codice = (mps ? RE_CODICE_MPS : RE_CODICE_BCC).exec(d)?.[1]
      // Lo stesso codice su piu' conti della stessa banca non dice niente.
      const ids = codice ? [...(perTerminale.get(codice) ?? [])].filter((id) => eMps(contoDi.get(id)) === mps) : []
      if (ids.length === 1) vota(ids[0])
      continue
    }
    const daParola = new Set(parole.filter((p) => d.includes(p.parola)).map((p) => p.conto))
    if (daParola.size === 1) vota([...daParola][0])
  }
  const ord = [...voti.entries()].sort((a, b) => b[1] - a[1])
  const primo = ord[0]
  if (!primo || primo[1] < 3) return null
  if ((ord[1]?.[1] ?? 0) > primo[1] * 0.2) return null
  return contoDi.get(primo[0]) ?? null
}

// Distinte RiBa MPS: «Distinta Di Ritiro Effetti Pagati», «Effetti - Disposizioni».
const RE_DISTINTA = /DISTINTA\s+DI\s+RITIRO\s+EFFETTI|RITIRO\s+EFFETTI\s+PAGATI|EFFETTI\s*-\s*DISPOSIZIONI|DISTINTA\s+(?:RI\.?\s*BA|EFFETTI)/i

/**
 * Che documento e', letto dal contenuto.
 *
 * Ordine: la distinta e le commissioni hanno intestazioni inconfondibili; un
 * estratto conto corrente si riconosce perche' porta l'IBAN di un nostro conto
 * e righe «data · causale · importo»; una carta dal lettore delle carte.
 */
export function classificaDocumento(p: {
  testo: string
  righe: string[]
  conto: ContoLite | null
  righeEstratto: number
  /** Le righe che non sono movimenti (righeIntestazione). Se c'e', le parole si cercano solo qui. */
  intestazione?: string[]
}): TipoDocumento {
  const righe = p.intestazione ?? p.righe
  const testo = p.intestazione ? p.intestazione.join('\n') : p.testo
  if (RE_DISTINTA.test(testo)) return 'distinta_riba'
  if (tipoEstratto(righe)) return 'commissioni'
  // Le firme forti di una carta vincono sul conto: l'estratto carta stampa spesso
  // il conto di addebito. «Lista movimenti» (Tasca) no: la usa anche Intesa.
  const emittente = detectIssuer(righe)
  if (emittente === 'mps' || emittente === 'numia') return 'estratto_carta'
  if (p.conto && p.righeEstratto > 0) return 'estratto_conto'
  if (emittente !== 'generico') return 'estratto_carta'
  if (/ESTRATTO\s+CONTO\s+CARTA|CARTA\s+DI\s+CREDITO|CARTA\s+PREPAGATA/i.test(testo) && !p.conto) return 'estratto_carta'
  if (p.righeEstratto > 0) return 'estratto_conto'
  return 'sconosciuto'
}

// Saldi dichiarati. Le banche li scrivono in tanti modi: si accetta solo una
// riga che dice esplicitamente «saldo iniziale/finale» (o «precedente»,
// «contabile al») e porta un importo. Se non si trova, si torna null: meglio
// nessuna quadratura sul documento che una quadratura su un numero sbagliato.
const RE_SALDO_INIZ = /SALDO\s+(?:CONTABILE\s+)?(?:INIZIALE|PRECEDENTE|DI\s+APERTURA|INIZIO\s+PERIODO)/i
const RE_SALDO_FIN = /SALDO\s+(?:CONTABILE\s+)?(?:FINALE|DI\s+CHIUSURA|FINE\s+PERIODO)/i
const RE_IMPORTO = /-?\d{1,3}(?:\.\d{3})*,\d{2}-?/g

const ultimoImporto = (riga: string): number | null => {
  const tutti = riga.match(RE_IMPORTO)
  if (!tutti || tutti.length === 0) return null
  let t = tutti[tutti.length - 1]
  // Alcune banche mettono il segno meno in coda: «1.234,56-».
  if (t.endsWith('-')) t = '-' + t.slice(0, -1)
  return parseAmountCell(t)
}

export function saldiDichiarati(righe: string[]): { iniziale: number | null; finale: number | null } {
  let iniziale: number | null = null
  let finale: number | null = null
  for (const raw of righe) {
    const r = norm(raw)
    if (iniziale == null && RE_SALDO_INIZ.test(r)) iniziale = ultimoImporto(r)
    else if (RE_SALDO_FIN.test(r)) finale = ultimoImporto(r) ?? finale
  }
  return { iniziale, finale }
}

/** Mese a cui si riferisce l'estratto: quello con piu' righe. */
export function periodoDelle(righe: Array<{ date: string }>): { year: number; month: number } | null {
  if (righe.length === 0) return null
  const conta = new Map<string, number>()
  for (const r of righe) {
    const k = r.date.slice(0, 7)
    conta.set(k, (conta.get(k) ?? 0) + 1)
  }
  const [k] = [...conta.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]
  return { year: Number(k.slice(0, 4)), month: Number(k.slice(5, 7)) }
}

export type RigaPerDb = {
  row_no: number
  date: string
  value_date: string | null
  amount: number
  sign_known: boolean
  description: string
  flusso_cbi: string | null
  beneficiario: string | null
}

/**
 * Le righe nel formato di `apply_bank_statement`.
 * Dal PDF il segno (dare/avere) non si legge: sign_known=false, e il database
 * confronta l'importo in valore assoluto e non inserisce righe senza segno.
 */
export function righePerDb(parsed: EcParsed, dalPdf: boolean): RigaPerDb[] {
  // Il segno si perde nei PDF a colonne dare/avere; alcuni PDF (BCC Relax Banking)
  // lo portano scritto, e allora vale come in un Excel.
  const conSegno = !dalPdf || parsed.segnoNoto === true
  return parsed.rows.map((r: EcRow, i: number) => ({
    row_no: i + 1,
    date: r.date,
    value_date: r.value_date,
    amount: conSegno ? r.amount : Math.abs(r.amount),
    sign_known: conSegno,
    description: r.description,
    flusso_cbi: r.flusso_cbi,
    beneficiario: extractBeneficiary(r.description) || null,
  }))
}

/** Tutte le celle di un foglio come righe di testo, per cercarci IBAN e saldi. */
export function righeDaFoglio(aoa: unknown[][]): string[] {
  return aoa.map((r) => (r ?? []).map((c) => (c instanceof Date ? '' : norm(c))).filter(Boolean).join(' ')).filter(Boolean)
}

/** Lettura di un estratto conto: dal foglio Excel che produce piu' righe, o dal PDF. */
export function leggiEstratto(p: { fogli?: unknown[][][]; righePdf?: string[] }): EcParsed {
  if (p.righePdf) return parseEcLines(p.righePdf)
  let migliore: EcParsed = { rows: [], columns: null, warnings: [] }
  for (const aoa of p.fogli ?? []) {
    const q = parseEcAoa(aoa)
    if (q.rows.length > migliore.rows.length) migliore = q
  }
  return migliore
}

export type EsitoApplicazione = {
  righe: number
  confermati: number
  corretti: number
  inseriti: number
  ambigui: number
  altro_conto: number
  non_inseriti: number
  domande_nuove: number
  /** Movimenti del gestionale che la banca ha registrato dopo l'ultimo giorno dell'estratto (migration 269). */
  dopo_estratto?: number
  quadratura?: {
    periodo_da?: string
    periodo_a?: string
    saldo_iniziale?: number | null
    saldo_finale?: number | null
    scarto_documento?: number | null
    scarto_gestionale?: number | null
  }
}

/** Come sono finiti i file di un caricamento (uno stato per file). */
export type ConteggioCaricamento = {
  inCorso: number
  fatti: number
  nonCaricati: number
  errori: number
  daScegliere: number
  domande: number
  /** Effetti RiBa lasciati fuori perche' la banca non li ha ancora ricevuti. */
  effettiInAttesa?: number
}

export type Chiusura = { tono: 'ok' | 'attenzione' | 'errore'; titolo: string; testo: string }

/**
 * Il messaggio di fine percorso, sotto la lista dei file: dice in chiaro se il
 * lavoro e' finito e se resta qualcosa da fare (07/10/2026, Patrizio: «mi
 * dovrebbe dire qualcosa, senno' non si capisce che e' finito»). Null finche'
 * c'e' ancora un file in lettura.
 */
export function chiusuraCaricamento(c: ConteggioCaricamento): Chiusura | null {
  const tot = c.fatti + c.nonCaricati + c.errori + c.daScegliere
  if (c.inCorso > 0 || tot === 0) return null
  const doc = (n: number) => (n === 1 ? '1 documento' : `${n} documenti`)
  const file = (n: number) => (n === 1 ? '1 file' : `${n} file`)
  const resto: string[] = []
  if (c.daScegliere) resto.push(`per ${file(c.daScegliere)} manca solo il conto: sceglilo qui sopra`)
  if (c.errori) resto.push(`${file(c.errori)} non ${c.errori === 1 ? 'è riuscito' : 'sono riusciti'}: il motivo è scritto in rosso accanto`)
  if (c.nonCaricati) resto.push(`${file(c.nonCaricati)} non ${c.nonCaricati === 1 ? 'è stato caricato' : 'sono stati caricati'}: il motivo è scritto accanto`)
  if (c.effettiInAttesa) resto.push(`${c.effettiInAttesa === 1 ? 'resta fuori 1 effetto RiBa' : `restano fuori ${c.effettiInAttesa} effetti RiBa`} che la banca non ha ancora ricevuto: scarica di nuovo l'elenco quando lo saranno`)
  if (c.domande) resto.push(`${c.domande === 1 ? 'resta 1 cosa' : `restano ${c.domande} cose`} da chiarire nel riquadro «Da chiarire» qui sotto`)

  if (c.fatti === 0) {
    return { tono: c.errori ? 'errore' : 'attenzione', titolo: 'Nessun documento caricato', testo: `${capitalizza(resto.join('; '))}.` }
  }
  const base = `${capitalizza(doc(c.fatti))} ${c.fatti === 1 ? 'caricato e applicato' : 'caricati e applicati'}.`
  if (resto.length === 0) {
    return { tono: 'ok', titolo: 'Finito, tutti i dati sono aggiornati', testo: `${base} Non c'è niente da chiarire.` }
  }
  return { tono: c.errori || c.daScegliere || c.effettiInAttesa ? 'attenzione' : 'ok', titolo: c.daScegliere ? 'Quasi finito' : 'Finito', testo: `${base} ${capitalizza(resto.join('; '))}.` }
}

const capitalizza = (t: string): string => (t ? t[0].toUpperCase() + t.slice(1) : t)

const eur = (n: number): string => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

/**
 * L'esito in una frase, per Sabrina: cosa e' stato fatto, senza sigle.
 * Esempio: «412 movimenti: 405 gia' a posto, 3 date corrette, 2 inseriti. Torna al centesimo.»
 */
export function fraseEsito(e: EsitoApplicazione): string {
  const pezzi: string[] = []
  pezzi.push(`${e.confermati} già a posto`)
  if (e.corretti) pezzi.push(`${e.corretti} ${e.corretti === 1 ? 'corretto' : 'corretti'} come dice la banca`)
  if (e.inseriti) pezzi.push(`${e.inseriti} ${e.inseriti === 1 ? 'aggiunto' : 'aggiunti'} perché mancavano`)
  if (e.non_inseriti) pezzi.push(`${e.non_inseriti} non ${e.non_inseriti === 1 ? 'aggiunto' : 'aggiunti'}`)
  let frase = `${e.righe} movimenti: ${pezzi.join(', ')}.`
  const scarto = e.quadratura?.scarto_gestionale
  const q = e.quadratura
  if (q?.scarto_documento === 0 && typeof q.saldo_finale === 'number') frase += ` Saldo finale della banca ${eur(q.saldo_finale)}: torna.`
  if (scarto === 0) frase += ' Il periodo torna al centesimo.'
  else if (typeof scarto === 'number') frase += ` Scarto sul periodo: ${eur(scarto)}.`
  if (e.dopo_estratto) {
    frase += e.dopo_estratto === 1
      ? ' Un movimento la banca l\'ha registrato dopo questo estratto: lo controllo con il prossimo.'
      : ` ${e.dopo_estratto} movimenti la banca li ha registrati dopo questo estratto: li controllo con il prossimo.`
  }
  if (e.domande_nuove) frase += ` ${e.domande_nuove === 1 ? 'Una cosa da chiederti' : `${e.domande_nuove} cose da chiederti`} qui sotto.`
  return frase
}

// ── Estratti carta ─────────────────────────────────────────────────────────

const formatData = (iso: string): string => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return d && m && y ? `${d}/${m}/${y}` : String(iso) }

/**
 * Lettura di un estratto carta con i lettori di Prima nota (cartaEstratto):
 * dal PDF il testo, dall'Excel (Tasca) il foglio che produce piu' righe.
 */
export function leggiCarta(p: { righePdf?: string[]; fogli?: unknown[][][] }): CardStatementParsed {
  if (p.righePdf) return parseCardStatementLines(p.righePdf)
  let migliore: CardStatementParsed | null = null
  for (const aoa of p.fogli ?? []) {
    const q = parseTascaAoa(aoa as Parameters<typeof parseTascaAoa>[0])
    if (!migliore || q.lines.length > migliore.lines.length) migliore = q
  }
  return migliore ?? parseTascaAoa([])
}

/** Le righe della carta nel formato di `apply_card_statement`. */
export function righeCartaPerDb(parsed: CardStatementParsed): Array<Record<string, unknown>> {
  const last4 = parsed.cards[0]?.card_last4 ?? null
  return parsed.lines.map((l, i) => ({
    row_no: i + 1,
    card_last4: l.card_last4 ?? last4,
    purchase_date: l.purchase_date,
    posting_date: l.posting_date,
    description: l.description,
    amount: l.amount,
    fee: l.fee,
    currency: l.currency,
    original_amount: l.original_amount,
  }))
}

export type EsitoCarta = {
  righe: number
  spese: number
  abbinate_nuove: number
  confermate: number
  corrette: number
  conflitti: number
  domande_nuove: number
  prepagata: boolean
  addebito: { data: string; importo: number; spese_estratti: number; residuo: number; fatture_agganciate: number } | null
}

export function fraseEsitoCarta(e: EsitoCarta): string {
  const pezzi: string[] = [`${e.spese} spese lette`]
  const fatture = e.confermate + e.corrette
  if (fatture > 0) pezzi.push(`${fatture} ${fatture === 1 ? 'fattura ritrovata' : 'fatture ritrovate'}${e.corrette > 0 ? ` (${e.corrette} sistemate come dice l'estratto)` : ''}`)
  if (e.addebito) pezzi.push(`addebito sul conto del ${formatData(e.addebito.data)} di ${eur(e.addebito.importo)} agganciato`)
  else if (!e.prepagata) pezzi.push('l\'addebito sul conto non è ancora arrivato: si aggancia al prossimo caricamento')
  let frase = pezzi.join(', ') + '.'
  if (e.domande_nuove > 0) frase += ` ${e.domande_nuove === 1 ? 'Una cosa da chiarire' : `${e.domande_nuove} cose da chiarire`} qui sotto.`
  return frase
}

// ── Distinte RiBa MPS ──────────────────────────────────────────────────────

export type DisposizioneRiba = {
  row_no: number
  beneficiario: string | null
  vat: string | null
  due_date: string
  amount: number
  causale: string
  fatture: string[]
  note_credito: string[]
}

export type DistintaRiba = {
  supporto: string | null
  dataCreazione: string | null
  conto: string | null
  stato: string | null
  totale: number | null
  nDichiarate: number | null
  disposizioni: DisposizioneRiba[]
  /** Solo dall'Excel «Effetti - Disposizioni»: i numeri delle distinte MPS che contiene. */
  numeri?: string[]
}

/** Un effetto dell'Excel, con il numero della distinta MPS e lo stato che ha in banca. */
export type EffettoElenco = DisposizioneRiba & { distinta: string; stato: string }
export type ElencoEffetti = {
  conti: string[]
  dataCreazione: string | null
  effetti: EffettoElenco[]
  /** Righe con del contenuto che non si leggono (data, importo o valuta mancanti). */
  illeggibili: number
}

const itData = (s: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(s.trim())
  if (!m) return null
  const y = m[3].length === 2 ? `20${m[3]}` : m[3]
  return `${y}-${m[2]}-${m[1]}`
}
const itImporto = (s: string): number | null => {
  const m = /(\d{1,3}(?:\.\d{3})*,\d{2})/.exec(s)
  return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : null
}

/**
 * I numeri di fattura e di nota di credito scritti nella causale di un effetto:
 * «SALDO FATT N.3657 MENO NC 3797» → fatture [3657], note di credito [3797].
 * Quello che viene dopo «NC» / «N.C.» / «NOTA CREDITO» sono note di credito.
 * Si prendono solo numeri di almeno 2 cifre; date e anni («/26», «2026») no.
 * Con la serie davanti («8/211», «8-211», «8.1469») la fattura e' il numero dopo.
 */
export function numeriDallaCausale(causale: string): { fatture: string[]; noteCredito: string[] } {
  // Una causale vera sta in poche righe: il tetto evita regex lente su testi costruiti apposta.
  let t = norm(causale).slice(0, 500).toUpperCase()
    // Le date non sono numeri di fattura: «31/08/2026», «30- 09-26», «27 08 2026».
    .replace(/\b\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}\s\d{1,2}\s(?:19|20)\d{2}\b/g, ' ')
    // Nemmeno gli importi, ma solo quando sono scritti come importi («DI 345,32 EURO»):
    // «FATT 12,13,14» sono tre fatture.
    .replace(/\b(?:DI|EURO|EUR|IMPORTO)\s+\d{1,3}(?:\.\d{3})*,\d{2}\b/g, ' ')
    .replace(/(?:€\s*)\d{1,3}(?:\.\d{3})*,\d{2}\b|\b\d{1,3}(?:\.\d{3})*,\d{2}\s*(?:EURO|EUR|€)/g, ' ')
  // «872FV-95NC»: il numero attaccato a FV/FT e' una fattura, a NC una nota di credito.
  const fattAttaccate: string[] = []
  const ncAttaccate: string[] = []
  t = t.replace(/\b0*(\d{2,12})(FV|FT|NC)\b/g, (_m, n: string, k: string) => {
    ;(k === 'NC' ? ncAttaccate : fattAttaccate).push(n)
    return ' '
  })
  // «FATTURE26102973», «MILR001929410»: il numero attaccato alle lettere. Solo da 5 a
  // 10 cifre: i codici lunghi («RB20260010896334» di BRT) non sono numeri di fattura.
  t = t.replace(/[A-Z]0*(\d{5,10})\b/g, (m, n: string) => `${m[0]} ${n}`)
  const i = t.search(/\b(?:N\.?\s?C\.?|NOTA\s+(?:DI\s+)?CREDITO|NOTE\s+(?:DI\s+)?CREDITO)\b/)
  const prima = i >= 0 ? t.slice(0, i) : t
  const dopo = i >= 0 ? t.slice(i) : ''
  const numeri = (s: string, gia: string[]): string[] => {
    const out: string[] = [...gia]
    // «8/211» (Tanesini, effetti RiBa MPS): una cifra sola davanti alla barra e' la
    // serie, il numero della fattura e' quello dopo (almeno 3 cifre, non un anno 20xx).
    // «882/26»: il numero e' la parte prima della barra; l'anno dopo la barra non conta.
    const pulito = s
      .replace(/\b\d\/0*(\d{3,})\b/g, (m, n: string) => (/^20\d{2}$/.test(n) ? m : n))
      .replace(/(\d+)\/\d{2,4}\b/g, '$1')
    for (const m of pulito.matchAll(/\b0*(\d{2,})\b/g)) {
      const n = m[1]
      if (/^20\d{2}$/.test(n)) continue
      if (!out.includes(n)) out.push(n)
    }
    return out
  }
  return { fatture: numeri(prima, fattAttaccate), noteCredito: numeri(dopo, ncAttaccate) }
}

/**
 * La «Distinta di ritiro effetti pagati» di MPS (PasKey), dal testo del PDF.
 *
 * Ogni effetto e' un blocco: beneficiario, «cod.fiscale/P.iva creditore», la
 * partita IVA, la riga «creazione scadenza stato importo», «Banca
 * Domiciliataria» e la causale, che puo' andare a capo. Provata sulla distinta
 * GRUPPO F.B. del 31/08/2026 (5 effetti, 19.546,51 €).
 */
export function leggiDistintaMps(righe: string[]): DistintaRiba | null {
  const testo = righe.map(norm)
  if (!testo.some((r) => /DISTINTA\s+DI\s+RITIRO\s+EFFETTI/i.test(r))) return leggiDistintaEffettiPagati(righe)
  const campo = (re: RegExp): string | null => {
    for (const r of testo) { const m = re.exec(r); if (m) return norm(m[1]) }
    return null
  }
  const out: DistintaRiba = {
    supporto: campo(/Nome\s+supporto:\s*(\S+)/i),
    dataCreazione: (() => { const d = campo(/Data\s+Creazione:\s*(\d{2}\/\d{2}\/\d{4})/i); return d ? itData(d) : null })(),
    conto: campo(/Conto\s+Corrente:\s*([\d\s]{15,})/i),
    stato: campo(/Stato\s+distinta:\s*(.+)$/i),
    totale: (() => { const t = campo(/Totale\s+distinta:\s*(.+)$/i); return t ? itImporto(t) : null })(),
    nDichiarate: (() => { const n = campo(/N.\s*disposizioni:\s*(\d+)/i); return n ? Number(n) : null })(),
    disposizioni: [],
  }

  const RE_DATE = /(\d{2}\/\d{2}\/\d{2,4})\s+(\d{2}\/\d{2}\/\d{2,4})\b(.*)$/
  // P.IVA di 11 cifre, oppure il codice fiscale di 16 caratteri delle ditte
  // individuali (NOIR, MANICHINI: la banca le identifica cosi', 04/12/2026).
  const RE_PIVA = /(?:IT)?(\d{11})\b|\b([A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z])\b/i
  // Righe di pagina (intestazione della tabella, piede con l'indirizzo, data di stampa).
  const scarta = (r: string) => /(https?:\/\/|^\d{2}\/\d{2}\/\d{2},\s*\d{2}:\d{2}|Creaz\.\s*Scad\.|DETTAGLIO DISPOSIZIONI|Distinta di Ritiro effetti)/i.test(r)
  let blocco: string[] = []
  const blocchi: string[][] = []
  let precedente: string | null = null
  for (const r of testo) {
    if (!r || scarta(r)) continue
    // Un blocco comincia dal beneficiario, la riga prima di «cod.fiscale/P.iva».
    if (/cod\.?\s*fiscale\s*\/\s*P\.?\s*iva/i.test(r)) {
      if (blocco.length > 0 && blocco[blocco.length - 1] === precedente) blocco.pop()
      if (blocco.length > 0) blocchi.push(blocco)
      blocco = precedente ? [precedente, r] : [r]
      precedente = r
      continue
    }
    if (blocco.length > 0) blocco.push(r)
    precedente = r
  }
  if (blocco.length > 0) blocchi.push(blocco)

  for (const b of blocchi) {
    const piena = b.join(' ')
    const iva = RE_PIVA.exec(piena.replace(/cod\.?\s*fiscale\s*\/\s*P\.?\s*iva\s*creditore:?/i, ' '))
    let scad: string | null = null
    let importo: number | null = null
    let iDate = -1
    for (let i = 0; i < b.length; i++) {
      const m = RE_DATE.exec(b[i])
      if (m) { scad = itData(m[2]); importo = itImporto(m[3]); iDate = i; break }
    }
    if (!scad || importo == null) continue
    // La causale: dopo «Domiciliataria …» fino alla fine del blocco.
    const iDom = b.findIndex((r) => /Domiciliataria/i.test(r))
    const coda = (iDom >= 0 ? b.slice(iDom + 1) : b.slice(iDate + 1))
      .filter((r) => !/^(-|Banca|Ricevu|ta)$/i.test(r))
    const causale = norm(coda.join(' '))
    const { fatture, noteCredito } = numeriDallaCausale(causale)
    out.disposizioni.push({
      row_no: out.disposizioni.length + 1,
      beneficiario: norm(b[0]) || null,
      vat: iva ? (iva[1] ?? iva[2].toUpperCase()) : null,
      due_date: scad,
      amount: importo,
      causale,
      fatture,
      note_credito: noteCredito,
    })
  }
  return out
}

/**
 * La «Distinta Effetti Pagati» di MPS (NEW PasKey Base), dal testo del PDF: il
 * formato con cui MPS stampa le distinte da ottobre 2026. Testata con «Nome
 * supporto», «Conto addebito», «Stato distinta», «Totale distinta», poi un
 * blocco per effetto:
 *   29/10/2026 31/10/2026 Ricevuta FORNITORE SRL 4.176,06
 *   Banca 01234567890                         ← fine dello stato e partita IVA
 *   Domiciliataria: 01030 38020
 *   SALDO FATT 4214 MENO NC 4336 E 4307 8-   ← causale, anche su piu' righe
 *   1852
 * La causale spezzata a capo si ricuce senza spazio quando la riga finisce con
 * un trattino («8-» + «1852» = «8-1852»). Provata sulle 9 distinte di ottobre 2026.
 */
export function leggiDistintaEffettiPagati(righe: string[]): DistintaRiba | null {
  const testo = righe.map(norm)
  if (!testo.some((r) => /^Distinta\s+Effetti\s+Pagati$/i.test(r))) return null
  const campo = (re: RegExp): string | null => {
    for (const r of testo) { const m = re.exec(r); if (m) return norm(m[1]) }
    return null
  }
  const out: DistintaRiba = {
    supporto: campo(/^Nome\s+supporto:\s*(\S+)/i),
    dataCreazione: (() => { const d = campo(/^Data\s+creazione:\s*(\d{2}\/\d{2}\/\d{4})/i); return d ? itData(d) : null })(),
    // «0103-0 38-020 -0000-0062-1460 - CONTO A PACCHETT»: le cifre sono ABI, CAB e conto.
    conto: (() => { const c = campo(/^Conto\s+addebito:\s*([\d\s-]{15,}?)(?:\s+-\s+\D.*)?$/i); return c ? c.replace(/\D/g, '') : null })(),
    stato: campo(/^Stato\s+distinta:\s*(.+)$/i),
    totale: (() => { const t = campo(/^Totale\s+distinta:\s*(.+)$/i); return t ? itImporto(t) : null })(),
    nDichiarate: (() => { const n = campo(/^Numero\s+disposizioni:\s*(\d+)/i); return n ? Number(n) : null })(),
    disposizioni: [],
  }

  const RE_EFFETTO = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s+(\S+)\s+(.+?)\s+(\d{1,3}(?:\.\d{3})*,\d{2})$/
  // Piede e testata ripetuta a ogni pagina: si saltano senza chiudere l'effetto,
  // cosi' una causale che continua sulla pagina dopo resta intera.
  const RE_PIEDE = /^(Stampa del\b|pag\.\s*\d+$|.*\bPasKey\b|Distinta\s+Effetti\s+Pagati$|(?:Ordinante|Banca addebito|Conto addebito|Data creazione|Nome supporto|Numero disposizioni|Stato distinta|Totale distinta|Descrizione|Alimentazione):|Creditore$|Data\s+Scadenza\s+Stato\b|Rif\.\s*operazione$)/i
  type Blocco = { scad: string; importo: number; benef: string; vat: string | null; causale: string; dopoDomiciliataria: boolean }
  let b: Blocco | null = null
  const chiudi = () => {
    if (!b) return
    const causale = norm(b.causale)
    const { fatture, noteCredito } = numeriDallaCausale(causale)
    out.disposizioni.push({
      row_no: out.disposizioni.length + 1,
      beneficiario: b.benef || null,
      vat: b.vat,
      due_date: b.scad,
      amount: b.importo,
      causale,
      fatture,
      note_credito: noteCredito,
    })
    b = null
  }
  for (const r of testo) {
    if (!r) continue
    if (RE_PIEDE.test(r)) continue
    const m = RE_EFFETTO.exec(r)
    if (m) {
      const scad = itData(m[2])
      const importo = itImporto(m[5])
      if (scad && importo != null) {
        chiudi()
        b = { scad, importo, benef: norm(m[4]), vat: null, causale: '', dopoDomiciliataria: false }
        continue
      }
    }
    if (!b) continue
    if (!b.dopoDomiciliataria) {
      if (/^Domiciliataria\b/i.test(r)) { b.dopoDomiciliataria = true; continue }
      const iva = /(?:^|\s)(?:IT)?(\d{11})$|(?:^|\s)([A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z])$/i.exec(r)
      if (iva && !b.vat) b.vat = iva[1] ?? iva[2].toUpperCase()
      continue
    }
    b.causale = b.causale.endsWith('-') ? b.causale + r : (b.causale ? `${b.causale} ${r}` : r)
  }
  chiudi()
  return out
}

export type EsitoDistinta = {
  disposizioni: number
  totale: number
  riconosciute: number
  confermate: number
  corrette: number
  in_scadenza: number
  ambigue: number
  non_trovate: number
  domande_nuove: number
  addebito: { data: string; importo: number; rate_agganciate: number } | null
}

export function fraseEsitoDistinta(e: EsitoDistinta): string {
  const pezzi: string[] = [`${e.disposizioni} ${e.disposizioni === 1 ? 'effetto' : 'effetti'} per ${eur(e.totale)}`]
  if (e.confermate > 0) pezzi.push(`${e.confermate} già a posto`)
  if (e.corrette > 0) pezzi.push(`${e.corrette} sistemati come dice la distinta`)
  if (e.in_scadenza > 0) pezzi.push(`${e.in_scadenza} ancora da scadere: si chiudono alla scadenza, ricaricando la distinta`)
  if (e.addebito) pezzi.push(`addebito del ${formatData(e.addebito.data)} di ${eur(e.addebito.importo)} agganciato`)
  let frase = pezzi.join(', ') + '.'
  if (e.domande_nuove > 0) frase += ` ${e.domande_nuove === 1 ? 'Una cosa da chiarire' : `${e.domande_nuove} cose da chiarire`} qui sotto.`
  return frase
}

// ── Cosa non si carica qui ─────────────────────────────────────────────────

// «PROMEMORIA DEL CONTO 0002/001/017334 - EUR» (BCC Valdarno Fiorentino).
const RE_PROMEMORIA = /PROMEMORIA\s+DEL\s+CONTO/i

/** Un PDF senza testo da leggere: scansione, oppure stampa che disegna le lettere come forme. */
export function pdfSenzaTesto(righe: string[]): boolean {
  return norm(righe.join('\n')).length < 40
}

/**
 * Un estratto trascritto dall'AI (PDF senza testo) si applica solo se si
 * controlla da solo: importi col segno, saldo iniziale e finale stampati e
 * saldo iniziale + movimenti = saldo finale al centesimo. Una cifra letta male
 * rompe la quadratura e il file si ferma senza toccare niente.
 * Torna il motivo per fermarsi, o null se il documento torna.
 */
export function controlloTrascrizione(parsed: EcParsed, righe: string[] = []): string | null {
  const fermo = 'Il PDF non ha testo (le lettere sono disegnate come immagini): l\'ho fatto leggere all\'AI, ma'
  if (parsed.rows.length === 0) return `${fermo} non ho trovato movimenti. Non è stato toccato niente: carica l'Excel o il PDF esportato dalla banca.`
  const ini = parsed.saldi?.iniziale
  const fin = parsed.saldi?.finale
  if (!parsed.segnoNoto || ini == null || fin == null) {
    return `${fermo} nel documento non ci sono i saldi per controllare la lettura. Non è stato toccato niente: carica l'Excel o il PDF esportato dalla banca.`
  }
  const somma = parsed.rows.reduce((t, r) => t + r.amount, 0)
  const scarto = Math.round((ini + somma - fin) * 100) / 100
  if (scarto !== 0) {
    return `${fermo} i conti non tornano: saldo iniziale ${eur(ini)} più movimenti ${eur(somma)} non fa il saldo finale ${eur(fin)} (scarto ${eur(scarto)}). Non è stato toccato niente: riprova a caricarlo, oppure carica l'Excel o il PDF esportato dalla banca.`
  }
  // La quadratura non controlla le date: devono seguire l'ordine del documento
  // (tutte crescenti o tutte decrescenti) e stare nel periodo stampato, se c'è.
  const date = parsed.rows.map((r) => r.date)
  const cresce = date.every((d, i) => i === 0 || d >= date[i - 1])
  const cala = date.every((d, i) => i === 0 || d <= date[i - 1])
  const per = /Periodo\s+dal\s+(\d{4}-\d{2}-\d{2})\s+al\s+(\d{4}-\d{2}-\d{2})/i.exec(righe.join('\n'))
  const fuori = per ? date.filter((d) => d < per[1] || d > per[2]).length : 0
  if ((!cresce && !cala) || fuori > 0) {
    return `${fermo} alcune date non sono in ordine o cadono fuori dal periodo dell'estratto. Non è stato toccato niente: riprova a caricarlo, oppure carica l'Excel o il PDF esportato dalla banca.`
  }
  return null
}

/**
 * Documenti che arrivano spesso ma che non sono della banca o non servono qui.
 * Torna il messaggio da mostrare, o null se il documento va letto.
 */
export function motivoNonSupportato(p: { nome: string; righe: string[]; dalPdf: boolean }): string | null {
  const testo = p.righe.join('\n')
  if (p.dalPdf && norm(testo).length < 40) {
    return 'Il PDF non contiene testo da leggere e nemmeno l\'AI è riuscita a leggerlo. Carica l\'Excel o il PDF esportato dalla banca.'
  }
  if (/DISTINTA\s+(?:DI\s+)?VERSAMENTO/i.test(testo) || /DISTINTA\s+(?:DI\s+)?VERSAMENTO/i.test(p.nome)) {
    return 'È una distinta di versamento contanti: non serve caricarla. I versamenti arrivano dalle chiusure di cassa e l\'estratto conto li conferma.'
  }
  if (/ANALISI\s+SCADENZE\s+ATTIVE/i.test(testo)) {
    return 'È un prospetto del fornitore, non un documento della banca: non comanda sui pagamenti. Carica la distinta RiBa della banca.'
  }
  // L'elenco delle distinte di MPS (Excel «Creazione · Supporto · N° · Stato · Rif.
  // Operazione / Conto di Addebito»): dice quante distinte ci sono, non gli effetti.
  if (/\bSupporto\b[\s\S]{0,80}\bRif\.?\s*Operazione\s*\/\s*Conto\s+di\s+Addebito/i.test(testo)) {
    return 'È l\'elenco delle distinte RiBa di MPS: dice quante distinte ci sono, ma non i singoli effetti. Carica i PDF delle distinte, uno per ogni riga dell\'elenco.'
  }
  // Il «Promemoria del conto» della BCC: una o poche giornate, con la ripresa di
  // saldo in cima e il saldo finale in fondo. Non e' un estratto conto, ma gli
  // somiglia abbastanza da essere preso per tale: senza IBAN chiede a quale conto
  // appartiene e, se qualcuno glielo dice, le due righe di saldo diventerebbero due
  // movimenti finti (provato sul promemoria del 30/11/2026, dove l'addebito vero da
  // 1.195,60 non veniva nemmeno letto).
  if (RE_PROMEMORIA.test(testo)) {
    return 'È il promemoria di una giornata, non l\'estratto conto: non serve caricarlo. I movimenti della banca arrivano da soli e l\'estratto conto del mese li conferma.'
  }
  // L'avviso di una singola Ri.Ba. che il fornitore ci ha spiccato: porta un solo
  // effetto, nessun movimento e nessun IBAN del nostro conto. L'addebito arriva
  // dalla banca il giorno della scadenza.
  if (!RE_DISTINTA.test(testo) && /RICEVUTA\s+BANCARIA/i.test(testo) && /RIBA\s*NUM/i.test(testo)) {
    return 'È l\'avviso di una singola Ri.Ba. che un fornitore ci ha spiccato, non un documento con i movimenti: non serve caricarlo. L\'addebito arriva dalla banca alla scadenza e si aggancia da solo alla fattura.'
  }
  return null
}


/**
 * L'Excel dell'estratto conto che la BCC scarica difettoso: nella colonna «Data
 * contabile» alcune date sono vere date e altre testo («29/10/2026»). Le prime la
 * banca le ha scritte girando giorno e mese (02/11 diventa 11 febbraio) e negli
 * stessi file gli importi perdono la virgola (0,70 diventa 70). Visto sugli Excel
 * BCC di ottobre 2026: il file non si usa e si chiede il PDF dello stesso estratto.
 */
export function excelEstrattoDifettoso(fogli: unknown[][][]): boolean {
  const RE_TESTO_DATA = /^\d{2}\/\d{2}\/\d{4}$/
  for (const aoa of fogli) {
    const iTesta = aoa.findIndex((r) => (r ?? []).some((c) => /^data\s+contabile$/i.test(norm(c))) && (r ?? []).some((c) => /^importo$/i.test(norm(c))))
    if (iTesta < 0) continue
    const col = (aoa[iTesta] ?? []).findIndex((c) => /^data\s+contabile$/i.test(norm(c)))
    let date = 0
    let testi = 0
    for (const r of aoa.slice(iTesta + 1)) {
      const c = (r ?? [])[col]
      if (c instanceof Date || typeof c === 'number') date++
      else if (typeof c === 'string' && RE_TESTO_DATA.test(c.trim())) testi++
    }
    // Almeno due celle per tipo: una riga di totale scritta a mano non basta a rifiutare il file.
    if (date >= 2 && testi >= 2) return true
  }
  return false
}

// ── Excel MPS «Effetti - Disposizioni» ─────────────────────────────────────

/** Lo stato in cui la banca ha preso in carico la distinta o il singolo effetto. */
export const RE_STATO_RIBA_OK = /RICEVUT|ESEGUIT|PAGAT|ACCOLT|CONTABILIZZAT/i

/**
 * L'Excel «Effetti - Disposizioni» di MPS (PasKey): una riga per effetto RiBa, di
 * piu' distinte insieme. Il titolo sta solo nel nome del file: il documento si
 * riconosce dalle colonne. Il 29/12/2026 e' stato preso per un estratto conto e i
 * 27 effetti da pagare sono diventati 27 entrate per 230.900,41 euro.
 *
 * La scadenza e' la colonna «Esecuzione», non «Creazione». Null se non e' questo file.
 */
export function leggiElencoEffetti(fogli: unknown[][][]): ElencoEffetti | null {
  const chiave = (c: unknown) => (c instanceof Date ? '' : norm(c).toLowerCase())
  for (const aoa of fogli) {
    const iTesta = aoa.findIndex((r) => {
      const t = (r ?? []).map(chiave)
      return ['esecuzione', 'distinta', 'creditore', 'codice creditore', 'descrizione', 'importo'].every((k) => t.includes(k))
    })
    if (iTesta < 0) continue
    const testa = (aoa[iTesta] ?? []).map(chiave)
    const col = (n: string) => testa.indexOf(n)
    const out: ElencoEffetti = { conti: [], dataCreazione: null, effetti: [], illeggibili: 0 }
    for (const r of aoa.slice(iTesta + 1)) {
      const cella = (n: string): unknown => (col(n) >= 0 ? (r ?? [])[col(n)] : null)
      if (!cella('creditore') && !cella('distinta')) continue // riga vuota o di totale
      const scad = parseDateCell(cella('esecuzione'))
      const imp = cella('importo')
      const importo = typeof imp === 'number' ? imp : parseAmountCell(imp)
      const divisa = norm(cella('divisa')).toUpperCase()
      const distinta = norm(cella('distinta'))
      if (!scad || importo == null || !(importo > 0) || !distinta || (divisa && divisa !== 'EUR')) { out.illeggibili++; continue }
      const creata = cella('creazione')
      // La creazione porta anche l'ora: qui conta il giorno, nel fuso di chi legge.
      const giorno = creata instanceof Date
        ? `${creata.getFullYear()}-${String(creata.getMonth() + 1).padStart(2, '0')}-${String(creata.getDate()).padStart(2, '0')}`
        : parseDateCell(creata)
      if (giorno && (!out.dataCreazione || giorno > out.dataCreazione)) out.dataCreazione = giorno
      const conto = norm(cella('iban ordinante')).replace(/[^0-9A-Z]/gi, '')
      if (conto && !out.conti.includes(conto)) out.conti.push(conto)
      // Excel toglie gli zeri davanti se la partita IVA e' salvata come numero.
      const codice = norm(cella('codice creditore')).toUpperCase().replace(/^IT(?=\d{11}$)/, '')
      const causale = norm(cella('descrizione'))
      const { fatture, noteCredito } = numeriDallaCausale(causale)
      out.effetti.push({
        row_no: out.effetti.length + 1,
        beneficiario: norm(cella('creditore')) || null,
        vat: codice ? (/^\d{7,10}$/.test(codice) ? codice.padStart(11, '0') : codice) : null,
        due_date: scad, amount: Math.round(importo * 100) / 100, causale,
        fatture, note_credito: noteCredito,
        distinta, stato: norm(cella('stato')),
      })
    }
    return out
  }
  return null
}

const PREFISSO_NUMERI = 'Distinte MPS: '
/** La nota che `riba_distinte` porta quando nasce dall'Excel: dice quali distinte contiene. */
export const notaNumeriDistinte = (numeri: string[]): string => PREFISSO_NUMERI + numeri.join(', ')

/** I numeri delle distinte MPS gia' registrate, dal PDF (`supporto`) o dall'Excel (`note`). */
export function numeriGiaRegistrati(righe: { supporto: string | null; note: string | null }[]): Set<string> {
  const out = new Set<string>()
  for (const r of righe) {
    if (r.supporto) out.add(r.supporto)
    if (r.note?.startsWith(PREFISSO_NUMERI)) for (const m of r.note.matchAll(/\d{6,}/g)) out.add(m[0])
  }
  return out
}

/**
 * Dall'elenco alla distinta da applicare: solo le distinte prese in carico per intero
 * dalla banca e non ancora registrate. Una distinta sola per tutto il file,
 * perche' gli addebiti della banca raggruppano effetti di distinte diverse.
 */
export function distintaDaElenco(e: ElencoEffetti, registrati: Set<string>): { distinta: DistintaRiba; saltati: number; nonPresi: number } {
  // Una distinta entra intera: a meta', il suo numero risulterebbe registrato e il resto si perderebbe.
  const incomplete = new Set(e.effetti.filter((x) => !RE_STATO_RIBA_OK.test(x.stato)).map((x) => x.distinta))
  const presi = e.effetti.filter((x) => !incomplete.has(x.distinta))
  const nuovi = presi.filter((x) => !registrati.has(x.distinta))
  const numeri = [...new Set(nuovi.map((x) => x.distinta))].sort()
  return {
    distinta: {
      supporto: null, dataCreazione: e.dataCreazione, conto: e.conti[0] ?? null,
      stato: nuovi[0]?.stato ?? null, totale: Math.round(nuovi.reduce((n, x) => n + x.amount * 100, 0)) / 100,
      nDichiarate: null, numeri,
      disposizioni: nuovi.map(({ distinta: _d, stato: _s, ...x }) => x),
    },
    saltati: presi.length - nuovi.length,
    nonPresi: e.effetti.length - presi.length,
  }
}
