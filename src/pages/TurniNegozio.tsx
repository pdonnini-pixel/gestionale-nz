// Turni del negozio: la pagina del computer del negozio (account di cassa) per il giro del
// piano turni (Patrizio, 03/12/2026, migration 531).
//
//   1. L'azienda manda il piano del mese: qui compare con i turni, settimana per settimana.
//   2. La referente o la vice sceglie il suo nome e mette il suo PIN personale: da quel momento
//      puo' cambiare i turni. Cambia una COPIA: i turni veri restano quelli dell'azienda.
//   3. «Rinvia all'azienda»: per ogni cambio un perche', poi le regole non rispettate
//      (straordinario, ore sotto MODA, negozio senza nessuno, riposi...). Sono solo avvisi:
//      si puo' sempre inviare lo stesso.
//   4. Tornato il piano con le decisioni, la referente lo pubblica: tutto il mese o la
//      settimana a video. Ogni dipendente riceve i suoi turni nell'app.
// Chi e' in cassa senza PIN vede e non tocca. Il PIN resta solo in memoria nella pagina.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CalendarDays, Check, ChevronLeft, ChevronRight, Loader2, Lock, Send, Unlock, X } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { Modal } from '../components/ui/Modal'
import { useToast } from '../components/Toast'
import { giorniDellaSettimana, oreEMinuti } from '../lib/turni'
import {
  avvisiDelGiro, avvisiFerie, avvisiSaldo, senzaTurniInFerie, chiaveGiorno, contestoConProposte, differenze, giornoInParole, orariDelGiorno,
  oreProposte, pausaDelTurno, propostaInParole, settimaneDelMese, type AvvisoGiro, type TurnoGiro,
} from '../lib/giroTurni'
import {
  assenzeDelGiro, avvisaPerMail, controllaPin, datiNegozio, proponiAssenza, pubblicaDalNegozio, rinviaAllAzienda, salvaNellaCopia,
  type AssenzaGiro, type FerieGiro, type NegozioGiro, type OrarioGiro, type SaldoGiro,
} from '../lib/giroTurniDb'
import type { ContestoGiro } from '../lib/giroTurni'
import ListaAvvisiGiro, { contaPerLivello } from '../components/ListaAvvisiGiro'
import SettimanaGiro from '../components/SettimanaGiro'
import MandaOrario from '../components/MandaOrario'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const meseInParole = (mese: string) => `${MESI[Number(mese.slice(5, 7)) - 1]} ${mese.slice(0, 4)}`
const dataBreve = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`
const orario = (t: Pick<TurnoGiro, 'inizio' | 'fine'>) => `${t.inizio.slice(0, 5)}-${t.fine.slice(0, 5)}`

const STATO_TESTO: Record<string, string> = {
  alla_referente: 'Da guardare: puoi cambiare i turni e rinviarli all\'azienda',
  all_azienda: 'Rinviato all\'azienda: aspetta la sua decisione',
  da_pubblicare: 'Deciso dall\'azienda: manda l\'orario alle colleghe',
  chiuso: 'Definitivo',
}

export default function TurniNegozio() {
  const { toast } = useToast()
  const { profile } = useAuth()
  // Chi non e' l'account di cassa (l'azienda che apre il link della mail per la referente, anche
  // in una prova) non riceve un errore: gli si dice dove sono i turni per lui (Patrizio, 04/12/2026).
  const azienda = profile?.role != null && profile.role !== 'operatore_cassa'
  const [negozi, setNegozi] = useState<NegozioGiro[] | null>(null)
  const [nonDisponibile, setNonDisponibile] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const [scelto, setScelto] = useState(0)
  const [settimana, setSettimana] = useState(0)
  // chi ha sbloccato con il PIN: solo in memoria
  const [chi, setChi] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [sbloccato, setSbloccato] = useState(false)
  // Il contesto intero (ore di contratto, ferie, riposi) arriva solo con il PIN: senza, nomi e turni.
  const [pieno, setPieno] = useState<{ giro: string; contesto: ContestoGiro; ferie: FerieGiro[] } | null>(null)
  const [lavoro, setLavoro] = useState(false)
  const [cella, setCella] = useState<{ persona: string; data: string } | null>(null)
  const [rinvio, setRinvio] = useState(false)
  // I perché e la nota del rinvio restano finché il piano non parte (Patrizio, 04/12/2026: tornando a
  // sistemare i turni non si devono perdere): nella pagina e nella sessione del browser, per giro.
  const [bozzaRinvio, setBozzaRinvio] = useState<{ giro: string; motivi: Record<string, string>; nota: string } | null>(null)
  const [pubblica, setPubblica] = useState(false)
  const [finito, setFinito] = useState<string | null>(null)
  // Ferie e permessi proposti dalla referente e saldi delle colleghe (migration 600): arrivano con il PIN
  const [proposte, setProposte] = useState<{ giro: string; assenze: AssenzaGiro[]; saldi: SaldoGiro[] } | null>(null)
  const avvisa = (type: 'success' | 'error', message: string) => { toast({ type, message }) }

  const carica = useCallback(async () => {
    try {
      const d = await datiNegozio()
      if (d == null) { setNonDisponibile(true); return }
      setNegozi(d)
      setErrore(null)
    } catch (e) {
      setErrore(e instanceof Error ? e.message : 'Non riesco a leggere i turni del negozio.')
    }
  }, [])
  useEffect(() => { void carica() }, [carica])

  const n = negozi?.[scelto] ?? null
  const giro = n?.giro ?? null
  const completo = !!pieno && !!giro && pieno.giro === giro.id
  const assenze = useMemo(() => (proposte && giro && proposte.giro === giro.id ? proposte.assenze : []), [proposte, giro])
  const saldi = proposte && giro && proposte.giro === giro.id ? proposte.saldi : []
  // le proposte contano nelle ore della settimana come le ferie approvate (finche' non sono decise)
  // (in una prova anche quelle approvate: nessuna ferie vera nasce, ma il piano si vede come sarebbe)
  const inAttesa = useMemo(() => assenze.filter((a) => !a.decisione || (!!giro?.prova && a.decisione === 'approvata')), [assenze, giro?.prova])
  const ctx = useMemo(() => (completo ? contestoConProposte(pieno!.contesto, inAttesa) : (giro?.contesto ?? null)), [completo, pieno, inAttesa, giro?.contesto])
  const ferieMese: FerieGiro[] = useMemo(() => [
    ...(completo ? pieno!.ferie : (n?.ferie ?? [])),
    ...inAttesa.map((a) => ({ employee_id: a.employee_id, data: a.data, tipo: a.tipo, ore: a.ore, proposta: true })),
  ], [completo, pieno, n?.ferie, inAttesa])
  const settimane = useMemo(() => (ctx ? settimaneDelMese(ctx) : []), [ctx])
  const sett = settimane[Math.min(settimana, Math.max(0, settimane.length - 1))]

  // Settimana iniziale: quella di oggi se e' nel mese, altrimenti la prima.
  useEffect(() => {
    if (!settimane.length) return
    const oggi = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
    const i = settimane.findIndex((s) => s.date.includes(oggi))
    setSettimana(i >= 0 ? i : 0)
  }, [giro?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // I turni che si vedono: la copia finche' il piano e' dalla referente o all'azienda, poi quelli del piano.
  const turni: TurnoGiro[] = useMemo(() => {
    if (!giro) return []
    if (giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') {
      const piano = n?.turni_piano ?? []
      if (!giro.prova) return piano
      // in prova l'approvazione non scrive sui turni veri: il piano deciso si ricostruisce qui,
      // piano dell'azienda piu' le modifiche approvate (revisore, 23/12/2026)
      const approvate = (n?.modifiche ?? []).filter((m) => m.decisione === 'approvata')
      const toccati = new Set(approvate.map((m) => chiaveGiorno(m.employee_id, m.data)))
      return [
        ...piano.filter((t) => !toccati.has(chiaveGiorno(t.employee_id, t.data))),
        ...approvate.filter((m) => m.dopo).map((m) => ({ employee_id: m.employee_id, data: m.data, inizio: m.dopo!.inizio, fine: m.dopo!.fine, pausa_minuti: m.dopo!.pausa_minuti })),
      ]
    }
    return giro.copia ?? []
  }, [giro, n?.turni_piano, n?.modifiche])

  // il turno di un giorno con la giornata di ferie proposta non si conta: se l'azienda approva si toglie
  const turniContati = useMemo(() => senzaTurniInFerie(turni, inAttesa), [turni, inAttesa])

  const avvisi: AvvisoGiro[] = useMemo(() => {
    if (!ctx || !completo) return []
    return [...avvisiSaldo(ctx, inAttesa, saldi), ...avvisiFerie(ctx, turniContati, ferieMese, n?.ferie_entrate ?? []), ...avvisiDelGiro(ctx, turniContati, { sottoModaPersoneIntere: true })]
  }, [ctx, completo, turniContati, ferieMese, n?.ferie_entrate, inAttesa, saldi])

  const modifiche = useMemo(() => (giro ? differenze(giro.turni_azienda ?? [], giro.copia ?? []) : []), [giro])
  const cambiati = useMemo(() => new Set(modifiche.map((m) => chiaveGiorno(m.employee_id, m.data))), [modifiche])

  const chiaveBozza = giro ? `turni-giro-rinvio-${giro.id}` : null
  useEffect(() => {
    if (!chiaveBozza || !giro) return
    if (bozzaRinvio?.giro === giro.id) return
    try {
      const v = JSON.parse(sessionStorage.getItem(chiaveBozza) ?? 'null') as { motivi?: Record<string, string>; nota?: string } | null
      setBozzaRinvio({ giro: giro.id, motivi: v?.motivi ?? {}, nota: v?.nota ?? '' })
    } catch { setBozzaRinvio({ giro: giro.id, motivi: {}, nota: '' }) }
  }, [chiaveBozza]) // eslint-disable-line react-hooks/exhaustive-deps
  const cambiaBozza = (b: { motivi: Record<string, string>; nota: string }) => {
    if (!giro || !chiaveBozza) return
    setBozzaRinvio({ giro: giro.id, ...b })
    try { sessionStorage.setItem(chiaveBozza, JSON.stringify(b)) } catch { /* senza sessione resta in pagina */ }
  }

  const guide = [n?.referente, n?.vice].filter((x): x is { id: string; nome: string } => !!x)
  // Entrata con il suo profilo del gestionale (Patrizio, 18/12/2026, migration 581): niente PIN,
  // il login e' gia' suo; la pagina si sblocca da sola a suo nome.
  const conProfilo = !!n?.io
  const haChiave = !!pin || conProfilo
  const puoCambiare = sbloccato && giro?.stato === 'alla_referente'

  // Il PIN e' cambiato o si e' bloccato: si torna in sola lettura.
  const esitoPin = (msg: string) => {
    avvisa('error', msg)
    // si chiude ogni finestra: il clic dopo non deve consumare un altro tentativo del PIN
    setCella(null); setRinvio(false); setPubblica(false)
    if (/PIN/.test(msg)) blocca()
  }

  const sblocca = async (profilo?: string): Promise<boolean> => {
    const persona = profilo ?? chi
    if (!giro || !persona || (!pin && !profilo)) return false
    setLavoro(true)
    try {
      const r = await controllaPin(giro.id, persona, profilo ? '' : pin)
      if (r.errore !== null) { esitoPin(r.errore); return false }
      if (profilo) setChi(profilo)
      setSbloccato(true)
      setPieno({ giro: giro.id, contesto: r.contesto, ferie: r.ferie ?? [] })
      // ferie e permessi proposti: se la 600 manca o la lettura non riesce, la pagina resta senza
      try {
        const a = await assenzeDelGiro(giro.id, persona, profilo ? '' : pin)
        if (a && a.errore === null) setProposte({ giro: giro.id, assenze: a.assenze, saldi: a.saldi })
      } catch { /* senza proposte */ }
      if (!profilo) avvisa('success', 'Sbloccato: ora puoi cambiare i turni.')
      return true
    } catch (e) {
      avvisa('error', e instanceof Error ? e.message : 'Non riesco a controllare il PIN.')
      return false
    } finally { setLavoro(false) }
  }

  const blocca = () => { setSbloccato(false); setPin(''); setPieno(null); setProposte(null) }
  const [aperturaFallita, setAperturaFallita] = useState(false)
  useEffect(() => { setAperturaFallita(false) }, [n?.io, giro?.id])

  // con il profilo personale si sblocca da sola appena il piano e' da guardare o da pubblicare
  useEffect(() => {
    if (!n?.io || !giro || sbloccato || lavoro) return
    if (giro.stato !== 'alla_referente' && giro.stato !== 'da_pubblicare' && giro.stato !== 'chiuso') return
    if (aperturaFallita) return
    void sblocca(n.io).then((ok) => { if (!ok) setAperturaFallita(true) })
  }, [n?.io, giro?.id, giro?.stato, sbloccato, lavoro, aperturaFallita]) // eslint-disable-line react-hooks/exhaustive-deps

  // Il computer del negozio è condiviso: dopo 3 minuti senza usarlo, o se si passa ad altro, si blocca da solo.
  const ultimoTocco = useRef(Date.now())
  // aprendo WhatsApp per mandare l'orario la pagina va in secondo piano: quella volta non si blocca
  // (solo per 3 minuti: se non si torna, o il messaggio non si e' aperto, si blocca come sempre)
  const fuoriPerWhatsApp = useRef(false)
  useEffect(() => {
    if (!sbloccato || conProfilo) return
    const tocca = () => { ultimoTocco.current = Date.now() }
    const scaduto = () => Date.now() - ultimoTocco.current > 3 * 60 * 1000
    const nascosta = () => {
      if (document.visibilityState === 'visible') {
        const eraFuori = fuoriPerWhatsApp.current
        fuoriPerWhatsApp.current = false
        if (eraFuori && scaduto()) blocca(); else tocca()
        return
      }
      if (!fuoriPerWhatsApp.current) blocca()
    }
    const timer = window.setInterval(() => { if (scaduto()) blocca() }, 15000)
    tocca()
    window.addEventListener('pointerdown', tocca)
    window.addEventListener('keydown', tocca)
    document.addEventListener('visibilitychange', nascosta)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pointerdown', tocca)
      window.removeEventListener('keydown', tocca)
      document.removeEventListener('visibilitychange', nascosta)
    }
  }, [sbloccato, conProfilo]) // eslint-disable-line react-hooks/exhaustive-deps

  // un errore che non è del PIN (per esempio il piano è già tornato all'azienda): si chiude e si rilegge
  const altroErrore = (e: unknown, ripiego: string) => {
    avvisa('error', e instanceof Error ? e.message : ripiego)
    setCella(null); setRinvio(false); setPubblica(false)
    void carica()
  }

  const salvaCella = async (persona: string, data: string, o: OrarioGiro | null) => {
    if (!giro || !chi || !haChiave || !sbloccato) return
    setLavoro(true)
    try {
      const r = await salvaNellaCopia(giro.id, chi, pin, persona, data, o)
      if (r.errore !== null) { esitoPin(r.errore); return }
      setNegozi((v) => v?.map((x, i) => (i === scelto && x.giro ? { ...x, giro: { ...x.giro, copia: r.copia } } : x)) ?? v)
      setCella(null)
    } catch (e) {
      altroErrore(e, 'Non riesco a salvare il turno.')
    } finally { setLavoro(false) }
  }

  const salvaProposta = async (persona: string, data: string, tipo: AssenzaGiro['tipo'] | null, ore: number | null, motivo: string | null) => {
    if (!giro || !chi || !haChiave || !sbloccato) return
    setLavoro(true)
    try {
      const r = await proponiAssenza(giro.id, chi, pin, persona, data, tipo, ore, motivo)
      if (r.errore !== null) { esitoPin(r.errore); return }
      setProposte({ giro: giro.id, assenze: r.assenze, saldi: r.saldi })
      setNegozi((v) => v?.map((x, i) => (i === scelto && x.giro ? { ...x, giro: { ...x.giro, copia: r.copia } } : x)) ?? v)
      setCella(null)
      avvisa('success', tipo ? 'Proposta salvata: l\'azienda la vede quando rinvii il piano.' : 'Proposta tolta.')
    } catch (e) {
      altroErrore(e, 'Non riesco a salvare la proposta.')
    } finally { setLavoro(false) }
  }

  if (nonDisponibile) {
    return <div className="p-6"><PageHeader title="Turni del negozio" /><p className="text-sm text-slate-600">Questa funzione non è ancora attiva su questo gestionale.</p></div>
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-4">
      <PageHeader title="Turni del negozio" subtitle={giro ? `Piano di ${meseInParole(giro.mese)}` : 'Il piano del mese mandato dall\'azienda'} />

      {azienda && errore && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 space-y-2">
          <p>Questa pagina la apre la referente sul <strong>computer del negozio</strong>, con l'accesso di cassa. Tu sei l'azienda: questo è il link della mail mandata al negozio.</p>
          <p>Il giro con la referente (modifiche da approvare, decisioni, prova) lo trovi in Dipendenti, Turni, «Prepara il mese», riquadro «Giro con la referente».</p>
          <Link to="/dipendenti/turni/mese" className="inline-flex rounded-lg bg-blue-600 px-3 py-1.5 text-white font-medium hover:bg-blue-700">Apri «Prepara il mese»</Link>
        </div>
      )}
      {errore && !azienda && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{errore}</div>}
      {!negozi && !errore && <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Carico i turni…</div>}

      {negozi && negozi.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {negozi.map((x, i) => (
            <button key={x.outlet.id} onClick={() => { setScelto(i); blocca(); setFinito(null) }}
              className={`px-3 py-1.5 rounded-lg text-sm border ${i === scelto ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700 border-slate-200'}`}>
              {x.outlet.nome}
            </button>
          ))}
        </div>
      )}

      {negozi && n && !giro && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          Per {n.outlet.nome} non c'è nessun piano da guardare: quando l'azienda manda il piano del mese arriva una mail e lo trovi qui.
        </div>
      )}

      {giro && ctx && n && (
        <>
          <div className={`rounded-xl border p-3 text-sm ${giro.stato === 'alla_referente' ? 'border-blue-200 bg-blue-50 text-blue-900' : giro.stato === 'chiuso' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-700'}`}>
            <p className="font-semibold">{n.outlet.nome}: {STATO_TESTO[giro.stato] ?? giro.stato}</p>
            <p className="mt-1 text-xs">
              Mandato da {giro.inviato_da_nome ?? 'l\'azienda'} il {new Date(giro.inviato_il).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}
              {giro.rinviato_il && ` · rinviato da ${giro.rinviato_da_nome ?? 'la referente'} il ${new Date(giro.rinviato_il).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}`}
              {giro.deciso_il && ` · deciso da ${giro.deciso_da_nome ?? 'l\'azienda'} il ${new Date(giro.deciso_il).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}`}
            </p>
            {giro.nota_azienda && <p className="mt-1">Nota dell'azienda: «{giro.nota_azienda}»</p>}
            {giro.nota_decisione && <p className="mt-1">Nota sulla decisione: «{giro.nota_decisione}»</p>}
          </div>

          {giro.prova && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <strong>Giro di prova.</strong> Funziona come quello vero, ma i turni veri del negozio non cambiano e il gestionale non manda niente alle colleghe. «WhatsApp» in «Manda l'orario» invece apre WhatsApp davvero: nella prova mandalo solo a te.
            </div>
          )}

          {/* PIN della referente o della vice (anche a piano definitivo, per mandare l'orario) */}
          {(giro.stato === 'alla_referente' || giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              {conProfilo ? (
                <p className="flex items-center gap-2 text-sm text-emerald-800"><Unlock size={16} />
                  {sbloccato ? (giro.prova && profile?.role !== 'operatore_cassa'
                    ? `Prova: fai tu la referente con il tuo profilo, al posto di ${guide.find((g) => g.id === n.io)?.nome ?? 'la referente'}. Puoi cambiare e rinviare i turni e provare «Manda l'orario» senza PIN; niente cambia nei turni veri.`
                    : `Sei entrata con il tuo profilo come ${guide.find((g) => g.id === n.io)?.nome ?? 'referente'}${n.io === n.vice?.id ? ' (vice)' : ''}: puoi cambiare i turni e mandare l'orario, senza PIN.`) : aperturaFallita ? 'Non sono riuscita ad aprire il piano con il tuo profilo.' : 'Apro il piano con il tuo profilo…'}
                  {!sbloccato && aperturaFallita && (
                    <button onClick={() => setAperturaFallita(false)} disabled={lavoro} className="ml-2 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700">Riprova</button>
                  )}
                </p>
              ) : sbloccato ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 text-emerald-800"><Unlock size={16} /> Sbloccato da {guide.find((g) => g.id === chi)?.nome}</span>
                  <button onClick={blocca} className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700">Blocca</button>
                </div>
              ) : guide.length === 0 ? (
                <p className="text-sm text-slate-600">Il negozio non ha né referente né vice: chiedi all'azienda.</p>
              ) : (
                <div className="flex flex-wrap items-end gap-2 text-sm">
                  <span className="flex items-center gap-2 text-slate-700 w-full"><Lock size={16} /> Per cambiare i turni o mandare l'orario scegli il tuo nome e metti il tuo PIN.</span>
                  <div className="flex gap-2">
                    {guide.map((g) => (
                      <button key={g.id} onClick={() => setChi(g.id)}
                        className={`px-3 py-1.5 rounded-lg border ${chi === g.id ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700 border-slate-200'}`}>
                        {g.nome}{g.id === n.vice?.id ? ' (vice)' : ''}
                      </button>
                    ))}
                  </div>
                  <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="PIN" aria-label="PIN" className="w-28 rounded-lg border border-slate-300 px-3 py-1.5" />
                  <button onClick={() => void sblocca()} disabled={!chi || pin.length < 4 || lavoro}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white disabled:opacity-50">Sblocca</button>
                </div>
              )}
            </div>
          )}

          {/* Settimane del mese */}
          {sett && (
            <div className="flex items-center justify-between">
              <button onClick={() => setSettimana((i) => Math.max(0, i - 1))} disabled={settimana === 0} aria-label="Settimana prima"
                className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40"><ChevronLeft size={16} /></button>
              <span className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <CalendarDays size={16} /> Settimana dal {dataBreve(sett.lunedi)} al {dataBreve(giorniDellaSettimana(sett.lunedi)[6])}
              </span>
              <button onClick={() => setSettimana((i) => Math.min(settimane.length - 1, i + 1))} disabled={settimana >= settimane.length - 1} aria-label="Settimana dopo"
                className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40"><ChevronRight size={16} /></button>
            </div>
          )}

          {sett && (
            <div>
              <SettimanaGiro ctx={ctx} lunedi={sett.lunedi} turni={turniContati} avvisi={avvisi}
                cambiati={giro.stato !== 'chiuso' ? cambiati : undefined} ferie={ferieMese}
                bozzeInCorsivo={giro.stato === 'da_pubblicare' || giro.stato === 'chiuso'}
                onCella={puoCambiare ? (persona, data) => setCella({ persona, data }) : undefined} />
              <p className="px-1 pt-2 text-[11px] text-slate-500">
                Riquadrati in rosso i giorni cambiati rispetto al piano dell'azienda. Le segnalazioni stanno nel giorno e sulla persona, nella colonna Ore (lavorate / contratto che resta, in rosso se mancano ore: vanno in un turno oppure, d'accordo con la collega, tocchi il giorno e proponi un permesso) e nella riga «In negozio». Rosso da sistemare, arancione regola del negozio, grigio facoltativo.
                {(giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') && ' In corsivo i turni non ancora segnati come definitivi.'}
              </p>
            </div>
          )}

          {/* Niente elenco «Da guardare» (Patrizio, 23/12/2026: «ti avevo detto di levarlo», anche per la referente):
              le segnalazioni stanno nel giorno, sulla persona, nella colonna Ore e nella riga «In negozio». */}
          {sett && !completo && giro.stato === 'alla_referente' && (
            <p className="text-xs text-slate-500">Le regole da guardare (straordinario, ore sotto MODA, riposi) compaiono dopo il PIN della referente o della vice.</p>
          )}

          {/* Decisioni dell'azienda */}
          {(giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') && assenze.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <h3 className="font-semibold text-slate-800">Ferie e permessi che hai proposto e la decisione dell'azienda</h3>
              <ul className="mt-2 space-y-1">
                {assenze.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2">
                    {a.decisione === 'approvata'
                      ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800"><Check size={12} /> approvata</span>
                      : <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800"><X size={12} /> rifiutata</span>}
                    <span>{ctx.persone.find((p) => p.id === a.employee_id)?.nome} {giornoInParole(a.data)}: {propostaInParole(a)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') && n.modifiche.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <h3 className="font-semibold text-slate-800">Le tue modifiche e la decisione dell'azienda</h3>
              <ul className="mt-2 space-y-1">
                {n.modifiche.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-2">
                    {m.decisione === 'approvata'
                      ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800"><Check size={12} /> approvata</span>
                      : <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800"><X size={12} /> rifiutata</span>}
                    <span>{ctx.persone.find((p) => p.id === m.employee_id)?.nome} {giornoInParole(m.data)}: {m.prima ? orario(m.prima) : 'riposo'} → {m.dopo ? orario(m.dopo) : 'riposo'}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Azioni */}
          {giro.stato === 'alla_referente' && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="text-sm text-slate-600">{modifiche.length || assenze.length
                ? [modifiche.length ? `${modifiche.length} ${modifiche.length === 1 ? 'giorno cambiato' : 'giorni cambiati'}` : '', assenze.length ? `${assenze.length} ${assenze.length === 1 ? 'ferie o permesso proposto' : 'ferie e permessi proposti'}` : ''].filter(Boolean).join(', ')
                : 'Nessun cambio: puoi rinviarlo così com\'è'}</span>
              <button onClick={() => setRinvio(true)} disabled={!sbloccato}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 text-white disabled:opacity-50"><Send size={16} /> Rinvia all'azienda</button>
            </div>
          )}
          {/* Manda l'orario (Patrizio, 23/12/2026): finche' app e timbrature non sono attive, deciso il piano
              la referente manda a ogni collega solo il suo orario, su WhatsApp o stampato. */}
          {(giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') && ctx && (
            <MandaOrario giroId={giro.id} ctx={ctx} turni={turniContati} ferie={ferieMese} negozio={n.outlet.nome}
              referente={n.referente?.nome ?? null} decisoIl={giro.deciso_il ?? null} lunediIniziale={sett?.lunedi ?? null}
              puoMandare={sbloccato} prova={!!giro.prova}
              onApreWhatsApp={() => { fuoriPerWhatsApp.current = true; ultimoTocco.current = Date.now() }} />
          )}
          {giro.stato === 'da_pubblicare' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 flex flex-wrap items-center justify-between gap-2">
              <span><strong>Quando hai mandato l'orario a tutte</strong>, segna il piano come definitivo{n.bozze.length ? ` (restano ${n.bozze.length} giorni)` : ''}. Così diventa il piano che vale per il mese (app e timbrature lo useranno quando saranno attive).</span>
              <button onClick={() => setPubblica(true)} disabled={!sbloccato || !n.bozze.length}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white disabled:opacity-50"><Check size={16} /> Segna come definitivo</button>
            </div>
          )}

          {finito && (
            <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 font-medium flex items-center gap-2">
              <Check size={16} /> {finito}
            </div>
          )}
        </>
      )}

      {cella && giro && ctx && (
        <EditorCella
          key={`${cella.persona}|${cella.data}`}
          nome={ctx.persone.find((p) => p.id === cella.persona)?.nome ?? ''}
          data={cella.data}
          giorno={ctx.giorni.find((g) => g.data === cella.data)}
          regole={ctx.regole}
          attuale={(giro.copia ?? []).find((t) => t.employee_id === cella.persona && t.data === cella.data) ?? null}
          azienda={(giro.turni_azienda ?? []).find((t) => t.employee_id === cella.persona && t.data === cella.data) ?? null}
          lavoro={lavoro}
          onClose={() => setCella(null)}
          onSalva={(o) => void salvaCella(cella.persona, cella.data, o)}
          conProposte={!!proposte && proposte.giro === giro.id}
          proposta={assenze.find((a) => a.employee_id === cella.persona && a.data === cella.data) ?? null}
          oreSett={pieno?.contesto.persone.find((p) => p.id === cella.persona)?.oreSett ?? null}
          saldo={saldi.find((x) => x.employee_id === cella.persona) ?? null}
          giaProposte={oreProposte(inAttesa.filter((a) => !(a.employee_id === cella.persona && a.data === cella.data)), cella.persona)}
          onProponi={(tipo, ore, motivo) => void salvaProposta(cella.persona, cella.data, tipo, ore, motivo)}
        />
      )}

      {rinvio && giro && ctx && chi && (
        <FinestraRinvio
          modifiche={modifiche}
          proposte={assenze}
          nomi={new Map(ctx.persone.map((p) => [p.id, p.nome]))}
          avvisi={avvisi}
          lavoro={lavoro}
          motivi={bozzaRinvio?.giro === giro.id ? bozzaRinvio.motivi : {}}
          nota={bozzaRinvio?.giro === giro.id ? bozzaRinvio.nota : ''}
          onBozza={cambiaBozza}
          onClose={() => setRinvio(false)}
          onInvia={async (motivi, nota) => {
            if (!haChiave || !sbloccato) { setRinvio(false); return }
            setLavoro(true)
            try {
              const r = await rinviaAllAzienda(giro.id, chi, pin, motivi, avvisi, nota)
              if (r.errore !== null) { esitoPin(r.errore); return }
              setRinvio(false)
              blocca()
              try { if (chiaveBozza) sessionStorage.removeItem(chiaveBozza) } catch { /* niente */ }
              setBozzaRinvio(null)
              const mail = await avvisaPerMail(giro.id, 'rinviato')
              setFinito(`Finito: il piano è tornato all'azienda con ${r.modifiche} ${r.modifiche === 1 ? 'modifica' : 'modifiche'}${mail === 'inviata' ? ' ed è partita la mail' : ''}. Ti arriva una mail quando l'azienda ha deciso.`)
              await carica()
            } catch (e) {
              altroErrore(e, 'Non riesco a rinviare il piano.')
            } finally { setLavoro(false) }
          }}
        />
      )}

      {pubblica && giro && sett && chi && (
        <FinestraPubblica
          mese={giro.mese}
          settimana={sett}
          lavoro={lavoro}
          onClose={() => setPubblica(false)}
          onPubblica={async (dal, al) => {
            if (!haChiave || !sbloccato) { setPubblica(false); return }
            setLavoro(true)
            try {
              const r = await pubblicaDalNegozio(giro.id, chi, pin, dal, al)
              if (r.errore !== null) { esitoPin(r.errore); return }
              setPubblica(false)
              blocca()
              void avvisaPerMail(giro.id, 'pubblicato')
              setFinito(r.prova
                ? `Prova: ${r.pubblicati} turni sarebbero diventati definitivi${r.restano ? `, ne resterebbero ${r.restano} nelle altre settimane` : ''}. Nella prova non cambia niente e nessuno ha ricevuto niente.`
                : r.restano === 0
                ? `Finito: il piano del mese è definitivo (${r.pubblicati} turni in questa volta).`
                : `${r.pubblicati} turni sono definitivi. Restano ${r.restano} turni nelle altre settimane.`)
              await carica()
            } catch (e) {
              altroErrore(e, 'Non riesco a segnare i turni come definitivi.')
            } finally { setLavoro(false) }
          }}
        />
      )}
    </div>
  )
}

// ── Finestra del turno ────────────────────────────────────────────────

function EditorCella(props: {
  nome: string; data: string; giorno: import('../lib/turni').GiornoPiano | undefined; regole: import('../lib/turni').RegoleTurni
  attuale: TurnoGiro | null; azienda: TurnoGiro | null; lavoro: boolean
  onClose: () => void; onSalva: (o: OrarioGiro | null) => void
  /** ferie e permessi proposti (migration 600): false dove la funzione non c'e' */
  conProposte: boolean; proposta: AssenzaGiro | null; oreSett: number | null
  saldo: SaldoGiro | null; giaProposte: { ferie: number; permessi: number }
  onProponi: (tipo: AssenzaGiro['tipo'] | null, ore: number | null, motivo: string | null) => void
}) {
  const orari = orariDelGiorno(props.giorno)
  const [orePermesso, setOrePermesso] = useState(props.proposta?.tipo === 'ore' ? String(props.proposta.ore).replace('.', ',') : '2')
  const [motivo, setMotivo] = useState(props.proposta?.motivo ?? '')
  const giornata = props.oreSett ? Math.round(props.oreSett / (props.regole.giorniLavoroMax || 6) * 100) / 100 : 0
  const ore = Math.round(Number(orePermesso.replace(',', '.')) * 2) / 2
  // il saldo che resta dopo le altre proposte di questo mese (rosso se non basta: decide l'azienda)
  const resta = (s: number | null | undefined, gia: number) => (s == null ? null : s - gia)
  const restaFerie = resta(props.saldo?.ferie, props.giaProposte.ferie)
  const restaPermessi = resta(props.saldo?.permessi, props.giaProposte.permessi)
  const [inizio, setInizio] = useState(props.attuale?.inizio.slice(0, 5) ?? orari.find((o) => o >= '10:00') ?? orari[0])
  const [fine, setFine] = useState(props.attuale?.fine.slice(0, 5) ?? orari.find((o) => o >= '16:00') ?? orari[orari.length - 1])
  const valido = fine > inizio
  const pausa = valido ? pausaDelTurno(inizio, fine, props.regole) : 0
  return (
    <Modal open onClose={props.onClose} title={`${props.nome}, ${giornoInParole(props.data)}`}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">Nel piano dell'azienda: {props.azienda ? orario(props.azienda) : 'riposo'}</p>
        <div className="flex gap-3">
          <label className="flex-1">Entrata
            <select value={inizio} onChange={(e) => setInizio(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5">
              {orari.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <label className="flex-1">Uscita
            <select value={fine} onChange={(e) => setFine(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5">
              {orari.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
        </div>
        {valido
          ? <p className="text-slate-600">Pausa non pagata: {pausa ? `${pausa} minuti` : 'nessuna'} · ore lavorate {oreEMinuti((toMin(fine) - toMin(inizio) - pausa) / 60)}</p>
          : <p className="text-red-700">L'uscita deve essere dopo l'entrata.</p>}
        {props.conProposte && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
            <p className="font-medium text-slate-800">Ferie o permesso, d'accordo con la collega</p>
            <p className="text-xs text-slate-600">
              È una proposta: la decide l'azienda quando rinvii il piano. Il permesso si scala prima dalle ex festività, poi dai ROL. Il turno non si accorcia da solo: se serve, cambialo qui sopra.
            </p>
            <p className="text-xs text-slate-700">
              Saldo ferie: {restaFerie == null ? 'non nel tabulato' : <span className={restaFerie < 0 ? 'text-red-700 font-semibold' : ''}>{oreEMinuti(restaFerie)}</span>}
              {' · '}Saldo permessi: {restaPermessi == null ? 'non nel tabulato' : <span className={restaPermessi < 0 ? 'text-red-700 font-semibold' : ''}>{oreEMinuti(restaPermessi)}</span>}
              {(props.giaProposte.ferie > 0 || props.giaProposte.permessi > 0) && ' (già tolte le altre proposte del mese)'}
            </p>
            {props.proposta && <p className="text-emerald-800">Proposto: {propostaInParole(props.proposta)}</p>}
            <input value={motivo} onChange={(e) => setMotivo(e.target.value.slice(0, 300))} placeholder="Perché (facoltativo, lo legge l'azienda)"
              className="w-full rounded-lg border border-slate-300 px-2 py-1.5" />
            <div className="flex flex-wrap items-center gap-2">
              {giornata > 0 && <>
                <button onClick={() => props.onProponi('giornata', null, motivo.trim() || null)} disabled={props.lavoro}
                  className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-800 disabled:opacity-50">Giornata di ferie ({oreEMinuti(giornata)})</button>
                <button onClick={() => props.onProponi('mezza_giornata', null, motivo.trim() || null)} disabled={props.lavoro}
                  className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-800 disabled:opacity-50">Mezza giornata ({oreEMinuti(giornata / 2)})</button>
              </>}
              <span className="flex items-center gap-1">
                <input value={orePermesso} onChange={(e) => setOrePermesso(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 5))} inputMode="decimal" aria-label="Ore di permesso"
                  className="w-16 rounded-lg border border-slate-300 px-2 py-1.5" /> h
                <button onClick={() => props.onProponi('ore', ore, motivo.trim() || null)} disabled={props.lavoro || !(ore >= 0.5 && ore <= 12)}
                  className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-800 disabled:opacity-50">Proponi permesso</button>
              </span>
              {props.proposta && <button onClick={() => props.onProponi(null, null, null)} disabled={props.lavoro}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700">Togli la proposta</button>}
            </div>
            <p className="text-[11px] text-slate-500">Con la giornata di ferie il turno del giorno non si conta e si toglie se l'azienda la approva; se la rifiuta resta. Il permesso è a mezz'ore.</p>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          <button onClick={() => props.onSalva(null)} disabled={props.lavoro} className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700">Riposo</button>
          <div className="flex gap-2">
            <button onClick={props.onClose} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700">Annulla</button>
            <button onClick={() => props.onSalva({ inizio, fine, pausa_minuti: pausa })} disabled={!valido || props.lavoro}
              className="px-3 py-2 rounded-lg bg-emerald-700 text-white disabled:opacity-50">Salva</button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

const toMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))

// ── Rinvio all'azienda: i perché, poi gli avvisi ──────────────────────────

function FinestraRinvio(props: {
  modifiche: ReturnType<typeof differenze>; proposte: AssenzaGiro[]; nomi: Map<string, string>; avvisi: AvvisoGiro[]; lavoro: boolean
  /** i perché e la nota scritti finora: li tiene la pagina, cosi' chiudendo la finestra non si perdono */
  motivi: Record<string, string>; nota: string; onBozza: (b: { motivi: Record<string, string>; nota: string }) => void
  onClose: () => void; onInvia: (motivi: Record<string, string>, nota: string | null) => void
}) {
  const [passo, setPasso] = useState<'motivi' | 'avvisi'>('motivi')
  const { motivi, nota } = props
  // si mandano solo i perché delle modifiche che ci sono ancora
  const chiavi = new Set(props.modifiche.map((m) => chiaveGiorno(m.employee_id, m.data)))
  const invia = () => props.onInvia(Object.fromEntries(Object.entries(motivi).filter(([k]) => chiavi.has(k))), nota.trim() || null)
  return (
    <Modal open onClose={props.onClose} title="Rinvia all'azienda" maxWidthClass="max-w-2xl" closeOnBackdrop={false}>
      {passo === 'motivi' ? (
        <div className="space-y-3 text-sm">
          {props.proposte.length > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
              <p className="font-medium text-slate-800">Ferie e permessi che proponi ({props.proposte.length})</p>
              <ul className="mt-1 space-y-0.5 text-slate-700">
                {props.proposte.map((a) => <li key={a.id}>{props.nomi.get(a.employee_id)} {giornoInParole(a.data)}: {propostaInParole(a)}{a.motivo ? ` · «${a.motivo}»` : ''}</li>)}
              </ul>
            </div>
          )}
          {props.modifiche.length === 0
            ? <p className="text-slate-600">{props.proposte.length ? 'Non hai cambiato turni.' : 'Non hai cambiato niente: il piano torna all\'azienda così com\'è.'}</p>
            : <p className="text-slate-600">Per ogni cambio scrivi in poche parole il perché: l'azienda lo legge prima di decidere.</p>}
          <ul className="space-y-2 max-h-80 overflow-y-auto">
            {props.modifiche.map((m) => {
              const k = chiaveGiorno(m.employee_id, m.data)
              return (
                <li key={k} className="rounded-lg border border-slate-200 p-2">
                  <p className="font-medium text-slate-800">{props.nomi.get(m.employee_id)} {giornoInParole(m.data)}: {m.prima ? orario(m.prima) : 'riposo'} → {m.dopo ? orario(m.dopo) : 'riposo'}</p>
                  <input value={motivi[k] ?? ''} onChange={(e) => props.onBozza({ motivi: { ...motivi, [k]: e.target.value.slice(0, 300) }, nota })}
                    placeholder="Perché (facoltativo)" className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5" />
                </li>
              )
            })}
          </ul>
          <label className="block">Nota per l'azienda (facoltativa)
            <textarea value={nota} onChange={(e) => props.onBozza({ motivi, nota: e.target.value.slice(0, 1000) })} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5" />
          </label>
          <div className="flex justify-end gap-2">
            <button onClick={props.onClose} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700">Annulla</button>
            <button onClick={() => (props.avvisi.length ? setPasso('avvisi') : invia())} disabled={props.lavoro}
              className="px-3 py-2 rounded-lg bg-emerald-700 text-white disabled:opacity-50">{props.avvisi.length ? 'Avanti' : 'Rinvia all\'azienda'}</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          {(() => {
            const c = contaPerLivello(props.avvisi)
            const ore = props.avvisi.filter((a) => a.regola === 'ore_contratto').length
            return (
              <div className={`rounded-lg border p-3 ${c.grave ? 'border-red-300 bg-red-50/60 text-red-900' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
                <p className="font-semibold flex items-center gap-2"><AlertTriangle size={15} /> Ci sono {props.avvisi.length} regole da guardare nel mese{c.grave ? `, ${c.grave} da sistemare` : ''}: le trovi segnate nei giorni, sulle persone e nella colonna Ore</p>
                {ore > 0 && <p className="mt-1 font-semibold text-red-800">{ore === 1 ? 'Una settimana non torna' : `${ore} settimane non tornano`} con le ore di contratto: le ore che mancano vanno in un turno oppure, d'accordo con la collega, in un permesso: tocca il giorno e scegli «Proponi permesso».</p>}
                {/* solo le settimane che non tornano con le ore di contratto: le altre segnalazioni sono nella griglia (23/12/2026) */}
                {ore > 0 && <div className="mt-2 max-h-72 overflow-y-auto"><ListaAvvisiGiro avvisi={props.avvisi.filter((a) => a.regola === 'ore_contratto')} /></div>}
              </div>
            )
          })()}
          <p className="text-slate-600">Sono solo avvisi: puoi tornare a sistemare i turni oppure inviare lo stesso. L'azienda li vede con le tue modifiche.</p>
          <p className="text-xs text-slate-500">I perché e la nota che hai scritto restano: li ritrovi quando premi di nuovo «Rinvia all'azienda».</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button onClick={() => setPasso('motivi')} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700">Indietro</button>
            <button onClick={props.onClose} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700">Torno a sistemare i turni</button>
            <button onClick={invia} disabled={props.lavoro} className="px-3 py-2 rounded-lg bg-emerald-700 text-white disabled:opacity-50">
              {props.lavoro ? 'Invio…' : 'Invia lo stesso'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}

// ── Pubblicazione: tutto il mese o la settimana a video ─────────────────

function FinestraPubblica(props: {
  mese: string; settimana: { lunedi: string; date: string[] }; lavoro: boolean
  onClose: () => void; onPubblica: (dal: string, al: string) => void
}) {
  const [cosa, setCosa] = useState<'mese' | 'settimana'>('mese')
  const primo = props.mese.slice(0, 10)
  const anno = Number(primo.slice(0, 4)); const m = Number(primo.slice(5, 7))
  const ultimo = `${primo.slice(0, 8)}${String(new Date(Date.UTC(anno, m, 0)).getUTCDate()).padStart(2, '0')}`
  const dal = cosa === 'mese' ? primo : props.settimana.date[0]
  const al = cosa === 'mese' ? ultimo : props.settimana.date[props.settimana.date.length - 1]
  return (
    <Modal open onClose={props.onClose} title="Segna come definitivo">
      <div className="space-y-3 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={cosa === 'mese'} onChange={() => setCosa('mese')} /> Tutto il mese</label>
        <label className="flex items-center gap-2"><input type="radio" checked={cosa === 'settimana'} onChange={() => setCosa('settimana')} /> Solo la settimana dal {dataBreve(props.settimana.date[0])} al {dataBreve(props.settimana.date[props.settimana.date.length - 1])}</label>
        <p className="text-slate-600">I turni diventano quelli che valgono per il mese. Le colleghe che usano l'app li trovano lì; alle altre l'orario lo mandi tu con «WhatsApp» o «Stampa».</p>
        <div className="flex justify-end gap-2">
          <button onClick={props.onClose} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700">Annulla</button>
          <button onClick={() => props.onPubblica(dal, al)} disabled={props.lavoro} className="px-3 py-2 rounded-lg bg-blue-700 text-white disabled:opacity-50">
            {props.lavoro ? 'Salvo…' : 'Segna come definitivo'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
