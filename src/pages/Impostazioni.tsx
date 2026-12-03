import { useAvvisoModifiche } from '../hooks/useAvvisoModifiche'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Settings, Users, Tag, Building2, Shield, Plus, Trash2, Pencil, Save, X,
  ChevronDown, ChevronUp, Check, AlertCircle, Search, Copy, Eye, EyeOff, Loader,
  CornerDownRight, Lock, ShieldCheck, FileText, RefreshCw, Zap, Send, Mail, KeyRound,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { BUDGET_VAT_RATE } from '../lib/cashClosings'
import { useAuth } from '../hooks/useAuth'
import { useCompanyLabels } from '../hooks/useCompanyLabels'
import { useOutlets, isSellingOutlet } from '../hooks/useOutlets'
import { getCurrentTenant } from '../lib/tenants'
import { slugCostCenter } from '../lib/costCenterKey'
import { usePeriod } from '../hooks/usePeriod'
import { buildProiezione, rollupByAccount, totalFor, SEDE_CENTER, type AmountsByCenter, type BudgetEntryLite, type BudgetConfrontoLite } from '../lib/costByCenter'
import PageHeader from '../components/PageHeader'
import CaricaVisura, { type OutletConNote } from '../components/CaricaVisura'
import type { SchedaAzienda } from '../lib/visura'
import type { Database } from '../types/database'
import { useConferma } from '../components/ui/Conferma'

// Role-based permissions
const ROLE_PERMISSIONS: Record<string, string[]> = {
  super_advisor: ['company', 'users', 'costs', 'centri', 'sdi', 'report'],
  ceo: ['company', 'users', 'costs', 'centri', 'sdi'],
  cfo: ['company', 'costs', 'centri', 'sdi'],
  coo: ['company', 'costs', 'centri'],
  contabile: ['costs', 'centri', 'report'],
  operatore_cassa: [],
  responsabile: [],
}

// Toast helper (shared via props)
function ToastBar({ toast }: { toast: { type: string; msg: string } | null }) {
  if (!toast) return null
  return (
    <div className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all ${
      toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-green-600 text-white'
    }`}>
      {toast.type === 'error' ? <AlertCircle size={16} /> : <ShieldCheck size={16} />}
      {toast.msg}
    </div>
  )
}

// ========================
// UI CONSTANTS
// ========================
const ROLE_OPTIONS = [
  { value: 'super_advisor', label: 'Super Advisor', color: 'bg-purple-100 text-purple-700' },
  { value: 'ceo', label: 'CEO', color: 'bg-blue-100 text-blue-700' },
  { value: 'cfo', label: 'CFO', color: 'bg-emerald-100 text-emerald-700' },
  { value: 'coo', label: 'COO', color: 'bg-amber-100 text-amber-700' },
  { value: 'contabile', label: 'Contabile', color: 'bg-slate-100 text-slate-700' },
  // Account di negozio: un login per outlet, condiviso dal personale, che vede
  // solo la Chiusura cassa del proprio punto vendita (RLS, migrazioni 172-173).
  { value: 'operatore_cassa', label: 'Operatore cassa (negozio)', color: 'bg-sky-100 text-sky-700' },
  { value: 'viewer', label: 'Sola lettura', color: 'bg-stone-100 text-stone-700' },
  // Responsabile di negozio o area manager: vede solo la pagina «Presenze e
  // ferie» dei negozi spuntati in Dipendenti → Presenze → «Chi conferma» (378).
  { value: 'responsabile', label: 'Referente (presenze e ferie dei suoi negozi)', color: 'bg-rose-100 text-rose-700' },
]

// Macro gruppi del piano dei conti: i valori sono quelli salvati in
// chart_of_accounts.macro_group (uguali sui 3 tenant), le etichette sono per l'utente.
const MACRO_GROUPS: { value: string; label: string }[] = [
  { value: 'ricavi', label: 'Ricavi' },
  { value: 'costi_produzione', label: 'Acquisti e costi di produzione' },
  { value: 'servizi', label: 'Servizi' },
  { value: 'godimento_beni_terzi', label: 'Godimento beni di terzi' },
  { value: 'personale', label: 'Personale' },
  { value: 'ammortamenti', label: 'Ammortamenti' },
  { value: 'variazione_rimanenze', label: 'Variazione rimanenze' },
  { value: 'oneri_diversi', label: 'Oneri diversi di gestione' },
  { value: 'finanziarie', label: 'Proventi e oneri finanziari' },
  { value: 'straordinari', label: 'Proventi e oneri straordinari' },
]

function macroGroupLabel(value: string): string {
  const g = MACRO_GROUPS.find(m => m.value === value)
  if (g) return g.label
  const s = (value || 'Senza gruppo').replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// ========================
// HELPER FUNCTIONS
// ========================
function fmt(n: number | null | undefined | string) {
  if (n == null || n === '') return '—'
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(Number(n))
}

interface CostCenterLite { id?: string; code: string; label: string }

function getCentroLabel(id: string, costCenters: CostCenterLite[]) {
  const c = costCenters?.find(x => x.code === id)
  return c ? c.label : id
}

function getCentroColor(id: string) {
  const colors: Record<string, string> = {
    'all': 'bg-slate-600',
    'sede_magazzino': 'bg-amber-600',
    'valdichiana': 'bg-blue-600',
    'barberino': 'bg-emerald-600',
    'palmanova': 'bg-sky-600',
    'franciacorta': 'bg-rose-600',
    'brugnato': 'bg-orange-600',
    'valmontone': 'bg-purple-600',
    'torino': 'bg-indigo-600',
  }
  return colors[id] || 'bg-slate-500'
}

// ==========================================
// SEZIONE AZIENDA
// ==========================================
interface SectionProps {
  showToast: (msg: string, type?: string) => void
  companyId: string | undefined
}

interface SocioForm { nome: string; ruolo: string; quota: string; codice_fiscale?: string | null }
interface CompanyForm extends Omit<SchedaAzienda, 'soci'> {
  id?: string
  note?: string | null
  soci?: SocioForm[] | null
  [key: string]: unknown
}

// Campi della scheda, nell'ordine in cui si vedono. La P.IVA è a parte: non si
// modifica da qui quando l'azienda ha già la sua (è quella registrata in A-Cube).
const CAMPI_AZIENDA: [string, string][] = [
  ['ragione_sociale', 'Ragione sociale'],
  ['forma_giuridica', 'Forma giuridica'],
  ['partita_iva', 'P.IVA'],
  ['codice_fiscale', 'Codice fiscale'],
  ['rea', 'REA'],
  ['sede_legale', 'Sede legale'],
  ['pec', 'PEC'],
  ['codice_sdi', 'Codice SDI'],
  ['capitale_sociale', 'Capitale sociale'],
  ['data_costituzione', 'Data di costituzione'],
  ['ateco', 'ATECO'],
  ['amministratore', 'Amministratore'],
  ['amministratore_codice_fiscale', 'CF amministratore'],
]

// Chi modifica la scheda e carica la visura: il super_advisor, l'unico che
// scrive sia company_settings sia le sedi dei negozi (policy outlets_update).
// Il contabile scrive company_settings ma questa sezione non la vede.
const RUOLI_SCHEDA = ['super_advisor']

function CompanySection({ showToast, companyId: COMPANY_ID }: SectionProps) {
  const { profile } = useAuth()
  const puoModificare = RUOLI_SCHEDA.includes(profile?.role || '')
  const [company, setCompany] = useState<CompanyForm | null>(null)
  const [azienda, setAzienda] = useState<{ partitaIva: string | null; nome: string | null }>({ partitaIva: null, nome: null })
  const [sedi, setSedi] = useState<OutletConNote[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState<CompanyForm>({})
  const [editingSoci, setEditingSoci] = useState(false)
  const [sociForm, setSociForm] = useState<SocioForm[]>([])
  const [savingSoci, setSavingSoci] = useState(false)
  // showToast cambia a ogni render del genitore: tenuto in un ref, così il
  // caricamento non riparte ogni volta che compare un messaggio.
  const toastRef = useRef(showToast)
  toastRef.current = showToast

  const loadCompany = useCallback(async () => {
    if (!COMPANY_ID) { setLoading(false); return }
    try {
      // company_settings ha un suo id: la riga dell'azienda si trova per company_id.
      // (Fino al 24/11/2026 si cercava per id e la scheda non si apriva mai.)
      const [cs, co, ou] = await Promise.all([
        supabase.from('company_settings').select('*').eq('company_id', COMPANY_ID).maybeSingle(),
        supabase.from('companies').select('name, vat_number').eq('id', COMPANY_ID).maybeSingle(),
        supabase.from('outlets').select('*').eq('company_id', COMPANY_ID).order('name'),
      ])
      if (cs.error) throw cs.error
      const riga = (cs.data as unknown as CompanyForm | null) || null
      setCompany(riga)
      setFormData(riga || {})
      const c = co.data as { name?: string | null; vat_number?: string | null } | null
      setAzienda({ partitaIva: c?.vat_number ?? null, nome: c?.name ?? null })
      // `rea` arriva con la migration 460: dove non c'è resta vuoto, senza errori.
      setSedi(((ou.data || []) as unknown as Record<string, unknown>[]).map((o) => ({
        id: String(o.id), code: (o.code as string) ?? null, name: (o.name as string) ?? null,
        city: (o.city as string) ?? null, address: (o.address as string) ?? null, cap: (o.cap as string) ?? null,
        province: (o.province as string) ?? null, rea: (o.rea as string) ?? null,
        opening_date: (o.opening_date as string) ?? null, is_active: (o.is_active as boolean) ?? true,
        notes: (o.notes as string) ?? null,
      })))
    } catch {
      toastRef.current?.('Errore caricamento dati azienda', 'error')
    } finally {
      setLoading(false)
    }
  }, [COMPANY_ID])

  useEffect(() => { void loadCompany() }, [loadCompany])

  // La P.IVA si modifica solo se l'azienda non ne ha ancora una registrata.
  const pivaBloccata = !!azienda.partitaIva
  // Colonne della migration 460: dove mancano (Made) niente provenienza e niente visura.
  const haProvenienza = !!company && 'campi_da_visura' in company

  const handleSave = async () => {
    const piva = String(formData.partita_iva ?? '').replace(/\s/g, '')
    const cf = String(formData.codice_fiscale ?? '').trim()
    const pec = String(formData.pec ?? '').trim()
    if (piva && !/^\d{11}$/.test(piva)) { showToast?.('La P.IVA deve avere 11 cifre', 'error'); return }
    if (piva && azienda.partitaIva && piva !== azienda.partitaIva.replace(/\D/g, '')) {
      showToast?.(`La P.IVA di questa azienda è ${azienda.partitaIva}: ${piva} è di un'altra società`, 'error'); return
    }
    if (cf && cf.length < 11) { showToast?.('Codice fiscale non valido', 'error'); return }
    if (pec && !pec.includes('@')) { showToast?.('PEC non valida', 'error'); return }
    if (!COMPANY_ID) { showToast?.('ID azienda mancante', 'error'); return }

    // Si salvano solo i campi cambiati; un campo cambiato a mano non è più «dalla visura».
    const patch: Record<string, unknown> = {}
    for (const [campo] of CAMPI_AZIENDA) {
      if (campo === 'partita_iva' && pivaBloccata) continue
      const nuovo = String(formData[campo] ?? '').trim()
      const prima = String(company?.[campo] ?? '').trim()
      if (nuovo !== prima) patch[campo] = nuovo || null
    }
    if (String(formData.note ?? '') !== String(company?.note ?? '')) patch.note = formData.note || null
    if (!Object.keys(patch).length) { setEditing(false); return }
    // La provenienza si scrive solo dove la colonna c'è (migration 460: non su
    // Made, che riceve lo stesso frontend) e solo se cambia davvero.
    if (haProvenienza) {
      const provenienza = { ...(company?.campi_da_visura || {}) }
      const prima = Object.keys(provenienza).length
      for (const k of Object.keys(patch)) delete provenienza[k]
      if (Object.keys(provenienza).length !== prima) patch.campi_da_visura = provenienza
    }

    try {
      setSaving(true)
      const q = company?.id
        ? supabase.from('company_settings').update(patch as never).eq('id', company.id).select('id').maybeSingle()
        : supabase.from('company_settings').insert({ ...patch, company_id: COMPANY_ID } as never).select('id').single()
      const { data, error } = await q
      if (error) throw error
      if (!data) throw new Error('Il tuo ruolo non può modificare i dati azienda')
      setEditing(false)
      showToast?.('Dati azienda aggiornati')
      await loadCompany()
    } catch (e) {
      showToast?.((e as Error)?.message || 'Errore salvataggio dati azienda', 'error')
    } finally {
      setSaving(false)
    }
  }

  // Soci CRUD
  const startEditSoci = () => {
    setSociForm(JSON.parse(JSON.stringify(company?.soci || [])))
    setEditingSoci(true)
  }
  const addSocio = () => {
    setSociForm(prev => [...prev, { nome: '', ruolo: '', quota: '', codice_fiscale: '' }])
  }
  const removeSocio = (idx: number) => {
    setSociForm(prev => prev.filter((_, i) => i !== idx))
  }
  const updateSocio = <K extends keyof SocioForm>(idx: number, field: K, value: SocioForm[K]) => {
    setSociForm(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s))
  }
  const saveSoci = async () => {
    const totalQuota = sociForm.reduce((s, soc) => s + (parseFloat(String(soc.quota).replace(',', '.')) || 0), 0)
    if (totalQuota > 100) {
      showToast?.(`Le quote superano il 100% (${totalQuota}%)`, 'error'); return
    }
    if (sociForm.some(s => !s.nome || !s.nome.trim())) {
      showToast?.('Tutti i soci devono avere un nome', 'error'); return
    }
    if (!company?.id) { showToast?.('Salva prima i dati azienda', 'error'); return }
    try {
      setSavingSoci(true)
      const riga: Record<string, unknown> = { soci: sociForm }
      if (haProvenienza && company.campi_da_visura?.soci) {
        const provenienza = { ...company.campi_da_visura }
        delete provenienza.soci
        riga.campi_da_visura = provenienza
      }
      const { data, error } = await supabase
        .from('company_settings')
        .update(riga as never)
        .eq('id', company.id)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Il tuo ruolo non può modificare i soci')
      setEditingSoci(false)
      showToast?.('Compagine societaria aggiornata')
      await loadCompany()
    } catch (e) {
      showToast?.((e as Error)?.message || 'Errore salvataggio soci', 'error')
    } finally {
      setSavingSoci(false)
    }
  }

  if (loading) return <div className="px-5 py-4 text-center text-slate-500">Caricamento...</div>

  const d = company || {}
  const daVisura = (company?.campi_da_visura || {}) as Record<string, string>
  const dataIt = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '')
  const sediAttive = sedi.filter((s) => s.is_active !== false)

  return (
    <div className="px-5 py-4 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          {company?.visura_estratta_il
            ? <>Dati dalla visura camerale estratta il <strong>{dataIt(company.visura_estratta_il)}</strong>. I campi segnati «visura» li ha scritti il sistema.</>
            : 'Nessuna visura caricata: i dati sono quelli scritti a mano.'}
        </div>
        {puoModificare && !editing && (
          <button onClick={() => { setFormData(company || {}); setEditing(true) }}
            className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium">
            <Pencil size={12} /> Modifica dati
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-2">
        {CAMPI_AZIENDA.map(([field, label]) => {
          const bloccato = field === 'partita_iva' && pivaBloccata
          return (
            <div key={field} className="flex justify-between items-center gap-3 py-2 border-b border-slate-50">
              <span className="text-sm text-slate-500 shrink-0">{label}</span>
              {editing && !bloccato ? (
                <input
                  type="text"
                  value={String(formData[field] ?? '')}
                  onChange={(e) => setFormData(p => ({ ...p, [field]: e.target.value }))}
                  className="text-sm font-medium text-slate-900 border border-blue-200 rounded px-2 py-1 w-full max-w-xs text-right"
                />
              ) : (
                <span className="text-sm font-medium text-slate-900 text-right flex items-center gap-1.5">
                  {String(d[field] ?? '') || '—'}
                  {bloccato && editing && <span title="È la P.IVA con cui l'azienda è registrata: non si cambia da qui"><Lock size={12} className="text-slate-400" /></span>}
                  {!editing && daVisura[field] && <span className="text-[10px] font-normal text-emerald-700 bg-emerald-50 rounded px-1">visura</span>}
                </span>
              )}
            </div>
          )
        })}
      </div>

      {editing && (
        <div className="flex gap-2 pt-1">
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-40">
            {saving ? <Loader size={14} className="animate-spin" /> : <Save size={14} />} Salva
          </button>
          <button onClick={() => { setEditing(false); setFormData(company || {}) }}
            className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
            Annulla
          </button>
        </div>
      )}

      {/* Soci CRUD */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-sm font-semibold text-slate-700">
            Compagine societaria
            {daVisura.soci && <span className="ml-2 text-[10px] font-normal text-emerald-700 bg-emerald-50 rounded px-1">visura</span>}
          </h4>
          {puoModificare && !editingSoci && (
            <button onClick={startEditSoci} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium">
              <Pencil size={12} /> Modifica soci
            </button>
          )}
        </div>
        {editingSoci ? (
          <div className="space-y-3 bg-blue-50/50 border border-blue-200 rounded-xl p-4">
            {sociForm.map((s, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input value={s.nome} onChange={(e) => updateSocio(i, 'nome', e.target.value)} placeholder="Nome"
                  className="flex-1 min-w-[10rem] px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                <input value={s.codice_fiscale || ''} onChange={(e) => updateSocio(i, 'codice_fiscale', e.target.value)} placeholder="Codice fiscale"
                  className="w-36 px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                <input value={s.ruolo} onChange={(e) => updateSocio(i, 'ruolo', e.target.value)} placeholder="Ruolo"
                  className="w-32 px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                <input value={s.quota} onChange={(e) => updateSocio(i, 'quota', e.target.value)} placeholder="Quota %"
                  className="w-24 px-3 py-2 text-sm border border-slate-200 rounded-lg" />
                <button onClick={() => removeSocio(i)} title="Rimuovi socio" className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button onClick={addSocio} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium">
              <Plus size={14} /> Aggiungi socio
            </button>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setEditingSoci(false)} className="px-3 py-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">Annulla</button>
              <button onClick={saveSoci} disabled={savingSoci}
                className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-40">
                {savingSoci ? <Loader size={13} className="animate-spin" /> : <Save size={13} />} Salva
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(d.soci || []).map((s, i) => (
              <div key={i} className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">{s.nome}</div>
                  <div className="text-xs text-slate-400">{s.ruolo}{s.codice_fiscale ? ` · CF ${s.codice_fiscale}` : ''}</div>
                </div>
                <span className="text-lg font-bold text-slate-700">{s.quota}</span>
              </div>
            ))}
            {(!d.soci || d.soci.length === 0) && (
              <div className="col-span-full text-center py-4 text-sm text-slate-400">Nessun socio configurato</div>
            )}
          </div>
        )}
      </div>

      {/* Sedi: legale dalla scheda, operative dai negozi */}
      <div>
        <h4 className="text-sm font-semibold text-slate-700 mb-2">Sedi</h4>
        <div className="rounded-lg border border-slate-100 divide-y divide-slate-100 text-sm">
          <div className="px-3 py-2 flex flex-wrap justify-between gap-2">
            <span className="font-medium text-slate-800">Sede legale</span>
            <span className="text-slate-600 text-right">{String(d.sede_legale ?? '') || '—'}{d.rea ? ` · REA ${d.rea}` : ''}</span>
          </div>
          {sediAttive.map((s) => (
            <div key={s.id} className="px-3 py-2 flex flex-wrap justify-between gap-2">
              <span className="font-medium text-slate-800">{s.name || s.code}</span>
              <span className="text-slate-600 text-right">
                {[s.address, [s.cap, s.city].filter(Boolean).join(' ') + (s.province ? ` (${s.province})` : '')].filter((x) => x && x.trim()).join(', ') || '—'}
                {s.rea ? ` · REA ${s.rea}` : ''}
                {s.opening_date ? ` · aperta il ${dataIt(s.opening_date)}` : ''}
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-400 mt-1">Le sedi operative sono i negozi e la sede/magazzino: si modificano dalla pagina Outlet, oppure si aggiornano caricando la visura.</p>
      </div>

      {puoModificare && COMPANY_ID && (haProvenienza || !company) && (
        <div>
          <h4 className="text-sm font-semibold text-slate-700 mb-2">Visura camerale</h4>
          <CaricaVisura
            companyId={COMPANY_ID}
            userId={profile?.id ?? null}
            settingsId={company?.id ?? null}
            scheda={company as SchedaAzienda | null}
            azienda={azienda}
            outlets={sedi}
            onAggiornato={() => { void loadCompany() }}
          />
        </div>
      )}

      {d.note != null && d.note !== '' && (
        <div className="text-sm text-slate-500 bg-slate-50 rounded-lg p-3 flex items-start gap-2">
          <AlertCircle size={16} className="text-slate-400 mt-0.5 shrink-0" />
          {String(d.note)}
        </div>
      )}
    </div>
  )
}

// ==========================================
// SEZIONE UTENTI (CRUD)
// ==========================================

// Account di cassa: il nome mostrato e' quello del responsabile del negozio
// (Dipendenti → Organico). Gli altri utenti restano col nome del login.
type UtenteLista = { nome: string; cognome: string; ruolo: string; outlet_ids: string[] }
const titolo = (t: string) => t.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase())
const responsabileDiCassa = (u: UtenteLista, resp: Record<string, string>): string | null =>
  u.ruolo === 'operatore_cassa' && u.outlet_ids.length === 1 ? resp[u.outlet_ids[0]] ?? null : null
const nomeVisibile = (u: UtenteLista, resp: Record<string, string>): string =>
  responsabileDiCassa(u, resp) ?? `${u.nome} ${u.cognome}`.trim()
const iniziali = (nome: string): string =>
  nome.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?'

function UserSection({ showToast, companyId: COMPANY_ID }: SectionProps) {
  // conferme dentro il gestionale, non del browser (Patrizio, 26/11/2026)
  const { conferma } = useConferma()
  const labels = useCompanyLabels()
  const { outlets: tenantOutlets } = useOutlets()
  // TODO: tighten type — Supabase rows
  const [users, setUsers] = useState<any[]>([])
  // Responsabile di oggi per negozio (outlets.referente_employee_id, si sceglie in
  // Dipendenti → Organico): e' il nome dell'account di cassa del negozio.
  const [responsabili, setResponsabili] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [search, setSearch] = useState('')
  // outlet_id: per il ruolo operatore_cassa (un account per punto vendita) e'
  // l'outlet su cui l'account puo' compilare la chiusura di cassa.
  const [form, setForm] = useState({ nome: '', cognome: '', email: '', ruolo: 'operatore_cassa', is_active: true, outlet_id: '', email_cc: '' })
  // Utente a cui si sta rimandando l'email di accesso
  const [inviando, setInviando] = useState<string | null>(null)
  // Come riceve l'accesso un utente nuovo: password generata subito (mostrata
  // una volta, da comunicare) oppure email di invito per sceglierla da se'.
  const [delivery, setDelivery] = useState<'password' | 'email'>('password')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Reimposta password: conferma inline, poi la nuova password viene mostrata
  // UNA sola volta (non e' salvata in chiaro da nessuna parte).
  const [confirmPassword, setConfirmPassword] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState<{ userId: string; email: string; password: string } | null>(null)
  // Il modulo di modifica e il riquadro della password stanno in cima alla lista:
  // chi clicca matita o chiave su una riga in basso non li vedrebbe comparire.
  // Li portiamo in vista appena si aprono.
  const formRef = useRef<HTMLDivElement>(null)
  const passwordRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [showForm, editingId])
  useEffect(() => {
    if (newPassword) passwordRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [newPassword])
  const [copied, setCopied] = useState(false)
  // Mail di accesso da vedere e correggere prima dell'invio (Patrizio,
  // 30/11/2026): «link» dalla busta, «password» dopo la chiave. Il destinatario
  // e' sempre l'email dell'account; {link} lo mette il server all'invio.
  const [bozza, setBozza] = useState<{ userId: string; mode: 'link' | 'password'; to: string; cc: string[]; conCopia: boolean; subject: string; text: string } | null>(null)
  const [inviandoBozza, setInviandoBozza] = useState(false)
  const bozzaRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (bozza) bozzaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [bozza?.userId, bozza?.mode])

  useEffect(() => {
    loadUsers()
  }, [])

  // Chiamata alla funzione admin (unico punto che tocca i login reali).
  const callAdmin = async (action: string, payload: Record<string, unknown> = {}) => {
    const { data, error } = await supabase.functions.invoke('admin-manage-user', { body: { action, ...payload } })
    if (error) {
      // Estrai il messaggio applicativo se presente nel corpo della risposta
      let msg = error.message
      try { const ctx = (error as { context?: { body?: string } }).context; if (ctx?.body) { const j = JSON.parse(ctx.body); if (j?.error) msg = j.error } } catch { /* */ }
      throw new Error(msg)
    }
    if (data && (data as { error?: string }).error) throw new Error((data as { error: string }).error)
    return data
  }

  // Carica i VERI utenti (login) dell'azienda via funzione admin, mappandoli sulla
  // struttura già usata dalla lista (nome/cognome/email/ruolo/is_active).
  const loadUsers = async () => {
    try {
      setLoading(true)
      const res = await callAdmin('list') as { users?: Array<Record<string, unknown>> }
      // Outlet assegnati (user_outlet_access): mostrati come etichette e usati
      // per precompilare la modifica di un operatore di cassa.
      const { data: access } = await supabase.from('user_outlet_access').select('user_id, outlet_id')
      const accessByUser = new Map<string, string[]>()
      for (const a of access ?? []) accessByUser.set(a.user_id, [...(accessByUser.get(a.user_id) ?? []), a.outlet_id])
      const mapped = (res.users || []).map(u => ({
        id: u.id,
        nome: (u.first_name as string) || '',
        cognome: (u.last_name as string) || '',
        email: (u.email as string) || '',
        ruolo: (u.role as string) || 'operatore_cassa',
        is_active: u.active !== false,
        last_sign_in_at: u.last_sign_in_at || null,
        invited_at: u.invited_at || null,
        email_cc: (u.email_cc as string) || '',
        outlet_ids: accessByUser.get(u.id as string) ?? [],
      }))
      // Il nome dell'account di cassa e' quello del responsabile del negozio:
      // cambiando il responsabile in Organico cambia anche qui.
      const resp: Record<string, string> = {}
      const { data: negozi } = await supabase.from('outlets').select('id, referente_employee_id').not('referente_employee_id', 'is', null)
      const idsResp = (negozi ?? []).map(n => n.referente_employee_id as string)
      if (idsResp.length) {
        const { data: emp } = await supabase.from('employees').select('id, nome, cognome, first_name, last_name').in('id', idsResp)
        const nomeDi = new Map((emp ?? []).map(e => [e.id, titolo([e.nome ?? e.first_name, e.cognome ?? e.last_name].filter(Boolean).join(' '))]))
        for (const n of negozi ?? []) { const nm = nomeDi.get(n.referente_employee_id as string); if (nm) resp[n.id] = nm }
      }
      setResponsabili(resp)
      mapped.sort((a, b) => nomeVisibile(a, resp).localeCompare(nomeVisibile(b, resp)))
      setUsers(mapped)
    } catch (err) {
      showToast?.('Errore caricamento utenti: ' + (err as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }

  const resetForm = () => {
    setForm({ nome: '', cognome: '', email: '', ruolo: 'operatore_cassa', is_active: true, outlet_id: '', email_cc: '' })
    setDelivery('password')
    setShowForm(false)
    setEditingId(null)
  }

  const isCashRole = form.ruolo === 'operatore_cassa'

  // Nuovo utente: crea il login con una password generata (mostrata una volta)
  // oppure invia l'email di invito per impostarla.
  // In modifica cambiano ruolo, copia ed email di accesso (nome e cognome no).
  // Per l'operatore di cassa l'outlet e' obbligatorio: la funzione admin lo
  // scrive in user_outlet_access (can_write), da cui dipende la RLS della chiusura.
  const handleSave = async () => {
    try {
      setSaving(true)
      if (isCashRole && !form.outlet_id) { showToast?.(`Scegli ${labels.art.il} dell'account cassa`, 'error'); return }
      const outletPayload = isCashRole ? { outlet_id: form.outlet_id } : {}
      const cc = form.email_cc.trim().toLowerCase()
      if (cc && !/^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}$/i.test(cc)) { showToast?.('L\'indirizzo in copia non è valido', 'error'); return }
      if (editingId) {
        const nuovaEmail = form.email.trim().toLowerCase()
        const emailPrima = ((users.find(x => x.id === editingId)?.email as string) || '').toLowerCase()
        if (nuovaEmail !== emailPrima && !/^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}$/i.test(nuovaEmail)) { showToast?.('L\'email non è valida', 'error'); return }
        if (nuovaEmail !== emailPrima && !(await conferma({ titolo: 'Cambiare l’email di accesso?', testo: `L'utente entrerà con ${nuovaEmail} (al posto di ${emailPrima}). Controlla che l'indirizzo sia giusto: le email di accesso e di recupero andranno lì.`, ok: 'Cambia l’email' }))) return
        if (nuovaEmail !== emailPrima) await callAdmin('set_email', { user_id: editingId, email: nuovaEmail })
        await callAdmin('set_role', { user_id: editingId, role: form.ruolo, ...outletPayload })
        const prima = (users.find(x => x.id === editingId)?.email_cc as string) || ''
        if (cc !== prima) await callAdmin('set_cc', { user_id: editingId, email_cc: cc })
        showToast?.(nuovaEmail !== emailPrima ? `Utente aggiornato: ora entra con ${nuovaEmail}` : cc !== prima ? 'Ruolo e copia aggiornati' : 'Ruolo aggiornato')
      } else {
        if (!form.email.trim()) { showToast?.('Email obbligatoria', 'error'); return }
        const email = form.email.trim()
        const res = await callAdmin('invite', {
          email,
          first_name: form.nome.trim(),
          last_name: form.cognome.trim(),
          role: form.ruolo,
          delivery,
          redirectTo: `${window.location.origin}/reset-password`,
          email_cc: cc,
          ...outletPayload,
        }) as { user_id?: string; password?: string; mail?: string }
        if (delivery === 'password') {
          if (!res?.password) throw new Error('Utente creato ma nessuna password restituita: generala con la chiave')
          setNewPassword({ userId: res.user_id ?? '', email, password: res.password })
          setCopied(false)
          showToast?.(`Utente ${email} creato: comunicagli la password`)
        } else if (res?.mail === 'failed') {
          showToast?.(`Utente ${email} creato, ma l'email di invito non è partita: genera la password con l'icona della chiave`, 'error')
        } else {
          showToast?.(`Invito inviato a ${email}`)
        }
      }
      await loadUsers()
      resetForm()
    } catch (err) {
      showToast?.('Errore: ' + (err as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  // TODO: tighten type
  const handleEdit = (u: any) => {
    setForm({
      nome: u.nome,
      cognome: u.cognome,
      email: u.email,
      ruolo: u.ruolo,
      is_active: u.is_active,
      outlet_id: (u.outlet_ids as string[])[0] ?? '',
      email_cc: u.email_cc ?? '',
    })
    setEditingId(u.id)
    setShowForm(true)
  }

  // Prepara la mail di accesso proposta dal gestionale e la apre per la modifica.
  const apriBozza = async (userId: string, mode: 'link' | 'password', password?: string) => {
    try {
      setInviando(userId)
      const res = await callAdmin('draft_access', { user_id: userId, mode, redirectTo: `${window.location.origin}/reset-password` }) as
        { to: string; cc?: string[]; subject: string; text: string }
      const text = mode === 'password' && password ? res.text.split('{password}').join(password) : res.text
      // La copia parte solo se la si spunta in questa mail: riceve anche link o password.
      setBozza({ userId, mode, to: res.to, cc: res.cc ?? [], conCopia: false, subject: res.subject, text })
    } catch (err) {
      showToast?.('Testo della mail non preparato: ' + (err as Error).message, 'error')
    } finally {
      setInviando(null)
    }
  }

  // Manda la mail cosi' come e' stata corretta.
  const inviaBozza = async () => {
    if (!bozza) return
    if (bozza.mode === 'link' && !bozza.text.includes('{link}')) { showToast?.('Nel testo manca {link}: è dove il sistema mette il link per scegliere la password', 'error'); return }
    try {
      setInviandoBozza(true)
      const res = await callAdmin('send_access_custom', {
        user_id: bozza.userId, mode: bozza.mode, subject: bozza.subject, text: bozza.text, con_copia: bozza.conCopia,
        redirectTo: `${window.location.origin}/reset-password`,
      }) as { cc?: string[] }
      const copia = res?.cc?.length ? ` (in copia a ${res.cc.join(', ')})` : ''
      showToast?.(`Email mandata a ${bozza.to}${copia}`)
      setBozza(null)
    } catch (err) {
      showToast?.('Errore: ' + (err as Error).message, 'error')
    } finally {
      setInviandoBozza(false)
    }
  }

  // Rimanda l'email per scegliere la password (invito scaduto o perso), con la
  // copia all'indirizzo dell'account se c'e'. Testo standard, senza modifiche.
  const handleResendAccess = async (u: { id: string; email: string }, conCopia = true) => {
    try {
      setInviando(u.id)
      const res = await callAdmin('resend_access', { user_id: u.id, redirectTo: `${window.location.origin}/reset-password`, con_copia: conCopia }) as { cc?: string[] }
      const copia = res?.cc?.length ? ` (in copia a ${res.cc.join(', ')})` : ''
      showToast?.(`Email di accesso mandata a ${u.email}${copia}: il link vale una volta sola`)
    } catch (err) {
      showToast?.('Errore: ' + (err as Error).message, 'error')
    } finally {
      setInviando(null)
    }
  }

  // Blocca/sblocca l'accesso (login) di un utente.
  const handleToggleActive = async (id: string, active: boolean) => {
    try {
      await callAdmin('set_active', { user_id: id, active })
      await loadUsers()
      showToast?.(active ? 'Accesso riattivato' : 'Accesso bloccato')
    } catch (err) {
      showToast?.('Errore: ' + (err as Error).message, 'error')
    }
  }

  // Genera e imposta una nuova password (lato server) e la mostra una volta:
  // e' il modo per dare/rinnovare l'accesso agli account di negozio, che non
  // usano l'email di reset.
  const handleResetPassword = async (id: string, email: string) => {
    try {
      setSaving(true)
      const res = await callAdmin('set_password', { user_id: id }) as { password?: string }
      if (!res?.password) throw new Error('Nessuna password restituita')
      setNewPassword({ userId: id, email, password: res.password })
      setCopied(false)
      setConfirmPassword(null)
      showToast?.('Nuova password impostata: comunicala all\'utente o mandala con la mail qui sotto')
      await apriBozza(id, 'password', res.password)
    } catch (err) {
      showToast?.('Errore: ' + (err as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const copyPassword = async () => {
    if (!newPassword) return
    try {
      await navigator.clipboard.writeText(`Email: ${newPassword.email}\nPassword: ${newPassword.password}`)
      setCopied(true)
    } catch {
      showToast?.('Copia non riuscita: seleziona e copia a mano', 'error')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await callAdmin('delete', { user_id: id })
      await loadUsers()
      setConfirmDelete(null)
      showToast?.('Utente eliminato: accesso revocato')
    } catch (err) {
      showToast?.('Errore eliminazione: ' + (err as Error).message, 'error')
    }
  }

  const outletName = (id: string) => tenantOutlets.find(o => o.id === id)?.name ?? '—'

  const filtered = users.filter(u => {
    const q = search.toLowerCase()
    return !q || u.nome.toLowerCase().includes(q) || u.cognome.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
  })

  const getRoleStyle = (ruolo: string) => {
    const r = ROLE_OPTIONS.find(o => o.value === ruolo)
    return r ? r.color : 'bg-slate-100 text-slate-700'
  }

  const getRoleLabel = (ruolo: string) => {
    const r = ROLE_OPTIONS.find(o => o.value === ruolo)
    return r ? r.label : ruolo
  }

  if (loading) return <div className="px-5 py-4 text-center text-slate-500">Caricamento utenti...</div>

  return (
    <div className="px-5 py-4 space-y-4">
      {/* Questa sezione gestisce i LOGIN reali: invitare crea un accesso e manda
          l'email per impostare la password; bloccare/eliminare revoca l'accesso. */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-start gap-2 text-xs text-blue-800">
        <ShieldCheck size={16} className="mt-0.5 shrink-0" />
        <span>
          Qui gestisci gli <strong>accessi reali</strong> all'applicazione. <strong>Nuovo utente</strong> crea il login con una
          password generata da comunicare tu, oppure manda un'email di invito; <strong>Nuova password</strong> (icona chiave) ne genera una e te la mostra
          una sola volta, con sotto la mail già scritta da correggere e mandare, oppure da comunicare tu (es. account di negozio); <strong>Rimanda l'email</strong> (icona busta) prepara la mail con il link per scegliere la password, che vedi e correggi prima di premere «Invia», anche a chi ha l'invito scaduto, con la copia all'indirizzo «In copia» dell'account (si imposta dalla matita); dalla matita si corregge anche l'<strong>email di accesso</strong>; <strong>Blocca</strong> impedisce l'accesso
          senza eliminare nulla; <strong>Elimina</strong> revoca definitivamente il login. Le azioni valgono solo per la tua azienda.
        </span>
      </div>
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cerca utente..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <button
          onClick={() => { resetForm(); setShowForm(true) }}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition"
        >
          <Plus size={16} />
          Nuovo utente
        </button>
      </div>

      {/* Form nuovo/modifica */}
      {showForm && (
        <div ref={formRef} className="bg-blue-50/50 border border-blue-200 rounded-xl p-5 space-y-4">
          <h4 className="text-sm font-semibold text-slate-800">
            {editingId ? 'Modifica email, ruolo e copia' : 'Nuovo utente'}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nome</label>
              <input value={form.nome} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} disabled={!!editingId}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Cognome</label>
              <input value={form.cognome} onChange={e => setForm(p => ({ ...p, cognome: e.target.value }))} disabled={!!editingId}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email {editingId ? '' : '*'}</label>
              <input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500" />
              {editingId && <p className="text-[11px] text-slate-400 mt-1">Cambiandola, l'utente entra subito con il nuovo indirizzo (stessa password).</p>}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Ruolo</label>
              <select value={form.ruolo} onChange={e => setForm(p => ({ ...p, ruolo: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500">
                {ROLE_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            {isCashRole && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{labels.pointOfSale} dell'account cassa *</label>
                <select value={form.outlet_id} onChange={e => setForm(p => ({ ...p, outlet_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500">
                  <option value="">Scegli…</option>
                  {tenantOutlets.filter(isSellingOutlet).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">In copia alle sue email</label>
              <input type="email" value={form.email_cc} onChange={e => setForm(p => ({ ...p, email_cc: e.target.value }))}
                placeholder="es. l'amministrazione"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500" />
              <p className="text-[11px] text-slate-400 mt-1">Riceve una copia delle email del gestionale a questo account (accesso, password, segnalazioni), tranne la «Password dimenticata» chiesta dal login. Vuoto = nessuno.</p>
            </div>
          </div>
          {isCashRole && (
            <p className="text-xs text-slate-500">
              L'operatore di cassa entra e vede solo la <strong>Chiusura cassa</strong> del suo {labels.pointOfSale.toLowerCase()}: un accesso per negozio,
              condiviso dal personale (es. cassa.valdichiana@…). Nessun altro dato aziendale è visibile a questo ruolo.
            </p>
          )}
          {!editingId && (
            <fieldset className="space-y-1.5">
              <legend className="block text-xs font-medium text-slate-600 mb-1">Come riceve l'accesso</legend>
              <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="radio" name="delivery" checked={delivery === 'password'} onChange={() => setDelivery('password')} className="mt-1" />
                <span><strong>Password generata ora</strong>: la vedi una sola volta qui sotto e la comunichi tu all'utente. Non serve che l'email arrivi.</span>
              </label>
              <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer">
                <input type="radio" name="delivery" checked={delivery === 'email'} onChange={() => setDelivery('email')} className="mt-1" />
                <span><strong>Email di invito</strong>: l'utente riceve un link e sceglie la password da sé.</span>
              </label>
            </fieldset>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={resetForm} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
              Annulla
            </button>
            <button onClick={handleSave}
              disabled={saving || (!editingId && !form.email.trim())}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-40 transition">
              {saving ? <Loader size={14} className="animate-spin" /> : <Save size={14} />}
              {editingId ? 'Aggiorna ruolo' : delivery === 'password' ? 'Crea utente' : 'Invia invito'}
            </button>
          </div>
        </div>
      )}

      {/* Nuova password generata: mostrata una sola volta */}
      {newPassword && (
        <div ref={passwordRef} className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 text-sm text-emerald-900">
              <KeyRound size={16} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold">Password per {newPassword.email}</div>
                <div className="text-xs text-emerald-800 mt-0.5">
                  Copiala e comunicala all'utente adesso: <strong>non verrà più mostrata</strong>. Se esisteva una password precedente, non funziona più.
                </div>
              </div>
            </div>
            <button onClick={() => setNewPassword(null)} title="Chiudi" className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg">
              <X size={14} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="px-3 py-2 bg-white border border-emerald-200 rounded-lg text-base font-mono tracking-wider text-slate-900 select-all">
              {newPassword.password}
            </code>
            <button onClick={copyPassword}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-emerald-300 text-emerald-800 hover:bg-emerald-100 transition">
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copiato' : 'Copia email e password'}
            </button>
          </div>
        </div>
      )}

      {/* Mail di accesso da vedere e correggere prima dell'invio */}
      {bozza && (
        <div ref={bozzaRef} className="bg-blue-50/50 border border-blue-200 rounded-xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 text-sm text-slate-800">
              <Mail size={16} className="mt-0.5 shrink-0 text-blue-600" />
              <div>
                <div className="font-semibold">{bozza.mode === 'password' ? 'Mail con la nuova password' : 'Mail di accesso'} per {bozza.to}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Controlla e correggi il testo, poi premi «Invia». Parte solo quando lo premi.
                </div>
              </div>
            </div>
            <button onClick={() => setBozza(null)} title="Chiudi senza mandare" className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg">
              <X size={14} />
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Oggetto</label>
            <input value={bozza.subject} maxLength={200} onChange={e => setBozza(b => b && { ...b, subject: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Testo</label>
            <textarea value={bozza.text} rows={11} maxLength={8000} onChange={e => setBozza(b => b && { ...b, text: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 font-[inherit]" />
            <p className="text-[11px] text-slate-500 mt-1">
              {bozza.mode === 'link'
                ? 'Lascia {link} dove vuoi il link per scegliere la password: lo mette il sistema all\'invio, vale una volta sola e scade dopo un po\' di tempo.'
                : 'Nel testo c\'è la password appena generata: chi riceve la mail la legge in chiaro. Per i ruoli con dati riservati è meglio la busta, che manda il link.'}
            </p>
          </div>
          {bozza.cc.length > 0 && (
            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={bozza.conCopia} onChange={e => setBozza(b => b && { ...b, conCopia: e.target.checked })} className="mt-0.5" />
              <span>
                Manda una copia anche a <strong>{bozza.cc.join(', ')}</strong>
                <span className="block text-[11px] text-slate-500">
                  Riceve anche {bozza.mode === 'password' ? 'la password' : 'il link per scegliere la password'}: spunta solo se quella casella è fidata.
                </span>
              </span>
            </label>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {bozza.mode === 'link' && (
              <button onClick={async () => { const b = bozza; setBozza(null); await handleResendAccess({ id: b.userId, email: b.to }, b.conCopia) }} disabled={inviandoBozza}
                className="px-3 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition disabled:opacity-40">
                Manda il testo standard
              </button>
            )}
            <button onClick={() => setBozza(null)} disabled={inviandoBozza}
              className="px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg transition disabled:opacity-40">
              Annulla
            </button>
            <button onClick={inviaBozza} disabled={inviandoBozza || !bozza.subject.trim() || !bozza.text.trim()}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition disabled:opacity-50">
              {inviandoBozza ? <Loader size={14} className="animate-spin" /> : <Send size={14} />}
              Invia
            </button>
          </div>
        </div>
      )}

      {/* Lista utenti */}
      <div className="divide-y divide-slate-100">
        {filtered.map(u => (
          <div key={u.id} className="py-3 flex items-center justify-between group">
            <div className="flex items-center gap-3 min-w-0">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 ${u.is_active ? 'bg-blue-500' : 'bg-slate-300'}`}>
                {iniziali(nomeVisibile(u, responsabili))}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm text-slate-900">{nomeVisibile(u, responsabili)}</span>
                  {responsabileDiCassa(u, responsabili) && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 font-semibold"
                      title="Account di cassa del negozio: il nome è quello del referente, che si sceglie in Dipendenti → Organico">
                      referente del negozio
                    </span>
                  )}
                  {!u.is_active && <span className="text-[10px] text-red-500 uppercase tracking-wide font-semibold">accesso bloccato</span>}
                  {u.is_active && !u.last_sign_in_at && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold"
                      title={u.invited_at ? 'Invito inviato: non ha ancora scelto la password' : 'Non è ancora entrato nel gestionale'}>
                      {u.invited_at ? 'In attesa: invito inviato' : 'In attesa del primo accesso'}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400 truncate" title={u.email}>{u.email}</div>
                {u.email_cc && (
                  <div className="text-[11px] text-slate-400 truncate" title="Riceve una copia delle email del gestionale a questo account, tranne la «Password dimenticata»">in copia: {u.email_cc}</div>
                )}
                <div className="flex flex-wrap gap-1 mt-1">
                  {(u.outlet_ids as string[]).map((o: string) => (
                    <span key={o} className="inline-block text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                      {outletName(o)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${getRoleStyle(u.ruolo)}`}>
                {getRoleLabel(u.ruolo)}
              </span>
              <button
                onClick={() => handleToggleActive(u.id, !u.is_active)}
                title={u.is_active ? 'Blocca accesso' : 'Sblocca accesso'}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition ${
                  u.is_active
                    ? 'text-amber-700 border-amber-200 hover:bg-amber-50'
                    : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                }`}>
                {u.is_active ? 'Blocca' : 'Sblocca'}
              </button>
              {confirmPassword === u.id ? (
                <div className="flex items-center gap-1">
                  <button onClick={() => handleResetPassword(u.id, u.email)} disabled={saving} title="Conferma: genera una nuova password"
                    className="px-2 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 hover:bg-emerald-50 rounded-lg transition disabled:opacity-40">
                    {saving ? <Loader size={14} className="animate-spin" /> : 'Genera'}
                  </button>
                  <button onClick={() => setConfirmPassword(null)} title="Annulla" className="p-1.5 text-slate-400 hover:bg-slate-50 rounded-lg transition">
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <button onClick={() => { setConfirmPassword(u.id); setConfirmDelete(null) }} title="Nuova password"
                  className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition">
                  <KeyRound size={14} />
                </button>
              )}
              <button onClick={() => apriBozza(u.id, 'link')} disabled={inviando === u.id || !u.is_active}
                title={u.is_active ? `Prepara l'email per scegliere la password: la vedi e la correggi prima di mandarla${u.email_cc ? ` (in copia a ${u.email_cc})` : ''}` : 'Accesso bloccato: sbloccalo prima'}
                aria-label="Rimanda l'email di accesso"
                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition disabled:opacity-40">
                {inviando === u.id ? <Loader size={14} className="animate-spin" /> : <Mail size={14} />}
              </button>
              <button onClick={() => handleEdit(u)} title="Modifica ruolo"
                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition">
                <Pencil size={14} />
              </button>
              {confirmDelete === u.id ? (
                <div className="flex items-center gap-1">
                  <button onClick={() => handleDelete(u.id)} title="Conferma eliminazione" className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition">
                    <Check size={14} />
                  </button>
                  <button onClick={() => setConfirmDelete(null)} title="Annulla" className="p-1.5 text-slate-400 hover:bg-slate-50 rounded-lg transition">
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <button onClick={() => setConfirmDelete(u.id)} title="Elimina"
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition">
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="py-8 text-center text-sm text-slate-400">Nessun utente trovato</div>
        )}
      </div>
      <div className="text-xs text-slate-400 pt-2">{users.length} utenti totali &middot; {users.filter(u => u.is_active).length} attivi</div>
    </div>
  )
}

// ==========================================
// SEZIONE COSTI (CRUD)
// ==========================================
function CostSection({ showToast, companyId: COMPANY_ID }: SectionProps) {
  // TODO: tighten type — Supabase rows
  const [costs, setCosts] = useState<any[]>([])
  const [costCenters, setCostCenters] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null)
  // '' = tutti i centri; altrimenti il codice del centro (SEDE_CENTER = Sede / Costi generali)
  const [filterCentro, setFilterCentro] = useState('')
  const [search, setSearch] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Anno per conto e centro: consuntivo nei mesi in cui c'è, preventivo nei
  // mesi che restano (stesse fonti di Budget & Controllo). Qui è in sola lettura.
  // Il selettore anno globale è nascosto in Impostazioni: la sezione ne ha uno suo, che usa lo stesso anno.
  const { year, setYear } = usePeriod()
  const nowYear = new Date().getFullYear()
  const yearOptions = Array.from(new Set([nowYear - 2, nowYear - 1, nowYear, nowYear + 1, year])).sort((a, b) => a - b)
  const [entryRows, setEntryRows] = useState<BudgetEntryLite[]>([])
  const [confrontoRows, setConfrontoRows] = useState<BudgetConfrontoLite[]>([])
  const [amountsLoading, setAmountsLoading] = useState(true)
  const [amountsError, setAmountsError] = useState(false)

  const emptyForm = { code: '', name: '', macro_group: MACRO_GROUPS[0].value, is_fixed: false, is_recurring: true, note: '', parent_id: '' }
  const [form, setForm] = useState(emptyForm)

  useEffect(() => {
    loadCosts()
    loadCostCenters()
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadAmounts = async () => {
      setAmountsLoading(true)
      setAmountsError(false)
      try {
        // A pagine da 1000: un anno di preventivo supera il limite di una singola risposta.
        const PAGE = 1000
        const fetchAll = async <T,>(table: 'budget_entries' | 'budget_confronto', cols: string): Promise<T[]> => {
          const out: T[] = []
          for (let from = 0; ; from += PAGE) {
            const { data, error } = await supabase
              .from(table)
              .select(cols)
              .eq('company_id', COMPANY_ID || '')
              .eq('year', year)
              .order('id', { ascending: true })
              .range(from, from + PAGE - 1)
            if (error) throw error
            out.push(...((data || []) as unknown as T[]))
            if (!data || data.length < PAGE) break
          }
          return out
        }
        const [be, cf] = await Promise.all([
          fetchAll<BudgetEntryLite>('budget_entries', 'account_code, cost_center, budget_amount, month, is_placeholder'),
          fetchAll<BudgetConfrontoLite>('budget_confronto', 'account_code, cost_center, amount, entry_type, month'),
        ])
        if (!cancelled) { setEntryRows(be); setConfrontoRows(cf) }
      } catch {
        if (!cancelled) { setEntryRows([]); setConfrontoRows([]); setAmountsError(true) }
      } finally {
        if (!cancelled) setAmountsLoading(false)
      }
    }
    loadAmounts()
    return () => { cancelled = true }
  }, [COMPANY_ID, year])

  const loadCosts = async () => {
    try {
      setLoading(true)
      const { data, error } = await supabase
        .from('chart_of_accounts')
        .select('*')
        .eq('company_id', COMPANY_ID || '')
        .order('code', { ascending: true })

      if (error) throw error
      setCosts(data || [])
    } catch (err) {
      showToast?.('Errore caricamento voci del conto economico', 'error')
    } finally {
      setLoading(false)
    }
  }

  const loadCostCenters = async () => {
    try {
      const { data, error } = await supabase
        .from('cost_centers')
        .select('*')
        .eq('company_id', COMPANY_ID || '')
        .order('sort_order', { ascending: true })

      if (error) throw error
      setCostCenters(data || [])
    } catch (err) {
      showToast?.('Errore caricamento centri di costo', 'error')
    }
  }

  const resetForm = () => {
    setForm(emptyForm)
    setShowForm(false)
    setEditingId(null)
  }

  const handleSave = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      showToast?.('Codice e nome sono obbligatori', 'error'); return
    }
    // Check duplicate code
    const existingCode = costs.find(c => c.code === form.code.toUpperCase() && c.id !== editingId)
    if (existingCode) {
      showToast?.(`Codice "${form.code.toUpperCase()}" già esistente`, 'error'); return
    }
    // Guard against circular parent
    if (form.parent_id && form.parent_id === editingId) {
      showToast?.('Una voce non può essere sotto-conto di sé stessa', 'error'); return
    }

    try {
      setSaving(true)
      // Il livello segue il conto padre (1 → 2 → 3): il budget si inserisce sul livello 3.
      // In modifica si riscrive solo se cambia il conto padre.
      // Importo annuo e centri di default non si scrivono più: gli importi per
      // outlet arrivano dal preventivo (budget_entries), i valori salvati restano intatti.
      const parent = form.parent_id ? costs.find(c => c.id === form.parent_id) : null
      const payload = {
        code: form.code.toUpperCase(),
        name: form.name,
        macro_group: form.macro_group,
        is_fixed: form.is_fixed,
        is_recurring: form.is_recurring,
        note: form.note,
        parent_id: form.parent_id || null,
        company_id: COMPANY_ID,
      }
      const level = parent ? Math.min((Number(parent.level) || 1) + 1, 3) : 1
      const current = editingId ? costs.find(c => c.id === editingId) : null
      const parentChanged = !current || (current.parent_id || '') !== (form.parent_id || '')

      if (editingId) {
        const { error } = await supabase
          .from('chart_of_accounts')
          .update(parentChanged ? { ...payload, level } : payload)
          .eq('id', editingId)

        if (error) throw error
      } else {
        // Una voce nuova è un ricavo se lo è il conto padre, o se sta nel gruppo Ricavi.
        const is_revenue = parent ? !!parent.is_revenue : form.macro_group === 'ricavi'
        const { error } = await supabase
          .from('chart_of_accounts')
          .insert([{ ...payload, level, is_revenue }])

        if (error) throw error
      }

      await loadCosts()
      resetForm()
      showToast?.(editingId ? 'Voce aggiornata' : 'Voce creata')
    } catch (err) {
      showToast?.('Errore salvataggio voce del conto economico', 'error')
    } finally {
      setSaving(false)
    }
  }

  // TODO: tighten type
  const handleEdit = (c: any) => {
    setForm({
      code: c.code,
      name: c.name,
      macro_group: c.macro_group,
      is_fixed: c.is_fixed,
      is_recurring: c.is_recurring,
      note: c.note || '',
      parent_id: c.parent_id || '',
    })
    setEditingId(c.id)
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    try {
      // NO DATA LOSS: prima di cancellare fisicamente una voce del piano dei conti
      // si contano i riferimenti. Se ce ne sono, si BLOCCA (l'eliminazione
      // lascerebbe orfani: voci di budget con un account_code inesistente, voci
      // figlie con parent_id pendente). L'utente puo' invece disattivarla.
      const item = costs.find(c => c.id === id)
      const code = item?.code || ''
      const [childRes, beRes] = await Promise.all([
        supabase.from('chart_of_accounts').select('id', { count: 'exact', head: true })
          .eq('company_id', COMPANY_ID || '').eq('parent_id', id),
        code
          ? supabase.from('budget_entries').select('id', { count: 'exact', head: true })
              .eq('company_id', COMPANY_ID || '').eq('account_code', code)
          : Promise.resolve({ count: 0 }),
      ])
      const nChildren = childRes.count || 0
      const nBudget = (beRes as { count: number | null }).count || 0
      if (nChildren > 0 || nBudget > 0) {
        const parts: string[] = []
        if (nChildren > 0) parts.push(`${nChildren} voci figlie`)
        if (nBudget > 0) parts.push(`${nBudget} righe di budget collegate`)
        showToast?.(`Impossibile eliminare: ci sono ${parts.join(' e ')}. Rimuovi prima i collegamenti o disattiva la voce.`, 'error')
        setConfirmDelete(null)
        return
      }

      const { error } = await supabase
        .from('chart_of_accounts')
        .delete()
        .eq('id', id)

      if (error) throw error
      await loadCosts()
      setConfirmDelete(null)
      showToast?.('Voce eliminata')
    } catch (err) {
      showToast?.('Errore eliminazione voce del conto economico', 'error')
    }
  }

  // Conti padre ammessi: livello 1 e 2 (il livello 3 è l'ultimo, quello su cui si mette il budget)
  const parentOptions = costs.filter(c => (Number(c.level) || 1) < 3)

  // Ricavo/costo dal piano dei conti (is_revenue), mai dal prefisso del codice
  const preventivo = useMemo(() => {
    const revenueCodes = new Set(costs.filter(c => c.is_revenue).map(c => c.code as string))
    return buildProiezione(entryRows, confrontoRows, code => revenueCodes.has(code))
  }, [costs, entryRows, confrontoRows])
  const amountsByCode = preventivo.byCode
  // Importi di ogni voce: i propri più quelli dei sottoconti
  const rollup = useMemo(
    () => rollupByAccount(costs.map(c => ({ id: c.id, code: c.code, parent_id: c.parent_id ?? null })), amountsByCode),
    [costs, amountsByCode],
  )
  const centro = filterCentro || null
  const hasSede = useMemo(() => Object.values(amountsByCode).some(m => !!m[SEDE_CENTER]), [amountsByCode])
  const centerLabel = (code: string) => code === SEDE_CENTER ? 'Sede / Costi generali' : getCentroLabel(code, costCenters)
  const centerColor = (code: string) => code === SEDE_CENTER ? 'bg-slate-600' : (costCenters.find(c => c.code === code)?.color || 'bg-slate-500')
  // Ordine dei centri: quello di Impostazioni → Centri di costo, poi Sede, poi eventuali codici non censiti
  const centerOrder = (code: string) => {
    if (code === SEDE_CENTER) return 10_000
    const i = costCenters.findIndex(c => c.code === code)
    return i === -1 ? 20_000 : i
  }

  const filtered = costs.filter(c => {
    const q = search.toLowerCase()
    const matchSearch = !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    const matchCentro = !centro || totalFor(rollup[c.id], centro).total !== 0
    return matchSearch && matchCentro
  })

  type CostItem = typeof filtered[number]
  const groups: Record<string, CostItem[]> = {}
  filtered.forEach(c => {
    if (!groups[c.macro_group]) groups[c.macro_group] = []
    groups[c.macro_group].push(c)
  })
  // Gruppi nell'ordine del Conto Economico
  const groupOrder = (g: string) => { const i = MACRO_GROUPS.findIndex(m => m.value === g); return i === -1 ? 999 : i }
  const groupEntries = Object.entries(groups).sort(([a], [b]) => groupOrder(a) - groupOrder(b))

  // Per i totali si contano solo le voci il cui padre non è nell'elenco:
  // il padre contiene già i figli, sommarli entrambi raddoppierebbe.
  const filteredIds = new Set(filtered.map(c => c.id))
  const isTop = (c: CostItem) => !c.parent_id || !filteredIds.has(c.parent_id)
  const sumItems = (items: CostItem[]) => items.filter(isTop).reduce(
    (s, c) => { const t = totalFor(rollup[c.id], centro); return { total: s.total + t.total, actual: s.actual + t.actual } },
    { total: 0, actual: 0 },
  )
  const MESI = ['', 'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
  const fino = (m: number) => m > 0 ? `consuntivo fino a ${MESI[m]}, poi preventivo` : 'solo preventivo: nessun consuntivo inserito'
  const totRicavi = sumItems(filtered.filter(c => c.is_revenue))
  const totCosti = sumItems(filtered.filter(c => !c.is_revenue))
  const hasAnyAmount = Object.keys(amountsByCode).length > 0

  if (loading) return <div className="px-5 py-4 text-center text-slate-500">Caricamento costi...</div>

  return (
    <div className="px-5 py-4 space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" placeholder="Cerca voce..."
              value={search} onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500" />
          </div>
          <select value={filterCentro} onChange={e => setFilterCentro(e.target.value)} aria-label="Centro di costo"
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500">
            <option value="">Tutti i centri</option>
            {costCenters.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
            {hasSede && <option value={SEDE_CENTER}>Sede / Costi generali</option>}
          </select>
          <select value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Anno del preventivo"
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500">
            {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <button onClick={() => { resetForm(); setShowForm(true) }}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition">
          <Plus size={16} />
          Nuova voce
        </button>
      </div>

      {/* Da dove vengono gli importi */}
      <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
        {amountsLoading
          ? `Carico il preventivo ${year}...`
          : amountsError
            ? `Non riesco a leggere il preventivo ${year}: gli importi non sono disponibili, riprova più tardi.`
            : hasAnyAmount
              ? `Anno ${year} per centro di costo, da Budget & Controllo: per ogni mese il consuntivo se è stato inserito, altrimenti il preventivo. Ricavi: ${fino(preventivo.lastActualMonthRevenue)}. Costi: ${fino(preventivo.lastActualMonthCosts)}. Sola lettura: si modifica in Budget & Controllo.${preventivo.placeholdersExcluded > 0 ? ` Non conto ${preventivo.placeholdersExcluded} righe provvisorie copiate dall'anno precedente.` : ''}${centro ? ` Mostro solo le voci con importi su «${centerLabel(centro)}».` : ''}`
              : `Nessun preventivo ${year} inserito in Budget & Controllo: gli importi per centro compaiono appena lo si compila.`}
      </div>

      {/* Form */}
      {showForm && (
        <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-5 space-y-4">
          <h4 className="text-sm font-semibold text-slate-800">{editingId ? 'Modifica voce del conto economico' : 'Nuova voce del conto economico'}</h4>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Codice *</label>
              <input value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="ES: LOC003"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono" />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">Nome voce *</label>
              <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Macro gruppo</label>
              <select value={form.macro_group} onChange={e => setForm(p => ({ ...p, macro_group: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg">
                {MACRO_GROUPS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
              </select>
            </div>
            <div className="flex items-end gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.is_fixed} onChange={e => setForm(p => ({ ...p, is_fixed: e.target.checked }))}
                  className="w-4 h-4 rounded border-slate-300" />
                <span className="text-sm text-slate-700">Costo fisso</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.is_recurring} onChange={e => setForm(p => ({ ...p, is_recurring: e.target.checked }))}
                  className="w-4 h-4 rounded border-slate-300" />
                <span className="text-sm text-slate-700">Ricorrente</span>
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Note</label>
              <input value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          {/* Parent account (hierarchy) */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              <CornerDownRight size={12} className="inline mr-1" />
              Sottoconto di (opzionale)
            </label>
            <select value={form.parent_id} onChange={e => {
              const pid = e.target.value
              const par = costs.find(c => c.id === pid)
              // Un sottoconto sta nello stesso gruppo del suo conto padre
              setForm(p => ({ ...p, parent_id: pid, macro_group: par?.macro_group || p.macro_group }))
            }}
              className="w-full md:w-1/2 px-3 py-2 text-sm border border-slate-200 rounded-lg">
              <option value="">— Nessuno (voce principale) —</option>
              {parentOptions.filter(p => p.id !== editingId).map(p => (
                <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">Il piano ha tre livelli (conto, sotto-categoria, conto di dettaglio): il preventivo in Budget & Controllo si inserisce sul terzo.</p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={resetForm} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">Annulla</button>
            <button onClick={handleSave}
              disabled={!form.code.trim() || !form.name.trim() || saving}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-40 transition">
              {saving ? <Loader size={14} className="animate-spin" /> : <Save size={14} />}
              {editingId ? 'Aggiorna' : 'Aggiungi'}
            </button>
          </div>
        </div>
      )}

      {/* Voci raggruppate per macro gruppo, con importi per centro di costo */}
      <div className="space-y-2">
        {groupEntries.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">Nessuna voce trovata</div>
        ) : (
          groupEntries.map(([group, cats]) => {
            const isOpen = expandedGroup === group
            const groupTotal = sumItems(cats)
            return (
              <div key={group} className="border border-slate-200 rounded-xl overflow-hidden">
                <div
                  className="px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-slate-50/80 transition bg-white"
                  onClick={() => setExpandedGroup(isOpen ? null : group)}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-800">{macroGroupLabel(group)}</span>
                    <span className="text-xs text-slate-400">({cats.length} voci)</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-slate-700" title={`Anno ${year}${groupTotal.actual !== 0 ? `, di cui consuntivo € ${fmt(groupTotal.actual)}` : ''}`}>€ {fmt(groupTotal.total)}</span>
                    {isOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                  </div>
                </div>
                {isOpen && (
                  <div className="border-t border-slate-100 overflow-x-auto scroll-shadow-x">
                    <table className="w-full min-w-[760px] text-sm">
                      <thead>
                        <tr className="bg-slate-50/80 text-xs text-slate-500 uppercase tracking-wide">
                          <th className="px-4 py-2 text-left font-medium">Codice</th>
                          <th className="px-4 py-2 text-left font-medium">Voce</th>
                          <th className="px-4 py-2 text-right font-medium">Anno {year}</th>
                          <th className="px-4 py-2 text-right font-medium">di cui consuntivo</th>
                          <th className="px-4 py-2 text-left font-medium">{centro ? 'Centro di costo' : 'Ripartizione per centro di costo'}</th>
                          <th className="px-4 py-2 text-left font-medium">Note</th>
                          <th className="px-4 py-2 text-center font-medium w-20">Azioni</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {cats.map(c => {
                          const amounts = rollup[c.id] || {}
                          const tot = totalFor(amounts, centro)
                          const split = Object.entries(amounts)
                            .filter(([cc, v]) => (!centro || cc === centro) && v.total !== 0)
                            .sort(([a], [b]) => centerOrder(a) - centerOrder(b))
                          const lvl = Number(c.level) || 1
                          return (
                          <tr key={c.id} className="hover:bg-slate-50/50 group/row align-top">
                            <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{c.code}</td>
                            <td className={`px-4 py-2.5 text-slate-800 ${lvl < 3 ? 'font-semibold' : 'font-medium'}`} style={{ paddingLeft: `${16 + (lvl - 1) * 14}px` }}>
                              {c.parent_id && <CornerDownRight size={12} className="inline mr-1 text-slate-300" />}
                              {c.name}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-slate-700 whitespace-nowrap">{tot.total !== 0 ? `€ ${fmt(tot.total)}` : <span className="text-slate-300">—</span>}</td>
                            <td className="px-4 py-2.5 text-right text-slate-500 whitespace-nowrap">{tot.actual !== 0 ? `€ ${fmt(tot.actual)}` : <span className="text-slate-300">—</span>}</td>
                            <td className="px-4 py-2.5">
                              <div className="flex flex-wrap gap-1">
                                {split.length === 0
                                  ? <span className="text-xs text-slate-300">—</span>
                                  : split.map(([cc, v]) => (
                                    <span key={cc} className={`text-[10px] px-1.5 py-0.5 rounded-full text-white whitespace-nowrap ${centerColor(cc)}`}
                                      title={`${centerLabel(cc)}: anno € ${fmt(v.total)}, di cui consuntivo € ${fmt(v.actual)}`}>
                                      {centerLabel(cc)} · € {fmt(v.total)}
                                    </span>
                                  ))}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-400 max-w-[150px] truncate" title={c.note || '—'}>{c.note || '—'}</td>
                            <td className="px-4 py-2.5 text-center">
                              <div className="flex justify-center gap-1">
                                <button onClick={(e) => { e.stopPropagation(); handleEdit(c) }} title="Modifica"
                                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition opacity-0 group-hover/row:opacity-100">
                                  <Pencil size={13} />
                                </button>
                                {confirmDelete === c.id ? (
                                  <>
                                    <button onClick={(e) => { e.stopPropagation(); handleDelete(c.id) }} title="Conferma eliminazione"
                                      className="p-1 text-red-600 hover:bg-red-50 rounded transition"><Check size={13} /></button>
                                    <button onClick={(e) => { e.stopPropagation(); setConfirmDelete(null) }} title="Annulla"
                                      className="p-1 text-slate-400 hover:bg-slate-50 rounded transition"><X size={13} /></button>
                                  </>
                                ) : (
                                  <button onClick={(e) => { e.stopPropagation(); setConfirmDelete(c.id) }} title="Elimina"
                                    className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition opacity-0 group-hover/row:opacity-100">
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Totali: ricavi e costi separati (sommarli insieme non avrebbe senso) */}
      {filtered.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-200">
          <span className="text-sm text-slate-600">{filtered.length} voci {centro && `(centro: ${centerLabel(centro)})`}</span>
          <span className="text-sm text-slate-700">
            Anno {year}: ricavi <span className="font-bold text-slate-900" title={`di cui consuntivo € ${fmt(totRicavi.actual)}`}>€ {fmt(totRicavi.total)}</span>
            {' · '}costi <span className="font-bold text-slate-900" title={`di cui consuntivo € ${fmt(totCosti.actual)}`}>€ {fmt(totCosti.total)}</span>
            {' · '}risultato <span className={`font-bold ${totRicavi.total - totCosti.total < 0 ? 'text-red-600' : 'text-emerald-700'}`}>€ {fmt(totRicavi.total - totCosti.total)}</span>
          </span>
        </div>
      )}
    </div>
  )
}

// ==========================================
// SEZIONE CENTRI DI COSTO
// ==========================================
function CentriDiCostoSection({ showToast, companyId: COMPANY_ID }: SectionProps) {
  const labels = useCompanyLabels()
  // TODO: tighten type — Supabase rows
  const [centers, setCenters] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  // role: 'outlet' (punto vendita, entra in confronti e budget), 'hq' (sede),
  // 'non_operational' (spese da ripartire, rettifiche).
  const [form, setForm] = useState({ code: '', label: '', color: 'bg-blue-600', sort_order: 0, role: 'outlet' })
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const colorOptions = [
    'bg-slate-600', 'bg-amber-600', 'bg-blue-600', 'bg-emerald-600',
    'bg-sky-600', 'bg-rose-600', 'bg-orange-600', 'bg-purple-600', 'bg-indigo-600'
  ]

  useEffect(() => {
    loadCenters()
  }, [])

  const loadCenters = async () => {
    try {
      setLoading(true)
      const { data, error } = await supabase
        .from('cost_centers')
        .select('*')
        .eq('company_id', COMPANY_ID || '')
        .order('sort_order', { ascending: true })

      if (error) throw error
      setCenters(data || [])
    } catch (err) {
      showToast?.('Errore caricamento centri di costo', 'error')
    } finally {
      setLoading(false)
    }
  }

  const resetForm = () => {
    setForm({ code: '', label: '', color: 'bg-blue-600', sort_order: centers.length, role: 'outlet' })
    setShowForm(false)
    setEditingId(null)
  }

  const handleSave = async () => {
    if (!form.code.trim() || !form.label.trim()) return

    try {
      setSaving(true)
      // Il codice resta MINUSCOLO: è la chiave che lega il centro di costo a
      // outlets.cost_center_key, budget_entries.cost_center e al conto ricavi
      // (chart_of_accounts.outlet_link). Prima veniva forzato in maiuscolo e
      // non combaciava con nulla.
      const payload = {
        code: slugCostCenter(form.code),
        label: form.label,
        role: form.role,
        color: form.color,
        sort_order: form.sort_order,
        is_active: true,
        company_id: COMPANY_ID,
      }

      if (editingId) {
        const { error } = await supabase
          .from('cost_centers')
          .update(payload)
          .eq('id', editingId)

        if (error) throw error
      } else {
        const { error } = await supabase
          .from('cost_centers')
          .insert([payload])

        if (error) throw error
      }

      await loadCenters()
      resetForm()
      showToast?.(editingId ? 'Centro aggiornato' : 'Centro creato')
    } catch (err) {
      showToast?.('Errore salvataggio centro di costo', 'error')
    } finally {
      setSaving(false)
    }
  }

  // TODO: tighten type
  const handleEdit = (c: any) => {
    setForm({
      code: c.code,
      label: c.label,
      color: c.color,
      sort_order: c.sort_order,
      role: (c.role as string) || 'outlet',
    })
    setEditingId(c.id)
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    try {
      // NO DATA LOSS: prima di cancellare un centro di costo si contano i
      // riferimenti. Se ce ne sono si BLOCCA (l'eliminazione lascerebbe orfani:
      // righe di budget con cost_center inesistente, voci di costo con quel
      // centro tra i default, utenti con quel centro tra gli accessi).
      const code = centers.find(c => c.id === id)?.code || ''
      let nBudget = 0, nDefault = 0, nUsers = 0
      if (code) {
        const [beRes, coaRes, usrRes] = await Promise.all([
          supabase.from('budget_entries').select('id', { count: 'exact', head: true })
            .eq('company_id', COMPANY_ID || '').eq('cost_center', code),
          supabase.from('chart_of_accounts').select('id', { count: 'exact', head: true })
            .eq('company_id', COMPANY_ID || '').contains('default_centers', [code]),
          supabase.from('app_users').select('id', { count: 'exact', head: true })
            .eq('company_id', COMPANY_ID || '').contains('outlet_access', [code]),
        ])
        nBudget = beRes.count || 0
        nDefault = coaRes.count || 0
        nUsers = usrRes.count || 0
      }
      if (nBudget > 0 || nDefault > 0 || nUsers > 0) {
        const parts: string[] = []
        if (nBudget > 0) parts.push(`${nBudget} righe di budget`)
        if (nDefault > 0) parts.push(`${nDefault} voci del conto economico`)
        if (nUsers > 0) parts.push(`${nUsers} utenti`)
        showToast?.(`Impossibile eliminare: il centro è collegato a ${parts.join(', ')}. Rimuovi prima i collegamenti.`, 'error')
        setConfirmDelete(null)
        return
      }

      const { error } = await supabase
        .from('cost_centers')
        .delete()
        .eq('id', id)

      if (error) throw error
      await loadCenters()
      setConfirmDelete(null)
      showToast?.('Centro eliminato')
    } catch (err) {
      showToast?.('Errore eliminazione centro di costo', 'error')
    }
  }

  if (loading) return <div className="px-5 py-4 text-center text-slate-500">Caricamento centri di costo...</div>

  return (
    <div className="px-5 py-4 space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">I centri di costo definiscono a quali entità vengono assegnate le voci di spesa.</p>
        <button
          onClick={() => { resetForm(); setShowForm(true) }}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition"
        >
          <Plus size={16} />
          Nuovo centro
        </button>
      </div>

      {/* Form */}
      {showForm && (
        <div className="bg-blue-50/50 border border-blue-200 rounded-xl p-5 space-y-4">
          <h4 className="text-sm font-semibold text-slate-800">
            {editingId ? 'Modifica centro di costo' : 'Nuovo centro di costo'}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Codice *</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm(p => ({ ...p, code: e.target.value.toLowerCase() }))}
                placeholder="es. roma_soratte"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">Minuscolo, come la chiave contabile {labels.art.del} (es. torino, sede_magazzino).</p>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Etichetta *</label>
              <input
                type="text"
                value={form.label}
                onChange={(e) => setForm(p => ({ ...p, label: e.target.value }))}
                placeholder="es. Punto vendita Centro"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Ruolo</label>
            <select
              value={form.role}
              onChange={(e) => setForm(p => ({ ...p, role: e.target.value }))}
              className="w-full md:w-1/2 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="outlet">Punto vendita (entra in confronti, margini, budget)</option>
              <option value="hq">Sede / magazzino</option>
              <option value="non_operational">Non operativo (spese da ripartire, rettifiche)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-2">Colore</label>
            <div className="flex flex-wrap gap-2">
              {colorOptions.map(color => (
                <button
                  key={color}
                  onClick={() => setForm(p => ({ ...p, color }))}
                  className={`w-8 h-8 rounded-lg border-2 transition ${
                    form.color === color ? 'border-slate-900' : 'border-transparent'
                  } ${color}`}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={resetForm} className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
              Annulla
            </button>
            <button
              onClick={handleSave}
              disabled={!form.code.trim() || !form.label.trim() || saving}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-40 transition"
            >
              {saving ? <Loader size={14} className="animate-spin" /> : <Save size={14} />}
              {editingId ? 'Aggiorna' : 'Aggiungi'}
            </button>
          </div>
        </div>
      )}

      {/* Lista centri */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {centers.map(c => (
          <div key={c.id} className="flex items-center justify-between px-4 py-3 bg-slate-50 rounded-lg group">
            <div className="flex items-center gap-3">
              <div className={`w-3 h-3 rounded-full ${c.color}`} />
              <div>
                <div className="text-sm font-medium text-slate-800">{c.label}</div>
                <div className="text-xs text-slate-400">{c.code}</div>
              </div>
            </div>
            <div className="flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition">
              <button
                onClick={() => handleEdit(c)}
                title="Modifica"
                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
              >
                <Pencil size={14} />
              </button>
              {confirmDelete === c.id ? (
                <>
                  <button
                    onClick={() => handleDelete(c.id)}
                    title="Conferma eliminazione"
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    onClick={() => setConfirmDelete(null)}
                    title="Annulla"
                    className="p-1.5 text-slate-400 hover:bg-slate-50 rounded-lg transition"
                  >
                    <X size={14} />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setConfirmDelete(c.id)}
                  title="Elimina"
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
        {centers.length === 0 && (
          <div className="col-span-full py-8 text-center text-sm text-slate-400">Nessun centro di costo configurato</div>
        )}
      </div>
    </div>
  )
}

// ==========================================
// SEZIONE SDI (Fatturazione Elettronica)
// ==========================================
function SdiSection({ showToast, companyId: COMPANY_ID }: SectionProps) {
  // TODO: tighten type — Supabase row
  const [config, setConfig] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ success: boolean; data?: any; error?: string } | null>(null)

  useEffect(() => { loadConfig() }, [])

  const loadConfig = async () => {
    try {
      setLoading(true)
      const { data, error } = await supabase
        .from('sdi_config')
        .select('*')
        .eq('company_id', COMPANY_ID || '')
        .single()
      if (error && error.code !== 'PGRST116') throw error
      setConfig(data)
    } catch (err) {
      showToast?.('Errore caricamento config SDI', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleUpdateField = async (field: string, value: string | null) => {
    if (!config) return
    setSaving(true)
    try {
      // sdi_config è una tabella tipata in DB → cast strutturale per chiave dinamica.
      const { error } = await supabase
        .from('sdi_config')
        .update({ [field]: value, updated_at: new Date().toISOString() } as never)
        .eq('id', config.id)
      if (error) throw error
      setConfig({ ...config, [field]: value })
      showToast?.('Configurazione aggiornata')
    } catch (err: unknown) {
      showToast?.('Errore: ' + (err instanceof Error ? err.message : ''), 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleTestConnection = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      // Config del tenant attivo (fonte unica: getCurrentTenant), niente chiave duplicata.
      const { supabaseUrl: baseUrl, supabaseAnonKey: anonKey } = getCurrentTenant()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('Non autenticato')
      const res = await fetch(`${baseUrl}/functions/v1/sdi-status-check`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
          'apikey': anonKey,
        },
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Errore test')
      setTestResult({ success: true, data: json.data })
      showToast?.('Connessione SDI verificata')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      setTestResult({ success: false, error: msg })
      showToast?.('Test fallito: ' + msg, 'error')
    } finally {
      setTesting(false)
    }
  }

  if (loading) {
    return <div className="p-6 text-center text-slate-400"><Loader size={20} className="animate-spin mx-auto" /></div>
  }

  if (!config) {
    return (
      <div className="p-6 text-center text-slate-500">
        <FileText size={32} className="mx-auto mb-2 text-slate-300" />
        <p className="text-sm">Nessuna configurazione SDI trovata.</p>
        <p className="text-xs text-slate-400 mt-1">Contatta l'amministratore per configurare l'accreditamento SDI.</p>
      </div>
    )
  }

  const STATUS_COLORS: Record<string, string> = {
    COMPLETED: 'bg-green-100 text-green-700',
    ACTIVE: 'bg-green-100 text-green-700',
    TESTING: 'bg-amber-100 text-amber-700',
    PENDING: 'bg-slate-100 text-slate-600',
    SUSPENDED: 'bg-red-100 text-red-700',
  }

  return (
    <div className="p-5 space-y-6">
      {/* Stato accreditamento */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Stato Accreditamento</h3>
          <div className="flex items-center gap-2 mt-1">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${STATUS_COLORS[config.accreditation_status] || STATUS_COLORS.PENDING}`}>
              <ShieldCheck size={12} />
              {config.accreditation_status === 'COMPLETED' ? 'Accreditato' :
               config.accreditation_status === 'ACTIVE' ? 'Attivo' :
               config.accreditation_status === 'TESTING' ? 'In test' :
               config.accreditation_status === 'SUSPENDED' ? 'Sospeso' : 'In attesa'}
            </span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
              config.environment === 'PRODUCTION' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
            }`}>
              {config.environment === 'PRODUCTION' ? 'Produzione' : 'Test'}
            </span>
          </div>
        </div>
        <button
          onClick={handleTestConnection}
          disabled={testing}
          className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition disabled:opacity-50"
        >
          {testing ? <Loader size={14} className="animate-spin" /> : <Zap size={14} />}
          Test connessione
        </button>
      </div>

      {/* Risultato test */}
      {testResult && (
        <div className={`p-3 rounded-lg text-sm ${testResult.success ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {testResult.success ? (
            <div className="flex items-center gap-2">
              <Check size={14} />
              <span>Connessione SDI funzionante — {testResult.data?.config?.environment || 'TEST'}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <AlertCircle size={14} />
              <span>{testResult.error}</span>
            </div>
          )}
        </div>
      )}

      {/* Configurazione */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Codice Fiscale Trasmittente</label>
          <div className="px-3 py-2 bg-slate-50 rounded-lg text-sm font-mono text-slate-800 border border-slate-200">
            {config.codice_fiscale_trasmittente || '—'}
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Canale di trasmissione</label>
          <div className="px-3 py-2 bg-slate-50 rounded-lg text-sm text-slate-800 border border-slate-200">
            {config.channel_type || 'WEBSERVICE'}
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Codice SDI (7 caratteri)</label>
          <input
            type="text"
            maxLength={7}
            value={config.codice_sdi || ''}
            onChange={e => setConfig({ ...config, codice_sdi: e.target.value })}
            onBlur={e => e.target.value !== (config.codice_sdi || '') && handleUpdateField('codice_sdi', e.target.value || null)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            placeholder="0000000"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">PEC ricezione</label>
          <input
            type="email"
            value={config.pec_ricezione || ''}
            onChange={e => setConfig({ ...config, pec_ricezione: e.target.value })}
            onBlur={e => handleUpdateField('pec_ricezione', e.target.value || null)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            placeholder="fatturazione@pec.azienda.it"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Progressivo invio</label>
          <div className="px-3 py-2 bg-slate-50 rounded-lg text-sm font-mono text-slate-800 border border-slate-200">
            {config.progressivo_invio ?? 0}
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Endpoint SDI</label>
          <div className="px-3 py-2 bg-slate-50 rounded-lg text-xs font-mono text-slate-600 border border-slate-200 truncate" title={config.endpoint_url}>
            {config.endpoint_url || '—'}
          </div>
        </div>
      </div>

      {/* Ambiente (sola lettura). Il cambio ambiente è stato rimosso: le fatture
          passano da A-Cube, non dal canale SDI diretto, quindi un toggle
          TEST→PRODUZIONE con un click qui non deve poter cambiare nulla. */}
      <div className="border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-medium text-slate-700">Ambiente</h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Le fatture attive vengono emesse tramite A-Cube. Questo canale SDI diretto
              non è operativo: l'ambiente qui è solo informativo.
            </p>
          </div>
          <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold ${
            config.environment === 'PRODUCTION' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
          }`}>
            {config.environment === 'PRODUCTION' ? 'Produzione' : 'Test'}
          </span>
        </div>
      </div>

      {/* Certificati */}
      <div className="border-t border-slate-100 pt-4">
        <h4 className="text-sm font-medium text-slate-700 mb-2">Certificati SSL</h4>
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'Client Certificate', name: config.ssl_cert_secret_name },
            { label: 'Client Key', name: config.ssl_key_secret_name },
          ].map(cert => (
            <div key={cert.label} className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-lg border border-slate-200">
              <ShieldCheck size={14} className={cert.name ? 'text-green-500' : 'text-slate-300'} />
              <div>
                <div className="text-xs font-medium text-slate-700">{cert.label}</div>
                <div className="text-xs text-slate-400">{cert.name ? `Vault: ${cert.name}` : 'Non configurato'}</div>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-400 mt-2">
          I certificati sono conservati in modo sicuro nel Vault di Supabase e non sono mai esposti al frontend.
        </p>
      </div>

      {/* Info */}
      <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-xs text-blue-700">
        <strong>Intermediario:</strong> EPPI S.R.L. (CF {config.codice_fiscale_trasmittente}) —
        Endpoint ricezione e notifiche registrati su Agenzia delle Entrate.
        In ambiente test le fatture vengono validate ma non trasmesse ai destinatari.
      </div>
    </div>
  )
}

// ==========================================
// PAGINA PRINCIPALE
// ==========================================
// ─── Report incassi serale (fase 2 specchietto incassi) ──────────────
// Configura la mail serale inviata da daily-cash-report-send: quando parte
// (ora fissa, oppure appena tutti i negozi hanno confermato con un'ora limite),
// destinatari, sollecito ai negozi, integrazione per le chiusure in ritardo,
// invio anche senza chiusure. Il motore e' il cron daily_cash_report_tick
// (migration 176/204, ogni 15 minuti) piu' il trigger alla conferma (204).
type ReportSettingsRow = Database['public']['Tables']['daily_report_settings']['Row']
type ReportLogRow = Database['public']['Tables']['daily_report_log']['Row']

const REPORT_STATUS_LABELS: Record<string, string> = { queued: 'In invio', sent: 'Inviato', failed: 'Non riuscito', skipped: 'Saltato' }
const REPORT_KIND_LABELS: Record<string, string> = { report: 'Report serale', reminder: 'Sollecito ai negozi', test: 'Prova', followup: 'Integrazione' }
const WA_STATUS_LABELS: Record<string, string> = { sent: 'inviato', partial: 'in parte', failed: 'non riuscito', skipped: 'saltato' }

/** Numeri WhatsApp in formato internazionale (+39...); un numero italiano di cellulare senza prefisso riceve +39. */
function parsePhones(raw: string): string[] {
  const seen = new Set<string>()
  return raw.split(/[\s,;]+/).map((x) => x.replace(/[.\-()]/g, '').trim()).map((x) => {
    if (!x) return ''
    if (x.startsWith('00')) return '+' + x.slice(2)
    if (/^3\d{8,9}$/.test(x)) return '+39' + x
    return x
  }).filter((x) => {
    if (!x || seen.has(x) || !/^\+\d{8,15}$/.test(x)) return false
    seen.add(x); return true
  })
}

function parseRecipients(raw: string): string[] {
  const seen = new Set<string>()
  return raw.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => {
    if (!x || seen.has(x) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)) return false
    seen.add(x); return true
  })
}

function ReportSection({ showToast, companyId: COMPANY_ID }: SectionProps) {
  const { session } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [logs, setLogs] = useState<ReportLogRow[]>([])
  const [form, setForm] = useState({ enabled: false, sendMode: 'fixed' as 'fixed' | 'on_complete', sendTime: '21:30', followupEnabled: true, reminderEnabled: false, reminderTime: '20:30', recipients: '', reopenRecipients: '', sendOnEmpty: true, waEnabled: false, waRecipients: '' })
  const [testingWa, setTestingWa] = useState(false)
  // Avviso delle chiusure in bozza a inizio mese (migration 428). La colonna può non
  // esserci (sito Made, fuori dagli aggiornamenti del database): allora la casella non compare.
  const [avvisoCol, setAvvisoCol] = useState(false)
  const [avvisoRecipients, setAvvisoRecipients] = useState('')
  const [dirty, setDirty] = useState(false)
  useAvvisoModifiche(dirty ? 'report incassi serale' : null)

  const load = useCallback(async () => {
    if (!COMPANY_ID) return
    setLoading(true)
    const [sRes, lRes] = await Promise.all([
      supabase.from('daily_report_settings').select('*').eq('company_id', COMPANY_ID).maybeSingle(),
      supabase.from('daily_report_log').select('*').eq('company_id', COMPANY_ID).order('created_at', { ascending: false }).limit(10),
    ])
    const s = sRes.data as ReportSettingsRow | null
    if (s) {
      setForm({
        enabled: s.enabled, sendMode: s.send_mode === 'on_complete' ? 'on_complete' : 'fixed', sendTime: s.send_time.slice(0, 5),
        followupEnabled: s.followup_enabled !== false,
        reminderEnabled: !!s.reminder_time, reminderTime: (s.reminder_time ?? '20:30').slice(0, 5),
        recipients: (s.recipients ?? []).join('\n'), reopenRecipients: (s.reopen_recipients ?? []).join('\n'), sendOnEmpty: s.send_on_empty,
        waEnabled: s.whatsapp_enabled === true, waRecipients: (s.whatsapp_recipients ?? []).join('\n'),
      })
    }
    const avv = (sRes.data as Record<string, unknown> | null)?.consuntivo_avviso_recipients
    setAvvisoCol(Array.isArray(avv))
    setAvvisoRecipients(Array.isArray(avv) ? (avv as string[]).join('\n') : '')
    setLogs((lRes.data ?? []) as ReportLogRow[])
    setDirty(false)
    setLoading(false)
  }, [COMPANY_ID])

  useEffect(() => { void load() }, [load])

  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setDirty(true) }
  const recipientsList = parseRecipients(form.recipients)
  const invalidRecipients = form.recipients.split(/[\s,;]+/).map((x) => x.trim()).filter((x) => x && !recipientsList.includes(x.toLowerCase()))
  const reopenList = parseRecipients(form.reopenRecipients)
  const invalidReopen = form.reopenRecipients.split(/[\s,;]+/).map((x) => x.trim()).filter((x) => x && !reopenList.includes(x.toLowerCase()))
  const phonesList = parsePhones(form.waRecipients)
  const avvisoList = parseRecipients(avvisoRecipients)
  const invalidAvviso = avvisoRecipients.split(/[\s,;]+/).map((x) => x.trim()).filter((x) => x && !avvisoList.includes(x.toLowerCase()))
  const invalidPhones = form.waRecipients.split(/[\s,;]+/).map((x) => x.trim()).filter((x) => x && parsePhones(x).length === 0)

  const save = async () => {
    if (!COMPANY_ID) return
    if (form.enabled && recipientsList.length === 0) { showToast('Serve almeno un indirizzo destinatario', 'error'); return }
    if (form.waEnabled && phonesList.length === 0) { showToast('Serve almeno un numero WhatsApp (formato +39...)', 'error'); return }
    if (form.reminderEnabled && form.reminderTime >= form.sendTime) { showToast(form.sendMode === 'on_complete' ? 'Il sollecito deve essere prima dell\'ora limite' : 'Il sollecito deve essere prima dell\'ora di invio', 'error'); return }
    setSaving(true)
    const { error } = await supabase.from('daily_report_settings').upsert({
      company_id: COMPANY_ID,
      enabled: form.enabled,
      send_mode: form.sendMode,
      send_time: form.sendTime,
      followup_enabled: form.followupEnabled,
      reminder_time: form.reminderEnabled ? form.reminderTime : null,
      recipients: recipientsList,
      reopen_recipients: reopenList,
      send_on_empty: form.sendOnEmpty,
      // IVA del confronto con il budget: fissa al 22 % (Patrizio, 17/11/2026), la leggono anche report serale e obiettivi pesati
      budget_vat_rate: BUDGET_VAT_RATE,
      whatsapp_enabled: form.waEnabled,
      whatsapp_recipients: phonesList,
      // Origine del sito corrente: serve ai link nella mail, senza valori hardcoded per tenant.
      app_url: typeof window !== 'undefined' ? window.location.origin : null,
      updated_at: new Date().toISOString(),
      updated_by: session?.user?.id ?? null,
    })
    setSaving(false)
    if (error) { showToast('Salvataggio non riuscito: ' + error.message, 'error'); return }
    if (avvisoCol) {
      const { error: avvErr } = await supabase.from('daily_report_settings')
        .update({ consuntivo_avviso_recipients: avvisoList } as never).eq('company_id', COMPANY_ID)
      if (avvErr) { showToast('Avviso bozze non salvato: ' + avvErr.message, 'error'); return }
    }
    showToast(form.enabled
      ? (form.sendMode === 'on_complete'
        ? `Report attivo: parte appena tutti i negozi hanno confermato, al più tardi alle ${form.sendTime}, a ${recipientsList.length} destinatari`
        : `Report attivo: ogni giorno alle ${form.sendTime} a ${recipientsList.length} destinatari`)
      : 'Report serale disattivato')
    await load()
  }

  const sendTest = async () => {
    setTesting(true)
    const { data, error } = await supabase.functions.invoke<{ data?: { recipients: string[] }; error?: string }>('daily-cash-report-send', { body: { kind: 'test' } })
    setTesting(false)
    if (error || !data?.data) { showToast('Prova non riuscita: ' + (error?.message ?? data?.error ?? 'errore'), 'error'); await load(); return }
    showToast(`Mail di prova inviata a ${data.data.recipients.join(', ')}: controlla la casella (anche lo spam)`)
    await load()
  }

  // Prova WhatsApp: manda il messaggio breve di oggi ai numeri configurati (niente mail).
  const sendTestWa = async () => {
    setTestingWa(true)
    const { data, error } = await supabase.functions.invoke<{ data?: { whatsapp?: { status: string; recipients: string[]; error: string | null } }; error?: string }>('daily-cash-report-send', { body: { kind: 'test', channel: 'whatsapp' } })
    setTestingWa(false)
    const wa = data?.data?.whatsapp
    if (error || !wa) { showToast('Prova WhatsApp non riuscita: ' + (error?.message ?? data?.error ?? 'errore'), 'error'); await load(); return }
    if (wa.status === 'sent') showToast(`WhatsApp di prova inviato a ${wa.recipients.join(', ')}`)
    else showToast(`WhatsApp inviato solo in parte: ${wa.error ?? ''}`, 'error')
    await load()
  }

  const inp = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500'

  if (loading) return <div className="p-6 text-sm text-slate-500 flex items-center gap-2"><Loader size={16} className="animate-spin" />Caricamento…</div>

  return (
    <div className="p-6 space-y-5">
      <p className="text-sm text-slate-600">
        Ogni sera i destinatari ricevono una mail con le chiusure di cassa del giorno: una riga per punto vendita
        (totale, contanti, POS, altri canali, spese e rimborsi, versamento, fondo cassa e differenza), i negozi che non hanno chiuso,
        le anomalie da controllare, il progressivo del mese e il confronto con l'obiettivo: il budget ricavi del mese
        dell'Inserimento rapido (Budget → Inserimento Rapido), portato al lordo dell'IVA e diviso per i giorni del mese,
        dà l'obiettivo del giorno; la mail mostra lo scostamento +/- di ogni negozio, del giorno e del mese. L'ora è quella italiana, anche con l'ora legale.
      </p>

      <label className="flex items-center gap-3 cursor-pointer">
        <input type="checkbox" checked={form.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="w-5 h-5" />
        <span className="text-sm font-semibold text-slate-900">Invia il report ogni sera</span>
      </label>

      <div className="border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="text-xs font-semibold text-slate-600">Quando parte</div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="radio" name="report-send-mode" checked={form.sendMode === 'on_complete'} onChange={() => set({ sendMode: 'on_complete' })} className="mt-1" />
          <span className="text-sm text-slate-800">
            <span className="font-medium">Appena tutti i punti vendita hanno confermato la chiusura</span>
            <span className="block text-xs text-slate-500">Mail e WhatsApp partono da soli al momento dell'ultima conferma, che siano le 20:10 o le 23:05. Se all'ora limite manca ancora qualcuno, il report parte lo stesso con i negozi mancanti in evidenza.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="radio" name="report-send-mode" checked={form.sendMode === 'fixed'} onChange={() => set({ sendMode: 'fixed' })} className="mt-1" />
          <span className="text-sm text-slate-800">
            <span className="font-medium">A un'ora fissa</span>
            <span className="block text-xs text-slate-500">Il report fotografa la giornata a quell'ora: chi conferma dopo resta fuori (arriva con l'integrazione, se attiva).</span>
          </span>
        </label>
        <div className="sm:w-1/2">
          <label className="block text-xs font-medium text-slate-600 mb-1">{form.sendMode === 'on_complete' ? 'Ora limite (Italia)' : 'Ora di invio (Italia)'}</label>
          <input type="time" value={form.sendTime} onChange={(e) => set({ sendTime: e.target.value })} className={inp} />
        </div>
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={form.followupEnabled} onChange={(e) => set({ followupEnabled: e.target.checked })} className="w-4 h-4" />
          <span className="text-sm text-slate-700">Se una chiusura viene confermata dopo l'invio, manda un'integrazione (mail e WhatsApp) con quel negozio e i totali aggiornati</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600 mb-1 cursor-pointer">
            <input type="checkbox" checked={form.reminderEnabled} onChange={(e) => set({ reminderEnabled: e.target.checked })} />
            Sollecito in-app ai negozi che non hanno ancora chiuso, alle
          </label>
          <input type="time" value={form.reminderTime} disabled={!form.reminderEnabled} onChange={(e) => set({ reminderTime: e.target.value })} className={`${inp} disabled:bg-slate-100`} />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Destinatari (uno per riga o separati da virgola)</label>
        <textarea value={form.recipients} onChange={(e) => set({ recipients: e.target.value })} rows={3} placeholder="nome@azienda.it" className={inp} />
        <div className="text-xs mt-1 text-slate-500">
          {recipientsList.length} indirizz{recipientsList.length === 1 ? 'o' : 'i'} valid{recipientsList.length === 1 ? 'o' : 'i'}
          {invalidRecipients.length > 0 && <span className="text-red-600"> · non validi: {invalidRecipients.join(', ')}</span>}
        </div>
      </div>

      {avvisoCol && (
        <div className="border border-slate-200 rounded-xl p-4 space-y-2">
          <label className="block text-sm font-semibold text-slate-900">Consuntivo del mese chiuso: avviso delle chiusure in bozza</label>
          <p className="text-xs text-slate-600">
            Dal primo del mese alle 9 il gestionale scrive da solo il consuntivo del mese appena chiuso nell'Inserimento rapido
            (chiusure di cassa, corrispettivi + fatture, meno IVA 22 %). Un negozio con chiusure ancora in bozza aspetta: questi
            indirizzi ricevono l'elenco delle bozze, ogni mattina alle 9 finché non sono confermate. Vuoto = nessuna mail.
          </p>
          <textarea value={avvisoRecipients} onChange={(e) => { setAvvisoRecipients(e.target.value); setDirty(true) }} rows={2} placeholder="amministrazione@azienda.it" className={inp} />
          <div className="text-xs text-slate-500">
            {avvisoList.length} indirizz{avvisoList.length === 1 ? 'o' : 'i'} valid{avvisoList.length === 1 ? 'o' : 'i'}
            {invalidAvviso.length > 0 && <span className="text-red-600"> · non validi: {invalidAvviso.join(', ')}</span>}
          </div>
        </div>
      )}

      <div className="border border-slate-200 rounded-xl p-4 space-y-2">
        <label className="block text-sm font-semibold text-slate-900">Richieste di riapertura dai negozi</label>
        <p className="text-xs text-slate-600">
          Quando un punto vendita chiede di riaprire una chiusura già confermata, la richiesta arriva negli avvisi del gestionale e a questi indirizzi,
          con negozio, giorno, motivo e il link alla giornata. Se lasci vuoto si usano i destinatari del report qui sopra.
        </p>
        <textarea value={form.reopenRecipients} onChange={(e) => set({ reopenRecipients: e.target.value })} rows={2} placeholder="amministrazione@azienda.it" className={inp} />
        <div className="text-xs text-slate-500">
          {reopenList.length === 0
            ? `Nessun indirizzo: la mail va ai ${recipientsList.length} destinatari del report`
            : `${reopenList.length} indirizz${reopenList.length === 1 ? 'o' : 'i'} valid${reopenList.length === 1 ? 'o' : 'i'}`}
          {invalidReopen.length > 0 && <span className="text-red-600"> · non validi: {invalidReopen.join(', ')}</span>}
        </div>
      </div>

      <div className="sm:w-1/2">
        <label className="block text-xs font-medium text-slate-600 mb-1">IVA per il confronto con il budget (%)</label>
        <input type="text" value={`${BUDGET_VAT_RATE} % (fissa)`} readOnly disabled className={`${inp} bg-slate-50 text-slate-600`} />
        <div className="text-xs mt-1 text-slate-500">Fissa al {BUDGET_VAT_RATE} % per tutte le aziende. Il budget dell'Inserimento rapido è netto IVA, le chiusure di cassa sono lorde: il budget del mese si confronta con gli incassi aggiungendo il {BUDGET_VAT_RATE} %.</div>
      </div>

      <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-4 space-y-3">
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={form.waEnabled} onChange={(e) => set({ waEnabled: e.target.checked })} className="w-5 h-5" />
          <span className="text-sm font-semibold text-slate-900">Invia anche su WhatsApp (versione breve)</span>
        </label>
        <p className="text-xs text-slate-600">
          Insieme alla mail, un messaggio di poche righe: una voce per negozio con incasso e scostamento dall'obiettivo,
          totale del giorno e del mese, negozi mancanti e anomalie. Parte dal numero WhatsApp aziendale (Twilio) con un modello approvato da Meta.
        </p>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Numeri WhatsApp (uno per riga, formato +39…)</label>
          <textarea value={form.waRecipients} onChange={(e) => set({ waRecipients: e.target.value })} rows={3} placeholder="+39 333 1234567" className={inp} />
          <div className="text-xs mt-1 text-slate-500">
            {phonesList.length} numer{phonesList.length === 1 ? 'o' : 'i'} valid{phonesList.length === 1 ? 'o' : 'i'}
            {invalidPhones.length > 0 && <span className="text-red-600"> · non validi: {invalidPhones.join(', ')}</span>}
          </div>
        </div>
        <button onClick={() => void sendTestWa()} disabled={testingWa || dirty || phonesList.length === 0}
          title={dirty ? 'Salva prima le modifiche' : 'Manda il messaggio di oggi ai numeri configurati'}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-emerald-300 text-emerald-800 text-sm font-medium disabled:opacity-50">
          {testingWa ? <Loader size={14} className="animate-spin" /> : <Send size={14} />}Prova WhatsApp
        </button>
      </div>

      <label className="flex items-center gap-3 cursor-pointer">
        <input type="checkbox" checked={form.sendOnEmpty} onChange={(e) => set({ sendOnEmpty: e.target.checked })} className="w-4 h-4" />
        <span className="text-sm text-slate-700">Invia anche nei giorni senza nessuna chiusura registrata (con i negozi mancanti in evidenza)</span>
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void save()} disabled={saving || !dirty}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium disabled:opacity-50">
          {saving ? <Loader size={14} className="animate-spin" /> : <Save size={14} />}Salva
        </button>
        <button onClick={() => void sendTest()} disabled={testing || dirty}
          title={dirty ? 'Salva prima le modifiche' : 'Manda la mail di oggi solo al tuo indirizzo'}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium disabled:opacity-50">
          {testing ? <Loader size={14} className="animate-spin" /> : <Send size={14} />}Invia una prova a me
        </button>
      </div>

      <div>
        <div className="text-xs font-semibold text-slate-600 mb-2">Ultimi invii</div>
        {logs.length === 0 ? <p className="text-xs text-slate-400">Nessun invio ancora registrato.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500"><tr><th className="text-left py-1 pr-3">Giorno</th><th className="text-left py-1 pr-3">Tipo</th><th className="text-left py-1 pr-3">Esito</th><th className="text-left py-1 pr-3">Destinatari</th><th className="text-left py-1">Dettaglio</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100">
                    <td className="py-1 pr-3 whitespace-nowrap">{l.report_date.split('-').reverse().join('/')}{l.sent_at ? ` ${new Date(l.sent_at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : ''}</td>
                    <td className="py-1 pr-3">{REPORT_KIND_LABELS[l.kind] ?? l.kind}</td>
                    <td className={`py-1 pr-3 font-medium ${l.status === 'sent' ? 'text-emerald-700' : l.status === 'failed' ? 'text-red-700' : 'text-slate-500'}`}>{REPORT_STATUS_LABELS[l.status] ?? l.status}{l.whatsapp_status ? ` · WhatsApp ${WA_STATUS_LABELS[l.whatsapp_status] ?? l.whatsapp_status}` : ''}</td>
                    <td className="py-1 pr-3">{(l.recipients ?? []).join(', ')}</td>
                    <td className="py-1 text-slate-500">{l.error ?? l.whatsapp_error ?? l.subject ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default function Impostazioni() {
  const { profile, loading: authLoading } = useAuth()
  const COMPANY_ID = profile?.company_id
  // Fail-safe: in assenza di un ruolo caricato NON si assume super_advisor (era un
  // "fail-open" che dava tutti i permessi a un profilo non caricato). Default = nessun
  // accesso; le sezioni compaiono solo per i ruoli davvero autorizzati.
  const userRole = profile?.role || ''
  const allowedSections = ROLE_PERMISSIONS[userRole] || []
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)

  const showToast = (msg: string, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }

  const sections = [
    { id: 'company', icon: Building2, title: 'Dati azienda', subtitle: 'Visura e compagine societaria', component: CompanySection },
    { id: 'users', icon: Users, title: 'Utenti', subtitle: 'Gestione utenti, ruoli e accessi', component: UserSection },
    { id: 'costs', icon: Tag, title: 'Voci del conto economico', subtitle: 'Il piano dei conti: serve a budget, conto economico e bilancio. Come si paga un tipo di spesa si decide nelle categorie di spesa dei fornitori (Scadenzario).', component: CostSection },
    { id: 'centri', icon: Shield, title: 'Centri di costo', subtitle: 'Punti vendita, sede, magazzino — entità di allocazione', component: CentriDiCostoSection },
    { id: 'sdi', icon: FileText, title: 'Fatturazione SDI', subtitle: 'Accreditamento, certificati e configurazione Sistema di Interscambio', component: SdiSection },
    { id: 'report', icon: Mail, title: 'Report incassi serale', subtitle: 'Mail automatica ogni sera con le chiusure di cassa di tutti i punti vendita', component: ReportSection },
  ]

  const [openSection, setOpenSection] = useState<string | null>('company')
  // una sezione aperta una volta resta montata anche chiusa: aprendone un'altra le modifiche non salvate
  // restano dove sono (revisione del 02/12/2026: prima la fisarmonica le buttava senza avviso)
  const [aperteUnaVolta, setAperteUnaVolta] = useState<Set<string>>(() => new Set(['company']))
  useEffect(() => { if (openSection) setAperteUnaVolta((s) => (s.has(openSection) ? s : new Set(s).add(openSection))) }, [openSection])

  return (
    <div className="min-h-screen bg-white">
      <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      <PageHeader title="Impostazioni" subtitle="Configurazione azienda, utenti e struttura costi" />

      {authLoading && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 flex items-center gap-3">
          <Loader size={20} className="text-slate-400 animate-spin shrink-0" />
          <p className="text-sm text-slate-600">Verifica permessi in corso…</p>
        </div>
      )}

      {!authLoading && allowedSections.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 flex items-center gap-3">
          <Lock size={20} className="text-amber-600 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-amber-800">Accesso limitato</p>
            <p className="text-xs text-amber-600">Il tuo ruolo ({userRole}) non ha permessi per modificare le impostazioni. Contatta un amministratore per richiedere l'accesso.</p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {sections.map(section => {
          const isOpen = openSection === section.id
          const Component = section.component
          const hasAccess = allowedSections.includes(section.id)
          return (
            <div key={section.id} className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden ${!hasAccess ? 'opacity-50' : ''}`}>
              <div className="p-5 flex items-center justify-between cursor-pointer hover:bg-slate-50/50 transition"
                onClick={() => hasAccess && setOpenSection(isOpen ? null : section.id)}>
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-lg ${hasAccess ? 'bg-slate-100 text-slate-600' : 'bg-slate-50 text-slate-300'}`}>
                    <section.icon size={20} />
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                      {section.title}
                      {!hasAccess && <Lock size={12} className="text-slate-400" />}
                    </div>
                    <div className="text-xs text-slate-400">{section.subtitle}</div>
                  </div>
                </div>
                {hasAccess && (isOpen ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />)}
              </div>
              {(isOpen || aperteUnaVolta.has(section.id)) && hasAccess && (
                <div className="border-t border-slate-100" hidden={!isOpen}>
                  <Component showToast={showToast} companyId={COMPANY_ID ?? undefined} />
                </div>
              )}
            </div>
          )
        })}
      </div>

      <ToastBar toast={toast} />
      </div>
    </div>
  )
}
