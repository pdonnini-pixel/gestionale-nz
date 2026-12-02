-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_515 — TANESINI, nota 5/326 di nuovo intera
-- ORDINE: se la 518 ha composto gli effetti, va annullata PRIMA di questo file:
-- la rata 1 di questa nota e' dentro l'effetto della riga 2.
-- =============================================================================

BEGIN;

DO $$
BEGIN
  -- Il guard vale su TUTTE le rate della nota, non solo sulla seconda meta'.
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '02206840395' AND p.invoice_number = '5/326'
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR COALESCE(p.amount_paid, 0) <> 0
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids))
                     OR EXISTS (SELECT 1 FROM public.payable_credit_note_links cl
                                 WHERE cl.credit_note_payable_id = p.id AND cl.status = 'applied'))) THEN
    RAISE EXCEPTION 'ROLLBACK 515: una meta'' della nota 5/326 e'' gia'' impegnata: annullare prima '
                    'la 518, poi riprovare';
  END IF;

  DELETE FROM public.payables
   WHERE supplier_vat = '02206840395' AND invoice_number = '5/326' AND installment_number = 2;

  UPDATE public.payables
     SET gross_amount = -43.92, net_amount = -36.00, vat_amount = -7.92,
         installment_number = 1, installment_total = 1, updated_at = now()
   WHERE supplier_vat = '02206840395' AND invoice_number = '5/326';

  RAISE NOTICE 'ROLLBACK 515: la nota 5/326 e'' di nuovo una sola da -43,92';
END $$;

COMMIT;
