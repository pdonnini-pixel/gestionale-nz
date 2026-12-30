// Conti arrivati dalla banca che il gestionale non conosce (migration 630).
//
// Dal 30/12/2026 un conto nuovo non entra piu' da solo: resta qui finche' il Super
// Advisor non dice se e' dell'azienda. Era gia' successo due volte che entrasse il
// conto di un'altra attivita' (Zago 01/12/2026, New Zago 21/05/2026: 131 movimenti e
// 55 incassi finiti sulle chiusure di Franciacorta).
//
// Il riquadro si vede solo se c'e' qualcosa in attesa: la RLS mostra la tabella al
// solo Super Advisor, quindi per tutti gli altri la lettura torna vuota e qui non
// compare niente. Dove la tabella non esiste ancora, la pagina resta com'era.

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Loader2, Check, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

type ContoInAttesa = {
  id: string
  iban: string | null
  provider_name: string | null
  account_name: string | null
  intestatario?: string | null
  saldo: number | null
  visto_il: string
}

const soldi = (n: number | null): string =>
  n === null || n === undefined ? '—' : n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })

const giorno = (iso: string): string =>
  new Date(iso).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' })

export default function ContiDaRiconoscere({ companyId, onRefresh }: { companyId: string | null; onRefresh?: () => void }) {
  const [conti, setConti] = useState<ContoInAttesa[]>([])
  const [carico, setCarico] = useState(false)
  const [inCorso, setInCorso] = useState<string | null>(null)
  const [motivo, setMotivo] = useState<Record<string, string>>({})
  const [chiedoMotivo, setChiedoMotivo] = useState<string | null>(null)
  const [nota, setNota] = useState<string | null>(null)
  const [errore, setErrore] = useState<string | null>(null)

  const carica = useCallback(async () => {
    if (!companyId) return
    setCarico(true)
    try {
      const { data, error } = await supabase.from('bank_conti_da_riconoscere')
        .select('*')
        .eq('company_id', companyId).eq('stato', 'in_attesa')
        .order('visto_il', { ascending: false }).limit(50)
      // Tabella assente (tenant non ancora allineato) o lettura non permessa:
      // il riquadro semplicemente non compare, come prima della 630.
      if (error) { setConti([]); return }
      setConti((data ?? []) as ContoInAttesa[])
    } finally {
      setCarico(false)
    }
  }, [companyId])

  useEffect(() => { void carica() }, [carica])

  const decidi = useCallback(async (conto: ContoInAttesa, nostro: boolean) => {
    setErrore(null)
    const perche = (motivo[conto.id] ?? '').trim()
    if (!nostro && perche === '') { setChiedoMotivo(conto.id); return }
    setInCorso(conto.id)
    try {
      // 633: si decide sulla riga in attesa, non sull'IBAN: cosi' vale anche per un
      // conto che l'IBAN non ce l'ha (una carta).
      const { data, error } = await supabase.rpc('conto_in_attesa_decidi', {
        p_id: conto.id,
        p_nostro: nostro,
        p_motivo: nostro ? null : perche,
      })
      if (error) { setErrore(error.message); return }
      const esito = data as { fatto?: boolean; motivo?: string; nota?: string } | null
      if (esito && esito.fatto === false) { setErrore(esito.motivo ?? 'Non sono riuscito a registrare la decisione.'); return }
      setChiedoMotivo(null)
      setNota(esito?.nota ?? null)
      await carica()
      onRefresh?.()
    } finally {
      setInCorso(null)
    }
  }, [carica, motivo, onRefresh])

  if (!companyId || (conti.length === 0 && !nota)) return null

  if (conti.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-emerald-300 px-4 py-3 text-sm text-slate-700">
        {nota}
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl border border-amber-300">
      <div className="px-4 py-3 border-b border-amber-100 flex items-center gap-2">
        <AlertTriangle size={16} className="text-amber-600" />
        <h3 className="text-sm font-semibold text-slate-900">
          {conti.length === 1 ? 'Un conto nuovo dalla banca' : `${conti.length} conti nuovi dalla banca`}
        </h3>
        {carico && <Loader2 size={14} className="animate-spin text-slate-400" />}
      </div>

      <div className="px-4 py-3 text-sm text-slate-700">
        La banca ha mandato {conti.length === 1 ? 'un conto che il gestionale non conosce' : 'conti che il gestionale non conosce'}.
        Finché non dici che {conti.length === 1 ? 'è' : 'sono'} dell&apos;azienda {conti.length === 1 ? 'resta' : 'restano'} fuori:
        nessun movimento viene scaricato e nessun calcolo {conti.length === 1 ? 'lo' : 'li'} usa.
      </div>

      <ul className="divide-y divide-slate-100">
        {conti.map((c) => (
          <li key={c.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-semibold text-slate-900">{c.provider_name ?? 'Banca'}</span>
              <span className="text-slate-600">{c.account_name ?? 'Conto'}</span>
              <span className="font-mono text-xs text-slate-500">
                {c.iban ? `…${c.iban.slice(-6)}` : 'senza IBAN'}
              </span>
              <span className="text-slate-600">saldo {soldi(c.saldo)}</span>
              <span className="text-xs text-slate-400">arrivato il {giorno(c.visto_il)}</span>
            </div>
            {c.intestatario && (
              <div className="mt-1 text-sm text-slate-700">
                Intestato a <span className="font-semibold text-slate-900">{c.intestatario}</span>, secondo la banca
              </div>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button" disabled={inCorso === c.id}
                onClick={() => { void decidi(c, true) }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {inCorso === c.id ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} È dell&apos;azienda
              </button>
              <button
                type="button" disabled={inCorso === c.id}
                onClick={() => { void decidi(c, false) }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <X size={13} /> Non è dell&apos;azienda
              </button>
            </div>

            {chiedoMotivo === c.id && (
              <div className="mt-2">
                <label className="block text-xs text-slate-600 mb-1" htmlFor={`motivo-${c.id}`}>
                  Scrivi di chi è o perché non c&apos;entra: resta scritto accanto al conto escluso.
                </label>
                <input
                  id={`motivo-${c.id}`} type="text" maxLength={300}
                  value={motivo[c.id] ?? ''}
                  onChange={(e) => setMotivo((m) => ({ ...m, [c.id]: e.target.value }))}
                  placeholder="Per esempio: è il conto di un'altra attività"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
          </li>
        ))}
      </ul>

      {nota && <div className="px-4 pb-3 text-xs text-slate-600">{nota}</div>}
      {errore && <div className="px-4 pb-3 text-xs text-red-700">{errore}</div>}
    </div>
  )
}
