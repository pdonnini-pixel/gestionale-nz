// Relazione ai soci (Patrizio, 04/12/2026): i numeri della crescita da portare in assemblea.
// Solo Super Advisor e CEO (il profilo dell'amministratore): lo controllano il menu, questa pagina e la
// funzione relazione_soci (migration 533), che rifiuta gli altri ruoli.
// Dati: cruscotto_direzione (481/482) + relazione_soci (533); calcoli in src/lib/relazioneSoci.ts.
import { useEffect, useMemo, useState } from 'react'
import { Loader2, Copy, Check, FileDown } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import { supabase } from '../lib/supabase'
import { getCurrentTenant } from '../lib/tenants'
import { useAuth } from '../hooks/useAuth'
import { usePeriod } from '../hooks/usePeriod'
import { caricaAnnoProiettato } from '../lib/annoProiettatoDb'
import { costruisciCruscotto, somma, type DatiCruscottoRaw } from '../lib/cruscotto'
import { correzioneMerce, cruscottoCorretto, nomeCosto, noteCostoMerce, relazioneCorretta } from '../lib/costoMerce'
import { leggiScontiMerce } from '../lib/costoMerceDb'
import {
  costruisciRelazione, frasiAssemblea, risultatoAnno, variazione, risultatoStessaResa, puntoPareggio, periodoRicavi, periodoModa,
  RUOLI_RELAZIONE_SOCI, type Coppia, type DatiRelazioneRaw, type Relazione, type NegozioRelazione,
} from '../lib/relazioneSoci'
import { contoSpiegato, tabellaRicavi, type RisultatoInserito } from '../lib/risultatoSpiegato'
import { leggiRisultatoInserito, salvaRisultatoInserito, RUOLI_RISULTATO_SOCI } from '../lib/risultatoSpiegatoDb'
import { ContoASoci, ModificaRisultato, NegoziControAnnoPrima } from '../components/RisultatoSpiegato'
import { ColonneMensili, Scheda, Legenda, COLORI } from '../components/cruscotto/Grafici'

const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }) // punto delle migliaia anche su 4 cifre
const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const nf2 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const euro = (v: number) => '€ ' + nf0.format(Math.round(v))
const euroSegno = (v: number) => (v < 0 ? '− ' : '') + euro(Math.abs(v))
const MESI_LUNGHI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const dataIt = (s: string) => { const [y, m, d] = s.split('-').map(Number); return y ? `${d} ${MESI_LUNGHI[m - 1]} ${y}` : s }

function Var({ c, punti = false }: { c: Coppia | null; punti?: boolean }) {
  if (!c) return <span className="text-slate-400">—</span>
  const v = punti ? c.ora - c.prima : variazione(c)
  if (v == null) return <span className="text-slate-400">nuovo</span>
  const su = v >= 0
  return <span className={`font-semibold ${su ? 'text-emerald-700' : 'text-red-600'}`}>{su ? '▲' : '▼'} {v > 0 ? '+' : ''}{nf1.format(v)}{punti ? ' punti' : '%'}</span>
}

function Numero({ titolo, valore, prima, c, nota }: { titolo: string; valore: string; prima: string; c: Coppia; nota?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{titolo}</div>
      <div className="mt-1 text-2xl font-bold text-slate-900">{valore}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
        <Var c={c} /><span>anno prima {prima}</span>
      </div>
      {nota && <div className="mt-1 text-[11px] text-slate-400">{nota}</div>}
    </div>
  )
}

function Classifica({ titolo, righe, formato }: { titolo: string; righe: { nome: string; v: number }[]; formato: (v: number) => string }) {
  const max = Math.max(1, ...righe.map(r => Math.abs(r.v)))
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-2 text-sm font-semibold text-slate-900">{titolo}</div>
      {righe.length === 0 && <div className="text-xs text-slate-400">Nessun dato nel periodo.</div>}
      <ol className="space-y-1.5">
        {righe.map((r, i) => (
          <li key={r.nome} className="text-xs">
            <div className="flex justify-between gap-2"><span className="text-slate-700">{i + 1}. {r.nome}</span><b className="text-slate-900">{formato(r.v)}</b></div>
            <div className="mt-0.5 h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded" style={{ width: `${Math.max(2, Math.abs(r.v) / max * 100)}%`, background: i === 0 ? COLORI.anno : COLORI.annoChiaro }} /></div>
          </li>
        ))}
      </ol>
    </div>
  )
}

const pctTesto = (v: number | null) => (v == null ? '—' : nf1.format(v * 100) + '%')
const euroO = (v: number | null) => (v == null ? '—' : euroSegno(v))

const coloreRisultato = (v: number | null) => (v == null ? 'text-slate-400' : v >= 0 ? 'text-emerald-700' : 'text-red-600')

/** Una scheda per negozio, come le «Schede outlet» di Confronto Outlet, con l'anno prima accanto. */
function SchedaNegozioCard({ s, anno, conPrima, chiude }: { s: NonNullable<Relazione['schedeNegozi']>['schede'][number]; anno: number; conPrima: boolean; chiude: boolean }) {
  const apertoPrima = s.ricavi.prima > 0
  const rigaPct = (v: number | null, ric: number) => (v != null && ric > 0 ? <span className="ml-1 text-[11px] text-slate-400">{nf1.format(v / ric * 100)}%</span> : null)
  const righe: { voce: string; prima: number | null; ora: number | null; meno?: boolean }[] = [
    { voce: 'Ricavi', prima: apertoPrima ? s.ricavi.prima : null, ora: s.ricavi.ora },
    { voce: 'Costo della merce', prima: s.merce.prima, ora: s.merce.ora, meno: true },
    { voce: 'Personale, affitto e spese', prima: apertoPrima && conPrima ? s.costi.prima : null, ora: s.costi.ora, meno: true },
    { voce: 'Quota sede', prima: apertoPrima && conPrima ? s.sede.prima : null, ora: s.sede.ora, meno: true },
  ]
  const dopo: typeof righe = chiude ? [
    { voce: 'Allestimenti', prima: null, ora: s.allestimenti, meno: true },
    { voce: 'Imposte', prima: s.imposte.prima, ora: s.imposte.ora, meno: true },
    { voce: 'Costi generali e fine anno', prima: s.generali.prima == null ? null : -s.generali.prima, ora: s.generali.ora == null ? null : -s.generali.ora, meno: true },
  ] : []
  const fin = chiude ? s.finale : s.risultato
  const cella = (x: typeof righe[number], q: 'prima' | 'ora') => {
    const v = x[q], ric = q === 'ora' ? s.ricavi.ora : s.ricavi.prima
    return v == null ? '—' : <>{x.meno ? euroSegno(-v) : euro(v)}{x.meno && rigaPct(v, ric)}</>
  }
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-4" style={{ borderTopWidth: 4, borderTopColor: COLORI.anno }}>
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-slate-900">{s.nome}</div>
          {!apertoPrima && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">nuovo nel {anno}</span>}
          {apertoPrima && s.mesi.ora === 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">chiuso</span>}
        </div>
        <div className="mt-2 text-2xl font-bold text-slate-900">{euro(s.ricavi.ora)}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          {apertoPrima ? <><Var c={s.ricavi} /><span>{anno - 1}: {euro(s.ricavi.prima)}</span></> : <span>nessun incasso nel {anno - 1}</span>}
        </div>
        <div className="mt-0.5 text-xs text-slate-400">
          Mesi aperti {apertoPrima ? `${s.mesi.prima} → ` : ''}{s.mesi.ora}
          {s.mediaMese.ora != null && <> · al mese {s.mediaMese.prima != null ? `${euro(s.mediaMese.prima)} → ` : ''}{euro(s.mediaMese.ora)}</>}
        </div>
      </div>
      <div className="px-4 py-3">
        <table className="w-full text-xs">
          <thead><tr className="text-slate-400"><th className="pb-1 text-left font-medium" /><th className="pb-1 text-right font-medium">{anno - 1}{conPrima && apertoPrima ? ' (stima)' : ''}</th><th className="pb-1 text-right font-medium">{anno}</th></tr></thead>
          <tbody>
            {righe.map(x => (
              <tr key={x.voce} className="border-t border-slate-100">
                <td className="py-1 text-slate-600">{x.voce}</td>
                <td className="py-1 text-right tabular-nums text-slate-500">{cella(x, 'prima')}</td>
                <td className="py-1 text-right tabular-nums text-slate-900">{cella(x, 'ora')}</td>
              </tr>
            ))}
            {chiude && (
              <tr className="border-t border-slate-200 font-semibold">
                <td className="py-1 text-slate-700">Dopo la sede</td>
                <td className={`py-1 text-right tabular-nums ${coloreRisultato(apertoPrima ? s.risultato.prima : null)}`}>{apertoPrima ? euroO(s.risultato.prima) : '—'}</td>
                <td className={`py-1 text-right tabular-nums ${coloreRisultato(s.risultato.ora)}`}>{euroO(s.risultato.ora)}</td>
              </tr>
            )}
            {dopo.map(x => (
              <tr key={x.voce} className="border-t border-slate-100">
                <td className="py-1 text-slate-600">{x.voce}</td>
                <td className="py-1 text-right tabular-nums text-slate-500">{cella(x, 'prima')}</td>
                <td className="py-1 text-right tabular-nums text-slate-900">{cella(x, 'ora')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-auto px-4 pb-4">
        <div className={`flex items-center justify-between rounded-lg border p-3 ${(fin.ora ?? 0) >= 0 ? 'border-slate-200 bg-slate-50' : 'border-red-100 bg-red-50'}`}>
          <span className="text-xs font-medium text-slate-500">{chiude ? "Risultato dell'anno" : 'Risultato dopo la sede'}</span>
          <span className="text-right">
            {apertoPrima && <span className={`mr-2 text-xs font-semibold ${coloreRisultato(fin.prima)}`}>{euroO(fin.prima)} →</span>}
            <span className={`text-base font-bold ${coloreRisultato(fin.ora)}`}>{euroO(fin.ora)}</span>
          </span>
        </div>
      </div>
    </div>
  )
}

/** Le schede dei negozi, anno su anno: il colpo d'occhio per l'assemblea. */
function SchedeNegoziSezione({ r, sn }: { r: Relazione; sn: NonNullable<Relazione['schedeNegozi']> }) {
  const mC = MESI_LUNGHI[sn.meseConto - 1]
  const t = sn.totale
  const ch = sn.chiusura
  const chiude = !!ch.ora
  const fonteOra = ch.ora?.fonte === 'budget' ? "l'anno proiettato di Budget & Controllo" : 'la stima dell\'anno'
  const passaggi: { voce: string; prima: number | null; ora: number | null }[] = ch.ora ? [
    { voce: `Negozi dopo la sede (gennaio-${mC})`, prima: ch.prima ? t.risultato.prima : null, ora: t.risultato.ora },
    { voce: 'Allestimenti dei negozi', prima: ch.prima ? 0 : null, ora: -ch.ora.allestimenti },
    { voce: "Imposte dell'anno, divise sui ricavi", prima: ch.prima ? -ch.prima.imposte : null, ora: -ch.ora.imposte },
    { voce: "Costi generali e fine anno, divisi sui ricavi", prima: ch.prima ? ch.prima.generali : null, ora: ch.ora.generali },
    { voce: "Risultato dell'anno", prima: ch.prima ? ch.prima.risultato : null, ora: ch.ora.risultato },
  ] : []
  return (
    <Scheda titolo="Schede dei negozi, anno su anno" sotto={chiude
      ? `Da gennaio a ${mC}, ${r.anno - 1} contro ${r.anno}, stessi mesi, poi la quota di ogni negozio dei costi generali e della fine dell'anno: sommate, le schede danno il risultato dell'anno${sn.chiusi.length ? ` (nel ${r.anno - 1} senza i negozi chiusi)` : ''}. Importi senza IVA.`
      : `Da gennaio a ${mC}, ${r.anno - 1} contro ${r.anno}, stessi mesi. Importi senza IVA, prima di allestimenti, ammortamenti, interessi e imposte.`}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sn.schede.map(s => <SchedaNegozioCard key={s.nome} s={s} anno={r.anno} conPrima={sn.conPrima} chiude={chiude} />)}
      </div>
      {chiude ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="py-1.5 pr-3 text-left font-medium">Tutti i negozi, dalle schede al risultato</th><th className="py-1.5 pr-3 text-right font-medium">{r.anno - 1}</th><th className="py-1.5 pr-3 text-right font-medium">{r.anno}</th>
            </tr></thead>
            <tbody>
              {passaggi.map((x, i) => (
                <tr key={x.voce} className={i === passaggi.length - 1 ? 'border-t border-slate-200 font-semibold' : 'border-b border-slate-100'}>
                  <td className="py-1.5 pr-3 text-slate-700">{x.voce}</td>
                  <td className={`py-1.5 pr-3 text-right tabular-nums ${i === passaggi.length - 1 ? coloreRisultato(x.prima) : 'text-slate-500'}`}>{euroO(x.prima)}</td>
                  <td className={`py-1.5 pr-3 text-right tabular-nums ${i === passaggi.length - 1 ? coloreRisultato(x.ora) : 'text-slate-900'}`}>{euroO(x.ora)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <span className="font-semibold text-slate-700">Tutti i negozi, dopo la sede</span>
          <span>
            <span className="text-slate-500">ricavi {euro(t.ricavi.prima)} → {euro(t.ricavi.ora)}</span>
            {sn.conPrima && <span className={`ml-3 font-semibold ${coloreRisultato(t.risultato.prima)}`}>{euroSegno(t.risultato.prima)} →</span>}
            <span className={`ml-1 font-bold ${coloreRisultato(t.risultato.ora)}`}>{euroSegno(t.risultato.ora)}</span>
          </span>
        </div>
      )}
      <div className="mt-2 space-y-1 text-xs text-slate-500">
        {(sn.ricaviDopo > 0 || sn.ricaviSenzaModa > 0) && <p>Le schede contano i ricavi da gennaio a {mC}, l'ultimo mese con le paghe: {euro(t.ricavi.ora)}. Il totale in alto ({euro(r.ricavi.ora)}, {periodoRicavi(r)}) comprende anche gli incassi dopo {mC}, {euro(sn.ricaviDopo)}{sn.ricaviSenzaModa > 0 ? <>, e i ricavi dei negozi senza report MODA, {euro(sn.ricaviSenzaModa)}</> : null}. Restano fuori dalle schede perché i loro costi non ci sono ancora{chiude ? ", ma entrano nel risultato dell'anno con i costi generali e fine anno" : ''}.</p>}
        <p>Il {r.anno} viene dai costi veri: paghe, fatture e affitti di ogni negozio. La merce è al {nomeCosto(r.correzioneMerce)}, la sede è divisa sui ricavi.</p>
        {noteCostoMerce(r.correzioneMerce).map(t => <p key={t}>{t}</p>)}
        {sn.conPrima
          ? <p>Il {r.anno - 1} è una stima: ricavi e merce sono veri, ma di quell'anno non ci sono paghe e fatture divise per negozio, solo il bilancio dell'azienda. I suoi costi (personale, servizi, affitti e oneri diversi, {euro(sn.costiPrima)} per gennaio-{mC}) sono divisi in proporzione a quanto costa ogni negozio al mese nel {r.anno}, per i mesi in cui era aperto nel {r.anno - 1}. {sn.chiusi.length > 0 ? `Negozi chiusi prima del ${r.anno}, fuori dalle schede e da questi totali: ${sn.chiusi.join(', ')}. La loro parte del ${r.anno - 1} non passa agli altri negozi, quindi il totale ${r.anno - 1} qui è diverso dal risultato dell'azienda.` : "Sommate, le schede tornano al conto dell'azienda."}</p>
          : <p>Manca il bilancio del {r.anno - 1}: il risultato di quell'anno non si può stimare, restano ricavi e merce.</p>}
        {chiude && <p>Il risultato dell'anno {r.anno} è {fonteOra}{ch.prima ? `, quello del ${r.anno - 1} è il bilancio${r.correzioneMerce?.prima ? '' : ' rifatto dai numeri (merce al costo MODA)'}` : ''}. Gli allestimenti vanno al negozio che li ha avuti. Il resto della differenza (allestimenti della sede, ammortamenti, interessi, imposte e i mesi dopo {mC}) è diviso fra i negozi in proporzione ai ricavi: così la somma delle schede è il risultato dell'anno.</p>}
        {sn.senzaModa.length > 0 && <p>Senza report MODA con gli importi: {sn.senzaModa.join(', ')}. Per loro il risultato non si calcola: i loro ricavi restano fuori dal totale, i loro costi no, come nel conto della Dashboard.</p>}
      </div>
    </Scheda>
  )
}

/** Conto dell'anno negozio per negozio e margine sulla merce contro l'anno prima. */
function ContoNegoziScheda({ r, cn }: { r: Relazione; cn: NonNullable<Relazione['contoNegozi']> }) {
  const mC = MESI_LUNGHI[cn.meseConto - 1], mM = MESI_LUNGHI[cn.meseModa - 1]
  const tot = cn.totale
  const sedeTot = cn.sede ? cn.sede.personale + cn.sede.affitto + cn.sede.spese : 0
  const senzaAffitto = cn.righe.filter(x => x.ricavi > 0 && !x.affitto).map(x => x.nome)
  const nuovi = cn.righe.filter(x => x.nuovo && x.mesiConto > 0 && x.mesiConto < cn.meseConto).map(x => `${x.nome} (${x.mesiConto} ${x.mesiConto === 1 ? 'mese' : 'mesi'})`)
  const confronto = cn.confronto
  const alMese = (v: number | null, m: number) => (v != null && m > 0 ? euro(v / m) : '—')
  const th = 'py-1.5 pr-3 text-right font-medium', td = 'py-1.5 pr-3 text-right tabular-nums'
  return (
    <Scheda titolo="I negozi uno per uno" sotto={`Quanto lascia ogni negozio da gennaio a ${mC} ${r.anno} (ultimo mese con le paghe), e come cambiano ricavi e margine sulla merce rispetto al ${r.anno - 1}. Importi senza IVA.`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead><tr className="border-b border-slate-200 text-xs text-slate-500">
            <th className="py-1.5 pr-3 text-left font-medium">Negozio</th><th className={th}>Ricavi</th><th className={th}>Merce</th><th className={th}>Personale</th><th className={th}>Affitto</th><th className={th}>Altre spese</th><th className={th}>Lascia</th><th className={th}>Sui ricavi</th><th className={th}>Allestimenti</th>
          </tr></thead>
          <tbody>
            {cn.righe.map(x => (
              <tr key={x.nome} className="border-b border-slate-100">
                <td className="py-1.5 pr-3 font-medium text-slate-900">{x.nome}{x.nuovo && <span className="ml-1 text-xs font-normal text-slate-400">nuovo</span>}</td>
                <td className={td}>{euro(x.ricavi)}</td><td className={td}>{euroO(x.merce)}</td><td className={td}>{euro(x.personale)}</td>
                <td className={td}>{x.affitto ? euro(x.affitto) : x.ricavi > 0 ? <span className="text-amber-700">non registrato</span> : '—'}</td>
                <td className={td}>{euro(x.spese)}</td>
                <td className={`${td} font-semibold ${x.lascia == null ? 'text-slate-400' : x.lascia >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{euroO(x.lascia)}</td>
                <td className={`${td} text-slate-500`}>{x.lascia != null && x.ricavi > 0 ? nf1.format(x.lascia / x.ricavi * 100) + '%' : '—'}</td>
                <td className={`${td} text-slate-500`}>{x.allestimenti ? euro(x.allestimenti) : '—'}</td>
              </tr>
            ))}
            <tr className="border-b border-slate-200 font-semibold">
              <td className="py-1.5 pr-3">Tutti i negozi</td><td className={td}>{euro(tot.ricavi)}</td><td className={td}>{euro(tot.merce)}</td><td className={td}>{euro(tot.personale)}</td><td className={td}>{euro(tot.affitto)}</td><td className={td}>{euro(tot.spese)}</td>
              <td className={`${td} ${tot.lascia >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{euroSegno(tot.lascia)}</td><td className={`${td} text-slate-500`}>{tot.ricavi > 0 ? nf1.format(tot.lascia / tot.ricavi * 100) + '%' : '—'}</td><td className={`${td} text-slate-500`}>{euro(tot.allestimenti)}</td>
            </tr>
            {cn.sede && (
              <tr className="border-b border-slate-100 text-slate-600">
                <td className="py-1.5 pr-3">Sede</td><td className={td}>—</td><td className={td}>—</td><td className={td}>{euro(cn.sede.personale)}</td><td className={td}>{euro(cn.sede.affitto)}</td><td className={td}>{euro(cn.sede.spese)}</td>
                <td className={`${td} text-red-600`}>{euroSegno(-sedeTot)}</td><td className={td} /><td className={td}>{cn.sede.allestimenti ? euro(cn.sede.allestimenti) : '—'}</td>
              </tr>
            )}
            <tr className="font-semibold text-slate-900">
              <td className="py-1.5 pr-3">Dopo la sede</td><td colSpan={5} /><td className={`${td} ${tot.lascia - sedeTot >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{euroSegno(tot.lascia - sedeTot)}</td><td className={td} />
              <td className={`${td} text-slate-500`}>{euro(tot.allestimenti + (cn.sede?.allestimenti || 0))}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-2 space-y-1 text-xs text-slate-500">
        <p>Lascia = ricavi meno merce al {nomeCosto(r.correzioneMerce)}, personale, affitto e altre spese. Gli allestimenti sono a parte, perché si pagano una volta sola. Il personale comprende la quota dell'amministratore, divisa in proporzione ai ricavi.</p>
        {cn.righe.some(x => x.merce == null && x.ricavi > 0) && <p>Senza report MODA con gli importi: {cn.righe.filter(x => x.merce == null && x.ricavi > 0).map(x => x.nome).join(', ')}. Per loro «Lascia» non si calcola e i loro ricavi restano fuori dal totale, come nel conto della Dashboard.</p>}
        {nuovi.length > 0 && <p>Aperti durante l'anno: {nuovi.join(', ')}. Per loro il numero comprende i costi prima dell'apertura e dice ancora poco su come rende il negozio.</p>}
        {senzaAffitto.length > 0 && <p className="text-amber-700">Senza fatture d'affitto registrate: {senzaAffitto.join(', ')}. Se un affitto si paga, il numero di quel negozio è troppo alto.</p>}
      </div>

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-900">Ricavi e margine sulla merce, {r.anno} contro {r.anno - 1} (gennaio-{mM})</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead><tr className="border-b border-slate-200 text-xs text-slate-500">
            <th className="py-1.5 pr-3 text-left font-medium">Negozio</th><th className={th}>Mesi aperti</th><th className={th}>Ricavi {r.anno - 1}</th><th className={th}>Ricavi {r.anno}</th><th className={th}>Var.</th><th className={th}>Al mese {r.anno - 1}</th><th className={th}>Al mese {r.anno}</th><th className={th}>Merce sui ricavi</th><th className={th}>Margine {r.anno - 1}</th><th className={th}>Margine {r.anno}</th>
          </tr></thead>
          <tbody>
            {confronto.map(x => { const q = x.confronto; return (
              <tr key={x.nome} className="border-b border-slate-100">
                <td className="py-1.5 pr-3 font-medium text-slate-900">{x.nome}</td>
                <td className={`${td} text-slate-500`}>{q.mesi.prima || '—'} → {q.mesi.ora || '—'}</td>
                <td className={`${td} text-slate-500`}>{q.ricavi.prima ? euro(q.ricavi.prima) : '—'}</td><td className={td}>{q.ricavi.ora ? euro(q.ricavi.ora) : '—'}</td>
                <td className={td}>{q.ricavi.prima > 0 && q.ricavi.ora > 0 ? <Var c={q.ricavi} /> : q.ricavi.ora > 0 ? <span className="text-xs text-slate-400">nuovo</span> : '—'}</td>
                <td className={`${td} text-slate-500`}>{alMese(q.ricavi.prima || null, q.mesi.prima)}</td><td className={td}>{alMese(q.ricavi.ora || null, q.mesi.ora)}</td>
                <td className={td}>{pctTesto(q.mercePct.prima)} → {pctTesto(q.mercePct.ora)}</td>
                <td className={`${td} text-slate-500`}>{euroO(q.margine.prima)}</td><td className={td}>{euroO(q.margine.ora)}</td>
              </tr>
            ) })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">Margine = ricavi meno merce al {nomeCosto(r.correzioneMerce)} di quell'anno. «Al mese» divide per i mesi in cui il negozio ha incassato, così un negozio aperto a metà {r.anno - 1} si confronta in modo giusto. Il conto del {r.anno - 1} negozio per negozio è nelle schede qui sopra, stimato in proporzione dal bilancio dell'azienda.</p>
    </Scheda>
  )
}

export default function RelazioneSoci() {
  const { profile } = useAuth()
  const companyId = profile?.company_id ?? null
  const { year } = usePeriod()
  // Il risultato che comanda è lo stesso per chiunque guardi (Patrizio, 17/12/2026: Denise, senza il
  // permesso di approvare i budget, con il preventivo in bozza vedeva la stima invece dell'anno proiettato).
  const soloApprovati = false
  const [avvisoBudget, setAvvisoBudget] = useState<string | null>(null)
  const [avvisoMerce, setAvvisoMerce] = useState<string | null>(null)
  const ammesso = !!profile?.role && RUOLI_RELAZIONE_SOCI.includes(profile.role)
  const [relBase, setRel] = useState<Relazione | null>(null)
  const [inserito, setInserito] = useState<{ anno: number; dati: RisultatoInserito | null; disponibile: boolean; avviso: string | null }>({ anno: 0, dati: null, disponibile: false, avviso: null })
  const [modifica, setModifica] = useState(false)
  const rel = useMemo(() => (relBase ? { ...relBase, contoSpiegato: contoSpiegato(relBase, inserito.anno === relBase.anno ? inserito.dati : null) } : null), [relBase, inserito])
  const [errore, setErrore] = useState<string | null>(null)
  const [caricamento, setCaricamento] = useState(true)
  const [copiato, setCopiato] = useState(false)
  const [stampa, setStampa] = useState<'no' | 'in corso' | 'errore'>('no')

  useEffect(() => {
    if (!ammesso) { setCaricamento(false); return }
    if (!companyId) { setErrore('Profilo senza azienda: non riesco a leggere i dati.'); setCaricamento(false); return }
    let vivo = true
    setCaricamento(true); setErrore(null); setAvvisoBudget(null); setModifica(false)
    // Tutto si legge a ogni apertura (Patrizio, 09/12/2026: «se la chiedo domani mi dà i numeri aggiornati»).
    // Il risultato dell'anno viene da Budget & Controllo; se non si legge, la pagina lo dice e usa la stima.
    const budget = caricaAnnoProiettato(companyId, year, soloApprovati)
      .then(p => ({ p, errore: null as string | null }))
      .catch((e: unknown) => ({ p: null, errore: e instanceof Error ? e.message : String(e) }))
    Promise.all([
      supabase.rpc('cruscotto_direzione', { p_anno: year }),
      supabase.rpc('relazione_soci', { p_anno: year }),
      budget,
      leggiScontiMerce(year),
      leggiRisultatoInserito(companyId, year),
    ]).then(([a, b, bu, sc, ins]) => {
      if (!vivo) return
      setInserito({ anno: year, ...ins })
      const err = a.error || b.error
      if (err) { setErrore(err.message); setRel(null) }
      else if (a.data && b.data) {
        const raw = a.data as unknown as DatiCruscottoRaw, corr = correzioneMerce(sc.dati, raw)
        setRel({ ...costruisciRelazione({ ...costruisciCruscotto(cruscottoCorretto(raw, corr)), correzioneMerce: corr }, relazioneCorretta(b.data as unknown as DatiRelazioneRaw, corr), bu.p), avvisoMerce: sc.avviso })
      }
      setAvvisoMerce(sc.avviso)
      if (bu.errore) setAvvisoBudget(`Non riesco a leggere Budget & Controllo (${bu.errore}): il risultato dell'anno è la stima dai costi delle fatture.`)
      else if (!bu.p) setAvvisoBudget(`In Budget & Controllo non c'è un preventivo del ${year} da proiettare: il risultato dell'anno è la stima dai costi delle fatture.`)
      setCaricamento(false)
    })
    return () => { vivo = false }
  }, [year, ammesso, companyId, soloApprovati])

  const frasi = useMemo(() => (rel ? frasiAssemblea(rel) : []), [rel])

  const titolo = 'Relazione ai soci'
  if (!ammesso) return (
    <div className="min-h-screen bg-white"><div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6"><PageHeader title={titolo} subtitle="I numeri della crescita per l'assemblea" />
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Questa pagina è riservata al Super Advisor, all'amministratore (profilo CEO) e alla contabilità.</div></div></div>
  )
  if (caricamento && !rel) return <div className="flex items-center gap-2 p-8 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} /> Preparo la relazione…</div>
  if (errore) return (
    <div className="min-h-screen bg-white"><div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6"><PageHeader title={titolo} subtitle="I numeri della crescita per l'assemblea" />
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Non riesco a leggere i dati della relazione: {errore}</div></div></div>
  )
  if (!rel) return null
  const r = rel
  if (!r.meseUltimo) return (
    <div className="min-h-screen bg-white"><div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6"><PageHeader title={titolo} subtitle={`Anno ${r.anno}`} />
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nel {r.anno} non ci sono ancora ricavi caricati: scegli un altro anno dal selettore in alto.</div></div></div>
  )

  const pR = periodoRicavi(r), pM = periodoModa(r)
  const copia = async () => {
    try { await navigator.clipboard.writeText(frasi.map(f => '• ' + f).join('\n')); setCopiato(true); setTimeout(() => setCopiato(false), 2000) } catch { /* appunti non disponibili */ }
  }
  const scaricaPdf = async () => {
    setStampa('in corso')
    try {
      const { creaPdfRelazione, nomeFileRelazione } = await import('../lib/stampaRelazioneSoci')
      const tenant = getCurrentTenant()
      const doc = await creaPdfRelazione(r, frasi, { marchio: tenant.alias === 'newzago' ? 'newzago' : 'testo', azienda: tenant.displayName })
      doc.save(nomeFileRelazione(tenant.displayName, r.anno))
      setStampa('no')
    } catch (e) { console.error('[relazione-soci] PDF non creato:', e); setStampa('errore') }
  }
  const aperti = r.negozi.filter(n => !n.chiuso)
  const top = (f: (n: NegozioRelazione) => number | null, filtro: (n: NegozioRelazione) => boolean = () => true) =>
    aperti.filter(filtro).map(n => ({ nome: n.nome, v: f(n) })).filter((x): x is { nome: string; v: number } => x.v != null && Number.isFinite(x.v) && x.v !== 0).sort((a, b) => b.v - a.v).slice(0, 5)
  const totRegioni = somma(r.regioni.map(x => x.ricavi.ora))
  const s = r.stima, bp = r.bilancioPrima, bo = r.bilancioOra
  const pn = r.primaNumeri
  const ra = risultatoAnno(r), pr = r.proiezione
  const resa = ra ? risultatoStessaResa(pn, ra.ricavi) : null
  const pareggio = s ? puntoPareggio(s) : null
  const corpoStima = s ? (
    <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-2">Voce</th><th className="text-right">Registrato gen-{MESI_LUNGHI[s.meseConto - 1].slice(0, 3)}</th><th className="text-right">Mesi che mancano</th><th className="text-right">Stima {r.anno}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  <tr><td className="py-2">Ricavi (chiusura stimata come in Dashboard)</td><td /><td /><td className="text-right font-medium">{euro(s.ricavi)}</td></tr>
                  <tr><td className="py-2">Merce venduta al {nomeCosto(r.correzioneMerce)} ({nf1.format(s.mercePct * 100)}% dei ricavi)</td><td /><td /><td className="text-right">{euroSegno(-s.merce)}</td></tr>
                  {s.voci.map(v => <tr key={v.nome}><td className="py-2">{v.nome}</td><td className="text-right text-slate-600">{euro(v.certo)}</td><td className="text-right text-slate-600">{euro(v.resto)}</td><td className="text-right">{euroSegno(-v.totale)}</td></tr>)}
                  <tr><td className="py-2">Ammortamenti</td><td /><td /><td className="text-right">{euroSegno(-s.ammortamenti)}</td></tr>
                  <tr><td className="py-2">Imposte</td><td /><td /><td className="text-right">{euroSegno(-s.imposte)}</td></tr>
                  <tr className="border-t-2 border-slate-300"><td className="py-2 font-semibold">Risultato stimato</td><td /><td /><td className="text-right font-semibold">{euroSegno(s.risultato)}</td></tr>
                  {pareggio != null && <tr><td className="py-2 text-slate-500">Punto di pareggio (ricavi che coprono tutti i costi)</td><td /><td /><td className="text-right text-slate-500">{euro(pareggio)}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="mt-3 space-y-1 text-xs text-slate-500">
              <p>Come si costruisce la stima. Ricavi: incassato, più il resto del mese in corso come l'anno prima nei giorni che restano, più i mesi che mancano a budget (senza budget, l'anno prima con la crescita a parità). Merce: ricavi stimati per il costo della merce sul venduto dei report MODA{r.correzioneMerce?.ora ? ' meno gli sconti del fornitore' : ''} ({nf1.format(s.mercePct * 100)}%), senza correzioni prese dal bilancio.</p>
              <p>Costi: quelli registrati fino a {MESI_LUNGHI[s.meseConto - 1]} (l'ultimo mese con le paghe); i mesi che mancano valgono la media degli ultimi tre mesi registrati. Gli interessi delle fatture, le spese di conto e le fideiussioni sono fra le spese bancarie e finanziarie. Gli allestimenti e i lavori dei negozi contano tutti nell'anno ({euro(s.allestimenti)}, quelli registrati); ammortamenti dei beni già in uso e imposte come il {r.anno - 1}.</p>
              {pn && !pr && !r.correzioneMerce?.prima && <p>Il {r.anno - 1} dai numeri è il bilancio con la merce al costo MODA ({nf1.format(pn.mercePct * 100)}% dei ricavi, {euro(pn.merce)}) al posto di acquisti e variazione delle rimanenze ({euro(pn.merceBilancio)}). Il bilancio depositato chiude con {euroSegno(pn.bilancio)}: la differenza è la valutazione del magazzino di fine anno.</p>}
            </div>
    </>
  ) : null
  const mesiRecord = r.mesi.ricavi.map((v, i) => ({ v, i })).filter(x => x.v > 0 && x.v > Math.max(...r.mesi.ricavi0)).map(x => MESI_LUNGHI[x.i])

  return (
    <div className="min-h-screen bg-white"><div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6">
      <PageHeader title={titolo} subtitle={`Anno ${r.anno} contro ${r.anno - 1}. Ricavi ${pR}, dati MODA ${pM}. Riservata a Super Advisor e amministratore.`}
        actions={<button onClick={scaricaPdf} disabled={stampa === 'in corso'} className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
          {stampa === 'in corso' ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />} PDF per l'assemblea</button>} />
      {stampa === 'errore' && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">Il PDF non si è creato. Riprova; se succede ancora, scrivilo nella segnalazione.</div>}

      {r.mesiSenzaRicavi.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Mancano i ricavi di {r.mesiSenzaRicavi.map(x => `${x.nome} (${x.mesi.map(m => MESI_LUNGHI[m - 1]).join(', ')})`).join('; ')}. Quei mesi escono dal confronto da tutti e due gli anni, così non sembrano un calo; nella chiusura stimata valgono come l'anno prima. Quando arrivano gli incassi, la pagina si aggiorna da sola.
        </div>
      )}

      {/* Copertina */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Numero titolo="Ricavi" valore={euro(r.ricavi.ora)} prima={euro(r.ricavi.prima)} c={r.ricavi} nota={`${pR}, senza IVA`} />
        <Numero titolo="Negozi" valore={String(r.negoziAperti.ora)} prima={String(r.negoziAperti.prima)} c={r.negoziAperti} nota="con ricavi nel periodo" />
        <Numero titolo="Regioni" valore={String(r.regioniNote.filter(x => x.ricavi.ora > 0).length)} prima={String(r.regioniNote.filter(x => x.ricavi.prima > 0).length)} c={{ ora: r.regioniNote.filter(x => x.ricavi.ora > 0).length, prima: r.regioniNote.filter(x => x.ricavi.prima > 0).length }} />
        <Numero titolo="Capi venduti" valore={nf0.format(r.pezzi.ora)} prima={nf0.format(r.pezzi.prima)} c={r.pezzi} nota={`${pM}, MODA`} />
        <Numero titolo="Persone entrate" valore={nf0.format(r.ingressi.ora)} prima={nf0.format(r.ingressi.prima)} c={r.ingressi} nota={`${nf0.format(r.scontrini.ora)} hanno comprato`} />
        <Numero titolo="Persone che lavorano con noi" valore={String(r.persone.ora)} prima={String(r.persone.prima)} c={r.persone} nota={`al ${dataIt(r.riferimento)}, contro fine ${r.anno - 1}`} />
      </div>

      {r.negoziChiusiPrima.length > 0 && (
        <p className="text-xs text-slate-500">Negozi chiusi prima del {r.anno}, {r.confrontoNegozi.length ? "nella tabella «I negozi contro l'anno prima» e fuori dagli altri confronti" : 'fuori da tutti i confronti'}: {r.negoziChiusiPrima.map(x => `${x.nome} (${euro(x.ricaviAnno0)} di ricavi nel ${r.anno - 1})`).join(', ')}. Il bilancio {r.anno - 1} e il risultato dell'azienda di quell'anno li comprendono.</p>
      )}

      {/* Perché il risultato è questo, e i negozi contro l'anno prima */}
      {inserito.avviso && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{inserito.avviso}</div>}
      <ContoASoci conto={r.contoSpiegato ?? null} anno={r.anno} conBilancio={!!r.bilancioOra} onModifica={inserito.disponibile && inserito.anno === year && !caricamento && r.anno === year && RUOLI_RISULTATO_SOCI.includes(profile?.role ?? '') ? () => setModifica(true) : null} />
      <NegoziControAnnoPrima tabella={tabellaRicavi(r)} righe={r.confrontoNegozi} anno={r.anno} periodo={pR} periodoModa={pM} />
      {modifica && companyId && r.anno === year && inserito.anno === year && !caricamento && <ModificaRisultato key={year} anno={year} conBilancio={!!r.bilancioOra} valore={inserito.dati} onClose={() => setModifica(false)}
        onSalva={async d => { const dati = await salvaRisultatoInserito(companyId, year, d); setInserito(p => (p.anno === year ? { anno: year, dati, disponibile: true, avviso: null } : p)); setModifica(false) }} />}
      {/* Frasi */}
      <Scheda titolo="Frasi per l'assemblea" sotto="Scritte dai numeri di questa pagina. Raccontano i confronti in cui l'azienda migliora e, sempre, il risultato dell'anno: gli altri numeri restano nelle tabelle."
        destra={frasi.length > 0 && <button onClick={copia} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">{copiato ? <><Check size={14} /> Copiate</> : <><Copy size={14} /> Copia le frasi</>}</button>}>
        {frasi.length === 0 ? <div className="text-sm text-slate-500">Nessun confronto in miglioramento da raccontare per questo periodo.</div> : (
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-800">{frasi.map(f => <li key={f}>{f}</li>)}</ul>
        )}
      </Scheda>

      {/* Crescita */}
      <Scheda titolo="Come cresciamo" sotto={`Indici sugli stessi mesi nei due anni (${pM}). Ricavi senza IVA.`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-2">Indice</th><th className="text-right">{r.anno}</th><th className="text-right">{r.anno - 1}</th><th className="text-right">Variazione</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              <tr><td className="py-2">Crescita a parità di negozi e di mesi</td><td className="text-right">{r.parita == null ? '—' : (r.parita > 0 ? '+' : '') + nf1.format(r.parita) + '%'}</td><td className="text-right">—</td><td className="text-right text-xs text-slate-500">solo i mesi pieni aperti nei due anni</td></tr>
              <tr><td className="py-2">Ricavi dei negozi nuovi{r.negoziNuovi.length ? ` (${r.negoziNuovi.join(', ')})` : ''}</td><td className="text-right">{euro(r.ricaviNuovi)}</td><td className="text-right">—</td><td className="text-right text-xs text-slate-500">{r.ricavi.ora > 0 ? `${nf1.format(r.ricaviNuovi / r.ricavi.ora * 100)}% dei ricavi` : ''}</td></tr>
              <tr><td className="py-2">Su 100 persone che entrano, quante comprano</td><td className="text-right">{r.conversione ? nf1.format(r.conversione.ora) : '—'}</td><td className="text-right">{r.conversione ? nf1.format(r.conversione.prima) : '—'}</td><td className="text-right"><Var c={r.conversione} punti /></td></tr>
              <tr><td className="py-2">Scontrino medio</td><td className="text-right">{r.scontrinoMedio ? '€ ' + nf2.format(r.scontrinoMedio.ora) : '—'}</td><td className="text-right">{r.scontrinoMedio ? '€ ' + nf2.format(r.scontrinoMedio.prima) : '—'}</td><td className="text-right"><Var c={r.scontrinoMedio} /></td></tr>
              <tr><td className="py-2">Capi per scontrino</td><td className="text-right">{r.pezziScontrino ? nf2.format(r.pezziScontrino.ora) : '—'}</td><td className="text-right">{r.pezziScontrino ? nf2.format(r.pezziScontrino.prima) : '—'}</td><td className="text-right"><Var c={r.pezziScontrino} /></td></tr>
              <tr><td className="py-2">Prezzo medio al capo</td><td className="text-right">{r.prezzoPezzo ? '€ ' + nf2.format(r.prezzoPezzo.ora) : '—'}</td><td className="text-right">{r.prezzoPezzo ? '€ ' + nf2.format(r.prezzoPezzo.prima) : '—'}</td><td className="text-right"><Var c={r.prezzoPezzo} /></td></tr>
              <tr><td className="py-2">Ricavi per persona che lavora con noi</td><td className="text-right">{r.persone.ora ? euro(r.ricavi.ora / r.persone.ora) : '—'}</td><td className="text-right">{r.persone.prima ? euro(r.ricavi.prima / r.persone.prima) : '—'}</td><td className="text-right"><Var c={r.persone.ora && r.persone.prima ? { ora: r.ricavi.ora / r.persone.ora, prima: r.ricavi.prima / r.persone.prima } : null} /></td></tr>
            </tbody>
          </table>
        </div>
      </Scheda>

      {/* Dove siamo */}
      <Scheda titolo="Dove siamo" sotto={`Per regione: negozi, persone che lavorano con noi, ricavi (${pR}), capi venduti, persone entrate e clienti che hanno comprato (${pM}). La regione si ricava dalla provincia del negozio.`}>
        <div className="space-y-2">
          {r.regioni.map(x => (
            <div key={x.regione} className="text-xs">
              <div className="flex justify-between"><span className="font-medium text-slate-800">{x.regione}</span><span className="text-slate-500">{totRegioni > 0 ? nf1.format(x.ricavi.ora / totRegioni * 100) + '% dei ricavi' : ''}</span></div>
              <div className="mt-0.5 h-2 rounded bg-slate-100"><div className="h-2 rounded" style={{ width: `${totRegioni > 0 ? Math.max(1, x.ricavi.ora / totRegioni * 100) : 0}%`, background: COLORI.anno }} /></div>
            </div>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-2">Regione</th><th>Negozi</th><th className="text-right">Persone</th><th className="text-right">Ricavi</th><th className="text-right">Var.</th><th className="text-right">Capi</th><th className="text-right">Var.</th><th className="text-right">Entrate</th><th className="text-right">Hanno comprato</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {r.regioni.map(x => (
                <tr key={x.regione}>
                  <td className="py-2 font-medium">{x.regione}</td>
                  <td className="text-xs text-slate-600">{x.negozi.join(', ') || '—'}{x.negoziPrima !== x.negozi.length ? <span className="text-slate-400"> (erano {x.negoziPrima})</span> : null}</td>
                  <td className="text-right">{x.persone.ora}</td>
                  <td className="text-right">{euro(x.ricavi.ora)}</td><td className="text-right text-xs"><Var c={x.ricavi} /></td>
                  <td className="text-right">{nf0.format(x.pezzi.ora)}</td><td className="text-right text-xs"><Var c={x.pezzi} /></td>
                  <td className="text-right">{nf0.format(x.ingressi.ora)}</td><td className="text-right">{nf0.format(x.scontrini.ora)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Scheda>

      {/* Risultato */}
      <Scheda titolo={bo ? `Il risultato: bilancio ${r.anno} e ${r.anno - 1}` : pr ? `Il risultato: ${r.anno - 1} dai numeri e ${r.anno} da Budget & Controllo` : `Il risultato dai numeri: ${r.anno - 1} e stima ${r.anno}`}
        sotto={bo ? 'Tutti e due gli anni dal bilancio caricato in Conto Economico.' : r.correzioneMerce ? `Il costo della merce tiene conto degli sconti del fornitore. Il ${r.anno} è ${pr ? "l'anno proiettato di Budget & Controllo, letto ogni volta che apri la pagina" : 'una STIMA, spiegata sotto la tabella'}.` : pr ? `Il ${r.anno - 1} con la merce al costo dei report MODA, senza la sistemazione di magazzino del bilancio. Il ${r.anno} è l'anno proiettato di Budget & Controllo, letto ogni volta che apri la pagina.` : `Tutti e due gli anni con lo stesso metro: la merce al costo dei report MODA, senza la sistemazione di magazzino del bilancio. Il ${r.anno} è una STIMA, spiegata sotto la tabella.`}>
        {!bo && avvisoMerce && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{avvisoMerce}</div>}
        {!bo && avvisoBudget && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{avvisoBudget}</div>}
        {bo && bp && (
          <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
            <tr><td className="py-2">Ricavi</td><td className="text-right">{euro(bo.ricavi_vendite || 0)}</td><td className="text-right text-slate-500">{euro(bp.ricavi_vendite || 0)}</td></tr>
            <tr><td className="py-2 font-semibold">Utile o perdita</td><td className="text-right font-semibold">{euroSegno(bo.utile_netto || 0)}</td><td className="text-right text-slate-500">{euroSegno(bp.utile_netto || 0)}</td></tr>
          </tbody></table>
        )}
        {!bo && !ra && <div className="text-sm text-slate-500">Per la stima del {r.anno} servono le paghe e il report MODA con gli importi dell'anno.</div>}
        {!bo && r.adOggi && (
          <div className="mb-4 rounded-xl border border-slate-200 p-4 text-sm">
            <div className="mb-2 text-xs font-medium uppercase text-slate-500">Ad oggi: gennaio-{MESI_LUNGHI[r.adOggi.mese - 1]} {r.anno}, come in Dashboard</div>
            <table className="w-full"><tbody className="divide-y divide-slate-100">
              <tr><td className="py-1">Ricavi dei negozi con i dati MODA</td><td className="text-right">{euro(r.adOggi.ricavi)}</td></tr>
              <tr><td className="py-1">Merce venduta al {nomeCosto(r.correzioneMerce)}</td><td className="text-right">{euroSegno(-r.adOggi.merce)}</td></tr>
              <tr><td className="py-1">Personale (dipendenti e amministratori)</td><td className="text-right">{euroSegno(-r.adOggi.personale)}</td></tr>
              <tr><td className="py-1">Affitti, di competenza</td><td className="text-right">{euroSegno(-r.adOggi.affitto)}</td></tr>
              <tr><td className="py-1">Spese</td><td className="text-right">{euroSegno(-r.adOggi.spese)}</td></tr>
              <tr className="font-semibold"><td className="py-1">Risultato prima di allestimenti, ammortamenti e imposte</td><td className="text-right">{euroSegno(r.adOggi.risultato)}</td></tr>
              <tr><td className="py-1">Allestimenti e lavori dei negozi, una tantum</td><td className="text-right">{euroSegno(-r.adOggi.allestimenti)}</td></tr>
              <tr className="font-semibold"><td className="py-1">Risultato con gli allestimenti pagati tutti quest'anno</td><td className="text-right">{euroSegno(r.adOggi.risultato - r.adOggi.allestimenti)}</td></tr>
            </tbody></table>
          </div>
        )}
        {!bo && ra && (
          <div className="mb-4 grid gap-3 md:grid-cols-3">
            {pn ? <div className="rounded-xl border border-slate-200 p-4"><div className="text-xs uppercase text-slate-500">{r.anno - 1} dai numeri</div><div className="mt-1 text-xl font-bold">{euroSegno(pn.risultato)}</div><div className="text-xs text-slate-500">su {euro(pn.ricavi)} di ricavi ({nf1.format(pn.risultato / pn.ricavi * 100)}%)</div></div>
              : <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-500">Per il {r.anno - 1} servono il bilancio e il report MODA con gli importi.</div>}
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4"><div className="text-xs uppercase text-blue-700">{ra.fonte === 'budget' ? `${r.anno}, Budget & Controllo` : `Stima ${r.anno}`}</div><div className="mt-1 text-xl font-bold text-slate-900">{euroSegno(ra.risultato)}</div><div className="text-xs text-slate-600">su {euro(ra.ricavi)} di ricavi {ra.fonte === 'budget' ? 'proiettati' : 'stimati'} ({nf1.format(ra.risultato / (ra.ricavi || 1) * 100)}%)</div></div>
            {resa && <div className="rounded-xl border border-slate-200 p-4"><div className="text-xs uppercase text-slate-500">Con la resa del {r.anno - 1}</div><div className="mt-1 text-xl font-bold">{euroSegno(resa.atteso)}</div><div className="text-xs text-slate-500">gli stessi ricavi con il {nf1.format(resa.pct)}% dell'anno prima; differenza {euroSegno(ra.risultato - resa.atteso)}</div></div>}
          </div>
        )}
        {!bo && pr && (
          <>
            <table className="w-full text-sm"><tbody className="divide-y divide-slate-100">
              <tr><td className="py-2">Ricavi{pr.meseConsuntivo ? `: incassi fino a ${MESI_LUNGHI[pr.meseConsuntivo - 1]}, poi preventivo` : ', da preventivo'}</td><td className="text-right font-medium">{euro(pr.ricavi)}</td></tr>
              <tr><td className="py-2">Costi: consuntivo dove c'è, preventivo nei mesi che mancano, più le rettifiche</td><td className="text-right">{euroSegno(-pr.costi)}</td></tr>
              <tr><td className="py-2 font-medium">Risultato prima delle imposte</td><td className="text-right font-medium">{euroSegno(pr.anteImposte)}</td></tr>
              <tr><td className="py-2">Imposte dell'anno</td><td className="text-right">{euroSegno(-pr.imposte)}</td></tr>
              <tr className="border-t-2 border-slate-300"><td className="py-2 font-semibold">Risultato dell'anno proiettato</td><td className="text-right font-semibold">{euroSegno(pr.risultato)}</td></tr>
            </tbody></table>
            <div className="mt-3 space-y-1 text-xs text-slate-500">
              <p>Sono i numeri della casella «Anno proiettato» del Confronto di Budget & Controllo, vista con tutti i negozi e la Sede: quando lì cambiano incassi, preventivi, rettifiche o imposte, cambia anche questa pagina.</p>
              {noteCostoMerce(r.correzioneMerce).map(t => <p key={t}>{t}</p>)}
              {pn && !r.correzioneMerce?.prima && <p>Il {r.anno - 1} dai numeri è il bilancio con la merce al costo MODA ({nf1.format(pn.mercePct * 100)}% dei ricavi, {euro(pn.merce)}) al posto di acquisti e variazione delle rimanenze ({euro(pn.merceBilancio)}). Il bilancio depositato chiude con {euroSegno(pn.bilancio)}: la differenza è la valutazione del magazzino di fine anno.</p>}
            </div>
          </>
        )}
        {!bo && s && (pr
          ? <details className="mt-4 rounded-xl border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-slate-600">Per controllo: la stima dai costi delle fatture ({euroSegno(s.risultato)})</summary>
              <div className="mt-3">{corpoStima}</div>
            </details>
          : corpoStima)}
      </Scheda>

      {/* I negozi uno per uno */}
      {r.schedeNegozi && <SchedeNegoziSezione r={r} sn={r.schedeNegozi} />}
      {r.contoNegozi && <ContoNegoziScheda r={r} cn={r.contoNegozi} />}

      {/* Classifiche */}
      <div>
        <h2 className="mb-2 text-base font-semibold text-slate-900">Classifiche dei negozi</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Classifica titolo={`Capi venduti (${pM})`} righe={top(n => n.pezzi.ora)} formato={v => nf0.format(v)} />
          <Classifica titolo={`Ricavi (${pR})`} righe={top(n => n.ricavi.ora)} formato={euro} />
          <Classifica titolo="Crescita a parità di mesi" righe={top(n => n.crescitaParita)} formato={v => (v > 0 ? '+' : '') + nf1.format(v) + '%'} />
          <Classifica titolo="Su 100 persone entrate, quante comprano" righe={top(n => (n.ingressi.ora > 0 ? n.scontrini.ora / n.ingressi.ora * 100 : null))} formato={v => nf1.format(v)} />
          <Classifica titolo="Ricavi per persona che lavora nel negozio" righe={top(n => (n.persone.ora > 0 ? n.ricavi.ora / n.persone.ora : null))} formato={euro} />
          <Classifica titolo={`Chiusura stimata ${r.anno}`} righe={top(n => n.stima)} formato={euro} />
        </div>
      </div>

      {/* Mese per mese */}
      <Scheda titolo="Mese per mese" sotto={mesiRecord.length ? `Mesi sopra il miglior mese del ${r.anno - 1}: ${mesiRecord.join(', ')}.` : `Ricavi di ogni mese contro lo stesso mese del ${r.anno - 1}.`}
        destra={<Legenda voci={[{ nome: String(r.anno), colore: COLORI.anno }, { nome: String(r.anno - 1), colore: COLORI.prima }]} />}>
        <ColonneMensili ora={r.mesi.ricavi} prima={r.mesi.ricavi0} budget={Array(12).fill(null)} meseParziale={r.meseParziale ? r.meseUltimo - 1 : null} ultimoMese={r.meseUltimo} etichettaParziale={`fino al ${r.giornoUltimo}`} daCaricare={r.mesiDaCaricare.map(m => m - 1)} />
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-slate-500"><th className="py-1 text-left">Capi venduti</th>{MESI_LUNGHI.map(m => <th key={m} className="text-right">{m.slice(0, 3)}</th>)}</tr></thead>
            <tbody>
              <tr><td className="py-1">{r.anno}</td>{r.mesi.pezzi.map((v, i) => <td key={i} className="text-right">{v ? nf0.format(v) : '—'}</td>)}</tr>
              <tr className="text-slate-500"><td className="py-1">{r.anno - 1}</td>{r.mesi.pezzi0.map((v, i) => <td key={i} className="text-right">{v ? nf0.format(v) : '—'}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </Scheda>
    </div></div>
  )
}
