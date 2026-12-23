// «Manda l'orario» (Patrizio, 23/12/2026): finché app e timbrature non sono attive, deciso il piano la
// referente manda a ogni collega solo il suo orario, della settimana o del mese, su WhatsApp o stampato.
// Niente invii automatici: WhatsApp si apre con il messaggio pronto e il contatto lo sceglie lei.

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, MessageCircle, Printer } from 'lucide-react'
import { useToast } from './Toast'
import { getCurrentTenant } from '../lib/tenants'
import { oreSettimanaIntera, settimaneDelMese, type ContestoGiro, type TurnoGiro } from '../lib/giroTurni'
import type { FerieGiro } from '../lib/giroTurniDb'
import { schedaPersona, linkWhatsApp, messaggioOrario, oreDeiGiorni, periodoInParole } from '../lib/orarioPersona'
import { giorniDellaSettimana, oreEMinuti } from '../lib/turni'

const oggiRoma = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
const oraRoma = (iso: string) => new Date(iso).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
const comeNome = (s: string) => s.toLowerCase().replace(/(^|[\s/'-])\p{L}/gu, (x) => x.toUpperCase())

export default function MandaOrario(props: {
  giroId: string
  ctx: ContestoGiro
  turni: TurnoGiro[]
  ferie: FerieGiro[]
  negozio: string
  /** la referente del negozio: «per qualsiasi cosa chiedi a…» */
  referente: string | null
  /** giorno della decisione dell'azienda, scritto sul foglio */
  decisoIl: string | null
  /** settimana a video nella pagina, per partire da quella */
  lunediIniziale: string | null
  /** referente o vice entrata con il PIN o con il suo profilo */
  puoMandare: boolean
  /** giro di prova: il messaggio si apre davvero, va mandato solo a se stesse */
  prova?: boolean
  /** appena prima di aprire WhatsApp: la pagina col PIN non si deve bloccare andando in secondo piano */
  onApreWhatsApp?: () => void
}) {
  const { toast } = useToast()
  const [cosa, setCosa] = useState<'settimana' | 'mese'>('settimana')
  const settimane = useMemo(() => settimaneDelMese(props.ctx), [props.ctx])
  const [i, setI] = useState(() => Math.max(0, settimane.findIndex((s) => s.lunedi === props.lunediIniziale)))
  // segue la settimana scelta nella pagina (all'apertura la pagina va sulla settimana di oggi dopo)
  useEffect(() => {
    const k = settimane.findIndex((s) => s.lunedi === props.lunediIniziale)
    if (k >= 0) setI(k)
  }, [props.lunediIniziale, settimane])
  const sett = settimane[Math.min(i, settimane.length - 1)]
  const [mandati, setMandati] = useState(0) // per rileggere le spunte dopo un invio
  const tenant = getCurrentTenant()
  const azienda = tenant.displayName.replace(/\s+s\.?r\.?l\.?$/i, '')
  const negozio = comeNome(props.negozio)
  const dateMese = props.ctx.giorni.map((g) => g.data)
  // la settimana si manda intera anche a cavallo di due mesi, con i turni dell'altro mese (regola del 27/11/2026)
  const settIntera = useMemo(() => (sett ? giorniDellaSettimana(sett.lunedi) : []), [sett])
  const date = cosa === 'mese' ? dateMese : settIntera
  const fuori = useMemo(() => new Set(settIntera.filter((d) => !props.ctx.giorni.some((g) => g.data === d))), [settIntera, props.ctx])
  const chiusi = useMemo(() => new Set([...props.ctx.giorni.filter((g) => g.chiuso).map((g) => g.data), ...(props.ctx.chiusiFuori ?? [])]), [props.ctx])
  const chiave = (id: string, come: 'whatsapp' | 'stampa') => `giro-orario-${come}|${props.giroId}|${id}|${cosa === 'mese' ? 'mese' : sett?.lunedi ?? ''}`
  const lettoIl = (id: string, come: 'whatsapp' | 'stampa'): string | null => {
    void mandati
    try { return localStorage.getItem(chiave(id, come)) } catch { return null }
  }
  const segna = (id: string, come: 'whatsapp' | 'stampa') => {
    try { localStorage.setItem(chiave(id, come), new Date().toISOString()) } catch { /* niente */ }
    setMandati((x) => x + 1)
  }
  // al posto del riposo: ferie (la mezza giornata e il permesso si scrivono anche accanto al turno),
  // trasferta e gli altri giorni in cui la persona non puo' lavorare qui (revisore, 23/12/2026)
  const assenzeDi = (id: string): Record<string, string> => {
    const p = props.ctx.persone.find((x) => x.id === id)
    const out: Record<string, string> = {}
    for (const d of p?.nonDisponibile ?? []) out[d] = 'non disponibile'
    for (const d of Object.keys(p?.trasfOre ?? {})) out[d] = 'trasferta'
    // un permesso puo' stare in due righe nello stesso giorno (ex festivita' e ROL): si sommano
    const permessi = new Map<string, number>()
    for (const f of props.ferie.filter((x) => x.employee_id === id)) {
      if (f.tipo === 'ore') { permessi.set(f.data, (permessi.get(f.data) ?? 0) + (f.ore ?? 0)); continue }
      out[f.data] = f.tipo === 'giornata' ? 'ferie' : 'mezza giornata di ferie'
    }
    for (const [d, ore] of permessi) if (!out[d] || out[d] === 'non disponibile') out[d] = `permesso${ore ? ` ${oreEMinuti(ore)}` : ''}`
    return out
  }
  const turniDi = (id: string) => [...props.turni, ...(props.ctx.turniFuori ?? [])].filter((t) => t.employee_id === id)
  const dovuteDi = (id: string, lunedi: string): number | null => {
    const o = oreSettimanaIntera(props.ctx, props.turni, lunedi, id)
    // le ore di turno dovute: dovute meno ferie, permessi e trasferte (come oreDovute in PianoTurni)
    return o.contratto == null ? null : Math.max(0, o.dovute - o.assenze)
  }

  const whatsapp = (p: { id: string; nome: string }) => {
    const testo = messaggioOrario({ nome: p.nome, negozio, azienda, cosa, date, turni: turniDi(p.id), assenze: assenzeDi(p.id), chiusi, fuori, chiedereA: props.referente })
    props.onApreWhatsApp?.()
    window.open(linkWhatsApp(testo), '_blank', 'noopener')
    segna(p.id, 'whatsapp')
  }
  const stampa = async (p: { id: string; nome: string; oreSett: number | null }) => {
    try {
      const { creaPdfOrarioPersona, nomeFileOrarioPersona } = await import('../lib/stampaOrario')
      const marchio = tenant.alias === 'newzago' ? 'newzago' as const : 'testo' as const
      // un solo foglio per la persona: le settimane una sotto l'altra, solo i giorni in cui lavora (23/12/2026)
      const lunedi = cosa === 'mese' ? settimane.map((s) => s.lunedi) : sett ? [sett.lunedi] : []
      const scheda = schedaPersona({
        // il mese a settimane intere, anche nei giorni del mese prima e dopo (regola delle stampe, 27/11/2026)
        marchio, azienda, negozio, nome: p.nome, cosa, date: cosa === 'mese' ? lunedi.flatMap((l) => giorniDellaSettimana(l)) : date,
        turni: turniDi(p.id), assenze: assenzeDi(p.id),
        dovute: Object.fromEntries(lunedi.map((l) => [l, dovuteDi(p.id, l)])),
        piede: props.decisoIl ? `Piano deciso il ${new Date(props.decisoIl).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' })}` : `Stampato il ${new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' })}`,
      })
      creaPdfOrarioPersona(scheda).save(nomeFileOrarioPersona(scheda, cosa === 'mese' ? dateMese[0].slice(0, 7) : (sett?.lunedi ?? dateMese[0])))
      segna(p.id, 'stampa')
    } catch (e) {
      toast({ type: 'error', message: `Foglio non creato: ${e instanceof Error ? e.message : 'errore'}` })
    }
  }

  if (!settimane.length) return null
  return (
    <section aria-label="Manda l'orario" className="rounded-xl border border-emerald-300 bg-white p-3 text-sm space-y-3">
      <div>
        <h3 className="font-semibold text-slate-900">Manda l'orario alle colleghe</h3>
        <p className="text-slate-600">A ognuna il suo orario: solo il suo, non quello delle altre. WhatsApp si apre con il messaggio già scritto, scegli tu il contatto e premi invio.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-700">Cosa mando:</span>
        <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden" role="group">
          {(['settimana', 'mese'] as const).map((c) => (
            <button key={c} type="button" onClick={() => setCosa(c)} aria-pressed={cosa === c}
              className={`px-3 py-1.5 ${cosa === c ? 'bg-emerald-700 text-white font-semibold' : 'bg-white text-slate-700'}`}>{c === 'settimana' ? 'Settimana' : 'Mese intero'}</button>
          ))}
        </div>
        {cosa === 'settimana' && sett && (
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-1">
            <button type="button" aria-label="Settimana prima" disabled={i <= 0} onClick={() => setI((x) => Math.max(0, x - 1))} className="p-1 disabled:opacity-30"><ChevronLeft size={16} /></button>
            <span className="px-1">Settimana {periodoInParole(date[0] ?? sett.lunedi, date[date.length - 1] ?? sett.lunedi)}</span>
            <button type="button" aria-label="Settimana dopo" disabled={i >= settimane.length - 1} onClick={() => setI((x) => Math.min(settimane.length - 1, x + 1))} className="p-1 disabled:opacity-30"><ChevronRight size={16} /></button>
          </div>
        )}
      </div>
      {props.prova && <p className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-amber-900">Prova: WhatsApp si apre davvero. Manda il messaggio solo a te, non alle colleghe.</p>}
      {!props.puoMandare && <p className="text-xs text-slate-500">Per mandare l'orario scegli il tuo nome e metti il tuo PIN (referente o vice).</p>}
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {props.ctx.persone.map((p) => {
          const wa = lettoIl(p.id, 'whatsapp')
          const st = lettoIl(p.id, 'stampa')
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div>
                <span className="font-medium text-slate-900">{p.nome}</span>
                <span className="ml-2 text-slate-500">{oreEMinuti(oreDeiGiorni(turniDi(p.id), date))} di turni</span>
                {wa && <span className="block text-xs text-emerald-700">✓ WhatsApp aperto il {oraRoma(wa)}</span>}
                {st && <span className="block text-xs text-emerald-700">✓ stampato il {oraRoma(st)}</span>}
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={!props.puoMandare} onClick={() => whatsapp(p)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50"><MessageCircle size={15} /> WhatsApp</button>
                <button type="button" disabled={!props.puoMandare} onClick={() => void stampa(p)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 disabled:opacity-50"><Printer size={15} /> Stampa</button>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-slate-500">«WhatsApp aperto il» e «stampato il» restano su questo computer, per ricordarti a chi l'hai già mandato. Se dopo cambia un turno, rimandalo.</p>
    </section>
  )
}
