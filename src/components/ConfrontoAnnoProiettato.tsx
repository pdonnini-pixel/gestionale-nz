// Confronto Outlet, vista «Anno proiettato» (Patrizio, 17/12/2026: «quello che comanda deve essere il
// risultato» di Budget & Controllo; «inserisci una voce costi generali che di fatto ti porta a quel
// numero»). Ogni negozio con i suoi costi veri da gennaio all'ultimo mese con le paghe, la quota della
// sede, i suoi allestimenti, la quota delle imposte e quella dei costi generali e della fine dell'anno:
// sommati, i negozi danno l'anno proiettato di Budget & Controllo. Stesso calcolo delle schede della
// Relazione ai soci (schedeNegozi), così le due pagine non possono dare numeri diversi.
import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, RefreshCw, Store } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { costruisciCruscotto, type DatiCruscottoRaw } from '../lib/cruscotto'
import { contoNegozi, schedeNegozi, type ContoNegozi, type SchedeNegozi } from '../lib/relazioneSoci'
import { caricaAnnoProiettato } from '../lib/annoProiettatoDb'
import type { AnnoProiettato } from '../lib/annoProiettato'
import { correzioneMerce, cruscottoCorretto, nomeCosto, noteCostoMerce, type CorrezioneMerce } from '../lib/costoMerce'
import { leggiScontiMerce } from '../lib/costoMerceDb'

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const nf0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const euro = (v: number | null | undefined) => (v == null ? '—' : `${v < 0 ? '−' : ''}${nf0.format(Math.abs(Math.round(v)))} €`)
const pct = (v: number, ric: number) => (ric > 0 ? `${nf1.format(v / ric * 100)}% ricavi` : '')
const colore = (v: number | null | undefined) => (v == null ? 'text-slate-400' : v < 0 ? 'text-red-600' : 'text-emerald-700')

interface Dati { sn: SchedeNegozi | null; cn: ContoNegozi | null; proiezione: AnnoProiettato | null; avviso: string | null; merce: CorrezioneMerce | null }

export default function ConfrontoAnnoProiettato({ companyId, year }: { companyId: string; year: number }) {
  // stesso numero per chiunque guardi, anche con il preventivo in bozza (Patrizio, 17/12/2026)
  const soloApprovati = false
  const [dati, setDati] = useState<Dati | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [caricamento, setCaricamento] = useState(true)

  useEffect(() => {
    let vivo = true
    setCaricamento(true); setErrore(null)
    const budget = caricaAnnoProiettato(companyId, year, soloApprovati)
      .then(p => ({ p, errore: null as string | null }))
      .catch((e: unknown) => ({ p: null, errore: e instanceof Error ? e.message : String(e) }))
    Promise.all([supabase.rpc('cruscotto_direzione', { p_anno: year }), budget, leggiScontiMerce(year)]).then(([a, bu, sc]) => {
      if (!vivo) return
      if (a.error || !a.data) { setErrore(a.error?.message || 'Dati dei negozi non disponibili.'); setDati(null); setCaricamento(false); return }
      const raw = a.data as unknown as DatiCruscottoRaw, corr = correzioneMerce(sc.dati, raw)
      const c = costruisciCruscotto(cruscottoCorretto(raw, corr))
      const cn = contoNegozi(c, [])
      const p = bu.p && bu.p.ricavi > 0 ? bu.p : null
      const sn = schedeNegozi(c, cn, null, { ora: p ? { risultato: p.risultato, fonte: 'budget', imposte: p.imposte } : null, prima: null })
      const avviso = bu.errore
        ? `Non riesco a leggere Budget & Controllo (${bu.errore}): le schede si fermano al margine dopo la sede.`
        : !p ? `In Budget & Controllo non c'è un preventivo del ${year} da proiettare: le schede si fermano al margine dopo la sede.` : null
      setDati({ sn, cn, proiezione: p, avviso: [avviso, sc.avviso].filter(Boolean).join(' ') || null, merce: corr })
      setCaricamento(false)
    })
    return () => { vivo = false }
  }, [companyId, year, soloApprovati])

  const righe = useMemo(() => new Map((dati?.cn?.righe || []).map(r => [r.nome, r])), [dati])

  if (caricamento) return <div className="flex justify-center py-16"><RefreshCw size={22} className="animate-spin text-blue-600" /></div>
  if (errore) return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{errore}</div>
  const sn = dati?.sn
  if (!sn) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Per il {year} non ci sono ancora le paghe dei negozi: senza i costi veri le schede dell'anno proiettato non si possono fare. Usa la vista «Preventivo».
      </div>
    )
  }
  const mC = MESI[sn.meseConto - 1]
  const ch = sn.chiusura.ora
  const schede = sn.schede.filter(s => s.ricavi.ora > 0 || s.costi.ora > 0 || s.allestimenti > 0)

  return (
    <div className="space-y-5">
      {dati?.avviso && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /><span>{dati.avviso}</span>
        </div>
      )}
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Schede dei negozi, anno proiettato {year}</h2>
        <p className="text-sm text-slate-500">
          Costi veri da gennaio a {mC} (l'ultimo mese con le paghe): merce al {nomeCosto(dati?.merce)}, personale, affitti e spese del negozio, quota della sede divisa sui ricavi. {noteCostoMerce(dati?.merce && { ora: dati.merce.ora, prima: null }).join(' ')}
          {ch ? ' Poi gli allestimenti del negozio, la sua quota delle imposte dell\'anno e dei costi generali e fine anno: sommati, i negozi danno il risultato dell\'anno di Budget & Controllo.' : ''} Importi senza IVA.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {schede.map(s => {
          const r = righe.get(s.nome)
          const ric = s.ricavi.ora
          const margine = s.merce.ora != null && r ? ric - s.merce.ora - r.personale - r.affitto - r.spese : null
          const fin = ch ? s.finale.ora : s.risultato.ora
          const voce = (nome: string, v: number | null, forte = false) => (
            <div className={`flex justify-between py-0.5 ${forte ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
              <span>{nome}</span><span className={forte ? colore(v) : v != null && v < 0 ? 'text-red-600' : 'text-slate-900'}>{euro(v)}</span>
            </div>
          )
          return (
            <div key={s.nome} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Store size={15} className="text-slate-500" />{s.nome}</div>
              <div className="mt-3 text-[11px] text-slate-500">Ricavi gennaio-{mC}</div>
              <div className="text-2xl font-bold text-slate-900">{euro(ric)}</div>
              <div className="text-[11px] text-slate-500">Mesi aperti {s.mesi.ora}{s.mediaMese.ora != null ? ` · al mese ${euro(s.mediaMese.ora)}` : ''}</div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  { t: 'Costo della merce', v: s.merce.ora, c: 'border-blue-100 bg-blue-50 text-blue-700' },
                  { t: 'Costo personale', v: r?.personale ?? null, c: 'border-amber-100 bg-amber-50 text-amber-700' },
                  { t: 'Costo locazioni', v: r?.affitto ?? null, c: 'border-purple-100 bg-purple-50 text-purple-700' },
                  { t: 'Spese e servizi', v: r?.spese ?? null, c: 'border-emerald-100 bg-emerald-50 text-emerald-700' },
                ].map(b => (
                  <div key={b.t} className={`rounded-xl border p-2.5 ${b.c}`}>
                    <div className="text-[11px]">{b.t}</div>
                    <div className="text-base font-bold">{euro(b.v)}</div>
                    <div className="text-[10px] opacity-70">{b.v != null ? pct(b.v, ric) : ''}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 border-t border-slate-100 pt-2 text-sm">
                {voce('Margine del negozio', margine)}
                {voce('Quota sede', -s.sede.ora)}
                {voce('Margine dopo sede', s.risultato.ora, true)}
                {ch && <>
                  {voce('Allestimenti', -s.allestimenti)}
                  {voce('Imposte (quota)', s.imposte.ora == null ? null : -s.imposte.ora)}
                  {voce('Costi generali e fine anno', s.generali.ora)}
                </>}
              </div>
              <div className={`mt-2 flex items-center justify-between rounded-lg px-3 py-2 ${fin != null && fin < 0 ? 'bg-red-50' : 'bg-slate-50'}`}>
                <span className="text-sm text-slate-600">{ch ? "Risultato dell'anno" : 'Risultato dopo la sede'}</span>
                <span className={`text-lg font-bold ${colore(fin)}`}>{euro(fin)}</span>
              </div>
            </div>
          )
        })}
      </div>

      {ch && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Tutti i negozi, dalle schede al risultato</th><th className="pb-2 text-right font-medium">{year}</th></tr></thead>
            <tbody>
              {[
                { v: `Negozi dopo la sede (gennaio-${mC})`, n: sn.totale.risultato.ora },
                { v: 'Allestimenti dei negozi', n: -ch.allestimenti },
                { v: "Imposte dell'anno, divise sui ricavi", n: -ch.imposte },
                { v: 'Costi generali e fine anno, divisi sui ricavi', n: ch.generali },
              ].map(x => <tr key={x.v} className="border-t border-slate-100"><td className="py-1.5 text-slate-700">{x.v}</td><td className="py-1.5 text-right">{euro(x.n)}</td></tr>)}
              <tr className="border-t border-slate-200 font-semibold"><td className="py-1.5">Risultato dell'anno (Budget & Controllo)</td><td className={`py-1.5 text-right ${colore(ch.risultato)}`}>{euro(ch.risultato)}</td></tr>
            </tbody>
          </table>
          <div className="mt-3 space-y-1 text-xs text-slate-500">
            <p>Il risultato dell'anno è l'«Anno proiettato» di Budget & Controllo con tutti i negozi e la Sede: incassi veri dei mesi chiusi, preventivo nei mesi che mancano, rettifiche, meno le imposte dell'anno ({euro(ch.imposte)}).</p>
            <p>I costi generali e fine anno sono la differenza fra quel risultato e i conti veri dei negozi: i mesi che mancano alla fine dell'anno, i costi che il preventivo prevede e le fatture non ancora registrate, ammortamenti, interessi e allestimenti della sede. Si dividono fra i negozi in proporzione ai ricavi.</p>
            {(sn.ricaviDopo > 0 || sn.ricaviSenzaModa > 0) && <p>Le schede contano i ricavi da gennaio a {mC}. Gli incassi dopo {mC} ({euro(sn.ricaviDopo)}){sn.ricaviSenzaModa > 0 ? <> e i ricavi dei negozi senza report MODA ({euro(sn.ricaviSenzaModa)})</> : null} restano fuori dalle schede ed entrano nel risultato con i costi generali e fine anno.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
