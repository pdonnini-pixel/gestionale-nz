// Letture e scritture del giro del piano turni (migration 531, giro di prova dalla 533). L'azienda passa da
// turni_giro_invia / _ritira / _decidi; il computer del negozio (account di cassa) passa solo da
// turni_giro_negozio_*, che controllano negozio, referente o vice e PIN. Le tabelle si leggono
// dall'API solo dall'azienda; nessuno ci scrive direttamente.
// Dove la 531 non c'e' (Made, tenant senza migration) le letture restituiscono «non disponibile»
// e la pagina resta com'era.

import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { AvvisoGiro, ContestoGiro, TurnoGiro } from './giroTurni';

const db = supabase as unknown as SupabaseClient;

export type StatoGiro = 'alla_referente' | 'all_azienda' | 'da_pubblicare' | 'chiuso' | 'ritirato';

export interface Giro {
  id: string;
  company_id: string;
  outlet_id: string;
  plan_id: string;
  mese: string;
  stato: StatoGiro;
  contesto: ContestoGiro;
  turni_azienda: TurnoGiro[];
  copia: TurnoGiro[];
  avvisi: AvvisoGiro[];
  nota_azienda: string | null;
  nota_referente: string | null;
  nota_decisione: string | null;
  inviato_il: string;
  inviato_da_nome: string | null;
  rinviato_il: string | null;
  rinviato_da_nome: string | null;
  deciso_il: string | null;
  deciso_da_nome: string | null;
  pubblicato_il: string | null;
  pubblicato_da_nome: string | null;
  chiuso_il: string | null;
  /** giro di prova (migration 533): niente si scrive nei turni, mail solo a chi lo manda */
  prova?: boolean;
}

export type OrarioGiro = { inizio: string; fine: string; pausa_minuti: number };

export interface ModificaGiro {
  id: string;
  giro_id: string;
  employee_id: string;
  data: string;
  prima: OrarioGiro | null;
  dopo: OrarioGiro | null;
  motivo: string | null;
  decisione: 'approvata' | 'rifiutata' | null;
}

export interface FerieGiro { employee_id: string; data: string; tipo: string; ore?: number; proposta?: boolean }

/** Ferie o permesso proposto dalla referente nel giro (migration 600). */
export interface AssenzaGiro {
  id: string;
  employee_id: string;
  data: string;
  tipo: 'giornata' | 'mezza_giornata' | 'ore';
  ore: number;
  motivo: string | null;
  decisione: 'approvata' | 'rifiutata' | null;
}

/** Saldo di ferie e permessi di una persona (ore), dal tabulato delle paghe meno quanto gia' chiesto. null = non nel tabulato. */
export interface SaldoGiro { employee_id: string; ferie: number | null; permessi: number | null }

export interface NegozioGiro {
  outlet: { id: string; nome: string };
  referente: { id: string; nome: string } | null;
  vice: { id: string; nome: string } | null;
  /** chi e' entrata con il suo profilo del gestionale (referente o vice), senza PIN (migration 581) */
  io?: string | null;
  giro: Giro | null;
  modifiche: ModificaGiro[];
  ferie: FerieGiro[];
  ferie_entrate: TurnoGiro[];
  bozze: string[];
  turni_piano: TurnoGiro[] | null;
}

/** Il messaggio di un errore di Postgres, ripulito per la pagina. */
function messaggio(e: { message?: string } | null | undefined, ripiego: string): string {
  const m = e?.message ?? '';
  return m && !/^(JWT|permission denied|function .* does not exist)/i.test(m) ? m : ripiego;
}

const manca531 = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42P01' || e.code === '42883' || /does not exist|Could not find the function/i.test(e.message ?? ''));

// la tabella della 600 manca (Made, o NZ e Zago prima della migration): PostgREST risponde PGRST205
const manca600 = (e: { code?: string; message?: string } | null) =>
  manca531(e) || (!!e && (e.code === 'PGRST205' || /Could not find the table/i.test(e.message ?? '')));

export class ErroreGiro extends Error {}

// ── Azienda ─────────────────────────────────────────────────────────────

/** Il giro piu' recente del piano (aperto prima), con le modifiche; null se non c'e' o la 531 manca. */
export async function caricaGiroDelPiano(planId: string): Promise<{ giro: Giro; modifiche: ModificaGiro[]; assenze: AssenzaGiro[] } | null> {
  const { data, error } = await db.from('shift_giri').select('*').eq('plan_id', planId).neq('stato', 'ritirato')
    .order('inviato_il', { ascending: false }).limit(5);
  if (error) { if (manca531(error)) return null; throw new ErroreGiro(messaggio(error, 'Non riesco a leggere il giro del piano.')); }
  const righe = (data ?? []) as Giro[];
  const aperto = (g: Giro) => g.stato === 'alla_referente' || g.stato === 'all_azienda' || g.stato === 'da_pubblicare';
  // prima il giro vero aperto, poi la prova aperta, poi l'ultimo
  const giro = righe.find((g) => aperto(g) && !g.prova) ?? righe.find(aperto) ?? righe[0];
  if (!giro) return null;
  const m = await db.from('shift_giro_modifiche').select('*').eq('giro_id', giro.id).order('data').order('employee_id');
  if (m.error) throw new ErroreGiro(messaggio(m.error, 'Non riesco a leggere le modifiche del negozio.'));
  // ferie e permessi proposti dalla referente (migration 600): dove la tabella manca, nessuna proposta
  const a = await db.from('shift_giro_assenze').select('id, employee_id, data, tipo, ore, motivo, decisione').eq('giro_id', giro.id).order('data').order('employee_id');
  if (a.error && !manca600(a.error)) throw new ErroreGiro(messaggio(a.error, 'Non riesco a leggere le ferie proposte dal negozio.'));
  const assenze = ((a.error ? [] : a.data) ?? []).map((x) => ({ ...(x as AssenzaGiro), ore: Number((x as AssenzaGiro).ore) }));
  return { giro, modifiche: (m.data ?? []) as ModificaGiro[], assenze };
}

export interface PinGuida {
  /** profilo: la mail del profilo personale con cui entra senza PIN (migration 581), null se non c'e' */
  referente: { id: string; nome: string; pin: boolean; profilo?: string | null } | null;
  vice: { id: string; nome: string; pin: boolean; profilo?: string | null } | null;
  telefono: boolean;
  /** gli account di cassa del negozio, per scegliere quello della prova (assente prima della 533) */
  telefoni?: { id: string; email: string | null }[];
  /** i profili dell'elenco HR che possono fare la referente della prova al posto della cassa (migration 597) */
  profili_prova?: { id: string; email: string | null; nome: string | null }[];
}

/** Chi fra referente e vice ha il PIN attivo, e se il negozio ha l'account di cassa. Null se la 531 manca. */
export async function pinDellaGuida(outletId: string): Promise<PinGuida | null> {
  const { data, error } = await db.rpc('turni_giro_pin_guida', { p_outlet: outletId });
  if (error) { if (manca531(error)) return null; throw new ErroreGiro(messaggio(error, 'Non riesco a leggere i PIN del negozio.')); }
  return data as PinGuida;
}

export async function inviaGiro(planId: string, contesto: ContestoGiro, nota: string | null, prova: { cassa: string } | null = null): Promise<string> {
  const args: Record<string, unknown> = { p_plan_id: planId, p_contesto: contesto, p_nota: nota };
  if (prova) { args.p_prova = true; args.p_prova_cassa = prova.cassa; }
  const { data, error } = await db.rpc('turni_giro_invia', args);
  if (error) throw new ErroreGiro(messaggio(error, 'Non riesco a mandare il piano al negozio.'));
  return data as string;
}

export async function ritiraGiro(giroId: string): Promise<void> {
  const { error } = await db.rpc('turni_giro_ritira', { p_giro: giroId });
  if (error) throw new ErroreGiro(messaggio(error, 'Non riesco a ritirare il piano.'));
  avvisaCambioGiro();
}

/** Le decisioni valgono per le modifiche e per le ferie e i permessi proposti (stesso elenco di id). */
export async function decidiGiro(giroId: string, decisioni: { id: string; decisione: 'approvata' | 'rifiutata' }[], nota: string | null): Promise<{ approvate: number; rifiutate: number; ferie_approvate?: number; ferie_rifiutate?: number }> {
  const { data, error } = await db.rpc('turni_giro_decidi', { p_giro: giroId, p_decisioni: decisioni, p_nota: nota });
  if (error) throw new ErroreGiro(messaggio(error, 'Non riesco a salvare le decisioni.'));
  return data as { approvate: number; rifiutate: number; ferie_approvate?: number; ferie_rifiutate?: number };
}

// ── Computer del negozio ────────────────────────────────────────────────

export async function datiNegozio(): Promise<NegozioGiro[] | null> {
  const { data, error } = await db.rpc('turni_giro_negozio_dati');
  if (error) { if (manca531(error)) return null; throw new ErroreGiro(messaggio(error, 'Non riesco a leggere i turni del negozio.')); }
  return (data ?? []) as NegozioGiro[];
}

/** I piani che aspettano chi e' entrata con il suo profilo (avviso all'accesso). Vuoto se la 581 manca. */
export async function giriDaGuardare(): Promise<{ outlet: string; mese: string; stato: StatoGiro; prova?: boolean }[]> {
  const { data, error } = await db.rpc('turni_giro_da_guardare');
  if (error) return [];
  return (data ?? []) as { outlet: string; mese: string; stato: StatoGiro; prova?: boolean }[];
}

export type GiroDaFareAzienda = { outlet: string; outlet_id: string; mese: string; prova?: boolean; rinviato_da?: string | null; rinviato_il?: string | null };
export type GiroDaFareReferente = { outlet: string; mese: string; stato: StatoGiro; prova?: boolean };
export type GiriDaFare = { azienda: GiroDaFareAzienda[]; referente: GiroDaFareReferente[] };

/**
 * I piani che aspettano chi e' entrato (Patrizio, 22/12/2026, migration 601): `azienda` = rinviati
 * dalla referente, per chi e' nell'elenco HR; `referente` = da guardare o da pubblicare, per la
 * referente, la vice o l'account di cassa del negozio. Servono al banner e ai pallini della barra.
 * Dove la 601 manca resta il solo banner della referente (581).
 */
export async function giriDaFare(): Promise<GiriDaFare> {
  const { data, error } = await db.rpc('turni_giro_da_fare');
  if (error) return { azienda: [], referente: await giriDaGuardare() };
  const r = (data ?? {}) as Partial<GiriDaFare>;
  return { azienda: r.azienda ?? [], referente: r.referente ?? [] };
}

type Esito<T> = (T & { errore: null }) | { errore: string };

async function chiama<T>(fn: string, args: Record<string, unknown>, ripiego: string): Promise<Esito<T>> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new ErroreGiro(messaggio(error, ripiego));
  const r = (data ?? {}) as T & { errore?: string | null };
  return typeof r.errore === 'string' ? { errore: r.errore } : { ...r, errore: null };
}

export const controllaPin = (giro: string, employee: string, pin: string) =>
  chiama<{ ok: true; contesto: ContestoGiro; ferie: FerieGiro[] }>('turni_giro_negozio_pin', { p_giro: giro, p_employee: employee, p_pin: pin }, 'Non riesco a controllare il PIN.');

export const salvaNellaCopia = (giro: string, employee: string, pin: string, persona: string, data: string, orario: OrarioGiro | null) =>
  chiama<{ copia: TurnoGiro[] }>('turni_giro_negozio_salva', {
    p_giro: giro, p_employee: employee, p_pin: pin, p_persona: persona, p_data: data,
    p_inizio: orario?.inizio ?? null, p_fine: orario?.fine ?? null, p_pausa: orario?.pausa_minuti ?? null,
  }, 'Non riesco a salvare il turno.');

type AssenzeESaldi = { assenze: AssenzaGiro[]; saldi: SaldoGiro[] };
const numeri = (r: AssenzeESaldi): AssenzeESaldi => ({
  assenze: (r.assenze ?? []).map((a) => ({ ...a, ore: Number(a.ore) })),
  saldi: (r.saldi ?? []).map((x) => ({ ...x, ferie: x.ferie == null ? null : Number(x.ferie), permessi: x.permessi == null ? null : Number(x.permessi) })),
});

/** Ferie e permessi proposti e saldi delle colleghe, per la referente (PIN o profilo). Null se la 600 manca. */
export async function assenzeDelGiro(giro: string, employee: string, pin: string): Promise<Esito<AssenzeESaldi> | null> {
  const { data, error } = await db.rpc('turni_giro_negozio_assenze', { p_giro: giro, p_employee: employee, p_pin: pin });
  if (error) { if (manca600(error)) return null; throw new ErroreGiro(messaggio(error, 'Non riesco a leggere ferie e permessi.')); }
  const r = (data ?? {}) as AssenzeESaldi & { errore?: string | null };
  return typeof r.errore === 'string' ? { errore: r.errore } : { ...numeri(r), errore: null };
}

/** Mette, cambia o toglie (tipo null) la ferie o il permesso proposto per una persona in un giorno. */
export async function proponiAssenza(giro: string, employee: string, pin: string, persona: string, data: string,
  tipo: AssenzaGiro['tipo'] | null, ore: number | null, motivo: string | null): Promise<Esito<AssenzeESaldi & { copia: TurnoGiro[] }>> {
  const r = await chiama<AssenzeESaldi & { copia: TurnoGiro[] }>('turni_giro_negozio_assenza', {
    p_giro: giro, p_employee: employee, p_pin: pin, p_persona: persona, p_data: data, p_tipo: tipo, p_ore: ore, p_motivo: motivo,
  }, 'Non riesco a salvare la proposta.');
  return r.errore !== null ? r : { ...numeri(r), copia: r.copia, errore: null };
}

export const rinviaAllAzienda = (giro: string, employee: string, pin: string, motivi: Record<string, string>, avvisi: AvvisoGiro[], nota: string | null) =>
  chiama<{ modifiche: number }>('turni_giro_negozio_rinvia', {
    p_giro: giro, p_employee: employee, p_pin: pin, p_motivi: motivi, p_avvisi: avvisi, p_nota: nota,
  }, 'Non riesco a rinviare il piano all\'azienda.');

export const pubblicaDalNegozio = (giro: string, employee: string, pin: string, dal: string, al: string) =>
  chiama<{ pubblicati: number; restano: number; prova?: boolean }>('turni_giro_negozio_pubblica', {
    p_giro: giro, p_employee: employee, p_pin: pin, p_dal: dal, p_al: al,
  }, 'Non riesco a pubblicare i turni.');

/** Dopo ogni passaggio del giro banner e pallini si rileggono subito (Layout ascolta l'evento). */
export const EVENTO_GIRO = 'giro-turni-aggiornato';
function avvisaCambioGiro() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_GIRO));
}

/** La mail che accompagna ogni passaggio del giro (Edge Function turni-giro-mail). Non blocca mai il giro. */
export async function avvisaPerMail(giroId: string, evento: 'inviato' | 'rinviato' | 'deciso' | 'pubblicato'): Promise<'inviata' | 'saltata' | 'errore'> {
  // si chiama dopo ogni passaggio (invio, rinvio, decisione, pubblicazione)
  avvisaCambioGiro();
  try {
    const { data, error } = await db.functions.invoke('turni-giro-mail', { body: { giro_id: giroId, evento } });
    if (error) return 'errore';
    return (data as { data?: { mail?: string } } | null)?.data?.mail === 'sent' ? 'inviata' : 'saltata';
  } catch {
    return 'errore';
  }
}
