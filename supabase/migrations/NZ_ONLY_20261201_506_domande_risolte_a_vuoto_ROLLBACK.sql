-- =============================================================================
-- ROLLBACK NZ_ONLY 506 — le due domande tornano aperte
-- =============================================================================
-- Rimette in elenco due domande il cui lavoro e' gia' fatto: serve solo se la
-- chiusura si e' rivelata sbagliata. Solo `status`, `resolution`, `resolved_at`.
-- =============================================================================

BEGIN;

DO $$
DECLARE v_bkp int;
BEGIN
  SELECT count(*) INTO v_bkp FROM public._bkp_domande_chiuse_20261201;
  IF v_bkp = 0 THEN
    RAISE EXCEPTION 'Rollback 506: backup assente o vuoto';
  END IF;
END $$;

UPDATE public.bank_document_questions q
   SET status = b.status,
       resolution = b.resolution,
       resolved_at = b.resolved_at,
       updated_at = now()
  FROM public._bkp_domande_chiuse_20261201 b
 WHERE q.id = b.id
   AND q.status <> b.status;

COMMIT;
