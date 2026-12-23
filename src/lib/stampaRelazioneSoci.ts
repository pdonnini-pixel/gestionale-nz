// PDF della relazione ai soci (Patrizio, 04/12/2026: «fai anche il PDF per l'assemblea»).
// Stessi numeri della pagina Relazione ai soci, in A4 verticale da stampare o mandare ai soci:
// copertina con i numeri chiave e le frasi, poi crescita, regioni, risultato, negozi e mese per mese.
// Il logo New Zago è lo stesso delle stampe dei turni (disegnaLogo); negli altri tenant il nome dell'azienda.
// Solo caratteri che i font standard del PDF sanno scrivere: niente frecce né segno meno tipografico.
import type { jsPDF } from 'jspdf'
import { disegnaLogo } from './stampaOrario'
import { nomeCosto, noteCostoMerce } from './costoMerce'
import { frasiNegozio, tabellaRicavi } from './risultatoSpiegato'
import {
  variazione, risultatoStessaResa, puntoPareggio, periodoRicavi, periodoModa,
  type Coppia, type Relazione,
} from './relazioneSoci'

export interface OpzioniStampaRelazione {
  marchio: 'newzago' | 'testo'
  azienda: string
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const nf2 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
// i separatori di Intl possono essere spazi speciali: nel PDF diventano normali
const pulito = (s: string) => s.replace(/[  ]/g, ' ')
export const euroPdf = (v: number) => pulito((v < 0 ? '- ' : '') + '€ ' + nf0.format(Math.round(Math.abs(v))))
const euro2 = (v: number) => pulito('€ ' + nf2.format(v))
/** Un testo scritto a mano: solo caratteri che helvetica sa scrivere. */
export const soloPdf = (s: string) => pulito(s).replace(/[−–—]/g, '-').replace(/[^\u0020-\u007e\u00a1-\u00ff€‘’“”]/g, '').trim()
const num = (v: number) => pulito(nf0.format(Math.round(v)))
export const dataPdf = (s: string) => { const [y, m, d] = s.split('-').map(Number); return y ? `${d} ${MESI[m - 1]} ${y}` : s }

/** Variazione scritta: «+12,3%», «-4,0%», «nuovo», «-»; con punti per gli indici in percentuale. */
export function varPdf(c: Coppia | null, punti = false): string {
  if (!c) return '-'
  const v = punti ? c.ora - c.prima : variazione(c)
  if (v == null) return 'nuovo'
  return pulito(`${v > 0 ? '+' : v < 0 ? '-' : ''}${nf1.format(Math.abs(v))}${punti ? ' punti' : '%'}`)
}

export function nomeFileRelazione(azienda: string, anno: number): string {
  const base = azienda.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '')
  return `Relazione_soci_${anno}_${base || 'azienda'}.pdf`
}

// colori: blu del cruscotto, grigi neutri
const BLU: [number, number, number] = [37, 99, 235]
const SCURO: [number, number, number] = [15, 23, 42]
const GRIGIO: [number, number, number] = [100, 116, 139]
const VERDE: [number, number, number] = [4, 120, 87]
const ROSSO: [number, number, number] = [220, 38, 38]
const M = 16 // margine
const L = 210, H = 297

type AutoTable = (doc: jsPDF, o: Record<string, unknown>) => void

export async function creaPdfRelazione(r: Relazione, frasi: string[], o: OpzioniStampaRelazione): Promise<jsPDF> {
  const [{ jsPDF: JsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const at = autoTable as unknown as AutoTable
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const anno = r.anno, anno0 = anno - 1
  const pR = periodoRicavi(r), pM = periodoModa(r)
  const fineY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? M
  const colore = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2])
  const font = (size: number, bold = false) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size) }

  // intestazione delle pagine dopo la prima
  const testata = () => {
    if (o.marchio === 'newzago') disegnaLogo(doc, M, 10, 5)
    else { font(10, true); colore(SCURO); doc.text(o.azienda, M, 14) }
    font(9); colore(GRIGIO); doc.text(`Relazione ai soci ${anno}`, L - M, 14, { align: 'right' })
    doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.3); doc.line(M, 18, L - M, 18)
  }
  const titolo = (t: string, sotto: string | null, y: number) => {
    font(14, true); colore(SCURO); doc.text(t, M, y)
    if (sotto) { font(8.5); colore(GRIGIO); const righe = doc.splitTextToSize(sotto, L - 2 * M); doc.text(righe, M, y + 5); return y + 5 + righe.length * 3.8 + 2 }
    return y + 4
  }
  // pagina nuova se sotto restano meno di `serve` millimetri
  const spazio = (y: number, serve: number) => { if (y + serve > H - 20) { doc.addPage(); testata(); return 28 } return y }
  const stileTabella = {
    theme: 'plain' as const,
    margin: { left: M, right: M, top: 26 },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: { top: 1.6, bottom: 1.6, left: 1.5, right: 1.5 }, textColor: SCURO },
    headStyles: { fontStyle: 'bold', textColor: GRIGIO, fontSize: 7.5, lineWidth: { bottom: 0.3 }, lineColor: [203, 213, 225] },
    bodyStyles: { lineWidth: { bottom: 0.1 }, lineColor: [241, 245, 249] },
    didDrawPage: (d: { pageNumber: number }) => { if (d.pageNumber > 1) testata() },
  }
  const coloreVar = (testo: string) => (testo.startsWith('+') || testo === 'nuovo' ? VERDE : testo.startsWith('-') && testo !== '-' ? ROSSO : GRIGIO)
  // colonne a destra (intestazione compresa, che columnStyles non tocca) e variazioni colorate
  const celle = (destre: number[], vars: number[] = []) => (d: { section: string; column: { index: number }; cell: { text: string[]; styles: { textColor: unknown; halign: string } } }) => {
    if (destre.includes(d.column.index)) d.cell.styles.halign = 'right'
    if (d.section === 'body' && vars.includes(d.column.index)) d.cell.styles.textColor = coloreVar(d.cell.text.join(''))
  }

  // ───── copertina ─────
  if (o.marchio === 'newzago') disegnaLogo(doc, M, 16, 9)
  else { font(16, true); colore(SCURO); doc.text(o.azienda, M, 24) }
  font(26, true); colore(SCURO); doc.text(`Relazione ai soci ${anno}`, M, 46)
  font(10); colore(GRIGIO)
  doc.text(pulito(`${o.azienda}. Anno ${anno} contro ${anno0}: ricavi ${pR}, dati di negozio MODA ${pM}.`), M, 54)
  doc.text(`Dati aggiornati al ${dataPdf(r.riferimento)}.`, M, 59)
  doc.setFillColor(BLU[0], BLU[1], BLU[2]); doc.rect(M, 63, 24, 1.2, 'F')

  const regioniOra = r.regioniNote.filter(x => x.ricavi.ora > 0).length, regioniPrima = r.regioniNote.filter(x => x.ricavi.prima > 0).length
  const box: { t: string; v: string; c: Coppia; prima: string; nota: string }[] = [
    { t: 'Ricavi', v: euroPdf(r.ricavi.ora), c: r.ricavi, prima: euroPdf(r.ricavi.prima), nota: `${pR}, senza IVA` },
    { t: 'Negozi', v: String(r.negoziAperti.ora), c: r.negoziAperti, prima: String(r.negoziAperti.prima), nota: 'con ricavi nel periodo' },
    { t: 'Regioni', v: String(regioniOra), c: { ora: regioniOra, prima: regioniPrima }, prima: String(regioniPrima), nota: r.regioniNote.map(x => x.regione).join(', ') },
    { t: 'Capi venduti', v: num(r.pezzi.ora), c: r.pezzi, prima: num(r.pezzi.prima), nota: `${pM}` },
    { t: 'Persone entrate nei negozi', v: num(r.ingressi.ora), c: r.ingressi, prima: num(r.ingressi.prima), nota: `${num(r.scontrini.ora)} hanno comprato` },
    { t: 'Persone che lavorano con noi', v: String(r.persone.ora), c: r.persone, prima: String(r.persone.prima), nota: `al ${dataPdf(r.riferimento)}, contro fine ${anno0}` },
  ]
  const bw = (L - 2 * M - 2 * 5) / 3, bh = 30
  box.forEach((b, i) => {
    const x = M + (i % 3) * (bw + 5), y = 72 + Math.floor(i / 3) * (bh + 5)
    doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.3); doc.roundedRect(x, y, bw, bh, 2, 2, 'S')
    font(7, true); colore(GRIGIO); doc.text(b.t.toUpperCase(), x + 4, y + 6)
    font(17, true); colore(SCURO); doc.text(b.v, x + 4, y + 15)
    const vv = varPdf(b.c); font(8, true); colore(coloreVar(vv)); doc.text(vv, x + 4, y + 21)
    font(7.5); colore(GRIGIO); doc.text(`anno prima ${b.prima}`, x + 4 + doc.getTextWidth(vv) + 6, y + 21)
    font(6.5); doc.text(doc.splitTextToSize(b.nota, bw - 8).slice(0, 1), x + 4, y + 26)
  })

  let y = 72 + 2 * (bh + 5) + 8
  font(13, true); colore(SCURO); doc.text('In sintesi', M, y); y += 7
  if (!frasi.length) { font(9.5); colore(GRIGIO); doc.text('Nessun confronto in miglioramento da raccontare per questo periodo.', M, y) }
  for (const f of frasi) {
    font(10); const righe = doc.splitTextToSize(pulito(f), L - 2 * M - 6)
    y = spazio(y, righe.length * 4.8 + 2)
    doc.setFillColor(BLU[0], BLU[1], BLU[2]); doc.circle(M + 1.2, y - 1.2, 0.9, 'F')
    colore(SCURO); doc.text(righe, M + 5, y); y += righe.length * 4.8 + 2.2
  }
  if (r.mesiSenzaRicavi.length) {
    font(8); const t = doc.splitTextToSize(`Nota: mancano i ricavi di ${r.mesiSenzaRicavi.map(x => `${x.nome} (${x.mesi.map(m => MESI[m - 1]).join(', ')})`).join('; ')}. Quei mesi sono fuori dal confronto in tutti e due gli anni; nella stima valgono come l'anno prima.`, L - 2 * M)
    y = spazio(y + 2, t.length * 3.6); colore(GRIGIO); doc.text(t, M, y); y += t.length * 3.6
  }
  if (r.negoziChiusiPrima.length) {
    font(8); const t = doc.splitTextToSize(pulito(`Nota: negozi chiusi prima del ${anno}, ${r.confrontoNegozi.length ? "nella tabella «I negozi contro l'anno prima» e fuori dagli altri confronti" : 'fuori da tutti i confronti'}: ${r.negoziChiusiPrima.map(x => `${x.nome} (${euroPdf(x.ricaviAnno0)} di ricavi nel ${anno0})`).join(', ')}. Il bilancio ${anno0} e il risultato dell'azienda di quell'anno li comprendono.`), L - 2 * M)
    y = spazio(y + 2, t.length * 3.6); font(8); colore(GRIGIO); doc.text(t, M, y)
  }

  // ───── perché il risultato è questo, e i negozi contro l'anno prima (Patrizio, 22/12/2026) ─────
  const cs = r.contoSpiegato, cn0 = r.confrontoNegozi
  const conSegno = (v: number) => (v > 0 ? '+ ' : '') + euroPdf(v)
  const paragrafo = (t: string, size = 9.5, c = SCURO) => {
    font(size); const righe = doc.splitTextToSize(pulito(t), L - 2 * M), h = size * 0.41 // interlinea 1,15 in millimetri
    y = spazio(y, righe.length * h); font(size); colore(c); doc.text(righe, M, y); y += righe.length * h + 2
  }
  if (cs) {
    doc.addPage(); testata()
    y = titolo('Perché il risultato è questo', cs.fonte === 'bilancio' ? `Dal bilancio ${anno}, un passo alla volta.` : `Dal risultato ${anno} previsto dalla contabilità, un passo alla volta.`, 30)
    const esito = (v: number) => (v < 0 ? 'Perdita' : 'Utile'), v = cs.vendite
    const forte = (t: string, val: number) => [{ content: t, styles: { fontStyle: 'bold' } }, { content: euroPdf(val), styles: { fontStyle: 'bold', textColor: val < 0 ? ROSSO : VERDE } }]
    at(doc, {
      ...stileTabella, startY: y, styles: { ...stileTabella.styles, fontSize: 9.5 },
      body: [
        forte(cs.fonte === 'bilancio' ? `${esito(cs.risultato)} di bilancio ${anno}` : `${cs.risultato < 0 ? 'Perdita prevista' : 'Utile previsto'} per il ${anno}`, cs.risultato),
        ...cs.voci.map(x => [soloPdf(x.nome), conSegno(x.importo)]),
        ...(cs.voci.length ? [forte(`${esito(cs.gestione)} della gestione`, cs.gestione)] : []),
        ...(v ? [[`Vendite in meno rispetto al ${anno0}`, conSegno(v.calo)], ['Merce che sarebbe servita per fare quelle vendite', euroPdf(-v.merce)], forte(`${esito(v.parita)} se avessimo venduto come nel ${anno0}`, v.parita)] : []),
      ],
      didParseCell: celle([1]),
    })
    y = fineY() + 6
    if (v) paragrafo(`Quest'anno le vendite sono ${euroPdf(v.calo)} in meno (${euroPdf(v.ricavi.ora)} contro ${euroPdf(v.ricavi.prima)}). Su 100 euro venduti circa ${v.mercePct} servono a pagare la merce e ${100 - v.mercePct} restano per affitti, stipendi e altre spese. Per vendere quei ${euroPdf(v.calo)} avremmo dovuto comprare merce per circa ${euroPdf(v.merce)}: il guadagno che è mancato è la differenza, ${euroPdf(v.guadagno)}.`)
    if (cs.risultatoPrima != null) paragrafo(`Il ${anno0} si era chiuso con ${cs.risultatoPrima < 0 ? 'una perdita' : 'un utile'} di ${euroPdf(Math.abs(cs.risultatoPrima))}.`)
    paragrafo('Il costo della merce sulle vendite mancate è una stima. Togliere le voci straordinarie serve a capire la gestione: il risultato del bilancio resta quello della prima riga.', 8, GRIGIO)
    if (cs.fonte === 'contabilita' && cs.stimaPagina != null) paragrafo(`Più avanti la relazione calcola ${euroPdf(cs.stimaPagina)}: è un altro metro. Conta la merce venduta e i costi registrati nel gestionale, non la variazione del magazzino e le scritture di fine anno della contabilità.`, 8, GRIGIO)
    y += 3
  }
  if (cn0.length) {
    const tr = tabellaRicavi(r)
    if (cs) y = spazio(y, 70); else { doc.addPage(); testata(); y = 30 }
    y = titolo("I negozi contro l'anno prima", tr.anno ? `Ricavi dell'anno intero, senza IVA${tr.stimata ? `: per il ${anno} incassi fino alla data della stampa più la stima dei giorni che mancano` : ''}.` : `Ricavi ${pR}, senza IVA, negli stessi giorni dei due anni.`, y)
    const tot = tr.totale
    at(doc, {
      ...stileTabella, startY: y, head: [['Negozio', String(anno0), String(anno), 'Differenza', 'Var.']],
      body: [
        ...tr.righe.map(x => [x.chiuso ? `${x.nome} (chiuso)` : x.nome, euroPdf(x.ricavi.prima), euroPdf(x.ricavi.ora), conSegno(x.ricavi.ora - x.ricavi.prima), x.altro ? '-' : varPdf(x.ricavi)]),
        ...(tr.righe.length > 1 ? [['Totale', euroPdf(tot.prima), euroPdf(tot.ora), conSegno(tot.ora - tot.prima), varPdf(tot)].map(t => ({ content: t, styles: { fontStyle: 'bold' } }))] : []),
      ],
      didParseCell: celle([1, 2, 3, 4], [3, 4]),
    })
    y = fineY() + 6
    if (tr.nota) paragrafo(tr.nota, 8, GRIGIO)
    paragrafo(`Che cosa è cambiato nei negozi aperti in tutti e due gli anni: ricavi ${pR}, negli stessi giorni; persone entrate e scontrini ${pM}, report MODA.`)
    for (const x of cn0) {
      const frasiN = frasiNegozio(x)
      if (!frasiN.length) continue
      y = spazio(y + 1, 16); font(10, true); colore(SCURO); doc.text(x.nome, M, y); colore(x.differenza < 0 ? ROSSO : VERDE); doc.text(conSegno(x.differenza), L - M, y, { align: 'right' }); y += 5
      paragrafo(frasiN.join(' '))
    }
    y = spazio(y + 1, 8 + cn0.length * 6)
    font(10, true); colore(SCURO); doc.text('Ricavi in più o in meno, mese per mese (migliaia di euro)', M, y)
    at(doc, {
      ...stileTabella, startY: y + 2, styles: { ...stileTabella.styles, fontSize: 7.5, cellPadding: { top: 1.4, bottom: 1.4, left: 0.8, right: 0.8 } },
      head: [['Negozio', ...MESI.map(m => m.slice(0, 3))]],
      body: cn0.map(x => [x.nome, ...x.mesi.map(v => (v == null ? '-' : pulito(`${v > 0 ? '+' : v < 0 ? '-' : ''}${nf1.format(Math.abs(v) / 1000)}`)))]),
      columnStyles: { 0: { cellWidth: 34 } },
      didParseCell: celle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
    })
  }

  // ───── come cresciamo ─────
  doc.addPage(); testata()
  y = titolo('Come cresciamo', `Indici sugli stessi mesi nei due anni (${pM}). Ricavi senza IVA.`, 30)
  const ricaviPersona = r.persone.ora && r.persone.prima ? { ora: r.ricavi.ora / r.persone.ora, prima: r.ricavi.prima / r.persone.prima } : null
  at(doc, {
    ...stileTabella, startY: y,
    head: [['Indice', String(anno), String(anno0), 'Variazione']],
    body: [
      ['Ricavi ' + pR, euroPdf(r.ricavi.ora), euroPdf(r.ricavi.prima), varPdf(r.ricavi)],
      ['Crescita a parità di negozi e di mesi', r.parita == null ? '-' : varPdf({ ora: 100 + r.parita, prima: 100 }), '-', 'mesi pieni aperti nei due anni'],
      [`Ricavi dei negozi nuovi${r.negoziNuovi.length ? ` (${r.negoziNuovi.join(', ')})` : ''}`, euroPdf(r.ricaviNuovi), '-', r.ricavi.ora > 0 ? pulito(`${nf1.format(r.ricaviNuovi / r.ricavi.ora * 100)}% dei ricavi`) : ''],
      ['Capi venduti', num(r.pezzi.ora), num(r.pezzi.prima), varPdf(r.pezzi)],
      ['Persone entrate nei negozi', num(r.ingressi.ora), num(r.ingressi.prima), varPdf(r.ingressi)],
      ['Su 100 persone che entrano, quante comprano', r.conversione ? pulito(nf1.format(r.conversione.ora)) : '-', r.conversione ? pulito(nf1.format(r.conversione.prima)) : '-', varPdf(r.conversione, true)],
      ['Scontrino medio', r.scontrinoMedio ? euro2(r.scontrinoMedio.ora) : '-', r.scontrinoMedio ? euro2(r.scontrinoMedio.prima) : '-', varPdf(r.scontrinoMedio)],
      ['Capi per scontrino', r.pezziScontrino ? pulito(nf2.format(r.pezziScontrino.ora)) : '-', r.pezziScontrino ? pulito(nf2.format(r.pezziScontrino.prima)) : '-', varPdf(r.pezziScontrino)],
      ['Prezzo medio al capo', r.prezzoPezzo ? euro2(r.prezzoPezzo.ora) : '-', r.prezzoPezzo ? euro2(r.prezzoPezzo.prima) : '-', varPdf(r.prezzoPezzo)],
      ['Persone che lavorano con noi', String(r.persone.ora), String(r.persone.prima), varPdf(r.persone)],
      ['Ricavi per persona che lavora con noi', ricaviPersona ? euroPdf(ricaviPersona.ora) : '-', ricaviPersona ? euroPdf(ricaviPersona.prima) : '-', varPdf(ricaviPersona)],
    ],
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right', textColor: GRIGIO }, 3: { halign: 'right' } },
    didParseCell: celle([1, 2, 3], [3]),
  })

  // ───── dove siamo ─────
  y = spazio(fineY() + 12, 40)
  y = titolo('Dove siamo', `Per regione: negozi, persone che lavorano con noi, ricavi (${pR}), capi venduti e persone entrate (${pM}).`, y)
  const totReg = r.regioni.reduce((s, x) => s + x.ricavi.ora, 0)
  at(doc, {
    ...stileTabella, startY: y,
    head: [['Regione', 'Negozi', 'Persone', 'Ricavi', 'Quota', 'Var.', 'Capi', 'Var.', 'Entrate']],
    body: r.regioni.map(x => [
      x.regione, x.negozi.join(', ') || '-', String(x.persone.ora), euroPdf(x.ricavi.ora),
      totReg > 0 ? pulito(nf1.format(x.ricavi.ora / totReg * 100) + '%') : '-', varPdf(x.ricavi), num(x.pezzi.ora), varPdf(x.pezzi), num(x.ingressi.ora),
    ]),
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 30 }, 1: { cellWidth: 38, fontSize: 7.5 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' } },
    didParseCell: celle([2, 3, 4, 5, 6, 7, 8], [5, 7]),
  })

  // ───── il risultato ─────
  const s = r.stima, bp = r.bilancioPrima, bo = r.bilancioOra, pr = r.proiezione
  doc.addPage(); testata()
  y = titolo(bo ? `Il risultato: bilancio ${anno} e ${anno0}` : pr ? `Il risultato: ${anno0} dai numeri e ${anno} da Budget & Controllo` : `Il risultato dai numeri: ${anno0} e stima ${anno}`,
    bo ? 'Tutti e due gli anni dal bilancio.' : r.correzioneMerce ? `Il costo della merce tiene conto degli sconti del fornitore. Il ${anno} è ${pr ? "l'anno proiettato di Budget & Controllo alla data della stampa" : 'una stima, spiegata in fondo alla pagina'}.` : pr ? `Il ${anno0} con la merce al costo dei report MODA, senza la sistemazione di magazzino del bilancio. Il ${anno} è l'anno proiettato di Budget & Controllo alla data della stampa.` : `Tutti e due gli anni con lo stesso metro: la merce al costo dei report MODA, senza la sistemazione di magazzino del bilancio. Il ${anno} è una stima, spiegata in fondo alla pagina.`, 30)
  if (bo) {
    at(doc, {
      ...stileTabella, startY: y, head: [bp ? ['', String(anno), String(anno0)] : ['', String(anno)]],
      body: [['Ricavi', euroPdf(bo.ricavi_vendite || 0), ...(bp ? [euroPdf(bp.ricavi_vendite || 0)] : [])], ['Utile o perdita', euroPdf(bo.utile_netto || 0), ...(bp ? [euroPdf(bp.utile_netto || 0)] : [])]],
      columnStyles: { 1: { fontStyle: 'bold' }, 2: { textColor: GRIGIO } },
      didParseCell: celle([1, 2]),
    })
  } else if (!s && !pr) {
    font(9.5); colore(GRIGIO); doc.text(`Per la stima del ${anno} servono le paghe e il report MODA con gli importi dell'anno.`, M, y + 2)
  }
  if (!bo && r.adOggi) {
    const o2 = r.adOggi
    font(10, true); colore(SCURO); doc.text(`Ad oggi: gennaio-${MESI[o2.mese - 1]} ${anno}`, M, y + 1)
    at(doc, {
      ...stileTabella, startY: y + 3,
      styles: { ...stileTabella.styles, fontSize: 8, cellPadding: { top: 1, bottom: 1, left: 1.5, right: 1.5 } },
      body: [
        ['Ricavi dei negozi con i dati MODA', euroPdf(o2.ricavi)],
        [`Merce venduta al ${nomeCosto(r.correzioneMerce)}`, euroPdf(-o2.merce)],
        ['Personale (dipendenti e amministratori)', euroPdf(-o2.personale)],
        ['Affitti, di competenza', euroPdf(-o2.affitto)],
        ['Spese', euroPdf(-o2.spese)],
        [{ content: 'Risultato prima di allestimenti, ammortamenti e imposte', styles: { fontStyle: 'bold' } }, { content: euroPdf(o2.risultato), styles: { fontStyle: 'bold' } }],
        ['Allestimenti e lavori dei negozi, una tantum', euroPdf(-o2.allestimenti)],
        [{ content: "Risultato con gli allestimenti pagati tutti quest'anno", styles: { fontStyle: 'bold' } }, { content: euroPdf(o2.risultato - o2.allestimenti), styles: { fontStyle: 'bold' } }],
      ],
      didParseCell: celle([1]),
    })
    y = fineY() + 6
  }
  const riquadri = (tre: { t: string; v: string; n: string; blu?: boolean }[]) => {
    const w3 = (L - 2 * M - 2 * 5) / 3
    tre.forEach((b, i) => {
      const x = M + i * (w3 + 5)
      if (b.blu) { doc.setFillColor(239, 246, 255); doc.setDrawColor(191, 219, 254) } else { doc.setFillColor(255, 255, 255); doc.setDrawColor(226, 232, 240) }
      doc.setLineWidth(0.3); doc.roundedRect(x, y, w3, 24, 2, 2, 'FD')
      font(7, true); colore(b.blu ? BLU : GRIGIO); doc.text(b.t.toUpperCase(), x + 4, y + 6)
      font(15, true); colore(SCURO); doc.text(b.v, x + 4, y + 14)
      font(6.8); colore(GRIGIO); doc.text(doc.splitTextToSize(b.n, w3 - 8).slice(0, 2), x + 4, y + 19)
    })
    y += 30
  }
  const fraseRisultato = () => {
    const frase = frasi.find(f => f.startsWith('Con ricavi ') || f.startsWith('La stima del risultato') || f.startsWith('Il risultato '))
    if (frase) { font(9.5); colore(SCURO); const t = doc.splitTextToSize(pulito(frase), L - 2 * M); doc.text(t, M, y); y += t.length * 4.5 + 3 }
  }
  if (!bo && pr) {
    // il risultato di Budget & Controllo, letto al momento della stampa (Patrizio, 09/12/2026)
    const pn = r.primaNumeri
    const resa = risultatoStessaResa(pn, pr.ricavi)
    const tre: { t: string; v: string; n: string; blu?: boolean }[] = []
    if (pn) tre.push({ t: `${anno0} dai numeri`, v: euroPdf(pn.risultato), n: pulito(`su ${euroPdf(pn.ricavi)} di ricavi (${nf1.format(pn.risultato / pn.ricavi * 100)}%)`) })
    tre.push({ t: `${anno}, Budget & Controllo`, v: euroPdf(pr.risultato), n: pulito(`su ${euroPdf(pr.ricavi)} di ricavi proiettati (${nf1.format(pr.risultato / (pr.ricavi || 1) * 100)}%)`), blu: true })
    if (resa) tre.push({ t: `Con la resa del ${anno0}`, v: euroPdf(resa.atteso), n: pulito(`gli stessi ricavi con il ${nf1.format(resa.pct)}% dell'anno prima`) })
    riquadri(tre)
    fraseRisultato()
    at(doc, {
      ...stileTabella, startY: y,
      styles: { ...stileTabella.styles, fontSize: 8.5, cellPadding: { top: 1.3, bottom: 1.3, left: 1.5, right: 1.5 } },
      body: [
        [pulito(`Ricavi${pr.meseConsuntivo ? `: incassi fino a ${MESI[pr.meseConsuntivo - 1]}, poi preventivo` : ', da preventivo'}`), euroPdf(pr.ricavi)],
        ["Costi: consuntivo dove c'è, preventivo nei mesi che mancano, più le rettifiche", euroPdf(-pr.costi)],
        [{ content: 'Risultato prima delle imposte', styles: { fontStyle: 'bold' } }, { content: euroPdf(pr.anteImposte), styles: { fontStyle: 'bold' } }],
        ["Imposte dell'anno", euroPdf(-pr.imposte)],
        [{ content: "Risultato dell'anno proiettato", styles: { fontStyle: 'bold' } }, { content: euroPdf(pr.risultato), styles: { fontStyle: 'bold' } }],
      ],
      didParseCell: celle([1]),
    })
    const metodo = [
      `Sono i numeri della casella «Anno proiettato» del Confronto di Budget & Controllo, con tutti i negozi e la Sede, alla data della stampa.`,
      ...noteCostoMerce(r.correzioneMerce),
      ...(r.avvisoMerce ? [r.avvisoMerce] : []),
      ...(pn && !r.correzioneMerce?.prima ? [`Il ${anno0} dai numeri è il bilancio con la merce al costo MODA (${nf1.format(pn.mercePct * 100)}% dei ricavi, ${euroPdf(pn.merce)}) al posto di acquisti e variazione delle rimanenze (${euroPdf(pn.merceBilancio)}); il bilancio depositato chiude con ${euroPdf(pn.bilancio)}, la differenza è la valutazione del magazzino di fine anno.`] : []),
    ]
    y = fineY() + 6
    for (const p of metodo) { font(7.8); const t = doc.splitTextToSize(pulito(p), L - 2 * M); y = spazio(y, t.length * 3.5); font(7.8); colore(GRIGIO); doc.text(t, M, y); y += t.length * 3.5 + 1.5 }
  } else if (!bo && s) {
    const pn = s.prima
    const resa = risultatoStessaResa(pn, s.ricavi)
    const pareggio = puntoPareggio(s)
    const tre: { t: string; v: string; n: string; blu?: boolean }[] = []
    if (pn) tre.push({ t: `${anno0} dai numeri`, v: euroPdf(pn.risultato), n: pulito(`su ${euroPdf(pn.ricavi)} di ricavi (${nf1.format(pn.risultato / pn.ricavi * 100)}%)`) })
    tre.push({ t: `Stima ${anno}`, v: euroPdf(s.risultato), n: pulito(`su ${euroPdf(s.ricavi)} di ricavi stimati (${nf1.format(s.risultato / (s.ricavi || 1) * 100)}%)`), blu: true })
    if (resa) tre.push({ t: `Con la resa del ${anno0}`, v: euroPdf(resa.atteso), n: pulito(`ricavi stimati con il ${nf1.format(resa.pct)}% dell'anno prima`) })
    riquadri(tre)
    fraseRisultato()
    const meseC = MESI[s.meseConto - 1]
    at(doc, {
      ...stileTabella, startY: y,
      styles: { ...stileTabella.styles, fontSize: 8, cellPadding: { top: 1.1, bottom: 1.1, left: 1.5, right: 1.5 } },
      head: [['Voce', `Registrato gen-${meseC.slice(0, 3)}`, 'Mesi che mancano', `Stima ${anno}`]],
      body: [
        ['Ricavi (chiusura stimata)', '', '', euroPdf(s.ricavi)],
        [pulito(`Merce venduta al ${nomeCosto(r.correzioneMerce)} (${nf1.format(s.mercePct * 100)}% dei ricavi)`), '', '', euroPdf(-s.merce)],
        ...s.voci.map(v => [v.nome, euroPdf(v.certo), euroPdf(v.resto), euroPdf(-v.totale)]),
        ['Ammortamenti', '', '', euroPdf(-s.ammortamenti)],
        ['Imposte', '', '', euroPdf(-s.imposte)],
        [{ content: 'Risultato stimato', styles: { fontStyle: 'bold' } }, '', '', { content: euroPdf(s.risultato), styles: { fontStyle: 'bold' } }],
        ...(pareggio != null ? [[{ content: 'Punto di pareggio (ricavi che coprono tutti i costi)', styles: { textColor: GRIGIO } }, '', '', { content: euroPdf(pareggio), styles: { textColor: GRIGIO } }]] : []),
      ],
      columnStyles: { 1: { textColor: GRIGIO }, 2: { textColor: GRIGIO } },
      didParseCell: celle([1, 2, 3]),
    })
    const metodo = [
      `Come si costruisce la stima. Ricavi: incassato, più il resto del mese in corso come l'anno prima nei giorni che restano, più i mesi che mancano a budget (senza budget, l'anno prima con la crescita a parità). Merce: ricavi stimati per il costo della merce sul venduto dei report MODA${r.correzioneMerce?.ora ? ' meno gli sconti del fornitore' : ''} (${nf1.format(s.mercePct * 100)}%), senza correzioni prese dal bilancio.`,
      `Costi: quelli registrati fino a ${meseC}, l'ultimo mese con le paghe; i mesi che mancano valgono la media degli ultimi tre mesi registrati. Gli interessi delle fatture, le spese di conto e le fideiussioni sono fra le spese bancarie e finanziarie. Gli allestimenti e i lavori dei negozi contano tutti nell'anno (${euroPdf(s.allestimenti)}, quelli registrati); ammortamenti dei beni già in uso e imposte come il ${anno0}.`,
      ...noteCostoMerce(r.correzioneMerce),
      ...(r.avvisoMerce ? [r.avvisoMerce] : []),
      ...(pn && !r.correzioneMerce?.prima ? [`Il ${anno0} dai numeri è il bilancio con la merce al costo MODA (${nf1.format(pn.mercePct * 100)}% dei ricavi, ${euroPdf(pn.merce)}) al posto di acquisti e variazione delle rimanenze (${euroPdf(pn.merceBilancio)}); il bilancio depositato chiude con ${euroPdf(pn.bilancio)}, la differenza è la valutazione del magazzino di fine anno.`] : []),
    ]
    y = fineY() + 6
    font(7.8); colore(GRIGIO)
    for (const p of metodo) { font(7.8); const t = doc.splitTextToSize(pulito(p), L - 2 * M); y = spazio(y, t.length * 3.5); font(7.8); colore(GRIGIO); doc.text(t, M, y); y += t.length * 3.5 + 1.5 }
  }

  // ───── i negozi ─────
  doc.addPage(); testata()
  y = titolo('I negozi', `Ricavi ${pR}; capi, entrate e clienti ${pM}; persone in forza al ${dataPdf(r.riferimento)}. In ordine di ricavi.`, 30)
  const negozi = r.negozi.filter(n => n.ricavi.ora > 0 || n.ricavi.prima > 0).sort((a, b) => b.ricavi.ora - a.ricavi.ora)
  at(doc, {
    ...stileTabella, startY: y,
    styles: { ...stileTabella.styles, fontSize: 7.8 },
    body: negozi.map(n => [
      n.nome + (n.nuovo ? ' (nuovo)' : '') + (n.chiuso ? ' (chiuso)' : ''), n.regione || '-', euroPdf(n.ricavi.ora), varPdf(n.ricavi),
      n.crescitaParita == null ? '-' : varPdf({ ora: 100 + n.crescitaParita, prima: 100 }),
      num(n.pezzi.ora), varPdf(n.pezzi), n.ingressi.ora > 0 ? pulito(nf1.format(n.scontrini.ora / n.ingressi.ora * 100)) : '-',
      String(n.persone.ora), euroPdf(n.stima),
    ]),
    head: [['Negozio', 'Regione', 'Ricavi', 'Var.', 'A parità', 'Capi', 'Var.', 'Comprano su 100', 'Persone', 'Chiusura stimata']],
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 27 }, 1: { cellWidth: 22, fontSize: 7 }, 2: { cellWidth: 19 }, 3: { cellWidth: 14 }, 4: { cellWidth: 14 }, 5: { cellWidth: 13 }, 6: { cellWidth: 14 }, 7: { cellWidth: 16 }, 8: { cellWidth: 15 }, 9: { cellWidth: 24 } },
    didParseCell: celle([2, 3, 4, 5, 6, 7, 8, 9], [3, 4, 6]),
  })
  const topPezzi = [...negozi].filter(n => n.pezzi.ora > 0).sort((a, b) => b.pezzi.ora - a.pezzi.ora)[0]
  if (topPezzi) {
    y = spazio(fineY() + 6, 8); font(9.5); colore(SCURO)
    doc.text(pulito(`Il negozio che vende più capi è ${topPezzi.nome}, con ${num(topPezzi.pezzi.ora)} capi (${pM}).`), M, y)
  }

  // ───── schede dei negozi, anno su anno (stesse delle «Schede outlet», con l'anno prima stimato) ─────
  const sn = r.schedeNegozi
  if (sn) {
    doc.addPage(); testata()
    const mC = MESI[sn.meseConto - 1]
    const ch = sn.chiusura, chiude = !!ch.ora
    y = titolo('Schede dei negozi, anno su anno', chiude
      ? `Gennaio-${mC}, ${anno0} contro ${anno}, stessi mesi, poi la quota di ogni negozio dei costi generali e della fine dell'anno: sommate, le schede danno il risultato dell'anno${sn.chiusi.length ? ` (nel ${anno0} senza i negozi chiusi)` : ''}. Importi senza IVA.`
      : `Gennaio-${mC}, ${anno0} contro ${anno}, stessi mesi. Importi senza IVA, prima di allestimenti, ammortamenti, interessi e imposte.`, 30)
    const W = (L - 2 * M - 6) / 2, HC = chiude ? 65 : 48
    const eO = (v: number | null) => (v == null ? '-' : euroPdf(v))
    const coloreRis = (v: number | null) => colore(v == null ? GRIGIO : v >= 0 ? VERDE : ROSSO)
    sn.schede.forEach((s, i) => {
      const col = i % 2
      if (col === 0 && i > 0) y += HC + 3.5
      if (col === 0) y = spazio(y, HC)
      const x = M + col * (W + 6), y0 = y
      const aperto = s.ricavi.prima > 0
      doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.3); doc.roundedRect(x, y0, W, HC, 2, 2)
      doc.setFillColor(BLU[0], BLU[1], BLU[2]); doc.rect(x + 0.6, y0 + 0.3, W - 1.2, 1, 'F')
      font(10, true); colore(SCURO); doc.text(pulito(s.nome), x + 4, y0 + 7)
      if (!aperto || s.mesi.ora === 0) { font(7); colore(GRIGIO); doc.text(aperto ? 'chiuso' : `nuovo nel ${anno}`, x + W - 4, y0 + 7, { align: 'right' }) }
      font(13, true); colore(SCURO); doc.text(euroPdf(s.ricavi.ora), x + 4, y0 + 14)
      font(7.5); colore(GRIGIO)
      doc.text(aperto ? pulito(`${varPdf(s.ricavi)} · ${anno0}: ${euroPdf(s.ricavi.prima)}`) : `nessun incasso nel ${anno0}`, x + W - 4, y0 + 14, { align: 'right' })
      const media = s.mediaMese.ora != null ? ` · al mese ${s.mediaMese.prima != null ? euroPdf(s.mediaMese.prima) + ' > ' : ''}${euroPdf(s.mediaMese.ora)}` : ''
      doc.text(pulito(`Mesi aperti ${aperto ? s.mesi.prima + ' > ' : ''}${s.mesi.ora}${media}`), x + 4, y0 + 19)
      const cP = x + W - 30, cO = x + W - 4
      font(7, true); colore(GRIGIO)
      doc.text(`${anno0}${sn.conPrima && aperto ? ' (stima)' : ''}`, cP, y0 + 24, { align: 'right' }); doc.text(String(anno), cO, y0 + 24, { align: 'right' })
      const righe: [string, number | null, number | null, boolean][] = [
        ['Ricavi', aperto ? s.ricavi.prima : null, s.ricavi.ora, false],
        ['Costo della merce', s.merce.prima, s.merce.ora, true],
        ['Personale, affitto e spese', aperto && sn.conPrima ? s.costi.prima : null, s.costi.ora, true],
        ['Quota sede', aperto && sn.conPrima ? s.sede.prima : null, s.sede.ora, true],
      ]
      // con il risultato dell'anno: «dopo la sede» in grassetto, poi allestimenti e costi generali
      const grassetto = righe.length
      if (chiude) {
        righe.push(['Dopo la sede', aperto ? s.risultato.prima : null, s.risultato.ora, false])
        righe.push(['Allestimenti', null, s.allestimenti, true])
        righe.push(['Imposte', s.imposte.prima, s.imposte.ora, true])
        righe.push(['Costi generali e fine anno', s.generali.prima == null ? null : -s.generali.prima, s.generali.ora == null ? null : -s.generali.ora, true])
      }
      righe.forEach(([voce, a, b, meno], k) => {
        const yy = y0 + 28 + k * 3.9
        const bold = chiude && k === grassetto
        doc.setDrawColor(241, 245, 249); doc.line(x + 4, yy - 2.8, x + W - 4, yy - 2.8)
        font(7.5, bold); colore(SCURO); doc.text(voce, x + 4, yy)
        if (bold) coloreRis(a); else colore(GRIGIO)
        doc.text(a == null ? '-' : euroPdf(meno ? -a : a), cP, yy, { align: 'right' })
        if (bold) coloreRis(b); else colore(SCURO)
        doc.text(b == null ? '-' : euroPdf(meno ? -b : b), cO, yy, { align: 'right' })
      })
      const fin = chiude ? s.finale : s.risultato
      const yr = y0 + HC - 8
      const neg = (fin.ora ?? 0) < 0
      doc.setFillColor(neg ? 254 : 248, neg ? 242 : 250, neg ? 242 : 252); doc.roundedRect(x + 3, yr, W - 6, 7, 1.5, 1.5, 'F')
      font(7.5); colore(GRIGIO); doc.text(chiude ? "Risultato dell'anno" : 'Risultato dopo la sede', x + 5, yr + 4.7)
      if (aperto) { font(7.5, true); coloreRis(fin.prima); doc.text(pulito(eO(fin.prima) + ' >'), cP, yr + 4.7, { align: 'right' }) }
      font(9, true); coloreRis(fin.ora); doc.text(eO(fin.ora), cO - 1, yr + 4.9, { align: 'right' })
    })
    y += HC + 7
    const t = sn.totale
    if (ch.ora) {
      y = spazio(y, 30)
      const passaggi: string[][] = [
        [`Negozi dopo la sede (gennaio-${mC})`, ch.prima ? euroPdf(t.risultato.prima) : '-', euroPdf(t.risultato.ora)],
        ['Allestimenti dei negozi', ch.prima ? euroPdf(0) : '-', euroPdf(-ch.ora.allestimenti)],
        ["Imposte dell'anno, divise sui ricavi", ch.prima ? euroPdf(-ch.prima.imposte) : '-', euroPdf(-ch.ora.imposte)],
        ['Costi generali e fine anno, divisi sui ricavi', ch.prima ? euroPdf(ch.prima.generali) : '-', euroPdf(ch.ora.generali)],
        ["Risultato dell'anno", ch.prima ? euroPdf(ch.prima.risultato) : '-', euroPdf(ch.ora.risultato)],
      ]
      at(doc, {
        ...stileTabella, startY: y,
        head: [['Tutti i negozi, dalle schede al risultato', String(anno0), String(anno)]],
        body: passaggi,
        columnStyles: { 1: { cellWidth: 32 }, 2: { cellWidth: 32 } },
        didParseCell: (d: { section: string; row: { index: number }; column: { index: number }; cell: { text: string[]; styles: { textColor: unknown; halign: string; fontStyle: string } } }) => {
          if (d.column.index > 0) d.cell.styles.halign = 'right'
          if (d.section === 'body' && d.row.index === passaggi.length - 1) {
            d.cell.styles.fontStyle = 'bold'
            const tx = d.cell.text.join('')
            if (d.column.index > 0 && tx !== '-') d.cell.styles.textColor = tx.startsWith('-') ? ROSSO : VERDE
          }
        },
      })
      y = fineY() + 5
    } else {
      y = spazio(y, 20)
      font(9, true); colore(SCURO); doc.text('Tutti i negozi, dopo la sede', M, y)
      font(8.5); colore(GRIGIO); doc.text(pulito(`ricavi ${euroPdf(t.ricavi.prima)} > ${euroPdf(t.ricavi.ora)}`), L - M - 62, y, { align: 'right' })
      if (sn.conPrima) { font(9, true); coloreRis(t.risultato.prima); doc.text(pulito(euroPdf(t.risultato.prima) + ' >'), L - M - 28, y, { align: 'right' }) }
      font(9, true); coloreRis(t.risultato.ora); doc.text(euroPdf(t.risultato.ora), L - M, y, { align: 'right' })
      y += 6
    }
    const note: string[] = []
    if (sn.ricaviDopo > 0 || sn.ricaviSenzaModa > 0) note.push(`Le schede contano i ricavi da gennaio a ${mC}, l'ultimo mese con le paghe: ${euroPdf(t.ricavi.ora)}. Il totale dei ricavi della prima pagina (${euroPdf(r.ricavi.ora)}, ${pR}) comprende anche gli incassi dopo ${mC}, ${euroPdf(sn.ricaviDopo)}${sn.ricaviSenzaModa > 0 ? `, e i ricavi dei negozi senza report MODA, ${euroPdf(sn.ricaviSenzaModa)}` : ''}. Restano fuori dalle schede perché i loro costi non ci sono ancora${chiude ? ', ma entrano nel risultato dell\'anno con i costi generali e fine anno' : ''}.`)
    note.push(`Il ${anno} viene dai costi veri: paghe, fatture e affitti di ogni negozio. La merce è al ${nomeCosto(r.correzioneMerce)}, la sede è divisa sui ricavi.`)
    note.push(sn.conPrima
      ? `Il ${anno0} è una stima: ricavi e merce sono veri, ma di quell'anno non ci sono paghe e fatture divise per negozio, solo il bilancio dell'azienda. I suoi costi (personale, servizi, affitti e oneri diversi, ${euroPdf(sn.costiPrima)} per gennaio-${mC}) sono divisi in proporzione a quanto costa ogni negozio al mese nel ${anno}, per i mesi in cui era aperto nel ${anno0}. ${sn.chiusi.length ? `Negozi chiusi prima del ${anno}, fuori dalle schede e da questi totali: ${sn.chiusi.join(', ')}. La loro parte del ${anno0} non passa agli altri negozi, quindi il totale ${anno0} qui è diverso dal risultato dell'azienda.` : "Sommate, le schede tornano al conto dell'azienda."}`
      : `Manca il bilancio del ${anno0}: il risultato di quell'anno non si può stimare, restano ricavi e merce.`)
    if (ch.ora) note.push(`Il risultato dell'anno ${anno} è ${ch.ora.fonte === 'budget' ? "l'anno proiettato di Budget & Controllo" : "la stima dell'anno"}${ch.prima ? `, quello del ${anno0} è il bilancio${r.correzioneMerce?.prima ? '' : ' rifatto dai numeri (merce al costo MODA)'}` : ''}. Gli allestimenti vanno al negozio che li ha avuti. Il resto della differenza (allestimenti della sede, ammortamenti, interessi, imposte e i mesi dopo ${mC}) è diviso fra i negozi in proporzione ai ricavi: così la somma delle schede è il risultato dell'anno.`)
    if (sn.senzaModa.length) note.push(`Senza report MODA con gli importi: ${sn.senzaModa.join(', ')}. Per loro il risultato non si calcola: i loro ricavi restano fuori dal totale, i loro costi no, come nel conto della Dashboard.`)
    for (const p of note) { font(7.8); const tt = doc.splitTextToSize(pulito(p), L - 2 * M); y = spazio(y, tt.length * 3.5); font(7.8); colore(GRIGIO); doc.text(tt, M, y); y += tt.length * 3.5 + 1.5 }
  }

  // ───── i negozi uno per uno: conto dell'anno e margine sulla merce ─────
  const cn = r.contoNegozi
  if (cn) {
    doc.addPage(); testata()
    const mC = MESI[cn.meseConto - 1], mM = MESI[cn.meseModa - 1]
    y = titolo('I negozi uno per uno', `Quanto lascia ogni negozio da gennaio a ${mC} ${anno} (ultimo mese con le paghe). Importi senza IVA, in ordine di quanto lascia.`, 30)
    const eO = (v: number | null) => (v == null ? '-' : euroPdf(v))
    const tot = cn.totale
    const sedeTot = cn.sede ? cn.sede.personale + cn.sede.affitto + cn.sede.spese : 0
    const pctR = (v: number | null, den: number) => (v != null && den > 0 ? pulito(nf1.format(v / den * 100)) + '%' : '-')
    const body = cn.righe.map(x => [x.nome + (x.nuovo ? ' (nuovo)' : ''), euroPdf(x.ricavi), eO(x.merce), euroPdf(x.personale), x.affitto ? euroPdf(x.affitto) : x.ricavi > 0 ? 'non registrato' : '-', euroPdf(x.spese), eO(x.lascia), pctR(x.lascia, x.ricavi), x.allestimenti ? euroPdf(x.allestimenti) : '-'])
    body.push(['Tutti i negozi', euroPdf(tot.ricavi), euroPdf(tot.merce), euroPdf(tot.personale), euroPdf(tot.affitto), euroPdf(tot.spese), euroPdf(tot.lascia), pctR(tot.lascia, tot.ricavi), euroPdf(tot.allestimenti)])
    if (cn.sede) body.push(['Sede', '-', '-', euroPdf(cn.sede.personale), euroPdf(cn.sede.affitto), euroPdf(cn.sede.spese), euroPdf(-sedeTot), '', cn.sede.allestimenti ? euroPdf(cn.sede.allestimenti) : '-'])
    body.push(['Dopo la sede', '', '', '', '', '', euroPdf(tot.lascia - sedeTot), '', euroPdf(tot.allestimenti + (cn.sede?.allestimenti || 0))])
    const nRighe = cn.righe.length
    at(doc, {
      ...stileTabella, startY: y,
      styles: { ...stileTabella.styles, fontSize: 7.8 },
      head: [['Negozio', 'Ricavi', 'Merce', 'Personale', 'Affitto', 'Altre spese', 'Lascia', 'Sui ricavi', 'Allestimenti']],
      body,
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 34 } },
      didParseCell: (d: { section: string; row: { index: number }; column: { index: number }; cell: { text: string[]; styles: { textColor: unknown; halign: string; fontStyle: string } } }) => {
        if (d.column.index > 0) d.cell.styles.halign = 'right'
        if (d.section !== 'body') return
        if (d.row.index >= nRighe) d.cell.styles.fontStyle = 'bold'
        const t = d.cell.text.join('')
        if (d.column.index === 6 && t !== '-') d.cell.styles.textColor = t.startsWith('-') ? ROSSO : VERDE
        if (d.column.index === 4 && t === 'non registrato') d.cell.styles.textColor = [180, 83, 9]
      },
    })
    const note = [`Lascia = ricavi meno merce al ${nomeCosto(r.correzioneMerce)}, personale, affitto e altre spese. Gli allestimenti sono a parte, perché si pagano una volta sola. Il personale comprende la quota dell'amministratore, divisa in proporzione ai ricavi.`]
    const nuovi = cn.righe.filter(x => x.nuovo && x.mesiConto > 0 && x.mesiConto < cn.meseConto).map(x => `${x.nome} (${x.mesiConto} ${x.mesiConto === 1 ? 'mese' : 'mesi'})`)
    if (nuovi.length) note.push(`Aperti durante l'anno: ${nuovi.join(', ')}. Per loro il numero comprende i costi prima dell'apertura e dice ancora poco su come rende il negozio.`)
    const senzaAffitto = cn.righe.filter(x => x.ricavi > 0 && !x.affitto).map(x => x.nome)
    if (senzaAffitto.length) note.push(`Senza fatture d'affitto registrate: ${senzaAffitto.join(', ')}.`)
    const senzaModa = cn.righe.filter(x => x.merce == null && x.ricavi > 0).map(x => x.nome)
    if (senzaModa.length) note.push(`Senza report MODA con gli importi: ${senzaModa.join(', ')}. Per loro «Lascia» non si calcola e i loro ricavi restano fuori dal totale.`)
    y = fineY() + 4
    for (const p of note) { font(7.8); const t = doc.splitTextToSize(pulito(p), L - 2 * M); y = spazio(y, t.length * 3.5); font(7.8); colore(GRIGIO); doc.text(t, M, y); y += t.length * 3.5 + 1.5 }

    const confronto = cn.confronto
    y = spazio(y + 8, 50)
    y = titolo(`Ricavi e margine sulla merce, ${anno} contro ${anno0}`, `Gennaio-${mM}. Margine = ricavi meno merce al ${nomeCosto(r.correzioneMerce)} di quell'anno. «Al mese» divide per i mesi in cui il negozio ha incassato.`, y)
    const alMese = (v: number, m: number) => (v > 0 && m > 0 ? euroPdf(v / m) : '-')
    const pc = (v: number | null) => (v == null ? '-' : pulito(nf1.format(v * 100)))
    at(doc, {
      ...stileTabella, startY: y,
      styles: { ...stileTabella.styles, fontSize: 7.4 },
      head: [['Negozio', 'Mesi', `Ricavi ${anno0}`, `Ricavi ${anno}`, 'Var.', `Al mese ${anno0}`, `Al mese ${anno}`, 'Merce % sui ricavi', `Margine ${anno0}`, `Margine ${anno}`]],
      body: confronto.map(x => { const q = x.confronto; return [
        x.nome, `${q.mesi.prima || '-'} > ${q.mesi.ora || '-'}`, q.ricavi.prima ? euroPdf(q.ricavi.prima) : '-', q.ricavi.ora ? euroPdf(q.ricavi.ora) : '-',
        q.ricavi.prima > 0 && q.ricavi.ora > 0 ? varPdf(q.ricavi) : q.ricavi.ora > 0 ? 'nuovo' : '-',
        alMese(q.ricavi.prima, q.mesi.prima), alMese(q.ricavi.ora, q.mesi.ora), `${pc(q.mercePct.prima)} > ${pc(q.mercePct.ora)}`, eO(q.margine.prima), eO(q.margine.ora),
      ] }),
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 25 }, 1: { cellWidth: 14 }, 7: { cellWidth: 20 } },
      didParseCell: celle([1, 2, 3, 4, 5, 6, 7, 8, 9], [4]),
    })
    y = spazio(fineY() + 4, 8); font(7.8); colore(GRIGIO)
    const t = doc.splitTextToSize(pulito(`Il conto del ${anno0} negozio per negozio è nelle schede delle pagine prima, stimato in proporzione dal bilancio dell'azienda.`), L - 2 * M)
    doc.text(t, M, y)
    y += t.length * 3.5
  }

  // ───── mese per mese ─────
  y = spazio((cn ? y : fineY()) + 16, 60)
  y = titolo('Mese per mese', `Ricavi senza IVA e capi venduti di ogni mese, ${anno} contro ${anno0}.${r.meseParziale ? ` ${MESI[r.meseUltimo - 1].charAt(0).toUpperCase() + MESI[r.meseUltimo - 1].slice(1)} ${anno} è fino al giorno ${r.giornoUltimo}.` : ''}`, y)
  const corto = (v: number) => (v ? (v >= 1000 ? pulito(nf0.format(Math.round(v / 1000))) + 'k' : num(v)) : '-')
  at(doc, {
    ...stileTabella, startY: y,
    styles: { ...stileTabella.styles, fontSize: 7, cellPadding: { top: 1.4, bottom: 1.4, left: 0.8, right: 0.8 } },
    head: [['', ...MESI.map(m => m.slice(0, 3))]],
    body: [
      [`Ricavi ${anno} (€)`, ...r.mesi.ricavi.map((v, i) => (r.mesiDaCaricare.includes(i + 1) ? 'da caricare' : corto(v)))],
      [`Ricavi ${anno0} (€)`, ...r.mesi.ricavi0.map(corto)],
      [`Capi ${anno}`, ...r.mesi.pezzi.map(v => (v ? num(v) : '-'))],
      [`Capi ${anno0}`, ...r.mesi.pezzi0.map(v => (v ? num(v) : '-'))],
    ],
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 26 } },
    didParseCell: (d: { section: string; row: { index: number }; column: { index: number }; cell: { styles: { textColor: unknown; halign: string } } }) => {
      if (d.column.index > 0) d.cell.styles.halign = 'right'
      if (d.section === 'body' && d.row.index % 2 === 1) d.cell.styles.textColor = GRIGIO
      if (d.section === 'body' && d.row.index === 0 && r.mesiDaCaricare.includes(d.column.index)) d.cell.styles.textColor = [180, 83, 9]
    },
  })
  y = spazio(fineY() + 4, 6); font(7); colore(GRIGIO); doc.text('k = migliaia di euro.', M, y)

  // piè di pagina su tutte le pagine
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); font(7); colore(GRIGIO)
    doc.text(pulito(`${o.azienda} · Relazione ai soci ${anno} · dati al ${dataPdf(r.riferimento)}`), M, H - 9)
    doc.text(`${i} / ${n}`, L - M, H - 9, { align: 'right' })
  }
  return doc
}
