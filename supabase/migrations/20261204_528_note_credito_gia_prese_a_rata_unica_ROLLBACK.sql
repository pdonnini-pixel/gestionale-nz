-- =============================================================================
-- ROLLBACK della 20261204_528 — le note tornano a rata unica
-- Rimette le righe come stavano (dal backup) e toglie le rate create, ma solo
-- se nessuna di loro e' stata nel frattempo impegnata.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_tolte int;  v_rimesse int;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.payables p
     JOIN public._bkp_note_credito_rate_20261204 b ON b.electronic_invoice_id = p.electronic_invoice_id
     WHERE (p.bank_transaction_id IS NOT NULL
            OR coalesce(p.closed_manually, false)
            OR coalesce(p.amount_paid, 0) <> 0
            OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl WHERE p.id = ANY (rl.matched_payable_ids))
            OR EXISTS (SELECT 1 FROM public.payable_credit_note_links cl
                        WHERE cl.credit_note_payable_id = p.id AND cl.status = 'applied'))) THEN
    RAISE EXCEPTION 'ROLLBACK 528: una delle rate e'' gia'' impegnata, fermarsi e guardarla';
  END IF;

  DELETE FROM public.payables p
   USING public._bkp_note_credito_rate_20261204 b
   WHERE p.electronic_invoice_id = b.electronic_invoice_id
     AND p.id <> b.id;
  GET DIAGNOSTICS v_tolte = ROW_COUNT;

  UPDATE public.payables p
     SET gross_amount = b.gross_amount, net_amount = b.net_amount, vat_amount = b.vat_amount,
         amount_remaining = b.amount_remaining, due_date = b.due_date,
         original_due_date = b.original_due_date,
         installment_number = b.installment_number, installment_total = b.installment_total,
         notes = b.notes, updated_at = now()
    FROM public._bkp_note_credito_rate_20261204 b
   WHERE b.id = p.id;
  GET DIAGNOSTICS v_rimesse = ROW_COUNT;

  RAISE NOTICE 'ROLLBACK 528: tolte % rate, rimesse % note a rata unica', v_tolte, v_rimesse;
END $$;

COMMIT;
