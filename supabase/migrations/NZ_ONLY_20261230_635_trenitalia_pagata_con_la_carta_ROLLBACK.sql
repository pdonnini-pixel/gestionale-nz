-- ROLLBACK della NZ_ONLY_20261230_635 — rimette la fattura sul bonifico.
--
-- Da eseguire solo se si scopre che la fattura era davvero pagata col bonifico del
-- 29/09/2026 e non con la carta. Rimette aggancio, data e metodo come stavano, riapre
-- la riga di riconciliazione e la domanda.
--
-- Le tabelle _bkp_635_* non si cancellano: restano come traccia.
-- Solo NZ.

BEGIN;

UPDATE public.payables p
   SET bank_transaction_id = b.bank_transaction_id,
       payment_date = b.payment_date,
       payment_method = b.payment_method
  FROM public._bkp_635_payable b
 WHERE p.id = b.id;

UPDATE public.reconciliation_log r
   SET status = b.status, notes = b.notes
  FROM public._bkp_635_log b
 WHERE r.id = b.id;

UPDATE public.bank_document_questions q
   SET status = b.status, resolved_at = b.resolved_at, resolution = b.resolution
  FROM public._bkp_635_domande b
 WHERE q.id = b.id;

DO $$
DECLARE v_n int;
BEGIN
  SELECT count(*) INTO v_n FROM public.payables p
    JOIN public._bkp_635_payable b ON b.id = p.id
   WHERE p.bank_transaction_id IS NOT DISTINCT FROM b.bank_transaction_id;
  IF v_n <> 1 THEN RAISE EXCEPTION 'La fattura non e'' tornata com''era: %', v_n; END IF;
END $$;

COMMIT;
