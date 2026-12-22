/**
 * Incassato senza scontrino fiscale (Patrizio, 22/12/2026, dopo Valdichiana del 20/12).
 *
 * Quello che conta è lo scontrino fiscale del registratore, non il programma di
 * cassa: ogni euro incassato deve avere il suo scontrino. Se i soldi incassati
 * (POS, contanti contati, altri pagamenti) superano il corrispettivo dello
 * scontrino di chiusura, la chiusura non si conferma finché la cassiera non:
 *   - trova lo scontrino e fotografa la chiusura giusta, oppure
 *   - riapre il registratore, batte lo scontrino che manca e fa una seconda
 *     chiusura, fotografando tutte e due (il gestionale le somma), oppure
 *   - come ultima possibilità (anche quando lo scontrino si batte domani), chiude ugualmente, con motivo e
 *     avviso immediato all'amministrazione.
 *
 * Regola del corrispettivo (PR 1023, Roma Soratte): il totale è sempre quello
 * del registratore; il giorno in cui lo scontrino viene emesso il corrispettivo
 * supera i pagamenti della stessa cifra e le due giornate si spiegano con la nota.
 */
import { corrispettivoDaFoto, extractedNumber } from './cashClosings'

const r2 = (n: number) => Math.round(n * 100) / 100
const euro = (n: number) => n.toFixed(2).replace('.', ',')
const giorno = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : null)

/** Sotto questa cifra la differenza è un arrotondamento, non uno scontrino mancante. */
export const SCONTRINO_MANCANTE_TOLLERANZA = 0.1

/**
 * Pochi euro in più tutti nei contanti sono un resto sbagliato, non uno scontrino
 * da ribattere (Patrizio, 22/12/2026): restano una differenza di cassa con la nota.
 */
export const SOGLIA_RESTO_CONTANTI = 5

export interface FotoChiusura<T = unknown> {
  status: string | null
  extracted: T
}

function numeroChiusura(extracted: unknown): number | null {
  return extractedNumber(extracted, 'closure_number')
}
function dataFoto(extracted: unknown): string | null {
  if (!extracted || typeof extracted !== 'object') return null
  const d = (extracted as Record<string, unknown>).date
  return typeof d === 'string' && d.trim() ? d.trim() : null
}

/**
 * Le foto dello scontrino di chiusura che valgono, in ordine di caricamento.
 *
 * Di norma vale l'ultima letta: se la foto è stata rifatta, le vecchie non
 * contano. Fa eccezione la seconda chiusura del registratore (punto 3 e 4 del
 * riquadro): numeri di chiusura diversi e consecutivi, nella stessa data. Allora
 * valgono tutte, una per numero di chiusura (l'ultima foto di ciascuno), e si
 * sommano. Senza numero di chiusura non si può distinguere una seconda chiusura
 * da una foto rifatta: vale l'ultima, come prima.
 */
export function chiusureCheValgono<T extends FotoChiusura>(lette: T[]): T[] {
  if (lette.length <= 1) return lette
  const ultima = lette[lette.length - 1]
  // L'ultima senza numero (foto rifatta e letta male, o solo i POS): vale lei, come prima.
  if (numeroChiusura(ultima.extracted) == null) return [ultima]
  const perNumero = new Map<number, T>()
  for (const f of lette) {
    const n = numeroChiusura(f.extracted)
    // Foto senza numero di chiusura (POS da soli, primo scatto non letto): fuori dalla somma.
    if (n == null) continue
    perNumero.set(n, f)
  }
  if (perNumero.size <= 1) return [ultima]
  const numeri = [...perNumero.keys()].sort((a, b) => a - b)
  for (let k = 1; k < numeri.length; k++) if (numeri[k] - numeri[k - 1] !== 1) return [ultima]
  const scelte = numeri.map((n) => perNumero.get(n) as T)
  const date = new Set(scelte.map((f) => dataFoto(f.extracted)).filter((d): d is string => d != null))
  if (date.size > 1) return [ultima]
  return scelte
}

const SOMMABILI = ['amount', 'cash', 'electronic', 'cancellations_total', 'returns_total'] as const

/**
 * Una lettura sola dalle chiusure che valgono: importi sommati, corrispettivo
 * stampato sommato (calcolato per ciascuna foto, così annulli e resi restano
 * giusti), chiusure POS di tutte le foto senza doppioni.
 */
export function sommaChiusure(estratti: unknown[]): Record<string, unknown> | null {
  const validi = estratti.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
  if (validi.length === 0) return null
  if (validi.length === 1) return validi[0]
  const out: Record<string, unknown> = { ...validi[validi.length - 1] }
  for (const k of SOMMABILI) {
    const v = validi.map((e) => extractedNumber(e, k))
    out[k] = v.every((x) => x == null) ? null : r2(v.reduce<number>((s, x) => s + (x ?? 0), 0))
  }
  // Gli storni POS stanno sugli scontrini dei POS, che possono ripetersi nelle due foto: il più alto, non la somma.
  const storni = validi.map((e) => extractedNumber(e, 'pos_refunds')).filter((x): x is number => x != null)
  out.pos_refunds = storni.length ? Math.max(...storni) : null
  const corr = validi.map((e) => corrispettivoDaFoto(e))
  out.fiscal_total = corr.some((c) => c == null) ? null : r2(corr.reduce<number>((s, c) => s + (c ?? 0), 0))
  const visti = new Set<string>()
  const pos: unknown[] = []
  for (const e of validi) {
    const lista = Array.isArray(e.pos_closures) ? e.pos_closures : []
    for (const p of lista) {
      // Gli stessi POS fotografati di nuovo accanto alla seconda chiusura: si
      // riconoscono da terminale, importo ed esito, non dal nome del circuito letto.
      const r = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
      const key = [r.terminal_id ?? '', typeof r.amount === 'number' ? r2(r.amount) : '', r.status ?? ''].join('|')
      if (visti.has(key)) continue
      visti.add(key)
      pos.push(p)
    }
  }
  out.pos_closures = pos
  out.closures_count = validi.length
  return out
}

/**
 * Soldi incassati che non hanno lo scontrino fiscale: incassato vero (pagamenti
 * scritti, con i contanti corretti da quello che il cassetto dice davvero) meno
 * fatture meno corrispettivo della foto. null se non c'è niente da segnalare.
 *
 * Tace quando un altro avviso spiega già la stessa cifra: POS che comprende
 * il giorno prima, annullo pagato in contanti. Tace anche con la foto incerta
 * («da rivedere»): un blocco su una lettura sbagliata fermerebbe il negozio.
 */
export function incassatoSenzaScontrino(i: {
  isClosedDay: boolean
  /** Corrispettivo delle chiusure che valgono (somma, se sono due). */
  photoTotal: number | null
  fotoCerta: boolean
  /** Somma dei mezzi di pagamento scritti (contanti, POS, altri), fatture escluse. */
  channelsTotal: number
  invoicesTotal: number
  /** Contato − atteso: negativo se nel cassetto ci sono meno contanti di quelli scritti. */
  cashDifference: number | null
  altroAvvisoSpiega: boolean
  /** Contanti incassati (riga Contanti corretta dal cassetto) e contanti dello scontrino di chiusura. */
  cashCollected?: number | null
  rtCash?: number | null
  /** Differenza di cassa della chiusura precedente (cash_difference). */
  cashDifferencePrev?: number | null
  /** La chiusura di ieri c'è, è confermata ed è la partenza dell'atteso. */
  ieriConfermato?: boolean
}): number | null {
  if (i.isClosedDay || i.photoTotal == null || !i.fotoCerta || i.altroAvvisoSpiega) return null
  const incassato = r2(i.channelsTotal + correzioneCassetto(i.cashDifference, i.cashDifferencePrev, i.ieriConfermato ?? true) - i.invoicesTotal)
  const sopra = r2(incassato - i.photoTotal)
  if (sopra <= SCONTRINO_MANCANTE_TOLLERANZA) return null
  // Resto sbagliato: pochi euro, e tutti nei contanti (il pagato elettronico torna).
  if (sopra <= SOGLIA_RESTO_CONTANTI && i.cashCollected != null && i.rtCash != null && r2(i.cashCollected - i.rtCash) >= sopra - 0.005) return null
  return sopra
}

export const CHIUSURA_FORZATA_PREFISSO = 'CHIUSA CON I CONTI CHE NON TORNANO DA'

/**
 * Quanto del conteggio del cassetto entra nell'incassato.
 * - Contanti in meno: sempre (contanti scritti che nel cassetto non ci sono).
 * - Contanti in più fino a 5 €: no, è un resto sbagliato.
 * - Contanti in più oltre 5 €: sì, sono incassati senza scontrino (Patrizio,
 *   22/12/2026), tranne quando la chiusura precedente aveva un ammanco della
 *   stessa cifra: allora è il fondo sbagliato il giorno prima (Palmanova, 23/11/2026).
 */
export function correzioneCassetto(cashDifference: number | null | undefined, cashDifferencePrev: number | null | undefined, ieriConfermato = true): number {
  const d = cashDifference ?? 0
  if (d <= 0) return r2(d)
  // Ieri in bozza, mancante o non usato come partenza: i contanti in più possono
  // essere di ieri, che lo scontrino l'ha già avuto. Resta una differenza di cassa.
  if (!ieriConfermato) return 0
  if (d <= SOGLIA_RESTO_CONTANTI) return 0
  if (cashDifferencePrev != null && Math.abs(cashDifferencePrev + d) < 0.005) return 0
  return r2(d)
}

/** Nota della chiusura confermata come ultima possibilità. */
export function chiusuraForzataNota(importo: number, nome: string, motivo: string): string {
  const chi = nome.trim() || 'chi ha chiuso'
  return `${CHIUSURA_FORZATA_PREFISSO} ${chi.toUpperCase()}: ${euro(importo)} € incassati senza scontrino fiscale. Motivo: ${motivo.trim()}`
}

export interface ChiusuraPrecedente {
  date: string
  /** receipts_difference: corrispettivo + fatture − pagamenti. */
  difference: number | null
}

/**
 * Oggi il corrispettivo supera i pagamenti esattamente di quanto, in una
 * chiusura dei giorni prima, i pagamenti superavano il corrispettivo? Allora
 * è lo scontrino di quel giorno, emesso oggi. Fino al 22/12/2026 si guardava
 * solo la chiusura precedente: se lo scontrino si batteva due giorni dopo, la
 * pagina non lo riconosceva.
 *
 * `precedenti` dal più recente. Una differenza negativa già «ripagata» da una
 * chiusura successiva con la stessa cifra positiva non conta più.
 */
export function scontrinoDiGiorniPrima(i: {
  isClosedDay: boolean
  receiptsDifference: number
  precedenti: ChiusuraPrecedente[]
}): { importo: number; date: string } | null {
  const oggi = r2(i.receiptsDifference)
  if (i.isClosedDay || oggi < 0.01) return null
  const recuperate: number[] = []
  for (const p of i.precedenti) {
    if (p.difference == null) continue
    const d = r2(p.difference)
    if (d > 0.005) { recuperate.push(d); continue }
    if (d > -0.005) continue
    const mancante = r2(-d)
    const k = recuperate.findIndex((x) => Math.abs(x - mancante) < 0.005)
    if (k >= 0) { recuperate.splice(k, 1); continue }
    if (Math.abs(oggi - mancante) < 0.005) return { importo: mancante, date: p.date }
  }
  return null
}

/** Nota del giorno in cui lo scontrino è emesso. */
export function scontrinoDiGiorniPrimaNota(importo: number, date: string | null): string {
  const g = giorno(date)
  return `Il corrispettivo comprende ${euro(importo)} € di uno scontrino incassato ${g ? `il ${g}` : 'un giorno prima'} ed emesso oggi: l'incasso è nella chiusura di quel giorno.`
}

/** La cassiera ha scelto l'ultima possibilità per questa cifra (la nota c'è, con il totale del registratore)? */
export function chiusuraForzataScelta(i: { notes: string; importo: number; totalTyped: number | null; photoTotal: number | null }): boolean {
  if (i.photoTotal == null || i.totalTyped == null) return false
  return i.notes.includes(CHIUSURA_FORZATA_PREFISSO)
    && i.notes.includes(`${euro(i.importo)} € incassati senza scontrino fiscale. Motivo:`)
    && Math.abs(i.totalTyped - i.photoTotal) < 0.005
}

/**
 * «Chiudi ugualmente» si offre solo se la cifra non supera il corrispettivo
 * letto: se manca più di quanto è stampato, la foto è sbagliata (per esempio è stata
 * letta solo la seconda chiusura) e chiudere scriverebbe un totale falso.
 */
export function forzaturaPossibile(importo: number, photoTotal: number | null): boolean {
  return photoTotal != null && photoTotal > 0 && importo <= photoTotal
}

/** Il motivo scritto basta? Almeno qualche parola vera, non un punto o una lettera. */
export const MOTIVO_MINIMO = 10
