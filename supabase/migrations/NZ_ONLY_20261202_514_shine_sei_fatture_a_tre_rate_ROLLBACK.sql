-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_514 — SHINE, le sei fatture tornano a una rata
-- Rimette la situazione lasciata dalla migration 500: rata 1 con l'importo intero
-- al 31/12/2026, rate 2 e 3 annullate. Solo UPDATE.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_fatture CONSTANT text[] := ARRAY['1587/26','1597/26','1783/26','1804/26','1873/26','1874/26'];
  v_tocche int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '05363951210' AND p.invoice_number = ANY (v_fatture)
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION 'ROLLBACK 514: una rata e'' gia'' impegnata, fermarsi e guardarla';
  END IF;

  UPDATE public.payables p
     SET gross_amount = CASE WHEN p.installment_number = 1
            THEN (SELECT round(sum(b.gross_amount), 2) FROM public._bkp_shine_rata_unica_20261201 b
                   WHERE b.invoice_number = p.invoice_number) ELSE p.gross_amount END,
         net_amount = CASE WHEN p.installment_number = 1
            THEN (SELECT round(sum(b.net_amount), 2) FROM public._bkp_shine_rata_unica_20261201 b
                   WHERE b.invoice_number = p.invoice_number) ELSE p.net_amount END,
         vat_amount = CASE WHEN p.installment_number = 1
            THEN (SELECT round(sum(b.vat_amount), 2) FROM public._bkp_shine_rata_unica_20261201 b
                   WHERE b.invoice_number = p.invoice_number) ELSE p.vat_amount END,
         installment_total = CASE WHEN p.installment_number = 1 THEN 1 ELSE p.installment_total END,
         status = CASE WHEN p.installment_number = 1 THEN p.status ELSE 'annullato' END,
         amount_paid = CASE WHEN p.installment_number = 1 THEN p.amount_paid ELSE 0 END,
         due_date = DATE '2026-12-31',
         updated_at = now()
   WHERE p.supplier_vat = '05363951210' AND p.invoice_number = ANY (v_fatture);
  GET DIAGNOSTICS v_tocche = ROW_COUNT;

  RAISE NOTICE 'ROLLBACK 514: % rate riportate allo stato della migration 500', v_tocche;
END $$;

COMMIT;
