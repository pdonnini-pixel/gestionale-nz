-- ROLLBACK della NZ_ONLY_20261230_647. Solo UPDATE. Si ferma se una rata e' cambiata dopo
-- (pagata, chiusa, importo diverso): in quel caso il centesimo e' gia' stato usato.
BEGIN;
DO $$
DECLARE v_n int;
BEGIN
  UPDATE public.payables p SET vat_amount = b.vat_amount, gross_amount = b.gross_amount, amount_paid = b.amount_paid, notes = b.notes
    FROM public._bkp_647_rate b
   WHERE b.id = p.id AND abs(p.gross_amount - b.gross_amount) = 0.01 AND abs(COALESCE(p.amount_paid, 0) - COALESCE(b.amount_paid, 0)) <= 0.01
     AND p.bank_transaction_id IS NOT DISTINCT FROM b.bank_transaction_id
     AND NOT COALESCE(p.closed_manually, false) AND NOT COALESCE(p.is_provisional_paid, false);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 6 THEN RAISE EXCEPTION '647 rollback: rate intatte % su 6', v_n; END IF;
END $$;
COMMIT;
