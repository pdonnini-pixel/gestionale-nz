-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261202_514 — SHINE, le sei fatture tornano a una rata
-- ORDINE: se la 518 ha composto gli effetti, va annullata PRIMA di questo file.
-- Rimette la situazione lasciata dalla migration 500: rata 1 con l'importo
-- intero alla sua data, rate 2 e 3 annullate. Legge tutto dal backup della 500
-- (`_bkp_shine_rata_unica_20261201`), non riscrive importi a mano. Solo UPDATE.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_fatture CONSTANT text[] := ARRAY['1587/26','1597/26','1783/26','1804/26','1873/26','1874/26'];
  v_quando timestamptz;
  v_tocche int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.supplier_vat = '05363951210' AND p.invoice_number = ANY (v_fatture)
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION 'ROLLBACK 514: una rata ha un movimento, una chiusura a mano o e'' dentro '
                    'un effetto: annullare prima la 518, poi riprovare';
  END IF;

  -- Quando ha scritto la 514: la nota che lascia sulle rate.
  SELECT max(p.updated_at) INTO v_quando
    FROM public.payables p
   WHERE p.supplier_vat = '05363951210' AND p.invoice_number = ANY (v_fatture)
     AND p.notes LIKE '%02/12/2026: rata%rimessa al%';
  IF v_quando IS NULL THEN
    RAISE NOTICE 'ROLLBACK 514: la 514 non risulta applicata, non faccio niente';
    RETURN;
  END IF;

  UPDATE public.payables p
     SET gross_amount = CASE WHEN p.installment_number = 1
            THEN (SELECT round(sum(b2.gross_amount), 2) FROM public._bkp_shine_rata_unica_20261201 b2
                   WHERE b2.invoice_number = p.invoice_number) ELSE b.gross_amount END,
         net_amount = CASE WHEN p.installment_number = 1
            THEN (SELECT round(sum(b2.net_amount), 2) FROM public._bkp_shine_rata_unica_20261201 b2
                   WHERE b2.invoice_number = p.invoice_number) ELSE b.net_amount END,
         vat_amount = CASE WHEN p.installment_number = 1
            THEN (SELECT round(sum(b2.vat_amount), 2) FROM public._bkp_shine_rata_unica_20261201 b2
                   WHERE b2.invoice_number = p.invoice_number) ELSE b.vat_amount END,
         -- come la 500: se la rata era chiusa in via provvisoria prende l'intero,
         -- altrimenti resta quello che aveva.
         amount_paid = CASE
            WHEN p.installment_number = 1 AND COALESCE(b.is_provisional_paid, false)
              THEN (SELECT round(sum(b2.gross_amount), 2) FROM public._bkp_shine_rata_unica_20261201 b2
                     WHERE b2.invoice_number = p.invoice_number)
            WHEN p.installment_number = 1 THEN b.amount_paid
            ELSE 0 END,
         installment_total = CASE WHEN p.installment_number = 1 THEN 1 ELSE b.installment_total END,
         status = CASE WHEN p.installment_number = 1 THEN b.status ELSE 'annullato' END,
         previous_status = b.previous_status,
         payment_date = b.payment_date,
         is_provisional_paid = b.is_provisional_paid,
         provisional_paid_at = b.provisional_paid_at,
         due_date = b.due_date,
         updated_at = now()
    FROM public._bkp_shine_rata_unica_20261201 b
   WHERE b.id = p.id
     AND b.invoice_number = ANY (v_fatture);
  GET DIAGNOSTICS v_tocche = ROW_COUNT;

  IF v_tocche <> 18 THEN
    RAISE EXCEPTION 'ROLLBACK 514: toccate % rate invece di 18, annullo', v_tocche;
  END IF;

  RAISE NOTICE 'ROLLBACK 514: 18 rate riportate allo stato della migration 500';
END $$;

COMMIT;
