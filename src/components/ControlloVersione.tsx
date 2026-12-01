import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import {
  ATTESA_MAX_MS, commitDaHtml, controlloScaduto, eVersioneNuova, OGNI_MS, SELETTORE_AZIONI,
} from '../lib/controlloVersione'

/**
 * Controllo della versione prima di ogni tasto (Patrizio, 01/12/2026: «se dopo aver rilasciato una
 * modifica clicco un qualsiasi tasto, tu mandi la verifica se è da ricaricare una nuova versione»).
 *
 * - Ogni 30 secondi, e quando si torna sulla scheda del browser, chiede al sito la versione che serve.
 * - A ogni tasto premuto (pulsanti, link, invii di modulo), se l'ultimo controllo è scaduto (scheda
 *   rimasta in secondo piano, computer in pausa), ferma il tasto, controlla (al massimo 3 secondi) e lo
 *   lascia ripartire se la versione è la stessa. Di solito il controllo è fresco e il tasto non aspetta:
 *   così anche i tasti che aprono fotocamera o file (che il browser vuole premuti davvero) restano diretti.
 * - Se il sito serve una versione nuova, nessun tasto parte: compare la finestra «Ricarica».
 * Se il controllo non riesce (rete assente) il tasto parte lo stesso: non si blocca il lavoro.
 * Vedi src/lib/controlloVersione.ts e DEPLOY_VERSIONI_NOTES.md.
 */
export default function ControlloVersione() {
  const [nuova, setNuova] = useState(false)
  const [finestra, setFinestra] = useState(false)
  const ultimo = useRef<number | null>(null)
  const nuovaRef = useRef(false)

  useEffect(() => {
    const aperta = document.querySelector('meta[name="app-commit"]')?.getAttribute('content') ?? null
    // in locale (dev) o senza marker non c'è niente da controllare
    if (!aperta || aperta === 'dev') return

    let inCorso: Promise<boolean | null> | null = null
    /** true = versione nuova, false = stessa, null = controllo non riuscito */
    const verifica = (): Promise<boolean | null> => {
      if (inCorso) return inCorso
      inCorso = (async () => {
        try {
          // mai più di qualche secondo di attesa: con la rete lenta il tasto riparte lo stesso
          const ferma = new AbortController()
          const scadenza = window.setTimeout(() => ferma.abort(), ATTESA_MAX_MS)
          let html = ''
          try {
            const r = await fetch(`/?controllo-versione=${Date.now()}`, { cache: 'no-store', credentials: 'omit', signal: ferma.signal })
            if (!r.ok) return null
            html = await r.text()
          } finally {
            window.clearTimeout(scadenza)
          }
          const servita = commitDaHtml(html)
          if (!servita) return null
          const diversa = eVersioneNuova(aperta, servita)
          if (diversa) { nuovaRef.current = true; setNuova(true) }
          return diversa
        } catch {
          return null
        } finally {
          // anche un controllo non riuscito conta: i tasti dopo non aspettano di nuovo
          ultimo.current = Date.now()
          inCorso = null
        }
      })()
      return inCorso
    }

    let lasciaPassare = false
    const suClick = (e: MouseEvent) => {
      if (lasciaPassare) return
      const bersaglio = e.target instanceof Element ? e.target : null
      if (!bersaglio || bersaglio.closest('[data-controllo-versione]')) return
      const el = bersaglio.closest(SELETTORE_AZIONI) as HTMLElement | null
      if (!el) return
      if (nuovaRef.current) {
        e.preventDefault(); e.stopImmediatePropagation()
        setFinestra(true)
        return
      }
      // con i tasti modificatori (apri in un'altra scheda) non si ferma niente
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      if (!controlloScaduto(ultimo.current, Date.now())) return
      e.preventDefault(); e.stopImmediatePropagation()
      void verifica().then((diversa) => {
        if (diversa) { setFinestra(true); return }
        if (!el.isConnected) return
        lasciaPassare = true
        try { el.click() } finally { lasciaPassare = false }
      })
    }
    const suVisibile = () => { if (document.visibilityState === 'visible') void verifica() }

    void verifica()
    const timer = window.setInterval(() => { void verifica() }, OGNI_MS)
    window.addEventListener('click', suClick, true)
    document.addEventListener('visibilitychange', suVisibile)
    window.addEventListener('focus', suVisibile)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('click', suClick, true)
      document.removeEventListener('visibilitychange', suVisibile)
      window.removeEventListener('focus', suVisibile)
    }
  }, [])

  if (!nuova) return null

  if (finestra) {
    return (
      <div data-controllo-versione="" role="alertdialog" aria-modal="true" aria-labelledby="titolo-versione-nuova"
        className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/60 p-4">
        <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
          <div className="flex items-start gap-3">
            <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p id="titolo-versione-nuova" className="text-base font-semibold text-slate-900">C'è una versione nuova del gestionale</p>
              <p className="mt-1 text-sm text-slate-700">
                Prima di continuare ricarica la pagina: con la versione vecchia quello che fai può non funzionare come deve.
                Il tasto che hai premuto non è partito. Quello che non avevi ancora salvato in questa schermata va riscritto.
              </p>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="button" autoFocus onClick={() => window.location.reload()}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700">
              Ricarica adesso
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div data-controllo-versione="" role="status" aria-live="polite"
      className="fixed inset-x-0 top-0 z-[190] px-4 pt-3 pointer-events-none">
      <div className="pointer-events-auto mx-auto flex max-w-xl items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 shadow-lg">
        <RefreshCw className="h-5 w-5 shrink-0 text-amber-600" />
        <p className="min-w-0 flex-1 text-sm text-amber-900">
          <span className="font-semibold">C'è una versione nuova del gestionale.</span> Ricarica la pagina: finché non ricarichi i tasti sono fermi, così niente lavora con la versione vecchia.
        </p>
        <button type="button" onClick={() => window.location.reload()}
          className="shrink-0 rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700">
          Ricarica
        </button>
      </div>
    </div>
  )
}
