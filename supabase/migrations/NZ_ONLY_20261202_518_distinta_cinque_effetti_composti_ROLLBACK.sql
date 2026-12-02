-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_518 — i cinque effetti tornano da comporre
-- Rimette le cinque righe a «unmatched», riapre le rate come stavano (dal backup)
-- e toglie i collegamenti delle note e le righe di registro scritte dalla 518.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_distinta CONSTANT uuid := '7d739331-f9ba-4849-aed0-b62505b9fcc5';
  v_righe CONSTANT int[] := ARRAY[2, 3, 5, 14, 17];
  v_ids uuid[];
BEGIN
  SELECT array_agg(x) INTO v_ids
    FROM (SELECT unnest(l.matched_payable_ids) AS x
            FROM public.riba_distinta_lines l
           WHERE l.distinta_id = v_distinta AND l.row_no = ANY (v_righe)) t;

  IF v_ids IS NOT NULL THEN
    DELETE FROM public.payable_credit_note_links
     WHERE credit_note_payable_id = ANY (v_ids) AND created_by IS NULL;

    DELETE FROM public.payable_actions
     WHERE payable_id = ANY (v_ids)
       AND note LIKE '%migration 518 del 02/12/2026%';

    UPDATE public.payables p
       SET amount_paid = b.amount_paid,
           amount_remaining = b.amount_remaining,
           status = b.status,
           payment_date = b.payment_date,
           is_provisional_paid = b.is_provisional_paid,
           payment_bank_account_id = b.payment_bank_account_id,
           closed_manually = b.closed_manually,
           manual_close_reason = b.manual_close_reason,
           updated_at = now()
      FROM public._bkp_distinta_518_20261202 b
     WHERE b.id = p.id AND p.id = ANY (v_ids);
  END IF;

  UPDATE public.riba_distinta_lines
     SET matched_payable_ids = NULL, matched_payable_id = NULL, match_status = 'unmatched'
   WHERE distinta_id = v_distinta AND row_no = ANY (v_righe);

  RAISE NOTICE 'ROLLBACK 518: cinque righe di nuovo da comporre';
END $$;

COMMIT;
