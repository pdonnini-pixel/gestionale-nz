-- =============================================================================
-- ROLLBACK NZ_ONLY 500 — SHINE torna alle tre rate con la stessa scadenza
-- =============================================================================
-- Attenzione: rimette lo stato che rende le rate interscambiabili e che il
-- 01/12/2026 ha reso impossibile comporre l'effetto della distinta. Serve solo se
-- la 500 si e' rivelata un errore mio.
-- Solo UPDATE dal backup. Si ferma se nel frattempo una rata ha preso un movimento
-- bancario o e' stata chiusa a mano.
-- =============================================================================

BEGIN;

DO $$
DECLARE v_bad int; v_bkp int;
BEGIN
  SELECT count(*) INTO v_bkp FROM public._bkp_shine_rata_unica_20261201;
  IF v_bkp = 0 THEN
    RAISE EXCEPTION 'Rollback 500: backup assente o vuoto';
  END IF;
  SELECT count(*) INTO v_bad
    FROM public.payables p
    JOIN public._bkp_shine_rata_unica_20261201 b ON b.id = p.id
   WHERE (p.bank_transaction_id IS NOT NULL AND b.bank_transaction_id IS NULL)
      OR (COALESCE(p.closed_manually,false) AND NOT COALESCE(b.closed_manually,false));
  IF v_bad <> 0 THEN
    RAISE EXCEPTION 'Rollback 500: % rate hanno preso un movimento o sono state chiuse a mano', v_bad;
  END IF;
END $$;

UPDATE public.payables p
   SET gross_amount = b.gross_amount,
       net_amount = b.net_amount,
       vat_amount = b.vat_amount,
       installment_number = b.installment_number,
       installment_total = b.installment_total,
       status = b.status,
       previous_status = b.previous_status,
       amount_paid = b.amount_paid,
       payment_date = b.payment_date,
       is_provisional_paid = b.is_provisional_paid,
       provisional_paid_at = b.provisional_paid_at,
       notes = b.notes,
       updated_at = now()
  FROM public._bkp_shine_rata_unica_20261201 b
 WHERE p.id = b.id;

INSERT INTO public.payable_actions (payable_id, action_type, amount, note, performed_at)
SELECT b.id, 'ricalcolo_piano', b.gross_amount,
       'SHINE ' || b.invoice_number || ': ripristino delle tre rate (rollback 500)', now()
  FROM public._bkp_shine_rata_unica_20261201 b;

COMMIT;
