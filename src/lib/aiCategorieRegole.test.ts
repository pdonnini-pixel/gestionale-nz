import { describe, it, expect } from 'vitest'
import {
  categorizzaMovimento, testoPulito, trovaParola, eGiroconto,
  SOGLIA_CONFERMA_BLOCCO, type CategoriaRegole, type RegolaAppresa,
} from '../../supabase/functions/ai-categorize/regole'

// Categorie con le stesse parole chiave salvate su NZ il 04/12/2026.
const CAT: CategoriaRegole[] = [
  { id: 'comm', name: 'Commissioni carte e varie', matching_keywords: ['canone pos', 'carte', 'commissioni', 'nexi', 'pci program', 'pos', 'sumup'] },
  { id: 'cont', name: 'Consulenze contabili', matching_keywords: ['bilancio', 'commercialista', 'contabil'] },
  { id: 'ener', name: 'Energia elettrica e gas', matching_keywords: ['enel', 'eni', 'edison', 'energia', 'gas', 'luce'] },
  { id: 'tel', name: 'Linee telefoniche', matching_keywords: ['fastweb', 'telefon', 'tim', 'vodafone', 'wind'] },
  { id: 'loc', name: 'Locazione outlet', matching_keywords: ['locazione', 'affitto'] },
  { id: 'ass', name: 'Assicurazione', matching_keywords: ['assicurazione', 'polizza'] },
  { id: 'merce', name: 'Acquisto merce', matching_keywords: [] },
]
const NESSUNA: RegolaAppresa[] = []
const usc = (description: string, extra: Record<string, unknown> = {}) =>
  ({ description, counterpart: '', amount: 100, type: 'uscita', ...extra })

describe('testo fisso della banca', () => {
  it('toglie «commissioni 0,00», «spese 0,00» e «data contabile»', () => {
    const t = testoPulito('IMPORTO 10010,00 COMMISSIONI 0,00 SPESE 0,00 codice causale:26data contabile:17/04/2026')
    expect(t).not.toContain('commission')
    expect(t).not.toContain('contabil')
  })
})

describe('un numero di riferimento non è un importo', () => {
  it('«COMMISSIONI 0126112557203174» resta una commissione', () => {
    const p = categorizzaMovimento(usc('COMM. BEU INTER. Bonifico da Voi disposto a favore di: BENEFICIARI DIVERSI - COMMISSIONI 0126112557203174'), CAT, NESSUNA)
    expect(p?.categoryId).toBe('comm')
  })
  it('«IMPORTO COMMISSIONI: 1,75» di un bonifico non è una commissione da categorizzare così', () => {
    const p = categorizzaMovimento(usc('VOSTRA DISPOSIZIONE FILIALE DISPONENTE 2430 IMPORTO BONIFICI: 3.050,00 IMPORTO COMMISSIONI: 1,75 ORD.ORIG:'), CAT, NESSUNA)
    expect(p).toBeNull()
  })
})

describe('parole a inizio parola', () => {
  it('«pos» corta non si trova dentro «disposto»', () => {
    expect(trovaParola('bonifico da voi disposto a favore', 'pos')).toBe(false)
  })
  it('«eni» non trova treni, denimart, denim', () => {
    expect(trovaParola('trenitalia lefrecce', 'eni')).toBe(false)
    expect(trovaParola('denimart studio srl', 'eni')).toBe(false)
    expect(trovaParola('eni plenitude spa', 'eni')).toBe(true)
  })
  it('«tim» non trova «settimo»', () => {
    expect(trovaParola('loc.settimo torin', 'tim')).toBe(false)
  })
  it('le radici lunghe valgono a inizio parola', () => {
    expect(trovaParola('sp contabile di orioli', 'contabil')).toBe(true)
  })
})

describe('casi veri di NZ che prima finivano nella categoria sbagliata', () => {
  it('addebito SDD a Global Blue: non è una commissione', () => {
    const p = categorizzaMovimento(usc('ADDEBITO SDD N. 644913220 A FAVORE GLOBAL BLUE ITALIA SRL CODICE MANDATO X IMPORTO 4,45 COMMISSIONI 0,00 SPESE 0,00'), CAT, NESSUNA)
    expect(p).toBeNull()
  })
  it('bonifico con «data contabile»: non è una consulenza contabile', () => {
    const p = categorizzaMovimento(usc('Bonifico tramite Internet Banking *COSIMO DEI MEDICI SRL SALDO FATTURA 2851 codice causale:26data contabile:30/04/2026'), CAT, NESSUNA)
    expect(p).toBeNull()
  })
  it('acquisto con carta a Settimo Torinese: non è una linea telefonica né una commissione', () => {
    const p = categorizzaMovimento(usc('PAG.POS MASTERCARD DATA 25/06/26 ORA 14.27 LOC.SETTIMO TORIN ESERCENTE : GUTEN S.R.L.'), CAT, NESSUNA)
    expect(p).toBeNull()
  })
  it('biglietto Trenitalia: non è energia', () => {
    expect(categorizzaMovimento(usc('Operazione POS Eurozona Carta *453 TRENITALIA - LEFRECCE ROMA IT'), CAT, NESSUNA)).toBeNull()
  })
  it('saldo della carta di credito e ricarica prepagata sono giroconti', () => {
    expect(eGiroconto('Carta del Credito Cooperativo ****283 CCP DIRECT ISSUING')).toBe(true)
    expect(categorizzaMovimento(usc('Ricarica carta prepagata TASCA da CARTA : 5226***580'), CAT, NESSUNA)).toBeNull()
    expect(categorizzaMovimento(usc('PAGAMENTO PER UTILIZZO CARTE DI CREDITO ADD.DIRETTO CARTA CREDITO'), CAT, NESSUNA)).toBeNull()
  })
})

describe('quello che deve continuare a funzionare', () => {
  it('commissioni vere', () => {
    const p = categorizzaMovimento(usc('Commissioni transato circuito inte 8082737 31.03.26'), CAT, NESSUNA)
    expect(p?.categoryId).toBe('comm')
  })
  it('Nexi, Fastweb, Vodafone, polizza, locazione', () => {
    expect(categorizzaMovimento(usc('ADDEBITO SDD N. 642352456 A FAVORE NEXI PAYMENTS SPA CODICE MANDATO'), CAT, NESSUNA)?.categoryId).toBe('comm')
    expect(categorizzaMovimento(usc('ADDEBITO SDD A FAVORE FASTWEB S.P.A. CODICE MANDATO'), CAT, NESSUNA)?.categoryId).toBe('tel')
    expect(categorizzaMovimento(usc('ADDEBITO SDD A FAVORE VODAFONE (CCBS) CODICE MANDATO'), CAT, NESSUNA)?.categoryId).toBe('tel')
    expect(categorizzaMovimento(usc('COMM. BON 1,75 CAUS: 048 SALDO POLIZZA 732790105'), CAT, NESSUNA)?.categoryId).toBe('ass')
    expect(categorizzaMovimento(usc('FUTURA IMMOBILIARE SF-6 CANONE DI LOCAZIONE'), CAT, NESSUNA)?.categoryId).toBe('loc')
  })
  it('una parola chiave da sola non arriva mai alla conferma in blocco', () => {
    const p = categorizzaMovimento(usc('ADDEBITO SDD A FAVORE VODAFONE CODICE MANDATO'), CAT, NESSUNA)
    expect(p!.confidence).toBeLessThan(SOGLIA_CONFERMA_BLOCCO)
  })
  it('gli incassi non ricevono categorie di costo', () => {
    expect(categorizzaMovimento({ ...usc('Commissioni'), type: 'entrata' }, CAT, NESSUNA)).toBeNull()
  })
})

describe('prima la fattura', () => {
  it('la categoria della fattura vince sulla parola chiave', () => {
    const p = categorizzaMovimento(usc('Bonifico GGZ SALDO FATTURA commissioni pos', { fatture: [{ categoryId: 'merce', importo: 9917 }] }), CAT, NESSUNA)
    expect(p).toMatchObject({ categoryId: 'merce', method: 'fattura', confidence: 0.95 })
  })
  it('fatture con categorie diverse: la prevalente, con confidenza più bassa', () => {
    const p = categorizzaMovimento(usc('saldo fatture', { fatture: [{ categoryId: 'merce', importo: 900 }, { categoryId: 'loc', importo: 100 }] }), CAT, NESSUNA)
    expect(p).toMatchObject({ categoryId: 'merce', confidence: 0.8 })
  })
  it('una categoria della fattura non attiva si ignora', () => {
    const p = categorizzaMovimento(usc('canone di locazione', { fatture: [{ categoryId: 'sconosciuta', importo: 10 }] }), CAT, NESSUNA)
    expect(p?.categoryId).toBe('loc')
  })
})

describe('regole apprese', () => {
  const regola = (n: number): RegolaAppresa => ({ rule_type: 'description_pattern', description_pattern: 'frankie retail holdco srl', category_id: 'loc', confidence: 0.8, times_confirmed: n })
  it('confermata una volta: 80%, da controllare', () => {
    const p = categorizzaMovimento(usc('ADDEBITO SDD A FAVORE FRANKIE RETAIL HOLDCO SRL CODICE'), CAT, [regola(1)])
    expect(p).toMatchObject({ categoryId: 'loc', method: 'learned', confidence: 0.8 })
  })
  it('confermata due volte: arriva alla conferma in blocco', () => {
    const p = categorizzaMovimento(usc('ADDEBITO SDD A FAVORE FRANKIE RETAIL HOLDCO SRL CODICE'), CAT, [regola(2)])
    expect(p!.confidence).toBeGreaterThanOrEqual(SOGLIA_CONFERMA_BLOCCO)
  })
  it('una fascia d\'importo senza limiti non prende tutto', () => {
    const p = categorizzaMovimento(usc('qualcosa'), CAT, [{ rule_type: 'amount_range', category_id: 'loc', confidence: 0.9, times_confirmed: 9 }])
    expect(p).toBeNull()
  })
})
