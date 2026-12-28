-- Rollback 615: il giro quotidiano torna com'era e la funzione sparisce.
-- La colonna suppliers.insegne resta (dato, nessuno la legge piu').
--
-- ATTENZIONE: le fatture gia' chiuse dal motore delle insegne RESTANO CHIUSE. Questo
-- rollback spegne il motore, non disfa il suo lavoro: per riaprire una fattura chiusa
-- cosi' serve una correzione a mano, una per una, come le 611, 612 e 614.
BEGIN;
CREATE OR REPLACE FUNCTION public.run_daily_reconciliation()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  v_disp jsonb; v_group jsonb; v_cum jsonb; v_comm jsonb; v_bij jsonb; v_amt jsonb; v_close jsonb;
  v_util jsonb; v_riba jsonb; v_cash jsonb; v_fisc jsonb; v_cat jsonb;
  v_t0 timestamptz := clock_timestamp();
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SET LOCAL statement_timeout = '20min';

  v_disp := public.rerun_distinta_reconciliation();
  v_group := public.rerun_group_reconciliation();
  v_cum := public.rerun_cumulative_reconciliation();
  v_comm := public.rerun_commissioni_mps_reconciliation(false) - 'dettaglio'; -- 438
  v_bij := public.rerun_bijective_reconciliation();
  v_amt := public.rerun_amount_reconciliation();
  v_close := public.close_non_supplier_movements();
  v_util := public.close_utility_movements();
  v_riba := public.rerun_riba_provisional_close();
  v_cash := public.rerun_cash_card_provisional_close();
  v_fisc := public.close_paid_fiscal_deadlines();
  v_cat := public.clean_bank_category_conflicts();

  RETURN jsonb_build_object('distinte', v_disp, 'granitici', v_group, 'cumulativi', v_cum,
                            'commissioni_mps', v_comm,
                            'biettivo', v_bij,
                            'importo_anonimo', v_amt, 'chiusi_non_fornitore', v_close,
                            'chiusi_utenze', v_util, 'riba_provvisorie', v_riba,
                            'contanti_carte_provvisorie', v_cash,
                            'scadenze_fiscali', v_fisc, 'etichette', v_cat,
                            'run_at', now(),
                            'durata_sec', round(extract(epoch from (clock_timestamp() - v_t0))::numeric, 1));
END;
$function$;
DROP FUNCTION IF EXISTS public.rerun_insegne_reconciliation();
COMMIT;
