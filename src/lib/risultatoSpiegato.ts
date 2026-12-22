// Relazione ai soci, «Perché il risultato è questo» (Patrizio, 22/12/2026): il modo più semplice per
// spiegare la perdita ai soci. Si parte dal risultato previsto dalla contabilità, si tolgono le voci
// straordinarie, poi si toglie il guadagno mancato per le minori vendite; sotto, negozio per negozio,
// che cosa è cambiato rispetto all'anno prima.
//
// Regole:
// - le voci straordinarie si tolgono SOLO dal risultato della contabilità (o dal bilancio): la stima della
//   pagina conta la merce venduta, quindi le giacenze lì dentro non ci sono e si toglierebbero due volte;
// - il guadagno mancato usa la percentuale di merce arrotondata all'unità, così il conto si rifà a mano;
// - i negozi chiusi prima dell'anno restano fuori dal confronto (chiusiPrimaDellAnno) e si nominano a parte;
//   nel calo dei ricavi dell'azienda ci sono, perché ci sono anche nel suo risultato dell'anno prima.
import { confrontoMese, type Cruscotto } from './cruscotto'
import type { Coppia, NegozioRelazione, Relazione } from './relazioneSoci'

export interface VoceStraordinaria { nome: string; importo: number } // positivo = costo da togliere
export interface RisultatoInserito { risultato: number | null; ricavi: number | null; voci: VoceStraordinaria[]; aggiornato: string | null }

export interface ContoSpiegato {
  fonte: 'contabilita' | 'bilancio'
  aggiornato: string | null
  risultato: number
  voci: VoceStraordinaria[]
  gestione: number // risultato senza le voci straordinarie
  vendite: {
    ricavi: Coppia
    calo: number // positivo
    mercePct: number // merce su 100 euro venduti, intero
    guadagno: number // guadagno mancato
    parita: number // risultato della gestione con le vendite dell'anno prima
  } | null // null se le vendite non calano o manca un dato
  risultatoPrima: number | null // bilancio dell'anno prima
  stimaPagina: number | null // la stima della pagina, che segue un altro metro
}

/** Il conto a passi. Null finché nessuno ha scritto il risultato e il bilancio dell'anno non c'è. */
export function contoSpiegato(r: Relazione, inserito: RisultatoInserito | null): ContoSpiegato | null {
  const bo = r.bilancioOra
  const daBilancio = bo?.utile_netto != null
  const risultato = daBilancio ? bo.utile_netto : inserito?.risultato ?? null
  // il bilancio da solo è già nella pagina: qui serve se c'è qualcosa da spiegare
  if (risultato == null || (daBilancio && !inserito?.voci.length)) return null
  const voci = (inserito?.voci || []).filter(v => v.importo !== 0)
  const gestione = risultato + voci.reduce((t, v) => t + v.importo, 0)

  const ricaviOra = (daBilancio && bo.ricavi_vendite) || inserito?.ricavi || r.stimaAnno
  const ricaviPrima = r.bilancioPrima?.ricavi_vendite || r.ricaviAnno0 + r.negoziChiusiPrima.reduce((t, n) => t + n.ricaviAnno0, 0)
  const quota = r.stima ? r.stima.mercePct : r.adOggi && r.adOggi.ricavi > 0 ? r.adOggi.merce / r.adOggi.ricavi : null
  const mercePct = quota == null ? null : Math.round(quota * 100)
  const calo = ricaviPrima - ricaviOra
  let vendite: ContoSpiegato['vendite'] = null
  if (calo > 0 && ricaviOra > 0 && mercePct != null && mercePct < 100) {
    const guadagno = calo * (100 - mercePct) / 100
    vendite = { ricavi: { ora: ricaviOra, prima: ricaviPrima }, calo, mercePct, guadagno, parita: gestione + guadagno }
  }
  return {
    fonte: daBilancio ? 'bilancio' : 'contabilita', aggiornato: inserito?.aggiornato ?? null, risultato, voci, gestione, vendite,
    risultatoPrima: r.bilancioPrima?.utile_netto ?? null, stimaPagina: r.proiezione?.risultato ?? r.stima?.risultato ?? null,
  }
}

export interface ConfrontoNegozio {
  nome: string
  ricavi: Coppia; differenza: number // stesso periodo dei due anni
  mesi: (number | null)[] // differenza mese per mese; null = mese non confrontabile
  /** mesi MODA chiusi; null se un mese manca in uno dei due anni */
  ingressi: Coppia | null
  suCento: Coppia | null // quanti comprano su 100 entrati
  scontrinoMedio: Coppia | null // senza IVA
}

/** I negozi aperti in tutti e due gli anni contro l'anno prima, da chi perde di più. */
export function confrontoNegozi(c: Cruscotto, negozi: NegozioRelazione[]): ConfrontoNegozio[] {
  const out: ConfrontoNegozio[] = []
  c.negozi.forEach((n, k) => {
    const x = negozi[k]
    if (n.chiuso || !(x.ricavi.prima > 0) || !(x.ricavi.ora > 0)) return
    const fuori = new Set(x.mesiSenzaRicavi)
    const mesi = Array.from({ length: 12 }, (_, i) => {
      if (i >= c.meseUltimo || fuori.has(i + 1)) return null
      const m = confrontoMese(n, c, i + 1)
      return m.ora || m.prima ? m.ora - m.prima : null
    })
    // indici MODA solo se ogni mese c'è in tutti e due gli anni, altrimenti il calo sarebbe finto
    const M = Array.from({ length: c.meseModa }, (_, i) => i)
    const completo = M.length > 0 && !fuori.size && M.every(i => n.modaMesi1[i] && n.modaMesi0[i] && n.y1[i] > 0 && n.y0[i] > 0)
    const ing = x.ingressi, sco = x.scontrini
    const conIngressi = completo && ing.ora > 0 && ing.prima > 0, conScontrini = completo && sco.ora > 0 && sco.prima > 0
    const incassi = { ora: M.reduce((t, i) => t + n.y1[i], 0), prima: M.reduce((t, i) => t + n.y0[i], 0) }
    out.push({
      nome: n.nome, ricavi: x.ricavi, differenza: x.ricavi.ora - x.ricavi.prima, mesi,
      ingressi: conIngressi ? ing : null,
      suCento: conIngressi && conScontrini ? { ora: sco.ora / ing.ora * 100, prima: sco.prima / ing.prima * 100 } : null,
      scontrinoMedio: conScontrini ? { ora: incassi.ora / sco.ora, prima: incassi.prima / sco.prima } : null,
    })
  })
  return out.sort((a, b) => a.differenza - b.differenza)
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const euro = (v: number) => nf0.format(Math.round(Math.abs(v))) + ' €'

/** Due o tre frasi per negozio, solo fatti letti dai numeri: niente cause che i dati non dicono. */
export function frasiNegozio(x: ConfrontoNegozio): string[] {
  const out: string[] = []
  const verbo = (c: Coppia) => (c.ora < c.prima ? 'in meno' : 'in più')
  // l'8, l'11, l'80 e i decimali di 1: davanti ai numeri che cominciano per vocale l'articolo si elide
  const il = (s: string) => (/^(1|8|11|8\d)(,|$)/.test(s) ? "l'" : 'il ') + s
  const pct = (c: Coppia) => Math.abs(c.ora / c.prima - 1) * 100
  if (x.ingressi) {
    const p = pct(x.ingressi)
    out.push(p < 1 ? `Sono entrate quasi le stesse persone (${nf0.format(x.ingressi.ora)} contro ${nf0.format(x.ingressi.prima)}).`
      : `È entrato ${il(nf1.format(p))}% di persone ${verbo(x.ingressi)} (${nf0.format(x.ingressi.ora)} contro ${nf0.format(x.ingressi.prima)}).`)
  }
  if (x.suCento) out.push(`Su 100 persone che entrano comprano in ${nf1.format(x.suCento.ora)}, l'anno prima in ${nf1.format(x.suCento.prima)}.`)
  if (x.scontrinoMedio) out.push(`Lo scontrino medio è di ${euro(x.scontrinoMedio.ora)}, era di ${euro(x.scontrinoMedio.prima)}.`)
  const m = x.mesi.map((v, i) => ({ v, i })).filter((q): q is { v: number; i: number } => q.v != null)
  if (m.length > 1) {
    const giu = m.reduce((a, b) => (b.v < a.v ? b : a)), su = m.reduce((a, b) => (b.v > a.v ? b : a))
    const parti: string[] = []
    if (giu.v < 0) parti.push(`il mese peggiore è ${MESI[giu.i]} (${euro(giu.v)} in meno)`)
    if (su.v > 0) parti.push(`il migliore è ${MESI[su.i]} (${euro(su.v)} in più)`)
    if (parti.length) { const t = parti.join(', '); out.push(t.charAt(0).toUpperCase() + t.slice(1) + '.') }
  }
  return out
}
