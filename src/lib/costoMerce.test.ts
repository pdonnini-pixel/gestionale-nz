import { describe, expect, it } from 'vitest'
import { correzioneMerce, cruscottoCorretto, nomeCosto, noteCostoMerce, relazioneCorretta, type ScontiMerceRaw } from './costoMerce'
import type { DatiCruscottoRaw } from './cruscotto'
import type { DatiRelazioneRaw } from './relazioneSoci'

const moda = (y: number, vendite: number, costo: number, o = 'a') => ({ o, y, m: 1, ingressi: 1, scontrini: 1, vendite, costo, listino: 0 })
const raw = (m: ReturnType<typeof moda>[]) => ({ anno: 2026, moda: m }) as unknown as DatiCruscottoRaw
const a26 = { y: 2026, primo_mese: 1, ultimo_mese: 11, documenti: 10, esclusi: 0, listino: 1000, sconti_fattura: 100, note_sconto: 40 }
const sconti = (x: Partial<ScontiMerceRaw> = {}): ScontiMerceRaw => ({ attivo: true, anni: [a26], bilancio: [{ y: 2025, ricavi: 2000, merce: 900 }], ...x })
const due = raw([moda(2026, 1000, 500), moda(2025, 1000, 600)])

describe('costo della merce al netto degli sconti', () => {
  it('spenta o senza funzione: gli stessi dati, nessuna nota', () => {
    for (const s of [null, { attivo: false }]) {
      const c = correzioneMerce(s, due)
      expect(c).toBeNull()
      expect(cruscottoCorretto(due, c)).toBe(due)
      expect(noteCostoMerce(c)).toEqual([])
      expect(nomeCosto(c)).toBe('costo MODA')
    }
  })
  it('toglie gli sconti una volta sola: in fattura più note di credito, sul listino', () => {
    const c = correzioneMerce(sconti(), due)
    expect(c?.ora?.pct).toBeCloseTo(14)
    expect(cruscottoCorretto(due, c).moda.find(r => r.y === 2026)?.costo).toBeCloseTo(430)
    expect(due.moda[0].costo).toBe(500) // i dati letti non cambiano: rifare il conto non toglie altro
  })
  it("anno senza fatture: la merce pesa sui ricavi come nel bilancio", () => {
    const c = correzioneMerce(sconti(), due)
    expect(c?.prima?.fonte).toBe('bilancio')
    expect(cruscottoCorretto(due, c).moda.find(r => r.y === 2025)?.costo).toBeCloseTo(450)
    const rel = relazioneCorretta({ moda_anno: [{ y: 2025, vendite: 1000, costo: 600 }] } as unknown as DatiRelazioneRaw, c)
    expect(rel.moda_anno?.[0].costo).toBeCloseTo(450)
  })
  it('senza fatture e senza bilancio l\'anno resta al costo MODA', () => {
    const c = correzioneMerce(sconti({ bilancio: [] }), due)
    expect(c?.prima).toBeNull()
    expect(cruscottoCorretto(due, c).moda.find(r => r.y === 2025)?.costo).toBe(600)
  })
  it('fino a marzo guarda anche i documenti dell\'anno prima', () => {
    const c = correzioneMerce(sconti({ anni: [{ ...a26, y: 2025, listino: 9000, sconti_fattura: 900, note_sconto: 0 }, { ...a26, ultimo_mese: 2, sconti_fattura: 0, note_sconto: 0 }] }), due)
    expect(c?.ora?.pct).toBeCloseTo(9)
    expect(c?.prima?.fonte).toBe('sconti')
  })
  it("poche fatture a fine anno non sostituiscono il bilancio", () => {
    expect(correzioneMerce(sconti({ anni: [a26, { ...a26, y: 2025, primo_mese: 12, ultimo_mese: 12 }] }), due)?.prima?.fonte).toBe('bilancio')
  })
  it('percentuali senza senso non correggono niente', () => {
    expect(correzioneMerce(sconti({ anni: [{ ...a26, sconti_fattura: 5000 }], bilancio: [] }), due)).toBeNull()
  })
})
