import { describe, it, expect } from 'vitest'
import { fineConservazione, giorniAllaFine, statoConservazione, tipoFattura } from './conservazione'

const OGGI = '2026-12-28'

describe('conservazione', () => {
  it('scade dieci anni dopo la data della fattura', () => {
    expect(fineConservazione({ invoice_date: '2026-01-01' })).toBe('2036-01-01')
    expect(fineConservazione({ invoice_date: '2024-02-29' })).toBe('2034-02-28')
    expect(fineConservazione({ invoice_date: null })).toBeNull()
  })
  it('una fine scritta a database vince sul calcolo', () => {
    expect(fineConservazione({ invoice_date: '2026-01-01', retention_end: '2040-05-01' })).toBe('2040-05-01')
  })
  it('stato: attivo, in scadenza, ultimo giorno, scaduto, archiviato', () => {
    expect(statoConservazione({ invoice_date: '2026-12-24' }, OGGI)).toBe('active')
    expect(statoConservazione({ invoice_date: '2017-03-01' }, OGGI)).toBe('expiring')
    expect(giorniAllaFine({ invoice_date: '2016-12-28' }, OGGI)).toBe(0)
    expect(statoConservazione({ invoice_date: '2016-12-28' }, OGGI)).toBe('expiring')
    expect(statoConservazione({ invoice_date: '2016-12-27' }, OGGI)).toBe('expired')
    expect(statoConservazione({ invoice_date: '2016-12-27', retention_status: 'archived' }, OGGI)).toBe('archived')
    expect(statoConservazione({}, OGGI)).toBe('unknown')
  })
  it('tipi di documento', () => {
    expect(tipoFattura('TD01')).toBe('Fattura ricevuta')
    expect(tipoFattura('TD04')).toBe('Nota di credito')
    expect(tipoFattura('TD17')).toBe('Autofattura')
    expect(tipoFattura('TD20')).toBe('Autofattura')
  })
})
