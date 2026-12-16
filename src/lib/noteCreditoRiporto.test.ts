import { describe, it, expect } from 'vitest'
import { distribuisciNoteCredito, noteDaLegare, type RigaDaPagare } from './noteCreditoRiporto'

// Le 21 fatture GGZ di luglio con scadenza 31/08/2026 (Zago, 16/12/2026).
const FATTURE_GGZ: [string, number][] = [
  ['13861', 320.68], ['13864', 485.93], ['13970', 2797.28], ['13971', 3353.66], ['14209', 3123.93],
  ['14222', 3309.25], ['14301', 5823.24], ['14369', 2175.57], ['14467', 3422.83], ['14502', 3614.56],
  ['14686', 1541.04], ['14688', 1556.84], ['14779', 5600.96], ['14839', 4002.27], ['15110', 1328.40],
  ['15112', 1191.33], ['15205', 1770.34], ['15357', 9106.26], ['15367', 3041.52], ['15390', 7493.30],
  ['15504', 14424.43],
]
const riga = (id: string, base: number, note: RigaDaPagare['note'] = [], fornitore = 'GGZ', ricevePortati = true): RigaDaPagare =>
  ({ id, fornitore, ordine: `2026-08-31|${id}`, base, note, ricevePortati })
const somma = (r: Record<string, { netto: number }>) => Math.round(Object.values(r).reduce((s, x) => s + x.netto, 0) * 100) / 100

describe('distribuisciNoteCredito', () => {
  it('caso GGZ: due note da 15.752,64 spuntate su una fattura da 320,68', () => {
    const righe = FATTURE_GGZ.map(([id, imp]) => riga(id, imp,
      id === '13861' ? [{ id: 'NC14247', credito: 8133.74 }, { id: 'NC14248', credito: 7618.90 }] : []))
    const e = distribuisciNoteCredito(righe)
    // Il totale da pagare è il netto vero: 79.483,62 − 15.752,64
    expect(somma(e.righe)).toBe(63730.98)
    expect(e.avanzo).toEqual({})
    // La fattura piccola si paga intera, le note passano su altre fatture, intere
    expect(e.righe['13861'].netto).toBe(320.68)
    expect(e.righe['13861'].creditoUscito).toBe(15752.64)
    expect(e.righe['15357'].netto).toBe(972.52)
    expect(e.righe['15357'].usi).toEqual([{ ncId: 'NC14247', importo: 8133.74, riportata: true, daRigaId: '13861' }])
    expect(e.righe['15390'].netto).toBe(7493.30)
    expect(e.righe['15504'].netto).toBe(6805.53)
    // Nessun bonifico a zero
    expect(Object.values(e.righe).every(r => r.netto > 0)).toBe(true)
  })

  it('una nota che ci sta resta dove è stata spuntata, anche a zero esatto', () => {
    const e = distribuisciNoteCredito([riga('A', 500, [{ id: 'N1', credito: 500 }]), riga('B', 1000)])
    expect(e.righe.A).toEqual({ netto: 0, usi: [{ ncId: 'N1', importo: 500, riportata: false }], creditoUscito: 0 })
    expect(e.righe.B.netto).toBe(1000)
  })

  it('se nessuna fattura la contiene intera la nota si divide sopra zero', () => {
    const e = distribuisciNoteCredito([riga('A', 100, [{ id: 'N1', credito: 1500 }]), riga('B', 1000), riga('C', 800)])
    expect(somma(e.righe)).toBe(400)
    expect(e.righe.B.netto).toBeGreaterThan(0)
    expect(e.righe.C.netto).toBeGreaterThan(0)
    expect(e.avanzo).toEqual({})
  })

  it('il credito che non trova posto resta sulla nota, mai un bonifico a zero', () => {
    const e = distribuisciNoteCredito([riga('A', 100, [{ id: 'N1', credito: 5000 }]), riga('B', 1000)])
    expect(e.righe.A.netto).toBe(100)
    expect(e.righe.B.netto).toBe(0.01)
    expect(e.avanzo.GGZ).toBe(4000.01)
  })

  it('il credito non passa a un altro fornitore né a un acconto', () => {
    const e = distribuisciNoteCredito([
      riga('A', 100, [{ id: 'N1', credito: 900 }]),
      riga('X', 5000, [], 'ALTRO'),
      riga('P', 5000, [], 'GGZ', false),
    ])
    expect(e.righe.X.netto).toBe(5000)
    expect(e.righe.P.netto).toBe(5000)
    expect(e.righe.A.netto).toBe(100)
    expect(e.avanzo.GGZ).toBe(900)
  })
})

describe('noteDaLegare', () => {
  const credito = () => 8133.74
  it('la fattura che ha ceduto la nota non riceve nessun legame', () => {
    expect(noteDaLegare([], ['NC14247'], credito)).toEqual([])
  })
  it('la fattura che riceve la nota la lega con il credito scalato', () => {
    expect(noteDaLegare([{ ncId: 'NC14247', importo: 8133.74, riportata: true, daRigaId: '13861' }], [], credito))
      .toEqual([{ ncId: 'NC14247', importo: 8133.74 }])
  })
  it('senza piano ridistribuito resta il legame di sempre', () => {
    expect(noteDaLegare(undefined, ['NC14247'], credito)).toEqual([{ ncId: 'NC14247', importo: 8133.74 }])
  })
})
