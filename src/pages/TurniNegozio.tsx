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
import { giorniDellaSettimana, oreEMinuti, NOMI_GIORNO_BREVI, giornoIso } from '../lib/turni'
import {
  avvisiDelGiro, avvisiFerie, chiaveGiorno, differenze, giornoInParole, orariDelGiorno, oreSettimanaPersona,
  pausaDelTurno, settimaneDelMese, type AvvisoGiro, type TurnoGiro,
} from '../lib/giroTurni'
import {
  avvisaPerMail, controllaPin, datiNegozio, pubblicaDalNegozio, rinviaAllAzienda, salvaNellaCopia,
  type FerieGiro, type NegozioGiro, type OrarioGiro,
} from '../lib/giroTurniDb'
import type { ContestoGiro } from '../lib/giroTurni'
import { livelloDi, oreMancantiSettimana, versoTurno } from '../lib/giroTurni'
import ListaAvvisiGiro, { contaPerLivello, LegendaAvvisi } from '../components/ListaAvvisiGiro'

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const meseInParole = (mese: string) => `${MESI[Number(mese.slice(5, 7)) - 1]} ${mese.slice(0, 4)}`
const dataBreve = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`
const orario = (t: Pick<TurnoGiro, 'inizio' | 'fine'>) => `${t.inizio.slice(0, 5)}-${t.fine.slice(0, 5)}`

const STATO_TESTO: Record<string, string> = {
  alla_referente: 'Da guardare: puoi cambiare i turni e rinviarli all\'azienda',
  all_azienda: 'Rinviato all\'azienda: aspetta la sua decisione',
  da_pubblicare: 'Deciso dall\'azienda: puoi pubblicare i turni',
  chiuso: 'Pubblicato',
}

export default function TurniNegozio() {
  const { toast } = useToast()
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
  const ctx = completo ? pieno!.contesto : (giro?.contesto ?? null)
  const ferieMese = completo ? pieno!.ferie : (n?.ferie ?? [])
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
    if (giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') return n?.turni_piano ?? []
    return giro.copia ?? []
  }, [giro, n?.turni_piano])

  const avvisi: AvvisoGiro[] = useMemo(() => {
    if (!ctx || !completo) return []
    return [...avvisiFerie(ctx, turni, ferieMese, n?.ferie_entrate ?? []), ...avvisiDelGiro(ctx, turni)]
  }, [ctx, completo, turni, ferieMese, n?.ferie_entrate])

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
  const puoCambiare = sbloccato && giro?.stato === 'alla_referente'

  // Il PIN e' cambiato o si e' bloccato: si torna in sola lettura.
  const esitoPin = (msg: string) => {
    avvisa('error', msg)
    // si chiude ogni finestra: il clic dopo non deve consumare un altro tentativo del PIN
    setCella(null); setRinvio(false); setPubblica(false)
    if (/PIN/.test(msg)) blocca()
  }

  const sblocca = async () => {
    if (!giro || !chi || !pin) return
    setLavoro(true)
    try {
      const r = await controllaPin(giro.id, chi, pin)
      if (r.errore !== null) { esitoPin(r.errore); return }
      setSbloccato(true)
      setPieno({ giro: giro.id, contesto: r.contesto, ferie: r.ferie ?? [] })
      avvisa('success', 'Sbloccato: ora puoi cambiare i turni.')
    } catch (e) {
      avvisa('error', e instanceof Error ? e.message : 'Non riesco a controllare il PIN.')
    } finally { setLavoro(false) }
  }

  const blocca = () => { setSbloccato(false); setPin(''); setPieno(null) }

  // Il computer del negozio è condiviso: dopo 3 minuti senza usarlo, o se si passa ad altro, si blocca da solo.
  const ultimoTocco = useRef(Date.now())
  useEffect(() => {
    if (!sbloccato) return
    const tocca = () => { ultimoTocco.current = Date.now() }
    const nascosta = () => { if (document.visibilityState === 'hidden') blocca() }
    const timer = window.setInterval(() => { if (Date.now() - ultimoTocco.current > 3 * 60 * 1000) blocca() }, 15000)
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
  }, [sbloccato]) // eslint-disable-line react-hooks/exhaustive-deps

  // un errore che non è del PIN (per esempio il piano è già tornato all'azienda): si chiude e si rilegge
  const altroErrore = (e: unknown, ripiego: string) => {
    avvisa('error', e instanceof Error ? e.message : ripiego)
    setCella(null); setRinvio(false); setPubblica(false)
    void carica()
  }

  const salvaCella = async (persona: string, data: string, o: OrarioGiro | null) => {
    if (!giro || !chi || !pin || !sbloccato) return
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

  if (nonDisponibile) {
    return <div className="p-6"><PageHeader title="Turni del negozio" /><p className="text-sm text-slate-600">Questa funzione non è ancora attiva su questo gestionale.</p></div>
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-4">
      <PageHeader title="Turni del negozio" subtitle={giro ? `Piano di ${meseInParole(giro.mese)}` : 'Il piano del mese mandato dall\'azienda'} />

      {errore && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{errore}</div>}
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
              <strong>Giro di prova.</strong> Funziona come quello vero, ma niente viene pubblicato e nessuna collega riceve niente: i turni veri del negozio non cambiano.
            </div>
          )}

          {/* PIN della referente o della vice */}
          {(giro.stato === 'alla_referente' || giro.stato === 'da_pubblicare') && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              {sbloccato ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 text-emerald-800"><Unlock size={16} /> Sbloccato da {guide.find((g) => g.id === chi)?.nome}</span>
                  <button onClick={blocca} className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700">Blocca</button>
                </div>
              ) : guide.length === 0 ? (
                <p className="text-sm text-slate-600">Il negozio non ha né referente né vice: chiedi all'azienda.</p>
              ) : (
                <div className="flex flex-wrap items-end gap-2 text-sm">
                  <span className="flex items-center gap-2 text-slate-700 w-full"><Lock size={16} /> Per cambiare o pubblicare i turni scegli il tuo nome e metti il tuo PIN.</span>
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
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-2 py-2 text-left font-medium sticky left-0 bg-slate-50">Persona</th>
                    {giorniDellaSettimana(sett.lunedi).map((d) => {
                      const g = ctx.giorni.find((x) => x.data === d)
                      return (
                        <th key={d} className={`px-2 py-2 font-medium text-center ${!g ? 'text-slate-300' : g.chiuso ? 'text-slate-400' : ''}`}>
                          {NOMI_GIORNO_BREVI[giornoIso(d)]} {Number(d.slice(8))}{g?.chiuso ? ' chiuso' : ''}
                        </th>
                      )
                    })}
                    <th className="px-2 py-2 font-medium text-right">Ore</th>
                  </tr>
                </thead>
                <tbody>
                  {ctx.persone.map((p) => {
                    const ore = oreSettimanaPersona(ctx, turni, sett.lunedi, p.id)
                    const oltre = completo && p.oreSett != null && ore.fatte > ore.disponibili + 0.25
                    // le ore della settimana devono tornare con il contratto (Patrizio, 04/12/2026)
                    const manca = completo ? oreMancantiSettimana(p, turni.map(versoTurno), sett.lunedi, ctx.giorni.map((g) => g.data)) : 0
                    const preferiti = ctx.riposi?.preferiti?.[p.id] ?? []
                    return (
                      <tr key={p.id} className="border-t border-slate-100">
                        <td className="px-2 py-2 font-medium text-slate-800 whitespace-nowrap sticky left-0 bg-white">{p.nome}</td>
                        {giorniDellaSettimana(sett.lunedi).map((d) => {
                          const g = ctx.giorni.find((x) => x.data === d)
                          if (!g) return <td key={d} className="px-2 py-2 text-center text-slate-300">·</td>
                          const del = turni.filter((t) => t.employee_id === p.id && t.data === d)
                          const ferie = ferieMese.find((f) => f.employee_id === p.id && f.data === d)
                          const cambiato = cambiati.has(chiaveGiorno(p.id, d))
                          const bozza = del.some((t) => t.stato === 'bozza') && (giro.stato === 'da_pubblicare' || giro.stato === 'chiuso')
                          const contenuto = del.length
                            ? del.map((t) => <div key={t.inizio}>{orario(t)}{t.pausa_minuti ? <span className="text-slate-400"> · {t.pausa_minuti}'</span> : null}</div>)
                            : ferie?.tipo === 'giornata' ? <span className="text-emerald-700">ferie</span>
                            : (p.nonDisponibile ?? []).includes(d) ? <span className="text-slate-400">non disp.</span>
                            : preferiti.includes(giornoIso(d)) ? <span className="text-emerald-700">riposo preferito</span>
                            : <span className="text-slate-400">riposo</span>
                          return (
                            <td key={d} className="px-1 py-1 text-center">
                              {puoCambiare && !g.chiuso ? (
                                <button onClick={() => setCella({ persona: p.id, data: d })}
                                  className={`w-full rounded-md px-1 py-1.5 border ${cambiato ? 'border-amber-400 bg-amber-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                                  {contenuto}
                                </button>
                              ) : (
                                <div className={`rounded-md px-1 py-1.5 ${cambiato && giro.stato !== 'chiuso' ? 'bg-amber-50' : ''} ${bozza ? 'text-slate-500 italic' : ''}`}>{contenuto}</div>
                              )}
                            </td>
                          )
                        })}
                        <td className={`px-2 py-2 text-right whitespace-nowrap ${manca > 0 ? 'bg-red-50 text-red-700 font-semibold' : oltre ? 'text-amber-700 font-semibold' : 'text-slate-600'}`}>
                          {oreEMinuti(ore.fatte)}{completo && p.oreSett != null ? ` / ${oreEMinuti(ore.disponibili)}` : ''}
                          {manca > 0 && <span className="block text-[10px] font-semibold">mancano {oreEMinuti(manca)}</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-100">
                In giallo i giorni cambiati rispetto al piano dell'azienda. Ore: lavorate nella settimana / ore di contratto che restano (tolte ferie e giorni dell'altro mese); in rosso se non tornano: le ore che mancano vanno in un turno o diventano un permesso che l'azienda propone.
                {(giro.stato === 'da_pubblicare' || giro.stato === 'chiuso') && ' In corsivo i turni non ancora pubblicati.'}
              </p>
            </div>
          )}

          {/* Da guardare, settimana a video */}
          {sett && (() => {
            const qui = avvisi.filter((a) => a.settimana === sett.lunedi)
            if (!completo) return giro.stato === 'alla_referente'
              ? <p className="text-xs text-slate-500">Le regole da guardare (straordinario, ore sotto MODA, riposi) compaiono dopo il PIN della referente o della vice.</p>
              : null
            const gravi = qui.filter((a) => livelloDi(a) === 'grave').length
            return (
              <section aria-label="Da guardare" className={`rounded-xl border p-3 text-sm ${gravi ? 'border-red-300 bg-red-50/60 text-red-900' : qui.length ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-600'}`}>
                <h3 className="font-semibold flex items-center gap-2">{qui.length > 0 && <AlertTriangle size={15} />} Da guardare{qui.length ? ` (${qui.length}${gravi ? `, ${gravi} da sistemare` : ''})` : ''}</h3>
                {qui.length ? <><ListaAvvisiGiro avvisi={qui} className="mt-2" /><LegendaAvvisi /></>
                  : <p className="mt-1">Nessuna regola da segnalare in questa settimana.</p>}
                {avvisi.length > qui.length && <p className="mt-2 text-xs">Nelle altre settimane del mese: {avvisi.length - qui.length}.</p>}
              </section>
            )
          })()}

          {/* Decisioni dell'azienda */}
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
              <span className="text-sm text-slate-600">{modifiche.length ? `${modifiche.length} ${modifiche.length === 1 ? 'giorno cambiato' : 'giorni cambiati'}` : 'Nessun cambio: puoi rinviarlo così com\'è'}</span>
              <button onClick={() => setRinvio(true)} disabled={!sbloccato}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 text-white disabled:opacity-50"><Send size={16} /> Rinvia all'azienda</button>
            </div>
          )}
          {giro.stato === 'da_pubblicare' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 flex flex-wrap items-center justify-between gap-2">
              <span>{n.bozze.length ? `Restano da pubblicare ${n.bozze.length} giorni.` : 'Tutti i turni sono pubblicati.'} Dopo la pubblicazione ogni persona riceve i suoi turni nell'app.</span>
              <button onClick={() => setPubblica(true)} disabled={!sbloccato || !n.bozze.length}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white disabled:opacity-50"><Send size={16} /> Pubblica e invia</button>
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
        />
      )}

      {rinvio && giro && ctx && chi && (
        <FinestraRinvio
          modifiche={modifiche}
          nomi={new Map(ctx.persone.map((p) => [p.id, p.nome]))}
          avvisi={avvisi}
          lavoro={lavoro}
          motivi={bozzaRinvio?.giro === giro.id ? bozzaRinvio.motivi : {}}
          nota={bozzaRinvio?.giro === giro.id ? bozzaRinvio.nota : ''}
          onBozza={cambiaBozza}
          onClose={() => setRinvio(false)}
          onInvia={async (motivi, nota) => {
            if (!pin || !sbloccato) { setRinvio(false); return }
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
            if (!pin || !sbloccato) { setPubblica(false); return }
            setLavoro(true)
            try {
              const r = await pubblicaDalNegozio(giro.id, chi, pin, dal, al)
              if (r.errore !== null) { esitoPin(r.errore); return }
              setPubblica(false)
              blocca()
              void avvisaPerMail(giro.id, 'pubblicato')
              setFinito(r.prova
                ? `Prova: con questa pubblicazione sarebbero usciti ${r.pubblicati} turni${r.restano ? `, ne resterebbero ${r.restano} nelle altre settimane` : ''}. Nella prova nessun turno è stato pubblicato e nessuno ha ricevuto niente.`
                : r.restano === 0
                ? `Finito, tutti i turni del mese sono pubblicati (${r.pubblicati} in questa volta): ogni persona li vede nell'app.`
                : `Pubblicati ${r.pubblicati} turni: ogni persona li vede nell'app. Restano ${r.restano} turni da pubblicare nelle altre settimane.`)
              await carica()
            } catch (e) {
              altroErrore(e, 'Non riesco a pubblicare i turni.')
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
}) {
  const orari = orariDelGiorno(props.giorno)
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
  modifiche: ReturnType<typeof differenze>; nomi: Map<string, string>; avvisi: AvvisoGiro[]; lavoro: boolean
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
          {props.modifiche.length === 0
            ? <p className="text-slate-600">Non hai cambiato niente: il piano torna all'azienda così com'è.</p>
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
                <p className="font-semibold flex items-center gap-2"><AlertTriangle size={15} /> Ci sono {props.avvisi.length} regole da guardare nel mese{c.grave ? `, ${c.grave} da sistemare` : ''}</p>
                {ore > 0 && <p className="mt-1 font-semibold text-red-800">{ore === 1 ? 'Una settimana non torna' : `${ore} settimane non tornano`} con le ore di contratto: le ore che mancano vanno in un turno o diventano un permesso che l'azienda propone.</p>}
                <div className="mt-2 max-h-72 overflow-y-auto"><ListaAvvisiGiro avvisi={props.avvisi} /></div>
                <LegendaAvvisi />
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
    <Modal open onClose={props.onClose} title="Pubblica e invia">
      <div className="space-y-3 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={cosa === 'mese'} onChange={() => setCosa('mese')} /> Tutto il mese</label>
        <label className="flex items-center gap-2"><input type="radio" checked={cosa === 'settimana'} onChange={() => setCosa('settimana')} /> Solo la settimana dal {dataBreve(props.settimana.date[0])} al {dataBreve(props.settimana.date[props.settimana.date.length - 1])}</label>
        <p className="text-slate-600">Ogni persona riceve i suoi turni nell'app. I turni pubblicati valgono per le timbrature.</p>
        <div className="flex justify-end gap-2">
          <button onClick={props.onClose} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700">Annulla</button>
          <button onClick={() => props.onPubblica(dal, al)} disabled={props.lavoro} className="px-3 py-2 rounded-lg bg-blue-700 text-white disabled:opacity-50">
            {props.lavoro ? 'Pubblico…' : 'Pubblica e invia'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
