-- =============================================================================
-- ROLLBACK NZ_ONLY 504 — le domande tornano al testo del 30/11
-- =============================================================================
-- Rimette testi che citano numeri non piu' veri (SHINE a sei rate): serve solo se
-- la riscrittura si e' rivelata sbagliata. Solo il campo `question`, e solo dove e'
-- cambiato rispetto al backup.
-- =============================================================================

BEGIN;

DO $$
DECLARE v_bkp int;
BEGIN
  SELECT count(*) INTO v_bkp FROM public._bkp_domande_distinta_20261201;
  IF v_bkp = 0 THEN
    RAISE EXCEPTION 'Rollback 504: backup assente o vuoto';
  END IF;
END $$;

UPDATE public.bank_document_questions q
   SET question = b.question, updated_at = now()
  FROM public._bkp_domande_distinta_20261201 b
 WHERE q.id = b.id
   AND q.question <> b.question;

COMMIT;
