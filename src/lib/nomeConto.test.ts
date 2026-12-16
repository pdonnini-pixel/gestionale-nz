import { describe, it, expect } from 'vitest'
import { nomeConto } from './nomeConto'

describe('nomeConto', () => {
  it('aggiunge la sigla al nome della banca', () => {
    expect(nomeConto({ bank_name: 'BCC di Pontassieve', sigla: 'FDM' })).toBe('BCC di Pontassieve · FDM')
  })
  it('senza sigla resta la banca (anche dove la colonna non esiste)', () => {
    expect(nomeConto({ bank_name: 'MPS' })).toBe('MPS')
    expect(nomeConto({ bank_name: 'MPS', sigla: '  ' })).toBe('MPS')
  })
  it('usa il valore di ripiego se il conto manca', () => {
    expect(nomeConto(undefined, 'N/D')).toBe('N/D')
    expect(nomeConto({ bank_name: '' }, 'Banca')).toBe('Banca')
  })
})
