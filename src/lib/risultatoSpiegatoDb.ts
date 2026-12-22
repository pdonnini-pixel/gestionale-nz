import { supabase } from './supabase'
import type { RisultatoInserito, VoceStraordinaria } from './risultatoSpiegato'

/** Chi può scrivere il risultato e le voci straordinarie: lo stesso elenco è nella RLS (606). */
export const RUOLI_RISULTATO_SOCI = ['super_advisor', 'contabile']

function leggiVoci(v: unknown): VoceStraordinaria[] {
  if (!Array.isArray(v)) return []
  return v.map(x => ({ nome: String((x as { nome?: unknown })?.nome ?? '').trim(), importo: Number((x as { importo?: unknown })?.importo) }))
    .filter(x => x.nome && Number.isFinite(x.importo))
}

/** `disponibile` è false dove la tabella (migration 606) non c'è: la sezione resta nascosta. */
export async function leggiRisultatoInserito(companyId: string, anno: number): Promise<{ dati: RisultatoInserito | null; disponibile: boolean; avviso: string | null }> {
  try {
    const { data, error } = await supabase.from('relazione_soci_risultato')
      .select('risultato_previsto, ricavi_previsti, voci, updated_at').eq('company_id', companyId).eq('anno', anno).maybeSingle()
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01') return { dati: null, disponibile: false, avviso: null }
      return { dati: null, disponibile: false, avviso: `Non riesco a leggere il risultato previsto dalla contabilità (${error.message}): la sezione «Perché il risultato è questo» manca.` }
    }
    if (!data) return { dati: null, disponibile: true, avviso: null }
    return {
      dati: {
        risultato: data.risultato_previsto == null ? null : Number(data.risultato_previsto),
        ricavi: data.ricavi_previsti == null ? null : Number(data.ricavi_previsti),
        voci: leggiVoci(data.voci), aggiornato: data.updated_at,
      }, disponibile: true, avviso: null,
    }
  } catch (e) {
    return { dati: null, disponibile: false, avviso: `Non riesco a leggere il risultato previsto dalla contabilità (${e instanceof Error ? e.message : String(e)}).` }
  }
}

export async function salvaRisultatoInserito(companyId: string, anno: number, d: Omit<RisultatoInserito, 'aggiornato'>): Promise<RisultatoInserito> {
  const { data, error } = await supabase.from('relazione_soci_risultato').upsert({
    company_id: companyId, anno, risultato_previsto: d.risultato, ricavi_previsti: d.ricavi,
    voci: d.voci.map(v => ({ nome: v.nome, importo: v.importo })),
  }, { onConflict: 'company_id,anno' }).select('updated_at').single()
  if (error) throw new Error(error.message)
  return { ...d, aggiornato: data.updated_at }
}
