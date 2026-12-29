-- NZ_ONLY_20261229_624_domande_aperte_di_oggi.sql — solo NZ.
-- Esecuzione una tantum su dati vivi, chiesta da Patrizio il 29/12/2026
-- («verificarli uno per uno, chiuderli»). Non e' una modifica di logica: fa girare
-- subito quello che da domani fanno i cron delle 07:20 e delle 07:40.
--
-- COSA FA, in quest'ordine:
--   1. backup delle domande aperte (stato e risoluzione) prima di toccarle;
--   2. `fn_payroll_sync`: con il solutore corretto dalla 621, le sette buste di
--      VALMONTONE ottobre trovano finalmente le loro due disposizioni (6 bonifici
--      il 09/11 per 7.082,43 € e 1 bonifico il 10/11 per 70,43 €);
--   3. `bank_doc_questions_chiudi_risolte`: chiude le domande il cui problema non
--      esiste piu', scrivendo cosa le ha risolte.
--
-- ATTESO: si chiudono tre domande (le due disposizioni e le buste di Valmontone).
-- Le altre cinque restano aperte, perche' il loro problema c'e' ancora davvero:
--   - Trenitalia 13,20 € pagata due volte (serve la contabile del bonifico);
--   - i due residui dell'addebito carta (3,29 € e 72,49 €), invariati;
--   - la disposizione del 12/11 da 918,66 € (la busta di quell'importo risulta
--     gia' pagata dalla disposizione del 09/11: questo e' un altro pagamento);
--   - la disposizione del 10/12 da 1.800,00 € (nessuna busta corrisponde).
--
-- Rollback: NZ_ONLY_20261229_624_domande_aperte_di_oggi_ROLLBACK.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_domande_624_20261229 AS
SELECT q.id, q.kind, q.subject_key, q.status, q.resolution, q.resolved_at, q.updated_at
  FROM public.bank_document_questions q
 WHERE q.status = 'aperta';
REVOKE ALL ON public._bkp_domande_624_20261229 FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_domande_624_20261229 ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_prima int;
  v_sync  jsonb;
  v_chiud jsonb;
  v_dopo  int;
BEGIN
  SELECT count(*) INTO v_prima FROM public.bank_document_questions WHERE status = 'aperta';

  SELECT public.fn_payroll_sync('00000000-0000-0000-0000-000000000001'::uuid) INTO v_sync;
  RAISE NOTICE '624: abbinamento paghe = %', v_sync;

  SELECT public.bank_doc_questions_chiudi_risolte('00000000-0000-0000-0000-000000000001'::uuid) INTO v_chiud;
  RAISE NOTICE '624: domande chiuse = %', v_chiud;

  SELECT count(*) INTO v_dopo FROM public.bank_document_questions WHERE status = 'aperta';
  RAISE NOTICE '624: domande aperte da % a %', v_prima, v_dopo;
END $$;

COMMIT;
