/**
 * Parser XML FatturaPA (SDI) — usa DOMParser nativo del browser
 * Supporta formato FatturaPA 1.2 (tracciato XML fatturazione elettronica italiana)
 * Estrae: cedente/prestatore, dati fattura, righe dettaglio, totali IVA
 */

export interface FatturaSupplier {
  ragione_sociale: string
  partita_iva: string | null
  codice_fiscale: string | null
  paese: string | null
  sede: {
    indirizzo: string | null
    cap: string | null
    comune: string | null
    provincia: string | null
    nazione: string
  }
  regime_fiscale: string | null
}

export interface FatturaLineItem {
  numero_linea: number
  descrizione: string | null
  quantita: number
  unita_misura: string | null
  prezzo_unitario: number
  prezzo_totale: number
  aliquota_iva: number
}

export interface FatturaVatSummary {
  aliquota: number
  imponibile: number
  imposta: number
  esigibilita: string | null
}

export interface FatturaPaymentDetail {
  modalita: string | null
  data_scadenza: string | null
  importo: number
  iban: string | null
  bic: string | null
}

export interface FatturaRitenuta {
  tipo: string | null
  importo: number
  aliquota: number
  causale_pagamento: string | null
}

export interface FatturaInvoice {
  tipo_documento: string | null
  tipo_label: string
  invoice_number: string | null
  invoice_date: string | null
  divisa: string
  supplier_name: string | null | undefined
  supplier_vat: string | null | undefined
  net_amount: number
  vat_amount: number
  gross_amount: number
  causale: string | null
  line_items: FatturaLineItem[]
  vat_summary: FatturaVatSummary[]
  payment_details: FatturaPaymentDetail[]
  ritenuta_acconto: FatturaRitenuta | null
  _raw: { tipo_documento: string | null; numero: string | null; data: string | null; importo_totale: number }
}

export function parseFatturaPA(xmlText: string): { invoices: FatturaInvoice[]; supplier: FatturaSupplier | null; errors: string[] } {
  const errors: string[] = [];

  // Parse XML
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');

  // Check for parse errors
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    return { invoices: [], supplier: null, errors: ['XML non valido: ' + (parseError.textContent ?? '').substring(0, 200)] };
  }

  // FatturaPA can have namespace prefixes — handle both prefixed and unprefixed
  const root = doc.documentElement;

  try {
    // ─── CEDENTE / PRESTATORE (Supplier) ─────────────────────
    const supplier = extractSupplier(root);

    // ─── BODY (can be multiple for lotto fatture) ────────────
    const bodies = findElements(root, 'FatturaElettronicaBody');
    if (bodies.length === 0) {
      errors.push('Nessun body fattura trovato nel file XML');
      return { invoices: [], supplier, errors };
    }

    const invoices: FatturaInvoice[] = [];
    for (const body of bodies) {
      try {
        const invoice = extractInvoice(body, supplier);
        invoices.push(invoice);
      } catch (err: unknown) {
        errors.push(`Errore parsing body fattura: ${(err as Error).message}`);
      }
    }

    return { invoices, supplier, errors };
  } catch (err: unknown) {
    errors.push(`Errore generico: ${(err as Error).message}`);
    return { invoices: [], supplier: null, errors };
  }
}

// ─── HELPER: trova elementi ignorando namespace ─────────────────

function findElements(parent: Element, localName: string): Element[] {
  // Try without namespace first
  let elements: HTMLCollectionOf<Element> | Element[] = parent.getElementsByTagName(localName);
  if (elements.length === 0) {
    // Try with common prefixes
    for (const prefix of ['p', 'ns2', 'ns3']) {
      elements = parent.getElementsByTagName(`${prefix}:${localName}`);
      if (elements.length > 0) break;
    }
  }
  // Fallback: search all elements by local name
  if (elements.length === 0) {
    elements = Array.from(parent.querySelectorAll('*')).filter(
      el => el.localName === localName || el.tagName.endsWith(':' + localName)
    );
    return elements;
  }
  return Array.from(elements);
}

function getText(parent: Element, localName: string): string | null {
  const elements = findElements(parent, localName);
  if (elements.length === 0) return null;
  // Return the text of the first element that's a direct or near descendant
  return elements[0]?.textContent?.trim() || null;
}

function getNestedText(parent: Element, path: string): string | null {
  let current: Element = parent;
  const parts = path.split('/');
  for (const part of parts.slice(0, -1)) {
    const found = findElements(current, part);
    if (found.length === 0) return null;
    current = found[0];
  }
  return getText(current, parts[parts.length - 1]);
}

// ─── EXTRACT SUPPLIER ───────────────────────────────────────────

function extractSupplier(root: Element): FatturaSupplier | null {
  const header = findElements(root, 'FatturaElettronicaHeader')[0];
  if (!header) return null;

  const cp = findElements(header, 'CedentePrestatore')[0];
  if (!cp) return null;

  const denominazione = getText(cp, 'Denominazione');
  const nome = getText(cp, 'Nome');
  const cognome = getText(cp, 'Cognome');
  const ragioneSociale = denominazione || [nome, cognome].filter(Boolean).join(' ');

  return {
    ragione_sociale: ragioneSociale,
    partita_iva: getNestedText(cp, 'DatiAnagrafici/IdFiscaleIVA/IdCodice')
      || getText(cp, 'IdCodice'),
    codice_fiscale: getText(cp, 'CodiceFiscale'),
    paese: getNestedText(cp, 'DatiAnagrafici/IdFiscaleIVA/IdPaese') || 'IT',
    sede: {
      indirizzo: getText(cp, 'Indirizzo'),
      cap: getText(cp, 'CAP'),
      comune: getText(cp, 'Comune'),
      provincia: getText(cp, 'Provincia'),
      nazione: getText(cp, 'Nazione') || 'IT',
    },
    regime_fiscale: getText(cp, 'RegimeFiscale'),
  };
}

// ─── EXTRACT SINGLE INVOICE ─────────────────────────────────────

function extractInvoice(body: Element, supplier: FatturaSupplier | null): FatturaInvoice {
  // DatiGenerali → DatiGeneraliDocumento
  const datiGen = findElements(body, 'DatiGeneraliDocumento')[0];

  const tipoDoc = getText(datiGen, 'TipoDocumento'); // TD01=fattura, TD04=nota credito, etc.
  const numero = getText(datiGen, 'Numero');
  const data = getText(datiGen, 'Data'); // YYYY-MM-DD
  const divisa = getText(datiGen, 'Divisa') || 'EUR';
  const importoTotale = parseFloat(getText(datiGen, 'ImportoTotaleDocumento') || '0');
  const causale = getText(datiGen, 'Causale');

  // Ritenuta d'acconto
  const ritenuta = findElements(datiGen, 'DatiRitenuta')[0];
  let ritenutaAcconto: FatturaRitenuta | null = null;
  if (ritenuta) {
    ritenutaAcconto = {
      tipo: getText(ritenuta, 'TipoRitenuta'),
      importo: parseFloat(getText(ritenuta, 'ImportoRitenuta') || '0'),
      aliquota: parseFloat(getText(ritenuta, 'AliquotaRitenuta') || '0'),
      causale_pagamento: getText(ritenuta, 'CausalePagamento'),
    };
  }

  // DatiBeniServizi → DettaglioLinee
  const linee = findElements(body, 'DettaglioLinee');
  const lineItems = linee.map(linea => ({
    numero_linea: parseInt(getText(linea, 'NumeroLinea') || '0', 10),
    descrizione: getText(linea, 'Descrizione'),
    quantita: parseFloat(getText(linea, 'Quantita') || '1'),
    unita_misura: getText(linea, 'UnitaMisura'),
    prezzo_unitario: parseFloat(getText(linea, 'PrezzoUnitario') || '0'),
    prezzo_totale: parseFloat(getText(linea, 'PrezzoTotale') || '0'),
    aliquota_iva: parseFloat(getText(linea, 'AliquotaIVA') || '0'),
  }));

  // DatiRiepilogo (IVA summary)
  const riepiloghi = findElements(body, 'DatiRiepilogo');
  const vatSummary = riepiloghi.map(r => ({
    aliquota: parseFloat(getText(r, 'AliquotaIVA') || '0'),
    imponibile: parseFloat(getText(r, 'ImponibileImporto') || '0'),
    imposta: parseFloat(getText(r, 'Imposta') || '0'),
    esigibilita: getText(r, 'EsigibilitaIVA'),
  }));

  // Calcola totali
  const netAmount = vatSummary.reduce((sum, v) => sum + v.imponibile, 0);
  const vatAmount = vatSummary.reduce((sum, v) => sum + v.imposta, 0);
  const grossAmount = importoTotale || (netAmount + vatAmount);

  // DatiPagamento
  const pagamenti = findElements(body, 'DettaglioPagamento');
  const paymentDetails = pagamenti.map(p => ({
    modalita: getText(p, 'ModalitaPagamento'), // MP01=contanti, MP02=assegno, MP05=bonifico, etc.
    data_scadenza: getText(p, 'DataScadenzaPagamento'),
    importo: parseFloat(getText(p, 'ImportoPagamento') || '0'),
    iban: getText(p, 'IBAN'),
    bic: getText(p, 'BIC'),
  }));

  return {
    // Identificativi
    tipo_documento: tipoDoc,
    tipo_label: (tipoDoc && TIPO_DOCUMENTO_MAP[tipoDoc]) || tipoDoc || '',
    invoice_number: numero,
    invoice_date: data,
    divisa,

    // Fornitore
    supplier_name: supplier?.ragione_sociale,
    supplier_vat: supplier?.partita_iva,

    // Importi
    net_amount: Math.round(netAmount * 100) / 100,
    vat_amount: Math.round(vatAmount * 100) / 100,
    gross_amount: Math.round(grossAmount * 100) / 100,

    // Dettagli
    causale,
    line_items: lineItems,
    vat_summary: vatSummary,
    payment_details: paymentDetails,
    ritenuta_acconto: ritenutaAcconto,

    // Raw per debug
    _raw: {
      tipo_documento: tipoDoc,
      numero,
      data,
      importo_totale: importoTotale,
    },
  };
}

// ─── TIPO DOCUMENTO MAP ─────────────────────────────────────────

const TIPO_DOCUMENTO_MAP: Record<string, string> = {
  'TD01': 'Fattura',
  'TD02': 'Acconto/Anticipo su fattura',
  'TD03': 'Acconto/Anticipo su parcella',
  'TD04': 'Nota di Credito',
  'TD05': 'Nota di Debito',
  'TD06': 'Parcella',
  'TD16': 'Integrazione fattura reverse charge interno',
  'TD17': 'Integrazione/autofattura acquisto servizi estero',
  'TD18': 'Integrazione acquisto beni intracomunitari',
  'TD19': 'Integrazione/autofattura acquisto beni art.17 c.2 DPR 633/72',
  'TD20': 'Autofattura per regolarizzazione',
  'TD21': 'Autofattura per splafonamento',
  'TD22': 'Estrazione beni da deposito IVA',
  'TD23': 'Estrazione beni da deposito IVA con versamento IVA',
  'TD24': 'Fattura differita art.21 c.4 lett. a',
  'TD25': 'Fattura differita art.21 c.4 terzo periodo lett. b',
  'TD26': 'Cessione di beni ammortizzabili e passaggi interni',
  'TD27': 'Fattura autoconsumo/cessioni gratuite senza rivalsa',
};

// ─── MODALITA PAGAMENTO MAP ─────────────────────────────────────

// Label leggibili per UI
export const MODALITA_PAGAMENTO_MAP: Record<string, string> = {
  'MP01': 'Contanti',
  'MP02': 'Assegno',
  'MP03': 'Assegno circolare',
  'MP04': 'Contanti presso Tesoreria',
  'MP05': 'Bonifico',
  'MP06': 'Vaglia cambiario',
  'MP07': 'Bollettino bancario',
  'MP08': 'Carta di pagamento',
  'MP09': 'RID',
  'MP10': 'RID utenze',
  'MP11': 'RID veloce',
  'MP12': 'RIBA',
  'MP13': 'MAV',
  'MP14': 'Quietanza erario',
  'MP15': 'Giroconto su conti di contabilità speciale',
  'MP16': 'Domiciliazione bancaria',
  'MP17': 'Domiciliazione postale',
  'MP18': 'Bollettino di c/c postale',
  'MP19': 'SEPA Direct Debit',
  'MP20': 'SEPA Direct Debit CORE',
  'MP21': 'SEPA Direct Debit B2B',
  'MP22': 'Trattenuta su somme già riscosse',
  'MP23': 'PagoPA',
};

// Mapping da codice SDI → valore enum DB v2 (payment_method)
// L'enum nel DB è dettagliato: bonifico_ordinario, riba_30, sdd_core, ecc.
// Per RIBA il default è riba_30 (la scadenza specifica va dedotta dal CondizioniPagamento)
export const MODALITA_TO_DB_ENUM: Record<string, string> = {
  'MP01': 'contanti',
  'MP02': 'assegno',
  'MP03': 'assegno',           // assegno circolare
  'MP04': 'contanti',          // contanti presso Tesoreria
  'MP05': 'bonifico_ordinario',
  'MP06': 'altro',             // vaglia cambiario
  'MP07': 'bollettino_postale',
  'MP08': 'carta_credito',
  'MP09': 'rid',
  'MP10': 'rid',               // RID utenze
  'MP11': 'rid',               // RID veloce
  'MP12': 'riba_30',           // RIBA — default 30gg
  'MP13': 'mav',
  'MP14': 'altro',             // quietanza erario
  'MP15': 'altro',             // giroconto
  'MP16': 'sdd_core',          // domiciliazione bancaria → SDD Core
  'MP17': 'bollettino_postale',
  'MP18': 'bollettino_postale',
  'MP19': 'sdd_core',          // SEPA Direct Debit
  'MP20': 'sdd_core',          // SEPA DD CORE
  'MP21': 'sdd_b2b',           // SEPA DD B2B
  'MP22': 'carta_credito',     // somma già riscossa dal fornitore: pagata al banco con la carta (migration 541)
  'MP23': 'altro',             // PagoPA
};

// ─── TRANSFORM TO DB RECORDS ────────────────────────────────────

/**
 * Trasforma fatture parsate in record per electronic_invoices + suppliers + payables
 * @param {Object[]} invoices - output di parseFatturaPA
 * @param {Object} context - { company_id, import_batch_id }
 * @returns {{ invoiceRecords: Object[], supplierRecord: Object|null, payableRecords: Object[] }}
 */
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Scompone il totale documento di una fattura in DOVUTO AL FORNITORE e RITENUTA
 * D'ACCONTO. Con ritenuta (RT01/RT02...) il fornitore incassa il totale meno la
 * ritenuta; la ritenuta la versa l'azienda all'Erario (F24). Senza ritenuta il
 * dovuto coincide con il totale documento. Valori sempre positivi (il segno NC
 * lo mette il chiamante).
 */
export function splitWithholding(inv: Pick<FatturaInvoice, 'gross_amount' | 'ritenuta_acconto'>): { docTotal: number; dueTotal: number; ritenuta: number } {
  const docTotal = Math.abs(inv.gross_amount || 0);
  const raw = Math.max(0, inv.ritenuta_acconto?.importo || 0);
  const ritenuta = raw > docTotal ? 0 : round2(raw);
  return { docTotal, dueTotal: round2(docTotal - ritenuta), ritenuta };
}

export function transformInvoiceToRecords(
  invoices: FatturaInvoice[],
  supplier: FatturaSupplier | null,
  context: { company_id: string; import_batch_id?: string | null; raw_xml?: string | null }
): { invoiceRecords: Record<string, unknown>[]; supplierRecord: Record<string, unknown> | null; payableRecords: Record<string, unknown>[] } {
  const { company_id, import_batch_id, raw_xml } = context;

  // Extract IBAN from first payment detail that has one
  const firstIban = invoices
    .flatMap(inv => inv.payment_details || [])
    .map(pd => pd.iban)
    .find(iban => iban && iban.trim().length > 0) || null;

  // Build supplier record for auto-creation
  // NOTA: il DB ha sia vat_number che partita_iva; usiamo entrambi per compatibilità
  const supplierRecord = supplier ? {
    company_id,
    name: supplier.ragione_sociale,
    ragione_sociale: supplier.ragione_sociale,
    vat_number: supplier.partita_iva,
    partita_iva: supplier.partita_iva,
    codice_fiscale: supplier.codice_fiscale,
    fiscal_code: supplier.codice_fiscale,
    // Address
    indirizzo: supplier.sede?.indirizzo,
    cap: supplier.sede?.cap,
    comune: supplier.sede?.comune,
    provincia: supplier.sede?.provincia,
    // IBAN from payment details (if present in XML)
    iban: firstIban,
    source: 'xml_sdi',
  } : null;

  const invoiceRecords = invoices.map(inv => ({
    company_id,
    import_batch_id,
    invoice_number: inv.invoice_number,
    invoice_date: inv.invoice_date,
    supplier_name: inv.supplier_name,
    supplier_vat: inv.supplier_vat,
    net_amount: inv.net_amount,
    vat_amount: inv.vat_amount,
    gross_amount: inv.gross_amount,
    // Ritenuta d'acconto dichiarata nel documento (professionisti): resta a
    // parte, il totale documento (gross_amount) non cambia.
    withholding_amount: Math.max(0, inv.ritenuta_acconto?.importo || 0),
    description: inv.causale || inv.line_items.map(l => l.descrizione).filter(Boolean).join('; '),
    source: 'xml_sdi',
    is_reconciled: false,
    // Salva l'XML originale per visualizzazione formattata
    xml_content: raw_xml || null,
  }));

  // Metodi che implicano pagamento già avvenuto (al momento dell'acquisto)
  const ALREADY_PAID_METHODS = new Set([
    'contanti', 'carta_credito', 'carta_debito',
  ]);

  // Create payable records from payment details
  const payableRecords: Record<string, unknown>[] = [];
  invoices.forEach((inv) => {
    // FIX note di credito (TD04 - segnalazione Lilian 04/06/2026): una nota di
    // credito riduce il debito verso il fornitore. Va registrata con importo di
    // segno OPPOSTO (negativo) e status 'nota_credito', così da finire in DARE
    // nella scheda fornitore e diminuire il totale da pagare. Senza questo una NC
    // veniva importata come una normale fattura 'da_pagare' positiva.
    const isNotaCredito = inv.tipo_documento === 'TD04';
    const ncSign = isNotaCredito ? -1 : 1;
    // RITENUTA D'ACCONTO (professionisti): la scadenza nasce al NETTO, cioe'
    // per il DOVUTO AL FORNITORE (= cio' che esce dalla banca). La ritenuta va
    // in withholding_amount e si versa all'Erario con F24. Totale documento
    // della rata = gross_amount + withholding_amount. Stessa regola dei trigger
    // DB (migration 170).
    const { docTotal, dueTotal, ritenuta } = splitWithholding(inv);
    if (inv.payment_details.length > 0) {
      const sumPd = inv.payment_details.reduce((s, pd) => s + Math.abs(pd.importo || 0), 0);
      const tol = Math.max(0.05, docTotal * 0.001);
      // Rate espresse al LORDO (somma = totale documento) con ritenuta: vanno
      // riproporzionate sul netto dovuto. Se la somma e' gia' il netto (standard
      // SDI, es. <ImportoPagamento>) si usano cosi' come sono.
      const scaleToNet = ritenuta > 0 && sumPd > 0 && Math.abs(sumPd - docTotal) <= tol && Math.abs(sumPd - dueTotal) > tol;
      inv.payment_details.forEach((pd, idx) => {
        const modKey = pd.modalita ?? '';
        const dbEnum = MODALITA_TO_DB_ENUM[modKey] || 'altro';
        const label = MODALITA_PAGAMENTO_MAP[modKey] || modKey;
        const rawAmt = Math.abs(pd.importo || dueTotal);
        const dueAmt = scaleToNet && docTotal ? round2(rawAmt * dueTotal / docTotal) : rawAmt;
        const whShare = ritenuta > 0 && dueTotal > 0 ? round2(ritenuta * dueAmt / dueTotal) : 0;
        const grossAmt = ncSign * dueAmt;
        // Quota imponibile/IVA proporzionale al TOTALE DOCUMENTO della riga
        // (dovuto + ritenuta), cosi' le rate e le NC mantengono il segno giusto.
        const ratio = docTotal ? (ncSign * (dueAmt + whShare) / docTotal) : ncSign;
        const isAlreadyPaid = !isNotaCredito && ALREADY_PAID_METHODS.has(dbEnum);
        payableRecords.push({
          company_id,
          invoice_number: inv.invoice_number,
          invoice_date: inv.invoice_date,
          supplier_name: inv.supplier_name,
          supplier_vat: inv.supplier_vat,
          net_amount: Math.round(inv.net_amount * ratio * 100) / 100,
          vat_amount: Math.round(inv.vat_amount * ratio * 100) / 100,
          gross_amount: grossAmt,
          withholding_amount: ncSign * whShare,
          amount_paid: isNotaCredito ? 0 : (isAlreadyPaid ? grossAmt : 0),
          amount_remaining: isNotaCredito ? grossAmt : (isAlreadyPaid ? 0 : grossAmt),
          due_date: pd.data_scadenza || inv.invoice_date,
          payment_date: isAlreadyPaid ? inv.invoice_date : null,
          payment_method: dbEnum,
          payment_method_code: pd.modalita,       // codice SDI originale (MP05, MP12, ecc.)
          payment_method_label: label,             // etichetta leggibile
          iban: pd.iban,
          status: isNotaCredito ? 'nota_credito' : (isAlreadyPaid ? 'pagato' : 'da_pagare'),
          // Se ci sono più rate, indica il numero rata
          ...(inv.payment_details.length > 1 ? { installment_number: idx + 1, installment_total: inv.payment_details.length } : {}),
        });
      });
    } else {
      // No payment details: create single payable — default bonifico_ordinario
      payableRecords.push({
        company_id,
        invoice_number: inv.invoice_number,
        invoice_date: inv.invoice_date,
        supplier_name: inv.supplier_name,
        supplier_vat: inv.supplier_vat,
        net_amount: ncSign * inv.net_amount,
        vat_amount: ncSign * inv.vat_amount,
        gross_amount: ncSign * dueTotal,
        withholding_amount: ncSign * ritenuta,
        amount_remaining: ncSign * dueTotal,
        due_date: inv.invoice_date,
        payment_method: 'bonifico_ordinario',
        status: isNotaCredito ? 'nota_credito' : 'da_pagare',
      });
    }
  });

  return { invoiceRecords, supplierRecord, payableRecords };
}
