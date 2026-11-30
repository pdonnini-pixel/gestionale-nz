-- =============================================================================
-- ROLLBACK NZ_ONLY 493 — le domande tornano al testo di prima
-- =============================================================================
-- Rimette il testo vecchio delle 7 domande e le righe di distinta come erano.
-- Le domande nel frattempo risolte non si riaprono: si tocca solo chi e' ancora
-- aperta.
-- =============================================================================

BEGIN;

UPDATE public.bank_document_questions q
   SET question = b.question, updated_at = now()
  FROM public._bkp_riba_domande_20261130 b
 WHERE q.id = b.id AND q.status = 'aperta';

UPDATE public.riba_distinta_lines rl
   SET matched_supplier_id = b.matched_supplier_id,
       note = b.note
  FROM public._bkp_riba_righe_20261130 b
 WHERE rl.id = b.id;

COMMIT;
