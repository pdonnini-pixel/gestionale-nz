import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

// Tab ArchivioDocumenti — persistito in URL come ?tab=
type ArchivioTab = 'archivio' | 'banche' | 'conservazione';
const VALID_ARCHIVIO_TABS: ArchivioTab[] = ['archivio', 'banche', 'conservazione'];
import {
  FileText, Search, Download, Eye, RefreshCw,
  X, FileWarning, CheckCircle,
  AlertCircle, Database, FolderOpen, Receipt,
  ShieldCheck, AlertTriangle, Lock, Unlock,
  ChevronDown, ChevronRight, ExternalLink
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fetchAllPaged } from '../lib/fetchAllPaged';
import { fineConservazione, giorniAllaFine, statoConservazione, tipoFattura } from '../lib/conservazione';
import { useAuth } from '../hooks/useAuth';
import Tooltip from '../components/Tooltip';
import InvoiceViewer from '../components/InvoiceViewer';
import ArchivioUnificato from './archivio/ArchivioUnificato';
import PageHeader from '../components/PageHeader';
import { Modal } from '../components/ui/Modal';

// ─── HELPERS ───────────────────────────────────────────────────
function formatDate(d: string | null | undefined) {
  if (!d) return '-';
  try { return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return '-'; }
}

function formatCurrency(n: number | null | undefined) {
  if (n == null) return '-';
  return `€ ${Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface RetentionDoc {
  id: string
  company_id?: string
  invoice_number?: string | null
  invoice_date?: string | null
  supplier_name?: string | null
  gross_amount?: number | null
  tipo_documento?: string | null
  retention_start?: string | null
  retention_end?: string | null
  retention_status?: string | null
  created_at?: string | null
  description?: string | null
  category?: string | null
  file_name?: string | null
  file_path?: string | null
  storage_bucket?: string | null
  _source: 'invoice' | 'document'
  [key: string]: unknown
}

const MONTH_FULL = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

// ═══════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPALE
// ═══════════════════════════════════════════════════════════════

export default function ArchivioDocumenti() {
  const { profile } = useAuth();
  const COMPANY_ID = profile?.company_id;

  // activeTab persistito in URL come ?tab=… (default 'archivio')
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab: ArchivioTab = VALID_ARCHIVIO_TABS.includes(tabParam as ArchivioTab)
    ? (tabParam as ArchivioTab)
    : 'archivio';
  const setActiveTab = (next: ArchivioTab) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params);
  };
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null);

  const showToast = useCallback((msg: string, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  // Le fatture elettroniche non hanno un file su Storage: l'XML sta in colonna
  // e si legge per id solo quando serve (l'elenco pesava oltre 100 MB).
  const [xmlFattura, setXmlFattura] = useState<string | null>(null);
  const apriFatturaDaArchivio = useCallback(async (invoiceId: string) => {
    if (!invoiceId) return;
    const { data, error } = await supabase
      .from('electronic_invoices').select('xml_content').eq('id', invoiceId).maybeSingle();
    const xml = (data as { xml_content?: string | null } | null)?.xml_content;
    if (error || !xml) { showToast('XML della fattura non disponibile', 'error'); return; }
    setXmlFattura(xml);
  }, [showToast]);

  // ── Conservazione state (invariato rispetto alla versione precedente) ──
  const [retentionDocs, setRetentionDocs] = useState<RetentionDoc[]>([]);
  const [retentionLoading, setRetentionLoading] = useState(false);
  const [retentionErrore, setRetentionErrore] = useState<string | null>(null);
  const [retentionFilter, setRetentionFilter] = useState('all');
  const [retentionSearch, setRetentionSearch] = useState('');

  useEffect(() => {
    if (!COMPANY_ID || activeTab !== 'conservazione') return;
    loadRetention();
  }, [COMPANY_ID, activeTab]);

  async function loadRetention() {
    if (!COMPANY_ID) return;
    setRetentionLoading(true);
    setRetentionErrore(null);
    try {
      // Fatture: tutte (la scadenza si ricava dalla data, vedi lib/conservazione).
      // Documenti generici: solo quelli con una conservazione scritta a database,
      // perché contratti e allegati non hanno l'obbligo dei 10 anni e gli XML
      // caricati a mano sono copie senza data.
      const [fatture, documenti] = await Promise.all([
        fetchAllPaged<Omit<RetentionDoc, '_source'>>((da, a) => supabase
          .from('electronic_invoices')
          .select('id, invoice_number, invoice_date, supplier_name, gross_amount, tipo_documento, retention_start, retention_end, retention_status, created_at')
          .eq('company_id', COMPANY_ID)
          .order('invoice_date', { ascending: true }).order('id', { ascending: true })
          .range(da, a), 'fatture in conservazione'),
        fetchAllPaged<Omit<RetentionDoc, '_source'>>((da, a) => supabase
          .from('documents')
          .select('id, description, category, file_name, retention_start, retention_end, retention_status, created_at')
          .eq('company_id', COMPANY_ID)
          .not('retention_start', 'is', null)
          .order('id', { ascending: true })
          .range(da, a), 'documenti in conservazione'),
      ]);
      setRetentionDocs([
        ...fatture.map(d => ({ ...d, _source: 'invoice' }) as RetentionDoc),
        ...documenti.map(d => ({ ...d, _source: 'document' }) as RetentionDoc),
      ]);
    } catch (e: unknown) {
      setRetentionDocs([]);
      setRetentionErrore(e instanceof Error ? e.message : String(e));
    }
    setRetentionLoading(false);
  }

  const oggiRoma = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
  const getRetentionStatus = (doc: RetentionDoc) => statoConservazione(doc, oggiRoma);
  const daysUntilExpiry = (doc: RetentionDoc) => giorniAllaFine(doc, oggiRoma);
  const retentionStats = useMemo(() => {
    const active = retentionDocs.filter(d => getRetentionStatus(d) === 'active').length;
    const expiring = retentionDocs.filter(d => getRetentionStatus(d) === 'expiring').length;
    const expired = retentionDocs.filter(d => getRetentionStatus(d) === 'expired').length;
    const invoices = retentionDocs.filter(d => d._source === 'invoice').length;
    const documents = retentionDocs.filter(d => d._source === 'document').length;
    return { total: retentionDocs.length, active, expiring, expired, invoices, documents };
  }, [retentionDocs]);
  const filteredRetention = useMemo(() => {
    let docs = [...retentionDocs];
    if (retentionFilter !== 'all') docs = docs.filter(d => getRetentionStatus(d) === retentionFilter);
    if (retentionSearch.trim()) {
      const q = retentionSearch.toLowerCase();
      docs = docs.filter(d =>
        (d.invoice_number || '').toLowerCase().includes(q) ||
        (d.supplier_name || '').toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q) ||
        (d.file_name || '').toLowerCase().includes(q)
      );
    }
    return docs;
  }, [retentionDocs, retentionFilter, retentionSearch]);

  async function updateRetentionStatus(docId: string, source: string, newStatus: string) {
    const table = source === 'invoice' ? 'electronic_invoices' : 'documents';
    const { data, error } = await supabase.from(table).update({ retention_status: newStatus }).eq('id', docId).select('id');
    if (error) { showToast('Errore aggiornamento: ' + error.message, 'error'); return; }
    // Chi non ha il permesso di scrivere aggiorna zero righe, senza errore.
    if (!data?.length) { showToast('Non hai i permessi per archiviare questo documento', 'error'); return; }
    showToast('Stato conservazione aggiornato');
    loadRetention();
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      <PageHeader
        title="Archivio Documenti"
        subtitle={activeTab === 'conservazione' ? 'Conservazione sostitutiva — 10 anni'
          : activeTab === 'banche' ? 'Archiviazione degli estratti conto e anteprima dei movimenti'
          : 'Ogni documento del gestionale, diviso per sezione'}
        noDivider
      />

      {/* TABS */}
      <div className="flex gap-1 bg-white rounded-xl border border-slate-200 p-1 shadow-sm">
        {([
          { key: 'archivio', label: 'Archivio', icon: FolderOpen },
          { key: 'banche', label: 'Estratti conto e strumenti', icon: Database },
          { key: 'conservazione', label: 'Conservazione Sostitutiva', icon: ShieldCheck },
        ] as const).map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition flex-1 justify-center ${
                active ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon size={16} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'archivio' && (
        <ArchivioUnificato
          companyId={COMPANY_ID ?? undefined}
          showToast={showToast}
          onApriFattura={apriFatturaDaArchivio}
        />
      )}

      {activeTab === 'banche' && <ArchivioTab companyId={COMPANY_ID ?? undefined} showToast={showToast} />}

      {xmlFattura && (
        <InvoiceViewer xmlContent={xmlFattura} onClose={() => setXmlFattura(null)} />
      )}

      {activeTab === 'conservazione' && (
        <ConservazioneTab
          docs={filteredRetention}
          stats={retentionStats}
          loading={retentionLoading}
          errore={retentionErrore}
          onRiprova={() => void loadRetention()}
          filter={retentionFilter}
          setFilter={setRetentionFilter}
          search={retentionSearch}
          setSearch={setRetentionSearch}
          getRetentionStatus={getRetentionStatus}
          daysUntilExpiry={daysUntilExpiry}
          updateStatus={updateRetentionStatus}
        />
      )}

      {/* TOAST */}
      {toast && (
        <div className={'fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ' + (toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-green-600 text-white')}>
          {toast.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle size={16} />}
          {toast.msg}
        </div>
      )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// TAB ARCHIVIO — estratti conto e carte
// ═══════════════════════════════════════════════════════════════

interface EcFileRow { id: string; filename?: string | null; bank_account_id?: string | null; file_path?: string | null; file_size?: number | null; status?: string | null; transaction_count?: number | null; created_at?: string | null; doc_kind?: string | null; source_label?: string | null; period_year?: number | null; period_month?: number | null; bank_accounts?: { bank_name?: string; account_name?: string } | null; [key: string]: unknown }
interface EcPreviewRow { id: string; transaction_date?: string | null; description?: string | null; amount?: number | null; running_balance?: number | null; is_reconciled?: boolean | null }
interface EcPreviewState { ec: EcFileRow; rows: EcPreviewRow[]; loading: boolean }

function ArchivioTab({ companyId, showToast }: { companyId: string | undefined; showToast: (msg: string, type?: string) => void }) {
  const navigate = useNavigate();
  const [ecFiles, setEcFiles] = useState<EcFileRow[]>([]);
  const [loading, setLoading] = useState(false);

  const [ecPreview, setEcPreview] = useState<EcPreviewState | null>(null);

  // ─── Archivio EC (consultazione dei documenti archiviati) ──
  // Filtri/ricerca dell'archivio EC (per reggere centinaia di documenti).
  const [ecSearch, setEcSearch] = useState('');
  const [ecKind, setEcKind] = useState<'all' | 'conto_corrente' | 'carta'>('all');
  const [ecYear, setEcYear] = useState<number | 'all'>('all');
  const [ecCollapsed, setEcCollapsed] = useState<Set<string>>(new Set());

  // Collasso delle 3 sezioni principali. Fatture parte CHIUSA perche'
  // con 199 fatture e' la sezione piu' rumorosa. Bilanci ed EC restano
  // aperti perche' sono liste corte (1-5 elementi).
  const [sectionOpen, setSectionOpen] = useState({
    ec: true,
  });
  const toggleSection = (k: string) => setSectionOpen(s => ({ ...s, [k]: !s[k as keyof typeof s] }));

  useEffect(() => {
    if (!companyId) return;
    loadAll();
  }, [companyId]);

  async function loadAll() {
    setLoading(true);
    await loadEcFiles();
    setLoading(false);
  }

  /**
   * Estratti conto: leggiamo da `bank_statements` (metadati "operativi":
   * filename, transaction_count, status) e da `bank_imports` (file fisico
   * nel bucket). Le due tabelle non si matchano perfettamente perche'
   * possono essere popolate da flussi diversi (TesoreriaManuale vs
   * ImportHub) con formati filename leggermente diversi.
   *
   * Matching a 3 livelli (ognuno piu' permissivo del precedente):
   *  1. bank_account_id + filename esatto
   *  2. filename esatto (qualsiasi conto)
   *  3. ultimo upload del bank_account_id (fallback)
   */
  async function loadEcFiles() {
    if (!companyId) return;
    try {
      const [stmtRes, impRes] = await Promise.all([
        supabase
          .from('bank_statements')
          .select('id, filename, file_type, transaction_count, status, bank_account_id, created_at, doc_kind, source_label, period_year, period_month, bank_accounts(bank_name, account_name)')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(1000),
        supabase
          .from('bank_imports')
          .select('id, file_name, file_path, file_size, bank_account_id, uploaded_at, created_at')
          .eq('company_id', companyId)
          .order('uploaded_at', { ascending: false })
          .limit(200),
      ]);

      if (stmtRes.error) throw stmtRes.error;

      type ImportItem = { file_name: string | null; file_path: string | null; file_size: number | null; bank_account_id: string | null };
      const imports = (impRes.data || []) as ImportItem[];
      // 3 indici per i diversi livelli di matching
      const byAccountAndName = new Map<string, ImportItem>(); // bank_account_id + filename
      const byName = new Map<string, ImportItem>();            // solo filename
      const byAccount = new Map<string, ImportItem>();         // solo bank_account_id (piu' recente)
      for (const imp of imports) {
        const fn = (imp.file_name || '').toLowerCase();
        const keyA = `${imp.bank_account_id || ''}::${fn}`;
        if (!byAccountAndName.has(keyA)) byAccountAndName.set(keyA, imp);
        if (fn && !byName.has(fn)) byName.set(fn, imp);
        if (imp.bank_account_id && !byAccount.has(imp.bank_account_id)) {
          byAccount.set(imp.bank_account_id, imp);
        }
      }

      const enriched: EcFileRow[] = ((stmtRes.data || []) as unknown as EcFileRow[]).map(ec => {
        const fn = (ec.filename || '').toLowerCase();
        const byFull = byAccountAndName.get(`${ec.bank_account_id || ''}::${fn}`);
        const byFn = byName.get(fn);
        const byAcc = ec.bank_account_id ? byAccount.get(ec.bank_account_id) : undefined;
        const src = byFull || byFn || byAcc || null;
        return {
          ...ec,
          file_path: src?.file_path || null,
          file_size: src?.file_size || null,
        };
      });

      // Mostra TUTTI gli estratti conto archiviati (una riga per file), non
      // solo l'ultimo per conto: l'archivio deve elencare ogni documento.
      setEcFiles(enriched);
    } catch (e: unknown) {
      console.warn('load ec files:', e instanceof Error ? e.message : e);
      setEcFiles([]);
    }
  }

  /**
   * Apre il modal di anteprima EC con i movimenti bancari del conto.
   *
   * Legge SOLO da bank_transactions. C'era anche una seconda query su
   * cash_movements, da quando quelle erano due tabelle distinte: dalla
   * migration 20260515_033 cash_movements e' una VISTA di compatibilita'
   * costruita su bank_transactions (una riga per movimento, verificato:
   * stesso conteggio nelle due), quindi interrogarle entrambe avrebbe
   * mostrato ogni movimento due volte. La seconda query chiedeva per giunta
   * una colonna inesistente (balance_after) e falliva sempre: il catch la
   * riduceva a un warn in console, ed e' il motivo per cui il doppione non
   * si era mai visto.
   */
  async function openEcPreview(ec: EcFileRow) {
    if (!companyId || !ec.bank_account_id) return;
    setEcPreview({ ec, rows: [], loading: true });
    const rows: EcPreviewRow[] = [];
    try {
      try {
        const { data, error } = await supabase
          .from('bank_transactions')
          .select('id, transaction_date, description, amount, running_balance, is_reconciled')
          .eq('company_id', companyId)
          .eq('bank_account_id', ec.bank_account_id)
          .order('transaction_date', { ascending: false })
          .limit(100);
        if (error) throw error;
        for (const r of (data || [])) {
          rows.push({
            id: 'bt_' + r.id,
            transaction_date: r.transaction_date,
            description: r.description,
            amount: r.amount,
            running_balance: r.running_balance,
            is_reconciled: r.is_reconciled,
          });
        }
      } catch (e: unknown) { console.warn('bt preview:', e instanceof Error ? e.message : e); }

      rows.sort((a, b) => new Date(b.transaction_date || 0).getTime() - new Date(a.transaction_date || 0).getTime());
      setEcPreview({ ec, rows: rows.slice(0, 100), loading: false });
    } catch (err: unknown) {
      showToast('Errore anteprima EC: ' + (err instanceof Error ? err.message : ''), 'error');
      setEcPreview(null);
    }
  }

  /**
   * Download robusto del file EC originale.
   * Fallback: se file_path non e' valido prova a cercare il file nel bucket
   * bank-statements via storage.list finche' non trova un filename che
   * contenga il nome dell'EC.
   */
  async function downloadEcFile(ec: EcFileRow) {
    if (ec.file_path) {
      return downloadFile('bank-statements', ec.file_path, ec.filename ?? 'extract.xlsx');
    }
    // Fallback: cerca nel bucket per nome file
    try {
      const { data: files, error } = await supabase.storage
        .from('bank-statements')
        .list(`${companyId}/imports/bank`, { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } });
      if (error) throw error;
      const target = (ec.filename || '').toLowerCase();
      const match = (files || []).find(f => (f.name || '').toLowerCase().includes(target.replace(/\.(xls|xlsx|csv)$/i, '')));
      if (!match) {
        showToast('File originale non trovato nello storage', 'error');
        return;
      }
      const path = `${companyId}/imports/bank/${match.name}`;
      await downloadFile('bank-statements', path, ec.filename || match.name);
    } catch (err: unknown) {
      showToast('Errore ricerca file: ' + (err instanceof Error ? err.message : ''), 'error');
    }
  }

  // ─── DATI DERIVATI ─────────────────────────────────────────

  // ─── ARCHIVIO EC: anni disponibili, filtro e raggruppamento per fonte ───
  const ecAvailableYears = useMemo(() => {
    const ys = new Set<number>();
    for (const ec of ecFiles) if (ec.period_year) ys.add(Number(ec.period_year));
    return Array.from(ys).sort((a, b) => b - a);
  }, [ecFiles]);

  const ecFilteredGroups = useMemo(() => {
    const q = ecSearch.trim().toLowerCase();
    const rows = ecFiles.filter(ec => {
      if (ecKind !== 'all' && (ec.doc_kind || 'conto_corrente') !== ecKind) return false;
      if (ecYear !== 'all' && Number(ec.period_year) !== ecYear) return false;
      if (q) {
        const hay = `${ec.source_label || ''} ${ec.filename || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // raggruppa per fonte (source_label), fallback al nome banca o "Senza fonte"
    const map = new Map<string, { label: string; kind: string; items: EcFileRow[] }>();
    for (const ec of rows) {
      const label = ec.source_label || ec.bank_accounts?.bank_name || 'Senza fonte';
      const key = label;
      if (!map.has(key)) map.set(key, { label, kind: ec.doc_kind || 'conto_corrente', items: [] });
      map.get(key)!.items.push(ec);
    }
    const groups = Array.from(map.values());
    // ordina: conti prima delle carte, poi alfabetico per fonte
    groups.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'conto_corrente' ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
    // dentro ogni gruppo: periodo desc, poi nome
    for (const g of groups) {
      g.items.sort((a, b) => {
        const pa = (Number(a.period_year) || 0) * 100 + (Number(a.period_month) || 0);
        const pb = (Number(b.period_year) || 0) * 100 + (Number(b.period_month) || 0);
        if (pa !== pb) return pb - pa;
        return (a.filename || '').localeCompare(b.filename || '');
      });
    }
    return groups;
  }, [ecFiles, ecSearch, ecKind, ecYear]);

  async function downloadFile(bucket: string, path: string, fileName?: string) {
    try {
      const { data: blob, error } = await supabase.storage.from(bucket).download(path);
      if (error) throw error;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || 'download';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Download completato');
    } catch (err: unknown) {
      showToast('Errore download: ' + (err instanceof Error ? err.message : ''), 'error');
    }
  }

  // ─── RENDER ────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* KPI — qui si guardano solo gli estratti conto: fatture e bilanci
          stanno nella scheda «Archivio» insieme a tutto il resto. */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <KpiCard label="Estratti conto" value={ecFiles.filter(e => (e.doc_kind || 'conto_corrente') === 'conto_corrente').length} icon={Database} color="emerald" sub="file archiviati" />
        <KpiCard label="Carte" value={ecFiles.filter(e => e.doc_kind === 'carta').length} icon={Receipt} color="blue" sub="estratti carta" />
        <KpiCard label="Totale file bancari" value={ecFiles.length} icon={FolderOpen} color="slate" sub="consultabili qui" />
      </div>

      {loading && (
        <div className="text-center py-8">
          <RefreshCw className="w-6 h-6 animate-spin text-blue-600 mx-auto mb-2" />
          <p className="text-sm text-slate-500">Caricamento documenti...</p>
        </div>
      )}

      {/* Fatture e bilanci vivono nella scheda «Archivio», che li mostra insieme
          a tutti gli altri documenti. Qui restano gli estratti conto, perché
          hanno azioni proprie: archiviazione del file e anteprima dei movimenti. */}

      {/* ═══════════ SEZIONE ESTRATTI CONTO ═══════════ */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          onClick={() => toggleSection('ec')}
          className="w-full px-5 py-4 border-b border-slate-100 flex items-center gap-2 hover:bg-slate-50 text-left transition"
          title={sectionOpen.ec ? 'Chiudi sezione' : 'Apri sezione'}
        >
          {sectionOpen.ec ? <ChevronDown size={18} className="text-slate-400" /> : <ChevronRight size={18} className="text-slate-400" />}
          <div className="p-2 bg-emerald-50 rounded-lg">
            <Database size={18} className="text-emerald-600" />
          </div>
          <div>
            <h2 className="font-semibold text-slate-900">Estratti Conto Bancari</h2>
            <p className="text-xs text-slate-500">{ecFiles.length} documenti · {ecFilteredGroups.length} fonti</p>
          </div>
        </button>
        {sectionOpen.ec && (
        <div>
          {/* L'estratto conto si carica solo in Banche → Documenti banca, che lo archivia E lo applica
              (saldi e causali). Qui c'era un secondo caricamento che archiviava senza applicare: chi lo
              usava credeva di aver dato l'estratto al gestionale (revisione del 03/12/2026). */}
          <div className="px-5 py-3 bg-slate-50/60 border-b border-slate-100">
            <p className="text-xs text-slate-600">
              Qui si consultano gli estratti già caricati. Un estratto nuovo si carica in <a href="/banche?tab=documenti" className="text-blue-700 underline font-medium">Banche → Documenti banca</a>, che lo archiva e applica saldi e causali.
            </p>
          </div>

          {ecFiles.length === 0 ? (
            <div className="text-center py-10">
              <Database size={28} className="text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">Nessun estratto conto</p>
              <p className="text-xs text-slate-400">Gli estratti si caricano in Banche → Documenti banca</p>
            </div>
          ) : (
          <>
            {/* Barra filtri/ricerca */}
            <div className="px-5 py-3 flex flex-wrap items-center gap-2 border-b border-slate-100">
              <div className="relative flex-1 min-w-[180px]">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={ecSearch}
                  onChange={e => setEcSearch(e.target.value)}
                  placeholder="Cerca per fonte o nome file…"
                  className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-emerald-200 focus:border-emerald-400"
                />
              </div>
              <select value={ecKind} onChange={e => setEcKind(e.target.value as typeof ecKind)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm text-slate-700">
                <option value="all">Tutti i tipi</option>
                <option value="conto_corrente">Conti correnti</option>
                <option value="carta">Carte</option>
              </select>
              <select value={String(ecYear)} onChange={e => setEcYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm text-slate-700">
                <option value="all">Tutti gli anni</option>
                {ecAvailableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              {(ecSearch || ecKind !== 'all' || ecYear !== 'all') && (
                <button onClick={() => { setEcSearch(''); setEcKind('all'); setEcYear('all'); }}
                  className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1">
                  <X size={12} /> Azzera
                </button>
              )}
            </div>

            {/* Gruppi per fonte (conto/carta) */}
            {ecFilteredGroups.length === 0 ? (
              <div className="text-center py-10 text-sm text-slate-500">Nessun documento con questi filtri.</div>
            ) : ecFilteredGroups.map(group => {
              const collapsed = ecCollapsed.has(group.label);
              const isCard = group.kind === 'carta';
              return (
                <div key={group.label} className="border-b border-slate-100 last:border-b-0">
                  <button
                    onClick={() => setEcCollapsed(prev => { const n = new Set(prev); n.has(group.label) ? n.delete(group.label) : n.add(group.label); return n; })}
                    className="w-full px-5 py-2.5 flex items-center gap-2 hover:bg-slate-50 text-left"
                  >
                    {collapsed ? <ChevronRight size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${isCard ? 'bg-violet-50 text-violet-700' : 'bg-emerald-50 text-emerald-700'}`}>
                      {isCard ? 'Carta' : 'Conto'}
                    </span>
                    <span className="font-medium text-slate-800 text-sm">{group.label}</span>
                    <span className="text-xs text-slate-400">· {group.items.length}</span>
                  </button>
                  {!collapsed && (
                    <div className="divide-y divide-slate-50">
                      {group.items.map(ec => {
                        const per = ec.period_month != null ? `${MONTH_FULL[Number(ec.period_month) - 1]} ${ec.period_year ?? ''}`.trim()
                          : (ec.period_year ? String(ec.period_year) : (ec.filename?.split('/').pop() || 'documento'));
                        const ft = String(ec.file_type || '').toUpperCase();
                        return (
                          <div key={ec.id} className="pl-12 pr-5 py-2 flex items-center gap-3 hover:bg-slate-50">
                            <FileText size={15} className={isCard ? 'text-violet-500 shrink-0' : 'text-emerald-600 shrink-0'} />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm text-slate-800 font-medium">{per}</div>
                              <Tooltip content={ec.filename ?? ''}>
                                <div className="text-[11px] text-slate-400 truncate">{ec.filename?.split('/').pop()}</div>
                              </Tooltip>
                            </div>
                            {ft && <span className="text-[10px] font-semibold text-slate-400 shrink-0">{ft}</span>}
                            <div className="flex items-center gap-1 shrink-0">
                              {!isCard && (
                                <button onClick={() => openEcPreview(ec)}
                                  className="px-2 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-semibold hover:bg-emerald-100 border border-emerald-200 inline-flex items-center gap-1"
                                  title="Vedi i movimenti a sistema per questo conto">
                                  <Eye size={12} /> Anteprima
                                </button>
                              )}
                              <button onClick={() => downloadEcFile(ec)}
                                className="px-2 py-1 bg-white text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 border border-slate-200 inline-flex items-center gap-1"
                                title="Scarica il file originale">
                                <Download size={12} /> Scarica
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </>
          )}
        </div>
        )}
      </section>

      {/* ═══════════ EC PREVIEW MODAL ═══════════ */}
      <Modal
        open={!!ecPreview}
        onClose={() => setEcPreview(null)}
        bare
        ariaLabel="Anteprima estratto conto"
        containerClassName="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4"
        panelClassName="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90dvh] flex flex-col overflow-hidden"
      >
        {ecPreview && (
          <>
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-50 rounded-lg">
                  <Database size={18} className="text-emerald-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 text-sm">{ecPreview.ec?.filename || 'Estratto Conto'}</h3>
                  <p className="text-xs text-slate-500">
                    {ecPreview.ec?.bank_accounts?.bank_name || 'Banca'}
                    {ecPreview.ec?.transaction_count != null && ` · ${ecPreview.ec.transaction_count.toLocaleString('de-DE')} movimenti`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => downloadEcFile(ecPreview.ec)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white rounded-lg hover:bg-slate-50 border border-slate-200 flex items-center gap-1"
                >
                  <Download size={13} /> Scarica file
                </button>
                <button onClick={() => setEcPreview(null)} className="p-1.5 hover:bg-slate-100 rounded-lg" title="Chiudi">
                  <X size={18} className="text-slate-500" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto">
              {ecPreview.loading ? (
                <div className="text-center py-16">
                  <RefreshCw className="w-8 h-8 animate-spin text-emerald-600 mx-auto mb-3" />
                  <p className="text-sm text-slate-500">Caricamento movimenti...</p>
                </div>
              ) : ecPreview.rows.length === 0 ? (
                <div className="text-center py-16">
                  <FileWarning className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-slate-500">Nessun movimento trovato per questa banca</p>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="px-4 py-2 text-left text-[11px] font-semibold text-slate-600 uppercase">Data</th>
                      <th className="px-4 py-2 text-left text-[11px] font-semibold text-slate-600 uppercase">Descrizione</th>
                      <th className="px-4 py-2 text-right text-[11px] font-semibold text-slate-600 uppercase">Importo</th>
                      <th className="px-4 py-2 text-right text-[11px] font-semibold text-slate-600 uppercase">Saldo</th>
                      <th className="px-4 py-2 text-center text-[11px] font-semibold text-slate-600 uppercase">Stato</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ecPreview.rows.map(tx => (
                      <tr key={tx.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2 text-slate-600 whitespace-nowrap">{formatDate(tx.transaction_date)}</td>
                        <Tooltip content={tx.description ?? ''}><td className="px-4 py-2 text-slate-700 truncate max-w-md">{tx.description || '—'}</td></Tooltip>
                        <td className={`px-4 py-2 text-right font-medium whitespace-nowrap ${(tx.amount ?? 0) < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                          {tx.amount != null ? formatCurrency(tx.amount) : '—'}
                        </td>
                        <td className="px-4 py-2 text-right text-slate-500 whitespace-nowrap">
                          {tx.running_balance != null ? formatCurrency(tx.running_balance) : '—'}
                        </td>
                        <td className="px-4 py-2 text-center">
                          {tx.is_reconciled ? (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700">riconciliato</span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">aperto</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50 text-xs text-slate-500 flex items-center justify-between shrink-0">
              <span>Mostrati {ecPreview.rows.length} movimenti{Number(ecPreview.ec?.transaction_count || 0) > ecPreview.rows.length ? ` di ${ecPreview.ec.transaction_count}` : ''}</span>
              {ecPreview.ec?.bank_account_id && (
                <button
                  onClick={() => { setEcPreview(null); navigate(`/banche?tab=movimenti&account=${ecPreview.ec.bank_account_id}`); }}
                  className="text-emerald-700 hover:underline flex items-center gap-1"
                >
                  Apri tutti in Movimenti <ExternalLink size={11} />
                </button>
              )}
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// KPI Card
// ═══════════════════════════════════════════════════════════════
function KpiCard({ label, value, icon: Icon, color, sub }: { label: string; value: string | number; icon: React.ElementType; color: string; sub?: string }) {
  const colorMap: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600 border-blue-200',
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    slate: 'bg-slate-50 text-slate-600 border-slate-200',
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
      <div className={`inline-flex p-2 rounded-lg mb-2 border ${colorMap[color] || colorMap.slate}`}>
        <Icon size={16} />
      </div>
      <div className="text-xs text-slate-500 uppercase font-semibold">{label}</div>
      <div className="text-2xl font-bold text-slate-900 mt-0.5">{value}</div>
      {sub && <div className="text-[11px] text-slate-400 mt-0.5">{sub}</div>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// TAB CONSERVAZIONE SOSTITUTIVA (invariato)
// ═══════════════════════════════════════════════════════════════

// TODO: tighten type
function ConservazioneTab({ docs, stats, loading, errore, onRiprova, filter, setFilter, search, setSearch, getRetentionStatus, daysUntilExpiry, updateStatus }: { docs: any[]; stats: any; loading: boolean; errore: string | null; onRiprova: () => void; filter: string; setFilter: (v: string) => void; search: string; setSearch: (v: string) => void; getRetentionStatus: (d: any) => string; daysUntilExpiry: (d: any) => number | null; updateStatus: (id: string, source: string, status: string) => void }) {
  // Righe disegnate: le altre si aprono con «Mostra altri».
  const [quante, setQuante] = useState(500);
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck size={14} className="text-blue-500" />
            <span className="text-xs font-semibold text-slate-500 uppercase">Totale</span>
          </div>
          <div className="text-xl font-bold text-slate-900">{stats.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-3 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Lock size={14} className="text-emerald-500" />
            <span className="text-xs font-semibold text-emerald-600 uppercase">Da conservare</span>
          </div>
          <div className="text-xl font-bold text-emerald-700">{stats.active}</div>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-3 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={14} className="text-amber-500" />
            <span className="text-xs font-semibold text-amber-600 uppercase">In scadenza</span>
          </div>
          <div className="text-xl font-bold text-amber-700">{stats.expiring}</div>
          <div className="text-[10px] text-amber-500">prossimi 6 mesi</div>
        </div>
        <div className="bg-white rounded-xl border border-red-200 p-3 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Unlock size={14} className="text-red-500" />
            <span className="text-xs font-semibold text-red-600 uppercase">Scaduti</span>
          </div>
          <div className="text-xl font-bold text-red-700">{stats.expired}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Receipt size={14} className="text-violet-500" />
            <span className="text-xs font-semibold text-slate-500 uppercase">Fatture</span>
          </div>
          <div className="text-xl font-bold text-slate-900">{stats.invoices}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <FileText size={14} className="text-slate-400" />
            <span className="text-xs font-semibold text-slate-500 uppercase">Documenti</span>
          </div>
          <div className="text-xl font-bold text-slate-900">{stats.documents}</div>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck size={20} className="text-blue-600 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-blue-900">Scadenze di conservazione</p>
          <p className="text-xs text-blue-700 mt-1">
            I documenti fiscali (fatture elettroniche, corrispettivi, registri IVA) devono essere conservati per 10 anni (art. 2220 del Codice Civile).
            Qui trovi le fatture ricevute con la fine dei 10 anni, indicativa perché contata dalla data della fattura. La conservazione a norma non
            la fa il gestionale: va attivata sul servizio dell'Agenzia delle Entrate o affidata a un conservatore.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cerca per numero fattura o fornitore..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-8 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" title="Cancella ricerca">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="flex gap-1 bg-slate-100 rounded-lg p-0.5">
            {[
              { key: 'all', label: 'Tutti' },
              { key: 'active', label: 'Da conservare' },
              { key: 'expiring', label: 'In scadenza' },
              { key: 'expired', label: 'Scaduti' },
            ].map(t => (
              <button
                key={t.key}
                onClick={() => setFilter(t.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${filter === t.key ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-400 ml-auto">{docs.length} risultati</span>
        </div>
      </div>

      {loading && (
        <div className="text-center py-12">
          <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
          <p className="text-sm text-slate-500">Caricamento dati conservazione...</p>
        </div>
      )}

      {!loading && errore && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-wrap items-center gap-3 text-sm text-red-800">
          <AlertCircle size={18} className="shrink-0" />
          <span className="flex-1 min-w-[200px]">Impossibile leggere i documenti: {errore}</span>
          <button onClick={onRiprova} className="px-3 py-1.5 rounded-lg border border-red-300 bg-white text-xs font-medium hover:bg-red-100">Riprova</button>
        </div>
      )}

      {!loading && !errore && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {docs.length === 0 ? (
            <div className="text-center py-16">
              <ShieldCheck className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <p className="text-slate-500 font-medium">Nessun documento con questi filtri</p>
            </div>
          ) : (
            <div className="overflow-x-auto scroll-shadow-x">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Documento</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Tipo</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Data doc.</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Importo</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Fine cons.</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">Stato</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {docs.slice(0, quante).map(doc => {
                    const status = getRetentionStatus(doc);
                    const days = daysUntilExpiry(doc);
                    const isInvoice = doc._source === 'invoice';
                    const name = isInvoice ? (doc.invoice_number || 'Fattura') : (doc.description || doc.file_name || 'Documento');
                    return (
                      <tr key={doc._source + '-' + doc.id} className="hover:bg-slate-50/60 group">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={'p-2 rounded-lg shrink-0 ' + (isInvoice ? 'bg-violet-50' : 'bg-slate-50')}>
                              {isInvoice ? <Receipt size={16} className="text-violet-500" /> : <FileText size={16} className="text-slate-500" />}
                            </div>
                            <div className="min-w-0">
                              <Tooltip content={name}><div className="text-sm font-medium text-slate-800 truncate max-w-xs">{name}</div></Tooltip>
                              {isInvoice && (
                                <Tooltip content={doc.supplier_name ?? ''}>
                                  <div className="text-xs text-slate-400 truncate max-w-xs">{doc.supplier_name}</div>
                                </Tooltip>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${isInvoice ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-600'}`}>
                            {isInvoice ? tipoFattura(doc.tipo_documento) : 'Documento'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600">{formatDate(doc.invoice_date || doc.created_at)}</td>
                        <td className="px-4 py-3 text-sm font-medium text-slate-800">{formatCurrency(doc.gross_amount)}</td>
                        <td className="px-4 py-3 text-sm text-slate-600">{formatDate(fineConservazione(doc))}</td>
                        <td className="px-4 py-3">
                          {status === 'active' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Lock size={10} /> Da conservare
                            </span>
                          )}
                          {status === 'expiring' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                              <AlertTriangle size={10} /> Scade tra {days}gg
                            </span>
                          )}
                          {status === 'archived' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-50 text-slate-600 border border-slate-200">
                              Archiviato
                            </span>
                          )}
                          {status === 'expired' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                              <Unlock size={10} /> Scaduto
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition">
                            {status === 'expired' && (
                              <button
                                onClick={() => updateStatus(doc.id, doc._source, 'archived')}
                                className="px-2 py-1 rounded-lg text-xs font-medium bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200"
                              >
                                Archivia
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {docs.length > quante && (
                <div className="px-4 py-2 text-xs text-slate-500 bg-slate-50 border-t border-slate-100 flex items-center gap-3">
                  <span>Mostrati {quante} documenti su {docs.length}.</span>
                  <button onClick={() => setQuante(q => q + 500)} className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-blue-600 hover:bg-blue-50">
                    Mostra altri {Math.min(500, docs.length - quante)}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
