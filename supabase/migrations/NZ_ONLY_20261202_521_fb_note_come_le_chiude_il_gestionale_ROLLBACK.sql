-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_521 — le sette note tornano come le aveva
-- lasciate la 516 (status `pagato`, amount_paid negativo, nessun collegamento).
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_vat  CONSTANT text := '03612621213';
  v_note CONSTANT text[] := ARRAY['4731','4767','5068','5525','5542','5661','5664'];
BEGIN
  UPDATE public.payable_credit_note_links cl
     SET status = 'annullato', applied_at = NULL
    FROM public.payables p
   WHERE p.id = cl.credit_note_payable_id
     AND p.supplier_vat = v_vat AND p.invoice_number = ANY (v_note)
     AND cl.created_by IS NULL;

  UPDATE public.payables
     SET status = 'pagato',
         amount_paid = gross_amount,
         amount_remaining = 0,
         closed_manually = false,
         manual_close_reason = NULL,
         payment_date = DATE '2026-11-30',
         updated_at = now()
   WHERE supplier_vat = v_vat AND invoice_number = ANY (v_note);

  RAISE NOTICE 'ROLLBACK 521: note di nuovo come dopo la 516';
END $$;

COMMIT;
