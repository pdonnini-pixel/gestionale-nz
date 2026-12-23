import { describe, it, expect } from 'vitest'
import { costruisciCruscotto, type DatiCruscottoRaw } from './cruscotto'
import { costruisciRelazione, frasiAssemblea, type DatiRelazioneRaw, type Relazione } from './relazioneSoci'
import { contoSpiegato, frasiNegozio, tabellaRicavi, type RisultatoInserito } from './risultatoSpiegato'
import { creaPdfRelazione, soloPdf } from './stampaRelazioneSoci'

// Numeri inventati. ALFA: 1.000 al mese nel 2025, 800 nel 2026. GAMMA: chiuso a marzo 2025.
function relazione(cambia: (c: DatiCruscottoRaw, r: DatiRelazioneRaw) => void = () => {}): Relazione {
  const fine = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`
  const c: DatiCruscottoRaw = {
    anno: 2026, oggi: '2026-12-31',
    negozi: [
      { id: 'A', code: 'A', name: 'ALFA', cc: 'alfa', tipo: 'outlet', attivo: true, apertura: '2020-01-01', chiusura: null },
      { id: 'G', code: 'G', name: 'GAMMA', cc: 'gamma', tipo: 'outlet', attivo: false, apertura: '2020-01-01', chiusura: '2025-03-10' },
    ],
    ricavi: [], budget: [], moda: [], personale: [], costi: [], liquidita: null, scaduto: null,
  }
  for (let m = 1; m <= 12; m++) {
    c.ricavi.push({ o: 'A', y: 2025, m, netto: 1000, lordo: 1220, ultimo: fine(2025, m) }, { o: 'A', y: 2026, m, netto: m === 6 ? 300 : m === 2 ? 1300 : 800, lordo: 976, ultimo: fine(2026, m) })
    if (m <= 3) c.ricavi.push({ o: 'G', y: 2025, m, netto: 500, lordo: 610, ultimo: fine(2025, m) })
    c.moda!.push({ o: 'A', y: 2025, m, ingressi: 100, scontrini: 10, vendite: 1000, costo: 500, listino: 1000 }, { o: 'A', y: 2026, m, ingressi: 80, scontrini: 10, vendite: 800, costo: 400, listino: 800 })
    c.personale.push({ o: 'A', f: '1', m, costo: 100, amm: 0, dip: 1 })
  }
  const r: DatiRelazioneRaw = {
    anno: 2026, oggi: '2026-12-31', riferimento: '2026-12-31',
    negozi: [{ id: 'A', citta: 'Firenze', provincia: 'FI', regione: null, mq: null }], pezzi: [],
    moda_anno: [{ y: 2025, vendite: 12000, costo: 6000 }, { y: 2026, vendite: 9600, costo: 4800 }], persone: [],
    costi: Array.from({ length: 12 }, (_, i) => ({ m: i + 1, g: 'personale', v: 100 })),
    bilancio: [{ y: 2025, voce: 'ricavi_vendite', v: 14000 }, { y: 2025, voce: 'utile_netto', v: -500 }, { y: 2025, voce: 'materie_prime', v: 6000 }],
  }
  cambia(c, r)
  return costruisciRelazione(costruisciCruscotto(c), r)
}
const inserito = (x: Partial<RisultatoInserito> = {}): RisultatoInserito => ({ risultato: -9000, ricavi: 10000, voci: [{ nome: 'Giacenze', importo: 3000 }, { nome: 'Lavori', importo: 500 }], aggiornato: '2026-12-22T10:00:00Z', ...x })

describe('contoSpiegato', () => {
  it('dal risultato della contabilità, un passo alla volta', () => {
    const k = contoSpiegato(relazione(), inserito())!
    expect(k.risultato).toBe(-9000)
    expect(k.gestione).toBe(-5500)
    // vendite: 14.000 → 10.000, merce 50 su 100 → guadagno mancato 2.000
    expect(k.vendite).toEqual({ ricavi: { ora: 10000, prima: 14000 }, calo: 4000, mercePct: 50, merce: 2000, guadagno: 2000, fonteRicavi: 'previsione', parita: -3500 })
    expect(k.risultatoPrima).toBe(-500)
  })
  it('senza il risultato non inventa niente, anche con le voci scritte', () => {
    expect(contoSpiegato(relazione(), null)).toBeNull()
    expect(contoSpiegato(relazione(), inserito({ risultato: null }))).toBeNull()
  })
  it('senza i ricavi della previsione usa la chiusura stimata; con vendite in crescita il passo sparisce', () => {
    const r = relazione()
    expect(contoSpiegato(r, inserito({ ricavi: null }))!.vendite!.ricavi.ora).toBeCloseTo(r.stimaAnno)
    const su = contoSpiegato(r, inserito({ ricavi: 20000 }))!
    expect(su.vendite).toBeNull(); expect(su.gestione).toBe(-5500)
  })
  it('con il bilancio dell\'anno si parte dal bilancio e le voci restano', () => {
    const r = relazione((_, x) => { x.bilancio.push({ y: 2026, voce: 'ricavi_vendite', v: 9800 }, { y: 2026, voce: 'utile_netto', v: -8000 }) })
    const k = contoSpiegato(r, inserito())!
    expect(k.fonte).toBe('bilancio'); expect(k.gestione).toBe(-4500); expect(k.vendite!.ricavi.ora).toBe(9800)
    expect(contoSpiegato(r, null)).toBeNull()
  })
  it('le frasi dicono una sola cifra del risultato: quella della contabilità, se è scritta', () => {
    const r = relazione()
    const stima = (f: string[]) => f.filter(x => x.startsWith('La stima del risultato')).length
    expect(stima(frasiAssemblea(r))).toBe(1)
    const f = frasiAssemblea({ ...r, contoSpiegato: contoSpiegato(r, inserito()) })
    expect(stima(f)).toBe(0)
    expect(f).toContain('Per il 2026 la contabilità prevede una perdita di 9.000 €, contro una perdita di 500 € del 2025. Senza i costi straordinari la gestione dà una perdita di 5.500 €.')
  })
})

describe('tabellaRicavi', () => {
  it('con il conto: anno intero, chiusi compresi, e la somma è il calo del conto', () => {
    const r = relazione(); r.contoSpiegato = contoSpiegato(r, inserito({ risultato: -9000.4, ricavi: 10000.6 }))
    const t = tabellaRicavi(r), v = r.contoSpiegato!.vendite!
    // Alfa 12.000 → 9.600, Gamma 1.500 → 0, il resto di 14.000 → 10.001 è fuori dai negozi
    expect(t.righe).toEqual([
      { nome: 'Alfa', ricavi: { ora: 9600, prima: 12000 }, chiuso: false, altro: false },
      { nome: 'Gamma', ricavi: { ora: 0, prima: 1500 }, chiuso: true, altro: false },
      { nome: 'Altri ricavi', ricavi: { ora: 401, prima: 500 }, chiuso: false, altro: true },
    ])
    expect(t.righe.reduce((s, x) => s + x.ricavi.prima - x.ricavi.ora, 0)).toBe(v.calo)
    // le righe scritte sommano all'euro
    expect(r.contoSpiegato!.gestione + v.calo - v.merce).toBe(v.parita)
  })
  it('pochi euro di arrotondamento non diventano una riga, e la nota dice da dove viene la differenza', () => {
    const r = relazione(); r.contoSpiegato = contoSpiegato(r, inserito({ ricavi: 9601 }))
    const t = tabellaRicavi(r)
    expect(t.righe[0].ricavi.ora).toBe(9601); expect(t.righe[2].ricavi).toEqual({ ora: 0, prima: 500 })
    expect(t.nota).toContain('bilancio 2025'); expect(t.nota).not.toContain('previsti'); expect(t.stimata).toBe(true)
    r.bilancioPrima = null; r.contoSpiegato = contoSpiegato(r, inserito({ ricavi: null }))
    const s = tabellaRicavi(r)
    expect(s.nota).toBeNull(); expect(s.righe).toHaveLength(2)
  })
  it('con il bilancio dell\'anno non si parla di stima né di previsione', () => {
    const r = relazione((_, d) => { d.bilancio.push({ y: 2026, voce: 'ricavi_vendite', v: 10000 }, { y: 2026, voce: 'utile_netto', v: -9000 }) })
    r.contoSpiegato = contoSpiegato(r, inserito())
    const t = tabellaRicavi(r)
    expect(t.stimata).toBe(false); expect(t.nota).toContain('bilancio 2026'); expect(t.nota).not.toContain('previsti')
  })
  it('senza il conto un negozio nuovo entra nel totale', () => {
    const r = relazione()
    r.negozi.push({ ...r.negozi[0], id: 'N', nome: 'Nuovo', nuovo: true, ricavi: { ora: 5000, prima: 0 } })
    expect(tabellaRicavi(r).totale).toEqual({ ora: 14600, prima: 13500 })
  })
  it('senza il conto: stesso periodo, chiusi compresi', () => {
    const t = tabellaRicavi(relazione())
    expect(t.anno).toBe(false); expect(t.totale).toEqual({ ora: 9600, prima: 13500 })
  })
})

describe('confrontoNegozi', () => {
  it('solo i negozi aperti nei due anni, con ingressi, conversione, scontrino e mesi', () => {
    const r = relazione()
    expect(r.confrontoNegozi.map(x => x.nome)).toEqual(['Alfa'])
    expect(r.negoziChiusiPrima.map(x => x.nome)).toEqual(['Gamma'])
    const a = r.confrontoNegozi[0]
    expect(a.differenza).toBe(-2400)
    expect(a.ingressi).toEqual({ ora: 960, prima: 1200 })
    expect(a.suCento!.ora).toBeCloseTo(12.5); expect(a.suCento!.prima).toBeCloseTo(10)
    expect(a.scontrinoMedio!.ora).toBeCloseTo(80); expect(a.scontrinoMedio!.prima).toBeCloseTo(100)
    expect(frasiNegozio(a)).toEqual([
      'È entrato il 20,0% di persone in meno (960 contro 1.200).',
      "Su 100 persone che entrano comprano in 12,5, l'anno prima in 10,0.",
      'Lo scontrino medio è di 80 €, era di 100 €.',
      'Il mese peggiore è giugno (700 € in meno), il migliore è febbraio (300 € in più).',
    ])
  })
  it("l'articolo si elide davanti a 8, 11, 80 e 1", () => {
    const a = relazione().confrontoNegozi[0]
    const f = (ora: number) => frasiNegozio({ ...a, ingressi: { ora, prima: 1000 } })[0]
    expect(f(920)).toContain("l'8,0%"); expect(f(890)).toContain("l'11,0%"); expect(f(200)).toContain("l'80,0%"); expect(f(985)).toContain("l'1,5%")
    expect(f(820)).toContain('il 18,0%'); expect(f(900)).toContain('il 10,0%')
  })
  it('se manca un mese MODA non scrive persone e scontrini', () => {
    const r = relazione(c => { c.moda = c.moda!.filter(x => !(x.y === 2025 && x.m === 4)) })
    const a = r.confrontoNegozi[0]
    expect(a.ingressi).toBeNull(); expect(a.suCento).toBeNull(); expect(a.scontrinoMedio).toBeNull()
  })
})

describe('PDF', () => {
  it('toglie dai nomi scritti a mano i caratteri che il font non ha', () => {
    expect(soloPdf('Lavori – città → «Alfa» 🙂')).toBe('Lavori - città  «Alfa»')
  })
  it('ha la pagina del conto spiegato', async () => {
    const r = relazione()
    const doc = await creaPdfRelazione({ ...r, contoSpiegato: contoSpiegato(r, inserito()) }, [], { marchio: 'testo', azienda: 'Prova' })
    const t = doc.output()
    expect(t).toContain('della gestione'); expect(t).toContain('contro l\'anno prima')
  })
})
