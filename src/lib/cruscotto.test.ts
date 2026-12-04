import { describe, it, expect } from 'vitest'
import { affittoCompetenza, primoMesePieno, costruisciCruscotto, parita, stimaChiusura, contoNegozio, avvisi, margineParita, confrontoMese, stimaMeseInCorso, type DatiCruscottoRaw } from './cruscotto'

const mesi = (vals: Record<number, number>) => { const a = Array(12).fill(0); for (const k in vals) a[Number(k) - 1] = vals[k]; return a }

function dati(): DatiCruscottoRaw {
  const ricavi = []
  for (let m = 1; m <= 12; m++) ricavi.push({ o: 'A', y: 2025, m, netto: 100, lordo: 122, ultimo: `2025-${String(m).padStart(2, '0')}-28` })
  for (let m = 1; m <= 10; m++) ricavi.push({ o: 'A', y: 2026, m, netto: 110, lordo: 134.2, ultimo: `2026-${String(m).padStart(2, '0')}-28` })
  ricavi.push({ o: 'A', y: 2026, m: 11, netto: 50, lordo: 61, ultimo: '2026-11-15' })
  for (let m = 4; m <= 11; m++) ricavi.push({ o: 'B', y: 2026, m, netto: 100, lordo: 122, ultimo: m === 11 ? '2026-11-15' : `2026-${String(m).padStart(2, '0')}-28` })
  return {
    anno: 2026, oggi: '2026-11-16',
    negozi: [
      { id: 'A', code: 'A', name: 'Alfa', cc: 'alfa', tipo: 'outlet', attivo: true, apertura: '2020-01-01', chiusura: null },
      { id: 'B', code: 'B', name: 'Beta', cc: 'beta', tipo: 'outlet', attivo: true, apertura: '2026-04-01', chiusura: null },
      { id: 'S', code: 'S', name: 'Sede', cc: 'sede', tipo: 'sede', attivo: true, apertura: null, chiusura: null },
    ],
    ricavi,
    budget: [{ cc: 'alfa', m: 11, v: 120 }, { cc: 'alfa', m: 12, v: 130 }, { cc: 'beta', m: 11, v: 80 }, { cc: 'beta', m: 12, v: 90 }],
    moda: [{ o: 'A', y: 2026, m: 1, ingressi: 1000, scontrini: 100, vendite: 1000, costo: 400, listino: 2000 }],
    personale: [
      { o: 'A', f: 'A', m: 1, costo: 30, amm: 0, dip: 3 }, { o: 'B', f: 'B', m: 1, costo: 10, amm: 0, dip: 1 },
      { o: 'S', f: 'S', m: 1, costo: 20, amm: 21, dip: 2 },
    ],
    costi: [
      { cc: 'alfa', o: 'A', m: 1, g: 'locazione', v: 300 }, { cc: 'alfa', o: 'A', m: 1, g: 'utenze', v: 5 },
      { cc: 'alfa', o: 'A', m: 1, g: 'costo_venduto', v: 999 }, { cc: null, o: null, m: 1, g: 'locazione', v: 50 },
    ],
    liquidita: { saldo: 100, conti: 1, aggiornato: null },
    scaduto: { oltre30: 300, ultimi30: 100, entro30: 100, da31a60: 0, oltre60: 0, fatture_scadute: 5 },
  }
}

describe('affittoCompetenza', () => {
  it('spalma sui tre mesi chi paga a trimestre anticipato', () => {
    expect(affittoCompetenza(mesi({ 1: 300, 4: 300, 7: 300, 10: 300 }))).toEqual(Array(12).fill(100))
  })
  it('lascia com\'è chi paga ogni mese', () => {
    const m = mesi({ 1: 100, 2: 100, 3: 100 })
    expect(affittoCompetenza(m)).toEqual(m)
  })
})

describe('primoMesePieno', () => {
  it('mese dopo se apre a metà mese, 1 se prima dell\'anno, null se dopo', () => {
    expect(primoMesePieno('2025-03-26', 2025)).toBe(4)
    expect(primoMesePieno('2025-04-01', 2025)).toBe(4)
    expect(primoMesePieno('2024-06-13', 2025)).toBe(1)
    expect(primoMesePieno('2026-03-24', 2025)).toBeNull()
  })
})

describe('costruisciCruscotto', () => {
  const c = costruisciCruscotto(dati())
  it('riconosce mese parziale e sede', () => {
    expect(c.meseUltimo).toBe(11); expect(c.giornoUltimo).toBe(15); expect(c.meseParziale).toBe(true)
    expect(c.negozi.map(n => n.code)).toEqual(['A', 'B'])
    expect(c.sede?.affitto[0]).toBe(50)
  })
  it('divide l\'amministratore sui ricavi del periodo del conto', () => {
    const a = c.negozi.find(n => n.code === 'A')!, b = c.negozi.find(n => n.code === 'B')!
    expect(a.ammQuota + b.ammQuota).toBeCloseTo(21)
    expect(a.ammQuota).toBeCloseTo(21) // a gennaio solo Alfa ha ricavi
  })
  it('parità solo sui mesi pieni in tutti e due gli anni', () => {
    const a = c.negozi.find(n => n.code === 'A')!
    expect(parita(a, 10)?.pct).toBeCloseTo(10)
    expect(parita(c.negozi.find(n => n.code === 'B')!, 10)).toBeNull()
  })
  it('stima: mese in corso con i giorni che restano dell\'anno prima, dicembre a budget', () => {
    const a = c.negozi.find(n => n.code === 'A')!
    // novembre: 50 incassati al 15; l'anno prima 100 nel mese, 50 nei primi 15 giorni; crescita a parità +10%
    expect(stimaChiusura(a, c)).toBeCloseTo(1100 + 50 + 50 * 1.1 + 130)
    // Beta non ha novembre dell'anno prima: proiezione sui giorni
    expect(confrontoMese(c.negozi.find(n => n.code === 'B')!, c, 11).stima).toBeCloseTo(100 / 15 * 30)
  })
  it('stima: un negozio che nel mese non incassa niente resta a zero', () => {
    const a = c.negozi.find(n => n.code === 'A')!
    const fermo = { ...a, y1: a.y1.map((v, i) => (i === 10 ? 0 : v)) }
    expect(stimaMeseInCorso(fermo, c)).toBe(0)
    expect(stimaMeseInCorso(a, c)).toBeCloseTo(50 + 50 * 1.1)
  })
  it('conto a scalare: merce da MODA, affitto e spese, costo_venduto escluso', () => {
    const k = contoNegozio(c.negozi.find(n => n.code === 'A')!, c)
    expect(k.ricavi).toBe(110); expect(k.merce).toBeCloseTo(44); expect(k.spese).toBe(5)
    expect(k.lascia).toBeCloseTo(110 - 44 - (30 + 21) - k.affitto - 5)
  })
  it('avvisi: niente riga del fornitore scaduto, resta quella su MODA', () => {
    const av = avvisi(c)
    expect(av.some(x => x.titolo.includes('Fornitore X'))).toBe(false)
    expect(av.some(x => x.titolo.includes('MODA'))).toBe(true)
  })
  it('mese in corso contro gli stessi giorni dell\'anno prima', () => {
    const d = dati()
    d.stessi_giorni = { mese: 11, giorno: 15, negozi: [{ o: 'A', prima: 40 }] }
    const cc = costruisciCruscotto(d)
    const a = cc.negozi.find(n => n.code === 'A')!
    const k = confrontoMese(a, cc, 11)
    expect(k.parziale).toBe(true); expect(k.prima).toBe(40); expect(k.pct).toBeCloseTo(25); expect(k.stima).toBeCloseTo(50 + (100 - 40) * 1.1)
    const ott = confrontoMese(a, cc, 10)
    expect(ott.parziale).toBe(false); expect(ott.prima).toBe(100); expect(ott.pct).toBeCloseTo(10)
    expect(confrontoMese(cc.negozi.find(n => n.code === 'B')!, cc, 10).pct).toBeNull()
  })
  it('margine a parità solo sugli stessi mesi con importi nei due anni', () => {
    const d = dati()
    d.moda = [
      { o: 'A', y: 2025, m: 1, ingressi: 10, scontrini: 1, vendite: 100, costo: 60, listino: 0 },
      { o: 'A', y: 2026, m: 1, ingressi: 10, scontrini: 1, vendite: 100, costo: 50, listino: 0 },
      { o: 'A', y: 2026, m: 2, ingressi: 10, scontrini: 1, vendite: 100, costo: 10, listino: 0 }, // febbraio senza anno prima: fuori
      { o: 'A', y: 2025, m: 3, ingressi: 10, scontrini: 1, vendite: 0, costo: 0, listino: 0 }, // senza importi: fuori
      { o: 'A', y: 2026, m: 3, ingressi: 10, scontrini: 1, vendite: 100, costo: 90, listino: 0 },
    ]
    const k = margineParita(costruisciCruscotto(d).negozi)
    expect(k?.prima).toBeCloseTo(40); expect(k?.ora).toBeCloseTo(50); expect(k?.punti).toBeCloseTo(10)
  })
  it('negozio chiuso solo se chiuso prima dell\'anno scelto', () => {
    const d = dati()
    d.negozi.push({ id: 'C', code: 'C', name: 'Chiuso', cc: 'c', tipo: 'outlet', attivo: false, apertura: '2020-01-01', chiusura: '2026-03-10' })
    d.ricavi.push({ o: 'C', y: 2026, m: 1, netto: 50, lordo: 61, ultimo: '2026-01-31' })
    expect(costruisciCruscotto(d).negozi.find(n => n.code === 'C')?.chiuso).toBe(false)
    d.anno = 2027
    expect(costruisciCruscotto(d).negozi.find(n => n.code === 'C')?.chiuso).toBe(true)
  })
})
