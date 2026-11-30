// Registro di tutte le modifiche ai turni (Patrizio, 30/11/2026: «dobbiamo creare un log delle attività
// in modo tale da comprendere chi ha fatto la modifica e quando»). Lo scrive il database (migration 484)
// a ogni turno inserito, cambiato o tolto, bozze comprese: qui si legge e basta.
// Dove la tabella manca (Made, migration non applicata) il riquadro non si vede.

import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { History } from 'lucide-react';
import { supabase } from '../lib/supabase';

// tabella nuova, non ancora nei tipi generati del database
const db = supabase as unknown as SupabaseClient;

type TurnoJson = { data?: string; inizio?: string; fine?: string; employee_id?: string; stato?: string; pausa_minuti?: number; ore_straordinario?: number | null } | null;

interface RigaRegistro {
  id: number;
  shift_id: string;
  employee_id: string | null;
  data: string;
  azione: 'inserito' | 'cambiato' | 'tolto';
  campi: string[];
  prima: TurnoJson;
  dopo: TurnoJson;
  utente_id: string | null;
  utente_nome: string | null;
  creato_il: string;
}

/** Un gruppo da mostrare: una riga sola, oppure tanti turni scritti insieme (creazione o ricalcolo di un piano). */
type Voce = { tipo: 'riga'; riga: RigaRegistro } | { tipo: 'blocco'; righe: RigaRegistro[]; azione: RigaRegistro['azione'] };

const giorno = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit' });
const quando = (t: string) => new Date(t).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const orario = (t: TurnoJson) => (t?.inizio && t?.fine ? `${t.inizio.slice(0, 5)}-${t.fine.slice(0, 5)}` : '');
const STATO: Record<string, string> = { bozza: 'tornato in bozza', pubblicato: 'pubblicato', annullato: 'annullato' };

/** Oltre questo numero di turni scritti nello stesso secondo dalla stessa persona si mostrano come un blocco. */
const SOGLIA_BLOCCO = 4;
const PAGINA = 1000;

export function descriviModifica(r: RigaRegistro, nomeDi: (id: string) => string): string {
  if (r.azione === 'inserito') return `turno messo ${orario(r.dopo)}`;
  if (r.azione === 'tolto') return `turno tolto (era ${orario(r.prima)})`;
  const p = r.prima; const d = r.dopo;
  const parti: string[] = [];
  if (r.campi.includes('inizio') || r.campi.includes('fine')) parti.push(`orario ${orario(p)} → ${orario(d)}`);
  if (r.campi.includes('data') && d?.data) parti.push(`spostato a ${giorno(d.data)}`);
  if (r.campi.includes('persona') && d?.employee_id) parti.push(`dato a ${nomeDi(d.employee_id)}`);
  if (r.campi.includes('pausa')) parti.push(`pausa ${p?.pausa_minuti ?? 0}' → ${d?.pausa_minuti ?? 0}'`);
  if (r.campi.includes('stato') && d?.stato) parti.push(STATO[d.stato] ?? d.stato);
  if (r.campi.includes('straordinario')) parti.push(`straordinario ${Number(d?.ore_straordinario ?? 0).toLocaleString('it-IT')} h`);
  if (r.campi.includes('negozio')) parti.push('passato a un altro negozio');
  if (r.campi.includes('piano') && !parti.length) parti.push('spostato in un altro piano');
  return parti.join(', ') || 'turno cambiato';
}

export default function RegistroTurni({ companyId, outletId, dal, al, nomeDi, aggiorna, titolo }: {
  companyId: string; outletId: string; dal: string; al: string;
  nomeDi: (id: string) => string;
  /** cambia quando cambiano i turni a video: il registro si rilegge */
  aggiorna: unknown;
  titolo: string;
}) {
  const [righe, setRighe] = useState<RigaRegistro[] | null>(null);
  const [filtro, setFiltro] = useState('');

  useEffect(() => {
    let vivo = true;
    // a pagine da 1000: ogni ricalcolo del piano scrive una riga per turno, e le modifiche a mano
    // piu' vecchie non devono uscire dall'elenco (tetto a 20.000 righe per il periodo a video)
    void (async () => {
      const tutte: RigaRegistro[] = [];
      for (let da = 0; da < 20_000; da += PAGINA) {
        const { data, error } = await db.from('turni_registro')
          .select('id, shift_id, employee_id, data, azione, campi, prima, dopo, utente_id, utente_nome, creato_il')
          .eq('company_id', companyId).eq('outlet_id', outletId).gte('data', dal).lte('data', al)
          .order('creato_il', { ascending: false }).order('id', { ascending: false }).range(da, da + PAGINA - 1);
        if (error) { if (vivo) setRighe(tutte.length ? tutte : null); return; }
        const pagina = (data as unknown as RigaRegistro[]) ?? [];
        tutte.push(...pagina);
        if (pagina.length < PAGINA) break;
      }
      if (vivo) setRighe(tutte);
    })();
    return () => { vivo = false; };
  }, [companyId, outletId, dal, al, aggiorna]);

  const voci = useMemo((): Voce[] => {
    const lista = (righe ?? []).filter((r) => !filtro || r.data === filtro || r.prima?.data === filtro || r.dopo?.data === filtro);
    // i turni scritti insieme (stessa persona, stessa azione, stesso secondo) sono una creazione o un ricalcolo del piano
    const chiave = (r: RigaRegistro) => `${r.utente_id ?? ''}|${r.azione}|${r.creato_il.slice(0, 19)}`;
    const out: Voce[] = [];
    for (let i = 0; i < lista.length; i++) {
      let j = i;
      while (j + 1 < lista.length && chiave(lista[j + 1]) === chiave(lista[i])) j++;
      const gruppo = lista.slice(i, j + 1);
      if (gruppo.length > SOGLIA_BLOCCO && gruppo[0].azione !== 'cambiato') out.push({ tipo: 'blocco', righe: gruppo, azione: gruppo[0].azione });
      else gruppo.forEach((riga) => out.push({ tipo: 'riga', riga }));
      i = j;
    }
    return out;
  }, [righe, filtro]);

  if (!righe) return null;
  const giorni = [...new Set(righe.map((r) => r.data))].sort();

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
      <summary className="cursor-pointer font-semibold text-slate-800 inline-flex items-center gap-2">
        <History size={15} /> {titolo} ({righe.length})
      </summary>
      <p className="mt-1 text-xs text-slate-500">Ogni turno messo, cambiato o tolto, in bozza o pubblicato: chi e quando (ora di Roma). «Sistema» è il calcolo automatico. Il registro lo scrive il database e non si modifica.</p>
      {righe.length === 0 ? <p className="mt-2 text-xs text-slate-500">Ancora nessuna modifica registrata in questo periodo.</p> : (
        <>
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
            Giorno
            <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 text-xs">
              <option value="">tutti</option>
              {giorni.map((d) => <option key={d} value={d}>{giorno(d)}</option>)}
            </select>
          </label>
          <ul className="mt-2 divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {voci.map((v) => v.tipo === 'blocco' ? (
              <li key={`b-${v.righe[0].id}`} className="py-1.5">
                <span className="font-medium text-slate-900">{v.righe.length} turni {v.azione === 'inserito' ? 'messi' : 'tolti'} insieme</span>
                {' · '}dal {giorno(v.righe.reduce((m, r) => (r.data < m ? r.data : m), v.righe[0].data))} al {giorno(v.righe.reduce((m, r) => (r.data > m ? r.data : m), v.righe[0].data))}
                {' '}(creazione o ricalcolo del piano)
                <span className="block text-xs text-slate-500">{quando(v.righe[0].creato_il)} · {v.righe[0].utente_nome || 'sistema'}</span>
              </li>
            ) : (
              <li key={v.riga.id} className="py-1.5">
                <span className="font-medium text-slate-900">{v.riga.employee_id ? nomeDi(v.riga.employee_id) : 'Persona non indicata'}</span>
                {' · '}{giorno(v.riga.campi.includes('data') && v.riga.prima?.data ? v.riga.prima.data : v.riga.data)}
                {' · '}{descriviModifica(v.riga, nomeDi)}
                <span className="block text-xs text-slate-500">{quando(v.riga.creato_il)} · {v.riga.utente_nome || 'sistema'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
