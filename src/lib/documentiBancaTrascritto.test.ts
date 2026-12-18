import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { leggiEstratto, controlloTrascrizione, pdfSenzaTesto, classificaDocumento, righeIntestazione, trovaConto } from './documentiBanca'

// Trascrizione (come la chiede trascrivi-documento-banca) dell'estratto Relax
// Banking BCC di Zago, novembre 2026, stampato con «Microsoft: Print To PDF».
const RIGHE = readFileSync(new URL('./__fixtures__/relax_bcc_stampa_trascritta.txt', import.meta.url), 'utf8').split('\n').filter(Boolean)

describe('PDF senza testo trascritto dall\'AI', () => {
  it('riconosce il PDF senza testo', () => {
    expect(pdfSenzaTesto([])).toBe(true)
    expect(pdfSenzaTesto(RIGHE)).toBe(false)
  })

  it('legge i 41 movimenti, i saldi, il conto, e la quadratura torna', () => {
    const p = leggiEstratto({ righePdf: RIGHE })
    expect(p.rows).toHaveLength(41)
    expect(p.saldi).toEqual({ iniziale: 17365.67, finale: 10026.3 })
    expect(p.rows.find((r) => r.amount === -16017.36)?.date).toBe('2026-11-03')
    expect(controlloTrascrizione(p, RIGHE)).toBeNull()
    const intestazione = righeIntestazione(RIGHE, p.rows)
    const conto = trovaConto(intestazione.join('\n'), [{ id: 'c', iban: 'IT00X0000000000000000000000', account_name: null, bank_name: 'BCC' }] as never)
    expect(conto?.id).toBe('c')
    expect(classificaDocumento({ testo: RIGHE.join('\n'), righe: RIGHE, conto, righeEstratto: p.rows.length, intestazione })).toBe('estratto_conto')
  })

  it('una cifra letta male ferma il caricamento', () => {
    const sbagliate = RIGHE.map((r) => r.replace('-1.163,11', '-1.168,11'))
    const msg = controlloTrascrizione(leggiEstratto({ righePdf: sbagliate }))
    expect(msg).toMatch(/non tornano/)
    expect(msg).toMatch(/Non è stato toccato niente/)
  })

  it('una data letta male ferma il caricamento', () => {
    const sbagliate = RIGHE.map((r) => r.replace('25/11/2026 25/11/2026 -1.163,11', '25/10/2026 25/10/2026 -1.163,11'))
    expect(controlloTrascrizione(leggiEstratto({ righePdf: sbagliate }), sbagliate)).toMatch(/date/)
  })

  it('senza saldi non si carica', () => {
    const senza = RIGHE.filter((r) => !/Saldo (iniziale|finale) al/.test(r))
    expect(controlloTrascrizione(leggiEstratto({ righePdf: senza }))).toMatch(/saldi/)
  })
})
