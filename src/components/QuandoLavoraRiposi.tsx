// «Quando lavora e riposi» (Patrizio, 01/12/2026: «un solo riquadro»): una riga per giorno con
// quando la persona lavora e com'è il suo riposo, poi festivi e giorni speciali, l'accordo con
// le date, il controllo delle ore di contratto e il giorno libero fisso. Un solo «Salva».
// Sostituisce «Disponibilita' per i turni» (AccordiOrario), «Giorni di riposo» (RiposiNegozio)
// e «Giorno libero fisso» della scheda dipendente; lo stesso riquadro sta, persona per persona,
// in Turni → «Persone e riposi». I dati non cambiano posto: accordi in employee_availability
// (li cambia solo chi e' HR), riposi in employee_riposi (chi tiene l'organico).

import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';
import { minuti, regoleDaRiga, REGOLE_DEFAULT, NOMI_GIORNO_BREVI, type RegoleTurni } from '../lib/turni';
import { orePossibiliSettimana, testoAccordo, type Accordo, type FasciaOraria } from '../lib/accordiOrario';
import { caricaGiorniLiberi, caricaRiposi, impostaGiornoLibero, salvaRiposi, type GiornoLibero } from '../lib/regoleNuoveDb';
import {
  accordoDa, accordoVuoto, eFerialeRiposo, erroreRighe, GIORNI_SETTIMANA, NOMI_GIORNI, righeDa, riposiDa,
  type Lavora, type Riposo, type RigaGiorno, type Righe,
} from '../lib/quandoLavora';

type Props = {
  companyId: string;
  employeeId: string;
  outletId: string | null;
  oreSettimanali: number | null;
  /** chi tiene l'organico: puo' cambiare i riposi (gli accordi solo chi e' HR) */
  puoRiposi: boolean;
  /** dopo un salvataggio (per aggiornare il riassunto dell'elenco in «Persone e riposi») */
  onSalvato?: () => void;
};

const db = supabase as unknown as SupabaseClient;
const fmt = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 1 });
type Salvato = { accordo: Accordo | null; preferiti: number[]; mai: number[] };
type GL = { disponibile: boolean; giorno: GiornoLibero | null; turnazione: boolean };

function Seg<T extends string>({ valore, scelte, onScegli, disabled, etichetta }: {
  valore: T; scelte: { v: T; t: string; colore: string }[]; onScegli: (v: T) => void; disabled: boolean; etichetta: string;
}) {
  return (
    <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs" role="group" aria-label={etichetta}>
      {scelte.map((s) => (
        <button key={s.v} type="button" disabled={disabled} aria-pressed={valore === s.v} onClick={() => valore !== s.v && onScegli(s.v)}
          className={`px-2.5 py-1 border-l first:border-l-0 border-slate-300 disabled:cursor-not-allowed ${valore === s.v ? s.colore : 'bg-white text-slate-500 hover:bg-slate-50'}`}>
          {s.t}
        </button>
      ))}
    </div>
  );
}

const SCELTE_LAVORA: { v: Lavora; t: string; colore: string }[] = [
  { v: 'sempre', t: 'Sempre', colore: 'bg-emerald-50 text-emerald-800 font-semibold' },
  { v: 'fascia', t: 'Solo in certe ore', colore: 'bg-emerald-50 text-emerald-800 font-semibold' },
  { v: 'mai', t: 'Mai', colore: 'bg-slate-100 text-slate-900 font-semibold' },
];
const SCELTE_RIPOSO: { v: Riposo; t: string; colore: string }[] = [
  { v: 'preferito', t: 'Di preferenza', colore: 'bg-slate-900 text-white font-semibold' },
  { v: 'mai', t: 'Mai', colore: 'bg-pink-100 text-pink-800 font-semibold' },
  { v: 'piano', t: 'Decide il piano', colore: 'bg-slate-100 text-slate-900 font-semibold' },
];

export default function QuandoLavoraRiposi({ companyId, employeeId, outletId, oreSettimanali, puoRiposi, onSalvato }: Props) {
  const { toast } = useToast();
  const [letto, setLetto] = useState<'no' | 'si' | 'errore'>('no');
  const [salvato, setSalvato] = useState<Salvato>({ accordo: null, preferiti: [], mai: [] });
  const [righe, setRighe] = useState<Righe>(() => righeDa(null, [], []));
  const [nota, setNota] = useState('');
  const [dal, setDal] = useState('');
  const [al, setAl] = useState('');
  const [festivi, setFestivi] = useState(false);
  const [speciali, setSpeciali] = useState(false);
  const [ha494, setHa494] = useState(false);
  const [conRiposi, setConRiposi] = useState(false);
  const [eHr, setEHr] = useState(false);
  const [orario, setOrario] = useState<Record<number, { apre: number; chiude: number } | null>>({});
  const [regole, setRegole] = useState<RegoleTurni>(REGOLE_DEFAULT);
  const [gl, setGl] = useState<GL | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const leggiAccordo = async () => {
          const nuovo = await db.from('employee_availability').select('giorni, fasce, valido_dal, valido_al, nota, festivi, giorni_speciali').eq('employee_id', employeeId).maybeSingle();
          if (!nuovo.error) return { ...nuovo, colonne: true };
          return { ...(await db.from('employee_availability').select('giorni, fasce, valido_dal, valido_al, nota').eq('employee_id', employeeId).maybeSingle()), colonne: false };
        };
        const [a, rp, hr, o, r, gli] = await Promise.all([
          leggiAccordo(),
          caricaRiposi(companyId),
          supabase.rpc('organico_e_hr'),
          outletId ? supabase.from('outlet_opening_hours').select('giorno, chiuso, apre, chiude').eq('outlet_id', outletId) : Promise.resolve({ data: [] }),
          outletId ? supabase.from('outlet_shift_rules').select('*').eq('outlet_id', outletId).maybeSingle() : Promise.resolve({ data: null }),
          caricaGiorniLiberi(companyId).catch(() => ({ mappa: new Map<string, GiornoLibero>(), disponibile: false })),
        ]);
        if (!vivo) return;
        if (a.error) throw a.error;
        const x = a.data as { giorni: number[]; fasce: Record<string, FasciaOraria[]> | null; valido_dal: string | null; valido_al: string | null; nota: string | null; festivi?: boolean | null; giorni_speciali?: boolean | null } | null;
        const acc: Accordo | null = x ? { giorni: x.giorni.map(Number), fasce: x.fasce ?? {}, validoDal: x.valido_dal, validoAl: x.valido_al, nota: x.nota, festivi: !!x.festivi, speciali: !!x.giorni_speciali } : null;
        const preferiti = rp.preferiti.get(employeeId) ?? [];
        const mai = rp.mai.get(employeeId) ?? [];
        setHa494(a.colonne);
        setConRiposi(rp.disponibile);
        setSalvato({ accordo: acc, preferiti, mai });
        setRighe(righeDa(acc, preferiti, mai));
        setNota(acc?.nota ?? ''); setDal(acc?.validoDal ?? ''); setAl(acc?.validoAl ?? '');
        setFestivi(!!acc?.festivi); setSpeciali(!!acc?.speciali);
        setEHr(!!hr.data);
        const oo: Record<number, { apre: number; chiude: number } | null> = {};
        for (const y of ((o.data as { giorno: number; chiuso: boolean; apre: string | null; chiude: string | null }[]) ?? [])) {
          oo[y.giorno] = y.chiuso || !y.apre || !y.chiude ? null : { apre: minuti(y.apre), chiude: minuti(y.chiude) };
        }
        setOrario(oo);
        const regola = r.data as (Parameters<typeof regoleDaRiga>[0] & { riposi_min_settimana?: number | null }) | null;
        setRegole(regoleDaRiga(regola));
        setGl({ disponibile: gli.disponibile, giorno: gli.mappa.get(employeeId) ?? null, turnazione: regola?.riposi_min_settimana != null });
        setLetto('si');
      } catch {
        // con una lettura fallita non si fa modificare niente: un salvataggio riscriverebbe i dati veri
        if (vivo) setLetto('errore');
      }
    })();
    return () => { vivo = false; };
  }, [companyId, employeeId, outletId]);

  const extra = { nota, dal, al, festivi, speciali };
  const bozza = useMemo(() => accordoDa(righe, { nota, dal, al, festivi, speciali }), [righe, nota, dal, al, festivi, speciali]);
  const riposi = useMemo(() => riposiDa(righe), [righe]);
  const vuoto = accordoVuoto(bozza);
  const prima = salvato.accordo ?? accordoDa(righeDa(null, [], []), { nota: '', dal: '', al: '', festivi: false, speciali: false });
  const accordoCambiato = JSON.stringify(bozza) !== JSON.stringify(prima);
  const riposiCambiati = JSON.stringify(riposi) !== JSON.stringify({ preferiti: salvato.preferiti, mai: salvato.mai });
  const cambiato = accordoCambiato || riposiCambiati;
  const puoLavoro = eHr && letto === 'si';
  const puoRip = puoRiposi && conRiposi && letto === 'si';
  const haOrario = Object.keys(orario).length > 0;
  const possibili = haOrario ? orePossibiliSettimana(vuoto ? null : bozza, orario, regole) : null;

  const imposta = (g: number, v: Partial<RigaGiorno>) => setRighe((r) => ({ ...r, [g]: { ...r[g], ...v } }));

  const salva = async () => {
    const errore = erroreRighe(righe, extra);
    if (errore) { toast({ type: 'error', message: errore }); return; }
    setBusy(true);
    const fatti: string[] = [];
    try {
      if (accordoCambiato && puoLavoro) {
        if (vuoto) {
          // nessun vincolo: si toglie l'accordo, la persona torna disponibile sempre
          const { error } = await supabase.from('employee_availability').delete().eq('employee_id', employeeId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('employee_availability').upsert([{
            employee_id: employeeId, company_id: companyId, giorni: bozza.giorni, fasce: bozza.fasce,
            valido_dal: bozza.validoDal, valido_al: bozza.validoAl, nota: bozza.nota, updated_at: new Date().toISOString(),
            ...(ha494 ? { festivi, giorni_speciali: speciali } : {}),
          }] as never, { onConflict: 'employee_id' });
          if (error) throw error;
        }
        setSalvato((s) => ({ ...s, accordo: vuoto ? null : bozza }));
        fatti.push('giorni di lavoro');
      }
      if (riposiCambiati && puoRip) {
        await salvaRiposi(companyId, employeeId, riposi.preferiti, riposi.mai);
        setSalvato((s) => ({ ...s, preferiti: riposi.preferiti, mai: riposi.mai }));
        fatti.push('riposi');
      }
      toast({ type: 'success', message: fatti.length ? `Salvati ${fatti.join(' e ')}: valgono per i prossimi piani dei turni e le simulazioni.` : 'Niente da salvare.' });
      onSalvato?.();
    } catch (e) {
      toast({ type: 'error', message: `${fatti.length ? `Salvati ${fatti.join(' e ')}, il resto no: ` : 'Non salvato: '}${e instanceof Error ? e.message : 'errore'}` });
    } finally {
      setBusy(false);
    }
  };

  const tuttoSempre = () => {
    setRighe((r) => Object.fromEntries(GIORNI_SETTIMANA.map((g) => [g, { ...r[g], lavora: 'sempre' as Lavora, dalle: '', alle: '' }])) as Righe);
    setFestivi(false); setSpeciali(false);
  };

  const cambiaGiornoLibero = async (giorno: number | null) => {
    try {
      await impostaGiornoLibero(companyId, employeeId, giorno);
      setGl((s) => (s ? { ...s, giorno: giorno == null ? null : { giorno, origine: 'manuale' } } : s));
    } catch (e) {
      toast({ type: 'error', message: `Giorno libero non salvato: ${e instanceof Error ? e.message : 'errore'}` });
    }
  };

  if (letto === 'no') return <p className="text-sm text-slate-400">Caricamento…</p>;
  if (letto === 'errore') return <p className="text-sm text-red-700">Giorni di lavoro e riposi non letti: riprova ricaricando la pagina. Finché non si leggono non si possono cambiare.</p>;

  const nomeBreve = (g: number) => NOMI_GIORNO_BREVI[g]?.toLowerCase() ?? String(g);
  const inBreve = vuoto ? 'sempre disponibile' : testoAccordo(bozza);
  const chi = !eHr && !puoRiposi ? ' Li vedi soltanto.' : !eHr ? ' I giorni di lavoro li cambia solo chi è HR; i riposi puoi cambiarli tu.' : !puoRiposi ? ' I riposi li cambia chi tiene l’organico.' : '';

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-xs text-slate-500 max-w-2xl">Accordi presi con la persona e preferenze di riposo. Il contratto non cambia; li rispettano il piano del mese, il piano settimanale e le simulazioni. Un turno messo a mano può uscirne.{chi}</p>
        <span className="text-xs text-slate-500 whitespace-nowrap">in breve: <strong className="text-slate-800">{inBreve}</strong></span>
      </div>
      <div className="overflow-x-auto mt-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-200">
              <th className="py-1.5 pr-2 font-semibold w-28">Giorno</th>
              <th className="py-1.5 px-2 font-semibold">Lavora</th>
              {conRiposi && <th className="py-1.5 px-2 font-semibold">Riposo</th>}
            </tr>
          </thead>
          <tbody>
            {GIORNI_SETTIMANA.map((g) => {
              const r = righe[g];
              return (
                <tr key={g} className="border-b border-slate-100">
                  <td className="py-1.5 pr-2 text-slate-700">{NOMI_GIORNI[g]}</td>
                  <td className="py-1.5 px-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Seg etichetta={`${NOMI_GIORNI[g]}: lavora`} valore={r.lavora} scelte={SCELTE_LAVORA} disabled={!puoLavoro} onScegli={(v) => imposta(g, { lavora: v })} />
                      {r.lavora === 'fascia' && (
                        <span className="inline-flex items-center gap-1">
                          <input type="time" step={1800} aria-label={`${NOMI_GIORNI[g]} dalle`} value={r.dalle} disabled={!puoLavoro} onChange={(e) => imposta(g, { dalle: e.target.value })}
                            className="px-2 py-1 rounded border border-slate-300 text-sm" />
                          <span className="text-slate-400">–</span>
                          <input type="time" step={1800} aria-label={`${NOMI_GIORNI[g]} alle`} value={r.alle} disabled={!puoLavoro} onChange={(e) => imposta(g, { alle: e.target.value })}
                            className="px-2 py-1 rounded border border-slate-300 text-sm" />
                        </span>
                      )}
                    </div>
                  </td>
                  {conRiposi && (
                    <td className="py-1.5 px-2">
                      {r.lavora === 'mai' ? <span className="text-xs text-slate-400">non lavora</span>
                        : !eFerialeRiposo(g) ? <span className="text-xs text-slate-400">si lavora: il riposo si sceglie nei feriali</span>
                          : <Seg etichetta={`${NOMI_GIORNI[g]}: riposo`} valore={r.riposo} scelte={SCELTE_RIPOSO} disabled={!puoRip} onScegli={(v) => imposta(g, { riposo: v })} />}
                    </td>
                  )}
                </tr>
              );
            })}
            {ha494 && (
              <>
                <tr className="border-b border-slate-100">
                  <td className="py-1.5 pr-2 text-slate-700">Festivi</td>
                  <td className="py-1.5 px-2" colSpan={conRiposi ? 2 : 1}>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={festivi} disabled={!puoLavoro} onChange={(e) => setFestivi(e.target.checked)} />
                      Lavora anche nei festivi, anche fuori dai suoi giorni</label>
                  </td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="py-1.5 pr-2 text-slate-700">Giorni speciali</td>
                  <td className="py-1.5 px-2" colSpan={conRiposi ? 2 : 1}>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={speciali} disabled={!puoLavoro} onChange={(e) => setSpeciali(e.target.checked)} />
                      Lavora anche negli eventi e nei giorni speciali del negozio, anche fuori dai suoi giorni</label>
                  </td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mt-3">
        <label className="text-xs text-slate-500 sm:col-span-2">Accordo (con chi, perché)
          <input type="text" value={nota} disabled={!puoLavoro} onChange={(e) => setNota(e.target.value)} placeholder="es. accordo con la referente: il martedì porta il figlio a scuola"
            className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 text-sm text-slate-800" />
        </label>
        <label className="text-xs text-slate-500">Valido dal
          <input type="date" value={dal} disabled={!puoLavoro} onChange={(e) => setDal(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 text-sm text-slate-800" />
        </label>
        <label className="text-xs text-slate-500">Valido fino al
          <input type="date" value={al} disabled={!puoLavoro} onChange={(e) => setAl(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 text-sm text-slate-800" />
        </label>
      </div>
      <p className="text-[11px] text-slate-400 mt-0.5">Date vuote: vale sempre.</p>
      {possibili != null && oreSettimanali != null && oreSettimanali > 0 && (
        <div className={`mt-3 rounded-lg px-3 py-2 text-xs ${possibili + 1e-9 < oreSettimanali ? 'bg-red-50 border border-red-200 text-red-800' : 'bg-slate-50 border border-slate-200 text-slate-600'}`}>
          {possibili + 1e-9 < oreSettimanali
            ? <>Con questi accordi può fare al massimo <strong>{fmt(possibili)} ore</strong> a settimana nell'orario del negozio; il contratto ne prevede <strong>{fmt(oreSettimanali)}</strong>. Le ore che mancano non si possono pianificare.</>
            : <>Con questi accordi le {fmt(oreSettimanali)} ore settimanali del contratto si possono pianificare tutte.</>}
        </div>
      )}
      {gl?.disponibile && (
        <div className="mt-2 text-sm">
          <span className="font-medium text-slate-800">Giorno libero fisso: </span>
          {gl.turnazione ? (
            <span className="text-slate-500">in questo negozio i riposi li decide la turnazione, con i riposi scelti qui sopra: il giorno libero fisso non si usa.</span>
          ) : !conRiposi ? (
            <select disabled={!puoRiposi} value={gl.giorno?.giorno ?? ''} onChange={(e) => void cambiaGiornoLibero(e.target.value ? Number(e.target.value) : null)}
              aria-label="Giorno libero fisso" className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-sm text-slate-700">
              <option value="">da scegliere</option>
              {GIORNI_SETTIMANA.map((g) => <option key={g} value={g}>{nomeBreve(g)}</option>)}
            </select>
          ) : gl.giorno ? (
            <span className="text-slate-600">{nomeBreve(gl.giorno.giorno)} <span className="text-slate-400">({gl.giorno.origine === 'manuale' ? 'deciso a mano' : 'scelto dal sistema'})</span></span>
          ) : (
            <span className="text-slate-500">non ancora scelto: lo sceglie il sistema alla prima proposta dei turni.</span>
          )}
        </div>
      )}
      {(puoLavoro || puoRip) && (
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button type="button" disabled={busy || !cambiato} onClick={salva}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50">{busy ? 'Salvo…' : 'Salva'}</button>
          {puoLavoro && (
            <button type="button" disabled={busy || (bozza.giorni.length === 7 && !Object.keys(bozza.fasce).length && !festivi && !speciali)} onClick={tuttoSempre}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Sempre disponibile</button>
          )}
          {cambiato && !busy && <span className="text-xs text-amber-700">modifiche non salvate</span>}
        </div>
      )}
    </div>
  );
}
