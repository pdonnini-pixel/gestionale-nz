// Gli eventi «semplici» dei negozi (outlet_events senza tipo: Black Friday, feste, saldi; Patrizio
// 20/10/2026), creati dalla vecchia pagina Eventi e dal blocco «Eventi per più negozi insieme».
// Dal 02/12/2026 gli eventi stanno in un solo blocco, «Eventi e giorni speciali» di «Orari e
// calendario» (EventiDelNegozio): gli eventi nuovi si creano con la sua finestra guidata, che chiede
// anche in quali negozi. Questo modulo resta per aprire e correggere gli eventi semplici gia'
// salvati, con i loro campi (persone in piu', niente ferie, straordinari, nota). Nei suoi giorni:
//  - serve piu' personale: le persone in piu' sono fabbisogno, quindi le decide solo la direzione
//    (super_advisor; il database lo controlla);
//  - niente ferie ne' permessi: la richiesta si blocca;
//  - se mancano persone la proposta dei turni chiede straordinari.

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';
import { Modal } from './ui/Modal';
import SceltaNegozi, { type NegozioScelta } from './ui/SceltaNegozi';
import type { EventoNegozio } from '../lib/turni';

export type EventoSemplice = EventoNegozio & { id: string };

type Props = {
  evento: EventoSemplice | null;
  negozi: NegozioScelta[];
  /** il negozio della pagina, in evidenza fra le caselle */
  questo?: string;
  puoFabbisogno: boolean;
  onChiudi: () => void;
  onSalvato: () => void;
};

const inputCls = 'min-h-[36px] rounded-lg border border-slate-300 px-2 text-sm disabled:bg-slate-50 disabled:text-slate-500';

export default function ModuloEventoSemplice({ evento, negozi, questo, puoFabbisogno, onChiudi, onSalvato }: Props) {
  const { toast } = useToast();
  const [m, setM] = useState<EventoSemplice | null>(evento ? { ...evento, nota: evento.nota ?? '' } : null);
  const [salvo, setSalvo] = useState(false);
  if (!m) return null;

  const salva = async () => {
    if (!m.nome.trim()) { toast({ type: 'error', message: 'Dai un nome all’evento.' }); return; }
    if (!m.data_dal || !m.data_al) { toast({ type: 'error', message: 'Indica il primo e l’ultimo giorno.' }); return; }
    if (m.data_al < m.data_dal) { toast({ type: 'error', message: 'L’ultimo giorno viene prima del primo.' }); return; }
    if (m.outlet_ids && !m.outlet_ids.length) { toast({ type: 'error', message: 'Scegli almeno un negozio, oppure «Tutti i negozi».' }); return; }
    setSalvo(true);
    const riga = {
      nome: m.nome.trim(), data_dal: m.data_dal, data_al: m.data_al, outlet_ids: m.outlet_ids,
      blocca_ferie: m.blocca_ferie, straordinari: m.straordinari, nota: m.nota?.trim() || null,
      // Le persone in piu' sono fabbisogno: chi non le decide non le manda.
      ...(puoFabbisogno ? { persone_extra: m.persone_extra } : {}),
    };
    const { error } = await supabase.from('outlet_events').update(riga).eq('id', m.id);
    setSalvo(false);
    if (error) { toast({ type: 'error', message: error.message }); return; }
    toast({ type: 'success', message: `«${riga.nome}» salvato.` });
    onSalvato();
  };

  return (
    <Modal open onClose={onChiudi} title={`Modifica «${evento?.nome ?? ''}»`} maxWidthClass="max-w-2xl" closeOnBackdrop={false}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-600 flex-1 min-w-[180px]">Nome<br />
            <input className={`${inputCls} w-full`} value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} />
          </label>
          <label className="text-xs text-slate-600">Dal<br />
            <input type="date" className={inputCls} value={m.data_dal} onChange={(e) => setM({ ...m, data_dal: e.target.value, data_al: m.data_al && m.data_al >= e.target.value ? m.data_al : e.target.value })} />
          </label>
          <label className="text-xs text-slate-600">Al<br />
            <input type="date" className={inputCls} value={m.data_al} min={m.data_dal || undefined} onChange={(e) => setM({ ...m, data_al: e.target.value })} />
          </label>
        </div>
        <SceltaNegozi negozi={negozi} valore={m.outlet_ids} questo={questo} onCambia={(v) => setM({ ...m, outlet_ids: v })}
          tuttiVuolDire="Vale per tutti i negozi, anche quelli che apriranno." />
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs text-slate-600">
            <span className="flex items-center gap-1">Persone in più in negozio {!puoFabbisogno && <Lock size={11} className="text-slate-400" />}</span>
            <input type="number" min={0} max={30} disabled={!puoFabbisogno} className={`${inputCls} w-20 mt-1`} value={m.persone_extra}
              title={puoFabbisogno ? undefined : 'Le persone in più sono fabbisogno: le decide la direzione (profilo Super Advisor).'}
              onChange={(e) => setM({ ...m, persone_extra: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
          <label className="text-xs text-slate-700 flex items-center gap-1.5 pb-2">
            <input type="checkbox" checked={m.blocca_ferie} onChange={(e) => setM({ ...m, blocca_ferie: e.target.checked })} /> Niente ferie né permessi
          </label>
          <label className="text-xs text-slate-700 flex items-center gap-1.5 pb-2">
            <input type="checkbox" checked={m.straordinari} onChange={(e) => setM({ ...m, straordinari: e.target.checked })} /> Straordinari se mancano persone
          </label>
        </div>
        {!puoFabbisogno && <p className="text-xs text-slate-500">Le persone in più le decide la direzione (profilo Super Advisor): l’evento si salva comunque, con le ferie bloccate e gli straordinari.</p>}
        <label className="text-xs text-slate-600 block">Nota<br />
          <input className={`${inputCls} w-full`} value={m.nota ?? ''} onChange={(e) => setM({ ...m, nota: e.target.value })} />
        </label>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onChiudi} className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 text-sm font-medium hover:bg-slate-50">Annulla</button>
          <button type="button" onClick={salva} disabled={salvo} className="min-h-[40px] px-4 rounded-lg bg-pink-600 text-white text-sm font-semibold hover:bg-pink-700 disabled:opacity-50">{salvo ? 'Salvo…' : 'Salva'}</button>
        </div>
      </div>
    </Modal>
  );
}
