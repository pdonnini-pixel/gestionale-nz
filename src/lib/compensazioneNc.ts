// Che cosa ha chiuso una scadenza segnata `closed_manually`: una persona, oppure
// una nota di credito. Il database usa lo stesso flag per tutti e due i casi, e lo
// Scadenzario scriveva «Chiusa a mano · Patrizio» anche sulle compensazioni.
// La prova sono i legami `applied` di payable_credit_note_links: se coprono tutto
// il pagato non c'e' stata nessuna chiusura a mano.

export interface LegameNc {
  payable_id: string | null
  credit_note_payable_id: string | null
  amount: number | null
  status: string | null
}

export interface QuotaCompensata {
  /** Numero del documento dall'altra parte del legame, se si conosce */
  numero: string | null
  importo: number
}

export interface RigaCompensabile {
  status?: string | null
  gross_amount?: number | null
  amount_paid?: number | null
  closed_manually?: boolean | null
  payment_source?: string | null
}

/** Per ogni scadenza (fattura o nota) le quote compensate con l'altro documento. */
export function quoteCompensate(
  legami: LegameNc[],
  numeroDi: (id: string) => string | null | undefined,
): Map<string, QuotaCompensata[]> {
  const out = new Map<string, QuotaCompensata[]>()
  const aggiungi = (id: string, altro: string, importo: number) => {
    const quote = out.get(id) ?? []
    quote.push({ numero: numeroDi(altro)?.trim() || null, importo })
    out.set(id, quote)
  }
  for (const l of legami) {
    if (l.status !== 'applied' || !l.payable_id || !l.credit_note_payable_id) continue
    const importo = Math.abs(Number(l.amount) || 0)
    aggiungi(l.payable_id, l.credit_note_payable_id, importo)
    aggiungi(l.credit_note_payable_id, l.payable_id, importo)
  }
  return out
}

/**
 * Testo dell'etichetta se la scadenza e' chiusa SOLO da compensazioni, altrimenti
 * null (chiusa a mano davvero, anche in parte, o pagata da un movimento di banca).
 */
export function etichettaCompensazione(p: RigaCompensabile, quote: QuotaCompensata[] | undefined): string | null {
  if (!p.closed_manually || p.payment_source === 'movimento' || !quote?.length) return null
  const lordo = Number(p.gross_amount) || 0
  const nota = p.status === 'nota_credito' || lordo < 0
  // Per una nota conta il lordo: chi ne stralcia a mano il residuo non cambia
  // amount_paid, e con quello lo stralcio sparirebbe dall'etichetta.
  const chiuso = Math.abs(nota ? lordo : Number(p.amount_paid) || lordo)
  const compensato = quote.reduce((s, q) => s + q.importo, 0)
  if (Math.abs(chiuso - compensato) > 0.005) return null

  // Due rate della stessa fattura sono un documento solo.
  const numeri = new Set(quote.map((q) => q.numero))
  const [numero] = numeri
  if (nota) {
    if (numeri.size > 1) return `Usata su ${numeri.size} fatture`
    return numero ? `Usata sulla fattura ${numero}` : 'Usata su una fattura'
  }
  const inParte = p.status === 'parziale' ? ' in parte' : ''
  if (numeri.size > 1) return `Compensata${inParte} con ${numeri.size} note di credito`
  return numero ? `Compensata${inParte} con NC ${numero}` : `Compensata${inParte} con nota di credito`
}

/**
 * Chiave per sommare le rate di uno stesso documento. Una nota e una fattura possono
 * avere lo stesso numero (serie separate): sono due documenti, non due rate.
 */
export function chiaveDocumento(p: { id: string; invoice_number?: string | null; gross_amount?: number | null }): string {
  return p.invoice_number ? `${p.invoice_number}|${(Number(p.gross_amount) || 0) < 0 ? 'NC' : 'FT'}` : p.id
}

/**
 * Quanto di una nota di credito (o di una sua rata) e' gia' stato speso. Una rata
 * chiusa vale per intero, anche con amount_paid a zero (dati vecchi); una aperta solo
 * per la quota compensata, che sta in amount_paid col segno meno. Le fatture valgono 0.
 */
export function creditoConsumato(p: RigaCompensabile): number {
  const lordo = Number(p.gross_amount) || 0
  if (lordo >= 0) return 0
  return p.closed_manually ? -lordo : Math.max(0, -(Number(p.amount_paid) || 0))
}

/**
 * Descrizione della riga di partitario, dove le rate di un documento sono sommate.
 * Torna null se le quote compensate non coprono tutto `importo`: allora una parte e'
 * stata chiusa in altro modo e la riga non puo' dire solo «compensata».
 */
export function descrizioneCompensazione(r: {
  nota: boolean
  numero: string
  /** Importo scritto sulla riga del partitario */
  importo: number
  inParte: boolean
  data: string
  motivo?: string | null
  quote: QuotaCompensata[]
  /** Rate della nota scalate in un addebito di banca, senza legame con una fattura */
  banca?: { importo: number; data: string | null }[]
}): string | null {
  if (!r.quote.length) return null
  const banca = r.banca ?? []
  const compensato = [...r.quote, ...banca].reduce((s, q) => s + q.importo, 0)
  // Dividendo un documento in rate ogni quota puo' portare un centesimo di arrotondamento.
  if (Math.abs(Math.abs(r.importo) - compensato) > 0.005 + 0.01 * (r.quote.length + banca.length - 1)) return null
  const numeri = [...new Set(r.quote.map((q) => q.numero?.replace(/\s+/g, ' ')).filter(Boolean))]
  const elenco = numeri.length ? ` ${numeri.join(', ')}` : ''
  // Il motivo scritto dal sistema («Compensata su fattura 554») ripeterebbe la frase.
  const scritto = r.motivo?.replace(/\s+/g, ' ').trim() ?? ''
  const ripetuto = numeri.some((n) => /^Compensata (con nota di credito|su fattura|nella fattura) /i.test(scritto) && scritto.endsWith(` ${n}`))
  const giorni = [...new Set(banca.map((b) => b.data).filter(Boolean))]
  const inBanca = !banca.length ? ''
    : ` e ${giorni.length > 1 ? 'negli addebiti' : "nell'addebito"} di banca${giorni.length ? ` del ${giorni.join(', ')}` : ''}, chiusa`
  const coda = `${inBanca} il ${r.data}${scritto && !ripetuto ? ` (${scritto})` : ''}, rif. ${r.nota ? 'NC' : 'Fatt.'} ${r.numero}`
  if (r.nota) return `Nota di credito usata${r.inParte ? ' in parte' : ''} ${numeri.length > 1 ? 'sulle fatture' : 'sulla fattura'}${elenco}${coda}`
  return `Compensata${r.inParte ? ' in parte' : ''} con ${numeri.length > 1 ? 'note' : 'nota'} di credito${elenco}${coda}`
}
