import { describe, expect, it } from 'vitest'
import {
  componiBonifici, causaleBonifico, siglaFornitore, testoMailDistinta, noteDallaNota,
  type RigaDistinta,
} from './distintaBonifici'

import { fmt } from '../pages/scadenzario/helpers'

// Distinta MPS · FI del 16/12/2026 su Zago, come è stata creata (netti già scalati).
const GGZ: [string, number, { id: string; num: string; imp: number }?][] = [
  ['13861/01', 320.68], ['15357/01', 972.52, { id: 'nc1', num: '14247/01', imp: 8133.74 }], ['13864/01', 485.93],
  ['13970/01', 2797.28], ['13971/01', 3353.66], ['14209/01', 3123.93], ['14222/01', 3309.25], ['14301/01', 5823.24],
  ['14369/01', 2175.57], ['14467/01', 3422.83], ['14502/01', 3614.56], ['14686/01', 1541.04], ['14688/01', 1556.84],
  ['14779/01', 5600.96], ['15110/01', 1328.40], ['15112/01', 1191.33], ['15205/01', 1770.34], ['14839/01', 4002.27],
  ['15367/01', 3041.52], ['15390/01', 7493.30], ['15504/01', 6805.53, { id: 'nc2', num: '14248/01', imp: 7618.90 }],
]
const righe16dic = (): RigaDistinta[] => [
  { idx: 0, bankId: 'fi', fornitoreChiave: 'v:00000000001', fornitore: 'EPPI S.R.L.', numero: '47', data: null, tipo: 'SALDO', netto: 1525, note: [] },
  ...GGZ.map(([num, netto, nc], i) => ({
    idx: i + 1, bankId: 'fi', fornitoreChiave: 'v:00000000002', fornitore: 'GGZ SRL', numero: num, data: null, tipo: 'SALDO', netto,
    note: nc ? [{ ncId: nc.id, numero: nc.num, data: '2026-07-10', importo: nc.imp }] : [],
  })),
]

describe('componiBonifici', () => {
  it('distinta GGZ del 16/12: 5 bonifici, stesso totale, note dentro il pacchetto della fattura', () => {
    const b = componiBonifici(righe16dic())
    expect(b.map(x => x.importo)).toEqual([1525, 7930.07, 21469.38, 12988.91, 21342.62])
    expect(b.reduce((s, x) => s + x.importo, 0)).toBeCloseTo(65255.98, 2)
    expect(b[1].causale).toBe('GGZ SF 13861/01 SF 15357/01 NC 14247/01 SF 13864/01 SF 13970/01 SF 13971/01')
    expect(b[4].causale).toBe('GGZ SF 14839/01 SF 15367/01 SF 15390/01 SF 15504/01 NC 14248/01')
    // la fattura compare al lordo, la nota in negativo
    expect(b[1].documenti[1]).toMatchObject({ tipo: 'SF', numero: '15357/01', importo: 9106.26 })
    expect(b[1].documenti[2]).toMatchObject({ tipo: 'NC', numero: '14247/01', importo: -8133.74 })
    for (const x of b) {
      expect(x.documenti.length).toBeLessThanOrEqual(6)
      expect(x.causale.length).toBeLessThanOrEqual(140)
      expect(x.documenti.reduce((s, d) => s + d.importo, 0)).toBeCloseTo(x.importo, 2)
    }
    expect(b.slice(1).map(x => `${x.pacchetto}/${x.pacchetti}`)).toEqual(['1/4', '2/4', '3/4', '4/4'])
    expect(b[0].causale).toBe('EPPI SF 47')
  })

  it('fatture che si dividono la stessa nota restano nello stesso bonifico', () => {
    const r: RigaDistinta[] = [1, 2, 3, 4, 5, 6, 7].map(i => ({
      idx: i, bankId: 'b', fornitoreChiave: 'v:1', fornitore: 'ACME SPA', numero: `F${i}`, data: null, tipo: 'SALDO', netto: 100,
      note: i === 5 || i === 6 ? [{ ncId: 'n', numero: 'NC9', data: null, importo: 10 }] : [],
    }))
    const b = componiBonifici(r)
    const conNota = b.find(x => x.righe.includes(5))!
    expect(conNota.righe).toContain(6)
    expect(conNota.documenti.filter(d => d.tipo === 'NC')).toEqual([{ tipo: 'NC', numero: 'NC9', data: null, importo: -20 }])
  })

  it('banche e fornitori diversi non si mescolano, le scadenze fiscali sono un versamento ciascuna', () => {
    const r: RigaDistinta[] = [
      { idx: 0, bankId: 'a', fornitoreChiave: 'v:1', fornitore: 'ALFA SRL', numero: '1', data: null, tipo: 'SALDO', netto: 10, note: [] },
      { idx: 1, bankId: 'b', fornitoreChiave: 'v:1', fornitore: 'ALFA SRL', numero: '2', data: null, tipo: 'SALDO', netto: 20, note: [] },
      { idx: 2, bankId: 'a', fornitoreChiave: 'v:2', fornitore: 'BETA SRL', numero: '3', data: null, tipo: 'SALDO', netto: 30, note: [] },
      { idx: 3, bankId: 'a', fornitoreChiave: 'f', fornitore: 'F24', numero: 'IVA novembre', data: null, tipo: 'SALDO', netto: 40, note: [], fiscale: true },
      { idx: 4, bankId: 'a', fornitoreChiave: 'f', fornitore: 'F24', numero: 'Ritenute', data: null, tipo: 'SALDO', netto: 50, note: [], fiscale: true },
    ]
    const b = componiBonifici(r)
    expect(b.map(x => [x.n, x.bankId, x.righe])).toEqual([[1, 'a', [0]], [2, 'a', [2]], [3, 'a', [3]], [4, 'a', [4]], [5, 'b', [1]]])
    expect(b[2].fiscale).toBe(true)
  })

  it('un acconto si legge in causale', () => {
    const b = componiBonifici([{ idx: 0, bankId: 'a', fornitoreChiave: 'v', fornitore: 'Wolf Group S.r.l.', numero: '285', data: null, tipo: 'ACCONTO (rata 1/3)', netto: 500, note: [] }])
    expect(b[0].causale).toBe('WOLF ACC SF 285')
  })
})

describe('siglaFornitore e causale', () => {
  it('toglie la forma societaria', () => {
    expect(siglaFornitore('GGZ SRL')).toBe('GGZ')
    expect(siglaFornitore('EPPI S.R.L.')).toBe('EPPI')
    expect(siglaFornitore('IL FORNO S.R.L.')).toBe('FORNO')
    expect(siglaFornitore('A2A SPA')).toBe('A2A')
    expect(causaleBonifico('GGZ SRL', [{ tipo: 'SF', numero: '1', data: null, importo: 1 }])).toBe('GGZ SF 1')
  })
})

describe('testoMailDistinta', () => {
  it('scrive bonifici, documenti, causale e totali', () => {
    const bonifici = componiBonifici(righe16dic())
    const { subject, body } = testoMailDistinta({
      dataStr: '16/12/2026',
      banche: [{ nome: 'MPS · FI', iban: 'IT00', saldoIniziale: 93658.62, bonifici }],
      beneficiario: b => (b.fornitore === 'GGZ SRL' ? { piva: '00000000002', metodo: 'Bonifico ordinario' } : {}),
      fmt,
    })
    expect(subject).toBe('Disposizione pagamenti fornitori - 16/12/2026')
    expect(body).toContain('BONIFICO 2 · GGZ SRL (P.IVA: 00000000002) · pacchetto 1 di 4')
    expect(body).toContain('NC 14247/01 del 10/07/2026')
    expect(body).toContain('−8.133,74 €')
    expect(body).toContain('IMPORTO BONIFICO:')
    expect(body).toContain('Causale: GGZ SF 14839/01 SF 15367/01 SF 15390/01 SF 15504/01 NC 14248/01')
    expect(body).toContain('Saldo residuo stimato: 28.402,64 €')
    expect(body).toContain('TOTALE COMPLESSIVO: 65.255,98 €')
    expect(body).toContain('Bonifici da fare: 5  ·  Fatture: 22  ·  Note di credito scalate: 2')
  })
})

describe('noteDallaNota', () => {
  it('legge le note di credito dalla nota della disposizione', () => {
    expect(noteDallaNota('Distinta del 16/12/2026 — MPS · FI — SALDO — al netto NC n.14247/01 del 10/07/2026 (8.133,74)'))
      .toEqual([{ numero: '14247/01', data: '2026-07-10', importo: 8133.74 }])
    expect(noteDallaNota('… — al netto NC n.92 del 05/08/2026 (67,22) e NC n.109 (237,90)'))
      .toEqual([{ numero: '92', data: '2026-08-05', importo: 67.22 }, { numero: '109', data: null, importo: 237.9 }])
    expect(noteDallaNota('Distinta del 16/12/2026 — MPS — SALDO')).toEqual([])
  })
})
