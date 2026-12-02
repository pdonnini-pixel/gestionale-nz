import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

// Tab ImportHub — persistito in URL come ?tab=
type ImportHubTab = 'sources' | 'overview' | 'history';
const VALID_IMPORT_HUB_TABS: ImportHubTab[] = ['sources', 'overview', 'history'];
import PageHeader from '../components/PageHeader';
import TextTooltip from '../components/Tooltip';
import { useCompanyLabels, type CompanyLabels } from '../hooks/useCompanyLabels';
import {
  Upload,
  Database,
  CheckCircle,
  AlertCircle,
  Play,
  Loader2,
  FileSearch,
  Zap,
  Clock,
  Settings,
  BarChart3,
  PieChart,
  FileText,
  Calendar,
  TrendingUp,
  Filter,
  RefreshCw,
  Eye,
  Trash2,
  FileUp,
  Paperclip,
  XCircle,
  X,
  ChevronDown,
  CheckSquare,
  Square,
  Store,
  ShieldCheck,
  FileWarning,
} from 'lucide-react';
import { BarChart, Bar, PieChart as RechartsPieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { GlassTooltip, AXIS_STYLE, GRID_STYLE } from '../components/ChartTheme';
import { supabase } from '../lib/supabase';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../hooks/useAuth';
import { periodoDalNomeFile, type ModuloArchivio } from '../lib/archivioFile';
import { processImport, previewImport } from '../lib/parsers/importEngine';
import { useConferma } from '../components/ui/Conferma'

// Storage bucket mapping for each import source
type ImportSourceConfig = { name: string; description: string; formats: string; bucket: string; table: string; acceptedExt: string[]; requiresSelect?: string; category?: string; icon: string }
type ImportSourceId = 'bank' | 'invoices' | 'payroll' | 'balance_sheet' | 'general_docs' | 'pos_data' | 'receipts'
/** Fonti che hanno gia' una pagina loro: qui c'e' solo il rimando. */
const FONTI_ALTROVE: Partial<Record<ImportSourceId, { dove: string; link: string }>> = {
  bank: { dove: 'Banche → Documenti banca', link: '/banche?tab=documenti' },
  invoices: { dove: 'Fatturazione', link: '/fatturazione' },
  payroll: { dove: 'Dipendenti → Costi del personale (zona «Carica i file dello studio paghe»)', link: '/dipendenti/costi/cedolini' },
};
const IMPORT_SOURCE_CONFIG: Record<ImportSourceId, ImportSourceConfig> = {
  bank: {
    name: 'Estratti Conto Bancari',
    description: 'Movimenti bancari per riconciliazione',
    formats: 'CSV, XLSX, PDF',
    bucket: 'bank-statements',
    table: 'bank_imports',
    acceptedExt: ['.csv', '.xlsx', '.xls', '.pdf'],
    requiresSelect: 'bank_account',
    icon: 'building-2',
  },
  invoices: {
    name: 'Fatture Elettroniche',
    description: 'Fatture ricevute da AdE/SDI',
    formats: 'XML, PDF',
    bucket: 'invoices',
    table: 'documents',
    acceptedExt: ['.xml', '.pdf'],
    category: 'fattura',
    icon: 'file-text',
  },
  payroll: {
    name: 'Cedolini / Personale',
    description: 'Cedolini e riepilogo dipendenti',
    formats: 'PDF, XLSX',
    bucket: 'employee-documents',
    table: 'employee_documents',
    acceptedExt: ['.pdf', '.xlsx', '.xls'],
    requiresSelect: 'month_year',
    icon: 'users',
  },
  balance_sheet: {
    name: 'Bilanci',
    description: 'Bilanci annuali e gestioni',
    formats: 'PDF, XLSX',
    bucket: 'balance-sheets',
    table: 'balance_sheet_imports',
    acceptedExt: ['.pdf', '.xlsx', '.xls'],
    requiresSelect: 'year',
    icon: 'bar-chart-3',
  },
  general_docs: {
    name: 'Documenti Generali',
    description: 'Contratti, comunicazioni, altro',
    formats: 'Tutti i formati',
    bucket: 'general-documents',
    table: 'documents',
    acceptedExt: ['.pdf', '.docx', '.xlsx', '.txt', '.jpg', '.png'],
    requiresSelect: 'doc_category',
    icon: 'file-text',
  },
  pos_data: {
    name: 'POS Data',
    description: 'Dati vendite punti di vendita',
    formats: 'CSV, Excel',
    bucket: 'pos-data',
    table: 'pos_imports',
    acceptedExt: ['.csv', '.xlsx', '.xls'],
    requiresSelect: 'outlet',
    icon: 'store',
  },
  receipts: {
    name: 'Corrispettivi',
    description: 'Corrispettivi giornalieri AdE',
    formats: 'CSV, XML',
    bucket: 'receipts',
    table: 'receipt_imports',
    acceptedExt: ['.csv', '.xml'],
    requiresSelect: 'outlet',
    icon: 'receipt',
  },
};

// Ogni fonte dell'Hub appartiene a un modulo del gestionale: senza questa riga
// il documento finisce in archivio senza casa e si ritrova solo a occhio.
// «general_docs» e' l'unica che non si puo' dedurre, perche' ci passa di tutto:
// li' il modulo lo sceglie chi carica.
const MODULO_PER_FONTE: Record<Exclude<ImportSourceId, 'general_docs'>, ModuloArchivio> = {
  bank: 'Banche',
  invoices: 'Fatturazione',
  payroll: 'Personale',
  balance_sheet: 'Bilancio',
  pos_data: 'Outlet',
  receipts: 'Outlet',
};

// Tabelle che l'Archivio documenti (vista v_archivio_documenti) legge gia' da
// sole: un file registrato qui c'e' gia' in archivio. Scriverlo anche in
// import_documents lo faceva comparire due volte fin dal primo caricamento.
const TABELLE_GIA_IN_ARCHIVIO = new Set(['bank_imports', 'documents', 'employee_documents', 'balance_sheet_imports']);

const areeDocumentiGenerali = (labels: CompanyLabels): { value: ModuloArchivio | ''; label: string }[] => [
  { value: '', label: 'Nessuna area (documento generale)' },
  { value: 'Personale', label: 'Personale' },
  { value: 'Banche', label: 'Banche' },
  { value: 'Fatturazione', label: 'Fatturazione' },
  { value: 'Scadenzario', label: 'Scadenzario' },
  { value: 'Outlet', label: labels.pointOfSalePlural },
  { value: 'Bilancio', label: 'Bilancio' },
];

export default function ImportHub() {
  // conferme dentro il gestionale, non del browser (Patrizio, 26/11/2026)
  const { conferma } = useConferma()
  const { profile } = useAuth();
  const labels = useCompanyLabels();
  const COMPANY_ID = profile?.company_id;
  const navigate = useNavigate();

  // ─── POST-IMPORT EC: ESITO RICONCILIAZIONE AUTOMATICA ─────────
  // Dopo un import EC bancario, la riconciliazione server-side (rerun_reconciliation
  // → try_match_bank_transaction) applica gli abbinamenti a importo esatto (score>=80)
  // e mette gli incerti (50-79) in coda "da confermare" nel tab Riconciliazione.
  // Il modale mostra l'ESITO REALE (non un'anteprima): quanti movimenti analizzati,
  // quanti riconciliati in automatico, quanti restano da confermare a mano.
  type MatchModal = {
    processed: number
    appliedNow: number
    toConfirmNow: number
    bankAccountId?: string | null
  } | null
  type ImportDoc = Record<string, unknown> & { id?: string; file_name?: string | null; file_path?: string | null; file_size?: number | null; source_type?: string | null; created_at?: string | null }
  type BankAccount = { id: string; account_name?: string | null; bank_name?: string | null }
  type OutletLite = { id: string; name?: string | null }
  type Toast = { msg: string; type: string } | null
  const [matchModal, setMatchModal] = useState<MatchModal>(null);
  const [computingMatches, setComputingMatches] = useState(false);

  // activeTab persistito in URL come ?tab=… (default 'sources')
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab: ImportHubTab = VALID_IMPORT_HUB_TABS.includes(tabParam as ImportHubTab)
    ? (tabParam as ImportHubTab)
    : 'sources';
  const setActiveTab = (next: ImportHubTab) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params);
  };
  const [selectedSource, setSelectedSource] = useState<ImportSourceId | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<ImportDoc[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewFile, setPreviewFile] = useState<ImportDoc | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [importHistory, setImportHistory] = useState<ImportDoc[]>([]);
  // Ricaricare un documento sovrascrive il precedente: in elenco si vede la
  // versione corrente, non due file uguali senza sapere quale conta. Le versioni
  // sostituite restano e si possono richiamare con l'interruttore.
  const [mostraSostituiti, setMostraSostituiti] = useState(false);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [selectedBankAccount, setSelectedBankAccount] = useState<string | null>(null);
  const [selectedDocCategory, setSelectedDocCategory] = useState('contratto');
  const [selectedDocArea, setSelectedDocArea] = useState<ModuloArchivio | ''>('');
  const [selectedMonthYear, setSelectedMonthYear] = useState('');
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedOutlet, setSelectedOutlet] = useState('');
  const [batchSelected, setBatchSelected] = useState<Set<string>>(new Set());
  const [validationErrors, setValidationErrors] = useState<Record<string, string[]>>({});
  const [outlets, setOutlets] = useState<OutletLite[]>([]);
  const [toast, setToast] = useState<Toast>(null);

  // ─── PROCESSING STATE ───────────────────────────────────────
  const [processing, setProcessing] = useState(false);
  const [processProgress, setProcessProgress] = useState(0);
  const [processMessage, setProcessMessage] = useState('');
  type ProcessResult = {
    success?: boolean
    processed?: number
    errors?: string[]
    warnings?: string[]
    message?: string
    rowsImported?: number
    bankAccountId?: string | null
    details?: {
      fatture?: number; scadenze?: number; fornitore?: string; giaPresenti?: number;
      totalParsed?: number;
      anno?: number; attivita?: number; passivita?: number; costi?: number; ricavi?: number; risultato?: number;
      dipendentiTrovati?: number; dipendentiNonTrovati?: number; mese?: string;
    }
  } | null
  const [processResult, setProcessResult] = useState<ProcessResult>(null);
  type PreviewInvoice = { tipo_label?: string; invoice_number?: string; gross_amount?: number; supplier_name?: string; invoice_date?: string; net_amount?: number; vat_amount?: number }
  type PreviewData = {
    rows?: Array<Record<string, unknown>>
    headers?: string[]
    total?: number
    sample?: unknown[]
    fileRecord?: ImportDoc
    confidence?: number
    mapping?: Record<string, string>
    preview?: Record<string, unknown>[]
    sampleRows?: Array<Record<string, string | number | null | undefined>>
    totalRows?: number
    invoices?: PreviewInvoice[]
  } | null
  const [previewData, setPreviewData] = useState<PreviewData>(null);
  const pendingFileRef = useRef<File | null>(null); // holds the raw File for re-processing

  const months = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
  const years = Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i);

  // Show toast notification
  const showToast = (msg: string, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  // Load bank accounts and outlets on mount
  useEffect(() => {
    if (!COMPANY_ID) return;
    loadBankAccounts();
    loadOutlets();
  }, [COMPANY_ID]);

  async function loadBankAccounts() {
    if (!COMPANY_ID) return;
    const { data } = await supabase
      .from('bank_accounts')
      .select('id, account_name, bank_name')
      .eq('company_id', COMPANY_ID)
      .eq('is_active', true)
      .order('bank_name', { ascending: true });
    setBankAccounts((data || []) as BankAccount[]);
  }

  async function loadOutlets() {
    if (!COMPANY_ID) return;
    const { data } = await supabase
      .from('outlets')
      .select('id, name')
      .eq('company_id', COMPANY_ID)
      .eq('is_active', true)
      .order('name', { ascending: true });
    setOutlets((data || []) as OutletLite[]);
  }

  // Load import documents based on active tab
  useEffect(() => {
    if (!COMPANY_ID) return;
    loadImportDocs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedSource, COMPANY_ID, mostraSostituiti]);

  async function loadImportDocs() {
    if (!COMPANY_ID) return;
    const companyId = COMPANY_ID;
    setFilesLoading(true);
    try {
      if (activeTab === 'sources' && selectedSource) {
        const config = IMPORT_SOURCE_CONFIG[selectedSource];
        if (!config) {
          setUploadedFiles([]);
          setImportHistory([]);
          return;
        }

        // table name is dynamic — supabase typed client cannot validate it
        const { data } = await (supabase as unknown as { from: (t: string) => { select: (s: string) => { eq: (k: string, v: string) => { order: (c: string, opts: { ascending: boolean }) => Promise<{ data: ImportDoc[] | null }> } } } }).from(config.table).select('*').eq('company_id', companyId).order('created_at', { ascending: false });
        setUploadedFiles(((data as ImportDoc[] | null) || []));
        setBatchSelected(new Set());

        let qh = supabase
          .from('import_documents')
          .select('*')
          .eq('company_id', companyId)
          .eq('source', selectedSource);
        if (!mostraSostituiti) qh = qh.is('superseded_at', null);
        const { data: history } = await qh.order('uploaded_at', { ascending: false }).limit(20);
        setImportHistory(((history as ImportDoc[] | null) || []));
      } else {
        // Load all recent imports for both overview and history tabs
        let q = supabase
          .from('import_documents')
          .select('*')
          .eq('company_id', companyId);
        if (!mostraSostituiti) q = q.is('superseded_at', null);
        const { data } = await q.order('uploaded_at', { ascending: false }).limit(200);
        setImportHistory(((data as ImportDoc[] | null) || []));
      }
    } catch (err: unknown) {
      console.error('Load error:', err);
      showToast('Errore caricamento dati', 'error');
    } finally {
      setFilesLoading(false);
    }
  }

  async function openPreview(doc: ImportDoc) {
    setPreviewFile(doc);
    if (doc.file_path) {
      const sourceKey = (doc.source_type || selectedSource) as ImportSourceId | null;
      const config = sourceKey ? IMPORT_SOURCE_CONFIG[sourceKey] : null;
      const bucket = config?.bucket || 'general-documents';

      try {
        const { data } = await supabase.storage
          .from(bucket)
          .createSignedUrl(doc.file_path, 3600);
        if (data?.signedUrl) setPreviewUrl(data.signedUrl);
      } catch (err: unknown) {
        console.error('Preview error:', err);
      }
    }
  }

  function closePreview() {
    setPreviewFile(null);
    setPreviewUrl(null);
  }

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (selectedSource) {
      handleFileUpload(e.dataTransfer.files, selectedSource);
    }
  };

  // File validation: checks size, extension, required selectors
  function validateFile(file: File, config: ImportSourceConfig, sourceId: ImportSourceId): string[] {
    const errors: string[] = [];
    const MAX_SIZE = 50 * 1024 * 1024; // 50 MB
    if (file.size > MAX_SIZE) errors.push(`${file.name}: supera il limite di 50 MB`);
    if (file.size === 0) errors.push(`${file.name}: file vuoto`);
    const ext = file.name.toLowerCase().split('.').pop();
    if (!config.acceptedExt.some(e => e.replace('.', '') === ext)) {
      errors.push(`${file.name}: formato .${ext} non supportato`);
    }
    // Check required selectors
    if (sourceId === 'bank' && !selectedBankAccount) errors.push('Selezionare un conto bancario');
    if (sourceId === 'payroll' && !selectedMonthYear) errors.push('Selezionare mese e anno');
    if ((sourceId === 'pos_data' || sourceId === 'receipts') && !selectedOutlet) errors.push('Selezionare un punto vendita');
    return errors;
  }

  async function handleFileUpload(fileList: FileList | File[], sourceId: ImportSourceId) {
    if (!sourceId) return;

    const config = IMPORT_SOURCE_CONFIG[sourceId];
    if (!config) {
      showToast('Fonte non configurata', 'error');
      return;
    }

    const allFiles: File[] = Array.from(fileList);
    // Validate each file
    const allErrors: string[] = [];
    const validFiles: File[] = [];
    for (const f of allFiles) {
      const errs = validateFile(f, config, sourceId);
      if (errs.length) allErrors.push(...errs);
      else validFiles.push(f);
    }
    if (allErrors.length) {
      setValidationErrors(prev => ({ ...prev, [sourceId]: allErrors }));
      setTimeout(() => setValidationErrors(prev => { const n = { ...prev }; delete n[sourceId]; return n; }), 5000);
    }
    if (!validFiles.length) {
      if (!allErrors.length) showToast(`Formato non supportato. Accettati: ${config.acceptedExt.join(', ')}`, 'error');
      return;
    }
    const files = validFiles;

    setUploading(true);
    setUploadProgress(0);

    // Conteggio reale dei successi e dei fallimenti: prima il toast finale
    // diceva sempre "${files.length} file caricati con successo" anche quando
    // alcuni upload fallivano (file mai processati, l'utente non se ne accorgeva).
    let okCount = 0;
    const failedNames: string[] = [];
    try {
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const ts = Date.now();
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const filePath = `${COMPANY_ID}/imports/${sourceId}/${ts}_${safeName}`;

        // Upload to Supabase Storage
        const { error: storageErr } = await supabase.storage
          .from(config.bucket)
          .upload(filePath, file, { upsert: false });

        if (storageErr) {
          console.error('Storage error:', storageErr);
          // Feedback esplicito anche sul fallimento di storage (come già per l'insert).
          showToast(`Errore caricamento ${file.name}: ${storageErr.message}`, 'error');
          failedNames.push(file.name);
          setUploadProgress(((idx + 1) / files.length) * 100);
          continue;
        }

        // Create record in source-specific table
        // Column names MUST match the actual DB schema
        const fileExt = (file.name.split('.').pop() || '').toLowerCase();
        const record: Record<string, unknown> = { company_id: COMPANY_ID, file_name: file.name, file_path: filePath, file_size: file.size };

        // Registro dei caricamenti. Va compilato con TUTTO quello che il sistema
        // gia' sa: bucket, modulo, funzione, periodo e autore. Prima restavano
        // vuoti e il documento non usciva ne' cercando per area ne' per mese.
        // Il periodo: prima quello scelto a mano nella schermata, poi quello
        // scritto nel nome del file, che nei tabulati paghe e banca c'e' quasi
        // sempre. Se non si ricava, resta vuoto: meglio niente che un mese finto.
        const daNome = periodoDalNomeFile(file.name);
        const periodo = (() => {
          if (sourceId === 'payroll' && selectedMonthYear) {
            const [m, y] = selectedMonthYear.split('-');
            return { year: parseInt(y, 10), month: parseInt(m, 10) };
          }
          if (sourceId === 'balance_sheet') {
            return { year: Number(selectedYear) || new Date().getFullYear(), month: null as number | null };
          }
          return daNome ? { year: daNome.year, month: daNome.month } : { year: null as number | null, month: null as number | null };
        })();
        const modulo = sourceId === 'general_docs'
          ? (selectedDocArea || null)
          : MODULO_PER_FONTE[sourceId as Exclude<ImportSourceId, 'general_docs'>];
        const funzione = sourceId === 'general_docs'
          ? `Documenti generali · ${selectedDocCategory}`
          : config.name;

        if (sourceId === 'bank') {
          // bank_imports schema: file_format, status, bank_account_id
          record.file_format = fileExt;
          record.status = 'uploaded';
          if (selectedBankAccount) record.bank_account_id = selectedBankAccount;
        } else if (sourceId === 'invoices') {
          record.file_type = fileExt;
          record.upload_status = 'uploaded';
          record.category = 'fattura';
          record.document_status = 'pending_parsing';
          // Quello che prima finiva solo in import_documents ora resta qui, dove
          // l'Archivio lo legge: periodo dal nome del file, funzione, bucket e autore.
          record.year = periodo.year;
          record.month = periodo.month;
          record.import_source = funzione;
          record.storage_bucket = config.bucket;
          record.uploaded_by = profile?.id ?? null;
        } else if (sourceId === 'payroll' && selectedMonthYear) {
          // employee_documents non ha file_type ne' upload_status: con quei
          // campi l'inserimento veniva rifiutato e il file restava fuori.
          record.doc_type = 'cedolino';
          record.status = 'uploaded';
          const [month, year] = selectedMonthYear.split('-');
          record.month = parseInt(month);
          record.year = parseInt(year);
        } else if (sourceId === 'balance_sheet') {
          // balance_sheet_imports NON ha file_type — solo file_name, file_path, file_size
          record.status = 'uploaded';
          record.year = Number(selectedYear) || new Date().getFullYear();
          record.period_type = 'annuale';
          record.period_label = `Bilancio ${selectedYear || new Date().getFullYear()}`;
        } else if (sourceId === 'general_docs') {
          record.file_type = fileExt;
          record.upload_status = 'uploaded';
          record.category = selectedDocCategory;
          record.year = periodo.year;
          record.month = periodo.month;
          record.import_source = funzione;
          record.storage_bucket = config.bucket;
          record.uploaded_by = profile?.id ?? null;
        } else if (sourceId === 'pos_data' && selectedOutlet) {
          record.file_type = fileExt;
          record.upload_status = 'uploaded';
          record.outlet_id = selectedOutlet;
        } else if (sourceId === 'receipts' && selectedOutlet) {
          record.file_type = fileExt;
          record.upload_status = 'uploaded';
          record.outlet_id = selectedOutlet;
        } else {
          record.file_type = fileExt;
          record.upload_status = 'uploaded';
        }

        // Insert into source-specific table — table name dinamico
        const { error: insertErr } = await (supabase as unknown as { from: (t: string) => { insert: (rows: Record<string, unknown>[]) => { select: () => Promise<{ error: { message: string } | null }> } } }).from(config.table)
          .insert([record])
          .select();

        if (insertErr) {
          console.error(`Insert error for ${config.table}:`, insertErr);
          showToast(`Errore salvataggio ${file.name}: ${insertErr.message}`, 'error');
          failedNames.push(file.name);
          setUploadProgress(((idx + 1) / files.length) * 100);
          continue; // Skip to next file — don't log incomplete upload
        }

        // Il file e' gia' registrato nella sua tabella (estratti conto, fatture,
        // documenti, cedolini, bilanci) e da li' compare in Archivio documenti:
        // una seconda riga in import_documents lo mostrava due volte. Il registro
        // si scrive solo per le fonti che l'archivio non legge da sole.
        if (!TABELLE_GIA_IN_ARCHIVIO.has(config.table)) await supabase.from('import_documents').insert([
          {
            company_id: COMPANY_ID,
            file_name: file.name,
            file_path: filePath,
            file_size: file.size,
            file_type: fileExt,
            source: sourceId,
            storage_bucket: config.bucket,
            modulo,
            funzione,
            year: periodo.year,
            month: periodo.month,
            uploaded_by: profile?.id ?? null,
            uploaded_at: new Date().toISOString(),
          } as never,
        ]);

        okCount++;
        setUploadProgress(((idx + 1) / files.length) * 100);
      }

      // Toast differenziato: successo pieno solo se TUTTI i file sono passati.
      if (failedNames.length === 0) {
        showToast(`${okCount} file caricati con successo${canProcess(sourceId) ? ' — premi "Processa" per importare i dati' : ''}`);
      } else if (okCount > 0) {
        showToast(`Caricati ${okCount} di ${files.length} file — ${failedNames.length} non riusciti: ${failedNames.join(', ')}`, 'error');
      } else {
        showToast(`Nessun file caricato — ${failedNames.length} falliti: ${failedNames.join(', ')}`, 'error');
      }
      // Keep last file reference for immediate processing
      if (okCount === 1 && files.length === 1 && canProcess(sourceId)) {
        pendingFileRef.current = files[0];
      }
      await loadImportDocs();
      setBatchSelected(new Set());
    } catch (err: unknown) {
      console.error('Upload error:', err);
      showToast('Errore durante il caricamento', 'error');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  async function handleRemoveFile(fileId: string, sourceId: ImportSourceId) {
    if (!(await conferma({ titolo: 'Eliminare questo file?', testo: 'L’azione non può essere annullata.', ok: 'Elimina', pericolo: true }))) return;

    try {
      const config = IMPORT_SOURCE_CONFIG[sourceId];
      const file = uploadedFiles.find(f => f.id === fileId);
      if (!file) return;

      if (file.file_path) {
        await supabase.storage.from(config.bucket).remove([file.file_path]);
      }
      await (supabase as unknown as { from: (t: string) => { delete: () => { eq: (k: string, v: string) => Promise<unknown> } } }).from(config.table).delete().eq('id', fileId);
      if (file.file_path) await supabase.from('import_documents').delete().eq('file_path', file.file_path);

      showToast('File eliminato');
      await loadImportDocs();
      setBatchSelected(prev => { const n = new Set(prev); n.delete(fileId); return n; });
    } catch (err: unknown) {
      console.error('Delete error:', err);
      showToast('Errore durante l\'eliminazione', 'error');
    }
  }

  // Batch delete selected files
  async function handleBatchDelete() {
    if (batchSelected.size === 0) return;
    if (!selectedSource) return;
    if (!(await conferma({ titolo: `Eliminare ${batchSelected.size} file selezionati?`, testo: 'L’azione non può essere annullata.', ok: 'Elimina', pericolo: true }))) return;

    try {
      const config = IMPORT_SOURCE_CONFIG[selectedSource];
      const filesToDelete = uploadedFiles.filter(f => f.id && batchSelected.has(f.id));
      const paths = filesToDelete.map(f => f.file_path).filter((p): p is string => Boolean(p));
      if (paths.length) await supabase.storage.from(config.bucket).remove(paths);
      for (const f of filesToDelete) {
        if (f.id) await (supabase as unknown as { from: (t: string) => { delete: () => { eq: (k: string, v: string) => Promise<unknown> } } }).from(config.table).delete().eq('id', f.id);
        if (f.file_path) await supabase.from('import_documents').delete().eq('file_path', f.file_path);
      }
      showToast(`${filesToDelete.length} file eliminati`);
      setBatchSelected(new Set());
      await loadImportDocs();
    } catch (err: unknown) {
      console.error('Batch delete error:', err);
      showToast('Errore eliminazione batch', 'error');
    }
  }

  // Toggle batch selection
  const toggleBatchSelect = (fileId: string) => {
    setBatchSelected(prev => {
      const n = new Set(prev);
      if (n.has(fileId)) n.delete(fileId); else n.add(fileId);
      return n;
    });
  };
  const toggleSelectAll = () => {
    if (batchSelected.size === uploadedFiles.length) setBatchSelected(new Set());
    else setBatchSelected(new Set(uploadedFiles.map(f => f.id).filter((id): id is string => Boolean(id))));
  };

  // ─── PROCESSING FUNCTIONS ─────────────────────────────────────

  // Check if source type supports processing
  // 'payroll' NON è elaborabile da qui (audit personale 2026-09-02, finding F1):
  // il processore cancellava employee_costs del mese e reinseriva su colonne
  // inesistenti. I cedolini si caricano dalla pagina Dipendenti → «Costi &
  // cedolini»; qui il file viene solo archiviato.
  const canProcess = (sourceId: string | null) => ['bank', 'invoices', 'pos_data', 'receipts', 'balance_sheet'].includes(sourceId || '');

  // Preview a file before processing
  async function handlePreview(_file: ImportDoc, fileRecord: ImportDoc) {
    if (!canProcess(selectedSource) || !selectedSource) return;
    setPreviewData(null);

    try {
      // Download file from storage for preview
      const config = IMPORT_SOURCE_CONFIG[selectedSource];
      if (!fileRecord.file_path || !fileRecord.file_name) return;
      const { data: blob, error } = await supabase.storage.from(config.bucket).download(fileRecord.file_path);
      if (error || !blob) { showToast('Errore download file per anteprima', 'error'); return; }

      const fileObj = new File([blob], fileRecord.file_name);
      pendingFileRef.current = fileObj;

      const result = await (previewImport as unknown as (args: { file: File; sourceType: string; context: Record<string, unknown> }) => Promise<PreviewData & { fileRecord?: ImportDoc }>)({
        file: fileObj,
        sourceType: selectedSource,
        context: {
          company_id: COMPANY_ID,
          csvOptions: { skipRows: 0 },
        },
      });

      setPreviewData({ ...(result || {}), fileRecord } as PreviewData);
    } catch (err: unknown) {
      console.error('Preview error:', err);
      showToast('Errore anteprima: ' + (err as Error).message, 'error');
    }
  }

  // Process a file (parse + insert into DB)
  async function handleProcessFile(fileRecord: ImportDoc, mappingOverride: Record<string, unknown> | null = null) {
    if (!canProcess(selectedSource) || processing || !selectedSource) return;
    setProcessing(true);
    setProcessProgress(0);
    setProcessMessage('Avvio elaborazione...');
    setProcessResult(null);

    try {
      const config = IMPORT_SOURCE_CONFIG[selectedSource];

      // Use pending file ref or download from storage
      let fileObj = pendingFileRef.current;
      if ((!fileObj || fileObj.name !== fileRecord.file_name) && fileRecord.file_path) {
        const { data: blob, error } = await supabase.storage.from(config.bucket).download(fileRecord.file_path);
        if (error || !blob) throw new Error('Download fallito: ' + (error?.message || 'no blob'));
        fileObj = new File([blob], String(fileRecord.file_name || 'file'));
      }
      if (!fileObj) throw new Error('File non disponibile');

      type ProcessResultRaw = { success?: boolean; imported?: number; errors?: Array<{ message?: string } | string>; warnings?: Array<{ message?: string } | string>; details?: NonNullable<ProcessResult>['details'] | null }
      const result = await (processImport as unknown as (args: Record<string, unknown>) => Promise<ProcessResultRaw>)({
        file: fileObj,
        sourceType: selectedSource,
        context: {
          company_id: COMPANY_ID,
          bank_account_id: selectedBankAccount || fileRecord.bank_account_id,
          outlet_id: selectedOutlet || fileRecord.outlet_id,
          fiscal_year: selectedYear || new Date().getFullYear(),
          month: selectedMonthYear ? parseInt(selectedMonthYear.split('-')[0], 10) : new Date().getMonth() + 1,
          year: selectedMonthYear ? parseInt(selectedMonthYear.split('-')[1], 10) : new Date().getFullYear(),
          csvOptions: { skipRows: 0 },
        },
        mappingOverride,
        onProgress: (pct: number, msg: string) => {
          setProcessProgress(pct);
          setProcessMessage(msg);
        },
      });

      const avvisi = result.warnings?.map(e => typeof e === 'string' ? e : (e.message || '')).filter(Boolean) || [];
      setProcessResult({
        success: result.success,
        processed: result.imported,
        errors: result.errors?.map(e => typeof e === 'string' ? e : (e.message || '')) || [],
        warnings: avvisi,
        details: result.details || undefined,
      });

      if (result.success) {
        // Niente di nuovo (es. lo stesso XML ricaricato): lo si dice, senza
        // far credere che siano stati importati dati.
        if ((result.imported || 0) === 0 && avvisi.length) showToast(`Niente di nuovo da importare: ${avvisi[0]}`);
        else showToast(`Importati ${result.imported} record con successo!${avvisi.length ? ` (${avvisi[0]})` : ''}`);
        // Update file status in source table (use correct column per table)
        let statusUpdate: Record<string, string>;
        if (selectedSource === 'bank') {
          statusUpdate = { status: 'completed' };
        } else if (selectedSource === 'balance_sheet') {
          statusUpdate = { status: 'parsed' };
        } else {
          statusUpdate = { upload_status: 'parsed', import_status: 'completed' };
        }
        if (fileRecord.id) await (supabase as unknown as { from: (t: string) => { update: (v: Record<string, string>) => { eq: (k: string, v: string) => Promise<unknown> } } }).from(config.table).update(statusUpdate).eq('id', String(fileRecord.id));
        await loadImportDocs();

        // ─── POST-IMPORT EC: calcolo match automatici ──
        // Dopo un import EC bancario riuscito, calcola automaticamente
        // i match tra movimenti in uscita e scadenze payables.
        // Il modal mostra il riepilogo e permette di confermare i match sicuri.
        if (selectedSource === 'bank' && (result.imported || 0) > 0) {
          const bankAccountId = (selectedBankAccount || fileRecord.bank_account_id) as string | null;
          await runReconciliationAfterBankImport(bankAccountId);
        }
      } else {
        showToast(`Errori durante l'elaborazione`, 'error');
      }
    } catch (err: unknown) {
      console.error('Process error:', err);
      setProcessResult({ success: false, processed: 0, errors: [(err as Error).message] });
      showToast('Errore elaborazione: ' + (err as Error).message, 'error');
    } finally {
      setProcessing(false);
      pendingFileRef.current = null;
    }
  }

  // Process all pending files for current source
  async function handleProcessAll() {
    const pendingFiles = uploadedFiles.filter(f => {
      const status = f.status || f.upload_status || f.import_status || f.document_status || 'uploaded';
      return status === 'uploaded' || status === 'pending' || status === 'pending_parsing';
    });
    if (pendingFiles.length === 0) {
      showToast('Nessun file da elaborare', 'error');
      return;
    }

    for (const f of pendingFiles) {
      await handleProcessFile(f);
    }
  }

  // ─── POST-IMPORT EC: riconciliazione automatica ───────────────

  /**
   * Lancia la riconciliazione server-side subito dopo l'import EC e mostra l'ESITO REALE.
   *
   * `rerun_reconciliation` (RPC transazionale) scorre i movimenti in uscita non ancora
   * riconciliati e per ognuno chiama `try_match_bank_transaction`:
   *  - score >= 80 (importo esatto + fornitore) → applicato subito (fattura → pagato);
   *  - score 50-79 → registrato come 'to_confirm', da confermare a mano nel tab
   *    Riconciliazione (dove `reconcile_movement` gestisce correttamente acconti e note
   *    di credito — il bonifico può essere NETTO, ≠ lordo fattura);
   *  - le fatture con note di credito 'pending' sono ESCLUSE dall'auto-match (migration 090):
   *    vanno sempre riconciliate a mano.
   *
   * Niente più falso "dry-run" né conferma client-side: tutta la logica passa dalle RPC.
   * Per contare quanti abbinamenti sono stati applicati vs quanti restano da confermare,
   * leggo le righe di reconciliation_log create da questo run (performed_at >= startedAt).
   */
  async function runReconciliationAfterBankImport(bankAccountId: string | null) {
    if (!COMPANY_ID) return;
    setComputingMatches(true);
    const startedAt = new Date().toISOString();
    try {
      const { data: runData, error: runErr } = await (supabase.rpc as unknown as (name: string) => Promise<{ data: { processed?: number; matched?: number } | null; error: { message: string } | null }>)('rerun_reconciliation');
      if (runErr) throw new Error(runErr.message);
      const processed = runData?.processed ?? 0;

      // Conta gli esiti di QUESTO run dal log (applied = auto-applicati, to_confirm = da rivedere)
      let appliedNow = 0, toConfirmNow = 0;
      const { data: logRows } = await supabase
        .from('reconciliation_log')
        .select('status')
        .eq('company_id', COMPANY_ID)
        .gte('performed_at', startedAt);
      for (const r of (logRows as Array<{ status?: string }> | null) || []) {
        if (r.status === 'applied') appliedNow++;
        else if (r.status === 'to_confirm') toConfirmNow++;
      }

      setMatchModal({ bankAccountId: bankAccountId || null, processed, appliedNow, toConfirmNow });
    } catch (err: unknown) {
      console.error('Errore riconciliazione post-import:', err);
      showToast('Errore nella riconciliazione automatica: ' + (err as Error).message, 'error');
    } finally {
      setComputingMatches(false);
    }
  }

  function goToReconciliation() {
    const accountId = matchModal?.bankAccountId;
    const qs = accountId ? `?tab=riconciliazione&account=${accountId}` : `?tab=riconciliazione`;
    setMatchModal(null);
    navigate(`/banche${qs}`);
  }

  // Le fonti che hanno gia' la loro pagina non si caricano piu' da qui (Patrizio, 02/12/2026: Import Hub
  // ridotto a cronologia e ai file senza un'altra casa). Gli estratti conto da qui riscrivevano il saldo
  // del conto, anche dei conti collegati alla banca: si caricano solo in Banche → Documenti banca.
  const importSources = Object.entries(IMPORT_SOURCE_CONFIG).filter(([id]) => !(id in FONTI_ALTROVE)).map(([id, config]) => ({
    id,
    nome: config.name,
    descrizione: config.description,
    formato: config.formats,
    stato: 'attivo',
    icon: config.icon,
  }));

  const getStatusColor = (stato: string) => {
    switch (stato) {
      case 'successo':
      case 'parsed':
        return 'bg-green-50 text-green-700 border-green-200';
      case 'errore':
      case 'error':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'parziale':
      case 'pending':
        return 'bg-yellow-50 text-yellow-700 border-yellow-200';
      case 'attivo':
      case 'uploaded':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'configurare':
      case 'coming_soon':
        return 'bg-gray-50 text-gray-700 border-gray-200';
      default:
        return 'bg-gray-50 text-gray-700 border-gray-200';
    }
  };

  const getStatusIcon = (stato: string) => {
    switch (stato) {
      case 'successo':
      case 'parsed':
        return <CheckCircle className="w-4 h-4" />;
      case 'errore':
      case 'error':
        return <AlertCircle className="w-4 h-4" />;
      case 'parziale':
      case 'pending':
        return <Clock className="w-4 h-4" />;
      case 'attivo':
      case 'uploaded':
        return <CheckCircle className="w-4 h-4" />;
      case 'configurare':
      case 'coming_soon':
        return <Settings className="w-4 h-4" />;
      default:
        return <Clock className="w-4 h-4" />;
    }
  };

  // Compute KPI data from importHistory
  const { monthlyData, sourceDistribution, qualityMetrics } = useMemo(() => {
    const hist = importHistory || [];
    // Monthly aggregation (last 6 months)
    const now = new Date();
    type MonthBucket = { mese: string; records: number }
    const monthBuckets: Record<string, MonthBucket> = {};
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets[key] = { mese: months[d.getMonth()], records: 0 };
    }
    hist.forEach(h => {
      const d = new Date(String(h.uploaded_at || h.created_at || ''));
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthBuckets[key]) monthBuckets[key].records++;
    });
    const monthly = Object.values(monthBuckets);

    // Source distribution
    const srcCount: Record<string, number> = {};
    hist.forEach(h => {
      const src = String(h.source_type || 'altro');
      const cfg = (IMPORT_SOURCE_CONFIG as Record<string, ImportSourceConfig>)[src];
      const label = cfg?.name || src;
      srcCount[label] = (srcCount[label] || 0) + 1;
    });
    const total = hist.length || 1;
    const srcDist = Object.entries(srcCount).map(([name, count]) => ({ name, value: Math.round((count / total) * 100) }));
    if (!srcDist.length) srcDist.push({ name: 'Nessun dato', value: 100 });

    // Quality metrics from real data
    const uploaded = hist.filter(h => (h.status || h.upload_status) === 'uploaded' || (h.status || h.upload_status) === 'parsed').length;
    const validPct = total > 0 ? Math.round(((uploaded) / total) * 1000) / 10 : 0;

    // Duplicate detection: same file_name + source_type
    const seen = new Set<string>();
    let dupes = 0;
    hist.forEach(h => {
      const k = `${String(h.source_type)}|${String(h.file_name)}`;
      if (seen.has(k)) dupes++;
      seen.add(k);
    });

    const errorCount = hist.filter(h => (h.status || h.upload_status) === 'error').length;
    return {
      monthlyData: monthly,
      sourceDistribution: srcDist,
      qualityMetrics: {
        recordValidi: validPct || 0,
        duplicatiTrovati: dupes,
        erroriMapping: errorCount,
        ultimaVerifica: hist.length ? new Date(String(hist[0].uploaded_at || hist[0].created_at || '')).toLocaleString('it-IT') : '-',
      },
    };
  }, [importHistory, months]);

  const COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];

  return (
    <div className="min-h-screen bg-white">
      <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      <PageHeader
        title="Hub Importazioni Dati"
        subtitle="Gestione centralizzata delle integrazioni e dei flussi di importazione"
        noDivider
      />

      {/* Navigation tabs */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="mx-auto">
          <nav className="flex space-x-8">
            {([
              { id: 'sources', label: 'Fonti di importazioni', icon: Database },
              { id: 'overview', label: 'Panoramica', icon: BarChart3 },
              { id: 'history', label: 'Cronologia', icon: Clock },
            ] as const).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id !== 'sources') setSelectedSource(null);
                  }}
                  className={`py-4 px-1 border-b-2 font-medium text-sm ${
                    activeTab === tab.id
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  } flex items-center gap-2`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="py-8">
        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="space-y-8">
            {/* KPIs */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {/* KPIs — Fix 10.3: rimosso border-l-4 colorato laterale,
                  il colore semantico resta sull'icona a destra */}
              <div className="bg-white rounded-lg shadow p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-gray-500 text-sm font-medium">Record Validi</p>
                    <p className="text-3xl font-bold text-gray-900 mt-2">{qualityMetrics.recordValidi}%</p>
                  </div>
                  <TrendingUp className="w-12 h-12 text-green-500 opacity-20" />
                </div>
                <p className="text-xs text-gray-500 mt-4">Ultima verifica: {qualityMetrics.ultimaVerifica}</p>
              </div>

              <div className="bg-white rounded-lg shadow p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-gray-500 text-sm font-medium">Duplicati Trovati</p>
                    <p className="text-3xl font-bold text-gray-900 mt-2">{qualityMetrics.duplicatiTrovati}</p>
                  </div>
                  <AlertCircle className="w-12 h-12 text-red-500 opacity-20" />
                </div>
                <p className="text-xs text-gray-500 mt-4">Ultimi 30 giorni</p>
              </div>

              <div className="bg-white rounded-lg shadow p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-gray-500 text-sm font-medium">Errori Mapping</p>
                    <p className="text-3xl font-bold text-gray-900 mt-2">{qualityMetrics.erroriMapping}</p>
                  </div>
                  <AlertCircle className="w-12 h-12 text-yellow-500 opacity-20" />
                </div>
                <p className="text-xs text-gray-500 mt-4">Da risolvere</p>
              </div>

              <div className="bg-white rounded-lg shadow p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-gray-500 text-sm font-medium">Fonti Attive</p>
                    <p className="text-3xl font-bold text-gray-900 mt-2">{importSources.filter(s => s.stato === 'attivo').length}/{importSources.length}</p>
                  </div>
                  <Database className="w-12 h-12 text-blue-500 opacity-20" />
                </div>
                <p className="text-xs text-gray-500 mt-4">Configurate e operative</p>
              </div>
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl shadow-lg p-6" style={{ background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)', border: '1px solid rgba(99,102,241,0.08)' }}>
                <h3 className="text-lg font-semibold text-gray-900 mb-6">Record Importati per Mese</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={monthlyData}>
                    <defs>
                      <linearGradient id="grad-records" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#3b82f6" stopOpacity={1} />
                        <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.5} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid {...GRID_STYLE} />
                    <XAxis dataKey="mese" {...AXIS_STYLE} />
                    <YAxis {...AXIS_STYLE} />
                    <Tooltip content={<GlassTooltip />} cursor={{ fill: 'rgba(99,102,241,0.04)', radius: 8 }} />
                    <Bar dataKey="records" fill="url(#grad-records)" radius={[8, 8, 0, 0]} animationDuration={800} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="rounded-2xl shadow-lg p-6" style={{ background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)', border: '1px solid rgba(99,102,241,0.08)' }}>
                <h3 className="text-lg font-semibold text-gray-900 mb-6">Distribuzione per Fonte</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <RechartsPieChart>
                    <Pie
                      data={sourceDistribution}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, value }) => `${name} ${value}%`}
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {sourceDistribution.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} stroke="white" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip content={<GlassTooltip formatter={(value) => `${value}%`} suffix="%" />} />
                  </RechartsPieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* SOURCES TAB */}
        {activeTab === 'sources' && !selectedSource && (
          <div className="space-y-6">
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <strong>Questi file si caricano nella loro pagina, non qui:</strong>
              <ul className="mt-1 space-y-0.5">
                {Object.entries(FONTI_ALTROVE).map(([id, f]) => (
                  <li key={id}>{IMPORT_SOURCE_CONFIG[id as ImportSourceId].name}: <button type="button" onClick={() => navigate(f.link)} className="underline font-semibold">{f.dove}</button></li>
                ))}
              </ul>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {importSources.map((source) => (
                <div key={source.id} className="bg-white rounded-lg shadow hover:shadow-lg transition-shadow">
                  <div className="p-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <h3 className="text-lg font-semibold text-gray-900">{source.nome}</h3>
                        <p className="text-sm text-gray-500 mt-1">{source.descrizione}</p>
                      </div>
                      <span className={`ml-2 px-3 py-1 rounded-full text-xs font-semibold border flex items-center gap-1 ${getStatusColor(source.stato)}`}>
                        {getStatusIcon(source.stato)}
                        {source.stato === 'configurare' ? 'Configurazione in corso' : 'Attivo'}
                      </span>
                    </div>

                    <div className="space-y-3 my-6 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Formato:</span>
                        <span className="font-medium text-gray-900">{source.formato}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => source.stato === 'attivo' && setSelectedSource(source.id as ImportSourceId)}
                      disabled={source.stato !== 'attivo'}
                      className={`w-full px-3 py-2 rounded font-medium text-sm flex items-center justify-center gap-2 transition-colors ${
                        source.stato === 'attivo'
                          ? 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                          : 'bg-gray-50 text-gray-500 cursor-not-allowed'
                      }`}
                    >
                      <Settings className="w-4 h-4" />
                      {source.stato === 'attivo' ? 'Importa' : 'Non disponibile'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SOURCES TAB - IMPORT DETAIL VIEW */}
        {activeTab === 'sources' && selectedSource && (
          <div className="space-y-6">
            <div className="flex items-center gap-3 mb-6">
              <button
                onClick={() => setSelectedSource(null)}
                className="px-3 py-2 text-gray-700 hover:bg-gray-100 rounded transition-colors"
              >
                ← Indietro
              </button>
              <h2 className="text-2xl font-bold text-gray-900">{IMPORT_SOURCE_CONFIG[selectedSource].name}</h2>
            </div>

            {/* Upload Area */}
            <div className="rounded-2xl shadow-lg p-8" style={{ background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)', border: '1px solid rgba(99,102,241,0.08)' }}>
              {/* Conditional selectors based on source */}
              {selectedSource === 'bank' && (
                <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Seleziona Conto Bancario</label>
                  <select
                    value={selectedBankAccount || ''}
                    onChange={(e) => setSelectedBankAccount(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">-- Seleziona un conto --</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.bank_name} - {acc.account_name}
                      </option>
                    ))}
                  </select>
                  {!selectedBankAccount && <p className="text-xs text-blue-700 mt-2">È obbligatorio selezionare un conto per procedere</p>}
                </div>
              )}

              {selectedSource === 'payroll' && (
                <div className="mb-4 p-4 bg-amber-50 rounded-lg border border-amber-200 text-sm text-amber-900">
                  <strong>Qui i cedolini vengono solo archiviati.</strong> I netti che fanno l'organico
                  del mese si caricano dalla pagina <a href="/dipendenti/costi/cedolini" className="underline font-semibold">Dipendenti → «Costi &amp; cedolini»</a>:
                  quel carico è ciò che rende granitico il numero di dipendenti per punto vendita.
                </div>
              )}

              {selectedSource === 'payroll' && (
                <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200 space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Seleziona Mese e Anno</label>
                    <div className="flex gap-3">
                      <select
                        value={selectedMonthYear}
                        onChange={(e) => setSelectedMonthYear(e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      >
                        <option value="">-- Seleziona mese/anno --</option>
                        {months.map((m, idx) =>
                          Array.from({ length: 3 }, (_, y) => {
                            const year = new Date().getFullYear() - y;
                            const val = `${String(idx + 1).padStart(2, '0')}-${year}`;
                            return (
                              <option key={val} value={val}>
                                {m} {year}
                              </option>
                            );
                          })
                        )}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      <Store className="inline w-4 h-4 mr-1" />
                      Punto Vendita (opzionale)
                    </label>
                    <select
                      value={selectedOutlet}
                      onChange={(e) => setSelectedOutlet(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">-- Auto da allocazioni dipendente --</option>
                      {outlets.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                    <p className="text-xs text-blue-700 mt-1">Se non selezionato, i costi vengono ripartiti automaticamente in base alle allocazioni {labels.pointOfSalePluralLower} di ogni dipendente</p>
                  </div>
                </div>
              )}

              {selectedSource === 'balance_sheet' && (
                <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Seleziona Anno Fiscale</label>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedSource === 'general_docs' && (
                <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">Categoria Documento</label>
                  <select
                    value={selectedDocCategory}
                    onChange={(e) => setSelectedDocCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="contratto">Contratto</option>
                    <option value="comunicazione">Comunicazione</option>
                    <option value="altro">Altro</option>
                  </select>

                  <label className="block text-sm font-semibold text-gray-900 mt-4 mb-2">Area del gestionale</label>
                  <select
                    value={selectedDocArea}
                    onChange={(e) => setSelectedDocArea(e.target.value as ModuloArchivio | '')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    {areeDocumentiGenerali(labels).map((a) => (
                      <option key={a.value || 'nessuna'} value={a.value}>{a.label}</option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-600 mt-2">
                    Serve a ritrovare il documento insieme agli altri della stessa area. Il periodo invece
                    lo legge il sistema dal nome del file, quando c'è scritto.
                  </p>
                </div>
              )}

              {(selectedSource === 'pos_data' || selectedSource === 'receipts') && (
                <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <label className="block text-sm font-semibold text-gray-900 mb-2">
                    <Store className="inline w-4 h-4 mr-1" />
                    Seleziona Punto Vendita
                  </label>
                  <select
                    value={selectedOutlet}
                    onChange={(e) => setSelectedOutlet(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">-- Seleziona {labels.pointOfSaleLower} --</option>
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </select>
                  {!selectedOutlet && <p className="text-xs text-blue-700 mt-2">È obbligatorio selezionare un punto vendita per procedere</p>}
                </div>
              )}

              {/* Validation errors */}
              {validationErrors[selectedSource] && (
                <div className="mb-4 p-3 bg-red-50 rounded-lg border border-red-200">
                  <div className="flex items-center gap-2 mb-1">
                    <FileWarning className="w-4 h-4 text-red-600" />
                    <span className="text-sm font-semibold text-red-800">Errori di validazione</span>
                  </div>
                  {validationErrors[selectedSource].map((e, i) => (
                    <p key={i} className="text-xs text-red-700 ml-6">• {e}</p>
                  ))}
                </div>
              )}

              {/* Drag & drop upload area */}
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-xl transition-all ${
                  dragActive ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-200 hover:border-indigo-300'
                } p-10 text-center`}
              >
                <FileUp className="w-12 h-12 text-indigo-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-slate-900 mb-2">Carica file per importare</h3>
                <p className="text-sm text-slate-500 mb-4">
                  {IMPORT_SOURCE_CONFIG[selectedSource].formats} — Trascina qui o seleziona
                </p>
                <button
                  onClick={() => document.getElementById(`upload-${selectedSource}`)?.click()}
                  className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition font-medium text-sm"
                >
                  Seleziona File
                </button>
                <input
                  id={`upload-${selectedSource}`}
                  type="file"
                  accept={IMPORT_SOURCE_CONFIG[selectedSource].acceptedExt.join(',')}
                  multiple
                  className="hidden"
                  onChange={(e) => { if (e.target.files && selectedSource) handleFileUpload(e.target.files, selectedSource) }}
                />
              </div>

              {/* Progress indicator */}
              {uploading && (
                <div className="mt-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-blue-900">Caricamento in corso...</span>
                    <span className="text-sm text-blue-700">{Math.round(uploadProgress)}%</span>
                  </div>
                  <div className="w-full h-2 bg-blue-200 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}

              {/* Uploaded files list with batch operations */}
              {uploadedFiles.length > 0 && (
                <div className="mt-6">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Paperclip size={14} className="text-slate-400" />
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">File Importati ({uploadedFiles.length})</span>
                      {filesLoading && <RefreshCw size={13} className="animate-spin text-indigo-500" />}
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={toggleSelectAll} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1">
                        {batchSelected.size === uploadedFiles.length ? <CheckSquare size={14} /> : <Square size={14} />}
                        {batchSelected.size === uploadedFiles.length ? 'Deseleziona tutti' : 'Seleziona tutti'}
                      </button>
                      {canProcess(selectedSource) && uploadedFiles.some(f => ['uploaded','pending','pending_parsing'].includes(String(f.status || f.upload_status || f.import_status || f.document_status || 'uploaded'))) && (
                        <button onClick={handleProcessAll} disabled={processing} className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-100 flex items-center gap-1 border border-emerald-200 disabled:opacity-50">
                          {processing ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                          {processing ? 'Elaborazione...' : 'Processa tutti'}
                        </button>
                      )}
                      {batchSelected.size > 0 && (
                        <button onClick={handleBatchDelete} className="px-3 py-1 bg-red-50 text-red-700 rounded-lg text-xs font-semibold hover:bg-red-100 flex items-center gap-1 border border-red-200">
                          <Trash2 size={13} /> Elimina {batchSelected.size}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {uploadedFiles.map((f) => {
                      const isPdf = f.file_type === 'pdf';
                      const statusLabel = String(f.status || f.upload_status || f.import_status || f.document_status || 'uploaded');
                      const isSelected = f.id ? batchSelected.has(f.id) : false;
                      return (
                        <div key={String(f.id)} className={`flex items-center justify-between p-3 bg-white rounded-xl border group hover:border-indigo-200 transition ${isSelected ? 'border-indigo-300 bg-indigo-50/30' : 'border-slate-200'}`}>
                          <div className="flex items-center gap-3 min-w-0">
                            <button onClick={() => f.id && toggleBatchSelect(f.id)} className="shrink-0 text-slate-400 hover:text-indigo-600" title="Seleziona file">
                              {isSelected ? <CheckSquare size={18} className="text-indigo-600" /> : <Square size={18} />}
                            </button>
                            <div className={`p-2 rounded-lg ${isPdf ? 'bg-red-50' : 'bg-blue-50'}`}>
                              <FileText size={16} className={isPdf ? 'text-red-500' : 'text-blue-500'} />
                            </div>
                            <div className="min-w-0">
                              <TextTooltip content={f.file_name || ''}><div className="text-sm font-medium text-slate-700 truncate">{f.file_name}</div></TextTooltip>
                              <div className="text-xs text-slate-400">
                                {f.file_size ? `${((Number(f.file_size)) / 1024).toFixed(0)} KB` : ''} — {new Date(String(f.created_at || f.uploaded_at || '')).toLocaleString('it-IT')}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 ml-3">
                            <span className={`px-2 py-1 rounded text-xs font-medium border ${getStatusColor(statusLabel)}`}>
                              {statusLabel}
                            </span>
                            {canProcess(selectedSource) && (statusLabel === 'uploaded' || statusLabel === 'pending' || statusLabel === 'pending_parsing') && (
                              <>
                                <button onClick={() => handlePreview(f, f)} className="p-1.5 rounded-lg hover:bg-amber-50 text-slate-400 hover:text-amber-600 transition" title="Anteprima dati">
                                  <FileSearch size={16} />
                                </button>
                                <button
                                  onClick={() => handleProcessFile(f)}
                                  disabled={processing}
                                  className="px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-100 flex items-center gap-1 border border-emerald-200 disabled:opacity-50"
                                  title="Elabora e importa dati"
                                >
                                  {processing ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
                                  Processa
                                </button>
                              </>
                            )}
                            {/* Riprocessa: per file già elaborati (parsed/approved/completed) */}
                            {canProcess(selectedSource) && (statusLabel === 'parsed' || statusLabel === 'approved' || statusLabel === 'completed' || statusLabel === 'verified') && (
                              <button
                                onClick={async () => {
                                  if (await conferma({
                                    titolo: 'Riprocessare questo file?',
                                    testo: 'I dati esistenti per lo stesso anno verranno sostituiti con quelli del file. Questa operazione non può essere annullata.',
                                    ok: 'Riprocessa', pericolo: true,
                                  })) {
                                    handleProcessFile(f)
                                  }
                                }}
                                disabled={processing}
                                className="px-2.5 py-1 bg-amber-50 text-amber-700 rounded-lg text-xs font-semibold hover:bg-amber-100 flex items-center gap-1 border border-amber-200 disabled:opacity-50"
                                title="Riprocessa — i dati esistenti per lo stesso anno verranno sostituiti"
                              >
                                {processing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                                Riprocessa
                              </button>
                            )}
                            {isPdf && f.file_path && (
                              <button onClick={() => openPreview(f)} className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition" title="Anteprima PDF">
                                <Eye size={16} />
                              </button>
                            )}
                            <button onClick={() => f.id && selectedSource && handleRemoveFile(f.id, selectedSource)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition" title="Rimuovi">
                              <XCircle size={16} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* PROCESSING PROGRESS BAR */}
            {processing && (
              <div className="mt-4 p-4 bg-indigo-50 rounded-xl border border-indigo-200">
                <div className="flex items-center gap-3 mb-2">
                  <Loader2 size={18} className="animate-spin text-indigo-600" />
                  <span className="text-sm font-medium text-indigo-700">{processMessage}</span>
                </div>
                <div className="w-full bg-indigo-200 rounded-full h-2">
                  <div className="bg-indigo-600 h-2 rounded-full transition-all" style={{ width: `${processProgress}%` }} />
                </div>
              </div>
            )}

            {/* PROCESS RESULT PANEL */}
            {processResult && !processing && (
              <div className={`mt-4 p-4 rounded-xl border ${processResult.success ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    {processResult.success ? <CheckCircle size={18} className="text-emerald-600" /> : <AlertCircle size={18} className="text-red-600" />}
                    <span className={`text-sm font-semibold ${processResult.success ? 'text-emerald-700' : 'text-red-700'}`}>
                      {!processResult.success
                        ? 'Errori durante l\'elaborazione'
                        : (processResult.processed || 0) === 0 && (processResult.warnings?.length ?? 0) > 0
                          ? 'Niente di nuovo da importare: era già tutto presente'
                          : `${processResult.processed} record importati con successo`}
                    </span>
                  </div>
                  <button onClick={() => setProcessResult(null)} className="text-slate-400 hover:text-slate-600" title="Chiudi"><X size={16} /></button>
                </div>
                {(processResult.errors?.length ?? 0) > 0 && (
                  <div className="mt-2 max-h-32 overflow-y-auto">
                    {(processResult.errors || []).slice(0, 10).map((e: string, i: number) => (
                      <div key={i} className="text-xs text-red-600 py-0.5">
                        {e}
                      </div>
                    ))}
                    {(processResult.errors?.length ?? 0) > 10 && (
                      <div className="text-xs text-red-500 mt-1">...e altri {(processResult.errors?.length ?? 0) - 10} errori</div>
                    )}
                  </div>
                )}
                {(processResult.warnings?.length ?? 0) > 0 && (
                  <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200">
                    {(processResult.warnings || []).slice(0, 10).map((w: string, i: number) => (
                      <div key={i} className="text-xs text-amber-700 py-0.5">{w}</div>
                    ))}
                  </div>
                )}
                {processResult.details && (
                  <div className="mt-2 text-xs text-slate-600 space-y-0.5">
                    {processResult.details.fatture != null && <div>Fatture: {processResult.details.fatture} | Scadenze: {processResult.details.scadenze} | Fornitore: {processResult.details.fornitore}{processResult.details.giaPresenti ? ` | Già presenti: ${processResult.details.giaPresenti}` : ''}</div>}
                    {processResult.details.totalParsed != null && <div>Righe parsate: {processResult.details.totalParsed}</div>}
                    {processResult.details.anno != null && (
                      <div>Bilancio {processResult.details.anno}: {processResult.details.attivita} attività, {processResult.details.passivita} passività, {processResult.details.costi} costi, {processResult.details.ricavi} ricavi
                        {processResult.details.risultato != null && <span className="font-semibold"> | Risultato: {processResult.details.risultato >= 0 ? '+' : ''}{processResult.details.risultato.toLocaleString('de-DE')} €</span>}
                      </div>
                    )}
                    {processResult.details.dipendentiTrovati != null && (
                      <div>Dipendenti aggiornati: {processResult.details.dipendentiTrovati} | Non trovati: {processResult.details.dipendentiNonTrovati} | Periodo: {processResult.details.mese}</div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* PREVIEW PANEL */}
            {previewData && !processing && (
              <div className="mt-4 p-4 bg-amber-50 rounded-xl border border-amber-200">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <FileSearch size={18} className="text-amber-600" />
                    <span className="text-sm font-semibold text-amber-800">
                      Anteprima: {previewData.fileRecord?.file_name}
                    </span>
                    {previewData.confidence && (
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${previewData.confidence >= 70 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        Mapping {previewData.confidence}%
                      </span>
                    )}
                  </div>
                  <button onClick={() => setPreviewData(null)} className="text-slate-400 hover:text-slate-600" title="Chiudi"><X size={16} /></button>
                </div>

                {/* CSV Preview Table */}
                {previewData.headers && (
                  <div className="overflow-x-auto scroll-shadow-x mb-3">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr>
                          {previewData.headers.map((h, i) => (
                            <th key={i} className="px-2 py-1.5 bg-amber-100 text-amber-800 font-semibold text-left border border-amber-200 whitespace-nowrap">
                              {h}
                              {previewData.mapping && Object.entries(previewData.mapping).find(([, v]) => v === h) && (
                                <span className="ml-1 text-emerald-600">{'\u2192'} {Object.entries(previewData.mapping).find(([, v]) => v === h)?.[0]}</span>
                              )}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {previewData.sampleRows?.slice(0, 5).map((row, i) => (
                          <tr key={i} className="hover:bg-amber-50">
                            {(previewData.headers || []).map((h, j) => (
                              <TextTooltip key={j} content={row[h] != null ? String(row[h]) : ''}>
                                <td className="px-2 py-1 border border-amber-100 text-slate-700 whitespace-nowrap max-w-48 truncate">
                                  {row[h]}
                                </td>
                              </TextTooltip>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="text-xs text-slate-500 mt-1">
                      Mostrate {Math.min(5, previewData.sampleRows?.length || 0)} di {previewData.totalRows} righe totali
                    </div>
                  </div>
                )}

                {/* Invoice Preview */}
                {previewData.invoices && (
                  <div className="space-y-2 mb-3">
                    {previewData.invoices.map((inv: PreviewInvoice, i: number) => (
                      <div key={i} className="p-2 bg-white rounded-lg border border-amber-200 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-slate-700">{inv.tipo_label} n. {inv.invoice_number}</span>
                          <span className="font-bold text-slate-900">{'\u20AC'} {inv.gross_amount?.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</span>
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          {inv.supplier_name} | {inv.invoice_date} | Netto: {'\u20AC'}{inv.net_amount?.toLocaleString('de-DE', { minimumFractionDigits: 2 })} + IVA: {'\u20AC'}{inv.vat_amount?.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  onClick={() => {
                    const fr = previewData.fileRecord;
                    setPreviewData(null);
                    if (fr) handleProcessFile(fr, previewData.mapping || null);
                  }}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700 flex items-center gap-2"
                >
                  <Zap size={16} /> Conferma e processa
                </button>
              </div>
            )}

          </div>
        )}

        {/* HISTORY TAB */}
        {activeTab === 'history' && (
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <div className="px-6 py-3 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
              <div className="text-xs text-gray-500">
                Ricaricando lo stesso documento per lo stesso periodo, il file nuovo <strong>sostituisce</strong> il precedente:
                in elenco resta la versione che vale. Estratti conto, fatture, cedolini, bilanci e documenti generali
                si vedono nell'elenco della loro fonte e in Archivio documenti.
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer shrink-0">
                <input type="checkbox" checked={mostraSostituiti} onChange={(e) => setMostraSostituiti(e.target.checked)} />
                Mostra anche le versioni sostituite
              </label>
            </div>
            <div className="overflow-x-auto scroll-shadow-x">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Data</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">File</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Fonte</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Dimensione</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Stato</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Azione</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {importHistory.map((item) => {
                    const sourceKey = String(item.source_type || '') as ImportSourceId;
                    const source = (IMPORT_SOURCE_CONFIG as Record<string, ImportSourceConfig>)[sourceKey];
                    const isPdf = item.file_type === 'pdf';
                    const statusRaw = String(item.status || item.upload_status || 'unknown');
                    return (
                      <tr key={String(item.id)} className={`hover:bg-gray-50 transition-colors ${item.superseded_at ? 'opacity-60' : ''}`}>
                        <td className="px-6 py-4 text-sm text-gray-900">
                          {item.superseded_at ? <span className="mr-2 text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">sostituito</span> : null}
                          {new Date(String(item.uploaded_at || item.created_at || '')).toLocaleString('it-IT')}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-900 font-medium">{String(item.file_name || '')}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">{source?.name || String(item.source_type || '')}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {item.file_size ? `${(Number(item.file_size) / 1024).toFixed(0)} KB` : '-'}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-3 py-1 rounded-full text-xs font-semibold border flex items-center gap-1 w-fit ${getStatusColor(statusRaw)}`}>
                            {getStatusIcon(statusRaw)}
                            {statusRaw.charAt(0).toUpperCase() + statusRaw.slice(1)}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm">
                          {isPdf && item.file_path && (
                            <button
                              onClick={() => openPreview(item)}
                              className="text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1"
                            >
                              <Eye size={14} /> Anteprima
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {importHistory.length === 0 && (
              <div className="text-center py-12">
                <Clock className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <p className="text-gray-500">Nessun import trovato</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Toast notification */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all ${
          toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-green-600 text-white'
        }`}>
          {toast.type === 'error' ? <AlertCircle size={16} /> : <ShieldCheck size={16} />}
          {toast.msg}
        </div>
      )}

      {/* ═══════════ POST-IMPORT EC MATCH MODAL ═══════════
          Mostrato subito dopo l'import di un estratto conto bancario.
          Riepiloga quanti movimenti sono stati automaticamente abbinati
          a scadenze payables. */}
      <Modal open={!!(computingMatches || matchModal)} onClose={() => setMatchModal(null)} bare closeOnBackdrop={false} ariaLabel="Riconciliazione automatica post-import" panelClassName="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 rounded-xl">
                  <Zap size={20} className="text-blue-600" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Riconciliazione automatica post-import</h2>
                  <p className="text-xs text-slate-500">Abbinamento movimenti bancari ↔ scadenze fornitori</p>
                </div>
              </div>
              {!computingMatches && (
                <button onClick={() => setMatchModal(null)} className="p-1.5 hover:bg-slate-100 rounded-lg" title="Chiudi">
                  <X size={18} className="text-slate-500" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {computingMatches ? (
                <div className="text-center py-10">
                  <Loader2 size={40} className="animate-spin text-blue-600 mx-auto mb-4" />
                  <p className="text-sm text-slate-600 font-medium">Riconciliazione in corso...</p>
                  <p className="text-xs text-slate-400 mt-1">Abbino i movimenti importati con le scadenze aperte</p>
                </div>
              ) : matchModal && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <Zap size={16} className="text-slate-500" />
                        <span className="text-xs font-semibold text-slate-600 uppercase">Analizzati</span>
                      </div>
                      <div className="text-3xl font-bold text-slate-700">{matchModal.processed}</div>
                      <p className="text-[11px] text-slate-500 mt-1">movimenti in uscita</p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <CheckCircle size={16} className="text-emerald-600" />
                        <span className="text-xs font-semibold text-emerald-700 uppercase">Riconciliati</span>
                      </div>
                      <div className="text-3xl font-bold text-emerald-800">{matchModal.appliedNow}</div>
                      <p className="text-[11px] text-emerald-600 mt-1">automatici (importo esatto)</p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <AlertCircle size={16} className="text-amber-600" />
                        <span className="text-xs font-semibold text-amber-700 uppercase">Da confermare</span>
                      </div>
                      <div className="text-3xl font-bold text-amber-800">{matchModal.toConfirmNow}</div>
                      <p className="text-[11px] text-amber-600 mt-1">nel tab Riconciliazione</p>
                    </div>
                  </div>

                  <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-xs text-blue-800 leading-relaxed">
                    Gli abbinamenti a <b>importo esatto</b> sono già stati applicati (la fattura risulta pagata).
                    {matchModal.toConfirmNow > 0
                      ? <> I <b>{matchModal.toConfirmNow}</b> incerti, gli acconti e i pagamenti al netto di note di credito vanno confermati a mano nel tab <b>Riconciliazione</b>, dove l'importo effettivo del bonifico viene gestito correttamente.</>
                      : <> Non ci sono abbinamenti incerti da confermare.</>}
                  </div>

                  {matchModal.processed === 0 && (
                    <div className="text-center py-8">
                      <FileWarning size={32} className="text-slate-300 mx-auto mb-3" />
                      <p className="text-sm text-slate-500">Nessun movimento in uscita da riconciliare.</p>
                    </div>
                  )}
                </>
              )}
            </div>

            {!computingMatches && matchModal && (
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
                <button
                  onClick={() => setMatchModal(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                >
                  Chiudi
                </button>
                {matchModal.toConfirmNow > 0 && (
                  <button
                    onClick={goToReconciliation}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 flex items-center gap-2"
                  >
                    Vai alla Riconciliazione ({matchModal.toConfirmNow})
                  </button>
                )}
              </div>
            )}
      </Modal>

      {/* PDF Preview Modal */}
      <Modal open={!!previewFile} onClose={closePreview} bare ariaLabel="Anteprima documento" panelClassName="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-red-500" />
                <span className="font-semibold text-slate-900 text-sm">{previewFile?.file_name}</span>
                {previewFile?.file_size && <span className="text-xs text-slate-400">{(previewFile.file_size / 1024).toFixed(0)} KB</span>}
              </div>
              <button onClick={closePreview} className="p-1.5 hover:bg-slate-100 rounded-lg" title="Chiudi">
                <X size={18} className="text-slate-500" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              {previewUrl ? (
                <iframe src={previewUrl} className="w-full h-full min-h-[70dvh]" title="Anteprima PDF" />
              ) : (
                <div className="flex items-center justify-center h-[70dvh]">
                  <RefreshCw size={24} className="animate-spin text-blue-600" />
                </div>
              )}
            </div>
      </Modal>
      </div>
    </div>
  );
}
