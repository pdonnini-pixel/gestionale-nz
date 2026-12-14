import { describe, it, expect } from 'vitest'
import { scegliFattureDelMese, periodoDefault, righeElenco, meseDopo, dataIt, tipoDocumento, type FatturaAcquisto } from './elencoFattureStudio'

const f = (over: Partial<FatturaAcquisto>): FatturaAcquisto => ({
  invoice_id: Math.random().toString(), numero: '1', data_fattura: '2026-11-10', arrivata_il: '2026-11-12',
  tipo_documento: 'TD01', fornitore: 'X', partita_iva: null, imponibile: 100, imposta: 22, totale: 122,
  ritenuta: 0, netto_a_pagare: 122, negozio: 'TORINO', fonte_negozio: 'regola del fornitore', riparto: null, ...over,
})

describe('scegliFattureDelMese (file di novembre 2026 di Sabrina)', () => {
  const p = { meseInizio: '2026-11-01', filePrecedente: '2026-11-05', fileAttuale: '2026-12-14' }

  it('tiene le fatture datate nel mese e arrivate entro il giorno del file', () => {
    const s = scegliFattureDelMese([f({ numero: 'a' }), f({ numero: 'b', data_fattura: '2026-11-30', arrivata_il: '2026-12-11' })], p)
    expect(s.dentro.map(x => x.numero)).toEqual(['a', 'b'])
  })

  it('le fatture di ottobre arrivate fino al 5/11 erano nel file di ottobre, quelle dopo entrano', () => {
    const s = scegliFattureDelMese([
      f({ numero: 'ott-3', data_fattura: '2026-10-30', arrivata_il: '2026-11-03' }),
      f({ numero: 'ott-5', data_fattura: '2026-10-31', arrivata_il: '2026-11-05' }),
      f({ numero: 'ott-6', data_fattura: '2026-10-31', arrivata_il: '2026-11-06' }),
    ], p)
    expect(s.dentro.map(x => x.numero)).toEqual(['ott-6'])
  })

  it('le fatture arrivate dopo il giorno del file vanno al mese dopo', () => {
    const s = scegliFattureDelMese([f({ data_fattura: '2026-11-28', arrivata_il: '2026-12-15' })], p)
    expect(s.dentro).toHaveLength(0)
  })

  it('le fatture datate a dicembre non entrano nel file di novembre', () => {
    const s = scegliFattureDelMese([f({ data_fattura: '2026-12-01', arrivata_il: '2026-12-02' })], p)
    expect(s.dentro).toHaveLength(0)
  })

  it('note di credito e integrazioni vanno nelle escluse con il motivo', () => {
    const s = scegliFattureDelMese([f({ tipo_documento: 'TD04' }), f({ tipo_documento: 'TD17' }), f({ tipo_documento: 'TD24' })], p)
    expect(s.dentro.map(x => x.tipo_documento)).toEqual(['TD24'])
    expect(s.escluse.map(x => x.motivo)).toEqual(['nota di credito', "integrazione acquisto servizi dall'estero"])
  })
})

describe('supporto', () => {
  it('periodo di default: file precedente il 5 del mese', () => {
    expect(periodoDefault('2026-11-01', '2026-12-14')).toEqual({ meseInizio: '2026-11-01', filePrecedente: '2026-11-05', fileAttuale: '2026-12-14' })
  })
  it('mese dopo, anche a dicembre', () => {
    expect(meseDopo('2026-12-01')).toBe('2027-01-01')
    expect(meseDopo('2026-09-01')).toBe('2026-10-01')
  })
  it('date e tipi in italiano', () => {
    expect(dataIt('2026-11-05')).toBe('05/11/2026')
    expect(tipoDocumento('TD24')).toBe('TD24 Fattura differita')
    expect(tipoDocumento(null)).toBe('TD01 Fattura')
  })
  it('le righe senza negozio si segnalano e il totale torna', () => {
    const r = righeElenco([f({ totale: 10 }), f({ totale: 5.5, negozio: null, fonte_negozio: null })])
    expect(r[2].kind).toBe('warn')
    expect(r[2].cells[13]).toBe('DA DECIDERE')
    expect(r[3].kind).toBe('close')
    expect(r[3].cells[10]).toBe(15.5)
  })
})
