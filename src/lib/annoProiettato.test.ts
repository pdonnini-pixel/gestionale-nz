import { describe, expect, it } from 'vitest'
import { annoProiettatoAzienda, splitMonthly, CODICE_TUTTI } from './annoProiettato'

const centri = [
  { code: 'sede', role: 'hq' }, { code: 'neg1', role: 'outlet' }, { code: 'neg2', role: 'outlet' },
  { code: 'nondivise', role: 'non_operational' },
]
const conti = [
  { code: '51', level: 1, is_revenue: true }, { code: '510100', level: 3, is_revenue: true },
  { code: '61', level: 1, is_revenue: false }, { code: '610100', level: 3, is_revenue: false }, { code: '620100', level: 3, is_revenue: false },
]
const mesi = (cc: string, ac: string, annuo: number, approvato = true) =>
  splitMonthly(annuo).map((v, i) => ({ cost_center: cc, account_code: ac, month: i + 1, budget_amount: v, is_approved: approvato }))

describe('annoProiettatoAzienda', () => {
  const preventivo = [
    ...mesi('sede', '610100', 120_000), ...mesi('neg1', '610100', 240_000), ...mesi('neg2', '620100', 60_000, false),
    ...mesi('nondivise', '610100', 999_999), ...mesi('rettifica_bilancio', '610100', -50_000),
  ]
  const ricaviPrev = (cc: string, annuo: number) => Array.from({ length: 12 }, (_, i) => ({ cost_center: cc, account_code: '510100', month: i + 1, entry_type: 'rev_monthly', amount: annuo / 12 }))

  it('consuntivo dove c\'è, preventivo dove manca, centro per centro; imposte tolte', () => {
    const confronto = [
      ...ricaviPrev('neg1', 600_000), ...ricaviPrev('neg2', 120_000),
      // neg1: incassi veri fino a marzo, più alti del preventivo
      ...[1, 2, 3].map(m => ({ cost_center: 'neg1', account_code: '510100', month: m, entry_type: 'cons_monthly', amount: 60_000 })),
    ]
    const p = annoProiettatoAzienda({ centriCosto: centri, conti, preventivo, confronto, imposte: 10_000 })!
    expect(p.centri).toEqual(['sede', 'neg1', 'neg2'])
    expect(p.ricavi).toBeCloseTo(3 * 60_000 + 9 * 50_000 + 120_000, 2)
    expect(p.costi).toBeCloseTo(120_000 + 240_000 + 60_000, 2) // centri non operativi e rettifica di bilancio fuori
    expect(p.anteImposte).toBeCloseTo(p.ricavi - p.costi, 2)
    expect(p.risultato).toBeCloseTo(p.anteImposte - 10_000, 2)
    expect(p.meseConsuntivo).toBe(3)
  })

  it('rettifiche dei centri e d\'azienda; l\'annuale vince sulle mensili', () => {
    const confronto = [
      ...ricaviPrev('neg1', 600_000),
      { cost_center: 'neg1', account_code: '610100', month: 2, entry_type: 'rett_monthly', amount: 0, rettifica_amount: 1_000 },
      { cost_center: 'neg1', account_code: '610100', month: 0, entry_type: 'rettifica', amount: 0, rettifica_amount: 5_000 },
      { cost_center: CODICE_TUTTI, account_code: '620100', month: 0, entry_type: 'rettifica', amount: 0, rettifica_amount: 2_500 },
    ]
    const p = annoProiettatoAzienda({ centriCosto: centri, conti, preventivo, confronto, imposte: 0 })!
    expect(p.costi).toBeCloseTo(420_000 + 5_000 + 2_500, 2)
  })

  it('senza preventivo non c\'è un anno proiettato, anche con i ricavi del consuntivo', () => {
    const confronto = [1, 2, 3].map(m => ({ cost_center: 'neg1', account_code: '510100', month: m, entry_type: 'cons_monthly', amount: 60_000 }))
    expect(annoProiettatoAzienda({ centriCosto: centri, conti, preventivo: [], confronto, imposte: 0 })).toBeNull()
    // la sola rettifica di bilancio non è un preventivo
    expect(annoProiettatoAzienda({ centriCosto: centri, conti, preventivo: mesi('rettifica_bilancio', '610100', -50_000), confronto, imposte: 0 })).toBeNull()
  })

  it('chi non approva i budget vede solo i centri non in bozza', () => {
    const p = annoProiettatoAzienda({ centriCosto: centri, conti, preventivo, confronto: [], imposte: 0, soloApprovati: true })!
    expect(p.centri).toEqual(['sede', 'neg1'])
    expect(p.costi).toBeCloseTo(360_000, 2)
  })

  it('senza centri visibili non c\'è proiezione', () => {
    expect(annoProiettatoAzienda({ centriCosto: centri, conti, preventivo: mesi('neg1', '610100', 1000, false), confronto: [], imposte: 0, soloApprovati: true })).toBeNull()
  })
})
