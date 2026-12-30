import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useToast } from '../components/Toast';
import { creditNoteResidual } from '../lib/payableOpenAmount';
import { etichettaCompensazione, quoteCompensate, type QuotaCompensata } from '../lib/compensazioneNc';
import { distribuisciNoteCredito, noteDaLegare, type RigaDaPagare, type UsoNota } from '../lib/noteCreditoRiporto';
import {
  Calendar, TrendingUp, TrendingDown, Filter, AlertCircle, Clock,
  DollarSign, BarChart3, Eye, EyeOff, ChevronDown, CheckCircle2,
  AlertTriangle, Clock3, Plus, Edit2, Trash2, Save, X, Download, Link2,
  CheckSquare, Square, Settings, Send, Ban, Wallet, Repeat,
  ChevronRight, ChevronLeft, Landmark, Building2, Search, RefreshCw,
  List, CalendarDays, Receipt, Loader2, RotateCcw
} from 'lucide-react';
import CostiRicorrenti from '../components/CostiRicorrenti';
import ExportMenu from '../components/ExportMenu';
import SortableTh from '../components/ui/SortableTh';
import InvoiceViewer from '../components/InvoiceViewer';
import { UiTooltip } from '../components/Tooltip';
import { useTableSort } from '../hooks/useTableSort';
import {
  BarChart, Bar, PieChart, Pie, Cell, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { GlassTooltip, AXIS_STYLE, GRID_STYLE } from '../components/ChartTheme';
import { supabase } from '../lib/supabase';
import { todayYMD } from '../lib/dateLocal';
import { fetchCommittedByAccount, type CommittedByAccount } from '../lib/committedBalance';
import { componiBonifici, testoMailDistinta, type Bonifico, type RigaDistinta } from '../lib/distintaBonifici';
import { controllaRimborso, emailRimborso, normalizzaIban, totaleRimborso, type DatiRimborso, type RigaRimborso } from '../lib/distintaRimborso';
import { useAuth } from '../hooks/useAuth';
import RibaDistintaModal from '../components/RibaDistintaModal';
import { eCategoriaFiscale, righeFiscali } from '../lib/scadenzeFiscali';
import RibaCreditNotesModal from '../components/RibaCreditNotesModal';
// Spezzatura (ondata 9): helper/config, UI condivisa e modali dello Scadenzario
// vivono in src/pages/scadenzario/ — estrazione senza cambi funzionali.
import {
  type ScadenzarioSection, VALID_SCADENZARIO_SECTIONS,
  calculatePayableStatus, fmt, fmtDate,
  statusConfig, paymentMethodLabels, paymentGroups, toDbPaymentMethod,
  ESTIMATE_HORIZON_MONTHS, ESTIMATE_MATCH_TOLERANCE_PCT, ESTIMATE_MATCH_TOLERANCE_ABS,
  RECURRENCE_STEP_MONTHS, normSupplier, categorizeIncome,
  documentTypeLabel, notaDistintaNC, motivoAnnullamento,
  isRibaMethod, RIBA_PROVVISORIE_FILTER, provisionalRatesByInvoice, provisionalSiblingsOf,
} from './scadenzario/helpers';
import { StatusPill, Modal } from './scadenzario/SharedUI';
import { EditScheduleModal, InvoiceModal, SupplierModal, type InvoiceFormState } from './scadenzario/modals';
import { SituazioneTab } from './scadenzario/SituazioneTab';
import { ScadenzeCharts } from './scadenzario/ScadenzeCharts';
import { BulkPaymentBar } from './scadenzario/BulkPaymentBar';
import { SupplierDetailModal } from './scadenzario/SupplierDetailModal';
import { CategoryManagerModal, type SupLite } from './scadenzario/CategoryManagerModal';
import { useCompanyLabels } from '../hooks/useCompanyLabels';
import { useConferma } from '../components/ui/Conferma'
import { usePagaScadenzaFiscale, type ScadenzaFiscaleDaPagare } from '../components/PagaScadenzaFiscale'
import { nomeConto, type ContoConSigla } from '../lib/nomeConto'

// Categorie di nominativo che identificano una scadenza FISCALE/INTERNA creata da
// "Aggiungi scadenza" (il "tipo" scelto nel modale: Fiscale / Interno). Un payable
// con questa categoria vive nella tabella payables ma va mostrato sotto il filtro
// "Fiscali / Interni", non tra i Fornitori. Allineato a supplierTypeOptions in
// scadenzario/modals.tsx.
const FISCAL_INTERNAL_CATEGORIES = new Set(['fiscale', 'interno']);

// Main component
const ScadenzarioSmart = () => {
  // conferme dentro il gestionale, non del browser (Patrizio, 26/11/2026)
  const { conferma } = useConferma()
  const { toast } = useToast();
  const pdvLabels = useCompanyLabels();
  const { profile } = useAuth();
  const COMPANY_ID = profile?.company_id;

  // Leggi parametri URL per pre-filtrare (da Scheda Contabile o Fornitori)
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlSupplier = urlParams.get('supplier');
  const urlSearch = urlParams.get('search');

  type SupplierEmbed = { name?: string | null; ragione_sociale?: string | null; category?: string | null }
  type AnyRow = {
    id?: string
    invoice_number?: string | null
    invoice_date?: string | null
    due_date?: string | null
    original_due_date?: string | null
    gross_amount?: number | null
    amount_paid?: number | null
    amount_remaining?: number | null
    status?: string | null
    payment_method?: string | null
    payment_date?: string | null
    payment_bank_account_id?: string | null
    payment_bank_name?: string | null
    outlet_id?: string | null
    outlet_name?: string | null
    cost_center?: string | null
    notes?: string | null
    days_to_due?: number | null
    urgency?: string | null
    priority?: string | number | null
    supplier_id?: string | null
    supplier_iban?: string | null
    supplier_vat?: string | null
    suppliers?: SupplierEmbed | null
    last_action_type?: string | null
    last_action_note?: string | null
    last_action_date?: string | null
    last_action_by?: string | null
    // Realtà del pagamento (dalla vista v_payables_operative, migration 143)
    payment_source?: string | null           // 'movimento' | 'manuale' | 'storico' | null
    payment_real_bank_name?: string | null   // banca reale del movimento riconciliato
    payment_movement_date?: string | null    // data del movimento bancario reale
    payment_movement_amount?: number | null
    payment_movement_description?: string | null
    payment_planned_bank_name?: string | null // banca "prevista" (solo etichetta)
    bank_transaction_id?: string | null
    closed_manually?: boolean | null
    manual_close_reason?: string | null
    compensazione?: string | null            // etichetta se l'ha chiusa una nota di credito, non una persona
    cash_movement_id?: string | null
    cost_category_id?: string | null
    verified?: boolean | null
    transaction_date?: string | null
    description?: string | null
    amount?: number | null
    bank_account_id?: string | null
    bank_accounts?: { bank_name?: string | null; account_name?: string | null } | null
    name?: string | null
    bank_name?: string | null
    account_name?: string | null
    current_balance?: number | null
    company_id?: string | null
    is_active?: boolean | null
    is_deleted?: boolean | null
    fiscal_code?: string | null
    vat_number?: string | null
    iban?: string | null
    macro_group?: string | null
    sort_order?: number | null
    // Disposizione (distinta) — derivati in fetchData:
    // - disposizione_amount_pending: quota già disposta in distinta e NON ancora
    //   riscontrata in banca (acconto/saldo "in sospeso").
    // - residuo_aperto: parte della fattura ANCORA da disporre (= residuo − quota
    //   in sospeso). Con un acconto parziale resta > 0 e la fattura va mostrata
    //   fra le APERTE con questo importo.
    // - is_partial_distinta: true se c'è una disposizione parziale (acconto) con
    //   residuo ancora aperto. Guida la classificazione (non nasconderla) e il badge.
    // - disposizione_amount_gross: LORDO disposto (netti in distinta + NC collegate),
    //   null se la fattura non ha nessuna disposizione. Serve a ricalcolare i due
    //   campi sopra dopo un aggiornamento locale di amount_paid/amount_remaining
    //   (chiusura a mano, riapertura) senza rileggere tutta la pagina.
    disposizione_amount_pending?: number | null
    disposizione_amount_gross?: number | null
    residuo_aperto?: number | null
    is_partial_distinta?: boolean | null
    // Ritenuta d'acconto della rata (professionisti): gross_amount e' gia' il
    // DOVUTO al netto; totale documento = gross_amount + withholding_amount.
    withholding_amount?: number | null
    [key: string]: unknown
  }
  // section persistita in URL come ?section=… (default 'scadenze')
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get('section');
  const section: ScadenzarioSection = VALID_SCADENZARIO_SECTIONS.includes(sectionParam as ScadenzarioSection)
    ? (sectionParam as ScadenzarioSection)
    : 'scadenze';
  const setSection = (next: ScadenzarioSection) => {
    const params = new URLSearchParams(searchParams);
    params.set('section', next);
    setSearchParams(params);
  };
  const [loading, setLoading] = useState(true);
  const [payables, setPayables] = useState<AnyRow[]>([]);
  // NC già impegnate in una distinta (link 'pending'): escluse dalle opzioni di
  // compensazione così non si scalano due volte (acconto + residuo stessa fattura).
  const [pendingLinkedNcIds, setPendingLinkedNcIds] = useState<Set<string>>(new Set());
  const [fiscalDeadlines, setFiscalDeadlines] = useState<AnyRow[]>([]);
  // Fiscali caricate almeno una volta (anche se zero): il ripristino della bozza
  // aspetta questo flag così le scadenze fiscali selezionate NON vengono scartate.
  const [fiscalLoaded, setFiscalLoaded] = useState(false);
  // Asse TIPO unificato (sostituisce sourceFilter + i sotto-tab Sibill).
  // '' = tutte le scadenze (default) | 'fornitori' | 'fiscali' | 'incassi'.
  // 'incassi' commuta sulla tabella dedicata dei movimenti in entrata.
  const [typeFilter, setTypeFilter] = useState(''); // '' | 'fornitori' | 'fiscali' | 'incassi'
  // Layout della lista scadenze: 'mese' (default, sezioni collassabili con
  // subtotale) | 'lista' (lista piatta).
  const [listLayout, setListLayout] = useState('mese'); // 'mese' | 'lista'
  // Mesi collassati nella vista raggruppata (chiave 'YYYY-MM').
  const [collapsedMonths, setCollapsedMonths] = useState<Set<string>>(new Set());
  // Mesi collassati nella vista INCASSI (set separato: collassare un mese nei
  // pagamenti non deve influenzare gli incassi e viceversa).
  const [collapsedIncomeMonths, setCollapsedIncomeMonths] = useState<Set<string>>(new Set());

  // Tab Incassi: i VERI incassi sono i movimenti in entrata dagli estratti
  // conto (bank_transactions.amount > 0), NON le payables pagate. La tabella
  // payables mostrava '0,00 €' di totale perche' i payables pagati sono
  // spese saldate, non incassi.
  const [bankIncomes, setBankIncomes] = useState<AnyRow[]>([]);
  const [bankIncomesLoading, setBankIncomesLoading] = useState(false);
  // Filtro banca dedicato agli Incassi (i filtri pagamenti non si applicano ai
  // movimenti bancari in entrata). Reso nella barra unificata come chip.
  const [incomeBankFilter, setIncomeBankFilter] = useState('all');
  const [suppliers, setSuppliers] = useState<AnyRow[]>([]);
  const [bankAccounts, setBankAccounts] = useState<AnyRow[]>([]);
  // Impegni "in distinta" già disposti ma non ancora pagati, per conto: servono a
  // partire dal SALDO PREVISIONALE (reale − impegni) invece che dal saldo pieno,
  // così i saldi mostrati mentre si crea una nuova distinta non ignorano le
  // distinte precedenti. Non tocca il saldo reale (vedi lib/committedBalance).
  const [committedByAccount, setCommittedByAccount] = useState<CommittedByAccount>({});
  const [cashPosition, setCashPosition] = useState(0);

  const [viewMode, setViewMode] = useState('timeline');
  const [scadViewMode, setScadViewMode] = useState('lista'); // 'lista' | 'calendario'
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<any>(null);
  const [selectedOutlet, setSelectedOutlet] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [searchTerm, setSearchTerm] = useState(urlSearch || '');
  const [isSaving, setIsSaving] = useState(false);

  // PlanEntry: piano di pagamento per singola fattura selezionata in distinta.
  //  - type: 'saldo' | 'parziale' (toggle in assegnazione banca)
  //  - baseAmount: importo lordo previsto PRIMA delle NC (residuo per saldo, acconto per parziale)
  //  - amount: importo NETTO effettivo del bonifico = baseAmount − Σ|NC compensate| (è quello che
  //    incide su saldi banca e distinta)
  //  - ncIds: id dei payables nota-di-credito (stesso fornitore) compensati su questa fattura
  //  - ncUsi / ncUscito: calcolati da `distribuisciNoteCredito` (src/lib/noteCreditoRiporto.ts),
  //    mai scritti a mano. ncUsi = credito delle note che si scala DAVVERO su questa fattura
  //    (anche quello arrivato da una nota spuntata su un'altra fattura dello stesso fornitore);
  //    ncUscito = credito delle note spuntate qui che non ci stava ed è passato alle altre;
  //    ncAvanzo = credito del fornitore che non trova posto nella selezione e resta sulla nota.
  type PlanEntry = {
    bankId: string; type: string; amount: number; note: string; baseAmount?: number; ncIds?: string[]
    ncUsi?: UsoNota[]; ncUscito?: number; ncAvanzo?: number
  }
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [paymentPlan, setPaymentPlanRaw] = useState<Record<string, PlanEntry>>({});
  // Ogni modifica del piano ripassa dalla regola delle note di credito: una nota più
  // grande della fattura non azzera il bonifico perdendo il credito, lo passa alle
  // altre fatture dello stesso fornitore (Patrizio, 16/12/2026, GGZ a Zago).
  // Chiave del fornitore per il riporto delle note: P.IVA, poi supplier_id (PAYMENT_PLAN_NOTES).
  const chiaveFornitore = (payable: AnyRow): string => {
    const svat = payable.supplier_vat ? String(payable.supplier_vat) : '';
    const sid = payable.supplier_id ? String(payable.supplier_id) : '';
    return svat ? `v:${svat}` : sid ? `i:${sid}` : `r:${String(payable.id || '')}`;
  };
  const ridistribuisciNote = (plan: Record<string, PlanEntry>): Record<string, PlanEntry> => {
    const righe: RigaDaPagare[] = [];
    for (const [id, entry] of Object.entries(plan)) {
      const payable = payables.find(p => p.id === id);
      if (!payable || payable._isFiscal) continue;
      righe.push({
        id,
        fornitore: chiaveFornitore(payable),
        ordine: `${payable.due_date || ''}|${payable.invoice_date || ''}|${payable.invoice_number || ''}`,
        base: Number(entry.baseAmount ?? entry.amount) || 0,
        note: (entry.ncIds || []).map(nid => {
          const nc = payables.find(x => x.id === nid);
          return { id: nid, credito: nc ? creditNoteResidual(nc) : 0 };
        }),
        ricevePortati: entry.type === 'saldo',
      });
    }
    if (righe.length === 0) return plan;
    const esito = distribuisciNoteCredito(righe);
    const out: Record<string, PlanEntry> = { ...plan };
    for (const r of righe) {
      const e = esito.righe[r.id];
      if (!e) continue;
      out[r.id] = { ...plan[r.id], amount: e.netto, ncUsi: e.usi, ncUscito: e.creditoUscito, ncAvanzo: esito.avanzo[r.fornitore] || 0 };
    }
    return out;
  };
  const setPaymentPlan = (next: Record<string, PlanEntry> | ((prev: Record<string, PlanEntry>) => Record<string, PlanEntry>)) => {
    setPaymentPlanRaw(prev => ridistribuisciNote(typeof next === 'function' ? next(prev) : next));
  };
  const [emailRecipients, setEmailRecipients] = useState('');
  // Destinatari come sono salvati in companies.settings: Annulla nel modale torna qui.
  const [savedEmailRecipients, setSavedEmailRecipients] = useState('');
  const [showEmailConfig, setShowEmailConfig] = useState(false);
  // Conferma custom (vietati confirm/alert/prompt nativi)
  const [confirmDialog, setConfirmDialog] = useState<{ message: string; resolve: (v: boolean) => void } | null>(null);
  const askConfirm = useCallback((message: string) => new Promise<boolean>((resolve) => setConfirmDialog({ message, resolve })), []);
  type ConfirmPayment = { fornitore: string; fattura: string; importo: number; bankId: string; banca: string; iban: string; ibanBeneficiario: string; pivaBeneficiario: string; tipo: string; metodo: string; note: string }
  type ConfirmBank = { bankId: string; bankName: string; iban: string; saldoIniziale: number; totalePagamenti: number; pagamenti: ConfirmPayment[]; saldoFinale?: number; bonifici: Bonifico[] }
  // Item grezzo da salvare in distinta SOLO alla conferma esplicita (no side-effect).
  // ncIds: note di credito compensate su questa fattura — alla conferma vengono chiuse in AVERE.
  // bonificoN / causale: il bonifico della distinta che paga questa riga (distinta a bonifici, 17/12/2026).
  type DistintaItem = { payableId: string; bankId: string; amount: number; status: string; note: string; ncIds?: string[]; ncUsi?: UsoNota[]; isFiscal?: boolean; bonificoN?: number; causale?: string }

  // Etichetta del tipo di scadenza fiscale (allineata a Scadenze Fiscali): serve a
  // riconoscere a colpo d'occhio cosa e' una riga da 33 mila (ritenute? IVA? IRAP?)
  // senza dover leggere un titolo troncato.
  const FISCAL_TYPE_LABELS: Record<string, string> = {
    f24: 'F24', iva_periodica: 'IVA', iva_annuale: 'IVA annuale', inps: 'INPS', irpef: 'IRPEF', irap: 'IRAP', ires: 'IRES',
    ritenute_acconto: 'Ritenute', contributi_inail: 'INAIL', diritto_camerale: 'CCIAA', imu: 'IMU', tari: 'TARI', bollo_auto: 'Bollo',
  }
  const fiscalTypeLabel = (t: string | null | undefined) => FISCAL_TYPE_LABELS[t || ''] || (t ? t.replace(/_/g, ' ').toUpperCase() : 'Fiscale')
  type ConfirmResult = { results: ConfirmPayment[]; banks: ConfirmBank[]; totaleComplessivo: number; emailBody: string; emailSubject: string; items: DistintaItem[] } | null
  const [confirmResult, setConfirmResult] = useState<ConfirmResult>(null);
  // La distinta è stata effettivamente salvata? (gate per "Conferma distinta")
  const [distintaSaved, setDistintaSaved] = useState(false);
  // Chiusura anteprima con distinta NON confermata: chiede conferma invece di
  // perdere in silenzio il lavoro (l'email inviata non salva la distinta: serve
  // il passo 2 "Conferma distinta"). Evita la trappola del toast verde d'invio.
  const [confirmDiscardDistinta, setConfirmDiscardDistinta] = useState(false);
  // GATE EMAIL: "Conferma distinta" si sblocca SOLO dopo che la mail è partita.
  //  - emailSent: invio server (Edge Function Resend) andato a buon fine → verificabile.
  //  - emailManualConfirmed: via di fuga se il server non è disponibile (l'operatrice
  //    ha inviato a mano da Gmail e lo dichiara con la spunta).
  const [emailSent, setEmailSent] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailManualConfirmed, setEmailManualConfirmed] = useState(false);
  // DISTINTA DI RIMBORSO (migration 390): fatture intestate all'azienda ma pagate di
  // tasca propria da una persona. Un solo bonifico a lei chiude tutte le fatture della
  // distinta, anche di fornitori diversi. Il nome serve sempre (è quello che l'aggancio
  // cerca nella causale); l'IBAN è facoltativo, lo ha già chi esegue il bonifico.
  const [rimborso, setRimborso] = useState<{ attivo: boolean } & DatiRimborso>({ attivo: false, nome: '', iban: '' });
  // Persone già rimborsate in passato: il loro IBAN si ripropone da solo.
  const [rimborsiNoti, setRimborsiNoti] = useState<DatiRimborso[]>([]);
  const rimborsiNotiCaricati = useRef(false);
  // Modale "Rimuovi dalla distinta" (conferma)
  const [removeDistintaModal, setRemoveDistintaModal] = useState<{ payableId: string; invoiceNumber: string } | null>(null);
  const [selectedMethodGroup, setSelectedMethodGroup] = useState<any>(null);
  const [supplierDetail, setSupplierDetail] = useState<any>(null);
  const [viewingXml, setViewingXml] = useState<any>(null);
  const [categories, setCategories] = useState<AnyRow[]>([]);
  // Centri di costo (outlet + sede + spese da ripartire): servono al form
  // "Aggiungi scadenza" quando si imposta una periodicità (recurring_costs.cost_center).
  const [costCenters, setCostCenters] = useState<AnyRow[]>([]);
  // Costi ricorrenti attivi: sorgente delle SCADENZE-STIMA generate on-the-fly
  // (read-only; nessuna riga materializzata, nessuna migration).
  const [recurringCosts, setRecurringCosts] = useState<AnyRow[]>([]);
  const [categoryDropdownId, setCategoryDropdownId] = useState<any>(null);
  const [categorySearch, setCategorySearch] = useState('');
  // Pannello "Gestione categorie di costo" (crea/modifica cost_categories,
  // vede i fornitori collegati). Scrittura riservata a super_advisor (RLS).
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [statusDropdownId, setStatusDropdownId] = useState<any>(null);
  // Inline edit dell'importo: click su cella importo → input numerico
  const [inlineEditAmountId, setInlineEditAmountId] = useState<string | null>(null);
  const [inlineEditAmountValue, setInlineEditAmountValue] = useState<string>('');

  // Modal Rimanda scadenza (cambia due_date) — quick action +7/+15/+30 gg o data custom
  const [rinviaModal, setRinviaModal] = useState<{ open: boolean; scheduleId: string | null; currentDueDate: string | null; invoiceNumber: string | null }>(
    { open: false, scheduleId: null, currentDueDate: null, invoiceNumber: null }
  );
  const [rinviaCustomDate, setRinviaCustomDate] = useState<string>('');
  // Modale "Chiudi a mano" — chiusura contabile manuale con registrazione in partitario
  const [manualCloseModal, setManualCloseModal] = useState<{ open: boolean; payable: AnyRow | null }>({ open: false, payable: null });
  const [manualCloseDate, setManualCloseDate] = useState<string>('');
  const [manualCloseReason, setManualCloseReason] = useState<string>('');
  const [manualCloseAmount, setManualCloseAmount] = useState<string>(''); // importo da chiudere (totale o parziale)
  // Modale "Riapri" — riapertura di una scadenza chiusa per errore (a mano o
  // riconciliata male dal sistema). Riporta la fattura allo stato aperto e, se
  // era agganciata a un movimento bancario, lo libera per il riabbinamento.
  const [reopenModal, setReopenModal] = useState<{ open: boolean; payable: AnyRow | null }>({ open: false, payable: null });
  const [reopenReason, setReopenReason] = useState<string>('');
  // Modale "Compensa con nota di credito" — fattura ↔ NC dello stesso fornitore,
  // totale o PARZIALE, senza movimento bancario (RPC compensate_payable_with_credit_note,
  // migration 170). Si apre sia da una fattura (scegli la NC) sia da una NC (scegli la fattura).
  const [ncCompModal, setNcCompModal] = useState<{ open: boolean; source: AnyRow | null }>({ open: false, source: null });
  const [ncCompTargetId, setNcCompTargetId] = useState<string>('');
  const [ncCompAmount, setNcCompAmount] = useState<string>('');
  const [ncCompDate, setNcCompDate] = useState<string>('');
  const [ncCompReason, setNcCompReason] = useState<string>('');

  // Selection helpers
  // Banca di default alla selezione: se la fattura ha gia' un conto di pagamento
  // salvato lo riuso; altrimenti, se esiste UN SOLO conto attivo, preseleziono
  // quello. Con piu' conti resta vuoto (l'utente deve scegliere).
  const defaultBankIdFor = (payable: AnyRow): string => {
    const stored = payable.payment_bank_account_id ? String(payable.payment_bank_account_id) : '';
    if (stored && bankAccounts.some(b => String(b.id) === stored)) return stored;
    if (bankAccounts.length === 1 && bankAccounts[0]?.id) return String(bankAccounts[0].id);
    return '';
  };

  const toggleSelect = (id: string, payable: AnyRow) => {
    const next = new Set(selectedIds);
    const nextPlan = { ...paymentPlan };
    if (next.has(id)) {
      next.delete(id);
      delete nextPlan[id];
    } else {
      const residuo0 = rowOpenAmount(payable);
      // Niente residuo da disporre (fattura interamente in sospeso/saldata): non la
      // selezioniamo e lo spieghiamo (per modificarla → "Rimuovi dalla distinta").
      if (residuo0 <= 0.005) {
        // Messaggio coerente con la causa reale: se non c'è nessuna disposizione,
        // il residuo è zero perché la fattura risulta saldata (non "in distinta").
        const inDistinta = Boolean(payable.disposizione_date) || (Number(payable.disposizione_amount_pending) || 0) > 0.005;
        toast({ type: 'warning', message: inDistinta
          ? `Fattura ${payable.invoice_number || ''} è già interamente in distinta: non c'è residuo da disporre. Per modificarla usa "Rimuovi dalla distinta".`
          : `Fattura ${payable.invoice_number || ''} non ha residuo da pagare: risulta già saldata. Se è un errore usa "Riapri fattura", poi selezionala di nuovo.` });
        return;
      }
      next.add(id);
      // Se la fattura ha già una disposizione pregressa (acconto), il residuo è un pagamento
      // a sé: la banca NON è pre-caricata (la sceglie l'operatrice, può essere diversa) e
      // l'importo di default è il residuo aperto. Per il resto vale il default consueto.
      const hasPriorDisp = Boolean(payable.disposizione_date);
      const bank0 = hasPriorDisp ? '' : defaultBankIdFor(payable);
      nextPlan[id] = { bankId: bank0, type: 'saldo', amount: residuo0, baseAmount: residuo0, note: '', ncIds: [] };
      if (hasPriorDisp) {
        toast({ type: 'info', message: `Fattura ${payable.invoice_number || ''}: stai disponendo il residuo di ${fmt(residuo0)} €. Scegli la banca.` });
      }
    }
    setSelectedIds(next);
    setPaymentPlan(nextPlan);
  };

  const toggleSelectAll = () => {
    // Selezionabili = non pagate, non NC, e non già disposte PER INTERO (le parziali con
    // residuo restano selezionabili per disporne il residuo).
    const nonPaid = filteredPayables.filter(p => {
      if (p.status === 'pagato' || (Number(p.gross_amount) || 0) < 0) return false;
      if (rowOpenAmount(p) <= 0.005) return false; // niente residuo da disporre
      return true;
    });
    if (selectedIds.size === nonPaid.length) {
      setSelectedIds(new Set());
      setPaymentPlan({});
    } else {
      const next = new Set<string>();
      const nextPlan: Record<string, PlanEntry> = {};
      nonPaid.forEach(p => {
        if (!p.id) return;
        next.add(p.id);
        const residuo0 = rowOpenAmount(p);
        const bank0 = Boolean(p.disposizione_date) ? '' : defaultBankIdFor(p);
        nextPlan[p.id] = paymentPlan[p.id] || { bankId: bank0, type: 'saldo', amount: residuo0, baseAmount: residuo0, note: '', ncIds: [] };
      });
      setSelectedIds(next);
      setPaymentPlan(nextPlan);
    }
  };

  const updatePlan = (id: string, field: keyof PlanEntry, value: string | number) => {
    setPaymentPlan(prev => ({
      ...prev,
      [id]: { ...prev[id], [field]: value as never }
    }));
  };

  // Credito RESIDUO (valore assoluto) di una nota di credito: quanto si puo' ancora
  // scalare. Una NC usata in parte (compensazione parziale, migration 170) ha
  // amount_paid negativo e amount_remaining = credito ancora disponibile: qui e in
  // distinta si scala SOLO quello, non piu' il lordo.
  const ncAmountOf = (nc: AnyRow): number => creditNoteResidual(nc);

  // Importo "aperto" della riga nel contesto Aperte/scadenzario. Per una
  // disposizione PARZIALE (acconto) è il residuo ANCORA da disporre (la
  // differenza da pagare che resta); per tutto il resto è il residuo pieno.
  // Unica fonte per cella importo e per tutti i subtotali, così riga e totali
  // non divergono quando un acconto è già in distinta.
  const rowOpenAmount = (p: AnyRow): number => {
    const ra = p.residuo_aperto;
    // residuo_aperto è calcolato in fetchData per ogni payable (= residuo − quota in
    // sospeso); per stime/fiscali (che non ce l'hanno) si usa il residuo pieno.
    return (ra === null || ra === undefined) ? (Number(p.amount_remaining ?? p.gross_amount) || 0) : Number(ra);
  };

  // Ricalcola i derivati di distinta (quota in sospeso / residuo da disporre) dopo
  // un aggiornamento LOCALE di amount_paid/amount_remaining (chiusura a mano,
  // riapertura). Stessa formula di fetchData: senza questo passaggio la riga
  // riaperta restava con residuo_aperto = 0 (valore della fattura chiusa) e non
  // si poteva più selezionare per la distinta finché non si ricaricava la pagina.
  const recomputeResiduo = (p: AnyRow): AnyRow => {
    const gross = p.disposizione_amount_gross;
    const remaining = Number(p.amount_remaining) || 0;
    const paid = Number(p.amount_paid) || 0;
    const hasDisp = gross !== null && gross !== undefined;
    const pending = hasDisp ? Math.max(0, +((Number(gross) || 0) - paid).toFixed(2)) : 0;
    const residuo = +(remaining - pending).toFixed(2);
    return {
      ...p,
      disposizione_amount_pending: pending,
      residuo_aperto: residuo,
      is_partial_distinta: pending > 0.005 && residuo > 0.005,
    };
  };

  // Elenco NC APERTE (disponibili da scalare), memoizzato UNA volta sui payables.
  // NC = payable con importo negativo o status 'nota_credito', non ancora chiusa a mano
  //      E non ancora consumata (deve avere ancora credito residuo da scalare).
  // Escludi le NC gia' consumate: una NC usata risulta 'pagato'/'annullato' oppure con
  // residuo azzerato (>= 0). Una NC ancora disponibile ha residuo negativo (credito da
  // scalare). Fonte unica per il chip "Scala note di credito" (riga selezionata) E per il
  // badge "a colpo d'occhio" sulle fatture: cosi' le due viste non possono divergere.
  const openCreditNotes = useMemo(() => payables.filter(x => {
    const g = Number(x.gross_amount) || 0;
    const isNC = x.status === 'nota_credito' || g < 0;
    if (!isNC || x.closed_manually) return false;
    if (x.status === 'pagato' || x.status === 'annullato') return false;
    // NC già impegnata in una distinta (link 'pending'): non più disponibile da scalare.
    if (x.id && pendingLinkedNcIds.has(x.id)) return false;
    const rem = Number(x.amount_remaining);
    if (Number.isFinite(rem) && rem > -0.005) return false;
    return true;
  }), [payables, pendingLinkedNcIds]);

  // Note di credito APERTE dello stesso fornitore di `payable`, compensabili in distinta.
  // Aggancio fornitore per supplier_id o per P.IVA (come da regola PAYMENT_PLAN_NOTES).
  const openCreditNotesFor = (payable: AnyRow): AnyRow[] => {
    const sid = payable.supplier_id ? String(payable.supplier_id) : '';
    const svat = payable.supplier_vat ? String(payable.supplier_vat) : '';
    if (!sid && !svat) return [];
    return openCreditNotes.filter(x => {
      const sameById = sid && String(x.supplier_id || '') === sid;
      const sameByVat = svat && String(x.supplier_vat || '') === svat;
      return Boolean(sameById || sameByVat);
    });
  };

  // ── Compensa con nota di credito (fattura ↔ NC, totale o parziale) ──────────
  const isNcRow = (p: AnyRow): boolean => p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0;
  // Fatture APERTE (con residuo) dello stesso fornitore, indicizzate per supplier_id e
  // per P.IVA (regola PAYMENT_PLAN_NOTES: l'aggancio fornitore vale anche per P.IVA).
  const openInvoicesBySupplier = useMemo(() => {
    const byId = new Map<string, AnyRow[]>();
    const byVat = new Map<string, AnyRow[]>();
    for (const x of payables) {
      if (!x.id || x._isFiscal || isNcRow(x)) continue;
      if (['pagato', 'annullato', 'bloccato'].includes(String(x.status || ''))) continue;
      if ((Number(x.amount_remaining ?? x.gross_amount) || 0) <= 0.005) continue;
      if (x.supplier_id) { const k = String(x.supplier_id); byId.set(k, [...(byId.get(k) || []), x]); }
      if (x.supplier_vat) { const k = String(x.supplier_vat); byVat.set(k, [...(byVat.get(k) || []), x]); }
    }
    return { byId, byVat };
  }, [payables]);
  const openInvoicesFor = (nc: AnyRow): AnyRow[] => {
    const a = nc.supplier_id ? (openInvoicesBySupplier.byId.get(String(nc.supplier_id)) || []) : [];
    const b = nc.supplier_vat ? (openInvoicesBySupplier.byVat.get(String(nc.supplier_vat)) || []) : [];
    const seen = new Set<string>();
    const out: AnyRow[] = [];
    for (const x of [...a, ...b]) { if (x.id && !seen.has(x.id)) { seen.add(x.id); out.push(x); } }
    return out.sort((x, y) => String(x.due_date || '').localeCompare(String(y.due_date || '')));
  };
  // Controparti compensabili di una riga: NC aperte (con credito residuo) se e' una
  // fattura aperta; fatture aperte se e' una NC con credito residuo. Vuoto altrimenti.
  const ncCompCandidates = (p: AnyRow): AnyRow[] => {
    if (!p.id || p._isFiscal) return [];
    if (isNcRow(p)) return creditNoteResidual(p) > 0.005 ? openInvoicesFor(p) : [];
    if (['pagato', 'annullato', 'bloccato'].includes(String(p.status || ''))) return [];
    if ((Number(p.amount_remaining ?? p.gross_amount) || 0) <= 0.005) return [];
    return openCreditNotesFor(p);
  };
  // Massimo compensabile tra fattura e NC = min(residuo fattura, credito residuo NC).
  const ncCompMaxAmount = (a: AnyRow, b: AnyRow): number => {
    const inv = isNcRow(a) ? b : a;
    const nc = isNcRow(a) ? a : b;
    const invRes = Math.max(0, Number(inv.amount_remaining ?? inv.gross_amount) || 0);
    return +Math.min(invRes, creditNoteResidual(nc)).toFixed(2);
  };
  const openNcCompModal = (p: AnyRow) => {
    setStatusDropdownId(null);
    const first = ncCompCandidates(p)[0];
    setNcCompModal({ open: true, source: p });
    setNcCompTargetId(first?.id || '');
    setNcCompDate(todayYMD());
    setNcCompReason('');
    setNcCompAmount(first ? String(ncCompMaxAmount(p, first).toFixed(2)) : '');
  };

  // Ricalcola l'importo NETTO del piano dopo una modifica (type/baseAmount/ncIds):
  //   netto = base (residuo se saldo, acconto se parziale) − Σ|NC selezionate|, min 0
  const recomputePlan = (pid: string, patch: Partial<PlanEntry>) => {
    setPaymentPlan(prev => {
      const cur = { ...prev[pid], ...patch } as PlanEntry;
      const payable = payables.find(p => p.id === pid);
      // Residuo su cui si calcola l'acconto/saldo = quota ANCORA aperta (per una fattura
      // con acconto già in distinta è il residuo, non l'intero lordo).
      const residuo = payable ? rowOpenAmount(payable) : 0;
      const base = cur.type === 'saldo' ? residuo : Math.min(Number(cur.baseAmount) || 0, residuo);
      const ncTot = (cur.ncIds || []).reduce((s, nid) => {
        const nc = payables.find(p => p.id === nid);
        return s + (nc ? ncAmountOf(nc) : 0);
      }, 0);
      const net = Math.max(0, +(base - ncTot).toFixed(2));
      return { ...prev, [pid]: { ...cur, baseAmount: base, amount: net } };
    });
  };

  // Tipo riga distinta (ACCONTO vs SALDO) come richiesto:
  //  - 'parziale' (acconto scelto in assegnazione banca) → ACCONTO
  //  - rata intermedia di un piano 30/60/90 (es. 1/3, 2/3) → ACCONTO
  //  - pagamento pieno che chiude / ultima rata → SALDO
  // Restituisce anche l'etichetta con l'eventuale "(rata i/N)".
  const distintaTipo = (payable: AnyRow, plan: PlanEntry): { tipo: 'ACCONTO' | 'SALDO'; label: string } => {
    const nRate = Number(payable.installment_total) || 0;
    const rata = Number(payable.installment_number) || 0;
    const isRata = nRate > 1;
    const isIntermedia = isRata && rata > 0 && rata < nRate;
    const tipo: 'ACCONTO' | 'SALDO' = (plan.type === 'parziale' || isIntermedia) ? 'ACCONTO' : 'SALDO';
    const label = `${tipo}${isRata ? ` (rata ${rata}/${nRate})` : ''}`;
    return { tipo, label };
  };

  // Accesso alla tabella payable_credit_note_links (legami NC↔fattura del Passo 2).
  // Non è ancora nei tipi generati finché la migration 090 non è applicata + tipi rigenerati:
  // cast localizzato (niente any). Tutte le chiamate sono best-effort (try/catch a monte).
  type PcnlBuilder = {
    upsert: (values: unknown, options?: unknown) => Promise<{ error: { code?: string; message: string } | null }>
    delete: () => { eq: (col: string, val: unknown) => { eq: (col: string, val: unknown) => Promise<{ error: { message: string } | null }> } }
  }
  const pcnlTable = (): PcnlBuilder => (supabase.from as unknown as (t: string) => PcnlBuilder)('payable_credit_note_links');

  // Riepilogo NC compensate su una fattura (per causale/note distinta).
  // Include SEMPRE la data di emissione della NC (regola Patrizio: numero + data +
  // importo insieme ovunque compaia una nota di credito).
  // Con la regola del 16/12/2026 vale il credito DAVVERO scalato su questa fattura
  // (plan.ncUsi): una nota passata a un'altra fattura compare nella causale di quella.
  const ncBreakdown = (plan: PlanEntry): { num: string; date: string | null; amt: number }[] =>
    plan.ncUsi
      ? plan.ncUsi
        .map(u => { const nc = payables.find(p => p.id === u.ncId); return nc ? { num: nc.invoice_number || 'NC', date: (nc.invoice_date as string | null) || null, amt: u.importo } : null; })
        .filter(Boolean) as { num: string; date: string | null; amt: number }[]
      : (plan.ncIds || [])
      .map(nid => { const nc = payables.find(p => p.id === nid); return nc ? { num: nc.invoice_number || 'NC', date: (nc.invoice_date as string | null) || null, amt: ncAmountOf(nc) } : null; })
      .filter(Boolean) as { num: string; date: string | null; amt: number }[];

  // Una nota di credito si scala UNA volta sola. Le NC già scalate su un'altra fattura
  // selezionata in questa distinta non si offrono più sulle altre: il 04/12/2026 le
  // stesse sei NC GGZ (5.866,13) erano state scalate su tre fatture insieme, e i
  // bonifici risultavano più bassi di 11.732,26.
  const ncScalateAltrove = (pid: string): Set<string> => {
    const usate = new Set<string>();
    for (const id of selectedIds) {
      if (id === pid) continue;
      for (const nid of paymentPlan[id]?.ncIds || []) usate.add(nid);
    }
    return usate;
  };

  // Date range
  const getDynamicDateRange = () => {
    // Default: NESSUN filtro data, cosi' l'utente vede TUTTE le scadenze
    // non pagate (incluse quelle scadute) dal primo accesso, come richiesto.
    // Prima il default era -3 mesi / +6 mesi e il chip 'A partire da oggi'
    // mostrava date passate nonostante la label lo negasse.
    return { start: '', end: '' };
  };

  const [dateRange, setDateRange] = useState(getDynamicDateRange());

  // Saldo PREVISIONALE di partenza per conto = saldo reale − distinte già disposte
  // ma non ancora pagate su quel conto. È la base da cui si sottrae la selezione
  // corrente: così i saldi mostrati in fase di distinta non ignorano gli impegni
  // già presi. Il saldo reale (bank_accounts.current_balance) non viene toccato.
  const bankBaseBalances = useMemo<Record<string, number>>(() => {
    const base: Record<string, number> = {};
    bankAccounts.forEach(ba => {
      if (ba.id) base[ba.id] = (Number(ba.current_balance) || 0) - (committedByAccount[ba.id] || 0);
    });
    return base;
  }, [bankAccounts, committedByAccount]);

  // Bank balances: previsionale di partenza − spesa della selezione corrente.
  // È un'INFORMAZIONE (quanto resta se pago anche tutto ciò che ho già disposto),
  // non il limite di spesa: il limite vero è il saldo reale (vedi bankRealBalances).
  const bankBalances = useMemo<Record<string, number>>(() => {
    const balances: Record<string, number> = { ...bankBaseBalances };
    Object.values(paymentPlan).forEach(plan => {
      if (plan.bankId && balances[plan.bankId] !== undefined) {
        balances[plan.bankId] -= (plan.amount || 0);
      }
    });
    return balances;
  }, [bankBaseBalances, paymentPlan]);

  // Residuo sul saldo REALE (soldi davvero sul conto − spesa della selezione),
  // senza sottrarre le distinte già disposte. È la disponibilità effettiva:
  // l'operatrice deve poter usare il 100% del saldo reale anche quando il
  // previsionale è già impegnato da distinte precedenti.
  const bankRealBalances = useMemo<Record<string, number>>(() => {
    const balances: Record<string, number> = {};
    bankAccounts.forEach(ba => { if (ba.id) balances[ba.id] = Number(ba.current_balance) || 0; });
    Object.values(paymentPlan).forEach(plan => {
      if (plan.bankId && balances[plan.bankId] !== undefined) {
        balances[plan.bankId] -= (plan.amount || 0);
      }
    });
    return balances;
  }, [bankAccounts, paymentPlan]);

  // Totale allocato per banca (quanto si sta pagando)
  const bankSpending = useMemo<Record<string, number>>(() => {
    const spending: Record<string, number> = {};
    Object.values(paymentPlan).forEach(plan => {
      if (plan.bankId) {
        spending[plan.bankId] = (spending[plan.bankId] || 0) + (plan.amount || 0);
      }
    });
    return spending;
  }, [paymentPlan]);

  // ───── BOZZA DISTINTA PERSISTENTE (localStorage) ─────
  // Il lavoro in corso (fatture selezionate + piano di pagamento) vive solo in memoria
  // React: cambiare pagina, finestra o ricaricare lo perdeva ("distinta prodotta senza
  // salvarla"). Lo persistiamo nel browser così sopravvive a navigazione/reload. Per
  // singola operatrice (nessun dato condiviso, nessuna migration).
  const DRAFT_KEY = COMPANY_ID ? `scad_distinta_draft_${COMPANY_ID}` : '';
  const draftReady = useRef(false);

  // Ripristino una sola volta, quando i payables sono caricati (per validare le righe).
  useEffect(() => {
    if (!DRAFT_KEY || draftReady.current) return;
    if (!payables || payables.length === 0) return;
    // Aspetto anche il caricamento delle scadenze fiscali: se ripristinassi prima,
    // gli id `fiscal_…` non troverebbero corrispondenza e verrebbero scartati.
    if (!fiscalLoaded) return;
    draftReady.current = true;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as { ids?: string[]; plan?: Record<string, PlanEntry> };
      // Tieni solo le righe ancora presenti e non già pagate. Valido su ENTRAMBE le
      // sorgenti (fatture fornitori + scadenze fiscali) così fiscali e note di credito
      // (queste ultime vivono nel piano della fattura) restano in bozza a uscita/rientro.
      const validIds = (draft.ids || []).filter(id => {
        if (id.startsWith('fiscal_')) {
          const fd = fiscalDeadlines.find(f => `fiscal_${f.id}` === id);
          return fd && fd.status !== 'paid' && fd.status !== 'cancelled';
        }
        const p = payables.find(x => x.id === id);
        return p && p.status !== 'pagato' && p.status !== 'annullato';
      });
      if (validIds.length === 0) { localStorage.removeItem(DRAFT_KEY); return; }
      const plan: Record<string, PlanEntry> = {};
      validIds.forEach(id => { if (draft.plan && draft.plan[id]) plan[id] = draft.plan[id]; });
      setSelectedIds(new Set(validIds));
      setPaymentPlan(plan);
      toast({ type: 'info', message: `Bozza distinta ripristinata: ${validIds.length} scadenz${validIds.length === 1 ? 'a' : 'e'} in lavorazione.` });
    } catch { /* bozza illeggibile: ignora */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [DRAFT_KEY, payables, fiscalLoaded, fiscalDeadlines]);

  // Salvataggio automatico a ogni modifica (dopo il primo ripristino). Selezione vuota → pulisce.
  useEffect(() => {
    if (!DRAFT_KEY || !draftReady.current) return;
    try {
      if (selectedIds.size === 0) {
        localStorage.removeItem(DRAFT_KEY);
      } else {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ ids: Array.from(selectedIds), plan: paymentPlan, savedAt: new Date().toISOString() }));
      }
    } catch { /* quota o storage non disponibile: ignora */ }
  }, [DRAFT_KEY, selectedIds, paymentPlan]);

  // Banche effettivamente in uso nei pagamenti selezionati (non tutti i conti del
  // tenant): un conto che non stai usando non deve pesare su avvisi e conferme.
  const usedBankIds = useMemo<string[]>(() => {
    const ids = new Set<string>();
    for (const id of selectedIds) {
      const plan = paymentPlan[id];
      if (plan?.bankId) ids.add(plan.bankId);
    }
    return Array.from(ids);
  }, [selectedIds, paymentPlan]);

  // Sforo del solo PREVISIONALE: stai usando soldi già impegnati in distinte
  // precedenti, ma sul conto ci sono ancora. Avviso ambra, nessun blocco.
  const overCommittedBankIds = useMemo<string[]>(() => (
    usedBankIds.filter(bid => (bankBalances[bid] ?? 0) < 0 && (bankRealBalances[bid] ?? 0) >= 0)
  ), [usedBankIds, bankBalances, bankRealBalances]);

  // Sforo del saldo REALE: qui i soldi sul conto non bastano. Nemmeno questo
  // blocca (fidi, incassi in arrivo), ma serve una conferma esplicita.
  const overRealBankIds = useMemo<string[]>(() => (
    usedBankIds.filter(bid => (bankRealBalances[bid] ?? 0) < 0)
  ), [usedBankIds, bankRealBalances]);

  // Nessun blocco duro sui saldi: si chiede conferma e si procede se l'operatrice
  // conferma. Due livelli, perché sono due cose diverse:
  //  - oltre il PREVISIONALE: i soldi sul conto ci sono, ma sono già impegnati da
  //    distinte precedenti (quelle in Storico Distinte). Va detto chiaramente.
  //  - oltre il SALDO REALE: sul conto i soldi non bastano proprio.
  const confirmOverdraftIfNeeded = useCallback(async () => {
    const nomeBanca = (bid: string) => nomeConto(bankAccounts.find(b => String(b.id) === String(bid)), 'Banca');
    if (overRealBankIds.length > 0) {
      const dettaglio = overRealBankIds.map(bid => `${nomeBanca(bid)}: ${fmt(bankRealBalances[bid] ?? 0)} €`).join(' · ');
      return await askConfirm(
        `Con questa distinta superi il SALDO REALE su ${overRealBankIds.length === 1 ? 'una banca' : `${overRealBankIds.length} banche`} (${dettaglio}). Sul conto i soldi non bastano: procedo lo stesso?`
      );
    }
    if (overCommittedBankIds.length > 0) {
      const dettaglio = overCommittedBankIds.map(bid => (
        `${nomeBanca(bid)}: ${fmt(committedByAccount[bid] || 0)} € già in distinta, resterebbero ${fmt(bankRealBalances[bid] ?? 0)} € reali`
      )).join(' · ');
      return await askConfirm(
        `Stai impegnando soldi già destinati a distinte precedenti (${dettaglio}). Sul conto i soldi ci sono, ma quelle distinte restano da pagare: procedo?`
      );
    }
    return true;
  }, [overRealBankIds, overCommittedBankIds, bankAccounts, bankRealBalances, committedByAccount, askConfirm]);

  // Per la barra in fondo (Patrizio, 16/12/2026: «nella barra in fondo vedo qualcosa che
  // mi faccia capire che il dato è quello?»): credito delle note davvero scalato sulla
  // selezione e credito che avanza sulle note perché le fatture selezionate non bastano.
  // L'avanzo è per fornitore (ogni riga del fornitore porta lo stesso valore): si conta una volta.
  const noteSelezione = useMemo(() => {
    let scalate = 0;
    const avanzoPerFornitore = new Map<string, number>();
    for (const id of selectedIds) {
      const plan = paymentPlan[id];
      if (!plan) continue;
      scalate += (plan.ncUsi || []).reduce((s, u) => s + u.importo, 0);
      const av = Number(plan.ncAvanzo) || 0;
      if (av > 0.005) {
        const payable = payables.find(p => p.id === id);
        if (payable) avanzoPerFornitore.set(chiaveFornitore(payable), av);
      }
    }
    const avanzo = Array.from(avanzoPerFornitore.values()).reduce((s, v) => s + v, 0);
    return { scalate: Math.round(scalate * 100) / 100, avanzo: Math.round(avanzo * 100) / 100 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds, paymentPlan, payables]);

  const selectedTotal = useMemo(() => {
    return Array.from(selectedIds).reduce((sum, id) => {
      const plan = paymentPlan[id];
      return sum + (plan?.amount || 0);
    }, 0);
  }, [selectedIds, paymentPlan]);

  // Fatture selezionate SENZA banca assegnata: bloccano la creazione distinta.
  // Serve per dare un feedback esplicito all'utente (altrimenti il tasto resta
  // grigio senza spiegazione).
  const missingBankCount = useMemo(() => {
    let n = 0;
    for (const id of selectedIds) if (!paymentPlan[id]?.bankId) n++;
    return n;
  }, [selectedIds, paymentPlan]);

  // Modals
  type ModalsState = {
    payment: { open: boolean; payable: AnyRow | null }
    invoice: { open: boolean; data: AnyRow | null }
    supplier: { open: boolean; data: AnyRow | null }
    editSchedule: { open: boolean; schedule: AnyRow | null }
    deleteConfirm: { open: boolean; scheduleId: string | null; invoiceNumber: string | null; recurringCostId: string | null }
  }
  const [modals, setModals] = useState<ModalsState>({
    payment: { open: false, payable: null },
    invoice: { open: false, data: null },
    supplier: { open: false, data: null },
    editSchedule: { open: false, schedule: null },
    deleteConfirm: { open: false, scheduleId: null, invoiceNumber: null, recurringCostId: null },
  });

  const today = new Date();

  // Load data (funzione riusabile)
  const fetchData = useCallback(async () => {
    if (!COMPANY_ID) return;
    try {
      setLoading(true);

      // PostgREST limita ogni richiesta a 1000 righe. Con oltre 1000 payables il
      // semplice .select('*') troncava i dati e i totali mensili risultavano
      // incompleti (scadenze mancanti nei subtotali). Pagino esplicitamente in
      // blocchi da 1000 finche' la sorgente e' esaurita.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fetchAllPaged = async (makeQuery: (from: number, to: number) => any, label: string): Promise<any[]> => {
        const PAGE = 1000;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const acc: any[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await makeQuery(from, from + PAGE - 1);
          if (error) { console.error(`[scadenzario] ${label} fetch:`, error?.message); break; }
          const batch = data || [];
          acc.push(...batch);
          if (batch.length < PAGE) break;
        }
        return acc;
      };

      // NB: ordine UNIVOCO per id. La vista ha un ORDER BY interno NON univoco
      // (stato, due_date) con pareggi enormi: senza una chiave univoca la
      // paginazione .range() su richieste HTTP separate puo' perdere/duplicare
      // righe al confine tra le pagine. Ordinando per id la paginazione e' stabile.
      const viewData = await fetchAllPaged(
        (from, to) => supabase.from('v_payables_operative').select('*').order('id', { ascending: true }).range(from, to),
        'v_payables_operative',
      );

      // Fetch extra fields from payables (cost_category_id, verified,
      // cash_movement_id, payment_date, payment_bank_account_id) per:
      //  - calcolo stato dinamico (Fix 5.1)
      //  - colonna CONTO con nome banca (Fix 5.2)
      const payablesRaw = await fetchAllPaged(
        (from, to) => supabase
          .from('payables')
          .select('id, cash_movement_id, cost_category_id, verified, payment_date, payment_bank_account_id, installment_number, installment_total, recurring_cost_id, closed_manually, manual_close_reason, is_provisional_paid, provisional_paid_at, withholding_amount')
          .eq('company_id', COMPANY_ID!)
          .order('id', { ascending: true })
          .range(from, to),
        'payables extra',
      );
      const payablesExtraMap: Record<string, AnyRow> = {};
      (payablesRaw || []).forEach(p => {
        if (!p.id) return;
        payablesExtraMap[p.id] = {
          cash_movement_id: p.cash_movement_id || null,
          cost_category_id: p.cost_category_id || null,
          verified: p.verified || false,
          payment_date: p.payment_date || null,
          payment_bank_account_id: p.payment_bank_account_id || null,
          installment_number: (p as { installment_number?: number | null }).installment_number ?? null,
          installment_total: (p as { installment_total?: number | null }).installment_total ?? null,
          recurring_cost_id: (p as { recurring_cost_id?: string | null }).recurring_cost_id ?? null,
          closed_manually: (p as { closed_manually?: boolean | null }).closed_manually ?? false,
          manual_close_reason: (p as { manual_close_reason?: string | null }).manual_close_reason ?? null,
          is_provisional_paid: (p as { is_provisional_paid?: boolean | null }).is_provisional_paid ?? false,
          provisional_paid_at: (p as { provisional_paid_at?: string | null }).provisional_paid_at ?? null,
          withholding_amount: Number((p as { withholding_amount?: number | null }).withholding_amount) || 0,
        };
      });

      // Fetch categories
      const { data: categoriesData } = await supabase
        .from('cost_categories')
        .select('*')
        .eq('company_id', COMPANY_ID!)
        .order('sort_order', { ascending: true });
      setCategories(categoriesData || []);

      const { data: suppliersData } = await supabase
        .from('suppliers')
        .select('*')
        .eq('company_id', COMPANY_ID!)
        .or('is_deleted.is.null,is_deleted.eq.false');

      const { data: centersData } = await supabase
        .from('cost_centers')
        .select('code, label, role, sort_order')
        .eq('company_id', COMPANY_ID!)
        .order('sort_order', { ascending: true });
      // I tipi generati non conoscono la colonna 'role' su cost_centers (types
      // stale): il cast evita il falso SelectQueryError senza toccare la query.
      setCostCenters((centersData || []) as unknown as AnyRow[]);

      // Ricorrenze attive: alimentano le scadenze-stima on-the-fly. Solo lettura.
      const { data: recurringData } = await supabase
        .from('recurring_costs')
        .select('id, supplier_name, cost_center, amount, frequency, day_of_month, payment_method, start_date, end_date, is_active, description')
        .eq('company_id', COMPANY_ID!)
        .or('is_active.is.null,is_active.eq.true');
      setRecurringCosts(recurringData || []);

      const { data: accountsData } = await supabase
        .from('bank_accounts')
        .select('*')
        .eq('company_id', COMPANY_ID!)
        .eq('is_active', true);

      // Lookup banca per Fix 5.2: due livelli di matching.
      // 1) payment_bank_account_id (set quando l'utente paga dal modale Salda)
      // 2) cash_movement_id -> cash_movements.bank_account_id (riconciliazione
      //    automatica: la banca e' quella su cui e' stato registrato il
      //    movimento bancario abbinato).
      const bankNameById = new Map<string, string>((accountsData || []).map(b => [b.id, nomeConto(b as unknown as ContoConSigla)]));
      const movementIds = (payablesRaw || []).map(p => p.cash_movement_id).filter((v): v is string => Boolean(v));
      const cashMovBankMap = new Map<string, string>();
      if (movementIds.length > 0) {
        // Filtro per azienda invece di .in(movementIds): la lista cresce con i payables
        // riconciliati e l'URL .in(...) rischia il 400 oltre i ~25KB. Bounded per azienda.
        // Paginato: oltre 1000 movimenti la mappa era parziale e la colonna CONTO
        // mostrava una banca mancante/errata (cash_movements cresce a ogni import EC).
        const movs = await fetchAllPaged(
          (from, to) => supabase
            .from('cash_movements')
            .select('id, bank_account_id')
            .eq('company_id', COMPANY_ID!)
            .order('id', { ascending: true })
            .range(from, to),
          'cash_movements bank map',
        );
        (movs || []).forEach(m => {
          if (m.bank_account_id) cashMovBankMap.set(m.id, m.bank_account_id);
        });
      }

      // Ultima disposizione (distinta) per payable -> badge "In distinta".
      // L'azione 'disposizione' viene scritta da confirmPayments al momento della
      // creazione della distinta; la fattura resta aperta finche' non riconciliata.
      const dispMap = new Map<string, { date: string | null; bankId: string | null; amount: number }>();
      {
        // Filtro per azienda via embedded join (payables!inner) invece di .in(payableIds):
        // con molti payables (>~700) l'URL .in(...) superava i ~25KB e Supabase rispondeva
        // 400. Il join filtrato e' bounded e indipendente dalla crescita dei dati.
        // Paginato: oltre 1000 disposizioni il badge "In distinta" spariva per
        // alcune fatture. Ordine stabile (performed_at desc + payable_id) per non
        // perdere/duplicare righe al confine tra le pagine.
        const dispActions = await fetchAllPaged(
          (from, to) => supabase
            .from('payable_actions')
            .select('payable_id, bank_account_id, amount, performed_at, payables!inner(company_id)')
            .eq('action_type', 'disposizione')
            .eq('payables.company_id', COMPANY_ID!)
            .order('performed_at', { ascending: false })
            .order('payable_id', { ascending: true })
            .range(from, to),
          'payable_actions disposizione',
        );
        (dispActions || []).forEach(a => {
          // La riga include la chiave nidificata `payables` (solo per il filtro): ignorata.
          // `amount` = importo NETTO disposto in banca (al netto delle NC compensate).
          // Una fattura può avere PIÙ disposizioni (acconto + residuo): la data/banca
          // del badge è quella dell'ultima (ordine desc → prima vista), l'importo è la
          // SOMMA di tutte le disposizioni aperte (quanto della fattura è già in distinta).
          if (!a.payable_id) return;
          const prev = dispMap.get(a.payable_id);
          if (!prev) {
            dispMap.set(a.payable_id, { date: a.performed_at, bankId: a.bank_account_id || null, amount: Number(a.amount) || 0 });
          } else {
            prev.amount += Number(a.amount) || 0;
          }
        });
      }

      // NC IN DISTINTA: una nota di credito scalata su una fattura in fase di pagamento
      // resta registrata nel legame 'pending' di payable_credit_note_links (Passo 2), ma
      // NON riceve una propria azione 'disposizione'. Senza questo blocco la NC resterebbe
      // "aperta" nello scadenzario invece di stare collegata alla distinta in attesa di
      // riconciliazione. Qui la NC EREDITA data/banca della disposizione della fattura
      // collegata, così compare nella sezione "In sospeso" accanto alla fattura e sparisce
      // dalle "Aperte"; si chiude con la fattura alla riconciliazione. Best-effort: se la
      // migration 090 non e' applicata (tabella assente) l'errore viene ignorato.
      const ncDispMap = new Map<string, { date: string | null; bankId: string | null }>();
      // NC che fanno parte del "disposto" di una fattura, per calcolare il LORDO disposto
      // (netto bancario + NC). Si contano sia i link 'pending' (compensazione ancora da
      // riscontrare) sia quelli 'applied' (NC già consumata alla chiusura dell'acconto):
      // entrambi concorrono al totale settlato e vanno sommati al netto per far quadrare
      // il disposto con amount_paid. NB: escludiamo solo i 'cancelled' (annullati).
      const ncSettledByPayable = new Map<string, number>();
      const linkedNc = new Set<string>();
      let quoteNc = new Map<string, QuotaCompensata[]>();
      try {
        type PcnlRow = { payable_id: string | null; credit_note_payable_id: string | null; amount: number | null; status: string | null };
        type PcnlSelect = {
          select: (cols: string) => {
            eq: (c: string, v: unknown) => Promise<{ data: PcnlRow[] | null }>
          }
        };
        const pcnlSel = (supabase.from as unknown as (t: string) => PcnlSelect)('payable_credit_note_links');
        const { data: ncLinks } = await pcnlSel
          .select('payable_id, credit_note_payable_id, amount, status')
          .eq('company_id', COMPANY_ID!);
        const numeroDoc = new Map((viewData || []).map(v => [v.id, v.invoice_number]));
        quoteNc = quoteCompensate(ncLinks || [], id => numeroDoc.get(id));
        (ncLinks || []).forEach(l => {
          const st = l.status;
          if (st !== 'pending' && st !== 'applied') return; // ignora i cancelled
          if (l.payable_id) {
            ncSettledByPayable.set(l.payable_id, (ncSettledByPayable.get(l.payable_id) || 0) + (Math.abs(Number(l.amount)) || 0));
          }
          if (st !== 'pending') return;
          const ncId = l.credit_note_payable_id;
          // NC ancora 'pending' (impegnata in una distinta non riscontrata): esclusa dalle
          // opzioni di compensazione, così non la si scala due volte (acconto + residuo).
          if (ncId) linkedNc.add(ncId);
          if (!ncId || ncDispMap.has(ncId)) return;
          const disp = l.payable_id ? dispMap.get(l.payable_id) : null;
          if (disp?.date) ncDispMap.set(ncId, disp);
        });
      } catch { /* tabella assente o errore non bloccante */ }
      setPendingLinkedNcIds(linkedNc);

      const enrichedPayables: AnyRow[] = (viewData || []).map(row => {
        const extra = ((row.id && payablesExtraMap[row.id]) || {}) as AnyRow;
        const baseRow: AnyRow = {
          id: row.id || undefined,
          invoice_number: row.invoice_number || '-',
          // Tipo documento (migration 269): NULL = fattura.
          document_type: (row.document_type as string | null) ?? null,
          invoice_date: row.invoice_date,
          due_date: row.due_date,
          original_due_date: row.original_due_date,
          gross_amount: row.gross_amount || 0,
          amount_paid: row.amount_paid || 0,
          amount_remaining: row.amount_remaining || 0,
          withholding_amount: (extra.withholding_amount as number | null) ?? 0,
          status: row.status, // overridden sotto da calculatePayableStatus
          payment_method: row.payment_method,
          payment_date: (extra.payment_date as string | null) ?? null,
          payment_bank_account_id: (extra.payment_bank_account_id as string | null) ?? null,
          // REALTÀ DEL PAGAMENTO (dalla vista, migration 143): come/quando/da dove
          // è stata pagata davvero. La colonna CONTO le usa per non spacciare più la
          // banca "prevista" per quella reale del movimento.
          payment_source: (row.payment_source as string | null) ?? null,
          // Con la sigla del conto (FDM, FI…) quando il conto è fra quelli attivi:
          // la vista dà l'id del conto reale e quello previsto, il nome lo fa nomeConto.
          payment_real_bank_name: (row.payment_real_bank_id ? bankNameById.get(String(row.payment_real_bank_id)) : null)
            || (row.payment_real_bank_name as string | null) || null,
          payment_movement_date: (row.payment_movement_date as string | null) ?? null,
          payment_movement_amount: (row.payment_movement_amount as number | null) ?? null,
          payment_movement_description: (row.payment_movement_description as string | null) ?? null,
          payment_planned_bank_name: (extra.payment_bank_account_id ? bankNameById.get(String(extra.payment_bank_account_id)) : null)
            || (row.payment_planned_bank_name as string | null) || null,
          bank_transaction_id: (row.bank_transaction_id as string | null) ?? null,
          // Nome banca per la colonna CONTO / ordinamento. Priorità alla REALTÀ del
          // movimento: (1) banca reale del movimento riconciliato, poi i fallback
          // storici (2) banca diretta payment_bank_account_id, (3) via cash_movement.
          payment_bank_name: (() => {
            const realById = row.payment_real_bank_id ? bankNameById.get(String(row.payment_real_bank_id)) : null;
            if (realById) return realById;
            const real = (row.payment_real_bank_name as string | null) || null;
            if (real) return real;
            const direct = extra.payment_bank_account_id ? bankNameById.get(String(extra.payment_bank_account_id)) : null;
            if (direct) return direct;
            const viaCM = extra.cash_movement_id ? cashMovBankMap.get(String(extra.cash_movement_id)) : null;
            return viaCM ? bankNameById.get(viaCM) || null : null;
          })(),
          outlet_id: row.outlet_id,
          outlet_name: row.outlet_name,
          cost_center: row.cost_category_name || row.macro_group || 'altro',
          notes: (row as { notes?: string | null }).notes ?? null,
          suspend_reason: row.suspend_reason ?? null,
          days_to_due: row.days_to_due,
          urgency: row.urgency,
          priority: row.priority,
          supplier_id: row.supplier_id,
          supplier_iban: row.supplier_iban || '',
          supplier_vat: row.supplier_vat || '',
          suppliers: {
            name: row.supplier_name,
            ragione_sociale: row.supplier_name,
            category: row.supplier_category || 'altro',
          },
          last_action_type: row.last_action_type,
          last_action_note: row.last_action_note,
          last_action_date: row.last_action_date,
          last_action_by: (row.last_action_by as string | null) ?? null,
          cash_movement_id: (extra.cash_movement_id as string | null) ?? null,
          cost_category_id: (extra.cost_category_id as string | null) ?? null,
          verified: Boolean(extra.verified),
          installment_number: (extra.installment_number as number | null) ?? null,
          installment_total: (extra.installment_total as number | null) ?? null,
          recurring_cost_id: (extra.recurring_cost_id as string | null) ?? null,
          closed_manually: Boolean(extra.closed_manually),
          manual_close_reason: (extra.manual_close_reason as string | null) ?? null,
          // RiBa chiusa in via provvisoria alla scadenza: guida il badge
          // 'Pagato (provvisorio)' in calculatePayableStatus.
          is_provisional_paid: Boolean(extra.is_provisional_paid),
          provisional_paid_at: (extra.provisional_paid_at as string | null) ?? null,
          // Addebito automatico carta (MP08): guida il badge dedicato e il
          // ricalcolo stato (mai 'scaduto') in calculatePayableStatus.
          is_auto_debit: Boolean((row as { is_auto_debit?: boolean | null }).is_auto_debit),
          disposizione_date: row.id ? (dispMap.get(row.id)?.date ?? ncDispMap.get(row.id)?.date ?? null) : null,
          disposizione_bank_name: (() => {
            const b = row.id ? (dispMap.get(row.id)?.bankId ?? ncDispMap.get(row.id)?.bankId ?? null) : null;
            return b ? bankNameById.get(b) || null : null;
          })(),
        };
        // ── Quanto della fattura è ancora "in sospeso" vs "aperto" ────────────
        // La distinta NON marca la fattura pagata: la quota disposta è un'INTENZIONE
        // finché il movimento non è riconciliato (o l'acconto chiuso a mano).
        //   dispostoLordo = SOMMA netti disposti + NC collegate (pending E applied)
        //   dispPending   = dispostoLordo − già pagato   (quota disposta NON ancora saldata)
        //   residuoAperto = residuo fattura − dispPending (quota ANCORA da disporre)
        // Includere anche le NC 'applied' fa quadrare il disposto con amount_paid dopo la
        // chiusura dell'acconto (netto + NC), così dispPending torna a 0 e la fattura NON
        // resta erroneamente nascosta: mostra il residuo fra le Aperte, pronto da disporre.
        {
          const disp = row.id ? dispMap.get(row.id) : undefined;
          const _remaining = Number(baseRow.amount_remaining) || 0;
          const _paid = Number(baseRow.amount_paid) || 0;
          const _dispostoLordo = (disp ? disp.amount : 0) + (row.id ? (ncSettledByPayable.get(row.id) || 0) : 0);
          const _dispPending = disp ? Math.max(0, +(_dispostoLordo - _paid).toFixed(2)) : 0;
          const _residuoAperto = +(_remaining - _dispPending).toFixed(2);
          baseRow.disposizione_amount_pending = _dispPending;
          baseRow.disposizione_amount_gross = disp ? _dispostoLordo : null;
          baseRow.residuo_aperto = _residuoAperto;
          // ACCONTO in sospeso con residuo ancora aperto (guida il badge dedicato).
          baseRow.is_partial_distinta = _dispPending > 0.005 && _residuoAperto > 0.005;
        }
        // Fix 5.1: ricalcolo lo stato dalla data se non e' terminale
        baseRow.status = calculatePayableStatus(baseRow);
        baseRow.compensazione = row.id ? etichettaCompensazione(baseRow, quoteNc.get(row.id)) : null;
        return baseRow;
      });

      setPayables(enrichedPayables);
      setSuppliers((suppliersData || []) as AnyRow[]);
      setBankAccounts((accountsData || []) as AnyRow[]);

      // Impegni distinta già disposti (non pagati) per il saldo previsionale.
      // Best-effort: se fallisce, si ricade sul saldo reale pieno.
      try {
        setCommittedByAccount(await fetchCommittedByAccount(COMPANY_ID!));
      } catch (e) {
        console.warn('[scadenzario] impegni previsionali non caricati:', e);
        setCommittedByAccount({});
      }

      // Load fiscal deadlines for unified view
      try {
        const { data: fiscalData } = await supabase
          .from('fiscal_deadlines')
          .select('*')
          .eq('company_id', COMPANY_ID!)
          .neq('status', 'cancelled')
          .order('due_date', { ascending: true });
        setFiscalDeadlines((fiscalData || []) as AnyRow[]);
      } catch (e: unknown) { console.warn('fiscal_deadlines not available:', (e as Error).message); }
      finally { setFiscalLoaded(true); }

      const totalBalance = (accountsData || []).reduce((sum, acc) => sum + (Number(acc.current_balance) || 0), 0);
      setCashPosition(totalBalance);

      const { data: companyData } = await supabase
        .from('companies')
        .select('settings')
        .eq('id', COMPANY_ID)
        .single();
      const settings = companyData?.settings as { email_scadenzario?: string } | null;
      if (settings?.email_scadenzario) {
        setEmailRecipients(settings.email_scadenzario);
        setSavedEmailRecipients(settings.email_scadenzario);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  }, [COMPANY_ID]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Ricarica solo le categorie (dopo crea/modifica dal pannello di gestione),
  // senza rifare l'intero fetch pesante dello scadenzario.
  const refreshCategories = useCallback(async () => {
    if (!COMPANY_ID) return;
    const { data } = await supabase
      .from('cost_categories')
      .select('*')
      .eq('company_id', COMPANY_ID)
      .order('sort_order', { ascending: true });
    if (data) setCategories(data as unknown as AnyRow[]);
  }, [COMPANY_ID]);

  // Solo super_advisor può creare/modificare categorie (RLS cost_cat_write).
  const canEditCategories = profile?.role === 'super_advisor';

  // Numero di fatture (payables) che usano ciascuna categoria — per il pannello.
  const payableCountByCat = useMemo(() => {
    const m: Record<string, number> = {};
    payables.forEach(p => {
      const cid = p.cost_category_id;
      if (cid) m[cid] = (m[cid] || 0) + 1;
    });
    return m;
  }, [payables]);

  // Spostamento fornitori tra categorie: la scrittura DB (suppliers.default_cost_category_id
  // + riallineamento payables) avviene nel pannello; qui aggiorniamo lo stato IN MEMORIA
  // così il pannello resta aperto (fetchData toglierebbe di mezzo tutta la pagina via `loading`).
  const applySupplierMove = useCallback((movedSuppliers: SupLite[], targetCatId: string) => {
    const ids = new Set(movedSuppliers.map(s => s.id).filter(Boolean) as string[]);
    const vats = new Set(movedSuppliers.flatMap(s => [s.vat_number, s.partita_iva]).filter(Boolean) as string[]);
    const names = new Set(movedSuppliers.flatMap(s => [s.ragione_sociale, s.name]).filter(Boolean) as string[]);
    setSuppliers(prev => prev.map(s => (s.id && ids.has(s.id)) ? { ...s, default_cost_category_id: targetCatId } as AnyRow : s));
    setPayables(prev => prev.map(p => {
      const match = (p.supplier_id && ids.has(p.supplier_id))
        || (p.supplier_vat && vats.has(p.supplier_vat))
        || (p.suppliers?.ragione_sociale && names.has(p.suppliers.ragione_sociale))
        || (p.suppliers?.name && names.has(p.suppliers.name));
      return match ? { ...p, cost_category_id: targetCatId } : p;
    }));
  }, []);

  // Carica incassi reali lazy quando il tab Incassi viene aperto.
  // IMPORTANTE: le importazioni EC vanno in DUE tabelle diverse:
  //   - ImportHub -> cash_movements (campo 'date')
  //   - TesoreriaManuale -> bank_transactions (campo 'transaction_date')
  // Query separate (non Promise.all) perche' una puo' fallire per mancanza
  // di FK: se una va in errore NON blocca l'altra. Nessun embed SQL
  // (bank_accounts(...)) — lookup client-side sul bankAccounts gia' caricato.
  async function loadBankIncomes() {
    if (bankIncomes.length > 0 || !COMPANY_ID) return;
    setBankIncomesLoading(true);
    try {
      const rows: AnyRow[] = [];

      try {
        const { data, error } = await supabase
          .from('bank_transactions')
          .select('id, transaction_date, description, amount, bank_account_id')
          .eq('company_id', COMPANY_ID!)
          .gt('amount', 0)
          .order('transaction_date', { ascending: false })
          .limit(2000);
        if (error) throw error;
        for (const r of (data || [])) {
          rows.push({
            id: 'bt_' + r.id,
            transaction_date: r.transaction_date,
            description: r.description,
            amount: r.amount,
            bank_account_id: r.bank_account_id,
          });
        }
      } catch (e: unknown) {
        console.warn('bank_transactions incomes:', (e as Error).message);
      }

      try {
        const { data, error } = await supabase
          .from('cash_movements')
          .select('id, date, description, amount, bank_account_id')
          .eq('company_id', COMPANY_ID!)
          .gt('amount', 0)
          .order('date', { ascending: false })
          .limit(2000);
        if (error) throw error;
        for (const r of (data || [])) {
          rows.push({
            id: 'cm_' + r.id,
            transaction_date: r.date,
            description: r.description,
            amount: r.amount,
            bank_account_id: r.bank_account_id,
          });
        }
      } catch (e: unknown) {
        console.warn('cash_movements incomes:', (e as Error).message);
      }

      // Arricchisci con bank_name dal lookup sul bankAccounts gia' caricato
      const bankMap = new Map<string, AnyRow>((bankAccounts || []).map(b => [String(b.id), b]));
      for (const r of rows) {
        const b = r.bank_account_id ? bankMap.get(String(r.bank_account_id)) : undefined;
        if (b) {
          r.bank_accounts = { bank_name: nomeConto(b as unknown as ContoConSigla), account_name: b.account_name };
        }
      }

      rows.sort((a, b) => new Date(String(b.transaction_date || 0)).getTime() - new Date(String(a.transaction_date || 0)).getTime());
      setBankIncomes(rows);
    } catch (err: unknown) {
      console.warn('load bank incomes:', (err as Error).message);
      setBankIncomes([]);
    } finally {
      setBankIncomesLoading(false);
    }
  }

  // Pre-filtra per fornitore se arrivi da Scheda Contabile con ?supplier=ID
  useEffect(() => {
    if (!urlSupplier || !COMPANY_ID) return;
    (async () => {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(urlSupplier);
      const supQuery = supabase.from('suppliers').select('name, ragione_sociale') as unknown as { eq: (k: string, v: string) => { maybeSingle: () => Promise<{ data: { name?: string | null; ragione_sociale?: string | null } | null }> } };
      const { data: sup } = await supQuery.eq(isUuid ? 'id' : 'slug', urlSupplier).maybeSingle();
      if (sup) {
        const supLite = sup as { name?: string | null; ragione_sociale?: string | null };
        const name = supLite.name || supLite.ragione_sociale || '';
        setSearchTerm(name);
        // Rimuovi il filtro data per mostrare tutte le fatture del fornitore
        setDateRange({ start: '2020-01-01', end: '2030-12-31' });
      }
    })();
  }, [urlSupplier, COMPANY_ID]);

  // Auto-allineamento categorie al caricamento (D4)
  useEffect(() => {
    if (!COMPANY_ID) return;
    (async () => {
      const { data, error } = await supabase.rpc('align_payable_categories', { p_company_id: COMPANY_ID });
      if (!error && data > 0) {
        console.log(`[Scadenzario] Allineate ${data} categorie fornitore`);
        fetchData(); // ricarica dati con le categorie aggiornate
      }
    })();
  }, [COMPANY_ID]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = () => { setCategoryDropdownId(null); setStatusDropdownId(null); };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  // Handler: update category con propagazione a tutte le fatture dello stesso fornitore
  // Gestisce sia payables con supplier_id che senza (match per supplier_name/supplier_vat)
  const handleSetCategory = async (payableId: string, categoryId: string) => {
    const payable = payables.find(p => p.id === payableId);
    if (!payable) return;

    // 1. Aggiorna la fattura specifica
    const { error: err1 } = await supabase
      .from('payables')
      .update({ cost_category_id: categoryId })
      .eq('id', payableId);
    if (err1) { console.error('Errore aggiornamento payable:', err1); return; }

    let propagatedCount = 0;
    const supplierName = payable.suppliers?.ragione_sociale || payable.suppliers?.name || '';
    const supplierVat = payable.supplier_vat || '';

    if (payable.supplier_id) {
      // 2a. Ha supplier_id — aggiorna direttamente il fornitore
      await supabase
        .from('suppliers')
        .update({ default_cost_category_id: categoryId })
        .eq('id', payable.supplier_id);

      // 3a. Propaga a tutte le fatture dello stesso supplier_id senza categoria
      const { count } = await supabase
        .from('payables')
        .update({ cost_category_id: categoryId })
        .eq('supplier_id', payable.supplier_id)
        .is('cost_category_id', null);
      propagatedCount = count || 0;
    } else if (supplierVat) {
      // 2b. Senza supplier_id ma con P.IVA — trova il fornitore per P.IVA
      const { data: matchedSupplier } = await supabase
        .from('suppliers')
        .select('id')
        .eq('company_id', COMPANY_ID!)
        .or(`vat_number.eq.${supplierVat},partita_iva.eq.${supplierVat}`)
        .limit(1)
        .maybeSingle();

      if (matchedSupplier) {
        await supabase
          .from('suppliers')
          .update({ default_cost_category_id: categoryId })
          .eq('id', matchedSupplier.id);
      }

      // 3b. Propaga a tutte le payables con stessa P.IVA senza categoria
      const { count } = await supabase
        .from('payables')
        .update({ cost_category_id: categoryId })
        .eq('supplier_vat', supplierVat)
        .eq('company_id', COMPANY_ID!)
        .is('cost_category_id', null);
      propagatedCount = count || 0;
    } else if (supplierName) {
      // 2c. Senza supplier_id e senza P.IVA — match per nome
      const { data: matchedSupplier } = await supabase
        .from('suppliers')
        .select('id')
        .eq('company_id', COMPANY_ID!)
        .or(`name.eq.${supplierName},ragione_sociale.eq.${supplierName}`)
        .limit(1)
        .maybeSingle();

      if (matchedSupplier) {
        await supabase
          .from('suppliers')
          .update({ default_cost_category_id: categoryId })
          .eq('id', matchedSupplier.id);
      }

      // 3c. Propaga a tutte le payables con stesso nome senza categoria
      const { count } = await supabase
        .from('payables')
        .update({ cost_category_id: categoryId })
        .eq('supplier_name', supplierName)
        .eq('company_id', COMPANY_ID!)
        .is('cost_category_id', null);
      propagatedCount = count || 0;
    }

    // Aggiorna UI locale — match per supplier_id, supplier_vat, o supplier_name
    setPayables(prev => prev.map(p => {
      if (p.id === payableId) return { ...p, cost_category_id: categoryId };
      if (p.cost_category_id) return p; // già categorizzata, non sovrascrivere
      // Match per supplier_id
      if (payable.supplier_id && p.supplier_id === payable.supplier_id) {
        return { ...p, cost_category_id: categoryId };
      }
      // Match per P.IVA
      if (supplierVat && p.supplier_vat === supplierVat) {
        return { ...p, cost_category_id: categoryId };
      }
      // Match per nome fornitore
      if (supplierName && (p.suppliers?.name === supplierName || p.suppliers?.ragione_sociale === supplierName)) {
        return { ...p, cost_category_id: categoryId };
      }
      return p;
    }));

    setCategoryDropdownId(null);
    setCategorySearch('');

    const catName = categories.find(c => c.id === categoryId)?.name || 'categoria';
    const displayName = supplierName || 'fornitore';
    toast({ type: 'info', message: `Categoria "${catName}" applicata a ${displayName}${propagatedCount > 0 ? ` e propagata a ${propagatedCount} fatture` : ''}` });
  };

  // Nome operatore per la registrazione in partitario (payable_actions)
  const operatorName = ([profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim())
    || profile?.email || 'Operatore';

  // Chiusura manuale TRACCIATA: chiude la fattura (totale o PARZIALE) e registra
  // SEMPRE la riga in partitario (payable_actions) con dicitura "Chiusa a mano" e
  // data di chiusura. Nessuna chiusura muta.
  //   - closeAmount === residuo (o undefined) → chiusura TOTALE: status='pagato'
  //   - closeAmount < residuo               → chiusura PARZIALE: status='parziale'
  const closePayableManually = async (payableId: string, closeDate: string, reason: string | null, closeAmount?: number): Promise<boolean> => {
    // Chiusura ATOMICA lato DB (audit A44). Prima si calcolava
    //   amount_paid = amount_paid_LOCALE + importo
    // con amount_paid_LOCALE preso dallo stato React (foto all'apertura pagina):
    // con più operatrici in parallelo (o la riconciliazione bancaria) quel valore era
    // STALE e il salvataggio CANCELLAVA il pagamento registrato nel frattempo da
    // un'altra (lost update). Ora la RPC blocca la riga (SELECT ... FOR UPDATE), legge
    // amount_paid FRESCO dal DB e incrementa in transazione. Gestisce anche le note di
    // credito e scrive la riga di audit in payable_actions lato server.
    // Cast: la RPC è nuova e non ancora nei tipi generati (database.ts).
    const { data, error } = await supabase.rpc('close_payable_manually' as never, {
      p_id: payableId,
      p_close_date: closeDate,
      p_reason: reason || null,
      p_amount: (closeAmount === undefined || !Number.isFinite(closeAmount)) ? null : closeAmount,
      p_operator: operatorName,
    } as never);
    if (error) {
      toast({ type: 'error', message: `Errore chiusura manuale: ${error.message}` });
      return false;
    }
    // Valori AUTOREVOLI restituiti dal DB → aggiorno lo stato locale senza ricalcolare
    // da un dato stale. La RPC restituisce una riga (RETURNS TABLE).
    const row = (Array.isArray(data) ? data[0] : data) as {
      status?: string; amount_paid?: number; amount_remaining?: number;
      payment_date?: string | null; closed_manually?: boolean; manual_close_reason?: string | null;
    } | undefined;
    if (row) {
      setPayables(prev => prev.map(p => p.id === payableId
        ? recomputeResiduo({ ...p,
            status: row.status ?? p.status,
            amount_paid: row.amount_paid ?? p.amount_paid,
            amount_remaining: row.amount_remaining ?? p.amount_remaining,
            payment_date: row.payment_date ?? closeDate,
            closed_manually: row.closed_manually ?? true,
            manual_close_reason: row.manual_close_reason ?? (reason || null),
            compensazione: null,
            payment_bank_account_id: null,
            payment_bank_name: null,
            // Realtà pagamento: chiusura a mano. Allinea subito la colonna CONTO
            // (operatore + data) senza attendere il refetch della vista.
            payment_source: 'manuale',
            payment_real_bank_name: null,
            last_action_by: operatorName || p.last_action_by || null })
        : p));
    }
    return true;
  };

  // Apre la modale "Chiudi a mano" precompilando data (oggi) e importo (residuo).
  // Per le note di credito l'importo e' fisso = valore assoluto della NC.
  const openManualCloseModal = (p: AnyRow) => {
    setStatusDropdownId(null);
    setManualCloseModal({ open: true, payable: p });
    setManualCloseDate(todayYMD());
    setManualCloseReason('');
    const gross = Number(p.gross_amount ?? 0) || 0;
    const isNC = p.status === 'nota_credito' || gross < 0;
    const amount = isNC ? creditNoteResidual(p) : (Number(p.amount_remaining ?? gross) || 0);
    setManualCloseAmount(amount ? String(amount.toFixed(2)) : '');
  };

  // Scadenze fiscali (righe `fiscal_<uuid>`, _isFiscal): si segnano pagate SEMPRE
  // chiedendo quale addebito di banca le ha pagate, con la stessa finestra di
  // Scadenze fiscali (components/PagaScadenzaFiscale). Non passano mai da
  // close_payable_manually, che vuole l'id di un payable vero.
  const nomiBanche = useMemo(() => {
    const m: Record<string, string> = {};
    bankAccounts.forEach(b => { if (b.id) m[String(b.id)] = nomeConto(b, '—'); });
    return m;
  }, [bankAccounts]);
  const pagaFiscale = usePagaScadenzaFiscale({ companyId: COMPANY_ID, bankNames: nomiBanche, onFatto: fetchData });
  const segnaFiscalePagata = pagaFiscale.segnaPagata;
  const scadenzaFiscaleDaRiga = (p: AnyRow): ScadenzaFiscaleDaPagare | null => {
    const id = String(p.id || '');
    if (!p._isFiscal || !id.startsWith('fiscal_')) return null;
    const realId = id.substring('fiscal_'.length);
    const fd = fiscalDeadlines.find(f => String(f.id) === realId);
    return {
      id: realId,
      title: (fd?.title as string | null | undefined) ?? (p.invoice_number as string | null | undefined) ?? null,
      amount: (fd?.amount as number | null | undefined) ?? (Number(p.gross_amount) || 0),
      due_date: (fd?.due_date as string | null | undefined) ?? (p.due_date as string | null | undefined) ?? null,
    };
  };
  const pagaRigaFiscale = (p: AnyRow) => {
    setStatusDropdownId(null);
    const dl = scadenzaFiscaleDaRiga(p);
    if (dl) pagaFiscale.segnaPagata(dl);
  };
  const legaRigaFiscale = (p: AnyRow) => {
    const dl = scadenzaFiscaleDaRiga(p);
    if (dl) pagaFiscale.legaAllaBanca(dl);
  };

  // Handler: update status inline. La transizione a 'pagato' viene SEMPRE
  // instradata sulla chiusura tracciata (registra in partitario), cosi' nessuna
  // fattura si chiude piu' senza traccia contabile.
  const handleSetStatus = async (payableId: string, newStatus: string) => {
    // Riga fiscale: lo stato vive su fiscal_deadlines, non su payables.
    if (payableId.startsWith('fiscal_')) {
      const riga = fiscalAsPayables.find(r => r.id === payableId);
      if (newStatus === 'pagato') { if (riga) pagaRigaFiscale(riga); else setStatusDropdownId(null); return; }
      const fd = fiscalDeadlines.find(f => `fiscal_${f.id}` === payableId);
      if (fd?.bank_transaction_id) {
        // Agganciata a un addebito: cambiare lo stato da qui lascerebbe il movimento
        // riconciliato su una scadenza riaperta.
        toast({ type: 'warning', message: 'Questa scadenza è legata a un addebito di banca: lo stato non si cambia da qui.' });
        setStatusDropdownId(null);
        return;
      }
      const { error } = await supabase.from('fiscal_deadlines')
        .update({ status: mapStatusToFiscal(newStatus) } as never)
        .eq('id', payableId.substring('fiscal_'.length));
      if (error) toast({ type: 'error', message: 'Errore aggiornamento stato: ' + error.message });
      else fetchData();
      setStatusDropdownId(null);
      return;
    }
    if (newStatus === 'pagato') {
      const today = todayYMD();
      await closePayableManually(payableId, today, null);
      setStatusDropdownId(null);
      return;
    }
    const { error } = await supabase
      .from('payables')
      .update({ status: newStatus } as never)
      .eq('id', payableId);
    if (!error) {
      setPayables(prev => prev.map(p => p.id === payableId ? { ...p, status: newStatus } : p));
    }
    setStatusDropdownId(null);
  };

  // Handler: submit della modale "Chiudi a mano"
  const handleManualCloseSubmit = async () => {
    if (!manualCloseModal.payable?.id || !manualCloseDate) return;
    const grossMC = Number(manualCloseModal.payable.gross_amount ?? 0) || 0;
    const isNC = manualCloseModal.payable.status === 'nota_credito' || grossMC < 0;

    // Nota di credito → chiusura totale (importo fisso = |NC|), nessun parziale.
    if (isNC) {
      setIsSaving(true);
      const ok = await closePayableManually(manualCloseModal.payable.id, manualCloseDate, manualCloseReason.trim() || null);
      setIsSaving(false);
      if (ok) {
        toast({ type: 'success', message: 'Nota di credito chiusa a mano — registrata in AVERE nel partitario' });
        setManualCloseModal({ open: false, payable: null });
        setManualCloseDate(''); setManualCloseReason(''); setManualCloseAmount('');
      }
      return;
    }

    const remaining = Number(manualCloseModal.payable.amount_remaining ?? manualCloseModal.payable.gross_amount ?? 0) || 0;
    const parsed = parseFloat((manualCloseAmount || '').replace(',', '.'));
    const amount = Number.isFinite(parsed) ? parsed : remaining;
    if (amount <= 0 || amount > remaining + 0.005) {
      toast({ type: 'error', message: `Importo non valido: deve essere tra 0 e ${fmt(remaining)} €` });
      return;
    }
    setIsSaving(true);
    const ok = await closePayableManually(manualCloseModal.payable.id, manualCloseDate, manualCloseReason.trim() || null, amount);
    setIsSaving(false);
    if (ok) {
      const isFull = amount >= remaining - 0.005;
      toast({ type: 'success', message: isFull ? 'Fattura chiusa a mano e registrata in partitario' : `Chiusura parziale di ${fmt(amount)} € registrata in partitario` });
      setManualCloseModal({ open: false, payable: null });
      setManualCloseDate('');
      setManualCloseReason('');
      setManualCloseAmount('');
    }
  };

  // Una scadenza e' "riapribile" quando risulta chiusa: pagata/parziale, chiusa a
  // mano, chiusa in via provvisoria (RiBa) o agganciata a un movimento bancario.
  // Le righe fiscali e quelle annullate non si riaprono da qui.
  const isReopenable = (p: AnyRow): boolean => {
    if (!p.id || p._isFiscal) return false;
    if (p.status === 'annullato') return false;
    const gross = Number(p.gross_amount ?? 0) || 0;
    const isNC = p.status === 'nota_credito' || gross < 0;
    // NC: chiusa a mano OPPURE con una quota gia' consumata in compensazione (amount_paid < 0).
    if (isNC) return Boolean(p.closed_manually) || Math.abs(Number(p.amount_paid) || 0) > 0.005;
    return p.status === 'pagato'
      || p.status === 'parziale'
      || Boolean(p.closed_manually)
      || Boolean(p.is_provisional_paid)
      || p.payment_source === 'movimento';
  };

  // Apre la modale di conferma riapertura.
  const openReopenModal = (p: AnyRow) => {
    setStatusDropdownId(null);
    setReopenModal({ open: true, payable: p });
    setReopenReason('');
  };

  // Handler: compensa fattura ↔ NC (RPC atomica compensate_payable_with_credit_note).
  // Importo = min(residuo fattura, credito NC) di default, modificabile verso il basso:
  // la fattura si chiude a mano (pagato o parziale), la NC consuma la quota e si chiude
  // solo a credito zero. Nessun movimento bancario. Valori autorevoli dal DB.
  const handleNcCompSubmit = async () => {
    const src = ncCompModal.source;
    if (!src?.id || !ncCompTargetId || !ncCompDate) return;
    const target = payables.find(x => x.id === ncCompTargetId);
    if (!target?.id) return;
    const inv = isNcRow(src) ? target : src;
    const nc = isNcRow(src) ? src : target;
    const max = ncCompMaxAmount(inv, nc);
    const parsed = parseFloat((ncCompAmount || '').replace(',', '.'));
    const amount = Number.isFinite(parsed) ? +parsed.toFixed(2) : max;
    if (!(amount > 0 && amount <= max + 0.005)) {
      toast({ type: 'error', message: `Inserisci un importo tra 0 e ${fmt(max)} €` });
      return;
    }
    setIsSaving(true);
    // Cast: RPC nuova (migration 170), non ancora nei tipi generati (database.ts).
    const { data, error } = await supabase.rpc('compensate_payable_with_credit_note' as never, {
      p_payable_id: inv.id,
      p_credit_note_id: nc.id,
      p_amount: Math.min(amount, max),
      p_date: ncCompDate,
      p_reason: ncCompReason.trim() || null,
      p_operator: operatorName,
    } as never);
    setIsSaving(false);
    if (error) {
      toast({ type: 'error', message: `Errore compensazione: ${error.message}` });
      return;
    }
    type Side = {
      id?: string; status?: string; amount_paid?: number; amount_remaining?: number;
      payment_date?: string | null; closed_manually?: boolean; manual_close_reason?: string | null; residual?: number;
    };
    const res = (data || {}) as { amount?: number; invoice?: Side; credit_note?: Side };
    const applySide = (row: AnyRow, side?: Side): AnyRow => !side ? row : ({
      ...row,
      status: side.status ?? row.status,
      amount_paid: side.amount_paid ?? row.amount_paid,
      amount_remaining: side.amount_remaining ?? row.amount_remaining,
      residuo_aperto: side.amount_remaining ?? row.amount_remaining,
      payment_date: side.payment_date ?? null,
      closed_manually: side.closed_manually ?? row.closed_manually,
      manual_close_reason: side.manual_close_reason ?? row.manual_close_reason,
      payment_bank_account_id: null,
      payment_bank_name: null,
      payment_source: side.closed_manually ? 'manuale' : row.payment_source,
      payment_real_bank_name: null,
      last_action_by: operatorName || row.last_action_by || null,
    });
    setPayables(prev => prev.map(x => x.id === inv.id ? applySide(x, res.invoice) : (x.id === nc.id ? applySide(x, res.credit_note) : x)));
    const residual = Number(res.credit_note?.residual ?? 0);
    const invRem = Number(res.invoice?.amount_remaining ?? 0);
    toast({ type: 'success', message: `Compensati ${fmt(Number(res.amount ?? amount))} € tra fattura ${inv.invoice_number || ''} e NC ${nc.invoice_number || ''}`
      + (invRem > 0.005 ? ` — la fattura resta parziale per ${fmt(invRem)} €` : '')
      + (residual > 0.005 ? ` — credito NC residuo ${fmt(residual)} €` : '') });
    setNcCompModal({ open: false, source: null });
    setNcCompTargetId(''); setNcCompAmount(''); setNcCompReason('');
    // Ricarico la vista: residui "in sospeso", badge NC e totali dipendono dai link.
    fetchData();
  };

  // Handler: riapre la scadenza chiusa (RPC atomica reopen_payable). Riporta la
  // fattura ad aperta, libera l'eventuale movimento bancario e riapre le NC
  // compensate. Registra la riga di audit in partitario.
  const handleReopenSubmit = async () => {
    const p = reopenModal.payable;
    if (!p?.id) return;
    setIsSaving(true);
    // Cast: RPC nuova, non ancora nei tipi generati (database.ts).
    const { data, error } = await supabase.rpc('reopen_payable' as never, {
      p_id: p.id,
      p_reason: reopenReason.trim() || null,
      p_operator: operatorName,
    } as never);
    setIsSaving(false);
    if (error) {
      toast({ type: 'error', message: `Errore riapertura: ${error.message}` });
      return;
    }
    const row = (Array.isArray(data) ? data[0] : data) as {
      status?: string; amount_paid?: number; amount_remaining?: number;
      payment_date?: string | null; closed_manually?: boolean;
      undone_reconciliations?: number; reopened_credit_notes?: number; reopened?: boolean;
    } | undefined;
    if (row && row.reopened === false) {
      toast({ type: 'info', message: 'La scadenza non risultava chiusa: niente da riaprire' });
      setReopenModal({ open: false, payable: null });
      setReopenReason('');
      return;
    }
    if (row) {
      setPayables(prev => prev.map(x => x.id === p.id
        ? recomputeResiduo({ ...x,
            status: row.status ?? x.status,
            amount_paid: row.amount_paid ?? 0,
            amount_remaining: row.amount_remaining ?? x.amount_remaining,
            payment_date: null,
            closed_manually: row.closed_manually ?? false,
            manual_close_reason: null,
            compensazione: null,
            is_provisional_paid: false,
            provisional_paid_at: null,
            payment_source: null,
            payment_real_bank_name: null,
            payment_movement_date: null,
            last_action_by: operatorName || x.last_action_by || null })
        : x));
    }
    const freed = Number(row?.undone_reconciliations ?? 0);
    const ncs = Number(row?.reopened_credit_notes ?? 0);
    const extra = [
      freed > 0 ? `${freed} movimento/i liberato/i (da riabbinare)` : '',
      ncs > 0 ? `${ncs} nota/e di credito riaperta/e` : '',
    ].filter(Boolean).join(' · ');
    const wasNC = p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0;
    toast({ type: 'success', message: `${wasNC ? 'Nota di credito riaperta' : 'Fattura riaperta'}${extra ? ' — ' + extra : ''}` });
    setReopenModal({ open: false, payable: null });
    setReopenReason('');
    // Le NC compensate (o le fatture compensate da questa NC) sono cambiate lato DB:
    // ricarico la vista cosi' credito residuo, stati e badge tornano coerenti.
    if (ncs > 0 || wasNC) fetchData();
  };

  // Filter payables
  // Convert fiscal deadlines to payable-like objects for unified view
  const fiscalAsPayables = useMemo<AnyRow[]>(() => {
    return fiscalDeadlines.map((fd): AnyRow => ({
      id: `fiscal_${fd.id}`,
      _isFiscal: true,
      _fiscalType: (fd.deadline_type as string | null) || null,
      _fiscalCode: (fd.f24_code as string | null) || null,
      _fiscalPeriod: (fd.tax_period as string | null) || null,
      // Addebito di banca che l'ha pagata (migration 165): vuoto su una pagata = «da legare alla banca».
      _fiscalBankTxId: (fd.bank_transaction_id as string | null) || null,
      invoice_number: (fd.title as string | null) || (fd.deadline_type as string | null),
      invoice_date: (fd.created_at as string | null),
      due_date: (fd.due_date as string | null),
      original_due_date: (fd.due_date as string | null),
      gross_amount: Number(fd.amount) || 0,
      amount_paid: fd.status === 'paid' ? (Number(fd.amount) || 0) : 0,
      amount_remaining: fd.status === 'paid' ? 0 : (Number(fd.amount) || 0),
      status: fd.status === 'paid' ? 'pagato' : fd.status === 'overdue' ? 'scaduto' : fd.status === 'upcoming' ? 'in_scadenza' : 'da_pagare',
      payment_method: (fd.payment_method as string | null) || 'f24',
      // Disposizione (distinta) — speculare a payables: la scadenza fiscale può entrare
      // in distinta come una fattura. Campi popolati alla "Conferma distinta".
      disposizione_date: (fd.disposizione_date as string | null) ?? null,
      disposizione_bank_name: (() => {
        const bid = fd.disposizione_bank_account_id ? String(fd.disposizione_bank_account_id) : '';
        return bid ? nomeConto(bankAccounts.find(b => String(b.id) === bid)) || null : null;
      })(),
      payment_bank_account_id: (fd.disposizione_bank_account_id as string | null) ?? null,
      outlet_id: null,
      outlet_name: '',
      cost_center: 'fiscale',
      notes: (fd.notes as string | null) || '',
      days_to_due: fd.due_date ? Math.round((new Date(String(fd.due_date)).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null,
      urgency: null,
      priority: null,
      supplier_id: null,
      supplier_iban: '',
      supplier_vat: '',
      suppliers: { name: `📋 ${(fd.deadline_type as string | null)?.toUpperCase() || 'Fiscale'}`, ragione_sociale: (fd.title as string | null) || (fd.deadline_type as string | null), category: 'fiscale' },
      last_action_type: null,
      last_action_note: null,
      last_action_date: null,
      cash_movement_id: null,
      cost_category_id: null,
      verified: false,
    }));
  }, [fiscalDeadlines, bankAccounts]);

  const filteredPayables = useMemo(() => {
    // Combine sources based on TYPE filter (default '' = fornitori + fiscali).
    // 'incassi' usa una tabella dedicata (bank_transactions in entrata), quindi
    // qui resta sull'unione: il ramo incassi non legge questa lista.
    // NB: un payable con nominativo classificato "Fiscale"/"Interno" (tipo scelto
    // in "Aggiungi scadenza", es. una TARI pagata con F24) vive in `payables` ma è
    // a tutti gli effetti una scadenza fiscale/interna: va mostrato sotto "Fiscali
    // / Interni", non tra i Fornitori. Prima veniva classificato solo per tabella
    // di provenienza, quindi una TARI/F24 creata a mano spariva dal filtro
    // "Fiscali / Interni" (sembrava non creata). Classifico per categoria del
    // nominativo, non solo per tabella.
    const isFiscalePayable = (p: AnyRow) =>
      FISCAL_INTERNAL_CATEGORIES.has(String(p.suppliers?.category || '').toLowerCase());
    let source: AnyRow[] = [];
    if (typeFilter === 'fornitori') source = payables.filter(p => !isFiscalePayable(p));
    else if (typeFilter === 'fiscali') source = [...payables.filter(isFiscalePayable), ...fiscalAsPayables];
    else source = [...payables, ...fiscalAsPayables];

    return source.filter((p) => {
      // Le note di credito (status 'nota_credito' / importo negativo) RESTANO visibili
      // nello Scadenzario: hanno importo negativo e scalano il dovuto per fornitore
      // (passivo che riduce la quota da pagare). Non sono pagabili (no checkbox).

      // Escludi annullati per default — visibili SOLO se utente filtra esplicitamente 'annullato'
      if (p.status === 'annullato' && selectedStatus !== 'annullato') return false;

      // Stato speciale 'In sospeso': scadenze con una quota disposta e non ancora
      // riscontrata (pending > 0). Le disposizioni già saldate escono da questa vista.
      if (selectedStatus === 'in_distinta' && !((Number(p.disposizione_amount_pending) || 0) > 0.005)) return false;

      // NB: esclusione delle pagate per default applicata in displayPayables
      // (sotto), NON qui — displayPayables è derivato DOPO questo useMemo, causa
      // ReferenceError TDZ runtime "Cannot access Y before initialization".

      const matchOutlet = !selectedOutlet || p.outlet_id === selectedOutlet;
      const matchStatus = !selectedStatus
        || selectedStatus === 'all' // "Tutti gli stati": include le pagate
        || selectedStatus === 'in_distinta' // gestito sopra
        || (selectedStatus === 'da_saldare' && p.status !== 'pagato')
        || (selectedStatus === RIBA_PROVVISORIE_FILTER && p.status === 'pagato_provvisorio' && isRibaMethod(p.payment_method as string | null))
        || (selectedStatus !== 'da_saldare' && p.status === selectedStatus);
      const matchSearch = !searchTerm || (p.invoice_number || '').toLowerCase().includes(searchTerm.toLowerCase()) || (p.suppliers?.ragione_sociale || p.suppliers?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || (p.notes || '').toLowerCase().includes(searchTerm.toLowerCase());
      // Filtro data: applica SOLO se start/end sono valorizzati (string non
      // vuota e date valide). Prima filtrava tutto out quando start='' perche'
      // new Date('') = Invalid Date e i confronti restituivano false.
      const dueDate = p.due_date ? new Date(p.due_date) : null;
      const startD = dateRange.start ? new Date(dateRange.start) : null;
      const endD = dateRange.end ? new Date(dateRange.end) : null;
      let matchDate = true;
      if (dueDate && !isNaN(dueDate.getTime())) {
        if (startD && !isNaN(startD.getTime()) && dueDate < startD) matchDate = false;
        if (endD && !isNaN(endD.getTime()) && dueDate > endD) matchDate = false;
      }

      let matchMethodGroup = true;
      if (selectedMethodGroup) {
        matchMethodGroup = p.payment_method === selectedMethodGroup;
      }

      return matchOutlet && matchStatus && matchSearch && matchDate && matchMethodGroup;
    });
  }, [payables, fiscalAsPayables, typeFilter, selectedOutlet, selectedStatus, searchTerm, dateRange, selectedMethodGroup]);

  // KPIs
  const kpis = useMemo(() => {
    // Gli addebiti automatici a carta escono dal conto da soli il 20 del mese
    // successivo: non c'e' niente da disporre e non devono gonfiare i totali di
    // "quanto c'e' da pagare". Erano gia' tolti dalla lista (displayPayables) ma
    // non da questi numeri, e il totale risultava piu' alto del dovuto.
    // Restano visibili, con conteggio e importo, nel chip "In attesa carta".
    const daDisporre = filteredPayables.filter((p) => p.status !== 'addebito_automatico');

    const totalDuePending = daDisporre
      .filter((p) => p.status !== 'pagato' && p.due_date && new Date(p.due_date) <= today)
      .reduce((sum, p) => sum + (p.amount_remaining || 0), 0);

    const totalOverdue = daDisporre
      .filter((p) => p.status === 'scaduto')
      .reduce((sum, p) => sum + (p.amount_remaining || 0), 0);

    const nextSevenDays = daDisporre
      .filter((p) => {
        if (!p.due_date) return false;
        const d = new Date(p.due_date);
        return d >= today && d <= new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000) && p.status !== 'pagato';
      })
      .reduce((sum, p) => sum + (p.amount_remaining || 0), 0);

    const totalToPay = daDisporre
      .filter((p) => p.status !== 'pagato')
      .reduce((sum, p) => sum + (p.amount_remaining || 0), 0);

    const cashShortfall = totalToPay > cashPosition ? totalToPay - cashPosition : 0;

    // Reconciliation: how many paid payables have cash_movement_id
    const paidPayables = filteredPayables.filter(p => p.status === 'pagato');
    const reconciledCount = paidPayables.filter(p => p.cash_movement_id).length;
    const paidCount = paidPayables.length;

    return {
      totalDuePending,
      totalOverdue,
      nextSevenDays,
      totalToPay,
      cashShortfall,
      availableCash: cashPosition,
      reconciledCount,
      paidCount,
    };
  }, [filteredPayables, cashPosition, today]);

  // Fatture IN SOSPESO = disposte in distinta, in attesa di riscontro bancario.
  // Conteggio/totale globali (indipendenti dal filtro attivo), per l'accesso rapido.
  const suspendedInfo = useMemo(() => {
    // "In sospeso" = fatture con una quota DISPOSTA e non ancora riscontrata (pending > 0).
    // Una volta che l'acconto è pagato/riconciliato la sua quota esce da qui (pending torna
    // a 0) e resta solo l'eventuale residuo ancora da disporre, contato fra le Aperte.
    const list = payables.filter(p => (Number(p.disposizione_amount_pending) || 0) > 0.005);
    return { count: list.length, total: list.reduce((s, p) => s + (Number(p.disposizione_amount_pending) || 0), 0) };
  }, [payables]);

  // Addebiti automatici: carte (MP08 / categorie a carta, addebito il 20 del mese
  // successivo) e addebiti diretti SDD/RID, che escono alla loro data per mandato.
  // Nessuno dei due è un pagamento da disporre: tolti dalla lista attiva e dai
  // totali, richiamabili col chip dedicato.
  const autoDebitInfo = useMemo(() => {
    const list = payables.filter(p => p.status === 'addebito_automatico');
    return { count: list.length, total: list.reduce((s, p) => s + (Number(p.amount_remaining) || 0), 0) };
  }, [payables]);

  // RiBa chiuse in via provvisoria alla scadenza (in attesa di distinta o
  // movimento bancario). Residuo = 0 (pagate), quindi il totale usa il lordo.
  // Solo le RiBa: carte, contanti e addebiti diretti hanno la loro chiusura
  // provvisoria (R15/R24) ma non vanno contati qui (05/11/2026: 92 righe, 7 RiBa).
  const provisionalInfo = useMemo(() => {
    const list = payables.filter(p => p.status === 'pagato_provvisorio' && isRibaMethod(p.payment_method as string | null));
    return { count: list.length, total: list.reduce((s, p) => s + (Number(p.gross_amount) || 0), 0) };
  }, [payables]);
  // Rate chiuse in via provvisoria, per fattura: la rata provvisoria esce dalla
  // lista, quindi si segnala sulle rate ancora aperte della stessa fattura.
  const provisionalByInvoice = useMemo(() => provisionalRatesByInvoice(payables), [payables]);
  const canManageRiba = profile?.role === 'super_advisor' || profile?.role === 'contabile';
  const [ribaDistintaOpen, setRibaDistintaOpen] = useState(false);
  const [ribaNcOpen, setRibaNcOpen] = useState(false);

  // Chiude in blocco lo STORICO RiBa gia' scaduto (due_date < 06/08/2026) in via
  // provvisoria. L'automatico copre solo il futuro: questo e' il recupero manuale.
  const handleCloseRibaBacklog = useCallback(async () => {
    if (!(await conferma({ titolo: 'Chiudere in via provvisoria le RiBa storiche?', testo: 'Tutte le RiBa storiche già scadute e ancora aperte. Si riaprono da sole appena arriva una distinta o un movimento bancario. L’operazione è reversibile.', ok: 'Chiudi in via provvisoria' }))) return;
    const { data, error } = await supabase.rpc('rpc_riba_provisional_close_backlog' as never);
    if (error) { toast({ type: 'error', message: 'Errore: ' + error.message }); return; }
    const n = (data as { riba_provisional_closed?: number } | null)?.riba_provisional_closed ?? 0;
    toast({ type: n > 0 ? 'success' : 'info', message: n > 0 ? `${n} scadenze RiBa chiuse in via provvisoria` : 'Nessuna RiBa storica da chiudere' });
    fetchData();
  }, [toast, fetchData]);

  // Totali per singolo metodo di pagamento (stessa base filtrata dei KPI)
  type MethodAgg = { key: string; label: string; total: number; count: number }
  const methodTotals = useMemo<MethodAgg[]>(() => {
    // Come sopra: gli addebiti a carta non sono pagamenti da disporre, quindi
    // non compaiono nel riepilogo per metodo (starebbero sotto "Carta di credito"
    // facendo somma diversa dal totale da pagare).
    const activePays = filteredPayables.filter(p => p.status !== 'pagato' && p.status !== 'annullato' && p.status !== 'addebito_automatico');
    const map: Record<string, MethodAgg> = {};
    activePays.forEach(p => {
      const m = p.payment_method || 'altro';
      const labels = paymentMethodLabels as Record<string, string>;
      if (!map[m]) map[m] = { key: m, label: labels[m] || m, total: 0, count: 0 };
      map[m].total += (p.amount_remaining || 0);
      map[m].count += 1;
    });
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [filteredPayables]);

  // Monthly data
  const monthlyData = useMemo(() => {
    const months: Array<{ month: string; scadenze: number }> = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(today);
      d.setMonth(d.getMonth() + i);
      const monthStart = new Date(d.getFullYear(), d.getMonth(), 1);
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);

      const total = payables
        .filter((p) => {
          if (!p.due_date) return false;
          const dueDate = new Date(p.due_date);
          return dueDate >= monthStart && dueDate <= monthEnd && p.status !== 'pagato';
        })
        .reduce((sum, p) => sum + (p.amount_remaining || 0), 0);

      months.push({
        month: d.toLocaleDateString('it-IT', { month: 'short' }),
        scadenze: Math.round(total / 1000),
      });
    }
    return months;
  }, [payables, today]);

  // Category data
  const categoryData = useMemo(() => {
    const cats: Record<string, number> = {};
    payables.forEach((p) => {
      const category = p.suppliers?.category || 'altro';
      cats[category] = (cats[category] || 0) + (p.amount_remaining || 0);
    });
    return Object.entries(cats).map(([name, value]) => ({
      name,
      value: Math.round(value / 1000),
    }));
  }, [payables]);

  // Handlers
  const handleCreateInvoice = useCallback(async (invoiceData: InvoiceFormState) => {
    // Validazione minima (niente dialog nativi): nominativo + scadenze + importo.
    const newName = (invoiceData.newSupplierName || '').trim();
    if (!invoiceData.supplierId && !newName) { toast({ type: 'warning', message: 'Indica un fornitore esistente o un nuovo nominativo.' }); return; }
    // Le scadenze arrivano già calcolate dalle REGOLE INTERNE (piano del fornitore o
    // default aziendale "a vista"), ma restano correggibili a mano: qui validiamo il minimo.
    const rate = Array.isArray(invoiceData.rate) ? invoiceData.rate.filter(r => r && r.dueDate) : [];
    if (rate.length === 0) { toast({ type: 'warning', message: 'Indica almeno una scadenza di pagamento.' }); return; }
    if (!(Number(invoiceData.grossAmount) > 0)) { toast({ type: 'warning', message: 'Indica un importo maggiore di zero.' }); return; }
    // La somma delle rate deve quadrare col totale (tolleranza 1 cent).
    const sumRate = rate.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    if (Math.abs(sumRate - Number(invoiceData.grossAmount)) > 0.01) {
      toast({ type: 'warning', message: `La somma delle rate (€ ${sumRate.toFixed(2)}) non corrisponde all'importo totale (€ ${Number(invoiceData.grossAmount).toFixed(2)}).` });
      return;
    }
    const firstDue = rate[0].dueDate;
    const isRecurring = !!invoiceData.frequency && invoiceData.frequency !== 'una_tantum';
    if (isRecurring && !invoiceData.costCenter) { toast({ type: 'warning', message: `Per una scadenza ricorrente scegli il centro di costo / ${pdvLabels.pointOfSaleLower}.` }); return; }
    try {
      // 0) Nominativo NON a sistema: creo un'anagrafica leggera (nome + tipo scelto
      //    come categoria) così è riutilizzabile e il tipo resta salvato.
      let supplierId = invoiceData.supplierId;
      if (!supplierId && newName) {
        const { data: newSup, error: supErr } = await supabase.from('suppliers').insert([{
          company_id: COMPANY_ID,
          ragione_sociale: newName,
          name: newName,
          category: invoiceData.supplierType || 'fornitore',
          is_active: true,
        } as never]).select('id');
        if (supErr || !newSup?.[0]) {
          toast({ type: 'error', message: 'Errore nel creare il nominativo: ' + (supErr?.message || 'sconosciuto') });
          return;
        }
        supplierId = String((newSup[0] as { id?: string }).id || '');
        // Aggiorno la lista locale così compare subito nelle ricerche successive.
        setSuppliers(prev => [...prev, { id: supplierId, name: newName, ragione_sociale: newName, category: invoiceData.supplierType || 'fornitore' } as AnyRow]);
      }
      const effectiveName = newName
        || (suppliers.find(s => s.id === supplierId)?.ragione_sociale
          || suppliers.find(s => s.id === supplierId)?.name || '') as string;

      // 0b) Nominativo «Fiscale» o «Interno», scadenza singola: si salva in
      //     fiscal_deadlines come dalla pagina Scadenze fiscali, così NZ e Zago
      //     lavorano allo stesso modo (Patrizio, 16/12/2026). Le ricorrenti restano
      //     sul percorso di sempre (ricorrenza + payables), che alimenta le stime.
      const categoriaNominativo = newName
        ? (invoiceData.supplierType || 'fornitore')
        : String(suppliers.find(s => s.id === supplierId)?.category || '');
      if (!isRecurring && eCategoriaFiscale(categoriaNominativo)) {
        const righe = righeFiscali({
          companyId: String(COMPANY_ID),
          nome: effectiveName,
          numero: invoiceData.invoiceNumber,
          rate,
          metodo: invoiceData.paymentMethod,
          note: 'Aggiunta dallo Scadenzario.',
          creataDa: profile?.id ?? null,
        });
        // Doppioni: fiscal_deadlines non ha il trigger dei payables, quindi la stessa
        // scadenza (stesso titolo e stessa data, non annullata) non si inserisce due volte.
        const { data: gia, error: giaErr } = await supabase.from('fiscal_deadlines')
          .select('title, due_date')
          .eq('company_id', String(COMPANY_ID))
          .neq('status', 'cancelled')
          .in('title', righe.map(r => r.title))
          .in('due_date', righe.map(r => r.due_date));
        if (giaErr) {
          toast({ type: 'error', message: 'Errore nel controllo delle scadenze fiscali: ' + giaErr.message });
          return;
        }
        const chiavi = new Set(((gia || []) as { title: string; due_date: string }[]).map(g => `${g.title}|${g.due_date}`));
        if (righe.some(r => chiavi.has(`${r.title}|${r.due_date}`))) {
          toast({ type: 'warning', message: `Nessuna nuova scadenza: «${righe[0].title}» con quella data c'è già fra le scadenze fiscali.` });
          return;
        }
        const { error: fiscErr } = await supabase.from('fiscal_deadlines').insert(righe as never);
        if (fiscErr) {
          toast({ type: 'error', message: 'Errore creazione scadenza fiscale: ' + fiscErr.message });
          return;
        }
        setModals(prev => ({ ...prev, invoice: { open: false, data: null } }));
        toast({ type: 'success', message: `Scadenza fiscale creata${righe.length > 1 ? ` (${righe.length} rate)` : ''}: la trovi qui e in Scadenze fiscali.` });
        fetchData();
        return;
      }

      // 1) Se ricorrente, crea PRIMA la ricorrenza (così posso collegarla alla
      //    payable): il link recurring_cost_id permette la cancellazione a
      //    cascata — niente più ricorrenze fantasma in cashflow/stime.
      let recurringId: string | null = null;
      let recurringMsg = '';
      if (isRecurring) {
        const supplierName = effectiveName;
        const dueDay = firstDue ? new Date(firstDue).getDate() : 1;
        const { data: recData, error: recErr } = await supabase.from('recurring_costs').insert([{
          company_id: COMPANY_ID,
          cost_center: invoiceData.costCenter,
          description: [supplierName, invoiceData.invoiceNumber].filter(Boolean).join(' · ') || 'Scadenza ricorrente',
          amount: invoiceData.grossAmount,
          frequency: invoiceData.frequency,
          day_of_month: Math.min(28, Math.max(1, dueDay)),
          payment_method: invoiceData.paymentMethod || 'bonifico_ordinario',
          supplier_name: supplierName || null,
          start_date: firstDue,
          end_date: invoiceData.endDate || null,
          is_active: true,
        } as never]).select('id');
        if (recErr) {
          toast({ type: 'error', message: 'Errore nel registrare la ricorrenza: ' + recErr.message });
          return;
        }
        recurringId = (recData?.[0] as { id?: string } | undefined)?.id ?? null;
        recurringMsg = ' — ricorrenza registrata in Ricorrenze';
      }

      // 2) Crea le scadenze: una payable per rata. Con rata unica lascio
      //    installment_number/total a null (coerente con le fatture a rata singola
      //    esistenti); la ricorrenza si collega solo alla prima rata (come il bridge A-Cube).
      const nRate = rate.length;
      const rows = rate.map((r, idx) => ({
        company_id: COMPANY_ID,
        supplier_id: supplierId,
        supplier_name: effectiveName || null,
        invoice_number: invoiceData.invoiceNumber,
        // NULL = fattura (il default di sempre): si scrive solo se è altro.
        document_type: invoiceData.documentType && invoiceData.documentType !== 'fattura' ? invoiceData.documentType : null,
        invoice_date: invoiceData.invoiceDate,
        due_date: r.dueDate,
        original_due_date: r.dueDate,
        gross_amount: Number(r.amount) || 0,
        amount_remaining: Number(r.amount) || 0,
        payment_method: toDbPaymentMethod(invoiceData.paymentMethod),
        installment_number: nRate > 1 ? idx + 1 : null,
        installment_total: nRate > 1 ? nRate : null,
        recurring_cost_id: idx === 0 ? recurringId : null,
      }));
      // .select('id'): il trigger fn_prevent_duplicate_payable può scartare una riga
      // (RETURN NULL) senza dare errore quando esiste già la stessa scadenza a mano
      // (stesso numero e fornitore). Senza contare le righe salvate la pagina diceva
      // «Scadenza creata» anche quando non c'era niente di nuovo (proforma 505, 04/12/2026).
      const { data: salvate, error: payErr } = await supabase.from('payables').insert(rows as never).select('id');
      if (payErr) {
        // Rollback ricorrenza per non lasciare orfani.
        if (recurringId) await supabase.from('recurring_costs').delete().eq('id', recurringId);
        toast({ type: 'error', message: 'Errore creazione scadenza: ' + payErr.message });
        return;
      }

      const nSalvate = Array.isArray(salvate) ? salvate.length : 0;
      if (nSalvate < rows.length && invoiceData.invoiceNumber) {
        // Nessuna riga salvata: la ricorrenza appena creata resterebbe senza scadenze
        // (oggi non capita, la rata 1 con recurring_cost_id il trigger la lascia passare).
        if (nSalvate === 0 && recurringId) await supabase.from('recurring_costs').delete().eq('id', recurringId);
        // Cerco la scadenza già presente che il database ha tenuto al posto della nuova.
        let q = supabase.from('payables')
          .select('id, status, notes, gross_amount, amount_paid, due_date, invoice_date, installment_number')
          .eq('company_id', String(COMPANY_ID)).is('electronic_invoice_id', null)
          .eq('invoice_number', invoiceData.invoiceNumber);
        q = supplierId ? q.eq('supplier_id', supplierId) : q.eq('supplier_name', effectiveName);
        const { data: esistenti } = await q;
        const gia = (esistenti || []) as { id: string; status: string | null; notes: string | null; gross_amount: number | null; amount_paid: number | null; due_date: string | null; invoice_date: string | null; installment_number: number | null }[];
        const annullate = gia.filter(g => g.status === 'annullato');
        const doc = `${invoiceData.invoiceNumber}${effectiveName ? ` di ${effectiveName}` : ''}`;
        setModals(prev => ({ ...prev, invoice: { open: false, data: null } }));

        if (nSalvate === 0 && rows.length === 1 && annullate.length === 1 && gia.length === 1) {
          const vecchia = annullate[0];
          const motivo = motivoAnnullamento(vecchia.notes);
          const ok = await askConfirm(
            `La scadenza ${doc} esiste già ed è annullata${motivo ? ` (motivo: ${motivo})` : ''}, quindi non ne è stata creata una nuova.\n\n`
            + `Vuoi ripristinarla con l'importo e la scadenza che hai appena inserito (${fmt(rows[0].gross_amount)}, scadenza ${fmtDate(rows[0].due_date)})?`,
          );
          if (!ok) {
            toast({ type: 'warning', message: `Nessuna scadenza creata: la ${doc} resta annullata.` });
            fetchData();
            return;
          }
          // Ripristino: si riapre la riga esistente (mai una seconda riga con lo
          // stesso numero, l'indice unico non esclude le annullate).
          const pagato = Number(vecchia.amount_paid) || 0;
          const lordo = Number(rows[0].gross_amount) || 0;
          const chi = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || profile?.email || '';
          const nota = `${todayYMD().split('-').reverse().join('/')}: annullamento revocato dallo Scadenzario`
            + `${chi ? ` (${chi})` : ''}, ricreata a mano`
            + `${motivo ? `; il motivo dell'annullamento era «${motivo}»` : ''}.`;
          const { error: upErr } = await supabase.from('payables').update({
            status: 'da_pagare',
            due_date: rows[0].due_date,
            gross_amount: lordo,
            amount_remaining: Math.max(0, lordo - pagato),
            invoice_date: rows[0].invoice_date || vecchia.invoice_date,
            notes: [vecchia.notes, nota].filter(Boolean).join(' | '),
          } as never).eq('id', vecchia.id).eq('status', 'annullato');
          if (upErr) {
            toast({ type: 'error', message: 'Ripristino non riuscito: ' + upErr.message });
          } else {
            toast({ type: 'success', message: `Scadenza ${doc} ripristinata.` });
          }
          fetchData();
          return;
        }

        if (gia.length === 0) {
          // Nessuna scadenza a mano con quel numero: il database ha scartato la riga perché
          // la stessa scadenza c'è già, nata dalla fattura elettronica (migration 579).
          toast({ type: 'warning', message: `Nessuna nuova scadenza: la ${doc} c'è già, è arrivata con la fattura elettronica. La trovi nello Scadenzario cercando il numero.` });
        } else if (gia.length > 0 && annullate.length < gia.length) {
          toast({ type: 'info', message: `La scadenza ${doc} esisteva già: è stata aggiornata con i dati inseriti, non ne è stata creata una seconda.` });
        } else {
          toast({ type: 'warning', message: `Nessuna nuova scadenza: la ${doc} esiste già${annullate.length ? ' ed è annullata' : ''}. La trovi nello Scadenzario con il filtro di stato «Annullato».` });
        }
        fetchData();
        return;
      }

      setModals(prev => ({ ...prev, invoice: { open: false, data: null } }));
      toast({ type: 'success', message: (rate.length > 1 ? `${rate.length} rate create` : 'Scadenza creata') + recurringMsg + '.' });
      fetchData();
    } catch (error) {
      console.error('Error creating scadenza:', error);
      toast({ type: 'error', message: 'Errore creazione scadenza: ' + (error instanceof Error ? error.message : String(error)) });
    }
  }, [COMPANY_ID, suppliers, toast, pdvLabels, askConfirm, profile]);

  type SupplierData = {
    name: string; vat?: string; fiscal?: string; iban?: string; category?: string; paymentMethod?: string
    paymentTerms?: number; paymentBase?: string; primaScadenzaGg?: number; numeroRate?: number
  }
  const handleCreateSupplier = useCallback(async (supplierData: SupplierData) => {
    try {
      // Il piano scadenze scelto nel modal (modalita': 30/60, 30/60/90/120, 90/120 …)
      // viene salvato subito: le fatture di questo fornitore nascono con le rate giuste.
      const { data } = await supabase.from('suppliers').insert([{
        company_id: COMPANY_ID,
        ragione_sociale: supplierData.name,
        name: supplierData.name,
        partita_iva: supplierData.vat,
        codice_fiscale: supplierData.fiscal,
        iban: supplierData.iban,
        category: supplierData.category,
        payment_method: toDbPaymentMethod(supplierData.paymentMethod),
        payment_terms: supplierData.paymentTerms ?? null,
        payment_base: supplierData.paymentBase || null,
        prima_scadenza_gg: supplierData.paymentBase ? (supplierData.primaScadenzaGg ?? 0) : null,
        numero_rate: supplierData.paymentBase ? (supplierData.numeroRate || 1) : null,
        is_active: true,
      } as never]).select();

      if (data) {
        setSuppliers([...suppliers, ...(data as AnyRow[])]);
        setModals({ ...modals, supplier: { open: false, data: null } });
      }
    } catch (error) {
      console.error('Error creating supplier:', error);
    }
  }, [suppliers, modals, COMPANY_ID]);

  type ScheduleData = { id: string; amount?: number; due_date?: string; status?: string; amount_paid?: number; document_type?: string }
  // Mapping bidirezionale status payables <-> fiscal_deadlines
  const mapStatusToFiscal = (payableStatus?: string): string => {
    switch (payableStatus) {
      case 'pagato': return 'paid';
      case 'parziale': return 'pending';
      case 'scaduto': return 'overdue';
      case 'in_scadenza': return 'upcoming';
      case 'annullato': return 'cancelled';
      default: return 'pending';
    }
  };

  const handleEditSchedule = useCallback(async (scheduleData: ScheduleData) => {
    setIsSaving(true);
    try {
      const newAmount = Number(scheduleData.amount) || 0;
      const newPaid = Number(scheduleData.amount_paid) || 0;
      // Dispatch: scadenza fiscale (id fiscal_xxx) → tabella fiscal_deadlines
      //          scadenza normale (uuid) → tabella payables
      if (scheduleData.id.startsWith('fiscal_')) {
        const realId = scheduleData.id.substring('fiscal_'.length);
        const fd = fiscalDeadlines.find(f => String(f.id) === realId);
        // «Pagato» su una scadenza fiscale non ancora pagata: si salvano importo e data
        // e poi si chiede quale addebito l'ha pagata (stessa finestra di Scadenze fiscali),
        // invece di scrivere lo stato pagato senza movimento.
        const daPagare = mapStatusToFiscal(scheduleData.status) === 'paid' && fd?.status !== 'paid';
        // Come in handleSetStatus: una scadenza legata a un addebito non si riapre da qui,
        // altrimenti il movimento resterebbe riconciliato su una scadenza da pagare.
        if (fd?.bank_transaction_id && mapStatusToFiscal(scheduleData.status) !== 'paid') {
          toast({ type: 'warning', message: 'Questa scadenza è legata a un addebito di banca: lo stato non si cambia da qui.' });
          return;
        }
        const { error } = await supabase.from('fiscal_deadlines').update({
          amount: newAmount,
          due_date: scheduleData.due_date,
          ...(daPagare ? {} : { status: mapStatusToFiscal(scheduleData.status), amount_paid: newPaid }),
        } as never).eq('id', realId);
        if (error) throw new Error(error.message);
        if (daPagare) {
          setModals({ ...modals, editSchedule: { open: false, schedule: null } });
          await segnaFiscalePagata({
            id: realId,
            title: (fd?.title as string | null | undefined) ?? null,
            amount: newAmount,
            due_date: scheduleData.due_date ?? (fd?.due_date as string | null | undefined) ?? null,
          });
          fetchData();
          return;
        }
      } else {
        const { error } = await supabase.from('payables').update({
          gross_amount: newAmount,
          due_date: scheduleData.due_date,
          status: scheduleData.status,
          amount_remaining: Math.max(0, newAmount - newPaid),
          amount_paid: newPaid,
        } as never).eq('id', scheduleData.id);
        if (error) throw new Error(error.message);
        // Tipo documento: si scrive solo se cambiato (NULL = fattura). Vale per
        // il documento intero, quindi anche per le altre rate dello stesso
        // documento (stesso fornitore, numero e data).
        const orig = modals.editSchedule.schedule as AnyRow | null;
        const prevType = (orig?.document_type as string | null) || 'fattura';
        const nextType = scheduleData.document_type || 'fattura';
        if (orig && nextType !== prevType) {
          const dbType = nextType === 'fattura' ? null : nextType;
          const num = String(orig.invoice_number || '').trim();
          let q = supabase.from('payables').update({ document_type: dbType } as never);
          q = num && num !== '-' && orig.supplier_id && orig.invoice_date
            ? q.eq('supplier_id', orig.supplier_id as string).eq('invoice_number', num).eq('invoice_date', orig.invoice_date as string)
            : q.eq('id', scheduleData.id);
          const { error: dtErr } = await q;
          if (dtErr) throw new Error(dtErr.message);
        }
      }
      setModals({ ...modals, editSchedule: { open: false, schedule: null } });
      toast({ type: 'success', message: `Scadenza aggiornata: € ${newAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}` });
      fetchData();
    } catch (error) {
      console.error('Error updating schedule:', error);
      toast({ type: 'error', message: 'Errore salvataggio: ' + (error instanceof Error ? error.message : String(error)) });
    } finally {
      setIsSaving(false);
    }
  }, [modals, fetchData, toast, fiscalDeadlines, segnaFiscalePagata]);

  // Rimanda scadenza: aggiorna due_date e resetta status a 'da_pagare' (se era scaduto)
  // Dispatch fiscal_deadlines vs payables
  const handleRinviaSchedule = useCallback(async (scheduleId: string, newDueDate: string) => {
    if (!newDueDate) return;
    setIsSaving(true);
    try {
      if (scheduleId.startsWith('fiscal_')) {
        const realId = scheduleId.substring('fiscal_'.length);
        const { error } = await supabase.from('fiscal_deadlines').update({
          due_date: newDueDate,
          status: 'pending',
        } as never).eq('id', realId);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from('payables').update({
          due_date: newDueDate,
          status: 'da_pagare',
        } as never).eq('id', scheduleId);
        if (error) throw new Error(error.message);
      }
      toast({ type: 'success', message: `Scadenza rimandata al ${new Date(newDueDate).toLocaleDateString('it-IT')}` });
      setRinviaModal({ open: false, scheduleId: null, currentDueDate: null, invoiceNumber: null });
      setRinviaCustomDate('');
      fetchData();
    } catch (err) {
      toast({ type: 'error', message: 'Errore rimando: ' + (err instanceof Error ? err.message : String(err)) });
    } finally {
      setIsSaving(false);
    }
  }, [toast, fetchData]);

  // cascadeRecurring: se valorizzato, elimina anche la ricorrenza collegata
  // (così stime on-the-fly e cashflow si aggiornano da soli, niente fantasmi).
  const handleDeleteSchedule = useCallback(async (scheduleId: string, cascadeRecurringId?: string | null) => {
    setIsSaving(true);
    try {
      // Dispatch fiscal vs payable
      if (scheduleId.startsWith('fiscal_')) {
        const realId = scheduleId.substring('fiscal_'.length);
        const { error } = await supabase.from('fiscal_deadlines').update({ status: 'cancelled' } as never).eq('id', realId);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from('payables').update({ status: 'annullato' } as never).eq('id', scheduleId);
        if (error) throw new Error(error.message);
      }
      if (cascadeRecurringId) {
        const { error: recErr } = await supabase.from('recurring_costs').delete().eq('id', cascadeRecurringId);
        if (recErr) throw new Error(recErr.message);
      }
      setModals({ ...modals, deleteConfirm: { open: false, scheduleId: null, invoiceNumber: null, recurringCostId: null } });
      toast({ type: 'success', message: cascadeRecurringId ? 'Scadenza e ricorrenza eliminate' : 'Scadenza annullata' });
      fetchData();
    } catch (error) {
      console.error('Error deleting schedule:', error);
      toast({ type: 'error', message: 'Errore cancellazione: ' + (error instanceof Error ? error.message : String(error)) });
    } finally {
      setIsSaving(false);
    }
  }, [modals, fetchData]);

  // Inline-edit importo: dispatch fiscal_deadlines vs payables
  const handleInlineSaveAmount = useCallback(async (payableId: string, newValue: string) => {
    const newAmount = parseFloat(newValue.replace(',', '.'));
    if (isNaN(newAmount) || newAmount < 0) {
      toast({ type: 'error', message: 'Importo non valido' });
      setInlineEditAmountId(null);
      return;
    }
    try {
      if (payableId.startsWith('fiscal_')) {
        const realId = payableId.substring('fiscal_'.length);
        const { error } = await supabase.from('fiscal_deadlines').update({ amount: newAmount } as never).eq('id', realId);
        if (error) throw new Error(error.message);
      } else {
        const p = payables.find(x => x.id === payableId);
        const currentPaid = Number(p?.amount_paid) || 0;
        const { error } = await supabase.from('payables').update({
          gross_amount: newAmount,
          amount_remaining: Math.max(0, newAmount - currentPaid),
        } as never).eq('id', payableId);
        if (error) throw new Error(error.message);
      }
      toast({ type: 'success', message: `Importo aggiornato a € ${newAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}` });
      setInlineEditAmountId(null);
      fetchData();
    } catch (err) {
      toast({ type: 'error', message: 'Errore aggiornamento importo: ' + (err instanceof Error ? err.message : String(err)) });
      setInlineEditAmountId(null);
    }
  }, [payables, toast, fetchData]);

  // ───── DISTINTA DI RIMBORSO ─────
  // Le righe dell'anteprima nella forma che serve ai controlli e alla mail del rimborso.
  const rimborsoRighe = useMemo<RigaRimborso[]>(() => {
    if (!confirmResult) return [];
    return confirmResult.results.map((r, i) => ({
      fornitore: r.fornitore, fattura: r.fattura, importo: r.importo, bankId: r.bankId || '',
      conNoteCredito: Array.isArray(confirmResult.items[i]?.ncUsi) ? Boolean(confirmResult.items[i]?.ncUsi?.length) : Boolean(confirmResult.items[i]?.ncIds?.length),
      fiscale: Boolean(confirmResult.items[i]?.isFiscal),
    }));
  }, [confirmResult]);
  const rimborsoErrore = rimborso.attivo ? controllaRimborso(rimborso, rimborsoRighe) : null;
  // Oggetto e testo della mail: quelli del rimborso (un bonifico alla persona) quando
  // il rimborso è acceso e completo, altrimenti quelli della distinta ai fornitori.
  const distintaEmail = useMemo(() => {
    if (!confirmResult) return { subject: '', body: '' };
    if (rimborso.attivo && !rimborsoErrore) {
      const banca = confirmResult.banks[0];
      return emailRimborso({
        dataStr: new Date().toLocaleDateString('it-IT'),
        dati: rimborso,
        banca: { nome: banca?.bankName || 'N/D', iban: banca?.iban || '' },
        righe: rimborsoRighe,
        fmt,
      });
    }
    return { subject: confirmResult.emailSubject, body: confirmResult.emailBody };
  }, [confirmResult, rimborso, rimborsoErrore, rimborsoRighe]);

  // Ogni modifica al rimborso cambia la mail: il passo «invia la mail» riparte.
  const cambiaRimborso = (patch: Partial<{ attivo: boolean } & DatiRimborso>) => {
    setRimborso(prev => {
      const next = { ...prev, ...patch };
      // Nome già rimborsato in passato e IBAN ancora vuoto: lo ripropongo.
      if (patch.nome !== undefined && !next.iban.trim()) {
        const noto = rimborsiNoti.find(n => n.nome.trim().toLowerCase() === next.nome.trim().toLowerCase());
        if (noto) next.iban = noto.iban;
      }
      return next;
    });
    setEmailSent(false);
    setEmailManualConfirmed(false);
    if (patch.attivo && !rimborsiNotiCaricati.current) {
      rimborsiNotiCaricati.current = true;
      void (async () => {
        // Dove la tabella non c'è (migration 390 non applicata) la lettura dà errore:
        // si resta senza suggerimenti, niente di più.
        const { data, error } = await supabase
          .from('payable_reimbursements')
          .select('beneficiary_name, beneficiary_iban, created_at')
          .order('created_at', { ascending: false })
          .limit(200);
        if (error || !data) return;
        const visti = new Map<string, DatiRimborso>();
        for (const row of data as unknown as { beneficiary_name: string | null; beneficiary_iban: string | null }[]) {
          const nome = (row.beneficiary_name || '').trim();
          if (!nome || visti.has(nome.toLowerCase())) continue;
          visti.set(nome.toLowerCase(), { nome, iban: row.beneficiary_iban || '' });
        }
        setRimborsiNoti([...visti.values()]);
      })();
    }
  };

  // "Crea distinta" (bottom bar): costruisce SOLO l'anteprima (recap + email).
  // NESSUNA scrittura su DB qui: il salvataggio avviene solo con "Conferma distinta"
  // nel modale. Cosi' chiudere senza confermare non lascia righe "In distinta".
  const confirmPayments = async () => {
    if (selectedIds.size === 0) return;
    // Il previsionale non blocca mai. Oltre il saldo reale si chiede conferma
    // (può essere voluto: fido, incassi in arrivo), non si vieta.
    if (!(await confirmOverdraftIfNeeded())) return;
    // Guardia: la stessa nota di credito non può stare su due fatture della distinta.
    {
      const viste = new Map<string, string>();
      for (const id of selectedIds) {
        for (const nid of paymentPlan[id]?.ncIds || []) {
          if (viste.has(nid)) {
            const nc = payables.find(x => x.id === nid);
            toast({ type: 'error', message: `La nota di credito ${nc?.invoice_number || ''} è scalata su più fatture: lasciala su una sola e ricrea la distinta.` });
            return;
          }
          viste.set(nid, id);
        }
      }
    }
    setIsSaving(true);
    const results: ConfirmPayment[] = [];
    const items: DistintaItem[] = [];
    // Righe per comporre i bonifici: stesso indice di results e items.
    const righeBonifici: RigaDistinta[] = [];
    const dataStr = new Date().toLocaleDateString('it-IT');

    try {
      for (const id of selectedIds) {
        const plan = paymentPlan[id];
        // Le scadenze fiscali (id `fiscal_…`) stanno in una lista separata: cercale anche lì
        // così entrano davvero in distinta (anteprima, email, Storico), non solo nella barra saldi.
        const payable = payables.find(p => p.id === id) || fiscalAsPayables.find(p => p.id === id);
        if (!plan || !payable) continue;
        const isFiscal = payable._isFiscal === true;

        const bank = bankAccounts.find(b => b.id === plan.bankId);

        // Tipo ACCONTO/SALDO (con eventuale rata) + note di credito compensate.
        const { tipo: tipoKind, label: tipoLabel } = distintaTipo(payable, plan);
        const ncList = ncBreakdown(plan);
        // Causale NC per il bonifico (la scrive Sabrina): "al netto NC n.X del gg/mm/aaaa (importo)"
        // — con la data di emissione della nota di credito, sempre insieme a numero e importo.
        const ncNote = ncList.length
          ? `al netto ${ncList.map(n => `NC n.${n.num}${n.date ? ` del ${fmtDate(n.date)}` : ''} (${fmt(n.amt)})`).join(' e ')}`
          : '';
        // Note della mail: con NC scalate si apre con la fattura saldata
        // ("Saldo fattura N. 285 del 30/06/2026 — al netto NC n.92 ..."), poi l'eventuale nota libera.
        const composedNote = [
          notaDistintaNC(tipoKind, payable.invoice_number as string | null, payable.invoice_date as string | null, ncList),
          plan.note,
        ].filter(Boolean).join(' — ');

        // Riga da salvare alla conferma (la disposizione NON marca la fattura pagata:
        // resta aperta finche' il movimento non viene riconciliato). La nota include tipo
        // (ACCONTO/SALDO) e l'eventuale scalatura NC, così resta tracciata anche in Storico.
        items.push({
          payableId: id,
          bankId: plan.bankId || '',
          amount: plan.amount,
          status: (payable.status as string) || 'da_pagare',
          note: `Distinta del ${dataStr} — ${nomeConto(bank, 'N/D')} — ${tipoLabel}${ncNote ? ` — ${ncNote}` : ''}`,
          ncIds: plan.ncIds && plan.ncIds.length ? [...plan.ncIds] : undefined,
          // Sempre l'array, anche vuoto: vuoto vuol dire «le note spuntate qui sono passate ad altre fatture».
          ncUsi: Array.isArray(plan.ncUsi) ? plan.ncUsi.map(u => ({ ...u })) : undefined,
          isFiscal,
        });

        righeBonifici.push({
          idx: results.length,
          bankId: String(plan.bankId || ''),
          fornitoreChiave: isFiscal ? `fiscale:${id}` : chiaveFornitore(payable),
          fornitore: payable.suppliers?.ragione_sociale || payable.suppliers?.name || 'N/A',
          numero: String(payable.invoice_number || 's/n'),
          data: (payable.invoice_date as string | null) || null,
          tipo: tipoLabel,
          netto: Number(plan.amount) || 0,
          // Stesse note di ncBreakdown (causale salvata): ncUsi, o in ripiego ncIds.
          note: isFiscal ? [] : (plan.ncUsi || (plan.ncIds || []).map(nid => ({ ncId: nid, importo: (() => { const nc = payables.find(x => x.id === nid); return nc ? ncAmountOf(nc) : 0; })() })))
            .filter(u => payables.some(x => x.id === u.ncId))
            .map(u => {
              const nc = payables.find(x => x.id === u.ncId);
              return { ncId: u.ncId, numero: String(nc?.invoice_number || 'NC'), data: (nc?.invoice_date as string | null) || null, importo: u.importo };
            }),
          fiscale: isFiscal,
        });

        results.push({
          fornitore: payable.suppliers?.ragione_sociale || payable.suppliers?.name || 'N/A',
          fattura: String(payable.invoice_number ?? ''),
          importo: plan.amount,
          bankId: plan.bankId,
          banca: nomeConto(bank, 'N/D'),
          iban: bank?.iban || '',
          ibanBeneficiario: payable.supplier_iban || '',
          pivaBeneficiario: payable.supplier_vat || '',
          tipo: tipoLabel,
          metodo: (paymentMethodLabels as Record<string, string>)[payable.payment_method || ''] || '',
          note: composedNote,
        });
      }

      // Raggruppa per banca con saldi prima/dopo
      type BankAgg = { bankId: string; bonifici: Bonifico[]; bankName: string; iban: string; saldoIniziale: number; totalePagamenti: number; pagamenti: Array<typeof results[number]>; saldoFinale?: number }
      const bankMap: Record<string, BankAgg> = {};
      results.forEach(r => {
        if (!bankMap[r.bankId]) {
          const ba = bankAccounts.find(b => b.id === r.bankId);
          bankMap[r.bankId] = {
            bankId: String(r.bankId || ''),
            bankName: r.banca,
            iban: (ba?.iban as string) || '',
            saldoIniziale: Number(ba?.current_balance) || 0,
            totalePagamenti: 0,
            pagamenti: [],
            bonifici: [],
          };
        }
        bankMap[r.bankId].totalePagamenti += r.importo;
        bankMap[r.bankId].pagamenti.push(r);
      });
      // Calcola saldo finale per banca
      Object.values(bankMap).forEach(b => {
        b.saldoFinale = b.saldoIniziale - b.totalePagamenti;
      });
      const banks = Object.values(bankMap);
      const totaleComplessivo = results.reduce((s, r) => s + r.importo, 0);

      // Bonifici: pacchetti di al massimo 6 documenti per fornitore e banca, con la
      // causale che li cita tutti (src/lib/distintaBonifici.ts). Mail, anteprima e
      // Storico Distinte mostrano la stessa composizione.
      const bonifici = componiBonifici(righeBonifici);
      for (const bon of bonifici) {
        const banca = banks.find(x => x.bankId === bon.bankId);
        if (banca) banca.bonifici.push(bon);
        for (const i of bon.righe) {
          if (items[i]) { items[i].bonificoN = bon.n; items[i].causale = bon.causale; }
        }
      }
      const { subject: emailSubject, body: emailBody } = testoMailDistinta({
        dataStr,
        banche: banks.map(b => ({ nome: b.bankName, iban: b.iban, saldoIniziale: b.saldoIniziale, bonifici: b.bonifici })),
        beneficiario: (bon) => {
          const prime = bon.righe.map(i => results[i]).filter(Boolean);
          const r0 = prime[0];
          const noteLibere = [...new Set(bon.righe.map(i => paymentPlan[items[i]?.payableId || '']?.note).filter(Boolean) as string[])];
          return {
            piva: r0?.pivaBeneficiario || '',
            iban: r0?.ibanBeneficiario || '',
            metodo: r0?.metodo || '',
            note: noteLibere.join(' — '),
          };
        },
        fmt,
      });

      setConfirmResult({ results, banks, totaleComplessivo, emailBody, emailSubject, items } as unknown as NonNullable<ConfirmResult>);
      setDistintaSaved(false);
      setConfirmDiscardDistinta(false);
      setRimborso({ attivo: false, nome: '', iban: '' });
      // Nuova anteprima → il gate email riparte da zero: la mail va (ri)mandata.
      setEmailSent(false);
      setEmailManualConfirmed(false);
      setIsSaving(false);
      // NB: nessuna scrittura né fetchData qui — è solo l'anteprima.
    } catch (error) {
      console.error('Error building distinta preview:', error);
      toast({ type: 'error', message: 'Errore creazione anteprima distinta: ' + (error instanceof Error ? error.message : String(error)) });
      setIsSaving(false);
    }
  };

  // "Conferma distinta": salva le disposizioni (azione esplicita). Una fattura può avere
  // PIÙ disposizioni (acconto + residuo): l'anti-doppione non è più l'unicità dell'indice
  // ma una guardia sull'IMPORTO — la somma (già disposto + nuovo) non può superare il
  // residuo della fattura. Così un secondo invio identico o un importo oltre il residuo
  // viene saltato invece di sballare i conti.
  const confirmDistinta = async () => {
    if (!confirmResult || distintaSaved) return;
    const items = confirmResult.items || [];
    if (items.length === 0) return;
    if (rimborso.attivo && rimborsoErrore) {
      toast({ type: 'warning', message: rimborsoErrore });
      return;
    }
    setIsSaving(true);
    try {
      // Le fatture fornitori vanno in payable_actions; le scadenze fiscali (id `fiscal_…`)
      // su fiscal_deadlines (payable_actions ha FK a payables). Split.
      const payableItems = items.filter(it => !it.isFiscal);
      const fiscalItems = items.filter(it => it.isFiscal);
      // Guardia importo basata sulla quota PENDING corrente (già disposta e non ancora
      // saldata) per fattura: le disposizioni già pagate sono riflesse in amount_remaining
      // e NON vanno ricontate. pendingByPayable parte dal valore del payable in stato e si
      // aggiorna man mano (più righe stessa fattura nella stessa distinta).
      const pendingByPayable = new Map<string, number>();
      // Distinta a bonifici (migration 580): le righe confermate insieme hanno la stessa
      // distinta_id, e quelle dello stesso bonifico lo stesso bonifico_n, così lo Storico
      // le tiene separate dalle altre distinte del giorno e la riconciliazione abbina il
      // movimento al pacchetto intero. Dove le colonne non ci sono si salva come prima.
      const distintaId = crypto.randomUUID();
      let colonneBonifico = true;
      const conBonifico = (riga: Record<string, unknown>, it: DistintaItem) => colonneBonifico
        ? { ...riga, distinta_id: distintaId, bonifico_n: it.bonificoN ?? null, bonifico_causale: it.causale ?? null }
        : riga;
      const colonnaMancante = (e: { code?: string; message?: string } | null) =>
        Boolean(e && (e.code === '42703' || e.code === 'PGRST204' || /distinta_id|bonifico_/.test(e.message || '')));

      let inserted = 0, skipped = 0;
      const bonificiIncompleti = new Set<number>();
      const errors: string[] = [];
      if (rimborso.attivo) {
        // RIMBORSO: tutte le righe o nessuna. Il bonifico è uno e vale la somma: una
        // riga saltata lascerebbe una distinta che il movimento non può più chiudere.
        const nome = rimborso.nome.trim();
        for (const it of payableItems) {
          const pay = payables.find(p => p.id === it.payableId);
          const remaining = Number(pay?.amount_remaining) || 0;
          const pending = pendingByPayable.has(it.payableId)
            ? (pendingByPayable.get(it.payableId) as number)
            : (Number(pay?.disposizione_amount_pending) || 0);
          if ((Number(it.amount) || 0) <= 0 || pending + (Number(it.amount) || 0) > remaining + 0.01) {
            toast({ type: 'error', message: `La fattura ${pay?.invoice_number || ''} è già in una distinta o l'importo supera il residuo: toglila e ricrea la distinta di rimborso. Non è stato salvato niente.` });
            setIsSaving(false);
            return;
          }
          pendingByPayable.set(it.payableId, pending + (Number(it.amount) || 0));
        }
        // Chi viene rimborsato sta in una tabella a parte (nome e IBAN di una persona:
        // li legge solo l'amministrazione). 42P01 / PGRST205: la tabella non esiste su
        // questo gestionale.
        const { data: testata, error: testErr } = await supabase.from('payable_reimbursements').insert({
          company_id: COMPANY_ID,
          beneficiary_name: nome,
          beneficiary_iban: normalizzaIban(rimborso.iban) || null,
          bank_account_id: payableItems[0]?.bankId || null,
          total_amount: totaleRimborso(rimborsoRighe),
        } as never).select('id').single();
        if (testErr || !testata) {
          const manca = testErr?.code === '42P01' || testErr?.code === 'PGRST205';
          toast({ type: 'error', message: manca
            ? 'La distinta di rimborso non è ancora disponibile su questo gestionale. Non è stato salvato niente.'
            : `Distinta di rimborso non salvata: ${testErr?.message || 'errore sconosciuto'}` });
          setIsSaving(false);
          return;
        }
        const gruppo = (testata as { id: string }).id;
        const { error: rimbErr } = await supabase.from('payable_actions').insert(payableItems.map(it => ({
          payable_id: it.payableId,
          action_type: 'disposizione',
          old_status: it.status,
          new_status: it.status,
          amount: it.amount,
          bank_account_id: it.bankId || null,
          note: `Rimborso a ${nome}. ${it.note}`,
          rimborso_group_id: gruppo,
        })) as never);
        if (rimbErr) {
          // Le righe si salvano tutte insieme o nessuna: qui nessuna fattura è in distinta.
          toast({ type: 'error', message: `Distinta di rimborso non salvata, nessuna fattura è stata messa in distinta: ${rimbErr.message}` });
          setIsSaving(false);
          return;
        }
        for (const it of payableItems) {
          await supabase.from('payables').update({ payment_bank_account_id: it.bankId || null } as never).eq('id', it.payableId).is('payment_bank_account_id', null);
        }
        inserted = payableItems.length;
      } else
      for (const it of payableItems) {
        // Guardia: (pending corrente + questo) non deve superare il residuo della fattura.
        // Blocca i doppioni e le disposizioni oltre il dovuto (niente da disporre).
        const pay = payables.find(p => p.id === it.payableId);
        const remaining = Number(pay?.amount_remaining) || 0;
        const pending = pendingByPayable.has(it.payableId)
          ? (pendingByPayable.get(it.payableId) as number)
          : (Number(pay?.disposizione_amount_pending) || 0);
        if ((Number(it.amount) || 0) <= 0 || pending + (Number(it.amount) || 0) > remaining + 0.01) { skipped++; if (it.bonificoN) bonificiIncompleti.add(it.bonificoN); continue; }
        const riga = {
          payable_id: it.payableId,
          action_type: 'disposizione',
          old_status: it.status,
          new_status: it.status,
          amount: it.amount,
          bank_account_id: it.bankId || null,
          note: it.note,
        };
        let { error: actErr } = await supabase.from('payable_actions').insert(conBonifico(riga, it) as never);
        if (colonneBonifico && colonnaMancante(actErr)) {
          colonneBonifico = false;
          ({ error: actErr } = await supabase.from('payable_actions').insert(riga as never));
        }
        if (actErr) {
          errors.push(`${it.payableId}: ${actErr.message}`);
          continue;
        }
        pendingByPayable.set(it.payableId, pending + (Number(it.amount) || 0));
        // Banca attesa per la riconciliazione: la impostiamo solo la PRIMA volta (se assente),
        // per non sovrascrivere la banca dell'acconto quando si dispone il residuo su un'altra banca.
        await supabase.from('payables').update({ payment_bank_account_id: it.bankId || null } as never).eq('id', it.payableId).is('payment_bank_account_id', null);
        inserted++;
      }

      // SCADENZE FISCALI: la disposizione si registra su fiscal_deadlines (colonne
      // disposizione_*). UPDATE solo se non già in distinta (disposizione_date NULL) → dedup.
      for (const it of fiscalItems) {
        const realId = it.payableId.startsWith('fiscal_') ? it.payableId.substring('fiscal_'.length) : it.payableId;
        const valori: Record<string, unknown> = {
          disposizione_date: new Date().toISOString(),
          disposizione_bank_account_id: it.bankId || null,
          disposizione_amount: it.amount,
          disposizione_note: it.note,
        };
        const aggiorna = (v: Record<string, unknown>) => supabase
          .from('fiscal_deadlines')
          .update(v as never)
          .eq('id', realId)
          .is('disposizione_date', null)
          .select('id');
        let { data: updated, error: fErr } = await aggiorna(colonneBonifico
          ? { ...valori, disposizione_distinta_id: distintaId, disposizione_bonifico_n: it.bonificoN ?? null }
          : valori);
        if (colonneBonifico && colonnaMancante(fErr)) {
          colonneBonifico = false;
          ({ data: updated, error: fErr } = await aggiorna(valori));
        }
        if (fErr) { errors.push(`${it.payableId}: ${fErr.message}`); continue; }
        if (!updated || (updated as unknown[]).length === 0) { skipped++; continue; } // già in distinta
        inserted++;
      }

      // NOTE DI CREDITO: NON si chiudono qui. La compensazione è solo un'INTENZIONE finché
      // il bonifico netto non è realmente uscito e riconciliato. Alla Conferma la distinta
      // porta solo il netto + la causale (numeri NC) nella disposizione; la chiusura di
      // fattura e NC avviene insieme al momento della riconciliazione del movimento
      // bancario (o della chiusura a mano di normalizzazione). Vedi Passo 2.
      //
      // Passo 2: registro il LEGAME fattura↔NC (tabella payable_credit_note_links) così che,
      // quando il movimento netto viene riconciliato, la funzione reconcile_movement consumi
      // le NC e chiuda la fattura. Best-effort: se la tabella non esiste ancora (migration 090
      // non applicata) l'errore viene ignorato e la distinta resta valida comunque.
      try {
        // Il legame porta il credito DAVVERO scalato su quella fattura (ncUsi): una nota
        // più grande della fattura dove è stata spuntata passa, intera o divisa, alle altre
        // fatture dello stesso fornitore (regola del 16/12/2026). apply_credit_note_links
        // consuma solo l'importo del legame e lascia il resto sulla nota.
        const links = items.flatMap(it => noteDaLegare(it.ncUsi, it.ncIds, ncId => {
          const nc = payables.find(p => p.id === ncId);
          return nc ? ncAmountOf(nc) : 0;
        }).map(x => ({
          company_id: COMPANY_ID,
          payable_id: it.payableId,
          credit_note_payable_id: x.ncId,
          amount: x.importo, // credito scalato su questa fattura, non il lordo della NC
          status: 'pending',
          origin: 'distinta',
        })));
        if (links.length > 0) {
          const { error: linkErr } = await pcnlTable()
            .upsert(links, { onConflict: 'payable_id,credit_note_payable_id', ignoreDuplicates: true });
          if (linkErr && linkErr.code !== '42P01') {
            // 42P01 = tabella inesistente (migration non ancora applicata): silenzioso.
            console.warn('[distinta] legami NC non salvati:', linkErr.message);
          }
        }
      } catch (e) {
        console.warn('[distinta] legami NC: errore ignorato', e);
      }

      setIsSaving(false);
      if (errors.length > 0) {
        toast({ type: 'error', message: `Distinta salvata con errori: ${inserted} aggiunte, ${errors.length} fallite.` });
      } else if (rimborso.attivo) {
        toast({ type: 'success', message: `Distinta di rimborso confermata: ${inserted} fatture, un bonifico di ${fmt(totaleRimborso(rimborsoRighe))} € a ${rimborso.nome.trim()}. Si chiudono da sole quando il bonifico arriva in banca.` });
      } else if (skipped > 0) {
        const incompleti = [...bonificiIncompleti].sort((a, b) => a - b);
        toast({
          type: incompleti.length > 0 ? 'warning' : 'success',
          message: `Distinta confermata: ${inserted} aggiunte, ${skipped} già in distinta (saltate).`
            + (incompleti.length > 0
              ? ` Bonifico ${incompleti.join(', ')}: manca una scadenza rispetto alla mail, quando arriva in banca va abbinato a mano.`
              : ''),
        });
      } else {
        toast({ type: 'success', message: `Distinta confermata: ${inserted} scadenze in distinta.` });
      }
      setDistintaSaved(true);
      setSelectedIds(new Set());
      setPaymentPlan({});
      // Chiudi subito il pop-up dopo la conferma: la distinta è salvata, non deve
      // ripresentarsi. Azzero anche la bozza in localStorage così, tornando sulla
      // pagina o ricaricando, l'anteprima non viene ricostruita/ripristinata.
      setConfirmResult(null);
      setDistintaSaved(false);
      setRimborso({ attivo: false, nome: '', iban: '' });
      if (DRAFT_KEY) { try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage non disponibile */ } }
      fetchData();
    } catch (error) {
      console.error('Error confirming distinta:', error);
      toast({ type: 'error', message: 'Errore conferma distinta: ' + (error instanceof Error ? error.message : String(error)) });
      setIsSaving(false);
    }
  };

  // Chiusura effettiva dell'anteprima distinta (azzera stato + ricarica).
  const closeDistintaPreview = () => {
    setConfirmResult(null);
    setDistintaSaved(false);
    setConfirmDiscardDistinta(false);
    fetchData();
  };

  // Chiusura RICHIESTA (X / Esc): se la distinta non è ancora stata confermata
  // (passo 2), NON chiudere in silenzio — chiedi conferma, così l'anteprima non
  // si perde per errore dopo aver solo inviato l'email (passo 1). Se è già
  // confermata (o non c'è nulla da salvare), chiudi direttamente.
  const requestCloseDistinta = () => {
    if (confirmResult && !distintaSaved) {
      setConfirmDiscardDistinta(true);
      return;
    }
    closeDistintaPreview();
  };

  // "Rimuovi dalla distinta": cancella la SINGOLA riga disposizione di quel payable e
  // riporta davvero allo stato precedente azzerando payment_bank_account_id (la banca
  // attesa scritta dalla conferma distinta). Guardia lato DB: NON tocca la banca se la
  // scadenza è pagata/parziale o ha già una payment_date (banca dei flussi reali).
  const removeFromDistinta = async (payableId: string) => {
    try {
      // Scadenza fiscale: la disposizione è sulle colonne di fiscal_deadlines → le azzero.
      if (payableId.startsWith('fiscal_')) {
        const realId = payableId.substring('fiscal_'.length);
        const { error: fErr } = await supabase
          .from('fiscal_deadlines')
          .update({ disposizione_date: null, disposizione_bank_account_id: null, disposizione_amount: null, disposizione_note: null } as never)
          .eq('id', realId);
        if (fErr) {
          toast({ type: 'error', message: 'Errore rimozione dalla distinta: ' + fErr.message });
          return;
        }
        toast({ type: 'success', message: 'Scadenza rimossa dalla distinta.' });
        setRemoveDistintaModal(null);
        fetchData();
        return;
      }
      // Passo 2: rimuovo anche i legami NC↔fattura ancora 'pending' (l'intenzione di
      // compensazione decade con la distinta). Best-effort: ignoro se la tabella non c'è.
      try {
        await pcnlTable().delete().eq('payable_id', payableId).eq('status', 'pending');
      } catch { /* tabella assente o errore non bloccante */ }
      const { error } = await supabase
        .from('payable_actions')
        .delete()
        .eq('payable_id', payableId)
        .eq('action_type', 'disposizione');
      if (error) {
        toast({ type: 'error', message: 'Errore rimozione dalla distinta: ' + error.message });
        return;
      }
      // Azzero la banca attesa solo se la scadenza è ancora "aperta" (non pagata/parziale,
      // nessuna data pagamento): condizioni applicate nella query, niente race su stato stale.
      const { error: bankErr } = await supabase
        .from('payables')
        .update({ payment_bank_account_id: null } as never)
        .eq('id', payableId)
        .is('payment_date', null)
        .not('status', 'in', '("pagato","parziale")');
      if (bankErr) {
        toast({ type: 'error', message: 'Scadenza rimossa, ma errore azzerando la banca attesa: ' + bankErr.message });
        setRemoveDistintaModal(null);
        fetchData();
        return;
      }
      toast({ type: 'success', message: 'Scadenza rimossa dalla distinta.' });
      setRemoveDistintaModal(null);
      fetchData();
    } catch (error) {
      toast({ type: 'error', message: 'Errore rimozione dalla distinta: ' + (error instanceof Error ? error.message : String(error)) });
    }
  };

  // Invio LATO SERVER della mail-distinta (Edge Function Resend). È la via primaria:
  // funziona anche per chi non ha Gmail loggato nel browser. Solo un invio riuscito
  // sblocca "Conferma distinta" (gate verificabile). Se il server non è configurato/
  // disponibile, l'errore è chiaro e restano le alternative (Gmail / Copia testo /
  // spunta manuale).
  const sendDistintaEmail = async () => {
    if (!confirmResult || sendingEmail) return;
    if (rimborsoErrore) {
      toast({ type: 'warning', message: rimborsoErrore });
      return;
    }
    if (!emailRecipients || !emailRecipients.trim()) {
      toast({ type: 'warning', message: 'Imposta prima l\'email dei destinatari.' });
      return;
    }
    setSendingEmail(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-distinta-email', {
        body: { subject: distintaEmail.subject, body: distintaEmail.body, to: emailRecipients },
      });
      // Su una risposta non 2xx invoke() dà un messaggio generico: il testo vero
      // (es. «salva prima i destinatari», «ruolo non ammesso») sta nel corpo.
      let errMsg = (data as { error?: string } | null)?.error;
      if (error) {
        errMsg = (error as { message?: string }).message || errMsg;
        try {
          const ctx = (error as unknown as { context?: Response }).context;
          if (ctx && typeof ctx.json === 'function') {
            const errBody = await ctx.json();
            if (errBody?.error) errMsg = errBody.error;
          }
        } catch { /* corpo non JSON */ }
      }
      if (error || errMsg) throw new Error(errMsg || 'Invio non riuscito');
      setEmailSent(true);
      toast({ type: 'success', message: `Email della distinta inviata a ${emailRecipients}.` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast({ type: 'error', message: `Invio email non riuscito: ${msg}. Usa "Apri in Gmail"/"Copia testo" oppure spunta l'invio manuale.` });
    } finally {
      setSendingEmail(false);
    }
  };

  // Apertura in Gmail (le utenti usano Gmail dal browser): compose in NUOVA scheda.
  // mailto via location.href era un no-op silenzioso senza client di posta desktop.
  // Gmail ha un limite pratico ~8000 char sull'URL: se superato, niente apertura ->
  // messaggio chiaro che invita a usare "Copia testo" (sempre visibile qui sotto).
  const openDistintaGmail = () => {
    if (!confirmResult) return;
    const to = encodeURIComponent(emailRecipients || '');
    const su = encodeURIComponent(distintaEmail.subject);
    const body = encodeURIComponent(distintaEmail.body);
    const url = `https://mail.google.com/mail/?view=cm&fs=1${emailRecipients ? `&to=${to}` : ''}&su=${su}&body=${body}`;
    if (url.length > 8000) {
      toast({ type: 'warning', message: 'Testo troppo lungo per Gmail: usa "Copia testo" e incollalo nella mail.' });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Lancia bonifico reale via A-Cube PSD2: raggruppa per banca, crea distinta + items,
  // chiama Edge Function acube-payment-send. Aggiorna payables come pagati e mostra
  // URL autorizzazione PSD2 da aprire sulla banca beneficiaria.
  const confirmPaymentsViaAcube = async () => {
    if (selectedIds.size === 0) return;
    if (!(await confirmOverdraftIfNeeded())) return;

    // Raggruppa per banca; valida che ogni banca abbia acube_account_uuid
    type AcubeGroup = { bank: AnyRow; items: Array<{ payableId: string; plan: typeof paymentPlan[string]; payable: AnyRow }> };
    const groupsByBank = new Map<string, AcubeGroup>();
    const skipped: Array<{ invoice: string; reason: string }> = [];

    for (const id of selectedIds) {
      const plan = paymentPlan[id];
      const payable = payables.find(p => p.id === id);
      if (!plan || !payable || !plan.bankId) continue;
      const bank = bankAccounts.find(b => b.id === plan.bankId);
      if (!bank) continue;
      const acubeUuid = (bank as AnyRow & { acube_account_uuid?: string | null }).acube_account_uuid;
      if (!acubeUuid) {
        skipped.push({ invoice: payable.invoice_number || '—', reason: `Conto ${nomeConto(bank)} non collegato A-Cube` });
        continue;
      }
      const beneficiaryIban = (payable.suppliers as AnyRow | undefined)?.iban || (payable as AnyRow).supplier_iban || '';
      if (!beneficiaryIban) {
        skipped.push({ invoice: payable.invoice_number || '—', reason: 'IBAN beneficiario mancante' });
        continue;
      }
      const key = String(plan.bankId);
      if (!groupsByBank.has(key)) groupsByBank.set(key, { bank, items: [] });
      groupsByBank.get(key)!.items.push({ payableId: id, plan, payable });
    }

    if (groupsByBank.size === 0) {
      toast({ type: 'warning', message: 'Nessun pagamento eseguibile via A-Cube.\n\n' + (skipped.length > 0
        ? 'Motivi:\n' + skipped.map(s => `• ${s.invoice}: ${s.reason}`).join('\n')
        : 'Seleziona fatture con banca A-Cube collegata e IBAN beneficiario.') });
      return;
    }

    if (!(await askConfirm(`Lanciare ${Array.from(groupsByBank.values()).reduce((n, g) => n + g.items.length, 0)} bonifico/i via A-Cube su ${groupsByBank.size} banca/banche?\n\nVerrà generata 1 distinta per banca. Si apriranno gli URL di autorizzazione PSD2 da firmare sulla banca.`))) return;

    setIsSaving(true);
    const today_str = todayYMD();
    const allAuthorizeUrls: Array<{ batchNumber: string; bankName: string; url: string }> = [];
    const errors: string[] = [];

    try {
      for (const [, group] of groupsByBank) {
        const bank = group.bank;
        const totalGroup = group.items.reduce((s, it) => s + (it.plan.amount || 0), 0);
        const balanceBefore = Number(bank.current_balance) || 0;
        const batchNumber = `DIST-${today_str.replace(/-/g, '')}-${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;

        // 1) crea payment_batch
        const { data: batch, error: batchErr } = await supabase.from('payment_batches').insert({
          company_id: COMPANY_ID,
          bank_account_id: bank.id,
          batch_number: batchNumber,
          status: 'draft',
          total_amount: totalGroup,
          payment_count: group.items.length,
          balance_before: balanceBefore,
        } as never).select().single();
        if (batchErr || !batch) {
          errors.push(`${nomeConto(bank)}: errore creazione distinta — ${batchErr?.message || 'sconosciuto'}`);
          continue;
        }
        const batchId = (batch as { id: string }).id;

        // 2) insert payment_batch_items (uno per fattura)
        const itemsPayload = group.items.map((it, idx) => {
          const beneficiaryIban = (it.payable.suppliers as AnyRow | undefined)?.iban || (it.payable as AnyRow).supplier_iban || '';
          const beneficiaryName = (it.payable.suppliers as AnyRow | undefined)?.ragione_sociale || (it.payable.suppliers as AnyRow | undefined)?.name || (it.payable as AnyRow).supplier_name || '—';
          return {
            batch_id: batchId,
            company_id: COMPANY_ID,
            payable_id: it.payableId,
            beneficiary_name: beneficiaryName,
            beneficiary_iban: beneficiaryIban,
            amount: it.plan.amount,
            currency: 'EUR',
            payment_reason: `Pag. fatt. ${it.payable.invoice_number || ''}`.trim(),
            invoice_number: it.payable.invoice_number,
            invoice_date: it.payable.invoice_date,
            due_date: it.payable.due_date,
            priority: idx + 1,
            status: 'pending',
          };
        });
        const { error: itemsErr } = await supabase.from('payment_batch_items').insert(itemsPayload as never);
        if (itemsErr) {
          errors.push(`${nomeConto(bank)}: errore inserimento righe — ${itemsErr.message}`);
          continue;
        }

        // 3) UPDATE payable + audit (status pagato/parziale, banca per riconciliazione/prima nota)
        for (const it of group.items) {
          const newPaid = (Number(it.payable.amount_paid) || 0) + it.plan.amount;
          const newStatus = it.plan.type === 'saldo' ? 'pagato' : 'parziale';
          await supabase.from('payables').update({
            amount_paid: newPaid,
            amount_remaining: (Number(it.payable.gross_amount) ?? 0) - newPaid,
            payment_date: today_str,
            payment_bank_account_id: bank.id,
            status: newStatus,
          } as never).eq('id', it.payableId);
          await supabase.from('payable_actions').insert({
            payable_id: it.payableId,
            action_type: newStatus === 'pagato' ? 'pagamento' : 'pagamento_parziale',
            old_status: it.payable.status,
            new_status: newStatus,
            amount: it.plan.amount,
            bank_account_id: bank.id,
            note: `Pagamento via A-Cube PSD2 — distinta ${batchNumber}`,
          } as never);
        }

        // 4) chiama Edge Function acube-payment-send
        const { data: fnData, error: fnErr } = await supabase.functions.invoke('acube-payment-send', { body: { batch_id: batchId, stage: 'sandbox' } });
        if (fnErr) {
          errors.push(`${nomeConto(bank)} (distinta ${batchNumber}): A-Cube error — ${fnErr.message}`);
          continue;
        }
        const fnResult = fnData as { initiated?: number; failed?: number; items?: Array<{ acube_authorize_url?: string; error?: string }> };
        if ((fnResult.failed ?? 0) > 0) {
          const itemErrs = (fnResult.items || []).filter(i => i.error).map(i => i.error).join('; ');
          errors.push(`${nomeConto(bank)} (distinta ${batchNumber}): ${fnResult.failed} item falliti — ${itemErrs}`);
        }
        // raccogli URL autorizzazione PSD2
        (fnResult.items || []).forEach(it => {
          if (it.acube_authorize_url) allAuthorizeUrls.push({ batchNumber, bankName: nomeConto(bank), url: it.acube_authorize_url });
        });
      }

      // Apri tutte le URL autorizzazione PSD2 (1 tab per fattura)
      allAuthorizeUrls.forEach(u => window.open(u.url, '_blank'));

      // Recap finale
      const recap =
        `✅ Distinte create: ${groupsByBank.size}\n` +
        `🔗 URL PSD2 aperti: ${allAuthorizeUrls.length}\n` +
        (skipped.length > 0 ? `\n⚠️ Saltati ${skipped.length}:\n${skipped.map(s => `• ${s.invoice}: ${s.reason}`).join('\n')}\n` : '') +
        (errors.length > 0 ? `\n❌ Errori:\n${errors.join('\n')}` : '');
      toast({ type: 'info', message: recap });

      setSelectedIds(new Set());
      setPaymentPlan({});
      setIsSaving(false);
      fetchData();
    } catch (error) {
      console.error('Error confirming payments via A-Cube:', error);
      toast({ type: 'error', message: 'Errore inatteso: ' + (error instanceof Error ? error.message : String(error)) });
      setIsSaving(false);
    }
  };

  // Per il bottone "Paga via A-Cube" del bottom-sheet: serve almeno una banca selezionata
  // con acube_account_uuid valorizzato.
  const someSelectedBankIsAcube = useMemo(() => {
    for (const id of selectedIds) {
      const plan = paymentPlan[id];
      if (!plan?.bankId) continue;
      const bank = bankAccounts.find(b => b.id === plan.bankId);
      if (bank && (bank as AnyRow & { acube_account_uuid?: string | null }).acube_account_uuid) return true;
    }
    return false;
  }, [selectedIds, paymentPlan, bankAccounts]);

  // Sibill-style sub-tab counts
  const tabCounts = useMemo(() => {
    const all = payables || [];
    return {
      tutte: filteredPayables.length,
      scadute: filteredPayables.filter(p => p.status === 'scaduto').length,
      da_saldare: filteredPayables.filter(p => p.status !== 'pagato' && p.status !== 'annullato' && p.status !== 'addebito_automatico').length,
      saldate: filteredPayables.filter(p => p.status === 'pagato').length,
      in_distinta: filteredPayables.filter(p => (Number(p.disposizione_amount_pending) || 0) > 0.005).length,
    };
  }, [filteredPayables, payables]);

  // Quando l'utente sceglie il tipo "Incassi" carico i movimenti in entrata
  // (tabella dedicata) e azzero i filtri tipici dei pagamenti, che non si
  // applicano agli incassi. Nessun filtro resta attivo in modo invisibile.
  useEffect(() => {
    if (typeFilter === 'incassi') {
      loadBankIncomes();
      setSelectedStatus('');
      setSelectedMethodGroup(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter]);

  // ── SCADENZE-STIMA da ricorrenza (on-the-fly, orizzonte 12 mesi mobili) ──
  // Genera occorrenze previste per ogni ricorrenza attiva, SENZA materializzare
  // righe nel DB. Riconciliazione VISIVA (no-data-loss): se per lo stesso
  // fornitore+mese esiste già una fattura reale entro tolleranza, la stima è
  // "coperta" e non viene mostrata (la reale conta una volta sola, niente doppi
  // nel totale né nel cashflow). Se esiste una reale stesso fornitore+mese ma
  // con importo fuori tolleranza, la stima resta visibile con indicatore
  // "possibile corrispondenza" (l'utente decide, niente azioni automatiche).
  const estimateRows = useMemo<AnyRow[]>(() => {
    if (!recurringCosts.length) return [];
    // Indice fatture reali (non stime, non annullate/nota credito) per
    // fornitore-normalizzato|YYYY-MM → importi lordi.
    const realIndex = new Map<string, number[]>();
    payables.forEach(p => {
      if (p._isEstimate) return;
      if (p.status === 'annullato' || p.status === 'nota_credito') return;
      const d = p.due_date ? new Date(String(p.due_date)) : null;
      if (!d || isNaN(d.getTime())) return;
      const name = normSupplier((p.suppliers?.ragione_sociale || p.suppliers?.name || p.supplier_name) as string);
      if (!name) return;
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const key = `${name}|${ym}`;
      (realIndex.get(key) || realIndex.set(key, []).get(key)!).push(Number(p.gross_amount) || 0);
    });

    const now = new Date();
    const curIdx = now.getFullYear() * 12 + now.getMonth();
    const horizonIdx = curIdx + ESTIMATE_HORIZON_MONTHS;
    const out: AnyRow[] = [];

    recurringCosts.forEach(rc => {
      if (rc.is_active === false) return;
      const amount = Number(rc.amount) || 0;
      if (!(amount > 0)) return;
      const step = RECURRENCE_STEP_MONTHS[String(rc.frequency)] || 1;
      const day = Math.min(28, Math.max(1, Number(rc.day_of_month) || 1));
      const supplierName = (rc.supplier_name || rc.description || 'Ricorrenza') as string;
      const nName = normSupplier(supplierName);
      const sd = rc.start_date ? new Date(String(rc.start_date)) : null;
      const ed = rc.end_date ? new Date(String(rc.end_date)) : null;
      const anchorIdx = sd && !isNaN(sd.getTime()) ? sd.getFullYear() * 12 + sd.getMonth() : curIdx;
      const endIdx = ed && !isNaN(ed.getTime()) ? ed.getFullYear() * 12 + ed.getMonth() : Infinity;

      for (let mi = curIdx; mi <= Math.min(horizonIdx, endIdx); mi++) {
        if (mi < anchorIdx) continue;
        if ((mi - anchorIdx) % step !== 0) continue;
        const y = Math.floor(mi / 12);
        const m = mi % 12;
        const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
        const reals = realIndex.get(`${nName}|${ym}`);
        let possibleMatch = false;
        if (reals && reals.length) {
          const covered = reals.some(a => Math.abs(a - amount) <= Math.max(amount * ESTIMATE_MATCH_TOLERANCE_PCT, ESTIMATE_MATCH_TOLERANCE_ABS));
          if (covered) continue; // coperta dalla fattura reale → non mostrare
          possibleMatch = true;  // stessa voce ma importo diverso → segnala
        }
        out.push({
          id: `est_${rc.id}_${ym}`,
          _isEstimate: true,
          _possibleMatch: possibleMatch,
          _recurringId: rc.id,
          invoice_number: '',
          due_date: `${ym}-${String(day).padStart(2, '0')}`,
          original_due_date: `${ym}-${String(day).padStart(2, '0')}`,
          gross_amount: amount,
          amount_paid: 0,
          amount_remaining: amount,
          status: 'stima',
          payment_method: toDbPaymentMethod(rc.payment_method as string),
          suppliers: { name: supplierName, ragione_sociale: supplierName, category: 'ricorrente' },
          notes: (rc.description as string) || '',
          cost_center: (rc.cost_center as string) || '',
          supplier_id: null,
          days_to_due: null,
          urgency: null,
        } as AnyRow);
      }
    });
    return out;
  }, [recurringCosts, payables]);

  const displayPayables = useMemo(() => {
    // Vista default "Aperte" (selectedStatus=''): nascondi le pagate. Le pagate
    // compaiono SOLO se l'utente filtra esplicitamente 'Pagato' oppure sceglie
    // "Tutti gli stati" ('all'), che mostra davvero tutto incluse le pagate.
    // Tutto il resto (tipo, stato, periodo, ricerca) è già in filteredPayables.
    const reals = filteredPayables.filter(p => {
      // Viste "chiuse/tutte" o filtro esplicito NC → mostra tutto (incluse le chiuse).
      if (selectedStatus === 'pagato' || selectedStatus === 'all' || selectedStatus === 'nota_credito') return true;
      // Fatture "in distinta" (disposte, in attesa di riscontro bancario): sono IN SOSPESO
      // e vanno tolte dalla lista attiva dello scadenzario. Si vedono solo nella vista
      // dedicata "In sospeso" (selectedStatus='in_distinta'). Lo stato DB resta invariato
      // (da_pagare/scaduto) così il motore di riconciliazione le aggancia comunque.
      // Si NASCONDE dalle Aperte SOLO quando è INTERAMENTE in sospeso: c'è una quota
      // disposta e non ancora riscontrata (pending > 0) e NON resta residuo aperto.
      // Con un acconto parziale (residuo > 0) la fattura resta fra le Aperte con il
      // residuo; e appena l'acconto è saldato (pending = 0) torna comunque visibile
      // col suo residuo — così non sparisce mai finché c'è qualcosa da pagare.
      const isFullyInSospeso = (Number(p.disposizione_amount_pending) || 0) > 0.005 && (Number(p.residuo_aperto) || 0) <= 0.005;
      if (isFullyInSospeso && selectedStatus !== 'in_distinta') return false;
      // Addebiti automatici carta (MP08 / categorie a carta): tolti dalla lista
      // attiva (non c'è nulla da disporre a mano). Restano nel saldo/cashflow e
      // si vedono solo nel filtro dedicato "In attesa (carta)".
      if (p.status === 'addebito_automatico' && selectedStatus !== 'addebito_automatico') return false;
      // RiBa chiuse in via provvisoria alla scadenza: contano come pagate, tolte
      // dalla lista attiva. Visibili solo col filtro dedicato 'pagato_provvisorio'.
      if (p.status === 'pagato_provvisorio' && selectedStatus !== 'pagato_provvisorio' && selectedStatus !== RIBA_PROVVISORIE_FILTER) return false;
      // Pagate nascoste di default.
      if (p.status === 'pagato') return false;
      // NC CHIUSA a mano (registrata in partitario): esce dalle Aperte come una pagata,
      // altrimenti resterebbe visibile perche' mantiene status 'nota_credito'.
      const isNC = p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0;
      if (isNC && (p.closed_manually || p.payment_date)) return false;
      return true;
    });

    // Le STIME compaiono solo nella vista scadenze "fornitori/tutte", senza un
    // filtro di stato reale attivo (non sono scaduto/pagato/in distinta), e
    // rispettano gli stessi filtri ricerca/periodo/metodo/outlet.
    const showEstimates = (typeFilter === '' || typeFilter === 'fornitori') && !selectedStatus && !selectedOutlet;
    if (!showEstimates || !estimateRows.length) return reals;

    const q = searchTerm.trim().toLowerCase();
    const startD = dateRange.start ? new Date(dateRange.start) : null;
    const endD = dateRange.end ? new Date(dateRange.end) : null;
    const methodSet = selectedMethodGroup ? new Set(paymentGroups.find(g => g.key === selectedMethodGroup)?.methods || []) : null;
    const estimates = estimateRows.filter(e => {
      if (q) {
        const hay = `${e.suppliers?.ragione_sociale || ''} ${e.suppliers?.name || ''} ${e.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const d = e.due_date ? new Date(String(e.due_date)) : null;
      if (d && !isNaN(d.getTime())) {
        if (startD && !isNaN(startD.getTime()) && d < startD) return false;
        if (endD && !isNaN(endD.getTime()) && d > endD) return false;
      }
      if (methodSet && !methodSet.has(String(e.payment_method))) return false;
      return true;
    });
    return [...reals, ...estimates];
  }, [filteredPayables, selectedStatus, estimateRows, typeFilter, selectedOutlet, searchTerm, dateRange, selectedMethodGroup]);

  // Ordinamento tabella scadenze (modello standard SortableTh + useTableSort).
  // Default: scadenza piu' vecchia in cima. Persistente tra refresh per
  // questa pagina. Reset automatico al cambio tipo/stato.
  const { sorted: sortedDisplayPayables, sortBy: sortByPayables, onSort: onSortPayables, reset: resetPayablesSort } = useTableSort(
    displayPayables,
    [{ key: 'due_date', dir: 'asc' }],
    { persistKey: 'scadenzario_payables', resetOn: [typeFilter, selectedStatus] }
  );

  // Aging analysis
  type AgingBucket = '0-30' | '31-60' | '61-90' | '90+'
  const agingAnalysis = useMemo(() => {
    const buckets: Record<AgingBucket, number> = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    displayPayables.forEach((p) => {
      if (!p.due_date) return;
      const diff = Math.floor((today.getTime() - new Date(p.due_date).getTime()) / (1000 * 60 * 60 * 24));
      const openAmt = rowOpenAmount(p);
      if (diff <= 30) buckets['0-30'] += openAmt;
      else if (diff <= 60) buckets['31-60'] += openAmt;
      else if (diff <= 90) buckets['61-90'] += openAmt;
      else buckets['90+'] += openAmt;
    });
    return Object.entries(buckets).map(([range, value]) => ({
      range,
      value: Math.round(value / 1000),
    }));
  }, [displayPayables, today]);

  // Grouped by supplier
  type Group = { items: AnyRow[]; total: number; paid: number; remaining: number; label?: string }
  const groupedBySupplier = useMemo(() => {
    const groups: Record<string, Group> = {};
    displayPayables.forEach(p => {
      const name = p.suppliers?.ragione_sociale || p.suppliers?.name || 'N/A';
      if (!groups[name]) groups[name] = { items: [], total: 0, paid: 0, remaining: 0 };
      groups[name].items.push(p);
      groups[name].total += p.gross_amount || 0;
      groups[name].paid += p.amount_paid || 0;
      groups[name].remaining += rowOpenAmount(p);
    });
    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [displayPayables]);

  // Grouped by month
  const groupedByMonth = useMemo(() => {
    const groups: Record<string, Group> = {};
    displayPayables.forEach(p => {
      const d = p.due_date ? new Date(p.due_date) : null;
      const key = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'N/D';
      const label = d ? d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : 'Senza data';
      if (!groups[key]) groups[key] = { label, items: [], total: 0, paid: 0, remaining: 0 };
      groups[key].items.push(p);
      groups[key].total += p.gross_amount || 0;
      groups[key].paid += p.amount_paid || 0;
      groups[key].remaining += rowOpenAmount(p);
    });
    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [displayPayables]);

  // Toggle collasso di una sezione-mese.
  const toggleMonth = useCallback((key: string) => {
    setCollapsedMonths(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  // Lista "appiattita" per il render: sezioni-mese (header) + righe, in ordine
  // cronologico (inclusi mesi passati con scaduto). I mesi derivano dai dati,
  // niente anni/mesi hardcoded. 'N/D' (senza data) va in fondo. Se un mese è
  // collassato, le sue righe non vengono emesse (resta solo l'header con
  // subtotale e conteggio).
  // Ordinamento DENTRO al mese: di default per DATA DI SCADENZA crescente,
  // dal primo all'ultimo giorno del mese (scelta di Patrizio del 07/10/2026:
  // prima era alfabetico per fornitore e il mese non si leggeva in ordine di
  // giorno). A parità di giorno: fornitore in ordine alfabetico, poi data di
  // emissione fattura, poi numero fattura (numerico naturale). Se l'utente attiva un
  // ordinamento personalizzato dalle colonne (SortableTh), quello ha la
  // precedenza e le righe seguono l'ordine globale della tabella.
  // Subtotale/conteggio del mese tengono SEPARATE le scadenze reali dalle
  // STIME (azzurre): il subtotale "da saldare" resta reale, le stime sono un
  // di-cui previsionale a parte. Niente somma reale+stima.
  type MonthRenderItem =
    | { kind: 'header'; key: string; label: string; count: number; subtotal: number; estimateCount: number; estimateSubtotal: number; collapsed: boolean }
    | { kind: 'row'; p: AnyRow };
  // Nome fornitore normalizzato per l'ordinamento alfabetico (vuoto in fondo).
  const supplierSortName = (p: AnyRow): string =>
    ((p.suppliers?.ragione_sociale || p.suppliers?.name || '') as string).trim().toLowerCase() || '￿';
  const monthRenderItems = useMemo<MonthRenderItem[]>(() => {
    // Il default della vista Mese è: scadenza più vecchia in cima (due_date asc,
    // criterio unico). Solo in quel caso applichiamo i criteri di parità qui
    // sotto dentro ogni mese; con un sort personalizzato lo rispettiamo.
    const isDefaultSort = sortByPayables.length === 1
      && sortByPayables[0].key === 'due_date'
      && sortByPayables[0].dir === 'asc';
    const map = new Map<string, { key: string; label: string; items: AnyRow[]; subtotal: number; estimateCount: number; estimateSubtotal: number }>();
    sortedDisplayPayables.forEach(p => {
      const d = p.due_date ? new Date(p.due_date) : null;
      const valid = d && !isNaN(d.getTime());
      const key = valid ? `${d!.getFullYear()}-${String(d!.getMonth() + 1).padStart(2, '0')}` : 'N/D';
      const label = valid ? d!.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : 'Senza data';
      if (!map.has(key)) map.set(key, { key, label, items: [], subtotal: 0, estimateCount: 0, estimateSubtotal: 0 });
      const g = map.get(key)!;
      g.items.push(p);
      if (p._isEstimate) { g.estimateCount += 1; g.estimateSubtotal += p.amount_remaining || 0; }
      else g.subtotal += rowOpenAmount(p);
    });
    const keys = Array.from(map.keys()).sort((a, b) => (a === 'N/D' ? 1 : b === 'N/D' ? -1 : a.localeCompare(b)));
    const out: MonthRenderItem[] = [];
    keys.forEach(k => {
      const g = map.get(k)!;
      const collapsed = collapsedMonths.has(k);
      out.push({ kind: 'header', key: k, label: g.label, count: g.items.length - g.estimateCount, subtotal: g.subtotal, estimateCount: g.estimateCount, estimateSubtotal: g.estimateSubtotal, collapsed });
      if (!collapsed) {
        // Con l'ordinamento di default: dentro il mese per data di scadenza
        // (dall'1 al 31); a parità di giorno fornitore alfabetico, poi data
        // emissione e numero fattura.
        const rows = isDefaultSort
          ? [...g.items].sort((a, b) => {
              const da = a.due_date ? new Date(a.due_date).getTime() : Infinity;
              const db = b.due_date ? new Date(b.due_date).getTime() : Infinity;
              if (da !== db) return da - db;
              const byName = supplierSortName(a).localeCompare(supplierSortName(b), 'it');
              if (byName !== 0) return byName;
              // Data di emissione fattura crescente (più vecchia in alto).
              const ia = a.invoice_date ? new Date(a.invoice_date).getTime() : Infinity;
              const ib = b.invoice_date ? new Date(b.invoice_date).getTime() : Infinity;
              if (ia !== ib) return ia - ib;
              // Numero fattura crescente, con ordinamento numerico naturale
              // (es. "2" prima di "10"). I valori vuoti/"-" vanno in fondo.
              const na = (a.invoice_number || '').trim() || '￿';
              const nb = (b.invoice_number || '').trim() || '￿';
              return na.localeCompare(nb, 'it', { numeric: true, sensitivity: 'base' });
            })
          : g.items;
        rows.forEach(p => out.push({ kind: 'row', p }));
      }
    });
    return out;
  }, [sortedDisplayPayables, collapsedMonths, sortByPayables]);

  // ===== INCASSI — stessa pipeline dei pagamenti, dataset bankIncomes =====
  // Filtri unificati: ricerca (descrizione/importo) + banca + periodo. Niente
  // filtro "tipo incasso" separato (era la barra parallela da eliminare).
  const filteredIncomes = useMemo(() => {
    const q = (searchTerm || '').toLowerCase();
    const from = dateRange.start ? new Date(dateRange.start) : null;
    const to = dateRange.end ? new Date(dateRange.end) : null;
    return bankIncomes.filter(i => {
      if (q && !(i.description || '').toLowerCase().includes(q) && !String(i.amount).includes(q)) return false;
      if (incomeBankFilter !== 'all' && i.bank_account_id !== incomeBankFilter) return false;
      const d = i.transaction_date ? new Date(String(i.transaction_date)) : null;
      if (from && d && d < from) return false;
      if (to && d && d > to) return false;
      return true;
    });
  }, [bankIncomes, searchTerm, incomeBankFilter, dateRange]);

  // Ordine cronologico ascendente per data incasso (come i pagamenti).
  const sortedIncomes = useMemo(() => {
    return [...filteredIncomes].sort((a, b) =>
      new Date(String(a.transaction_date || 0)).getTime() - new Date(String(b.transaction_date || 0)).getTime());
  }, [filteredIncomes]);

  const incomesTotal = useMemo(() => filteredIncomes.reduce((s, i) => s + (Number(i.amount) || 0), 0), [filteredIncomes]);

  const toggleIncomeMonth = useCallback((key: string) => {
    setCollapsedIncomeMonths(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  // Sezioni-mese (header + righe appiattiti) per gli incassi, ordine cronologico,
  // 'N/D' in fondo. Mesi derivati dai dati. Collassabili via collapsedIncomeMonths.
  type IncomeRenderItem =
    | { kind: 'header'; key: string; label: string; count: number; subtotal: number; collapsed: boolean }
    | { kind: 'row'; i: AnyRow };
  const incomeMonthRenderItems = useMemo<IncomeRenderItem[]>(() => {
    const map = new Map<string, { key: string; label: string; items: AnyRow[]; subtotal: number }>();
    sortedIncomes.forEach(i => {
      const d = i.transaction_date ? new Date(String(i.transaction_date)) : null;
      const valid = d && !isNaN(d.getTime());
      const key = valid ? `${d!.getFullYear()}-${String(d!.getMonth() + 1).padStart(2, '0')}` : 'N/D';
      const label = valid ? d!.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : 'Senza data';
      if (!map.has(key)) map.set(key, { key, label, items: [], subtotal: 0 });
      const g = map.get(key)!;
      g.items.push(i);
      g.subtotal += Number(i.amount) || 0;
    });
    const keys = Array.from(map.keys()).sort((a, b) => (a === 'N/D' ? 1 : b === 'N/D' ? -1 : a.localeCompare(b)));
    const out: IncomeRenderItem[] = [];
    keys.forEach(k => {
      const g = map.get(k)!;
      const collapsed = collapsedIncomeMonths.has(k);
      out.push({ kind: 'header', key: k, label: g.label, count: g.items.length, subtotal: g.subtotal, collapsed });
      if (!collapsed) g.items.forEach(i => out.push({ kind: 'row', i }));
    });
    return out;
  }, [sortedIncomes, collapsedIncomeMonths]);

  if (loading) {
    return (
      <div className="p-6 max-w-[1600px] mx-auto flex items-center justify-center min-h-screen">
        <div className="text-center">
          <RefreshCw size={20} className="animate-spin text-slate-400 mx-auto mb-3" />
          <p className="text-sm text-slate-500">Caricamento scadenzario...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* ===== TOP BAR — Logo + 4 Tab principali Sibill ===== */}
      <div className="border-b border-slate-200">
        {/* flex-wrap + gap ridotti: su 360-430px la barra si impila invece di
            forzare lo scroll orizzontale dell'intera pagina. */}
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-center gap-3 sm:gap-8 min-w-0">
            <h1 className="text-base font-bold text-slate-800 tracking-tight">Scadenze</h1>
            {/* Tab principali: Situazione | Scadenzario | Ricorrenze.
                La tab 'Regole (Coming soon)' è stata rimossa: niente elementi
                morti cliccabili che confondono Sabrina/Veronica. */}
            <div className="flex gap-1 overflow-x-auto">
              {([
                { key: 'situazione', label: 'Situazione' },
                { key: 'scadenze', label: 'Scadenzario' },
                { key: 'ricorrenti', label: 'Ricorrenze' },
              ] as { key: ScadenzarioSection; label: string }[]).map(t => (
                <button
                  key={t.key}
                  onClick={() => setSection(t.key)}
                  className={`shrink-0 px-3 sm:px-4 py-2 rounded-full text-sm font-medium transition flex items-center gap-2 ${
                    section === t.key
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
                  }`}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Il filtro TIPO (Tutte/Fornitori/Fiscali/Incassi) vive ora nella
                barra filtri unificata sotto, con chip removibile: niente più
                asse-tipo duplicato e invisibile qui in alto. */}
            <ExportMenu
              /* Esporta ESATTAMENTE le righe visibili nello Scadenzario: le
                 scadenze APERTE (payables non pagate/annullate/note credito +
                 F24 aperte, via displayPayables) rispettando i filtri attivi a
                 video (tipo/stato/fornitore/date/ricerca). Esclude le STIME
                 previsionali (_isEstimate) e lo storico/pagato. Niente colonna
                 Descrizione. Multi-tenant: i dati sono già caricati per
                 company_id corrente. */
              data={sortedDisplayPayables.filter(p => !p._isEstimate).map(p => ({
                scadenza: p.due_date,
                fornitore: p.suppliers?.ragione_sociale || p.suppliers?.name || '—',
                fattura: (p.invoice_number && p.invoice_number !== '-') ? p.invoice_number : '',
                importo: p.gross_amount,
                residuo: p.amount_remaining,
                stato: (statusConfig as Record<string, { label?: string }>)[p.status || '']?.label || p.status,
                categoria: ((categories.find(c => c.id === p.cost_category_id)?.name as string | undefined) || (p.cost_center as string | null) || '—'),
              }))}
              columns={[
                { key: 'scadenza', label: 'Scadenza', format: 'date' },
                { key: 'fornitore', label: 'Fornitore' },
                { key: 'fattura', label: 'NR fattura' },
                { key: 'importo', label: 'Importo', format: 'euro' },
                { key: 'residuo', label: 'Residuo', format: 'euro' },
                { key: 'stato', label: 'Stato' },
                { key: 'categoria', label: 'Categoria/Conto' },
              ]}
              filename="scadenzario-aperte"
              title="Scadenzario — scadenze aperte"
            />
            <button onClick={() => setModals({ ...modals, invoice: { open: true, data: null } })}
              className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg bg-slate-800 text-white hover:bg-slate-700 transition font-medium">
              <Plus size={13} /> <span className="hidden sm:inline">Aggiungi scadenza</span><span className="sm:hidden">Aggiungi</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[1600px] mx-auto px-3 sm:px-6 py-5 space-y-4">

      {/* ===== TAB SITUAZIONE — riepilogo come Sibill ===== */}
      {section === 'situazione' && (
        <SituazioneTab
          kpis={kpis}
          displayPayables={displayPayables}
          cashPosition={cashPosition}
          onGoToScadenze={() => setSection('scadenze')}
        />
      )}

      {section === 'ricorrenti' ? (
        <CostiRicorrenti />
      ) : section === 'scadenze' ? (
        <>
          {/* ===== BARRA FILTRI UNIFICATA =====
              Vista default = "Tutte le scadenze". Tutti i filtri sono OPZIONALI
              e li sceglie l'utente: nessun asse-tipo o sotto-tab resta attivo in
              modo invisibile. Ogni filtro attivo compare come chip removibile
              sotto (vedi blocco "chip"). */}
          {typeFilter !== 'incassi' && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[180px] max-w-[240px]">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-300" />
              <input type="text" placeholder="Cerca fornitore, fattura, nota…" value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400/40 focus:border-blue-300 bg-white placeholder:text-slate-300" />
            </div>
            {/* TIPO */}
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-600"
              title="Tipo di scadenza">
              <option value="">Tutte le scadenze</option>
              <option value="fornitori">Solo Fornitori</option>
              <option value="fiscali">Solo Fiscali / Interni</option>
              <option value="incassi">Incassi</option>
            </select>
            {/* STATO (include In distinta come stato) */}
            <select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-600"
              title="Stato della scadenza">
              <option value="">Aperte</option>
              <option value="all">Tutti gli stati</option>
              <option value="scaduto">Scaduto</option>
              <option value="addebito_automatico">Addebiti automatici (carta, SDD/RID)</option>
              <option value="in_scadenza">In scadenza</option>
              <option value="da_pagare">Da pagare</option>
              <option value="parziale">Parziale</option>
              <option value="pagato_provvisorio">Pagato (provvisorio)</option>
              <option value="riba_provvisorie">RiBa provvisorie</option>
              <option value="pagato">Pagato</option>
              <option value="in_distinta">In sospeso (in attesa di riscontro)</option>
              <option value="sospeso">Sospeso</option>
              <option value="rimandato">Rimandato</option>
              <option value="annullato">Annullato</option>
            </select>
            {/* Accesso rapido "In sospeso": le fatture disposte in distinta sono tolte dalla
                lista attiva; questo pill le richiama (o torna alle Aperte se già attivo). */}
            {suspendedInfo.count > 0 && (
              <button
                onClick={() => setSelectedStatus(selectedStatus === 'in_distinta' ? '' : 'in_distinta')}
                title="Fatture disposte in distinta, in attesa di riscontro sul movimento bancario"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${selectedStatus === 'in_distinta' ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'}`}>
                <Clock size={12} />
                In sospeso: {suspendedInfo.count} ({fmt(suspendedInfo.total)} €)
              </button>
            )}
            {/* Accesso rapido agli addebiti automatici: carte (MP08 / categorie a
                carta) e addebiti diretti SDD/RID. Escono dal conto da soli, quindi
                sono tolti dalla lista attiva e dai totali di quanto c'è da pagare;
                questo pill li richiama (o torna alle Aperte se già attivo). */}
            {autoDebitInfo.count > 0 && (
              <button
                onClick={() => setSelectedStatus(selectedStatus === 'addebito_automatico' ? '' : 'addebito_automatico')}
                title="Scadenze che escono dal conto da sole: carte (addebito il 20 del mese successivo) e addebiti diretti SDD/RID (alla loro data). Non sono pagamenti da disporre; restano nel saldo finché non si riconciliano"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${selectedStatus === 'addebito_automatico' ? 'bg-indigo-500 text-white border-indigo-500' : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'}`}>
                <Clock size={12} />
                Addebiti automatici: {autoDebitInfo.count} ({fmt(autoDebitInfo.total)} €)
              </button>
            )}
            {/* Accesso rapido "RiBa provvisorie": pagate in automatico alla scadenza,
                in attesa di distinta o riscontro bancario. Contano come pagate. */}
            {provisionalInfo.count > 0 && (
              <button
                onClick={() => setSelectedStatus(selectedStatus === RIBA_PROVVISORIE_FILTER ? '' : RIBA_PROVVISORIE_FILTER)}
                title="RiBa chiuse in via provvisoria alla scadenza: in attesa di distinta o movimento bancario. Si confermano da sole quando arriva il riscontro. Carte, contanti e addebiti diretti chiusi in via provvisoria si vedono con il filtro «Pagato (provvisorio)»."
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${selectedStatus === RIBA_PROVVISORIE_FILTER ? 'bg-teal-500 text-white border-teal-500' : 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100'}`}>
                <Clock size={12} />
                RiBa provvisorie: {provisionalInfo.count} ({fmt(provisionalInfo.total)} €)
              </button>
            )}
            {canManageRiba && (
              <button
                onClick={handleCloseRibaBacklog}
                title="Chiude in via provvisoria lo storico RiBa gia' scaduto e ancora aperto (recupero manuale, reversibile). L'automatico copre solo le scadenze da oggi in poi."
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium bg-white text-slate-600 border-slate-200 hover:bg-slate-50">
                <Clock size={12} />
                Chiudi storico RiBa
              </button>
            )}
            {canManageRiba && (
              <button
                onClick={() => setRibaDistintaOpen(true)}
                title="La distinta si carica in Banche → Documenti banca, che chiude da sola gli effetti con importo, fornitore e numero di fattura. Qui riapri una distinta già caricata per abbinare a mano gli effetti rimasti; le distinte che Documenti banca non legge (CSV, Excel, altre banche) si caricano da qui."
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100">
                <Link2 size={12} />
                Abbina effetti RiBa
              </button>
            )}
            {canManageRiba && (
              <button
                onClick={() => setRibaNcOpen(true)}
                title="Note di credito dei fornitori RiBa da abbinare a mano a una scadenza/pagamento (non si compensano in automatico)."
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100">
                <Link2 size={12} />
                NC RiBa da abbinare
              </button>
            )}
            <input type="date" value={dateRange.start} onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-500" title="Periodo: da" />
            <input type="date" value={dateRange.end} onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-500" title="Periodo: a" />
            <div className="flex-1" />
            {/* Payment method chips */}
            {methodTotals.slice(0, 4).map(m => {
              const isActive = selectedMethodGroup === m.key;
              return (
                <button key={m.key} onClick={() => setSelectedMethodGroup(isActive ? null : m.key)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition border ${
                    isActive ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-400 border-slate-200 hover:border-slate-300'
                  }`}>
                  {m.label} {m.count}
                </button>
              );
            })}
          </div>
          )}

          {/* ===== BARRA FILTRI UNIFICATA — INCASSI =====
              Stessa barra dei pagamenti: ricerca + Tipo (per tornare alle
              scadenze) + Banca + periodo. Niente seconda barra parallela; i
              filtri attivi compaiono come chip removibili sotto. */}
          {typeFilter === 'incassi' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[180px] max-w-[240px]">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-300" />
                <input type="text" placeholder="Cerca descrizione, importo…" value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400/40 focus:border-blue-300 bg-white placeholder:text-slate-300" />
              </div>
              {/* TIPO */}
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-600"
                title="Tipo di scadenza">
                <option value="">Tutte le scadenze</option>
                <option value="fornitori">Solo Fornitori</option>
                <option value="fiscali">Solo Fiscali / Interni</option>
                <option value="incassi">Incassi</option>
              </select>
              {/* BANCA */}
              <select value={incomeBankFilter} onChange={e => setIncomeBankFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-600"
                title="Filtra per banca">
                <option value="all">Tutte le banche</option>
                {(bankAccounts || []).map(b => (
                  <option key={b.id} value={b.id}>{nomeConto(b)}{b.account_name ? ` — ${b.account_name}` : ''}</option>
                ))}
              </select>
              <input type="date" value={dateRange.start} onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-500" title="Periodo: da" />
              <input type="date" value={dateRange.end} onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-500" title="Periodo: a" />
            </div>
          )}

          {/* ===== CHIP FILTRI ATTIVI — INCASSI (removibili) ===== */}
          {typeFilter === 'incassi' && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-400 font-medium">Stai vedendo:</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-indigo-700 font-medium">
                Incassi
                <button onClick={() => setTypeFilter('')} className="text-indigo-400 hover:text-indigo-600"><X size={11} /></button>
              </span>
              {incomeBankFilter !== 'all' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600">
                  {(() => { const b = (bankAccounts || []).find(x => String(x.id) === String(incomeBankFilter)); return b ? nomeConto(b, 'Banca') : 'Banca'; })()}
                  <button onClick={() => setIncomeBankFilter('all')} className="text-slate-400 hover:text-slate-600"><X size={11} /></button>
                </span>
              )}
              {(dateRange.start || dateRange.end) && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600">
                  Periodo {dateRange.start ? `da ${fmtDate(dateRange.start)}` : ''}{dateRange.end ? ` a ${fmtDate(dateRange.end)}` : ''}
                  <button onClick={() => setDateRange({ start: '', end: '' })} className="text-slate-400 hover:text-slate-600"><X size={11} /></button>
                </span>
              )}
              {searchTerm && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600">
                  "{searchTerm}" <button onClick={() => setSearchTerm('')} className="text-slate-400 hover:text-slate-600"><X size={11} /></button>
                </span>
              )}
              {(searchTerm || incomeBankFilter !== 'all' || dateRange.start || dateRange.end) && (
                <button onClick={() => { setSearchTerm(''); setIncomeBankFilter('all'); setDateRange({ start: '', end: '' }); }}
                  className="text-xs text-red-500 hover:text-red-600 font-medium">
                  Rimuovi tutti i filtri
                </button>
              )}
            </div>
          )}

          {/* ===== TOTALE DA INCASSARE (coerente col filtro) + vista ===== */}
          {typeFilter === 'incassi' && !bankIncomesLoading && bankIncomes.length > 0 && (
          <div className="flex items-center justify-between flex-wrap gap-2 border-y border-slate-100 py-2.5">
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-slate-400 uppercase tracking-wide font-semibold">Totale da incassare</span>
              <span className="text-xl font-bold text-slate-900">{fmt(incomesTotal)} €</span>
              <span className="text-sm text-slate-400">· {filteredIncomes.length} incass{filteredIncomes.length === 1 ? 'o' : 'i'}</span>
            </div>
            {/* Vista: Mese (default) | Lista piatta | Calendario */}
            <div className="flex gap-0.5 bg-slate-100 rounded-lg p-0.5">
              <button onClick={() => { setScadViewMode('lista'); setListLayout('mese'); }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  scadViewMode === 'lista' && listLayout === 'mese' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <CalendarDays size={13} /> Mese
              </button>
              <button onClick={() => { setScadViewMode('lista'); setListLayout('lista'); }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  scadViewMode === 'lista' && listLayout === 'lista' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <List size={13} /> Lista piatta
              </button>
              <button onClick={() => setScadViewMode('calendario')}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  scadViewMode === 'calendario' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <Calendar size={13} /> Calendario
              </button>
            </div>
          </div>
          )}

          {/* ===== CHIP FILTRI ATTIVI — removibili =====
              "Stai vedendo:" rende esplicito ogni filtro attivo. Nessun filtro
              deve restare attivo in modo invisibile. */}
          {typeFilter !== 'incassi' && (typeFilter || searchTerm || selectedStatus || selectedMethodGroup || dateRange.start || dateRange.end) && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-400 font-medium">Stai vedendo:</span>
              {typeFilter && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-indigo-700 font-medium">
                  {typeFilter === 'fornitori' ? 'Solo Fornitori' : typeFilter === 'fiscali' ? 'Solo Fiscali / Interni' : typeFilter}
                  <button onClick={() => setTypeFilter('')} className="text-indigo-400 hover:text-indigo-600"><X size={11} /></button>
                </span>
              )}
              {selectedStatus && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600">
                  {selectedStatus === 'in_distinta' ? 'In sospeso' : selectedStatus === RIBA_PROVVISORIE_FILTER ? 'RiBa provvisorie' : ((statusConfig as Record<string, { label?: string }>)[selectedStatus]?.label || selectedStatus)} <button onClick={() => setSelectedStatus('')} className="text-slate-400 hover:text-slate-600"><X size={11} /></button>
                </span>
              )}
              {(dateRange.start || dateRange.end) && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600">
                  Periodo {dateRange.start ? `da ${fmtDate(dateRange.start)}` : ''}{dateRange.end ? ` a ${fmtDate(dateRange.end)}` : ''}
                  <button onClick={() => setDateRange({ start: '', end: '' })} className="text-slate-400 hover:text-slate-600"><X size={11} /></button>
                </span>
              )}
              {searchTerm && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600">
                  "{searchTerm}" <button onClick={() => setSearchTerm('')} className="text-slate-400 hover:text-slate-600"><X size={11} /></button>
                </span>
              )}
              {selectedMethodGroup && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600">
                  {paymentGroups.find(g => g.key === selectedMethodGroup)?.label || selectedMethodGroup} <button onClick={() => setSelectedMethodGroup(null)} className="text-slate-400 hover:text-slate-600"><X size={11} /></button>
                </span>
              )}
              <button onClick={() => { setTypeFilter(''); setSearchTerm(''); setSelectedStatus(''); setSelectedMethodGroup(null); setDateRange({ start: '', end: '' }); }}
                className="text-xs text-red-500 hover:text-red-600 font-medium">
                Rimuovi tutti i filtri
              </button>
            </div>
          )}

          {/* ===== BANNER "IN SOSPESO" — spiega lo stato e come chiudere ===== */}
          {selectedStatus === 'in_distinta' && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <Clock size={18} className="text-amber-500 shrink-0 mt-0.5" />
              <div className="text-sm text-amber-800">
                <div className="font-semibold">Fatture in sospeso — in attesa di riscontro bancario</div>
                <p className="text-xs text-amber-700 mt-1 leading-relaxed">
                  Disposte in distinta e tolte dallo scadenzario attivo. Si chiudono da sole quando il
                  movimento bancario viene riconciliato. Se il bonifico non trova riscontro (causale non
                  riconosciuta, o importo netto per note di credito) puoi abbinarlo a mano dalla
                  <Link to="/banche?tab=riconciliazione" className="font-semibold underline mx-1 hover:text-amber-900">Riconciliazione</Link>
                  senza creare doppioni, oppure chiudere la fattura a mano (data + banca) qui sotto con «Chiudi a mano».
                </p>
              </div>
            </div>
          )}

          {/* ===== TOTALE (sempre visibile, coerente col filtro) + vista ===== */}
          {typeFilter !== 'incassi' && (
          <div className="flex items-center justify-between flex-wrap gap-2 border-y border-slate-100 py-2.5">
            {/* Totale "da saldare" = UN unico numero che include reali + stime
                ricorrenti previste (decisione post-#200). Le stime restano azzurre
                nelle righe; qui sotto al totale una nota discreta indica quanta
                parte è stimata. Le stime coperte da fattura reale sono già escluse
                (riconciliazione #200) → niente doppio conteggio. */}
            {(() => {
              const reals = displayPayables.filter(p => !p._isEstimate);
              const estimates = displayPayables.filter(p => p._isEstimate);
              const estTot = estimates.reduce((s, p) => s + (p.amount_remaining || 0), 0);
              const total = displayPayables.reduce((s, p) => s + rowOpenAmount(p), 0);
              const count = reals.length + estimates.length;
              return (
                <div className="flex flex-col">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xs text-slate-400 uppercase tracking-wide font-semibold">Totale da saldare</span>
                    <span className="text-xl font-bold text-slate-900">{fmt(total)} €</span>
                    <span className="text-sm text-slate-400">· {count} scadenz{count === 1 ? 'a' : 'e'}</span>
                  </div>
                  {estimates.length > 0 && (
                    <span className="text-[11px] text-sky-600 mt-0.5">include ≈ {fmt(estTot)} € di ricorrenti previste ({estimates.length} stim{estimates.length === 1 ? 'a' : 'e'})</span>
                  )}
                </div>
              );
            })()}
            {/* Vista: Mese (default) | Lista piatta | Calendario */}
            <div className="flex gap-0.5 bg-slate-100 rounded-lg p-0.5">
              <button onClick={() => { setScadViewMode('lista'); setListLayout('mese'); }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  scadViewMode === 'lista' && listLayout === 'mese' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <CalendarDays size={13} /> Mese
              </button>
              <button onClick={() => { setScadViewMode('lista'); setListLayout('lista'); }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  scadViewMode === 'lista' && listLayout === 'lista' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <List size={13} /> Lista piatta
              </button>
              <button onClick={() => setScadViewMode('calendario')}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  scadViewMode === 'calendario' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <Calendar size={13} /> Calendario
              </button>
            </div>
          </div>
          )}

          {/* ===== CALENDARIO VIEW ===== */}
          {scadViewMode === 'calendario' && typeFilter !== 'incassi' && (() => {
            const year = calendarMonth.getFullYear();
            const month = calendarMonth.getMonth();
            const firstDay = new Date(year, month, 1);
            const lastDay = new Date(year, month + 1, 0);
            // Monday=0 ... Sunday=6 (ISO week)
            const startDow = (firstDay.getDay() + 6) % 7;
            const daysInMonth = lastDay.getDate();

            // Build a map: day number -> array of payables
            const dayMap: Record<number, AnyRow[]> = {};
            displayPayables.forEach(p => {
              if (!p.due_date) return;
              const d = new Date(p.due_date);
              if (d.getFullYear() === year && d.getMonth() === month) {
                const day = d.getDate();
                if (!dayMap[day]) dayMap[day] = [];
                dayMap[day].push(p);
              }
            });

            // Determine dot color for a payable
            const dotColor = (p: AnyRow) => {
              if (p._isEstimate) return 'bg-sky-400'; // stima da ricorrenza
              if (p.status === 'scaduto') return 'bg-red-500';
              if (p.status === 'addebito_automatico') return 'bg-indigo-500';
              if (p.status === 'in_scadenza') return 'bg-amber-500';
              if (p.status === 'pagato') return 'bg-emerald-500';
              return 'bg-blue-500'; // da_pagare, parziale, etc.
            };

            // Build grid cells: leading blanks + days
            const cells: (number | null)[] = [];
            for (let i = 0; i < startDow; i++) cells.push(null);
            for (let d = 1; d <= daysInMonth; d++) cells.push(d);

            const todayDate = new Date();
            const isToday = (day: number | null) => day != null && todayDate.getFullYear() === year && todayDate.getMonth() === month && todayDate.getDate() === day;

            const monthLabel = calendarMonth.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

            // Payables for selected day
            const selectedDayPayables = selectedCalendarDay && dayMap[selectedCalendarDay] ? dayMap[selectedCalendarDay] : [];

            return (
              <div className="space-y-4">
                {/* Month navigation */}
                <div className="flex items-center justify-between">
                  <button onClick={() => setCalendarMonth(new Date(year, month - 1, 1))}
                    title="Mese precedente"
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition">
                    <ChevronLeft size={18} />
                  </button>
                  <h3 className="text-sm font-semibold text-slate-800 capitalize">{monthLabel}</h3>
                  <button onClick={() => setCalendarMonth(new Date(year, month + 1, 1))}
                    title="Mese successivo"
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition">
                    <ChevronRight size={18} />
                  </button>
                </div>

                {/* Calendar grid */}
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  {/* Day-of-week header */}
                  <div className="grid grid-cols-7 border-b border-slate-100">
                    {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map(d => (
                      <div key={d} className="py-2 text-center text-[11px] font-semibold text-slate-400 uppercase tracking-wide">{d}</div>
                    ))}
                  </div>
                  {/* Day cells */}
                  <div className="grid grid-cols-7">
                    {cells.map((day, idx) => {
                      const items = day ? (dayMap[day] || []) : [];
                      const isSelected = day && selectedCalendarDay === day;
                      return (
                        <button key={idx}
                          disabled={!day}
                          onClick={() => day && setSelectedCalendarDay(isSelected ? null : day)}
                          className={`relative min-h-[64px] p-1.5 border-b border-r border-slate-50 text-left transition
                            ${!day ? 'bg-slate-50/30' : 'hover:bg-blue-50/40 cursor-pointer'}
                            ${isSelected ? 'bg-blue-50 ring-1 ring-blue-300 ring-inset' : ''}
                          `}>
                          {day && (
                            <>
                              <span className={`text-xs font-medium ${
                                isToday(day) ? 'bg-blue-600 text-white w-5 h-5 rounded-full inline-flex items-center justify-center' : 'text-slate-600'
                              }`}>
                                {day}
                              </span>
                              {items.length > 0 && (
                                <div className="flex flex-wrap gap-0.5 mt-1">
                                  {items.slice(0, 4).map((p: AnyRow, i: number) => (
                                    <span key={i} className={`w-2 h-2 rounded-full ${dotColor(p)}`} title={`${p.suppliers?.name || ''} - ${fmt(p.amount_remaining)} EUR`} />
                                  ))}
                                  {items.length > 4 && (
                                    <span className="text-[9px] text-slate-400 leading-none">+{items.length - 4}</span>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Legend */}
                <div className="flex items-center gap-4 text-xs text-slate-500">
                  <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Scaduto</div>
                  <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Addebito automatico</div>
                  <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> In scadenza</div>
                  <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Pagato</div>
                  <div className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-blue-500" /> Da pagare</div>
                </div>

                {/* Selected day detail */}
                {selectedCalendarDay && (
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                      <h4 className="text-sm font-semibold text-slate-700">
                        Scadenze del {selectedCalendarDay} {calendarMonth.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}
                        <span className="ml-2 text-xs font-normal text-slate-400">({selectedDayPayables.length} scadenz{selectedDayPayables.length === 1 ? 'a' : 'e'})</span>
                      </h4>
                    </div>
                    {selectedDayPayables.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-400">Nessuna scadenza in questo giorno</div>
                    ) : (
                      <div className="divide-y divide-slate-50">
                        {selectedDayPayables.map((p: AnyRow) => (
                          <div key={p.id} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50/50">
                            <div className="flex items-center gap-3">
                              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${dotColor(p)}`} />
                              <div>
                                <UiTooltip content={p.suppliers?.ragione_sociale || p.suppliers?.name || ''}><div className="text-sm font-medium text-slate-800 truncate max-w-[280px]">{p.suppliers?.ragione_sociale || p.suppliers?.name || '—'}</div></UiTooltip>
                                <UiTooltip content={p.invoice_number || ''}><div className="text-xs text-slate-400 truncate max-w-[280px]">{(p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0) ? 'Nota di credito' : documentTypeLabel(p.document_type as string | null)} {p.invoice_number || '—'}{(p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0) && p.invoice_date ? ` del ${fmtDate(p.invoice_date as string)}` : ''} {p.payment_method ? `- ${(paymentMethodLabels as Record<string, string>)[p.payment_method] || p.payment_method}` : ''}</div></UiTooltip>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className={`text-sm font-semibold ${p.status === 'pagato' ? 'text-slate-400' : (p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0) ? 'text-red-600' : 'text-slate-800'}`}>
                                {fmt(p.amount_remaining || p.gross_amount)} €
                              </span>
                              <StatusPill status={p.status} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ===== INCASSI — CALENDARIO VIEW ===== */}
          {scadViewMode === 'calendario' && typeFilter === 'incassi' && !bankIncomesLoading && bankIncomes.length > 0 && (() => {
            const year = calendarMonth.getFullYear();
            const month = calendarMonth.getMonth();
            const firstDay = new Date(year, month, 1);
            const startDow = (firstDay.getDay() + 6) % 7;
            const daysInMonth = new Date(year, month + 1, 0).getDate();

            const dayMap: Record<number, AnyRow[]> = {};
            filteredIncomes.forEach(i => {
              if (!i.transaction_date) return;
              const d = new Date(String(i.transaction_date));
              if (d.getFullYear() === year && d.getMonth() === month) {
                const day = d.getDate();
                (dayMap[day] = dayMap[day] || []).push(i);
              }
            });

            const cells: (number | null)[] = [];
            for (let k = 0; k < startDow; k++) cells.push(null);
            for (let d = 1; d <= daysInMonth; d++) cells.push(d);
            const todayDate = new Date();
            const isToday = (day: number | null) => day != null && todayDate.getFullYear() === year && todayDate.getMonth() === month && todayDate.getDate() === day;
            const monthLabel = calendarMonth.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
            const selectedDayIncomes = selectedCalendarDay && dayMap[selectedCalendarDay] ? dayMap[selectedCalendarDay] : [];

            return (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <button onClick={() => setCalendarMonth(new Date(year, month - 1, 1))} title="Mese precedente" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"><ChevronLeft size={18} /></button>
                  <h3 className="text-sm font-semibold text-slate-800 capitalize">{monthLabel}</h3>
                  <button onClick={() => setCalendarMonth(new Date(year, month + 1, 1))} title="Mese successivo" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"><ChevronRight size={18} /></button>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="grid grid-cols-7 border-b border-slate-100">
                    {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map(d => (
                      <div key={d} className="py-2 text-center text-[11px] font-semibold text-slate-400 uppercase tracking-wide">{d}</div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7">
                    {cells.map((day, idx) => {
                      const items = day ? (dayMap[day] || []) : [];
                      const isSelected = day && selectedCalendarDay === day;
                      return (
                        <button key={idx} disabled={!day}
                          onClick={() => day && setSelectedCalendarDay(isSelected ? null : day)}
                          className={`relative min-h-[64px] p-1.5 border-b border-r border-slate-50 text-left transition
                            ${!day ? 'bg-slate-50/30' : 'hover:bg-blue-50/40 cursor-pointer'}
                            ${isSelected ? 'bg-blue-50 ring-1 ring-blue-300 ring-inset' : ''}`}>
                          {day && (
                            <>
                              <span className={`text-xs font-medium ${isToday(day) ? 'bg-blue-600 text-white w-5 h-5 rounded-full inline-flex items-center justify-center' : 'text-slate-600'}`}>{day}</span>
                              {items.length > 0 && (
                                <div className="flex flex-wrap gap-0.5 mt-1">
                                  {items.slice(0, 4).map((i: AnyRow, k: number) => (
                                    <span key={k} className="w-2 h-2 rounded-full bg-blue-500" title={`${(i.description || '').slice(0, 40)} — ${fmt(i.amount)} €`} />
                                  ))}
                                  {items.length > 4 && <span className="text-[9px] text-slate-400 leading-none">+{items.length - 4}</span>}
                                </div>
                              )}
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {selectedCalendarDay && (
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                      <h4 className="text-sm font-semibold text-slate-700">
                        Incassi del {selectedCalendarDay} {calendarMonth.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}
                        <span className="ml-2 text-xs font-normal text-slate-400">({selectedDayIncomes.length} incass{selectedDayIncomes.length === 1 ? 'o' : 'i'})</span>
                      </h4>
                    </div>
                    {selectedDayIncomes.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-400">Nessun incasso in questo giorno</div>
                    ) : (
                      <div className="divide-y divide-slate-50">
                        {selectedDayIncomes.map((i: AnyRow) => (
                          <div key={i.id} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50/50">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-blue-500" />
                              <div className="min-w-0">
                                <UiTooltip content={i.description || ''}><div className="text-sm font-medium text-slate-800 truncate max-w-[280px]">{i.description || '—'}</div></UiTooltip>
                                <div className="text-xs text-slate-400 truncate max-w-[280px]">{categorizeIncome(i.description).tipo}{i.bank_accounts?.bank_name ? ` · ${i.bank_accounts.bank_name}` : ''}</div>
                              </div>
                            </div>
                            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">{fmt(i.amount)} €</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ===== INCASSI — viste LISTA (mese collassabile / lista piatta) =====
              Stessa struttura dei pagamenti, dataset bankIncomes. Sorgente:
              bank_transactions + cash_movements con amount > 0. Importi NERI
              senza segno (convenzione granito), niente verde. */}
          {viewMode === 'timeline' && typeFilter === 'incassi' && (scadViewMode === 'lista' || bankIncomesLoading || bankIncomes.length === 0) && (
            bankIncomesLoading ? (
              <div className="bg-white rounded-xl border border-slate-200/80 p-10 text-center text-sm text-slate-500">
                <RefreshCw size={20} className="animate-spin mx-auto mb-2 text-slate-400" /> Caricamento incassi dagli estratti conto…
              </div>
            ) : bankIncomes.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200/80 p-12 text-center">
                <Receipt size={28} className="text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-500 font-medium">Nessun incasso trovato</p>
                <p className="text-xs text-slate-400 mt-1">
                  Gli incassi sono movimenti in entrata (importo positivo) dagli estratti conto bancari.
                  Importa un EC da Import Hub per popolare questa sezione.
                </p>
              </div>
            ) : filteredIncomes.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200/80 p-10 text-center">
                <CheckCircle2 size={28} className="text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-600">Nessun incasso con questi filtri</p>
                <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
                  {incomeBankFilter !== 'all' && (
                    <button onClick={() => setIncomeBankFilter('all')} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">Rimuovi banca <X size={11} /></button>
                  )}
                  {(dateRange.start || dateRange.end) && (
                    <button onClick={() => setDateRange({ start: '', end: '' })} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">Rimuovi periodo <X size={11} /></button>
                  )}
                  {searchTerm && (
                    <button onClick={() => setSearchTerm('')} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">Rimuovi "{searchTerm}" <X size={11} /></button>
                  )}
                  <button onClick={() => { setSearchTerm(''); setIncomeBankFilter('all'); setDateRange({ start: '', end: '' }); }}
                    className="text-xs text-red-500 hover:text-red-600 font-medium">Rimuovi tutti i filtri</button>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
                <div className="overflow-x-auto scroll-shadow-x">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-white z-10">
                      <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-3 text-left font-medium">Data</th>
                        <th className="py-2.5 px-3 text-left font-medium">Descrizione</th>
                        <th className="py-2.5 px-3 text-left font-medium">Tipo</th>
                        <th className="py-2.5 px-3 text-left font-medium">Banca</th>
                        <th className="py-2.5 px-3 text-right font-medium">Importo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(listLayout === 'lista'
                        ? sortedIncomes.map((i): IncomeRenderItem => ({ kind: 'row', i }))
                        : incomeMonthRenderItems
                      ).map((item, idx) => item.kind === 'header' ? (
                        <tr key={`ih-${item.key}`} className="bg-slate-50/80 border-y border-slate-200">
                          <td colSpan={5} className="px-3 py-2">
                            <button onClick={() => toggleIncomeMonth(item.key)} className="w-full flex items-center justify-between text-left">
                              <span className="flex items-center gap-2">
                                <ChevronDown size={15} className={`text-slate-400 transition-transform ${item.collapsed ? '-rotate-90' : ''}`} />
                                <span className="text-sm font-semibold text-slate-800 capitalize">{item.label}</span>
                                <span className="text-xs text-slate-400">· {item.count} incass{item.count === 1 ? 'o' : 'i'}</span>
                              </span>
                              <span className="text-sm font-bold text-slate-900">{fmt(item.subtotal)} €</span>
                            </button>
                          </td>
                        </tr>
                      ) : (() => { const i = item.i; const cat = categorizeIncome(i.description); return (
                        <tr key={i.id} className={`border-b border-slate-50 hover:bg-blue-50/50 transition-colors ${idx % 2 === 1 ? 'bg-slate-50/40' : ''}`}>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[13px] text-slate-600">{fmtDate(i.transaction_date)}</td>
                          <td className="py-2.5 px-3 text-[13px] text-slate-700"><UiTooltip content={i.description || ''}><div className="truncate max-w-md">{i.description || '—'}</div></UiTooltip></td>
                          <td className="py-2.5 px-3"><span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${cat.cls}`}>{cat.tipo}</span></td>
                          <td className="py-2.5 px-3 text-xs text-slate-500">{i.bank_accounts?.bank_name || '—'}</td>
                          <td className="py-2.5 px-3 text-right text-[13px] font-medium text-slate-900 whitespace-nowrap">{fmt(i.amount)} €</td>
                        </tr>
                      ); })())}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}

          {/* Timeline View — Sibill style (Pagamenti / Tutte le scadenze) */}
          {/* ===== EMPTY-STATE CONTESTUALE =====
              Quando un filtro svuota la lista, il sistema spiega il perché e
              offre la rimozione mirata. Mai liste misteriosamente vuote. */}
          {scadViewMode === 'lista' && viewMode === 'timeline' && typeFilter !== 'incassi' && displayPayables.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200/80 p-10 text-center">
              <CheckCircle2 size={28} className="text-slate-300 mx-auto mb-2" />
              {(typeFilter || selectedStatus || selectedMethodGroup || searchTerm || dateRange.start || dateRange.end) ? (
                <>
                  <p className="text-sm font-medium text-slate-600">Nessuna scadenza con questi filtri</p>
                  <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
                    {typeFilter && (
                      <button onClick={() => setTypeFilter('')} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">
                        Rimuovi "{typeFilter === 'fornitori' ? 'Solo Fornitori' : typeFilter === 'fiscali' ? 'Solo Fiscali / Interni' : typeFilter}" <X size={11} />
                      </button>
                    )}
                    {selectedStatus && (
                      <button onClick={() => setSelectedStatus('')} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">
                        Rimuovi "{selectedStatus === 'in_distinta' ? 'In distinta' : selectedStatus === RIBA_PROVVISORIE_FILTER ? 'RiBa provvisorie' : ((statusConfig as Record<string, { label?: string }>)[selectedStatus]?.label || selectedStatus)}" <X size={11} />
                      </button>
                    )}
                    {(dateRange.start || dateRange.end) && (
                      <button onClick={() => setDateRange({ start: '', end: '' })} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">
                        Rimuovi periodo <X size={11} />
                      </button>
                    )}
                    {searchTerm && (
                      <button onClick={() => setSearchTerm('')} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">
                        Rimuovi "{searchTerm}" <X size={11} />
                      </button>
                    )}
                    {selectedMethodGroup && (
                      <button onClick={() => setSelectedMethodGroup(null)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-600 hover:bg-slate-200">
                        Rimuovi metodo <X size={11} />
                      </button>
                    )}
                    <button onClick={() => { setTypeFilter(''); setSearchTerm(''); setSelectedStatus(''); setSelectedMethodGroup(null); setDateRange({ start: '', end: '' }); }}
                      className="text-xs text-red-500 hover:text-red-600 font-medium">Rimuovi tutti i filtri</button>
                  </div>
                </>
              ) : (
                <p className="text-sm font-medium text-slate-600">Nessuna scadenza da saldare. Tutto in regola!</p>
              )}
            </div>
          )}

          {scadViewMode === 'lista' && viewMode === 'timeline' && typeFilter !== 'incassi' && displayPayables.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
              <div className="flex items-center justify-end px-3 py-2 border-b border-slate-100">
                <button
                  onClick={() => setShowCategoryManager(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 border border-slate-200 hover:bg-slate-100 transition"
                  title="Dicono come si paga un tipo di spesa (carta, RID, bonifico) e a quale voce del conto economico va"
                >
                  <Settings size={13} /> Categorie di spesa dei fornitori
                </button>
              </div>
              <div className="overflow-x-auto">
                {/* Bottone reset ordinamento (visibile solo se sort attivo
                    oltre al default) */}
                {sortByPayables.length > 0 && !(sortByPayables.length === 1 && sortByPayables[0].key === 'due_date' && sortByPayables[0].dir === 'asc') && (
                  <div className="px-3 py-1.5 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-700 flex items-center gap-2">
                    <span>Ordinamento personalizzato attivo ({sortByPayables.length} colonn{sortByPayables.length === 1 ? 'a' : 'e'})</span>
                    <button onClick={resetPayablesSort} className="ml-auto text-blue-600 hover:text-blue-800 font-medium">Reset</button>
                  </div>
                )}
                <table className="w-full">
                  <thead className="sticky top-0 bg-white z-10">
                    <tr className="border-b border-slate-100">
                      <th className="py-2.5 px-3 text-center w-10">
                        <button onClick={toggleSelectAll} title="Seleziona/deseleziona tutte" className="text-slate-300 hover:text-slate-600">
                          {selectedIds.size > 0 ? <CheckSquare size={15} /> : <Square size={15} />}
                        </button>
                      </th>
                      <SortableTh sortKey="due_date" sortBy={sortByPayables} onSort={onSortPayables}>Pagamenti</SortableTh>
                      <SortableTh sortKey="suppliers.ragione_sociale" sortBy={sortByPayables} onSort={onSortPayables}>Descrizione</SortableTh>
                      <SortableTh sortKey="gross_amount" sortBy={sortByPayables} onSort={onSortPayables} align="right">Importo</SortableTh>
                      <SortableTh sortKey="status" sortBy={sortByPayables} onSort={onSortPayables} align="center">Stato</SortableTh>
                      <SortableTh sortKey="payment_bank_name" sortBy={sortByPayables} onSort={onSortPayables} align="center">Conto</SortableTh>
                      <SortableTh sortKey="cost_center" sortBy={sortByPayables} onSort={onSortPayables} align="center">Categoria</SortableTh>
                      <th className="py-2.5 px-3 text-right font-medium w-20 text-[11px] uppercase tracking-wider text-slate-500">Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(listLayout === 'lista'
                      ? sortedDisplayPayables.map((p): MonthRenderItem => ({ kind: 'row', p }))
                      : monthRenderItems
                    ).map((item, idx) => item.kind === 'header' ? (
                      <tr key={`mh-${item.key}`} className="bg-slate-50/80 border-y border-slate-200">
                        <td colSpan={8} className="px-3 py-2">
                          <button onClick={() => toggleMonth(item.key)} className="w-full flex items-center justify-between text-left">
                            <span className="flex items-center gap-2">
                              <ChevronDown size={15} className={`text-slate-400 transition-transform ${item.collapsed ? '-rotate-90' : ''}`} />
                              <span className="text-sm font-semibold text-slate-800 capitalize">{item.label}</span>
                              <span className="text-xs text-slate-400">· {item.count + item.estimateCount} scadenz{(item.count + item.estimateCount) === 1 ? 'a' : 'e'}</span>
                            </span>
                            {/* Subtotale mese = reali + stime (numero unico); nota azzurra discreta della quota stimata. */}
                            <span className="flex items-baseline gap-2">
                              <span className="text-sm font-bold text-slate-900">{fmt(item.subtotal + item.estimateSubtotal)} €</span>
                              {item.estimateSubtotal > 0 && <span className="text-[11px] text-sky-600">incl. ≈ {fmt(item.estimateSubtotal)} €</span>}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ) : (() => { const p = item.p;
                      // ── RIGA STIMA da ricorrenza (azzurra, non selezionabile,
                      //    non pagabile): è una previsione, non una scadenza reale. ──
                      if (p._isEstimate) return (
                        <tr key={p.id} className="border-b border-slate-50 bg-sky-50/30 hover:bg-sky-50/60 transition-colors">
                          <td className="py-2.5 px-3 text-center">
                            <UiTooltip content="Stima da ricorrenza: diventa pagabile quando arriva la fattura reale"><Repeat size={13} className="text-sky-400 inline" /></UiTooltip>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="text-[13px] font-medium text-sky-700">
                              {p.due_date ? new Date(p.due_date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
                            </div>
                            <div className="text-[10px] text-sky-400 mt-0.5">{(paymentMethodLabels as Record<string, string>)[p.payment_method || ''] || 'Bonifico'}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <UiTooltip content={(p.suppliers?.ragione_sociale || p.suppliers?.name || '') as string}>
                              <div className="text-[13px] text-sky-800 font-medium truncate max-w-[220px]">{p.suppliers?.ragione_sociale || p.suppliers?.name || '—'}</div>
                            </UiTooltip>
                            <div className="text-[10px] text-sky-500 mt-0.5">≈ Stima da ricorrenza{p.notes ? ` • ${p.notes}` : ''}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-[13px] font-medium whitespace-nowrap text-sky-700">≈ {fmt(p.gross_amount)} €</td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-100 text-[10px] text-sky-700 font-medium">Stima</span>
                            {Boolean(p._possibleMatch) && (
                              <UiTooltip content="Esiste una fattura reale per questo fornitore nel mese, ma con importo diverso: verifica se è la stessa. Nessuna azione automatica.">
                                <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-[10px] text-amber-700 font-medium border border-amber-200"><AlertTriangle size={10} /> Possibile corrispondenza</span>
                              </UiTooltip>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center"><span className="text-[11px] text-slate-300">—</span></td>
                          <td className="py-2.5 px-3 text-center"><span className="text-[10px] text-sky-500">da Ricorrenze</span></td>
                          <td className="py-2.5 px-3 text-right"><span className="text-[11px] text-slate-300">—</span></td>
                        </tr>
                      );
                      return (
                      <React.Fragment key={p.id}>
                        <tr className={`border-b border-slate-50 hover:bg-blue-50/50 transition-colors group ${idx % 2 === 1 ? 'even:bg-slate-50/50' : ''}`}>
                          <td className="py-2.5 px-3 text-center">
                            {p.status !== 'pagato' && (p.gross_amount || 0) >= 0 && p.id && (
                              <button onClick={() => p.id && toggleSelect(p.id, p)} title="Seleziona per la distinta">
                                {selectedIds.has(p.id) ? <CheckSquare size={15} className="text-slate-700" /> : <Square size={15} className="text-slate-300" />}
                              </button>
                            )}
                          </td>
                          {/* PAGAMENTI — data + tipo (Sibill style) */}
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="text-[13px] font-medium text-slate-800">
                              {p.due_date ? new Date(p.due_date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {(paymentMethodLabels as Record<string, string>)[p.payment_method || ''] || 'Bonifico'}
                            </div>
                          </td>
                          {/* DESCRIZIONE — fornitore (riga primaria) + notes/fattura (riga
                              secondaria). La descrizione integrale (notes) è sempre raggiungibile
                              via Tooltip e, se valorizzata, mostrata in chiaro come riga di dettaglio;
                              la riga non è mai anonima (fallback fattura). */}
                          <td className="py-2.5 px-3">
                            {(() => {
                              const supplierLabel = (p.suppliers?.ragione_sociale || p.suppliers?.name || '').trim()
                              const note = (p.notes || '').trim()
                              const isNotaCredito = p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0
                              // Riga fattura in descrizione: numero + data emissione (se presente)
                              // + scadenza naturale (original_due_date, se presente). La scadenza
                              // naturale è la scadenza originale della fattura, distinta dalla
                              // data mostrata nella colonna DATA (che può essere stata rinviata).
                              // Scadenza fiscale (F24, IVA, IRAP...): non e' una fattura. Titolo per
                              // esteso, etichetta del tipo e, sotto, codice tributo e periodo.
                              const isFiscalRow = p._isFiscal === true
                              const fiscalLabel = isFiscalRow ? fiscalTypeLabel(p._fiscalType as string | null) : ''
                              const fiscalSub = isFiscalRow
                                ? ['Scadenza fiscale',
                                   p._fiscalCode ? `tributo ${String(p._fiscalCode)}` : '',
                                   p._fiscalPeriod ? `periodo ${String(p._fiscalPeriod)}` : ''].filter(Boolean).join(' · ')
                                : ''
                              const invoiceLabel = isFiscalRow
                                ? fiscalSub
                                : p.invoice_number && p.invoice_number !== '-'
                                ? `${isNotaCredito ? 'Nota di credito' : documentTypeLabel(p.document_type as string | null, 'long')} • ${p.invoice_number}`
                                  + (p.invoice_date ? ` del ${fmtDate(p.invoice_date as string)}` : '')
                                  + (p.original_due_date ? ` · scad. naturale ${fmtDate(p.original_due_date as string)}` : '')
                                : ''
                              // Fattura a rate (split dall'XML): badge dedicato "rata X/N", sempre
                              // visibile quando le rate sono >1, così tre righe della stessa fattura
                              // non sembrano un doppione.
                              const isRata = (Number(p.installment_total) || 0) > 1
                              // Altre rate della stessa fattura chiuse in via provvisoria
                              // (escono dalla lista): si segnalano qui, sulla rata aperta.
                              const provSiblings = p.status !== 'pagato_provvisorio' ? provisionalSiblingsOf(p, provisionalByInvoice) : []
                              // NC disponibili del fornitore, mostrate "a colpo d'occhio" sulla riga
                              // fattura (NON sulla riga NC stessa) e solo se la fattura e' ancora aperta:
                              // cosi' si vede che ci sono note di credito da scalare senza dover prima
                              // selezionare la fattura. Stessa fonte del chip "Scala note di credito".
                              const availNc = (!isNotaCredito && p.status !== 'pagato' && p.status !== 'annullato')
                                ? openCreditNotesFor(p) : []
                              const availNcTot = availNc.reduce((s, nc) => s + ncAmountOf(nc), 0)
                              // Riga primaria: fornitore se presente, altrimenti la nota, altrimenti la fattura
                              const mainText = supplierLabel || note || (p.invoice_number && p.invoice_number !== '-' ? p.invoice_number : '') || 'N/A'
                              // Riga secondaria: SEMPRE il numero fattura/NC (così si sceglie
                              // senza espandere la riga); se manca, fallback sulla nota. La nota
                              // completa resta comunque leggibile nel tooltip.
                              const subText = invoiceLabel || note
                              const subTooltip = [invoiceLabel, note].filter(Boolean).join(' — ') || subText
                              return (
                                <button onClick={() => {
                                  const sup = suppliers.find(s =>
                                    s.ragione_sociale === (p.suppliers?.ragione_sociale || p.suppliers?.name) ||
                                    s.name === (p.suppliers?.name || p.suppliers?.ragione_sociale)
                                  );
                                  setSupplierDetail(sup || { ragione_sociale: p.suppliers?.ragione_sociale || p.suppliers?.name || 'N/A' });
                                }} className="text-left">
                                  <div className="flex items-center gap-1.5">
                                    {isFiscalRow && (
                                      <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-50 text-[10px] font-semibold text-indigo-700 border border-indigo-100" title="Tipo di scadenza fiscale">
                                        {fiscalLabel}
                                      </span>
                                    )}
                                    <UiTooltip content={mainText}>
                                      <div className={`text-[13px] text-slate-800 hover:text-blue-600 font-medium truncate ${isRata ? 'max-w-[150px]' : isFiscalRow ? 'max-w-[420px]' : 'max-w-[220px]'}`}>
                                        {mainText}
                                      </div>
                                    </UiTooltip>
                                    {isRata && (
                                      <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-50 text-[10px] font-semibold text-indigo-700 border border-indigo-100">
                                        rata {String(p.installment_number)}/{String(p.installment_total)}
                                      </span>
                                    )}
                                    {provSiblings.length > 0 && (
                                      <UiTooltip content={`${provSiblings.map(r => `Rata ${r.installment_number ?? ''}${r.due_date ? ` del ${fmtDate(r.due_date as string)}` : ''} (${fmt(Number(r.gross_amount) || 0)} €)`).join(' · ')} ${provSiblings.length > 1 ? 'chiuse' : 'chiusa'} in automatico alla scadenza, in attesa della distinta o dell'addebito.`}>
                                        <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md bg-teal-50 text-[10px] font-semibold text-teal-700 border border-teal-200">
                                          {provSiblings.length === 1 ? '1 rata provvisoria' : `${provSiblings.length} rate provvisorie`}
                                        </span>
                                      </UiTooltip>
                                    )}
                                    {availNc.length > 0 && (
                                      <UiTooltip content={`Note di credito disponibili da scalare su questo fornitore: ${availNc.map(n => `NC ${n.invoice_number || 's/n'}${n.invoice_date ? ` del ${fmtDate(n.invoice_date as string)}` : ''} −${fmt(ncAmountOf(n))} €`).join(' · ')}. Seleziona la fattura per scalarle.`}>
                                        <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                                          {availNc.length > 1 ? `${availNc.length} NC` : 'NC'} −{fmt(availNcTot)}
                                        </span>
                                      </UiTooltip>
                                    )}
                                  </div>
                                  {subText && (
                                    <UiTooltip content={subTooltip}>
                                      <div className={`text-[10px] text-slate-400 mt-0.5 truncate ${isFiscalRow ? 'max-w-[420px]' : 'max-w-[220px]'}`}>
                                        {subText}
                                      </div>
                                    </UiTooltip>
                                  )}
                                </button>
                              )
                            })()}
                          </td>
                          {/* IMPORTO — click per editare inline (anche scadenze fiscali via dispatch).
                              ROSSO riservato SOLO alle note di credito (importo negativo, con il
                              segno -). Le altre voci, incluse le scadute, restano in nero. */}
                          <td className={`py-2.5 px-3 text-right text-[13px] font-medium whitespace-nowrap ${
                            p.status === 'pagato' ? 'text-slate-400'
                              : (p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0) ? 'text-red-600'
                              : 'text-slate-800'
                          }`}>
                            {inlineEditAmountId === p.id ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                autoFocus
                                value={inlineEditAmountValue}
                                onChange={(e) => setInlineEditAmountValue(e.target.value)}
                                onBlur={() => p.id && handleInlineSaveAmount(p.id, inlineEditAmountValue)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.currentTarget.blur()
                                  if (e.key === 'Escape') setInlineEditAmountId(null)
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="w-24 px-1.5 py-0.5 text-right border-2 border-blue-500 rounded text-sm font-mono focus:outline-none"
                              />
                            ) : (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (p.status === 'pagato' || p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0) return;
                                  setInlineEditAmountId(p.id || null);
                                  setInlineEditAmountValue(String(p.gross_amount ?? 0));
                                }}
                                className={`cursor-pointer hover:bg-blue-50 rounded px-1 -mx-1 transition ${
                                  (Number(p.gross_amount) || 0) === 0 ? 'bg-amber-50 text-amber-700 border border-amber-300 font-medium' : ''
                                }`}
                                title={p.status === 'pagato' ? 'Scadenza pagata' : 'Click per modificare importo'}
                              >
                                {(() => {
                                  // Importo mostrato = quota ancora APERTA. Con un acconto
                                  // parziale già in distinta è il residuo da pagare (differenza),
                                  // non l'intero lordo: così la riga mostra ciò che resta davvero.
                                  const openAmt = rowOpenAmount(p);
                                  const gross = Number(p.gross_amount) || 0;
                                  return openAmt > 0 && +openAmt.toFixed(2) !== +gross.toFixed(2)
                                    ? <><span className="text-slate-500 line-through text-xs mr-1">{fmt(p.gross_amount)}</span>{fmt(openAmt)} €</>
                                    : gross === 0 ? <>Importo da definire</> : <>{fmt(p.gross_amount)} €</>;
                                })()}
                              </span>
                            )}
                            {/* RITENUTA D'ACCONTO (professionisti): l'importo sopra e' gia' il
                                dovuto al fornitore, cioe' quanto esce dalla banca. Il badge
                                ricorda che il totale documento e' piu' alto e che la ritenuta
                                si versa all'Erario con F24, non al fornitore. */}
                            {Math.abs(Number(p.withholding_amount) || 0) > 0.005 && (
                              <UiTooltip content={`Fattura con ritenuta d'acconto. Totale documento ${fmt(Math.abs(Number(p.gross_amount) || 0) + Math.abs(Number(p.withholding_amount) || 0))} € = dovuto al fornitore ${fmt(Math.abs(Number(p.gross_amount) || 0))} € + ritenuta ${fmt(Math.abs(Number(p.withholding_amount) || 0))} €. La ritenuta si versa all'Erario con F24 (entro il 16 del mese successivo al pagamento), non al fornitore.`}>
                                <span className="mt-0.5 block text-[10px] text-violet-700 font-medium whitespace-nowrap">
                                  rit. −{fmt(Math.abs(Number(p.withholding_amount) || 0))} € · doc. {fmt(Math.abs(Number(p.gross_amount) || 0) + Math.abs(Number(p.withholding_amount) || 0))} €
                                </span>
                              </UiTooltip>
                            )}
                          </td>
                          {/* STATO — dropdown editabile Sibill */}
                          <td className="py-2.5 px-3 text-center relative">
                            <button onClick={(e) => { e.stopPropagation(); setStatusDropdownId(statusDropdownId === p.id ? null : p.id); setCategoryDropdownId(null); }}>
                              <StatusPill status={p.status} />
                            </button>
                            {(Number(p.disposizione_amount_pending) || 0) > 0.005 && (
                              p.is_partial_distinta ? (
                                // ACCONTO parziale: la fattura resta aperta col residuo; il badge
                                // dice quanto è già in distinta e in attesa di riscontro bancario.
                                <UiTooltip content={`Acconto di ${fmt(p.disposizione_amount_pending)} € disposto il ${new Date(p.disposizione_date as string).toLocaleDateString('it-IT')}${p.disposizione_bank_name ? ' da ' + p.disposizione_bank_name : ''} — in attesa di riscontro bancario. Residuo ancora da pagare: ${fmt(p.residuo_aperto)} €.`}>
                                  <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-[10px] text-amber-700 font-medium border border-amber-200">
                                    <Clock size={10} /> Acconto {fmt(p.disposizione_amount_pending)} € in distinta
                                  </span>
                                </UiTooltip>
                              ) : (
                                <UiTooltip content={`Disposta il ${new Date(p.disposizione_date as string).toLocaleDateString('it-IT')}${p.disposizione_bank_name ? ' da ' + p.disposizione_bank_name : ''} — in attesa di addebito e riconciliazione`}>
                                  <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-[10px] text-amber-700 font-medium border border-amber-200">
                                    <Clock size={10} /> In distinta {new Date(p.disposizione_date as string).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })}
                                  </span>
                                </UiTooltip>
                              )
                            )}
                            {/* Scadenza fiscale pagata senza addebito di banca agganciato:
                                si lega dopo con la stessa finestra di Scadenze fiscali. */}
                            {p._isFiscal === true && p.status === 'pagato' && !p._fiscalBankTxId && (
                              <div className="mt-1">
                                <button type="button" onClick={(e) => { e.stopPropagation(); legaRigaFiscale(p); }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-[9px] text-amber-700 font-medium border border-amber-200 hover:bg-amber-100"
                                  title="Pagata senza movimento bancario: clicca per scegliere l'addebito che l'ha pagata">
                                  <Landmark size={9} /> da legare alla banca
                                </button>
                              </div>
                            )}
                            {/* Badge "Chiusa a mano" solo finché NON è arrivato il
                                movimento bancario reale: se poi il bonifico viene
                                riconciliato (payment_source='movimento'), la verità è
                                il movimento (colonna Conto) e il badge sparisce, per
                                non mostrare due messaggi in conflitto.
                                E solo su una riga DAVVERO chiusa: il flag
                                closed_manually può restare acceso su una scadenza
                                riaperta con un UPDATE diretto, e il badge finirebbe
                                per dare come pagata una riga che è fra le aperte
                                (caso Spm Investigazioni 31, settembre 2026). */}
                            {Boolean(p.closed_manually) && p.payment_source !== 'movimento'
                              && (Number(p.amount_paid ?? 0) !== 0
                                  || ['pagato', 'parziale', 'nota_credito'].includes(String(p.status ?? ''))) && (
                              <div className="mt-1">
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-50 text-[9px] text-violet-700 font-medium border border-violet-200"
                                  title={`${p.compensazione || 'Chiusa a mano'}${p.payment_date ? ' il ' + new Date(p.payment_date as string).toLocaleDateString('it-IT') : ''}${p.manual_close_reason ? ' — ' + String(p.manual_close_reason) : ''}`}>
                                  {p.compensazione || `✎ Chiusa a mano${p.status === 'parziale' ? ' (parziale)' : ''}`}
                                </span>
                              </div>
                            )}
                            {statusDropdownId === p.id && (
                              <div className="absolute z-50 top-full left-1/2 -translate-x-1/2 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg py-1 min-w-[160px]" onClick={e => e.stopPropagation()}>
                                {['da_pagare', 'scaduto', 'parziale', 'pagato', 'contestato', 'annullato'].map(s => (
                                  <button key={s} onClick={() => p.id && handleSetStatus(p.id, s)}
                                    className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 flex items-center gap-2 ${p.status === s ? 'font-bold' : ''}`}>
                                    <span className={`w-2 h-2 rounded-full ${(statusConfig as Record<string, { bg?: string }>)[s]?.bg?.split(' ')[0] || 'bg-slate-200'}`} />
                                    {(statusConfig as Record<string, { label?: string }>)[s]?.label || s}
                                  </button>
                                ))}
                                <div className="my-1 border-t border-slate-100" />
                                {!(p._isFiscal && p.status === 'pagato') && (
                                <button onClick={() => p._isFiscal ? pagaRigaFiscale(p) : openManualCloseModal(p)}
                                  className="w-full text-left px-3 py-1.5 text-xs hover:bg-violet-50 text-violet-700 font-medium flex items-center gap-2">
                                  ✎ Chiudi a mano…
                                </button>
                                )}
                                {ncCompCandidates(p).length > 0 && (
                                  <button onClick={() => openNcCompModal(p)}
                                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-50 text-emerald-700 font-medium flex items-center gap-2">
                                    <Link2 size={12} /> {isNcRow(p) ? 'Compensa su fattura…' : 'Compensa con nota di credito…'}
                                  </button>
                                )}
                                {isReopenable(p) && (
                                  <button onClick={() => openReopenModal(p)}
                                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-amber-50 text-amber-700 font-medium flex items-center gap-2">
                                    <RotateCcw size={12} /> Riapri fattura…
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          {/* CONTO — REALTÀ del pagamento (non la banca "prevista").
                              Guidato da payment_source (vista, migration 143):
                                movimento -> banca REALE del movimento + data (verde)
                                manuale   -> operatore che ha chiuso + data (viola)
                                storico   -> registrata pagata, nessun movimento (slate)
                                non pagata-> trattino
                              La banca prevista non viene più spacciata per reale: se
                              esiste, compare solo come "prevista" nel tooltip. */}
                          <td className="py-2.5 px-3 text-center">
                            {(() => {
                              const d2 = (s?: string | null) => s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }) : '';
                              const dFull = (s?: string | null) => s ? new Date(s).toLocaleDateString('it-IT') : '';
                              const src = p.payment_source as string | null;
                              const viaDistinta = Boolean(p.disposizione_date) || p.last_action_type === 'disposizione';

                              // 1) Riconciliata da un MOVIMENTO bancario reale
                              if (src === 'movimento' && p.payment_real_bank_name) {
                                const mDate = p.payment_movement_date || p.payment_date;
                                const tip = `Pagato da movimento bancario${mDate ? ' del ' + dFull(mDate) : ''} su ${p.payment_real_bank_name}`
                                  + (p.payment_movement_amount != null ? ` — ${fmt(Math.abs(Number(p.payment_movement_amount)))} €` : '')
                                  + (p.payment_movement_description ? ` — ${p.payment_movement_description}` : '')
                                  + (viaDistinta ? ' (via distinta / RI.BA)' : '');
                                return (
                                  <UiTooltip content={tip}>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-xs text-emerald-700 font-medium border border-emerald-200">
                                      <Landmark size={10} /> {p.payment_real_bank_name}
                                      {mDate ? <span className="text-emerald-500 font-normal">· {d2(mDate)}</span> : null}
                                      {viaDistinta ? <span className="text-emerald-500 font-normal">· distinta</span> : null}
                                    </span>
                                  </UiTooltip>
                                );
                              }

                              // 2a) Chiusa da una NOTA DI CREDITO: nessun pagamento e nessuna
                              // chiusura a mano, quindi niente nome di un operatore.
                              if (src === 'manuale' && p.compensazione) {
                                return (
                                  <UiTooltip content={`${p.compensazione}${p.payment_date ? ' il ' + dFull(p.payment_date) : ''}, nessun movimento di banca`}>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 text-xs text-violet-700 font-medium border border-violet-200">
                                      Compensata
                                      {p.payment_date ? <span className="text-violet-400 font-normal">· {d2(p.payment_date)}</span> : null}
                                    </span>
                                  </UiTooltip>
                                );
                              }

                              // 2b) Chiusa a MANO da un operatore (nessun movimento tracciato)
                              if (src === 'manuale') {
                                const who = p.last_action_by || null;
                                const when = p.payment_date || p.last_action_date;
                                const tip = `Chiusa a mano${who ? ' da ' + who : ''}${when ? ' il ' + dFull(when) : ''}`
                                  + (p.manual_close_reason ? ` — ${p.manual_close_reason}` : '')
                                  + (p.payment_planned_bank_name ? ` — banca prevista: ${p.payment_planned_bank_name}` : '');
                                return (
                                  <UiTooltip content={tip}>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 text-xs text-violet-700 font-medium border border-violet-200">
                                      ✎ A mano{who ? <span className="font-normal">· {who}</span> : null}
                                      {when ? <span className="text-violet-400 font-normal">· {d2(when)}</span> : null}
                                    </span>
                                  </UiTooltip>
                                );
                              }

                              // 3) STORICO: risulta pagata ma senza traccia di movimento (import/pregresso)
                              if (src === 'storico') {
                                const when = p.payment_date;
                                const tip = `Registrata come pagata${when ? ' il ' + dFull(when) : ''} — nessun movimento bancario tracciato (import/pregresso)`
                                  + (p.payment_planned_bank_name ? ` — banca prevista: ${p.payment_planned_bank_name}` : '');
                                return (
                                  <UiTooltip content={tip}>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 text-xs text-slate-500 font-medium border border-slate-200">
                                      <CheckCircle2 size={10} /> Pagato{when ? <span className="text-slate-400 font-normal">· {d2(when)}</span> : null}
                                    </span>
                                  </UiTooltip>
                                );
                              }

                              // 4) Fallback: pagata ma non classificata (raro)
                              if (p.status === 'pagato') {
                                return p.payment_bank_name ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-xs text-emerald-700 font-medium border border-emerald-200" title={`Pagato su ${p.payment_bank_name}`}>
                                    <Landmark size={10} /> {p.payment_bank_name}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-xs text-amber-700 font-medium border border-amber-200" title="Pagata ma senza banca tracciata in Supabase. Probabilmente saldata fuori dall'app o tramite riconciliazione legacy.">
                                    Off-system
                                  </span>
                                );
                              }

                              return <span className="text-xs text-slate-400">—</span>;
                            })()}
                          </td>
                          {/* CATEGORIA — dropdown con ricerca Sibill */}
                          <td className="py-2.5 px-3 text-center relative">
                            {(() => {
                              const cat = categories.find(c => c.id === p.cost_category_id);
                              return (
                                <button onClick={(e) => { e.stopPropagation(); setCategoryDropdownId(categoryDropdownId === p.id ? null : (p.id || null)); setCategorySearch(''); setStatusDropdownId(null); }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition hover:shadow-sm"
                                  style={cat ? { backgroundColor: String(cat.color) + '18', color: String(cat.color || ''), borderColor: String(cat.color) + '40' } : { backgroundColor: '#f8fafc', color: '#94a3b8', borderColor: '#e2e8f0' }}>
                                  {cat ? <><span className="w-2 h-2 rounded-full" style={{ backgroundColor: String(cat.color || '') }} />{String(cat.name || '')}</> : 'Non categorizzata'}
                                </button>
                              );
                            })()}
                            {categoryDropdownId === p.id && (
                              <div className="absolute z-50 top-full left-1/2 -translate-x-1/2 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg w-[220px] max-h-[280px] overflow-hidden" onClick={e => e.stopPropagation()}>
                                <div className="p-2 border-b border-slate-100">
                                  <input type="text" placeholder="Cerca o crea una categoria" value={categorySearch}
                                    onChange={e => setCategorySearch(e.target.value)} autoFocus
                                    className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-400" />
                                </div>
                                <div className="overflow-y-auto max-h-[220px] py-1">
                                  <button onClick={() => p.id && handleSetCategory(p.id, '')}
                                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 text-slate-400 flex items-center gap-2">
                                    <X size={10} /> Rimuovi categoria
                                  </button>
                                  {categories
                                    .filter(c => !categorySearch || (c.name as string | null | undefined)?.toLowerCase().includes(categorySearch.toLowerCase()))
                                    .map(c => (
                                    <button key={c.id} onClick={() => p.id && c.id && handleSetCategory(p.id, c.id)}
                                      className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 flex items-center gap-2 ${p.cost_category_id === c.id ? 'font-bold bg-slate-50' : ''}`}>
                                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: String(c.color || '') }} />
                                      <UiTooltip content={String(c.name || '')}><span className="truncate">{String(c.name || '')}</span></UiTooltip>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </td>
                          {/* AZIONI — Paga + Vedi fattura + Edit + Delete */}
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex justify-end gap-0.5">
                              {/* NB: pagamento via A-Cube si lancia dal bottom-sheet multi-checkbox.
                                  Bottone singolo rimosso per evitare duplicato di TesoreriaManuale. */}
                              {/* Vedi fattura XML */}
                              {p.invoice_number && (
                                <button onClick={async () => {
                                  // Fix ticket "CT INDUSTRIE / MICHELE FISCO": il numero fattura NON e'
                                  // univoco tra fornitori. 1) match esatto via electronic_invoice_id del
                                  // payable; 2) fallback numero + azienda + P.IVA fornitore.
                                  let xml: string | null = null
                                  if (p.id) {
                                    const { data: pay } = await supabase.from('payables')
                                      .select('electronic_invoice_id')
                                      .eq('id', p.id)
                                      .maybeSingle()
                                    if (pay?.electronic_invoice_id) {
                                      const { data } = await supabase.from('electronic_invoices')
                                        .select('xml_content')
                                        .eq('id', pay.electronic_invoice_id)
                                        .not('xml_content', 'is', null)
                                        .maybeSingle()
                                      xml = data?.xml_content || null
                                    }
                                  }
                                  if (!xml && COMPANY_ID) {
                                    let q = supabase.from('electronic_invoices')
                                      .select('xml_content')
                                      .eq('invoice_number', p.invoice_number || '')
                                      .eq('company_id', COMPANY_ID)
                                      .not('xml_content', 'is', null)
                                    if (p.supplier_vat) q = q.eq('supplier_vat', p.supplier_vat)
                                    const { data } = await q.limit(1).maybeSingle()
                                    xml = data?.xml_content || null
                                  }
                                  if (xml) {
                                    setViewingXml(xml)
                                  } else {
                                    toast({ type: 'warning', message: 'XML fattura non disponibile per questa scadenza' })
                                  }
                                }}
                                  className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                                  title="Visualizza fattura XML">
                                  <Eye size={13} />
                                </button>
                              )}
                              {/* Rimuovi dalla distinta — solo se la scadenza è in distinta. NON sulle
                                  note di credito: la NC è collegata alla distinta tramite la fattura, quindi
                                  si stacca rimuovendo la FATTURA (che elimina i legami NC 'pending'). */}
                              {!!p.disposizione_date && p.status !== 'pagato' && p.status !== 'annullato'
                                && !(p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0) && (
                                <button onClick={() => p.id && setRemoveDistintaModal({ payableId: p.id, invoiceNumber: p.invoice_number || '' })}
                                  className="p-1 rounded text-amber-500 hover:text-amber-700 hover:bg-amber-50"
                                  title="Rimuovi dalla distinta">
                                  <Ban size={12} />
                                </button>
                              )}
                              {/* Rimanda scadenza (cambia due_date) — visibile su tutte le non pagate */}
                              {p.status !== 'pagato' && (
                                <button onClick={() => setRinviaModal({ open: true, scheduleId: p.id || null, currentDueDate: p.due_date || null, invoiceNumber: p.invoice_number || null })}
                                  className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50"
                                  title="Rimanda scadenza (fine mese successivo o data scelta)">
                                  <Calendar size={12} />
                                </button>
                              )}
                              {/* Chiudi a mano — chiusura contabile manuale (fatture: totale/parziale; NC: chiusura in AVERE) */}
                              {p.status !== 'pagato' && p.status !== 'annullato' && !p.closed_manually && p.id && (
                                <button onClick={() => p._isFiscal ? pagaRigaFiscale(p) : openManualCloseModal(p)}
                                  className="p-1 rounded text-slate-400 hover:text-violet-600 hover:bg-violet-50"
                                  title={p._isFiscal
                                    ? 'Segna pagata: scegli l\'addebito di banca che ha pagato la scadenza'
                                    : (p.status === 'nota_credito' || (Number(p.gross_amount) || 0) < 0)
                                    ? 'Chiudi a mano la nota di credito — registra in AVERE nel partitario'
                                    : 'Chiudi a mano (totale o parziale) — registra in partitario'}>
                                  <CheckCircle2 size={13} />
                                </button>
                              )}
                              {/* Compensa con NC — fattura ↔ nota di credito dello stesso fornitore, totale o
                                  parziale, senza movimento bancario (migration 170) */}
                              {ncCompCandidates(p).length > 0 && (
                                <button onClick={() => openNcCompModal(p)}
                                  className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
                                  title={isNcRow(p)
                                    ? 'Compensa la nota di credito su una fattura aperta del fornitore (totale o parziale)'
                                    : 'Compensa con una nota di credito del fornitore (totale o parziale) — nessun movimento bancario'}>
                                  <Link2 size={13} />
                                </button>
                              )}
                              {/* Riapri — riporta ad aperta una scadenza chiusa per errore (a mano o
                                  riconciliata male): libera l'eventuale movimento bancario per il riabbinamento */}
                              {isReopenable(p) && (
                                <button onClick={() => openReopenModal(p)}
                                  className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50"
                                  title="Riapri fattura (chiusa per errore o riconciliata male)">
                                  <RotateCcw size={13} />
                                </button>
                              )}
                              <button onClick={() => setModals({ ...modals, editSchedule: { open: true, schedule: p } })}
                                className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                                title="Modifica">
                                <Edit2 size={12} />
                              </button>
                              <button onClick={() => setModals({ ...modals, deleteConfirm: { open: true, scheduleId: p.id || null, invoiceNumber: p.invoice_number || null, recurringCostId: (p.recurring_cost_id as string | null) || null } })}
                                className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                                title="Elimina">
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {p.id && selectedIds.has(p.id) && paymentPlan[p.id] && (() => {
                          const pid = p.id;
                          const plan = paymentPlan[pid];
                          // Residuo su cui si imposta acconto/saldo = quota ancora aperta
                          // (per una fattura con acconto già in distinta è il residuo).
                          const residuo = rowOpenAmount(p);
                          const ncAltrove = ncScalateAltrove(pid);
                          const ncOpts = openCreditNotesFor(p).filter(nc => !ncAltrove.has(nc.id as string) || (plan.ncIds || []).includes(nc.id as string));
                          // PERIODO = mese di SCADENZA della fattura che si sta pagando, cioè il mese
                          // sotto cui la fattura compare nello scadenzario (raggruppamento per due_date).
                          // Le NC con scadenza nello STESSO mese (o precedente) fanno parte del periodo
                          // che si sta saldando → verdi, in cima. Le NC con scadenza in un mese
                          // SUCCESSIVO sono "quelle successive": ambra, scalabili comunque ma distinte a
                          // colpo d'occhio. NB: sul chip resta mostrata la DATA DI EMISSIONE della NC;
                          // il colore dipende dal periodo di scadenza (una fattura di febbraio con
                          // scadenza a giugno si abbina alle NC che scadono a giugno, non a febbraio).
                          const monthIdx = (d: unknown): number | null => {
                            if (!d) return null;
                            const dt = new Date(d as string);
                            return Number.isNaN(dt.getTime()) ? null : dt.getFullYear() * 12 + dt.getMonth();
                          };
                          const invDueMonth = monthIdx(p.due_date);
                          // "Successiva" = scadenza in un mese oltre quello della fattura pagata.
                          const ncIsSuccessive = (nc: AnyRow): boolean => {
                            const m = monthIdx(nc.due_date);
                            return invDueMonth != null && m != null && m > invDueMonth;
                          };
                          // Ordine a 3 livelli richiesto: prima le NC di mesi PRECEDENTI alla fattura
                          // (le più vecchie da smaltire), poi quelle del mese CORRENTE, infine le
                          // SUCCESSIVE. Precedenti e correnti sono entrambe "da compensare ora" (verdi);
                          // le successive restano ambra.
                          const ncRank = (nc: AnyRow): number => {
                            const m = monthIdx(nc.due_date);
                            if (invDueMonth == null || m == null) return 1; // ignoto → tratta come corrente
                            if (m < invDueMonth) return 0; // precedenti → in cima
                            if (m > invDueMonth) return 2; // successive → in coda
                            return 1;                       // mese corrente → in mezzo
                          };
                          const ncOptsSorted = [...ncOpts].sort((a, b) => {
                            const ra = ncRank(a), rb = ncRank(b);
                            if (ra !== rb) return ra - rb; // precedenti → correnti → successive
                            const da = a.due_date ? new Date(a.due_date as string).getTime() : 0;
                            const db = b.due_date ? new Date(b.due_date as string).getTime() : 0;
                            if (da !== db) return da - db; // poi per scadenza crescente
                            const ta = a.invoice_date ? new Date(a.invoice_date as string).getTime() : 0;
                            const tb = b.invoice_date ? new Date(b.invoice_date as string).getTime() : 0;
                            return ta - tb; // infine per data di emissione crescente
                          });
                          const ncHasSameMonth = ncOptsSorted.some(nc => !ncIsSuccessive(nc));
                          const ncHasOtherMonth = ncOptsSorted.some(ncIsSuccessive);
                          // Credito scalato DAVVERO su questa fattura (anche quello arrivato da una
                          // nota spuntata su un'altra fattura) e credito spuntato qui che è passato
                          // alle altre: regola del 16/12/2026, src/lib/noteCreditoRiporto.ts.
                          const ncTot = plan.ncUsi
                            ? plan.ncUsi.reduce((s, u) => s + u.importo, 0)
                            : (plan.ncIds || []).reduce((s, nid) => { const nc = payables.find(x => x.id === nid); return s + (nc ? ncAmountOf(nc) : 0); }, 0);
                          const ncUscito = Number(plan.ncUscito) || 0;
                          const ncAvanzo = Number(plan.ncAvanzo) || 0;
                          // Dove sono finite le note spuntate qui che non ci stavano
                          const ncPassate: { ncId: string; rigaId: string; importo: number }[] = [];
                          for (const sid of selectedIds) {
                            if (sid === pid) continue;
                            for (const u of paymentPlan[sid]?.ncUsi || []) {
                              if (u.riportata && u.daRigaId === pid) ncPassate.push({ ncId: u.ncId, rigaId: sid, importo: u.importo });
                            }
                          }
                          const numDi = (id: string): string => String(payables.find(x => x.id === id)?.invoice_number || 's/n');
                          const baseAmt = plan.type === 'saldo' ? residuo : (Number(plan.baseAmount) || 0);
                          // Residuo della FATTURA che resterà da pagare in un secondo momento
                          // dopo questo acconto (residuo attuale − importo scelto). Con "Saldo"
                          // vale 0 (la fattura si chiude). È l'importo "da saldare dopo" richiesto.
                          const residuoDopo = +(residuo - baseAmt).toFixed(2);
                          const { tipo: tipoKind, label: tipoLabel } = distintaTipo(p, plan);
                          return (
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <td colSpan={9} className="px-4 py-2.5">
                              <div className="flex items-center gap-4 flex-wrap">
                                <div>
                                  <label className="text-xs font-medium text-slate-600 block mb-1">Banca</label>
                                  <select value={plan.bankId} onChange={e => updatePlan(pid, 'bankId', e.target.value)}
                                    className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm w-52">
                                    <option value="">Seleziona banca...</option>
                                    {/* Mostro il residuo previsionale e, quando ci sono distinte
                                        già disposte, anche la disponibilità REALE: il previsionale
                                        informa, non limita la banca selezionabile. */}
                                    {bankAccounts.map(ba => {
                                      const bidStr = String(ba.id);
                                      const prev = bankBalances[bidStr] ?? 0;
                                      const reale = bankRealBalances[bidStr] ?? 0;
                                      const label = Math.abs(reale - prev) > 0.005
                                        ? `${nomeConto(ba)} (prev. ${fmt(prev)} € · reale ${fmt(reale)} €)`
                                        : `${nomeConto(ba)} (${fmt(prev)} €)`;
                                      return <option key={bidStr} value={bidStr}>{label}</option>;
                                    })}
                                  </select>
                                </div>
                                <div>
                                  <label className="text-xs font-medium text-slate-600 block mb-1">Tipo</label>
                                  <div className="flex rounded-lg overflow-hidden border border-slate-300">
                                    <button onClick={() => recomputePlan(pid, { type: 'saldo' })}
                                      className={`px-3 py-1.5 text-sm font-medium ${plan.type === 'saldo' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600'}`}>
                                      Saldo
                                    </button>
                                    <button onClick={() => recomputePlan(pid, { type: 'parziale', baseAmount: plan.baseAmount ?? residuo })}
                                      className={`px-3 py-1.5 text-sm font-medium ${plan.type === 'parziale' ? 'bg-amber-500 text-white' : 'bg-white text-slate-600'}`}>
                                      Parziale
                                    </button>
                                  </div>
                                </div>
                                {plan.type === 'parziale' && (
                                  <div>
                                    <label className="text-xs font-medium text-slate-600 block mb-1">Acconto (lordo)</label>
                                    <div className="flex items-center gap-1.5">
                                      {/* Importo scelto a mano dall'operatrice… */}
                                      <input type="number" step="0.01" value={plan.baseAmount ?? plan.amount}
                                        onChange={e => recomputePlan(pid, { baseAmount: Math.min(Number(e.target.value) || 0, residuo) })}
                                        onWheel={e => e.currentTarget.blur()}
                                        className="no-spin px-2 py-1.5 border border-slate-300 rounded-lg text-sm w-32" />
                                      {/* …oppure 50% del residuo, calcolato in automatico. */}
                                      <button type="button"
                                        onClick={() => recomputePlan(pid, { baseAmount: +(residuo / 2).toFixed(2) })}
                                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-100 text-amber-700 hover:bg-amber-200 border border-amber-200 whitespace-nowrap"
                                        title={`Imposta l'acconto al 50% del residuo (${fmt(+(residuo / 2).toFixed(2))} €)`}>
                                        50%
                                      </button>
                                    </div>
                                  </div>
                                )}
                                {/* Scala note di credito — NC aperte dello stesso fornitore, ordinate per
                                    data: quelle dello STESSO periodo di scadenza della fattura in cima
                                    (verdi), quelle con scadenza SUCCESSIVA in coda (ambra), comunque
                                    scalabili. Selezionandole, l'importo del bonifico scende del loro
                                    valore e la causale le cita. */}
                                {ncOptsSorted.length > 0 && (
                                  <div className="min-w-48">
                                    <label className="text-xs font-medium text-slate-600 block mb-1">
                                      Scala note di credito
                                      {ncHasSameMonth && ncHasOtherMonth && (
                                        <span className="ml-1 font-normal text-slate-400">— verde: stesso periodo · ambra: scadenze successive</span>
                                      )}
                                    </label>
                                    <div className="flex flex-wrap gap-1">
                                      {ncOptsSorted.map(nc => {
                                        const on = (plan.ncIds || []).includes(nc.id as string);
                                        const successive = ncIsSuccessive(nc);
                                        // Verde = stesso periodo di scadenza (compensazione del mese);
                                        // ambra = scadenza successiva (scalabile comunque).
                                        const cls = !successive
                                          ? (on ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100')
                                          : (on ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-700 border-amber-300 hover:bg-amber-50');
                                        return (
                                          <button key={String(nc.id)} type="button"
                                            onClick={() => {
                                              const cur = new Set(plan.ncIds || []);
                                              if (on) cur.delete(nc.id as string); else cur.add(nc.id as string);
                                              recomputePlan(pid, { ncIds: Array.from(cur) });
                                            }}
                                            className={`px-2 py-1 rounded-md text-xs font-medium border ${cls}`}
                                            title={`Nota di credito ${nc.invoice_number || ''}${nc.invoice_date ? ` del ${fmtDate(nc.invoice_date as string)}` : ''} — ${fmt(ncAmountOf(nc))} €${successive ? ' — scadenza successiva (scalabile comunque)' : ' — stesso periodo di scadenza della fattura'}`}>
                                            {on ? '✓ ' : ''}NC {nc.invoice_number || 's/n'}{nc.invoice_date ? ` del ${fmtDate(nc.invoice_date as string)}` : ''} −{fmt(ncAmountOf(nc))}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                                <div className="flex-1 min-w-48">
                                  <label className="text-xs font-medium text-slate-600 block mb-1">Note (causale)</label>
                                  <input type="text" value={plan.note} onChange={e => updatePlan(pid, 'note', e.target.value)}
                                    placeholder="Causale / motivo..." className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm w-full" />
                                </div>
                              </div>
                              {/* Riepilogo tipo + netto bonifico (aggiornato live) */}
                              <div className="mt-2 flex items-center gap-2 flex-wrap text-xs">
                                <span className={`px-1.5 py-0.5 rounded font-semibold ${tipoKind === 'SALDO' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{tipoLabel}</span>
                                <span className="text-slate-500">Netto bonifico:</span>
                                <span className="font-bold text-slate-800">{fmt(plan.amount)} €</span>
                                {ncTot > 0 && (
                                  <span className="text-slate-400">({fmt(baseAmt)} − NC {fmt(ncTot)})</span>
                                )}
                                {/* Importo residuo della fattura da saldare in un pagamento successivo.
                                    Compare solo nei pagamenti parziali (con "Saldo" è 0). */}
                                {residuoDopo > 0.005 && (
                                  <span className="ml-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                                    Residuo da saldare dopo: <span className="font-bold text-slate-800">{fmt(residuoDopo)} €</span>
                                  </span>
                                )}
                              </div>
                              {/* Dettaglio note di credito compensate: numero + DATA emissione + importo,
                                  sempre insieme (regola: la NC si mostra ovunque con la sua data). */}
                              {ncTot > 0 && (
                                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                  {plan.ncUsi
                                    ? plan.ncUsi.map(u => {
                                      const nc = payables.find(x => x.id === u.ncId);
                                      if (!nc) return null;
                                      return (
                                        <span key={u.ncId} className={u.riportata ? 'text-emerald-700' : ''}>
                                          NC {nc.invoice_number || 's/n'}{nc.invoice_date ? ` del ${fmtDate(nc.invoice_date as string)}` : ''} · −{fmt(u.importo)} €
                                          {u.riportata && u.daRigaId ? ` (spuntata sulla fattura ${numDi(u.daRigaId)})` : ''}
                                        </span>
                                      );
                                    })
                                    : (plan.ncIds || []).map(nid => {
                                      const nc = payables.find(x => x.id === nid);
                                      if (!nc) return null;
                                      return (
                                        <span key={nid}>
                                          NC {nc.invoice_number || 's/n'}{nc.invoice_date ? ` del ${fmtDate(nc.invoice_date as string)}` : ''} · −{fmt(ncAmountOf(nc))} €
                                        </span>
                                      );
                                    })}
                                </div>
                              )}
                              {/* Note più grandi della fattura: il credito in più non si perde, passa
                                  alle altre fatture dello stesso fornitore (Patrizio, 16/12/2026). */}
                              {ncUscito > 0.005 && (
                                <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                                  <div>
                                    Le note spuntate qui superano la fattura: <span className="font-bold">−{fmt(ncUscito)} €</span> di credito si scalano sulle altre fatture di questo fornitore che hai selezionato.
                                  </div>
                                  {ncPassate.length > 0 && (
                                    <div className="mt-0.5 text-amber-800">
                                      {ncPassate.map(x => `NC ${numDi(x.ncId)} −${fmt(x.importo)} € sulla fattura ${numDi(x.rigaId)}`).join(' · ')}
                                    </div>
                                  )}
                                  {ncAvanzo > 0.005 && (
                                    <div className="mt-0.5 font-semibold text-rose-700">
                                      Restano −{fmt(ncAvanzo)} € di credito sulle note: le fatture selezionate non bastano. Il credito non si perde, resta sulla nota per i prossimi pagamenti.
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                          );
                        })()}
                      </React.Fragment>
                    ); })())}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Per Fornitore View */}
          {scadViewMode === 'lista' && viewMode === 'fornitore' && (
            <div className="space-y-3">
              {groupedBySupplier.map(([name, group]) => (
                <div key={name} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h3 className="font-medium text-slate-900">{name}</h3>
                      <span className="text-xs text-slate-500">{group.items.length} fatture</span>
                    </div>
                    <div className="flex gap-6 text-sm">
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Totale</div>
                        <div className="font-bold">{fmt(group.total)} €</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-emerald-600">Pagato</div>
                        <div className="font-bold text-emerald-600">{fmt(group.paid)} €</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-red-600">Rimane</div>
                        <div className="font-bold text-red-600">{fmt(group.remaining)} €</div>
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto scroll-shadow-x">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-100 z-10">
                        <tr>
                          <th className="py-2 px-3 text-center w-10"></th>
                          <th className="py-2 px-4 text-left text-xs font-medium text-slate-600">Fattura</th>
                          <th className="py-2 px-4 text-left text-xs font-medium text-slate-600">Scadenza</th>
                          <th className="py-2 px-4 text-right text-xs font-medium text-slate-600">Importo</th>
                          <th className="py-2 px-4 text-left text-xs font-medium text-slate-600">Stato</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map((p, idx) => (
                          <tr key={p.id} className={`border-b border-slate-50 hover:bg-blue-50/50 transition-colors ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                            <td className="py-2 px-3 text-center">
                              {p.status !== 'pagato' && (p.gross_amount || 0) >= 0 && p.id && (
                                <button onClick={() => p.id && toggleSelect(p.id, p)} title="Seleziona per la distinta">
                                  {selectedIds.has(p.id) ? <CheckSquare size={16} /> : <Square size={16} />}
                                </button>
                              )}
                            </td>
                            <td className="py-2 px-4">{p.invoice_number}</td>
                            <td className="py-2 px-4">{fmtDate(p.due_date)}</td>
                            <td className="py-2 px-4 text-right">{fmt(p.amount_remaining)} €</td>
                            <td className="py-2 px-4">
                              <div className="flex items-center gap-1">
                                <StatusPill status={p.status} />
                                {p.status === 'pagato' && (
                                  p.cash_movement_id
                                    ? <span title="Riconciliato" className="text-emerald-500 text-xs">&#x2705;</span>
                                    : <span title="Non riconciliato" className="text-amber-500 text-xs">&#x26A0;&#xFE0F;</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Per Mese View */}
          {scadViewMode === 'lista' && viewMode === 'mese' && (
            <div className="space-y-3">
              {groupedByMonth.map(([key, group]) => (
                <div key={key} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h3 className="font-medium text-slate-900 capitalize">{group.label}</h3>
                      <span className="text-xs text-slate-500">{group.items.length} fatture</span>
                    </div>
                    <div className="flex gap-6 text-sm">
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Totale</div>
                        <div className="font-bold">{fmt(group.total)} €</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-emerald-600">Pagato</div>
                        <div className="font-bold text-emerald-600">{fmt(group.paid)} €</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-red-600">Rimane</div>
                        <div className="font-bold text-red-600">{fmt(group.remaining)} €</div>
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto scroll-shadow-x">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-100 z-10">
                        <tr>
                          <th className="py-2 px-3 text-center w-10"></th>
                          <th className="py-2 px-4 text-left text-xs font-medium text-slate-600">Fornitore</th>
                          <th className="py-2 px-4 text-left text-xs font-medium text-slate-600">Fattura</th>
                          <th className="py-2 px-4 text-right text-xs font-medium text-slate-600">Importo</th>
                          <th className="py-2 px-4 text-left text-xs font-medium text-slate-600">Stato</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map((p, idx) => (
                          <tr key={p.id} className={`border-b border-slate-50 hover:bg-blue-50/50 transition-colors ${idx % 2 === 1 ? 'bg-slate-50/50' : ''}`}>
                            <td className="py-2 px-3 text-center">
                              {p.status !== 'pagato' && (p.gross_amount || 0) >= 0 && p.id && (
                                <button onClick={() => p.id && toggleSelect(p.id, p)} title="Seleziona per la distinta">
                                  {selectedIds.has(p.id) ? <CheckSquare size={16} /> : <Square size={16} />}
                                </button>
                              )}
                            </td>
                            <td className="py-2 px-4 font-medium">{p.suppliers?.ragione_sociale || p.suppliers?.name || 'N/A'}</td>
                            <td className="py-2 px-4">{p.invoice_number}</td>
                            <td className="py-2 px-4 text-right">{fmt(p.amount_remaining)} €</td>
                            <td className="py-2 px-4">
                              <div className="flex items-center gap-1">
                                <StatusPill status={p.status} />
                                {p.status === 'pagato' && (
                                  p.cash_movement_id
                                    ? <span title="Riconciliato" className="text-emerald-500 text-xs">&#x2705;</span>
                                    : <span title="Non riconciliato" className="text-amber-500 text-xs">&#x26A0;&#xFE0F;</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Charts View */}
          {scadViewMode === 'lista' && viewMode === 'charts' && (
            <ScadenzeCharts
              monthlyData={monthlyData}
              categoryData={categoryData}
              agingAnalysis={agingAnalysis}
              displayPayables={displayPayables}
            />
          )}

          {/* Spazio in fondo alla lista: riserva l'altezza della barra fissa "Crea distinta"
              così le ultime scadenze non restano coperte e si può scrollare fin sotto. */}
          {selectedIds.size > 0 && <div aria-hidden className="h-56" />}

          {/* Floating Action Bar for Bulk Payments */}
          <BulkPaymentBar
            selectedCount={selectedIds.size}
            selectedTotal={selectedTotal}
            ncScalate={noteSelezione.scalate}
            ncAvanzo={noteSelezione.avanzo}
            bankSpending={bankSpending}
            bankBalances={bankBalances}
            bankBaseBalances={bankBaseBalances}
            bankRealBalances={bankRealBalances}
            bankCommitted={committedByAccount}
            bankAccounts={bankAccounts}
            overCommittedCount={overCommittedBankIds.length}
            overRealCount={overRealBankIds.length}
            missingBankCount={missingBankCount}
            isSaving={isSaving}
            onClear={() => { setSelectedIds(new Set()); setPaymentPlan({}); }}
            onConfirm={confirmPayments}
          />
        </>
      ) : null}
      </div>{/* chiude content wrapper */}

      {/* Conferma custom (sostituisce confirm() nativo) */}
      <Modal open={!!confirmDialog} onClose={() => { confirmDialog?.resolve(false); setConfirmDialog(null); }} title="Conferma">
        <div className="space-y-4">
          <p className="text-sm text-slate-700 whitespace-pre-line">{confirmDialog?.message}</p>
          <div className="flex gap-3 pt-2">
            <button onClick={() => { confirmDialog?.resolve(false); setConfirmDialog(null); }}
              className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">Annulla</button>
            <button onClick={() => { confirmDialog?.resolve(true); setConfirmDialog(null); }}
              className="flex-1 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">Conferma</button>
          </div>
        </div>
      </Modal>

      {/* Distinta RiBa: upload + riscontro al centesimo + conferma */}
      {ribaDistintaOpen && COMPANY_ID && (
        <RibaDistintaModal
          open={ribaDistintaOpen}
          onClose={() => setRibaDistintaOpen(false)}
          companyId={COMPANY_ID}
          bankAccounts={bankAccounts as unknown as { id: string; bank_name?: string | null; account_name?: string | null; iban?: string | null }[]}
          suppliers={suppliers as unknown as { id: string; name?: string | null; partita_iva?: string | null; vat_number?: string | null }[]}
          onDone={fetchData}
        />
      )}

      {/* Note di credito RiBa da abbinare a mano (Fase 3) */}
      {ribaNcOpen && COMPANY_ID && (
        <RibaCreditNotesModal
          open={ribaNcOpen}
          onClose={() => setRibaNcOpen(false)}
          companyId={COMPANY_ID}
          onDone={fetchData}
        />
      )}

      {/* Email Config Modal */}
      {showEmailConfig && (
        <Modal open={true} onClose={() => { setEmailRecipients(savedEmailRecipients); setShowEmailConfig(false); }} title="Destinatari Email">
          <div className="space-y-3">
            <input type="text" value={emailRecipients} onChange={e => setEmailRecipients(e.target.value)}
              placeholder="admin@azienda.com, contabile@azienda.com"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none" />
            <div className="flex gap-3 pt-2">
              <button onClick={() => { setEmailRecipients(savedEmailRecipients); setShowEmailConfig(false); }} className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">Annulla</button>
              <button onClick={async () => {
                // L'invio dal server accetta solo i destinatari salvati qui:
                // se il salvataggio non riesce va detto, altrimenti l'invio fallisce dopo.
                if (COMPANY_ID) {
                  // Si uniscono le altre chiavi di settings: prima l'update le cancellava.
                  const { data: cur } = await supabase.from('companies').select('settings').eq('id', COMPANY_ID).maybeSingle();
                  const curSettings = ((cur as { settings?: Record<string, unknown> | null } | null)?.settings) ?? {};
                  const { data: saved, error: saveErr } = await supabase.from('companies')
                    .update({ settings: { ...curSettings, email_scadenzario: emailRecipients } } as never)
                    .eq('id', COMPANY_ID)
                    .select('id');
                  if (saveErr || !saved || saved.length === 0) {
                    // La RLS di companies ammette l'aggiornamento solo all'amministratore:
                    // per gli altri ruoli l'update tocca 0 righe senza errore.
                    toast({ type: 'error', message: saveErr ? 'Destinatari non salvati: ' + saveErr.message : 'Destinatari non salvati: solo un amministratore può cambiarli. Chiedi a lui di salvarli.' });
                    return;
                  }
                  setSavedEmailRecipients(emailRecipients);
                }
                setShowEmailConfig(false);
              }} className="flex-1 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">Salva</button>
            </div>
          </div>
        </Modal>
      )}

      {/* Supplier Detail Popup */}
      <SupplierDetailModal supplier={supplierDetail} onClose={() => setSupplierDetail(null)} />

      {/* Gestione categorie di costo: crea/modifica + fornitori collegati */}
      <CategoryManagerModal
        open={showCategoryManager}
        onClose={() => setShowCategoryManager(false)}
        companyId={COMPANY_ID}
        categories={categories}
        suppliers={suppliers}
        payableCountByCat={payableCountByCat}
        canEdit={canEditCategories}
        onChanged={refreshCategories}
        onMoved={applySupplierMove}
      />

      {/* Rimanda Scadenza Modal — default "fine mese successivo" o data scelta */}
      {rinviaModal.open && (() => {
        // Fine del mese successivo (rispetto a oggi): ultimo giorno di (mese corrente + 1).
        const _now = new Date();
        const _endNext = new Date(_now.getFullYear(), _now.getMonth() + 2, 0);
        const endNextMonthStr = `${_endNext.getFullYear()}-${String(_endNext.getMonth() + 1).padStart(2, '0')}-${String(_endNext.getDate()).padStart(2, '0')}`;
        return (
        <Modal open={true} onClose={() => { setRinviaModal({ open: false, scheduleId: null, currentDueDate: null, invoiceNumber: null }); setRinviaCustomDate(''); }}
          title={`Rimanda: ${rinviaModal.invoiceNumber || 'scadenza'}`}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Scadenza attuale: <span className="font-medium text-slate-900">{rinviaModal.currentDueDate ? new Date(rinviaModal.currentDueDate).toLocaleDateString('it-IT') : '—'}</span>
            </p>
            <div>
              <button
                onClick={() => rinviaModal.scheduleId && handleRinviaSchedule(rinviaModal.scheduleId, endNextMonthStr)}
                disabled={isSaving}
                className="w-full px-4 py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-semibold border border-amber-500 transition disabled:opacity-50 flex items-center justify-between">
                <span>Fine mese successivo</span>
                <span className="font-medium text-amber-50">{_endNext.toLocaleDateString('it-IT')}</span>
              </button>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Oppure scegli una data</label>
              <div className="flex gap-2">
                <input type="date" value={rinviaCustomDate} onChange={(e) => setRinviaCustomDate(e.target.value)}
                  min={new Date().toISOString().slice(0, 10)}
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500" />
                <button onClick={() => rinviaModal.scheduleId && rinviaCustomDate && handleRinviaSchedule(rinviaModal.scheduleId, rinviaCustomDate)}
                  disabled={isSaving || !rinviaCustomDate}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">
                  Rimanda
                </button>
              </div>
            </div>
          </div>
        </Modal>
        );
      })()}

      {/* Scadenza fiscale: quale addebito di banca l'ha pagata (components/PagaScadenzaFiscale) */}
      {pagaFiscale.finestra}

      {/* Chiudi a mano Modal — chiusura contabile manuale (totale o parziale) con registrazione in partitario */}
      {manualCloseModal.open && (() => {
        const closeModal = () => { setManualCloseModal({ open: false, payable: null }); setManualCloseDate(''); setManualCloseReason(''); setManualCloseAmount(''); };
        const grossMC = Number(manualCloseModal.payable?.gross_amount ?? 0) || 0;
        const isNC = manualCloseModal.payable?.status === 'nota_credito' || grossMC < 0;
        // NC: si stralcia il credito RESIDUO (non ancora usato in compensazione), non il lordo.
        const ncAmount = manualCloseModal.payable ? creditNoteResidual(manualCloseModal.payable) : Math.abs(grossMC);
        const remaining = Number(manualCloseModal.payable?.amount_remaining ?? manualCloseModal.payable?.gross_amount ?? 0) || 0;
        const parsed = parseFloat((manualCloseAmount || '').replace(',', '.'));
        const amount = Number.isFinite(parsed) ? parsed : remaining;
        const isPartial = !isNC && amount > 0 && amount < remaining - 0.005;
        const invalid = isNC ? false : !(amount > 0 && amount <= remaining + 0.005);
        return (
        <Modal open={true} onClose={closeModal}
          title={`${isNC ? 'Chiudi a mano nota di credito' : 'Chiudi a mano'}: ${manualCloseModal.payable?.invoice_number || (isNC ? 'NC' : 'fattura')}`}>
          <div className="space-y-4">
            <div className="rounded-lg bg-violet-50 border border-violet-200 px-3 py-2.5 text-xs text-violet-800">
              {isNC
                ? <>La nota di credito verrà <span className="font-semibold">chiusa a mano</span> e nel <span className="font-semibold">partitario fornitore</span> comparirà la scrittura di chiusura in <span className="font-semibold">AVERE</span> per <span className="font-semibold">{fmt(ncAmount)} €</span>, che annulla l'effetto della NC sul saldo. Nessun movimento bancario.</>
                : isPartial
                ? <>Verrà registrata una <span className="font-semibold">chiusura parziale</span> di <span className="font-semibold">{fmt(amount)} €</span> nel <span className="font-semibold">partitario fornitore</span> (dicitura «Chiusa a mano», con data). La fattura resta <span className="font-semibold">parziale</span> per il residuo. Nessun movimento bancario.</>
                : <>La fattura verrà marcata come <span className="font-semibold">pagata (chiusa a mano)</span> e registrata nel <span className="font-semibold">partitario fornitore</span> con dicitura «Chiusa a mano» e la data scelta. Nessun movimento bancario.</>}
            </div>
            <p className="text-sm text-slate-600">
              {isNC
                ? <>Nota di credito {manualCloseModal.payable?.invoice_number || ''}{manualCloseModal.payable?.invoice_date ? ` del ${fmtDate(manualCloseModal.payable.invoice_date as string)}` : ''} — credito residuo: <span className="font-medium text-slate-900">{fmt(ncAmount)} €</span></>
                : <>Residuo da chiudere: <span className="font-medium text-slate-900">{fmt(remaining)} €</span></>}
            </p>
            {!isNC && (
              <div>
                <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Importo da chiudere</label>
                <div className="flex gap-2">
                  <input type="number" step="0.01" min="0" max={remaining} value={manualCloseAmount}
                    onChange={(e) => setManualCloseAmount(e.target.value)}
                    onWheel={e => e.currentTarget.blur()}
                    className="no-spin flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-violet-500" />
                  <button type="button" onClick={() => setManualCloseAmount(String(remaining.toFixed(2)))}
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap">
                    Tutto il residuo
                  </button>
                </div>
                {invalid && manualCloseAmount !== '' && (
                  <p className="text-[11px] text-red-600 mt-1">Inserisci un importo tra 0 e {fmt(remaining)} €.</p>
                )}
                {!invalid && (
                  <p className="text-[11px] text-slate-500 mt-1">{isPartial ? `Chiusura parziale — residuo dopo: ${fmt(remaining - amount)} €` : 'Chiusura totale della fattura.'}</p>
                )}
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Data di chiusura</label>
              <input type="date" value={manualCloseDate} onChange={(e) => setManualCloseDate(e.target.value)}
                max={new Date().toISOString().slice(0, 10)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-violet-500" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Motivazione (opzionale)</label>
              <input type="text" value={manualCloseReason} onChange={(e) => setManualCloseReason(e.target.value)}
                placeholder={isNC ? 'es. compensazione, rimborso, storno…' : 'es. pagata contanti, compensazione, stralcio…'}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-violet-500" />
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={closeModal}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">Annulla</button>
              <button onClick={handleManualCloseSubmit} disabled={isSaving || !manualCloseDate || invalid}
                className="flex-1 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium disabled:opacity-50">
                {isSaving ? 'Chiusura…' : (isNC ? 'Chiudi NC a mano' : (isPartial ? 'Chiudi parziale' : 'Chiudi a mano'))}
              </button>
            </div>
          </div>
        </Modal>
        );
      })()}

      {/* Riapri Modal — riapre una scadenza chiusa per errore (a mano o riconciliata male) */}
      {reopenModal.open && (() => {
        const p = reopenModal.payable;
        const closeModal = () => { setReopenModal({ open: false, payable: null }); setReopenReason(''); };
        const grossR = Number(p?.gross_amount ?? 0) || 0;
        const isNC = p?.status === 'nota_credito' || grossR < 0;
        const viaMovimento = p?.payment_source === 'movimento';
        const viaProvvisorio = Boolean(p?.is_provisional_paid);
        return (
        <Modal open={true} onClose={closeModal}
          title={`Riapri: ${p?.invoice_number || (isNC ? 'NC' : 'fattura')}`}>
          <div className="space-y-4">
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-800">
              {isNC
                ? <>La nota di credito verrà <span className="font-semibold">riaperta</span>: torna al credito pieno e disponibile per l'abbinamento. Le fatture che erano state <span className="font-semibold">compensate</span> con questa NC tornano dovute per quella quota. Operazione reversibile.</>
                : viaMovimento
                ? <>La fattura verrà <span className="font-semibold">riportata ad aperta</span> e il <span className="font-semibold">movimento bancario</span> agganciato verrà <span className="font-semibold">liberato</span> (torna nella coda «da riconciliare»), così potrai riabbinarlo alla fattura giusta. Le eventuali note di credito compensate tornano disponibili. Nessun dato viene perso.</>
                : viaProvvisorio
                ? <>La fattura (chiusa in via <span className="font-semibold">provvisoria</span> RiBa) verrà <span className="font-semibold">riportata ad aperta</span>. Operazione reversibile.</>
                : <>La fattura verrà <span className="font-semibold">riportata ad aperta</span>: si azzera il pagato e si toglie la chiusura a mano. Lo stato torna a «da pagare» / «scaduto» secondo la scadenza. Nessun movimento bancario è coinvolto.</>}
            </div>
            <p className="text-sm text-slate-600">
              {isNC
                ? <>Nota di credito {p?.invoice_number || ''} — importo: <span className="font-medium text-slate-900">{fmt(Math.abs(grossR))} €</span></>
                : <>Importo fattura: <span className="font-medium text-slate-900">{fmt(grossR)} €</span>{p?.supplier_name ? <> — {String(p.supplier_name)}</> : null}</>}
            </p>
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Motivazione (opzionale)</label>
              <input type="text" value={reopenReason} onChange={(e) => setReopenReason(e.target.value)}
                placeholder="es. chiusa per errore, riconciliata sul bonifico sbagliato…"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500" />
              <p className="text-[11px] text-slate-500 mt-1">Verrà registrata una riga «Riaperta a mano» nel partitario fornitore, con la tua firma e la data.</p>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={closeModal}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">Annulla</button>
              <button onClick={handleReopenSubmit} disabled={isSaving}
                className="flex-1 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2">
                <RotateCcw size={14} /> {isSaving ? 'Riapertura…' : 'Riapri fattura'}
              </button>
            </div>
          </div>
        </Modal>
        );
      })()}

      {/* Compensa con nota di credito Modal — fattura ↔ NC stesso fornitore, totale o parziale, nessun movimento bancario */}
      {ncCompModal.open && ncCompModal.source && (() => {
        const src = ncCompModal.source;
        const closeModal = () => { setNcCompModal({ open: false, source: null }); setNcCompTargetId(''); setNcCompAmount(''); setNcCompReason(''); };
        const srcIsNc = isNcRow(src);
        const cands = ncCompCandidates(src);
        const target = cands.find(c => c.id === ncCompTargetId) || null;
        const inv = srcIsNc ? target : src;
        const nc = srcIsNc ? src : target;
        const invRes = inv ? Math.max(0, Number(inv.amount_remaining ?? inv.gross_amount) || 0) : 0;
        const ncRes = nc ? creditNoteResidual(nc) : 0;
        const max = +Math.min(invRes, ncRes).toFixed(2);
        const parsed = parseFloat((ncCompAmount || '').replace(',', '.'));
        const amount = Number.isFinite(parsed) ? parsed : max;
        const invalid = !target || !(amount > 0 && amount <= max + 0.005);
        const invAfter = Math.max(0, +(invRes - amount).toFixed(2));
        const ncAfter = Math.max(0, +(ncRes - amount).toFixed(2));
        const label = (x: AnyRow) => `${x.invoice_number || 's/n'}${x.invoice_date ? ` del ${fmtDate(x.invoice_date as string)}` : ''}`;
        return (
        <Modal open={true} onClose={closeModal}
          title={srcIsNc ? `Compensa NC ${src.invoice_number || ''} su una fattura` : `Compensa con nota di credito: ${src.invoice_number || 'fattura'}`}>
          <div className="space-y-4">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-emerald-800">
              La fattura viene chiusa <span className="font-semibold">a fronte della nota di credito</span>, senza movimento bancario: totale se gli importi coincidono, altrimenti <span className="font-semibold">parziale</span>. Se la NC è più piccola, la fattura resta «parziale» per il resto; se è più grande, sulla NC resta un <span className="font-semibold">credito residuo</span> da usare su un'altra fattura. Tutto va nel partitario del fornitore ed è reversibile con «Riapri».
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">{srcIsNc ? 'Fattura da compensare' : 'Nota di credito da usare'}</label>
              <select value={ncCompTargetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setNcCompTargetId(id);
                  const t = cands.find(c => c.id === id);
                  if (t) setNcCompAmount(String(ncCompMaxAmount(src, t).toFixed(2)));
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500">
                {cands.map(c => (
                  <option key={c.id} value={c.id}>
                    {srcIsNc
                      ? `Fatt. ${label(c)} — residuo ${fmt(Math.max(0, Number(c.amount_remaining ?? c.gross_amount) || 0))} €`
                      : `NC ${label(c)} — credito ${fmt(creditNoteResidual(c))} €`}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-sm text-slate-600">
              Fattura {inv ? label(inv) : '—'}: residuo <span className="font-medium text-slate-900">{fmt(invRes)} €</span> · NC {nc ? label(nc) : '—'}: credito <span className="font-medium text-slate-900">{fmt(ncRes)} €</span>
            </p>
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Importo da compensare</label>
              <div className="flex gap-2">
                <input type="number" step="0.01" min="0" max={max} value={ncCompAmount}
                  onChange={(e) => setNcCompAmount(e.target.value)}
                  onWheel={e => e.currentTarget.blur()}
                  className="no-spin flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500" />
                <button type="button" onClick={() => setNcCompAmount(String(max.toFixed(2)))}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap">
                  Massimo
                </button>
              </div>
              {invalid && ncCompAmount !== '' && (
                <p className="text-[11px] text-red-600 mt-1">Inserisci un importo tra 0 e {fmt(max)} €.</p>
              )}
              {!invalid && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Dopo: fattura {invAfter > 0.005 ? `parziale, residuo ${fmt(invAfter)} €` : 'pagata (chiusa a mano)'} · NC {ncAfter > 0.005 ? `aperta, credito residuo ${fmt(ncAfter)} €` : 'chiusa (registrata in Avere)'}
                </p>
              )}
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Data di compensazione</label>
              <input type="date" value={ncCompDate} onChange={(e) => setNcCompDate(e.target.value)}
                max={todayYMD()}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 mb-2 block uppercase tracking-wide">Motivazione (opzionale)</label>
              <input type="text" value={ncCompReason} onChange={(e) => setNcCompReason(e.target.value)}
                placeholder="es. storno totale, reso merce, accordo col fornitore…"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={closeModal}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">Annulla</button>
              <button onClick={handleNcCompSubmit} disabled={isSaving || !ncCompDate || invalid}
                className="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2">
                <Link2 size={14} /> {isSaving ? 'Compensazione…' : 'Compensa'}
              </button>
            </div>
          </div>
        </Modal>
        );
      })()}

      {/* Delete Confirmation Modal */}
      {modals.deleteConfirm.open && (() => {
        const dc = modals.deleteConfirm;
        const isRecurring = !!dc.recurringCostId;
        const close = () => setModals({ ...modals, deleteConfirm: { open: false, scheduleId: null, invoiceNumber: null, recurringCostId: null } });
        return (
        <Modal open={true} onClose={close} title="Conferma cancellazione">
          <div className="space-y-3">
            <p className="text-sm">Eliminare la scadenza <span className="font-mono text-red-600">{dc.invoiceNumber || ''}</span>?</p>
            {isRecurring && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-[13px] text-amber-800">
                <Repeat size={15} className="mt-0.5 shrink-0 text-amber-500" />
                <span>Questa scadenza è <strong>ricorrente</strong>. Eliminandola viene rimossa anche la <strong>ricorrenza</strong> collegata, così sparisce anche dalle stime future e dal cashflow. Per non lasciare residui, è l'opzione consigliata.</span>
              </div>
            )}
            <div className="flex gap-3 pt-2">
              <button onClick={close}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">Annulla</button>
              <button onClick={() => dc.scheduleId && handleDeleteSchedule(dc.scheduleId, dc.recurringCostId)} disabled={isSaving}
                className="flex-1 py-2.5 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50">
                {isSaving ? 'Eliminazione…' : (isRecurring ? 'Elimina scadenza e ricorrenza' : 'Elimina')}
              </button>
            </div>
            {isRecurring && (
              <button onClick={() => dc.scheduleId && handleDeleteSchedule(dc.scheduleId, null)} disabled={isSaving}
                className="w-full text-center text-[11px] text-slate-400 hover:text-slate-600">
                Elimina solo questa scadenza (mantieni la ricorrenza)
              </button>
            )}
          </div>
        </Modal>
        );
      })()}

      {/* Edit Schedule Modal */}
      {modals.editSchedule.open && modals.editSchedule.schedule && (
        <Modal open={true} onClose={() => setModals({ ...modals, editSchedule: { open: false, schedule: null } })}
          title={`Modifica: ${modals.editSchedule.schedule.invoice_number}`}>
          <EditScheduleModal schedule={modals.editSchedule.schedule} onUpdate={(s) => setModals({ ...modals, editSchedule: { open: true, schedule: s } })} onSave={handleEditSchedule} />
        </Modal>
      )}

      {/* Invoice Modal */}
      {modals.invoice.open && (
        <Modal open={true} onClose={() => setModals({ ...modals, invoice: { open: false, data: null } })} title="Nuova scadenza">
          <InvoiceModal suppliers={suppliers} costCenters={costCenters} paymentGroups={paymentGroups} paymentMethodLabels={paymentMethodLabels} onSave={handleCreateInvoice} onClose={() => setModals({ ...modals, invoice: { open: false, data: null } })} />
        </Modal>
      )}

      {/* Supplier Modal */}
      {modals.supplier.open && (
        <Modal open={true} onClose={() => setModals({ ...modals, supplier: { open: false, data: null } })} title="Nuovo Fornitore">
          <SupplierModal onSave={handleCreateSupplier} onClose={() => setModals({ ...modals, supplier: { open: false, data: null } })} />
        </Modal>
      )}

      {/* Confirm Result Modal */}
      {confirmResult && (
        <Modal open={true} onClose={requestCloseDistinta} title={distintaSaved ? 'Distinta confermata' : 'Anteprima distinta'} wide>
          <div className="space-y-4">
            {/* Conferma chiusura: la distinta NON è ancora salvata (serve il passo 2).
                Evita di perdere il lavoro chiudendo dopo aver solo inviato l'email. */}
            {confirmDiscardDistinta && !distintaSaved && (
              <div className="p-3 rounded-xl border border-rose-300 bg-rose-50">
                <p className="text-sm font-semibold text-rose-800 flex items-center gap-2">
                  <AlertTriangle size={18} /> La distinta non è ancora stata confermata
                </p>
                <p className="text-xs text-rose-700 mt-1">
                  {emailSent
                    ? 'L’email è stata inviata, ma la distinta si salva solo con il passo 2 "Conferma distinta". Se chiudi ora, questa distinta non verrà creata (le scadenze restano da pagare).'
                    : 'Se chiudi ora perdi l’anteprima e la distinta non verrà creata (le scadenze restano da pagare).'}
                </p>
                <div className="flex gap-2 mt-3">
                  <button onClick={() => setConfirmDiscardDistinta(false)}
                    className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 flex items-center justify-center gap-1.5">
                    <CheckCircle2 size={15} /> Torna e conferma la distinta
                  </button>
                  <button onClick={closeDistintaPreview}
                    className="py-2 px-4 rounded-lg border border-rose-300 text-rose-700 text-sm font-medium hover:bg-rose-100">
                    Chiudi senza salvare
                  </button>
                </div>
              </div>
            )}

            {/* Header riepilogo */}
            {distintaSaved ? (
              <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                <p className="text-sm font-semibold text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 size={18} /> {confirmResult.results.length} scadenze messe in distinta
                </p>
                <span className="text-lg font-bold text-emerald-700">{fmt(confirmResult.totaleComplessivo)} €</span>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 bg-amber-50 rounded-xl border border-amber-200">
                <p className="text-sm font-semibold text-amber-800 flex items-center gap-2">
                  <Clock size={18} /> Anteprima: {confirmResult.results.length} scadenze — invia la mail e poi premi "Conferma distinta"
                </p>
                <span className="text-lg font-bold text-amber-700">{fmt(confirmResult.totaleComplessivo)} €</span>
              </div>
            )}

            {/* Distinta di rimborso: le fatture le ha pagate una persona di tasca propria */}
            {!distintaSaved && (
              <div className={`rounded-xl border p-3 ${rimborso.attivo ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white'}`}>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input type="checkbox" className="mt-0.5" checked={rimborso.attivo}
                    onChange={e => cambiaRimborso({ attivo: e.target.checked })} />
                  <span>
                    <span className="text-sm font-semibold text-slate-800">È un rimborso a una persona</span>
                    <span className="block text-xs text-slate-500">Queste fatture le ha già pagate qualcuno di tasca propria (per esempio in trasferta). Si fa un solo bonifico a lui o a lei, e quando arriva in banca le fatture si chiudono tutte, anche se sono di fornitori diversi.</span>
                  </span>
                </label>
                {rimborso.attivo && (
                  <div className="mt-3 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-medium text-slate-700 block mb-1" htmlFor="rimborso-nome">Chi riceve il rimborso</label>
                        <input id="rimborso-nome" type="text" list="rimborso-nomi-noti" value={rimborso.nome} placeholder="Nome e cognome"
                          onChange={e => cambiaRimborso({ nome: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-violet-500" />
                        <datalist id="rimborso-nomi-noti">
                          {rimborsiNoti.map(n => <option key={n.nome} value={n.nome} />)}
                        </datalist>
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-700 block mb-1" htmlFor="rimborso-iban">Il suo IBAN (facoltativo)</label>
                        <input id="rimborso-iban" type="text" value={rimborso.iban} placeholder="Se lo ha già chi fa il bonifico, lascia vuoto"
                          onChange={e => cambiaRimborso({ iban: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-violet-500" />
                      </div>
                    </div>
                    {rimborsoErrore ? (
                      <p className="text-xs text-rose-700 flex items-center gap-1.5"><AlertTriangle size={13} className="shrink-0" /> {rimborsoErrore}</p>
                    ) : (
                      <p className="text-xs text-violet-800 font-medium flex items-center gap-1.5">
                        <CheckCircle2 size={13} className="shrink-0" /> Un solo bonifico di {fmt(totaleRimborso(rimborsoRighe))} € a {rimborso.nome.trim()}, per {rimborsoRighe.length} {rimborsoRighe.length === 1 ? 'fattura' : 'fatture'}.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Dettaglio per banca */}
            {confirmResult.banks.map((bank, bIdx) => {
              const bankColors = [
                { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', accent: 'text-blue-600', bar: 'bg-blue-500' },
                { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', accent: 'text-emerald-600', bar: 'bg-emerald-500' },
                { bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700', accent: 'text-purple-600', bar: 'bg-purple-500' },
                { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', accent: 'text-amber-600', bar: 'bg-amber-500' },
                { bg: 'bg-rose-50', border: 'border-rose-200', text: 'text-rose-700', accent: 'text-rose-600', bar: 'bg-rose-500' },
                { bg: 'bg-cyan-50', border: 'border-cyan-200', text: 'text-cyan-700', accent: 'text-cyan-600', bar: 'bg-cyan-500' },
              ];
              const c = (bank.saldoFinale ?? 0) < 0
                ? { bg: 'bg-red-50', border: 'border-red-300', text: 'text-red-700', accent: 'text-red-600', bar: 'bg-red-500' }
                : bankColors[bIdx % bankColors.length];

              return (
                <div key={bIdx} className={`rounded-xl border ${c.border} overflow-hidden`}>
                  {/* Intestazione banca */}
                  <div className={`${c.bg} px-4 py-3 flex items-center justify-between`}>
                    <div className="flex items-center gap-2">
                      <Landmark size={16} className={c.text} />
                      <div>
                        <div className={`text-sm font-bold ${c.text}`}>{bank.bankName}</div>
                        {bank.iban && <div className="text-xs text-slate-500 font-mono">{bank.iban}</div>}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">Totale disposto</div>
                      <div className={`text-base font-bold ${c.text}`}>{fmt(bank.totalePagamenti)} €</div>
                    </div>
                  </div>

                  {/* Saldi banca */}
                  <div className="px-4 py-2 bg-white border-b border-slate-100 flex items-center gap-6">
                    <div className="flex items-center gap-2">
                      <div className="text-xs text-slate-500">Saldo prima:</div>
                      <div className="text-sm font-semibold text-slate-700">{fmt(bank.saldoIniziale)} €</div>
                    </div>
                    <ChevronRight size={14} className="text-slate-300" />
                    <div className="flex items-center gap-2">
                      <div className="text-xs text-slate-500">Saldo dopo:</div>
                      <div className={`text-sm font-semibold ${(bank.saldoFinale ?? 0) < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{fmt((bank.saldoFinale ?? 0))} €</div>
                    </div>
                    {/* Barra progresso saldo */}
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${c.bar} rounded-full transition-all`} style={{ width: `${Math.max(0, Math.min(100, ((bank.saldoFinale ?? 0) / bank.saldoIniziale) * 100))}%` }} />
                    </div>
                  </div>

                  {/* Bonifici: documenti al lordo, note di credito in negativo, importo e causale
                      (come nella mail e nello Storico Distinte). */}
                  <div className="divide-y divide-slate-100">
                    {bank.bonifici.map(bon => {
                      const r0 = confirmResult.results[bon.righe[0]];
                      return (
                        <div key={bon.n} className="bg-white">
                          <div className="px-4 pt-2.5 pb-1 flex items-center justify-between gap-3">
                            <UiTooltip content={bon.fornitore}>
                              <div className="text-sm font-semibold text-slate-800 truncate">
                                {rimborso.attivo ? 'Fatture di' : bon.fiscale ? 'Versamento' : `Bonifico ${bon.n} ·`} {bon.fornitore}
                                {!rimborso.attivo && bon.pacchetti > 1 && <span className="ml-1.5 text-xs font-normal text-slate-400">pacchetto {bon.pacchetto} di {bon.pacchetti}</span>}
                              </div>
                            </UiTooltip>
                            {r0?.metodo && <span className="text-xs text-slate-400 shrink-0">{r0.metodo}</span>}
                          </div>
                          {!rimborso.attivo && (r0?.ibanBeneficiario || r0?.pivaBeneficiario) && (
                            <div className="px-4 pb-1 flex items-center gap-3 text-xs">
                              {r0?.ibanBeneficiario && <span className="text-slate-500 font-mono bg-slate-50 px-2 py-0.5 rounded">IBAN: {r0.ibanBeneficiario}</span>}
                              {r0?.pivaBeneficiario && <span className="text-slate-400">P.IVA: {r0.pivaBeneficiario}</span>}
                            </div>
                          )}
                          {bon.documenti.map((d, dIdx) => (
                            <div key={dIdx} className={`px-4 py-1 flex items-center justify-between text-sm ${d.tipo === 'NC' ? 'text-rose-700' : 'text-slate-700'}`}>
                              <span className="min-w-0 truncate">
                                {d.tipo === 'NC' ? 'Nota di credito' : d.tipo === 'F24' ? '' : 'Fattura'} {d.numero}
                                {d.data && <span className="text-xs text-slate-400"> del {fmtDate(d.data)}</span>}
                                {d.tipo === 'SF' && d.etichetta && d.etichetta !== 'SALDO' && (
                                  <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">{d.etichetta}</span>
                                )}
                              </span>
                              <span className="ml-4 font-medium shrink-0">{d.importo < 0 ? '−' : ''}{fmt(Math.abs(d.importo))} €</span>
                            </div>
                          ))}
                          <div className="mt-1 px-4 py-2 bg-blue-50/60 border-t border-blue-100">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-600">{rimborso.attivo ? "Totale fatture" : `Importo ${bon.fiscale ? "versamento" : "bonifico"}`}</span>
                              <span className="text-sm font-bold text-slate-900">{fmt(bon.importo)} €</span>
                            </div>
                            {!bon.fiscale && !rimborso.attivo && <div className="mt-0.5 text-xs font-mono text-slate-500 break-all">Causale: {bon.causale}</div>}
                            {[...new Set(bon.righe.map(i => paymentPlan[confirmResult.items[i]?.payableId || '']?.note).filter(Boolean))].map(n => (
                              <div key={n} className="mt-0.5 text-xs text-slate-500 italic">{n}</div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Totale complessivo */}
            <div className="flex items-center justify-between p-3 bg-slate-100 rounded-xl">
              <span className="text-sm font-semibold text-slate-700">Totale complessivo</span>
              <span className="text-lg font-bold text-slate-900">{fmt(confirmResult.totaleComplessivo)} €</span>
            </div>

            {/* Passo 1 — Invio email della distinta (obbligatorio prima di confermare) */}
            <div className={`border rounded-xl overflow-hidden ${emailSent ? 'border-emerald-200' : 'border-indigo-200'}`}>
              <div className={`px-4 py-3 border-b flex items-center justify-between ${emailSent ? 'bg-emerald-50 border-emerald-200' : 'bg-indigo-50 border-indigo-200'}`}>
                <div className="flex items-center gap-2">
                  {emailSent ? <CheckCircle2 size={15} className="text-emerald-600" /> : <Send size={14} className="text-indigo-600" />}
                  <span className={`text-sm font-semibold ${emailSent ? 'text-emerald-800' : 'text-indigo-800'}`}>
                    {emailSent ? '1. Email inviata ai destinatari' : '1. Invia la distinta via email'}
                  </span>
                </div>
                {emailRecipients && <span className="text-xs text-slate-500 truncate max-w-[45%]">A: {emailRecipients}</span>}
              </div>
              <div className="p-3">
                <textarea readOnly value={distintaEmail.body} rows={8}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono bg-slate-50 mb-3" />
                {/* Invio server: via primaria, funziona anche senza Gmail */}
                <button onClick={sendDistintaEmail} disabled={sendingEmail || emailSent || distintaSaved || !emailRecipients || Boolean(rimborsoErrore)}
                  className={`w-full py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition ${emailSent ? 'bg-emerald-100 text-emerald-700 cursor-default' : 'bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50'}`}>
                  {emailSent ? <><CheckCircle2 size={15} /> Email inviata</> : (sendingEmail ? <><Loader2 size={15} className="animate-spin" /> Invio in corso…</> : <><Send size={14} /> Invia email ai destinatari</>)}
                </button>
                {/* Alternative (fallback): Gmail nel browser / copia testo */}
                <div className="flex gap-2 mt-2">
                  <button onClick={() => { navigator.clipboard.writeText(distintaEmail.body); toast({ type: 'success', message: 'Testo della distinta copiato.' }); }}
                    className="flex-1 py-2 bg-slate-100 text-slate-600 rounded-lg text-xs font-medium hover:bg-slate-200 flex items-center justify-center gap-2">
                    <Download size={13} /> Copia testo
                  </button>
                  <button onClick={openDistintaGmail}
                    className="flex-1 py-2 bg-slate-100 text-slate-600 rounded-lg text-xs font-medium hover:bg-slate-200 flex items-center justify-center gap-2">
                    <Send size={13} /> Apri in Gmail
                  </button>
                </div>
                {!emailSent && (
                  <label className="mt-3 flex items-start gap-2 text-[11px] text-slate-500 cursor-pointer">
                    <input type="checkbox" checked={emailManualConfirmed} onChange={e => setEmailManualConfirmed(e.target.checked)} className="mt-0.5" />
                    <span>Solo se non riesci a inviare dal sistema: ho inviato la distinta a mano (es. da Gmail) e confermo di poter proseguire.</span>
                  </label>
                )}
                <p className="text-[11px] text-slate-400 mt-2">L'invio parte dal server e raggiunge i destinatari anche senza Gmail. "Apri in Gmail"/"Copia testo" restano come alternativa.</p>
              </div>
            </div>

            {/* Passo 2 — Conferma distinta (sbloccata solo dopo l'invio della mail) */}
            {!distintaSaved && !(emailSent || emailManualConfirmed) && (
              <p className="text-xs text-slate-500 -mb-1 flex items-center gap-1.5">
                <Clock size={12} className="text-amber-500" /> Invia prima la distinta via email per poterla confermare.
              </p>
            )}
            {/* Email partita ma distinta non ancora salvata: passaggio mancante ben visibile.
                Il verde dell'invio email NON basta — serve premere Conferma distinta. */}
            {!distintaSaved && (emailSent || emailManualConfirmed) && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-800 font-medium flex items-center gap-2 -mb-1">
                <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                Manca un solo passaggio: premi <span className="font-bold">"Conferma distinta"</span> qui sotto per salvarla. L’email inviata da sola non la crea.
              </div>
            )}
            <button onClick={confirmDistinta} disabled={isSaving || distintaSaved || Boolean(rimborsoErrore) || !(emailSent || emailManualConfirmed)}
              className={`w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition ${distintaSaved ? 'bg-emerald-100 text-emerald-700 cursor-default' : `bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 ${!distintaSaved && (emailSent || emailManualConfirmed) ? 'ring-2 ring-amber-400 ring-offset-2 animate-pulse' : ''}`}`}>
              {distintaSaved ? <><CheckCircle2 size={16} /> Distinta confermata</> : (isSaving ? 'Salvataggio...' : <><CheckCircle2 size={16} /> 2. Conferma distinta</>)}
            </button>
          </div>
        </Modal>
      )}

      {/* Modale conferma "Rimuovi dalla distinta" */}
      {removeDistintaModal && (
        <Modal open={true} onClose={() => setRemoveDistintaModal(null)} title="Rimuovere dalla distinta?">
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              La scadenza <strong>{removeDistintaModal.invoiceNumber || 'selezionata'}</strong> verrà tolta dalla distinta e tornerà esattamente allo stato precedente: sparirà il badge "In distinta" e verrà azzerata la banca attesa.
            </p>
            <div className="flex gap-3 pt-1">
              <button onClick={() => setRemoveDistintaModal(null)} className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">Annulla</button>
              <button onClick={() => removeFromDistinta(removeDistintaModal.payableId)}
                className="flex-1 py-2.5 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700">Rimuovi dalla distinta</button>
            </div>
          </div>
        </Modal>
      )}

      {/* Guida: usa il pannello globale HelpPanel (voce '/scadenzario', ricco: step + FAQ),
          montato una sola volta in Layout. Il vecchio <PageHelp> per-pagina è stato rimosso
          per evitare il doppio pulsante guida sovrapposto in basso a destra. */}

      {/* InvoiceViewer modal */}
      {viewingXml && (
        <InvoiceViewer xmlContent={viewingXml} onClose={() => setViewingXml(null)} />
      )}
    </div>
  );
};

export default ScadenzarioSmart;
