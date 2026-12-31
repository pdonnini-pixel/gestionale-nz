import { describe, it, expect } from 'vitest'
import { chiaveDocumento, creditoConsumato, descrizioneCompensazione, etichettaCompensazione, quoteCompensate, type LegameNc } from './compensazioneNc'

const numeri: Record<string, string> = { r1: '554', r2: '554', nc: '670', nc2: '671', f9: '900' }
const legame = (payable_id: string, credit_note_payable_id: string, amount: number, status = 'applied'): LegameNc =>
  ({ payable_id, credit_note_payable_id, amount, status })
const quote = (l: LegameNc[]) => quoteCompensate(l, (id) => numeri[id])
const chiusa = { closed_manually: true, payment_source: 'manuale' }

describe('etichettaCompensazione', () => {
  const q = quote([legame('r1', 'nc', 100.1), legame('r2', 'nc', 100.2)])

  it('nomina il documento dall\'altra parte, e due rate sono una fattura sola', () => {
    expect(etichettaCompensazione({ ...chiusa, status: 'pagato', gross_amount: 100.1, amount_paid: 100.1 }, q.get('r1'))).toBe('Compensata con NC 670')
    expect(etichettaCompensazione({ ...chiusa, status: 'nota_credito', gross_amount: -200.3, amount_paid: -200.3 }, q.get('nc'))).toBe('Usata sulla fattura 554')
  })

  it('una chiusura a mano vera, anche solo in parte, resta a mano', () => {
    expect(etichettaCompensazione({ ...chiusa, status: 'pagato', gross_amount: 100, amount_paid: 100 }, undefined)).toBeNull()
    expect(etichettaCompensazione({ ...chiusa, status: 'pagato', gross_amount: 300, amount_paid: 300 }, q.get('r1'))).toBeNull()
  })

  it('una nota usata in parte e poi stralciata a mano resta a mano', () => {
    const m = quote([legame('r1', 'nc', 100)])
    expect(etichettaCompensazione({ ...chiusa, status: 'nota_credito', gross_amount: -200, amount_paid: -100 }, m.get('nc'))).toBeNull()
  })

  it('un movimento di banca vince, una riga riaperta non ha etichetta', () => {
    expect(etichettaCompensazione({ closed_manually: true, payment_source: 'movimento', gross_amount: 100.1, amount_paid: 100.1 }, q.get('r1'))).toBeNull()
    expect(etichettaCompensazione({ closed_manually: false, gross_amount: 100.1, amount_paid: 0 }, q.get('r1'))).toBeNull()
  })

  it('ignora i legami annullati o in attesa', () => {
    expect(quote([legame('r1', 'nc', 100, 'cancelled'), legame('r1', 'nc', 100, 'pending')]).size).toBe(0)
  })

  it('piu\' documenti, acconto, numero sconosciuto, amount_paid a zero', () => {
    const m = quote([legame('r1', 'nc', 10), legame('r1', 'nc2', 20), legame('f9', 'nc', 5), legame('x', 'y', 7)])
    expect(etichettaCompensazione({ ...chiusa, status: 'parziale', gross_amount: 100, amount_paid: 30 }, m.get('r1'))).toBe('Compensata in parte con 2 note di credito')
    expect(etichettaCompensazione({ ...chiusa, status: 'nota_credito', gross_amount: -15, amount_paid: 0 }, m.get('nc'))).toBe('Usata su 2 fatture')
    expect(etichettaCompensazione({ ...chiusa, status: 'pagato', gross_amount: 7, amount_paid: 7 }, m.get('x'))).toBe('Compensata con nota di credito')
  })
})

describe('descrizioneCompensazione', () => {
  const base = { nota: false, numero: '554', importo: 30, inParte: false, data: '30/12/2026' }

  it('elenca i documenti della compensazione', () => {
    expect(descrizioneCompensazione({ ...base, quote: [{ numero: '670', importo: 30 }] })).toBe('Compensata con nota di credito 670 il 30/12/2026, rif. Fatt. 554')
    expect(descrizioneCompensazione({ ...base, inParte: true, motivo: 'RiBa di dicembre', quote: [{ numero: '670', importo: 10 }, { numero: '671', importo: 20 }] }))
      .toBe('Compensata in parte con note di credito 670, 671 il 30/12/2026 (RiBa di dicembre), rif. Fatt. 554')
    expect(descrizioneCompensazione({ ...base, nota: true, numero: '670', importo: -30, quote: [{ numero: '554', importo: 15 }, { numero: '554', importo: 15.01 }] }))
      .toBe('Nota di credito usata sulla fattura 554 il 30/12/2026, rif. NC 670')
  })

  it('non ripete il motivo scritto dal sistema, tiene quello che aggiunge qualcosa', () => {
    const quote = [{ numero: '670', importo: 30 }]
    expect(descrizioneCompensazione({ ...base, quote, motivo: 'Compensata con nota di credito 670' })).toBe('Compensata con nota di credito 670 il 30/12/2026, rif. Fatt. 554')
    expect(descrizioneCompensazione({ ...base, quote, motivo: 'Compensata con nota di credito 670 (storno)' })).toContain('(storno)')
  })

  it('tace se le quote non coprono tutto l\'importo o non ci sono', () => {
    expect(descrizioneCompensazione({ ...base, nota: true, importo: -90, quote: [{ numero: '554', importo: 30 }] })).toBeNull()
    expect(descrizioneCompensazione({ ...base, quote: [] })).toBeNull()
  })
})

describe('creditoConsumato', () => {
  it('di una nota a rate conta solo le rate chiuse o usate', () => {
    const rate = [
      { gross_amount: -100, amount_paid: 0, closed_manually: true },
      { gross_amount: -100, amount_paid: -40, closed_manually: false },
      { gross_amount: -100, amount_paid: 0, closed_manually: false },
    ]
    expect(rate.map(creditoConsumato)).toEqual([100, 40, 0])
    expect(creditoConsumato({ gross_amount: 100, amount_paid: 100, closed_manually: true })).toBe(0)
  })

  it('la descrizione dice che la nota e\' usata in parte', () => {
    expect(descrizioneCompensazione({ nota: true, numero: '670', importo: 100, inParte: true, data: '30/12/2026', quote: [{ numero: '554', importo: 100 }] }))
      .toBe('Nota di credito usata in parte sulla fattura 554 il 30/12/2026, rif. NC 670')
  })
})

describe('nota a rate con una rata scalata in banca', () => {
  const nota = { nota: true, numero: '670', importo: 300, inParte: false, data: '31/10/2026', quote: [{ numero: '554', importo: 100 }, { numero: '555', importo: 100 }] }

  it('nomina le fatture e l\'addebito', () => {
    expect(descrizioneCompensazione({ ...nota, banca: [{ importo: 100, data: '31/8/2026' }] }))
      .toBe("Nota di credito usata sulle fatture 554, 555 e nell'addebito di banca del 31/8/2026, chiusa il 31/10/2026, rif. NC 670")
  })

  it('tace se manca ancora una quota, o se nessuna fattura e\' nota', () => {
    expect(descrizioneCompensazione({ ...nota, banca: [{ importo: 50, data: '31/8/2026' }] })).toBeNull()
    expect(descrizioneCompensazione({ ...nota, quote: [], banca: [{ importo: 300, data: '31/8/2026' }] })).toBeNull()
  })
})

describe('chiaveDocumento', () => {
  it('unisce le rate, separa nota e fattura con lo stesso numero', () => {
    const k = (id: string, gross_amount: number, invoice_number: string | null = '1') => chiaveDocumento({ id, invoice_number, gross_amount })
    expect(k('a', 50)).toBe(k('b', 60))
    expect(k('a', 50)).not.toBe(k('b', -60))
    expect(k('a', 50, null)).not.toBe(k('b', 50, null))
  })
})
