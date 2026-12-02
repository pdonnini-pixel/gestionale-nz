-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_515 — TANESINI, nota 5/326 di nuovo intera
-- =============================================================================

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '02206840395' AND p.invoice_number = '5/326'
                AND p.installment_number = 2
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION 'ROLLBACK 515: la seconda meta'' e'' gia'' impegnata, fermarsi e guardarla';
  END IF;

  DELETE FROM public.payables
   WHERE supplier_vat = '02206840395' AND invoice_number = '5/326' AND installment_number = 2;

  UPDATE public.payables
     SET gross_amount = -43.92, net_amount = -36.00, vat_amount = -7.92,
         installment_number = 1, installment_total = 1, updated_at = now()
   WHERE supplier_vat = '02206840395' AND invoice_number = '5/326';

  RAISE NOTICE 'ROLLBACK 515: la nota 5/326 e'' di nuovo una sola da -43,92';
END $$;

COMMIT;
