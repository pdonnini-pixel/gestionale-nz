// L'avviso all'accesso per la referente o la vice che entra con il suo profilo del gestionale
// (Patrizio, 18/12/2026, migration 581): se c'e' un piano dei turni da guardare o da pubblicare,
// in cima a ogni pagina compare una riga con il pulsante per aprirlo. Per tutti gli altri non
// compare niente (la funzione torna un elenco vuoto, anche dove la 581 non c'e').

import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { giriDaGuardare } from '../lib/giroTurniDb'

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

export default function AvvisoGiroTurni() {
  const { pathname } = useLocation()
  const [giri, setGiri] = useState<{ outlet: string; mese: string; stato: string; prova?: boolean }[]>([])

  // si rilegge a ogni cambio di pagina: dopo un rinvio o una pubblicazione l'avviso sparisce
  useEffect(() => {
    let vivo = true
    void giriDaGuardare().then((g) => { if (vivo) setGiri(g) })
    return () => { vivo = false }
  }, [pathname])

  if (!giri.length || pathname.startsWith('/turni-negozio')) return null
  return (
    <div className="bg-blue-50 border-b border-blue-200 text-blue-900 text-sm px-4 py-2 flex flex-wrap items-center justify-between gap-2">
      <span className="flex items-center gap-2">
        <CalendarDays size={16} />
        {giri.map((g) => `${g.prova ? 'Prova, ' : ''}${g.stato === 'da_pubblicare' ? (g.prova ? 'da pubblicare' : 'Da pubblicare') : (g.prova ? 'da guardare' : 'Da guardare')}: turni di ${MESI[Number(g.mese.slice(5, 7)) - 1]} ${g.mese.slice(0, 4)} di ${g.outlet}`).join(' · ')}
      </span>
      <Link to="/turni-negozio" className="rounded-lg bg-blue-600 px-3 py-1 text-white font-medium hover:bg-blue-700">Apri il piano</Link>
    </div>
  )
}
