-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_513 — MIAN, nota 171 di nuovo in una rata sola
-- ORDINE: se la 518 ha composto gli effetti, va annullata PRIMA di questo file:
-- la rata 1 di questa nota e' dentro l'effetto della riga 5, e riportarla a
-- -348,31 lascerebbe quell'effetto senza quadratura.
-- Riporta la nota com'era: una rata da -348,31 con scadenza 11/09/2026.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_tolte int;
BEGIN
  -- Il guard vale su TUTTE le rate della nota, non solo su quelle nate con la 513.
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '09215381212' AND p.invoice_number = '171'
                AND p.gross_amount < 0
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR COALESCE(p.amount_paid, 0) <> 0
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids))
                     OR EXISTS (SELECT 1 FROM public.payable_credit_note_links cl
                                 WHERE cl.credit_note_payable_id = p.id AND cl.status = 'applied'))) THEN
    RAISE EXCEPTION 'ROLLBACK 513: una rata della nota 171 e'' gia'' impegnata (movimento, chiusura, '
                    'effetto o compensazione): annullare prima la 518, poi riprovare';
  END IF;

  DELETE FROM public.payables
   WHERE supplier_vat = '09215381212' AND invoice_number = '171' AND gross_amount < 0
     AND installment_number > 1;
  GET DIAGNOSTICS v_tolte = ROW_COUNT;

  UPDATE public.payables
     SET gross_amount = -348.31, net_amount = -285.50, vat_amount = -62.81,
         installment_number = 1, installment_total = 1,
         due_date = DATE '2026-09-11', original_due_date = DATE '2026-09-11',
         updated_at = now()
   WHERE supplier_vat = '09215381212' AND invoice_number = '171' AND gross_amount < 0;

  RAISE NOTICE 'ROLLBACK 513: tolte % rate, la nota 171 e'' di nuovo una sola da -348,31', v_tolte;
END $$;

COMMIT;
