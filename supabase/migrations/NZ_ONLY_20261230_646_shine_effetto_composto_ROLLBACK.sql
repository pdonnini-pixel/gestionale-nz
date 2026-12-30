-- ROLLBACK della NZ_ONLY_20261230_646. Solo UPDATE. Si ferma se l'effetto e' gia' stato
-- addebitato o se una delle sei rate e' stata usata. Va eseguito PRIMA del rollback della 640.
BEGIN;
DO $$
DECLARE v_n int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.riba_distinta_lines l JOIN public._bkp_646_riga b ON b.id = l.id
              LEFT JOIN public.payables p ON p.id = ANY (l.matched_payable_ids)
             WHERE l.match_status <> 'matched' OR p.bank_transaction_id IS NOT NULL OR COALESCE(p.is_provisional_paid, false))
  THEN RAISE EXCEPTION '646 rollback: l''effetto e'' gia'' stato pagato o confermato'; END IF;
  IF EXISTS (SELECT 1 FROM public.payables p JOIN public._bkp_646_rate b ON b.id = p.id
              WHERE COALESCE(p.amount_paid, 0) <> 0 OR COALESCE(p.closed_manually, false) OR p.bank_transaction_id IS NOT NULL
                 OR p.installment_total <> 3
                 OR EXISTS (SELECT 1 FROM public.riba_distinta_lines l WHERE p.id = ANY (l.matched_payable_ids)
                             AND l.id NOT IN (SELECT id FROM public._bkp_646_riga)))
  THEN RAISE EXCEPTION '646 rollback: una rata e'' gia'' stata usata'; END IF;
  UPDATE public.riba_distinta_lines l SET match_status = b.match_status, matched_payable_ids = b.matched_payable_ids,
         matched_payable_id = b.matched_payable_id, matched_supplier_id = b.matched_supplier_id, note = b.note
    FROM public._bkp_646_riga b WHERE b.id = l.id;
  UPDATE public.payables p SET gross_amount = b.gross_amount, net_amount = b.net_amount, vat_amount = b.vat_amount,
         installment_total = b.installment_total, due_date = b.due_date, notes = b.notes, status = b.status
    FROM public._bkp_646_rate b WHERE b.id = p.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 6 THEN RAISE EXCEPTION '646 rollback: toccate % rate invece di 6', v_n; END IF;
  UPDATE public.riba_distinte d SET matched_count = (SELECT count(*) FROM public.riba_distinta_lines
     WHERE distinta_id = d.id AND match_status = 'matched') WHERE d.id IN (SELECT distinta_id FROM public._bkp_646_riga);
END $$;
COMMIT;
