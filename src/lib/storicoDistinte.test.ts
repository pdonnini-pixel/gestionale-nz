import { describe, expect, it } from 'vitest'
import { raggruppaDistinte, bonificiDellaDistinta, giornoOraRoma, type RigaStorico } from './storicoDistinte'

const riga = (id: string, at: string, amount: number, extra: Partial<RigaStorico> = {}): RigaStorico =>
  ({ id, amount, performed_at: at, note: null, ...extra })

describe('raggruppaDistinte', () => {
  it('16/12/2026 Zago: FDM alle 12:35 e FI alle 13:05 sono due distinte', () => {
    // orari salvati in UTC (Roma = UTC+1 a dicembre)
    const fdm = [0, 1, 2, 3].map(i => riga(`f${i}`, `2026-12-16T11:35:1${i}.000Z`, 100))
    const fi = [0, 1, 2].map(i => riga(`m${i}`, `2026-12-16T12:05:4${i}.000Z`, 200))
    const g = raggruppaDistinte([...fi, ...fdm])
    expect(g.map(x => x.righe.length)).toEqual([3, 4])
    expect(giornoOraRoma(g[0].inizio)).toEqual({ giorno: '2026-12-16', ora: '13:05' })
    expect(giornoOraRoma(g[1].inizio)).toEqual({ giorno: '2026-12-16', ora: '12:35' })
  })

  it('le righe con distinta_id stanno insieme anche se salvate a distanza', () => {
    const g = raggruppaDistinte([
      riga('a', '2026-12-18T08:00:00Z', 1, { distinta_id: 'X' }),
      riga('b', '2026-12-18T08:30:00Z', 1, { distinta_id: 'X' }),
      riga('c', '2026-12-18T08:00:05Z', 1, { distinta_id: 'Y' }),
    ])
    expect(g.map(x => x.righe.map(r => r.id))).toEqual([['c'], ['a', 'b']])
  })

  it('il giorno è quello di Roma, non quello UTC', () => {
    expect(giornoOraRoma('2026-12-16T23:30:00Z')).toEqual({ giorno: '2026-12-17', ora: '00:30' })
  })
})

describe('bonificiDellaDistinta', () => {
  it('raggruppa per bonifico e legge le note di credito dalla nota', () => {
    const rr = [
      riga('1', '2026-12-18T08:00:00Z', 320.68, { bonifico_n: 2, bonifico_causale: 'GGZ SF 13861/01 SF 15357/01 NC 14247/01' }),
      riga('2', '2026-12-18T08:00:01Z', 972.52, { bonifico_n: 2, note: 'Distinta — SALDO — al netto NC n.14247/01 del 10/07/2026 (8.133,74)' }),
      riga('3', '2026-12-18T08:00:02Z', 1525, { bonifico_n: 1 }),
    ]
    const b = bonificiDellaDistinta(rr, r => Number(r.amount))
    expect(b.map(x => [x.n, x.importo, x.righe.length])).toEqual([[1, 1525, 1], [2, 1293.2, 2]])
    expect(b[1].note).toEqual([{ rigaId: '2', numero: '14247/01', data: '2026-07-10', importo: 8133.74 }])
    expect(b[1].causale).toBe('GGZ SF 13861/01 SF 15357/01 NC 14247/01')
  })

  it('le righe di prima sono un bonifico ciascuna', () => {
    const b = bonificiDellaDistinta([riga('a', 'x', 1), riga('b', 'y', 2)], r => Number(r.amount))
    expect(b.map(x => x.chiave)).toEqual(['r:a', 'r:b'])
  })
})
