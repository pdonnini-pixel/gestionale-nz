// Gli avvisi del giro del piano turni con il loro peso (Patrizio, 04/12/2026): in rosso quelli da
// sistemare, in arancione le regole del negozio non rispettate, in grigio le preferenze che
// l'azienda puo' non concedere. La stessa lista la vedono la referente e l'azienda.

import { inOrdine, livelloDi, type AvvisoGiro, type LivelloAvviso } from '../lib/giroTurni'

const STILE: Record<LivelloAvviso, { punto: string; testo: string; etichetta: string }> = {
  grave: { punto: 'bg-red-600', testo: 'text-red-800 font-medium', etichetta: 'da sistemare' },
  avviso: { punto: 'bg-amber-500', testo: 'text-amber-900', etichetta: 'regola del negozio' },
  facoltativo: { punto: 'bg-slate-400', testo: 'text-slate-600', etichetta: 'facoltativo' },
}

export function contaPerLivello(avvisi: AvvisoGiro[]): Record<LivelloAvviso, number> {
  const c: Record<LivelloAvviso, number> = { grave: 0, avviso: 0, facoltativo: 0 }
  for (const a of avvisi) c[livelloDi(a)]++
  return c
}

export default function ListaAvvisiGiro({ avvisi, className = '' }: { avvisi: AvvisoGiro[]; className?: string }) {
  return (
    <ul className={`space-y-1 ${className}`}>
      {inOrdine(avvisi).map((a, i) => {
        const s = STILE[livelloDi(a)]
        return (
          <li key={i} className="flex items-start gap-2">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${s.punto}`} title={s.etichetta} aria-hidden="true" />
            <span className={s.testo}>{a.testo}{livelloDi(a) === 'facoltativo' && <span className="text-slate-400"> (facoltativo: ha già un altro riposo nella settimana)</span>}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** La legenda dei tre colori, una riga. */
export function LegendaAvvisi() {
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
      {(['grave', 'avviso', 'facoltativo'] as const).map((l) => (
        <span key={l} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${STILE[l].punto}`} aria-hidden="true" />{STILE[l].etichetta}</span>
      ))}
    </p>
  )
}
