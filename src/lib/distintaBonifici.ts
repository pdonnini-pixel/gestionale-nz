// Distinta di pagamento a BONIFICI (Patrizio, 17/12/2026).
//
// Una distinta non è più un elenco di fatture con la nota di credito nascosta dentro
// la riga di una fattura: è un elenco di BONIFICI. Ogni bonifico paga un pacchetto di
// documenti dello stesso fornitore sulla stessa banca:
//  - al massimo 6 documenti (fatture e note di credito insieme), perché il motore di
//    riconciliazione abbina un movimento a combinazioni di al massimo 6 documenti e la
//    banca tronca le causali lunghe (GGZ, 03/11/2026: 12 documenti per bonifico, causale
//    troncata, abbinati a mano);
//  - ogni fattura compare al suo importo pieno, ogni nota di credito come riga in
//    negativo, e il bonifico è la somma;
//  - una nota di credito resta nel pacchetto della fattura (o delle fatture) su cui è
//    scalata: fatture che si dividono la stessa nota stanno sempre insieme;
//  - la causale cita tutti i documenti per numero, così il fornitore sa cosa riceve.
// Mail, anteprima e Storico Distinte usano questa stessa composizione.

export const MAX_DOCUMENTI_BONIFICO = 6
export const MAX_CAUSALE = 140

export interface NotaScalata {
  ncId: string
  numero: string
  data: string | null
  /** credito scalato su QUESTA fattura, positivo */
  importo: number
}

export interface RigaDistinta {
  /** posizione della riga nella distinta (indice di results/items) */
  idx: number
  bankId: string
  /** P.IVA, poi id del fornitore: stessa chiave del riporto delle note */
  fornitoreChiave: string
  fornitore: string
  numero: string
  data: string | null
  /** 'SALDO', 'ACCONTO', 'ACCONTO (rata 1/3)', … */
  tipo: string
  /** importo del bonifico per questa fattura, già al netto delle note */
  netto: number
  note: NotaScalata[]
  fiscale?: boolean
}

export interface DocumentoBonifico {
  tipo: 'SF' | 'NC' | 'F24'
  numero: string
  data: string | null
  /** fattura: importo lordo pagato (netto + note); nota: negativo */
  importo: number
  /** etichetta del tipo, solo per le fatture ('SALDO', 'ACCONTO (rata 1/3)') */
  etichetta?: string
  acconto?: boolean
}

export interface Bonifico {
  /** numero del bonifico nella distinta, da 1 */
  n: number
  bankId: string
  fornitore: string
  fornitoreChiave: string
  /** indici delle righe della distinta pagate da questo bonifico */
  righe: number[]
  documenti: DocumentoBonifico[]
  importo: number
  causale: string
  /** pacchetto k di m dello stesso fornitore sulla stessa banca */
  pacchetto: number
  pacchetti: number
  fiscale: boolean
}

const r2 = (x: number) => Math.round(x * 100) / 100

// Forme societarie e parole che non dicono chi è il fornitore.
const FORME = new Set(['SRL', 'SRLS', 'SPA', 'SAS', 'SNC', 'SS', 'SOCIETA', 'SOCIETÀ', 'COOPERATIVA', 'SCARL', 'SCRL', 'DITTA', 'DI', 'DEL', 'DELLA', 'E', 'IL', 'LA', 'LO', 'GLI', 'LE', 'I', 'UNIPERSONALE', 'IN', 'LIQUIDAZIONE', 'ITALIA'])

/** Sigla del fornitore in testa alla causale: «GGZ SRL» → «GGZ», «EPPI S.R.L.» → «EPPI». */
export function siglaFornitore(nome: string): string {
  const parole = nome
    .toUpperCase()
    .replace(/S\.\s*R\.\s*L\.?/g, 'SRL')
    .replace(/S\.\s*P\.\s*A\.?/g, 'SPA')
    .replace(/[^A-Z0-9ÀÈÉÌÒÙ ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const utili = parole.filter(p => !FORME.has(p))
  const base = utili.length ? utili : parole
  if (!base.length) return ''
  let s = base[0]
  if (s.length < 3 && base[1]) s = `${s} ${base[1]}`
  return s.slice(0, 20)
}

const voce = (d: DocumentoBonifico) => `${d.acconto ? 'ACC ' : ''}${d.tipo === 'F24' ? '' : `${d.tipo} `}${d.numero}`.trim()

/** Causale del bonifico: sigla del fornitore e tutti i documenti per numero. */
export function causaleBonifico(fornitore: string, documenti: DocumentoBonifico[]): string {
  const sigla = siglaFornitore(fornitore)
  return [sigla, ...documenti.map(voce)].filter(Boolean).join(' ')
}

/** Documenti di un gruppo di righe: ogni fattura, e subito dopo la prima fattura che la
 *  usa ogni nota di credito, una volta sola con tutto il credito scalato nel pacchetto. */
function documentiDi(righe: RigaDistinta[]): DocumentoBonifico[] {
  const docs: DocumentoBonifico[] = []
  const note = new Map<string, DocumentoBonifico>()
  for (const r of righe) {
    if (r.fiscale) {
      docs.push({ tipo: 'F24', numero: r.numero, data: r.data, importo: r2(r.netto) })
      continue
    }
    const credito = r.note.reduce((s, n) => s + n.importo, 0)
    const acconto = r.tipo.startsWith('ACCONTO')
    docs.push({ tipo: 'SF', numero: r.numero, data: r.data, importo: r2(r.netto + credito), etichetta: r.tipo, acconto })
    for (const n of r.note) {
      const gia = note.get(n.ncId)
      if (gia) { gia.importo = r2(gia.importo - n.importo); continue }
      const d: DocumentoBonifico = { tipo: 'NC', numero: n.numero, data: n.data, importo: r2(-n.importo) }
      note.set(n.ncId, d)
      docs.push(d)
    }
  }
  return docs
}

/**
 * Divide le righe della distinta in bonifici. L'ordine delle righe decide l'ordine dei
 * bonifici: banca per banca, fornitore per fornitore nell'ordine in cui compaiono.
 */
export function componiBonifici(
  righe: RigaDistinta[],
  opzioni: { maxDocumenti?: number; maxCausale?: number } = {},
): Bonifico[] {
  const maxDoc = opzioni.maxDocumenti ?? MAX_DOCUMENTI_BONIFICO
  const maxCaus = opzioni.maxCausale ?? MAX_CAUSALE

  // Gruppi banca → fornitore, nell'ordine di comparsa.
  const ordineBanche: string[] = []
  const perBanca = new Map<string, Map<string, RigaDistinta[]>>()
  for (const r of righe) {
    if (!perBanca.has(r.bankId)) { perBanca.set(r.bankId, new Map()); ordineBanche.push(r.bankId) }
    // Le scadenze fiscali sono un versamento ciascuna: chiave propria.
    const chiave = r.fiscale ? `fiscale:${r.idx}` : r.fornitoreChiave
    const m = perBanca.get(r.bankId)!
    if (!m.has(chiave)) m.set(chiave, [])
    m.get(chiave)!.push(r)
  }

  const out: Bonifico[] = []
  let n = 0
  for (const bankId of ordineBanche) {
    for (const [chiave, gruppo] of perBanca.get(bankId)!) {
      // Unità indivisibili: fatture che si dividono una nota di credito.
      const padre = gruppo.map((_, i) => i)
      const trova = (i: number): number => (padre[i] === i ? i : (padre[i] = trova(padre[i])))
      const primaDellaNota = new Map<string, number>()
      gruppo.forEach((r, i) => {
        for (const nt of r.note) {
          const j = primaDellaNota.get(nt.ncId)
          if (j === undefined) primaDellaNota.set(nt.ncId, i)
          else padre[trova(i)] = trova(j)
        }
      })
      const unita = new Map<number, RigaDistinta[]>()
      gruppo.forEach((r, i) => {
        const k = trova(i)
        if (!unita.has(k)) unita.set(k, [])
        unita.get(k)!.push(r)
      })

      // Riempimento in ordine: un'unità entra nel pacchetto se ci stanno documenti e causale.
      const pacchetti: RigaDistinta[][] = []
      let corrente: RigaDistinta[] = []
      for (const u of unita.values()) {
        const prova = [...corrente, ...u]
        const docs = documentiDi(prova)
        const sta = docs.length <= maxDoc && causaleBonifico(gruppo[0].fornitore, docs).length <= maxCaus
        if (corrente.length && !sta) { pacchetti.push(corrente); corrente = [...u] }
        else corrente = prova
      }
      if (corrente.length) pacchetti.push(corrente)

      pacchetti.forEach((p, k) => {
        n += 1
        const documenti = documentiDi(p)
        out.push({
          n,
          bankId,
          fornitore: p[0].fornitore,
          fornitoreChiave: chiave,
          righe: p.map(r => r.idx),
          documenti,
          importo: r2(p.reduce((s, r) => s + r.netto, 0)),
          causale: causaleBonifico(p[0].fornitore, documenti),
          pacchetto: k + 1,
          pacchetti: pacchetti.length,
          fiscale: Boolean(p[0].fiscale),
        })
      })
    }
  }
  return out
}

// ───────────────────────────── testo della mail ─────────────────────────────

export interface DatiBeneficiario { piva?: string; iban?: string; metodo?: string; note?: string }

export interface BancaMail {
  nome: string
  iban: string
  saldoIniziale: number
  bonifici: Bonifico[]
}

const fmtData = (d: string | null) => {
  if (!d) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d
}

/** Riga documento allineata: descrizione a sinistra, importo a destra. */
export function rigaDocumento(d: DocumentoBonifico, fmt: (n: number) => string): string {
  const etichetta = d.tipo === 'SF' && d.etichetta && d.etichetta !== 'SALDO' ? ` · ${d.etichetta}` : ''
  const descr = `${d.tipo === 'F24' ? '' : `${d.tipo} `}${d.numero}${d.data ? ` del ${fmtData(d.data)}` : ''}${etichetta}`
  const importo = `${d.importo < 0 ? '−' : ''}${fmt(Math.abs(d.importo))} €`
  const larghezza = 56
  const spazi = Math.max(2, larghezza - descr.length - importo.length)
  return `   ${descr}${' '.repeat(spazi)}${importo}`
}

/** Oggetto e corpo della mail della distinta, impostati come lo Storico Distinte. */
export function testoMailDistinta(args: {
  dataStr: string
  banche: BancaMail[]
  beneficiario: (b: Bonifico) => DatiBeneficiario
  fmt: (n: number) => string
}): { subject: string; body: string } {
  const { dataStr, banche, beneficiario, fmt } = args
  const tutti = banche.flatMap(b => b.bonifici)
  const totale = tutti.reduce((s, b) => s + b.importo, 0)
  const fatture = tutti.reduce((s, b) => s + b.documenti.filter(d => d.tipo === 'SF').length, 0)
  const note = tutti.reduce((s, b) => s + b.documenti.filter(d => d.tipo === 'NC').length, 0)
  const versamenti = tutti.filter(b => b.fiscale).length

  const blocchi = banche.map(banca => {
    const tot = banca.bonifici.reduce((s, b) => s + b.importo, 0)
    const righe: string[] = [
      `═══ ${banca.nome} ═══`,
      `IBAN: ${banca.iban}`,
      `Saldo attuale: ${fmt(banca.saldoIniziale)} €`,
      '',
    ]
    for (const b of banca.bonifici) {
      const ben = beneficiario(b)
      const titolo = b.fiscale ? 'VERSAMENTO' : 'BONIFICO'
      righe.push(`${titolo} ${b.n} · ${b.fornitore}${ben.piva ? ` (P.IVA: ${ben.piva})` : ''}${b.pacchetti > 1 ? ` · pacchetto ${b.pacchetto} di ${b.pacchetti}` : ''}`)
      if (ben.iban) righe.push(`   IBAN beneficiario: ${ben.iban}`)
      if (ben.metodo) righe.push(`   Metodo: ${ben.metodo}`)
      for (const d of b.documenti) righe.push(rigaDocumento(d, fmt))
      righe.push(rigaDocumento({ tipo: 'F24', numero: `IMPORTO ${titolo}:`, data: null, importo: b.importo }, fmt))
      if (!b.fiscale) righe.push(`   Causale: ${b.causale}`)
      if (ben.note) righe.push(`   Note: ${ben.note}`)
      righe.push('')
    }
    righe.push(`  Totale banca: ${fmt(tot)} €  (${banca.bonifici.length} ${banca.bonifici.length === 1 ? 'pagamento' : 'pagamenti'})`)
    righe.push(`  Saldo residuo stimato: ${fmt(banca.saldoIniziale - tot)} €`)
    return righe.join('\n')
  })

  const conteggi = [
    `Bonifici da fare: ${tutti.length - versamenti}`,
    versamenti ? `Versamenti: ${versamenti}` : '',
    `Fatture: ${fatture}`,
    note ? `Note di credito scalate: ${note}` : '',
  ].filter(Boolean).join('  ·  ')

  const body =
    `Buongiorno,\n\ndi seguito la disposizione dei pagamenti fornitori da eseguire in data odierna (${dataStr}).\n` +
    `Ogni bonifico va fatto con l'importo e la causale indicati: la causale elenca le fatture e le note di credito che paga.\n\n` +
    blocchi.join('\n\n') +
    `\n\n${'─'.repeat(40)}\nTOTALE COMPLESSIVO: ${fmt(totale)} €\n${conteggi}\n\nCordiali saluti`
  return { subject: `Disposizione pagamenti fornitori - ${dataStr}`, body }
}

// ─────────────────────── lettura delle righe già salvate ───────────────────────

/**
 * Note di credito scritte nella nota di una disposizione salvata, nel formato del
 * gestionale: «al netto NC n.14247/01 del 10/07/2026 (8.133,74) e NC n.92 (67,22)».
 * Serve allo Storico per mostrare fattura lorda e note anche sulle distinte di prima.
 */
export function noteDallaNota(nota: string | null | undefined): { numero: string; data: string | null; importo: number }[] {
  if (!nota) return []
  const i = nota.indexOf('al netto ')
  if (i < 0) return []
  const out: { numero: string; data: string | null; importo: number }[] = []
  const re = /NC n\.(.+?)(?: del (\d{2}\/\d{2}\/\d{4}))? \(([\d.]+,\d{2})\)/g
  let m: RegExpExecArray | null
  const coda = nota.slice(i)
  while ((m = re.exec(coda))) {
    const importo = Number(m[3].replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(importo)) continue
    const data = m[2] ? `${m[2].slice(6)}-${m[2].slice(3, 5)}-${m[2].slice(0, 2)}` : null
    out.push({ numero: m[1].trim(), data, importo })
  }
  return out
}
