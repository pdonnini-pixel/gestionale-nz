-- =============================================================================
-- NZ_ONLY — GRUPPO FB: la nota 3797 rata 3 si chiude insieme alla 3657 rata 3
-- Applicata su NZ il 04/12/2026 via MCP col nome NZ_ONLY_20261204_537_fb_nota_3797_r3_chiusa_con_3657
-- (cosi' compare in schema_migrations e nella nota di payable_actions); rinumerata 545
-- perche' su main il 537 era gia' usato. Dati NZ-specifici: non si replica.
-- Solo UPDATE e INSERT (collegamento e registro); nessun DELETE.
-- Backup in public._bkp_fb_3797_r3_20261204.
-- =============================================================================
--
-- IL CASO. Le rate 1 e 2 della 3657 sono state incassate in coppia con le rate
-- della nota 3797 (per esempio 290,44 il 31/08: 3.205,35 - 2.914,90). La rata 3
-- della 3657 e' chiusa dalla chiusura provvisoria RiBa del 31/10/2026 e Patrizio
-- ha deciso il 04/12/2026 di lasciarla chiusa. La rata 3 della nota, che la
-- chiusura provvisoria per regola non tocca, era rimasta aperta e compariva fra
-- le note da scalare: si poteva usare su un'altra fattura.
--
-- COSA FA, con la convenzione della 521: la nota resta «nota_credito», si segna
-- closed_manually con il motivo, payment_date 31/10/2026 come la sua fattura, e
-- il collegamento alla 3657 rata 3 va in payable_credit_note_links («applied»).
--
-- GUARDIE: si ferma se la nota non e' -2.914,91 aperta e libera, se la 3657
-- rata 3 non e' chiusa, o se la nota e' gia' impegnata in un collegamento.
--
-- Rollback: NZ_ONLY_20261204_545_fb_nota_3797_r3_chiusa_con_3657_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_fb_3797_r3_20261204 AS
SELECT p.* FROM public.payables p
 WHERE p.id = 'bb177ee9-7017-4eca-b97b-ab1f66b0ab5a';
ALTER TABLE public._bkp_fb_3797_r3_20261204 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_fb_3797_r3_20261204 FROM anon, authenticated;

DO $$
DECLARE
  v_vat  CONSTANT text := '03612621213';
  v_nota CONSTANT uuid := 'bb177ee9-7017-4eca-b97b-ab1f66b0ab5a';
  v_fatt CONSTANT uuid := '1550c55f-e683-40a7-a25b-97b67e11a39d';
  v_company uuid;  v_ok int;
BEGIN
  SELECT count(*) INTO v_ok FROM public.payables p
   WHERE p.id = v_nota AND p.supplier_vat = v_vat AND p.invoice_number = '3797'
     AND p.installment_number = 3 AND round(p.gross_amount, 2) = -2914.91
     AND p.status::text = 'nota_credito' AND COALESCE(p.closed_manually, false) = false
     AND p.bank_transaction_id IS NULL;
  IF v_ok <> 1 THEN
    RAISE EXCEPTION '545: la 3797 rata 3 non e'' piu'' -2.914,91 aperta, fermarsi';
  END IF;

  SELECT p.company_id INTO v_company FROM public.payables p
   WHERE p.id = v_fatt AND p.supplier_vat = v_vat AND p.invoice_number = '3657'
     AND p.installment_number = 3 AND p.status::text = 'pagato';
  IF v_company IS NULL THEN
    RAISE EXCEPTION '545: la 3657 rata 3 non e'' chiusa, fermarsi';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payable_credit_note_links l
              WHERE l.credit_note_payable_id = v_nota
                AND l.status::text IN ('pending','applied')) THEN
    RAISE EXCEPTION '545: la nota e'' gia'' impegnata in un collegamento, fermarsi';
  END IF;

  UPDATE public.payables p
     SET closed_manually = true,
         manual_close_reason = 'Compensata nella fattura 3657 rata 3',
         payment_date = DATE '2026-10-31',
         notes = COALESCE(p.notes || ' | ', '')
                 || '04/12/2026: chiusa insieme alla 3657 rata 3, che resta chiusa per '
                 || 'decisione di Patrizio (le rate 1 e 2 sono state incassate in coppia).',
         updated_at = now()
   WHERE p.id = v_nota;

  INSERT INTO public.payable_credit_note_links
    (company_id, payable_id, credit_note_payable_id, amount, status, created_by, applied_at)
  VALUES (v_company, v_fatt, v_nota, 2914.91, 'applied', NULL, now())
  ON CONFLICT (payable_id, credit_note_payable_id)
    DO UPDATE SET status = 'applied', amount = EXCLUDED.amount, applied_at = now();

  INSERT INTO public.payable_actions (payable_id, action_type, amount, note, operator_name, performed_at)
  VALUES (v_nota, 'abbinamento_nc_riba', 2914.91,
          'Nota di credito chiusa con la fattura 3657 rata 3 (migration NZ_ONLY_20261204_545)',
          'Claude Code', now());

  RAISE NOTICE '545: 3797 rata 3 chiusa e collegata alla 3657 rata 3';
END $$;

COMMIT;

-- VERIFICA
--   SELECT status, closed_manually, manual_close_reason FROM public.payables
--    WHERE id = 'bb177ee9-7017-4eca-b97b-ab1f66b0ab5a';
--   Atteso: nota_credito / true / «Compensata nella fattura 3657 rata 3».
