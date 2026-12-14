// Legge dal database i dati del Confronto di Budget & Controllo e calcola l'anno proiettato
// dell'azienda (vista «Tutti»). Stesse tabelle e stessi filtri di loadAll in BudgetControl.tsx.
import { supabase } from './supabase'
import { annoProiettatoAzienda, type AnnoProiettato, type CentroCostoRaw, type ContoRaw, type VoceConfrontoRaw, type VocePreventivoRaw } from './annoProiettato'

export async function caricaAnnoProiettato(companyId: string, anno: number, soloApprovati: boolean): Promise<AnnoProiettato | null> {
  const [cc, coa, be, bc, imp] = await Promise.all([
    supabase.from('cost_centers').select('*').eq('company_id', companyId).eq('is_active', true),
    supabase.from('chart_of_accounts').select('code, level, is_revenue').eq('company_id', companyId).eq('is_active', true),
    supabase.from('budget_entries').select('cost_center, account_code, month, budget_amount, is_approved, unlocked_at').eq('company_id', companyId).eq('year', anno).range(0, 9999),
    supabase.from('budget_confronto').select('cost_center, account_code, month, entry_type, amount, rettifica_amount').eq('company_id', companyId).eq('year', anno).range(0, 9999),
    supabase.from('imposte_annuali').select('amount').eq('company_id', companyId).eq('year', anno).maybeSingle(),
  ])
  const err = cc.error || coa.error || be.error || bc.error || imp.error
  if (err) throw new Error(err.message)
  return annoProiettatoAzienda({
    centriCosto: (cc.data || []) as unknown as CentroCostoRaw[],
    conti: (coa.data || []) as unknown as ContoRaw[],
    preventivo: (be.data || []) as unknown as VocePreventivoRaw[],
    confronto: (bc.data || []) as unknown as VoceConfrontoRaw[],
    imposte: Number(imp.data?.amount) || 0,
    soloApprovati,
  })
}
