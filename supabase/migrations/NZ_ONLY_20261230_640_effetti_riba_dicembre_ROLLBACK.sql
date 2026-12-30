-- ROLLBACK della NZ_ONLY_20261230_640. Solo prima che la banca abbia addebitato gli
-- effetti: se una rata ha gia' un movimento si ferma.
BEGIN;
DO $$
DECLARE v_dist uuid; v_cols text;
BEGIN
  SELECT id INTO STRICT v_dist FROM public.riba_distinte WHERE content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682';
  IF EXISTS (SELECT 1 FROM public.riba_distinta_lines l JOIN public.payables p ON p.id = ANY (l.matched_payable_ids)
              WHERE l.distinta_id = v_dist AND (p.bank_transaction_id IS NOT NULL OR l.match_status = 'confirmed'))
  THEN RAISE EXCEPTION '640 rollback: la distinta e'' gia'' stata applicata o addebitata'; END IF;

  -- Le quattro rate devono essere ancora come le ha lasciate la 640.
  IF (SELECT count(*) FROM public.payables p JOIN public._bkp_640_rate b ON b.id = p.id
       WHERE p.closed_manually AND p.payment_date = DATE '2026-12-31'
         AND (p.invoice_number, p.gross_amount, p.amount_paid) IN (('1/470', 43340.74, 369.66), ('1/250', -369.66, -369.66),
                                                                   ('890FV2026', 6334.85, 247.05), ('142NC2026', -247.05, -247.05))) <> 4
  THEN RAISE EXCEPTION '640 rollback: una delle quattro rate e'' cambiata dopo la correzione'; END IF;

  DELETE FROM public.payable_credit_note_links WHERE origin = 'compensazione'
     AND payable_id IN (SELECT id FROM public._bkp_640_rate) AND credit_note_payable_id IN (SELECT id FROM public._bkp_640_rate);
  UPDATE public.payables p SET net_amount = b.net_amount, vat_amount = b.vat_amount, gross_amount = b.gross_amount, amount_paid = b.amount_paid,
         payment_date = b.payment_date, closed_manually = b.closed_manually, manual_close_reason = b.manual_close_reason,
         payment_bank_account_id = b.payment_bank_account_id, notes = b.notes, status = b.status
    FROM public._bkp_640_rate b WHERE b.id = p.id;
  INSERT INTO public.payable_actions (payable_id, action_type, note, operator_name, performed_at)
  SELECT id, 'annullo_compensazione_nc', 'Annullata la correzione 640', 'Rollback 640', now() FROM public._bkp_640_rate;

  UPDATE public.import_documents i SET reference_table = b.reference_table, reference_id = b.reference_id, funzione = b.funzione, source = b.source
    FROM public._bkp_640_archivio b WHERE b.id = i.id;
  DELETE FROM public.riba_distinta_lines WHERE distinta_id = v_dist;
  DELETE FROM public.riba_distinte WHERE id = v_dist;

  -- I 27 movimenti tornano con i loro id, poi le righe dell'estratto ci si riagganciano.
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO v_cols
    FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bank_transactions' AND is_generated = 'NEVER';
  EXECUTE format('INSERT INTO public.bank_transactions (%s) SELECT %s FROM public._bkp_640_movimenti', v_cols, v_cols);
  UPDATE public.bank_statement_lines l SET bank_transaction_id = b.bank_transaction_id FROM public._bkp_640_righe b WHERE b.id = l.id;
  UPDATE public.bank_statements s SET status = b.status, error_message = b.error_message FROM public._bkp_640_estratto b WHERE b.id = s.id;
END $$;
COMMIT;
