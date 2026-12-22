import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useCompany } from '../hooks/useCompany'
import { useCompanyLabels, labelsDa, type CompanyLabels } from '../hooks/useCompanyLabels'
import { useOutlets } from '../hooks/useOutlets'
import { getCurrentTenant } from '../lib/tenants'
import { inizialiTenant } from '../lib/tenantBranding'
import {
  LayoutDashboard, Presentation, Store, FileText, Users, Settings, LogOut,
  ChevronDown, ChevronRight, Landmark, BarChart3, GitCompare, Target,
  CalendarClock, UserCheck, Sparkles, Activity, Sliders,
  Upload, FolderArchive, TrendingUp, ChevronsUpDown, Building,
  Menu, X, ChevronsLeft, ChevronsRight,
  MessageSquare, RefreshCw, ClipboardList, Wallet, Receipt, Percent, Scale, DoorOpen,
  LucideIcon,
  CalendarDays,
} from 'lucide-react'
import { useState, useRef, useEffect, useMemo, createContext, useContext } from 'react'

// ─── MOBILE CONTEXT ────────────────────────────────────────────
interface SidebarContextValue {
  mobileOpen: boolean
  setMobileOpen: (v: boolean) => void
}

const SidebarContext = createContext<SidebarContextValue>({ mobileOpen: false, setMobileOpen: () => {} })
export function useSidebar() { return useContext(SidebarContext) }
export { SidebarContext }

// ─── NAVIGATION STRUCTURE (grouped by area) ────────────────────
interface NavItem {
  to: string
  icon: LucideIcon
  label: string
  roles: string[]
  badgeKey?: string
  /** La voce compare anche fuori da `roles` quando il suo pallino e' acceso (giro dei turni, 601). */
  ancheConBadge?: boolean
  /**
   * Numero minimo di outlet operativi richiesto perché la voce sia
   * visibile. Esempi:
   *   - "Confronto {Plural}" → minOutlets: 2 (1 outlet → nulla da confrontare)
   *   - "Divisione Fornitori" → minOutlets: 2 (l'allocazione fornitori ha senso
   *     solo se ci sono più centri di costo operativi)
   * Default: 0 (sempre visibile).
   */
  minOutlets?: number
}

interface NavSection {
  key: string
  label: string
  items: NavItem[]
}

// Le sezioni della sidebar sono costruite dinamicamente perché alcune label
// dipendono dalla terminologia del tenant (es. "Outlet" per NZ vs "Negozi"
// per Made vs "Boutique" per cliente futuro). I nomi tecnici delle route
// (`/outlet`, `/confronto-outlet`, `/margini`) restano invariati.
function buildSections(labels: CompanyLabels): NavSection[] {
  const posPlural = labels.pointOfSalePlural
  const posSingular = labels.pointOfSale
  return [
    {
      key: 'cruscotto',
      label: 'Cruscotto',
      items: [
        { to: '/', icon: LayoutDashboard, label: 'Dashboard', roles: ['super_advisor', 'ceo', 'cfo', 'coo', 'contabile'] },
        // Anche la contabilità (Patrizio, 17/12/2026)
        { to: '/relazione-soci', icon: Presentation, label: 'Relazione ai soci', roles: ['super_advisor', 'ceo', 'contabile'] },
      ],
    },
    {
      key: 'finanza',
      label: 'Finanza',
      items: [
        { to: '/banche', icon: Landmark, label: 'Banche', badgeKey: 'banche-domande', roles: ['super_advisor', 'ceo', 'cfo', 'contabile'] },
        // Classifica i movimenti di banca: sta con Banche, non fra le analisi (Patrizio, 03/12/2026)
        { to: '/ai-categorie', icon: Sparkles, label: 'Categorie movimenti (AI)', roles: ['super_advisor', 'cfo'] },
        { to: '/cash-flow', icon: TrendingUp, label: 'Cashflow', roles: ['super_advisor', 'ceo', 'cfo'] },
        // «Finanziario»: nei Turni c'è «Fabbisogno e traffico», che parla di persone
        { to: '/fabbisogno', icon: Scale, label: 'Fabbisogno finanziario', roles: ['super_advisor', 'ceo', 'cfo', 'contabile'] },
        { to: '/conto-economico', icon: BarChart3, label: 'Conto Economico', roles: ['super_advisor', 'ceo', 'cfo'] },
      ],
    },
    {
      key: 'outlet',
      label: `${posPlural} & Performance`,
      items: [
        { to: '/outlet', icon: Store, label: posSingular, roles: ['super_advisor', 'ceo', 'coo'] },
        { to: '/confronto-outlet', icon: GitCompare, label: `Confronto ${posPlural}`, roles: ['super_advisor', 'ceo', 'cfo'], minOutlets: 2 },
        { to: '/budget', icon: Target, label: 'Budget & Controllo', roles: ['super_advisor', 'ceo', 'cfo'] },
        // Specchietto incassi: la cassiera (operatore_cassa) vede SOLO la chiusura;
        // chi amministra vede il riepilogo mensile e configura i canali.
        { to: '/chiusura-cassa', icon: Wallet, label: 'Chiusura cassa', roles: ['super_advisor', 'contabile', 'operatore_cassa'] },
        // Giro del piano turni (03/12/2026): la referente lo guarda dal telefono del negozio, con il suo PIN
        // con il pallino la vede anche la referente o la vice che entra con il suo profilo (Patrizio, 22/12/2026)
        { to: '/turni-negozio', icon: CalendarDays, label: 'Turni del negozio', roles: ['operatore_cassa'], badgeKey: 'giro-referente', ancheConBadge: true },
        { to: '/incassi-giornalieri', icon: Receipt, label: 'Incassi giornalieri', roles: ['super_advisor', 'ceo', 'cfo', 'contabile'] },
        // Report MODA (Patrizio, 24/11/2026): carica chi tiene l'organico, la responsabile vede solo il suo negozio.
        { to: '/vendite-ingressi', icon: DoorOpen, label: 'Vendite e ingressi', roles: ['super_advisor', 'ceo', 'cfo', 'coo', 'contabile', 'responsabile'] },
      ],
    },
    {
      key: 'ciclo_passivo',
      label: 'Ciclo Passivo',
      items: [
        { to: '/fornitori', icon: Users, label: 'Fornitori', roles: ['super_advisor', 'cfo', 'contabile'] },
        { to: '/fatturazione', icon: FileText, label: 'Fatturazione', badgeKey: 'fatt-anomalie', roles: ['super_advisor', 'cfo', 'contabile'] },
        { to: '/scadenzario', icon: CalendarClock, label: 'Scadenzario', badgeKey: 'scadenzario', roles: ['super_advisor', 'ceo', 'cfo', 'contabile'] },
        { to: '/scadenze-fiscali', icon: Landmark, label: 'Scadenze fiscali', roles: ['super_advisor', 'ceo', 'cfo', 'contabile'] },
        { to: '/storico-distinte', icon: ClipboardList, label: 'Storico Distinte', roles: ['super_advisor', 'cfo', 'contabile'] },
        { to: '/liquidazione-iva', icon: Percent, label: 'Liquidazione IVA', roles: ['super_advisor', 'ceo', 'cfo', 'contabile'] },
      ],
    },
    {
      key: 'risorse',
      label: 'Risorse',
      items: [
        { to: '/dipendenti', icon: UserCheck, label: 'Dipendenti', badgeKey: 'giro-azienda', roles: ['super_advisor', 'ceo', 'cfo', 'coo', 'contabile'] },
        // Responsabile di negozio o area manager: solo la sua pagina (migration 378)
        { to: '/responsabile', icon: UserCheck, label: 'Presenze e ferie', roles: ['responsabile'] },
      ],
    },
    {
      key: 'ai_analytics',
      label: 'Analisi',
      items: [
        { to: '/produttivita', icon: Activity, label: 'Produttività', roles: ['super_advisor', 'ceo', 'coo'] },
        { to: '/scenario', icon: Sliders, label: 'Scenario Planning', roles: ['super_advisor', 'ceo'] },
      ],
    },
    {
      key: 'sistema',
      label: 'Sistema',
      items: [
        { to: '/import-hub', icon: Upload, label: 'Import Hub', roles: ['super_advisor', 'cfo', 'contabile'] },
        { to: '/archivio', icon: FolderArchive, label: 'Archivio Documenti', roles: ['super_advisor', 'cfo', 'contabile'] },
        { to: '/report-sincronizzazioni', icon: RefreshCw, label: 'Report Sincronizzazioni', roles: ['super_advisor'] },
        { to: '/impostazioni', icon: Settings, label: 'Impostazioni', roles: ['super_advisor'] },
      ],
    },
    {
      key: 'supporto',
      label: 'Supporto',
      items: [
        // Segnalazioni: Sabrina/Veronica aprono ticket per bug o nuove funzioni.
        // Visibile a TUTTI i ruoli operativi — chiunque incontri un problema
        // deve poter aprire una segnalazione senza chiedere permesso.
        { to: '/ticket', icon: MessageSquare, label: 'Segnalazioni', badgeKey: 'ticket-unseen', roles: ['super_advisor', 'ceo', 'cfo', 'coo', 'contabile', 'budget_approver'] },
        // Dal 03/12/2026 niente piu' «Admin Segnalazioni»: gli strumenti del
        // super_advisor (selezione multipla, importa, esporta, tempi di
        // risposta) stanno nella stessa pagina /ticket.
      ],
    },
  ]
}

// ─── BREADCRUMB MAP (factory esposto a Layout.tsx) ─────────────
// Dipende da `labels` perché alcuni titoli pagina sono terminology-driven.
export function buildBreadcrumbMap(
  labels: CompanyLabels,
): Record<string, { section: string; page: string }> {
  const posPlural = labels.pointOfSalePlural
  const posSingular = labels.pointOfSale
  const sectionPos = `${posPlural} & Performance`
  return {
    '/': { section: 'Cruscotto', page: 'Dashboard' },
    '/relazione-soci': { section: 'Cruscotto', page: 'Relazione ai soci' },
    '/banche': { section: 'Finanza', page: 'Banche' },
    '/cash-flow': { section: 'Finanza', page: 'Cashflow' },
    '/fabbisogno': { section: 'Finanza', page: 'Fabbisogno finanziario' },
    '/conto-economico': { section: 'Finanza', page: 'Conto Economico' },
    '/outlet': { section: sectionPos, page: posSingular },
    '/confronto-outlet': { section: sectionPos, page: `Confronto ${posPlural}` },
    '/budget': { section: sectionPos, page: 'Budget & Controllo' },
    '/chiusura-cassa': { section: sectionPos, page: 'Chiusura cassa' },
    '/turni-negozio': { section: sectionPos, page: 'Turni del negozio' },
    '/incassi-giornalieri': { section: sectionPos, page: 'Incassi giornalieri' },
    '/fornitori': { section: 'Ciclo Passivo', page: 'Fornitori' },
    '/fatturazione': { section: 'Ciclo Passivo', page: 'Fatturazione' },
    '/scadenzario': { section: 'Ciclo Passivo', page: 'Scadenzario' },
    '/scadenze-fiscali': { section: 'Ciclo Passivo', page: 'Scadenze fiscali' },
    '/storico-distinte': { section: 'Ciclo Passivo', page: 'Storico Distinte' },
    '/liquidazione-iva': { section: 'Ciclo Passivo', page: 'Liquidazione IVA' },
    '/dipendenti': { section: 'Risorse', page: 'Dipendenti' },
    '/ai-categorie': { section: 'Finanza', page: 'Categorie movimenti (AI)' },
    '/produttivita': { section: 'Analisi', page: 'Produttività' },
    '/scenario': { section: 'Analisi', page: 'Scenario Planning' },
    '/import-hub': { section: 'Sistema', page: 'Import Hub' },
    '/archivio': { section: 'Sistema', page: 'Archivio Documenti' },
    '/report-sincronizzazioni': { section: 'Sistema', page: 'Report Sincronizzazioni' },
    '/impostazioni': { section: 'Sistema', page: 'Impostazioni' },
    '/ticket': { section: 'Supporto', page: 'Segnalazioni' },
  }
}

/**
 * @deprecated Usa `buildBreadcrumbMap(labels)` con `useCompanyLabels()`.
 * Manteniamo questa export per backward compatibility con eventuali consumer
 * legacy che importano `BREADCRUMB_MAP` come costante. Le label terminology-
 * driven qui sono in italiano "default" (Outlet/Confronto Outlet/Margini Outlet)
 * — coerenti con NZ in produzione, ma non cambiano per Made/Zago.
 */
export const BREADCRUMB_MAP: Record<string, { section: string; page: string }> =
  buildBreadcrumbMap(labelsDa('Outlet'))

// ─── HELPER: find which section key contains a given path ──────
function findSectionKeyForPath(path: string, sections: NavSection[]): string | null {
  for (const section of sections) {
    if (section.items.some(item => item.to === path || (item.to !== '/' && path.startsWith(item.to)))) {
      return section.key
    }
  }
  return null
}

interface SidebarProps {
  mobileOpen: boolean
  setMobileOpen: (v: boolean) => void
  badges?: Record<string, number>
}

export default function Sidebar({ mobileOpen, setMobileOpen, badges = {} }: SidebarProps) {
  const { profile, signOut } = useAuth()
  const { company, companies, switchCompany } = useCompany()
  const labels = useCompanyLabels()
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const role = profile?.role || 'ceo'

  // Escape chiude il drawer mobile (prima si chiudeva solo col tap sull'overlay)
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [mobileOpen, setMobileOpen])

  // Back di Android: all'apertura del drawer si pusha uno stato nello history,
  // così il tasto indietro chiude il drawer invece di cambiare pagina. Se il
  // drawer si chiude in altro modo (overlay, X, Escape) lo stato pushato viene
  // consumato con history.back(); dopo una navigazione interna lo stato in cima
  // non è più il nostro e non si tocca nulla.
  useEffect(() => {
    if (!mobileOpen) return
    window.history.pushState({ ...(window.history.state || {}), sidebarDrawer: true }, '')
    const onPop = () => setMobileOpen(false)
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if ((window.history.state as { sidebarDrawer?: boolean } | null)?.sidebarDrawer) window.history.back()
    }
  }, [mobileOpen, setMobileOpen])

  const roleLabels: Record<string, string> = {
    super_advisor: 'Super Advisor',
    ceo: 'CEO', cfo: 'CFO', coo: 'COO',
    contabile: 'Contabile',
    budget_approver: 'Approvatore Budget',
    viewer: 'Sola lettura',
    operatore_cassa: 'Operatore cassa',
    responsabile: 'Referente',
  }

  // Ruolo 'viewer' (sola lettura): vede le pagine dati, nessuna scrittura.
  // La sicurezza vera è lato DB: la migration 20260918_240 mette una policy
  // RESTRICTIVE su INSERT/UPDATE/DELETE di ogni tabella con RLS attiva, quindi
  // al viewer la scrittura è negata anche chiamando l'API direttamente. Qui
  // decidiamo solo cosa mostrare nel menu. Restano escluse le pagine che
  // esistono per scrivere o per amministrare: Impostazioni, Import Hub, AI
  // Categorie, Chiusura cassa, Report Sincronizzazioni (gli strumenti admin
  // delle Segnalazioni compaiono solo al super_advisor dentro /ticket).
  const VIEWER_ROUTES = new Set<string>([
    '/', '/banche', '/cash-flow', '/fabbisogno', '/conto-economico', '/outlet',
    '/confronto-outlet', '/budget', '/fornitori', '/fatturazione',
    '/scadenzario', '/produttivita', '/scenario',
    '/dipendenti', '/ticket',
    // Consultazione pura: leggere il documento o il riepilogo, senza toccarlo.
    '/archivio', '/storico-distinte', '/liquidazione-iva', '/incassi-giornalieri',
  ])

  // Outlet count del tenant attivo: serve per nascondere voci che hanno
  // senso solo con >=2 punti vendita (Confronto, Divisione Fornitori).
  // Su tenant con 0 outlet non si entra qui (l'OnboardingGate redirige al
  // wizard prima di renderizzare Layout/Sidebar), quindi non gestiamo lo
  // stato di loading.
  const { outlets: tenantOutlets } = useOutlets()
  const outletCount = tenantOutlets.length

  // Filter sections by role + minOutlets; sezioni rifatte ad ogni cambio
  // terminologia o count outlet.
  const allSections = useMemo(() => buildSections(labels), [labels])
  // cambia solo quando un pallino si accende o si spegne, non a ogni nuovo oggetto badges
  const badgeAccesi = Object.entries(badges).filter(([, v]) => v > 0).map(([k]) => k).sort().join(',')
  const sections = useMemo(() => {
    return allSections
      .map(section => ({
        ...section,
        items: section.items.filter(item =>
          (item.roles.includes(role) || (role === 'viewer' && VIEWER_ROUTES.has(item.to))
            || (item.ancheConBadge && !!item.badgeKey && (badges[item.badgeKey] ?? 0) > 0))
            && (item.minOutlets == null || outletCount >= item.minOutlets),
        ),
      }))
      .filter(section => section.items.length > 0)
  }, [role, allSections, outletCount, badgeAccesi])

  // Determine which section contains the active route
  const activeSectionKey = useMemo(() => {
    return findSectionKeyForPath(location.pathname, sections)
  }, [location.pathname, sections])

  // Expanded sections state
  const [expandedSections, setExpandedSections] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('nz_sidebar_expanded')
      if (saved) return new Set(JSON.parse(saved) as string[])
    } catch { /* ignore */ }
    const initial = new Set(allSections.map(s => s.key))
    return initial
  })

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCompanyDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Close mobile sidebar on navigation
  useEffect(() => {
    if (mobileOpen) setMobileOpen(false)
  }, [location.pathname])

  // Colore del tenant attivo: lo stesso della banda in alto, così New Zago e Zago non si confondono.
  const tenantColore = getCurrentTenant().accentBg

  // Stesse iniziali dell'icona della scheda e della pagina d'accesso (tenantBranding)
  const companyAbbrev = company?.name ? inizialiTenant(company.name) : '...'

  const toggleSection = (key: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      try { localStorage.setItem('nz_sidebar_expanded', JSON.stringify([...next])) } catch { /* ignore */ }
      return next
    })
  }

  const renderNavItem = (item: NavItem, isCollapsedMode = false) => {
    const badge = item.badgeKey ? badges[item.badgeKey] : null

    if (isCollapsedMode) {
      return (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          title={item.label}
          className={({ isActive }) =>
            `flex items-center justify-center w-10 h-10 rounded-lg transition ${
              isActive
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`
          }
        >
          <div className="relative">
            <item.icon size={18} />
            {badge != null && badge > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white leading-none">
                {badge > 99 ? '99+' : badge}
              </span>
            )}
          </div>
        </NavLink>
      )
    }

    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        className={({ isActive }) =>
          `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition ${
            isActive
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`
        }
      >
        <item.icon size={18} className="shrink-0" />
        <span className="truncate flex-1" title={item.label}>{item.label}</span>
        {badge != null && badge > 0 && (
          <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white leading-none shrink-0">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </NavLink>
    )
  }

  // ─── COLLAPSED SIDEBAR (icon-only mode) ──────────────────────
  const collapsedContent = (
    <>
      <div className="p-2 border-b border-slate-700/50 shrink-0 flex flex-col items-center gap-2">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0" style={{ background: tenantColore }}>
          {companyAbbrev}
        </div>
      </div>
      <nav className="flex-1 py-3 px-1.5 overflow-y-auto flex flex-col items-center gap-1">
        {sections.map(section => (
          <div key={section.key} className="flex flex-col items-center gap-1">
            {section.items.map(item => renderNavItem(item, true))}
            <div className="w-5 h-px bg-slate-700/50 my-1" />
          </div>
        ))}
      </nav>
      <div className="p-2 border-t border-slate-700/50 shrink-0 flex flex-col items-center gap-2">
        <button
          onClick={signOut}
          title="Esci"
          className="p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition"
        >
          <LogOut size={18} />
        </button>
        <button
          onClick={() => setCollapsed(false)}
          title="Espandi sidebar"
          className="p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition"
        >
          <ChevronsRight size={18} />
        </button>
      </div>
    </>
  )

  // ─── EXPANDED SIDEBAR ────────────────────────────────────────
  const expandedContent = (
    <>
      <div className="p-3 border-b border-slate-700/50 shrink-0">
        <div className="flex items-center justify-between">
          <div className="relative flex-1 mr-2" ref={dropdownRef}>
            <button
              onClick={() => companies.length > 1 && setCompanyDropdownOpen(!companyDropdownOpen)}
              className={`flex items-center gap-2 w-full px-2 py-1.5 rounded-lg transition text-left ${
                companies.length > 1 ? 'hover:bg-slate-800 cursor-pointer' : 'cursor-default'
              }`}
            >
              <div className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0" style={{ background: tenantColore }}>
                {companyAbbrev}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm truncate" title={company?.name || 'Caricamento...'}>{company?.name || 'Caricamento...'}</div>
                {company?.vat_number && (
                  <div className="text-[10px] text-slate-400 truncate" title={`P.IVA ${company.vat_number}`}>P.IVA {company.vat_number}</div>
                )}
              </div>
              {companies.length > 1 && (
                <ChevronsUpDown size={14} className="text-slate-400 shrink-0" />
              )}
            </button>

            {companyDropdownOpen && companies.length > 1 && (
              <div className="absolute left-0 right-0 mt-1 bg-slate-800 border border-slate-600 rounded-lg shadow-xl z-50 py-1 max-h-60 overflow-y-auto">
                {companies.map((c: { id: string; name: string }) => (
                  <button
                    key={c.id}
                    onClick={() => { switchCompany(c.id); setCompanyDropdownOpen(false) }}
                    className={`flex items-center gap-2 w-full px-3 py-2 text-left text-sm transition ${
                      c.id === company?.id ? 'bg-blue-600/20 text-blue-300' : 'text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <Building size={14} />
                    <span className="truncate" title={c.name}>{c.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            title="Chiudi menu"
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition shrink-0 md:hidden"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <nav className="flex-1 py-3 px-2 overflow-y-auto space-y-0.5">
        {sections.map(section => {
          const isOpen = expandedSections.has(section.key)
          const hasActiveItem = activeSectionKey === section.key

          return (
            <div key={section.key}>
              <button
                onClick={() => toggleSection(section.key)}
                aria-expanded={isOpen}
                className={`flex items-center justify-between w-full px-3 py-2 mt-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition ${
                  hasActiveItem
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-500 hover:text-slate-300'
                } hover:bg-slate-800/50`}
              >
                <span>{section.label}</span>
                {isOpen
                  ? <ChevronDown size={13} className="shrink-0" />
                  : <ChevronRight size={13} className="shrink-0" />
                }
              </button>
              <div
                className="overflow-hidden transition-all duration-200 ease-in-out"
                style={{
                  maxHeight: isOpen ? `${section.items.length * 44 + 4}px` : '0px',
                  opacity: isOpen ? 1 : 0,
                }}
              >
                <div className="space-y-0.5 mt-0.5 ml-1">
                  {section.items.map(item => renderNavItem(item))}
                </div>
              </div>
            </div>
          )
        })}
      </nav>

      <div className="p-3 border-t border-slate-700/50 shrink-0">
        <div className="mb-2 px-2">
          <div className="text-sm font-medium truncate">{profile?.first_name} {profile?.last_name}</div>
          {profile?.email && <div className="text-xs text-slate-300 truncate" title={profile.email}>{profile.email}</div>}
          <div className="text-xs text-slate-400">{roleLabels[profile?.role as string]}</div>
        </div>
        <div className="flex items-center justify-between">
          <button
            onClick={signOut}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <LogOut size={18} />
            <span>Esci</span>
          </button>
          <button
            onClick={() => setCollapsed(true)}
            title="Comprimi sidebar"
            className="hidden md:flex p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <ChevronsLeft size={16} />
          </button>
        </div>
      </div>
    </>
  )

  return (
    <>
      <aside
        className={`hidden md:flex h-screen bg-slate-900 text-white flex-col shrink-0 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        {collapsed ? collapsedContent : expandedContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu di navigazione">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-72 bg-slate-900 text-white flex flex-col shadow-2xl overscroll-contain">
            {expandedContent}
          </aside>
        </div>
      )}
    </>
  )
}
