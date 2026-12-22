import { supabase } from './supabase'
import type { ScontiMerceRaw } from './costoMerce'

/**
 * Gli sconti sulla merce letti dalle fatture (migration 603). Dove la funzione non c'è la correzione è
 * spenta e i numeri restano quelli di prima; un errore vero si restituisce, così la pagina lo dice.
 */
export async function leggiScontiMerce(anno: number): Promise<{ dati: ScontiMerceRaw | null; avviso: string | null }> {
  try {
    const { data, error } = await supabase.rpc('costo_merce_sconti', { p_anno: anno })
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') return { dati: null, avviso: null }
      return { dati: null, avviso: `Non riesco a leggere gli sconti dalle fatture (${error.message}): il costo della merce è quello di MODA, più alto del vero dove il fornitore fa sconti.` }
    }
    return { dati: data as unknown as ScontiMerceRaw, avviso: null }
  } catch (e) {
    return { dati: null, avviso: `Non riesco a leggere gli sconti dalle fatture (${e instanceof Error ? e.message : String(e)}): il costo della merce è quello di MODA.` }
  }
}
