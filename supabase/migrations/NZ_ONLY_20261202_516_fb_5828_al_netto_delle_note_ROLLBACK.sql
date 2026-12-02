-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_516 — GRUPPO FB come prima del 02/12/2026
-- Rimette le tre rate della 5828 a 17.904,11 e riapre le sette note di credito.
-- Legge i valori dal backup, riga per riga, per id. Solo UPDATE.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_tocche int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '03612621213'
                AND (p.invoice_number = '5828'
                     OR p.invoice_number IN ('4731','4767','5068','5525','5542','5661','5664'))
                AND (p.bank_transaction_id IS NOT NULL
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION 'ROLLBACK 516: una riga e'' gia'' agganciata a un movimento o a una distinta, fermarsi';
  END IF;

  UPDATE public.payables p
     SET gross_amount = b.gross_amount,
         net_amount = b.net_amount,
         vat_amount = b.vat_amount,
         amount_paid = b.amount_paid,
         amount_remaining = b.amount_remaining,
         status = b.status,
         payment_date = b.payment_date,
         updated_at = now()
    FROM public._bkp_fb_5828_20261202 b
   WHERE b.id = p.id
     AND (b.invoice_number = '5828'
          OR b.invoice_number IN ('4731','4767','5068','5525','5542','5661','5664'));
  GET DIAGNOSTICS v_tocche = ROW_COUNT;

  RAISE NOTICE 'ROLLBACK 516: % righe riportate allo stato del 02/12/2026', v_tocche;
END $$;

COMMIT;
