// L'avviso in cima a ogni pagina per il giro del piano turni.
// - Referente o vice con il suo profilo del gestionale (Patrizio, 18/12/2026, migration 581; l'account
//   di cassa non vede la riga, ha il pallino sulla voce dei turni): un piano da guardare o da pubblicare, con il pulsante per aprirlo.
// - Chi e' nell'elenco HR (Patrizio, 22/12/2026, migration 601): un piano che la referente ha
//   rinviato e aspetta la decisione, con il pulsante che apre il piano del mese di quel negozio.
// I dati li legge Layout (giriDaFare), che con gli stessi numeri accende i pallini della barra.

import { Link, useLocation } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import type { GiriDaFare } from '../lib/giroTurniDb'

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const meseInParole = (mese: string) => `${MESI[Number(mese.slice(5, 7)) - 1]} ${mese.slice(0, 4)}`

export default function AvvisoGiroTurni({ giri }: { giri: GiriDaFare }) {
  const { pathname } = useLocation()
  const referente = pathname.startsWith('/turni-negozio') ? [] : giri.referente
  // La riga dell'HR resta anche dentro i Turni: la pagina legge negozio e mese dall'indirizzo solo
  // quando si apre, quindi il pulsante la ricarica da zero (come il link della mail) e la riga non
  // si nasconde mai in base all'indirizzo, che puo' non corrispondere al negozio a video.
  const azienda = giri.azienda
  if (!referente.length && !azienda.length) return null
  return (
    <>
      {azienda.map((g) => (
        <div key={`${g.outlet_id}-${g.mese}`} className="bg-amber-50 border-b border-amber-200 text-amber-900 text-sm px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CalendarDays size={16} />
            {g.prova ? 'Prova, da decidere' : 'Da decidere'}: {g.rinviato_da ?? 'la referente'} ha rinviato i turni di {meseInParole(g.mese)} di {g.outlet}
          </span>
          <Link reloadDocument to={`/dipendenti/turni/mese?negozio=${encodeURIComponent(g.outlet_id)}&mese=${g.mese.slice(0, 7)}`}
            className="rounded-lg bg-amber-600 px-3 py-1 text-white font-medium hover:bg-amber-700">Apri il piano</Link>
        </div>
      ))}
      {referente.length > 0 && (
        <div className="bg-blue-50 border-b border-blue-200 text-blue-900 text-sm px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CalendarDays size={16} />
            {referente.map((g) => `${g.prova ? 'Prova, ' : ''}${g.stato === 'da_pubblicare' ? (g.prova ? 'deciso, manda l\'orario' : 'Deciso, manda l\'orario') : (g.prova ? 'da guardare' : 'Da guardare')}: turni di ${meseInParole(g.mese)} di ${g.outlet}`).join(' · ')}
          </span>
          <Link to="/turni-negozio" className="rounded-lg bg-blue-600 px-3 py-1 text-white font-medium hover:bg-blue-700">Apri il piano</Link>
        </div>
      )}
    </>
  )
}
