// Dipendenti → Presenze (migration 348).
//
// Per chi segue il personale:
//   1. Presenze del giorno, negozio per negozio: turno, entrata, pausa,
//      uscita, ore lavorate, ritardo, uscita oltre la tolleranza (straordinario
//      da guardare), uscita non timbrata. Le uscite segnate dal dipendente si
//      confermano qui; una timbratura sbagliata si annulla con il motivo.
//   2. Impostazioni del negozio: timbrature accese e avvisi sul telefono
//      (app New Zago, migration 367): ritardo in entrata (15 minuti di
//      default), uscita non timbrata (tolleranza unica di 10 minuti dalla migration 386, che vale anche per
//      lo straordinario), e chi li riceve: dipendente, responsabile del
//      negozio, ufficio. WhatsApp tolto il 05/11/2026. Dalla migration 382 gli
//      avvisi sono accesi di base e c'e' un destinatario in piu': chi conferma
//      il negozio. Chi segue il personale aggiunge una timbratura a mano
//      (entrata dimenticata e mai segnata), con il motivo.
//   3. Accessi: codice per attivare l'app e telefoni con le notifiche attive.

import SceltaNegozi from './ui/SceltaNegozi'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BellRing, Copy, KeyRound, Plus, RefreshCw, Smartphone } from 'lucide-react'
import { Modal } from './ui/Modal'
import { supabase } from '../lib/supabase'
import { useOutlets } from '../hooks/useOutlets'
import { useCompanyLabels } from '../hooks/useCompanyLabels'
import { useToast } from './Toast'
import {
  ETICHETTA_ESITO, ETICHETTA_TIPO, MARGINE_USCITA_DEFAULT, TOLLERANZA_ENTRATA_DEFAULT, dataRoma, formatMinuti, oraRoma, oraRomaInMs, ordina,
  riepilogoGiorno, type EsitoGiorno, type TipoTimbratura,
} from '../lib/timbrature'
import { useConferma } from './ui/Conferma'

interface Impostazioni {
  attive: boolean; margine_uscita_minuti: number; tolleranza_entrata_minuti: number
  avvisi_push: boolean; ritardo_attivo: boolean; ritardo_minuti: number; uscita_attivo: boolean
  avvisa_dipendente: boolean; avvisa_responsabile: boolean; avvisa_ufficio: boolean
  /** Dalla migration 382. */
  avvisa_confermatori: boolean
}
const IMP_DEFAULT: Impostazioni = {
  attive: false, margine_uscita_minuti: MARGINE_USCITA_DEFAULT, tolleranza_entrata_minuti: TOLLERANZA_ENTRATA_DEFAULT,
  // Avvisi accesi di base (Patrizio, 10/11/2026): si spengono qui
  avvisi_push: true, ritardo_attivo: true, ritardo_minuti: 15, uscita_attivo: true,
  avvisa_dipendente: true, avvisa_responsabile: true, avvisa_ufficio: false, avvisa_confermatori: true,
}
const ESITO_AVVISO: Record<string, string> = {
  mandato: 'arrivato sul telefono', nessun_telefono: 'non arrivato: app non installata', non_riuscito: 'non riuscito', nel_gestionale: 'nel gestionale',
}
interface Turno { id: string; employee_id: string; data: string; inizio: string; fine: string; pausa_minuti: number | null; /** pausa timbrata ma non tolta dalle ore (migration 401); manca dove la migration non c'e' */ pausa_pagata_minuti?: number | null }
interface Punch {
  id: string; employee_id: string; tipo: TipoTimbratura; ora: string; origine: string; verifica: string; nota: string | null
}
interface Accesso {
  employee_id: string; nome: string; codice: string | null
  codice_scade: string | null; attivata_il: string | null
  /** Dalla migration 384: PIN sul telefono del negozio per chi non ha lo smartphone. */
  pin_attivo?: boolean; pin_bloccato?: boolean
}

const COLORE_ESITO: Record<EsitoGiorno, string> = {
  non_timbrato: 'bg-slate-100 text-slate-600',
  in_negozio: 'bg-emerald-100 text-emerald-800',
  in_pausa: 'bg-amber-100 text-amber-800',
  uscito: 'bg-slate-100 text-slate-700',
  uscita_mancante: 'bg-rose-100 text-rose-800',
}

const ETICHETTA_VERIFICA: Record<string, string> = {
  firma_non_valida: 'codice non valido',
  fuori_tempo: 'ora non attendibile',
  da_confermare: 'da confermare',
}

/** `parte`: «giornata» mostra le presenze del giorno e l'app del dipendente; «impostazioni»
 *  mostra solo timbrature, tolleranza e avvisi del negozio, nella scheda «Regole e avvisi»
 *  (Patrizio, 03/12/2026: chi apre la pagina vede subito chi è arrivato). */
export default function PresenzeNegozi({ companyId, parte = 'giornata' }: { companyId: string; parte?: 'giornata' | 'impostazioni' }) {
  // conferme dentro il gestionale, non del browser (Patrizio, 26/11/2026)
  const { conferma: chiediConferma, chiedi } = useConferma()
  const { toast } = useToast()
  const { outlets } = useOutlets()
  const labels = useCompanyLabels()
  const [outletId, setOutletId] = useState('')
  const [giorno, setGiorno] = useState(() => dataRoma(Date.now()))
  const [imp, setImp] = useState<Impostazioni>(IMP_DEFAULT)
  const [responsabile, setResponsabile] = useState<string | null>(null)
  const [conApp, setConApp] = useState<Map<string, string>>(new Map())
  const [turni, setTurni] = useState<Turno[]>([])
  const [punches, setPunches] = useState<Punch[]>([])
  const [avvisi, setAvvisi] = useState<{ employee_id: string; tipo: string; destinatario: string; esito: string }[]>([])
  const [nomi, setNomi] = useState<Map<string, string>>(new Map())
  const [accessi, setAccessi] = useState<Accesso[]>([])
  const [carico, setCarico] = useState(false)
  const [haConfermatori, setHaConfermatori] = useState(true)
  const [aggiungi, setAggiungi] = useState<{ emp: string; nome: string } | null>(null)
  const [pinNuovo, setPinNuovo] = useState<{ nome: string; pin: string } | null>(null)
  // Sul sito di un'azienda senza la migration 348 (Made) le tabelle non ci sono:
  // la scheda lo dice invece di riempirsi di errori.
  const [nonDisponibile, setNonDisponibile] = useState(false)

  // Riparte dall'ultimo negozio guardato (nessun negozio scritto nel codice)
  useEffect(() => {
    if (!outletId && outlets.length) {
      const ultimo = localStorage.getItem('nz-presenze-negozio')
      setOutletId((outlets.find((o) => o.id === ultimo) ?? outlets[0]).id)
    }
  }, [outlets, outletId])
  useEffect(() => { if (outletId) localStorage.setItem('nz-presenze-negozio', outletId) }, [outletId])

  const carica = useCallback(async () => {
    if (!outletId) return
    setCarico(true)
    try {
      const mese = `${giorno.slice(0, 7)}-01`
      const dal = new Date(oraRomaInMs(giorno, '00:00')).toISOString()
      const al = new Date(oraRomaInMs(giorno, '23:59') + 60_000).toISOString()
      // «Regole e avvisi» mostra solo le impostazioni: turni, timbrature, avvisi e
      // accessi del giorno si leggono solo nella scheda della giornata.
      const giornata = parte === 'giornata'
      const vuoto = Promise.resolve({ data: null, error: null })
      const [sRes, pianoRes, tRes, pRes, nRes, aRes, eRes] = await Promise.all([
        // Tutte le colonne: avvisa_confermatori (382) puo' mancare dove la migration non c'e'
        supabase.from('attendance_settings').select('*').eq('outlet_id', outletId).maybeSingle(),
        !giornata ? vuoto : supabase.from('shift_plans').select('id').eq('outlet_id', outletId).eq('mese', mese).eq('stato', 'scelto').maybeSingle(),
        // Tutte le colonne: pausa_pagata_minuti (401) puo' mancare dove la migration non c'e'
        !giornata ? vuoto : supabase.from('shifts').select('*').eq('outlet_id', outletId).eq('data', giorno).neq('stato', 'annullato'),
        !giornata ? vuoto : supabase.from('attendance_punches').select('id, employee_id, tipo, ora, origine, verifica, nota').eq('outlet_id', outletId).eq('annullata', false).gte('ora', dal).lt('ora', al),
        !giornata ? vuoto : supabase.from('attendance_alerts').select('employee_id, tipo, destinatario, esito').eq('outlet_id', outletId).eq('data', giorno),
        !giornata ? vuoto : supabase.rpc('app_accessi_elenco', { p_outlet_id: outletId }),
        supabase.from('employees').select('id, nome, cognome, first_name, last_name').eq('company_id', companyId),
      ])
      const manca = (e: { code?: string } | null) => !!e && ['PGRST205', '42P01', 'PGRST202', '42883', '42703'].includes(e.code ?? '')
      if (manca(sRes.error) || manca(aRes.error)) { setNonDisponibile(true); return }
      setHaConfermatori(!sRes.data || 'avvisa_confermatori' in (sRes.data as object))
      if (sRes.data) {
        const d = sRes.data as Record<string, unknown>
        setImp(Object.fromEntries(Object.entries(IMP_DEFAULT).map(([k, v]) => [k, d[k] ?? v])) as unknown as Impostazioni)
      } else setImp(IMP_DEFAULT)
      const [refRes, pushRes] = await Promise.all([
        supabase.from('outlets').select('referente_employee_id').eq('id', outletId).maybeSingle(),
        !giornata ? vuoto : supabase.rpc('app_push_stato', { p_outlet_id: outletId }),
      ])
      setResponsabile((refRes.data as { referente_employee_id: string | null } | null)?.referente_employee_id ?? null)
      setConApp(new Map(((pushRes.data ?? []) as { employee_id: string; piattaforme: string }[]).map((x) => [x.employee_id, x.piattaforme])))
      // Turni ufficiali: quelli del piano scelto del mese, altrimenti quelli
      // senza piano pubblicati o messi a mano (stessa regola della migration 348).
      const pianoId = (pianoRes.data as { id: string } | null)?.id ?? null
      const tutti = (tRes.data ?? []) as (Turno & { plan_id: string | null; stato: string; origine: string })[]
      // come timbrature_turni_ufficiali (395): del piano scelto valgono solo i turni pubblicati
      setTurni(tutti.filter((t) => pianoId ? (t.plan_id === pianoId && t.stato === 'pubblicato') : (t.plan_id === null && (t.stato === 'pubblicato' || t.origine === 'manuale'))))
      setPunches((pRes.data ?? []) as Punch[])
      setAvvisi((nRes.data ?? []) as { employee_id: string; tipo: string; destinatario: string; esito: string }[])
      setAccessi((aRes.data ?? []) as Accesso[])
      setNomi(new Map(((eRes.data ?? []) as { id: string; nome: string | null; cognome: string | null; first_name: string | null; last_name: string | null }[])
        .map((e) => [e.id, `${e.nome ?? e.first_name ?? ''} ${e.cognome ?? e.last_name ?? ''}`.trim()])))
    } finally {
      setCarico(false)
    }
  }, [outletId, giorno, companyId, parte])

  useEffect(() => { void carica() }, [carica])

  const salvaImp = async (nuove: Impostazioni) => {
    setImp(nuove)
    const { avvisa_confermatori, ...resto } = nuove
    const riga = { outlet_id: outletId, company_id: companyId, ...resto, ...(haConfermatori ? { avvisa_confermatori } : {}), updated_at: new Date().toISOString() }
    const { error } = await supabase.from('attendance_settings').upsert(riga, { onConflict: 'outlet_id' })
    if (error) { toast({ type: 'error', message: `Impostazioni non salvate: ${error.message}` }); void carica() }
    else toast({ type: 'success', message: 'Impostazioni salvate.' })
  }
  // Tolleranza e margine uguali negli altri negozi scelti (il resto delle impostazioni non cambia).
  // Patrizio, 02/12/2026: non solo «tutti», anche negozio per negozio.
  const [copiaTolleranza, setCopiaTolleranza] = useState<string[] | null | undefined>(undefined)
  const regoleATutti = async () => {
    const ora = new Date().toISOString()
    const dove = copiaTolleranza === null || copiaTolleranza === undefined ? outlets : outlets.filter((o) => copiaTolleranza.includes(o.id))
    if (!dove.length) { toast({ type: 'error', message: 'Scegli almeno un negozio, oppure «Tutti i negozi».' }); return }
    const { error } = await supabase.from('attendance_settings').upsert(
      dove.map((o) => ({ outlet_id: o.id, company_id: companyId, tolleranza_entrata_minuti: imp.tolleranza_entrata_minuti, margine_uscita_minuti: imp.margine_uscita_minuti, updated_at: ora })),
      { onConflict: 'outlet_id' })
    if (error) toast({ type: 'error', message: `Non salvate: ${error.message}` })
    else { toast({ type: 'success', message: `Tolleranza di ${imp.tolleranza_entrata_minuti}' in ${dove.length === outlets.length ? 'tutti i negozi' : dove.map((o) => o.name).join(', ')}.` }); setCopiaTolleranza(undefined) }
  }

  const righe = useMemo(() => {
    const persone = new Set<string>([...turni.map((t) => t.employee_id), ...punches.map((p) => p.employee_id)])
    const adesso = Date.now()
    return [...persone].map((emp) => {
      const turno = turni.filter((t) => t.employee_id === emp).sort((a, b) => a.inizio.localeCompare(b.inizio))
      const primo = turno[0] ?? null
      const ultimo = turno[turno.length - 1] ?? null
      const ts = ordina(punches.filter((p) => p.employee_id === emp))
      // con il turno spezzato la pausa pagata e' la somma di quella dei pezzi
      const r = riepilogoGiorno(ts, ultimo ? { ...ultimo, inizio: primo!.inizio, pausa_pagata_minuti: turno.reduce((s, t) => s + (t.pausa_pagata_minuti ?? 0), 0) } : null, adesso, imp.margine_uscita_minuti)
      return { emp, nome: nomi.get(emp) ?? 'Persona', turno: primo && ultimo ? `${primo.inizio.slice(0, 5)} - ${ultimo.fine.slice(0, 5)}` : '', ts, r }
    }).sort((a, b) => a.nome.localeCompare(b.nome))
  }, [turni, punches, nomi, imp.margine_uscita_minuti])

  const conferma = async (id: string) => {
    const { error } = await supabase.rpc('timbrature_conferma', { p_id: id })
    if (error) toast({ type: 'error', message: error.message }); else { toast({ type: 'success', message: 'Timbratura confermata.' }); void carica() }
  }
  const annulla = async (id: string) => {
    const motivo = await chiedi({ titolo: 'Annullare la timbratura?', testo: 'La timbratura resta nello storico, annullata.', etichetta: 'Perché la annulli', obbligatorio: true, ok: 'Annulla la timbratura', annulla: 'Lascia com’è', pericolo: true })
    if (!motivo?.trim()) return
    const { error } = await supabase.rpc('timbrature_annulla', { p_id: id, p_motivo: motivo.trim() })
    if (error) toast({ type: 'error', message: error.message }); else { toast({ type: 'success', message: 'Timbratura annullata.' }); void carica() }
  }
  const nuovoCodice = async (empId: string) => {
    const { error } = await supabase.rpc('app_accesso_nuovo_codice', { p_employee_id: empId })
    if (error) toast({ type: 'error', message: error.message }); else void carica()
  }
  // PIN per chi non ha lo smartphone (migration 384): si vede una volta sola
  const creaPin = async (a: Accesso) => {
    if (a.pin_attivo && !(await chiediConferma({ titolo: `Creare un PIN nuovo per ${a.nome}?`, testo: 'Quello di prima smette di funzionare.', ok: 'Crea il PIN' }))) return
    const { data, error } = await supabase.rpc('timbrature_pin_nuovo', { p_employee: a.employee_id })
    if (error) { toast({ type: 'error', message: error.message }); return }
    setPinNuovo({ nome: a.nome, pin: String(data) })
    void carica()
  }
  const togliPin = async (a: Accesso) => {
    if (!(await chiediConferma({ titolo: `Togliere il PIN di ${a.nome}?`, testo: 'Potrà timbrare solo con il QR dell’app.', ok: 'Togli il PIN', pericolo: true }))) return
    const { error } = await supabase.rpc('timbrature_pin_togli', { p_employee: a.employee_id })
    if (error) toast({ type: 'error', message: error.message }); else { toast({ type: 'success', message: 'PIN tolto.' }); void carica() }
  }
  const linkApp = (codice: string) => `${window.location.origin}/app?codice=${codice}`
  const copia = async (testo: string) => {
    try { await navigator.clipboard.writeText(testo); toast({ type: 'success', message: 'Copiato: incollalo nel messaggio al dipendente.' }) }
    catch { toast({ type: 'warning', message: testo }) }
  }

  if (nonDisponibile) {
    return <p className="text-slate-500 py-12 text-center">Le timbrature non sono attive per questa azienda.</p>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <select value={outletId} onChange={(e) => setOutletId(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
          {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        {parte === 'giornata' && (<>
        <input type="date" value={giorno} onChange={(e) => setGiorno(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
        <button onClick={() => void carica()} className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <RefreshCw size={14} className={carico ? 'animate-spin' : ''} />Aggiorna
        </button>
        </>)}
      </div>

      {/* Impostazioni del negozio */}
      {parte === 'impostazioni' && (
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <h3 className="font-semibold text-slate-900">Timbrature del negozio</h3>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={imp.attive} onChange={(e) => void salvaImp({ ...imp, attive: e.target.checked })} />
            Timbrature attive
          </label>
          <label className="flex items-center gap-2">
            Tolleranza (entrata e uscita)
            {/* Una sola tolleranza (Patrizio, 10/11/2026, migration 386): il margine d'uscita la segue */}
            <input type="number" min={0} max={120} value={imp.tolleranza_entrata_minuti}
              onChange={(e) => setImp({ ...imp, tolleranza_entrata_minuti: Number(e.target.value), margine_uscita_minuti: Number(e.target.value) })}
              onBlur={() => void salvaImp(imp)} className="w-16 border border-slate-300 rounded px-2 py-1" /> minuti
          </label>
        </div>
        <p className="text-xs text-slate-500">
          Entro la tolleranza non è un ritardo e non è straordinario. Oltre, all'entrata il permesso va a blocchi di 15 minuti per eccesso; all'uscita lo straordinario si paga tutto, dalla fine del turno.
          Le eccezioni per persona sono più sopra, in questa scheda.{' '}
          <button type="button" onClick={() => setCopiaTolleranza(copiaTolleranza === undefined ? [outletId] : undefined)} className="text-blue-700 underline">Usa questa tolleranza anche in altri negozi</button>.
          Sul cellulare del negozio si apre <span className="font-mono">{window.location.origin}/timbra</span> con l'account di cassa.
        </p>

        {copiaTolleranza !== undefined && (
          <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-3 space-y-2">
            <SceltaNegozi negozi={outlets.map((o) => ({ id: o.id, nome: o.name }))} valore={copiaTolleranza} questo={outletId} onCambia={setCopiaTolleranza}
              etichetta={`In quali negozi usare la tolleranza di ${imp.tolleranza_entrata_minuti} minuti`} tuttiVuolDire="Vale per tutti i negozi di oggi." />
            <div className="flex gap-2">
              <button type="button" onClick={() => void regoleATutti()} className="min-h-[36px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700">Applica</button>
              <button type="button" onClick={() => setCopiaTolleranza(undefined)} className="min-h-[36px] px-3 rounded-lg border border-slate-300 text-xs font-medium hover:bg-white">Annulla</button>
            </div>
          </div>
        )}

        <div className="border-t border-slate-100 pt-4 space-y-3">
          <h4 className="font-semibold text-slate-900 flex items-center gap-2"><BellRing size={15} />Avvisi sul telefono (app New Zago)</h4>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={imp.avvisi_push} disabled={!imp.attive} onChange={(e) => void salvaImp({ ...imp, avvisi_push: e.target.checked })} />
            Avvisi accesi per questo negozio
          </label>
          <div className={`grid gap-3 sm:grid-cols-2 text-sm ${imp.avvisi_push ? '' : 'opacity-50 pointer-events-none'}`}>
            <div className="border border-slate-200 rounded-lg p-3 space-y-2">
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={imp.ritardo_attivo} onChange={(e) => void salvaImp({ ...imp, ritardo_attivo: e.target.checked })} />
                Ritardo in entrata
              </label>
              <label className="flex items-center gap-2 text-slate-600">
                dopo
                <input type="number" min={0} max={240} value={imp.ritardo_minuti}
                  onChange={(e) => setImp({ ...imp, ritardo_minuti: Number(e.target.value) })}
                  onBlur={() => void salvaImp(imp)} className="w-16 border border-slate-300 rounded px-2 py-1" />
                minuti dall'inizio del turno senza entrata
              </label>
            </div>
            <div className="border border-slate-200 rounded-lg p-3 space-y-2">
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={imp.uscita_attivo} onChange={(e) => void salvaImp({ ...imp, uscita_attivo: e.target.checked })} />
                Uscita non timbrata
              </label>
              <p className="text-slate-600">dopo {imp.margine_uscita_minuti} minuti dalla fine del turno (la tolleranza qui sopra)</p>
            </div>
          </div>
          <div className={`flex flex-wrap gap-6 text-sm ${imp.avvisi_push ? '' : 'opacity-50 pointer-events-none'}`}>
            <span className="text-slate-500">Chi li riceve:</span>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={imp.avvisa_dipendente} onChange={(e) => void salvaImp({ ...imp, avvisa_dipendente: e.target.checked })} />
              il dipendente
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={imp.avvisa_responsabile} onChange={(e) => void salvaImp({ ...imp, avvisa_responsabile: e.target.checked })} />
              il referente del negozio{responsabile ? ` (${nomi.get(responsabile) ?? `indicato in ${labels.pointOfSalePlural}`})` : ` (non indicato: si sceglie in ${labels.pointOfSalePlural})`}
            </label>
            {haConfermatori && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={imp.avvisa_confermatori} onChange={(e) => void salvaImp({ ...imp, avvisa_confermatori: e.target.checked })} />
                chi conferma il negozio (notifica nel gestionale)
              </label>
            )}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={imp.avvisa_ufficio} onChange={(e) => void salvaImp({ ...imp, avvisa_ufficio: e.target.checked })} />
              l'ufficio (notifica nel gestionale)
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Ogni turno riceve al massimo un avviso di ritardo e uno di uscita. Gli avvisi sul telefono arrivano a chi ha installato l'app New Zago e ha accettato le notifiche.
            Chi conferma il negozio sono le persone spuntate più sopra, in questa scheda. Nei negozi nuovi gli avvisi partono accesi, tranne l'ufficio.
          </p>
        </div>
      </section>
      )}

      {parte === 'giornata' && (<>
      {/* Presenze del giorno */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
            <tr>
              <th className="text-left px-3 py-2">Persona</th><th className="text-left px-3 py-2">Turno</th>
              <th className="text-left px-3 py-2">Timbrature</th><th className="text-right px-3 py-2">Lavorate</th>
              <th className="text-right px-3 py-2">Pausa</th><th className="text-left px-3 py-2">Stato</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {righe.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">Nessun turno e nessuna timbratura per questo giorno.</td></tr>
            )}
            {righe.map(({ emp, nome, turno, ts, r }) => (
              <tr key={emp} className="align-top">
                <td className="px-3 py-2 font-medium text-slate-900">{nome}</td>
                <td className="px-3 py-2 text-slate-600 tabular-nums">{turno || 'nessuno'}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-1">
                    {ts.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center gap-2">
                        <span className="tabular-nums">{ETICHETTA_TIPO[p.tipo]} {oraRoma(p.ora)}</span>
                        {ETICHETTA_VERIFICA[p.verifica] && <span className="text-xs px-1.5 rounded bg-amber-100 text-amber-800">{ETICHETTA_VERIFICA[p.verifica]}</span>}
                        {p.origine === 'dichiarata' && <span className="text-xs text-slate-500">segnata dal dipendente</span>}
                        {p.origine === 'manuale' && <span className="text-xs text-slate-500">inserita a mano</span>}
                        {p.origine === 'pin' && <span className="text-xs text-slate-500">con il PIN</span>}
                        {p.verifica === 'da_confermare' && <button onClick={() => void conferma(p.id)} className="text-xs text-blue-700 underline">Conferma</button>}
                        <button onClick={() => void annulla(p.id)} className="text-xs text-slate-400 hover:text-rose-600 underline">Annulla</button>
                      </div>
                    ))}
                    {ts.length === 0 && <span className="text-slate-400">nessuna</span>}
                    <button onClick={() => setAggiungi({ emp, nome })} className="flex items-center gap-1 text-xs text-blue-700 hover:underline w-fit">
                      <Plus size={12} />Aggiungi timbratura
                    </button>
                  </div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.minutiLavorati ? formatMinuti(r.minutiLavorati) : ''}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.minutiPausa ? formatMinuti(r.minutiPausa) : ''}{r.minutiPausaPagata ? <span className="block text-[11px] text-slate-500">{formatMinuti(r.minutiPausaPagata)} non tolti dalle ore</span> : null}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-1 items-start">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${COLORE_ESITO[r.esito]}`}>{ETICHETTA_ESITO[r.esito]}</span>
                    {r.minutiRitardo > 0 && <span className="text-xs text-amber-700">entrata {formatMinuti(r.minutiRitardo)} dopo il turno</span>}
                    {r.minutiOltreTurno > 0 && (
                      <span className={`text-xs ${r.straordinario ? 'text-rose-700 font-medium' : 'text-slate-500'}`}>
                        uscita {formatMinuti(r.minutiOltreTurno)} dopo il turno{r.straordinario ? ': straordinario da guardare' : ', entro la tolleranza'}
                      </span>
                    )}
                    {avvisi.filter((a) => a.employee_id === emp && (a.destinatario === 'dipendente' || a.destinatario === 'responsabile')).map((a) => (
                      <span key={`${a.tipo}-${a.destinatario}`} className="text-xs text-slate-500">
                        avviso di {a.tipo === 'ritardo' ? 'ritardo' : 'uscita'} {a.destinatario === 'responsabile' ? 'al referente' : 'al dipendente'}: {ESITO_AVVISO[a.esito] ?? a.esito}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {pinNuovo && (
        <Modal open onClose={() => setPinNuovo(null)} title={`PIN di ${pinNuovo.nome}`} maxWidthClass="max-w-sm">
          <div className="space-y-4 text-sm text-center">
            <p className="text-5xl font-bold tracking-[0.3em] tabular-nums text-slate-900">{pinNuovo.pin}</p>
            <p className="text-slate-600">Consegnalo alla persona, a voce o su un foglio. Non si rivede più: se lo dimentica, se ne crea uno nuovo.
              Sul telefono del negozio tocca «Non ho lo smartphone: timbro con il PIN», sceglie il suo nome e scrive il PIN.</p>
            <button onClick={() => setPinNuovo(null)} className="bg-slate-900 text-white font-semibold rounded-lg px-4 py-2">Fatto</button>
          </div>
        </Modal>
      )}

      {aggiungi && (
        <AggiungiTimbratura persona={aggiungi} giorno={giorno} outletId={outletId}
          onClose={() => setAggiungi(null)} onFatto={() => { setAggiungi(null); void carica() }} />
      )}

      {/* Accessi */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Smartphone size={16} />App del dipendente</h3>
        <p className="text-xs text-slate-500">
          Ogni persona riceve il suo codice quando viene inserita nel gestionale. Mandale il link: lo apre dal suo telefono e l'app resta attiva. Con l'app New Zago installata dagli store riceve anche gli avvisi.
          Chi non ha lo smartphone timbra sul telefono del negozio con un PIN di 4 cifre: premi «Crea PIN» e consegnaglielo (lo vedi una volta sola). Dopo 5 PIN sbagliati si blocca: ne crei uno nuovo.
        </p>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {accessi.map((a) => (
              <tr key={a.employee_id}>
                <td className="py-2 pr-3 font-medium text-slate-900">{a.nome}</td>
                <td className="py-2 pr-3 text-xs">
                  {conApp.has(a.employee_id)
                    ? <span className="text-emerald-700">notifiche attive ({conApp.get(a.employee_id)})</span>
                    : <span className="text-slate-400">notifiche non attive</span>}
                </td>
                <td className="py-2 pr-3 text-slate-600">
                  {a.codice ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tracking-wider">{a.codice}</span>
                      <button onClick={() => void copia(linkApp(a.codice!))} className="flex items-center gap-1 text-blue-700 underline text-xs"><Copy size={12} />Copia link</button>
                      {a.codice_scade && <span className="text-xs text-slate-400">vale fino al {new Date(a.codice_scade).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}</span>}
                    </span>
                  ) : a.attivata_il ? (
                    <span className="text-emerald-700">App attiva dal {new Date(a.attivata_il).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}</span>
                  ) : <span className="text-slate-400">nessun codice</span>}
                </td>
                <td className="py-2 pr-3 text-xs whitespace-nowrap">
                  {a.pin_attivo === undefined ? null : a.pin_attivo ? (
                    <span className="flex items-center gap-2">
                      <span className={a.pin_bloccato ? 'text-rose-700' : 'text-emerald-700'}>{a.pin_bloccato ? 'PIN bloccato' : 'PIN attivo'}</span>
                      <button onClick={() => void creaPin(a)} className="text-blue-700 underline">PIN nuovo</button>
                      <button onClick={() => void togliPin(a)} className="text-slate-500 underline">Togli</button>
                    </span>
                  ) : (
                    <button onClick={() => void creaPin(a)} className="text-blue-700 underline">Crea PIN</button>
                  )}
                </td>
                <td className="py-2 text-right">
                  <button onClick={() => void nuovoCodice(a.employee_id)} className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 ml-auto">
                    <KeyRound size={12} />{a.attivata_il ? 'Telefono nuovo' : 'Codice nuovo'}
                  </button>
                </td>
              </tr>
            ))}
            {accessi.length === 0 && <tr><td className="py-4 text-slate-400">Nessuna persona in questo negozio.</td></tr>}
          </tbody>
        </table>
      </section>
      </>)}
    </div>
  )
}

/** Timbratura aggiunta a mano da chi segue il personale (migration 382): resta «inserita a mano», con chi e quando. */
function AggiungiTimbratura({ persona, giorno, outletId, onClose, onFatto }: {
  persona: { emp: string; nome: string }; giorno: string; outletId: string; onClose: () => void; onFatto: () => void
}) {
  const { toast } = useToast()
  const [tipo, setTipo] = useState<TipoTimbratura>('entrata')
  const [ora, setOra] = useState('')
  const [motivo, setMotivo] = useState('')
  const [occupato, setOccupato] = useState(false)
  const salva = async () => {
    if (!/^\d{2}:\d{2}$/.test(ora) || !motivo.trim()) return
    setOccupato(true)
    const { error } = await supabase.rpc('timbrature_aggiungi', {
      p_employee: persona.emp, p_outlet: outletId, p_tipo: tipo, p_ora: new Date(oraRomaInMs(giorno, ora)).toISOString(), p_motivo: motivo.trim(),
    })
    setOccupato(false)
    if (error) { toast({ type: 'error', message: error.message }); return }
    toast({ type: 'success', message: `${ETICHETTA_TIPO[tipo]} delle ${ora} aggiunta.` })
    onFatto()
  }
  const giornoTesto = new Date(`${giorno}T12:00:00Z`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Rome' })
  return (
    <Modal open onClose={onClose} title={`Aggiungi timbratura · ${persona.nome}, ${giornoTesto}`} maxWidthClass="max-w-md">
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">Per i casi che nessuno ha segnalato. Resta segnata «inserita a mano», con chi e quando. Non passa dal referente.</p>
        <label className="flex flex-col gap-1">Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoTimbratura)} className="border border-slate-300 rounded-lg px-3 py-2">
            {(['entrata', 'inizio_pausa', 'fine_pausa', 'uscita'] as TipoTimbratura[]).map((t) => <option key={t} value={t}>{ETICHETTA_TIPO[t]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">Ora
          <input type="time" value={ora} onChange={(e) => setOra(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 w-32" />
        </label>
        <label className="flex flex-col gap-1">Motivo (obbligatorio)
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500}
            placeholder="Per esempio: dimenticata, confermato dal referente al telefono" className="border border-slate-300 rounded-lg px-3 py-2" />
        </label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="border border-slate-300 rounded-lg px-4 py-2">Annulla</button>
          <button onClick={() => void salva()} disabled={occupato || !/^\d{2}:\d{2}$/.test(ora) || !motivo.trim()}
            className="bg-slate-900 text-white font-semibold rounded-lg px-4 py-2 disabled:opacity-40">Aggiungi</button>
        </div>
      </div>
    </Modal>
  )
}
