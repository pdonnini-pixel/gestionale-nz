import { describe, it, expect } from 'vitest'
import { varPdf, euroPdf, nomeFileRelazione, dataPdf } from './stampaRelazioneSoci'

describe('stampa della relazione ai soci', () => {
  it('importi e variazioni con caratteri che i font del PDF sanno scrivere', () => {
    expect(euroPdf(1234567.4)).toBe('€ 1.234.567')
    expect(euroPdf(-14770)).toBe('- € 14.770')
    expect(varPdf({ ora: 120, prima: 100 })).toBe('+20,0%')
    expect(varPdf({ ora: 90, prima: 100 })).toBe('-10,0%')
    expect(varPdf({ ora: 5, prima: 0 })).toBe('nuovo')
    expect(varPdf(null)).toBe('-')
    expect(varPdf({ ora: 8.2, prima: 6.4 }, true)).toBe('+1,8 punti')
    expect(/[  −]/.test(euroPdf(-1000) + varPdf({ ora: 1, prima: 1000 }))).toBe(false)
  })
  it('nome del file e date in italiano', () => {
    expect(nomeFileRelazione('New Zago', 2026)).toBe('Relazione_soci_2026_New_Zago.pdf')
    expect(dataPdf('2026-12-04')).toBe('4 dicembre 2026')
  })
})
