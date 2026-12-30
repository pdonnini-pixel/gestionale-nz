-- ROLLBACK della NZ_ONLY_20261230_641. Si ferma se la banca ha gia' addebitato uno dei
-- quattro effetti o se una rata e' stata toccata dopo. Le rate nate dalla divisione
-- diventano `annullato`, non si cancellano. Va eseguito PRIMA del rollback della 640.
BEGIN;
DO $$
DECLARE v_n int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.riba_distinta_lines l JOIN public._bkp_641_righe b ON b.id = l.id
              LEFT JOIN public.payables p ON p.id = ANY (l.matched_payable_ids)
             WHERE l.match_status <> 'matched' OR p.bank_transaction_id IS NOT NULL OR COALESCE(p.is_provisional_paid, false))
  THEN RAISE EXCEPTION '641 rollback: un effetto e'' gia'' stato pagato o confermato'; END IF;
  SELECT count(*) INTO v_n FROM public.payables p JOIN public._bkp_641_rate b ON b.id = p.id
   WHERE p.closed_manually AND p.manual_close_reason IS NOT NULL
     AND ((p.gross_amount < 0 AND p.amount_paid = p.gross_amount)
       OR (p.gross_amount > 0 AND p.amount_paid = (SELECT sum(l.amount) FROM public.payable_credit_note_links l
             WHERE l.payable_id = p.id AND l.status = 'applied' AND l.origin = 'compensazione')));
  IF v_n <> 10 THEN RAISE EXCEPTION '641 rollback: rate intatte % su 10', v_n; END IF;
  IF EXISTS (SELECT 1 FROM public.payables p JOIN public._bkp_641_nuove n ON n.id = p.id
              WHERE COALESCE(p.amount_paid, 0) <> 0 OR COALESCE(p.closed_manually, false) OR p.bank_transaction_id IS NOT NULL
                 OR EXISTS (SELECT 1 FROM public.riba_distinta_lines l WHERE p.id = ANY (l.matched_payable_ids)))
  THEN RAISE EXCEPTION '641 rollback: una rata nuova e'' gia'' stata usata'; END IF;

  UPDATE public.payable_credit_note_links SET status = 'cancelled', applied_at = NULL
   WHERE origin = 'compensazione' AND payable_id IN (SELECT id FROM public._bkp_641_rate)
     AND credit_note_payable_id IN (SELECT id FROM public._bkp_641_rate);
  UPDATE public.riba_distinta_lines l SET match_status = b.match_status, matched_payable_ids = b.matched_payable_ids,
         matched_payable_id = b.matched_payable_id, matched_supplier_id = b.matched_supplier_id, note = b.note
    FROM public._bkp_641_righe b WHERE b.id = l.id;
  UPDATE public.payables SET status = 'annullato', notes = concat_ws(E'\n', notes, 'Annullata dal rollback 641.')
   WHERE id IN (SELECT id FROM public._bkp_641_nuove);
  UPDATE public.payables p SET net_amount = b.net_amount, vat_amount = b.vat_amount, gross_amount = b.gross_amount,
         amount_paid = b.amount_paid, payment_date = b.payment_date, closed_manually = b.closed_manually,
         manual_close_reason = b.manual_close_reason, payment_bank_account_id = b.payment_bank_account_id,
         installment_total = b.installment_total, due_date = b.due_date, notes = b.notes, status = b.status
    FROM public._bkp_641_rate b WHERE b.id = p.id;
  INSERT INTO public.payable_actions (payable_id, action_type, note, operator_name, performed_at)
  SELECT id, 'annullo_compensazione_nc', 'Annullata la correzione 641', 'Rollback 641', now() FROM public._bkp_641_rate;
  UPDATE public.riba_distinte d SET matched_count = (SELECT count(*) FROM public.riba_distinta_lines
     WHERE distinta_id = d.id AND match_status = 'matched') WHERE d.id IN (SELECT distinta_id FROM public._bkp_641_righe);
END $$;
COMMIT;
