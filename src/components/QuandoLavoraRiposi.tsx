// «Quando lavora e giorni liberi» (Patrizio, 01/12/2026: «un solo riquadro», poi «dentro non si
// capisce una sega» e «se clicco su preferito non mi fa scegliere il giorno»): tre blocchi colorati.
//  1. Quando lavora (verde): una riga per giorno, festivi e giorni speciali. Lo cambia solo chi e' HR.
//  2. Giorno libero preferito (nero): caselle da lunedi' a domenica per il giorno che la persona
//     chiede libero (anche sabato e domenica, migration 506: il piano non propone mai riposi nel
//     weekend, la preferenza la vede chi fa i turni) e caselle «mai libera» nei feriali.
//  3. Accordo e validita' (blu), con il controllo delle ore di contratto.
// Un solo «Salva»; accanto si legge cosa si sta per salvare. Lo stesso riquadro sta, persona per
// persona, in Turni → «Persone». I dati non cambiano posto: accordi in employee_availability (li
// cambia solo chi e' HR), giorni liberi in employee_riposi (chi tiene l'organico).

import { useBarraSalva } from './ui/BarraSalva';
import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';
import Blocco from './ui/Blocco';
import { minuti, regoleDaRiga, REGOLE_DEFAULT, NOMI_GIORNO_BREVI, type RegoleTurni } from '../lib/turni';
import { orePossibiliSettimana, testoAccordo, type Accordo, type FasciaOraria } from '../lib/accordiOrario';
import { caricaGiorniLiberi, caricaRiposi, impostaGiornoLibero, salvaRiposi, type GiornoLibero } from '../lib/regoleNuoveDb';
import {
  accordoDa, accordoVuoto, chiaveAccordo, eFeriale, erroreRighe, GIORNI_SETTIMANA, NOMI_BREVI, NOMI_GIORNI, righeDa, stessiRiposi, testoRiposi,
  toccaMai, toccaPreferito, type Lavora, type Liberi, type RigaGiorno, type Righe,
} from '../lib/quandoLavora';

type Props = {
  companyId: string;
  employeeId: string;
  outletId: string | null;
  oreSettimanali: number | null;
  /** chi tiene l'organico: puo' cambiare i giorni liberi (gli accordi solo chi e' HR) */
  puoRiposi: boolean;
  /** dopo un salvataggio (per aggiornare il riassunto dell'elenco in «Persone») */
  onSalvato?: () => void;
  /** il nome della persona, per la barra «Salva» in fondo alla pagina dei Turni */
  nome?: string;
};

const db = supabase as unknown as SupabaseClient;
const fmt = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 1 });
type Salvato = { accordo: Accordo | null } & Liberi;
type GL = { disponibile: boolean; giorno: GiornoLibero | null };

function Seg<T extends string>({ valore, scelte, onScegli, disabled, etichetta }: {
  valore: T; scelte: { v: T; t: string }[]; onScegli: (v: T) => void; disabled: boolean; etichetta: string;
}) {
  return (
    <div className="inline-flex rounded-lg border border-slate-400 overflow-hidden text-xs" role="group" aria-label={etichetta}>
      {scelte.map((s) => (
        <button key={s.v} type="button" disabled={disabled} aria-pressed={valore === s.v} onClick={() => valore !== s.v && onScegli(s.v)}
          className={`px-3 py-1.5 border-l first:border-l-0 border-slate-400 disabled:cursor-not-allowed ${valore === s.v ? 'bg-emerald-600 text-white font-semibold' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
          {s.t}
        </button>
      ))}
    </div>
  );
}

const SCELTE_LAVORA: { v: Lavora; t: string }[] = [
  { v: 'sempre', t: 'Sempre' },
  { v: 'fascia', t: 'Solo in certe ore' },
  { v: 'mai', t: 'Mai' },
];

/** Casella di un giorno: accesa (preferito, nera; mai libera, rosa), spenta, o non scegliibile con il motivo sotto. */
function Casella({ g, acceso, tipo, disabled, motivo, onClick, etichetta }: {
  g: number; acceso: boolean; tipo: 'preferito' | 'mai'; disabled: boolean; motivo?: string; onClick: () => void; etichetta: string;
}) {
  const colore = acceso ? (tipo === 'preferito' ? 'bg-slate-900 border-slate-900 text-white' : 'bg-pink-700 border-pink-700 text-white') : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500';
  return (
    <button type="button" aria-pressed={acceso} aria-label={etichetta} disabled={disabled} onClick={onClick}
      className={`w-[76px] h-[54px] rounded-xl border-2 flex flex-col items-center justify-center text-sm font-semibold disabled:cursor-not-allowed ${colore} ${disabled && !acceso ? 'opacity-40' : ''} ${g >= 6 && tipo === 'preferito' && !acceso ? 'border-dashed' : ''}`}>
      {NOMI_BREVI[g]}
      <span className={`text-[10px] font-medium ${acceso ? 'opacity-80' : 'text-slate-500'}`}>{acceso ? (tipo === 'preferito' ? 'preferito' : 'mai libera') : (motivo ?? ' ')}</span>
    </button>
  );
}

export default function QuandoLavoraRiposi({ companyId, employeeId, outletId, oreSettimanali, puoRiposi, onSalvato, nome }: Props) {
  const { toast } = useToast();
  const [letto, setLetto] = useState<'no' | 'si' | 'errore'>('no');
  const [salvato, setSalvato] = useState<Salvato>({ accordo: null, preferiti: [], mai: [] });
  const [righe, setRighe] = useState<Righe>(() => righeDa(null));
  const [liberi, setLiberi] = useState<Liberi>({ preferiti: [], mai: [] });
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
        const l: Liberi = { preferiti: rp.preferiti.get(employeeId) ?? [], mai: rp.mai.get(employeeId) ?? [] };
        setHa494(a.colonne);
        setConRiposi(rp.disponibile);
        setSalvato({ accordo: acc, ...l });
        setRighe(righeDa(acc));
        setLiberi(l);
        setNota(acc?.nota ?? ''); setDal(acc?.validoDal ?? ''); setAl(acc?.validoAl ?? '');
        setFestivi(!!acc?.festivi); setSpeciali(!!acc?.speciali);
        setEHr(!!hr.data);
        const oo: Record<number, { apre: number; chiude: number } | null> = {};
        for (const y of ((o.data as { giorno: number; chiuso: boolean; apre: string | null; chiude: string | null }[]) ?? [])) {
          oo[y.giorno] = y.chiuso || !y.apre || !y.chiude ? null : { apre: minuti(y.apre), chiude: minuti(y.chiude) };
        }
        setOrario(oo);
        setRegole(regoleDaRiga(r.data as Parameters<typeof regoleDaRiga>[0] | null));
        setGl({ disponibile: gli.disponibile, giorno: gli.mappa.get(employeeId) ?? null });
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
  const vuoto = accordoVuoto(bozza);
  const prima = salvato.accordo ?? accordoDa(righeDa(null), { nota: '', dal: '', al: '', festivi: false, speciali: false });
  const accordoCambiato = chiaveAccordo(bozza) !== chiaveAccordo(prima);
  const liberiCambiati = !stessiRiposi(liberi, salvato);
  const cambiato = accordoCambiato || liberiCambiati;
  const puoLavoro = eHr && letto === 'si';
  const puoRip = puoRiposi && conRiposi && letto === 'si';
  const haOrario = Object.keys(orario).length > 0;
  const possibili = haOrario ? orePossibiliSettimana(vuoto ? null : bozza, orario, regole) : null;

  const imposta = (g: number, v: Partial<RigaGiorno>) => setRighe((r) => ({ ...r, [g]: { ...r[g], ...v } }));

  const salva = async () => {
    const errore = erroreRighe(righe, extra, liberi);
    if (errore) { toast({ type: 'error', message: errore }); return false; }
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
      if (liberiCambiati && puoRip) {
        await salvaRiposi(companyId, employeeId, liberi.preferiti, liberi.mai);
        setSalvato((s) => ({ ...s, preferiti: liberi.preferiti, mai: liberi.mai }));
        fatti.push('giorni liberi');
      }
      toast({ type: 'success', message: fatti.length ? `Salvati ${fatti.join(' e ')}: valgono per i prossimi piani dei turni e le simulazioni.` : 'Niente da salvare.' });
      onSalvato?.();
      return true;
    } catch (e) {
      toast({ type: 'error', message: `${fatti.length ? `Salvati ${fatti.join(' e ')}, il resto no: ` : 'Non salvato: '}${e instanceof Error ? e.message : 'errore'}` });
      return false;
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

  // nella pagina dei Turni un solo «Salva» in fondo allo schermo (Patrizio, 02/12/2026); nella scheda dipendente resta il pulsante
  const { inBarra } = useBarraSalva(`persona-${employeeId}`, letto === 'si' && (puoLavoro || puoRip) && cambiato
    ? { etichetta: nome ?? 'quando lavora e giorni liberi', salva }
    : null);
  if (letto === 'no') return <p className="text-sm text-slate-400">Caricamento…</p>;
  if (letto === 'errore') return <p className="text-sm text-red-700">Giorni di lavoro e giorni liberi non letti: riprova ricaricando la pagina. Finché non si leggono non si possono cambiare.</p>;

  const nomeBreve = (g: number) => NOMI_GIORNO_BREVI[g]?.toLowerCase() ?? String(g);
  const inBreve = vuoto ? 'sempre disponibile' : testoAccordo(bozza);
  const cosaCambia = [accordoCambiato ? `quando lavora: ${inBreve}` : '', liberiCambiati ? testoRiposi(liberi.preferiti, liberi.mai) : ''].filter(Boolean).join(' · ');

  return (
    <div className="space-y-3">
      <Blocco colore="verde" n={1} titolo="Quando lavora" sotto={eHr ? `in breve: ${inBreve}` : `${inBreve} · lo cambia solo chi è HR`}>
        <div className="divide-y divide-slate-200">
          {GIORNI_SETTIMANA.map((g) => {
            const r = righe[g];
            return (
              <div key={g} className="grid grid-cols-[110px_1fr] items-center gap-2 py-1.5 even:bg-slate-50 text-sm">
                <span className="text-slate-800 pl-1">{NOMI_GIORNI[g]}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Seg etichetta={`${NOMI_GIORNI[g]}: lavora`} valore={r.lavora} scelte={SCELTE_LAVORA} disabled={!puoLavoro} onScegli={(v) => imposta(g, { lavora: v })} />
                  {r.lavora === 'fascia' && (
                    <span className="inline-flex items-center gap-1">
                      <input type="time" step={1800} aria-label={`${NOMI_GIORNI[g]} dalle`} value={r.dalle} disabled={!puoLavoro} onChange={(e) => imposta(g, { dalle: e.target.value })}
                        className="px-2 py-1 rounded border border-slate-400 text-sm" />
                      <span className="text-slate-400">–</span>
                      <input type="time" step={1800} aria-label={`${NOMI_GIORNI[g]} alle`} value={r.alle} disabled={!puoLavoro} onChange={(e) => imposta(g, { alle: e.target.value })}
                        className="px-2 py-1 rounded border border-slate-400 text-sm" />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {ha494 && (
            <>
              <label className="grid grid-cols-[110px_1fr] items-center gap-2 py-1.5 text-sm"><span className="pl-1">Festivi</span>
                <span className="flex items-center gap-2"><input type="checkbox" checked={festivi} disabled={!puoLavoro} onChange={(e) => setFestivi(e.target.checked)} />Lavora anche nei festivi, anche fuori dai suoi giorni</span></label>
              <label className="grid grid-cols-[110px_1fr] items-center gap-2 py-1.5 text-sm bg-slate-50"><span className="pl-1">Giorni speciali</span>
                <span className="flex items-center gap-2"><input type="checkbox" checked={speciali} disabled={!puoLavoro} onChange={(e) => setSpeciali(e.target.checked)} />Lavora anche negli eventi e nei giorni speciali del negozio, anche fuori dai suoi giorni</span></label>
            </>
          )}
        </div>
      </Blocco>

      {conRiposi && (
        <Blocco colore="nero" n={2} titolo="Giorno libero preferito" sotto={puoRiposi ? 'clicca il giorno che la persona chiede libero; l’azienda lo rispetta quando può, e se lo chiedono in più persone girano fra loro' : 'lo cambia chi tiene l’organico'}>
          <div className="text-sm font-medium text-slate-800 mb-2">Preferisce essere libera il:</div>
          <div className="flex flex-wrap gap-2">
            {GIORNI_SETTIMANA.map((g) => {
              const nonLavora = righe[g].lavora === 'mai';
              return (
                <Casella key={g} g={g} tipo="preferito" acceso={!nonLavora && liberi.preferiti.includes(g)} disabled={!puoRip || nonLavora}
                  motivo={nonLavora ? 'non lavora' : g >= 6 ? 'weekend' : undefined}
                  etichetta={`Preferisce essere libera il ${NOMI_GIORNI[g].toLowerCase()}`} onClick={() => setLiberi((l) => toccaPreferito(l, g))} />
              );
            })}
          </div>
          <div className="text-sm font-medium text-slate-800 mt-3 mb-2">Non vuole mai essere libera il:</div>
          <div className="flex flex-wrap gap-2">
            {GIORNI_SETTIMANA.map((g) => {
              const nonLavora = righe[g].lavora === 'mai';
              return (
                <Casella key={g} g={g} tipo="mai" acceso={eFeriale(g) && !nonLavora && liberi.mai.includes(g)} disabled={!puoRip || nonLavora || !eFeriale(g)}
                  motivo={nonLavora ? 'non lavora' : !eFeriale(g) ? 'si lavora' : undefined}
                  etichetta={`Non vuole mai essere libera il ${NOMI_GIORNI[g].toLowerCase()}`} onClick={() => setLiberi((l) => toccaMai(l, g))} />
              );
            })}
          </div>
          <div className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm">
            Scelta di adesso: <strong>{testoRiposi(liberi.preferiti.filter((g) => righe[g].lavora !== 'mai'), liberi.mai.filter((g) => righe[g].lavora !== 'mai'))}</strong>.
            {' '}Nessun giorno scelto = lo decide l’azienda.
            {liberi.preferiti.some((g) => g >= 6) && <span className="block text-xs text-slate-600 mt-1">Sabato e domenica: il piano non propone mai un riposo nel weekend; la preferenza resta scritta e la vede chi fa i turni.</span>}
          </div>
        </Blocco>
      )}

      <Blocco colore="blu" n={conRiposi ? 3 : 2} titolo="Accordo e validità">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <label className="text-xs text-slate-600 sm:col-span-2">Accordo (con chi, perché)
            <input type="text" value={nota} disabled={!puoLavoro} onChange={(e) => setNota(e.target.value)} placeholder="es. accordo con la referente: il martedì porta il figlio a scuola"
              className="mt-0.5 w-full px-2 py-1.5 rounded border border-slate-400 text-sm text-slate-800" />
          </label>
          <label className="text-xs text-slate-600">Valido dal
            <input type="date" value={dal} disabled={!puoLavoro} onChange={(e) => setDal(e.target.value)} className="mt-0.5 w-full px-2 py-1.5 rounded border border-slate-400 text-sm text-slate-800" />
          </label>
          <label className="text-xs text-slate-600">Valido fino al
            <input type="date" value={al} disabled={!puoLavoro} onChange={(e) => setAl(e.target.value)} className="mt-0.5 w-full px-2 py-1.5 rounded border border-slate-400 text-sm text-slate-800" />
          </label>
        </div>
        <p className="text-[11px] text-slate-500 mt-0.5">Date vuote: vale sempre.</p>
        {possibili != null && oreSettimanali != null && oreSettimanali > 0 && (
          <div className={`mt-3 rounded-lg px-3 py-2 text-sm ${possibili + 1e-9 < oreSettimanali ? 'bg-red-50 border border-red-300 text-red-800' : 'bg-emerald-50 border border-emerald-300 text-emerald-900'}`}>
            {possibili + 1e-9 < oreSettimanali
              ? <>Con questi accordi può fare al massimo <strong>{fmt(possibili)} ore</strong> a settimana nell'orario del negozio; il contratto ne prevede <strong>{fmt(oreSettimanali)}</strong>. Le ore che mancano non si possono pianificare.</>
              : <>✓ Con questi accordi le {fmt(oreSettimanali)} ore settimanali del contratto si possono pianificare tutte.</>}
          </div>
        )}
        {/* il vecchio selettore del giorno libero resta solo dove la tabella delle preferenze manca */}
        {gl?.disponibile && !conRiposi && (
          <div className="mt-2 text-sm">
            <span className="font-medium text-slate-800">Giorno libero preferito: </span>
            <select disabled={!puoRiposi} value={gl.giorno?.origine === 'manuale' ? gl.giorno.giorno : ''} onChange={(e) => void cambiaGiornoLibero(e.target.value ? Number(e.target.value) : null)}
              aria-label="Giorno libero preferito" className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-sm text-slate-700">
              <option value="">lo decide l’azienda</option>
              {GIORNI_SETTIMANA.map((g) => <option key={g} value={g}>{nomeBreve(g)}</option>)}
            </select>
          </div>
        )}
      </Blocco>

      {(puoLavoro || puoRip) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5">
          {!inBarra && <button type="button" disabled={busy || !cambiato} onClick={salva}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">{busy ? 'Salvo…' : 'Salva'}</button>}
          {puoLavoro && (
            <button type="button" disabled={busy || (bozza.giorni.length === 7 && !Object.keys(bozza.fasce).length && !festivi && !speciali)} onClick={tuttoSempre}
              className="px-3 py-2 rounded-lg border border-slate-400 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50">Sempre disponibile</button>
          )}
          {cambiato && !busy && <span className="text-sm text-amber-700 font-medium">● da salvare: {cosaCambia}{inBarra ? ' (con «Salva» in fondo alla pagina)' : ''}</span>}
        </div>
      )}
    </div>
  );
}
