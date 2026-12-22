import type { SupabaseClient } from '@supabase/supabase-js';
// Caricamento dei dati dell'organico di oggi, condiviso da Organico, Turni e
// Piano ferie. Le regole stanno in organico.ts (pure, testate); qui ci sono
// solo le query.

import { supabase } from './supabase';
import type { EventoOrganico, SchedaPersona } from './organico';
import { oraRoma, type ChiusuraGiorno } from './stimaNegozio';
import { puoLavorareIl, type Accordo, type FasciaOraria } from './accordiOrario';
import { storicoTraffico, type StoricoTraffico } from './pianoMensile';

export interface NegozioRif {
  id: string;
  code: string | null;
  name: string | null;
  is_active: boolean | null;
  opening_date: string | null;
  /** il centro commerciale del negozio (outlets.mall_name), es. «Roma Outlet Village» */
  mall_name?: string | null;
  /** la referente del negozio (outlets.referente_employee_id) */
  referente_employee_id?: string | null;
  /** la vice responsabile (outlets.vice_referente_employee_id, migration 393) */
  vice_referente_employee_id?: string | null;
  /** il tipo (outlets.outlet_type): 'sede' è un ufficio, non un negozio */
  outlet_type?: string | null;
}

/** La Sede fra i negozi letti: si riconosce dal tipo, mai dal nome. */
export function negozioESede(n: Pick<NegozioRif, 'outlet_type'> | null | undefined): boolean {
  return String(n?.outlet_type ?? '').trim().toLowerCase() === 'sede';
}

export interface DatiOrganico {
  schede: SchedaPersona[];
  eventi: EventoOrganico[];
  negozi: NegozioRif[];
  /** da quando il responsabile di oggi lo e', per negozio (outlet_referenti_storico, 337) */
  responsabileDal?: Record<string, string>;
  /** il database ha la vice responsabile (migration 393): dove manca, il selettore non compare */
  viceDisponibile?: boolean;
}

/** Ruoli che tengono l'organico: «contabilita' o superiore» (Patrizio, 19/10/2026). */
export const RUOLI_ORGANICO = ['super_advisor', 'ceo', 'cfo', 'coo', 'contabile'];
export const puoTenereOrganico = (ruolo: string | null | undefined): boolean => RUOLI_ORGANICO.includes(ruolo ?? '');
/** Il fabbisogno di persone lo decide Patrizio: solo super_advisor. */
export const puoDecidereFabbisogno = (ruolo: string | null | undefined): boolean => ruolo === 'super_advisor';

const num = (v: unknown): number | null => (v == null || v === '' ? null : Number(v));

/**
 * I negozi con responsabile e vice. Dove la colonna della vice non c'e'
 * ancora (migration 393 non applicata) si rilegge senza: la pagina funziona
 * come prima e `conVice` dice di non mostrare il selettore.
 */
async function leggiNegozi(companyId: string): Promise<{ data: NegozioRif[] | null; error: { message: string } | null; conVice: boolean }> {
  const conVice = await supabase.from('outlets')
    .select('id, code, name, is_active, opening_date, mall_name, referente_employee_id, vice_referente_employee_id, outlet_type' as 'id')
    .eq('company_id', companyId).order('name');
  if (!conVice.error) return { data: conVice.data as unknown as NegozioRif[], error: null, conVice: true };
  const senza = await supabase.from('outlets').select('id, code, name, is_active, opening_date, mall_name, referente_employee_id, outlet_type').eq('company_id', companyId).order('name');
  return { data: senza.data as NegozioRif[] | null, error: senza.error, conVice: false };
}

export async function caricaOrganico(companyId: string): Promise<DatiOrganico> {
  const [emp, ev, neg] = await Promise.all([
    supabase.from('employees')
      .select('id, nome, cognome, first_name, last_name, matricola, outlet_id, contratto_tipo, ore_settimanali, ore_settimanali_paghe, data_assunzione, hire_date, scadenza_td, data_cessazione, termination_date, is_active, livello, qualifica, role_description')
      .eq('company_id', companyId),
    supabase.from('employee_events').select('*').eq('company_id', companyId).order('data_dal'),
    leggiNegozi(companyId),
  ]);
  if (emp.error) throw emp.error;
  if (ev.error) throw ev.error;
  if (neg.error) throw neg.error;

  const schede: SchedaPersona[] = ((emp.data as Record<string, unknown>[]) ?? []).map((d) => ({
    id: String(d.id),
    nome: (d.nome as string) ?? (d.first_name as string) ?? null,
    cognome: (d.cognome as string) ?? (d.last_name as string) ?? null,
    matricola: (d.matricola as string) ?? null,
    outlet_id: (d.outlet_id as string) ?? null,
    contratto_tipo: (d.contratto_tipo as string) ?? null,
    ore_settimanali: num(d.ore_settimanali),
    ore_settimanali_paghe: num(d.ore_settimanali_paghe),
    data_assunzione: (d.data_assunzione as string) ?? (d.hire_date as string) ?? null,
    scadenza_td: (d.scadenza_td as string) ?? null,
    data_cessazione: (d.data_cessazione as string) ?? (d.termination_date as string) ?? null,
    is_active: (d.is_active as boolean) ?? null,
    livello: (d.livello as string) ?? null,
    qualifica: (d.qualifica as string) ?? null,
    role_description: (d.role_description as string) ?? null,
  }));

  const eventi: EventoOrganico[] = ((ev.data as Record<string, unknown>[]) ?? []).map((e) => ({
    ...(e as unknown as EventoOrganico),
    ore_settimanali: num(e.ore_settimanali),
  }));

  // Lo storico dei responsabili dice solo «da quando»: se non si legge, la
  // pagina funziona lo stesso.
  const responsabileDal: Record<string, string> = {};
  const st = await supabase.from('outlet_referenti_storico').select('outlet_id, dal').eq('company_id', companyId).is('al', null);
  for (const r of (st.data as { outlet_id: string; dal: string }[] | null) ?? []) responsabileDal[r.outlet_id] = r.dal;

  return { schede, eventi, negozi: neg.data ?? [], responsabileDal, viceDisponibile: neg.conVice };
}

/** Nome leggibile del negozio («FRANCIACORTA» → «Franciacorta»). */
export function nomeNegozio(n: Pick<NegozioRif, 'name' | 'code'> | undefined | null): string {
  if (!n) return 'Senza negozio';
  const t = (n.name ?? n.code ?? '').toLowerCase();
  return t.replace(/(^|[\s/'-])\p{L}/gu, (c) => c.toUpperCase()) || 'Senza negozio';
}

/** Giorni di ferie e permessi approvati a giornata intera, per persona: in quei giorni non si lavora. */
export async function caricaGiorniFerie(companyId: string, dal: string, al: string): Promise<{
  employee_id: string; data: string; ore: number; tipo: string; stato_richiesta: string; stato_giorno: string; creato_il: string;
  /** F01 ferie, F02 ed F03 permessi */
  voce?: string;
  /** id del giorno e della richiesta: servono per togliere le ferie dal calendario */
  id: string; request_id: string;
}[]> {
  const { data, error } = await supabase.from('leave_request_days')
    .select('id, data, ore, tipo, voce, stato, created_at, request_id, leave_requests!inner(employee_id, stato)')
    .eq('company_id', companyId)
    .gte('data', dal)
    .lte('data', al);
  if (error) throw error;
  return ((data as unknown as {
    id: string; request_id: string; data: string; ore: number; tipo: string; voce: string; stato: string; created_at: string;
    leave_requests: { employee_id: string; stato: string } | { employee_id: string; stato: string }[];
  }[]) ?? []).map((d) => {
    const r = Array.isArray(d.leave_requests) ? d.leave_requests[0] : d.leave_requests;
    return { employee_id: r?.employee_id, data: d.data, ore: Number(d.ore), tipo: d.tipo, voce: d.voce, stato_richiesta: r?.stato, stato_giorno: d.stato, creato_il: d.created_at, id: d.id, request_id: d.request_id };
  }).filter((d) => !!d.employee_id);
}

/**
 * Chiusure di cassa delle ultime settimane, per stimare orari e fabbisogno
 * (stimaNegozio.ts). Ora di conferma gia' convertita nell'ora di Roma.
 */
export async function caricaChiusurePerStima(companyId: string, settimane = 8): Promise<(ChiusuraGiorno & { outlet_id: string })[]> {
  const dal = new Date(Date.now() - settimane * 7 * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from('outlet_daily_closings')
    .select('outlet_id, closing_date, is_closed_day, confirmed_at, total_receipts')
    .eq('company_id', companyId)
    .gte('closing_date', dal);
  if (error) throw error;
  return ((data as { outlet_id: string; closing_date: string; is_closed_day: boolean | null; confirmed_at: string | null; total_receipts: number | null }[]) ?? [])
    .map((c) => ({
      outlet_id: c.outlet_id,
      data: c.closing_date,
      giornoChiuso: !!c.is_closed_day,
      oraConferma: oraRoma(c.confirmed_at),
      incasso: c.total_receipts != null ? Number(c.total_receipts) : null,
    }));
}

/**
 * Mesi di traffico proprio che servono prima di lasciare il negozio di
 * riferimento (Patrizio, 24/11/2026: Roma Soratte tiene Valmontone per 6 mesi,
 * perche' un mese o due di storia non dicono niente di Natale, saldi e
 * stagione). Vale solo dove il negozio ha un riferimento in «Regole dei turni».
 */
export const MESI_STORICO_PROPRIO = 6;

/** Il traffico proprio copre almeno `mesi` mesi, dal primo all'ultimo giorno caricato. */
export function storicoProprioBasta(righe: { data: string }[], mesi = MESI_STORICO_PROPRIO): boolean {
  if (!righe.length) return false;
  let primo = righe[0].data; let ultimo = righe[0].data;
  for (const r of righe) { if (r.data < primo) primo = r.data; if (r.data > ultimo) ultimo = r.data; }
  const soglia = new Date(`${primo}T00:00:00Z`);
  soglia.setUTCMonth(soglia.getUTCMonth() + mesi);
  return ultimo >= soglia.toISOString().slice(0, 10);
}

/** La Sede (outlets.outlet_type = 'sede'): dove la colonna manca o non si legge, è un negozio come prima. */
export async function eSede(outletId: string): Promise<boolean> {
  const r = await supabase.from('outlets').select('outlet_type').eq('id', outletId).maybeSingle();
  return !r.error && String((r.data as { outlet_type?: string | null } | null)?.outlet_type ?? '').trim().toLowerCase() === 'sede';
}

/** Il negozio di riferimento per il traffico, scelto in «Regole dei turni» (null se nessuno o colonna assente). */
async function riferimentoDelNegozio(outletId: string): Promise<string | null> {
  // Dove la colonna non c'e' (tenant senza la migration 391) non c'e' riferimento.
  const r = await supabase.from('outlet_shift_rules').select('traffico_da_outlet_id').eq('outlet_id', outletId).maybeSingle();
  const rif = r.error ? null : ((r.data as { traffico_da_outlet_id?: string | null } | null)?.traffico_da_outlet_id ?? null);
  return rif && rif !== outletId ? rif : null;
}

/**
 * Lo storico MODA per il fabbisogno di un negozio. Stessa fonte per piano del
 * mese, piano settimanale e piano ferie:
 * 1. il traffico del negozio, se ne ha almeno MESI_STORICO_PROPRIO mesi, o se
 *    non ha un negozio di riferimento;
 * 2. altrimenti quello del negozio di riferimento scelto in «Regole dei turni»
 *    (Patrizio, 11/11/2026: Roma Soratte usa il MODA di Valmontone; 24/11:
 *    finche' non ha 6 mesi di traffico suo);
 * 3. altrimenti la media degli altri negozi, ora per ora. Fino all'11/11/2026
 *    il codice sommava gli ingressi di tutti i negozi invece di farne la media
 *    (alle 11 di un feriale 88,8 ingressi invece di 10-25).
 */
export async function caricaStoricoNegozio(companyId: string, outletId: string): Promise<{ storico: StoricoTraffico; propria: boolean; fonte: 'propria' | 'riferimento' | 'media'; riferimentoId: string | null; storicoCorto?: boolean; sede?: boolean }> {
  // La Sede non è un negozio (Patrizio, 18/12/2026: «non c'entra MODA per la sede, c'entrano solo il
  // numero di persone e gli orari che lavorano»): niente traffico, né suo né preso da altri negozi.
  // Il fabbisogno è quello di «Fabbisogno e traffico» e l'orario quello di «Orari e calendario».
  if (await eSede(outletId)) return { storico: storicoTraffico([]), propria: false, fonte: 'propria', riferimentoId: null, sede: true };
  const righe = await caricaTraffico(companyId, outletId);
  if (righe.length > 0 && storicoProprioBasta(righe)) return { storico: storicoTraffico(righe), propria: true, fonte: 'propria', riferimentoId: null };
  const rif = await riferimentoDelNegozio(outletId);
  if (rif) {
    const delRif = await caricaTraffico(companyId, rif);
    if (delRif.length > 0) return { storico: storicoTraffico(delRif), propria: false, fonte: 'riferimento', riferimentoId: rif, storicoCorto: righe.length > 0 };
  }
  // Senza riferimento il traffico proprio vale anche se e' poco, come prima.
  if (righe.length > 0) return { storico: storicoTraffico(righe), propria: true, fonte: 'propria', riferimentoId: null };
  return { storico: storicoTraffico(mediaFraNegozi(await caricaTraffico(companyId, null))), propria: false, fonte: 'media', riferimentoId: null };
}

/** Ingressi medi per negozio, data e ora: la somma dei negozi aperti quel giorno diviso il loro numero. */
export function mediaFraNegozi(righe: { data: string; ora: number; ingressi: number; outlet_id?: string }[]): { data: string; ora: number; ingressi: number }[] {
  const somma = new Map<string, number>();
  const negozi = new Map<string, Set<string>>();
  for (const x of righe) {
    const k = `${x.data}|${x.ora}`;
    somma.set(k, (somma.get(k) ?? 0) + Math.max(0, x.ingressi));
    if (!negozi.has(x.data)) negozi.set(x.data, new Set());
    negozi.get(x.data)!.add(x.outlet_id ?? '');
  }
  return [...somma].map(([k, v]) => {
    const [data, ora] = k.split('|');
    return { data, ora: Number(ora), ingressi: v / Math.max(1, negozi.get(data)!.size) };
  });
}

/**
 * Traffico per ora (MODA) di un negozio, o di tutti i negozi se outletId e'
 * null. Si legge a pagine: il server restituisce al massimo mille righe per
 * richiesta e un negozio ne ha una per ora aperta di ogni giorno.
 */
export async function caricaTraffico(companyId: string, outletId: string | null): Promise<{ data: string; ora: number; ingressi: number; outlet_id: string }[]> {
  const out: { data: string; ora: number; ingressi: number; outlet_id: string }[] = [];
  for (let da = 0; ; da += 1000) {
    let q = supabase.from('outlet_traffic_hourly').select('data, ora, ingressi, outlet_id').eq('company_id', companyId);
    if (outletId) q = q.eq('outlet_id', outletId);
    const { data, error } = await q.order('data').order('ora').order('outlet_id').range(da, da + 999);
    if (error) throw error;
    const righe = (data as { data: string; ora: number; ingressi: number; outlet_id: string }[]) ?? [];
    out.push(...righe);
    if (righe.length < 1000) break;
  }
  return out;
}

/**
 * Accordi di ognuno per i turni (`employee_availability`, Patrizio 20 e
 * 28/10/2026): giorni, fasce orarie, date di validita'. Chi non c'e' puo'
 * lavorare sempre. Le regole stanno in accordiOrario.ts.
 */
export async function caricaDisponibilita(companyId: string): Promise<Map<string, Accordo>> {
  const base = 'employee_id, giorni, fasce, valido_dal, valido_al, nota';
  // festivi e giorni speciali (migration 494): dove le colonne mancano si legge come prima
  const db = supabase as unknown as SupabaseClient;
  let r: { data: unknown; error: { message: string } | null } = await db.from('employee_availability').select(`${base}, festivi, giorni_speciali`).eq('company_id', companyId);
  if (r.error) r = await db.from('employee_availability').select(base).eq('company_id', companyId);
  if (r.error) throw r.error;
  return new Map(((r.data as { employee_id: string; giorni: number[]; fasce: Record<string, FasciaOraria[]> | null; valido_dal: string | null; valido_al: string | null; nota: string | null; festivi?: boolean | null; giorni_speciali?: boolean | null }[]) ?? [])
    .map((x) => [x.employee_id, { giorni: x.giorni.map(Number), fasce: x.fasce ?? {}, validoDal: x.valido_dal, validoAl: x.valido_al, nota: x.nota, festivi: !!x.festivi, speciali: !!x.giorni_speciali }]));
}

export { puoLavorareIl };
