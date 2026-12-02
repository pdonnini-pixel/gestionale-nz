-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_520 — le cinque domande tornano aperte
-- =============================================================================

BEGIN;

UPDATE public.bank_document_questions
   SET status = 'aperta', resolution = NULL, resolved_at = NULL, updated_at = now()
 WHERE riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5'
   AND status = 'risolta'
   AND resolution LIKE 'Risolta il 02/12/2026%';

COMMIT;
