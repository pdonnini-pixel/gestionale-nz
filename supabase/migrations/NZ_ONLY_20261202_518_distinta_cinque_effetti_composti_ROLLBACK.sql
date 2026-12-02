-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_518 — i cinque effetti tornano da comporre
-- ORDINE: questo rollback va eseguito PER PRIMO, prima di quelli di 513, 514,
-- 515, 516 e 517: quelle migration hanno preparato le rate che la 518 ha poi
-- composto, e annullarle prima lascerebbe rate compensate senza il loro effetto.
-- Solo UPDATE sulle rate; le righe di `payable_actions` della 518 restano come
-- storico e se ne aggiunge una che dice che la composizione e' stata annullata.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_distinta CONSTANT uuid := '7d739331-f9ba-4849-aed0-b62505b9fcc5';
  v_righe CONSTANT int[] := ARRAY[2, 3, 5, 14, 17];
  v_ids uuid[];
  v_quando timestamptz;
  v_pid uuid;
BEGIN
  SELECT array_agg(x) INTO v_ids
    FROM (SELECT unnest(l.matched_payable_ids) AS x
            FROM public.riba_distinta_lines l
           WHERE l.distinta_id = v_distinta AND l.row_no = ANY (v_righe)) t;

  IF v_ids IS NULL THEN
    RAISE NOTICE 'ROLLBACK 518: nessuna riga composta, non faccio niente';
    RETURN;
  END IF;

  -- Quando ha scritto la 518: lo dice il suo stesso registro.
  SELECT min(a.performed_at) INTO v_quando
    FROM public.payable_actions a
   WHERE a.payable_id = ANY (v_ids)
     AND a.note LIKE '%migration 518 del 02/12/2026%';
  IF v_quando IS NULL THEN
    RAISE EXCEPTION 'ROLLBACK 518: non trovo nel registro quando la 518 ha scritto, fermarsi';
  END IF;

  -- Se dopo la 518 e' successo altro, non si torna indietro alla cieca.
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.id = ANY (v_ids) AND p.bank_transaction_id IS NOT NULL) THEN
    RAISE EXCEPTION 'ROLLBACK 518: una rata e'' stata agganciata a un movimento della banca, '
                    'fermarsi: va prima sciolta la riconciliazione';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.id = ANY (v_ids) AND p.updated_at > v_quando + interval '1 minute') THEN
    RAISE EXCEPTION 'ROLLBACK 518: una rata e'' stata modificata dopo la 518, fermarsi e guardarla';
  END IF;

  -- I collegamenti delle note: solo quelli che ha scritto la 518, cioe' verso la
  -- fattura che lei ha scelto e dal momento in cui ha scritto.
  UPDATE public.payable_credit_note_links cl
     SET status = 'annullato', applied_at = NULL
    FROM public.riba_distinta_lines l
   WHERE l.distinta_id = v_distinta AND l.row_no = ANY (v_righe)
     AND cl.payable_id = l.matched_payable_id
     AND cl.credit_note_payable_id = ANY (v_ids)
     AND cl.created_by IS NULL
     AND cl.applied_at >= v_quando;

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

  FOREACH v_pid IN ARRAY v_ids LOOP
    INSERT INTO public.payable_actions (payable_id, action_type, amount, note, performed_at)
    VALUES (v_pid, 'annullo_composizione_riba', 0,
            'Composizione della distinta RiBa annullata (rollback della migration 518)', now());
  END LOOP;

  UPDATE public.riba_distinta_lines
     SET matched_payable_ids = NULL, matched_payable_id = NULL, match_status = 'unmatched'
   WHERE distinta_id = v_distinta AND row_no = ANY (v_righe);

  RAISE NOTICE 'ROLLBACK 518: cinque righe di nuovo da comporre, % rate riaperte', array_length(v_ids, 1);
END $$;

COMMIT;
