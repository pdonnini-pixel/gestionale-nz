-- 20261229_623_domande_banca_giro_notturno.sql — NZ + Zago.
--
-- Mette la chiusura automatica delle domande (migration 622) nel giro di ogni notte.
--
-- PERCHE' UN GIRO SUO E NON DENTRO `run_daily_reconciliation`. Gli orari dei cron:
-- riconciliazione alle 05:45, fatture passive alle 07:15, paghe alle **07:20**.
-- Un problema risolto dalle paghe (il collegamento busta-disposizione, che chiude
-- due dei tipi di domanda) nasce alle 07:20: chiudere le domande alle 05:45
-- vorrebbe dire accorgersene solo il giorno dopo. Il giro nuovo e' alle **07:40**,
-- dopo tutti gli altri, e non tocca nessuna funzione esistente.
--
-- `bank_doc_chiudi_risolte_tutte()` passa su ogni azienda che ha domande aperte,
-- come fa `payroll_sync_all()` per le paghe.
--
-- Rollback: 20261229_623_domande_banca_giro_notturno_ROLLBACK.sql

BEGIN;

CREATE OR REPLACE FUNCTION public.bank_doc_chiudi_risolte_tutte()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  c      record;
  v_out  jsonb := '[]'::jsonb;
  v_esito jsonb;
BEGIN
  FOR c IN
    SELECT DISTINCT company_id FROM public.bank_document_questions WHERE status = 'aperta'
  LOOP
    BEGIN
      v_esito := public.bank_doc_questions_chiudi_risolte(c.company_id);
    EXCEPTION WHEN OTHERS THEN
      -- un'azienda che va storta non ferma le altre
      v_esito := jsonb_build_object('errore', SQLERRM);
      RAISE WARNING '623: azienda % saltata: %', c.company_id, SQLERRM;
    END;
    v_out := v_out || jsonb_build_object('company_id', c.company_id, 'esito', v_esito);
  END LOOP;
  RETURN v_out;
END;
$function$;

REVOKE ALL ON FUNCTION public.bank_doc_chiudi_risolte_tutte() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bank_doc_chiudi_risolte_tutte() TO service_role;

-- Il giro di ogni mattina, dopo riconciliazione (05:45), fatture (07:15) e paghe (07:20).
SELECT cron.schedule('bank-doc-domande-risolte', '40 7 * * *',
                     $cron$SELECT public.bank_doc_chiudi_risolte_tutte();$cron$);

COMMIT;
