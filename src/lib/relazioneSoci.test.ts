import { describe, it, expect } from 'vitest'
import { costruisciCruscotto, somma, type DatiCruscottoRaw } from './cruscotto'
import {
  regioneDelNegozio, stimaRisultato, risultatoStessaResa, puntoPareggio, costruisciRelazione, frasiAssemblea, variazione, schedeNegozi,
  type DatiRelazioneRaw,
} from './relazioneSoci'

describe('regioneDelNegozio', () => {
  it('usa la regione scritta, altrimenti la ricava dalla provincia', () => {
    expect(regioneDelNegozio('Lazio', 'FI')).toBe('Lazio')
    expect(regioneDelNegozio(null, 'sp')).toBe('Liguria')
    expect(regioneDelNegozio('', 'UD')).toBe('Friuli Venezia Giulia')
    expect(regioneDelNegozio(null, 'BS')).toBe('Lombardia')
    expect(regioneDelNegozio(null, 'AR')).toBe('Toscana')
    expect(regioneDelNegozio(null, 'XX')).toBeNull()
    expect(regioneDelNegozio(null, null)).toBeNull()
  })
})

describe('stimaRisultato', () => {
  // paghe fino a ottobre: 100 al mese; affitti 50 al mese, ultimi tre mesi 80
  const costi = [
    ...Array.from({ length: 10 }, (_, i) => ({ m: i + 1, g: 'personale', v: 100 })),
    ...Array.from({ length: 7 }, (_, i) => ({ m: i + 1, g: 'locazione', v: 50 })),
    { m: 8, g: 'locazione', v: 80 }, { m: 9, g: 'locazione', v: 80 }, { m: 10, g: 'locazione', v: 80 },
    { m: 11, g: 'locazione', v: 999 }, // novembre incompleto: fuori dal periodo certo
    { m: 3, g: 'allestimenti', v: 500 },
    { m: 5, g: 'costo_venduto', v: 9999 }, // la merce viene da MODA, non dalle fatture
  ]
  const s = stimaRisultato({
    ricavi: 10000, costi,
    modaAnno: { vendite: 1000, costo: 400 }, modaPrima: { vendite: 1000, costo: 500 },
    bilancioPrima: { ricavi_vendite: 2000, materie_prime: 900, variazione_rimanenze: -100, totale_ammortamenti: 60, oneri_finanziari: 30, proventi_finanziari: 10, imposte: 20, utile_netto: -50 },
  })!
  it('usa i mesi fino alle ultime paghe e la media degli ultimi tre per i mesi che mancano', () => {
    expect(s.meseConto).toBe(10)
    const pers = s.voci.find(v => v.nome === 'Personale dipendente')!
    expect(pers.certo).toBe(1000); expect(pers.resto).toBe(200)
    const aff = s.voci.find(v => v.nome === 'Affitti')!
    expect(aff.certo).toBe(590); expect(aff.resto).toBe(160)
  })
  it('merce al costo MODA dell\'anno, senza correzioni dal bilancio', () => {
    expect(s.mercePct).toBeCloseTo(0.4)
    expect(s.merce).toBeCloseTo(4000)
  })
  it('allestimenti tutti nell\'anno, ammortamenti e imposte come l\'anno prima, niente interessi doppi', () => {
    expect(s.allestimenti).toBe(500)
    expect(s.voci.find(v => v.nome.startsWith('Allestimenti'))!.totale).toBe(500)
    expect(s.ammortamenti).toBe(60)
    expect(s.imposte).toBe(20)
    // 10000 - 4000 - (1200 + 750 + 500) - 60 - 20
    expect(s.risultato).toBeCloseTo(3470)
  })
  it('anno prima dai numeri: il bilancio con la merce al costo MODA invece di acquisti e rimanenze', () => {
    // bilancio -50; merce del bilancio 900 - 100 = 800; MODA 50% di 2000 = 1000 → -50 + 800 - 1000
    expect(s.prima!.risultato).toBeCloseTo(-250)
    expect(s.prima!.merceBilancio).toBe(800)
    expect(s.prima!.bilancio).toBe(-50)
  })
  it('senza paghe o senza MODA non stima', () => {
    expect(stimaRisultato({ ricavi: 1, costi: [{ m: 1, g: 'locazione', v: 1 }], modaAnno: { vendite: 1, costo: 1 }, modaPrima: null, bilancioPrima: null })).toBeNull()
    expect(stimaRisultato({ ricavi: 1, costi: [{ m: 1, g: 'personale', v: 1 }], modaAnno: null, modaPrima: null, bilancioPrima: null })).toBeNull()
  })
  it('punto di pareggio sui costi fissi e sul margine della merce', () => {
    // fissi 1950 + 500 + 60 = 2510; margine 1 - 0,4 = 0,6
    expect(puntoPareggio(s)).toBeCloseTo(2510 / 0.6)
  })
})

describe('risultatoStessaResa', () => {
  it('perdita dell\'anno prima in percentuale sui ricavi di quest\'anno', () => {
    const r = risultatoStessaResa({ ricavi: 1000, risultato: -100 }, 2000)!
    expect(r.pct).toBeCloseTo(-10); expect(r.atteso).toBeCloseTo(-200)
    expect(risultatoStessaResa(null, 1)).toBeNull()
  })
})

function cruscotto(): DatiCruscottoRaw {
  const ricavi = []
  for (let m = 1; m <= 12; m++) ricavi.push({ o: 'A', y: 2025, m, netto: 100, lordo: 122, ultimo: `2025-${String(m).padStart(2, '0')}-28` })
  for (let m = 1; m <= 10; m++) ricavi.push({ o: 'A', y: 2026, m, netto: 120, lordo: 146, ultimo: `2026-${String(m).padStart(2, '0')}-28` })
  for (let m = 4; m <= 10; m++) ricavi.push({ o: 'B', y: 2026, m, netto: 100, lordo: 122, ultimo: `2026-${String(m).padStart(2, '0')}-28` })
  const moda = []
  for (let m = 1; m <= 10; m++) {
    moda.push({ o: 'A', y: 2025, m, ingressi: 100, scontrini: 10, vendite: 100, costo: 50, listino: 200 })
    moda.push({ o: 'A', y: 2026, m, ingressi: 110, scontrini: 13, vendite: 120, costo: 50, listino: 200 })
    if (m >= 4) moda.push({ o: 'B', y: 2026, m, ingressi: 80, scontrini: 8, vendite: 100, costo: 40, listino: 200 })
  }
  return {
    anno: 2026, oggi: '2026-11-02',
    negozi: [
      { id: 'A', code: 'A', name: 'ALFA', cc: 'alfa', tipo: 'outlet', attivo: true, apertura: '2020-01-01', chiusura: null },
      { id: 'B', code: 'B', name: 'BETA', cc: 'beta', tipo: 'outlet', attivo: true, apertura: '2026-04-01', chiusura: null },
      { id: 'S', code: 'S', name: 'SEDE', cc: 'sede', tipo: 'sede', attivo: true, apertura: null, chiusura: null },
    ],
    ricavi, budget: [], moda, personale: [], costi: [], liquidita: null, scaduto: null,
  }
}
function relazione(): DatiRelazioneRaw {
  const pezzi = []
  for (let m = 1; m <= 10; m++) {
    pezzi.push({ o: 'A', y: 2025, m, pezzi: 20 }, { o: 'A', y: 2026, m, pezzi: 30 })
    if (m >= 4) pezzi.push({ o: 'B', y: 2026, m, pezzi: 25 })
  }
  return {
    anno: 2026, oggi: '2026-11-02', riferimento: '2026-11-02',
    negozi: [
      { id: 'A', citta: 'Firenze', provincia: 'FI', regione: null, mq: null },
      { id: 'B', citta: 'Valmontone', provincia: 'RM', regione: null, mq: null },
      { id: 'S', citta: 'Reggello', provincia: 'FI', regione: 'Toscana', mq: null },
    ],
    pezzi, moda_anno: [],
    persone: [{ o: 'A', prima: 3, ora: 4 }, { o: 'B', prima: 0, ora: 3 }, { o: 'S', prima: 2, ora: 2 }, { o: null, prima: 1, ora: 1 }],
    costi: [],
    bilancio: [{ y: 2025, voce: 'ricavi_vendite', v: 1200 }, { y: 2025, voce: 'utile_netto', v: -60 }],
  }
}

describe('costruisciRelazione', () => {
  const r = costruisciRelazione(costruisciCruscotto(cruscotto()), relazione())
  it('ricavi da inizio anno contro lo stesso periodo, negozi e nuovi negozi', () => {
    expect(r.ricavi.ora).toBe(1200 + 700); expect(r.ricavi.prima).toBeCloseTo(900 + 100 * 28 / 31) // ottobre al 28: stessi giorni
    expect(r.negoziAperti).toEqual({ ora: 2, prima: 1 })
    expect(r.negoziNuovi).toEqual(['Beta']); expect(r.ricaviNuovi).toBe(700)
  })
  it('regioni dalla provincia, con le persone della sede nella sua regione', () => {
    expect(r.regioni.map(x => x.regione)).toEqual(['Toscana', 'Lazio'])
    const tos = r.regioni[0]
    expect(tos.negozi).toEqual(['Alfa']); expect(tos.persone).toEqual({ ora: 6, prima: 5 })
    expect(r.regioni[1].persone).toEqual({ ora: 3, prima: 0 })
    expect(r.persone).toEqual({ ora: 10, prima: 6 }) // anche chi non ha un negozio
  })
  it('pezzi, ingressi e indici sugli stessi mesi MODA', () => {
    expect(r.meseModa).toBe(10)
    expect(r.pezzi).toEqual({ ora: 300 + 175, prima: 200 })
    expect(r.ingressi).toEqual({ ora: 1100 + 560, prima: 1000 })
    expect(r.conversione!.prima).toBeCloseTo(10)
    expect(r.pezziScontrino!.prima).toBeCloseTo(2)
    expect(variazione(r.pezzi)).toBeCloseTo(137.5)
  })
  it('frasi solo dai numeri veri, e mai su un confronto che peggiora', () => {
    const f = frasiAssemblea(r)
    expect(f.some(x => x.includes('da 1 a 2 negozi') && x.includes('Toscana, Lazio'))).toBe(true)
    expect(f.some(x => x.startsWith('Dal 1 gennaio al 28 ottobre'))).toBe(true)
    expect(f.some(x => x.includes('Lavorano con noi 10 persone, erano 6'))).toBe(true)
    const peggio = costruisciRelazione(costruisciCruscotto(cruscotto()), { ...relazione(), persone: [{ o: 'A', prima: 9, ora: 4 }] })
    expect(frasiAssemblea(peggio).some(x => x.includes('Lavorano con noi'))).toBe(false)
  })
  it('il risultato dell\'anno si dice sempre, anche quando peggiora', () => {
    const con = (ora: number, prima: number) => frasiAssemblea({
      ...r, proiezione: null, stima: { ...r.stima, ricavi: 1000, risultato: ora }, primaNumeri: { ...r.primaNumeri, ricavi: 1100, risultato: prima },
    } as unknown as typeof r).filter(x => x.startsWith('La stima del risultato'))
    expect(con(-300, -100)).toEqual(['La stima del risultato 2026 è una perdita di 300 €, contro una perdita di 100 € del 2025 (200 € peggio), su ricavi per 1.000 € contro 1.100 €.'])
    expect(con(50, 80)[0]).toContain('un utile di 50 €, contro un utile di 80 € del 2025 (30 € peggio)')
    expect(con(80, 50)[0]).not.toContain('peggio')
    expect(con(50, 50)).toHaveLength(1)
  })
})

describe('mesi senza ricavi caricati', () => {
  it('escono dal confronto da tutti e due i lati e la stima li conta come l\'anno prima', () => {
    const raw = cruscotto()
    raw.ricavi = raw.ricavi.filter(x => !(x.o === 'A' && x.y === 2026 && x.m === 9)) // settembre di Alfa non caricato
    const r = costruisciRelazione(costruisciCruscotto(raw), relazione())
    expect(r.mesiSenzaRicavi).toEqual([{ nome: 'Alfa', mesi: [9] }])
    expect(r.mesiDaCaricare).toEqual([9])
    const alfa = r.negozi.find(n => n.nome === 'Alfa')!
    expect(alfa.ricavi.ora).toBe(1080)
    expect(alfa.ricavi.prima).toBeCloseTo(800 + 100 * 28 / 31)
  })
})

describe('indici MODA con un mese senza ricavi', () => {
  it('scontrino medio e prezzo al capo lasciano fuori quel mese da tutti e due gli anni', () => {
    const raw = cruscotto()
    raw.ricavi = raw.ricavi.filter(x => !(x.o === 'A' && x.y === 2026 && x.m === 9))
    const r = costruisciRelazione(costruisciCruscotto(raw), relazione())
    // Alfa e Beta hanno lo stesso scontrino medio ogni mese: togliere settembre di Alfa non deve farlo calare
    const intero = costruisciRelazione(costruisciCruscotto(cruscotto()), relazione())
    expect(r.scontrinoMedio!.ora).toBeCloseTo(intero.scontrinoMedio!.ora, 0)
    expect(r.scontrinoMedio!.prima).toBeCloseTo(10)
    expect(r.prezzoPezzo!.prima).toBeCloseTo(5)
  })
  it('una regione non indicata resta in tabella ma non conta fra le regioni', () => {
    const raw = relazione()
    raw.negozi = raw.negozi.map(g => g.id === 'B' ? { ...g, provincia: null } : g)
    const r = costruisciRelazione(costruisciCruscotto(cruscotto()), raw)
    expect(r.regioni.some(x => x.regione === 'Regione non indicata')).toBe(true)
    expect(r.regioniNote.map(x => x.regione)).toEqual(['Toscana'])
  })
})

describe('affitti di competenza nella stima', () => {
  it('il trimestre pagato in anticipo copre i mesi dopo e non si stima di nuovo', () => {
    const costi = Array.from({ length: 10 }, (_, i) => ({ m: i + 1, g: 'personale', v: 100 }))
    // fatture trimestrali a gennaio, aprile, luglio, ottobre: 300 ciascuna; per competenza 100 al mese, dicembre compreso
    const fatture = [1, 4, 7, 10].map(m => ({ m, g: 'locazione', v: 300 }))
    const s = stimaRisultato({ ricavi: 1000, costi: [...costi, ...fatture], modaAnno: { vendite: 1, costo: 0.4 }, modaPrima: null, bilancioPrima: null, affittiCompetenza: Array(12).fill(100) })!
    expect(s.voci.find(v => v.nome === 'Affitti')!.totale).toBe(1200)
    const senza = stimaRisultato({ ricavi: 1000, costi: [...costi, ...fatture], modaAnno: { vendite: 1, costo: 0.4 }, modaPrima: null, bilancioPrima: null })!
    expect(senza.voci.find(v => v.nome === 'Affitti')!.totale).toBe(1400) // con la media delle fatture: due mesi in più
  })
})

describe('risultato dell\'anno da Budget & Controllo', () => {
  it('senza ricavi proiettati la proiezione non vale e il risultato resta la stima', async () => {
    const { risultatoAnno } = await import('./relazioneSoci')
    const base = { proiezione: null, stima: { ricavi: 100, risultato: -10 } } as unknown as Parameters<typeof risultatoAnno>[0]
    expect(risultatoAnno(base)).toEqual({ ricavi: 100, risultato: -10, fonte: 'stima' })
    const conBudget = { ...base, proiezione: { ricavi: 200, risultato: -20 } } as unknown as Parameters<typeof risultatoAnno>[0]
    expect(risultatoAnno(conBudget)).toEqual({ ricavi: 200, risultato: -20, fonte: 'budget' })
  })
})

describe('contoNegozi', () => {
  const neg = (id: string, name: string, apertura: string | null) => ({ id, code: id, name, cc: id, tipo: 'outlet', attivo: true, apertura, chiusura: null })
  const raw: DatiCruscottoRaw = {
    anno: 2026, oggi: '2026-12-15',
    negozi: [neg('a', 'ALFA', '2024-01-01'), neg('b', 'BETA', '2026-03-01'), { ...neg('s', 'SEDE', null), tipo: 'sede' }],
    ricavi: [
      ...[1, 2, 3].map(m => ({ o: 'a', y: 2026, m, netto: 1000, lordo: 0, ultimo: `2026-0${m}-28` })),
      ...[1, 2, 3].map(m => ({ o: 'a', y: 2025, m, netto: 800, lordo: 0, ultimo: `2025-0${m}-28` })),
      { o: 'b', y: 2026, m: 3, netto: 600, lordo: 0, ultimo: '2026-03-28' },
    ],
    budget: [],
    moda: [
      { o: 'a', y: 2026, m: 1, ingressi: 0, scontrini: 0, vendite: 100, costo: 40, listino: 0 },
      { o: 'a', y: 2025, m: 1, ingressi: 0, scontrini: 0, vendite: 100, costo: 50, listino: 0 },
      { o: 'b', y: 2026, m: 3, ingressi: 0, scontrini: 0, vendite: 100, costo: 40, listino: 0 },
    ],
    personale: [{ o: 'a', f: null, m: 3, costo: 600, amm: 0, dip: 0 }, { o: 'b', f: null, m: 3, costo: 200, amm: 0, dip: 0 }, { o: 's', f: null, m: 3, costo: 100, amm: 0, dip: 0 }],
    costi: [{ cc: null, o: 'a', m: 1, g: 'locazione', v: 300 }, { cc: null, o: 'b', m: 2, g: 'allestimenti', v: 900 }, { cc: null, o: null, m: 2, g: 'servizi', v: 50 }],
    liquidita: null, scaduto: null,
  }
  const rel: DatiRelazioneRaw = { anno: 2026, oggi: '2026-12-15', riferimento: '2026-12-15' } as DatiRelazioneRaw
  const cn = costruisciRelazione(costruisciCruscotto(raw), rel).contoNegozi!
  it('conto dell\'anno come la Dashboard, in ordine di quanto lascia, con la sede a parte', () => {
    expect(cn.meseConto).toBe(3)
    expect(cn.righe.map(x => x.nome)).toEqual(['Alfa', 'Beta'])
    const a = cn.righe[0]
    // 3000 - 40% merce - 600 personale - 300 affitto
    expect(a.lascia).toBeCloseTo(3000 - 1200 - 600 - 300)
    expect(cn.righe[1].allestimenti).toBe(900)
    expect(cn.righe[1].affitto).toBe(0)
    expect(cn.sede).toEqual({ personale: 100, affitto: 0, spese: 50, allestimenti: 0 })
  })
  it('confronto con l\'anno prima: ricavi, mesi aperti e margine sulla merce MODA di ogni anno', () => {
    const q = cn.righe[0].confronto
    expect(q.mesi).toEqual({ ora: 3, prima: 3 })
    expect(q.ricavi).toEqual({ ora: 3000, prima: 2400 })
    expect(q.margine.ora).toBeCloseTo(1800); expect(q.margine.prima).toBeCloseTo(1200)
    expect(cn.righe[1].confronto.ricavi.prima).toBe(0)
    expect(cn.righe[1].confronto.margine.prima).toBeNull()
  })
  it('totale come il conto ad oggi anche con un negozio senza MODA', () => {
    const raw2: DatiCruscottoRaw = {
      ...raw,
      negozi: [...raw.negozi, neg('c', 'GAMMA', '2024-01-01')],
      ricavi: [...raw.ricavi, { o: 'c', y: 2026, m: 2, netto: 500, lordo: 0, ultimo: '2026-02-28' }],
      personale: [...raw.personale, { o: 'c', f: null, m: 2, costo: 70, amm: 0, dip: 0 }],
    }
    const r2 = costruisciRelazione(costruisciCruscotto(raw2), rel)
    const g = r2.contoNegozi!.righe.find(x => x.nome === 'Gamma')!
    expect(g.lascia).toBeNull()
    const t = r2.contoNegozi!.totale, sede = r2.contoNegozi!.sede!
    expect(t.lascia - (sede.personale + sede.affitto + sede.spese)).toBeCloseTo(r2.adOggi!.risultato)
    expect(t.personale).toBe(870)
  })
})

describe('schedeNegozi', () => {
  const neg = (id: string, name: string, apertura: string | null) => ({ id, code: id, name, cc: id, tipo: 'outlet', attivo: true, apertura, chiusura: null })
  const raw: DatiCruscottoRaw = {
    anno: 2026, oggi: '2026-12-15',
    negozi: [neg('a', 'ALFA', '2024-01-01'), neg('b', 'BETA', '2026-03-01'), { ...neg('s', 'SEDE', null), tipo: 'sede' }],
    ricavi: [
      ...[1, 2, 3].map(m => ({ o: 'a', y: 2026, m, netto: 1000, lordo: 0, ultimo: `2026-0${m}-28` })),
      ...[1, 2, 3].map(m => ({ o: 'a', y: 2025, m, netto: 800, lordo: 0, ultimo: `2025-0${m}-28` })),
      { o: 'b', y: 2026, m: 3, netto: 600, lordo: 0, ultimo: '2026-03-28' },
    ],
    budget: [],
    moda: [
      { o: 'a', y: 2026, m: 1, ingressi: 0, scontrini: 0, vendite: 100, costo: 40, listino: 0 },
      { o: 'a', y: 2025, m: 1, ingressi: 0, scontrini: 0, vendite: 100, costo: 50, listino: 0 },
      { o: 'b', y: 2026, m: 3, ingressi: 0, scontrini: 0, vendite: 100, costo: 40, listino: 0 },
    ],
    personale: [{ o: 'a', f: null, m: 3, costo: 600, amm: 0, dip: 0 }, { o: 'b', f: null, m: 3, costo: 200, amm: 0, dip: 0 }, { o: 's', f: null, m: 3, costo: 100, amm: 0, dip: 0 }],
    costi: [{ cc: null, o: 'a', m: 1, g: 'locazione', v: 300 }, { cc: null, o: null, m: 2, g: 'servizi', v: 50 }],
    liquidita: null, scaduto: null,
  }
  // costi dell'anno prima dal bilancio: 4.800 l'anno, 1.200 per gennaio-marzo
  const rel = { anno: 2026, oggi: '2026-12-15', riferimento: '2026-12-15', bilancio: [{ y: 2025, voce: 'totale_personale', v: 4800 }] } as DatiRelazioneRaw
  const sn = costruisciRelazione(costruisciCruscotto(raw), rel).schedeNegozi!
  const a = sn.schede.find(s => s.nome === 'Alfa')!, b = sn.schede.find(s => s.nome === 'Beta')!
  it('quest\'anno il conto vero, con la sede divisa sui ricavi', () => {
    expect(sn.meseConto).toBe(3)
    expect(a.costi.ora).toBe(900)
    expect(a.sede.ora).toBeCloseTo(150 * 3000 / 3600)
    expect(a.risultato.ora).toBeCloseTo(3000 - 1200 - 900 - 125)
    expect(b.risultato.ora).toBeCloseTo(600 - 240 - 200 - 25)
    expect(sn.totale.risultato.ora).toBeCloseTo(a.risultato.ora! + b.risultato.ora!)
  })
  it('l\'anno prima: costi del bilancio divisi in proporzione, e la somma torna al conto dell\'azienda', () => {
    expect(sn.conPrima).toBe(true)
    expect(sn.costiPrima).toBeCloseTo(1200)
    expect(a.mesi).toEqual({ ora: 3, prima: 3 })
    expect(a.mercePct.prima).toBeCloseTo(0.5)
    expect(a.costi.prima + a.sede.prima).toBeCloseTo(1200) // Beta non era aperto: tutto su Alfa e sede
    expect(a.risultato.prima).toBeCloseTo(2400 - 1200 - 1200)
    expect(b.risultato.prima).toBeNull()
    expect(sn.totale.risultato.prima).toBeCloseTo(sn.totale.ricavi.prima - 1200 - sn.costiPrima)
  })
  it('negozio senza MODA: fuori da ricavi e sede del totale, i costi contano, come il conto ad oggi', () => {
    const raw2: DatiCruscottoRaw = {
      ...raw,
      negozi: [...raw.negozi, neg('c', 'GAMMA', '2024-01-01')],
      ricavi: [...raw.ricavi, { o: 'c', y: 2026, m: 2, netto: 500, lordo: 0, ultimo: '2026-02-28' }],
      personale: [...raw.personale, { o: 'c', f: null, m: 2, costo: 70, amm: 0, dip: 0 }],
    }
    const r2 = costruisciRelazione(costruisciCruscotto(raw2), rel)
    const s2 = r2.schedeNegozi!
    const g = s2.schede.find(s => s.nome === 'Gamma')!
    expect(g.risultato.ora).toBeNull()
    expect(g.sede.ora).toBe(0)
    expect(s2.senzaModa).toEqual(['Gamma'])
    expect(s2.totale.ricavi.ora).toBe(3600)
    expect(s2.totale.risultato.ora).toBeCloseTo(r2.adOggi!.risultato)
  })
  it('negozio chiuso prima dell\'anno: né in più né in meno, e la sua parte non passa agli altri', () => {
    const raw3: DatiCruscottoRaw = {
      ...raw,
      negozi: [...raw.negozi, { ...neg('d', 'DELTA', '2023-01-01'), attivo: false, chiusura: '2025-03-01' }],
      ricavi: [...raw.ricavi, ...[1, 2].map(m => ({ o: 'd', y: 2025, m, netto: 400, lordo: 0, ultimo: `2025-0${m}-28` }))],
      moda: [...raw.moda, { o: 'd', y: 2025, m: 1, ingressi: 10, scontrini: 5, vendite: 100, costo: 60, listino: 0 }],
    }
    const c3 = costruisciCruscotto(raw3)
    const r3 = costruisciRelazione(c3, rel), base = costruisciRelazione(costruisciCruscotto(raw), rel)
    expect(r3.negoziChiusiPrima).toEqual([{ nome: 'Delta', ricaviAnno0: 800, ricaviPeriodo0: 800 }])
    expect(r3.ricavi).toEqual(base.ricavi)
    expect(r3.ingressi).toEqual(base.ingressi)
    expect(r3.negoziAperti).toEqual(base.negoziAperti)
    expect(r3.mesi).toEqual(base.mesi)
    expect(r3.regioni.flatMap(x => x.negozi)).not.toContain('Delta')
    const s3 = schedeNegozi(c3, r3.contoNegozi, { totale_personale: 4800 }, { ora: { risultato: -2000, fonte: 'budget' }, prima: -500, impostePrima: 60 })!
    expect(s3.chiusi).toEqual(['Delta'])
    expect(s3.schede.map(s => s.nome)).toEqual(['Alfa', 'Beta'])
    const a3 = s3.schede[0]
    // la parte dei costi stimata per Delta esce con lui: ad Alfa non passa
    expect(a3.costi.prima).toBeLessThan(a.costi.prima)
    expect(s3.totale.ricavi.prima).toBeCloseTo(2400)
    expect(s3.totale.risultato.prima).toBeCloseTo(a3.risultato.prima!)
    expect(s3.chiusura.prima!.risultato).toBeCloseTo(a3.finale.prima!)
    expect(s3.totale.risultato.prima - s3.chiusura.prima!.imposte + s3.chiusura.prima!.generali).toBeCloseTo(s3.chiusura.prima!.risultato)
  })
  it('negozio chiuso senza MODA dell\'anno prima: esce lo stesso con la sua parte', () => {
    const c3 = costruisciCruscotto({
      ...raw,
      negozi: [...raw.negozi, { ...neg('d', 'DELTA', '2023-01-01'), attivo: false, chiusura: '2025-03-01' }],
      ricavi: [...raw.ricavi, { o: 'd', y: 2025, m: 1, netto: 400, lordo: 0, ultimo: '2025-01-28' }],
    })
    const s3 = schedeNegozi(c3, costruisciRelazione(c3, rel).contoNegozi, { totale_personale: 4800 }, { ora: { risultato: -2000, fonte: 'budget' }, prima: -500 })!
    expect(s3.chiusi).toEqual(['Delta'])
    expect(s3.chiusura.prima!.risultato).not.toBeCloseTo(-500)
    expect(s3.chiusura.prima!.risultato).toBeCloseTo(s3.schede[0].finale.prima!)
  })
  it('negozio chiuso prima dell\'anno ma con costi quest\'anno: resta, quei costi sono veri', () => {
    const raw3: DatiCruscottoRaw = {
      ...raw,
      negozi: [...raw.negozi, { ...neg('d', 'DELTA', '2023-01-01'), attivo: false, chiusura: '2025-03-01' }],
      ricavi: [...raw.ricavi, { o: 'd', y: 2025, m: 1, netto: 400, lordo: 0, ultimo: '2025-01-28' }],
      costi: [...raw.costi, { cc: null, o: 'd', m: 1, g: 'locazione', v: 90 }],
    }
    const r3 = costruisciRelazione(costruisciCruscotto(raw3), rel)
    expect(r3.negoziChiusiPrima).toEqual([])
    expect(r3.contoNegozi!.righe.map(x => x.nome)).toContain('Delta')
  })
  it('dalle schede al risultato dell\'anno: allestimenti al loro negozio, il resto sui ricavi, la somma torna', () => {
    const raw4: DatiCruscottoRaw = { ...raw, costi: [...raw.costi, { cc: null, o: 'b', m: 2, g: 'allestimenti', v: 900 }] }
    const c4 = costruisciCruscotto(raw4)
    const base = costruisciRelazione(c4, rel).schedeNegozi!
    const sn = schedeNegozi(c4, costruisciRelazione(c4, rel).contoNegozi, { totale_personale: 4800 }, { ora: { risultato: -2000, fonte: 'budget' }, prima: -500 })!
    const a4 = sn.schede.find(s => s.nome === 'Alfa')!, b4 = sn.schede.find(s => s.nome === 'Beta')!
    expect(b4.allestimenti).toBe(900)
    expect(sn.chiusura.ora!.generali).toBeCloseTo(-2000 - base.totale.risultato.ora + 900)
    expect(a4.generali.ora! / b4.generali.ora!).toBeCloseTo(3000 / 600) // in proporzione ai ricavi
    expect(a4.finale.ora! + b4.finale.ora!).toBeCloseTo(-2000)
    expect(a4.finale.prima!).toBeCloseTo(-500) // l'anno prima un negozio solo: prende tutto
    expect(b4.finale.prima).toBeNull()
  })
  it('le imposte dell\'anno hanno una riga loro, divisa sui ricavi, e i costi generali chiudono al risultato', () => {
    const c4 = costruisciCruscotto(raw)
    const cn = costruisciRelazione(c4, rel).contoNegozi
    const sn = schedeNegozi(c4, cn, { totale_personale: 4800 }, { ora: { risultato: -2000, fonte: 'budget', imposte: 360 }, prima: -500, impostePrima: 60 })!
    const a = sn.schede.find(s => s.nome === 'Alfa')!, b = sn.schede.find(s => s.nome === 'Beta')!
    expect(sn.chiusura.ora!.imposte).toBe(360)
    expect(a.imposte.ora! + b.imposte.ora!).toBeCloseTo(360)
    expect(a.imposte.ora! / b.imposte.ora!).toBeCloseTo(3000 / 600)
    expect(a.finale.ora! + b.finale.ora!).toBeCloseTo(-2000)
    expect(a.imposte.prima!).toBeCloseTo(60)
    expect(a.finale.prima!).toBeCloseTo(-500)
    const ch = sn.chiusura
    expect(sn.totale.risultato.ora - ch.ora!.allestimenti - ch.ora!.imposte + ch.ora!.generali).toBeCloseTo(-2000)
    expect(sn.totale.risultato.prima - ch.prima!.imposte + ch.prima!.generali).toBeCloseTo(-500)
  })
  it('con un negozio senza MODA la somma delle schede torna lo stesso al risultato dell\'anno', () => {
    const raw5: DatiCruscottoRaw = {
      ...raw,
      negozi: [...raw.negozi, neg('c', 'GAMMA', '2024-01-01')],
      ricavi: [...raw.ricavi, { o: 'c', y: 2026, m: 2, netto: 500, lordo: 0, ultimo: '2026-02-28' }, { o: 'c', y: 2025, m: 2, netto: 300, lordo: 0, ultimo: '2025-02-28' }],
      personale: [...raw.personale, { o: 'c', f: null, m: 2, costo: 70, amm: 0, dip: 0 }],
      costi: [...raw.costi, { cc: null, o: 'c', m: 2, g: 'allestimenti', v: 40 }],
    }
    const c5 = costruisciCruscotto(raw5)
    const sn5 = schedeNegozi(c5, costruisciRelazione(c5, rel).contoNegozi, { totale_personale: 4800 }, { ora: { risultato: -2000, fonte: 'budget' }, prima: -500 })!
    const g5 = sn5.schede.find(s => s.nome === 'Gamma')!
    expect(g5.finale.ora).toBeNull(); expect(g5.finale.prima).toBeNull()
    expect(g5.costi.prima).toBeGreaterThan(0)
    expect(somma(sn5.schede.map(s => s.finale.ora ?? 0))).toBeCloseTo(-2000)
    expect(somma(sn5.schede.map(s => s.finale.prima ?? 0))).toBeCloseTo(-500)
    // il passaggio della tabella torna anche lui
    const ch = sn5.chiusura
    expect(sn5.totale.risultato.ora - ch.ora!.allestimenti + ch.ora!.generali).toBeCloseTo(-2000)
    expect(sn5.totale.risultato.prima + ch.prima!.generali).toBeCloseTo(-500)
  })
  it('gli incassi dopo l\'ultimo mese con le paghe restano fuori dalle schede e si contano a parte', () => {
    const raw6: DatiCruscottoRaw = { ...raw, ricavi: [...raw.ricavi, { o: 'a', y: 2026, m: 4, netto: 250, lordo: 0, ultimo: '2026-04-10' }] }
    const s6 = costruisciRelazione(costruisciCruscotto(raw6), rel).schedeNegozi!
    expect(s6.meseConto).toBe(3)
    expect(s6.ricaviDopo).toBe(250)
    expect(s6.totale.ricavi.ora).toBe(3600)
    expect(s6.ricaviSenzaModa).toBe(0)
    // con un negozio senza MODA i tre pezzi tornano al totale in alto
    const raw7: DatiCruscottoRaw = { ...raw6, negozi: [...raw6.negozi, neg('c', 'GAMMA', '2024-01-01')], ricavi: [...raw6.ricavi, { o: 'c', y: 2026, m: 2, netto: 500, lordo: 0, ultimo: '2026-02-28' }] }
    const r7 = costruisciRelazione(costruisciCruscotto(raw7), rel), s7 = r7.schedeNegozi!
    expect(s7.ricaviSenzaModa).toBe(500)
    expect(s7.totale.ricavi.ora + s7.ricaviDopo + s7.ricaviSenzaModa).toBeCloseTo(r7.ricavi.ora)
  })
  it('senza risultato dell\'anno le schede si fermano dopo la sede', () => {
    expect(sn.chiusura.ora).toBeNull()
    expect(a.finale.ora).toBeNull()
  })
  it('senza bilancio dell\'anno prima niente stima del risultato', () => {
    const s2 = costruisciRelazione(costruisciCruscotto(raw), { ...rel, bilancio: [] }).schedeNegozi!
    expect(s2.conPrima).toBe(false)
    expect(s2.schede.find(s => s.nome === 'Alfa')!.risultato.prima).toBeNull()
  })
})
