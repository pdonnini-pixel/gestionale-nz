import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { CompanyProvider } from './hooks/useCompany'
import { PeriodProvider } from './hooks/usePeriod'
import { useOnboardingStatus } from './hooks/useOnboardingStatus'
import { lazy, Suspense, type ReactNode } from 'react'
import { ToastProvider } from './components/Toast'
import { ConfermaProvider } from './components/ui/Conferma'
import ConfinePagina from './components/ConfinePagina'
import AvvisoNuovaVersione from './components/AvvisoNuovaVersione'
import ControlloVersione from './components/ControlloVersione'
import Layout from './components/Layout'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
// Lazy-loaded pages — code splitting per ridurre il bundle iniziale
// (Dashboard inclusa: importata eager trascinava recharts nel bundle
// iniziale, pagato anche sulla pagina Login su rete mobile)
const Dashboard = lazy(() => import('./pages/Dashboard'))
const RelazioneSoci = lazy(() => import('./pages/RelazioneSoci'))
const Scadenzario = lazy(() => import('./pages/ScadenzarioSmart'))
const Banche = lazy(() => import('./pages/TesoreriaManuale'))
const Outlet = lazy(() => import('./pages/Outlet'))
const Dipendenti = lazy(() => import('./pages/Dipendenti'))
const SchedaDipendente = lazy(() => import('./pages/SchedaDipendente'))
const Impostazioni = lazy(() => import('./pages/Impostazioni'))
const ContoEconomico = lazy(() => import('./pages/ContoEconomico'))
const ConfrontoOutlet = lazy(() => import('./pages/ConfrontoOutlet'))
const BudgetControl = lazy(() => import('./pages/BudgetControl'))
const VenditeIngressi = lazy(() => import('./pages/VenditeIngressi'))
const CashFlow = lazy(() => import('./pages/CashflowProspettico'))
const Produttivita = lazy(() => import('./pages/Produttivita'))
const ScenarioPlanning = lazy(() => import('./pages/ScenarioPlanning'))
const SimulazioneFabbisogno = lazy(() => import('./pages/SimulazioneFabbisogno'))
const ImportHub = lazy(() => import('./pages/ImportHub'))
const Fornitori = lazy(() => import('./pages/Fornitori'))
const ArchivioDocumenti = lazy(() => import('./pages/ArchivioDocumenti'))
const Onboarding = lazy(() => import('./pages/Onboarding'))
const Fatturazione = lazy(() => import('./pages/Fatturazione'))
const AcubeFatturaForm = lazy(() => import('./pages/AcubeFatturaForm'))
const ConvertitoreFattureXML = lazy(() => import('./pages/ConvertitoreFattureXML'))
const ScadenzeFiscali = lazy(() => import('./pages/ScadenzeFiscali'))
const LiquidazioneIva = lazy(() => import('./pages/LiquidazioneIva'))
const StoricoDistinte = lazy(() => import('./pages/StoricoDistinte'))
const AICategoriePage = lazy(() => import('./pages/AICategoriePage'))
const SchedaContabileFornitore = lazy(() => import('./pages/SchedaContabileFornitore'))
const RevisionePagamenti = lazy(() => import('./pages/RevisionePagamenti'))
const Profilo = lazy(() => import('./pages/Profilo'))
const Ticket = lazy(() => import('./pages/Ticket'))
const TicketAdmin = lazy(() => import('./pages/TicketAdmin'))
const ReportSincronizzazioni = lazy(() => import('./pages/ReportSincronizzazioni'))
const ChiusuraCassa = lazy(() => import('./pages/ChiusuraCassa'))
const TurniNegozio = lazy(() => import('./pages/TurniNegozio'))
const Responsabile = lazy(() => import('./pages/Responsabile'))
const IncassiGiornalieri = lazy(() => import('./pages/IncassiGiornalieri'))
// Timbrature (migration 348): pagine a se', fuori dal guscio del gestionale,
// perche' devono aprirsi anche senza rete (vedi src/lib/presenzeOffline.ts).
const Timbra = lazy(() => import('./pages/Timbra'))
const AppDipendente = lazy(() => import('./pages/AppDipendente'))

// Rotte raggiungibili dall'account di negozio (ruolo operatore_cassa): la
// chiusura di cassa e il proprio profilo. Tutto il resto lo rimanda alla
// chiusura. La difesa vera e' la RLS (migrazione 172): qui si evita solo di
// mostrare pagine vuote a chi non deve usarle.
const CASH_OPERATOR_PATHS = ['/chiusura-cassa', '/turni-negozio', '/profilo']
// Responsabile di negozio o area manager (migration 378): la sua pagina e il
// profilo. Anche qui la difesa vera e' il database (responsabile_block).
const RESPONSABILE_PATHS = ['/responsabile', '/vendite-ingressi', '/profilo']

// Spinner per lazy loading
function PageLoader() {
  return (
    <div className="flex items-center justify-center py-24">
      <div className="w-8 h-8 border-3 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
    </div>
  )
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, loading, profile, profileError, refreshProfile, signOut } = useAuth()
  // Chi arriva da un link diretto (per esempio /dipendenti?view=ferie) senza
  // sessione finiva sul login e poi in Dashboard: la pagina che voleva si
  // perdeva. Qui la si porta dietro e PublicRoute ce lo riporta.
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
      </div>
    )
  }

  // Sessione valida ma profilo non caricato (rete/RLS) dopo i retry: invece di
  // lasciare l'app su uno spinner infinito (COMPANY_ID mancante -> ogni pagina
  // resta in loading), mostriamo una schermata chiara con "Riprova".
  if (session && profileError && !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 max-w-md text-center">
          <p className="text-red-800 font-semibold">Impossibile caricare il tuo profilo</p>
          <p className="text-red-600 text-sm mt-1">
            Può dipendere da una connessione instabile. Riprova; se il problema persiste, esci e rientra.
          </p>
          <div className="mt-4 flex gap-2 justify-center">
            <button
              onClick={() => refreshProfile()}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
            >
              Riprova
            </button>
            <button
              onClick={() => signOut()}
              className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              Esci
            </button>
          </div>
        </div>
      </div>
    )
  }

  return session
    ? <>{children}</>
    : <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
}

/**
 * Forza il redirect a /onboarding se il tenant è vergine (nessuna company).
 * Pensato per i tenant ADR-001 appena creati: la prima persona che entra è
 * Lilian (o Patrizio super_advisor) e DEVE compilare il wizard prima di
 * poter usare il resto dell'app. Sabrina/Veronica vedono il placeholder
 * dentro Onboarding.tsx (vedi role check lì).
 */
function OnboardingGate({ children }: { children: ReactNode }) {
  const { needsOnboarding, loading } = useOnboardingStatus()
  const location = useLocation()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
      </div>
    )
  }
  if (needsOnboarding && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />
  }
  return <>{children}</>
}

function CashOperatorGate({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const location = useLocation()
  if (profile?.role === 'operatore_cassa' && !CASH_OPERATOR_PATHS.some((p) => location.pathname.startsWith(p))) {
    return <Navigate to="/chiusura-cassa" replace />
  }
  if (profile?.role === 'responsabile' && !RESPONSABILE_PATHS.some((p) => location.pathname.startsWith(p))) {
    return <Navigate to="/responsabile" replace />
  }
  return <>{children}</>
}

function PublicRoute({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return null
  if (!session) return <>{children}</>
  // Solo percorsi interni: uno "from" arrivato da fuori non deve poter
  // spedire l'utente altrove dopo il login.
  const from = (location.state as { from?: string } | null)?.from
  const dest = from && from.startsWith('/') && !from.startsWith('//') ? from : '/'
  return <Navigate to={dest} replace />
}

function AppRoutes() {
  // Il percorso azzera il paracadute: se a non aprirsi era una schermata sola,
  // cambiando pagina il gestionale riparte senza ricaricare.
  const { pathname } = useLocation()
  return (
    <ConfinePagina resetKey={pathname}>
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
        {/* Reset password: NON sotto PublicRoute — la sessione temporanea di recupero
            verrebbe rimbalzata via. La pagina gestisce da sé i propri stati. */}
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/timbra" element={<Timbra />} />
        <Route path="/app" element={<AppDipendente />} />
        <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
        <Route element={<ProtectedRoute><OnboardingGate><CashOperatorGate><Layout /></CashOperatorGate></OnboardingGate></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="relazione-soci" element={<RelazioneSoci />} />
          <Route path="chiusura-cassa" element={<ChiusuraCassa />} />
          <Route path="turni-negozio" element={<TurniNegozio />} />
          <Route path="responsabile" element={<Responsabile />} />
          <Route path="incassi-giornalieri" element={<IncassiGiornalieri />} />
          <Route path="outlet" element={<Navigate to="/outlet/operativi" replace />} />
          <Route path="outlet/operativi" element={<Outlet />} />
          <Route path="outlet/valutazione" element={<Outlet />} />
          <Route path="outlet/valutazione/:simSlug" element={<Outlet />} />
          <Route path="outlet/:outletId" element={<Outlet />} />
          <Route path="outlet/:outletId/:scheda" element={<Outlet />} />
          <Route path="scadenzario" element={<Scadenzario />} />
          <Route path="storico-distinte" element={<StoricoDistinte />} />
          <Route path="banche" element={<Banche />} />
          <Route path="dipendenti" element={<Dipendenti />} />
          {/* ogni pulsante dei Turni ha il suo indirizzo: vince su dipendenti/:persona perche' il segmento e' fisso */}
          <Route path="dipendenti/turni/:sottoTurni?" element={<Dipendenti />} />
          {/* anche le altre schede hanno il loro indirizzo (01/12/2026, indirizziDipendenti.ts): prima di dipendenti/:persona */}
          <Route path="dipendenti/organico/:sotto?" element={<Dipendenti />} />
          <Route path="dipendenti/presenze/:sotto?" element={<Dipendenti />} />
          <Route path="dipendenti/ferie/:sotto?" element={<Dipendenti />} />
          <Route path="dipendenti/costi/:sotto?" element={<Dipendenti />} />
          <Route path="dipendenti/:persona" element={<SchedaDipendente />} />
          <Route path="dipendenti/:persona/:sezione" element={<SchedaDipendente />} />
          <Route path="conto-economico" element={<ContoEconomico />} />
          <Route path="confronto-outlet" element={<ConfrontoOutlet />} />
          <Route path="budget" element={<BudgetControl />} />
          {/* Stock, Open to buy e Store manager mostravano dati finti: nascoste finché non c'è il dato vero (Patrizio, 02/12/2026) */}
          <Route path="stock" element={<Navigate to="/" replace />} />
          <Route path="vendite-ingressi" element={<VenditeIngressi />} />
          {/* La vecchia pagina con gli scontrini simulati e' sostituita da «Vendite e ingressi» (24/11/2026). */}
          <Route path="analytics-pos" element={<Navigate to="/vendite-ingressi" replace />} />
          <Route path="cash-flow" element={<CashFlow />} />
          <Route path="fabbisogno" element={<SimulazioneFabbisogno />} />
          <Route path="open-to-buy" element={<Navigate to="/" replace />} />
          <Route path="produttivita" element={<Produttivita />} />
          <Route path="scenario" element={<ScenarioPlanning />} />
          {/* un'analisi sola dei margini per negozio, in Confronto outlet (Patrizio, 02/12/2026) */}
          <Route path="margini" element={<Navigate to="/confronto-outlet" replace />} />
          <Route path="margini-categoria" element={<Navigate to="/confronto-outlet" replace />} />
          <Route path="store-manager" element={<Navigate to="/" replace />} />
          <Route path="import-hub" element={<ImportHub />} />
          <Route path="fornitori" element={<Fornitori />} />
          <Route path="fornitori/revisione" element={<RevisionePagamenti />} />
          <Route path="fornitori/:supplierId/scheda-contabile" element={<SchedaContabileFornitore />} />
          {/* /allocazione-fornitori assorbita dal pannello "Gestione" in /fornitori */}
          <Route path="allocazione-fornitori" element={<Navigate to="/fornitori" replace />} />
          <Route path="fatturazione" element={<Fatturazione />} />
          <Route path="fatturazione/nuova-acube" element={<AcubeFatturaForm />} />
          <Route path="fatturazione/converti-xml" element={<ConvertitoreFattureXML />} />
          {/* /prima-nota → ora tab dentro Banche (TesoreriaManuale) */}
          <Route path="prima-nota" element={<Navigate to="/banche?tab=prima_nota" replace />} />
          <Route path="scadenze-fiscali" element={<ScadenzeFiscali />} />
          <Route path="liquidazione-iva" element={<LiquidazioneIva />} />
          <Route path="archivio" element={<ArchivioDocumenti />} />
          <Route path="ai-categorie" element={<AICategoriePage />} />
          <Route path="impostazioni" element={<Impostazioni />} />
          <Route path="report-sincronizzazioni" element={<ReportSincronizzazioni />} />
          <Route path="profilo" element={<Profilo />} />
          {/* /ticket: per il super_advisor con gli strumenti in più (TicketAdmin);
              /ticket/admin resta solo come indirizzo vecchio e porta a /ticket. */}
          <Route path="ticket" element={<TicketAdmin />} />
          <Route path="ticket/admin" element={<Navigate to="/ticket" replace />} />
          <Route path="ticket/:ticketId" element={<Ticket />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
    </ConfinePagina>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <ConfermaProvider>
      <AuthProvider>
        <CompanyProvider>
          <BrowserRouter>
            <PeriodProvider>
              <AppRoutes />
              <AvvisoNuovaVersione />
              <ControlloVersione />
            </PeriodProvider>
          </BrowserRouter>
        </CompanyProvider>
      </AuthProvider>
      </ConfermaProvider>
    </ToastProvider>
  )
}
