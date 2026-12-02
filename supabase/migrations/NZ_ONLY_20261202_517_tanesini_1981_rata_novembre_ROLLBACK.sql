-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_517 — TANESINI, 8/1981 di nuovo in due rate
-- =============================================================================

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '02206840395' AND p.invoice_number = '8/1981'
                AND p.installment_number IN (2, 3)
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION 'ROLLBACK 517: la rata 2 o la 3 sono gia'' impegnate, fermarsi e guardarle';
  END IF;

  DELETE FROM public.payables
   WHERE supplier_vat = '02206840395' AND invoice_number = '8/1981' AND installment_number = 3;

  UPDATE public.payables
     SET gross_amount = 267.79, net_amount = 219.50, vat_amount = 48.29,
         amount_paid = CASE WHEN amount_paid > 0 THEN 267.79 ELSE amount_paid END,
         amount_remaining = CASE WHEN amount_paid > 0 THEN 0 ELSE 267.79 END,
         installment_total = 2, updated_at = now()
   WHERE supplier_vat = '02206840395' AND invoice_number = '8/1981' AND installment_number = 2;

  UPDATE public.payables SET installment_total = 2, updated_at = now()
   WHERE supplier_vat = '02206840395' AND invoice_number = '8/1981' AND installment_number = 1;

  RAISE NOTICE 'ROLLBACK 517: la 8/1981 e'' di nuovo in due rate da 267,79';
END $$;

COMMIT;
