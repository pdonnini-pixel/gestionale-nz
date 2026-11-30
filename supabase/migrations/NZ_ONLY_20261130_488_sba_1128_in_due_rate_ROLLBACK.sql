-- =============================================================================
-- ROLLBACK di NZ_ONLY_20261130_488_sba_1128_in_due_rate (solo NZ)
-- Rimette la 1128FV2026 a rata unica: la prima rata torna come nel backup e la
-- seconda, creata dalla 488, viene ANNULLATA (non cancellata: resta la storia).
-- Si ferma se una delle due rate e' stata pagata o agganciata a un movimento.
-- =============================================================================

BEGIN;

DO $$
DECLARE v_bad int; v_bkp int;
BEGIN
  SELECT count(*) INTO v_bkp FROM public._bkp_sba_1128_20261130;
  IF v_bkp <> 1 THEN
    RAISE EXCEPTION 'Rollback 488: nel backup attesa 1 riga, trovate %', v_bkp;
  END IF;
  SELECT count(*) INTO v_bad FROM public.payables p
   WHERE p.supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414'
     AND p.invoice_number = '1128FV2026'
     AND (COALESCE(p.amount_paid, 0) <> 0 OR p.bank_transaction_id IS NOT NULL);
  IF v_bad <> 0 THEN
    RAISE EXCEPTION 'Rollback 488: % rate hanno pagamenti o agganci, ripristino fermato', v_bad;
  END IF;
END $$;

-- La rata 2 creata dalla 488 (quella che non sta nel backup) esce di scena.
UPDATE public.payables p
   SET previous_status = p.status, status = 'annullato',
       notes = COALESCE(p.notes || ' | ', '')
               || '30/11/2026: annullata dal rollback della 488, la fattura torna a rata unica.',
       updated_at = now()
 WHERE p.supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414'
   AND p.invoice_number = '1128FV2026'
   AND NOT EXISTS (SELECT 1 FROM public._bkp_sba_1128_20261130 b WHERE b.id = p.id);

UPDATE public.payables p
   SET gross_amount = b.gross_amount, net_amount = b.net_amount, vat_amount = b.vat_amount,
       due_date = b.due_date, original_due_date = b.original_due_date,
       installment_number = b.installment_number, installment_total = b.installment_total,
       status = b.status, previous_status = b.previous_status, notes = b.notes,
       updated_at = now()
  FROM public._bkp_sba_1128_20261130 b
 WHERE p.id = b.id;

COMMIT;
