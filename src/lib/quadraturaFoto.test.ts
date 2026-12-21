import { describe, expect, it } from 'vitest'
import { quadraturaDaFoto, propostaContantiNota, senzaScontrinoNota } from './quadraturaFoto'

const base = {
  isClosedDay: false,
  photoRtCash: null,
  photoCancellations: null,
  photoPosRefunds: null,
  otherTyped: 0,
  invoicesTotal: 0,
  fotoCerta: true,
  cashDifference: 0,
}

describe('quadraturaDaFoto', () => {
  // Numeri veri di Valdichiana, 20/12/2026: annullo da 115,52 stornato sul POS e
  // vendita da 92,96 pagata con Bancomat senza scontrino fiscale (carta finita).
  const valdichiana = {
    ...base,
    photoTotal: 11001.03, photoRtCash: 1484.9, photoCancellations: 115.52, photoPosRefunds: 115.52,
    posFromPhoto: 9609.09, totalTyped: 11093.99, posTyped: 9609.09, cashTyped: 1484.9,
  }

  it('Valdichiana 20/12/2026: cassetto al centesimo, si propone la vendita senza scontrino e non si toccano i contanti', () => {
    const q = quadraturaDaFoto(valdichiana)!
    expect(q.tuttoTorna).toBe(false)
    expect(q.proposta).toBeNull()
    expect(q.senzaScontrino).toBe(92.96)
    expect(senzaScontrinoNota(92.96)).toContain('92,96')
  })

  it('Valdichiana con la vendita già segnata: tutto torna, niente da proporre', () => {
    const q = quadraturaDaFoto({ ...valdichiana, senzaScontrinoSegnate: 92.96 })!
    expect(q.contantiAttesi).toBe(1484.9)
    expect(q.tuttoTorna).toBe(true)
    expect(q.proposta).toBeNull()
    expect(q.senzaScontrino).toBeNull()
  })

  it('contanti del registratore con dentro l\'annullo: il cassetto è sotto della stessa cifra, si propone totale e contanti', () => {
    const q = quadraturaDaFoto({ ...valdichiana, cashDifference: -92.96 })!
    expect(q.contantiAttesi).toBe(1391.94)
    expect(q.proposta).toEqual({ total: 11001.03, cash: 1391.94, gap: 92.96, rtCash: 1484.9, annulli: 115.52, storniPos: 115.52 })
    expect(q.senzaScontrino).toBeNull()
    expect(propostaContantiNota(q.proposta!)).toContain('92,96')
  })

  it('cassetto non ancora contato: si mostra il conto ma non si propone niente', () => {
    const q = quadraturaDaFoto({ ...valdichiana, cashDifference: null })!
    expect(q.tuttoTorna).toBe(false)
    expect(q.proposta).toBeNull()
    expect(q.senzaScontrino).toBeNull()
  })

  it('cassetto con una differenza diversa: nessuna delle due proposte', () => {
    const q = quadraturaDaFoto({ ...valdichiana, cashDifference: -20 })!
    expect(q.proposta).toBeNull()
    expect(q.senzaScontrino).toBeNull()
  })

  it('pagamenti che non arrivano al totale: niente vendita senza scontrino', () => {
    const q = quadraturaDaFoto({ ...valdichiana, totalTyped: 11200 })!
    expect(q.senzaScontrino).toBeNull()
  })

  it('giornata che torna: nessuna proposta', () => {
    const q = quadraturaDaFoto({ ...base, photoTotal: 1256.98, posFromPhoto: 1158.98, totalTyped: 1256.98, posTyped: 1158.98, cashTyped: 98 })!
    expect(q.tuttoTorna).toBe(true)
    expect(q.proposta).toBeNull()
  })

  it('Barberino 20/12/2026: fattura pagata col POS e in contanti entra nei contanti attesi', () => {
    const q = quadraturaDaFoto({ ...base, photoTotal: 7362.58, posFromPhoto: 6042.48, invoicesTotal: 160.95, totalTyped: 7362.58, posTyped: 6042.48, cashTyped: 1481.05 })!
    expect(q.contantiAttesi).toBe(1481.05)
    expect(q.tuttoTorna).toBe(true)
  })

  it('POS diverso dalla foto: niente proposta automatica, si indica la riga', () => {
    const q = quadraturaDaFoto({ ...base, photoTotal: 1000, posFromPhoto: 800, totalTyped: 1100, posTyped: 900, cashTyped: 200 })!
    expect(q.righe[1].ok).toBe(false)
    expect(q.proposta).toBeNull()
  })

  it('senza scontrini POS nella foto non c\'è riquadro', () => {
    expect(quadraturaDaFoto({ ...base, photoTotal: 500, posFromPhoto: null, totalTyped: 500, posTyped: 300, cashTyped: 200 })).toBeNull()
  })

  it('totale entro la tolleranza: i contanti partono dal totale scritto', () => {
    const q = quadraturaDaFoto({ ...base, photoTotal: 1000, posFromPhoto: 800, totalTyped: 1000.5, posTyped: 800, cashTyped: 200.5 })!
    expect(q.tuttoTorna).toBe(true)
  })

  it('lettura incerta della foto: si mostra il conto ma non si propone la correzione', () => {
    const q = quadraturaDaFoto({ ...base, fotoCerta: false, photoTotal: 11001.03, posFromPhoto: 9609.09, totalTyped: 11093.99, posTyped: 9609.09, cashTyped: 1484.9 })!
    expect(q.tuttoTorna).toBe(false)
    expect(q.proposta).toBeNull()
    expect(q.senzaScontrino).toBeNull()
  })

  it('negozio chiuso o foto non letta: niente riquadro', () => {
    expect(quadraturaDaFoto({ ...base, isClosedDay: true, photoTotal: 1, posFromPhoto: 0, totalTyped: 0, posTyped: 0, cashTyped: 0 })).toBeNull()
    expect(quadraturaDaFoto({ ...base, photoTotal: null, posFromPhoto: 0, totalTyped: 0, posTyped: 0, cashTyped: 0 })).toBeNull()
  })
})
