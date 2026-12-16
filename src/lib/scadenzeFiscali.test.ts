import { describe, it, expect } from 'vitest'
import { eCategoriaFiscale, tipoDaNome, metodoFiscale, righeFiscali } from './scadenzeFiscali'

describe('scadenzeFiscali', () => {
  it('riconosce le categorie fiscali e interne', () => {
    expect(eCategoriaFiscale('fiscale')).toBe(true)
    expect(eCategoriaFiscale(' Interno ')).toBe(true)
    expect(eCategoriaFiscale('fornitore')).toBe(false)
    expect(eCategoriaFiscale(null)).toBe(false)
  })
  it('ricava il tipo dal nome', () => {
    expect(tipoDaNome('TARI FORTE DEI MARMI')).toBe('tari')
    expect(tipoDaNome("AGENZIA DELL'ENTRATE IVA NOVEMBRE")).toBe('iva_periodica')
    expect(tipoDaNome('Tredicesima')).toBe('altro')
  })
  it('traduce il metodo di pagamento', () => {
    expect(metodoFiscale('f24')).toBe('f24')
    expect(metodoFiscale('bonifico_ordinario')).toBe('bonifico')
    expect(metodoFiscale('rid')).toBe('rid')
    expect(metodoFiscale('')).toBeNull()
  })
  it('fa una riga per rata con promemoria 7 giorni prima', () => {
    const r = righeFiscali({ companyId: 'c', nome: 'IVA 2021', rate: [{ dueDate: '2026-12-31', amount: '500' }, { dueDate: '2027-01-02', amount: 470.63 }], metodo: 'f24' })
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ title: 'IVA 2021 (rata 1/2)', amount: 500, due_date: '2026-12-31', reminder_date: '2026-12-24', status: 'pending', deadline_type: 'iva_periodica', payment_method: 'f24' })
    expect(r[1].reminder_date).toBe('2026-12-26')
  })
})
