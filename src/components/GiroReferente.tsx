// Il giro del piano con la referente, lato azienda (Patrizio, 03/12/2026, migration 531).
// Sta nel piano del mese scelto: chi e' nell'elenco HR lo manda al negozio, vede quando torna,
// approva o rifiuta ogni modifica e lo rimanda alla referente, che lo pubblica.
// Mentre il piano e' dalla referente o in attesa di decisione i turni del piano non si
// cambiano dall'azienda (lo blocca PianiMensili): si puo' sempre ritirare il giro.

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, Loader2, Send, Undo2, X } from 'lucide-react'
import { useToast } from './Toast'
import { avvisiDelGiro, chiaveGiorno, livelloDi, conModifiche, contestoConProposte, senzaTurniInFerie, giornoInParole, propostaInParole, settimaneDelMese, type AvvisoGiro, type ContestoGiro, type TurnoGiro } from '../lib/giroTurni'
import ListaAvvisiGiro from './ListaAvvisiGiro'
import SettimanaGiro from './SettimanaGiro'
import {
  avvisaPerMail, decidiGiro, inviaGiro, pinDellaGuida, ritiraGiro, type AssenzaGiro, type Giro, type ModificaGiro, type PinGuida,
} from '../lib/giroTurniDb'

const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
const orario = (o: { inizio: string; fine: string } | null) => (o ? `${o.inizio.slice(0, 5)}-${o.fine.slice(0, 5)}` : 'riposo')

export default function GiroReferente(props: {
  outletId: string
  planId: string
  giro: Giro | null
  modifiche: ModificaGiro[]
  /** ferie e permessi proposti dalla referente (migration 600) */
  assenze: AssenzaGiro[]
  /** il piano e' ancora quello che vale: se no del giro aperto resta solo «Ritira» */
  pianoScelto: boolean
  /** chi e' nell'elenco HR, puo' scrivere i turni e il mese e' aperto */
  puoAgire: boolean
  /** Mese chiuso dai cedolini: niente si decide, la pagina dice perché (Patrizio, 22/12/2026). */
  meseChiuso?: boolean
  /** Ritirare un giro resta possibile anche a mese chiuso: non cambia nessun turno. */
  puoRitirare?: boolean
  nomeMese?: string
  occupato: boolean
  /** i turni del piano (non annullati): prima di mandarlo si controllano le ore della settimana */
  turniPiano: TurnoGiro[]
  /** il contesto del mese per gli avvisi della referente (null = non calcolato, l'errore lo mostra chi chiama) */
  contesto: () => Promise<ContestoGiro | null>
  /** dopo ogni passaggio: rileggere giro e turni */
  onCambiato: () => void
  /** le modifiche approvate sono sui turni: ricalcolare lo straordinario di quelle persone e settimane */
  onApprovate: (tocchi: { employeeId: string; data: string }[]) => Promise<void>
}) {
  const { toast } = useToast()
  const [pin, setPin] = useState<PinGuida | null | undefined>(undefined)
  const [nota, setNota] = useState('')
  // giro di prova (migration 533): l'account di cassa con cui si prova, oppure (migration 597) il
  // profilo della persona dell'elenco HR che fa la referente della prova
  const [prova, setProva] = useState(false)
  const [cassaProva, setCassaProva] = useState('')
  const [lavoro, setLavoro] = useState(false)
  const [decisioni, setDecisioni] = useState<Record<string, 'approvata' | 'rifiutata'>>({})
  // Prima di mandare, le settimane in cui le ore non tornano con il contratto (Patrizio, 04/12/2026)
  const [controllo, setControllo] = useState<{ ctx: ContestoGiro; avvisi: AvvisoGiro[] } | null>(null)
  const { giro } = props
  const aperto = giro && ['alla_referente', 'all_azienda', 'da_pubblicare'].includes(giro.stato)

  useEffect(() => {
    let vivo = true
    pinDellaGuida(props.outletId).then((p) => { if (vivo) setPin(p) }).catch(() => { if (vivo) setPin(null) })
    return () => { vivo = false }
  }, [props.outletId, giro?.id, giro?.stato])
  useEffect(() => { setDecisioni({}); setNota('') }, [giro?.id, giro?.stato])

  const nomi = useMemo(() => new Map((giro?.contesto?.persone ?? []).map((p) => [p.id, p.nome])), [giro?.contesto])
  // Come diventa il piano con le modifiche approvate: gli avvisi del risultato.
  const avvisiDopo = useMemo(() => {
    if (!giro || giro.stato !== 'all_azienda') return []
    const approvate = props.modifiche.filter((m) => decisioni[m.id] === 'approvata')
    const ferie = props.assenze.filter((a) => decisioni[a.id] === 'approvata')
    return avvisiDelGiro(contestoConProposte(giro.contesto, ferie), senzaTurniInFerie(conModifiche(giro.turni_azienda ?? [], approvate), ferie))
  }, [giro, props.modifiche, props.assenze, decisioni])
  // da decidere: le modifiche dei turni e le ferie e i permessi proposti, con lo stesso elenco di id
  const daDecidere = useMemo(() => [...props.modifiche.map((m) => m.id), ...props.assenze.map((a) => a.id)], [props.modifiche, props.assenze])
  // le modifiche e le proposte ancora senza Approva o Rifiuta, in parole («Manescalchi Elisa venerdì 8»)
  const mancanti = [
    ...props.modifiche.filter((m) => !decisioni[m.id]).map((m) => `${nomi.get(m.employee_id) ?? 'Persona'} ${giornoInParole(m.data)}`),
    ...props.assenze.filter((a) => !decisioni[a.id]).map((a) => `${nomi.get(a.employee_id) ?? 'Persona'} ${giornoInParole(a.data)} (${propostaInParole(a)})`),
  ]

  // Le settimane del mese con i turni dell'azienda e con quelli della referente, e i loro avvisi
  const rinviato = giro?.stato === 'all_azienda'
  const settimane = useMemo(() => (giro && rinviato ? settimaneDelMese(giro.contesto) : []), [giro, rinviato])
  const copiaReferente = useMemo(() => (giro && rinviato ? senzaTurniInFerie(conModifiche(giro.turni_azienda ?? [], props.modifiche), props.assenze) : []), [giro, rinviato, props.modifiche, props.assenze])
  const avvisiAzienda = useMemo(() => (giro && rinviato ? avvisiDelGiro(giro.contesto, giro.turni_azienda ?? []) : []), [giro, rinviato])
  const ctxReferente = useMemo(() => (giro ? contestoConProposte(giro.contesto, props.assenze) : null), [giro, props.assenze])
  const avvisiReferente = useMemo(() => (giro && rinviato && ctxReferente ? avvisiDelGiro(ctxReferente, copiaReferente) : []), [giro, rinviato, copiaReferente, ctxReferente])

  // La 531 non c'e' su questo gestionale: niente giro.
  if (pin === null && !giro) return null
  if (pin === undefined && !giro) return null

  const esegui = async (fn: () => Promise<void>) => {
    setLavoro(true)
    try { await fn() } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Operazione non riuscita.' })
    } finally { setLavoro(false) }
  }

  const invia = (giaControllato: ContestoGiro | null = null) => esegui(async () => {
    if (prova && !cassaProva) { toast({ type: 'error', message: 'Per la prova scegli chi fa la referente: un account di cassa o il profilo di una persona.' }); return }
    const ctx = giaControllato ?? await props.contesto()
    if (!ctx) return
    if (!giaControllato) {
      const ore = avvisiDelGiro(ctx, props.turniPiano).filter((a) => a.regola === 'ore_contratto')
      if (ore.length) { setControllo({ ctx, avvisi: ore }); return }
    }
    setControllo(null)
    const id = await inviaGiro(props.planId, ctx, nota.trim() || null, prova ? { cassa: cassaProva } : null)
    const mail = await avvisaPerMail(id, 'inviato')
    toast({ type: 'success', message: prova
      ? `Prova mandata: la vede solo l'account di cassa scelto${mail === 'inviata' ? ', la mail è arrivata solo a te' : ''}. I turni veri non cambiano.`
      : mail === 'inviata' ? 'Piano mandato al negozio: è partita la mail.' : 'Piano mandato al negozio. La mail non è partita: avvisa tu la referente.' })
    setProva(false); setCassaProva('')
    props.onCambiato()
  })

  const ritira = () => esegui(async () => {
    if (!giro) return
    await ritiraGiro(giro.id)
    toast({ type: 'success', message: giro.prova ? 'Prova ritirata.' : props.meseChiuso ? 'Giro ritirato. Il mese resta chiuso: i turni non cambiano.' : 'Giro ritirato: i turni del piano si cambiano di nuovo da qui.' })
    props.onCambiato()
  })

  const decidi = () => esegui(async () => {
    if (!giro) return
    const lista = daDecidere.map((id) => ({ id, decisione: decisioni[id] }))
    if (lista.some((x) => !x.decisione)) { toast({ type: 'error', message: 'Decidi ogni modifica e ogni ferie o permesso proposto prima di rimandare il piano.' }); return }
    const r = await decidiGiro(giro.id, lista as { id: string; decisione: 'approvata' | 'rifiutata' }[], nota.trim() || null)
    const approvate = props.modifiche.filter((m) => decisioni[m.id] === 'approvata').map((m) => ({ employeeId: m.employee_id, data: m.data }))
    if (approvate.length && !giro.prova) await props.onApprovate(approvate)
    const mail = await avvisaPerMail(giro.id, 'deciso')
    const ferie = props.assenze.length ? ` Ferie e permessi: ${r.ferie_approvate ?? 0} approvati${giro.prova ? '' : ' (scalano il saldo e sono in Approvazioni ferie)'}, ${r.ferie_rifiutate ?? 0} rifiutati.` : ''
    toast({ type: 'success', duration: 10000, message: giro.prova
      ? `Prova: ${r.approvate} approvate, ${r.rifiutate} rifiutate, nessun turno vero cambiato${props.assenze.length ? ' e nessuna ferie vera' : ''}.${ferie} Ora la «pubblicazione» con l'accesso di prova${mail === 'inviata' ? ' (mail arrivata solo a te)' : ''}.`
      : `Decisioni salvate: ${r.approvate} approvate, ${r.rifiutate} rifiutate. Il piano torna alla referente per la pubblicazione${mail === 'inviata' ? ' (mail partita)' : ''}.${ferie}` })
    props.onCambiato()
  })

  const fermo = lavoro || props.occupato || !props.puoAgire
  const statoPin = (x: PinGuida['referente'], ruolo: string) => !x ? null : (
    <li key={ruolo}>{ruolo} {x.nome}: {x.profilo ? <span className="text-emerald-700">entra con il suo profilo ({x.profilo}), senza PIN</span>
      : x.pin ? <span className="text-emerald-700">PIN attivo</span>
      : <span className="text-amber-800">non ha ancora il PIN (lo crea l'HR in Dipendenti, Presenze, App del dipendente)</span>}</li>
  )

  return (
    <div className="px-4 py-3 border-b border-slate-100 text-sm bg-slate-50/60 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-slate-800">Giro con la referente{props.nomeMese ? <> di <span className="capitalize">{props.nomeMese}</span></> : ''}{aperto && giro?.prova ? ' (prova)' : ''}</h4>
        {aperto && (props.puoAgire || props.puoRitirare) && (
          <button type="button" onClick={() => void ritira()} disabled={lavoro || props.occupato}
            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 disabled:opacity-50"><Undo2 size={13} /> Ritira il giro</button>
        )}
      </div>

      {props.meseChiuso && (
        <p className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-slate-800">
          <strong>Mese chiuso.</strong> Le buste paga di questo mese sono già arrivate: i turni non si cambiano più, quindi qui non si approva, non si rifiuta e non si manda niente. Se cercavi un altro mese, cambialo con le frecce in alto.
        </p>
      )}

      {aperto && giro?.prova && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
          <strong>Giro di prova.</strong> Lo vede solo chi fa la referente della prova (l'account di cassa o la persona scelta), le mail arrivano solo a chi l'ha mandato e a quella persona, approvare non cambia i turni veri e «Pubblica» non pubblica niente. I turni del piano restano modificabili come sempre.
        </p>
      )}

      {aperto && !props.pianoScelto && !giro?.prova && (
        <p className="text-red-800">Questo piano non è più quello che vale per il mese, ma ha ancora un giro aperto con la referente: ritira il giro.</p>
      )}

      {!aperto && props.pianoScelto && !props.meseChiuso && (
        <>
          {giro?.stato === 'chiuso' && <p className="text-emerald-800">Ultimo giro chiuso: pubblicato da {giro.pubblicato_da_nome ?? 'la referente'} il {quando(giro.pubblicato_il)}.</p>}
          <p className="text-slate-600">Manda il piano al negozio: la referente o la vice lo guarda dal suo profilo del gestionale (senza PIN) oppure dal computer del negozio con il suo PIN, cambia quello che serve e lo rinvia. Finché il giro è aperto i turni qui non si cambiano.</p>
          {pin && (
            <ul className="text-xs text-slate-700 list-disc pl-5">
              {statoPin(pin.referente, 'Referente')}
              {statoPin(pin.vice, 'Vice')}
              {!pin.referente && !pin.vice && <li className="text-amber-800">Il negozio non ha né referente né vice: sceglile in «Persone».</li>}
              {!pin.telefono && !pin.referente?.profilo && !pin.vice?.profilo && <li className="text-amber-800">Né referente né vice hanno un profilo del gestionale collegato, e il negozio non ha l'accesso di cassa: la mail non parte e nessuno potrà aprire il piano.</li>}
            </ul>
          )}
          {props.puoAgire && ((pin?.telefoni?.length ?? 0) > 0 || (pin?.profili_prova?.length ?? 0) > 0) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-900 space-y-1.5">
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={prova} onChange={(e) => { setProva(e.target.checked); if (!e.target.checked) setCassaProva('') }} />
                È una prova: niente di vero cambia
              </label>
              {prova && (
                <>
                  <p>Scegli chi fa la referente nella prova: un account di cassa oppure il profilo di una persona, che entra con il suo accesso senza PIN. La vede solo chi scegli, approvare non cambia i turni e «Pubblica» non pubblica niente. Le mail arrivano solo a te e, se scegli una persona, a lei quelle per la referente. Finché la prova è aperta non si manda il giro vero.</p>
                  <select value={cassaProva} onChange={(e) => setCassaProva(e.target.value)} className="rounded border border-amber-300 bg-white px-2 py-1 text-sm">
                    <option value="">Chi fa la referente nella prova…</option>
                    {(pin?.profili_prova?.length ?? 0) > 0 && (
                      <optgroup label="Una persona, con il suo profilo">
                        {(pin?.profili_prova ?? []).map((t) => <option key={t.id} value={t.id}>{t.nome ?? t.email ?? t.id}{t.nome && t.email ? ` (${t.email})` : ''}</option>)}
                      </optgroup>
                    )}
                    {(pin?.telefoni?.length ?? 0) > 0 && (
                      <optgroup label="Un account di cassa del negozio, con il PIN">
                        {(pin?.telefoni ?? []).map((t) => <option key={t.id} value={t.id}>{t.email ?? t.id}</option>)}
                      </optgroup>
                    )}
                  </select>
                </>
              )}
            </div>
          )}
          {props.puoAgire && (
            <div className="flex flex-wrap items-end gap-2">
              <textarea value={nota} onChange={(e) => setNota(e.target.value.slice(0, 1000))} rows={1} placeholder="Nota per la referente (facoltativa)"
                className="flex-1 min-w-[14rem] rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
              <button type="button" onClick={() => void invia()} disabled={fermo || !!controllo || !!(pin && !pin.referente && !pin.vice)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white font-semibold disabled:opacity-50">
                {lavoro ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} {prova ? 'Manda la prova' : 'Manda al negozio'}
              </button>
            </div>
          )}
        </>
      )}

      {controllo && !aperto && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-red-900 space-y-2">
          <p className="font-semibold flex items-center gap-1.5"><AlertTriangle size={14} /> Prima di mandare: {controllo.avvisi.length === 1 ? 'una settimana non torna' : `${controllo.avvisi.length} settimane non tornano`} con le ore di contratto</p>
          <p className="text-xs">Un contratto da 40 ore non chiude a 39 e mezza: le ore che mancano vanno in un turno, oppure in un permesso: lo inserisci tu dal giorno del piano («Ferie o permesso») o lo propone la referente nel giro, d'accordo con la collega.</p>
          <ListaAvvisiGiro avvisi={controllo.avvisi} className="text-xs" />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setControllo(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700">Torno a sistemare</button>
            <button type="button" onClick={() => void invia(controllo.ctx)} disabled={fermo}
              className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold disabled:opacity-50">{prova ? 'Manda la prova lo stesso' : 'Manda lo stesso'}</button>
          </div>
        </div>
      )}

      {giro?.stato === 'alla_referente' && (
        <p className="text-blue-900">Mandato da {giro.inviato_da_nome ?? 'HR'} il {quando(giro.inviato_il)}: è dalla referente. {giro.prova ? 'È una prova: i turni del piano restano modificabili.' : 'I turni del piano restano fermi finché non lo rinvia (o finché non ritiri il giro).'}</p>
      )}

      {giro?.stato === 'da_pubblicare' && !props.meseChiuso && (
        <p className="text-blue-900">Deciso da {giro.deciso_da_nome ?? 'HR'} il {quando(giro.deciso_il)}: tocca alla referente pubblicare dal computer del negozio{giro.pubblicato_il ? ` (ha già pubblicato una parte il ${quando(giro.pubblicato_il)})` : ''}.</p>
      )}

      {giro?.stato === 'all_azienda' && (
        <div className="space-y-2">
          <p className="text-slate-800">
            Rinviato da {giro.rinviato_da_nome ?? 'la referente'} il {quando(giro.rinviato_il)} con {props.modifiche.length} {props.modifiche.length === 1 ? 'modifica' : 'modifiche'}{props.assenze.length ? ` e ${props.assenze.length} ${props.assenze.length === 1 ? 'ferie o permesso proposto' : 'ferie e permessi proposti'}` : ''}.
            {giro.nota_referente && <> Nota: «{giro.nota_referente}»</>}
          </p>
          {daDecidere.length > 0 && (
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setDecisioni(Object.fromEntries(daDecidere.map((id) => [id, 'approvata'])))} disabled={fermo}
                className="px-2 py-1 rounded border border-emerald-300 text-emerald-800 bg-white">Approva tutte</button>
              <button type="button" onClick={() => setDecisioni(Object.fromEntries(daDecidere.map((id) => [id, 'rifiutata'])))} disabled={fermo}
                className="px-2 py-1 rounded border border-red-300 text-red-800 bg-white">Rifiuta tutte</button>
            </div>
          )}
          {/* Settimana per settimana (Patrizio, 04/12/2026): sopra come l'ha mandata l'azienda, sotto con le
              modifiche della referente riquadrate in rosso, e sotto ancora le modifiche da decidere. Le
              settimane senza modifiche una volta sola, con il bordo verde. */}
          {settimane.map((sett) => {
            const mods = props.modifiche.filter((m) => sett.date.includes(m.data))
            // ferie e permessi proposti dalla referente dentro la settimana (Patrizio, 23/12/2026: alla Sede
            // vedeva tutto verde e le proposte stavano in fondo alla pagina): la settimana non e' piu' «verde»,
            // il giorno e' riquadrato con la proposta scritta e Approva o Rifiuta stanno sotto la settimana
            const ass = props.assenze.filter((a) => sett.date.includes(a.data))
            const dal = `${Number(sett.lunedi.slice(8))}/${Number(sett.lunedi.slice(5, 7))}`
            if (!mods.length && !ass.length) return (
              <SettimanaGiro key={sett.lunedi} ctx={giro.contesto} lunedi={sett.lunedi} turni={giro.turni_azienda ?? []} avvisi={avvisiAzienda} bordo="verde"
                titolo={<span className="font-semibold text-slate-800">Settimana dal {dal}: <span className="text-emerald-700">nessuna modifica</span></span>} />
            )
            const cambiati = new Set([...mods.map((m) => chiaveGiorno(m.employee_id, m.data)), ...ass.map((a) => chiaveGiorno(a.employee_id, a.data))])
            const ferieProposte = ass.map((a) => ({ employee_id: a.employee_id, data: a.data, tipo: a.tipo, ore: Number(a.ore ?? 0), proposta: true }))
            const titolo = [
              mods.length ? `${mods.length} ${mods.length === 1 ? 'modifica' : 'modifiche'} dei turni della referente` : '',
              ass.length ? `${ass.length} ${ass.length === 1 ? 'ferie o permesso proposto' : 'ferie e permessi proposti'} dalla referente` : '',
            ].filter(Boolean).join(' e ')
            return (
              <section key={sett.lunedi} className="rounded-xl border-2 border-red-500 bg-red-50/50 p-2 space-y-2">
                <h5 className="font-semibold text-slate-800 px-1">Settimana dal {dal}: {titolo}</h5>
                <SettimanaGiro ctx={giro.contesto} lunedi={sett.lunedi} turni={giro.turni_azienda ?? []} avvisi={avvisiAzienda}
                  titolo={<span className="font-medium text-slate-700">Come l'ha mandata l'azienda</span>} />
                <SettimanaGiro ctx={ctxReferente ?? giro.contesto} lunedi={sett.lunedi} turni={copiaReferente} avvisi={avvisiReferente} cambiati={cambiati} bordo="rosso"
                  ferie={ferieProposte}
                  titolo={<span className="font-medium text-red-800">Con le modifiche e le proposte della referente (riquadrate in rosso)</span>} />
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                    {mods.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="font-medium text-slate-800">{nomi.get(m.employee_id) ?? 'Persona'} {giornoInParole(m.data)}: {orario(m.prima)} → {orario(m.dopo)}</p>
                      {m.motivo && <p className="text-xs text-slate-600">Perché: «{m.motivo}»</p>}
                    </div>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => setDecisioni((d) => ({ ...d, [m.id]: 'approvata' }))} disabled={fermo} aria-pressed={decisioni[m.id] === 'approvata'}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border ${decisioni[m.id] === 'approvata' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-800 border-emerald-300'}`}><Check size={12} /> Approva</button>
                      <button type="button" onClick={() => setDecisioni((d) => ({ ...d, [m.id]: 'rifiutata' }))} disabled={fermo} aria-pressed={decisioni[m.id] === 'rifiutata'}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border ${decisioni[m.id] === 'rifiutata' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-red-800 border-red-300'}`}><X size={12} /> Rifiuta</button>
                    </div>
                  </li>
                ))}
                    {ass.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="font-medium text-slate-800">{nomi.get(a.employee_id) ?? 'Persona'} {giornoInParole(a.data)}: {propostaInParole(a)} <span className="text-xs font-normal text-emerald-700">(proposta di ferie o permesso)</span></p>
                      {a.motivo && <p className="text-xs text-slate-600">Perché: «{a.motivo}»</p>}
                    </div>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => setDecisioni((d) => ({ ...d, [a.id]: 'approvata' }))} disabled={fermo} aria-pressed={decisioni[a.id] === 'approvata'}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border ${decisioni[a.id] === 'approvata' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-800 border-emerald-300'}`}><Check size={12} /> Approva</button>
                      <button type="button" onClick={() => setDecisioni((d) => ({ ...d, [a.id]: 'rifiutata' }))} disabled={fermo} aria-pressed={decisioni[a.id] === 'rifiutata'}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border ${decisioni[a.id] === 'rifiutata' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-red-800 border-red-300'}`}><X size={12} /> Rifiuta</button>
                    </div>
                  </li>
                ))}
                </ul>
                {ass.length > 0 && <p className="px-1 text-xs text-slate-600">Ferie e permessi approvati diventano richieste approvate come da Approvazioni ferie{giro.prova ? ' (in prova no: nessuna ferie vera nasce)' : ''}: scalano il saldo (il permesso prima dalle ex festività, poi dai ROL) e la giornata di ferie toglie il turno del giorno. Rifiutati non lasciano niente: il turno resta com'è.</p>}
              </section>
            )
          })}
          {/* Niente elenco degli avvisi qui (Patrizio, 23/12/2026: «crea solo grande confusione»): gli stessi
              avvisi stanno gia' dentro le settimane, sul giorno, sulla persona e nella riga «In negozio». */}
          {(() => {
            // Solo quello che nasce dal miscuglio delle decisioni (revisore, 23/12/2026): approvando una modifica
            // e rifiutandone un'altra un giorno puo' restare scoperto, e nessuna delle due griglie lo mostra.
            // Solo i problemi veri (in rosso: negozio scoperto, una persona sola, nessun riposo, ferie con un turno)
            // che non stanno in nessuna delle due griglie, confrontati per regola, persona e giorno, mai per testo:
            // uno straordinario che cambia numero non e' una cosa nuova (Patrizio, 23/12/2026).
            const chiave = (a: AvvisoGiro) => `${a.regola}|${a.employeeId ?? ''}|${a.data ?? a.settimana}`
            const giaVisti = new Set([...avvisiAzienda, ...avvisiReferente].map(chiave))
            const nuovi = avvisiDopo.filter((a) => a.regola !== 'ore_contratto' && livelloDi(a) === 'grave' && !giaVisti.has(chiave(a)))
            return nuovi.length > 0 && (
              <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                <p className="font-semibold flex items-center gap-1.5"><AlertTriangle size={14} /> Attenzione: con le decisioni che hai preso succede questo, e nelle settimane sopra non si vede</p>
                <ListaAvvisiGiro avvisi={nuovi} className="mt-1 text-xs" />
              </div>
            )
          })()}
          {(() => {
            const ore = avvisiDopo.filter((a) => a.regola === 'ore_contratto')
            return ore.length > 0 && (
              <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-red-900">
                <p className="font-semibold flex items-center gap-1.5"><AlertTriangle size={14} /> Prima di rimandare: {ore.length === 1 ? 'una settimana non torna' : `${ore.length} settimane non tornano`} con le ore di contratto</p>
                <p className="text-xs">Le ore che mancano vanno in un turno (rifiutando la modifica che le toglie), oppure in un permesso: dopo la decisione lo inserisci dal giorno del piano («Ferie o permesso»).</p>
                <ListaAvvisiGiro avvisi={ore} className="mt-1 text-xs" />
              </div>
            )
          })()}
          {props.puoAgire && (
            <div className="flex flex-wrap items-end gap-2">
              <textarea value={nota} onChange={(e) => setNota(e.target.value.slice(0, 1000))} rows={1} placeholder="Nota per la referente (facoltativa)"
                className="flex-1 min-w-[14rem] rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
              <button type="button" onClick={() => void decidi()} disabled={fermo || mancanti.length > 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white font-semibold disabled:opacity-50">
                {lavoro ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Conferma e rimanda al negozio
              </button>
              {/* perche' il pulsante e' spento (Patrizio, 23/12/2026: «non capisco perché non mi permette di rimandarlo») */}
              {mancanti.length > 0 && (
                <p className="w-full text-sm text-red-800">
                  Per rimandare decidi tutte le modifiche e le proposte: {mancanti.length === 1 ? 'manca' : 'mancano'} {mancanti.join(', ')}.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
