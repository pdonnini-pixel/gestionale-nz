import { useState, useCallback, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { Modal } from './ui/Modal'
import { todayYMD } from '../lib/dateLocal'
import { useToast } from './Toast'

/* ─────────────────────────────────────────────────────────────────────────────
   Scadenza fiscale pagata: si chiede sempre quale addebito di banca l'ha pagata.

   Una scadenza fiscale (fiscal_deadlines: F24, IVA, IRES/IRAP, TARI...) si segna
   pagata in un solo modo, da Scadenze fiscali come dallo Scadenzario (decisione
   del titolare, 03/12/2026):
   1. si cercano le uscite bancarie NON riconciliate di importo esatto (entro 0,02)
      fra 30 giorni prima e 60 giorni dopo la scadenza;
   2. se ce ne sono, si chiede quale sia e si aggancia con reconcile_fiscal_deadline
      (chiude la scadenza e marca il movimento riconciliato, in una transazione);
   3. se non ce ne sono, o la persona sceglie «Nessuno di questi», la scadenza si
      segna pagata senza movimento e resta «da legare alla banca».
   Una scadenza già pagata ma senza movimento si lega dopo con la stessa finestra
   (`legaAllaBanca`): lì «Nessuno di questi» non cambia niente.
   Nata in ScadenzeFiscali.tsx (migration 165), estratta qui per lo Scadenzario.
   ───────────────────────────────────────────────────────────────────────────── */

export type ScadenzaFiscaleDaPagare = {
  id: string
  title?: string | null
  amount?: number | string | null
  due_date?: string | null
}

// Uscita bancaria candidata all'aggancio di una scadenza fiscale.
export type BankMov = {
  id: string
  transaction_date: string
  amount: number
  description: string | null
  bank_account_id: string | null
}

type Modo = 'paga' | 'lega'

function fmt(n: number | null | undefined) {
  if (n == null) return '—'
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
}
const fmtDate = (d: string | null | undefined) => d ? new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'

/* ───── Scelta del movimento bancario ─────
   Un F24 si paga per l'importo esatto: i candidati sono gia' filtrati al
   centesimo, qui si sceglie solo QUALE addebito e' quello giusto (stessa
   cifra puo' comparire su piu' conti o piu' date). */
export function ModalAggancioBanca({ dl, movs, bankNames, linking, modo = 'paga', onPick, onSkip, onClose }: {
  dl: ScadenzaFiscaleDaPagare
  movs: BankMov[]
  bankNames: Record<string, string>
  linking: boolean
  modo?: Modo
  onPick: (btId: string) => void
  onSkip: () => void
  onClose: () => void
}) {
  return (
    <Modal open onClose={onClose} bare ariaLabel="Aggancia il movimento bancario"
      panelClassName="bg-white rounded-2xl shadow-xl p-6 max-w-xl w-full mx-4 max-h-[90dvh] overflow-y-auto overscroll-contain space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-slate-800">Quale addebito ha pagato questa scadenza?</h3>
        <p className="text-sm text-slate-500 mt-1">
          {String(dl.title || '')} · {fmt(Number(dl.amount || 0))} € · scade il {fmtDate(dl.due_date ? String(dl.due_date) : '')}
        </p>
      </div>

      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
        {movs.map(m => (
          <button key={m.id} onClick={() => onPick(m.id)} disabled={linking}
            className="w-full text-left p-3 hover:bg-emerald-50 transition disabled:opacity-50 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-800">
                {fmtDate(m.transaction_date)}
                <span className="ml-2 text-slate-500 font-normal">
                  {(m.bank_account_id && bankNames[m.bank_account_id]) || 'banca non indicata'}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5 break-words line-clamp-2">{m.description || '—'}</div>
            </div>
            <div className="font-semibold text-slate-800 whitespace-nowrap">{fmt(Math.abs(Number(m.amount)))} €</div>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <button onClick={onSkip} disabled={linking}
          className="text-sm text-slate-500 hover:text-slate-700 underline underline-offset-2 disabled:opacity-50">
          {modo === 'lega' ? 'Nessuno di questi: lascia da legare' : 'Nessuno di questi: segna solo come pagata'}
        </button>
        <button onClick={onClose} disabled={linking}
          className="px-4 py-2 text-sm font-medium border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition disabled:opacity-50">
          Annulla
        </button>
      </div>
    </Modal>
  )
}

/** Cerca le uscite non riconciliate di pari importo intorno alla scadenza. */
export async function cercaAddebitiScadenza(companyId: string | null | undefined, dl: ScadenzaFiscaleDaPagare): Promise<BankMov[]> {
  const amount = Number(dl.amount || 0)
  if (!companyId || !amount) return []
  const due = String(dl.due_date || todayYMD())
  const shift = (days: number) => {
    const d = new Date(due + 'T12:00:00')
    d.setDate(d.getDate() + days)
    return d.toISOString().slice(0, 10)
  }
  const { data, error } = await supabase
    .from('bank_transactions')
    .select('id, transaction_date, amount, description, bank_account_id')
    .eq('company_id', companyId)
    .eq('is_reconciled', false)
    .lt('amount', 0)
    // Filtro sull'importo già nella query: con tante uscite nella finestra l'addebito giusto
    // non resta fuori dal limite.
    .gte('amount', -(amount + 0.02))
    .lte('amount', -(amount - 0.02))
    .gte('transaction_date', shift(-30))
    .lte('transaction_date', shift(60))
    .order('transaction_date', { ascending: false })
    .limit(200)
  if (error) return []
  // Importo al centesimo: un F24 si paga per l'importo esatto, senza sconti.
  return ((data || []) as unknown as BankMov[])
    .filter(m => Math.abs(Math.abs(Number(m.amount)) - amount) <= 0.02)
}

/**
 * Hook unico per segnare pagata (o legare dopo) una scadenza fiscale.
 * `finestra` va messo nel JSX della pagina; `onFatto` ricarica i dati.
 * `bankNames` (id conto → nome banca) è facoltativo: senza, la finestra scrive
 * «banca non indicata» accanto ai movimenti.
 */
export function usePagaScadenzaFiscale({ companyId, bankNames, onFatto }: {
  companyId: string | null | undefined
  bankNames?: Record<string, string>
  onFatto: () => void | Promise<void>
}): {
  segnaPagata: (dl: ScadenzaFiscaleDaPagare) => Promise<void>
  legaAllaBanca: (dl: ScadenzaFiscaleDaPagare) => Promise<void>
  finestra: ReactNode
} {
  const { toast } = useToast()
  const [scelta, setScelta] = useState<{ dl: ScadenzaFiscaleDaPagare; movs: BankMov[]; modo: Modo } | null>(null)
  const [linking, setLinking] = useState(false)

  // Chiusura senza aggancio: nessun movimento trovato, o l'utente ha scelto così.
  const segnaSoloPagata = useCallback(async (dl: ScadenzaFiscaleDaPagare, avvisa: boolean) => {
    try {
      // supabase-js NON lancia: bisogna controllare `error`, altrimenti in caso di
      // fallimento (rete/RLS) la lista si ricaricava senza avviso e l'utente
      // credeva di aver segnato "pagato".
      const { error } = await supabase.from('fiscal_deadlines').update({
        status: 'paid',
        paid_date: todayYMD(),
        amount_paid: Number(dl.amount || 0),
      } as never).eq('id', String(dl.id))
      if (error) throw error
      toast({
        type: avvisa ? 'info' : 'success',
        message: avvisa
          ? 'Segnata come pagata. Nessun movimento bancario di pari importo trovato: resta da riconciliare.'
          : 'Scadenza segnata come pagata',
      })
      await onFatto()
    } catch (e) {
      console.error('Mark paid error:', e)
      toast({ type: 'error', message: 'Impossibile segnare come pagata: ' + (e instanceof Error ? e.message : '') })
    }
  }, [toast, onFatto])

  const segnaPagata = useCallback(async (dl: ScadenzaFiscaleDaPagare) => {
    const movs = await cercaAddebitiScadenza(companyId, dl)
    if (movs.length === 0) { await segnaSoloPagata(dl, true); return }
    setScelta({ dl, movs, modo: 'paga' })
  }, [companyId, segnaSoloPagata])

  // Scadenza già pagata senza movimento: si lega dopo, senza toccare altro.
  const legaAllaBanca = useCallback(async (dl: ScadenzaFiscaleDaPagare) => {
    const movs = await cercaAddebitiScadenza(companyId, dl)
    if (movs.length === 0) {
      toast({ type: 'info', message: 'Nessuna uscita di banca non riconciliata di pari importo fra 30 giorni prima e 60 giorni dopo la scadenza: per ora resta da legare.' })
      return
    }
    setScelta({ dl, movs, modo: 'lega' })
  }, [companyId, toast])

  // Aggancio vero e proprio: chiude la scadenza E marca il movimento riconciliato,
  // in una sola transazione lato DB. Reversibile con undo_reconcile_fiscal_deadline.
  const aggancia = useCallback(async (dl: ScadenzaFiscaleDaPagare, btId: string, modo: Modo) => {
    setLinking(true)
    try {
      const { data, error } = await supabase.rpc('reconcile_fiscal_deadline' as never, {
        p_bt_id: btId, p_fiscal_id: String(dl.id),
      } as never)
      if (error) throw error
      const res = data as { ok?: boolean; reason?: string } | null
      if (!res?.ok) {
        toast({
          type: 'error',
          message: res?.reason === 'stale'
            ? 'Quel movimento risulta già riconciliato: ricarica e riprova.'
            : res?.reason === 'already_linked'
              ? 'Questa scadenza ha già un movimento agganciato.'
              : 'Aggancio non riuscito.',
        })
        return
      }
      toast({
        type: 'success',
        message: modo === 'lega'
          ? 'Movimento bancario agganciato alla scadenza'
          : 'Scadenza pagata e movimento bancario agganciato',
      })
      setScelta(null)
      await onFatto()
    } catch (e) {
      console.error('Link fiscal deadline error:', e)
      toast({ type: 'error', message: 'Aggancio non riuscito: ' + (e instanceof Error ? e.message : '') })
    } finally {
      setLinking(false)
    }
  }, [toast, onFatto])

  const finestra: ReactNode = scelta ? (
    <ModalAggancioBanca
      dl={scelta.dl}
      movs={scelta.movs}
      bankNames={bankNames || {}}
      linking={linking}
      modo={scelta.modo}
      onPick={(btId) => aggancia(scelta.dl, btId, scelta.modo)}
      onSkip={() => {
        const { dl, modo } = scelta
        setScelta(null)
        if (modo === 'paga') segnaSoloPagata(dl, false)
      }}
      onClose={() => setScelta(null)}
    />
  ) : null

  return { segnaPagata, legaAllaBanca, finestra }
}
