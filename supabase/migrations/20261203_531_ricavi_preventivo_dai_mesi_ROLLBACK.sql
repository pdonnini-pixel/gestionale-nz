-- Rollback della 531: via il trigger e le funzioni, budget_amount torna com'era, si tolgono le righe
-- create dalla 531 (solo quelle che non esistevano prima, non approvate e senza consuntivo nel frattempo).
-- Limite: una riga creata dalla 531 e poi ritoccata a mano da un'altra funzione si toglie lo stesso.
-- La tabella di backup non si cancella: si rinomina e resta invisibile all'API.
BEGIN;
DROP TRIGGER IF EXISTS trg_budget_confronto_ricavi_preventivo ON public.budget_confronto;
DROP FUNCTION IF EXISTS public.trg_ricavi_preventivo_dai_mesi();
DROP FUNCTION IF EXISTS public.ricavi_preventivo_dai_mesi(uuid, text, text, integer);

UPDATE public.budget_entries b SET budget_amount = k.budget_amount_prima,
  is_placeholder = COALESCE(k.is_placeholder_prima, b.is_placeholder), updated_at = now()
FROM public._bkp_531_ricavi_preventivo k
WHERE k.riga_esisteva AND NOT COALESCE(b.is_approved, false)
  AND b.company_id = k.company_id AND b.cost_center = k.cost_center AND b.account_code = k.account_code
  AND b.year = k.year AND b.month = k.month;

DELETE FROM public.budget_entries b
USING public._bkp_531_ricavi_preventivo k
WHERE NOT k.riga_esisteva AND NOT COALESCE(b.is_approved, false) AND b.actual_amount IS NULL
  AND b.company_id = k.company_id AND b.cost_center = k.cost_center AND b.account_code = k.account_code
  AND b.year = k.year AND b.month = k.month;

ALTER TABLE public._bkp_531_ricavi_preventivo RENAME TO _bkp_531_ricavi_preventivo_annullata;
COMMIT;
