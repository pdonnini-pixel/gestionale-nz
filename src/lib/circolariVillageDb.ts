// Lettura e salvataggio delle circolari dei village (migration 525). La logica è in
// circolariVillage.ts (pura, con test); qui solo le chiamate al database e alla Edge Function.
// Dove la 525 non c'è (Made, fuori dal 03/11/2026) `circolariDisponibili` è falso e la zona
// di caricamento non si mostra.
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { regoleDaRiga, type RegoleTurni } from './turni';
import { caricaIngressiGiornalieri } from './regoleNuoveDb';
import {
  letturaDaRisposta, piuGiorni, type AllestimentoPrima, type EventoEsistente, type LetturaCircolare, type PianoCircolare, type PromozionePrima,
} from './circolariVillage';

// Le tabelle sono nuove e non stanno ancora nei tipi generati del database.
const db = supabase as unknown as SupabaseClient;

/** Oltre i 4 MB il PDF non passa alla lettura (stesso limite dello Scadenzario). */
export const MAX_PDF_CIRCOLARE = 4 * 1024 * 1024;

export class CircolareErrore extends Error {}

const inBase64 = (file: File): Promise<string> => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result ?? '').replace(/^data:[^,]*,/, ''));
  r.onerror = () => ko(r.error ?? new Error('file non leggibile'));
  r.readAsDataURL(file);
});

/** La 525 c'è su questo database? */
export async function circolariDisponibili(): Promise<boolean> {
  const { error } = await db.from('village_circolari').select('id').limit(1);
  // assente solo se la tabella non c'è (Made): un errore di rete non deve far sparire la zona
  return !error || !['42P01', 'PGRST205', 'PGRST200'].includes(String((error as { code?: string }).code ?? ''));
}

/** Legge la circolare con la Edge Function. Lancia CircolareErrore con un messaggio da mostrare. */
export async function leggiCircolare(file: File): Promise<LetturaCircolare> {
  const nome = (file.name || '').toLowerCase();
  if (file.type !== 'application/pdf' && !nome.endsWith('.pdf')) throw new CircolareErrore('Non è un PDF: carica la circolare in PDF.');
  if (file.size > MAX_PDF_CIRCOLARE) throw new CircolareErrore('Il PDF supera i 4 MB.');
  let pdfBase64: string;
  try { pdfBase64 = await inBase64(file); } catch { throw new CircolareErrore('Il file non si legge.'); }
  const { data, error } = await supabase.functions.invoke('leggi-circolare-village', { body: { pdfBase64 } });
  if (error) {
    let msg = error.message || 'Lettura non riuscita.';
    try {
      const ctx = (error as unknown as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        const body = await ctx.json();
        if (body?.error) msg = body.error;
      }
    } catch { /* corpo non JSON: resta il messaggio generico */ }
    throw new CircolareErrore(msg);
  }
  const lettura = letturaDaRisposta((data as { data?: unknown } | null)?.data);
  if (!lettura) throw new CircolareErrore('Nel PDF non trovo né il numero né il titolo: è una circolare o un calendario commerciale di un village?');
  return lettura;
}

export interface DatiPerPiano {
  eventi: EventoEsistente[];
  promozioniPrima: PromozionePrima[];
  allestimentiPrima: AllestimentoPrima[];
  regoleNegozio: RegoleTurni;
  ingressi: Map<string, number>;
}

/** Quello che serve per decidere il piano di una circolare in un negozio, fra `dal` e `al`. */
export async function datiPerPiano(companyId: string, outletId: string, dal: string, al: string): Promise<DatiPerPiano> {
  // un mese di margine: le promozioni di una circolare nuova possono essersi spostate
  const da = piuGiorni(dal, -31);
  const a = piuGiorni(al, 31);
  const [ev, pr, all, reg, ing] = await Promise.all([
    db.from('outlet_events').select('id, nome, data_dal, data_al, outlet_ids, promozione_id, modificato_a_mano')
      .eq('company_id', companyId).lte('data_dal', a).gte('data_al', da),
    db.from('village_promozioni').select('id, outlet_id, nome, data_dal, data_al, event_ids, esito')
      .eq('outlet_id', outletId).lte('data_dal', a).gte('data_al', da).order('created_at', { ascending: false }),
    db.from('outlet_allestimenti').select('id, outlet_id, descrizione, scadenza, circolare_id, modificato_a_mano')
      .eq('outlet_id', outletId).gte('scadenza', da).lte('scadenza', a),
    supabase.from('outlet_shift_rules').select('*').eq('outlet_id', outletId).maybeSingle(),
    caricaIngressiGiornalieri(companyId, outletId),
  ]);
  const err = ev.error ?? pr.error ?? all.error;
  if (err) throw new CircolareErrore(`Dati del negozio non letti (${err.message}).`);
  return {
    eventi: ((ev.data as Record<string, unknown>[]) ?? []).map((r) => ({
      id: String(r.id), nome: String(r.nome ?? ''), data_dal: String(r.data_dal), data_al: String(r.data_al),
      outlet_ids: Array.isArray(r.outlet_ids) && r.outlet_ids.length ? (r.outlet_ids as string[]) : null,
      promozione_id: (r.promozione_id as string | null) ?? null, modificato_a_mano: (r.modificato_a_mano as boolean | null) ?? null,
    })),
    // le promozioni di prima che hanno un evento: le «proposte» e le «già presenti» non ne hanno di suoi
    promozioniPrima: ((pr.data as (PromozionePrima & { esito: string })[]) ?? [])
      .filter((x) => ['creata', 'unita', 'aggiornata'].includes(x.esito))
      .map((x) => ({ id: x.id, outlet_id: x.outlet_id, nome: x.nome, data_dal: x.data_dal, data_al: x.data_al, event_ids: x.event_ids ?? [] })),
    allestimentiPrima: (all.data as AllestimentoPrima[]) ?? [],
    regoleNegozio: regoleDaRiga(reg.data as Parameters<typeof regoleDaRiga>[0]),
    ingressi: ing.ingressi,
  };
}

export interface EsitoCarico { giaCaricata: boolean; il?: string; eventiCreati?: number; eventiAggiornati?: number; allestimenti?: number }

/** Salva il piano in una sola transazione. */
export async function applicaPiano(piano: PianoCircolare): Promise<EsitoCarico> {
  const { data, error } = await db.rpc('circolare_village_carica', { p: piano.carico });
  if (error) throw new CircolareErrore(error.message);
  const r = (data ?? {}) as { gia_caricata?: boolean; il?: string; eventi_creati?: number; eventi_aggiornati?: number; allestimenti?: number };
  return { giaCaricata: !!r.gia_caricata, il: r.il, eventiCreati: r.eventi_creati, eventiAggiornati: r.eventi_aggiornati, allestimenti: r.allestimenti };
}

export interface AllestimentoRiga { id: string; descrizione: string; scadenza: string; giorno: string; annullato: boolean; modificato_a_mano: boolean | null }

/** Gli allestimenti del negozio con scadenza da `dal` in poi. Vuoto dove la tabella manca. */
export async function caricaAllestimenti(outletId: string, dal: string): Promise<AllestimentoRiga[]> {
  const { data, error } = await db.from('outlet_allestimenti').select('id, descrizione, scadenza, giorno, annullato, modificato_a_mano')
    .eq('outlet_id', outletId).gte('scadenza', dal).order('giorno');
  if (error) return [];
  return (data as AllestimentoRiga[]) ?? [];
}

/** Sposta il giorno della persona in più o annulla l'allestimento. Null se è andata, altrimenti il motivo. */
export async function aggiornaAllestimento(id: string, valori: { giorno?: string; annullato?: boolean }): Promise<string | null> {
  const { data, error } = await db.from('outlet_allestimenti').update(valori).eq('id', id).select('id');
  if (error) return error.message.includes('outlet_allestimenti_giorno') ? 'Il giorno deve stare fra due settimane prima e la scadenza.' : error.message;
  return (data as unknown[] | null)?.length ? null : 'Non salvato: gli allestimenti li cambia chi tiene l’organico.';
}
