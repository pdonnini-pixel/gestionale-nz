// Una settimana del giro del piano turni disegnata come nel piano del mese (Patrizio, 04/12/2026):
// persone sulle righe, giorni sulle colonne, il totale della settimana e la riga «In negozio».
// Le segnalazioni stanno DENTRO la griglia: sul turno della persona e del giorno, nel totale
// (straordinario, ore che mancano al contratto, riposi) e nella riga «In negozio» (sotto MODA,
// negozio senza nessuno, una persona sola, chi apre e chi chiude). I giorni cambiati dalla
// referente sono riquadrati in rosso. La usano l'azienda (prima e dopo le modifiche) e il computer
// del negozio.

import type { ReactNode } from 'react'
import { festivitaItaliane } from '../lib/ferieRichiesta'
import { giornoIso, giorniDellaSettimana, colonnaOreSettimana, NOMI_GIORNO_BREVI, oreEMinuti, oreLavorate } from '../lib/turni'
import {
  chiaveGiorno, giornoInParole, livelloDi, oreMancantiSettimana, oreSettimanaIntera, straordinarioAMezzore, versoTurno,
  type AvvisoGiro, type ContestoGiro, type LivelloAvviso, type TurnoGiro,
} from '../lib/giroTurni'
import type { FerieGiro } from '../lib/giroTurniDb'

// In ogni casella entrata e uscita, poi le ore lavorate e la pausa (Patrizio, 23/12/2026: «dovrò vedere
// l'orario iniziale, l'orario finale, le ore totali che lavoro e anche quant'è la pausa»)
function oreEPausa(t: TurnoGiro): string {
  const ore = oreEMinuti(oreLavorate(versoTurno(t)))
  return t.pausa_minuti ? `${ore} · pausa ${t.pausa_minuti}'` : ore
}

const COLORE: Record<LivelloAvviso, string> = {
  grave: 'bg-red-100 text-red-800 border-red-300',
  avviso: 'bg-amber-100 text-amber-900 border-amber-300',
  facoltativo: 'bg-slate-100 text-slate-600 border-slate-300',
}

/** La segnalazione in poche parole, per stare in una casella; il testo intero resta nel suggerimento. */
export function inBreve(a: AvvisoGiro): string {
  const t = a.testo
  switch (a.regola) {
    case 'giorno_libero': return t.includes('preferito') ? 'riposo preferito' : 'giorno di riposo'
    case 'weekend': return 'nel weekend lavorano tutti'
    case 'riposo_vietato': return 'non riposa mai questo giorno'
    case 'turno_corto': return 'turno corto'
    case 'turno_lungo': return 'turno lungo'
    // gli avvisi del saldo hanno la stessa regola: non sono «in ferie con un turno» (revisore, 23/12/2026)
    case 'ferie': return t.includes('tolto') ? 'ferie: turno tolto' : t.includes('nel tabulato') ? 'saldo da controllare' : t.includes('su un saldo') ? 'saldo insufficiente' : 'in ferie con un turno'
    case 'straordinario': return `${t.split(', ').pop() ?? 'straordinario'}`
    case 'ore_contratto': return `mancano ${/mancano ([^,]+)/.exec(t)?.[1] ?? ''}`.trim()
    case 'troppi_giorni': return 'senza riposo di legge'
    case 'riposi': return 'pochi riposi'
    case 'oltre_contratto': return 'oltre il contratto'
    default: {
      // gli avvisi del giorno: si toglie «martedì 1: » davanti
      const d = a.data ? `${giornoInParole(a.data)}: ` : ''
      return d && t.startsWith(d) ? t.slice(d.length) : t
    }
  }
}

function Segno({ a }: { a: AvvisoGiro }) {
  return (
    <span title={a.testo} className={`mt-0.5 block rounded border px-1 py-0.5 text-[10px] font-semibold leading-tight ${COLORE[livelloDi(a)]}`}>
      {inBreve(a)}
    </span>
  )
}

export interface SettimanaGiroProps {
  ctx: ContestoGiro
  lunedi: string
  turni: TurnoGiro[]
  /** gli avvisi di questi turni (si tengono quelli della settimana) */
  avvisi: AvvisoGiro[]
  /** i giorni cambiati dalla referente (chiaveGiorno): riquadrati in rosso */
  cambiati?: Set<string>
  ferie?: FerieGiro[]
  /** i turni in bozza in corsivo (dopo la decisione dell'azienda) */
  bozzeInCorsivo?: boolean
  /** clic su una casella (il negozio con il PIN): se manca la griglia e' in sola lettura */
  onCella?: (personaId: string, data: string) => void
  /** il contorno: verde = nessuna modifica, rosso = con le modifiche, niente = normale */
  bordo?: 'verde' | 'rosso' | null
  titolo?: ReactNode
}

export default function SettimanaGiro(props: SettimanaGiroProps) {
  const { ctx, lunedi, turni } = props
  const date = giorniDellaSettimana(lunedi)
  const dateMese = ctx.giorni.map((g) => g.data)
  const qui = props.avvisi.filter((a) => a.settimana === lunedi)
  const delGiorno = (d: string) => qui.filter((a) => a.data === d && !a.employeeId)
  const dellaCella = (p: string, d: string) => qui.filter((a) => a.data === d && a.employeeId === p)
  const dellaPersona = (p: string) => qui.filter((a) => !a.data && a.employeeId === p && a.regola !== 'ore_contratto')
  const senzaPosto = qui.filter((a) => !a.data && !a.employeeId)
  const tutti = turni.map(versoTurno)
  const bordo = props.bordo === 'verde' ? 'border-4 border-emerald-600' : props.bordo === 'rosso' ? 'border-4 border-red-600' : 'border border-slate-300'

  return (
    <div className={`rounded-xl bg-white overflow-hidden ${bordo}`}>
      {props.titolo && <div className={`px-3 py-2 border-b text-sm font-medium ${props.bordo === 'verde' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : props.bordo === 'rosso' ? 'bg-red-50 border-red-200 text-red-900' : 'border-slate-100'}`}>{props.titolo}</div>}
      <div className="overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-2 py-2 text-left font-medium sticky left-0 bg-slate-50">Persona</th>
              {date.map((d) => {
                const g = ctx.giorni.find((x) => x.data === d)
                return (
                  <th key={d} className={`px-2 py-2 font-medium text-center ${!g ? 'text-slate-300' : g.chiuso ? 'text-slate-400' : ''}`}>
                    {NOMI_GIORNO_BREVI[giornoIso(d)]} {Number(d.slice(8))}{g?.chiuso ? (festivitaItaliane(Number(d.slice(0, 4)))[d] ? ' festivo' : ' chiuso') : ''}
                  </th>
                )
              })}
              <th className="px-2 py-2 font-medium text-right">Ore</th>
            </tr>
          </thead>
          <tbody>
            {ctx.persone.map((p) => {
              // ore della settimana intera, con gli stessi conti del piano del mese dell'HR (22/12/2026)
              const ore = oreSettimanaIntera(ctx, turni, lunedi, p.id)
              const manca = oreMancantiSettimana(p, tutti, lunedi, dateMese, ctx)
              // come il piano del mese dell'HR: lo straordinario a mezz'ore fuori dal totale, i minuti che
              // avanzano «in più» se superano il quarto d'ora (Patrizio, 22/12/2026: «allinea i minuti»)
              const straord = p.oreSett != null ? straordinarioAMezzore(ore.fatte - ore.dovute) : 0
              // Il totale della settimana (Patrizio, 23/12/2026): lavorate, anche nell'altro mese, piu' ferie e
              // festivo gia' pagato, straordinario compreso, solo a mezz'ore («35 h di 35 h», «45 h 30' di 40 h»).
              const col = colonnaOreSettimana({ lavorate: ore.fatte - ore.assenze, assenze: ore.assenze, chiuse: ore.chiuse, fuoriServizio: ore.fuoriServizio })
              const totale = col.totale
              const ferieMostrate = col.ferie
              const oltre = straord > 0
              const preferiti = ctx.riposi?.preferiti?.[p.id] ?? []
              // senza il PIN il negozio ha solo nomi e turni: niente ore, ferie e giorni non disponibili
              const nonDisp = p.nonDisponibile ?? []
              return (
                <tr key={p.id} className="border-t border-slate-100 align-top">
                  <td className="px-2 py-2 font-medium text-slate-800 whitespace-nowrap sticky left-0 bg-white">{p.nome}</td>
                  {date.map((d) => {
                    const g = ctx.giorni.find((x) => x.data === d)
                    // giorni dell'altro mese: in grigio, in sola lettura, con i turni che valgono
                    // (come nel piano del mese dell'HR, Patrizio 22/12/2026)
                    if (!g) {
                      const suoi = (ctx.turniFuori ?? []).filter((t) => t.employee_id === p.id && t.data === d)
                      const oreF = Number(p.oreFuori?.[d] ?? 0)
                      return (
                        <td key={d} className="px-1 py-1 text-center">
                          {suoi.length
                            ? <div className="rounded-md bg-slate-100 px-1 py-1.5 text-slate-500">{suoi.map((t) => <div key={t.inizio}>{t.inizio}-{t.fine}<div className="text-[10px]">{oreEPausa(t)}</div></div>)}</div>
                            : oreF > 0 ? <div className="rounded-md bg-slate-100 px-1 py-1.5 text-slate-500">{oreEMinuti(oreF)}</div>
                            : <span className="text-slate-300">·</span>}
                        </td>
                      )
                    }
                    const del = turni.filter((t) => t.employee_id === p.id && t.data === d)
                    const ferie = props.ferie?.find((f) => f.employee_id === p.id && f.data === d)
                    const cambiato = props.cambiati?.has(chiaveGiorno(p.id, d)) ?? false
                    const bozza = props.bozzeInCorsivo && del.some((t) => t.stato === 'bozza')
                    const contenuto = del.length
                      ? del.map((t) => <div key={t.inizio} className="font-medium text-slate-800">{t.inizio.slice(0, 5)}-{t.fine.slice(0, 5)}<div className="text-[10px] font-normal text-slate-500">{oreEPausa(t)}</div></div>)
                      : ferie?.tipo === 'giornata' || (Number(p.ferieOre?.[d] ?? 0) > 0 && nonDisp.includes(d)) ? <span className="text-emerald-700">{ferie?.proposta ? 'ferie proposte' : 'ferie'}</span>
                      : nonDisp.includes(d) ? <span className="text-slate-400">non disp.</span>
                      : g.chiuso ? <span className="text-slate-300">·</span>
                      : <span className={preferiti.includes(giornoIso(d)) ? 'text-emerald-700' : 'text-slate-400'}>{preferiti.includes(giornoIso(d)) ? 'riposo preferito' : 'riposo'}</span>
                    // ferie e permessi proposti dalla referente (migration 600), sotto il turno
                    const propostaSotto = ferie?.proposta && (del.length > 0 || ferie.tipo !== 'giornata')
                      ? <div className="text-[10px] text-emerald-700">{ferie.tipo === 'ore' ? `permesso ${oreEMinuti(Number(ferie.ore ?? 0))} proposto` : ferie.tipo === 'mezza_giornata' ? 'mezza giornata di ferie proposta' : 'ferie proposte'}</div>
                      : null
                    const segni = dellaCella(p.id, d)
                    const classi = `w-full rounded-md px-1 py-1.5 ${cambiato ? 'border-[3px] border-red-600 bg-red-100 shadow-[0_0_0_1px_rgba(220,38,38,0.35)]' : 'border border-slate-300'} ${bozza ? 'italic text-slate-500' : ''}`
                    return (
                      <td key={d} className="px-1 py-1 text-center">
                        {props.onCella && !g.chiuso
                          ? <button type="button" onClick={() => props.onCella!(p.id, d)} className={`${classi} hover:bg-slate-50`}>{contenuto}{propostaSotto}</button>
                          : <div className={classi}>{contenuto}{propostaSotto}</div>}
                        {segni.map((a, i) => <Segno key={i} a={a} />)}
                      </td>
                    )
                  })}
                  <td className={`px-2 py-2 text-right whitespace-nowrap ${manca > 0 ? 'bg-red-50 text-red-700 font-semibold' : oltre ? 'text-amber-700 font-semibold' : 'text-slate-600'}`}>
                    {/* totale con straordinario compreso; lo straordinario si legge anche nel segno sotto (23/12/2026) */}
                    {oreEMinuti(totale)}{p.oreSett != null ? ` di ${oreEMinuti(ore.contratto ?? 0)}` : ''}
                    {ferieMostrate > 0.01 && <span className="block text-[10px] font-normal text-slate-500">di cui {oreEMinuti(ferieMostrate)} di ferie, permessi o trasferte</span>}
                    {ore.fuori > 0.01 && <span className="block text-[10px] font-normal text-slate-500">di cui {oreEMinuti(ore.fuori)} nell'altro mese</span>}
                    {col.festivo > 0.01 && <span className="block text-[10px] font-normal text-slate-500">di cui {oreEMinuti(col.festivo)} di festivo o chiusura, già pagate</span>}
                    {col.nonInServizio > 0.01 && <span className="block text-[10px] font-normal text-slate-500">{oreEMinuti(col.nonInServizio)} di giorni non in servizio</span>}
                    {manca > 0 && <span className="block text-[10px]">mancano {oreEMinuti(manca)}</span>}
                    {dellaPersona(p.id).map((a, i) => <Segno key={i} a={a} />)}
                  </td>
                </tr>
              )
            })}
            <tr className="border-t border-slate-200 bg-slate-50/60 align-top">
              <td className="px-2 py-2 font-medium text-slate-700 sticky left-0 bg-slate-50">In negozio</td>
              {date.map((d) => {
                const g = ctx.giorni.find((x) => x.data === d)
                if (!g || g.chiuso) return <td key={d} />
                const segni = delGiorno(d)
                return (
                  <td key={d} className="px-1 py-1 text-center">
                    {segni.length ? segni.map((a, i) => <Segno key={i} a={a} />) : <span className="text-[10px] font-semibold text-emerald-700">coperto</span>}
                  </td>
                )
              })}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      {senzaPosto.length > 0 && <div className="px-3 py-2 border-t border-slate-100 space-y-1">{senzaPosto.map((a, i) => <Segno key={i} a={a} />)}</div>}
    </div>
  )
}
