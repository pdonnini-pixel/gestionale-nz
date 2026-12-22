import React from 'react'
import { Outlet, useLocation, NavLink, useNavigate } from 'react-router-dom'
import { useState, useEffect, useMemo, useRef } from 'react'
import Sidebar, { buildBreadcrumbMap } from './Sidebar'
import { useCompanyLabels } from '../hooks/useCompanyLabels'
import NotificationBell from './NotificationBell'
import HelpPanel from './HelpPanel'
import GlobalSearch from './GlobalSearch'
import TruncationTooltip from './TruncationTooltip'
import { useAuth } from '../hooks/useAuth'
import { usePeriod } from '../hooks/usePeriod'
import { getCurrentTenant } from '../lib/tenants'
import AvvisoGiroTurni from './AvvisoGiroTurni'
import { giriDaFare, EVENTO_GIRO, type GiriDaFare } from '../lib/giroTurniDb'
import {
  Menu, Search, ChevronRight,
  LayoutDashboard, Store, Receipt, User, Wallet,
  UserCircle, Settings, LogOut, Building2, UserCheck, DoorOpen,
  CalendarDays,
} from 'lucide-react'

// ─── TENANT BADGE ─────────────────────────────────────────────
// Banda colorata sempre visibile in cima all'app: serve a Sabrina/Veronica
// (che lavorano su 3 tenant nello stesso flusso) per non confondere su quale
// tenant stanno operando. Mitigazione esplicita della "trappola n°1 day 1"
// in CLAUDE.md (§Trappole multi-tenant).
function TenantBadge() {
  const tenant = getCurrentTenant()
  return (
    <div
      className="h-7 shrink-0 flex items-center px-3 sm:px-4 text-white text-xs font-semibold gap-2"
      style={{ background: tenant.accentBg }}
      title={`Stai operando sul tenant ${tenant.displayName}. Per cambiare tenant, apri una nuova tab con un altro subdomain.`}
    >
      <Building2 size={14} className="opacity-90 shrink-0" />
      <span className="opacity-90">Tenant attivo:</span>
      <span className="font-bold tracking-wide truncate" title={tenant.displayName}>{tenant.displayName}</span>
      <span className="ml-auto opacity-80 truncate">
        <span className="hidden md:inline">Per cambiare tenant, apri una nuova tab.</span>
        <span className="md:hidden">Cambio tenant: nuova tab</span>
      </span>
    </div>
  )
}

// ─── PERIOD SELECTOR ──────────────────────────────────────────
function PeriodSelector() {
  const { year, setYear } = usePeriod()
  const currentYear = new Date().getFullYear()
  const years = [currentYear - 2, currentYear - 1, currentYear]

  return (
    <div className="flex items-center gap-1">
      {/* Year pills */}
      <div className="hidden sm:flex items-center gap-0.5 bg-slate-100 rounded-lg p-0.5">
        {years.map(y => (
          <button
            key={y}
            onClick={() => setYear(y)}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
              year === y ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {y}
          </button>
        ))}
      </div>
      {/* Mobile: year dropdown */}
      <select
        value={year}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setYear(Number(e.target.value))}
        className="sm:hidden px-2 py-1 text-xs font-semibold bg-slate-100 border-0 rounded-lg text-slate-700"
      >
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  )
}

// ─── BREADCRUMB ───────────────────────────────────────────────
function Breadcrumb() {
  const location = useLocation()
  const labels = useCompanyLabels()
  const path = '/' + location.pathname.split('/').filter(Boolean).join('/')
  const breadcrumbMap = useMemo(() => buildBreadcrumbMap(labels), [labels])
  const crumb = breadcrumbMap[path === '/' ? '/' : path]

  if (!crumb || path === '/') return null

  return (
    <nav className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 px-1">
      <span className="text-slate-400">{crumb.section}</span>
      <ChevronRight size={12} className="text-slate-300" />
      <span className="text-slate-700 font-medium">{crumb.page}</span>
    </nav>
  )
}

// ─── BOTTOM NAV (Mobile) ──────────────────────────────────────
function BottomNav({ badges = {} }: { badges?: Record<string, number> }) {
  // Terminologia del tenant (es. "Outlet" su NZ, altro su Made/Zago)
  const labels = useCompanyLabels()
  const { profile } = useAuth()
  // L'account di negozio (operatore_cassa) ha due sole voci: chiusura e profilo.
  const items = profile?.role === 'responsabile'
    ? [
        { to: '/responsabile', icon: UserCheck, label: 'Presenze e ferie', end: false },
        { to: '/vendite-ingressi', icon: DoorOpen, label: 'Vendite', end: false },
        { to: '/profilo', icon: User, label: 'Profilo', end: false },
      ]
    : profile?.role === 'operatore_cassa'
    ? [
        { to: '/chiusura-cassa', icon: Wallet, label: 'Chiusura cassa', end: false },
        { to: '/turni-negozio', icon: CalendarDays, label: 'Turni', end: false, badgeKey: 'giro-referente' },
        { to: '/profilo', icon: User, label: 'Profilo', end: false },
      ]
    : [
        { to: '/', icon: LayoutDashboard, label: 'Home', end: true },
        { to: '/outlet', icon: Store, label: labels.pointOfSale, end: false },
        { to: '/scadenzario', icon: Receipt, label: 'Scadenze', end: false },
        { to: '/profilo', icon: User, label: 'Profilo', end: false },
      ]
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-40 safe-area-pb">
      <div className="flex items-center justify-around h-14">
        {items.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 flex-1 py-1 transition ${
                isActive ? 'text-blue-600' : 'text-slate-400'
              }`
            }
          >
            <span className="relative">
              <item.icon size={20} />
              {'badgeKey' in item && (badges[item.badgeKey as string] ?? 0) > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white leading-none">
                  {badges[item.badgeKey as string]}
                </span>
              )}
            </span>
            <span className="text-[10px] font-medium">{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

// ─── PROFILE MENU ─────────────────────────────────────────────
function ProfileMenu() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onEsc)
    }
  }, [open])

  const initials = (profile?.first_name?.[0] || '') + (profile?.last_name?.[0] || '')
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')

  async function handleSignOut() {
    setOpen(false)
    await signOut()
    navigate('/login', { replace: true })
  }

  function go(path: string) {
    setOpen(false)
    navigate(path)
  }

  return (
    <div className="relative hidden sm:block" ref={ref}>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen(o => !o) }}
        className="flex items-center gap-2 pl-2 border-l border-slate-200 ml-1 py-1 pr-2 rounded-r-lg hover:bg-slate-50 transition cursor-pointer"
        title={fullName || 'Profilo'}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-xs font-bold text-blue-700 pointer-events-none">
          {initials || <User size={14} />}
        </div>
        {/* Nome e mail sempre in vista: si capisce con quale profilo si e' dentro (Patrizio, 18/12/2026) */}
        <span className="hidden lg:flex flex-col items-start leading-tight pointer-events-none max-w-[16rem]">
          <span className="text-sm text-slate-700 font-medium truncate max-w-full">{fullName || 'Utente'}</span>
          {profile?.email && <span className="text-[11px] text-slate-500 truncate max-w-full">{profile.email}</span>}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1 w-56 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-[60]"
        >
          <div className="px-3 py-2 border-b border-slate-100">
            <div className="text-sm font-semibold text-slate-900 truncate">
              {fullName || 'Utente'}
            </div>
            {profile?.email && (
              <div className="text-xs text-slate-500 truncate" title={profile.email}>{profile.email}</div>
            )}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => go('/profilo')}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition"
          >
            <UserCircle size={16} className="text-slate-400" />
            Profilo
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => go('/impostazioni')}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition"
          >
            <Settings size={16} className="text-slate-400" />
            Impostazioni azienda
          </button>
          <div className="border-t border-slate-100 my-1" />
          <button
            type="button"
            role="menuitem"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition"
          >
            <LogOut size={16} />
            Esci
          </button>
        </div>
      )}
    </div>
  )
}

// ─── LAYOUT ───────────────────────────────────────────────────
export default function Layout() {
  const location = useLocation()
  const { profile } = useAuth()
  const isViewer = profile?.role === 'viewer'
  // Account di negozio: niente ricerca globale ne' campanella (la RLS gli
  // nasconde comunque fornitori, fatture, movimenti e avvisi aziendali).
  const isCashOperator = profile?.role === 'operatore_cassa'
  // Responsabile di negozio: niente ricerca globale (la campanella resta, con i suoi avvisi)
  const isResponsabile = profile?.role === 'responsabile'
  // Il selettore anno/periodo globale va mostrato SOLO dove ha davvero effetto.
  // Su queste pagine cambiare anno non filtra nulla (non consumano usePeriod):
  // mostrarlo ingannava l'utente (stesso problema gia' risolto per lo Scadenzario).
  // Lo nascondiamo qui; resta attivo sulle pagine che filtrano per periodo.
  const path = '/' + location.pathname.split('/').filter(Boolean).join('/')
  const NO_PERIOD_PATHS = new Set([
    '/scadenzario', '/scadenze-fiscali', '/impostazioni', '/archivio',
    '/import-hub', '/storico-distinte', '/report-sincronizzazioni',
    '/profilo', '/ai-categorie', '/chiusura-cassa', '/turni-negozio', '/incassi-giornalieri',
  ])
  const hidePeriodSelector = NO_PERIOD_PATHS.has(path) || path.startsWith('/ticket')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  // Badge sidebar: numero ticket dell'autore con aggiornamenti non visti.
  // Si ricarica all'avvio, e ogni volta che il dettaglio ticket emette
  // l'evento 'ticket-seen' (dopo che l'autore l'ha aperto).
  const [ticketUnseen, setTicketUnseen] = useState(0)
  // Badge Fatturazione: anomalie di configurazione pagamento fornitore aperte
  // (stato condiviso azienda). Sparisce solo quando risolte.
  const [fattAnomalie, setFattAnomalie] = useState(0)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !isCashOperator && !isResponsabile) {
        e.preventDefault()
        setSearchOpen(prev => !prev)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  // Badge «Segnalazioni»: numero di segnalazioni ANCORA APERTE dell'autore
  // (stato 'aperto' o 'in_corso'). Prima contava gli «aggiornamenti non
  // visti» e restava acceso anche su ticket già risolti o chiusi: un badge
  // sempre acceso su cose chiuse insegna a ignorarlo. La risoluzione ora
  // avvisa l'autore con la campanella e una mail (migration 225).
  const authorId = profile?.id ?? null
  useEffect(() => {
    if (!authorId) { setTicketUnseen(0); return }
    const uid = authorId
    async function fetchOpenTickets() {
      try {
        const { supabase } = await import('../lib/supabase')
        const { count, error } = await supabase
          .from('tickets')
          .select('id', { count: 'exact', head: true })
          .eq('autore_id', uid)
          .in('stato', ['aperto', 'in_corso'])
        if (error) { console.warn('[ticket-aperti]', error.message); return }
        setTicketUnseen(count || 0)
      } catch (e) {
        console.warn('[ticket-aperti]', e)
      }
    }
    void fetchOpenTickets()
    // Ricalcola dopo che l'autore ha aperto un ticket (mark_ticket_seen)
    function onSeen() { void fetchOpenTickets() }
    window.addEventListener('ticket-seen', onSeen)
    // Refresh periodico ogni 60s (ticket aperti o risolti mentre l'app è aperta)
    const t = setInterval(fetchOpenTickets, 60_000)
    return () => { window.removeEventListener('ticket-seen', onSeen); clearInterval(t) }
  }, [authorId])

  useEffect(() => {
    async function fetchAnomalie() {
      try {
        const { supabase } = await import('../lib/supabase')
        // Tabella non ancora nei tipi generati (database.ts): cast minimale.
        const sb = supabase as unknown as {
          from: (t: string) => {
            select: (c: string, o?: unknown) => {
              eq: (col: string, val: string) => Promise<{ count: number | null; error: unknown }>
            }
          }
        }
        const { count, error } = await sb
          .from('payment_import_anomalies')
          .select('id', { count: 'exact', head: true })
          .eq('stato', 'aperta')
        if (!error && typeof count === 'number') setFattAnomalie(count)
      } catch (e) {
        console.warn('[fatt-anomalie]', e)
      }
    }
    void fetchAnomalie()
    // Ricalcola quando un'anomalia viene risolta dal pannello Fatturazione
    function onResolved() { void fetchAnomalie() }
    window.addEventListener('fatt-anomalia-risolta', onResolved)
    const t = setInterval(fetchAnomalie, 60_000)
    return () => { window.removeEventListener('fatt-anomalia-risolta', onResolved); clearInterval(t) }
  }, [])

  // Domande aperte di Documenti banca (R28): il numerino su Banche dice a chi
  // lavora la banca che c'e' qualcosa a cui rispondere, senza entrare a cercarlo.
  const [bancheDomande, setBancheDomande] = useState(0)
  useEffect(() => {
    async function fetchDomande() {
      try {
        const { supabase } = await import('../lib/supabase')
        const { count, error } = await supabase
          .from('bank_document_questions')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'aperta')
        if (!error && typeof count === 'number') setBancheDomande(count)
      } catch (e) {
        console.warn('[banche-domande]', e)
      }
    }
    void fetchDomande()
    function onChange() { void fetchDomande() }
    window.addEventListener('banche-domande-aggiornate', onChange)
    const t = setInterval(fetchDomande, 60_000)
    return () => { window.removeEventListener('banche-domande-aggiornate', onChange); clearInterval(t) }
  }, [])

  // Giro del piano turni (Patrizio, 22/12/2026, migration 601): i piani che aspettano chi e' entrato.
  // Gli stessi dati accendono il banner in cima alla pagina e i pallini rossi: «Dipendenti» per
  // l'HR (piani rinviati dalla referente), «Turni del negozio» per la referente e il negozio.
  // Si rileggono a ogni cambio di pagina, dopo ogni passaggio del giro e ogni minuto.
  const [giri, setGiri] = useState<GiriDaFare>({ azienda: [], referente: [] })
  useEffect(() => {
    let vivo = true
    const leggi = () => { void giriDaFare().then((g) => { if (vivo) setGiri(g) }) }
    leggi()
    window.addEventListener(EVENTO_GIRO, leggi)
    // con la scheda nascosta non si legge; al ritorno si rilegge subito
    const t = setInterval(() => { if (!document.hidden) leggi() }, 60_000)
    const alRitorno = () => { if (!document.hidden) leggi() }
    document.addEventListener('visibilitychange', alRitorno)
    return () => { vivo = false; window.removeEventListener(EVENTO_GIRO, leggi); document.removeEventListener('visibilitychange', alRitorno); clearInterval(t) }
  }, [location.pathname])
  const badgeGiri = { 'giro-azienda': giri.azienda.length, 'giro-referente': giri.referente.length }

  return (
    // h-dvh (non h-screen/100vh): con lo scroll solo interno la barra URL dei
    // browser mobile non si ritrae mai e 100vh lascerebbe gli ultimi ~50-80px
    // di ogni pagina coperti e irraggiungibili. dvh segue il viewport reale.
    <div className="flex h-dvh overflow-hidden">
      <Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} badges={{ 'ticket-unseen': ticketUnseen, 'fatt-anomalie': fattAnomalie, 'banche-domande': bancheDomande, ...badgeGiri }} />

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Tenant badge (banda colorata) */}
        {/* L'account di negozio non cambia tenant: la fascia tecnica gli toglie solo spazio sul telefono. */}
        {!isCashOperator && <TenantBadge />}

        {/* Top bar */}
        {/* Sul telefono dell'account di negozio la barra in alto resterebbe vuota (niente menu, ricerca,
            campanella): la nascondiamo e restano titolo pagina, contenuto e barra in basso. */}
        <header className={`h-12 shrink-0 bg-white border-b border-slate-200 items-center justify-between px-3 sm:px-4 gap-2 ${isCashOperator ? 'hidden md:flex' : 'flex'}`}>
          {/* Left: hamburger (mobile) + breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            {/* Per l'account di negozio bastano le due voci in basso: niente menu laterale sul telefono. */}
            {!isCashOperator && (
              <button
                onClick={() => setMobileOpen(true)}
                className="p-2.5 rounded-lg hover:bg-slate-100 text-slate-500 md:hidden shrink-0"
                title="Apri menu"
              >
                <Menu size={20} />
              </button>
            )}
            <Breadcrumb />
          </div>

          {/* Center: Period selector (nascosto su /scadenzario — vedi sopra) */}
          {!hidePeriodSelector && !isResponsabile && <PeriodSelector />}

          {/* Right: search + notifications + avatar */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isCashOperator && !isResponsabile && (
              <button
                onClick={() => setSearchOpen(true)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition"
                title="Cerca (\u2318K)"
              >
                <Search size={18} />
              </button>
            )}
            {!isCashOperator && <NotificationBell />}
            <ProfileMenu />
          </div>
        </header>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto bg-slate-50 pb-16 md:pb-0">
          {isViewer && (
            <div className="bg-amber-50 border-b border-amber-200 text-amber-800 text-xs px-4 py-1.5 text-center">
              Modalità <strong>sola lettura</strong>: puoi consultare i dati ma non modificarli.
            </div>
          )}
          {!isCashOperator && <AvvisoGiroTurni giri={giri} />}
          <Outlet />
        </main>

        {/* Bottom nav (mobile) */}
        <BottomNav badges={badgeGiri} />

        {/* Help panel */}
        <HelpPanel />
      </div>

      {/* Global search overlay */}
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />

      {/* Tooltip globale automatico su ogni testo troncato ("scrittura interrotta") */}
      <TruncationTooltip />
    </div>
  )
}
