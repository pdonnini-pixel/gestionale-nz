import { describe, it, expect } from 'vitest'
import { EXPENSE_KINDS_OUT, EXPENSE_KIND_LABELS, parseAmount, formatAmount, computeQuadrature, monthDays, addDaysIso, attachmentPath, kindForTarget, extractedAmount, extractedSummary, bankStatusMark, budgetTargets, proposeConsuntivo, closingIncasso, BUDGET_VAT_RATE, eveningDeviation, deviationBand, weekStartIso, closingBlockers, pendingLooksLikeExpected, totalMissingFromPhoto, totalDifferentFromPhoto, corrispettivoDaFoto, cancelledCashNotCollected, depositTotals, depositPhotoBelongs, usualCashFloat, unusualCashFloat, invoicePaymentsMissing, invoicePaymentsNote } from './cashClosings'

describe('kindForTarget', () => {
  it('associa a ogni riga il documento atteso', () => {
    expect(kindForTarget('totale')).toBe('rt_chiusura')
    expect(kindForTarget('canale', 'pos')).toBe('pos_chiusura')
    expect(kindForTarget('canale', 'pos_amex')).toBe('pos_chiusura')
    expect(kindForTarget('canale', 'bonifico')).toBe('altro')
    expect(kindForTarget('spesa')).toBe('scontrino_spesa')
    expect(kindForTarget('versamento')).toBe('ricevuta_versamento')
  })
})

describe('parseAmount', () => {
  it('legge gli importi scritti all\'italiana', () => {
    expect(parseAmount('1.234,56')).toBe(1234.56)
    expect(parseAmount('1234,5')).toBe(1234.5)
    expect(parseAmount('228')).toBe(228)
    expect(parseAmount(' 3.248,50 € ')).toBe(3248.5)
  })
  it('accetta anche il punto decimale', () => {
    expect(parseAmount('12.5')).toBe(12.5)
    expect(parseAmount('1234.56')).toBe(1234.56)
    expect(parseAmount('1.234')).toBe(1234)
    expect(parseAmount('1.234.567')).toBe(1234567)
  })
  it('vuoto o non numerico → null', () => {
    expect(parseAmount('')).toBeNull()
    expect(parseAmount(null)).toBeNull()
    expect(parseAmount('abc')).toBeNull()
  })
})

describe('formatAmount', () => {
  it('formatta con due decimali it-IT', () => {
    expect(formatAmount(1234.5)).toBe('1.234,50')
    expect(formatAmount(1234567.891)).toBe('1.234.567,89')
    expect(formatAmount(-12.4)).toBe('-12,40')
    expect(formatAmount(0)).toBe('0,00')
    expect(formatAmount(null)).toBe('')
  })
})

describe('computeQuadrature', () => {
  const lines = [
    { kind: 'contanti' as const, counts_in_total: true, amount: 612 },
    { kind: 'pos' as const, counts_in_total: true, amount: 2103.2 },
    { kind: 'pos_amex' as const, counts_in_total: true, amount: 180 },
    { kind: 'paybylink' as const, counts_in_total: true, amount: 353.3 },
  ]
  it('quadra totale e fondo cassa (esempio dell\'analisi)', () => {
    const q = computeQuadrature({
      totalReceipts: 3248.5, lines, cashExpenses: 12.4, cashDeposit: 600,
      prevFloat: 250, cashFloatDeclared: 249.6,
    })
    expect(q.channelsTotal).toBe(3248.5)
    expect(q.receiptsDifference).toBe(0)
    expect(q.cashLine).toBe(612)
    expect(q.cashFloatExpected).toBe(249.6)
    expect(q.cashDifference).toBe(0)
  })
  it('segnala la differenza e ignora i canali fuori totale', () => {
    const q = computeQuadrature({
      totalReceipts: 3000,
      lines: [...lines, { kind: 'altro', counts_in_total: false, amount: 999 }],
      cashExpenses: 0, cashDeposit: 0, prevFloat: 100, cashFloatDeclared: 700,
    })
    expect(q.channelsTotal).toBe(3248.5)
    expect(q.receiptsDifference).toBe(-248.5)
    expect(q.cashFloatExpected).toBe(712)
    expect(q.cashDifference).toBe(-12)
  })
  it('le fatture si sommano ai corrispettivi, non ai mezzi di pagamento (Barberino 04/09)', () => {
    // scontrino 1.000, fattura 74,04 pagata con il POS: il POS incassa 1.074,04 in tutto
    const q = computeQuadrature({
      totalReceipts: 1000,
      lines: [
        { kind: 'contanti', counts_in_total: true, amount: 300 },
        { kind: 'pos', counts_in_total: true, amount: 774.04 },
        { kind: 'fattura', counts_in_total: true, amount: 74.04 },
      ],
      cashExpenses: 0, cashDeposit: 0, prevFloat: 200, cashFloatDeclared: 500,
    })
    expect(q.invoicesTotal).toBe(74.04)
    expect(q.totalCollected).toBe(1074.04)
    expect(q.channelsTotal).toBe(1074.04)
    expect(q.receiptsDifference).toBe(0)
  })
  it('contanti da versare: il versamento di ieri riduce la partenza di oggi', () => {
    // martedì: fondo 200, niente da versare, contanti 295,10, spesa 12,50 → atteso 482,60
    const mar = computeQuadrature({
      totalReceipts: 295.1, lines: [{ kind: 'contanti', counts_in_total: true, amount: 295.1 }],
      cashExpenses: 12.5, cashDeposit: 0, prevFloat: 200, prevPending: 0, cashFloatDeclared: 200, cashPendingDeclared: 282.6,
    })
    expect(mar.cashFloatExpected).toBe(482.6)
    expect(mar.cashDeclaredTotal).toBe(482.6)
    expect(mar.cashDifference).toBe(0)
    // mercoledì: parte da 200 + 282,60, incassa 310 in contanti, versa 500 → atteso 292,60
    const mer = computeQuadrature({
      totalReceipts: 310, lines: [{ kind: 'contanti', counts_in_total: true, amount: 310 }],
      cashExpenses: 0, cashDeposit: 500, prevFloat: 200, prevPending: 282.6, cashFloatDeclared: 200, cashPendingDeclared: 92.6,
    })
    expect(mer.cashFloatExpected).toBe(292.6)
    expect(mer.cashDifference).toBe(0)
    // giovedì: parte da 200 + 92,60, incassa 400 → atteso 692,60; conta 200 + 280 = 480 → ammanco 212,60
    const gio = computeQuadrature({
      totalReceipts: 400, lines: [{ kind: 'contanti', counts_in_total: true, amount: 400 }],
      cashExpenses: 0, cashDeposit: 0, prevFloat: 200, prevPending: 92.6, cashFloatDeclared: 200, cashPendingDeclared: 280,
    })
    expect(gio.cashFloatExpected).toBe(692.6)
    expect(gio.cashDifference).toBe(-212.6)
  })
  it('i rimborsi a cliente riducono il fondo atteso come le spese', () => {
    const q = computeQuadrature({
      totalReceipts: 3248.5, lines, cashExpenses: 12.4, customerRefunds: 50, cashDeposit: 600,
      prevFloat: 250, cashFloatDeclared: 199.6,
    })
    expect(q.cashFloatExpected).toBe(199.6)
    expect(q.cashDifference).toBe(0)
  })
  it('senza fondo di ieri non calcola l\'atteso', () => {
    const q = computeQuadrature({ totalReceipts: 10, lines: [], cashExpenses: 0, cashDeposit: 0, prevFloat: null, cashFloatDeclared: 5 })
    expect(q.cashFloatExpected).toBeNull()
    expect(q.cashDifference).toBeNull()
    expect(q.receiptsDifference).toBe(10)
  })
})

describe('date helpers', () => {
  it('monthDays copre febbraio bisestile e mesi da 31', () => {
    expect(monthDays(2028, 2)).toHaveLength(29)
    expect(monthDays(2026, 8)).toHaveLength(31)
    expect(monthDays(2026, 9)[0]).toBe('2026-09-01')
  })
  it('addDaysIso attraversa il mese', () => {
    expect(addDaysIso('2026-08-31', 1)).toBe('2026-09-01')
    expect(addDaysIso('2026-09-01', -1)).toBe('2026-08-31')
  })
  it('attachmentPath ha azienda e outlet nei primi due segmenti', () => {
    expect(attachmentPath('c', 'o', '2026-09-03', 'f')).toBe('c/o/2026-09-03/f.jpg')
  })
})

describe('lettura foto (fase 1b)', () => {
  it('extractedAmount legge solo numeri finiti', () => {
    expect(extractedAmount({ amount: 1234.567 })).toBe(1234.57)
    expect(extractedAmount({ amount: '12' })).toBeNull()
    expect(extractedAmount(null)).toBeNull()
    expect(extractedAmount({})).toBeNull()
  })
  it('extractedSummary riassume i campi dello scontrino di chiusura', () => {
    const s = extractedSummary('totale', {
      total_sales: 3248.5, cash: 612, electronic: 2636.5, documents_count: 38, closure_number: 1201,
      date: '2026-09-03', time: '20:05', transmission_ok: true, uncertain: false, amount: 3248.5,
    })
    expect(s).toContain('totale 3.248,50 €')
    expect(s).toContain('contanti 612,00 €')
    expect(s).toContain('38 documenti')
    expect(s).toContain('1201 azzeramenti')
    expect(s).toContain('trasmissione ok')
    expect(s).toContain('3 settembre 2026 20:05')
    expect(s).not.toContain('lettura incerta')
  })
  it('extractedSummary segnala documento sbagliato e incertezza', () => {
    const s = extractedSummary('spesa', { document_ok: false, uncertain: true, total: 5, merchant: 'Bar Roma', notes: 'foto tagliata' })
    expect(s[0]).toBe('documento diverso da quello atteso')
    expect(s).toContain('Bar Roma')
    expect(s).toContain('lettura incerta')
    expect(s).toContain('foto tagliata')
  })
})

describe('bankStatusMark', () => {
  it('assegna un simbolo per ogni esito banca', () => {
    expect(bankStatusMark('accreditato').mark).toBe('✓')
    expect(bankStatusMark('differenza').mark).toBe('≠')
    expect(bankStatusMark('mancante').mark).toBe('✗')
    expect(bankStatusMark('non_verificabile').mark).toBe('?')
    expect(bankStatusMark('in_attesa').mark).toBe('')
    expect(bankStatusMark(null).mark).toBe('')
  })
})

describe('budgetTargets', () => {
  it('porta il budget al lordo IVA e lo divide per i giorni del mese', () => {
    // Valdichiana settembre 2026: 57.377 netto → 70.000 lordo → 2.333,33 al giorno
    const t = budgetTargets({ monthNet: 57377, vatRate: 22, daysInMonth: 30, dayOfMonth: 7, mtd: 15000 })
    expect(t.monthGross).toBe(69999.94)
    expect(t.dayTarget).toBe(2333.33)
    expect(t.toDateTarget).toBe(16333.32)
    expect(t.delta).toBe(-1333.32)
    expect(t.pct).toBe(92)
    expect(t.pctMonth).toBe(21) // 15.000 su 70.000: il mese e' raggiunto al 21 %, non al 92 %
    expect(t.projection).toBe(64285.71)
  })
  it('mese futuro: nessun giorno trascorso, nessuna proiezione', () => {
    const t = budgetTargets({ monthNet: 1000, vatRate: 22, daysInMonth: 31, dayOfMonth: 0, mtd: 0 })
    expect(t.toDateTarget).toBe(0)
    expect(t.pct).toBeNull()
    expect(t.projection).toBeNull()
  })
  it('mese chiuso: obiettivo a oggi = budget lordo intero', () => {
    const t = budgetTargets({ monthNet: 1000, vatRate: 22, daysInMonth: 30, dayOfMonth: 30, mtd: 1220 })
    expect(t.toDateTarget).toBe(t.monthGross)
    expect(t.delta).toBe(0)
    expect(t.pct).toBe(100)
    expect(t.pctMonth).toBe(100)
  })
})

describe('proposeConsuntivo (fase 4)', () => {
  it('somma le chiusure per centro di costo e scorpora l\'IVA', () => {
    const p = proposeConsuntivo([
      { costCenter: 'valdichiana', total: 1019.63, isClosedDay: false },
      { costCenter: 'valdichiana', total: 1209.93, isClosedDay: false },
      { costCenter: 'torino', total: 633.45, isClosedDay: false },
      { costCenter: 'torino', total: 0, isClosedDay: true },
    ], 22, 30)
    const v = p.get('valdichiana')!
    expect(v.gross).toBe(2229.56)
    expect(v.net).toBe(1827.51)
    expect(v.daysCovered).toBe(2)
    expect(v.complete).toBe(false)
    const t = p.get('torino')!
    expect(t.gross).toBe(633.45)
    expect(t.daysCovered).toBe(2)
    expect(t.closedDays).toBe(1)
  })
  it('mese completo e aliquota non valida → 22 %', () => {
    const rows = Array.from({ length: 30 }, () => ({ costCenter: 'x', total: 122, isClosedDay: false }))
    const p = proposeConsuntivo(rows, Number.NaN, 30).get('x')!
    expect(p.complete).toBe(true)
    expect(p.gross).toBe(3660)
    expect(p.net).toBe(3000)
  })
  it('nessuna chiusura → mappa vuota', () => {
    expect(proposeConsuntivo([], 22, 31).size).toBe(0)
  })
})

describe('budgetTargets con pesi per giorno', () => {
  it('obiettivo giorno = obiettivo del giorno trascorso, obiettivo a oggi = somma dei giorni trascorsi', () => {
    const dayTargets = [100, 50, 50, 60, 90, 200, 250, 100, 50, 50] // mese di 10 giorni (test)
    const t = budgetTargets({ monthNet: 819.67, vatRate: 22, daysInMonth: 10, dayOfMonth: 3, mtd: 210, dayTargets })
    expect(t.dayTarget).toBe(50)
    expect(t.toDateTarget).toBe(200)
    expect(t.delta).toBe(10)
    expect(t.projection).toBe(1050) // 210 / 200 × 1.000
  })
  it('senza pesi completi torna alla divisione uniforme', () => {
    const t = budgetTargets({ monthNet: 1000, vatRate: 0, daysInMonth: 10, dayOfMonth: 2, mtd: 100, dayTargets: [100, null] })
    expect(t.dayTarget).toBe(100)
    expect(t.toDateTarget).toBe(200)
  })
})

describe('eveningDeviation', () => {
  const targets = [
    { day: '2026-09-07', target: 500, weight: 0.6, day_type: 'lun' },
    { day: '2026-09-08', target: 400, weight: 0.5, day_type: 'mar' },
    { day: '2026-09-09', target: 420, weight: 0.5, day_type: 'mer' },
    { day: '2026-09-10', target: 480, weight: 0.6, day_type: 'gio' },
  ]
  it('classifica giorno, settimana e mese con le tolleranze giuste', () => {
    const d = eveningDeviation({ day: '2026-09-09', dayActual: 300, targets, monthActuals: { '2026-09-07': 520, '2026-09-08': 380 } })!
    expect(d.giorno.band).toBe('in_linea') // −29 %: dentro il ±30 % del singolo giorno
    expect(d.giorno.pct).toBe(-29)
    expect(d.settimana).toEqual({ target: 1320, actual: 1200, delta: -120, pct: -9, band: 'in_linea' })
    expect(d.mese.band).toBe('sotto') // −9 % oltre il ±8 % del mese
  })
  it('una giornata mancante non conta ne\' nell\'atteso ne\' nell\'incassato', () => {
    const d = eveningDeviation({ day: '2026-09-09', dayActual: 420, targets, monthActuals: { '2026-09-07': 500 } })!
    expect(d.settimana.target).toBe(920)
    expect(d.settimana.actual).toBe(920)
    expect(d.settimana.band).toBe('in_linea')
  })
  it('senza obiettivo del giorno non restituisce nulla', () => {
    expect(eveningDeviation({ day: '2026-09-20', dayActual: 1, targets, monthActuals: {} })).toBeNull()
  })
  it('weekStartIso e deviationBand', () => {
    expect(weekStartIso('2026-09-09')).toBe('2026-09-07')
    expect(weekStartIso('2026-09-07')).toBe('2026-09-07')
    expect(weekStartIso('2026-09-13')).toBe('2026-09-07')
    expect(deviationBand(131, 100, 0.3)).toBe('sopra')
    expect(deviationBand(70, 100, 0.3)).toBe('in_linea')
    expect(deviationBand(50, 0, 0.3)).toBeNull()
  })
})

describe('closingBlockers', () => {
  const full = { isClosedDay: false, cashFloatDeclared: 501.2, cashPendingDeclared: 963.95 }

  it('non blocca quando fondo e da versare sono scritti', () => {
    expect(closingBlockers(full)).toEqual([])
  })

  it('blocca sul fondo cassa quando il punto 4 è vuoto (caso Brugnato 16/09/2026)', () => {
    const b = closingBlockers({ ...full, cashFloatDeclared: null })
    expect(b.map((x) => x.field)).toEqual(['fondo'])
    expect(b[0].title).toContain('4.')
  })

  it('blocca sui contanti da versare quando il punto 5 è vuoto', () => {
    const b = closingBlockers({ ...full, cashPendingDeclared: null })
    expect(b.map((x) => x.field)).toEqual(['da_versare'])
  })

  it('lo zero della spunta «non c\'è altro in cassa» sblocca il punto 5', () => {
    expect(closingBlockers({ ...full, cashPendingDeclared: 0 })).toEqual([])
  })

  it('elenca tutti e due i punti quando mancano entrambi', () => {
    expect(closingBlockers({ isClosedDay: false, cashFloatDeclared: null, cashPendingDeclared: null }).map((x) => x.field))
      .toEqual(['fondo', 'da_versare'])
  })

  it('il giorno di chiusura del negozio non chiede niente', () => {
    expect(closingBlockers({ isClosedDay: true, cashFloatDeclared: null, cashPendingDeclared: null })).toEqual([])
  })
})

describe('pendingLooksLikeExpected', () => {
  it('riconosce il contante atteso scritto nel punto 5 (Valmontone 21/09/2026)', () => {
    expect(pendingLooksLikeExpected({ cashFloatExpected: 748.85, cashFloatDeclared: 500.25, cashPendingDeclared: 748.85 })).toBe(248.6)
  })

  it('tace quando il punto 5 è scritto bene', () => {
    expect(pendingLooksLikeExpected({ cashFloatExpected: 748.85, cashFloatDeclared: 500.25, cashPendingDeclared: 248.6 })).toBeNull()
  })

  it('tace senza fondo contato o senza atteso', () => {
    expect(pendingLooksLikeExpected({ cashFloatExpected: null, cashFloatDeclared: 500.25, cashPendingDeclared: 748.85 })).toBeNull()
    expect(pendingLooksLikeExpected({ cashFloatExpected: 748.85, cashFloatDeclared: null, cashPendingDeclared: 748.85 })).toBeNull()
    expect(pendingLooksLikeExpected({ cashFloatExpected: 748.85, cashFloatDeclared: 0, cashPendingDeclared: 748.85 })).toBeNull()
  })

  it('tace quando il negozio tiene in cassa solo il fondo e il resto è da versare', () => {
    // atteso 500, fondo 500, punto 5 a 0: coincidenza innocua, niente avviso
    expect(pendingLooksLikeExpected({ cashFloatExpected: 500, cashFloatDeclared: 500, cashPendingDeclared: 0 })).toBeNull()
  })
})

describe('totalMissingFromPhoto', () => {
  it('propone il totale della foto quando il punto 1 è a zero (Franciacorta 30/09/2026)', () => {
    expect(totalMissingFromPhoto({ isClosedDay: false, totalReceipts: 0, photoTotal: 2114.56 })).toBe(2114.56)
  })

  it('vale anche col campo ancora vuoto', () => {
    expect(totalMissingFromPhoto({ isClosedDay: false, totalReceipts: null, photoTotal: 2114.56 })).toBe(2114.56)
  })

  it('tace quando il totale è scritto', () => {
    expect(totalMissingFromPhoto({ isClosedDay: false, totalReceipts: 2114.56, photoTotal: 2114.56 })).toBeNull()
    expect(totalMissingFromPhoto({ isClosedDay: false, totalReceipts: 1800, photoTotal: 2114.56 })).toBeNull()
  })

  it('tace senza foto letta o con foto a zero', () => {
    expect(totalMissingFromPhoto({ isClosedDay: false, totalReceipts: 0, photoTotal: null })).toBeNull()
    expect(totalMissingFromPhoto({ isClosedDay: false, totalReceipts: 0, photoTotal: 0 })).toBeNull()
  })

  it('il giorno di negozio chiuso non chiede niente', () => {
    expect(totalMissingFromPhoto({ isClosedDay: true, totalReceipts: 0, photoTotal: 2114.56 })).toBeNull()
  })
})

describe('cancelledCashNotCollected', () => {
  it('riconosce l\'annullo in contanti dall\'ammanco pari agli annulli (Franciacorta 12/10/2026)', () => {
    expect(cancelledCashNotCollected({
      isClosedDay: false, photoCancellations: 47.2, cashDifference: -47.2, totalReceipts: 682.4, cashLine: 87.1,
    })).toEqual({ annulli: 47.2, total: 635.2, cash: 39.9 })
  })

  it('tace quando la cassa quadra, anche con annulli nella foto (il caso di tutti i giorni)', () => {
    expect(cancelledCashNotCollected({
      isClosedDay: false, photoCancellations: 20, cashDifference: 0, totalReceipts: 3930.74, cashLine: 724.2,
    })).toBeNull()
  })

  it('tace se l\'ammanco non coincide con gli annulli', () => {
    expect(cancelledCashNotCollected({
      isClosedDay: false, photoCancellations: 47.2, cashDifference: -14.06, totalReceipts: 682.4, cashLine: 87.1,
    })).toBeNull()
  })

  it('tace su un\'eccedenza: lì i soldi sono rimasti in cassa', () => {
    expect(cancelledCashNotCollected({
      isClosedDay: false, photoCancellations: 47.2, cashDifference: 47.2, totalReceipts: 682.4, cashLine: 87.1,
    })).toBeNull()
  })

  it('tace senza annulli letti, senza differenza o a negozio chiuso', () => {
    expect(cancelledCashNotCollected({ isClosedDay: false, photoCancellations: null, cashDifference: -47.2, totalReceipts: 682.4, cashLine: 87.1 })).toBeNull()
    expect(cancelledCashNotCollected({ isClosedDay: false, photoCancellations: 0, cashDifference: -47.2, totalReceipts: 682.4, cashLine: 87.1 })).toBeNull()
    expect(cancelledCashNotCollected({ isClosedDay: false, photoCancellations: 47.2, cashDifference: null, totalReceipts: 682.4, cashLine: 87.1 })).toBeNull()
    expect(cancelledCashNotCollected({ isClosedDay: true, photoCancellations: 47.2, cashDifference: -47.2, totalReceipts: 682.4, cashLine: 87.1 })).toBeNull()
  })

  it('non propone numeri negativi', () => {
    expect(cancelledCashNotCollected({ isClosedDay: false, photoCancellations: 47.2, cashDifference: -47.2, totalReceipts: 682.4, cashLine: 10 })).toBeNull()
    expect(cancelledCashNotCollected({ isClosedDay: false, photoCancellations: 47.2, cashDifference: -47.2, totalReceipts: 30, cashLine: 87.1 })).toBeNull()
  })
})

describe('cedolini di versamento (338)', () => {
  it('somma gli importi e unisce le causali', () => {
    const r = depositTotals([
      { id: 'a', amount: '1.200,00', note: 'Versamento fino al 30/10' },
      { id: 'b', amount: '800,50', note: '' },
      { id: 'c', amount: '', note: ' ATM MPS ' },
    ])
    expect(r.total).toBe(2000.5)
    expect(r.note).toBe('Versamento fino al 30/10 + ATM MPS')
  })
  it('senza cedolini il totale è zero', () => {
    expect(depositTotals([])).toEqual({ total: 0, note: '' })
  })
  it('le foto senza cedolino restano del primo', () => {
    expect(depositPhotoBelongs(null, 'a', 'a')).toBe(true)
    expect(depositPhotoBelongs(null, 'b', 'a')).toBe(false)
    expect(depositPhotoBelongs('b', 'b', 'a')).toBe(true)
    expect(depositPhotoBelongs('b', 'a', 'a')).toBe(false)
  })
})

describe('uscite di cassa: i tre tipi di riga', () => {
  it('spesa e pagamento di una fattura escono dalla cassa, il rimborso ha la sua voce', () => {
    expect(EXPENSE_KINDS_OUT).toEqual(['spesa', 'pagamento_fattura'])
    expect(EXPENSE_KINDS_OUT).not.toContain('rimborso_cliente')
  })

  it('ogni tipo ha la sua etichetta in italiano', () => {
    expect(EXPENSE_KIND_LABELS.spesa).toBe('Spesa cassa')
    expect(EXPENSE_KIND_LABELS.rimborso_cliente).toBe('Rimborso a cliente')
    expect(EXPENSE_KIND_LABELS.pagamento_fattura).toBe('Fattura pagata in contanti')
  })

  it('la fattura pagata in contanti abbassa il contante atteso come una spesa (Palmanova 03/11/2026)', () => {
    // fondo 504 + da versare 0 + contanti 0 - 75,84 di fattura - versamento 1.786,06... :
    // il caso vero aveva il versamento, qui si isola l'effetto della riga.
    const senza = computeQuadrature({
      totalReceipts: 497.34, lines: [{ kind: 'pos', counts_in_total: true, amount: 497.34 }],
      cashExpenses: 0, cashDeposit: 0, prevFloat: 504, prevPending: 75.84,
      cashFloatDeclared: 504, cashPendingDeclared: 0,
    })
    expect(senza.cashDifference).toBe(-75.84)
    const con = computeQuadrature({
      totalReceipts: 497.34, lines: [{ kind: 'pos', counts_in_total: true, amount: 497.34 }],
      cashExpenses: 75.84, cashDeposit: 0, prevFloat: 504, prevPending: 75.84,
      cashFloatDeclared: 504, cashPendingDeclared: 0,
    })
    expect(con.cashDifference).toBe(0)
  })
})

describe('incasso per il confronto con il budget (17/11/2026)', () => {
  it('IVA fissa al 22 %', () => {
    expect(BUDGET_VAT_RATE).toBe(22)
  })
  it('somma corrispettivi e fatture, anche da stringhe e null', () => {
    expect(closingIncasso({ total_receipts: 1000, invoices_total: 120.5 })).toBe(1120.5)
    expect(closingIncasso({ total_receipts: '1500.40', invoices_total: null })).toBe(1500.4)
    expect(closingIncasso({ total_receipts: null })).toBe(0)
  })
})

describe('corrispettivoDaFoto', () => {
  it('usa il corrispettivo stampato quando la foto lo porta (Roma Soratte, 19/11/2026)', () => {
    expect(corrispettivoDaFoto({ amount: 2034.65, total_sales: 2034.65, cancellations_total: 111.9, fiscal_total: 1922.75 })).toBe(1922.75)
  })
  it('senza corrispettivo stampato toglie annulli e resi dalle vendite', () => {
    expect(corrispettivoDaFoto({ amount: 2034.65, cancellations_total: 111.9 })).toBe(1922.75)
    expect(corrispettivoDaFoto({ amount: 1000, cancellations_total: 50, returns_total: 20 })).toBe(930)
    expect(corrispettivoDaFoto({ amount: 1000 })).toBe(1000)
  })
  it('tiene il corrispettivo negativo (storno di un altro giorno)', () => {
    expect(corrispettivoDaFoto({ amount: 85.9, cancellations_total: 261.5, fiscal_total: -175.6 })).toBe(-175.6)
  })
  it('null se la foto non ha importi', () => {
    expect(corrispettivoDaFoto(null)).toBeNull()
    expect(corrispettivoDaFoto({ cancellations_total: 10 })).toBeNull()
  })
})

describe('totalDifferentFromPhoto', () => {
  it('avvisa se il totale scritto è diverso dal corrispettivo oltre un euro', () => {
    expect(totalDifferentFromPhoto({ isClosedDay: false, totalReceipts: 2034.65, photoTotal: 1922.75 })).toBe(1922.75)
  })
  it('tace se il totale è quello giusto o dentro un euro', () => {
    expect(totalDifferentFromPhoto({ isClosedDay: false, totalReceipts: 1922.75, photoTotal: 1922.75 })).toBeNull()
    expect(totalDifferentFromPhoto({ isClosedDay: false, totalReceipts: 1923.75, photoTotal: 1922.75 })).toBeNull()
  })
  it('lo zero lo lascia a totalMissingFromPhoto, e tace nei giorni chiusi o senza foto', () => {
    expect(totalDifferentFromPhoto({ isClosedDay: false, totalReceipts: 0, photoTotal: 1922.75 })).toBeNull()
    expect(totalDifferentFromPhoto({ isClosedDay: false, totalReceipts: null, photoTotal: 1922.75 })).toBeNull()
    expect(totalDifferentFromPhoto({ isClosedDay: true, totalReceipts: 2034.65, photoTotal: 1922.75 })).toBeNull()
    expect(totalDifferentFromPhoto({ isClosedDay: false, totalReceipts: 2034.65, photoTotal: null })).toBeNull()
  })
})

describe('usualCashFloat', () => {
  const palmanova = (giorni: number) => Array.from({ length: giorni }, () => 504)

  it('riconosce il fondo di tutti i giorni', () => {
    expect(usualCashFloat(palmanova(20))).toBe(504)
    // Qualche giornata diversa non cancella l'abitudine.
    expect(usualCashFloat([504, 504, 504, 504, 504, 480, 3360.3])).toBe(504)
  })

  it('tace quando un solito non c\'e\'', () => {
    expect(usualCashFloat([])).toBeNull()
    expect(usualCashFloat([504, 504])).toBeNull()                       // troppe poche giornate
    expect(usualCashFloat([100, 200, 300, 400, 500, 600, 700])).toBeNull() // fondo sempre diverso
    // Nessun valore arriva a meta' delle giornate.
    expect(usualCashFloat([504, 504, 504, 504, 504, 1, 2, 3, 4, 5, 6])).toBeNull()
    expect(usualCashFloat([null, undefined, null, null, null, null])).toBeNull()
  })
})

describe('unusualCashFloat', () => {
  it('vede i punti 4 e 5 scambiati', () => {
    // Palmanova, 23/11/2026: fondo 3.360,30 scritto al posto dei contanti da versare.
    const h = unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 3360.3, usual: 504 })
    expect(h).toEqual({ usual: 504, scritto: 3360.3, piuAlto: true })
  })

  it('vede anche un fondo troppo basso', () => {
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 69.9, usual: 504 })?.piuAlto).toBe(false)
  })

  it('tace quando il fondo e\' cambiato davvero e ieri era gia\' questo', () => {
    // Il negozio passa da 504 a 600: il solito resta 504 per due settimane,
    // ma dalla seconda sera il fondo di ieri e' gia' 600 e l'avviso sparisce.
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 600, usual: 504, previous: 600 })).toBeNull()
    // La prima sera del cambio l'avviso ci sta: ieri era ancora 504.
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 600, usual: 504, previous: 504 })?.scritto).toBe(600)
    // I due punti scambiati non danno mai il fondo di ieri.
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 3360.3, usual: 504, previous: 504 })?.piuAlto).toBe(true)
  })

  it('tace sul fondo di sempre e quando non c\'e\' niente da dire', () => {
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 504, usual: 504 })).toBeNull()
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 504.5, usual: 504 })).toBeNull()  // sotto l'euro
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 540, usual: 504 })).toBeNull()    // dentro il 10%
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: 3360.3, usual: null })).toBeNull()
    expect(unusualCashFloat({ isClosedDay: false, cashFloatDeclared: null, usual: 504 })).toBeNull()
    expect(unusualCashFloat({ isClosedDay: true, cashFloatDeclared: 3360.3, usual: 504 })).toBeNull()
  })
})

describe('invoicePaymentsMissing (Barberino, 20/12/2026)', () => {
  const base = {
    isClosedDay: false, invoicesTotal: 160.95, receiptsDifference: 160.95, cashDifference: 104.55,
    posTyped: { mps: 5953.38, amex: 32.7 }, posFromPhoto: { mps: 6009.78, amex: 32.7 },
  }
  it('POS dalla foto, il resto in contanti quando la cassa ha proprio quell\'eccedenza', () => {
    expect(invoicePaymentsMissing(base)).toEqual({ pos: { mps: 56.4 }, cash: 104.55 })
  })
  it('niente proposta se l\'eccedenza di cassa non è la parte in contanti', () => {
    expect(invoicePaymentsMissing({ ...base, cashDifference: 50 })).toBeNull()
    expect(invoicePaymentsMissing({ ...base, cashDifference: null })).toBeNull()
  })
  it('niente proposta senza fatture, se quadra, o se manca più della fattura', () => {
    expect(invoicePaymentsMissing({ ...base, invoicesTotal: 0 })).toBeNull()
    expect(invoicePaymentsMissing({ ...base, receiptsDifference: 0 })).toBeNull()
    expect(invoicePaymentsMissing({ ...base, receiptsDifference: 200 })).toBeNull()
  })
  it('fattura tutta col POS: cassa che quadra', () => {
    expect(invoicePaymentsMissing({ ...base, receiptsDifference: 56.4, invoicesTotal: 56.4, cashDifference: 0 })).toEqual({ pos: { mps: 56.4 }, cash: 0 })
  })
  it('nota leggibile', () => {
    expect(invoicePaymentsNote({ pos: { mps: 56.4 }, cash: 104.55 }, { mps: 'POS MPS' }))
      .toBe('Fattura pagata 56,40 € con POS MPS e 104,55 € in contanti: il registratore non la comprende, quindi gli importi sono aggiunti alle righe dei pagamenti.')
  })
})
