// Relazione ai soci: «Perché il risultato è questo» e «I negozi contro l'anno prima» (Patrizio, 22/12/2026).
// Calcoli in src/lib/risultatoSpiegato.ts, lettura e scrittura in risultatoSpiegatoDb.ts (migration 606).
import { useState } from 'react'
import { Loader2, Pencil, Plus, X } from 'lucide-react'
import { Modal } from './ui/Modal'
import { Scheda, COLORI, MESI } from './cruscotto/Grafici'
import { parseImportoIt } from '../lib/ceHelpers'
import { variazione, type Coppia } from '../lib/relazioneSoci'
import { frasiNegozio, type ConfrontoNegozio, type ContoSpiegato, type TabellaRicavi, type RisultatoInserito, type VoceStraordinaria } from '../lib/risultatoSpiegato'

const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const nf2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
const euro = (v: number) => '€ ' + nf0.format(Math.round(Math.abs(v)))
const segno = (v: number) => (v < 0 ? '− ' : '') + euro(v)
const diff = (v: number) => (v < 0 ? '− ' : v > 0 ? '+ ' : '') + euro(v)
const colore = (v: number) => (v < 0 ? 'text-red-600' : 'text-emerald-700')
const esito = (v: number) => (v < 0 ? 'Perdita' : 'Utile')

/** Il conto a passi: dal risultato della contabilità a quello con le vendite dell'anno prima. */
export function ContoASoci({ conto, anno, conBilancio, onModifica }: { conto: ContoSpiegato | null; anno: number; conBilancio: boolean; onModifica: (() => void) | null }) {
  const bottone = onModifica && (
    <button onClick={onModifica} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
      <Pencil size={14} /> {conto ? 'Modifica' : conBilancio ? 'Scrivi i costi straordinari' : 'Scrivi il risultato'}</button>
  )
  if (!conto) return !bottone ? null : (
    <Scheda titolo="Perché il risultato è questo" sotto={conBilancio ? `Il risultato ${anno} viene dal bilancio. Se scrivi i costi straordinari dell'anno, qui e nel PDF compare il conto spiegato passo per passo.` : 'Il risultato previsto dalla contabilità e i costi straordinari non si possono leggere dalle fatture. Quando li scrivi, qui e nel PDF compare il conto spiegato passo per passo.'} destra={bottone}>
      <div className="text-sm text-slate-500">{conBilancio ? `Per il ${anno} non ci sono costi straordinari scritti.` : `Per il ${anno} non c'è ancora nessun risultato scritto.`}</div>
    </Scheda>
  )
  const v = conto.vendite
  const passo = (nome: string, val: number) => (
    <tr key={nome} className="border-b border-slate-100"><td className="py-2 pr-3 text-slate-700">{nome}</td><td className="whitespace-nowrap py-2 text-right tabular-nums text-slate-700">{diff(val)}</td></tr>
  )
  const totale = (nome: string, val: number) => (
    <tr className="border-b border-slate-200 bg-slate-50 font-semibold"><td className="px-2 py-2 text-slate-900">{nome}</td><td className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${colore(val)}`}>{segno(val)}</td></tr>
  )
  return (
    <Scheda titolo="Perché il risultato è questo"
      sotto={conto.fonte === 'bilancio' ? `Si parte dal bilancio ${anno} e si toglie, un passo alla volta, quello che non dipende dalla normale attività dei negozi.` : `Si parte dal risultato ${anno} previsto dalla contabilità e si toglie, un passo alla volta, quello che non dipende dalla normale attività dei negozi.`} destra={bottone}>
      <table className="w-full max-w-3xl text-sm"><tbody>
        {totale(`${esito(conto.risultato)} ${conto.fonte === 'bilancio' ? 'di bilancio' : 'prevista per il'} ${anno}`.replace('Utile prevista', 'Utile previsto'), conto.risultato)}
        {conto.voci.map((x, i) => <tr key={i} className="border-b border-slate-100"><td className="py-2 pr-3 text-slate-700">{x.nome}</td><td className="whitespace-nowrap py-2 text-right tabular-nums text-slate-700">{diff(x.importo)}</td></tr>)}
        {conto.voci.length > 0 && totale(`${esito(conto.gestione)} della gestione`, conto.gestione)}
        {v && passo(`Vendite in meno rispetto al ${anno - 1}`, v.calo)}
        {v && passo('Merce che sarebbe servita per fare quelle vendite', -v.merce)}
        {v && totale(`${esito(v.parita)} se avessimo venduto come nel ${anno - 1}`, v.parita)}
      </tbody></table>
      {v && (
        <p className="mt-3 max-w-3xl text-sm text-slate-700">Quest'anno le vendite sono {euro(v.calo)} in meno ({segno(v.ricavi.ora)} contro {segno(v.ricavi.prima)}). Su 100 euro venduti circa {v.mercePct} servono a pagare la merce e {100 - v.mercePct} restano per affitti, stipendi e altre spese. Per vendere quei {euro(v.calo)} avremmo dovuto comprare merce per circa {euro(v.merce)}: il guadagno che è mancato è la differenza, {euro(v.guadagno)}.</p>
      )}
      {conto.risultatoPrima != null && <p className="mt-2 text-sm text-slate-700">Il {anno - 1} si era chiuso con {conto.risultatoPrima < 0 ? 'una perdita' : 'un utile'} di {euro(conto.risultatoPrima)}.</p>}
      <div className="mt-3 max-w-3xl space-y-1 text-xs text-slate-500">
        <p>Il costo della merce sulle vendite mancate è una stima. Togliere le voci straordinarie serve a capire la gestione: il risultato del bilancio resta quello della prima riga.</p>
        {conto.fonte === 'contabilita' && conto.stimaPagina != null && <p>Più in basso la pagina calcola da sola {segno(conto.stimaPagina)}: è un altro metro. Conta la merce venduta e i costi registrati nel gestionale, non la variazione del magazzino e le scritture di fine anno della contabilità.</p>}
        {conto.aggiornato && <p>Risultato e voci straordinarie scritti il {new Date(conto.aggiornato).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'long', year: 'numeric' })}.</p>}
      </div>
    </Scheda>
  )
}

/** Colonne sopra e sotto lo zero: quanto si è venduto in più o in meno ogni mese. */
function DifferenzeMensili({ mesi, max, nome }: { mesi: (number | null)[]; max: number; nome: string }) {
  const W = 480, H = 170, meta = 78, bw = W / 12, scala = 54 / Math.max(1, max)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${nome}: ricavi in più o in meno mese per mese`}>
      <line x1={0} x2={W} y1={meta} y2={meta} stroke={COLORI.asse} />
      {mesi.map((v, i) => {
        const h = v == null ? 0 : Math.max(1, Math.abs(v) * scala), cx = bw * i + bw / 2
        return (
          <g key={i}>
            {v != null && <rect x={cx - 11} width={22} y={v >= 0 ? meta - h : meta} height={h} rx={2} fill={v >= 0 ? COLORI.anno : COLORI.critico} />}
            {v != null && Math.abs(v) >= 50 && <text x={cx} y={v >= 0 ? meta - h - 4 : meta + h + 12} textAnchor="middle" fontSize={10.5} fill={COLORI.testo}>{(v > 0 ? '+' : '−') + nf1.format(Math.abs(v) / 1000)}</text>}
            <text x={cx} y={H - 6} textAnchor="middle" fontSize={11} fill={COLORI.testo2}>{MESI[i]}</text>
          </g>
        )
      })}
    </svg>
  )
}

export function NegoziControAnnoPrima({ tabella, righe, anno, periodo, periodoModa }: {
  tabella: TabellaRicavi; righe: ConfrontoNegozio[]; anno: number; periodo: string; periodoModa: string
}) {
  if (!righe.length) return null
  const max = Math.max(1, ...righe.flatMap(x => x.mesi.map(v => Math.abs(v ?? 0))))
  const tot = tabella.totale
  const td = 'whitespace-nowrap py-1.5 pl-3 text-right tabular-nums'
  const pct = (c: Coppia) => { const v = variazione(c); return v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf1.format(Math.abs(v)) + '%' }
  return (
    <Scheda titolo="I negozi contro l'anno prima" sotto={tabella.anno ? `Ricavi dell'anno intero, senza IVA${tabella.stimata ? `: per il ${anno} incassi fino a oggi più la stima dei giorni che mancano` : ''}.` : `Ricavi ${periodo}, senza IVA, negli stessi giorni dei due anni.`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 text-left font-medium">Negozio</th><th className="text-right font-medium">{anno - 1}</th><th className="text-right font-medium">{anno}</th><th className="text-right font-medium">Differenza</th><th className="text-right font-medium">Var.</th></tr></thead>
          <tbody>
            {tabella.righe.map(x => (
              <tr key={x.nome} className="border-b border-slate-100"><td className="py-1.5 font-medium text-slate-900">{x.nome}{x.chiuso && <span className="ml-2 text-xs font-normal text-slate-500">chiuso</span>}</td><td className={`${td} text-slate-500`}>{segno(x.ricavi.prima)}</td><td className={td}>{segno(x.ricavi.ora)}</td><td className={`${td} ${colore(x.ricavi.ora - x.ricavi.prima)}`}>{diff(x.ricavi.ora - x.ricavi.prima)}</td><td className={td}>{x.altro ? '—' : pct(x.ricavi)}</td></tr>
            ))}
            {tabella.righe.length > 1 && <tr className="font-semibold"><td className="py-1.5">Totale</td><td className={`${td} text-slate-500`}>{euro(tot.prima)}</td><td className={td}>{euro(tot.ora)}</td><td className={`${td} ${colore(tot.ora - tot.prima)}`}>{diff(tot.ora - tot.prima)}</td><td className={td}>{pct(tot)}</td></tr>}
          </tbody>
        </table>
      </div>
      {tabella.nota && <p className="mt-2 text-xs text-slate-500">{tabella.nota}</p>}
      <p className="mt-5 text-sm text-slate-700">Che cosa è cambiato nei negozi aperti in tutti e due gli anni: ricavi {periodo}, negli stessi giorni; persone entrate e scontrini {periodoModa}, report MODA.</p>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {righe.map(x => (
          <div key={x.nome} className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold text-slate-900">{x.nome}</span><span className={`text-sm font-semibold ${colore(x.differenza)}`}>{diff(x.differenza)}</span></div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{frasiNegozio(x).map(f => <li key={f}>{f}</li>)}</ul>
            <div className="mt-3 text-xs text-slate-500">Ricavi in più o in meno, mese per mese (migliaia di euro)</div>
            <DifferenzeMensili mesi={x.mesi} max={max} nome={x.nome} />
          </div>
        ))}
      </div>
    </Scheda>
  )
}

const VUOTA = { nome: '', importo: '' }
const inTesto = (v: number | null) => (v == null ? '' : nf2.format(Math.abs(v)))

/** La finestra per scrivere il risultato della contabilità e i costi straordinari. */
export function ModificaRisultato({ anno, conBilancio, valore, onSalva, onClose }: {
  anno: number; conBilancio: boolean; valore: RisultatoInserito | null; onSalva: (d: Omit<RisultatoInserito, 'aggiornato'>) => Promise<void>; onClose: () => void
}) {
  const [tipo, setTipo] = useState<'perdita' | 'utile'>(valore?.risultato != null && valore.risultato > 0 ? 'utile' : 'perdita')
  const [importo, setImporto] = useState(inTesto(valore?.risultato ?? null))
  const [ricavi, setRicavi] = useState(inTesto(valore?.ricavi ?? null))
  const [voci, setVoci] = useState(valore?.voci.length ? valore.voci.map(v => ({ nome: v.nome, importo: nf2.format(v.importo) })) : [VUOTA])
  const [errore, setErrore] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const cambia = (i: number, k: 'nome' | 'importo', v: string) => setVoci(a => a.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const salva = async () => {
    const illeggibile = (s: string) => !!s.trim() && !/^-?\s*(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s.trim().replace(/^€\s*/, ''))
    if ([importo, ricavi, ...voci.map(v => v.importo)].some(illeggibile)) { setErrore('Un importo non si legge: scrivi solo cifre, per esempio 12.500 o 12.500,50.'); return }
    const buone: VoceStraordinaria[] = []
    for (const v of voci) {
      const n = parseImportoIt(v.importo)
      if (!v.nome.trim() && !n) continue
      if (!v.nome.trim() || !n) { setErrore('Ogni costo straordinario vuole un nome e un importo.'); return }
      buone.push({ nome: v.nome.trim(), importo: n })
    }
    const n = Math.abs(parseImportoIt(importo)), ric = Math.abs(parseImportoIt(ricavi))
    setSalvo(true); setErrore(null)
    try { await onSalva({ risultato: importo.trim() ? (tipo === 'perdita' ? -n : n) : null, ricavi: ric || null, voci: buone }) }
    catch (e) { setErrore(`Non salvato: ${e instanceof Error ? e.message : String(e)}`); setSalvo(false) }
  }
  const campo = 'rounded-lg border border-slate-300 px-3 py-2 text-sm'
  return (
    <Modal open onClose={onClose} title={`Risultato ${anno} per i soci`} closeOnBackdrop={false} maxWidthClass="max-w-xl">
      <div className="space-y-4 text-sm">
        <div>
          <label htmlFor="rs-importo" className="mb-1 block font-medium text-slate-700">Risultato previsto dalla contabilità</label>
          <div className="flex gap-2">
            <select aria-label="Perdita o utile" value={tipo} onChange={e => setTipo(e.target.value === 'utile' ? 'utile' : 'perdita')} className={campo}><option value="perdita">Perdita di</option><option value="utile">Utile di</option></select>
            <input id="rs-importo" inputMode="decimal" value={importo} onChange={e => setImporto(e.target.value)} className={`${campo} min-w-0 flex-1 text-right`} />
          </div>
          <p className="mt-1 text-xs text-slate-500">{conBilancio ? `Il bilancio ${anno} è già caricato e vale quello: qui bastano i costi straordinari.` : 'Se lo lasci vuoto la sezione non compare.'}</p>
        </div>
        <div>
          <label htmlFor="rs-ricavi" className="mb-1 block font-medium text-slate-700">Ricavi della stessa previsione (facoltativo)</label>
          <input id="rs-ricavi" inputMode="decimal" value={ricavi} onChange={e => setRicavi(e.target.value)} className={`${campo} w-full text-right`} />
          <p className="mt-1 text-xs text-slate-500">Se è vuoto vale la chiusura stimata dal gestionale.</p>
        </div>
        <fieldset>
          <legend className="mb-1 font-medium text-slate-700">Costi straordinari già compresi nel risultato</legend>
          <div className="space-y-2">
            {voci.map((v, i) => (
              <div key={i} className="flex gap-2">
                <input aria-label={`Nome del costo ${i + 1}`} placeholder="Nome del costo" value={v.nome} onChange={e => cambia(i, 'nome', e.target.value)} className={`${campo} min-w-0 flex-1`} />
                <input aria-label={`Importo del costo ${i + 1}`} inputMode="decimal" placeholder="Importo" value={v.importo} onChange={e => cambia(i, 'importo', e.target.value)} className={`${campo} w-32 text-right`} />
                <button type="button" aria-label={`Togli il costo ${i + 1}`} onClick={() => setVoci(a => a.filter((_, j) => j !== i))} className="px-1 text-slate-400 hover:text-slate-700"><X size={16} /></button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setVoci(a => [...a, VUOTA])} className="mt-2 flex items-center gap-1 text-xs font-medium text-blue-600"><Plus size={14} /> Aggiungi un costo</button>
          <p className="mt-1 text-xs text-slate-500">Di un lavoro ammortizzato in più anni va scritta solo la quota di quest'anno, non la spesa intera.</p>
        </fieldset>
        {errore && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-700">{errore}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-700">Annulla</button>
          <button type="button" onClick={salva} disabled={salvo} className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 font-medium text-white disabled:opacity-60">{salvo && <Loader2 size={14} className="animate-spin" />} Salva</button>
        </div>
      </div>
    </Modal>
  )
}
