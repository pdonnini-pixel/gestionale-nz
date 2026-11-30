// «Riposi» di un negozio (Patrizio, 12/11/2026): per ogni persona i giorni in
// cui riposa di preferenza e quelli in cui non riposa mai, anche piu' di uno.
// Solo feriali: sabato, domenica e giorni di evento non compaiono, li' si lavora.
// Ogni tocco si salva subito (tabella employee_riposi, migration 405). Dove la
// tabella non c'e' ancora la scheda lo dice e non fa scegliere niente.
//
// «Quando lavora» (Patrizio, 30/11/2026: «poter dire dipendente per dipendente quando
// lavora e se lavora anche festivi e giorni speciali»): i giorni della settimana in cui la
// persona lavora, piu' festivi e giorni speciali anche fuori da quei giorni. Sono gli accordi
// della scheda dipendente (employee_availability, 322 e 494): li cambia solo chi e' HR, come
// nella scheda; fasce orarie, note e date di validita' restano quelle della scheda.

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useToast } from './Toast';
import { caricaRiposi, salvaRiposi } from '../lib/regoleNuoveDb';
import { supabase } from '../lib/supabase';
import { caricaDisponibilita } from '../lib/organicoDati';
import { testoAccordo, type Accordo } from '../lib/accordiOrario';

type Props = {
  companyId: string;
  persone: { id: string; nome: string }[];
  puoScrivere: boolean;
  /** la colonna «Quando lavora»: nella scheda dipendente c'e' gia' il riquadro della disponibilita' */
  conGiorniLavoro?: boolean;
};

const SETTE = [...[1, 2, 3, 4, 5].map((g) => ({ g, n: ['', 'L', 'Ma', 'Me', 'G', 'V'][g], nome: ['', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì'][g] })), { g: 6, n: 'S', nome: 'sabato' }, { g: 7, n: 'D', nome: 'domenica' }];
const db = supabase as unknown as SupabaseClient;

const GIORNI = [{ g: 1, n: 'L', nome: 'lunedì' }, { g: 2, n: 'Ma', nome: 'martedì' }, { g: 3, n: 'Me', nome: 'mercoledì' }, { g: 4, n: 'G', nome: 'giovedì' }, { g: 5, n: 'V', nome: 'venerdì' }];

export default function RiposiNegozio({ companyId, persone, puoScrivere, conGiorniLavoro = true }: Props) {
  const { toast } = useToast();
  const [preferiti, setPreferiti] = useState<Map<string, number[]>>(new Map());
  const [mai, setMai] = useState<Map<string, number[]>>(new Map());
  const [disponibile, setDisponibile] = useState<boolean | null>(null);
  // quando lavora: accordi della scheda (322), festivi e giorni speciali (494)
  const [accordi, setAccordi] = useState<Map<string, Accordo>>(new Map());
  const [eHr, setEHr] = useState(false);
  const [ha494, setHa494] = useState(false);
  // si modifica solo dopo aver letto i giorni salvati: con una lettura fallita un tocco riscriverebbe i giorni veri
  const [lavoroLetto, setLavoroLetto] = useState(false);
  const puoLavoro = eHr && lavoroLetto;

  useEffect(() => {
    let vivo = true;
    caricaRiposi(companyId).then((r) => {
      if (!vivo) return;
      setPreferiti(r.preferiti); setMai(r.mai); setDisponibile(r.disponibile);
    }).catch(() => { if (vivo) setDisponibile(false); });
    if (conGiorniLavoro) {
      caricaDisponibilita(companyId).then((m) => { if (vivo) { setAccordi(m); setLavoroLetto(true); } }).catch(() => { if (vivo) setLavoroLetto(false); });
      void supabase.rpc('organico_e_hr').then(({ data }) => { if (vivo) setEHr(!!data); });
      // le colonne di festivi e giorni speciali ci sono? (dove mancano le due scelte non compaiono)
      void db.from('employee_availability').select('festivi').limit(1).then(({ error }) => { if (vivo) setHa494(!error); });
    }
    return () => { vivo = false; };
  }, [companyId, conGiorniLavoro]);

  /** Salva quando lavora: giorni, festivi, giorni speciali. Fasce, nota e date della scheda restano. */
  const salvaLavoro = async (id: string, nuovo: { giorni: number[]; festivi: boolean; speciali: boolean }) => {
    if (!nuovo.giorni.length) { toast({ type: 'error', message: 'Serve almeno un giorno in cui lavora.' }); return; }
    const prima = accordi.get(id);
    const vuoto = nuovo.giorni.length === 7 && !nuovo.festivi && !nuovo.speciali;
    const senzaAltro = !prima || (!Object.keys(prima.fasce).length && !prima.nota && !prima.validoDal && !prima.validoAl);
    const dopo = new Map(accordi);
    if (vuoto && senzaAltro) dopo.delete(id);
    else dopo.set(id, { fasce: {}, validoDal: null, validoAl: null, nota: null, ...prima, ...nuovo });
    setAccordi(dopo);
    try {
      const { error } = vuoto && senzaAltro
        ? await db.from('employee_availability').delete().eq('employee_id', id)
        : await db.from('employee_availability').upsert([{
          employee_id: id, company_id: companyId, giorni: [...nuovo.giorni].sort(), updated_at: new Date().toISOString(),
          ...(ha494 ? { festivi: nuovo.festivi, giorni_speciali: nuovo.speciali } : {}),
        }], { onConflict: 'employee_id' });
      if (error) throw error;
    } catch (e) {
      setAccordi(accordi);
      toast({ type: 'error', message: `Giorni di lavoro non salvati: ${e instanceof Error ? e.message : 'errore'}` });
    }
  };
  const toccaLavoro = (id: string, cosa: number | 'festivi' | 'speciali') => {
    const a = accordi.get(id);
    const giorni = new Set(a ? a.giorni : [1, 2, 3, 4, 5, 6, 7]);
    let festivi = !!a?.festivi;
    let speciali = !!a?.speciali;
    if (cosa === 'festivi') festivi = !festivi;
    else if (cosa === 'speciali') speciali = !speciali;
    else if (giorni.has(cosa)) giorni.delete(cosa);
    else giorni.add(cosa);
    void salvaLavoro(id, { giorni: [...giorni], festivi, speciali });
  };

  const tocca = async (id: string, giorno: number, lista: 'preferiti' | 'mai') => {
    const p = new Set(preferiti.get(id) ?? []);
    const m = new Set(mai.get(id) ?? []);
    const [questa, altra] = lista === 'preferiti' ? [p, m] : [m, p];
    if (questa.has(giorno)) questa.delete(giorno);
    else { questa.add(giorno); altra.delete(giorno); } // un giorno non sta in tutte e due
    if (m.size === 5) { toast({ type: 'error', message: 'Almeno un giorno feriale deve restare libero per il riposo: per legge c’è almeno un giorno di riposo a settimana.' }); return; }
    const prima = { p: preferiti, m: mai };
    setPreferiti(new Map(preferiti).set(id, [...p].sort()));
    setMai(new Map(mai).set(id, [...m].sort()));
    try { await salvaRiposi(companyId, id, [...p], [...m]); }
    catch (e) {
      setPreferiti(prima.p); setMai(prima.m);
      toast({ type: 'error', message: `Riposo non salvato: ${e instanceof Error ? e.message : 'errore'}` });
    }
  };

  if (disponibile === null) return <p className="text-sm text-slate-400">Caricamento…</p>;
  if (!disponibile) {
    return <p className="text-sm text-slate-500">I giorni di riposo per persona si potranno scegliere qui dopo il prossimo aggiornamento del database. Fino ad allora i riposi li decide la turnazione.</p>;
  }
  if (!persone.length) return <p className="text-sm text-slate-500">Nessuna persona in servizio in questo negozio.</p>;

  const chip = (attivo: boolean, colore: 'nero' | 'rosa') => `min-w-[36px] min-h-[32px] rounded-full border text-xs font-semibold px-2 ${attivo
    ? (colore === 'nero' ? 'bg-slate-900 border-slate-900 text-white' : 'bg-pink-100 border-pink-300 text-pink-800')
    : 'bg-white border-slate-300 text-slate-400'} ${puoScrivere ? 'hover:border-slate-500' : 'cursor-default'}`;

  const chipLavoro = (attivo: boolean) => `min-w-[36px] min-h-[32px] rounded-full border text-xs font-semibold px-2 ${attivo
    ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-400'} ${puoLavoro ? 'hover:border-slate-500' : 'cursor-default'}`;

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-800">
              <th className="py-1.5 pr-2 font-semibold">Persona</th>
              {conGiorniLavoro && <th className="py-1.5 px-2 font-semibold">Quando lavora</th>}
              <th className="py-1.5 px-2 font-semibold">Riposa di preferenza</th>
              <th className="py-1.5 px-2 font-semibold">Non riposa mai</th>
            </tr>
          </thead>
          <tbody>
            {persone.map((x) => (
              <tr key={x.id} className="border-b border-slate-100">
                <td className="py-2 pr-2 font-semibold whitespace-nowrap">{x.nome}</td>
                {conGiorniLavoro && (() => {
                  const a = accordi.get(x.id);
                  const giorni = a ? a.giorni : [1, 2, 3, 4, 5, 6, 7];
                  const conFasce = !!a && Object.keys(a.fasce).length > 0;
                  return (
                    <td className="py-2 px-2">
                      <div className="flex flex-wrap gap-1 items-center">
                        {SETTE.map((d) => (
                          <button key={d.g} type="button" disabled={!puoLavoro} aria-pressed={giorni.includes(d.g)}
                            aria-label={`${x.nome}: lavora il ${d.nome}`}
                            onClick={() => toccaLavoro(x.id, d.g)} className={chipLavoro(giorni.includes(d.g))}>{d.n}</button>
                        ))}
                        {ha494 && (
                          <>
                            <button type="button" disabled={!puoLavoro} aria-pressed={!!a?.festivi} aria-label={`${x.nome}: lavora anche nei festivi`}
                              onClick={() => toccaLavoro(x.id, 'festivi')} className={chipLavoro(!!a?.festivi)}>Festivi</button>
                            <button type="button" disabled={!puoLavoro} aria-pressed={!!a?.speciali} aria-label={`${x.nome}: lavora anche negli eventi e nei giorni speciali`}
                              onClick={() => toccaLavoro(x.id, 'speciali')} className={chipLavoro(!!a?.speciali)}>Speciali</button>
                          </>
                        )}
                      </div>
                      <span className="block text-xs text-slate-400 mt-0.5">{a ? testoAccordo(a) : 'tutti i giorni'}{conFasce ? ' (fasce dalla scheda)' : ''}</span>
                    </td>
                  );
                })()}
                {(['preferiti', 'mai'] as const).map((lista) => {
                  const scelti = (lista === 'preferiti' ? preferiti : mai).get(x.id) ?? [];
                  return (
                    <td key={lista} className="py-2 px-2">
                      <div className="flex flex-wrap gap-1 items-center">
                        {GIORNI.map((d) => (
                          <button key={d.g} type="button" disabled={!puoScrivere} aria-pressed={scelti.includes(d.g)}
                            aria-label={`${x.nome}: ${lista === 'preferiti' ? 'riposa di preferenza' : 'non riposa mai'} il ${d.nome}`}
                            onClick={() => tocca(x.id, d.g, lista)} className={chip(scelti.includes(d.g), lista === 'preferiti' ? 'nero' : 'rosa')}>{d.n}</button>
                        ))}
                        {lista === 'preferiti' && !scelti.length && <span className="text-xs text-slate-400 ml-1">sceglie il sistema</span>}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {conGiorniLavoro && (
        <p className="text-xs text-slate-500">«Quando lavora»: in blu i giorni in cui la persona può avere un turno; un giorno spento è un giorno in cui il piano non la mette mai. «Festivi» e «Speciali» accesi: lavora anche nei festivi e negli eventi o giorni speciali del negozio che cadono fuori dai suoi giorni. Le fasce orarie e le note si scrivono nella scheda dipendente.{!eHr && ' Li cambia solo chi è HR.'}</p>
      )}
      <p className="text-xs text-slate-500">Riposi: puoi toccare più giorni in ogni riga. Sabato, domenica e giorni di evento non compaiono: lì si lavora. Il sistema rispetta le preferenze il più possibile; se per coprire il negozio non può, lo segna fra le cose da guardare nella settimana.</p>
    </div>
  );
}
