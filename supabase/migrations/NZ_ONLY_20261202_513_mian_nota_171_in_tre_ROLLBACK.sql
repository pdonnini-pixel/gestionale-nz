-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_513 — MIAN, nota 171 di nuovo in una rata sola
-- Riporta la nota com'era: una rata da -348,31 € con scadenza 11/09/2026.
-- Le rate 2 e 3 nate con la 513 si cancellano SOLO se non hanno impegni.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_tolte int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '09215381212' AND p.invoice_number = '171'
                AND p.installment_number > 1
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION 'ROLLBACK 513: una delle rate nuove e'' gia'' impegnata, fermarsi e guardarla';
  END IF;

  DELETE FROM public.payables
   WHERE supplier_vat = '09215381212' AND invoice_number = '171' AND installment_number > 1;
  GET DIAGNOSTICS v_tolte = ROW_COUNT;

  UPDATE public.payables
     SET gross_amount = -348.31, net_amount = -285.50, vat_amount = -62.81,
         installment_number = 1, installment_total = 1,
         due_date = DATE '2026-09-11', original_due_date = DATE '2026-09-11',
         updated_at = now()
   WHERE supplier_vat = '09215381212' AND invoice_number = '171';

  RAISE NOTICE 'ROLLBACK 513: tolte % rate, la nota 171 e'' di nuovo una sola da -348,31', v_tolte;
END $$;

COMMIT;
