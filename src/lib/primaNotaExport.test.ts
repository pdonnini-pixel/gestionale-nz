// Test dei helper Prima Nota su causali REALI di agosto 2026 (tenant NZ),
// prese dall'audit AUDIT_PRIMA_NOTA_COMMERCIALISTA_2026-09-14.md.
import { describe, it, expect } from 'vitest'
import {
  classifyMovement, counterpartOf, pivaOf, causaleOf, buildRow, summarizeByKind, outletCodeFromNote,
  quoteFattura, quoteMovimento, testoNegozio, type NegozioLookup,
  isRiba, ribaCountOf, tipoMovimentoOf, KIND_LABELS,
  invoicesTotalOf, nomeFileExport, acquirerDebitOutlet, type PnMovement, type PnPayable, type PnAcquirerContract,
  spiegazioneStudio, notaConSpiegazione, notaConNegozio,
  isCardSettlement, fattureDelMovimento, fideiussioneDelPegno, fatturaEmessaDelBonifico, invoiceCountOf, type PnFatturaEmessa,
} from './primaNotaExport'

const mv = (over: Partial<PnMovement> & { amount: number; description: string }): PnMovement => ({
  reference: null, category: null, counterpart: null, merchant_name: null,
  supplier: null, payables: [], fiscal_deadlines: [],
  ...over,
})
const pay = (invoice_number: string, supplier_name: string, supplier_vat: string | null, gross_amount = 100): PnPayable =>
  ({ invoice_number, supplier_name, supplier_vat, gross_amount })

describe('classifyMovement: tipo di movimento dalla causale, dall\'aggancio e dall\'etichetta', () => {
  it('un movimento con fatture agganciate è un pagamento fornitore, qualunque sia la causale', () => {
    const m = mv({ amount: -53311.75, description: 'Causale: EFFETTI RITIRATI - Descrizione: NUM.EFFETTI: 0000010 RIF.OP. 20260828 0', payables: [pay('1', 'A', '01234567890')] })
    expect(classifyMovement(m)).toBe('fornitore')
  })
  it('una scadenza fiscale agganciata vince sulla causale', () => {
    const m = mv({ amount: -39063.8, description: 'Causale: IMPOSTE,TASSE SU DELEGHE - Descrizione: DELEGHE MOD.F24 (DA RBWEB)', fiscal_deadlines: [{ title: 'IVA mensile — Luglio 2026', f24_code: '6007', tax_period: '07/2026', deadline_type: 'iva_periodica' }] })
    expect(classifyMovement(m)).toBe('f24')
  })
  it('deleghe non censite: I24 e Delega Unificata sono comunque F24', () => {
    expect(classifyMovement(mv({ amount: -37454.77, description: 'Causale: IMPOSTE/TASSE DELEGHE I24 - Descrizione: DELEGHE MOD.I24 CODICE ATTO 28866140636.09' }))).toBe('f24')
    expect(classifyMovement(mv({ amount: -720, description: 'Imposte e Tasse:Delega Unificata(C' }))).toBe('f24')
  })
  it('emolumenti = stipendi, anche senza etichetta', () => {
    expect(classifyMovement(mv({ amount: -8840.45, description: 'Causale: DISPOSIZ.PER EMOLUMENTI - Descrizione: FILIALE DISPONENTE 2430' }))).toBe('stipendi')
  })
  it('incassi POS nelle quattro forme viste in banca', () => {
    for (const d of [
      'Causale: INCASSO TRAMITE P.O.S. - Descrizione: ACCREDITO POS - COD.SIA:6181087-00009 CBI:0941 INSEGNA: VICOLO ID: 140350',
      'Incassi Internazionali Numia SpA 7943410 01.08.26 618108700001 VICOLO',
      'Incassi PagoBancomat 30.08.26 - 618108700003 VICOLO',
      'Accredito per incassi 31.08.2026 BRUGNATO 5 TERRE OUTLET 618108700010 American Express',
    ]) expect(classifyMovement(mv({ amount: 125.44, description: d }))).toBe('pos')
  })
  it('versamenti contanti nelle forme delle tre banche', () => {
    for (const d of [
      'VERS.SPORT.AUT. Effettuato presso ABI 01025 - ATM 9750 il 01.08.2026 a',
      'Causale: VERS. CONTANTE SELF SERV. - Descrizione: VERSAMENTO DA ATM 01',
      'Causale: VERS. CONTANTI C. CONTINU - Descrizione: VERS. GDO DATA PR: 0',
      'Versamento contante - cassa contin 3.8.26',
    ]) expect(classifyMovement(mv({ amount: 600, description: d }))).toBe('versamento')
  })
  it('carte: estratto carta cooperativa e ricariche prepagata', () => {
    expect(classifyMovement(mv({ amount: -2415.8, description: 'Carta del Credito Cooperativo ******************283 CCP DIRECT ISSUING' }))).toBe('carta')
    // La ricarica della prepagata non e' una carta di credito: e' un passaggio di soldi dal conto alla carta
    const ric = mv({ amount: -300, description: 'Ricarica carta prepagata TASCA da CARTA : 5226*********580 Ricariche d' })
    expect(classifyMovement(ric)).toBe('ricarica_prepagata')
    expect(counterpartOf(ric)).toBe('Carta prepagata Tasca')
    expect(classifyMovement(mv({ amount: -500, description: 'Causale: RICARICA CARTA PREPAGATA - Descrizione: RICARICA TASCA 0580' }))).toBe('ricarica_prepagata')
    expect(classifyMovement(mv({ amount: -16.9, description: 'Causale: ADD.DIRETTO CARTA CREDITO - Descrizione: ADDEBITO SDD N. 648302 A FAVORE NEXI', category: 'commissioni_incasso' }))).toBe('carta')
    // commissioni sul bonifico: la parola «bonifico» non le trasforma in un pagamento da chiarire
    expect(classifyMovement(mv({ amount: -0.75, description: 'Commissioni su bonifico tramite co', category: 'spese_banca' }))).toBe('spese_banca')
    // Stessa riga appena arrivata dalla banca, prima che la chiusura notturna le dia l'etichetta
    expect(classifyMovement(mv({ amount: -0.75, description: 'Commissioni su bonifico tramite in' }))).toBe('spese_banca')
    // Intesa: la commissione cita il bonifico «a favore di», ma e' la sola commissione
    expect(classifyMovement(mv({ amount: -1, description: 'COMM. BEU INTER. Bonifico da Voi disposto a favore di: BENEFICIARI DIVERSI - COMMISSIONI 0126110659606970 0306917721347207S90546505465IT' }))).toBe('spese_banca')
    // Un bonifico vero senza fattura resta da chiarire
    expect(classifyMovement(mv({ amount: -1200, description: 'Bonifico da Voi disposto a favore di: ROSSI SRL - saldo' }))).toBe('da_chiarire')
    // Flusso CBI con l'etichetta sbagliata in banca dati: e' un bonifico vero
    // (13/07/2026, 56.031,89 + 1,75 di commissioni), non una spesa bancaria.
    expect(classifyMovement(mv({ amount: -56033.64, category: 'spese_banca', description: 'Causale: DISPOSIZIONE - Descrizione: FILIALE DISPONENTE 2430 ID FLUSSO CBI: 135688081 NUM. TOT. PAGAMENTI: 1 IMPORTO BONIFICI: 56.031,89 IMPORTO COMMISSIONI: 1,75 ORD.ORIG:' }))).toBe('da_chiarire')
    // Con la fattura agganciata resta un pagamento fornitore, etichetta o meno.
    expect(classifyMovement(mv({ amount: -56033.64, category: 'spese_banca', description: 'Causale: DISPOSIZIONE - Descrizione: IMPORTO BONIFICI: 56.031,89 IMPORTO COMMISSIONI: 1,75', payables: [pay('7', 'B', '01234567890')] }))).toBe('fornitore')
    // L'SDD di servizi bancari citato in causale resta una spesa.
    expect(classifyMovement(mv({ amount: -13.5, description: 'Bonifico A FAVORE NEXI PAYMENTS', category: 'spese_banca' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -13.5, description: 'SDD Core - Richiesta Incasso SEPA 50129 AMERICAN EXPRESS PAYMENTS EUSL', category: 'commissioni_incasso' }))).toBe('spese_banca')
  })
  it('rata di finanziamento, fideiussione, canoni, commissioni, Nexi e Global Blue', () => {
    expect(classifyMovement(mv({ amount: -1177.41, description: 'Causale: PAGAMENTO RATA DI MUTUO - Descrizione: ADD. RATA FINANZ. N 0994486821 SCAD. 31-08-2026' }))).toBe('finanziamento')
    expect(classifyMovement(mv({ amount: -905.19, description: 'Causale: COMM/SPESE SU FIDEJUSSION - Descrizione: ORD: NEW ZAGO S.R.L. FIDEIUSSIONE DEL 28.08.2025 N. 7016701' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -20, description: 'CANONE MENSILE CANONE MENSILE MESE DI AGOSTO' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -7, description: 'Causale: CANONE RAPPORTO PACKAGE - Descrizione: CANONE SET DI BASE MPS MIO Business' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -3, description: 'Comm. richiesta incasso SEPA B2C' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -601.79, description: 'Causale: ADDEBITO DIRETTO - Descrizione: ADDEBITO SDD N. 648302229 A FAVORE NEXI PAYMENTS SPA CODICE MANDATO C' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -146.13, description: 'Causale: ADDEBITO DIRETTO - Descrizione: ADDEBITO SDD N. 650192680 A FAVORE GLOBAL BLUE ITALIA SRL CODICE MAND' }))).toBe('spese_banca')
  })
  it('un flusso CBI o un bonifico senza aggancio resta da chiarire, anche se cita le commissioni', () => {
    expect(classifyMovement(mv({ amount: -35787.62, description: 'Causale: DISPOSIZIONE - Descrizione: FILIALE DISPONENTE 2430 ID FLUSSO CBI: 1365 IMPORTO BONIFICI 35.785,87 IMPORTO COMMISSIONI 1,75' }))).toBe('da_chiarire')
    expect(classifyMovement(mv({ amount: -39445.9, description: 'Bonifico tramite Internet Banking *WOLF GROUP S.R.L CF-218-NC68 ID.BON:0845700003207890480546302800IT' }))).toBe('da_chiarire')
  })
  it('un canone di locazione in SDD non è una spesa bancaria', () => {
    expect(classifyMovement(mv({ amount: -11927.43, description: 'Causale: ADDEBITO DIRETTO - Descrizione: ADDEBITO SDD N. 648876013 A FAVORE PROPCO CANONE LOCAZIONE AGOSTO', category: 'real_estate' }))).toBe('da_chiarire')
  })
  it('l\'etichetta della banca è l\'ultimo ripiego', () => {
    expect(classifyMovement(mv({ amount: -777.53, description: 'Spese', category: 'spese_banca' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: 450, description: 'Causale: BONIFICO PER ORDINE/CONTO - Descrizione: FILIALE DISPONENTE 00560 BON. SEPA 030692653212840' }))).toBe('da_chiarire')
  })
})

describe('contropartita, P.IVA e causale con TUTTE le fatture del movimento', () => {
  const riba = mv({
    amount: -6896.19,
    description: 'Causale: EFFETTI RITIRATI - Descrizione: NUM.EFFETTI: 0000010 RIF.OP. 20260828 0',
    payables: [
      pay('R1/0003572', 'ARCO SPEDIZIONI SPA', '01234567890', 1076.54),
      pay('R1/0003573', 'ARCO SPEDIZIONI SPA', 'IT01234567890', 3000),
      pay('99', 'ALFATECNO S.R.L.', '09876543210', 2815.65),
    ],
  })
  it('più fornitori: conta i fornitori distinti per P.IVA e non ne sceglie uno a caso', () => {
    expect(counterpartOf(riba)).toBe('2 fornitori (3 fatture)')
    expect(pivaOf(riba)).toBe('')
    expect(causaleOf(riba)).toBe('Fatt. R1/0003572 (ARCO SPEDIZIONI SPA); R1/0003573 (ARCO SPEDIZIONI SPA); 99 (ALFATECNO S.R.L.)')
    expect(invoicesTotalOf(riba)).toBe(6892.19)
  })
  it('fatture a ricevuta bancaria: la RiBa si legge nel tipo movimento e nella causale', () => {
    const r = (n: string, sup: string, vat: string, amt: number, method: string | null) => ({ ...pay(n, sup, vat, amt), payment_method: method })
    const tutte = mv({ amount: -5866.19, description: 'EFFETTI RITIRATI', payables: [r('92', 'MARCO', '06151980486', 2866, 'riba_30'), r('119', 'ALFATECNO S.R.L.', '03916460482', 3000.19, 'riba_60')] })
    expect(ribaCountOf(tutte)).toBe(2)
    expect(tipoMovimentoOf(tutte)).toBe('Pagamento fornitore (RiBa)')
    expect(causaleOf(tutte)).toBe('RiBa · Fatt. 92 (MARCO); 119 (ALFATECNO S.R.L.)')
    expect(buildRow(tutte, (x) => x)['Tipo movimento']).toBe('Pagamento fornitore (RiBa)')
    const miste = mv({ amount: -466.95, description: 'x', payables: [r('60828', 'DX SRL', '11111111111', 155.65, 'riba'), r('65166', 'DX SRL', '11111111111', 311.3, 'bonifico_ordinario')] })
    expect(tipoMovimentoOf(miste)).toBe('Pagamento fornitore (RiBa e altro)')
    expect(causaleOf(miste)).toBe('Fatt. 60828 · RiBa; 65166')
    const bonifico = mv({ amount: -100, description: 'x', payables: [r('1', 'DX SRL', '11111111111', 100, 'bonifico_ordinario')] })
    expect(isRiba(bonifico.payables[0])).toBe(false)
    expect(tipoMovimentoOf(bonifico)).toBe('Pagamento fornitore')
    expect(causaleOf(bonifico)).toBe('Fatt. 1')
  })
  it('pagamento POS con la carta di debito: tipo dedicato, anche con etichetta «carte» della banca; gli incassi POS restano incassi', () => {
    expect(classifyMovement(mv({ amount: -1200, category: 'carte', description: 'Operazione POS Eurozona Del 17.02.26 17:36 Carta *453 COSTO DEL NOLEGGIO FIRENZE IT' }))).toBe('carta_debito')
    expect(classifyMovement(mv({ amount: -53, description: 'Causale: PAG.POS MASTERCARD - Descrizione: DATA 14/05/26 ORA 00.00 LOC.TORINO ESERCENTE : SCANNABUE IMP.IN DIV.ORIG -53.00 COM. E. 0.00 N.CARTA: 99899952' }))).toBe('carta_debito')
    expect(KIND_LABELS.carta_debito).toBe('Carta di debito (POS)')
    expect(classifyMovement(mv({ amount: 150, description: 'Incassi PagoBancomat 30.08.26 - 618108700003 VICOLO' }))).toBe('pos')
    expect(classifyMovement(mv({ amount: -1571.21, description: 'Carta del Credito Cooperativo CCP DIRECT ISSUING' }))).toBe('carta')
  })
  it('restituzione di un fornitore e liquidazione transattiva di un corriere sono rimborsi, non incassi', () => {
    const mian = mv({ amount: 450, category: 'rimborsi_fornitori', description: 'Causale: BONIFICO PER ORDINE/CONTO - Descrizione: BON. SEPA 0306926532128407484017740177IT DEL 27.08.26 ORD: MIAN SRL BIC: BCITITMMXXX RI: RESTITUZIONE SOLDI CAUS: CASH' })
    const brt = mv({ amount: 6.2, description: 'Causale: BONIFICO PER ORDINE/CONTO - Descrizione: BON. SEPA 1101262380309856 DEL 27.08.26 ORD: BRT SPA BIC: UNCRITMMXXX RI: LIQUIDAZIONE TRANSATTIVA: Anomalia 116/1944 15/07/26. CAUS: OTHR' })
    expect(classifyMovement(mian)).toBe('rimborso')
    expect(classifyMovement(brt)).toBe('rimborso')
  })
  it('un solo fornitore con più fatture: nome, P.IVA e tutti i numeri', () => {
    const m = mv({ amount: -466.95, description: 'Bonifico *DX SRL SALDO FATTURA 60828-65166', payables: [pay('60828', 'DX SRL', '11111111111', 155.65), pay('65166', 'DX SRL', '11111111111', 311.3)] })
    expect(counterpartOf(m)).toBe('DX SRL')
    expect(pivaOf(m)).toBe('11111111111')
    expect(causaleOf(m)).toBe('Fatt. 60828; 65166')
    expect(invoicesTotalOf(m)).toBe(466.95)
  })
  it('F24 agganciato: titolo come contropartita, codice tributo e periodo in causale', () => {
    const m = mv({ amount: -9165, description: 'Imposte e Tasse:Delega Unificata(C', fiscal_deadlines: [{ title: 'IRES/IRAP 2026 + saldo 2025 — Rata 2/5', f24_code: '2001/3812/3800', tax_period: '2026', deadline_type: 'irap' }] })
    expect(counterpartOf(m)).toBe('IRES/IRAP 2026 + saldo 2025 — Rata 2/5')
    expect(causaleOf(m)).toBe('IRES/IRAP 2026 + saldo 2025 — Rata 2/5 · cod. 2001/3812/3800 · periodo 2026')
  })
  it('senza agganci legge il beneficiario dalla causale (bonifico con asterisco e SDD a favore)', () => {
    expect(counterpartOf(mv({ amount: -39445.9, description: 'Bonifico tramite Internet Banking *WOLF GROUP S.R.L CF-218-NC68 ID.BON:0845700003207890480546302800IT' }))).toBe('WOLF GROUP S.R.L')
    expect(counterpartOf(mv({ amount: -601.79, description: 'Causale: ADDEBITO DIRETTO - Descrizione: ADDEBITO SDD N. 648302229 A FAVORE NEXI PAYMENTS SPA CODICE MANDATO C' }))).toBe('NEXI PAYMENTS SPA')
  })
  it('senza niente resta vuota, non «—» nell\'Excel', () => {
    expect(counterpartOf(mv({ amount: 125.44, description: 'Causale: INCASSO TRAMITE P.O.S. - Descrizione: ACCREDITO POS - COD.SIA:6181087-00009' }))).toBe('')
  })
})

describe('entrate senza etichetta e outlet dalla nota', () => {
  it('bonifico di un cliente privato per un acquisto → incasso cliente, con l ordinante come contropartita', () => {
    const m = mv({ amount: 82, description: 'Causale: BONIFICO PER ORDINE/CONTO - Descrizione: FILIALE DISPONENTE 00560 BON. IST. 0845700003206403480546305463IT DEL 06.08.26 ORD: SCANU SABRINA BIC: ICRAITRRCP0 INF:RI: Acquisto merce vicolo Scanu Sabrina' })
    expect(classifyMovement(m)).toBe('incasso_cliente')
    expect(counterpartOf(m)).toBe('SCANU SABRINA')
  })
  it('bonifico in entrata di rimborso o restituzione → rimborso; l etichetta rimborsi_fornitori vale anche senza parola in causale', () => {
    expect(classifyMovement(mv({ amount: 6.2, description: 'BON. SEPA 1101262380309856 DEL 27.08.26 ORD: BRT SPA BIC: UNCRITMMXXX INF:EE: 262370017580629 RI: LIQUIDAZIONE TRANSATTIVA: Anomalia 116/1944' }))).toBe('rimborso')
    expect(classifyMovement(mv({ amount: 450, description: 'BON. SEPA 0306926532128407484017740177IT DEL 27.08.26 ORD: MIAN SRL BIC: BCITITMMXXX INF:EE: 62333012C', category: 'rimborsi_fornitori' }))).toBe('rimborso')
    expect(classifyMovement(mv({ amount: 60, description: 'BON. SEPA X DEL 26.08.26 ORD: ROSSETI VERONICA BIC: WIDIITMMXXX IND:VIA X INF:RI: acquisto top piu Panta palazzo vicolo', category: 'incassi_clienti' }))).toBe('incasso_cliente')
  })
  it('un bonifico in entrata senza indizi resta da chiarire; le uscite non diventano mai incasso', () => {
    expect(classifyMovement(mv({ amount: 100, description: 'BON. SEPA 123 DEL 01.08.26 ORD: ROSSI MARIO BIC: X INF:RI: ' }))).toBe('da_chiarire')
    expect(classifyMovement(mv({ amount: -100, description: 'BONIFICO *ROSSI MARIO acquisto merce' }))).toBe('da_chiarire')
  })
  it('outletCodeFromNote legge la convenzione "Outlet: CODICE · …"', () => {
    expect(outletCodeFromNote('Outlet: BRB · corrispettivi Barberino agosto 2026')).toBe('BRB')
    expect(outletCodeFromNote('outlet: plm')).toBe('PLM')
    expect(outletCodeFromNote('corrispettivi Barberino')).toBeNull()
    expect(outletCodeFromNote(null)).toBeNull()
  })
})

describe('buildRow e riepilogo', () => {
  it('riga export: IBAN in chiaro, tipo movimento, conteggio e totale fatture', () => {
    const row = buildRow({
      ...mv({ amount: -466.95, description: 'Bonifico *DX SRL SALDO FATTURA 60828-65166', category: null, payables: [pay('60828', 'DX SRL', '11111111111', 155.65), pay('65166', 'DX SRL', '11111111111', 311.3)] }),
      transaction_date: '2026-08-07', posting_date: '2026-08-08', currency: null,
      bank_accounts: { bank_name: 'BCC Valdarno', account_name: 'IT37H0845705463000000017334', iban: 'IT37H0845705463000000017334' },
    }, (d) => d)
    expect(row['Data operazione']).toBe('2026-08-07')
    expect(row['Data contabile']).toBe('2026-08-08')
    expect(row.IBAN).toBe('IT37H0845705463000000017334')
    expect(row['Tipo movimento']).toBe('Pagamento fornitore')
    expect(row['N. fatture']).toBe(2)
    expect(row['Totale fatture']).toBe(466.95)
    expect(row.Valuta).toBe('EUR')
    expect(row.Tipo).toBe('Uscita')
    expect(row.Importo).toBe(466.95)
  })
  it('riga export: la contropartita passata dalla pagina (outlet per POS e versamenti) vince su quella della banca', () => {
    const base = { ...mv({ amount: 760, description: 'VERS. GDO DATA PR: 03-08-26 DATA DT: 01-08-26 VICOLO NEW ZAGO SRL CC PALMANOVA PALMANOVA', counterpart_name: 'VICOLO NEW ZAGO SRL' }), transaction_date: '2026-08-03', currency: null }
    expect(buildRow(base, (d) => d, 'PLM · Palmanova, Contanti').Contropartita).toBe('PLM · Palmanova, Contanti')
    expect(buildRow(base, (d) => d, '').Contropartita).toBe(buildRow(base, (d) => d).Contropartita)
  })
  it('riepilogo per tipo: entrate e uscite separate, ordine fisso', () => {
    const s = summarizeByKind([
      mv({ amount: 100, description: 'Incassi PagoBancomat 30.08.26 - 618108700003 VICOLO' }),
      mv({ amount: 50, description: 'Incassi PagoBancomat 30.08.26 - 618108700003 VICOLO' }),
      mv({ amount: -7, description: 'Causale: CANONE RAPPORTO PACKAGE' }),
    ])
    expect(s).toEqual([
      { kind: 'pos', label: 'Incasso POS', n: 2, entrate: 150, uscite: 0 },
      { kind: 'spese_banca', label: 'Spese e commissioni bancarie', n: 1, entrate: 0, uscite: 7 },
    ])
  })
})

describe('nome del file scaricato', () => {
  const oggi = new Date(2026, 8, 18) // 18 settembre 2026

  it('azienda, contenuto, periodo e data di esportazione all\'italiana', () => {
    expect(nomeFileExport('New Zago', 'Prima nota', 'Agosto 2026', oggi, 'xlsx'))
      .toBe('New Zago Prima nota Agosto 2026 - esportato il 18-09-2026.xlsx')
  })

  it('giorno e mese sempre a due cifre', () => {
    expect(nomeFileExport('Made Retail', 'Incassi per outlet', 'Anno 2026', new Date(2026, 0, 5), 'csv'))
      .toBe('Made Retail Incassi per outlet Anno 2026 - esportato il 05-01-2026.csv')
  })

  it('senza azienda non lascia il nome monco, e i caratteri vietati spariscono', () => {
    expect(nomeFileExport(null, 'Prima nota', 'Agosto 2026', oggi, 'xlsx'))
      .toBe('Azienda Prima nota Agosto 2026 - esportato il 18-09-2026.xlsx')
    expect(nomeFileExport('Zago / Vicolo', 'Prima nota', 'Agosto 2026', oggi, 'xlsx'))
      .toBe('Zago Vicolo Prima nota Agosto 2026 - esportato il 18-09-2026.xlsx')
  })
})

// Causali reali di giugno 2026 (NZ): un addebito di commissioni per punto vendita.
const AMEX_MPS = 'Causale: ADD.DIRETTO CARTA CREDITO - Descrizione: ADDEBITO SDD N. 636755412 A FAVORE AMERICAN EXPRESS PAYMENTS EUSL CODICE MANDATO 7043090000007377153036 IMPORTO 10,17 COMMISSIONI 0,00 SPESE 0,00 05267377153036'
const AMEX_BCC = 'SDD Core - Richiesta Incasso SEPA 05267373035260 AMERICAN EXPRESS PAYMENTS EUSL 7043090000007373035260'
const NEXI = 'Causale: ADDEBITO DIRETTO - Descrizione: ADDEBITO SDD N. 636758558 A FAVORE NEXI PAYMENTS SPA CODICE MANDATO CL2XV900518975PC0001000583 IMPORTO 491,07 COMMISSIONI 0,00 SPESE 0,00 PV 1000001000584 ADDEBITO DIRITTO . COMM NEXI EC 052026 RIF 1292766891699'
const CONTRATTI: PnAcquirerContract[] = [
  { outlet_id: 'brb', acquirer: 'amex', merchant_code: '7377153036', payment_contract: null },
  { outlet_id: 'vdc', acquirer: 'amex', merchant_code: '7373035260', payment_contract: null },
  { outlet_id: 'vdc', acquirer: 'nexi', merchant_code: 'LN0004777495', payment_contract: 'PC0001000583' },
]

describe('commissioni di incasso: spesa bancaria con il suo negozio', () => {
  it("l'addebito Amex su MPS («ADD.DIRETTO CARTA CREDITO») e' una spesa bancaria, non una carta", () => {
    expect(classifyMovement(mv({ amount: -10.17, description: AMEX_MPS, category: 'commissioni_incasso' }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -10.17, description: AMEX_MPS }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -8.02, description: AMEX_BCC }))).toBe('spese_banca')
    expect(classifyMovement(mv({ amount: -491.07, description: NEXI }))).toBe('spese_banca')
  })
  it('il negozio arriva dal codice esercente Amex o dal Payment Contract Nexi', () => {
    expect(acquirerDebitOutlet({ amount: -10.17, description: AMEX_MPS }, CONTRATTI)).toEqual({ outlet_id: 'brb', acquirer: 'amex' })
    expect(acquirerDebitOutlet({ amount: -8.02, description: AMEX_BCC }, CONTRATTI)).toEqual({ outlet_id: 'vdc', acquirer: 'amex' })
    expect(acquirerDebitOutlet({ amount: -491.07, description: NEXI }, CONTRATTI)).toEqual({ outlet_id: 'vdc', acquirer: 'nexi' })
  })
  it('senza un codice conosciuto, o con codici di negozi diversi, non indovina', () => {
    expect(acquirerDebitOutlet({ amount: -5, description: 'SDD Core AMERICAN EXPRESS PAYMENTS EUSL 7043090000009999999999' }, CONTRATTI)).toBeNull()
    expect(acquirerDebitOutlet({ amount: -5, description: `${AMEX_BCC} 7377153036` }, CONTRATTI)).toBeNull()
    // Un accredito non e' un addebito di commissioni, e un'altra spesa non ha negozio.
    expect(acquirerDebitOutlet({ amount: 10.17, description: AMEX_MPS }, CONTRATTI)).toBeNull()
    expect(acquirerDebitOutlet({ amount: -29.5, description: 'Imposta di bollo 7377153036' }, CONTRATTI)).toBeNull()
  })
})

describe('colonna Negozio (Monica, 08/10/2026)', () => {
  const lk: NegozioLookup = {
    perFornitore: new Map([
      ['merce', [{ outlet_id: 'brb', pct: 60 }, { outlet_id: 'vdc', pct: 40 }]],
      ['affitto', [{ outlet_id: 'vdc', pct: 100 }]],
    ]),
    perFattura: new Map([['fattura-magazzino', 'sede']]),
  }
  const outlet = (id: string) => ({ brb: { code: 'BRB', name: 'Barberino' }, vdc: { code: 'VDC', name: 'Valdichiana' }, sede: { code: null, name: 'Sede / Magazzino' } } as Record<string, { code: string | null; name: string }>)[id] ?? null

  it('la classificazione della fattura vince sul riparto del fornitore', () => {
    expect(quoteFattura({ supplier_id: 'merce', electronic_invoice_id: 'fattura-magazzino' }, lk)).toEqual([{ outlet_id: 'sede', pct: 100 }])
    expect(quoteFattura({ supplier_id: 'merce', electronic_invoice_id: 'altra' }, lk)).toHaveLength(2)
    expect(quoteFattura({ supplier_id: 'sconosciuto', electronic_invoice_id: null }, lk)).toBeNull()
  })

  it('un negozio solo: codice e nome; diviso: codici e percentuali', () => {
    expect(testoNegozio([{ outlet_id: 'vdc', pct: 100 }], outlet)).toBe('VDC · Valdichiana')
    expect(testoNegozio([{ outlet_id: 'sede', pct: 100 }], outlet)).toBe('Sede / Magazzino')
    expect(testoNegozio([{ outlet_id: 'brb', pct: 60 }, { outlet_id: 'vdc', pct: 40 }], outlet)).toBe('Diviso: BRB 60%, VDC 40%')
    expect(testoNegozio([], outlet)).toBe('')
  })

  it('più fatture in un movimento: quote pesate sugli importi', () => {
    const q = quoteMovimento([
      { importo: 1000, quote: lk.perFornitore.get('merce')! },
      { importo: 1000, quote: lk.perFornitore.get('affitto')! },
    ])
    expect(testoNegozio(q, outlet)).toBe('Diviso: VDC 70%, BRB 30%')
  })

  it('la parte senza quote resta non assegnata e non gonfia gli altri', () => {
    const q = quoteMovimento([
      { importo: 300, quote: [{ outlet_id: 'vdc', pct: 100 }] },
      { importo: 100, quote: null },
    ])
    expect(testoNegozio(q, outlet)).toBe('Diviso: VDC 75%, non assegnato 25%')
    expect(quoteMovimento([{ importo: 50, quote: null }])).toEqual([])
  })
})

describe('previdenza complementare, pegno e incasso di una fattura (ottobre 2026)', () => {
  it('i versamenti ai fondi pensione hanno il loro tipo, anche con l etichetta sbagliata in banca dati', () => {
    expect(classifyMovement(mv({ amount: -344.63, description: 'BEU INTERN BANK 0126101341267857 NOTPROVIDED Bonifico da Voi disposto a favore di: AZIMUT SUSTAINABLE FUTURE FONDO PENSIONE APE RTO 07362100484 NEW ZAGO S.R.L. 202603' }))).toBe('previdenza')
    expect(classifyMovement(mv({ amount: -75.06, description: 'BEU INTERN BANK 0126101341281707 NOTPROVIDED Bonifico da Voi disposto a favore di: Mediolanum Vita S.P.A. 07362100484NEW ZAGO SRL 2026T3' }))).toBe('previdenza')
    expect(classifyMovement(mv({ amount: -568.63, category: 'spese_banca', description: 'Bonifico tramite Internet Banking *AZIMUT SUSTAINABLE FUTUR07362100484 NEW ZAGO S.R.ID.BON:0845700003093180480546302800IT' }))).toBe('previdenza')
    expect(KIND_LABELS.previdenza).toBe('Previdenza complementare')
  })
  it('una fattura agganciata vince sempre', () => {
    expect(classifyMovement(mv({ amount: -100, description: 'Bonifico a favore di: MEDIOLANUM VITA S.P.A.', payables: [pay('1', 'A', '01234567890')] }))).toBe('fornitore')
  })
  it('«pegno denaro» è un pegno (somma vincolata), non un prelievo né un pagamento da chiarire', () => {
    expect(classifyMovement(mv({ amount: -44100, description: 'Causale: DISPOSIZIONE - Descrizione: PEGNO DENARO' }))).toBe('pegno')
    expect(classifyMovement(mv({ amount: -44100, description: '(26) VOSTRA DISPOSIZIONE A FAVORE DI DISPOSIZIONE PEGNO DENARO Rif Banca: 0260243000100006' }))).toBe('pegno')
    expect(KIND_LABELS.pegno).toBe('Pegno in denaro (somma vincolata)')
    expect(classifyMovement(mv({ amount: -503, description: 'Causale: PREL.CONT. DA SPORTELLO - Descrizione:' }))).toBe('giroconto')
  })
  it('il contributo della Nuova Sabatini è un contributo pubblico, non un incasso da chiarire', () => {
    expect(classifyMovement(mv({ amount: 3162.12, description: 'Bonifico a vs favore *MIMIT - DGIAI PAGAMENTO QUOTA 1 EROGAZIONE DM 27.11.2013 (NUOVA SABATINI) ID DOMANDA 414676' }))).toBe('contributo')
    expect(KIND_LABELS.contributo).toBe('Contributo pubblico')
    expect(classifyMovement(mv({ amount: 918.66, description: 'BON. IST. DEL 12.11.26 ORD: ROSSINI SERENA BIC: MEDBITMMXXX RI: BONIFICO ERRATO' }))).toBe('da_chiarire')
  })
  it('un bonifico in entrata che salda una fattura è un incasso cliente', () => {
    expect(classifyMovement(mv({ amount: 81, description: 'Causale: BONIFICO PER ORDINE/CONTO - Descrizione: FILIALE DISPONENTE 00560 BON. SEPA 0881100010187150480546305463IT DEL 30.10.26 ORD: BECATTINI ALESSIA BIC: ICRAITRRMJ0 INF:RI: Pagamento fattura n.2' }))).toBe('incasso_cliente')
  })
  it('un accredito per nota di credito su una fattura è un rimborso, non un incasso', () => {
    expect(classifyMovement(mv({ amount: 50, description: 'BON. SEPA ORD: FORNITORE SRL INF:RI: Nota di credito 12 su fattura 340' }))).toBe('rimborso')
  })
  it('i bonifici a fornitore senza fattura restano da chiarire', () => {
    expect(classifyMovement(mv({ amount: -123, description: 'Bonifico tramite Internet Banking *INSTANT DEL 21/10/2026 ORE 15:25 BEN REGINA HOTEL S.R.L.' }))).toBe('da_chiarire')
    expect(classifyMovement(mv({ amount: -640.5, description: 'Causale: DISPOSIZIONE - Descrizione: FILIALE DISPONENTE 2430 ID FLUSSO CBI: 138650283 NUM. TOT. PAGAMENTI: 1 IMPORTO BONIFICI: 640,00 IMPORTO COMMISSIONI: 0,50 ORD.ORIG:' }))).toBe('da_chiarire')
  })
})

// Casi veri della scheda di Monica (Studio Poli, 26/11/2026), ottobre 2026 su NZ.
describe('scheda anticipi di ottobre 2026: carte, pegno, fatture emesse', () => {
  const addebitoCarte = mv({
    amount: -3983.62, category: 'carte', description: 'Carta del Credito Cooperativo ******************283 CCP DIRECT ISSUING',
    payables: [pay('5559/H', 'Hotel and Meeting Center Gross di Regina Hotel srl', '01111111111', 182), pay('611', 'BELLA BIJOUX DI ZHANG XUELING', '02222222222', 835.46), pay('879/1', 'PRATESI EDILIZIA & GIARDINO SRL', '03333333333', 37.82)],
  })
  it('l\'addebito dell\'estratto carte resta «carta di credito» anche con fatture agganciate', () => {
    expect(isCardSettlement(addebitoCarte)).toBe(true)
    expect(classifyMovement(addebitoCarte)).toBe('carta')
    expect(counterpartOf(addebitoCarte)).toBe('Estratto carta di credito')
    expect(pivaOf(addebitoCarte)).toBe('')
    expect(fattureDelMovimento(addebitoCarte)).toEqual([])
    expect(invoiceCountOf(addebitoCarte)).toBe(0)
    expect(invoicesTotalOf(addebitoCarte)).toBeNull()
    expect(causaleOf(addebitoCarte)).toContain('CCP DIRECT ISSUING')
  })
  it('ricariche della prepagata, commissioni Amex e pagamenti POS non sono addebiti di estratto', () => {
    expect(isCardSettlement(mv({ amount: -100, description: 'Ricarica carta prepagata TASCA da CARTA : 5226*********580 Ricariche da Home Banking' }))).toBe(false)
    expect(isCardSettlement(mv({ amount: -5.5, description: 'Causale: ADD.DIRETTO CARTA CREDITO - Descrizione: ADDEBITO SDD N. 665103087 A FAVORE AMERICAN EXPRESS PAYMENTS EUSL' }))).toBe(false)
    expect(isCardSettlement(mv({ amount: -256, description: 'Operazione POS Eurozona Del 21.10.26 22:48 Carta *453 RISTORANTE ANTICA CANT VALMONTONE IT' }))).toBe(false)
    expect(isCardSettlement(mv({ amount: 3983.62, description: 'Carta del Credito Cooperativo storno' }))).toBe(false)
  })
  it('il pegno trova la fideiussione che garantisce, dalla commissione con lo stesso importo', () => {
    const pegno = mv({ amount: -44100, description: '(26) VOSTRA DISPOSIZIONE A FAVORE DI DISPOSIZIONE PEGNO DENARO Rif Banca: 0260243000100006' })
    const comm = mv({ amount: -793.8, description: 'Causale: COMM/SPESE SU FIDEJUSSION - Descrizione: ORD: NEW ZAGO S.R.L. FIDEIUSSIONE DEL 28.10.2026 N. 7017101 - EUR 44.100,00 A FAVORE: WESTI SRL CAUSALE: ASSUNZ. IMPEGNO' })
    expect(fideiussioneDelPegno(pegno, [pegno, comm])).toEqual({ data: '28/10/2026', numero: '7017101', importo: 44100, beneficiario: 'WESTI SRL' })
    expect(fideiussioneDelPegno(mv({ amount: -1000, description: 'PEGNO DENARO' }), [comm])).toBeNull()
    expect(fideiussioneDelPegno(comm, [comm])).toBeNull()
  })
  const fatture: PnFatturaEmessa[] = [
    { id: 'a3', invoice_number: '3/2026/MAGA', invoice_date: '2026-10-29', client_name: 'SESTINI MATTIA', total_amount: 14.85, outlet_id: null },
    { id: 'a2', invoice_number: '2/2026/MAGA', invoice_date: '2026-10-28', client_name: "FOCARDI NICCOLO'", total_amount: 81, outlet_id: null },
    { id: 'x', invoice_number: '9/2026/A/TOR', invoice_date: '2026-10-10', client_name: 'ROSSI MARIO', total_amount: 81, outlet_id: null },
  ]
  it('il bonifico di un cliente trova la fattura emessa: per nome, o per numero se paga un altro', () => {
    const sestini = { amount: 14.85, transaction_date: '2026-10-29', description: '(48) BONIFICO A VOSTRO FAVORE (PER ORDINE E CONTO) ORD: Mattia SestiniVia della Liberta 49 FILIALE DISPONENTE 00560 BON. IST. REVITR26102905398052755 DEL 29.10.26 BIC: REVOITM2XXX INF:RI: Acquisto foulard' }
    expect(fatturaEmessaDelBonifico(sestini, fatture)?.id).toBe('a3')
    const becattini = { amount: 81, transaction_date: '2026-10-30', description: '(48) BONIFICO A VOSTRO FAVORE (PER ORDINE E CONTO) ORD: BECATTINI ALESSIA FILIALE DISPONENTE 00560 BON. SEPA 0881100010187150480546305463IT DEL 30.10.26 BIC: ICRAITRRMJ0 INF:RI: Pagamento fattura n.2 Rif Banca: 048000103' }
    expect(fatturaEmessaDelBonifico(becattini, fatture)?.id).toBe('a2')
  })
  it('senza nome né numero, o con l\'importo diverso, nessuna fattura', () => {
    expect(fatturaEmessaDelBonifico({ amount: 81, transaction_date: '2026-10-30', description: 'BON. SEPA ORD: BIANCHI LUCA INF:RI: Acquisto' }, fatture)).toBeNull()
    expect(fatturaEmessaDelBonifico({ amount: 82, transaction_date: '2026-10-30', description: 'BON. SEPA ORD: BECATTINI ALESSIA INF:RI: Pagamento fattura n.2' }, fatture)).toBeNull()
    expect(fatturaEmessaDelBonifico({ amount: -81, transaction_date: '2026-10-30', description: 'BONIFICO fattura n.2' }, fatture)).toBeNull()
  })
})

describe('note scritte dalla Prima Nota', () => {
  it('spiegazione per lo studio: scrive, legge, sostituisce e toglie', () => {
    const n1 = notaConSpiegazione('Ignorato manualmente', 'effetti ritirati, li ripaghiamo a gennaio')
    expect(n1).toBe('Ignorato manualmente | Per lo studio: effetti ritirati, li ripaghiamo a gennaio')
    expect(spiegazioneStudio(n1)).toBe('effetti ritirati, li ripaghiamo a gennaio')
    const n2 = notaConSpiegazione(n1, 'altro | testo')
    expect(spiegazioneStudio(n2)).toBe('altro / testo')
    expect(notaConSpiegazione(n2, '  ')).toBe('Ignorato manualmente')
    expect(notaConSpiegazione(null, '')).toBeNull()
  })
  it('negozio scelto a mano: va in testa e lo legge outletCodeFromNote', () => {
    const n = notaConNegozio('Per lo studio: x', 'vlm', 'scelto da Sabrina il 11/12/2026')
    expect(n).toBe('Outlet: VLM · scelto da Sabrina il 11/12/2026 | Per lo studio: x')
    expect(outletCodeFromNote(n)).toBe('VLM')
    const n2 = notaConNegozio(n, 'BRB', 'scelto da Sabrina il 12/12/2026')
    expect(outletCodeFromNote(n2)).toBe('BRB')
    expect(spiegazioneStudio(n2)).toBe('x')
    expect(notaConNegozio(n2, null, '')).toBe('Per lo studio: x')
  })
  it('negozio scelto a mano: il testo scritto dopo il codice non si perde', () => {
    const vecchia = 'Outlet: BRB · corrispettivi Barberino agosto 2026 | Ignorato manualmente'
    const n = notaConNegozio(vecchia, 'VLM', 'scelto da Sabrina il 11/12/2026')
    expect(n).toBe('Outlet: VLM · scelto da Sabrina il 11/12/2026 · corrispettivi Barberino agosto 2026 | Ignorato manualmente')
    const n2 = notaConNegozio(n, 'TRN', 'scelto da Lilian il 12/12/2026')
    expect(n2).toBe('Outlet: TRN · scelto da Lilian il 12/12/2026 · corrispettivi Barberino agosto 2026 | Ignorato manualmente')
    expect(notaConNegozio(n2, null, '')).toBe('corrispettivi Barberino agosto 2026 | Ignorato manualmente')
  })
})
