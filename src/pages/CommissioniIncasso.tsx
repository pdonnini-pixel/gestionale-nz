// Scheda «Commissioni» dentro Banche, accanto alla Prima Nota.
//
// Mostra quanto costa incassare con le carte, per punto vendita e per mese, e
// distingue le due forme in cui quel costo arriva (COMMISSIONI_INCASSO_NOTES.md):
//
//   al lordo -> l'accredito e' il transato pieno e la commissione viene
//               addebitata a parte con un SDD. In banca si vede.
//   al netto -> l'accredito e' gia' decurtato: in banca non compare niente e
//               il ricavo registrato e' piu' basso del vero. Senza l'estratto
//               conto quel costo non e' conoscibile.
//
// Gli estratti Amex e Nexi si caricano in Banche → Documenti banca (dal 03/12/2026, porta unica),
// anche dentro uno zip, con lib/commissioniImport: gli
// archivi vengono aperti nel browser, ogni PDF viene riconosciuto dal suo
// contenuto (acquirer, punto vendita, mese), rinominato di conseguenza e messo
// su Storage (archiviaFile -> import_documents); i numeri finiscono in
// acquirer_fees con il documento agganciato alla riga.
import { useState, useEffect, useMemo, useCallback } from 'react'
import { Percent, Upload, Loader2, FileText, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useCompany } from '../hooks/useCompany'
import { useToast } from '../components/Toast'
import TableScroll from '../components/ui/TableScroll'
import {
  fetchCommissioni, fetchContratti, totaliPerOutlet, fetchRigheCaricate, ultimiCaricamenti, meseAtteso,
  type CommissioneRiga, type ContrattoAcquirer, type RigaCaricata,
} from '../lib/acquirerFees'
import { formatEuro } from '../lib/cashClosings'

const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
const MESI_LUNGHI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
// Importi sempre in euro: «1.234,56 €».
const eur = formatEuro


export default function CommissioniIncasso() {
  const { company } = useCompany()
  const { toast } = useToast()
  const companyId = company?.id ?? null

  const [anno, setAnno] = useState(new Date().getFullYear())
  const [righe, setRighe] = useState<CommissioneRiga[]>([])
  const [contratti, setContratti] = useState<ContrattoAcquirer[]>([])
  const [loading, setLoading] = useState(false)
  const [caricate, setCaricate] = useState<RigaCaricata[]>([])

  const carica = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      // L'ultimo estratto caricato si cerca anche negli anni prima di quello
      // scelto: a gennaio l'ultimo documento e' di dicembre.
      const annoOggi = meseAtteso().anno
      const [r, c, u] = await Promise.all([
        fetchCommissioni(companyId, anno), fetchContratti(companyId), fetchRigheCaricate(companyId, annoOggi - 1),
      ])
      setRighe(r)
      setContratti(c)
      setCaricate(u)
    } catch (e) {
      toast({ type: 'error', message: `Non riesco a leggere le commissioni: ${(e as Error).message}` })
    } finally {
      setLoading(false)
    }
  }, [companyId, anno, toast])

  useEffect(() => { void carica() }, [carica])

  const totali = useMemo(() => totaliPerOutlet(righe), [righe])
  const mesiConDati = useMemo(() => {
    const s = new Set(righe.map(r => r.period_month))
    return [...s].sort((a, b) => a - b)
  }, [righe])

  const totaleAnno = useMemo(() => totali.reduce((s, t) => s + t.totale, 0), [totali])
  const transatoNoto = useMemo(() => totali.reduce((s, t) => s + t.lordo, 0), [totali])
  // Costo pagato nell'anno: commissioni piu' acquiring e bolli.
  const costoTotale = useMemo(
    () => Math.round(righe.reduce((s, r) => s + Number(r.fee_amount) + Number(r.fixed_amount) + Number(r.stamp_amount), 0) * 100) / 100,
    [righe],
  )
  // Trattenute alla fonte: la commissione dei contratti al netto, mai passata dal conto.
  const quotaNetto = useMemo(
    () => Math.round(righe.filter(r => r.settlement_mode === 'netto').reduce((s, r) => s + Number(r.fee_amount), 0) * 100) / 100,
    [righe],
  )
  // Tutto il resto arriva dopo, come addebito SDD in banca.
  const quotaAddebitata = Math.round((costoTotale - quotaNetto) * 100) / 100
  const atteso = useMemo(() => meseAtteso(), [])
  const ultimi = useMemo(() => ultimiCaricamenti(caricate, contratti, atteso), [caricate, contratti, atteso])
  const mancanti = ultimi.filter(u => u.manca).length
  const daStima = useMemo(() => righe.filter(r => r.source !== 'documento'), [righe])

  // --- Vista ----------------------------------------------------------------

  if (!companyId) return <div className="p-6 text-gray-500">Nessuna azienda selezionata.</div>

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
            <Percent className="h-5 w-5 text-indigo-600" />
            Commissioni di incasso
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Quanto costa incassare con le carte, per punto vendita e per mese.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={anno}
            onChange={e => setAnno(Number(e.target.value))}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            aria-label="Anno"
          >
            {[anno + 1, anno, anno - 1, anno - 2].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => b - a).map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <button
            onClick={() => void carica()}
            className="rounded-lg border border-gray-300 p-2 text-gray-600 hover:bg-gray-50"
            title="Ricarica"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
          <div className="text-xs uppercase tracking-wide text-indigo-700">Costo totale commissioni {anno}</div>
          <div className="mt-1 text-2xl font-semibold text-gray-900">{eur(costoTotale)}</div>
          <div className="mt-1 text-xs text-gray-600">
            {eur(quotaNetto)} alla fonte + {eur(quotaAddebitata)} addebitate dopo
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs uppercase tracking-wide text-gray-500">Trattenute alla fonte</div>
          <div className="mt-1 text-2xl font-semibold text-amber-600">{eur(quotaNetto)}</div>
          <div className="mt-1 text-xs text-gray-500">
            mai passate dal conto corrente: senza estratto conto non si vedono
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs uppercase tracking-wide text-gray-500">Addebitate dopo in banca</div>
          <div className="mt-1 text-2xl font-semibold text-gray-900">{eur(quotaAddebitata)}</div>
          <div className="mt-1 text-xs text-gray-500">
            commissioni al lordo, canoni di acquiring e bolli, addebitati il mese dopo
            {transatoNoto > 0 && <> · transato noto {eur(transatoNoto)}</>}
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs uppercase tracking-wide text-gray-500">Contratti censiti</div>
          <div className="mt-1 text-2xl font-semibold text-gray-900">{contratti.length}</div>
          <div className="mt-1 text-xs text-gray-500">
            {contratti.filter(c => c.settlement_mode === 'lordo').length} al lordo,{' '}
            {contratti.filter(c => c.settlement_mode === 'netto').length} al netto
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Una porta sola per i file della banca (revisione del 03/12/2026): gli estratti Amex e Nexi si
            caricano in Documenti banca, che li riconosce, li archivia e li salva qui (lib/commissioniImport). */}
        <div className="rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <Upload className="h-5 w-5 text-indigo-600" />
            Gli estratti si caricano in <a href="/banche?tab=documenti" className="text-indigo-700 underline">Banche → Documenti banca</a>
          </div>
          <div className="mt-3 space-y-2 text-sm text-gray-600">
            <p className="font-medium text-gray-700">Cosa caricare, ogni mese:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li><span className="font-medium">Amex</span>: l'«Estratto Conto Commissioni», un unico PDF con dentro tutti i punti vendita.</li>
              <li><span className="font-medium">Nexi</span>: l'estratto conto mensile, un PDF per ogni punto vendita.</li>
            </ul>
            <p>
              Vanno bene i PDF singoli o lo zip ricevuto per mail, insieme agli altri file della banca: Documenti banca
              li riconosce da soli e le commissioni compaiono qui. I PDF devono essere quelli scaricati dal portale:
              le scansioni non si possono leggere. Il canone dei POS non sta in questi estratti.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900">Ultimo estratto caricato</h3>
            <span className="text-xs text-gray-500">
              atteso: {MESI_LUNGHI[atteso.mese - 1]} {atteso.anno}
            </span>
          </div>
          {ultimi.length === 0 ? (
            <p className="mt-3 text-sm text-gray-500">
              Nessun contratto Amex o Nexi censito: gli estratti non hanno ancora un punto vendita a cui agganciarsi.
            </p>
          ) : (
            <>
              <table className="mt-3 w-full text-sm">
                <thead className="text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="py-1 text-left">Documento</th>
                    <th className="py-1 text-left">Ultimo mese</th>
                    <th className="py-1 text-right">Importo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {ultimi.map(u => (
                    <tr key={u.chiave}>
                      <td className="py-1.5 font-medium text-gray-900">{u.etichetta}</td>
                      <td className="py-1.5">
                        {u.mese && u.anno ? (
                          <span className={u.manca ? 'text-amber-700' : 'text-emerald-700'}>
                            {MESI_LUNGHI[u.mese - 1]} {u.anno}
                          </span>
                        ) : (
                          <span className="text-amber-700">mai caricato</span>
                        )}
                        {u.manca && (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                            manca {MESI_BREVI[atteso.mese - 1]} {atteso.anno}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 text-right tabular-nums text-gray-700">{eur(u.importo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={`mt-3 text-xs ${mancanti ? 'text-amber-700' : 'text-emerald-700'}`}>
                {mancanti
                  ? `${mancanti} ${mancanti === 1 ? 'estratto da caricare' : 'estratti da caricare'} per ${MESI_LUNGHI[atteso.mese - 1]} ${atteso.anno}.`
                  : `Tutti gli estratti di ${MESI_LUNGHI[atteso.mese - 1]} ${atteso.anno} sono caricati.`}
              </p>
            </>
          )}
        </div>
      </div>


      {daStima.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          <FileText className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            {daStima.length} {daStima.length === 1 ? 'riga ricavata' : 'righe ricavate'} dall'addebito in banca e non da un
            estratto conto. Caricando il documento il valore viene sostituito.
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 p-8 text-gray-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Carico…
        </div>
      ) : totali.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
          Per il {anno} non ci sono commissioni registrate. Carica gli estratti conto Amex o Nexi.
        </div>
      ) : (
        <TableScroll className="rounded-xl border border-gray-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 text-left">Punto vendita</th>
                {mesiConDati.map(m => (
                  <th key={m} className="px-3 py-3 text-right">{MESI_BREVI[m - 1]}</th>
                ))}
                <th className="px-4 py-3 text-right">Totale</th>
                <th className="px-4 py-3 text-right">Aliquota</th>
                <th className="px-4 py-3 text-left">Accredito</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {totali.map(t => (
                <tr key={t.outlet_code} className="hover:bg-gray-50">
                  <td className="px-4 py-2 font-medium text-gray-900">{t.outlet_code}</td>
                  {mesiConDati.map(m => (
                    <td key={m} className="px-3 py-2 text-right tabular-nums text-gray-700">
                      {t.perMese[m] ? eur(t.perMese[m]) : <span className="text-gray-300">—</span>}
                    </td>
                  ))}
                  <td className="px-4 py-2 text-right font-semibold tabular-nums text-gray-900">{eur(t.totale)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                    {t.aliquota != null ? `${t.aliquota.toFixed(3)} %` : '—'}
                  </td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      t.soloNetto ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {t.soloNetto ? 'al netto' : 'al lordo'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-50 font-semibold text-gray-900">
              <tr>
                <td className="px-4 py-3">Totale</td>
                {mesiConDati.map(m => (
                  <td key={m} className="px-3 py-3 text-right tabular-nums">
                    {eur(totali.reduce((s, t) => s + (t.perMese[m] ?? 0), 0))}
                  </td>
                ))}
                <td className="px-4 py-3 text-right tabular-nums">{eur(totaleAnno)}</td>
                <td className="px-4 py-3" />
                <td className="px-4 py-3" />
              </tr>
            </tfoot>
          </table>
        </TableScroll>
      )}
    </div>
  )
}
