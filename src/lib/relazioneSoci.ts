// Relazione ai soci (Patrizio, 04/12/2026).
// I numeri per l'assemblea dei soci: crescita anno su anno e mese su mese, presenza geografica, persone,
// pezzi venduti, classifiche dei negozi e il risultato dell'anno (bilancio per l'anno chiuso, stima per
// quello in corso). Calcoli puri sui dati di public.cruscotto_direzione (481/482, già trasformati da
// costruisciCruscotto) e di public.relazione_soci (533).
//
// Regole:
// - i confronti da inizio anno usano lo stesso periodo dell'anno prima (per il mese in corso gli stessi
//   giorni, come la Dashboard); quelli MODA i mesi chiusi del report MODA in tutti e due gli anni;
// - la regione è quella del negozio, e se manca si ricava dalla provincia (niente da compilare a mano);
// - la stima del risultato segue lo schema del bilancio dell'anno prima, voce per voce, ed è sempre
//   dichiarata come stima (vedi stimaRisultato).

import { confrontoMese, fino, mesePieno, paritaInsieme, parita, somma, stimaChiusura, type Cruscotto, type Negozio } from './cruscotto'

/** Chi vede la relazione: Super Advisor e CEO (il profilo dell'amministratore). Lo stesso elenco è nella funzione SQL (533). */
export const RUOLI_RELAZIONE_SOCI = ['super_advisor', 'ceo']

export interface NegozioGeoRaw { id: string; citta: string | null; provincia: string | null; regione: string | null; mq: number | string | null }
export interface DatiRelazioneRaw {
  anno: number; oggi: string; riferimento: string
  negozi: NegozioGeoRaw[]
  pezzi: { o: string; y: number; m: number; pezzi: number }[]
  moda_anno: { y: number; vendite: number; costo: number }[]
  persone: { o: string | null; prima: number; ora: number }[]
  costi: { m: number; g: string; v: number }[]
  bilancio: { y: number; voce: string; v: number }[]
}

// ───────────── regioni ─────────────
const REGIONI: Record<string, string[]> = {
  'Piemonte': ['TO', 'VC', 'NO', 'CN', 'AT', 'AL', 'BI', 'VB'],
  "Valle d'Aosta": ['AO'],
  'Lombardia': ['VA', 'CO', 'SO', 'MI', 'BG', 'BS', 'PV', 'CR', 'MN', 'LC', 'LO', 'MB'],
  'Trentino-Alto Adige': ['BZ', 'TN'],
  'Veneto': ['VR', 'VI', 'BL', 'TV', 'VE', 'PD', 'RO'],
  'Friuli Venezia Giulia': ['UD', 'GO', 'TS', 'PN'],
  'Liguria': ['IM', 'SV', 'GE', 'SP'],
  'Emilia-Romagna': ['PC', 'PR', 'RE', 'MO', 'BO', 'FE', 'RA', 'FC', 'RN'],
  'Toscana': ['MS', 'LU', 'PT', 'FI', 'LI', 'PI', 'AR', 'SI', 'GR', 'PO'],
  'Umbria': ['PG', 'TR'],
  'Marche': ['PU', 'AN', 'MC', 'AP', 'FM'],
  'Lazio': ['VT', 'RI', 'RM', 'LT', 'FR'],
  'Abruzzo': ['AQ', 'TE', 'PE', 'CH'],
  'Molise': ['CB', 'IS'],
  'Campania': ['CE', 'BN', 'NA', 'AV', 'SA'],
  'Puglia': ['FG', 'BA', 'TA', 'BR', 'LE', 'BT'],
  'Basilicata': ['PZ', 'MT'],
  'Calabria': ['CS', 'CZ', 'RC', 'KR', 'VV'],
  'Sicilia': ['TP', 'PA', 'ME', 'AG', 'CL', 'EN', 'CT', 'RG', 'SR'],
  'Sardegna': ['SS', 'NU', 'CA', 'OR', 'SU', 'OT', 'OG', 'VS', 'CI'],
}
const PROVINCIA_REGIONE: Record<string, string> = Object.fromEntries(
  Object.entries(REGIONI).flatMap(([r, ps]) => ps.map(p => [p, r])),
)

/** Regione del negozio: quella scritta, altrimenti quella della provincia (sigla), altrimenti null. */
export function regioneDelNegozio(regione: string | null | undefined, provincia: string | null | undefined): string | null {
  const r = (regione || '').trim()
  if (r) return r
  const p = (provincia || '').trim().toUpperCase()
  return PROVINCIA_REGIONE[p] ?? null
}

// ───────────── modello ─────────────
export interface Coppia { ora: number; prima: number }
export const variazione = (c: Coppia): number | null => (c.prima > 0 ? (c.ora / c.prima - 1) * 100 : null)

export interface NegozioRelazione {
  id: string; nome: string; citta: string | null; regione: string | null; nuovo: boolean; chiuso: boolean
  ricavi: Coppia // da inizio anno, stesso periodo
  ricaviAnno0: number // anno prima intero
  stima: number // chiusura stimata dell'anno
  pezzi: Coppia; ingressi: Coppia; scontrini: Coppia // mesi MODA chiusi in tutti e due gli anni
  persone: Coppia // dipendenti in forza: alla data di riferimento e a fine anno prima
  crescitaParita: number | null
  mesiSenzaRicavi: number[] // mesi chiusi (1-12) senza ricavi caricati, che l'anno prima ne avevano
}

export interface RegioneRelazione {
  regione: string; negozi: string[]; negoziPrima: number
  ricavi: Coppia; pezzi: Coppia; ingressi: Coppia; scontrini: Coppia; persone: Coppia
}

export interface VoceConto { voce: string; prima: number | null; ora: number | null; nota?: string }
export interface StimaRisultato {
  ricavi: number
  merce: number; mercePrudente: number; mercePct: number; correzione: number | null
  voci: { nome: string; certo: number; resto: number; totale: number }[]
  ammortamenti: number; quotaAllestimenti: number; interessi: number; imposte: number
  risultato: number; risultatoPrudente: number
  meseConto: number
}

export interface Relazione {
  anno: number; oggi: string; riferimento: string
  meseUltimo: number; giornoUltimo: number; meseModa: number; meseParziale: boolean
  ricavi: Coppia; ricaviAnno0: number; stimaAnno: number
  negoziAperti: Coppia // negozi con ricavi nel periodo
  regioni: RegioneRelazione[]
  regioniNote: RegioneRelazione[]
  pezzi: Coppia; ingressi: Coppia; scontrini: Coppia
  persone: Coppia
  parita: number | null
  ricaviNuovi: number; negoziNuovi: string[]
  conversione: Coppia | null // scontrini su 100 ingressi
  scontrinoMedio: Coppia | null // ricavi netti / scontrini (senza IVA)
  pezziScontrino: Coppia | null
  prezzoPezzo: Coppia | null // ricavi netti / pezzi
  negozi: NegozioRelazione[]
  /** Negozi aperti con mesi chiusi senza ricavi caricati: quei mesi escono dal confronto da tutti e due i lati. */
  mesiSenzaRicavi: { nome: string; mesi: number[] }[]
  mesi: { ricavi: number[]; ricavi0: number[]; pezzi: number[]; pezzi0: number[] }
  bilancioPrima: Record<string, number> | null
  bilancioOra: Record<string, number> | null
  stima: StimaRisultato | null
}

const Z = () => Array(12).fill(0) as number[]
const coppia = (ora = 0, prima = 0): Coppia => ({ ora, prima })
const piu = (a: Coppia, b: Coppia): Coppia => ({ ora: a.ora + b.ora, prima: a.prima + b.prima })
const rapporto = (num: Coppia, den: Coppia, k = 1): Coppia | null =>
  num.ora > 0 && num.prima > 0 && den.ora > 0 && den.prima > 0 ? { ora: num.ora / den.ora * k, prima: num.prima / den.prima * k } : null

/**
 * Mesi chiusi senza ricavi caricati in un negozio aperto che l'anno prima, in quel mese, ne aveva
 * (per esempio un mese di incassi non ancora importato). Non sono un calo: sono un dato che manca.
 */
export function mesiSenzaRicavi(n: Negozio, c: Cruscotto): number[] {
  if (n.chiuso || !c.meseUltimo) return []
  const out: number[] = []
  for (let i = 0; i < c.meseUltimo - 1; i++) if (!(n.y1[i] > 0) && n.y0[i] > 0 && somma(n.y1) > 0) out.push(i + 1)
  return out
}

/** Ricavi da inizio anno e lo stesso periodo dell'anno prima (mese in corso: stessi giorni), senza i mesi che mancano. */
function ricaviPeriodo(n: Negozio, c: Cruscotto, mancanti: number[]): Coppia {
  if (!c.meseUltimo) return coppia()
  const ora = fino(n.y1, c.meseUltimo)
  const tolti = somma(mancanti.map(m => n.y0[m - 1]))
  const prima = fino(n.y0, c.meseUltimo - 1) - tolti + confrontoMese(n, c, c.meseUltimo).prima
  return { ora, prima }
}

function bilancioDi(raw: DatiRelazioneRaw, anno: number): Record<string, number> | null {
  const righe = (raw.bilancio || []).filter(b => b.y === anno)
  if (!righe.length) return null
  const out: Record<string, number> = {}
  for (const r of righe) out[r.voce] = Number(r.v) || 0
  return out
}

// gruppi di costo operativi della stima (v_costi_outlet_da_fatture); la merce viene da MODA,
// gli allestimenti sono un investimento e vanno negli ammortamenti
export const GRUPPI_STIMA: { g: string; nome: string }[] = [
  { g: 'personale', nome: 'Personale dipendente' },
  { g: 'amministratori', nome: 'Compenso amministratori' },
  { g: 'locazione', nome: 'Affitti' },
  { g: 'generali_amministrative', nome: 'Servizi e spese generali' },
  { g: 'commissioni_incasso', nome: 'Commissioni sugli incassi' },
  { g: 'spese_cassa', nome: 'Spese di cassa' },
  { g: 'oneri_diversi', nome: 'Oneri diversi' },
  { g: 'finanziarie', nome: 'Spese bancarie e finanziarie' },
  { g: 'senza_categoria', nome: 'Altre spese' },
  { g: 'senza_fornitore', nome: 'Altre spese' },
]
/** Anni in cui si ammortizzano gli allestimenti nella stima. */
export const ANNI_AMMORTAMENTO_ALLESTIMENTI = 5

/**
 * Stima del risultato dell'anno, sullo schema del bilancio dell'anno prima.
 * - Ricavi: la chiusura stimata dei negozi (stessa regola della Dashboard).
 * - Merce: ricavi stimati per l'incidenza del costo MODA dell'anno, corretta con lo scarto fra costo
 *   della merce del bilancio dell'anno prima (acquisti più variazione delle rimanenze, sui ricavi) e
 *   incidenza MODA dello stesso anno. La versione prudente non corregge.
 * - Costi operativi: quelli registrati da gennaio all'ultimo mese con le paghe; i mesi che mancano
 *   valgono la media degli ultimi tre mesi registrati.
 * - Ammortamenti e interessi come nel bilancio dell'anno prima, più gli allestimenti dell'anno
 *   divisi in ANNI_AMMORTAMENTO_ALLESTIMENTI anni. Imposte come l'anno prima.
 * Restituisce null se mancano le paghe o MODA dell'anno.
 */
export function stimaRisultato(args: {
  ricavi: number
  costi: { m: number; g: string; v: number }[]
  modaAnno: { vendite: number; costo: number } | null
  modaPrima: { vendite: number; costo: number } | null
  bilancioPrima: Record<string, number> | null
}): StimaRisultato | null {
  const { ricavi, costi, modaAnno, modaPrima, bilancioPrima } = args
  const meseConto = costi.filter(c => c.g === 'personale' && Number(c.v) !== 0).reduce((m, c) => Math.max(m, c.m), 0)
  if (!meseConto || !modaAnno || !(modaAnno.vendite > 0)) return null
  const mercePct = modaAnno.costo / modaAnno.vendite
  let correzione: number | null = null
  if (bilancioPrima && modaPrima && modaPrima.vendite > 0 && modaPrima.costo > 0 && (bilancioPrima.ricavi_vendite || 0) > 0) {
    const merceBil = (bilancioPrima.materie_prime || 0) + (bilancioPrima.variazione_rimanenze || 0)
    const k = (merceBil / bilancioPrima.ricavi_vendite) / (modaPrima.costo / modaPrima.vendite)
    if (k > 0) correzione = k
  }
  const mercePrudente = ricavi * mercePct
  const merce = mercePrudente * (correzione ?? 1)

  const perGruppo = new Map<string, number[]>()
  for (const c of costi) {
    if (c.m < 1 || c.m > 12) continue
    const a = perGruppo.get(c.g) || Z()
    a[c.m - 1] += Number(c.v) || 0
    perGruppo.set(c.g, a)
  }
  const nomi = new Map<string, { certo: number; resto: number }>()
  for (const { g, nome } of GRUPPI_STIMA) {
    const a = perGruppo.get(g)
    if (!a) continue
    const certo = fino(a, meseConto)
    const ultimi = a.slice(Math.max(0, meseConto - 3), meseConto)
    const media = ultimi.length ? somma(ultimi) / ultimi.length : 0
    const resto = media * (12 - meseConto)
    const x = nomi.get(nome) || { certo: 0, resto: 0 }
    nomi.set(nome, { certo: x.certo + certo, resto: x.resto + resto })
  }
  const voci = [...nomi.entries()].map(([nome, x]) => ({ nome, certo: x.certo, resto: x.resto, totale: x.certo + x.resto }))
    .filter(v => Math.abs(v.totale) > 0.5)
  const allestimenti = somma(perGruppo.get('allestimenti') || [])
  const quotaAllestimenti = allestimenti / ANNI_AMMORTAMENTO_ALLESTIMENTI
  const ammortamenti = (bilancioPrima?.totale_ammortamenti || 0) + quotaAllestimenti
  const interessi = (bilancioPrima?.oneri_finanziari || 0) - (bilancioPrima?.proventi_finanziari || 0)
  const imposte = bilancioPrima?.imposte || 0
  const operativi = somma(voci.map(v => v.totale))
  const sotto = operativi + ammortamenti + interessi + imposte
  return {
    ricavi, merce, mercePrudente, mercePct, correzione, voci, ammortamenti, quotaAllestimenti, interessi, imposte,
    risultato: ricavi - merce - sotto, risultatoPrudente: ricavi - mercePrudente - sotto, meseConto,
  }
}

export const REGIONE_NON_INDICATA = 'Regione non indicata'

/** Mettere insieme la relazione dai dati del cruscotto e di relazione_soci. */
export function costruisciRelazione(c: Cruscotto, raw: DatiRelazioneRaw): Relazione {
  const anno = c.anno, anno0 = anno - 1
  const geo = new Map((raw.negozi || []).map(g => [g.id, g]))
  const meseModa = c.meseModa
  // pezzi per negozio e mese
  const pezziDi = (id: string, y: number) => { const a = Z(); for (const p of raw.pezzi || []) if (p.o === id && p.y === y && p.m >= 1 && p.m <= 12) a[p.m - 1] += Number(p.pezzi) || 0; return a }
  const persone = new Map<string, Coppia>()
  for (const p of raw.persone || []) if (p.o) persone.set(p.o, { ora: Number(p.ora) || 0, prima: Number(p.prima) || 0 })
  const mp = mesePieno(c)

  const negozi: NegozioRelazione[] = c.negozi.map(n => {
    const g = geo.get(n.id)
    const p1 = pezziDi(n.id, anno), p0 = pezziDi(n.id, anno0)
    // MODA: solo i mesi chiusi in tutti e due gli anni (gennaio-meseModa)
    let ing = coppia(), sco = coppia()
    for (let i = 0; i < meseModa; i++) {
      const a = n.modaMesi1[i], b = n.modaMesi0[i]
      if (a) { ing.ora += a.ingressi; sco.ora += a.scontrini }
      if (b) { ing.prima += b.ingressi; sco.prima += b.scontrini }
    }
    const par = parita(n, mp)
    const mancanti = mesiSenzaRicavi(n, c)
    // la stima conta i mesi che mancano come l'anno prima, con la crescita a parità del negozio
    const stimaMancanti = somma(mancanti.map(m => n.y0[m - 1])) * (par ? 1 + par.pct / 100 : 1)
    return {
      id: n.id, nome: n.nome, citta: g?.citta ?? null, regione: regioneDelNegozio(g?.regione, g?.provincia),
      nuovo: somma(n.y0) === 0, chiuso: n.chiuso,
      ricavi: ricaviPeriodo(n, c, mancanti), ricaviAnno0: somma(n.y0), stima: stimaChiusura(n, c) + stimaMancanti,
      pezzi: { ora: fino(p1, meseModa), prima: fino(p0, meseModa) }, ingressi: ing, scontrini: sco,
      persone: persone.get(n.id) ?? coppia(), crescitaParita: par ? par.pct : null, mesiSenzaRicavi: mancanti,
    }
  })

  // persone della sede e di chi non ha un negozio: contano nel totale e nella regione della sede
  const idVendita = new Set(c.negozi.map(n => n.id))
  const altrePersone = (raw.persone || []).filter(p => !p.o || !idVendita.has(p.o))
  const personeAltrove = altrePersone.reduce((s, p) => piu(s, { ora: Number(p.ora) || 0, prima: Number(p.prima) || 0 }), coppia())

  // regioni
  const perRegione = new Map<string, RegioneRelazione>()
  const regioneDi = (r: string | null) => {
    const k = r || REGIONE_NON_INDICATA
    let x = perRegione.get(k)
    if (!x) { x = { regione: k, negozi: [], negoziPrima: 0, ricavi: coppia(), pezzi: coppia(), ingressi: coppia(), scontrini: coppia(), persone: coppia() }; perRegione.set(k, x) }
    return x
  }
  for (const n of negozi) {
    if (n.ricavi.ora <= 0 && n.ricavi.prima <= 0 && n.persone.ora <= 0 && n.persone.prima <= 0) continue
    const r = regioneDi(n.regione)
    if (n.ricavi.ora > 0) r.negozi.push(n.nome)
    if (n.ricavi.prima > 0) r.negoziPrima += 1
    r.ricavi = piu(r.ricavi, n.ricavi); r.pezzi = piu(r.pezzi, n.pezzi); r.ingressi = piu(r.ingressi, n.ingressi)
    r.scontrini = piu(r.scontrini, n.scontrini); r.persone = piu(r.persone, n.persone)
  }
  for (const p of altrePersone) {
    const g = p.o ? geo.get(p.o) : undefined
    const reg = regioneDelNegozio(g?.regione, g?.provincia)
    if (!reg) continue // senza negozio: contano nel totale, non in una regione
    const r = regioneDi(reg)
    r.persone = piu(r.persone, { ora: Number(p.ora) || 0, prima: Number(p.prima) || 0 })
  }
  const regioni = [...perRegione.values()].sort((a, b) => b.ricavi.ora - a.ricavi.ora)
  // le regioni vere, senza la riga «Regione non indicata»: per i conteggi e le frasi
  const regioniNote = regioni.filter(x => x.regione !== REGIONE_NON_INDICATA)

  const tot = (f: (n: NegozioRelazione) => Coppia) => negozi.reduce((s, n) => piu(s, f(n)), coppia())
  const ricavi = tot(n => n.ricavi), pezzi = tot(n => n.pezzi), ingressi = tot(n => n.ingressi), scontrini = tot(n => n.scontrini)
  const personeTot = piu(tot(n => n.persone), personeAltrove)

  // ricavi, pezzi e scontrini nei mesi MODA per scontrino medio e prezzo al pezzo: un mese senza ricavi
  // caricati esce da tutti e tre e da tutti e due gli anni, altrimenti gli indici calano per finta
  let ricaviModa = coppia(), pezziModa = coppia(), scontriniModa = coppia()
  c.negozi.forEach((n, k) => {
    const fuori = new Set(negozi[k].mesiSenzaRicavi)
    const p1 = pezziDi(n.id, anno), p0 = pezziDi(n.id, anno0)
    for (let i = 0; i < meseModa; i++) {
      if (fuori.has(i + 1)) continue
      ricaviModa = piu(ricaviModa, { ora: n.y1[i] || 0, prima: n.y0[i] || 0 })
      pezziModa = piu(pezziModa, { ora: p1[i], prima: p0[i] })
      scontriniModa = piu(scontriniModa, { ora: n.modaMesi1[i]?.scontrini || 0, prima: n.modaMesi0[i]?.scontrini || 0 })
    }
  })

  const nuovi = negozi.filter(n => n.nuovo && n.ricavi.ora > 0)
  const mesi = { ricavi: Z(), ricavi0: Z(), pezzi: Z(), pezzi0: Z() }
  c.negozi.forEach(n => {
    n.y1.forEach((v, i) => (mesi.ricavi[i] += v)); n.y0.forEach((v, i) => (mesi.ricavi0[i] += v))
    pezziDi(n.id, anno).forEach((v, i) => (mesi.pezzi[i] += v)); pezziDi(n.id, anno0).forEach((v, i) => (mesi.pezzi0[i] += v))
  })

  const bilancioPrima = bilancioDi(raw, anno0), bilancioOra = bilancioDi(raw, anno)
  const stimaAnno = somma(negozi.map(n => n.stima))
  const modaAnno = (raw.moda_anno || []).find(m => m.y === anno) ?? null
  const modaPrima = (raw.moda_anno || []).find(m => m.y === anno0) ?? null
  const stima = bilancioOra ? null : stimaRisultato({
    ricavi: stimaAnno, costi: raw.costi || [],
    modaAnno: modaAnno ? { vendite: Number(modaAnno.vendite) || 0, costo: Number(modaAnno.costo) || 0 } : null,
    modaPrima: modaPrima ? { vendite: Number(modaPrima.vendite) || 0, costo: Number(modaPrima.costo) || 0 } : null,
    bilancioPrima,
  })

  return {
    anno, oggi: raw.oggi || c.oggi, riferimento: raw.riferimento,
    meseUltimo: c.meseUltimo, giornoUltimo: c.giornoUltimo, meseModa, meseParziale: c.meseParziale,
    ricavi, ricaviAnno0: somma(negozi.map(n => n.ricaviAnno0)), stimaAnno,
    negoziAperti: { ora: negozi.filter(n => n.ricavi.ora > 0).length, prima: negozi.filter(n => n.ricavi.prima > 0).length },
    regioni, regioniNote, pezzi, ingressi, scontrini, persone: personeTot,
    parita: paritaInsieme(c.negozi.filter(n => !n.chiuso), mp),
    ricaviNuovi: somma(nuovi.map(n => n.ricavi.ora)), negoziNuovi: nuovi.map(n => n.nome),
    conversione: rapporto(scontrini, ingressi, 100),
    scontrinoMedio: rapporto(ricaviModa, scontriniModa),
    pezziScontrino: rapporto(pezzi, scontrini),
    prezzoPezzo: rapporto(ricaviModa, pezziModa),
    negozi, mesiSenzaRicavi: negozi.filter(n => n.mesiSenzaRicavi.length).map(n => ({ nome: n.nome, mesi: n.mesiSenzaRicavi })),
    mesi, bilancioPrima, bilancioOra, stima,
  }
}

/** Risultato «a parità di resa»: con la stessa percentuale di utile o perdita dell'anno prima sui ricavi di quest'anno. */
export function risultatoStessaResa(bilancioPrima: Record<string, number> | null, ricaviOra: number): { pct: number; atteso: number } | null {
  if (!bilancioPrima || !(bilancioPrima.ricavi_vendite > 0) || bilancioPrima.utile_netto == null) return null
  const pct = bilancioPrima.utile_netto / bilancioPrima.ricavi_vendite
  return { pct: pct * 100, atteso: ricaviOra * pct }
}

/** Punto di pareggio: ricavi che coprono i costi fissi con il margine sulla merce della stima. */
export function puntoPareggio(s: StimaRisultato): number | null {
  if (!(s.ricavi > 0)) return null
  const margine = 1 - s.merce / s.ricavi
  if (margine <= 0) return null
  const fissi = somma(s.voci.map(v => v.totale)) + s.ammortamenti + s.interessi
  return fissi / margine
}

// ───────────── frasi per l'assemblea ─────────────
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const euro = (v: number) => nf0.format(Math.round(v)) + ' €'
const MESI_LUNGHI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

/** Periodo leggibile: «dal 1 gennaio al 3 dicembre», «gennaio-novembre». */
export const periodoRicavi = (r: Relazione) => r.meseUltimo ? `dal 1 gennaio al ${r.giornoUltimo} ${MESI_LUNGHI[r.meseUltimo - 1]}` : ''
/** Per le frasi: «fra gennaio e novembre», «a gennaio». */
export const periodoModaFrase = (r: Relazione) => r.meseModa ? (r.meseModa === 1 ? 'a gennaio' : `fra gennaio e ${MESI_LUNGHI[r.meseModa - 1]}`) : ''
export const periodoModa = (r: Relazione) => r.meseModa ? (r.meseModa === 1 ? 'gennaio' : `gennaio-${MESI_LUNGHI[r.meseModa - 1]}`) : ''

/**
 * Frasi pronte, scritte dai numeri. Ogni frase nasce da un dato della pagina; si scrivono solo i
 * confronti in cui l'azienda migliora, oppure fatti senza confronto (dove siamo, chi vende di più).
 * I numeri peggiori restano visibili nelle tabelle: le frasi non li nascondono, non li raccontano.
 */
export function frasiAssemblea(r: Relazione): string[] {
  const out: string[] = []
  const v = (c: Coppia) => variazione(c)
  const vr = v(r.ricavi)
  if (vr != null && vr > 0) out.push(`${periodoRicavi(r).replace(/^d/, 'D')} abbiamo incassato ${euro(r.ricavi.ora)}, il ${nf1.format(vr)}% in più dello stesso periodo dell'anno prima (${euro(r.ricavi.prima)}).`)
  if (r.negoziAperti.ora > r.negoziAperti.prima) out.push(`Siamo passati da ${r.negoziAperti.prima} a ${r.negoziAperti.ora} negozi${r.regioniNote.length > 1 ? `, in ${r.regioniNote.length} regioni: ${r.regioniNote.map(x => x.regione).join(', ')}` : ''}.`)
  else if (r.regioniNote.length > 1) out.push(`Siamo presenti con ${r.negoziAperti.ora} negozi in ${r.regioniNote.length} regioni: ${r.regioniNote.map(x => x.regione).join(', ')}.`)
  const vp = v(r.pezzi)
  const pf = periodoModaFrase(r)
  if (vp != null && vp > 0) out.push(`${pf.charAt(0).toUpperCase() + pf.slice(1)} abbiamo venduto ${nf0.format(r.pezzi.ora)} capi, contro ${nf0.format(r.pezzi.prima)} negli stessi mesi dell'anno prima (+${nf1.format(vp)}%).`)
  const vi = v(r.ingressi)
  if (vi != null && vi > 0) out.push(`Sono entrate nei nostri negozi ${nf0.format(r.ingressi.ora)} persone e ${nf0.format(r.scontrini.ora)} hanno comprato (${pf}).`)
  if (r.persone.ora > r.persone.prima && r.persone.prima > 0) out.push(`Lavorano con noi ${r.persone.ora} persone, erano ${r.persone.prima} a fine ${r.anno - 1}.`)
  if (r.parita != null && r.parita > 0) out.push(`Anche i negozi che c'erano già crescono: +${nf1.format(r.parita)}% a parità di negozi e di mesi.`)
  if (r.ricaviNuovi > 0 && r.negoziNuovi.length) out.push(`I negozi aperti nel ${r.anno} (${r.negoziNuovi.join(', ')}) hanno portato ${euro(r.ricaviNuovi)}.`)
  if (r.conversione && r.conversione.ora > r.conversione.prima) out.push(`Su 100 persone che entrano, ${nf1.format(r.conversione.ora)} comprano: l'anno prima erano ${nf1.format(r.conversione.prima)}.`)
  const top = [...r.negozi].filter(n => n.pezzi.ora > 0).sort((a, b) => b.pezzi.ora - a.pezzi.ora)[0]
  if (top) out.push(`Il negozio che vende più capi è ${top.nome}, con ${nf0.format(top.pezzi.ora)} capi ${pf}.`)
  const s = r.stima, bp = r.bilancioPrima
  if (s && bp) {
    const resa = risultatoStessaResa(bp, s.ricavi)
    if (resa && resa.atteso < 0 && s.risultato > resa.atteso) out.push(`Con la stessa resa dell'anno prima, ricavi stimati per ${euro(s.ricavi)} avrebbero portato una perdita di ${euro(-resa.atteso)}; la stima è ${s.risultato >= 0 ? `un utile di ${euro(s.risultato)}` : `una perdita di ${euro(-s.risultato)}`}.`)
    else if (s.risultato > (bp.utile_netto || 0)) out.push(`La stima del risultato ${r.anno} è ${s.risultato >= 0 ? `un utile di ${euro(s.risultato)}` : `una perdita di ${euro(-s.risultato)}`}, contro ${(bp.utile_netto || 0) >= 0 ? `un utile di ${euro(bp.utile_netto || 0)}` : `una perdita di ${euro(-(bp.utile_netto || 0))}`} del bilancio ${r.anno - 1}.`)
  }
  return out
}
