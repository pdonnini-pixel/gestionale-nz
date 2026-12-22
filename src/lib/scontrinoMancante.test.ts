import { describe, expect, it } from 'vitest'
import {
  chiusureCheValgono, sommaChiusure, incassatoSenzaScontrino, correzioneCassetto, forzaturaPossibile,
  scontrinoDiGiorniPrima, scontrinoDiGiorniPrimaNota, chiusuraForzataNota, chiusuraForzataScelta,
} from './scontrinoMancante'
import { corrispettivoDaFoto } from './cashClosings'

const foto = (extracted: Record<string, unknown>, status = 'letta') => ({ status, extracted })

describe('chiusureCheValgono', () => {
  it('foto rifatta, stesso numero di chiusura: vale l\'ultima', () => {
    const a = foto({ closure_number: 812, amount: 100 })
    const b = foto({ closure_number: 812, amount: 110 })
    expect(chiusureCheValgono([a, b])).toEqual([b])
  })
  it('foto dei soli POS senza numero, poi le due chiusure: si sommano le chiusure', () => {
    const pos = foto({ amount: 9609.09 })
    const a = foto({ closure_number: 812, amount: 11001.03 })
    const b = foto({ closure_number: 813, amount: 92.96 })
    expect(chiusureCheValgono([a, pos, b])).toEqual([a, b])
  })
  it('senza numero di chiusura: vale l\'ultima', () => {
    const a = foto({ closure_number: 812, amount: 100 })
    const b = foto({ amount: 110 })
    expect(chiusureCheValgono([a, b])).toEqual([b])
  })
  it('seconda chiusura dopo lo scontrino battuto: valgono tutte e due', () => {
    const a = foto({ closure_number: 812, date: '2026-12-20', amount: 11116.55 })
    const b = foto({ closure_number: 813, date: '2026-12-20', amount: 92.96 })
    expect(chiusureCheValgono([a, b])).toEqual([a, b])
  })
  it('numeri non consecutivi o date diverse: vale l\'ultima (foto di un altro giorno)', () => {
    const a = foto({ closure_number: 812, date: '2026-12-20' })
    const b = foto({ closure_number: 815, date: '2026-12-20' })
    expect(chiusureCheValgono([a, b])).toEqual([b])
    const c = foto({ closure_number: 813, date: '2026-12-21' })
    expect(chiusureCheValgono([a, c])).toEqual([c])
  })
  it('prima chiusura fotografata due volte e seconda chiusura: una per numero', () => {
    const a = foto({ closure_number: 812, amount: 1 })
    const a2 = foto({ closure_number: 812, amount: 2 })
    const b = foto({ closure_number: 813, amount: 3 })
    expect(chiusureCheValgono([a, b, a2])).toEqual([a2, b])
  })
})

describe('sommaChiusure', () => {
  it('Valdichiana 20/12 con la seconda chiusura: corrispettivo 11.001,03 + 92,96', () => {
    const prima = {
      closure_number: 812, amount: 11116.55, cancellations_total: 115.52, electronic: 9631.65, cash: 1484.9,
      pos_closures: [{ terminal_id: '123', amount: 9609.09, status: 'chiusura' }],
    }
    const seconda = { closure_number: 813, amount: 92.96, electronic: 92.96, cash: 0 }
    const s = sommaChiusure([prima, seconda])
    expect(corrispettivoDaFoto(s)).toBe(11093.99)
    expect(s?.electronic).toBe(9724.61)
    expect(s?.cancellations_total).toBe(115.52)
    expect(s?.pos_closures).toHaveLength(1)
  })
  it('una sola foto: la lettura resta com\'è', () => {
    const e = { amount: 5 }
    expect(sommaChiusure([e])).toBe(e)
  })
})

describe('incassatoSenzaScontrino', () => {
  const base = { isClosedDay: false, photoTotal: 11001.03, fotoCerta: true, channelsTotal: 11093.99, invoicesTotal: 0, cashDifference: 0, altroAvvisoSpiega: false }
  it('Valdichiana 20/12: 92,96 incassati senza scontrino', () => {
    expect(incassatoSenzaScontrino(base)).toBe(92.96)
  })
  it('contanti in più nel cassetto con ammanco uguale ieri (fondo sbagliato): niente blocco', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 11001.03, cashDifference: 434, cashDifferencePrev: -434 })).toBeNull()
  })
  it('contanti in più nel cassetto senza spiegazione: blocca', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 11001.03, cashDifference: 434 })).toBe(434)
  })
  it('contanti scritti in più ma il cassetto non li ha: niente blocco', () => {
    expect(incassatoSenzaScontrino({ ...base, cashDifference: -92.96 })).toBeNull()
  })
  it('fatture pagate in negozio: non sono scontrini', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 11101.03, invoicesTotal: 100 })).toBeNull()
  })
  it('tace con foto incerta, giorno chiuso, altro avviso o differenza di arrotondamento', () => {
    expect(incassatoSenzaScontrino({ ...base, fotoCerta: false })).toBeNull()
    expect(incassatoSenzaScontrino({ ...base, isClosedDay: true })).toBeNull()
    expect(incassatoSenzaScontrino({ ...base, altroAvvisoSpiega: true })).toBeNull()
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 11001.1 })).toBeNull()
  })
  it('pochi euro in più nei contanti: resto sbagliato, niente blocco', () => {
    const b = { ...base, channelsTotal: 11004.03, cashCollected: 1487.9, rtCash: 1484.9 }
    expect(incassatoSenzaScontrino(b)).toBeNull()
    // gli stessi 3 euro sul POS bloccano
    expect(incassatoSenzaScontrino({ ...b, cashCollected: 1484.9 })).toBe(3)
    // sopra la soglia blocca anche nei contanti
    expect(incassatoSenzaScontrino({ ...base, cashCollected: 1577.86, rtCash: 1484.9 })).toBe(92.96)
  })
  it('registratore sopra l\'incassato: non è questo blocco', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 10900 })).toBeNull()
  })
})

describe('scontrinoDiGiorniPrima', () => {
  it('scontrino emesso il giorno dopo', () => {
    expect(scontrinoDiGiorniPrima({ isClosedDay: false, receiptsDifference: 16.9, precedenti: [{ date: '2026-12-09', difference: -16.9 }] }))
      .toEqual({ importo: 16.9, date: '2026-12-09' })
  })
  it('scontrino emesso due giorni dopo: la chiusura in mezzo quadra', () => {
    const precedenti = [{ date: '2026-12-21', difference: 0 }, { date: '2026-12-20', difference: -92.96 }]
    expect(scontrinoDiGiorniPrima({ isClosedDay: false, receiptsDifference: 92.96, precedenti })).toEqual({ importo: 92.96, date: '2026-12-20' })
  })
  it('già emesso in una chiusura dopo: non conta più', () => {
    const precedenti = [{ date: '2026-12-21', difference: 92.96 }, { date: '2026-12-20', difference: -92.96 }]
    expect(scontrinoDiGiorniPrima({ isClosedDay: false, receiptsDifference: 92.96, precedenti })).toBeNull()
  })
  it('nessuna differenza o cifra diversa: niente', () => {
    expect(scontrinoDiGiorniPrima({ isClosedDay: false, receiptsDifference: 0, precedenti: [{ date: '2026-12-20', difference: -5 }] })).toBeNull()
    expect(scontrinoDiGiorniPrima({ isClosedDay: false, receiptsDifference: 4, precedenti: [{ date: '2026-12-20', difference: -5 }] })).toBeNull()
  })
  it('note leggibili', () => {
    expect(scontrinoDiGiorniPrimaNota(92.96, '2026-12-20')).toContain('incassato il 20/12/2026')
    expect(chiusuraForzataNota(92.96, 'Giulia', 'carta finita')).toBe('CHIUSA CON I CONTI CHE NON TORNANO DA GIULIA: 92,96 € incassati senza scontrino fiscale. Motivo: carta finita')
  })
})

describe('chiusuraForzataScelta', () => {
  it('riconosce la nota dell\'ultima possibilità solo con il totale del registratore', () => {
    const notes = chiusuraForzataNota(92.96, 'Giulia', 'registratore guasto, tecnico chiamato')
    expect(chiusuraForzataScelta({ notes, importo: 92.96, totalTyped: 11001.03, photoTotal: 11001.03 })).toBe(true)
    expect(chiusuraForzataScelta({ notes, importo: 50, totalTyped: 11001.03, photoTotal: 11001.03 })).toBe(false)
    expect(chiusuraForzataScelta({ notes, importo: 92.96, totalTyped: 11093.99, photoTotal: 11001.03 })).toBe(false)
  })
})

describe('sommaChiusure, POS ripetuti', () => {
  it('stessi POS letti con un circuito scritto diverso: contati una volta', () => {
    const a = { closure_number: 1, amount: 100, pos_closures: [{ terminal_id: '9', acquirer: 'Nexi', amount: 50, status: 'chiusura' }], pos_refunds: 5 }
    const b = { closure_number: 2, amount: 10, pos_closures: [{ terminal_id: '9', acquirer: 'NEXI', amount: 50, status: 'chiusura' }], pos_refunds: 5 }
    const s = sommaChiusure([a, b])
    expect(s?.pos_closures).toHaveLength(1)
    expect(s?.pos_refunds).toBe(5)
  })
})

describe('forzaturaPossibile', () => {
  it('solo se manca meno del corrispettivo letto', () => {
    expect(forzaturaPossibile(92.96, 11001.03)).toBe(true)
    expect(forzaturaPossibile(50, 200)).toBe(true)
    expect(forzaturaPossibile(11001.03, 92.96)).toBe(false)
    expect(forzaturaPossibile(5, null)).toBe(false)
  })
})

describe('50 euro in contanti senza scontrino', () => {
  // Registratore 1.000 (contanti 300, elettronico 700), POS 700.
  const base = { isClosedDay: false, photoTotal: 1000, fotoCerta: true, invoicesTotal: 0, altroAvvisoSpiega: false, rtCash: 300 }
  it('scritti nella riga Contanti: blocca', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 1050, cashDifference: 0, cashCollected: 350 })).toBe(50)
  })
  it('solo nel conteggio del cassetto: blocca anche così', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 1000, cashDifference: 50, cashCollected: 350 })).toBe(50)
  })
  it('ieri in bozza o mancante: i contanti in più nel cassetto non bloccano', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 1000, cashDifference: 500, cashCollected: 800, ieriConfermato: false })).toBeNull()
  })
  it('soglia del resto: 5,00 non blocca, 5,01 sì', () => {
    expect(correzioneCassetto(5, null)).toBe(0)
    expect(correzioneCassetto(5.01, null)).toBe(5.01)
  })
  it('ammanco di ieri di cifra diversa o assente: l\'eccedenza conta', () => {
    expect(correzioneCassetto(50, -40)).toBe(50)
    expect(correzioneCassetto(50, null)).toBe(50)
    expect(correzioneCassetto(50, -50)).toBe(0)
    expect(correzioneCassetto(-20, null, false)).toBe(-20)
  })
  it('pochi euro in più nel cassetto: resto sbagliato, niente blocco', () => {
    expect(incassatoSenzaScontrino({ ...base, channelsTotal: 1000, cashDifference: 3, cashCollected: 303 })).toBeNull()
  })
})
