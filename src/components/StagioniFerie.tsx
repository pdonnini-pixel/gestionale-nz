// «Stagioni per le ferie» di un negozio (Patrizio, 30/11/2026; tabella outlet_ferie_stagioni, 495).
//
// «le ferie quelle non proposte dal dipendente devono essere ripianificate nei mesi in cui c'è meno
//  lavoro [...] scegliere i mesi o frazioni di mesi, periodi [...] alta stagione o bassa stagione».
//
// Ogni riga è un periodo (dal, al) di bassa o di alta stagione. Nella bassa il piano del mese propone
// le ferie per smaltire il residuo e il maturato dei prossimi dodici mesi; nell'alta e fuori dai
// periodi non le propone. Senza periodi di bassa nessuna proposta (30/11/2026): solo ferie chieste.
// Ogni riga si salva subito; dove la tabella manca il riquadro lo dice e non fa scegliere niente.

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';

type Riga = { id: string; dal: string; al: string; tipo: 'bassa' | 'alta'; nota: string | null };
const db = supabase as unknown as SupabaseClient;
const dataIt = (d: string) => d.split('-').reverse().join('/');

export default function StagioniFerie({ companyId, outletId, puoScrivere }: { companyId: string; outletId: string; puoScrivere: boolean }) {
  const { toast } = useToast();
  const [righe, setRighe] = useState<Riga[] | null>(null);
  const [disponibile, setDisponibile] = useState(true);
  const [nuova, setNuova] = useState<{ dal: string; al: string; tipo: 'bassa' | 'alta'; nota: string }>({ dal: '', al: '', tipo: 'bassa', nota: '' });
  const [salvo, setSalvo] = useState(false);

  const carica = async () => {
    const { data, error } = await db.from('outlet_ferie_stagioni').select('id, dal, al, tipo, nota').eq('outlet_id', outletId).order('dal');
    if (error) { setDisponibile(false); setRighe([]); return; }
    setDisponibile(true);
    setRighe((data as Riga[]) ?? []);
  };
  useEffect(() => { void carica(); }, [outletId]);

  const aggiungi = async () => {
    if (!nuova.dal || !nuova.al) { toast({ type: 'warning', message: 'Scrivi la data di inizio e quella di fine del periodo.' }); return; }
    if (nuova.al < nuova.dal) { toast({ type: 'error', message: 'La fine del periodo viene prima dell’inizio.' }); return; }
    setSalvo(true);
    const { error } = await db.from('outlet_ferie_stagioni').insert([{ company_id: companyId, outlet_id: outletId, dal: nuova.dal, al: nuova.al, tipo: nuova.tipo, nota: nuova.nota.trim() || null }]);
    setSalvo(false);
    if (error) { toast({ type: 'error', message: `Periodo non salvato: ${error.message}` }); return; }
    setNuova({ dal: '', al: '', tipo: 'bassa', nota: '' });
    toast({ type: 'success', message: 'Periodo salvato: vale dalle prossime proposte di ferie (creazione del piano o «Ricalcola il mese»).' });
    await carica();
  };
  const togli = async (id: string) => {
    setSalvo(true);
    const { error } = await db.from('outlet_ferie_stagioni').delete().eq('id', id);
    setSalvo(false);
    if (error) { toast({ type: 'error', message: `Periodo non tolto: ${error.message}` }); return; }
    await carica();
  };

  if (righe === null) return <p className="text-sm text-slate-400">Caricamento…</p>;
  if (!disponibile) return <p className="text-sm text-slate-500">Le stagioni per le ferie si potranno scegliere qui dopo il prossimo aggiornamento del database. Fino ad allora il sistema non propone ferie: valgono solo quelle chieste dalle persone.</p>;
  const inputCls = 'px-2 py-1 rounded border border-slate-300 text-sm disabled:bg-slate-50';

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        In bassa stagione il piano del mese propone le ferie che le persone non hanno chiesto, per smaltire il residuo dello studio paghe e quello che matura nei prossimi dodici mesi, divise sui giorni di bassa stagione. In alta stagione, e nei giorni fuori dai periodi, non le propone. Solo ferie, mai permessi. Senza periodi di bassa stagione non propone niente: valgono solo le ferie chieste dalle persone.
      </p>
      {righe.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {righe.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${r.tipo === 'bassa' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{r.tipo === 'bassa' ? 'bassa stagione' : 'alta stagione'}</span>
              <span className="tabular-nums text-slate-800">dal {dataIt(r.dal)} al {dataIt(r.al)}</span>
              {r.nota && <span className="text-xs text-slate-500">{r.nota}</span>}
              {puoScrivere && (
                <button type="button" onClick={() => togli(r.id)} disabled={salvo} aria-label={`Togli il periodo dal ${dataIt(r.dal)} al ${dataIt(r.al)}`}
                  className="ml-auto inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-700 disabled:opacity-50"><Trash2 size={14} /> togli</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {puoScrivere && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-500">Dal<input type="date" value={nuova.dal} onChange={(e) => setNuova({ ...nuova, dal: e.target.value })} className={`${inputCls} block mt-0.5`} /></label>
          <label className="text-xs text-slate-500">Al<input type="date" value={nuova.al} onChange={(e) => setNuova({ ...nuova, al: e.target.value })} className={`${inputCls} block mt-0.5`} /></label>
          <label className="text-xs text-slate-500">Stagione
            <select value={nuova.tipo} onChange={(e) => setNuova({ ...nuova, tipo: e.target.value as 'bassa' | 'alta' })} className={`${inputCls} block mt-0.5 bg-white`}>
              <option value="bassa">Bassa: qui si propongono le ferie</option>
              <option value="alta">Alta: qui no</option>
            </select>
          </label>
          <label className="text-xs text-slate-500 flex-1 min-w-[140px]">Nota<input type="text" value={nuova.nota} onChange={(e) => setNuova({ ...nuova, nota: e.target.value })} placeholder="es. dopo i saldi invernali" className={`${inputCls} block mt-0.5 w-full`} /></label>
          <button type="button" onClick={aggiungi} disabled={salvo}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"><Plus size={14} /> Aggiungi il periodo</button>
        </div>
      )}
    </div>
  );
}
