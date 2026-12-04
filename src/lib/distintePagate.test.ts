import { describe, it, expect } from 'vitest'
import { righePagate, type RigaDistinta } from './distintePagate'

const fattura = (amount_paid: number, status = 'parziale', gross = 17028.33) =>
  ({ id: 'wolf-357-r2', gross_amount: gross, status, amount_paid })

describe('righePagate', () => {
  it('Wolf 357: il saldo appena disposto non risulta pagato per colpa dell\'acconto', () => {
    const p = fattura(8514.17)
    const righe: RigaDistinta[] = [
      { id: 'saldo', amount: 8514.16, performed_at: '2026-12-04T16:03:16Z', payables: p },
      { id: 'acconto', amount: 8514.17, performed_at: '2026-11-05T15:11:22Z', payables: p },
    ]
    const s = righePagate(righe)
    expect(s.has('acconto')).toBe(true)
    expect(s.has('saldo')).toBe(false)
  })

  it('quando esce anche il saldo, tutte e due le righe sono pagate', () => {
    const p = fattura(17028.33, 'pagato')
    const s = righePagate([
      { id: 'acconto', amount: 8514.17, performed_at: '2026-11-05', payables: p },
      { id: 'saldo', amount: 8514.16, performed_at: '2026-12-04', payables: p },
    ])
    expect([...s].sort()).toEqual(['acconto', 'saldo'])
  })

  it('un acconto unico uscito resta pagato anche se la fattura e\' aperta (Wolf 218)', () => {
    const p = fattura(39445.9, 'parziale', 79683.24)
    expect(righePagate([{ id: 'a', amount: 39445.9, performed_at: '2026-08-06', payables: p }]).has('a')).toBe(true)
  })

  it('una riga nuova su una fattura mai pagata non e\' pagata', () => {
    const p = fattura(0, 'scaduto', 1280)
    expect(righePagate([{ id: 'x', amount: 1280, performed_at: '2026-12-04', payables: p }]).size).toBe(0)
  })
})
