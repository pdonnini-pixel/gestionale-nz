-- =============================================================================
-- ROLLBACK della 20261204_539 — il metodo delle note torna com'era
-- =============================================================================

BEGIN;

UPDATE public.payables p
   SET payment_method = b.payment_method::public.payment_method,
       payment_method_label = b.payment_method_label,
       updated_at = now()
  FROM public._bkp_note_credito_metodo_20261204 b
 WHERE b.id = p.id;

COMMIT;
