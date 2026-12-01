-- =============================================================================
-- ROLLBACK NZ_ONLY 509 — la nota di credito 142 torna una rata sola
-- =============================================================================
-- Si ferma se una delle due metà è stata agganciata nel frattempo a un movimento,
-- chiusa a mano o usata in una riga di distinta: in quel caso il ripristino
-- toglierebbe un aggancio vero, e va guardato a mano.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_r1 uuid;
  v_r2 uuid;
BEGIN
  SELECT p.id INTO v_r1 FROM public.payables p JOIN public.suppliers s ON s.id = p.supplier_id
   WHERE s.vat_number = '03507621211' AND p.invoice_number = '142NC2026'
     AND p.installment_number = 1 AND p.installment_total = 2
     AND COALESCE(p.status::text,'') <> 'annullato';
  SELECT p.id INTO v_r2 FROM public.payables p JOIN public.suppliers s ON s.id = p.supplier_id
   WHERE s.vat_number = '03507621211' AND p.invoice_number = '142NC2026'
     AND p.installment_number = 2 AND p.installment_total = 2
     AND COALESCE(p.status::text,'') <> 'annullato';
  IF v_r1 IS NULL OR v_r2 IS NULL THEN
    RAISE EXCEPTION 'Rollback 509: non trovo le due meta'', la 509 non risulta applicata';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.id IN (v_r1, v_r2)
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION 'Rollback 509: una delle due meta'' e'' stata usata, fermarsi e guardarla';
  END IF;

  -- la rata 1 torna intera
  UPDATE public.payables
     SET gross_amount = (SELECT b.gross_amount FROM public._bkp_sba_nc142_20261201 b WHERE b.id = v_r1),
         net_amount   = (SELECT b.net_amount   FROM public._bkp_sba_nc142_20261201 b WHERE b.id = v_r1),
         vat_amount   = (SELECT b.vat_amount   FROM public._bkp_sba_nc142_20261201 b WHERE b.id = v_r1),
         installment_number = 1,
         installment_total = 1,
         notes = (SELECT b.notes FROM public._bkp_sba_nc142_20261201 b WHERE b.id = v_r1),
         updated_at = now()
   WHERE id = v_r1;

  -- la seconda meta' esce di scena, senza essere cancellata
  UPDATE public.payables
     SET previous_status = status,
         status = 'annullato',
         notes = COALESCE(notes || ' | ', '') || '01/12/2026: annullata dal rollback della 509.',
         updated_at = now()
   WHERE id = v_r2;
END $$;

COMMIT;
