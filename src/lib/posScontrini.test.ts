import { describe, it, expect } from 'vitest'
import { assignPosReceipts, sameTerminalId, posReceiptsFrom, openPosTotal, posCarryOver, carryOverChannel, carryOverNote, pendingReceiptNote, receiptFromPreviousDay, previousDayReceiptNote, posRowsVsPhoto, carryRemovedFromNote, type PosChannelLite } from './posScontrini'

// Righe di Barberino come sono in anagrafica (06/11/2026)
const BARBERINO: PosChannelLite[] = [
  { id: 'mps', label: 'POS MPS', kind: 'pos', terminal_code: '00004', pos_terminal_id: '86028817' },
  { id: 'mpsAmex', label: 'POS MPS Amex', kind: 'pos_amex', terminal_code: '00004', pos_terminal_id: '86028817' },
  { id: 'bcc', label: 'POS BCC', kind: 'pos', terminal_code: '00003', pos_terminal_id: '84570955' },
  { id: 'bccAmex', label: 'POS BCC Amex', kind: 'pos_amex', terminal_code: '00003', pos_terminal_id: '84570955' },
  { id: 'pbl', label: 'Pay by link', kind: 'pos', terminal_code: '00004', pos_terminal_id: null },
]
const rc = (terminal_id: string | null, acquirer: string | null, amount: number, extra: Partial<{ circuit: string; status: 'chiusura' | 'non_chiusa' }> = {}) =>
  ({ terminal_id, acquirer, circuit: extra.circuit ?? null, merchant: null, amount, status: extra.status ?? null })

describe('sameTerminalId', () => {
  it('accetta una cifra diversa o mancante', () => {
    expect(sameTerminalId('86028817', '86028817')).toBe(true)
    expect(sameTerminalId('86028817', '80028817')).toBe(true)
    expect(sameTerminalId('84570990', '8450990')).toBe(true)
    expect(sameTerminalId('86028817', '86028816')).toBe(true)
  })
  it('rifiuta due cifre diverse e i codici corti', () => {
    expect(sameTerminalId('86028817', '84570955')).toBe(false)
    expect(sameTerminalId('86028817', '86028866')).toBe(false)
    expect(sameTerminalId('00004', '00003')).toBe(false)
  })
})

describe('assignPosReceipts', () => {
  it('Barberino 04/11: POS principale non chiuso e POS di riserva vanno tutti e due su MPS', () => {
    const out = assignPosReceipts([
      rc('86028817', 'Nexi', 145.56, { status: 'non_chiusa' }),
      rc('86028816', 'Nexi', 288),
    ], BARBERINO)
    expect(out.mps.total).toBe(433.56)
    expect(out.mps.receipts.map((r) => r.reason)).toEqual(['terminale', 'terminale_simile'])
    expect(out.bcc).toBeUndefined()
  })
  it('un POS di riserva con TML lontano va sulla riga della sua banca', () => {
    const out = assignPosReceipts([rc('86028817', 'Nexi', 100), rc('11112222', 'Nexi', 50)], BARBERINO)
    expect(out.mps.total).toBe(150)
    expect(out.mps.receipts[1].reason).toBe('banca')
  })
  it('Amex sulla riga Amex del terminale', () => {
    const out = assignPosReceipts([rc('84570955', 'BCC', 167.4, { circuit: 'Amex' }), rc('84570955', 'BCC', 20)], BARBERINO)
    expect(out.bccAmex.total).toBe(167.4)
    expect(out.bcc.total).toBe(20)
  })
  it('uno scontrino anonimo elencato per primo non ruba la riga di un terminale riconosciuto', () => {
    const out = assignPosReceipts([rc(null, null, 10), rc('86028817', 'Nexi', 100)], BARBERINO)
    expect(out.mps.total).toBe(100)
    expect(out.bcc.total).toBe(10)
  })
  it('match per banca anche senza TML in anagrafica, mai su Pay by link', () => {
    const noTml: PosChannelLite[] = BARBERINO.map((c) => ({ ...c, terminal_code: null, pos_terminal_id: null }))
    const out = assignPosReceipts([rc('99999999', 'BCC', 50)], noTml)
    expect(out.bcc.total).toBe(50)
    expect(out.pbl).toBeUndefined()
  })
  it('senza indizi usa la prima riga libera', () => {
    const out = assignPosReceipts([rc(null, null, 10)], BARBERINO)
    expect(out.mps.receipts[0].reason).toBe('riga_libera')
  })
})

describe('posReceiptsFrom / openPosTotal', () => {
  it('legge gli scontrini e somma quelli non chiusi', () => {
    const list = posReceiptsFrom({ pos_closures: [
      { terminal_id: '86028817', acquirer: 'Nexi', amount: 145.56, status: 'non_chiusa' },
      { terminal_id: '86028816', acquirer: 'Nexi', amount: 288, status: 'chiusura' },
      { terminal_id: 'x', amount: null },
    ] })
    expect(list).toHaveLength(2)
    expect(openPosTotal(list)).toBe(145.56)
  })
  it('foto senza scontrini POS', () => {
    expect(posReceiptsFrom(null)).toEqual([])
    expect(posReceiptsFrom({ pos_closures: 'no' })).toEqual([])
  })
})

describe('posCarryOver', () => {
  it('Barberino 05/11: eccedenza pari al POS aperto di ieri', () => {
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 827.4, posTyped: 972.96, previousOpen: 145.56 }))
      .toEqual({ excess: 145.56, fromPreviousDay: true })
  })
  it('eccedenza senza informazioni su ieri: ipotesi', () => {
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 827.4, posTyped: 972.96, previousOpen: 0 }))
      .toEqual({ excess: 145.56, fromPreviousDay: false })
  })
  it('nessuna eccedenza, giorno chiuso o RT non letto', () => {
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 827.4, posTyped: 827.4, previousOpen: 145.56 })).toBeNull()
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 900, posTyped: 827.4, previousOpen: 0 })).toBeNull()
    expect(posCarryOver({ isClosedDay: true, rtElectronic: 1, posTyped: 5, previousOpen: 0 })).toBeNull()
    expect(posCarryOver({ isClosedDay: false, rtElectronic: null, posTyped: 5, previousOpen: 0 })).toBeNull()
  })
})

describe('carryOverChannel / carryOverNote', () => {
  it('toglie dalla riga del terminale rimasto aperto', () => {
    const today = assignPosReceipts([rc('86028817', 'Nexi', 972.96), rc('84570955', 'BCC', 1000)], BARBERINO)
    expect(carryOverChannel(today, ['86028817'], { mps: 972.96, bcc: 1000 }, 145.56)).toBe('mps')
    expect(carryOverChannel(today, [], { mps: 972.96, bcc: 1000 }, 145.56)).toBe('bcc')
    expect(carryOverChannel({}, [], { mps: 10 }, 145.56)).toBeNull()
  })
  it('nota leggibile', () => {
    expect(carryOverNote(145.56, '2026-11-04')).toContain('145,56 € di vendite del 04/11/2026')
  })
})

describe('scontrino emesso il giorno dopo (Roma Soratte 9-10/12/2026)', () => {
  it('il giorno dopo riconosce lo scontrino di ieri', () => {
    // 09/12: corrispettivo 343, POS 359,90 -> differenza -16,90; 10/12: +16,90
    expect(receiptFromPreviousDay({ isClosedDay: false, receiptsDifference: 16.9, previousDifference: -16.9 })).toBe(16.9)
  })
  it('non lo riconosce se gli importi non coincidono o ieri quadrava', () => {
    expect(receiptFromPreviousDay({ isClosedDay: false, receiptsDifference: 16.8, previousDifference: -16.9 })).toBeNull()
    expect(receiptFromPreviousDay({ isClosedDay: false, receiptsDifference: 16.9, previousDifference: 0 })).toBeNull()
    expect(receiptFromPreviousDay({ isClosedDay: false, receiptsDifference: 16.9, previousDifference: 16.9 })).toBeNull()
    expect(receiptFromPreviousDay({ isClosedDay: false, receiptsDifference: 16.9, previousDifference: null })).toBeNull()
    expect(receiptFromPreviousDay({ isClosedDay: true, receiptsDifference: 16.9, previousDifference: -16.9 })).toBeNull()
  })
  it('scrive le note con importo e giorno', () => {
    expect(pendingReceiptNote(16.9)).toContain('16,90 €')
    expect(previousDayReceiptNote(16.9, '2026-12-09')).toContain('16,90 € di uno scontrino pagato col POS il 09/12/2026')
  })
})

describe('posCarryOver con le fatture', () => {
  it('Barberino 20/12/2026: il POS supera il registratore della parte di fattura pagata col POS', () => {
    // RT elettronico 5.986,08; POS scritti come la foto 6.009,78 + 32,70; fattura 160,95
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 5986.08, posTyped: 6042.48, previousOpen: 0, invoicesTotal: 160.95 })).toBeNull()
  })
  it('oltre la fattura resta l\'avviso, sulla parte che la fattura non spiega', () => {
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 100, posTyped: 200, previousOpen: 0, invoicesTotal: 30 }))
      .toEqual({ excess: 70, fromPreviousDay: false })
  })
})

describe('posCarryOver: POS aperto ieri e fattura nello stesso giorno', () => {
  it('l\'eccedenza uguale al POS di ieri resta riconosciuta anche con una fattura', () => {
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 100, posTyped: 140, previousOpen: 40, invoicesTotal: 160 }))
      .toEqual({ excess: 40, fromPreviousDay: true })
    expect(posCarryOver({ isClosedDay: false, rtElectronic: 100, posTyped: 140, previousOpen: 40, invoicesTotal: 30 }))
      .toEqual({ excess: 40, fromPreviousDay: true })
  })
})

describe('posRowsVsPhoto', () => {
  const a = (total: number, reason: 'terminale' | 'banca' | 'riga_libera' = 'terminale') => ({ total, receipts: [{ receipt: { terminal_id: null, acquirer: null, circuit: null, merchant: null, amount: total, status: null }, reason }] })
  it('Valmontone 20/12/2026: righe POS vuote con la chiusura nella foto', () => {
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { mps: a(4039.07), amex: a(350.97) }, typed: { mps: 0, amex: 0, bcc: 0 }, previousOpen: 0 }))
      .toEqual([{ channelId: 'mps', photo: 4039.07, typed: 0, certain: true }, { channelId: 'amex', photo: 350.97, typed: 0, certain: true }])
  })
  it('importo diverso dallo scontrino, anche di pochi centesimi', () => {
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { mps: a(2502.16) }, typed: { mps: 2502.07 }, previousOpen: 0 }))
      .toEqual([{ channelId: 'mps', photo: 2502.16, typed: 2502.07, certain: true }])
  })
  it('righe uguali alla foto: nessun blocco', () => {
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { mps: a(6009.78), amex: a(32.7) }, typed: { mps: 6009.78, amex: 32.7 }, previousOpen: 0 })).toEqual([])
  })
  it('un POS che nella foto non c\'è non si controlla', () => {
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { mps: a(40.6) }, typed: { mps: 40.6, bcc: 1303.2 }, previousOpen: 0 })).toEqual([])
  })
  it('abbinamento per banca: l\'importo può stare su un\'altra riga POS, ma non può mancare', () => {
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { bcc1: a(500, 'banca') }, typed: { bcc1: 0, bcc2: 500 }, previousOpen: 0 })).toEqual([])
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { bcc1: a(500, 'banca') }, typed: { bcc1: 0, bcc2: 0 }, previousOpen: 0 }))
      .toEqual([{ channelId: 'bcc1', photo: 500, typed: 0, certain: false }])
  })
  it('POS aperto ieri: la riga vale la foto meno le vendite di ieri', () => {
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { mps: a(972.96) }, typed: { mps: 827.4 }, previousOpen: 145.56 })).toEqual([])
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { mps: a(972.96) }, typed: { mps: 800 }, previousOpen: 145.56 })).toHaveLength(1)
  })
  it('vendite di un altro giorno tolte con «Togli dal POS» e scritte in nota', () => {
    const nota = carryOverNote(145.56, null)
    expect(carryRemovedFromNote(nota)).toBe(145.56)
    expect(posRowsVsPhoto({ isClosedDay: false, byChannel: { mps: a(972.96) }, typed: { mps: 827.4 }, previousOpen: 0, removedForOtherDay: carryRemovedFromNote(nota) })).toEqual([])
    expect(carryRemovedFromNote(carryOverNote(1234.5, '2026-12-19'))).toBe(1234.5)
  })
  it('giorno chiuso: niente controllo', () => {
    expect(posRowsVsPhoto({ isClosedDay: true, byChannel: { mps: a(10) }, typed: { mps: 0 }, previousOpen: 0 })).toEqual([])
  })
})
