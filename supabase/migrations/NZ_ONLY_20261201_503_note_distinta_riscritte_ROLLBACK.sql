-- =============================================================================
-- ROLLBACK NZ_ONLY 503 — le note tornano al testo del giorno del caricamento
-- =============================================================================
-- Rimette note che citano numeri non piu' veri (S.B.A. a quattro rate, SHINE a sei):
-- serve solo se la riscrittura si e' rivelata sbagliata. Solo il campo `note`.
-- =============================================================================

BEGIN;

DO $$
DECLARE v_bkp int;
BEGIN
  SELECT count(*) INTO v_bkp FROM public._bkp_note_distinta_20261201;
  IF v_bkp = 0 THEN
    RAISE EXCEPTION 'Rollback 503: backup assente o vuoto';
  END IF;
END $$;

UPDATE public.riba_distinta_lines rl
   SET note = b.note
  FROM public._bkp_note_distinta_20261201 b
 WHERE rl.id = b.id
   AND COALESCE(rl.note, '') <> COALESCE(b.note, '');

COMMIT;
