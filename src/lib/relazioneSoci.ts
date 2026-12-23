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

import { confrontoMese, contoNegozio, fino, mesePieno, paritaInsieme, parita, somma, stimaChiusura, type Cruscotto, type Negozio } from './cruscotto'
import type { AnnoProiettato } from './annoProiettato'
import type { CorrezioneMerce } from './costoMerce'
import { confrontoNegozi, type ConfrontoNegozio, type ContoSpiegato } from './risultatoSpiegato'

/** Chi vede la relazione: Super Advisor, CEO (il profilo dell'amministratore) e contabile (dal 17/12/2026). Lo stesso elenco è nella funzione SQL (533, 580). */
export const RUOLI_RELAZIONE_SOCI = ['super_advisor', 'ceo', 'contabile']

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
/**
 * L'anno prima rifatto «dai numeri»: il bilancio con la merce al costo dei report MODA al posto di
 * acquisti più variazione delle rimanenze. Patrizio (04/12/2026): «non devi guardare il bilancio ma i
 * numeri, non quello che è stato poi sistemato». La sistemazione di fine anno è soprattutto la
 * valutazione del magazzino: qui resta fuori, così i due anni si confrontano con lo stesso metro.
 */
export interface AnnoPrimaNumeri {
  ricavi: number
  merce: number; mercePct: number
  risultato: number
  bilancio: number // utile o perdita del bilancio depositato
  merceBilancio: number // acquisti più variazione delle rimanenze
}
export interface StimaRisultato {
  ricavi: number
  merce: number; mercePct: number
  voci: { nome: string; certo: number; resto: number; totale: number }[]
  ammortamenti: number; allestimenti: number; imposte: number
  risultato: number
  meseConto: number
  prima: AnnoPrimaNumeri | null
}

/** Il conto da inizio anno all'ultimo mese con le paghe, come il «conto a scalare» della Dashboard. */
export interface ContoAdOggi {
  mese: number
  ricavi: number; merce: number; personale: number; affitto: number; spese: number
  risultato: number // prima di allestimenti, ammortamenti e imposte
  allestimenti: number
}

export interface Relazione {
  /** dal risultato della contabilità, a passi (risultatoSpiegato.ts); lo mette la pagina, vale anche per il PDF */
  contoSpiegato?: ContoSpiegato | null
  /** i negozi aperti in tutti e due gli anni contro l'anno prima, da chi perde di più */
  confrontoNegozi: ConfrontoNegozio[]
  avvisoMerce?: string | null // sconti non letti: va scritto anche nel PDF
  correzioneMerce?: CorrezioneMerce | null // sconti del fornitore tolti dal costo MODA (costoMerce.ts)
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
  /** mesi (1-12) in cui almeno un negozio non ha ancora gli incassi: nel mese per mese si scrive «da caricare» */
  mesiDaCaricare: number[]
  mesi: { ricavi: number[]; ricavi0: number[]; pezzi: number[]; pezzi0: number[] }
  bilancioPrima: Record<string, number> | null
  bilancioOra: Record<string, number> | null
  stima: StimaRisultato | null
  adOggi: ContoAdOggi | null
  /** il conto di ogni negozio nell'anno e il margine sulla merce contro l'anno prima */
  contoNegozi: ContoNegozi | null
  /** schede dei negozi, anno su anno, con i costi dell'anno prima stimati in proporzione */
  schedeNegozi: SchedeNegozi | null
  /** negozi chiusi prima dell'anno: fuori da tutti i confronti, si nominano e basta */
  negoziChiusiPrima: { nome: string; ricaviAnno0: number; /** stesso periodo di `ricavi` */ ricaviPeriodo0: number }[]
  /** l'anno prima «dai numeri» (merce MODA), anche quando la stima dalle fatture non si può fare */
  primaNumeri: AnnoPrimaNumeri | null
  /**
   * Il risultato dell'anno come l'«Anno proiettato» di Budget & Controllo (vista «Tutti»), letto a ogni
   * apertura: è il numero che conta (Patrizio, 09/12/2026). null se il Confronto non ha centri.
   */
  proiezione: AnnoProiettato | null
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
// gli allestimenti hanno una voce loro, tutti nell'anno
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

/** L'anno prima dai numeri: bilancio con la merce al costo MODA. Null senza bilancio o senza MODA. */
export function annoPrimaDaiNumeri(bilancioPrima: Record<string, number> | null, modaPrima: { vendite: number; costo: number } | null): AnnoPrimaNumeri | null {
  if (!bilancioPrima || bilancioPrima.utile_netto == null || !((bilancioPrima.ricavi_vendite || 0) > 0)) return null
  if (!modaPrima || !(modaPrima.vendite > 0) || !(modaPrima.costo > 0)) return null
  const ricavi = bilancioPrima.ricavi_vendite
  const mercePct = modaPrima.costo / modaPrima.vendite
  const merce = ricavi * mercePct
  const merceBilancio = (bilancioPrima.materie_prime || 0) + (bilancioPrima.variazione_rimanenze || 0)
  return { ricavi, merce, mercePct, merceBilancio, bilancio: bilancioPrima.utile_netto, risultato: bilancioPrima.utile_netto + merceBilancio - merce }
}

/**
 * Stima del risultato dell'anno dai numeri del gestionale, con lo stesso metro dell'anno prima.
 * - Ricavi: la chiusura stimata dei negozi (stessa regola della Dashboard).
 * - Merce: ricavi stimati per il costo della merce sul venduto dei report MODA dell'anno, senza
 *   correzioni prese dal bilancio.
 * - Costi: quelli registrati (fatture, paghe, spese di cassa) da gennaio all'ultimo mese con le paghe;
 *   i mesi che mancano valgono la media degli ultimi tre mesi registrati. Gli interessi sono già fra
 *   le spese finanziarie delle fatture.
 * - Allestimenti e lavori dei negozi: tutti nell'anno in cui si pagano (Patrizio, 04/12/2026), quelli
 *   registrati, senza stimarne altri. Ammortamenti dei beni già in uso e imposte come l'anno prima.
 * Restituisce null se mancano le paghe o MODA dell'anno.
 */
export function stimaRisultato(args: {
  ricavi: number
  costi: { m: number; g: string; v: number }[]
  modaAnno: { vendite: number; costo: number } | null
  modaPrima: { vendite: number; costo: number } | null
  bilancioPrima: Record<string, number> | null
  /** Affitti di competenza mese per mese (cruscotto: il trimestre anticipato è spalmato sui suoi mesi). */
  affittiCompetenza?: number[]
}): StimaRisultato | null {
  const { ricavi, costi, modaAnno, modaPrima, bilancioPrima, affittiCompetenza } = args
  const meseConto = costi.filter(c => c.g === 'personale' && Number(c.v) !== 0).reduce((m, c) => Math.max(m, c.m), 0)
  if (!meseConto || !modaAnno || !(modaAnno.vendite > 0)) return null
  const mercePct = modaAnno.costo / modaAnno.vendite
  const merce = ricavi * mercePct

  const perGruppo = new Map<string, number[]>()
  for (const c of costi) {
    if (c.m < 1 || c.m > 12) continue
    const a = perGruppo.get(c.g) || Z()
    a[c.m - 1] += Number(c.v) || 0
    perGruppo.set(c.g, a)
  }
  // affitti per competenza: la fattura del trimestre pagato in anticipo copre già i mesi dopo, che
  // quindi non si stimano di nuovo (prima della correzione del 04/12/2026 si contavano due volte)
  if (affittiCompetenza && affittiCompetenza.length === 12) perGruppo.set('locazione', affittiCompetenza.slice())
  const nomi = new Map<string, { certo: number; resto: number }>()
  for (const { g, nome } of GRUPPI_STIMA) {
    const a = perGruppo.get(g)
    if (!a) continue
    const certo = fino(a, meseConto)
    const ultimi = a.slice(Math.max(0, meseConto - 3), meseConto)
    const media = ultimi.length ? somma(ultimi) / ultimi.length : 0
    const resto = g === 'locazione' && affittiCompetenza
      ? a.slice(meseConto).reduce((t, v) => t + (v > 0 ? v : media), 0)
      : media * (12 - meseConto)
    const x = nomi.get(nome) || { certo: 0, resto: 0 }
    nomi.set(nome, { certo: x.certo + certo, resto: x.resto + resto })
  }
  const voci = [...nomi.entries()].map(([nome, x]) => ({ nome, certo: x.certo, resto: x.resto, totale: x.certo + x.resto }))
    .filter(v => Math.abs(v.totale) > 0.5)
  const allestimenti = somma(perGruppo.get('allestimenti') || [])
  if (Math.abs(allestimenti) > 0.5) voci.push({ nome: "Allestimenti e lavori dei negozi, tutti nell'anno", certo: allestimenti, resto: 0, totale: allestimenti })
  const ammortamenti = bilancioPrima?.totale_ammortamenti || 0
  const imposte = bilancioPrima?.imposte || 0
  const sotto = somma(voci.map(v => v.totale)) + ammortamenti + imposte
  return {
    ricavi, merce, mercePct, voci, ammortamenti, allestimenti, imposte,
    risultato: ricavi - merce - sotto, meseConto, prima: annoPrimaDaiNumeri(bilancioPrima, modaPrima),
  }
}

export const REGIONE_NON_INDICATA = 'Regione non indicata'

/** Conto da inizio anno, stesso calcolo della Dashboard (negozi con MODA per ricavi e merce, più la sede). */
export function contoAdOggi(c: Cruscotto): ContoAdOggi | null {
  const M = c.meseConto
  if (!M) return null
  const T = { ricavi: 0, merce: 0, personale: 0, affitto: 0, spese: 0, allestimenti: 0 }
  for (const n of c.negozi) {
    const k = contoNegozio(n, c)
    if (!(k.ricavi || k.affitto || k.allestimenti)) continue // come la Dashboard
    if (k.merce != null) { T.ricavi += k.ricavi; T.merce += k.merce }
    T.personale += k.personale; T.affitto += k.affitto; T.spese += k.spese; T.allestimenti += k.allestimenti
  }
  if (c.sede) { T.personale += fino(c.sede.personale, M); T.affitto += fino(c.sede.affitto, M); T.spese += fino(c.sede.spese, M); T.allestimenti += fino(c.sede.allestimenti, M) }
  if (!(T.ricavi > 0)) return null
  return { mese: M, ...T, risultato: T.ricavi - T.merce - T.personale - T.affitto - T.spese }
}

/**
 * Negozio per negozio (Patrizio, 15/12/2026: «vorrei vedere anche le performance del singolo outlet in
 * termine di costi e ricavi»). Il conto è quello della Dashboard (contoNegozio), da gennaio all'ultimo
 * mese con le paghe. Il confronto con l'anno prima si ferma a ricavi e margine sulla merce, perché dei
 * costi dell'anno prima negozio per negozio non ci sono paghe né fatture (solo il bilancio, per l'azienda).
 */
export interface RigaContoNegozio {
  nome: string; nuovo: boolean
  ricavi: number; merce: number | null; personale: number; affitto: number; spese: number; allestimenti: number
  lascia: number | null
  mesiConto: number // mesi con ricavi nel periodo del conto
  confronto: {
    mesi: Coppia // mesi con ricavi, gennaio-meseModa, senza i mesi che mancano
    ricavi: Coppia
    mercePct: { ora: number | null; prima: number | null } // costo MODA su vendite MODA
    margine: { ora: number | null; prima: number | null } // ricavi meno merce al costo MODA
  }
}
export interface ContoNegozi {
  meseConto: number; meseModa: number
  /** righe del conto: stessa regola di contoAdOggi (ricavi, affitto o allestimenti nel periodo), chiusi compresi */
  righe: RigaContoNegozio[]
  /** righe del confronto con l'anno prima: negozi aperti con ricavi in uno dei due anni */
  confronto: RigaContoNegozio[]
  /** somma dei negozi come contoAdOggi: ricavi e merce solo dove c'è il costo MODA */
  totale: { ricavi: number; merce: number; personale: number; affitto: number; spese: number; allestimenti: number; lascia: number }
  sede: { personale: number; affitto: number; spese: number; allestimenti: number } | null
}

export function contoNegozi(c: Cruscotto, negozi: NegozioRelazione[]): ContoNegozi | null {
  const M = c.meseConto, MM = c.meseModa
  if (!M) return null
  const tutte: (RigaContoNegozio & { nelConto: boolean; chiuso: boolean })[] = []
  c.negozi.forEach((n, k) => {
    const conto = contoNegozio(n, c)
    const fuori = new Set(negozi[k]?.mesiSenzaRicavi || [])
    const mesi = Array.from({ length: MM }, (_, i) => i).filter(i => !fuori.has(i + 1))
    const ricavi = { ora: somma(mesi.map(i => n.y1[i])), prima: somma(mesi.map(i => n.y0[i])) }
    const pct = (m: typeof n.moda1) => (m && m.vendite > 0 ? m.costo / m.vendite : null)
    const p1 = pct(n.moda1), p0 = pct(n.moda0)
    tutte.push({
      nome: n.nome, nuovo: !!negozi[k]?.nuovo, ...conto,
      mesiConto: n.y1.slice(0, M).filter(v => v > 0).length,
      confronto: {
        mesi: { ora: mesi.filter(i => n.y1[i] > 0).length, prima: mesi.filter(i => n.y0[i] > 0).length },
        ricavi,
        mercePct: { ora: p1, prima: p0 },
        margine: { ora: p1 != null && ricavi.ora > 0 ? ricavi.ora * (1 - p1) : null, prima: p0 != null && ricavi.prima > 0 ? ricavi.prima * (1 - p0) : null },
      },
      nelConto: !!(conto.ricavi || conto.affitto || conto.allestimenti), // come contoAdOggi
      chiuso: n.chiuso,
    })
  })
  const righe = tutte.filter(x => x.nelConto)
  if (!righe.length) return null
  righe.sort((a, b) => (b.lascia ?? -Infinity) - (a.lascia ?? -Infinity) || b.ricavi - a.ricavi)
  const T = { ricavi: 0, merce: 0, personale: 0, affitto: 0, spese: 0, allestimenti: 0 }
  for (const x of righe) {
    if (x.merce != null) { T.ricavi += x.ricavi; T.merce += x.merce }
    T.personale += x.personale; T.affitto += x.affitto; T.spese += x.spese; T.allestimenti += x.allestimenti
  }
  const totale = { ...T, lascia: T.ricavi - T.merce - T.personale - T.affitto - T.spese }
  const confronto = tutte.filter(x => !x.chiuso && (x.confronto.ricavi.ora > 0 || x.confronto.ricavi.prima > 0))
    .sort((a, b) => b.confronto.ricavi.ora - a.confronto.ricavi.ora)
  const sede = c.sede ? { personale: fino(c.sede.personale, M), affitto: fino(c.sede.affitto, M), spese: fino(c.sede.spese, M), allestimenti: fino(c.sede.allestimenti, M) } : null
  return { meseConto: M, meseModa: MM, righe, confronto, totale, sede }
}

/**
 * Negozi chiusi prima dell'anno (Patrizio, 22/12/2026, Pietrasanta: «ha chiuso a marzo 2025, quindi non
 * puoi né dare + né dare -»): nessun ricavo e nessun costo quest'anno, incassi solo l'anno prima. Nel
 * confronto fra i due anni non entrano, né in più né in meno. Un negozio chiuso che ha ancora costi
 * quest'anno resta: quei costi sono veri.
 */
export function chiusiPrimaDellAnno(c: Cruscotto): Negozio[] {
  return c.negozi.filter(n => n.chiuso && somma(n.y0) > 0
    && [n.y1, n.personale, n.affitto, n.spese, n.allestimenti].every(a => a.every(v => !v)))
}

/**
 * Schede dei negozi, anno su anno (Patrizio, 15/12/2026: «nel 2025 Barberino ad oggi ricavava X …
 * dal punto di vista di perdita la simulazione è la stessa, quindi sarà tutta una questione di
 * proporzione»). Stessi mesi nei due anni (gennaio-meseConto). Quest'anno il conto è quello vero
 * (contoNegozi). L'anno prima ricavi e merce MODA sono veri, i costi del negozio no: per negozio non ci
 * sono paghe né fatture, c'è solo il bilancio dell'azienda. Quei costi (personale, servizi, godimento
 * beni di terzi, oneri diversi, per i mesi del periodo) si dividono in proporzione a quanto costa ogni
 * negozio al mese quest'anno per i mesi in cui era aperto l'anno prima, sede compresa; la sede poi si
 * ripartisce sui ricavi. Così la somma delle schede torna al conto dell'azienda dell'anno prima.
 */
export interface SchedaNegozio {
  nome: string
  mesi: Coppia
  ricavi: Coppia
  mediaMese: { ora: number | null; prima: number | null }
  mercePct: { ora: number | null; prima: number | null } // merce al costo MODA sui ricavi
  merce: { ora: number | null; prima: number | null }
  costi: Coppia // personale, affitto e spese del negozio; l'anno prima è stimato
  sede: Coppia // quota della sede sui ricavi
  risultato: { ora: number | null; prima: number | null } // dopo la sede, prima di allestimenti e ammortamenti
  /** allestimenti del negozio nel periodo (quest'anno; l'anno prima sono negli ammortamenti del bilancio) */
  allestimenti: number
  /** quota delle imposte dell'anno, divisa sui ricavi (positiva = costo); null senza risultato dell'anno */
  imposte: { ora: number | null; prima: number | null }
  /** quota dei costi generali e del resto dell'anno, divisa sui ricavi; null senza risultato dell'anno */
  generali: { ora: number | null; prima: number | null }
  /** risultato nel conto dell'anno: sommati, i negozi danno il risultato dell'azienda */
  finale: { ora: number | null; prima: number | null }
}
/**
 * Dalle schede al risultato dell'anno (Patrizio, 15/12/2026: «se sommo i numeri rossi perché non mi
 * viene quel numero? … se fanno parte dei costi generali andranno spalmati in proporzione a ogni
 * singolo outlet»). Quest'anno il risultato è l'anno proiettato di Budget & Controllo (o la stima),
 * l'anno prima quello «dai numeri». La differenza fra la somma delle schede e quel risultato, tolti gli
 * allestimenti che hanno un negozio, si divide sui ricavi: allestimenti della sede, ammortamenti,
 * interessi, imposte e mesi che mancano alla fine dell'anno.
 */
export interface ChiusuraSchede {
  risultato: number
  /** imposte dell'anno, divise sui negozi (positive = costo) */
  imposte: number
  /** costi generali e resto dell'anno divisi sui negozi, imposte escluse (negativo = costo) */
  generali: number
  allestimenti: number
}
export interface SchedeNegozi {
  meseConto: number
  schede: SchedaNegozio[]
  totale: { ricavi: Coppia; risultato: Coppia }
  /** costi dell'anno prima dal bilancio, per i mesi del periodo */
  costiPrima: number
  /** il conto dell'anno prima è stimato in proporzione: false senza bilancio dell'anno prima */
  conPrima: boolean
  /** negozi con ricavi ma senza merce MODA in uno dei due anni: i loro ricavi restano fuori dal totale */
  senzaModa: string[]
  /** incassi dopo meseConto (fino all'ultimo incasso): nel totale in alto, fuori dalle schede */
  ricaviDopo: number
  /** ricavi gennaio-meseConto dei negozi senza MODA: nel totale in alto, fuori dal totale delle schede */
  ricaviSenzaModa: number
  /** negozi chiusi prima dell'anno, fuori dalle schede e dai totali; la loro parte dell'anno prima (stimata) non passa agli altri */
  chiusi: string[]
  /** passaggio al risultato dell'anno; null se il risultato di quell'anno non c'è */
  chiusura: { ora: (ChiusuraSchede & { fonte: 'budget' | 'stima' }) | null; prima: ChiusuraSchede | null }
}

export const VOCI_COSTI_PRIMA = ['totale_personale', 'servizi', 'godimento_beni_terzi', 'oneri_diversi']

export function schedeNegozi(
  c: Cruscotto, cn: ContoNegozi | null, bilancioPrima: Record<string, number> | null,
  anno: { ora: { risultato: number; fonte: 'budget' | 'stima'; imposte?: number } | null; prima: number | null; impostePrima?: number } = { ora: null, prima: null },
): SchedeNegozi | null {
  if (!cn) return null
  const M = cn.meseConto
  // i negozi del conto con ricavi in uno dei due anni, più quelli chiusi che hanno incassato solo l'anno prima:
  // servono al conto perché i loro costi dell'anno prima non finiscano sugli altri, poi escono (vedi in fondo)
  type Riga = Pick<RigaContoNegozio, 'nome' | 'ricavi' | 'merce' | 'personale' | 'affitto' | 'spese' | 'mesiConto' | 'allestimenti'> & { pctPrima: number | null }
  const righe: (Riga & { y0: number[] })[] = []
  for (const n of c.negozi) {
    const y0 = n.y0.slice(0, M)
    const r = cn.righe.find(x => x.nome === n.nome)
    if (r && (r.ricavi > 0 || y0.some(v => v > 0))) righe.push({ ...r, pctPrima: r.confronto.mercePct.prima, y0 })
    else if (!r && y0.some(v => v > 0)) righe.push({ nome: n.nome, ricavi: 0, merce: null, personale: 0, affitto: 0, spese: 0, mesiConto: 0, allestimenti: 0, pctPrima: n.moda0 && n.moda0.vendite > 0 ? n.moda0.costo / n.moda0.vendite : null, y0 })
  }
  if (!righe.length) return null
  const base = righe.map(r => {
    const fissi = r.personale + r.affitto + r.spese
    return { r, ric0: somma(r.y0), mesi0: r.y0.filter(v => v > 0).length, mesi1: r.mesiConto, fissi, allestimenti: r.allestimenti }
  })
  // costo al mese di quest'anno; un negozio senza mesi quest'anno (chiuso) vale come la media degli altri
  const conMesi = base.filter(x => x.mesi1 > 0)
  const mediaMese = conMesi.length ? somma(conMesi.map(x => x.fissi / x.mesi1)) / conMesi.length : 0
  const alMese = (x: typeof base[number]) => (x.mesi1 > 0 ? x.fissi / x.mesi1 : mediaMese)
  const sedeOra = cn.sede ? cn.sede.personale + cn.sede.affitto + cn.sede.spese : 0
  const costiPrima = bilancioPrima ? somma(VOCI_COSTI_PRIMA.map(v => bilancioPrima[v] || 0)) * M / 12 : 0
  const pesoPrima = somma(base.map(x => alMese(x) * x.mesi0)) + sedeOra
  const k = bilancioPrima && pesoPrima > 0 ? costiPrima / pesoPrima : 0
  const sedePrima = sedeOra * k
  // merce di ogni anno al costo MODA; senza MODA il negozio resta fuori da ricavi e sede del totale,
  // ma i suoi costi contano, come nel conto ad oggi della Dashboard (contoAdOggi)
  // un negozio chiuso senza MODA dell'anno prima vale come la media degli altri: senza un risultato suo
  // non si potrebbe togliere e la sua parte finirebbe sugli altri negozi
  const chiusi = new Set(chiusiPrimaDellAnno(c).map(n => n.nome))
  const m0 = c.negozi.map(n => n.moda0).filter(m => m && m.vendite > 0)
  const pctMedia = m0.length ? somma(m0.map(m => m!.costo)) / somma(m0.map(m => m!.vendite)) : null
  const conMerce = base.map(x => {
    const r = x.r
    const pOra = r.ricavi > 0 && r.merce != null ? r.merce / r.ricavi : null
    const pPrima = r.pctPrima ?? pOra ?? (chiusi.has(r.nome) ? pctMedia : null)
    return { ...x, pOra, pPrima, merceOra: r.merce, mercePrima: x.ric0 > 0 && pPrima != null ? x.ric0 * pPrima : null }
  })
  const ricOra = somma(conMerce.filter(x => x.merceOra != null).map(x => x.r.ricavi))
  const ricPrima = somma(conMerce.filter(x => x.mercePrima != null).map(x => x.ric0))
  const schede: SchedaNegozio[] = conMerce.map(x => {
    const r = x.r, { pOra, pPrima, merceOra, mercePrima } = x
    const costi = { ora: x.fissi, prima: x.ric0 > 0 ? alMese(x) * x.mesi0 * k : 0 }
    const sede = {
      ora: ricOra > 0 && merceOra != null ? sedeOra * r.ricavi / ricOra : 0,
      prima: ricPrima > 0 && mercePrima != null ? sedePrima * x.ric0 / ricPrima : 0,
    }
    return {
      nome: r.nome, allestimenti: x.allestimenti, imposte: { ora: null, prima: null }, generali: { ora: null, prima: null }, finale: { ora: null, prima: null },
      mesi: { ora: x.mesi1, prima: x.mesi0 },
      ricavi: { ora: r.ricavi, prima: x.ric0 },
      mediaMese: { ora: x.mesi1 ? r.ricavi / x.mesi1 : null, prima: x.mesi0 ? x.ric0 / x.mesi0 : null },
      mercePct: { ora: pOra, prima: x.ric0 > 0 ? pPrima : null },
      merce: { ora: merceOra, prima: mercePrima },
      costi, sede,
      risultato: {
        ora: merceOra != null ? r.ricavi - merceOra - costi.ora - sede.ora : null,
        prima: !bilancioPrima || x.ric0 <= 0 ? null : mercePrima != null ? x.ric0 - mercePrima - costi.prima - sede.prima : null,
      },
    }
  })
  schede.sort((a, b) => b.ricavi.ora - a.ricavi.ora)
  const margine = (q: 'ora' | 'prima') => somma(schede.map(s => (s.merce[q] != null ? s.ricavi[q] - (s.merce[q] as number) : 0)))
  const totRis = {
    ora: margine('ora') - somma(schede.map(s => s.costi.ora)) - sedeOra,
    prima: margine('prima') - somma(schede.map(s => s.costi.prima)) - sedePrima,
  }
  // dal risultato delle schede a quello dell'anno: gli allestimenti al loro negozio, le imposte e il resto
  // sui ricavi (Patrizio, 17/12/2026: le imposte di Budget & Controllo in una riga loro, poi i costi
  // generali che portano al risultato che comanda)
  const allestOra = somma(schede.map(s => s.allestimenti))
  const chiusura: SchedeNegozi['chiusura'] = { ora: null, prima: null }
  if (anno.ora && ricOra > 0) {
    const imposte = anno.ora.imposte || 0
    const generali = anno.ora.risultato - totRis.ora + allestOra + imposte
    chiusura.ora = { risultato: anno.ora.risultato, fonte: anno.ora.fonte, imposte, generali, allestimenti: allestOra }
    // sulle schede con un risultato: i costi dei negozi senza MODA entrano nei costi generali da dividere
    const con = schede.filter(s => s.risultato.ora != null)
    const daDividere = anno.ora.risultato - somma(con.map(s => s.risultato.ora as number)) + somma(con.map(s => s.allestimenti)) + imposte
    for (const s of con) {
      s.imposte.ora = imposte * s.ricavi.ora / ricOra
      s.generali.ora = daDividere * s.ricavi.ora / ricOra
      s.finale.ora = (s.risultato.ora as number) - s.allestimenti - s.imposte.ora + s.generali.ora
    }
  }
  if (anno.prima != null && bilancioPrima && k > 0 && ricPrima > 0) {
    const imposte = anno.impostePrima || 0
    const generali = anno.prima - totRis.prima + imposte
    chiusura.prima = { risultato: anno.prima, imposte, generali, allestimenti: 0 }
    const con = schede.filter(s => s.risultato.prima != null)
    const daDividere = anno.prima - somma(con.map(s => s.risultato.prima as number)) + imposte
    for (const s of con) {
      s.imposte.prima = imposte * s.ricavi.prima / ricPrima
      s.generali.prima = daDividere * s.ricavi.prima / ricPrima
      s.finale.prima = (s.risultato.prima as number) - s.imposte.prima + s.generali.prima
    }
  }
  // i negozi chiusi prima dell'anno escono dalle schede e dai totali con la loro parte dell'anno prima
  const via = schede.filter(s => chiusi.has(s.nome)), restano = schede.filter(s => !chiusi.has(s.nome))
  if (!restano.length) return null
  let ricPrimaResta = ricPrima
  if (via.length) {
    ricPrimaResta -= somma(via.filter(s => s.merce.prima != null).map(s => s.ricavi.prima))
    totRis.prima -= somma(via.map(s => (s.merce.prima != null ? s.ricavi.prima - s.merce.prima : 0) - s.costi.prima - s.sede.prima))
    const p = chiusura.prima
    if (p) {
      p.risultato -= somma(via.map(s => s.finale.prima ?? 0))
      p.imposte -= somma(via.map(s => s.imposte.prima ?? 0))
      p.generali = p.risultato - totRis.prima + p.imposte
    }
  }
  return {
    meseConto: M, schede: restano, chiusi: via.map(s => s.nome), costiPrima, conPrima: !!bilancioPrima && k > 0, chiusura,
    ricaviDopo: somma(c.negozi.map(n => somma(n.y1.slice(M)))),
    ricaviSenzaModa: somma(restano.filter(s => s.merce.ora == null).map(s => s.ricavi.ora)),
    senzaModa: restano.filter(s => (s.ricavi.ora > 0 && s.merce.ora == null) || (s.ricavi.prima > 0 && s.merce.prima == null)).map(s => s.nome),
    totale: { ricavi: { ora: ricOra, prima: ricPrimaResta }, risultato: totRis },
  }
}

/** Affitti di competenza di negozi e sede, mese per mese. */
function affittiDiCompetenza(c: Cruscotto): number[] {
  const a = Z()
  for (const n of c.negozi) n.affitto.forEach((v, i) => (a[i] += v || 0))
  if (c.sede) c.sede.affitto.forEach((v, i) => (a[i] += v || 0))
  return a
}

/** Mettere insieme la relazione dai dati del cruscotto e di relazione_soci. */
export function costruisciRelazione(tutto: Cruscotto, raw: DatiRelazioneRaw, proiezione: AnnoProiettato | null = null): Relazione {
  // i negozi chiusi prima dell'anno restano fuori da tutti i confronti (chiusiPrimaDellAnno)
  const chiusiPrima = chiusiPrimaDellAnno(tutto)
  const c: Cruscotto = chiusiPrima.length ? { ...tutto, negozi: tutto.negozi.filter(n => !chiusiPrima.includes(n)) } : tutto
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
    ricavi: stimaAnno, costi: raw.costi || [], affittiCompetenza: affittiDiCompetenza(c),
    modaAnno: modaAnno ? { vendite: Number(modaAnno.vendite) || 0, costo: Number(modaAnno.costo) || 0 } : null,
    modaPrima: modaPrima ? { vendite: Number(modaPrima.vendite) || 0, costo: Number(modaPrima.costo) || 0 } : null,
    bilancioPrima,
  })
  const primaNumeri = annoPrimaDaiNumeri(bilancioPrima,
    modaPrima ? { vendite: Number(modaPrima.vendite) || 0, costo: Number(modaPrima.costo) || 0 } : null)

  const cn = contoNegozi(c, negozi)
  const rel: Relazione = {
    correzioneMerce: tutto.correzioneMerce ?? null,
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
    mesiDaCaricare: [...new Set(negozi.flatMap(n => n.mesiSenzaRicavi))].sort((a, b) => a - b),
    mesi, bilancioPrima, bilancioOra, stima, adOggi: contoAdOggi(c), contoNegozi: cn,
    schedeNegozi: null, confrontoNegozi: confrontoNegozi(c, negozi), negoziChiusiPrima: chiusiPrima.map(n => ({ nome: n.nome, ricaviAnno0: somma(n.y0), ricaviPeriodo0: ricaviPeriodo(n, tutto, []).prima })),
    // senza ricavi proiettati non c'è un risultato da raccontare: vale la stima, ovunque (revisore, 09/12/2026)
    primaNumeri, proiezione: bilancioOra || !proiezione || !(proiezione.ricavi > 0) ? null : proiezione,
  }
  const ra = risultatoAnno(rel)
  rel.schedeNegozi = schedeNegozi(tutto, cn, bilancioPrima, {
    ora: ra ? { risultato: ra.risultato, fonte: ra.fonte, imposte: ra.imposte } : null,
    prima: primaNumeri?.risultato ?? null, impostePrima: bilancioPrima?.imposte || 0,
  })
  return rel
}

/**
 * Il risultato dell'anno da raccontare: l'anno proiettato di Budget & Controllo quando c'è (il numero
 * che conta, Patrizio 09/12/2026), altrimenti la stima dai costi delle fatture.
 */
export function risultatoAnno(r: Relazione): { ricavi: number; risultato: number; imposte: number; fonte: 'budget' | 'stima' } | null {
  if (r.proiezione) return { ricavi: r.proiezione.ricavi, risultato: r.proiezione.risultato, imposte: r.proiezione.imposte, fonte: 'budget' }
  if (r.stima) return { ricavi: r.stima.ricavi, risultato: r.stima.risultato, imposte: r.stima.imposte, fonte: 'stima' }
  return null
}

/** Risultato «a parità di resa»: con la stessa percentuale di utile o perdita dell'anno prima (dai numeri) sui ricavi di quest'anno. */
export function risultatoStessaResa(prima: { ricavi: number; risultato: number } | null, ricaviOra: number): { pct: number; atteso: number } | null {
  if (!prima || !(prima.ricavi > 0)) return null
  const pct = prima.risultato / prima.ricavi
  return { pct: pct * 100, atteso: ricaviOra * pct }
}

/** Punto di pareggio: ricavi che coprono i costi fissi con il margine sulla merce della stima. */
export function puntoPareggio(s: StimaRisultato): number | null {
  if (!(s.ricavi > 0)) return null
  const margine = 1 - s.merce / s.ricavi
  if (margine <= 0) return null
  const fissi = somma(s.voci.map(v => v.totale)) + s.ammortamenti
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
 * Fa eccezione il risultato dell'anno: si dice sempre, anche quando peggiora (Patrizio, 22/12/2026).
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
  const ra = risultatoAnno(r), p = r.primaNumeri
  const cs = r.contoSpiegato
  if (cs) {
    // con il risultato della contabilità scritto vale quello: due cifre diverse confonderebbero i soci
    const ris = (v: number) => (v >= 0 ? `un utile di ${euro(v)}` : `una perdita di ${euro(-v)}`)
    out.push(`${cs.fonte === 'bilancio' ? `Il bilancio ${r.anno} chiude con` : `Per il ${r.anno} la contabilità prevede`} ${ris(cs.risultato)}${cs.risultatoPrima != null ? `, contro ${ris(cs.risultatoPrima)} del ${r.anno - 1}` : ''}.${cs.voci.length ? ` Senza i costi straordinari la gestione dà ${ris(cs.gestione)}.` : ''}`)
  } else if (ra && p) {
    const ris = (v: number) => (v >= 0 ? `un utile di ${euro(v)}` : `una perdita di ${euro(-v)}`)
    const pctOra = ra.risultato / (ra.ricavi || 1) * 100, pctPrima = p.risultato / p.ricavi * 100
    const crescita = variazione({ ora: ra.ricavi, prima: p.ricavi })
    const resa = risultatoStessaResa(p, ra.ricavi)
    const cosa = ra.fonte === 'budget' ? `il risultato dell'anno proiettato in Budget & Controllo è` : 'la stima del risultato è'
    if (ra.risultato < 0 && p.risultato < 0 && crescita != null && crescita >= 30 && pctOra > pctPrima)
      out.push(`Con ricavi ${ra.fonte === 'budget' ? 'proiettati' : 'stimati'} per ${euro(ra.ricavi)} contro ${euro(p.ricavi)} del ${r.anno - 1} (+${nf1.format(crescita)}%), ${cosa} ${ris(ra.risultato)}, contro ${ris(p.risultato)} dell'anno prima: la perdita sui ricavi scende dal ${nf1.format(-pctPrima)}% al ${nf1.format(-pctOra)}%.${resa && resa.atteso < ra.risultato ? ` Con la resa del ${r.anno - 1}, gli stessi ricavi avrebbero portato una perdita di ${euro(-resa.atteso)}.` : ''}`)
    else out.push(`${ra.fonte === 'budget' ? `Il risultato ${r.anno} proiettato in Budget & Controllo` : `La stima del risultato ${r.anno}`} è ${ris(ra.risultato)}, contro ${ris(p.risultato)} del ${r.anno - 1}${ra.risultato < p.risultato ? ` (${euro(p.risultato - ra.risultato)} peggio)` : ''}, su ricavi per ${euro(ra.ricavi)} contro ${euro(p.ricavi)}.`)
  }
  return out
}
