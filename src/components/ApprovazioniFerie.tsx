// Approvazione delle richieste di ferie, e chi le approva.
//
// Fase 3 del piano ferie. Due cose in una pagina:
//   1. le richieste in attesa, da decidere anche solo in parte: si
//      tolgono i giorni che non si concedono e si scrive il perche';
//   2. l'elenco dei referenti, perche' chi decide non e' un ruolo. Sui
//      dati veri di New Zago, dei tre referenti nominati uno e' contabile,
//      una e' viewer (sola lettura) e uno non ha nemmeno un account: senza
//      un elenco, due su tre resterebbero fuori.
//
// La decisione passa dalla funzione leave_decidi: tocca i giorni, la
// richiesta e la traccia tutti insieme, e controlla i permessi in un posto
// solo. Il rifiuto, anche di un giorno solo, vuole sempre un motivo.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, XCircle, Clock, AlertTriangle, UserPlus, Trash2, Mail,
  ShieldCheck, ChevronDown, ChevronRight, History, CalendarClock,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';
import { useAuth } from '../hooks/useAuth';
import { aggiungiHr, caricaHr, togliHr } from '../lib/regoleNuoveDb';
import {
  ETICHETTE_VOCE_BREVI, formattaOre, formattaData, formattaDataLunga,
  totaliPerVoce, type VoceFerie, type GiornoRichiesto,
} from '../lib/ferieRichiesta';
import SovrapposizioniOutlet from './SovrapposizioniOutlet';
import { eventiDelNegozio, eventiDelGiorno, type EventoNegozio } from '../lib/turni';

type Props = { companyId?: string; userId?: string | null };

type GiornoConId = GiornoRichiesto & { id: string; stato: string };

type Richiesta = {
  id: string;
  employee_id: string;
  stato: string;
  titolo: string | null;
  note_dipendente: string | null;
  motivazione: string | null;
  outlet_code: string | null;
  origine: string;
  inviata_il: string | null;
  decisa_il: string | null;
  decisa_da_nome: string | null;
  created_at: string;
  /** migration 407: chiesta in un giorno in cui di norma non si chiede, e perché */
  eccezione?: boolean | null;
  eccezione_motivo?: string | null;
  dipendente: string;
  /** Il punto vendita della persona, dall'anagrafica: serve a mostrare chi
   *  altro e' via negli stessi giorni. outlet_code sulla richiesta e' solo
   *  un'etichetta scritta al momento dell'invio. */
  outlet_id: string | null;
  outlet_nome: string | null;
  giorni: GiornoConId[];
};

type Referente = {
  id: string;
  user_id: string | null;
  email: string | null;
  nome: string;
  outlet_code: string | null;
  attivo: boolean;
};

type Utente = { id: string; nome: string; email: string | null; ruolo: string };

const ETICHETTE_STATO: Record<string, string> = {
  inviata: 'In attesa di risposta',
  approvata: 'Approvata',
  approvata_parziale: 'Approvata in parte',
  respinta: 'Respinta',
  ritirata: 'Ritirata',
  chiusa: 'Chiusa',
  bozza: 'Bozza',
};

const COLORE_STATO: Record<string, string> = {
  inviata: 'bg-amber-100 text-amber-700',
  approvata: 'bg-emerald-100 text-emerald-700',
  approvata_parziale: 'bg-emerald-50 text-emerald-700',
  respinta: 'bg-rose-100 text-rose-700',
  ritirata: 'bg-slate-100 text-slate-500',
  chiusa: 'bg-blue-100 text-blue-700',
  bozza: 'bg-slate-100 text-slate-600',
};

const VOCI_ORDINE: VoceFerie[] = ['F01', 'F02', 'F03'];

const periodo = (giorni: { data: string }[]): string => {
  if (!giorni.length) return 'senza giorni';
  const d = giorni.map((g) => g.data).sort();
  return d.length === 1 ? formattaData(d[0]) : `dal ${formattaData(d[0])} al ${formattaData(d[d.length - 1])}`;
};

export default function ApprovazioniFerie({ companyId, userId }: Props) {
  const { toast } = useToast();
  const { profile } = useAuth();
  // Chi decide ferie e permessi lo sceglie solo il Super Advisor (CLAUDE.md, punto 11)
  const superAdvisor = String(profile?.role ?? '') === 'super_advisor';
  const [hr, setHr] = useState<string[]>([]);

  const [richieste, setRichieste] = useState<Richiesta[]>([]);
  const [referenti, setReferenti] = useState<Referente[]>([]);
  const [utenti, setUtenti] = useState<Utente[]>([]);
  const [outlet, setOutlet] = useState<string[]>([]);
  const [caricamento, setCaricamento] = useState(true);
  const [salvataggio, setSalvataggio] = useState(false);

  // Per ogni richiesta aperta: quali giorni restano concessi e il motivo.
  const [aperta, setAperta] = useState<string | null>(null);
  const [concessi, setConcessi] = useState<Set<string>>(new Set());
  const [motivo, setMotivo] = useState('');
  // Altre date da proporre al posto di quelle chieste (controproposta).
  const [proposta, setProposta] = useState<Record<string, string> | null>(null);
  const [motivoProposta, setMotivoProposta] = useState('');
  const [vediDecise, setVediDecise] = useState(false);

  // Nuovo referente
  const [nuovoTipo, setNuovoTipo] = useState<'utente' | 'email'>('utente');
  const [nuovoUtente, setNuovoUtente] = useState('');
  const [nuovoNome, setNuovoNome] = useState('');
  const [nuovaEmail, setNuovaEmail] = useState('');
  const [nuovoOutlet, setNuovoOutlet] = useState('');

  // Eventi con «niente ferie» (Black Friday, feste, saldi): un giorno chiesto
  // dentro un evento si segnala a chi decide.
  const [eventiSenzaFerie, setEventiSenzaFerie] = useState<Pick<EventoNegozio, 'nome' | 'data_dal' | 'data_al' | 'outlet_ids'>[]>([]);

  const carica = useCallback(async () => {
    if (!companyId) return;
    setCaricamento(true);
    try {
      const ev = await supabase.from('outlet_events').select('nome, data_dal, data_al, outlet_ids')
        .eq('company_id', companyId).eq('blocca_ferie', true);
      setEventiSenzaFerie((ev.data as Pick<EventoNegozio, 'nome' | 'data_dal' | 'data_al' | 'outlet_ids'>[]) ?? []);
      const COLONNE = 'id, employee_id, stato, titolo, note_dipendente, motivazione, outlet_code, origine, inviata_il, decisa_il, decisa_da_nome, created_at';
      const leggiRichieste = (colonne: string) => supabase.from('leave_requests').select(colonne)
        .eq('company_id', companyId).neq('stato', 'bozza').order('inviata_il', { ascending: false, nullsFirst: false });
      const [req, days, emp, appr, prof, out] = await Promise.all([
        // Le colonne della 407 (eccezione) non ci sono su tutti i siti: dove mancano si legge come prima
        leggiRichieste(`${COLONNE}, eccezione, eccezione_motivo`).then((r) => (r.error ? leggiRichieste(COLONNE) : r)),
        supabase.from('leave_request_days')
          .select('id, request_id, data, voce, tipo, ore, nota, stato')
          .eq('company_id', companyId),
        supabase.from('employees').select('id, nome, cognome, first_name, last_name, outlet_id').eq('company_id', companyId),
        supabase.from('leave_approvers').select('id, user_id, email, nome, outlet_code, attivo')
          .eq('company_id', companyId).order('nome'),
        supabase.from('user_profiles').select('id, first_name, last_name, email, role')
          .eq('company_id', companyId).eq('is_active', true),
        supabase.from('outlets').select('id, name').eq('company_id', companyId).eq('is_active', true).order('name'),
      ]);

      const nomiOutlet = new Map<string, string>();
      for (const o of (out.data as { id: string; name: string }[]) ?? []) {
        nomiOutlet.set(String(o.id), o.name);
      }

      const nomi = new Map<string, string>();
      const outletDi = new Map<string, string | null>();
      for (const e of (emp.data as Record<string, unknown>[]) ?? []) {
        const cognome = (e.cognome as string) ?? (e.last_name as string) ?? '';
        const nome = (e.nome as string) ?? (e.first_name as string) ?? '';
        nomi.set(String(e.id), `${cognome} ${nome}`.trim());
        outletDi.set(String(e.id), (e.outlet_id as string) ?? null);
      }

      const perRichiesta = new Map<string, GiornoConId[]>();
      for (const g of (days.data as (GiornoConId & { request_id: string })[]) ?? []) {
        if (!perRichiesta.has(g.request_id)) perRichiesta.set(g.request_id, []);
        perRichiesta.get(g.request_id)!.push({ ...g, ore: Number(g.ore) });
      }

      setRichieste(((req.data as unknown as Omit<Richiesta, 'giorni' | 'dipendente' | 'outlet_id' | 'outlet_nome'>[]) ?? []).map((r) => {
        const outletId = outletDi.get(r.employee_id) ?? null;
        return {
          ...r,
          dipendente: nomi.get(r.employee_id) ?? 'Persona non trovata',
          outlet_id: outletId,
          outlet_nome: outletId ? nomiOutlet.get(outletId) ?? null : null,
          giorni: (perRichiesta.get(r.id) ?? []).sort((a, b) => a.data.localeCompare(b.data)),
        };
      }));

      setReferenti((appr.data as Referente[]) ?? []);
      setHr((await caricaHr(companyId)).utenti);
      // Nella scelta del referente solo chi può decidere le ferie: niente account
      // del telefono di negozio (operatore_cassa), niente dipendenti dell'app,
      // niente account di prova (indirizzi .local: dipendente demo, utente della CI).
      setUtenti(((prof.data as Record<string, unknown>[]) ?? [])
        .filter((p) => !['dipendente', 'operatore_cassa'].includes(String(p.role ?? ''))
          && !String(p.email ?? '').toLowerCase().endsWith('.local'))
        .map((p) => ({
        id: String(p.id),
        nome: `${(p.first_name as string) ?? ''} ${(p.last_name as string) ?? ''}`.trim() || String(p.email ?? ''),
        email: (p.email as string) ?? null,
        ruolo: String(p.role ?? ''),
      })).sort((a, b) => a.nome.localeCompare(b.nome, 'it')));
      setOutlet(((out.data as { id: string; name: string }[]) ?? []).map((o) => o.name));
    } finally {
      setCaricamento(false);
    }
  }, [companyId]);

  useEffect(() => { void carica(); }, [carica]);

  const inAttesa = useMemo(() => richieste.filter((r) => r.stato === 'inviata'), [richieste]);
  const decise = useMemo(
    () => richieste.filter((r) => r.stato !== 'inviata').slice(0, 20),
    [richieste],
  );

  function apri(r: Richiesta) {
    if (aperta === r.id) { setAperta(null); return; }
    setAperta(r.id);
    // Si parte da tutto concesso: chi decide toglie quello che non va.
    setConcessi(new Set(r.giorni.map((g) => g.id)));
    setMotivo('');
    setProposta(null);
    setMotivoProposta('');
  }

  // Chi decide propone altre date: la richiesta si chiude respinta con il
  // motivo, e la proposta aspetta la risposta della persona (Richieste).
  async function controproponi(r: Richiesta) {
    if (!proposta) return;
    const giorni = r.giorni.map((g) => ({ data: proposta[g.id] || '', voce: g.voce, tipo: g.tipo, ore: g.ore }));
    if (giorni.some((g) => !g.data)) { toast({ type: 'warning', message: 'Indica una data per ogni giorno.' }); return; }
    if (giorni.every((g, i) => g.data === r.giorni[i].data)) { toast({ type: 'warning', message: 'Le date proposte sono le stesse chieste.' }); return; }
    if (!motivoProposta.trim()) { toast({ type: 'warning', message: 'Scrivi il motivo: chi riceve la proposta deve capire perché.' }); return; }
    const evNegozio = eventiDelNegozio(eventiSenzaFerie, r.outlet_id);
    const inEvento = giorni.filter((g) => eventiDelGiorno(evNegozio, g.data).length);
    if (inEvento.length) { toast({ type: 'error', message: `Il ${formattaDataLunga(inEvento[0].data)} cade in un evento del negozio: niente ferie né permessi.` }); return; }
    setSalvataggio(true);
    try {
      const { error } = await supabase.rpc('leave_controproponi', { p_request_id: r.id, p_giorni: giorni, p_motivo: motivoProposta.trim() });
      if (error) throw error;
      try { await supabase.functions.invoke('leave-notify', { body: { request_id: r.id, momento: 'decisione' } }); } catch { /* la mail e' un di piu' */ }
      toast({ type: 'success', message: `Proposte altre date a ${r.dipendente}: aspetta la sua risposta in «Richieste».` });
      setAperta(null);
      await carica();
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Proposta non salvata.' });
    } finally {
      setSalvataggio(false);
    }
  }

  function alterna(id: string) {
    setConcessi((prec) => {
      const s = new Set(prec);
      if (s.has(id)) s.delete(id); else s.add(id);
      return s;
    });
  }

  async function decidi(r: Richiesta, giorni: string[], testo: string) {
    if (giorni.length < r.giorni.length && !testo.trim()) {
      toast({ type: 'warning', message: 'Scrivi il motivo: chi riceve la risposta deve sapere perché.' });
      return;
    }
    setSalvataggio(true);
    try {
      const { data, error } = await supabase.rpc('leave_decidi', {
        p_request_id: r.id,
        p_giorni_approvati: giorni,
        p_motivazione: testo.trim() || undefined,
      });
      if (error) throw error;
      const esito = String(data);
      // Stesso discorso della richiesta: l'avviso per mail e' un di piu'.
      let mail: string | null = null;
      try {
        const { data: m } = await supabase.functions.invoke('leave-notify', {
          body: { request_id: r.id, momento: 'decisione' },
        });
        mail = (m as { data?: { mail?: string } } | null)?.data?.mail ?? null;
      } catch {
        mail = 'failed';
      }

      toast({
        type: esito === 'respinta' ? 'info' : 'success',
        message: (esito === 'approvata'
          ? `Approvate tutte le ${r.giorni.length} giornate di ${r.dipendente}.`
          : esito === 'respinta'
            ? `Richiesta di ${r.dipendente} respinta.`
            : `Concessi ${giorni.length} giorni su ${r.giorni.length} a ${r.dipendente}.`)
          + (mail === 'sent' ? ' Avviso mandato per mail.' : ''),
      });
      setAperta(null);
      await carica();
    } catch (e) {
      toast({ type: 'error', message: (e as Error).message });
    } finally {
      setSalvataggio(false);
    }
  }

  // Un solo elenco di chi decide (Patrizio, 03/12/2026, priorità 3 della revisione delle pagine). Prima
  // c'erano «Chi approva le ferie» qui (leave_approvers) e «Chi è HR» in Turni → Ferie del negozio
  // (leave_hr): appena l'elenco HR aveva qualcuno decideva solo chi era lì, e Denise, che era solo nel
  // primo, riceveva le mail ma non poteva decidere. Ora una riga per persona: «Decide» è l'elenco HR,
  // «Riceve la mail» sono i referenti attivi. Lo cambia solo il Super Advisor.
  const RUOLI_SENZA_DECISIONE = ['dipendente', 'operatore_cassa', 'responsabile'];
  type RigaChi = { chiave: string; nome: string; email: string | null; userId: string | null; ruolo: string; decide: boolean; mail: Referente | null };
  const righeChi: RigaChi[] = useMemo(() => {
    const out: RigaChi[] = [];
    const visti = new Set<string>();
    for (const r of referenti) {
      const u = r.user_id ? utenti.find((x) => x.id === r.user_id) : undefined;
      if (r.user_id) { if (visti.has(r.user_id)) continue; visti.add(r.user_id); }
      out.push({ chiave: r.user_id ?? `m:${r.id}`, nome: u?.nome ?? r.nome, email: r.email, userId: r.user_id, ruolo: u?.ruolo ?? '', decide: !!r.user_id && hr.includes(r.user_id), mail: r });
    }
    for (const id of hr) {
      if (visti.has(id)) continue;
      const u = utenti.find((x) => x.id === id);
      out.push({ chiave: id, nome: u?.nome ?? 'Utente non più attivo', email: u?.email ?? null, userId: id, ruolo: u?.ruolo ?? '', decide: true, mail: null });
    }
    return out.sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  }, [referenti, utenti, hr]);
  const puoDecidere = (r: { userId: string | null; ruolo: string }) => !!r.userId && !RUOLI_SENZA_DECISIONE.includes(r.ruolo);

  async function cambiaDecide(r: RigaChi) {
    if (!companyId || !r.userId) return;
    const err = r.decide ? await togliHr(companyId, r.userId) : await aggiungiHr(companyId, r.userId);
    if (err) { toast({ type: 'error', message: err.includes('row-level security') ? 'Chi decide lo sceglie solo il Super Advisor.' : err }); return; }
    toast({ type: 'success', message: r.decide ? `${r.nome} non decide più ferie e permessi.` : `${r.nome} decide ferie e permessi.` });
    await carica();
  }

  async function cambiaMail(r: RigaChi) {
    if (!companyId) return;
    const { error } = r.mail
      ? await supabase.from('leave_approvers').update({ attivo: !r.mail.attivo }).eq('id', r.mail.id)
      : await supabase.from('leave_approvers').insert({ company_id: companyId, user_id: r.userId, email: r.email, nome: r.nome, outlet_code: null, created_by: userId ?? null });
    if (error) { toast({ type: 'error', message: error.message }); return; }
    const ora = r.mail ? !r.mail.attivo : true;
    toast({ type: 'success', message: ora ? `${r.nome} riceve le mail delle richieste.` : `${r.nome} non riceve più le mail.` });
    await carica();
  }

  async function aggiungiReferente() {
    if (!companyId) return;
    const u = nuovoTipo === 'utente' ? utenti.find((x) => x.id === nuovoUtente) : undefined;
    const riga = nuovoTipo === 'utente'
      ? (u ? { user_id: u.id, email: u.email, nome: u.nome } : null)
      : (nuovoNome.trim() && nuovaEmail.trim()
          ? { user_id: null, email: nuovaEmail.trim(), nome: nuovoNome.trim() }
          : null);

    if (!riga) {
      toast({ type: 'warning', message: 'Scegli una persona, oppure scrivi nome e indirizzo.' });
      return;
    }

    // una persona del gestionale entra con «decide» e «riceve la mail»; un indirizzo solo con la mail
    if (u && puoDecidere({ userId: u.id, ruolo: u.ruolo }) && !hr.includes(u.id)) {
      const err = await aggiungiHr(companyId, u.id);
      if (err) { toast({ type: 'error', message: err.includes('row-level security') ? 'Chi decide lo sceglie solo il Super Advisor.' : err }); return; }
    }
    const gia = u ? referenti.find((r) => r.user_id === u.id) : undefined;
    const { error } = gia
      ? (gia.attivo ? { error: null } : await supabase.from('leave_approvers').update({ attivo: true }).eq('id', gia.id))
      : await supabase.from('leave_approvers').insert({ company_id: companyId, ...riga, outlet_code: nuovoOutlet || null, created_by: userId ?? null });
    if (error) {
      toast({ type: 'error', message: error.message.includes('duplicate') ? 'Questa persona è già nell’elenco.' : error.message });
      await carica();
      return;
    }
    toast({ type: 'success', message: `${riga.nome} è nell’elenco.` });
    setNuovoUtente(''); setNuovoNome(''); setNuovaEmail(''); setNuovoOutlet('');
    await carica();
  }

  if (!companyId) return null;

  return (
    <div className="space-y-5">
      {/* In attesa */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
        <div className="flex items-start gap-3 mb-4">
          <Clock className="text-amber-500 shrink-0 mt-0.5" size={20} />
          <div>
            <h3 className="font-semibold text-slate-800">
              {inAttesa.length === 0 ? 'Nessuna richiesta in attesa'
                : inAttesa.length === 1 ? 'Una richiesta in attesa'
                  : `${inAttesa.length} richieste in attesa`}
            </h3>
            <p className="text-sm text-slate-600 mt-1">
              Si parte da tutto concesso: togli i giorni che non si possono dare e scrivi il perché.
              Chi riceve la risposta deve capirla senza telefonare.
            </p>
          </div>
        </div>

        {caricamento && <div className="text-sm text-slate-400">Carico…</div>}

        <div className="space-y-2">
          {inAttesa.map((r) => {
            const apertaQui = aperta === r.id;
            const t = totaliPerVoce(r.giorni);
            const tolti = r.giorni.length - concessi.size;
            return (
              <div key={r.id} className="border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => apri(r)}
                  className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left hover:bg-slate-50"
                >
                  {apertaQui ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
                  <span className="font-medium text-slate-800">{r.dipendente}</span>
                  {r.outlet_code && <span className="text-xs text-slate-500">{r.outlet_code}</span>}
                  <span className="text-sm text-slate-600">{r.titolo || periodo(r.giorni)}</span>
                  <span className="text-xs text-slate-400">
                    {r.giorni.length} {r.giorni.length === 1 ? 'giorno' : 'giorni'}
                    {VOCI_ORDINE.filter((v) => t[v]).map((v) => ` · ${ETICHETTE_VOCE_BREVI[v]} ${formattaOre(t[v])}`).join('')}
                  </span>
                  {r.eccezione && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">eccezione</span>}
                </button>

                {apertaQui && (
                  <div className="border-t border-slate-100 p-3 space-y-3">
                    {r.eccezione && (
                      <p className="text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2">
                        <span className="font-semibold">Chiesta come eccezione.</span>{r.eccezione_motivo ? ` ${r.eccezione_motivo}` : ''}
                      </p>
                    )}
                    {r.note_dipendente && (
                      <p className="text-sm text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                        Nota di chi ha chiesto: {r.note_dipendente}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {r.giorni.map((g) => {
                        const ok = concessi.has(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => alterna(g.id)}
                            className={`inline-flex items-center gap-1.5 text-xs rounded-lg border px-2.5 py-1.5 ${
                              ok ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                 : 'bg-rose-50 border-rose-200 text-rose-700 line-through'
                            }`}
                          >
                            {ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                            {formattaDataLunga(g.data)} · {ETICHETTE_VOCE_BREVI[g.voce]} · {formattaOre(g.ore)}
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-xs text-slate-500">
                      Un clic su un giorno lo toglie o lo rimette. In verde quelli concessi.
                    </p>

                    {(() => {
                      const evNegozio = eventiDelNegozio(eventiSenzaFerie, r.outlet_id);
                      const dentro = r.giorni.filter((g) => eventiDelGiorno(evNegozio, g.data).length);
                      if (!dentro.length) return null;
                      const nomi = [...new Set(dentro.flatMap((g) => eventiDelGiorno(evNegozio, g.data).map((e) => e.nome)))].join(', ');
                      return (
                        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                          {dentro.length === 1 ? 'Un giorno cade' : `${dentro.length} giorni cadono`} in {nomi}: nel negozio serve tutto il personale, niente ferie né permessi ({dentro.map((g) => formattaDataLunga(g.data)).join(', ')}).
                        </p>
                      );
                    })()}

                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
                      <SovrapposizioniOutlet
                        companyId={companyId ?? null}
                        outletId={r.outlet_id}
                        outletNome={r.outlet_nome ?? r.outlet_code}
                        escludiEmployeeId={r.employee_id}
                        giorni={r.giorni.map((g) => g.data)}
                        compatto
                      />
                    </div>

                    {tolti > 0 && (
                      <div>
                        <label className="text-sm text-slate-600">
                          Perché {tolti === r.giorni.length ? 'non si può' : `${tolti === 1 ? 'quel giorno non si può' : `quei ${tolti} giorni non si possono`}`}
                          <textarea
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            rows={2}
                            placeholder="Es. in quei giorni il punto vendita resta scoperto."
                            className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                          />
                        </label>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={salvataggio}
                        onClick={() => void decidi(r, [...concessi], motivo)}
                        className="inline-flex items-center gap-2 bg-blue-600 text-white text-sm rounded-lg px-4 py-2 hover:bg-blue-700 disabled:opacity-50"
                      >
                        <CheckCircle2 size={15} />
                        {tolti === 0 ? 'Approva tutto' : tolti === r.giorni.length ? 'Respingi tutto' : `Concedi ${concessi.size} su ${r.giorni.length}`}
                      </button>
                      <button
                        type="button"
                        disabled={salvataggio}
                        onClick={() => { setConcessi(new Set()); }}
                        className="inline-flex items-center gap-2 border border-slate-300 text-slate-700 text-sm rounded-lg px-4 py-2 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <XCircle size={15} /> Togli tutti i giorni
                      </button>
                      <button
                        type="button"
                        onClick={() => setConcessi(new Set(r.giorni.map((g) => g.id)))}
                        className="text-sm text-slate-500 hover:text-slate-800 px-2"
                      >
                        Rimetti tutto
                      </button>
                      {r.stato === 'inviata' && !proposta && (
                        <button
                          type="button"
                          onClick={() => setProposta(Object.fromEntries(r.giorni.map((g) => [g.id, g.data])))}
                          className="inline-flex items-center gap-2 border border-amber-300 text-amber-800 text-sm rounded-lg px-4 py-2 hover:bg-amber-50"
                        >
                          <CalendarClock size={15} /> Proponi altre date
                        </button>
                      )}
                    </div>

                    {proposta && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
                        <p className="text-sm font-medium text-amber-900">Altre date da proporre, una per ogni giorno chiesto</p>
                        <div className="flex flex-wrap gap-2">
                          {r.giorni.map((g) => (
                            <label key={g.id} className="text-xs text-slate-600">
                              al posto del {formattaDataLunga(g.data)} ({ETICHETTE_VOCE_BREVI[g.voce]}, {formattaOre(g.ore)})<br />
                              <input type="date" value={proposta[g.id] ?? ''} onChange={(e) => setProposta((p) => ({ ...(p ?? {}), [g.id]: e.target.value }))}
                                className="mt-1 border border-slate-300 rounded-lg px-2 py-1.5 text-sm" />
                            </label>
                          ))}
                        </div>
                        <label className="block text-sm text-slate-600">
                          Perché queste date
                          <textarea value={motivoProposta} onChange={(e) => setMotivoProposta(e.target.value)} rows={2}
                            placeholder="Es. quella settimana il negozio è scoperto, la successiva no."
                            className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                        </label>
                        <div className="flex gap-2">
                          <button type="button" disabled={salvataggio} onClick={() => void controproponi(r)}
                            className="inline-flex items-center gap-2 bg-amber-600 text-white text-sm rounded-lg px-4 py-2 hover:bg-amber-700 disabled:opacity-50">
                            <CalendarClock size={15} /> Manda la proposta
                          </button>
                          <button type="button" onClick={() => setProposta(null)} className="text-sm text-slate-500 hover:text-slate-800 px-2">Annulla</button>
                        </div>
                        <p className="text-xs text-slate-500">La richiesta si chiude come respinta, con il motivo e le date proposte. Se la persona accetta, le nuove date risultano già approvate.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!caricamento && inAttesa.length === 0 && (
          <p className="text-sm text-slate-500">
            Le richieste compaiono qui appena vengono registrate nella scheda «Richieste».
          </p>
        )}
      </div>

      {/* Già decise */}
      {decise.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <button
            type="button"
            onClick={() => setVediDecise((v) => !v)}
            className="flex items-center gap-2 text-sm font-medium text-slate-700"
          >
            <History size={16} className="text-slate-400" />
            Richieste già decise ({decise.length})
            {vediDecise ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>

          {vediDecise && (
            <div className="mt-3 space-y-2">
              {decise.map((r) => {
                const ok = r.giorni.filter((g) => g.stato === 'approvato').length;
                return (
                  <div key={r.id} className="border border-slate-200 rounded-lg p-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${COLORE_STATO[r.stato] ?? 'bg-slate-100 text-slate-600'}`}>
                        {ETICHETTE_STATO[r.stato] ?? r.stato}
                      </span>
                      <span className="font-medium text-slate-800">{r.dipendente}</span>
                      <span className="text-sm text-slate-600">{r.titolo || periodo(r.giorni)}</span>
                      <span className="text-xs text-slate-400">
                        {ok} {ok === 1 ? 'giorno concesso' : 'giorni concessi'} su {r.giorni.length}
                      </span>
                      {r.decisa_da_nome && (
                        <span className="text-xs text-slate-400">
                          deciso da {r.decisa_da_nome}
                          {r.decisa_il ? ` il ${formattaData(r.decisa_il.slice(0, 10))}` : ''}
                        </span>
                      )}
                    </div>
                    {r.motivazione && (
                      <p className="mt-1.5 text-sm text-slate-600">Motivo: {r.motivazione}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Chi decide: un solo elenco */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="text-slate-400 shrink-0 mt-0.5" size={20} />
          <div className="min-w-0 flex-1">
            <h4 className="font-medium text-slate-800">Chi decide ferie e permessi</h4>
            <p className="text-sm text-slate-600 mt-1">
              Un solo elenco per tutta l’azienda. «Decide» vuol dire che può approvare e respingere le richieste
              di tutti i negozi, qualunque sia il suo profilo; «Riceve la mail» che gli arriva l’avviso di ogni
              richiesta. Si può aggiungere anche solo un indirizzo, che riceve la mail ma non decide. Il Super
              Advisor decide sempre; in ogni negozio, in Turni → Ferie del negozio, si sceglie se approva la
              responsabile, l’HR di questo elenco o una delle due. {superAdvisor ? '' : 'L’elenco lo cambia solo il Super Advisor.'}
            </p>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <th className="py-1.5 pr-2 font-semibold">Persona</th>
                    <th className="py-1.5 px-2 font-semibold">Decide</th>
                    <th className="py-1.5 pl-2 font-semibold">Riceve la mail</th>
                  </tr>
                </thead>
                <tbody>
                  {righeChi.length === 0 && (
                    <tr><td colSpan={3} className="py-2 text-slate-500">Nessuno in elenco: decide il Super Advisor.</td></tr>
                  )}
                  {righeChi.map((r) => {
                    const mailAttiva = !!r.mail?.attivo;
                    return (
                      <tr key={r.chiave} className="border-b border-slate-100">
                        <td className="py-2 pr-2">
                          <span className="font-medium text-slate-800">{r.nome}</span>
                          {r.email && <span className="block text-xs text-slate-500">{r.email}</span>}
                          {r.mail?.outlet_code && <span className="block text-xs text-slate-400">mail solo per {r.mail.outlet_code}</span>}
                        </td>
                        <td className="py-2 px-2">
                          {r.ruolo === 'super_advisor'
                            ? <span className="text-xs text-emerald-700 bg-emerald-50 rounded px-1.5 py-0.5">sempre</span>
                            : !puoDecidere(r)
                              ? <span className="text-xs text-slate-500 bg-slate-100 rounded px-1.5 py-0.5 inline-flex items-center gap-1">{r.userId ? 'non con questo profilo' : <><Mail size={11} /> solo indirizzo</>}</span>
                              : <button type="button" disabled={!superAdvisor} onClick={() => void cambiaDecide(r)}
                                  aria-label={`${r.nome}: decide ferie e permessi`}
                                  className={`text-xs font-semibold rounded-full px-2.5 py-1 border ${r.decide ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-white border-slate-300 text-slate-500'} disabled:cursor-default`}>
                                  {r.decide ? 'sì' : 'no'}
                                </button>}
                        </td>
                        <td className="py-2 pl-2">
                          <button type="button" disabled={!superAdvisor || (!r.email && !r.mail)} onClick={() => void cambiaMail(r)}
                            aria-label={`${r.nome}: riceve la mail`}
                            className={`text-xs font-semibold rounded-full px-2.5 py-1 border ${mailAttiva ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-white border-slate-300 text-slate-500'} disabled:cursor-default`}>
                            {mailAttiva ? 'sì' : 'no'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {superAdvisor && (
            <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 p-0.5 w-fit">
                {([['utente', 'Una persona del gestionale'], ['email', 'Solo un indirizzo']] as const).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setNuovoTipo(k)}
                    className={`text-sm px-3 py-1.5 rounded-md ${nuovoTipo === k ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-end gap-2">
                {nuovoTipo === 'utente' ? (
                  <label className="text-sm">
                    <span className="text-slate-600">Persona</span>
                    <select
                      value={nuovoUtente}
                      onChange={(e) => setNuovoUtente(e.target.value)}
                      className="mt-1 block border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white min-w-[220px]"
                    >
                      <option value="">Scegli…</option>
                      {utenti.map((u) => (
                        <option key={u.id} value={u.id}>{u.nome}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <>
                    <label className="text-sm">
                      <span className="text-slate-600">Nome</span>
                      <input
                        value={nuovoNome}
                        onChange={(e) => setNuovoNome(e.target.value)}
                        className="mt-1 block border border-slate-300 rounded-lg px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="text-sm">
                      <span className="text-slate-600">Indirizzo</span>
                      <input
                        type="email"
                        value={nuovaEmail}
                        onChange={(e) => setNuovaEmail(e.target.value)}
                        className="mt-1 block border border-slate-300 rounded-lg px-3 py-2 text-sm min-w-[220px]"
                      />
                    </label>
                  </>
                )}

                <label className="text-sm">
                  <span className="text-slate-600">Mail per</span>
                  <select
                    value={nuovoOutlet}
                    onChange={(e) => setNuovoOutlet(e.target.value)}
                    className="mt-1 block border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Tutti</option>
                    {outlet.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => void aggiungiReferente()}
                  className="inline-flex items-center gap-2 border border-slate-300 text-slate-700 text-sm rounded-lg px-3 py-2 hover:bg-slate-50"
                >
                  <UserPlus size={15} /> Aggiungi
                </button>
              </div>
            </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-500 flex items-start gap-1.5">
        <AlertTriangle size={13} className="mt-0.5 shrink-0 text-slate-400" />
        Ogni decisione resta scritta: chi ha deciso, quando, quali giorni e con quale motivo. Una richiesta
        decisa si può riaprire cambiando i giorni concessi, e anche questo lascia traccia.
      </p>
    </div>
  );
}
