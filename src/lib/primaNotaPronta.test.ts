import { describe, it, expect } from 'vitest'
import { controlliPerLoStudio, esitoPronta, type InputPronta } from './primaNotaPronta'

const tuttoOk: InputPronta = {
  daChiarire: { n: 0, importo: 0 },
  conti: [{ nome: 'BCC 7334', stato: 'quadra', differenza: 0 }, { nome: 'MPS 1460', stato: 'quadra', differenza: 0 }],
  contante: { fondoNoto: true, differenza: 0, nChiusure: 230 },
  carte: { estratti: 2, addebitiAttesi: 2, addebitiTrovati: 2, spese: 20, speseConFattura: 20 },
  incassi: { n: 300, senzaNegozio: 0, importoSenzaNegozio: 0 },
  stipendi: { flussi: 9, flussiSenzaBuste: 0, busteSenzaPagamento: 0 },
  pagamenti: { n: 120, senzaRiscontro: 0 },
}
const stato = (x: InputPronta, chiave: string) => controlliPerLoStudio(x).find(c => c.chiave === chiave)!

describe('Pronto per lo studio?', () => {
  it('tutto a posto: pronto, nessun avviso, nessun collegamento', () => {
    const cs = controlliPerLoStudio(tuttoOk)
    expect(cs.map(c => c.chiave)).toEqual(['da_chiarire', 'quadratura', 'contante', 'carte', 'incassi', 'stipendi', 'pagamenti'])
    expect(cs.every(c => c.stato === 'ok' && !c.vai)).toBe(true)
    expect(esitoPronta(cs)).toEqual({ pronto: true, daFare: 0, avvisi: 0 })
  })

  // Numeri della misura di novembre 2026 su NZ.
  it('NZ novembre: da chiarire, BCC Valdarno che non quadra, spese di carta senza fattura, incassi senza negozio', () => {
    const nz: InputPronta = {
      ...tuttoOk,
      daChiarire: { n: 5, importo: 10914.46 },
      conti: [{ nome: 'BCC 7334', stato: 'quadra', differenza: 0 }, { nome: 'BCC Valdarno', stato: 'non_quadra', differenza: 75.91 }],
      contante: { fondoNoto: true, differenza: -1.59, nChiusure: 236 },
      carte: { estratti: 2, addebitiAttesi: 2, addebitiTrovati: 2, spese: 20, speseConFattura: 6 },
      incassi: { n: 300, senzaNegozio: 4, importoSenzaNegozio: 2449.06 },
      pagamenti: { n: 120, senzaRiscontro: 3 },
    }
    const cs = controlliPerLoStudio(nz)
    expect(esitoPronta(cs)).toEqual({ pronto: false, daFare: 4, avvisi: 2 })
    expect(stato(nz, 'da_chiarire')).toMatchObject({ stato: 'da_fare', dettaglio: '5 movimenti senza spiegazione, 10.914,46 € in tutto.', vai: { vista: 'banca', tipo: 'da_chiarire' } })
    expect(stato(nz, 'quadratura').dettaglio).toBe('Non quadra: BCC Valdarno (75,91 €).')
    expect(stato(nz, 'contante')).toMatchObject({ stato: 'avviso', dettaglio: 'Differenza di cassa -1,59 € su 236 chiusure.' })
    expect(stato(nz, 'carte').dettaglio).toBe('14 spese senza fattura né scontrino.')
    expect(stato({ ...nz, carte: { ...nz.carte, spese: 3, speseConFattura: 2, senzaDocumento: [{ esercente: 'FARINELLA ROMA NORD', importo: 22, data: '03/12/2026' }] } }, 'carte').dettaglio)
      .toBe('1 spesa senza fattura né scontrino: FARINELLA ROMA NORD, 22,00 € del 03/12/2026.')
    const cinque = [1, 2, 3, 4, 5].map(i => ({ esercente: `NEGOZIO ${i}`, importo: i, data: '01/12/2026' }))
    expect(stato({ ...nz, carte: { ...nz.carte, spese: 5, speseConFattura: 0, senzaDocumento: cinque } }, 'carte').dettaglio)
      .toBe('5 spese senza fattura né scontrino: NEGOZIO 1, 1,00 € del 01/12/2026; NEGOZIO 2, 2,00 € del 01/12/2026; NEGOZIO 3, 3,00 € del 01/12/2026 e altre 2.')
    expect(stato(nz, 'incassi').dettaglio).toBe('4 incassi senza negozio per 2.449,06 €.')
    expect(stato(nz, 'pagamenti').stato).toBe('avviso')
  })

  // Numeri della misura di novembre 2026 su Zago.
  it('Zago novembre: conti senza saldi e nessuna chiusura sono da sapere, buste senza pagamento pure', () => {
    const zago: InputPronta = {
      ...tuttoOk,
      conti: [{ nome: 'BCC 4178', stato: 'senza_saldi', differenza: null }, { nome: 'MPS 0242', stato: 'senza_saldi', differenza: null }],
      contante: null,
      stipendi: { flussi: 4, flussiSenzaBuste: 0, busteSenzaPagamento: 3 },
      pagamenti: { n: 80, senzaRiscontro: 12 },
    }
    const cs = controlliPerLoStudio(zago)
    expect(esitoPronta(cs)).toEqual({ pronto: true, daFare: 0, avvisi: 4 })
    expect(stato(zago, 'quadratura').dettaglio).toBe('Senza saldi della banca: BCC 4178, MPS 0242. Gli altri conti quadrano.')
    expect(stato(zago, 'contante').stato).toBe('avviso')
    expect(stato(zago, 'stipendi').dettaglio).toMatch(/^3 buste del mese prima senza pagamento/)
  })

  it('un conto che non quadra vince su quelli senza saldi', () => {
    const x = { ...tuttoOk, conti: [{ nome: 'A', stato: 'senza_saldi' as const, differenza: null }, { nome: 'B', stato: 'non_quadra' as const, differenza: -2 }] }
    expect(stato(x, 'quadratura')).toMatchObject({ stato: 'da_fare', dettaglio: 'Non quadra: B (-2,00 €).' })
  })

  it('cassa senza fondo noto e carte con estratto in attesa: da sapere, non bloccano', () => {
    const x = { ...tuttoOk, contante: { fondoNoto: false, differenza: null, nChiusure: 10 }, carte: { estratti: 1, addebitiAttesi: 1, addebitiTrovati: 0, spese: 5, speseConFattura: 5 } }
    expect(stato(x, 'contante').stato).toBe('avviso')
    expect(stato(x, 'carte')).toMatchObject({ stato: 'avviso', dettaglio: '1 estratto ancora senza addebito in banca: di solito arriva il 25 del mese dopo.' })
    expect(esitoPronta(controlliPerLoStudio(x)).pronto).toBe(true)
  })

  it('stipendi: disposizioni senza buste sono da sistemare, con le buste senza pagamento nel dettaglio', () => {
    const x = { ...tuttoOk, stipendi: { flussi: 9, flussiSenzaBuste: 1, busteSenzaPagamento: 2 } }
    expect(stato(x, 'stipendi')).toMatchObject({ stato: 'da_fare', dettaglio: '1 disposizione senza buste paga che la spieghino; 2 buste senza pagamento.' })
  })

  it('periodo vuoto: niente da sistemare', () => {
    const x: InputPronta = { ...tuttoOk, conti: [], contante: null, carte: { estratti: 0, addebitiAttesi: 0, addebitiTrovati: 0, spese: 0, speseConFattura: 0 }, incassi: { n: 0, senzaNegozio: 0, importoSenzaNegozio: 0 }, stipendi: { flussi: 0, flussiSenzaBuste: 0, busteSenzaPagamento: 0 }, pagamenti: { n: 0, senzaRiscontro: 0 } }
    expect(esitoPronta(controlliPerLoStudio(x)).daFare).toBe(0)
  })
})

describe('Pronto per lo studio?, movimenti spiegati', () => {
  const base = {
    conti: [], contante: null,
    carte: { estratti: 0, addebitiAttesi: 0, addebitiTrovati: 0, spese: 0, speseConFattura: 0 },
    incassi: { n: 0, senzaNegozio: 0, importoSenzaNegozio: 0 },
    stipendi: { flussi: 0, flussiSenzaBuste: 0, busteSenzaPagamento: 0 },
    pagamenti: { n: 0, senzaRiscontro: 0 },
  }
  it('tutti spiegati: non blocca più', () => {
    const c = controlliPerLoStudio({ ...base, daChiarire: { n: 2, importo: 11188.19, spiegati: 2 } }).find(x => x.chiave === 'da_chiarire')
    expect(c?.stato).toBe('avviso')
  })
  it('uno spiegato su due: resta da fare e lo dice', () => {
    const c = controlliPerLoStudio({ ...base, daChiarire: { n: 2, importo: 11188.19, spiegati: 1 } }).find(x => x.chiave === 'da_chiarire')
    expect(c?.stato).toBe('da_fare')
    expect(c?.dettaglio).toBe('1 movimento senza spiegazione (1 già spiegato), 11.188,19 € in tutto.')
  })
})
