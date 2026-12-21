// Scontrini POS letti dalla foto della chiusura di cassa: a quale riga vanno,
// e cosa fare quando un POS la sera prima non ha chiuso.
//
// La cassiera fa una foto sola (scontrino del registratore + scontrini POS) e
// il lettore automatico (edge function closing-photo-extract) restituisce un
// elenco `pos_closures`, uno per scontrino POS. Qui si decide la riga.
//
// Nato da Barberino, 4-5 novembre 2026. Il 04/11 manca la linea internet: il
// POS di riserva (TML 86028816) chiude 288,00 €, il POS principale (86028817)
// stampa solo i «totali locali», 145,56 €. La pagina metteva 145,56 su POS MPS
// e 288,00 sulla prima riga libera (POS BCC): sbagliato, sono tutti e due MPS.
// Il 05/11 lo scontrino del POS principale comprende anche i 145,56 del giorno
// prima (972,96 invece di 827,40): la cassiera l'ha tolto a mano.
//
// Regole fissate da Patrizio il 06/11/2026:
//   - ogni negozio ha più POS, anche di riserva: uno scontrino di un terminale
//     non registrato ma della stessa banca va sulla riga di quella banca, e
//     più scontrini della stessa riga si sommano;
//   - un TML letto con una cifra diversa (o una in meno) vale come lo stesso.

import type { ChannelKind } from './cashClosings'

/** Esito dello scontrino POS: chiusura riuscita o solo totali locali (POS non chiuso). */
export type PosReceiptStatus = 'chiusura' | 'non_chiusa'

export interface PosReceipt {
  terminal_id: string | null
  acquirer: string | null
  circuit: string | null
  merchant: string | null
  amount: number
  status: PosReceiptStatus | null
}

export interface PosChannelLite {
  id: string
  label: string
  kind: ChannelKind
  terminal_code: string | null
  pos_terminal_id: string | null
}

/** Come lo scontrino è finito sulla riga: per la spiegazione sotto il campo. */
export type PosMatchReason = 'terminale' | 'terminale_simile' | 'banca' | 'riga_libera'

export interface PosAssigned { receipt: PosReceipt; reason: PosMatchReason }

export interface PosChannelAssignment { total: number; receipts: PosAssigned[] }

const r2 = (n: number) => Math.round(n * 100) / 100
const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '')
const norm = (v: unknown) => String(v ?? '').toLowerCase()
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Legge `pos_closures` dai dati estratti, scartando le voci senza importo. */
export function posReceiptsFrom(extracted: unknown): PosReceipt[] {
  if (!extracted || typeof extracted !== 'object') return []
  const raw = (extracted as Record<string, unknown>).pos_closures
  if (!Array.isArray(raw)) return []
  const out: PosReceipt[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const pc = item as Record<string, unknown>
    const amount = typeof pc.amount === 'number' && Number.isFinite(pc.amount) ? r2(pc.amount) : null
    if (amount == null) continue
    const st = pc.status === 'chiusura' || pc.status === 'non_chiusa' ? pc.status : null
    out.push({ terminal_id: str(pc.terminal_id), acquirer: str(pc.acquirer), circuit: str(pc.circuit), merchant: str(pc.merchant), amount, status: st })
  }
  return out
}

/**
 * Due TML sono lo stesso terminale letto con una cifra sbagliata o mancante?
 * (distanza di modifica al più 1, con almeno 6 cifre: sotto, il rischio di
 * confondere due terminali diversi è troppo alto).
 */
export function sameTerminalId(a: string, b: string): boolean {
  if (!a || !b) return false
  if (a === b) return true
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false
  if (a.length === b.length) {
    let diff = 0
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++diff > 1) return false
    return true
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a]
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true
  return false
}

/** «Pay by link» non è un POS fisico: nessuno scontrino ci va, e l'RT non lo conta come POS. */
export function isPayByLink(c: { kind: ChannelKind; label: string }): boolean {
  return c.kind === 'paybylink' || /link/i.test(c.label)
}

const SYN: Record<string, string[]> = { mps: ['mps', 'nexi', 'monte'], nexi: ['mps', 'nexi'], monte: ['mps', 'nexi', 'monte'], bcc: ['bcc', 'iccrea', 'numia'], iccrea: ['bcc'], numia: ['bcc'] }

/**
 * Mette ogni scontrino POS sulla sua riga e somma gli scontrini della stessa riga.
 *   1. TML uguale a quello registrato sulla riga (o al codice terminale);
 *   2. TML che differisce di una cifra: è lo stesso, letto male;
 *   3. TML sconosciuto ma banca riconosciuta: POS di riserva, va sulla riga di
 *      quella banca (anche se ha già uno scontrino: si sommano);
 *   4. nessun indizio: la prima riga POS ancora vuota, come prima.
 * Gli scontrini Amex vanno sulle righe Amex, gli altri sulle altre.
 */
export function assignPosReceipts(receipts: PosReceipt[], channels: PosChannelLite[]): Record<string, PosChannelAssignment> {
  const pos = channels.filter((c) => c.kind === 'pos' || c.kind === 'pos_amex')
  const out: Record<string, PosChannelAssignment> = {}
  const add = (ch: PosChannelLite, receipt: PosReceipt, reason: PosMatchReason) => {
    const a = out[ch.id] ?? { total: 0, receipts: [] }
    a.receipts.push({ receipt, reason })
    a.total = r2(a.total + receipt.amount)
    out[ch.id] = a
  }
  const chTid = (c: PosChannelLite) => digits(c.pos_terminal_id) || digits(c.terminal_code)
  const anonymous: Array<{ rc: PosReceipt; isAmex: boolean }> = []
  // Prima passata: scontrini riconoscibili (terminale o banca). Gli anonimi
  // aspettano, così non occupano la riga di un terminale che arriva dopo.
  for (const rc of receipts) {
    const tid = digits(rc.terminal_id)
    const acq = `${norm(rc.acquirer)} ${norm(rc.circuit)} ${norm(rc.merchant)}`
    const isAmex = /amex|american/.test(acq)
    const sameSide = (c: PosChannelLite) => isAmex === (c.kind === 'pos_amex' || /amex/.test(norm(c.label)))

    const exact = tid ? pos.filter((c) => chTid(c) === tid) : []
    const pickExact = exact.find(sameSide)
    if (pickExact) { add(pickExact, rc, 'terminale'); continue }

    const near = tid ? pos.filter((c) => sameTerminalId(chTid(c), tid)) : []
    const pickNear = near.find(sameSide)
    if (pickNear) { add(pickNear, rc, 'terminale_simile'); continue }

    const words = new Set(Object.keys(SYN).filter((k) => acq.includes(k)).flatMap((k) => SYN[k]))
    const byBank = pos.filter((c) => sameSide(c) && !isPayByLink(c) && [...words].some((w) => norm(c.label).includes(w)))
    if (byBank.length > 0) { add(byBank[0], rc, 'banca'); continue }

    anonymous.push({ rc, isAmex })
  }
  // Seconda passata: gli anonimi sulle righe POS rimaste vuote, in ordine.
  for (const { rc, isAmex } of anonymous) {
    const free = pos.find((c) => !isPayByLink(c) && !out[c.id] && isAmex === (c.kind === 'pos_amex' || /amex/.test(norm(c.label))))
    if (free) add(free, rc, 'riga_libera')
  }
  return out
}

/** Somma degli scontrini «non chiusa» (totali locali) letti dalle foto. */
export function openPosTotal(receipts: PosReceipt[]): number {
  return r2(receipts.filter((r) => r.status === 'non_chiusa').reduce((s, r) => s + r.amount, 0))
}

export interface CarryOverInput {
  isClosedDay: boolean
  /** Pagamento elettronico stampato dal registratore (RT) oggi. */
  rtElectronic: number | null
  /** Somma delle righe POS scritte nella chiusura (kind pos e pos_amex). */
  posTyped: number
  /** Somma degli scontrini «non chiusa» della chiusura precedente (0 se nessuno o ignoto). */
  previousOpen: number
  /**
   * Fatture della giornata (righe «fattura»). Una fattura pagata col POS è
   * nella chiusura del POS ma non nel pagato elettronico del registratore,
   * che la fattura non la vede: fino a questo importo l'eccedenza è spiegata.
   * Barberino, 20/12/2026: fattura 160,95 pagata 56,40 POS e 104,55 contanti.
   */
  invoicesTotal?: number
}

export interface CarryOver {
  /** Quanto le righe POS superano il pagato elettronico dell'RT. */
  excess: number
  /** true se l'eccedenza è esattamente il POS rimasto aperto il giorno prima. */
  fromPreviousDay: boolean
}

/**
 * Le righe POS superano il pagato elettronico del registratore? È la firma di
 * un POS non chiuso la sera prima: il suo scontrino di oggi comprende anche le
 * vendite di ieri, che il registratore ha già contato ieri.
 *
 * Con il POS aperto di ieri letto dalla foto, l'eccedenza deve coincidere al
 * centesimo: allora il caso è certo. Senza quell'informazione si segnala lo
 * stesso, ma come ipotesi: la cassiera conferma o corregge.
 */
export function posCarryOver(i: CarryOverInput): CarryOver | null {
  if (i.isClosedDay || i.rtElectronic == null) return null
  const lordo = r2(i.posTyped - i.rtElectronic)
  if (lordo < 0.01) return null
  // Prima il POS rimasto aperto ieri: se l'eccedenza è proprio quella, il caso è certo
  // e la fattura non c'entra (potrebbe essere stata pagata in contanti o con bonifico).
  if (i.previousOpen > 0 && Math.abs(lordo - i.previousOpen) < 0.01) return { excess: lordo, fromPreviousDay: true }
  const excess = r2(lordo - Math.max(0, i.invoicesTotal ?? 0))
  if (excess < 0.01) return null
  return { excess, fromPreviousDay: false }
}

/** Nota da aggiungere alla chiusura quando si toglie la parte del giorno prima. */
export function carryOverNote(excess: number, previousDate: string | null): string {
  const euro = excess.toFixed(2).replace('.', ',')
  const day = previousDate ? ` del ${previousDate.split('-').reverse().join('/')}` : ' di un giorno precedente'
  return `Scontrino POS comprende ${euro} € di vendite${day} (POS non chiuso quel giorno): tolti dalla riga POS, sono già nei corrispettivi di quel giorno.`
}

/**
 * Da quale riga togliere l'eccedenza: quella dove è finito lo scontrino di oggi
 * dello stesso terminale rimasto aperto ieri; altrimenti la riga POS più alta
 * fra quelle che superano l'eccedenza.
 */
export function carryOverChannel(
  today: Record<string, PosChannelAssignment>,
  previousOpenTids: string[],
  typed: Record<string, number>,
  excess: number,
): string | null {
  const open = previousOpenTids.map(digits).filter(Boolean)
  for (const [chId, a] of Object.entries(today)) {
    if (a.receipts.some((x) => open.some((t) => sameTerminalId(digits(x.receipt.terminal_id), t))) && (typed[chId] ?? 0) >= excess) return chId
  }
  const best = Object.entries(typed).filter(([, v]) => v >= excess).sort((a, b) => b[1] - a[1])[0]
  return best ? best[0] : null
}

// ─── Scontrino emesso il giorno dopo ─────────────────────────────────────
// Nato da Roma Soratte, 9-10 dicembre 2026 (Patrizio, 11/12/2026). Il 09/12
// alle 17:06 una cliente paga 16,90 € col POS ma il registratore non emette
// lo scontrino: lo emette il 10/12. La sera del 09/12 il POS chiude 359,90 e
// il registratore 343,00: la pagina conosceva solo il caso «POS non chiuso
// ieri» e proponeva di togliere i 16,90 dal POS, che invece erano davvero
// pagati quel giorno (MPS ha accreditato 357,21). Il 10/12 il registratore
// supera i mezzi di pagamento degli stessi 16,90.
// Il corrispettivo resta sempre quello del registratore (dato fiscale): il
// POS resta quello pagato, e le due giornate hanno differenze opposte.

/** Nota quando il POS supera il registratore perché uno scontrino si emette domani. */
export function pendingReceiptNote(excess: number): string {
  const euro = excess.toFixed(2).replace('.', ',')
  return `Pagati col POS ${euro} € il cui scontrino non è stato emesso oggi: sarà nel corrispettivo del giorno dopo. Il POS resta quello pagato.`
}

/**
 * Oggi il corrispettivo supera i mezzi di pagamento esattamente di quanto
 * ieri il POS superava il corrispettivo? Allora è lo scontrino di ieri,
 * emesso oggi: niente da correggere, basta la nota.
 * `previousDifference` è `receipts_difference` della chiusura precedente
 * (corrispettivo + fatture − mezzi di pagamento): negativa quando ieri il
 * POS ha incassato più del registratore.
 */
export function receiptFromPreviousDay(i: { isClosedDay: boolean; receiptsDifference: number; previousDifference: number | null }): number | null {
  if (i.isClosedDay || i.previousDifference == null) return null
  const deficit = r2(-i.previousDifference)
  if (deficit < 0.01) return null
  return Math.abs(r2(i.receiptsDifference) - deficit) < 0.01 ? deficit : null
}

/** Nota del giorno dopo: il corrispettivo comprende uno scontrino pagato il giorno prima. */
export function previousDayReceiptNote(amount: number, previousDate: string | null): string {
  const euro = amount.toFixed(2).replace('.', ',')
  const day = previousDate ? ` il ${previousDate.split('-').reverse().join('/')}` : ' il giorno prima'
  return `Il corrispettivo comprende ${euro} € di uno scontrino pagato col POS${day} ed emesso oggi: l'incasso è nella chiusura di quel giorno.`
}

// ─── Righe POS uguali alla foto (Patrizio, 21/12/2026) ───────────────────
// Valmontone, 20/12/2026: la foto aveva la chiusura del POS (4.390,04 €), la
// cassiera ha lasciato le righe POS a zero e ha scritto l'importo solo nella
// nota. Regola: se nella foto c'è lo scontrino di un POS, la sua riga deve
// avere lo stesso importo, al centesimo, e la chiusura non si conferma finché
// non è così. Si guarda riga per riga e solo le righe che hanno uno scontrino
// nella foto: un POS che nella foto non compare non si può controllare (misura
// del 21/12 sugli ultimi due mesi: Brugnato 07/12, foto con un solo POS).
// Unica eccezione: il POS rimasto aperto il giorno prima, già gestito dalla
// pagina, dove la riga vale la foto meno le vendite di quel giorno.

export interface PosRowMismatch {
  channelId: string
  /** Importo dello scontrino (o degli scontrini) del POS nella foto. */
  photo: number
  /** Importo scritto nella riga; 0 se vuota. */
  typed: number
  /**
   * true se lo scontrino è abbinato alla riga dal numero di terminale: allora
   * si può scrivere l'importo nella riga con un tocco. false se l'abbinamento
   * è un'ipotesi (banca, riga libera): manca POS, ma la riga la sceglie la cassiera.
   */
  certain: boolean
}

const ABBINAMENTO_CERTO: PosMatchReason[] = ['terminale', 'terminale_simile']

/** Le vendite di un altro giorno tolte dalla riga POS con «Togli dal POS» (lette dalla nota). */
export function carryRemovedFromNote(notes: string): number {
  let tot = 0
  for (const m of notes.matchAll(/Scontrino POS comprende ([\d.]+,\d{2}) € di vendite/g)) {
    tot += Number(m[1].replace(/\./g, '').replace(',', '.'))
  }
  return r2(tot)
}

export function posRowsVsPhoto(i: {
  isClosedDay: boolean
  /** Scontrini della foto già assegnati alle righe (assignPosReceipts). */
  byChannel: Record<string, PosChannelAssignment>
  /** Righe POS scritte (id → euro; vuota = 0). */
  typed: Record<string, number>
  /** POS rimasto aperto il giorno prima (0 se non c'era). */
  previousOpen: number
  /** Vendite di un altro giorno già tolte dalle righe POS e scritte in nota (carryRemovedFromNote). */
  removedForOtherDay?: number
}): PosRowMismatch[] {
  if (i.isClosedDay) return []
  const out: PosRowMismatch[] = []
  // 1. Righe abbinate dal terminale: uguali allo scontrino, al centesimo.
  const certe = new Set<string>()
  let incertiFoto = 0
  for (const [id, a] of Object.entries(i.byChannel)) {
    if (!(id in i.typed) || !(a.total > 0)) continue
    if (a.receipts.length > 0 && a.receipts.every((x) => ABBINAMENTO_CERTO.includes(x.reason))) {
      certe.add(id)
      const typed = r2(i.typed[id] ?? 0)
      if (Math.abs(typed - a.total) >= 0.005) out.push({ channelId: id, photo: r2(a.total), typed, certain: true })
    } else {
      incertiFoto = r2(incertiFoto + a.total)
    }
  }
  // 2. Scontrini senza terminale riconosciuto: la riga non è sicura, ma il POS non può mancare.
  //    Le altre righe POS insieme devono arrivare almeno alla loro somma (un POS che nella foto
  //    non c'è può esserci lo stesso: Brugnato 07/12/2026).
  if (incertiFoto > 0) {
    const altre = r2(Object.entries(i.typed).filter(([id]) => !certe.has(id)).reduce((s, [, v]) => s + (v || 0), 0))
    if (altre < incertiFoto - 0.005) {
      const id = Object.keys(i.byChannel).find((k) => !certe.has(k) && k in i.typed) ?? ''
      out.push({ channelId: id, photo: incertiFoto, typed: altre, certain: false })
    }
  }
  if (out.length === 0) return out
  // POS non chiuso un altro giorno: le righe scendono sotto la foto esattamente di quelle vendite,
  // riconosciute dalla foto di ieri o tolte con «Togli dal POS» e scritte in nota.
  const sotto = r2(out.reduce((s, m) => s + (m.photo - m.typed), 0))
  const tuttiSotto = out.every((m) => m.typed > 0 && m.typed < m.photo)
  const permessi = [i.previousOpen, i.removedForOtherDay ?? 0].filter((v) => v > 0)
  if (tuttiSotto && permessi.some((v) => Math.abs(sotto - v) < 0.01)) return []
  return out
}
